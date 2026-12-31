// Draws the report on canvases and wraps them in a PDF, all on the phone. Drawing by hand keeps
// the result the same in Safari and Chrome, where printing from an installed web app is unreliable.
import * as C from './calc.mjs'
const W = 1240, H = 1754, M = 64, CW = W - 2 * M
const COL = { bg: '#121110', panel: '#211d18', raise: '#332c23', line: '#463c2f', ink: '#f7f1e6', muted: '#bdb09a', sand: '#eebf6d', win: '#35c68f', loss: '#f2705c', be: '#a89c88' }
const ltr = s => `\u2066${s}\u2069`

export async function makeReport(p, title, who, ui) {
  const { t, rtl, money: fmt, heat, span, tagName, monthSeries } = ui, cur = p.currency
  await Promise.all(['400', '600', '800'].map(w => document.fonts.load(`${w} 24px Vazirmatn`, 'سabc1')))
  const picture = async src => { const i = new Image(); i.src = src; await i.decode(); return i }
  const [bull, word] = await Promise.all(['bull.png', 'wordmark.png'].map(picture))
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
  const g = canvas.getContext('2d'), pages = []
  let y = 0
  const clear = () => { g.fillStyle = COL.bg; g.fillRect(0, 0, W, H); y = M }
  const flush = async () => { pages.push(new Uint8Array(await (await new Promise((r, j) => canvas.toBlob(b => b ? r(b) : j(new Error('pdf')), 'image/jpeg', .88))).arrayBuffer())) }
  const need = async h => { if (y + h > H - M) { await flush(); clear() } }
  // x is measured from the reading side: right in Persian, left in English.
  const X = (x, w = 0) => rtl ? W - x - w : x
  const box = (x, yy, w, h, fill, r = 20) => { g.fillStyle = fill; g.beginPath(); g.roundRect(X(x, w), yy, w, h, r); g.fill() }
  const font = (size, weight = 400) => { g.font = `${weight} ${size}px Vazirmatn, sans-serif`; g.direction = rtl ? 'rtl' : 'ltr' }
  const text = (s, x, yy, { size = 24, weight = 400, color = COL.ink, align = 'start' } = {}) => {
    font(size, weight); g.fillStyle = color; g.textBaseline = 'middle'
    const a = align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left'
    g.textAlign = a; g.fillText(s, X(x), yy); return g.measureText(s).width
  }
  const pill = (s, x, yy, { size = 20, color = COL.sand, fill = COL.raise, weight = 400, pad = 15, h = size * 1.75 } = {}) => { font(size, weight); const w = g.measureText(s).width + pad * 2; box(x, yy - h / 2, w, h, fill, h / 2); text(s, x + pad, yy + 1, { size, color, weight }); return w }
  const m = (n, sign = true) => ltr(fmt(n, cur, sign)), pc = v => v == null ? '—' : ltr(Math.round(v * 100) + '%')
  const s = C.summarize(p.trades), shown = p.trades.filter(x => !x.total), totals = p.trades.filter(x => x.total)

  clear()
  // header
  g.drawImage(bull, X(M, 125), y - 4, 125, 102); g.drawImage(word, X(M + 142, 250), y + 24, 250, 28)
  g.save(); g.direction = 'ltr'; g.font = '700 18px Vazirmatn, sans-serif'; g.fillStyle = COL.sand; g.textAlign = 'left'; g.textBaseline = 'middle'
  let lx = X(M + 142, 250) + 2; for (const c of 'JOURNAL') { g.fillText(c, lx, y + 72); lx += g.measureText(c).width + 12 } g.restore()
  text(title, W - M, y + 32, { size: 34, weight: 700, align: 'end' }); if (who) text(who, W - M, y + 76, { size: 23, color: COL.muted, align: 'end' })
  y += 116; g.fillStyle = COL.sand; g.fillRect(M, y, CW, 2.5); y += 26
  // headline figures
  const hero = g.createLinearGradient(X(M), 0, X(M + CW * .7), 0); hero.addColorStop(0, '#3d2f19'); hero.addColorStop(1, COL.panel)
  box(M, y, CW, 150, hero, 24)
  text(t(p.money ? 'netResult' : 'winRate'), M + 34, y + 42, { color: COL.muted, size: 23 })
  text(p.money ? m(s.net) : pc(s.winRate), M + 34, y + 97, { size: 58, weight: 800, color: !p.money || !s.net ? COL.ink : s.net > 0 ? COL.win : COL.loss })
  const tiles = [[t('closedTrades'), String(s.closed)], ...(p.money ? [[t('winRate'), pc(s.winRate)]] : []), [t('avgScore'), pc(s.score)]]
  tiles.forEach(([a, b], i) => { const x = M + CW - (tiles.length - i) * 208; g.fillStyle = COL.line; g.fillRect(X(x), y, 1.5, 150); text(a, x + 24, y + 50, { size: 20, color: COL.muted }); text(b, x + 24, y + 95, { size: 36, weight: 700 }) })
  y += 172

  // charts
  const arc = (cx, cy, r0, r1, a0, a1, fill) => { const k = v => (v - 90) * Math.PI / 180; g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r1, k(a0), k(a1)); g.arc(cx, cy, r0, k(a1), k(a0), true); g.closePath(); g.fill() }
  const mid = (cx, cy, a, b, size) => { font(size, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = COL.ink; g.fillText(a, cx, cy - 14); font(20); g.fillStyle = COL.muted; g.fillText(b, cx, cy + 24) }
  const ring24 = (cx, cy, R) => {
    const st = C.hourStats(shown, p.money), max = Math.max(...st.map(x => Math.max(x.gain, x.loss))) || 1, base = R * .72, len = v => v / max * R * .28, q = C.summarize(shown)
    for (const x of st) { const a = x.h * 15 + .7, b = x.h * 15 + 14.3; arc(cx, cy, R * .45, R, a, b, '#30291f'); if (x.gain) arc(cx, cy, base + 1, base + Math.max(len(x.gain), 3), a, b, COL.win); if (x.loss) arc(cx, cy, base - Math.max(len(x.loss), 3), base - 1, a, b, COL.loss) }
    g.strokeStyle = '#8d7f68'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, base, 0, 7); g.stroke()
    font(19); g.fillStyle = COL.muted; g.textAlign = 'center'; g.textBaseline = 'middle'
    for (let h = 0; h < 24; h += 3) { const k = (h * 15 - 90) * Math.PI / 180; g.fillText(String(h).padStart(2, '0'), cx + Math.cos(k) * (R + 24), cy + Math.sin(k) * (R + 24)) }
    mid(cx, cy, p.money ? m(q.net) : pc(q.winRate), `${q.closed} ${t('trades')}`, R > 170 ? 30 : 25)
  }
  const legend = (x, yy, w, q) => { let r = 0; for (const [k, v] of [['win', q.win], ['loss', q.loss], ['be', q.be], ...(q.total.n ? [['total', q.total]] : [])]) { box(x, yy + r * 40 - 8, 16, 16, k === 'total' ? COL.muted : COL[k], 5); text(`${t(k)} (${v.n})`, x + 30, yy + r * 40 + 1, { size: 21 }); if (p.money && k !== 'be') text(m(v.sum), x + w, yy + r * 40 + 1, { size: 21, align: 'end' }); r++ } }
  if (p.period === 'day') {
    box(M, y, CW, 460, COL.panel); text(t('clock'), M + 30, y + 36, { size: 25, weight: 700, color: COL.sand })
    ring24(X(M + 350), y + 248, 172); legend(M + 650, y + 190, 360, s); y += 482
  } else {
    box(M, y, CW, 590, COL.panel); g.fillStyle = COL.line; g.fillRect(W / 2, y + 24, 1.5, 542)
    text(t('results'), M + 30, y + 36, { size: 25, weight: 700, color: COL.sand }); text(t('hours'), M + CW / 2 + 30, y + 36, { size: 25, weight: 700, color: COL.sand })
    const cx = X(M + CW / 4), cy = y + 235, segs = C.segments(['win', 'loss', 'be'].map(k => ({ key: k, n: s[k].n })))
    if (!segs.length) arc(cx, cy, 105, 150, 0, 359.9, COL.raise)
    for (const q of segs) arc(cx, cy, 105, 150, q.start * 3.6, (q.start + q.len) * 3.6 - .01, COL[q.key])
    mid(cx, cy, p.money ? m(s.net) : pc(s.winRate), `${s.closed} ${t('trades')}`, 30)
    ring24(X(M + CW * .75), cy, 145); legend(M + 80, y + 435, CW / 2 - 160, s); legend(M + CW / 2 + 80, y + 435, CW / 2 - 160, C.summarize(shown)); y += 612
    if (p.money) growth()
  }
  function growth() {
    const d = monthSeries(p.key), days = C.monthCells(p.key).filter(Boolean).length; if (!d.some(x => x.any)) return
    box(M, y, CW, 400, COL.panel); text(t('growth', ui.monthName(p.key)), M + 30, y + 36, { size: 25, weight: 700, color: COL.sand })
    const L = M + 95, w = CW - 95 - 150, cw = w / days, px = i => L + cw * (i + .5)
    const scale = (v, top, h, n) => { const k = C.niceTicks(Math.min(0, ...v), Math.max(0, ...v), n), lo = k[0], hi = k.at(-1); return { k, f: q => top + h - (q - lo) / (hi - lo) * h } }
    const a = scale(d.map(x => x.cum), y + 72, 175, 4), b = scale(d.map(x => x.net), y + 280, 80, 2), short = v => (v < 0 ? '−' : '') + (Math.abs(v) >= 1000 ? +(Math.abs(v) / 1000).toFixed(2) + 'k' : +Math.abs(v).toFixed(2))
    g.direction = 'ltr'; g.textBaseline = 'middle'
    for (const q of [a, b]) for (const v of q.k) { g.fillStyle = v ? '#332c23' : '#5b4e3d'; g.fillRect(L, q.f(v), w, 1.5); g.font = '400 17px Vazirmatn'; g.fillStyle = COL.muted; g.textAlign = 'right'; g.fillText(short(v), L - 12, q.f(v)) }
    d.forEach((x, i) => { if (x.net) { g.fillStyle = x.net > 0 ? COL.win : COL.loss; g.fillRect(px(i) - cw * .33, Math.min(b.f(0), b.f(x.net)), cw * .66, Math.max(2, Math.abs(b.f(x.net) - b.f(0)))) } })
    g.strokeStyle = COL.sand; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); d.forEach((x, i) => i ? g.lineTo(px(i), a.f(x.cum)) : g.moveTo(px(i), a.f(x.cum))); g.stroke()
    g.textAlign = 'center'; for (let i = 0; i < days; i += 2) { g.fillStyle = COL.muted; g.fillText(String(i + 1), px(i), y + 382) }
    g.textAlign = 'left'; g.font = '700 21px Vazirmatn'; g.fillStyle = COL.ink; g.fillText(fmt(d.at(-1).cum, cur, true), px(d.length - 1) + 14, a.f(d.at(-1).cum)); y += 422
  }

  // trades
  if (shown.length) { await need(170); text(t('tradeList'), M, y + 16, { size: 25, weight: 700, color: COL.sand }); y += 44 }
  const wrap = (str, w) => { font(22); const out = []; for (const para of str.split('\n')) { let l = ''; for (const q of para.split(' ')) { if (l && g.measureText(l + ' ' + q).width > w) { out.push(l); l = q } else l = l ? l + ' ' + q : q; while (g.measureText(l).width > w) { let n = l.length - 1; while (n > 1 && g.measureText(l.slice(0, n)).width > w) n--; out.push(l.slice(0, n)); l = l.slice(n) } } out.push(l) } return out }
  for (const x of shown) {
    const sc = C.score(x), notes = x.note ? wrap(x.note, CW - 60) : [], pics = []
    for (const i of x.shots) { const im = await picture(i), k = Math.min((CW - 60) / im.naturalWidth, 560 / im.naturalHeight, 1.6); pics.push([im, im.naturalWidth * k, im.naturalHeight * k]) }
    const facts = [t(x.rushed ? 'rushed' : 'calm'), ...(['yes', 'no'].includes(x.riskFree) ? [t(x.riskFree === 'yes' ? 'rfYes' : 'rfNo')] : []), ...(x.mood ? [t(x.mood === 'good' ? 'moodGood' : 'moodBad')] : [])]
    // How many rows do the facts and tags take?
    const flow = draw => { let fx = M + 30, row = 0; const put = (w, fn) => { if (fx + w > M + CW - 30) { fx = M + 30; row++ } if (draw) fn(fx, y + 84 + row * 38); fx += w + 24 }
      font(20); if (sc != null) { const lab = t('checklist'), lw = g.measureText(lab).width; put(lw + 160, (q, yy) => { text(lab, q, yy, { size: 20, color: '#dccfb9' }); box(q + lw + 12, yy - 6, 70, 12, COL.raise, 6); box(q + lw + 12, yy - 6, Math.max(70 * sc, 6), 12, heat(sc), 6); text(pc(sc), q + lw + 94, yy, { size: 20, color: '#dccfb9' }) }) }
      for (const f of facts) { font(20); put(g.measureText(f).width, (q, yy) => text(f, q, yy, { size: 20, color: '#dccfb9' })) }
      for (const k of x.tags || []) { font(19); put(g.measureText(tagName(k)).width + 30, (q, yy) => pill(tagName(k), q, yy, { size: 19 })) } return row }
    const rows = flow(false), head = 112 + rows * 38 + (notes.length ? 14 + notes.length * 36 : 0) + (pics[0] ? pics[0][2] + 18 : 0)
    await need(Math.min(head, H - 2 * M) + 10)
    // A long note or several images may need more than this page: the card is split there.
    const textH = 112 + rows * 38 + (notes.length ? 14 + notes.length * 36 : 0)
    box(M, y, CW, Math.min(head, H - M - y), COL.panel, 18)
    let q = M + 30; q += text(x.symbol, q, y + 40, { size: 31, weight: 800 }) + 18; q += pill(t(x.side), q, y + 40) + 18
    if (p.money) q += text(`${ltr(x.volume)} ${t(x.unit || 'lot')}`, q, y + 41, { size: 22, color: COL.muted }) + 20
    text(ltr((p.period === 'month' ? x.at.slice(0, 10) + '  ' : '') + span(x)), q, y + 41, { size: 22, color: COL.muted })
    const res = p.money && x.result !== 'be' ? m(x.pnl) : t(x.result); font(25, 700); const rw = g.measureText(res).width + 36
    box(M + CW - 30 - rw, y + 18, rw, 46, x.result === 'win' ? '#1d4736' : x.result === 'loss' ? '#552a22' : COL.raise, 12); text(res, M + CW - 30 - rw + 18, y + 42, { size: 25, weight: 700, color: x.result === 'win' ? '#7fe9bf' : x.result === 'loss' ? '#ffab9c' : COL.ink })
    flow(true)
    let ny = y + 112 + rows * 38; if (notes.length) { g.fillStyle = COL.line; g.fillRect(M + 30, ny, CW - 60, 1.5); ny += 26 }
    for (const l of notes) { if (ny > H - M - 20) { await flush(); clear(); ny = y + 20 } text(l, M + 30, ny, { size: 22 }); ny += 36 }
    let after = notes.length && ny < y + textH - 40 ? ny : y + textH
    for (const [i, [im, w, h]] of pics.entries()) {
      if (i) { y = after; await need(h + 20); after = y; box(M, y - 4, CW, h + 24, COL.panel, 18) }
      else if (after + h > H - M) { y = after; await need(h + 20); after = y; box(M, y, CW, h + 24, COL.panel, 18); after += 8 }
      g.save(); g.beginPath(); g.roundRect((W - w) / 2, after, w, h, 10); g.clip(); g.drawImage(im, (W - w) / 2, after, w, h); g.restore(); after += h + 18
    }
    y = after + 12
  }
  if (totals.length) {
    await need(110); text(t('total'), M, y + 24, { size: 25, weight: 700, color: COL.sand }); y += 52; const w = (CW - 28) / 3
    for (const [i, x] of totals.entries()) { if (i % 3 === 0 && i) { y += 66 } if (i % 3 === 0) await need(66); const q = M + (i % 3) * (w + 14); box(q, y, w, 54, COL.panel, 12); text(ltr(x.at.slice(0, 10)), q + 20, y + 28, { size: 21, color: COL.muted }); text(m(x.pnl), q + w - 20, y + 28, { size: 22, weight: 700, align: 'end', color: x.pnl > 0 ? COL.win : COL.loss }) }
  }
  await flush()
  return new File([pdf(pages)], `BOFLOW-JOURNAL-${p.key}.pdf`, { type: 'application/pdf' })
}

/** A minimal PDF: one full-page JPEG per A4 page. */
export function pdf(jpegs) {
  const enc = new TextEncoder(), out = [], at = []; let size = 0
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); size += b.length }
  const obj = (n, body, bin) => { at[n] = size; add(`${n} 0 obj\n${body}`); if (bin) { add('\nstream\n'); add(bin); add('\nendstream') } add('\nendobj\n') }
  add('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>')
  obj(2, `<</Type/Pages/Count ${jpegs.length}/Kids[${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`)
  jpegs.forEach((j, i) => {
    const n = 3 + i * 3, c = enc.encode('q 595.28 0 0 841.89 0 0 cm /I Do Q')
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`)
    obj(n + 1, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>`, j)
    obj(n + 2, `<</Length ${c.length}>>`, c)
  })
  const x = size, n = at.length
  add(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => String(at[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`)
  return new Blob(out)
}
