// Pure calculations: no DOM, no Electron. Covered by test/calc.test.mjs.
const cents = n => Math.round(n * 100)

export const inDay = (trades, day) => trades.filter(t => t.at.slice(0, 10) === day).sort((a, b) => a.at.localeCompare(b.at))
export const inMonth = (trades, month) => trades.filter(t => t.at.slice(0, 7) === month).sort((a, b) => a.at.localeCompare(b.at))

/** Share of the checklist that was ticked, 0..1; null when nothing was recorded. */
export function score(t) {
  if (t.checks?.length) return t.checks.filter(c => c.ok).length / t.checks.length
  if (typeof t.score === 'number') return t.score
  return typeof t.followed === 'boolean' ? +t.followed : null
}

export function summarize(trades) {
  const s = { win: { n: 0, sum: 0 }, loss: { n: 0, sum: 0 }, be: { n: 0, sum: 0 }, open: { n: 0, sum: 0 }, total: { n: 0, sum: 0 } }
  // A day total (t.total) is money without trades: it counts towards the net, never towards counts or win rate.
  for (const t of trades) { const k = t.total ? 'total' : t.result; s[k].n++; s[k].sum += cents(t.pnl || 0) }
  for (const k of Object.keys(s)) s[k].sum /= 100
  s.net = (cents(s.win.sum) + cents(s.loss.sum) + cents(s.total.sum)) / 100
  s.closed = s.win.n + s.loss.n + s.be.n
  const marks = trades.filter(t => !t.total).map(score).filter(x => x != null)
  s.score = marks.length ? marks.reduce((a, x) => a + x, 0) / marks.length : null
  s.winRate = s.closed ? s.win.n / s.closed : null
  return s
}

/** Reads a typed 24-hour time such as 14:30, 9.05, 930 or Persian digits; '' when it is not a time. */
export function parseTime(text) {
  const s = String(text).trim().replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660)
  const m = s.match(/^(\d{1,2})[:.](\d{2})$/) || s.match(/^(\d{1,2})(\d{2})$/) || s.match(/^(\d{1,2})()$/)
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return ''
  return `${m[1].padStart(2, '0')}:${m[2] || '00'}`
}
export const UNITS = ['lot', 'contract']
export const RISK_FREE = ['yes', 'no', 'na']

/** The amount is typed as a positive number; the result decides the sign. */
export const signedPnl = (result, amount) => result === 'win' ? Math.abs(amount) : result === 'loss' ? -Math.abs(amount) : 0

export function tradeErrors(t, amount, now = '9999') {
  const e = []
  if (t.at > now || t.exit > now) e.push('future')
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(t.at || '')) e.push('at')
  if (['win', 'loss', 'be'].includes(t.result) && (!t.exit || t.exit < t.at)) e.push('exit')
  if (!t.symbol) e.push('symbol')
  if (!(t.volume > 0) || !Number.isFinite(t.volume)) e.push('volume')
  if (!['win', 'loss', 'be', 'open'].includes(t.result)) e.push('result')
  if ((t.result === 'win' || t.result === 'loss') && !(amount > 0 && Number.isFinite(amount))) e.push('amount')
  if (['win', 'loss', 'be'].includes(t.result) && !RISK_FREE.includes(t.riskFree)) e.push('riskFree')
  if (typeof t.followed !== 'boolean') e.push('followed')
  if (typeof t.rushed !== 'boolean') e.push('rushed')
  if (!['good', 'bad'].includes(t.mood)) e.push('mood')
  return e
}

