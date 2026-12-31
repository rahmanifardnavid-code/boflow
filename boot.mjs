// Registers offline support, asks phone users to install first, then starts the journal.
const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua)
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {})
let prompt = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; const b = document.querySelector('#install'); if (b) b.hidden = false })
const fa = !/^en/.test(navigator.language), L = (a, b) => fa ? a : b

async function start() {
  document.querySelector('#welcome')?.remove(); document.querySelector('#app').hidden = false
  try { await import('./desk-web.mjs') } catch {
    document.body.innerHTML = `<div id="welcome"><p>${L('این مرورگر اجازه‌ی ذخیره‌ی اطلاعات نمی‌ده. حالت Private رو ببند یا با Safari یا Chrome باز کن.', 'This browser does not allow storage. Leave private mode, or open in Safari or Chrome.')}</p></div>`; return
  }
  await import('./app.mjs')
}
// On an iPhone the installed app has its own storage, so trades typed in the browser would not move along.
function welcome() {
  if (!fa) { document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr' }
  document.querySelector('#app').hidden = true
  const share = '<svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L8 7m4-4l4 4M6 11H5v10h14V11h-1"/></svg>'
  const w = document.createElement('div'); w.id = 'welcome'
  w.innerHTML = `<img class="b" src="bull.png" alt=""><img class="w" src="wordmark.png" alt="BOFLOW"><span class="j">JOURNAL</span>
    <h1>${L('اول برنامه رو روی گوشیت نصب کن', 'Install the app on your phone first')}</h1>
    ${ios ? `<ol><li>${L('این صفحه رو توی <b>Safari</b> باز کن. اگه از تلگرام اومدی، «Open in Safari» رو بزن.', 'Open this page in <b>Safari</b>. If you came from Telegram, choose “Open in Safari”.')}</li><li>${L('دکمه‌ی', 'Tap')} ${share} <b>Share</b>${L(' رو بزن.', '.')}</li><li><b>Add to Home Screen</b>${L(' رو انتخاب کن و بعد Add رو بزن.', ', then Add.')}</li><li>${L('برنامه رو از آیکون BOFLOW باز کن.', 'Open the app from the BOFLOW icon.')}</li></ol>`
      : `<ol><li>${L('این صفحه رو توی <b>Chrome</b> باز کن.', 'Open this page in <b>Chrome</b>.')}</li><li>${L('دکمه‌ی نصب رو بزن. اگه نبود، از منوی ⋮ گزینه‌ی <b>Install app</b> یا <b>Add to Home screen</b> رو بزن.', 'Tap Install. If it is missing, open the ⋮ menu and choose <b>Install app</b> or <b>Add to Home screen</b>.')}</li></ol><button class="btn main" id="install" ${prompt ? '' : 'hidden'}>${L('نصب برنامه', 'Install')}</button>`}
    <button class="btn quiet" id="skip">${L('فعلاً بدون نصب ادامه می‌دم', 'Continue without installing')}</button>
    <p class="muted small">${L('معاملاتت فقط روی همین گوشی ذخیره می‌شن. چیزی که قبل از نصب ثبت کنی، ممکنه به برنامه‌ی نصب‌شده منتقل نشه.', 'Your trades are stored only on this phone. Anything you log before installing may not carry over to the installed app.')}</p>`
  document.body.append(w)
  w.querySelector('#skip').onclick = start
  const b = w.querySelector('#install'); if (b) b.onclick = async () => { if (!prompt) return; prompt.prompt(); await prompt.userChoice; prompt = null; b.hidden = true }
}
if ((ios || android) && !installed) welcome(); else start()
