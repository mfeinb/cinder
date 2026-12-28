(() => {
  const row='tr.zA'
  const subject='[role="main"] h2.hP, [role="main"] .ha h2'
  const visible=el=>el && el.getClientRects().length && el.getBoundingClientRect().bottom>0 && el.getBoundingClientRect().top<innerHeight
  const firstVisible=selector=>Array.from(document.querySelectorAll(selector)).find(visible)
  const isTrash=el=>el.matches('.ar9') || el.querySelector('.ar9') ||
    ['aria-label','data-tooltip','title'].some(key=>/^(delete( this message| conversation| forever| permanently)?|move to (trash|bin))(?=\s*\(|$)/i.test(el.getAttribute(key)?.trim()||''))
  let pending
  function cancel() {
    observer.disconnect()
    pending=null
  }
  function prepare(target,x) {
    cancel()
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const local=target?.closest(row)
    const heading=firstVisible(subject)
    const selected=local?[]:Array.from(document.querySelectorAll('tr.zA.x7,tr.zA[aria-selected=true],tr.zA:has([role=checkbox][aria-checked=true])')).filter(visible)
    const items=local?[local]:selected.length?selected:[heading||firstVisible('tr.zA.btb,tr.zA:focus-within')].filter(Boolean)
    if(!items.length)return
    const shots=items.slice(0,4).map(el=>({el,image:Cinder.capture(el,x)}))
    const job={shots,hash:location.hash}
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','hidden','class']})
    pending=job
    setTimeout(()=>{if(pending===job)cancel()},3000)
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[role=button],[role=menuitem],button,[data-tooltip],.ar9')
    if(button&&isTrash(button))prepare(button,event.clientX)
    else if(!event.target.closest('[role=alertdialog],[role=dialog]'))cancel()
  },true)
  document.addEventListener('keydown',event=>{
    if(event.key==='#'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&
      !event.target.isContentEditable&&!event.target.closest('input,textarea,[role=textbox]'))prepare()
    else if(event.key==='Escape')cancel()
  },true)
  // Leave all commands to Gmail. Wait for removal or a success notification.
  const observer=new MutationObserver(changes=>{
    if(!pending)return
    const {shots,hash}=pending
    const removed=shots.some(({el})=>!el.isConnected||!el.getClientRects().length)
    const confirmed=changes.some(change=>{
      const alert=change.target.parentElement?.closest('[role=alert],[role=status],.vh')||
        change.target.closest?.('[role=alert],[role=status],.vh')||
        Array.from(change.addedNodes).find(n=>n.matches?.('[role=alert],[role=status],.vh'))
      return alert&&/moved to (?:the )?(?:trash|bin)|permanently deleted|deleted forever/i.test(alert.textContent)
    })
    if(!confirmed&&(!removed||(hash!==location.hash&&shots[0].el.matches(row))))return
    cancel()
    shots.forEach(({image})=>Cinder.burn(image))
  })
})()