/** Compares results between disciplined and undisciplined trades. */
export function discipline(trades) {
  const closed = trades.filter(t => t.result !== 'open' && !t.total)
  const row = (key, fn) => { const s = summarize(closed.filter(fn)); return { key, n: s.closed, winRate: s.winRate, net: s.net } }
  const rows = [
    row('full', t => score(t) === 1), row('most', t => score(t) >= .5 && score(t) < 1), row('few', t => score(t) < .5),
    row('calm', t => !t.rushed), row('rushed', t => t.rushed),
    row('rfYes', t => t.riskFree === 'yes'), row('rfNo', t => t.riskFree === 'no'),
    row('moodGood', t => t.mood === 'good'), row('moodBad', t => t.mood === 'bad')
  ]
  const tags = [...new Set(closed.flatMap(t => t.tags || []))]
  return { rows, tags: tags.map(k => row(k, t => t.tags?.includes(k))).sort((a, b) => a.net - b.net) }
}

/** Donut segments as SVG stroke-dash values on a circle with pathLength 100. */
export function segments(parts, gap = 1) {
  const total = parts.reduce((a, p) => a + p.n, 0)
  const live = parts.filter(p => p.n > 0)
  let at = 0
  return live.map(p => {
    const full = p.n / total * 100
    const seg = { key: p.key, len: live.length === 1 ? 100 : Math.max(full - gap, 0.5), start: at }
    at += full
    return seg
  })
}

/** The part of each hour (0..1 of the whole trade) that a trade was open on its entry day. */
function hourShares(t) {
  const mins = s => +s.slice(11, 13) * 60 + +s.slice(14, 16), start = mins(t.at)
  const end = !t.exit ? start : t.exit.slice(0, 10) > t.at.slice(0, 10) ? 1440 : Math.max(mins(t.exit), start)
  const out = Array(24).fill(0)
  if (end === start) { out[Math.floor(start / 60)] = 1; return out }
  for (let h = 0; h < 24; h++) out[h] = Math.max(0, Math.min(end, (h + 1) * 60) - Math.max(start, h * 60)) / (end - start)
  return out
}

/**
 * Profit and loss per hour of the day. Each closed trade is spread over the hours it was open, in
 * proportion to time, so the 24 hours add up to the net result. Without money every trade weighs 1.
 */
export function hourStats(trades, money = true) {
  const st = Array.from({ length: 24 }, (_, h) => ({ h, gain: 0, loss: 0, ids: new Set(), wins: new Set() }))
  for (const t of trades) {
    if (t.result === 'open' || t.total) continue
    const v = t.result === 'be' ? 0 : money ? t.pnl : t.result === 'win' ? 1 : -1
    hourShares(t).forEach((p, h) => {
      if (!p) return
      st[h].ids.add(t); if (t.result === 'win') st[h].wins.add(t)
      if (v > 0) st[h].gain += v * p; else st[h].loss -= v * p
    })
  }
  return st.map(x => ({ ...x, net: cents(x.gain - x.loss) / 100, n: x.ids.size, won: x.wins.size }))
}

/** Best and worst 3-hour windows by net result, ignoring windows with too few trades. */
export function hourWindows(stats, width = 3, min = 5) {
  const all = []
  for (let h = 0; h + width <= 24; h++) {
    const w = stats.slice(h, h + width), n = new Set(w.flatMap(x => [...x.ids])).size
    if (n >= min) all.push({ from: h, to: h + width, n, wins: new Set(w.flatMap(x => [...x.wins])).size, net: cents(w.reduce((a, x) => a + x.gain - x.loss, 0)) / 100 })
  }
  all.sort((a, b) => b.net - a.net)
  return { best: all[0]?.net > 0 ? all[0] : null, worst: all.at(-1)?.net < 0 ? all.at(-1) : null, enough: all.length > 0 }
}

const niceStep = raw => { const mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw * (1 - 1e-9)) }
export function niceTicks(lo, hi, n = 4) {
  if (lo === hi) hi = lo + 1
  const step = niceStep((hi - lo) / n), a = Math.floor(lo / step + 1e-9), b = Math.ceil(hi / step - 1e-9)
  return Array.from({ length: b - a + 1 }, (_, i) => (a + i) * step)
}

