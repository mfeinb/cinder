# Cinder

Cinder turns deleting a Gmail message into a seven-second burn. The message curls like paper, catches fire, and breaks apart into glowing embers.

![A sample email burning in Cinder’s offline preview, with flames, drifting smoke, and glowing embers](preview.png)

To try the animation offline, open [preview.html](preview.html) in Chrome and click a trash can in the sample inbox.

## Install

1. Visit chrome://extensions in Chrome and turn on Developer mode.
2. Click Load unpacked and select the cinder folder containing manifest.json.
3. Reload any open Gmail tabs. Try the trash icon on a disposable message.

Cinder watches for Gmail's Delete action and the # shortcut when enabled in Gmail. It draws the effect when a row or subject disappears or Gmail shows a deletion notice. Gmail still handles deletion and Undo. Cinder cannot verify server delivery. Interface changes, non-English labels and some layouts can prevent detection. Bulk actions animate up to four visible rows. The system reduced motion preference disables the effect.

The content scripts run only on mail.google.com. They briefly draw visible text from the affected row or subject into a local canvas. They send no network requests and save no mail. Remove or disable Cinder at chrome://extensions.
