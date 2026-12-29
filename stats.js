// ---------- Stats tab: day / week / month, with a calendar ----------
// Reads every logged entry in every project, whatever its status, so archived projects keep counting for the days they were worked on.
// (Deleting a project removes its entries for good.)
const ST = { mode: 'week', anchor: Date.now() };
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = t => { const d = sod(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const monthOf = t => { const d = sod(t); d.setDate(1); return d; };
const fmtD = (d, o) => d.toLocaleDateString(undefined, o);

function stRange() {
  const a = ST.anchor;
  if (ST.mode === 'day') { const f = sod(a); return [f, addDays(f, 1)]; }
  if (ST.mode === 'week') { const f = mondayOf(a); return [f, addDays(f, 7)]; }
  const f = monthOf(a), t = new Date(f); t.setMonth(t.getMonth() + 1); return [f, t];
}
function stTitle() {
  const [f, t] = stRange(), now = Date.now();
  if (ST.mode === 'day') return +sod(f) === +sod(now) ? 'Today' : fmtD(f, { weekday: 'long', month: 'short', day: 'numeric' });
  if (ST.mode === 'week') return +f === +mondayOf(now) ? 'This week' : `${fmtD(f, { month: 'short', day: 'numeric' })} – ${fmtD(addDays(t, -1), { month: 'short', day: 'numeric' })}`;
  return +f === +monthOf(now) ? 'This month' : fmtD(f, { month: 'long', year: 'numeric' });
}
// every entry that still belongs to a section (the same rule the project stats use)
function stAllLogs() {
  const out = [];
  S.projects.forEach(p => p.logs.forEach(l => { const s = p.sections.find(x => x.id === l.sid); if (s && l.src !== 'set') out.push({ l, p, s }); }));
  return out;
}
const stSum = arr => {
  const days = new Set(arr.map(x => dayKey(x.l.start)));
  const sec = arr.reduce((a, x) => a + x.l.sec, 0), rows = arr.reduce((a, x) => a + (x.l.kind ? 0 : x.l.rows), 0), sts = arr.reduce((a, x) => a + lsts(x.s, x.l), 0);
  const timed = arr.filter(x => x.l.rows > 0 && x.l.sec > 0 && !x.l.kind && x.s.kind !== 'cast'), tr = timed.reduce((a, x) => a + x.l.rows, 0), ts = timed.reduce((a, x) => a + x.l.sec, 0);
  return { sec, rows, sts, days: days.size, sessions: arr.length, avg: tr ? ts / tr : 0 };
};


// streaks count every day with a logged entry (all time, all projects, archived too); a streak stays alive until the end of the day after your last knit
function stStreaks(all) {
  const days = [...new Set(all.filter(x => x.l.sec > 0 || x.l.rows > 0).map(x => +sod(x.l.start)))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  days.forEach(d => { run = prev !== null && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  const have = new Set(days), today = +sod(Date.now()); let cur = 0, d = have.has(today) ? today : today - 864e5;
  while (have.has(d)) { cur++; d = +addDays(d, -1); }
  return { cur, best, total: days.length };
}
const ST_PARTS = [['Morning', '5–12', h => h >= 5 && h < 12], ['Afternoon', '12–5', h => h >= 12 && h < 17], ['Evening', '5–10', h => h >= 17 && h < 22], ['Night', '10–5', h => h >= 22 || h < 5]];
function stTimeOfDay(arr) {
  const sec = ST_PARTS.map(() => 0); arr.forEach(x => { const h = new Date(x.l.start).getHours(), i = ST_PARTS.findIndex(p => p[2](h)); if (i >= 0) sec[i] += x.l.sec; });
  return sec;
}

function statsView() {
  const all = stAllLogs(), [from, to] = stRange(), inR = all.filter(x => x.l.start >= +from && x.l.start < +to);
  const sum = stSum(inR), nowD = sod(Date.now());
  // --- per-day totals for the calendar and the week bars
  const perDay = {}; all.forEach(x => { const k = dayKey(x.l.start); perDay[k] = (perDay[k] || 0) + x.l.sec; });
  // --- calendar for the month containing the anchor
  const m0 = monthOf(ST.anchor), lead = (m0.getDay() + 6) % 7, nDays = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate();
  const monthMax = Math.max(1, ...Array.from({ length: nDays }, (_, i) => perDay[dayKey(addDays(m0, i))] || 0));
  let cells = Array(lead).fill('<span></span>').join('');
  for (let i = 0; i < nDays; i++) {
    const d = addDays(m0, i), sec = perDay[dayKey(d)] || 0, a = sec ? (.2 + .8 * sec / monthMax) : 0, selected = ST.mode !== 'month' && +d >= +from && +d < +to;
    cells += `<button class="cal-d ${sec ? 'has' : ''} ${+d === +nowD ? 'today' : ''} ${selected ? 'sel' : ''}" style="${sec ? `background:rgba(124,148,248,${a.toFixed(2)})` : ''}" data-st="day" data-d="${+d}" aria-label="${fmtD(d, { month: 'long', day: 'numeric' })}${sec ? ', ' + fmtDur(sec) : ''}">${i + 1}</button>`;
  }
  const calendar = `<div class="card"><div class="head-row" style="margin-bottom:8px"><h2>${fmtD(m0, { month: 'long', year: 'numeric' })}</h2></div>
    <div class="cal">${'MTWTFSS'.split('').map(c => `<span class="cal-h">${c}</span>`).join('')}${cells}</div>
    <div class="label" style="margin-top:10px">Darker means more time. Tap a day to see it.</div></div>`;
  // --- habits: streaks (all time) and when in the day you knit (this range)
  const sk = stStreaks(all), tod = stTimeOfDay(inR), todMax = Math.max(...tod), todTot = tod.reduce((a, b) => a + b, 0), top = todMax ? tod.indexOf(todMax) : -1;
  const habits = `<div class="card"><div class="trip"><div><b>${sk.cur}<small> day${sk.cur === 1 ? '' : 's'}</small></b><span>Current streak</span></div><div><b>${sk.best}<small> day${sk.best === 1 ? '' : 's'}</small></b><span>Longest streak</span></div><div><b>${sk.total}</b><span>Days knit, ever</span></div></div>
    <div style="margin-top:18px"><div class="label" style="margin-bottom:8px">${top >= 0 ? `Mostly ${ST_PARTS[top][0].toLowerCase()}s — ${Math.round(todMax / todTot * 100)}% of the time ${ST.mode === 'day' ? 'that day' : ST.mode === 'week' ? 'this week' : 'this month'}` : 'Time of day shows up once something is logged in this range.'}</div>
    <div class="tod">${ST_PARTS.map((p, i) => `<div class="${i === top ? 'top' : ''}"><i style="height:${todMax ? Math.max(4, tod[i] / todMax * 56) : 4}px"></i><b>${p[0]}</b><span>${p[1]}</span></div>`).join('')}</div></div></div>`;
  // --- week bars
  let bars = '';
  if (ST.mode === 'week') {
    const vals = Array.from({ length: 7 }, (_, i) => perDay[dayKey(addDays(from, i))] || 0), mx = Math.max(1, ...vals);
    bars = `<div class="card"><h2 style="margin-bottom:12px">Each day</h2><div class="wbars">${vals.map((v, i) => `<div class="wb"><span class="wv">${v ? fmtDur(v) : ''}</span><i style="height:${v ? Math.max(6, v / mx * 100) : 3}px" class="${v ? '' : 'z'}"></i><span class="wl">${fmtD(addDays(from, i), { weekday: 'narrow' })}</span></div>`).join('')}</div></div>`;
  }
  // --- by project (all statuses, so archived work still shows up)
  const byP = {}; inR.forEach(x => { (byP[x.p.id] = byP[x.p.id] || { p: x.p, sec: 0, rows: 0 }); byP[x.p.id].sec += x.l.sec; byP[x.p.id].rows += x.l.rows; });
  const plist = Object.values(byP).sort((a, b) => b.sec - a.sec), pmax = Math.max(1, ...plist.map(x => x.sec));
  const projects = plist.length ? `<div class="eyebrow">By project</div><div class="card">${plist.map(x => `<a class="arc st-p" href="#/p/${x.p.id}"><div style="min-width:0;flex:1"><b>${esc(x.p.name)}</b><span class="label">${fmtDur(x.sec)} · ${fmtNum(x.rows)} rows</span><div class="bar" style="margin-top:6px"><i style="width:${x.sec / pmax * 100}%"></i></div></div>${statusPill(x.p)}</a>`).join('')}</div>` : '';
  // --- entries
  const entries = [...inR].sort((a, b) => b.l.start - a.l.start).slice(0, 40);
  const list = entries.length ? `<div class="eyebrow">Entries</div><div class="card">${entries.map(x => `<a class="arc" href="#/p/${x.p.id}"><div><b>${esc(x.p.name)} · ${esc(x.s.name)}</b><span class="label">${fmtD(new Date(x.l.start), { weekday: 'short', month: 'short', day: 'numeric' })} ${x.l.kind === 'we' ? '' : ` · ${x.l.rows} rows`}${x.l.rows && x.l.sec && x.l.kind !== 'we' ? ' · ' + fmtDur(x.l.sec / x.l.rows) + '/row' : ''}${x.l.kind ? ' · ' + KLABEL[x.l.kind].toLowerCase() + (x.l.bt ? ' (' + methodsOf(x.l.kind)[x.l.bt] + ')' : '') : ''}${mediaById(x.l.media) ? ' · ' + esc(mediaById(x.l.media).name) : ''}</span></div><b style="white-space:nowrap">${fmtDur(x.l.sec)}</b></a>`).join('')}</div>` : `<div class="card empty" style="padding:26px">Nothing logged ${ST.mode === 'day' ? 'on this day' : ST.mode === 'week' ? 'this week' : 'this month'}.</div>`;
  const kh = kindHTML(inR, 'Set a stitch type on your sections (Edit project → Sections) to see averages for ribbing, stockinette, colorwork and pattern work.');
  const kindsCard = kh ? `<div class="eyebrow">Average by stitch type</div><div class="card">${kh}</div>` : '';
  const mediaCard = mediaCardHTML(inR);
  const castCard = bindoffCard(null, castTotals(inR.map(x => x.l), inR.map(x => x.s)), castRatesHTML());
  const cur = +from <= +nowD && +nowD < +to;
  return `<header class="hd"><h1>Stats</h1>${true ? '<a class="share-ic" href="#/stats/share" aria-label="Share these stats"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg></a>' : ''}</header>
    <div class="seg wz-seg" style="margin-bottom:12px">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([v, l]) => `<button class="${ST.mode === v ? 'on' : ''}" data-st="mode" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="st-nav"><button class="btn sm" data-st="prev" aria-label="Previous">‹</button><b>${stTitle()}</b><button class="btn sm" data-st="next" aria-label="Next">›</button></div>
    ${cur ? '' : '<button class="btn sm" style="margin:0 0 12px" data-st="today">Back to today</button>'}
    <div class="card"><div class="trip"><div><b>${fmtDur(sum.sec)}</b><span>Time</span></div><div><b>${fmtNum(sum.rows)}</b><span>Rows</span></div><div><b>${sum.days}</b><span>Days knit</span></div></div>
    <div class="trip" style="margin-top:16px"><div><b>${sum.sessions}</b><span>Sessions</span></div><div><b>${sum.avg ? fmtDur(sum.avg) : '–'}</b><span>Avg row</span></div><div><b>${sum.sts ? fmtNum(sum.sts) : '–'}</b><span>Stitches</span></div></div></div>
    ${habits}${bars}${kindsCard}${castCard}${mediaCard}${seriesStatsHTML()}${calendar}${projects}${list}`;
}
function statsRender(keep = true) { const y = window.scrollY; $('#app').innerHTML = statsView(); window.scrollTo(0, keep ? y : 0); }

document.addEventListener('click', e => {
  const t = e.target.closest('[data-st]'); if (!t || !/^#\/stats/.test(location.hash)) return;
  e.preventDefault(); const a = t.dataset.st, d = new Date(ST.anchor);
  if (a === 'mode') ST.mode = t.dataset.v;
  else if (a === 'day') { ST.mode = 'day'; ST.anchor = +t.dataset.d; }
  else if (a === 'today') ST.anchor = Date.now();
  else if (a === 'prev' || a === 'next') {
    const s = a === 'next' ? 1 : -1;
    if (ST.mode === 'day') d.setDate(d.getDate() + s); else if (ST.mode === 'week') d.setDate(d.getDate() + 7 * s); else { d.setDate(1); d.setMonth(d.getMonth() + s); }
    ST.anchor = +d;
  }
  statsRender(a === 'day' ? false : true);
});