/** Daily result and running total for a month, ending today (or at the last entry, if later). */
export function monthSeries(trades, month, today) {
  const list = inMonth(trades, month), days = monthCells(month).filter(Boolean), last = list.at(-1)?.at.slice(0, 10) || ''
  const end = [today, last].sort().at(-1)
  let cum = 0
  return days.filter(d => d <= end).map(d => {
    const s = summarize(inDay(list, d)); cum += cents(s.net)
    return { d, net: s.net, cum: cum / 100, n: s.closed, any: s.closed + s.total.n > 0 }
  })
}

const isTp2 = text => /^ریسک\s*[\u200c]?فری در تی\s*[\u200c]?پی [2۲]$/.test(text.trim())
/**
 * Up to 1.2 going risk-free at TP2 sat in the pre-entry checklist, although it happens after entry.
 * Moves it to its own answer and re-judges the checklist on what is left. Also renames the tick unit.
 */
export function upgrade(trades, checklist) {
  return {
    checklist: checklist.filter(c => !isTp2(c.text)),
    trades: trades.map(t => {
      const x = t.unit === 'tick' ? { ...t, unit: 'contract' } : t, old = x.checks?.find(c => isTp2(c.text))
      if (!old) return x
      const checks = x.checks.filter(c => c !== old)
      // An empty box could mean "not done" or "never got there", so only a tick is carried over.
      return { ...x, checks, followed: checks.length ? checks.every(c => c.ok) : x.followed, ...(old.ok && x.result !== 'open' ? { riskFree: 'yes' } : {}) }
    })
  }
}

/** Replaces the quick totals of the listed days. `rows`: [{ day, pnl }], where pnl null removes it. */
export function setDayTotals(trades, rows, newId) {
  const touched = new Set(rows.map(r => r.day))
  const kept = trades.filter(t => !(t.total && touched.has(t.at.slice(0, 10))))
  return [...kept, ...rows.filter(r => r.pnl).map(r => ({ id: newId(), total: true, at: r.day + 'T00:00', result: r.pnl > 0 ? 'win' : 'loss', pnl: r.pnl, symbol: '', tags: [], checks: [], shots: [], note: '' }))]
}

/** Price-scale style axis for the profit target. Positions are 0..100. */
export function targetScale(net, target) {
  const hi = Math.max(target, net), lo = Math.min(0, net)
  const raw = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw)
  const min = lo < 0 ? Math.floor(lo / step) * step : 0
  const max = Math.max(hi, Math.ceil(hi / step - 1e-9) * step)
  const pos = v => (v - min) / (max - min) * 100
  const ticks = []
  for (let i = Math.round(min / step); i * step <= max + step / 1e6; i++) ticks.push({ v: i * step, pos: pos(i * step) })
  return { ticks, zero: pos(0), now: pos(net), target: pos(target), share: net / target }
}

/** Monday-first cells for a month: null padding, then YYYY-MM-DD. */
export function monthCells(month) {
  const [y, m] = month.split('-').map(Number)
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
}

export const isWeekend = day => [0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay())

export function shiftDay(day, n) {
  const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

/** Builds what other people receive. Anything not opted into is left out entirely. */
export function sharePayload({ period, key, currency, trades, money, notes }) {
  return {
    v: 1, period, key, currency, money: !!money,
    // An open position would tell others what to trade right now, so only closed trades are shared.
    trades: trades.filter(t => t.result !== 'open' && (money || !t.total)).map(t => ({
      ...(t.total ? { total: true } : {}), at: t.at, exit: t.exit, symbol: t.symbol, side: t.side, result: t.result, followed: t.followed, score: score(t), rushed: t.rushed, riskFree: t.riskFree,
      ...(money ? { pnl: t.pnl, volume: t.volume, unit: t.unit } : {}),
      ...(notes ? { mood: t.mood, tags: t.tags, note: t.note } : {}),
      shots: []
    }))
  }
}
