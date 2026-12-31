// Browser stand-in for the Windows shell: the journal and its images live in IndexedDB on this phone.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('boflow-journal', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('shots') }
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
})
const db = await open()
db.onversionchange = () => db.close()
function tx(stores, mode, work) {
  return new Promise((res, rej) => {
    const x = db.transaction(stores, mode); let out
    x.oncomplete = () => res(out?.result ?? out); x.onerror = x.onabort = () => rej(x.error || new Error('storage'))
    out = work(x)
  })
}
const NAME = /^[a-f0-9]{24}\.jpg$/
const urls = new Map()
await new Promise((res, rej) => {
  const c = db.transaction('shots').objectStore('shots').openCursor()
  c.onsuccess = () => { const k = c.result; if (!k) return res(); urls.set(k.key, URL.createObjectURL(k.value)); k.continue() }
  c.onerror = () => rej(c.error)
})
const newName = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('') + '.jpg'
export const toBase64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(blob) })
const fromBase64 = (b64, type) => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type })
const toJpeg = (canvas, q) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('image')), 'image/jpeg', q))

async function picture(src) { const i = new Image(); i.src = src; await i.decode(); return i }
function shrink(img, max, square) {
  let sx = 0, sy = 0, w = img.naturalWidth, h = img.naturalHeight
  if (square) { const s = Math.min(w, h); sx = (w - s) / 2; sy = (h - s) / 2; w = h = s }
  const k = Math.min(1, max / Math.max(square ? w : Math.max(w, h), 1)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, sx, sy, w, h, 0, 0, c.width, c.height)
  return c
}
async function store(blob) {
  const name = newName()
  await tx('shots', 'readwrite', x => { x.objectStore('shots').put(blob, name) })
  urls.set(name, URL.createObjectURL(blob)); return name
}
async function saveFrom(url, max = 1920) { return store(await toJpeg(shrink(await picture(url), max), .85)) }
function pickFiles(accept, multiple) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.hidden = true
    document.body.append(i)
    i.onchange = () => { res([...i.files]); i.remove() }; i.oncancel = () => { res([]); i.remove() }
    i.click()
  })
}
/** Offers a finished file. The share sheet needs a fresh tap, so the app shows a button for it. */
export function canShare(file) { try { return !!navigator.canShare?.({ files: [file] }) } catch { return false } }
export function download(file) {
  const a = document.createElement('a'), u = URL.createObjectURL(file)
  a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000)
}

let asked = false
window.desk = {
  web: true, canShare, download,
  shotUrl: n => urls.get(n) || '',
  load: () => new Promise((res, rej) => { const r = db.transaction('data').objectStore('data').get('journal'); r.onsuccess = () => res(r.result ?? null); r.onerror = () => rej(r.error) }),
  save: async data => {
    await tx('data', 'readwrite', x => { x.objectStore('data').put(JSON.parse(JSON.stringify(data)), 'journal') })
    if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}) }
  },
  shotSave: (url, max) => saveFrom(url, max),
  shotPick: async max => {
    const names = []
    for (const f of await pickFiles('image/*', !max)) { const u = URL.createObjectURL(f); try { names.push(await saveFrom(u, max)) } finally { URL.revokeObjectURL(u) } }
    return names
  },
  shotDelete: async n => { await tx('shots', 'readwrite', x => { x.objectStore('shots').delete(n) }); const u = urls.get(n); urls.delete(n); if (u) setTimeout(() => URL.revokeObjectURL(u), 1000) },
  shotData: async (n, width, square) => urls.has(n) ? shrink(await picture(urls.get(n)), width, square).toDataURL('image/jpeg', .8) : null,
  // Same file format as the Windows version, so a backup moves between the two.
  backupFile: async data => {
    const shots = {}
    const all = await new Promise((res, rej) => { const o = [], c = db.transaction('shots').objectStore('shots').openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return res(o); o.push([k.key, k.value]); k.continue() }; c.onerror = () => rej(c.error) })
    for (const [k, b] of all) shots[k] = (await toBase64(b)).split(',')[1]
    return new File([JSON.stringify({ boflowJournal: 1, data, shots })], `BOFLOW-JOURNAL-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' })
  },
  backupImport: async () => {
    const [f] = await pickFiles('.json,application/json', false); if (!f) return null
    const b = JSON.parse(await f.text())
    if ((b.boflowJournal ?? b.bofolwJournal ?? b.traderooz) !== 1 || !Array.isArray(b.data?.trades)) throw new Error('backup')
    const list = Object.entries(b.shots || {}).map(([k, v]) => { if (!NAME.test(k)) throw new Error('backup'); return [k, fromBase64(v, 'image/jpeg')] })
    await tx('shots', 'readwrite', x => { for (const [k, v] of list) x.objectStore('shots').put(v, k) })
    for (const [k, v] of list) urls.set(k, URL.createObjectURL(v))
    return b.data
  }
}
