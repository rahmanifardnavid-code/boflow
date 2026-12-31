import * as C from './calc.mjs'
import { t, setLang, getLang } from './i18n.mjs'
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)]
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const pad = n => String(n).padStart(2, '0')
const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }
const today = () => now().slice(0, 10)
const TAGS = ['fomo', 'revenge', 'fear', 'greed', 'doubt', 'tired', 'bored', 'others', 'calmT', 'confident', 'patient']
const newId = () => crypto.randomUUID()

let db, view = 'day', day = today(), hoursAll = false

// ---------- formatting ----------
const locale = () => getLang() === 'fa' ? 'fa-IR-u-ca-gregory-nu-latn' : 'en-GB'
const fmtDate = (d, o) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'))
const dayName = d => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const monthName = m => fmtDate(m + '-01', { month: 'long', year: 'numeric' })
const cash = (n, cur = db.settings.currency, sign = true) => {
  const s = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(n))
  return `<span class="num">${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${s}</span>`
}
const pct = x => x == null ? '—' : `<span class="num">${Math.round(x * 100)}%</span>`
/** Checklist heat, 0 to 100%: red, orange, yellow, white, blue, turquoise, green. */
const HEAT = [[229, 57, 53], [251, 140, 0], [253, 216, 53], [255, 255, 255], [66, 153, 240], [38, 208, 206], [46, 194, 90]]
const heat = p => { const x = p * (HEAT.length - 1), i = Math.min(Math.floor(x), HEAT.length - 2); return `rgb(${HEAT[i].map((v, k) => Math.round(v + (HEAT[i + 1][k] - v) * (x - i))).join(',')})` }
const scoreHtml = x => {
  const p = C.score(x), miss = (x.checks || []).filter(c => !c.ok).map(c => c.text)
  return p == null ? '—' : `<span class="score" ${miss.length ? `data-tip="${esc(t('missing', miss.join('، ')))}"` : ''}><i><b style="width:${Math.max(p * 100, 6)}%;background:${heat(p)}"></b></i>${pct(p)}</span>`
}
const tagName = k => TAGS.includes(k) ? t(k) : esc(k)
const avatar = (src, name, cls = '') => src ? `<img class="ava ${cls}" src="${src}" alt="">` : `<span class="ava ${cls}">${esc([...(name || '؟')][0])}</span>`
const btn = (act, label, cls = '', attrs = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${label}</button>`

// ---------- saving & feedback ----------
let toastTimer
function toast(m) { const e = $('#toast'); e.textContent = m; e.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => e.hidden = true, 4000) }
const errText = e => t('eGen', e.message)
async function persist() { await desk.save(db) }

const dlg = $('#dlg')
let onDialogClose = null
function openDialog(html, { wide = false, onClose = null } = {}) {
  dlg.className = wide ? 'wide' : ''; dlg.innerHTML = html; onDialogClose = onClose
  if (!dlg.open) dlg.showModal()
}
dlg.addEventListener('close', () => { const f = onDialogClose; onDialogClose = null; dlg.innerHTML = ''; f?.() })
function ask(text, yes) {
  return new Promise(res => {
    const d = document.createElement('dialog')
    d.innerHTML = `<div class="dbody" style="padding-top:20px"><p>${text}</p></div><form method="dialog" class="dfoot"><button class="btn main" value="y">${yes}</button><button class="btn" value="n" autofocus>${t('cancel')}</button></form>`
    d.addEventListener('close', () => { res(d.returnValue === 'y'); d.remove() })
    document.body.append(d); d.showModal()
  })
}

// ---------- shared pieces ----------
function donut(title, trades, cur, money = true) {
  const s = C.summarize(trades), keys = ['win', 'loss', 'be']
  const segs = C.segments(keys.map(k => ({ key: k, n: s[k].n })))
  const desc = keys.map(k => `${t(k)} ${s[k].n}`).join('، ')
  return `<section><h2>${title}</h2><div class="donut"><div class="ring">
    <svg viewBox="0 0 120 120" role="img" aria-label="${title}: ${desc}">
      ${segs.length ? '' : '<circle class="c-none" cx="60" cy="60" r="50"/>'}
      ${segs.map(g => `<circle class="c-${g.key}" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${g.len} ${100 - g.len}" stroke-dashoffset="${-g.start}" data-tip="${esc(`${t(g.key)}: ${s[g.key].n} ${t('trades')}، ${Math.round(s[g.key].n / s.closed * 100)}%`)}"/>`).join('')}
    </svg>
    <div class="mid">${s.closed + s.total.n ? `${money ? `<strong>${cash(s.net, cur)}</strong>` : `<strong>${pct(s.winRate)}</strong>`}<span class="muted small"><bdi>${s.closed}</bdi> ${t('trades')}</span>` : `<span class="muted small">${t('none')}</span>`}</div></div>
    ${keyHtml(s, cur, money)}</div></section>`
}
const keyHtml = (s, cur, money) => `<div class="key">
      ${['win', 'loss', 'be'].map(k => `<div><i class="dot d-${k}"></i><span>${t(k)} <span class="muted">(${s[k].n})</span></span>${money && k !== 'be' ? cash(s[k].sum, cur) : '<span></span>'}</div>`).join('')}
      ${s.open.n ? `<div><i class="dot d-open"></i><span>${t('open')} <span class="muted">(${s.open.n})</span></span><span></span></div>` : ''}
      ${s.total.n ? `<div><i class="dot d-total"></i><span>${t('total')} <span class="muted">(${s.total.n})</span></span>${money ? cash(s.total.sum, cur) : ''}</div>` : ''}
      <div class="muted"><span></span><span>${t('winRate')}</span>${pct(s.winRate)}</div>
      ${s.score == null ? '' : `<div class="muted"><span></span><span>${t('avgScore')}</span>${pct(s.score)}</div>`}</div>`
const span = x => `${x.at.slice(11, 16)}–${x.exit ? (x.exit.slice(0, 10) === x.at.slice(0, 10) ? '' : x.exit.slice(5, 10) + ' ') + x.exit.slice(11, 16) : '…'}`
const R = { in: 47, base: 76, out: 105 }
/** Path of one hour's wedge between two radii; hour 0 starts at the top. */
function wedge(h, r0, r1) {
  const p = (r, deg) => { const a = deg * Math.PI / 180; return `${(130 + Math.sin(a) * r).toFixed(2)} ${(130 - Math.cos(a) * r).toFixed(2)}` }, a = h * 15 + 0.7, b = h * 15 + 14.3
  return `M${p(r0, a)}A${r0} ${r0} 0 0 1 ${p(r0, b)}L${p(r1, b)}A${r1} ${r1} 0 0 0 ${p(r1, a)}Z`
}
const hourLabel = h => `<span class="num">${pad(h)}:00–${pad(h + 1)}:00</span>`
/** 24-hour ring: profit grows outwards from the middle line, loss grows inwards. */
function clock(title, trades, cur, money = true) {
  const s = C.summarize(trades), st = C.hourStats(trades, money), max = Math.max(...st.map(x => Math.max(x.gain, x.loss))) || 1
  const len = v => v / max * (R.out - R.base), mid = (r, deg) => [130 + Math.sin(deg * Math.PI / 180) * r, 130 - Math.cos(deg * Math.PI / 180) * r]
  const desc = st.filter(x => x.n).map(x => `${pad(x.h)}:00 ${x.won}/${x.n}`).join('، ') || t('none')
  const total = s.closed + s.total.n ? `<strong>${money ? cash(s.net, cur) : pct(s.winRate)}</strong><span class="muted small"><bdi>${s.closed}</bdi> ${t('trades')}</span>` : `<span class="muted small">${t(s.open.n ? 'open' : 'none')}</span>`
  const info = x => `<b class="hr">${hourLabel(x.h)}</b>${x.n ? `<strong>${money ? cash(x.net, cur) : pct(x.won / x.n)}</strong><span class="small">${t('wonOf', x.won, x.n)}</span>` : `<span class="muted small">${t('none')}</span>`}`
  return `<section>${title ? `<h2>${title}</h2>` : ''}<div class="donut"><div class="clock"><svg viewBox="0 0 260 260" role="img" aria-label="${esc(`${title || t('hours')}: ${desc}`)}">
      ${st.map(x => `<path class="face" d="${wedge(x.h, R.in, R.out)}"/>${x.gain ? `<path class="f-win" d="${wedge(x.h, R.base + .8, R.base + .8 + Math.max(len(x.gain) - .8, .8))}"/>` : ''}${x.loss ? `<path class="f-loss" d="${wedge(x.h, R.base - .8 - Math.max(len(x.loss) - .8, .8), R.base - .8)}"/>` : ''}`).join('')}
      <circle class="base" cx="130" cy="130" r="${R.base}"/>
      ${[0, 3, 6, 9, 12, 15, 18, 21].map(h => { const [x, y] = mid(118, h * 15); return `<text x="${x}" y="${y}">${pad(h)}</text>` }).join('')}
      ${st.map(x => `<path class="hit" d="${wedge(x.h, R.in, R.out)}" data-hour="${x.h}" data-info="${esc(info(x))}"/>`).join('')}
    </svg><div class="mid" data-total="${esc(total)}">${total}</div></div>${keyHtml(s, cur, money)}</div></section>`
}
function hoursHtml(all) {
  // Day totals have no hours, so they stay out of this ring altogether.
  const list = all.filter(x => !x.total)
  const { best, worst, enough } = C.hourWindows(C.hourStats(list))
  const line = (k, x) => `<p>${t(k, `<span class="num">${pad(x.from)}:00–${pad(x.to)}:00</span>`, x.wins, x.n, cash(x.net))}</p>`
  return `<section><div class="row"><h2>${t('hours')}</h2>${[[false, 'hMonth'], [true, 'hAll']].map(([v, k]) => btn('hours', t(k), v === hoursAll ? '' : 'quiet', `data-v="${v}" aria-pressed="${v === hoursAll}"`)).join('')}</div>
    ${clock('', list, db.settings.currency)}
    <p class="muted small">${t('hoursSub')}</p>${enough ? (best ? line('bestWin', best) : '') + (worst && worst !== best ? line('worstWin', worst) : '') : `<p class="muted">${t('fewHours')}</p>`}</section>`
}
const outcome = (x, cur, money = true) => `<span class="pl"><i class="dot d-${x.result}"></i>${money && (x.result === 'win' || x.result === 'loss') ? cash(x.pnl, cur) : t(x.result)}</span>`

/** Running total for the month as a line, with each day's result as bars on the same dates. */
function growth(month) {
  const s = C.monthSeries(db.trades, month, today()), all = C.monthCells(month).filter(Boolean), cur = db.settings.currency
  if (!s.some(x => x.any)) return ''
  const small = matchMedia('(max-width: 760px)').matches, L = small ? 46 : 58, W = small ? 470 : 1000, right = small ? 70 : 74, top = 14, h1 = 150, y2 = top + h1 + 26, h2 = 74, cw = (W - L - right) / all.length, x = i => L + cw * (i + .5)
  const scale = (vals, y, h, n) => { const k = C.niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), n), lo = k[0], hi = k.at(-1); return { k, f: v => y + h - (v - lo) / (hi - lo) * h } }
  const a = scale(s.map(p => p.cum), top, h1, 4), b = scale(s.map(p => p.net), y2, h2, 2), last = s.at(-1)
  const short = v => (v < 0 ? '−' : '') + (Math.abs(v) >= 1000 ? +(Math.abs(v) / 1000).toFixed(2) + 'k' : +Math.abs(v).toFixed(2))
  const plain = n => `\u2066${n < 0 ? '−' : n > 0 ? '+' : ''}${new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(Math.abs(n))}\u2069`
  const grid = q => q.k.map(v => `<line class="${v ? 'gl' : 'zero'}" x1="${L}" x2="${W - right}" y1="${q.f(v)}" y2="${q.f(v)}"/><text x="${L - 8}" y="${q.f(v)}" text-anchor="end">${short(v)}</text>`).join('')
  const pts = s.map((p, i) => `${x(i).toFixed(1)} ${a.f(p.cum).toFixed(1)}`), bw = Math.min(cw * .72, 20)
  return `<section><h2>${t('growth', monthName(month))}</h2><p class="muted small">${t('growthSub')}</p><svg class="growth" viewBox="0 0 ${W} ${y2 + h2 + 24}" role="img" aria-label="${t('growth', monthName(month))}: ${esc(s.filter(p => p.any).map(p => `${+p.d.slice(8)}: ${p.net}`).join('، '))}">
    ${grid(a)}${grid(b)}
    ${s.map((p, i) => p.net ? `<rect class="${p.net > 0 ? 'f-win' : 'f-loss'}" x="${x(i) - bw / 2}" width="${bw}" y="${Math.min(b.f(p.net), b.f(0))}" height="${Math.max(Math.abs(b.f(p.net) - b.f(0)), 1.5)}" rx="2"/>` : '').join('')}
    <polyline points="${pts.join(',')}"/>
    ${s.map((p, i) => p.any ? `<circle cx="${x(i)}" cy="${a.f(p.cum)}" r="${small ? 3 : 4}"/>` : '').join('')}
    <text class="end" x="${x(s.length - 1) + 10}" y="${a.f(last.cum)}" text-anchor="start">${plain(last.cum).replace('.00', '')}</text>
    ${all.map((d, i) => i % (small ? 5 : 2) ? '' : `<text x="${x(i)}" y="${y2 + h2 + 14}" text-anchor="middle">${i + 1}</text>`).join('')}
    ${s.map((p, i) => `<rect class="col" x="${x(i) - cw / 2}" width="${cw}" y="${top}" height="${y2 + h2 - top}" data-act="goday" data-d="${p.d}" data-tip="${esc(`${fmtDate(p.d, { weekday: 'long', day: 'numeric', month: 'long' })}، ${t('dayNet')}: ${plain(p.net)}، ${t('cumNet')}: ${plain(p.cum)}`)}"/>`).join('')}
  </svg></section>`
}
/** The PDF: dark and warm, made to be read on a phone or in a chat. */
function reportHtml(p, title, who) {
  const s = C.summarize(p.trades), cur = p.currency, shown = p.trades.filter(x => !x.total), totals = p.trades.filter(x => x.total)
  const tile = (label, v) => `<div><span>${label}</span><b>${v}</b></div>`
  const tone = p.money ? (s.net > 0 ? 'up' : s.net < 0 ? 'down' : '') : ''
  return `<div class="rp">
    <header><img src="bull.png" alt=""><div><img src="wordmark.png" alt="BOFLOW"><span>JOURNAL</span></div><div class="ttl"><h1>${esc(title)}</h1><p>${esc(who)}</p></div></header>
    <div class="hero ${tone}"><div class="net"><span>${t(p.money ? 'netResult' : 'winRate')}</span><strong>${p.money ? cash(s.net, cur) : pct(s.winRate)}</strong></div>
      ${tile(t('closedTrades'), s.closed)}${p.money ? tile(t('winRate'), pct(s.winRate)) : ''}${tile(t('avgScore'), pct(s.score))}</div>
    <div class="charts">${p.period === 'day' ? clock(t('clock'), shown, cur, p.money) : donut(t('results'), p.trades, cur, p.money) + clock(t('hours'), shown, cur, p.money)}</div>
    ${p.period === 'month' && p.money ? growth(p.key) : ''}
    ${shown.length ? `<h2>${t('tradeList')}</h2>` : ''}
    ${shown.map(x => `<article class="${x.result}"><div class="line"><b class="num sym">${esc(x.symbol)}</b><span class="pill">${t(x.side)}</span>${p.money ? `<span class="soft"><span class="num">${x.volume}</span> ${t(x.unit || 'lot')}</span>` : ''}
        <span class="soft num">${p.period === 'month' ? x.at.slice(0, 10) + '  ' : ''}${span(x)}</span><span class="grow"></span><strong class="res">${p.money && x.result !== 'be' ? cash(x.pnl, cur) : t(x.result)}</strong></div>
      <div class="line facts"><span>${t('checklist')} ${scoreHtml(x)}</span><span>${t(x.rushed ? 'rushed' : 'calm')}</span>${['yes', 'no'].includes(x.riskFree) ? `<span>${t(x.riskFree === 'yes' ? 'rfYes' : 'rfNo')}</span>` : ''}${x.mood ? `<span>${t(x.mood === 'good' ? 'moodGood' : 'moodBad')}</span>` : ''}${(x.tags || []).map(k => `<span class="pill">${tagName(k)}</span>`).join('')}</div>
      ${x.note ? `<p>${esc(x.note)}</p>` : ''}${x.shots.map(i => `<img class="shot" src="${i}" alt="">`).join('')}</article>`).join('')}
    ${totals.length ? `<h2>${t('total')}</h2><div class="tot">${totals.map(x => `<div class="${x.result}"><span class="num">${x.at.slice(0, 10)}</span><strong class="res">${cash(x.pnl, cur)}</strong></div>`).join('')}</div>` : ''}
  </div>`
}

// ---------- frame ----------
function renderTop() {
  const { profile: p, settings: { target, currency } } = db
  const net = C.summarize(target.period === 'day' ? C.inDay(db.trades, today()) : C.inMonth(db.trades, today().slice(0, 7))).net
  const s = C.targetScale(net, target.amount), a = Math.min(s.zero, s.now), w = Math.abs(s.now - s.zero)
  $('#top').innerHTML = `<button class="who" data-act="go" data-v="settings">${avatar(p.avatar && desk.shotUrl(p.avatar), p.name)}<span><b>${esc(p.name) || t('yourName')}</b><span class="muted small">${esc(p.bio) || (p.name ? '' : t('setProfile'))}</span></span></button>
  <div class="target"><div class="target-head"><span>${t(target.period === 'day' ? 'targetDay' : 'targetMonth')}: <strong>${t('ofTarget', cash(net, currency), cash(target.amount, currency, false))}</strong></span>
    <span class="muted">${net >= target.amount ? t('reached') : t('left', cash(target.amount - net, currency, false))} (${pct(s.share)})</span></div>
    <div class="scale"><div class="rail"></div><div class="fill" style="left:${a}%;width:${w}%;background:var(--${net < 0 ? 'loss' : 'win'})"></div>
    ${s.ticks.map(k => `<span class="tick" style="left:${k.pos}%">${k.v < 0 ? '−' : ''}${Math.abs(k.v) >= 1000 ? +(Math.abs(k.v) / 1000).toFixed(2) + 'k' : +Math.abs(k.v).toFixed(2)}</span>`).join('')}
    <i class="goal" style="left:${s.target}%"></i><i class="now" style="left:${s.now}%"></i></div></div>`
}
function render() {
  renderTop()
  $('#nav').innerHTML = ['day', 'month', 'settings'].map(v => `<button data-act="go" data-v="${v}" ${v === view ? 'aria-current="page"' : ''}>${t(v)}</button>`).join('') + '<span class="brand muted small">BOFLOW JOURNAL</span>'
  views[view]()
}

// ---------- pages ----------
const views = {
  day() {
    const list = C.inDay(db.trades, day), mon = C.inMonth(db.trades, day.slice(0, 7))
    $('#main').innerHTML = `<div class="bar">${btn('shift', '‹', '', `data-n="-1" aria-label="${t('prev')}"`)}<h1>${dayName(day)}</h1>${btn('shift', '›', '', `data-n="1" aria-label="${t('next')}"`)}
      ${day === today() ? '' : btn('today', t('today'))}<span class="grow"></span>${list.some(x => x.result !== 'open') ? btn('share', t('share')) : ''}${btn('past', t('past'))}${btn('add', t('addTrade'), 'main')}</div>
      <div class="donuts">${clock(t('clock'), list)}${donut(monthName(day.slice(0, 7)), mon)}</div>
      ${growth(day.slice(0, 7))}
      ${list.length ? `<table><thead><tr>${['inOut', 'symbol', 'side', 'volume', 'result', 'checklist', 'rush', 'mood', 'shots'].map(k => `<th>${t(k)}</th>`).join('')}</tr></thead><tbody>
      ${list.map(x => x.total ? `<tr data-act="past" tabindex="0"><td colspan="4" class="muted">${t('total')}</td><td colspan="5">${outcome(x)}</td></tr>` : `<tr data-act="edit" data-id="${x.id}" tabindex="0"><td><span class="num">${span(x)}</span></td><td><b class="num">${esc(x.symbol)}</b></td><td>${t(x.side)}</td><td><span class="num">${x.volume}</span> <span class="muted small">${t(x.unit || 'lot')}</span></td><td>${outcome(x)}${x.result === 'open' ? ` ${btn('closetrade', t('closeTrade'), 'mini', `data-id="${x.id}"`)}` : ''}</td>
        <td>${scoreHtml(x)}</td><td data-l="${t('rush')}:" class="${x.rushed ? 'no' : ''}">${t(x.rushed ? 'yes' : 'no')}</td><td>${t(x.mood)} ${x.tags.map(k => `<span class="tag">${tagName(k)}</span>`).join('')}</td>
        <td>${x.shots.map(s => `<img class="thumb" src="${desk.shotUrl(s)}" data-act="zoom" alt="${t('shots')}">`).join(' ')}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${t('emptyDay')}</p>`}`
  },
  month() {
    const m = day.slice(0, 7), list = C.inMonth(db.trades, m), d = C.discipline(list)
    const rows = [...d.rows, ...d.tags]
    $('#main').innerHTML = `<div class="bar">${btn('shiftm', '‹', '', `data-n="-1" aria-label="${t('prev')}"`)}<h1>${monthName(m)}</h1>${btn('shiftm', '›', '', `data-n="1" aria-label="${t('next')}"`)}<span class="grow"></span>${list.some(x => x.result !== 'open') ? btn('share', t('share')) : ''}</div>
      <div class="donuts"><div>${donut(t('thisMonth'), list)}${db.trades.length ? hoursHtml(hoursAll ? db.trades : list) : ''}</div>${list.length ? `<section><h2>${t('disc')}</h2><p class="muted small">${t('discSub')}</p><table class="tight"><thead><tr>${['group', 'count', 'winRate', 'net'].map(k => `<th>${t(k)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr><td>${S_(r.key)}</td><td>${r.n}</td><td>${pct(r.winRate)}</td><td>${r.n ? cash(r.net) : '—'}</td></tr>`).join('')}</tbody></table></section>` : ''}</div>
            ${growth(m)}
      <div class="cal">${Array.from({ length: 7 }, (_, i) => `<div class="wd">${fmtDate(`2024-01-0${i + 1}`, { weekday: 'short' })}</div>`).join('')}
      ${C.monthCells(m).map(c => {
        if (!c) return '<span></span>'
        const s = C.summarize(C.inDay(list, c)), n = s.closed + s.open.n, any = s.closed + s.total.n
        return `<button data-act="goday" data-d="${c}" class="${c === today() ? 'today' : ''} ${any ? s.net > 0 ? 'up' : s.net < 0 ? 'down' : 'flat' : ''}"><span class="d">${+c.slice(8)}${n ? ` (${n})` : ''}</span><span class="v">${any ? cash(matchMedia('(max-width: 760px)').matches ? Math.round(s.net) : s.net) : ''}</span></button>`
      }).join('')}</div>`
  },
  settings() {
    const { profile: p, settings: s } = db, seg = (n, v, o) => segHtml(n, v, o)
    $('#main').innerHTML = `<div class="bar"><h1 style="margin:0">${t('settings')}</h1></div><form id="sform">
      <section class="form"><h2>${t('profile')}</h2><div class="row">${avatar(p.avatar && desk.shotUrl(p.avatar), p.name)}${btn('avatar', t('photo'))}</div>
        <div class="g2">${field('name', 'name', p.name, 'maxlength="60"')}${field('bio', 'bio', p.bio, 'maxlength="120"')}</div></section>
      <section class="form"><h2>${t('target')}</h2><div class="g3">${field('amount', 'targetAmount', s.target.amount, 'type="number" min="1" step="any" required dir="ltr"')}
        <div><span class="lab">${t('period')}</span>${seg('period', s.target.period, [['day', t('perDay')], ['month', t('perMonth')]])}</div>
        <label class="f"><span>${t('currency')}</span><select name="currency">${['USD', 'GBP', 'EUR'].map(c => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div></section>
      <section class="form"><h2>${t('checklist')}</h2><p class="muted small">${t('checklistHint')}</p><div class="items">${s.checklist.map(itemRow).join('')}</div><div>${btn('additem', t('addItem'))}</div></section>
      <section class="form"><h2>${t('language')}</h2>${seg('lang', s.lang, [['fa', 'فارسی'], ['en', 'English']])}</section>
      <p class="err" id="serr"></p><button class="btn main">${t('save')}</button></form>
      <section class="form" style="margin-top:32px"><h2>${t('backup')}</h2><p class="muted small">${t(desk.web ? 'backupHintPhone' : 'backupHint')}</p><div class="row">${btn('export', t('export'))}${btn('import', t('import'))}</div></section>`
    $('#sform').onsubmit = saveSettings
  }
}
const S_ = k => TAGS.includes(k) ? t(k) : ['full', 'most', 'few', 'calm', 'rushed', 'moodGood', 'moodBad', 'rfYes', 'rfNo'].includes(k) ? t(k) : esc(k)
const field = (n, label, v, attrs = '') => `<label class="f" data-f="${n}"><span>${t(label)}</span><input name="${n}" value="${esc(v)}" ${attrs}></label>`
const segHtml = (n, v, opts) => `<div class="seg" role="radiogroup">${opts.map(([k, l]) => `<label><input type="radio" name="${n}" value="${k}" ${String(v) === String(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`
const itemRow = c => `<div class="row" data-item="${esc(c.id)}"><input value="${esc(c.text)}" maxlength="120" aria-label="${t('itemText')}" placeholder="${t('itemText')}">${btn('delitem', t('del'), 'quiet')}</div>`

async function saveSettings(e) {
  e.preventDefault()
  const f = e.target, s = db.settings
  db.profile.name = f.name.value.trim(); db.profile.bio = f.bio.value.trim()
  s.target = { amount: +f.amount.value, period: f.period.value }; s.currency = f.currency.value; s.lang = f.lang.value
  s.checklist = $$('[data-item]', f).map(r => ({ id: r.dataset.item, text: $('input', r).value.trim() })).filter(c => c.text)
  await persist(); setLang(s.lang)
  render(); toast(t('saved'))
}

// ---------- trade form ----------
let draft
/** Date plus a typed 24-hour time: the built-in time box follows Windows and may show AM/PM. */
const when = (n, dateLabel, v) => `<label class="f" data-f="${n}"><span>${t(dateLabel)}</span><input name="${n}D" type="date" dir="ltr" value="${(v || '').slice(0, 10)}"></label>${[['H', 11], ['M', 14]].map(([k, i]) => `<label class="f" data-f="${n}"><span>${t(n + k)}</span><input name="${n}${k}" class="time" dir="ltr" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="--" value="${(v || '').slice(i, i + 2)}"></label>`).join('')}`
const readWhen = (f, n) => { const d = f[n + 'D'].value, h = f[n + 'H'].value && f[n + 'M'].value && C.parseTime(`${f[n + 'H'].value}:${f[n + 'M'].value.padStart(2, '0')}`); return d && h ? `${d}T${h}` : '' }
function tradeDialog(id, closing = false) {
  const old = db.trades.find(x => x.id === id), last = db.trades.findLast(x => !x.total)
  draft = old ? structuredClone(old) : { id: newId(), at: day === today() ? now() : day + 'T09:00', symbol: '', side: 'buy', volume: last?.volume ?? '', unit: last?.unit || 'lot', result: 'open', pnl: 0, checks: db.settings.checklist.map(c => ({ text: c.text, ok: false })), followed: undefined, rushed: undefined, mood: undefined, tags: [], note: '', shots: [] }
  if (closing) { draft.exit = now(); draft.result = '' }
  draft.added = []; draft.removed = []
  const x = draft, custom = x.tags.filter(k => !TAGS.includes(k))
  openDialog(`<form id="tform" novalidate><div class="dhead"><h1>${t(old ? 'editTrade' : 'addTrade')}</h1></div><div class="dbody">
    <div class="entry">${field('symbol', 'symbol', x.symbol, 'dir="ltr" list="syms" maxlength="20" autocomplete="off"')}<div data-f="volume"><span class="lab">${t('volumeIn')}</span><div class="vol"><input name="volume" value="${esc(x.volume)}" type="number" min="0" step="any" dir="ltr" aria-label="${t('volumeIn')}">${segHtml('unit', x.unit || 'lot', C.UNITS.map(u => [u, t(u)]))}</div></div></div>
    <datalist id="syms">${[...new Set(db.trades.map(y => y.symbol).filter(Boolean))].map(s => `<option value="${esc(s)}">`).join('')}</datalist>
    <div class="row" style="gap:24px"><div><span class="lab">${t('side')}</span>${segHtml('side', x.side, [['buy', t('buy')], ['sell', t('sell')]])}</div>
      <div data-f="result"><span class="lab">${t('result')}</span>${segHtml('result', x.result, [['open', t('resOpen')], ['win', t('resWin')], ['loss', t('resLoss')], ['be', t('resBe')]])}</div></div>
    <div class="times">${when('at', 'date', x.at)}</div>
    <div class="times" id="closing">${when('exit', 'exitDate', x.exit)}<div id="amt">${field('amount', 'amount', x.pnl ? Math.abs(x.pnl) : '', 'type="number" min="0" step="any" dir="ltr"')}</div></div>
    <div data-f="riskFree" id="rf"><span class="lab">${t('riskFreeQ')}</span>${segHtml('riskFree', x.riskFree, [['yes', t('yes')], ['no', t('no')], ['na', t('naTp2')]])}</div>
    <div data-f="followed"><span class="lab">${t(x.checks.length ? 'ticks' : 'followedQ')}</span>${x.checks.length ? `<div class="checks">${x.checks.map((c, i) => `<label><input type="checkbox" name="chk" value="${i}" ${c.ok ? 'checked' : ''}>${esc(c.text)}</label>`).join('')}</div><div class="heat" role="img"><div id="fill"><span></span></div></div>` : segHtml('followed', x.followed, [['true', t('yes')], ['false', t('no')]])}</div>
    <div class="row" style="gap:24px"><div data-f="rushed"><span class="lab">${t('rushedQ')}</span>${segHtml('rushed', x.rushed, [['false', t('no')], ['true', t('yes')]])}</div>
      <div data-f="mood"><span class="lab">${t('moodQ')}</span>${segHtml('mood', x.mood, [['good', t('good')], ['bad', t('bad')]])}</div></div>
    <div class="chips">${TAGS.map(k => `<label><input type="checkbox" name="tag" value="${k}" ${x.tags.includes(k) ? 'checked' : ''}><span>${t(k)}</span></label>`).join('')}</div>
    ${field('custom', 'customTag', custom.join('، '), 'maxlength="120"')}
    <label class="f"><span>${t('note')}</span><textarea name="note" maxlength="4000">${esc(x.note)}</textarea></label>
    <div><span class="lab">${t('shots')}</span><div class="row">${desk.web ? btn('pickshot', t('pickPhone')) : `${btn('capture', t('capture'))}${btn('pickshot', t('pick'))}<span class="muted small">${t('pasteHint')}</span>`}</div><div class="shots" id="shots" style="margin-top:8px"></div></div>
    <p class="err" id="terr"></p></div>
    <div class="dfoot"><button class="btn main">${t('save')}</button>${btn('cancel', t('cancel'))}<span class="grow"></span>${old ? btn('deltrade', t('del'), 'quiet') : ''}</div></form>`,
    { onClose: () => { if (draft) draft.added.forEach(n => desk.shotDelete(n)); draft = null } })
  const f = $('#tform'), amt = () => { const r = f.result.value; if (r === 'open') f.exitD.value = f.exitH.value = f.exitM.value = ''; $('#rf').hidden = r === 'open'; $('#amt').hidden = r !== 'win' && r !== 'loss'; const a = readWhen(f, 'at'); if (r && r !== 'open' && !f.exitD.value && !f.exitH.value) { const n = now(); f.exitD.value = f.atD.value; if (a.slice(0, 10) === today() && a <= n) { f.exitH.value = n.slice(11, 13); f.exitM.value = n.slice(14, 16) } } $('#amt span').textContent = t(r === 'loss' ? 'amountLoss' : 'amountWin') + ` (${db.settings.currency})` }
  const warm = () => {
    if (!$('#fill')) return
    const boxes = $$('[name=chk]', f), p = boxes.filter(b => b.checked).length / boxes.length, label = Math.round(p * 100) + '%'
    $('#fill').style.width = p * 100 + '%'; $('#fill span').textContent = label
    $('.heat', f).setAttribute('aria-label', `${t('checklist')}: ${label}`)
  }
  warm()
  f.addEventListener('change', e => { if (e.target.name === 'chk') warm() })
  f.addEventListener('change', e => { if (e.target.matches('.time') && e.target.value.length === 1) e.target.value = '0' + e.target.value; amt() }); f.addEventListener('input', e => {
    const i = e.target, g = i.closest('[data-f]'); if (g) $$(`[data-f="${g.dataset.f}"]`, f).forEach(d => d.classList.remove('bad'))
    // Typing an exit means the trade is no longer open, however short it was: ask for its result.
    if (/^exit/.test(i.name) && i.value && f.result.value === 'open') { $('[name=result]:checked', f).checked = false; amt() }
    // Two digits in the hour box move on to the minutes.
    if (/^(at|exit)H$/.test(i.name) && i.value.length === 2) { const m = f[i.name.replace('H', 'M')]; m.focus(); m.select() }
  }); amt(); drawShots(); f.symbol.focus()
  f.onsubmit = saveTrade
}
// ---------- quick totals for past days ----------
let pastDays = 14
function pastDialog() {
  pastDays = 14
  // Opened from an older day: list far enough back to include it.
  while (C.shiftDay(today(), 1 - pastDays) > day && pastDays < 366) pastDays += 14
  openDialog(`<form id="pform" novalidate><div class="dhead"><h1>${t('pastTitle')}</h1></div><div class="dbody"><p class="muted small">${t('pastHint')}</p><div id="plist"></div><div>${btn('older', t('older'))}</div><p class="err" id="perr"></p></div>
    <div class="dfoot"><button class="btn main">${t('save')}</button>${btn('cancel', t('cancel'))}</div></form>`)
  drawPast(new Map())
  $('#pform').onsubmit = async e => {
    e.preventDefault()
    const rows = []
    for (const [d, v] of readPast()) {
      const n = v.amount === '' && !v.bad ? 0 : Number(v.amount)
      if (v.bad || !Number.isFinite(n) || n < 0) return void ($('#perr').textContent = t('badAmount', dayName(d)))
      rows.push({ day: d, pnl: n ? C.signedPnl(v.side, n) : null })
    }
    const before = db.trades; db.trades = C.setDayTotals(before, rows, newId)
    try { await persist() } catch (x) { db.trades = before; return void ($('#perr').textContent = errText(x)) }
    dlg.close(); render(); toast(t('saved'))
  }
}
const readPast = () => new Map($$('#plist [data-day]').map(r => { const i = $('input[type=number]', r); return [r.dataset.day, { amount: i.value, bad: i.validity.badInput, side: $('input[type=radio]:checked', r).value }] }))
function drawPast(typed) {
  const busy = new Set(db.trades.filter(x => !x.total).map(x => x.at.slice(0, 10)))
  const days = Array.from({ length: pastDays }, (_, i) => C.shiftDay(today(), -i))
    // Markets are closed at weekends; a total entered there earlier stays reachable.
    .filter(d => !busy.has(d) && (!C.isWeekend(d) || db.trades.some(x => x.total && x.at.slice(0, 10) === d)))
  $('#plist').innerHTML = days.map(d => {
    const old = db.trades.find(x => x.total && x.at.slice(0, 10) === d), v = typed.get(d) || { amount: old ? Math.abs(old.pnl) : '', side: old?.result || 'win' }
    return `<div class="pday" data-day="${d}"><span>${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span>${segHtml('p' + d, v.side, [['win', t('win')], ['loss', t('loss')]])}<input type="number" min="0" step="any" dir="ltr" value="${esc(v.amount)}" placeholder="0" aria-label="${t('amount')} ${dayName(d)}"></div>`
  }).join('')
}
function drawShots() { const b = $('#shots'); if (b && draft) b.innerHTML = draft.shots.map(s => `<figure><img src="${desk.shotUrl(s)}" data-act="zoom" alt="${t('shots')}"><button type="button" data-act="rmshot" data-n="${s}" aria-label="${t('removeImg')}">×</button></figure>`).join('') }
function addShots(names) { if (draft) { draft.shots.push(...names); draft.added.push(...names); drawShots() } else names.forEach(n => desk.shotDelete(n)) }
async function saveTrade(e) {
  e.preventDefault()
  const f = e.target, bool = v => v === 'true' ? true : v === 'false' ? false : undefined, amount = parseFloat(f.amount.value), { added, removed, ...x } = draft
  Object.assign(x, { at: readWhen(f, 'at'), exit: f.result.value === 'open' ? null : readWhen(f, 'exit'), unit: f.unit.value, riskFree: f.result.value === 'open' ? undefined : f.riskFree.value, symbol: f.symbol.value.trim().toUpperCase(), side: f.side.value, volume: parseFloat(f.volume.value), result: f.result.value, rushed: bool(f.rushed.value), mood: f.mood.value, note: f.note.value.trim(),
    tags: [...$$('[name=tag]:checked', f).map(i => i.value), ...new Set(f.custom.value.split(/[,،]/).map(s => s.trim().slice(0, 30)).filter(Boolean))] })
  if (x.checks.length) { x.checks.forEach((c, i) => c.ok = $(`[name=chk][value="${i}"]`, f).checked); x.followed = x.checks.every(c => c.ok) } else x.followed = bool(f.followed.value)
  const errs = C.tradeErrors(x, amount, now())
  $$('[data-f]', f).forEach(d => d.classList.toggle('bad', errs.includes(d.dataset.f) || (errs[0] === 'future' && (x[d.dataset.f] || '') > now() && ['at', 'exit'].includes(d.dataset.f))))
  const names = { at: 'time', rushed: 'rushedQ', mood: 'moodQ', followed: 'followedQ', riskFree: 'riskFreeQ' }
  if (errs[0] === 'future') return void ($('#terr').textContent = t('future'))
  if (errs.length) return void ($('#terr').textContent = t('fixFields', errs.map(k => t(names[k] || k)).join('، ')))
  x.pnl = C.signedPnl(x.result, amount)
  const before = db.trades, i = before.findIndex(y => y.id === x.id), sum = before.find(y => y.total && y.at.slice(0, 10) === x.at.slice(0, 10))
  const dropSum = sum && await ask(t('hasTotal', cash(sum.pnl)), t('del'))
  db.trades = (i < 0 ? [...before, x] : before.with(i, x)).filter(y => !dropSum || y !== sum)
  try { await persist() } catch (err) { db.trades = before; return void ($('#terr').textContent = errText(err)) }
  draft = null; removed.forEach(n => desk.shotDelete(n))
  day = x.at.slice(0, 10); dlg.close(); render(); toast(t('saved'))
}
document.addEventListener('paste', async e => {
  if (!draft) return
  const file = [...e.clipboardData.items].find(i => i.type.startsWith('image/'))?.getAsFile()
  if (!file) return
  e.preventDefault()
  const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file) })
  try { addShots([await desk.shotSave(url)]) } catch { toast(t('eImg')) }
})
/** Second dialog on top, so the trade form underneath keeps what was typed. */
function overlay(html) {
  const d = document.createElement('dialog'); d.className = 'wide'; d.innerHTML = html
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d
}
const zoom = src => { const d = overlay(`<div class="dbody"><img class="full" alt=""></div><form method="dialog" class="dfoot"><button class="btn">${t('close')}</button></form>`); $('img', d).src = src }

// ---------- sharing ----------
function shareDialog() {
  const period = view === 'month' ? 'month' : 'day', key = period === 'month' ? day.slice(0, 7) : day
  const label = period === 'month' ? monthName(key) : dayName(key), list = (period === 'month' ? C.inMonth(db.trades, key) : C.inDay(db.trades, key)).filter(x => x.result !== 'open')
  openDialog(`<form id="shform"><div class="dhead"><h1>${t('shareTitle', label)}</h1></div><div class="dbody">
    <div class="checks"><span class="lab">${t('include')} ${t('closedOnly')}</span><label><input type="checkbox" name="money">${t('incMoney')}</label><label><input type="checkbox" name="notes">${t('incNotes')}</label><label><input type="checkbox" name="shots">${t('incShots')}</label><span class="muted small">${t('incWarn')}</span></div>
<p class="err" id="sherr"></p></div>
    <div class="dfoot"><button class="btn main">${t('pdf')}</button>${btn('cancel', t('cancel'))}</div></form>`)
  const f = $('#shform')
  const build = async () => {
    const p = C.sharePayload({ period, key, currency: db.settings.currency, trades: list, money: f.money.checked, notes: f.notes.checked })
    let left = f.shots.checked ? 10 : 0
    for (const [i, x] of list.entries()) for (const s of x.shots) if (left > 0) { const d = await desk.shotData(s, 1280); if (d) { p.trades[i].shots.push(d); left-- } }
    return p
  }
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('button.main', f); b.disabled = true
    try { if (desk.web) { const file = await phonePdf(await build(), t('report', label)); return offerFile(file) } if (await savePdf(await build(), t('report', label))) { dlg.close(); toast(t('pdfSaved')) } } catch (x) { $('#sherr').textContent = errText(x) } finally { b.disabled = false }
  }
}
/** On a phone the finished file is offered with a share button (Telegram, WhatsApp, Files...). */
function offerFile(file) {
  openDialog(`<div class="dhead"><h1>${t('fileReady')}</h1></div><div class="dbody"><p class="num" style="white-space:normal">${esc(file.name)}</p><p class="err" id="ferr"></p></div><div class="dfoot">${desk.canShare(file) ? `<button type="button" class="btn main" id="fshare">${t('shareFile')}</button>` : ''}<button type="button" class="btn" id="fsave">${t('saveFile')}</button>${btn('cancel', t('close'), 'quiet')}</div>`)
  if ($('#fshare')) $('#fshare').onclick = () => navigator.share({ files: [file] }).then(() => dlg.close(), e => { if (e.name !== 'AbortError') $('#ferr').textContent = errText(e) })
  $('#fsave').onclick = () => { desk.download(file); dlg.close() }
}
async function phonePdf(p, title) {
  const { makeReport } = await import('./report.mjs')
  const money = (n, cur, sign) => (n < 0 ? '−' : sign && n > 0 ? '+' : '') + new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(n))
  return makeReport(p, title, db.profile.name, { t, rtl: getLang() === 'fa', money, heat, span, tagName: k => TAGS.includes(k) ? t(k) : k, monthName, monthSeries: m => C.monthSeries(db.trades, m, today()) })
}
async function savePdf(p, title) {
  const box = $('#print'); box.innerHTML = reportHtml(p, title, db.profile.name)
  try { await Promise.all($$('img', box).map(i => i.decode().catch(() => {}))); await document.fonts.ready; return await desk.pdf(`BOFLOW-JOURNAL-${p.key}.pdf`) } finally { box.innerHTML = '' }
}

// ---------- actions ----------
const actions = {
  go: d => { view = d.v; render(); $('#main').scrollTop = 0 },
  shift: d => { day = C.shiftDay(day, +d.n); render() },
  shiftm: d => { const m = C.shiftMonth(day.slice(0, 7), +d.n); day = m === today().slice(0, 7) ? today() : m + '-01'; render() },
  today: () => { day = today(); render() }, goday: d => { day = d.d; view = 'day'; render() },
  hours: d => { hoursAll = d.v === 'true'; const y = $('#main').scrollTop; render(); $('#main').scrollTop = y },
  past: pastDialog, older: () => { pastDays += 14; const keep = readPast(); drawPast(keep) },
  add: () => tradeDialog(), closetrade: d => tradeDialog(d.id, true), edit: d => tradeDialog(d.id), cancel: () => dlg.close(), share: shareDialog,
  zoom: (_, el) => zoom(el.src),
  capture: async (_, el) => {
    el.disabled = true
    try {
      const list = await desk.shotSources()
      if (!list.length) return toast(t('noSource'))
      const d = overlay(`<div class="dhead"><h1>${t('pickSource')}</h1></div><div class="dbody"><div class="srcs">${list.map((s, i) => `<button data-i="${i}"><img src="${s.url}" alt=""><span dir="auto">${esc(s.name)}</span></button>`).join('')}</div></div><form method="dialog" class="dfoot"><button class="btn">${t('cancel')}</button></form>`)
      $$('.srcs button', d).forEach(b => b.onclick = async () => { d.close(); try { addShots([await desk.shotSave(list[b.dataset.i].url)]) } catch { toast(t('eImg')) } })
    } finally { el.disabled = false }
  },
  pickshot: async () => { try { addShots(await desk.shotPick()) } catch { toast(t('eImg')) } },
  rmshot: d => { draft.shots = draft.shots.filter(s => s !== d.n); if (draft.added.includes(d.n)) { draft.added = draft.added.filter(s => s !== d.n); desk.shotDelete(d.n) } else draft.removed.push(d.n); drawShots() },
  deltrade: async () => {
    if (!await ask(t('delTrade'), t('del'))) return
    const { id, added, removed } = draft, old = db.trades.find(x => x.id === id), files = new Set([...old.shots, ...added, ...removed])
    db.trades = db.trades.filter(x => x.id !== id); await persist(); draft = null
    files.forEach(n => desk.shotDelete(n)); dlg.close(); render(); toast(t('deleted'))
  },
  avatar: async () => {
    let n; try { [n] = await desk.shotPick(512) } catch { return toast(t('eImg')) }
    if (!n) return
    const old = db.profile.avatar; db.profile.avatar = n; await persist(); if (old) desk.shotDelete(old)
    renderTop(); $('#sform .ava').outerHTML = avatar(desk.shotUrl(n))
  },
  additem: () => { $('.items').insertAdjacentHTML('beforeend', itemRow({ id: newId(), text: '' })); $('.items .row:last-child input').focus() },
  delitem: (_, el) => el.closest('[data-item]').remove(),
  export: async () => { if (desk.web) return offerFile(await desk.backupFile(db)); if (await desk.backupExport(db)) toast(t('saved')) },
  import: async () => {
    let d; try { d = await desk.backupImport() } catch { return toast(t('badBackup')) }
    if (d && await ask(t('importQ'), t('replace'))) { db = normalise(d); await persist(); setLang(db.settings.lang); render(); toast(t('saved')) }
  },
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el || !actions[el.dataset.act]) return
  try { await actions[el.dataset.act](el.dataset, el) } catch (x) { toast(errText(x)) }
})
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-act]')) e.target.click() })
// Pointing at an hour puts its figures in the middle of the ring.
document.addEventListener('pointerover', e => {
  const hit = e.target.closest?.('.hit'), ring = (hit || e.target).closest?.('.clock')
  $$('.clock').forEach(c => { const m = $('.mid', c), on = c === ring && hit; m.innerHTML = on ? hit.dataset.info : m.dataset.total; $('.hit.on', c)?.classList.remove('on') })
  if (hit) { hit.classList.add('on'); hit.parentNode.append(hit) }
})
const tip = $('#tip')
document.addEventListener('pointermove', e => {
  const s = e.target.dataset?.tip; tip.hidden = !s
  if (s) { tip.textContent = s; tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = e.clientY + 14 + 'px' }
})

// ---------- start ----------
const defaults = () => ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].map(id => ({ id, text: t(id) }))
// The checklist shipped before 1.2; someone who never edited it gets the current one.
const OLD = 'روند تایم‌فریم بالاتر رو چک کردم|ستاپ مطابق استراتژیه|حد ضرر مشخصه|ریسک در حد مجازه|خبر مهمی نزدیک نیست'
function normalise(d) {
  const s = { ...d?.settings }
  delete s.cloud // left over from versions with online chat
  setLang(s.lang || 'fa')
  if (s.checklist?.map(c => c.text).join('|') === OLD) delete s.checklist
  const up = C.upgrade(d?.trades || [], s.checklist || defaults())
  s.checklist = up.checklist
  return {
    version: 1, profile: { name: '', bio: '', avatar: null, ...d?.profile }, trades: up.trades,
    settings: { lang: 'fa', currency: 'USD', target: { amount: 15000, period: 'month' }, checklist: defaults(), ...s }
  }
}
db = normalise(await desk.load())
render()
// Sign-in data stored by versions with online chat.
try { for (const k of Object.keys(localStorage)) if (/^sb-|^member$|^chatOpen$/.test(k)) localStorage.removeItem(k) } catch {}
let lastDay = today()
setInterval(() => { if (today() !== lastDay) { if (day === lastDay) day = today(); lastDay = today(); if (!dlg.open && (view === 'day' || view === 'month')) render(); else renderTop() } }, 30000)
