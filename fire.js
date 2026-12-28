// Shared by the extension's isolated world and the offline preview.
const Cinder = (() => {
  const random = Math.random
  const grid = Float32Array.from({length: 65536}, random)
  function noise(x,y) {
    const i=Math.floor(x), j=Math.floor(y)
    let u=x-i, v=y-j
    u*=u*(3-2*u)
    v*=v*(3-2*v)
    const a=(i+j*256)&65535, b=(a+256)&65535
    return (grid[a]*(1-u)+grid[(a+1)&65535]*u)*(1-v)
         + (grid[b]*(1-u)+grid[(b+1)&65535]*u)*v
  }
  const clamp=x=>Math.max(0,Math.min(1,x))
  const canvas=(w,h)=>{
    const c=document.createElement('canvas')
    c.width=w
    c.height=h
    return c
  }
  // Rasterize visible text only. Never clone message HTML, links or remote images.
  function capture(el, origin) {
    const r=el.getBoundingClientRect()
    const left=Math.max(0,r.left), top=Math.max(0,r.top)
    const w=Math.ceil(Math.min(innerWidth,r.right)-left)
    const h=Math.ceil(Math.min(innerHeight,r.bottom,top+100)-top)
    if(w<10||h<8) return
    const paper=canvas(w*2,h*2), ctx=paper.getContext('2d')
    ctx.scale(2,2)
    let bg='white'
    for(let p=el;p;p=p.parentElement) {
      const color=getComputedStyle(p).backgroundColor
      if(color!=='rgba(0, 0, 0, 0)'){bg=color;break}
    }
    ctx.fillStyle=bg
    ctx.fillRect(0,0,w,h)
    // Preserve solid badges behind the lettering.
    for(const badge of el.querySelectorAll('i,span')) {
      const b=badge.getBoundingClientRect()
      if(!b.width||b.width>w/2||b.height>h)continue
      const style=getComputedStyle(badge)
      if(style.backgroundColor==='rgba(0, 0, 0, 0)')continue
      ctx.fillStyle=style.backgroundColor
      ctx.beginPath()
      ctx.roundRect(b.left-left,b.top-top,b.width,b.height,parseFloat(style.borderRadius)||0)
      ctx.fill()
    }
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
    const range=document.createRange()
    for(let n,k=0;(n=walker.nextNode())&&k++<250;) {
      if(!n.data.trim())continue
      range.selectNodeContents(n)
      const box=range.getBoundingClientRect()
      if(!box.width||box.top<top-3||box.bottom>top+h+3)continue
      const s=getComputedStyle(n.parentElement)
      if(s.visibility!=='visible')continue
      ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily
      ctx.fillStyle=s.color
      ctx.textBaseline='middle'
      ctx.fillText(n.data.trim().slice(0,300),box.left-left,box.top-top+box.height/2,box.width)
    }
    return {left,top,w,h,paper,start:origin>=left&&origin<=left+w?origin-left:w*.54}
  }

  // The burning edge feeds an upward current. Each cell samples the previous
  // frame along the flow, so detached wisps keep moving after the paper is gone.
  function flameField(w,h,seed,start,arrival,edge) {
    const margin=54, ceiling=254, width=w+2*margin, height=ceiling+h+20
    const scale=Math.min(1,1050/width)
    const cols=Math.ceil(width*scale), rows=Math.ceil(height*scale)
    const heat=canvas(cols,rows), fire=heat.getContext('2d')
    const pixels=fire.createImageData(cols,rows)
    const output=new Uint32Array(pixels.data.buffer)
    let fuel=new Float32Array(output.length), next=new Float32Array(output.length)
    const base=new Float32Array(cols), energy=new Float32Array(cols)
    const timing=Float32Array.from(base,(_,i)=>arrival(i/scale-margin))
    // Low luminosity is mostly transparent. Reserve cream and white for
    // the hottest filaments, with a long shoulder through amber.
    const ramp=[[0,84,39,24,0],[.1,124,54,34,7],[.21,171,69,34,52],
      [.34,220,93,35,132],[.5,249,134,49,208],[.69,255,179,80,240],
      [.9,255,216,143,249],[1.12,255,240,193,254],[1.55,255,253,240,255]]
    const lut=new Uint32Array(1024)
    for(let k=0;k<lut.length;k++){
      const q=k*1.55/1024
      const j=ramp.findIndex(stop=>stop[0]>q)
      const a=ramp[j-1], b=ramp[j], mix=(q-a[0])/(b[0]-a[0])
      for(let c=1;c<5;c++)lut[k]|=Math.round(a[c]+mix*(b[c]-a[c]))<<((c-1)*8)
    }
    let prev=0
    function simulate(t){
      const dt=Math.min(.04,t-prev)
      prev=t
      const travel=dt*scale
      for(let i=0;i<cols;i++){
        const x=i/scale-margin
        const age=t-timing[i]
        const power=clamp((age+.16)*3.9)*clamp((2.34-age)*1.24)
        if(x<0||x>=w||!power){energy[i]=0;continue}
        const spot=noise(x/51,seed+t*3.6)
        const pulse=noise(x/13,seed+t*7.3)
        const grain=noise(x/4,seed+t*13)
        energy[i]=power*Math.max(0,-.32+spot*1.07+pulse*.96+grain*.25)
        const j=x|0
        const rim=(edge[Math.max(0,j-3)]+edge[Math.min(w-1,j+3)]+2*edge[j])/4
        base[i]=(ceiling+rim+grain*2)*scale
      }
      next.fill(0)
      // Interpolate a turbulent velocity field in short horizontal spans.
      // Large swirls carry the tips. Smaller vortices fray the boundaries.
      const stride=5, inv=1/scale
      for(let y=1;y<rows-1;y++){
        const v=y*inv+t*181
        let vx=0,vy=0,cool=0
        for(let i=0;i<cols;i+=stride){
          const x=(i+stride)*inv-margin
          const cross=noise(x/56+seed,v/64)
          const spin=noise(x/23+seed,v/24+t*1.1)
          const eddy=noise(x/8,v/9+seed+t*2)
          const ux=travel*(Math.sign(x-start)*30+(cross-.5)*258+(spin-.5)*195+(eddy-.5)*108)
          const uy=travel*(185+176*noise(x/39+seed,v/56+31)+71*(eddy-.5))
          const loss=dt*(1.26+1.85*noise(x/26,v/22+seed)+.38*eddy)
          const dx=(ux-vx)/stride,dy=(uy-vy)/stride,dc=(loss-cool)/stride
          for(let j=i,end=Math.min(i+stride,cols);j<end;j++){
            vx+=dx;vy+=dy;cool+=dc
            const k=y*cols+j
            const xx=j-vx, yy=y+vy
            if(xx<0||xx>=cols-1||yy>=rows-1)continue
            const ix=xx|0,iy=yy|0,u=xx-ix,r=yy-iy
            const a=iy*cols+ix
            const near=fuel[a]+u*(fuel[a+1]-fuel[a])
            const far=fuel[a+cols]+u*(fuel[a+cols+1]-fuel[a+cols])
            let f=near+(far-near)*r-cool
            const d=base[j]-y
            if(energy[j]&&d>=-6*scale&&d<=vy+6*scale) {
              const source=energy[j]*clamp(1+d/(6*scale))
              const weight=clamp((vy+6*scale-d)/(6*scale))
              f+=(source-f)*weight
            }
            if(f>0)next[k]=f
          }
        }
      }
      const tmp=fuel;fuel=next;next=tmp
      output.fill(0)
      // Small ripples ride upward faster than the larger folds.
      // Thin, cooling gas breaks up first, leaving gaps between the tips.
      for(let y=1;y<rows-1;y++){
        const v=(y*inv+t*253)
        const fade=clamp(y/28)
        for(let x=5,k=y*cols+5;x<cols-5;x++,k++) {
          if(!fuel[k]&&!fuel[k-3]&&!fuel[k+3])continue
          const u=x*inv
          const fine=noise(u*.29,v*.21)
          const ripple=noise(u*.116+seed,v*.098)
          const delta=(ripple-.5)*4.6+(fine-.5)*1.6
          const j=k+Math.floor(delta), mix=delta-Math.floor(delta)
          const f=fuel[j]+mix*(fuel[j+1]-fuel[j])
          if(f<=0)continue
          const grad=Math.abs(fuel[j+1]-fuel[j-1])+Math.abs(fuel[j+cols]-fuel[j-cols])
          const fold=Math.min(.42,grad*1.22)*clamp(f*3.2)
          const grain=(fine-.5)*.105+(ripple-.5)*.17
          const intensity=(f*.8+fold+grain*clamp(f*4))*fade
          output[k]=lut[Math.min(1023,intensity*660|0)]
        }
      }
      fire.putImageData(pixels,0,0)
    }
    function draw(ctx,alpha,blur=0){
      ctx.save()
      ctx.globalAlpha=alpha
      if(blur)ctx.filter='blur('+blur+'px)'
      ctx.drawImage(heat,-margin,-ceiling,width,height)
      ctx.restore()
    }
    return {simulate,draw}
  }

  function burn(snapshot) {
    if(!snapshot||matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const {left,top,w,h,paper,start}=snapshot
    const pad=360, layer=canvas(w+400,h+pad+190)
    layer.setAttribute('aria-hidden','true')
    layer.style.cssText='position:fixed!important;pointer-events:none!important;z-index:2147483646!important;left:'+(left-200)+'px!important;top:'+(top-pad)+'px!important;width:'+layer.width+'px!important;height:'+layer.height+'px!important;'
    document.documentElement.append(layer)
    const ctx=layer.getContext('2d')
    ctx.translate(200,pad)
    const seed=random()*100
    // A fixed ignition time for each fleck of paper keeps holes growing monotonically.
    const sheet=canvas(w,h), ink=sheet.getContext('2d')
    ink.drawImage(paper,0,0,w,h)
    const print=ink.getImageData(0,0,w,h), rgba=print.data
    const original=rgba.slice()
    const times=new Float32Array(w*h)
    const distance=Math.max(start,w-start)
    const arrival=x=>.28+2.58*Math.pow(Math.abs(x-start)/distance,.83)
    for(let x=0;x<w;x++) {
      const delay=arrival(x)
      for(let y=0;y<h;y++) {
        const grain=.84*(noise(x/71,seed+y/34)-.5)+.48*(noise(x/17,y/14+seed)-.5)
          +.24*(noise(x/5,y/4)-.5)+.095*random()
        times[y*w+x]=Math.max(.22,delay+1.65*(1-y/h)+grain)
      }
    }
    const embers=Array.from({length:Math.ceil(w*.37)},(_,i)=>{
      const x=Math.floor(random()*w), y=Math.floor(random()*h)
      const shard=i%9===0
      return {x,y,shard,birth:times[y*w+x],life:.78+random()*1.45,
        speed:50+random()*115,drift:Math.sign(x-start)*(30+random()*118),
        size:shard?3+random()*8:.4+random()*1.15,phase:random()*6.28}
    })
    // Refract the page behind the plume without reading or copying other messages.
    const haze=document.createElement('div')
    const id='cinder-'+Math.random().toString(36).slice(2)
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    const element=(name,attrs,parent)=>{
      const el=document.createElementNS(svg.namespaceURI,name)
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
      parent.append(el)
      return el
    }
    svg.style.cssText='position:fixed;width:0;height:0;pointer-events:none'
    const filter=element('filter',{id,'color-interpolation-filters':'sRGB'},svg)
    element('feTurbulence',{type:'fractalNoise',baseFrequency:'.025 .045',numOctaves:2,result:'air'},filter)
    const offset=element('feOffset',{in:'air',result:'draft'},filter)
    element('feDisplacementMap',{in:'SourceGraphic',in2:'draft',scale:11,xChannelSelector:'R',yChannelSelector:'G'},filter)
    haze.style.cssText='position:fixed;pointer-events:none;z-index:2147483645;height:300px;top:'+(top-285)+'px;left:'+left+'px;width:'+w+'px;backdrop-filter:url(#'+id+');opacity:0'
    haze.setAttribute('aria-hidden','true')
    document.documentElement.append(svg,haze)
    const cleanup=()=>{layer.remove();haze.remove();svg.remove()}

    // Sample the letter strokes rather than spraying particles across blank space.
    const flecks=[]
    for(let y=1;y<h-1;y+=2)for(let x=1;x<w-1;x+=2) {
      const i=y*w+x, k=i*4
      if(Math.abs(original[k+1]-original[k-3])+Math.abs(original[k+1]-original[k+5])<68)continue
      flecks.push({x,y,birth:times[i]-.31,phase:random()*6.28,r:.5+random()*1.35})
    }
    const smoke=canvas(112,112), mist=smoke.getContext('2d')
    const cloud=mist.createImageData(112,112)
    for(let i=0;i<112*112;i++){
      const x=i%112,y=i/112|0
      const n=noise(x/24,y/24)+.45*noise(x/8,y/8)+.14*noise(x/3,y/3)
      const gray=43+n*65
      cloud.data.set([gray+6,gray,gray-2,200*n*clamp(1-Math.hypot(x-56,y-56)/56)**1.95],i*4)
    }
    mist.putImageData(cloud,0,0)
    const plumes=Array.from({length:Math.ceil(w/7)},()=>{
      const x=random()*w
      return {x,birth:arrival(x)+random()*1.75,phase:random()*6.28,life:1.5+random()*1.25}
    })
    const shade=canvas(256,256), penumbra=shade.getContext('2d')
    const soot=penumbra.createRadialGradient(128,128,0,128,128,128)
    soot.addColorStop(0,'#231911')
    soot.addColorStop(.4,'#31231da0')
    soot.addColorStop(1,'#30252300')
    penumbra.fillStyle=soot
    penumbra.fillRect(0,0,256,256)
    const light=canvas(256,256), lamp=light.getContext('2d')
    const halo=lamp.createRadialGradient(128,128,0,128,128,128)
    halo.addColorStop(0,'#f7c589')
    halo.addColorStop(.36,'#e38a4f90')
    halo.addColorStop(1,'#bf733f00')
    lamp.fillStyle=halo
    lamp.fillRect(0,0,256,256)

    // Roll each strip of paper around a cylinder. Past the tangent the lit
    // underside folds back over the printed face, hiding the ink beneath it.
    const curled=canvas(w,h+100), fold=curled.getContext('2d')
    const texture=fold.createImageData(w,h+100), surface=texture.data
    const heights=new Float32Array(w), edge=new Float32Array(w)
    const flames=flameField(w,h,seed,start,arrival,edge)
    function roll(t) {
      surface.fill(0)
      for(let x=0;x<w;x++) {
        const age=t-arrival(x)
        const char=clamp(age*1.8)
        const fade=.43*clamp((age-.15)*1.6)
        const hot=clamp((age+.65)*1.4)*clamp(t/1.45)
        const bend=hot*(.65+.35*noise(x/110,seed+t*.85))
        const rise=hot*(8+19*noise(x/98,t*.72+seed))
        heights[x]=rise
        edge[x]=-rise
        const radius=Math.max(5,h*.25)
        const pivot=h*(1-.89*bend)
        const lean=rise*.34
        let prev=-1
        for(let y=0;y<h;y++){
          const k=(y*w+x)*4
          if(!rgba[k+3])continue
          const angle=Math.max(0,(y-pivot)/radius)
          const depth=radius*(1-Math.cos(angle))
          const projected=angle?pivot+radius*Math.sin(angle)-depth*.42:y
          const row=Math.round(88-rise+projected-lean*y/h)
          edge[x]=row-88
          const j=(row*w+x)*4
          const back=angle>1.19
          const shine=hot*(.5+.5*Math.cos(angle*2.7-.6))
          const warm=back?Math.min(1,(angle-1.19)*1.8):0
          const shade=(1-.63*Math.sin(angle)**2)*(1-.27*char)
          surface[j]=rgba[k]*shade+shine*35+warm*112
          surface[j+1]=rgba[k+1]*shade+shine*14+warm*67
          surface[j+2]=rgba[k+2]*shade+warm*37
          surface[j+3]=255*(1-fade*clamp(1.36-times[k/4]+t))
          if(prev>=0 && Math.abs(prev-row)===2)surface.copyWithin(j+Math.sign(prev-row)*4*w,j,j+4)
          prev=row
        }
      }
      fold.putImageData(texture,0,0)
    }
    const begin=performance.now()
    const timeout=setTimeout(cleanup,7900)
    let last=-1
    function frame(now) {
      const t=Math.max(0,(now-begin)/1000)
      if(t>7.3||!layer.isConnected) {
        clearTimeout(timeout)
        cleanup()
        return
      }
      requestAnimationFrame(frame)
      if(t-last<1/61)return
      last=t
      ctx.clearRect(-200,-pad,layer.width,layer.height)
      ctx.save()
      const progress=clamp((t-.25)/3.6)
      const lift=progress*progress*(3-2*progress)
      ctx.translate(w/2,-Math.min(48,top*.35)*lift)
      ctx.rotate((start>w/2?-1:1)*lift*Math.min(.025,18/w))
      ctx.translate(-w/2,0)

      // Singe the ink, carbonize it and leave a glowing, irregular rim around each hole.
      if(t<5.4) {
        for(let i=0;i<times.length;i++) {
          const life=times[i]-t, a=i*4
          if(life>.62)continue
          if(life<=0){rgba[a+3]=0;continue}
          const inkLeft=clamp((life-.22)/.4)
          const coal=clamp(1-life/.18)
          rgba[a]=original[a]*inkLeft+(1-inkLeft)*(32+248*coal+95*Math.sin(inkLeft*3.14))
          rgba[a+1]=original[a+1]*inkLeft+(1-inkLeft)*(14+213*coal**3+35*Math.sin(inkLeft*3.14))
          rgba[a+2]=original[a+2]*inkLeft+(1-inkLeft)*(7+88*coal**5)
        }
        roll(t)
      }
      if(t<6) {
        const reach=distance*Math.pow(clamp((t-.98)/2.58),1/.83)
        const width=Math.min(w*.58,280)
        haze.style.maskImage=[-1,1].filter(dir=>dir<0?start>reach-width*.5:w-start>reach-width*.5).map(dir=>'radial-gradient(ellipse '+width+'px 137px at '+(start+dir*reach)+'px 51%, black, transparent)').join(',')
        offset.setAttribute('dy',-t*19)
        haze.style.opacity=clamp(t*3)*clamp(5.75-t)*.88
        for(let x=0;x<w;x+=86){
          const age=t-arrival(x)
          const energy=clamp((age+.2)*3)*clamp((2.95-age)*.85)
          if(!energy)continue
          ctx.globalAlpha=energy*.21
          ctx.drawImage(shade,x-164,-215,328,263)
          ctx.globalAlpha=energy*(.085+.18*noise(x/99,t*11))
          ctx.drawImage(light,x-178,-167,356,346)
        }
      }
      for(const s of plumes){
        const a=t-s.birth,p=a/s.life
        if(p<=0||p>=1)continue
        const size=68+128*p
        ctx.save()
        ctx.translate(s.x+(28*Math.sin(a*3+s.phase)+45)*p,-18-201*p)
        ctx.rotate(s.phase+Math.sin(s.phase)*a*.85)
        ctx.globalAlpha=.35*Math.sin(Math.PI*p)**1.5
        ctx.drawImage(smoke,-size/2,-size/2,size,size)
        ctx.restore()
      }
      ctx.globalAlpha=1
      if(t<5.9) {
        flames.simulate(t)
        flames.draw(ctx,.35,10)
      }
      if(t<5.4) {
        ctx.shadowColor='#16080070'
        ctx.shadowBlur=14
        ctx.shadowOffsetY=8
        ctx.drawImage(curled,0,-88)
        ctx.shadowColor='transparent'
      }
      if(t<5.9)flames.draw(ctx,1)
      for(const f of flecks) {
        const a=t-f.birth
        if(a<=0||a>1.32)continue
        const x=f.x+Math.sin(f.phase+a*6)*25*a
        const y=f.y-heights[f.x]-a*(67+32*Math.sin(f.phase))-a*a*26
        ctx.globalAlpha=clamp(a*9)*clamp(1.32-a)
        ctx.fillStyle=a<.26?'#fff7bb':a<.72?'#e6a05b':'#7b3924'
        const r=f.r*(1-a*.65)
        ctx.fillRect(x,y,r,r*1.55)
      }
      ctx.lineCap='round'
      for(const s of embers) {
        const a=t-s.birth
        if(a<0||a>s.life)continue
        const p=a/s.life
        const x=s.x+s.drift*(1-Math.exp(-a*2))*.47+14*Math.sin(a*7+s.phase)*clamp(a*4)
        const y=s.y-heights[s.x]-s.speed*a*(1-.18*a)
        ctx.globalAlpha=clamp((1-p)*2)*clamp((y+260)/50)
        if(s.shard) {
          ctx.save()
          ctx.translate(x,y)
          ctx.rotate(a*5+s.phase)
          ctx.scale((1-p)*Math.cos(a*6),1-p)
          const r=s.size
          ctx.beginPath()
          ctx.moveTo(-r*.55,-r*.34)
          ctx.lineTo(r*.4,-r*.6)
          ctx.lineTo(r*.28,r*.16)
          ctx.lineTo(-r*.32,r*.48)
          ctx.closePath()
          ctx.fillStyle='#38251ddb'
          ctx.fill()
          ctx.strokeStyle=p<.5?'#d18e59':'#a5451e'
          ctx.lineWidth=.5
          ctx.stroke()
          ctx.clip()
          ctx.globalAlpha*=clamp(1-a*3)
          ctx.drawImage(paper,2*s.x-r,2*s.y-r,r*2,r*2,-r/2,-r/2,r,r)
          ctx.restore()
        } else {
          ctx.strokeStyle=p>.64?'#b86137':s.size>1.1?'#ec9b55':'#ffe2ad'
          ctx.lineWidth=s.size*(1-p*.64)
          ctx.beginPath()
          ctx.moveTo(x,y)
          ctx.lineTo(x-s.drift*.055*Math.exp(-a*4),y+1+s.speed*.036*(1-p))
          ctx.stroke()
        }
      }
      ctx.restore()
    }
    frame(begin)
  }
  return {capture,burn}
})()
