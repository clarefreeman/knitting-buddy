// ---------- goals ----------
// Three kinds, all optional:
//   finish by   p.finishBy ('YYYY-MM-DD', also editable in Details)
//   each week   S.goals = { sec, rows, days: [0..6] }   shared by every project, weeks start on Sunday
//   a section   s.due ('YYYY-MM-DD')
// "days" are the weekdays you usually knit (0 = Sunday); it spreads a deadline's rows over knitting days only.
const GDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const gDays = () => (S.goals && S.goals.days && S.goals.days.length ? S.goals.days : [0, 1, 2, 3, 4, 5, 6]);
const gAllDays = days => !days.length || days.length === 7;
const gWeekStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d; };
const gLeft = d => Math.round((d - iToday()) / 864e5);

// time and rows knitted in the week starting at `from`, across every project (rows set by hand don't count)
function gTotals(from, to) {
  let sec = 0, rows = 0;
  S.projects.forEach(p => p.logs.forEach(l => { if (l.start >= from && l.start < to && l.src !== 'set') { sec += l.sec; if (!l.kind) rows += l.rows; } }));
  return { sec, rows };
}
function gWeek() {
  const f = +gWeekStart(), t = gTotals(f, f + 7 * 864e5), a = S.active;
  if (a && a.start >= f) { t.sec += elapsed(a); t.rows += plainTaps(a); }
  t.left = 7 - new Date().getDay();
  return t;
}
// average of the four weeks before this one
function gPastWeeks() {
  const f = +gWeekStart(); let sec = 0, rows = 0;
  for (let i = 1; i <= 4; i++) { const t = gTotals(f - i * 7 * 864e5, f - (i - 1) * 7 * 864e5); sec += t.sec; rows += t.rows; }
  return { sec: sec / 4, rows: rows / 4 };
}
// rows per day on the days you actually knit this project, over the last 28 days
function gAvgPerDay(p) {
  const from = Date.now() - 28 * 864e5, days = new Set(); let rows = 0;
  p.logs.forEach(l => { if (l.start >= from && l.src !== 'set' && !l.kind && l.rows > 0) { rows += l.rows; days.add(dayKey(l.start)); } });
  return days.size ? rows / days.size : 0;
}
// time per day on the days you actually knit this project, over the last 28 days
function gAvgSecPerDay(p) {
  const from = Date.now() - 28 * 864e5, days = new Set(); let sec = 0;
  p.logs.forEach(l => { if (l.start >= from && l.src !== 'set' && l.sec > 0) { sec += l.sec; days.add(dayKey(l.start)); } });
  return days.size ? sec / days.size : 0;
}
// the daily pace needed to get `sec` of knitting done over n knitting days, worked out from stitches and your rates (see stats()), with a note when it's a stretch
function gNeed(sec, n, avgSec, when) {
  const per = sec / n; let o = `${fmtDur(sec)} of knitting left over ${when(n)} is <b>${fmtDur(per)} a day</b>.`;
  if (avgSec) o += ` You're averaging ${fmtDur(avgSec)} on the days you knit.`;
  return { per, text: o, tight: avgSec && per > avgSec * 1.3 };
}
// knitting days from today to `to`, both included
function gKnitDays(to, days) {
  let n = 0; const all = gAllDays(days);
  for (let d = iToday(); d <= to; d.setDate(d.getDate() + 1)) if (all || days.includes(d.getDay())) n++;
  return n;
}
function gDateFor(n, days) {
  const all = gAllDays(days); let c = 0; const d = iToday();
  for (let i = 0; i < 800; i++, d.setDate(d.getDate() + 1)) if ((all || days.includes(d.getDay())) && ++c >= n) break;
  return d;
}
const gYmd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const gDue = d => iDate(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const gPencil = '<svg class="note-edit" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>';
const gBar = (pct, color, mark) => `<div class="gbar"><i style="width:${Math.min(100, Math.max(0, pct * 100))}%;${color ? 'background:' + color : ''}"></i>${mark != null ? `<u style="left:${Math.min(100, Math.max(0, mark * 100))}%"></u>` : ''}</div>`;

function goalsCard(p, st) {
  const out = [], over = ['finished', 'frogged'].includes(projStatus(p));
  // finish by
  const fb = iDate(p.finishBy);
  if (fb && !over) {
    const left = gLeft(fb), rowsLeft = Math.round(st.targetRows * (1 - st.pct)), start = infoStart(p), days = gDays();
    let tag = '', mark = null;
    const useT = st.remaining > 0 && !st.missing, nd = Math.max(1, gKnitDays(fb, days)), per = left >= 0 ? (useT ? st.remaining / nd : rowsLeft / nd) : 0, avg = useT ? gAvgSecPerDay(p) : gAvgPerDay(p);
    const proj = left >= 0 && st.targetRows && typeof paceProjected === 'function' ? paceProjected(p) : null, lateDays = proj ? Math.ceil((proj - (+fb + 864e5)) / 864e5) : 0;
    if (left < 0) tag = '<span class="pill pink">Past due</span>';
    else if (proj) tag = lateDays <= 0 ? '<span class="pill green">On track</span>' : '<span class="pill gold">Behind</span>';
    else if (start && fb > start) { mark = Math.min(1, Math.max(0, (iToday() - start) / (fb - start))); tag = st.targetRows ? (st.wp >= mark - .03 ? '<span class="pill green">On track</span>' : '<span class="pill gold">Behind</span>') : ''; }
    else if (per && avg) tag = avg >= per ? '<span class="pill green">On track</span>' : '<span class="pill gold">Behind</span>';
    const when = left < 0 ? `${plural(-left, 'day')} past the date` : left === 0 ? 'Due today' : `${plural(left, 'day')} left`;
    out.push(`<button class="gblock" data-act="goal-edit" data-pid="${p.id}" data-tab="finish"><div class="ghead"><b>Finish by ${gDue(p.finishBy)}</b>${tag}</div>
      <div class="label">${when}${rowsLeft ? ` · ${st.remaining > 0 && !st.missing ? '≈ ' + fmtDur(st.remaining) + ' of knitting to go' : fmtNum(rowsLeft) + ' rows to go'}` : ''}</div>
      ${st.targetRows ? gBar(st.wp, '#1e4641', mark) : ''}
      ${st.targetRows ? `<div class="gsplit"><span>${Math.round(st.wp * 100)}% done</span>${mark != null ? `<span class="gmark">pace line ${Math.round(mark * 100)}%</span>` : ''}</div>` : ''}
      ${proj ? `<div class="gnote">At your recent pace you'd finish <b>${pDate(proj)}</b>${lateDays > 0 ? `, ${plural(lateDays, 'day')} after the date` : ''}.</div>` : ''}${per ? `<div class="gnote">Needs about <b>${useT ? fmtDur(per) : Math.ceil(per) + ' rows'} a ${gAllDays(days) ? 'day' : 'knitting day'}</b>.${avg ? ` You're averaging ${useT ? fmtDur(avg) : Math.round(avg)}.` : ''}</div>` : ''}${gPencil}</button>`);
  }
  // each week
  const g = S.goals;
  if (g && (g.sec || g.rows)) {
    const w = gWeek(), row = (label, have, want, fmt, color) => `<div class="grow"><span>${label}</span><span>${fmt(have)} of ${fmt(want)}</span></div>${gBar(have / want, color)}`;
    const met = (!g.sec || w.sec >= g.sec) && (!g.rows || w.rows >= g.rows);
    out.push(`<button class="gblock" data-act="goal-edit" data-pid="${p.id}" data-tab="week"><div class="ghead"><b>This week</b>${met ? '<span class="pill green">Goal reached</span>' : `<span class="label">${plural(w.left, 'day')} left</span>`}</div>
      ${g.sec ? row('Knitting time', w.sec, g.sec, fmtDur, '#7c94f8') : ''}${g.rows ? row('Rows', w.rows, g.rows, fmtNum, '#f5bb49') : ''}${gPencil}</button>`);
  }
  // section deadlines
  const secs = p.sections.filter(s => s.due && !s.finished);
  secs.forEach(s => {
    const left = gLeft(iDate(s.due)), rows = rowsDone(p, s.id), rl = s.target ? Math.max(0, s.target - rows) : 0, days = gDays();
    const xs = st.per.find(x => x.s.id === s.id), useT = xs && xs.est > 0, nd = Math.max(1, gKnitDays(iDate(s.due), days)), per = rl && left >= 0 ? (useT ? xs.est / nd : Math.ceil(rl / nd)) : 0;
    out.push(`<button class="gblock slim" data-act="goal-edit" data-pid="${p.id}" data-tab="section" data-sid="${s.id}"><div class="ghead"><span><b>${esc(s.name)}</b> <span class="label">· done by ${gDue(s.due)}</span></span><span class="label">${s.target ? Math.round(Math.min(1, rows / s.target) * 100) + '%' : ''}</span></div>
      <div class="label">${left < 0 ? `${plural(-left, 'day')} past the date` : left === 0 ? 'Due today' : `${plural(left, 'day')} left`}${rl ? ` · ${fmtNum(rl)} rows to go` : ''}${per ? ` · about ${useT ? fmtDur(per) : per + ' rows'} a day` : ''}</div>${gPencil}</button>`);
  });
  return `<div class="eyebrow" id="pj-goals">Goals</div><div class="card goals">${out.join('') || '<div class="label" style="margin-bottom:10px">Set a date, a weekly target, or a deadline for a section. The app works out the daily pace for you.</div>'}
    <button class="btn sm" data-act="goal-edit" data-pid="${p.id}" data-tab="${out.length ? '' : 'finish'}">+ Add a goal</button></div>`;
}

// ---------- the sheet ----------
let GD = null;
function goalOpen(pid, tab, sid) {
  const p = getProject(pid); if (!p) return;
  const open = p.sections.filter(s => !s.finished), g = S.goals || {};
  const section = open.find(s => s.id === sid) || open.find(s => s.due) || open[0];
  GD = { pid, tab: tab || (!iDate(p.finishBy) ? 'finish' : !(g.sec || g.rows) ? 'week' : 'section'), date: p.finishBy || '', hours: g.sec ? +(g.sec / 3600).toFixed(2) : '', rows: g.rows || '', days: g.days && g.days.length ? [...g.days] : [0, 1, 2, 3, 4, 5, 6], sid: section ? section.id : '', due: section ? section.due || '' : '' };
  goalSheet();
}
function goalSheet() {
  const p = getProject(GD.pid), tabs = [['finish', 'Finish by'], ['week', 'Each week'], ['section', 'A section']], days = `<div class="field"><span>Days you knit each week</span><div class="gdays">${GDAY.map((l, i) => `<button class="${GD.days.includes(i) ? 'on' : ''}" data-act="goal-day" data-d="${i}" aria-label="${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}">${l}</button>`).join('')}</div></div>`;
  let body = '', has = false;
  if (GD.tab === 'finish') { has = !!p.finishBy; body = `<label class="field"><span>Finish the whole project by</span><input type="date" data-gi="date" value="${GD.date}"></label>${days}`; }
  else if (GD.tab === 'week') { has = !!(S.goals && (S.goals.sec || S.goals.rows)); body = `<div class="two"><label class="field"><span>Knitting time, hours</span><input type="number" min="0" step="0.25" inputmode="decimal" data-gi="hours" value="${GD.hours}" placeholder="4"></label><label class="field"><span>Rows</span><input type="number" min="0" step="1" inputmode="numeric" data-gi="rows" value="${GD.rows}" placeholder="300"></label></div>${days}<div class="wz-hint" style="margin-top:-6px">Weeks start on Sunday and count every project. Fill in one or both.</div>`; }
  else {
    const open = p.sections.filter(s => !s.finished); has = !!(open.find(s => s.id === GD.sid) || {}).due;
    body = open.length ? `<label class="field"><span>Section</span><select data-gi="sid">${open.map(s => `<option value="${s.id}" ${s.id === GD.sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label><label class="field"><span>Done by</span><input type="date" data-gi="due" value="${GD.due}"></label>${days}` : '<div class="label">Every section is finished.</div>';
  }
  openDialog(`<h2>Set a goal</h2><div class="seg" style="margin-bottom:14px">${tabs.map(([k, l]) => `<button class="${GD.tab === k ? 'on' : ''}" data-act="goal-tab" data-tab="${k}">${l}</button>`).join('')}</div>
    ${body}<div class="gcalc" id="g-live">${gLive()}</div>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="goal-save">Save goal</button></div>
    ${has ? '<button class="linkbtn" style="display:block;margin:12px auto 0" data-act="goal-clear">Remove this goal</button>' : ''}`);
}
function gLive() {
  const p = getProject(GD.pid), days = GD.days, all = gAllDays(days), kd = n => plural(n, all ? 'day' : 'knitting day');
  const tight = (rows, avg, rowsLeft, st) => {
    let o = `${fmtNum(rowsLeft)} rows over ${kd(rows.kd)} is <b>${rows.per} rows a day</b>${st && st.avg ? `, or about <b>${fmtDur(rows.per * st.avg)}</b> at your pace` : ''}.`;
    if (avg && rows.per > avg * 1.3) o += `<div>Tight. You're averaging ${Math.round(avg)} on the days you knit. A date of <b>${iFmt(gDateFor(Math.ceil(rowsLeft / avg), days))}</b> would bring it to that.</div>`;
    return o;
  };
  const tightT = (sec, n, avgSec, p) => {
    const x = gNeed(sec, n, avgSec, kd); let o = x.text;
    if (x.tight) o += `<div>Tight. A date of <b>${iFmt(gDateFor(Math.ceil(sec / avgSec), days))}</b> would match the time you usually put in.</div>`;
    return o + `<div class="label" style="margin-top:6px">Worked out from stitches and your pace for each stitch type, not an average row.</div>`;
  };
  if (GD.tab === 'finish') {
    const fb = iDate(GD.date); if (!fb) return 'Pick a date.';
    if (gLeft(fb) < 0) return 'That date has passed.';
    const st = stats(p), rowsLeft = Math.round(st.targetRows * (1 - st.pct)), n = gKnitDays(fb, days);
    if (!rowsLeft) return `${plural(gLeft(fb), 'day')} from now.`; if (!n) return 'None of your knitting days fall before that date.';
    return st.remaining > 0 && !st.missing ? tightT(st.remaining, n, gAvgSecPerDay(p), p) : tight({ kd: n, per: Math.ceil(rowsLeft / n) }, gAvgPerDay(p), rowsLeft, st);
  }
  if (GD.tab === 'week') {
    const h = parseFloat(GD.hours) || 0, r = parseInt(GD.rows) || 0, n = Math.max(1, gAllDays(days) ? 7 : days.length), past = gPastWeeks(), o = [];
    if (!h && !r) return 'Set a time, a number of rows, or both.';
    if (h) o.push(`${fmtDur(h * 3600)} over ${plural(n, 'day')} is <b>${fmtDur(h * 3600 / n)} a day</b>.${past.sec ? ` You averaged ${fmtDur(past.sec)} a week over the last four.` : ''}`);
    if (r) o.push(`${fmtNum(r)} rows over ${plural(n, 'day')} is <b>${Math.ceil(r / n)} rows a day</b>.${past.rows ? ` You averaged ${fmtNum(past.rows)} a week over the last four.` : ''}`);
    return o.join('<div style="height:6px"></div>');
  }
  const s = p.sections.find(x => x.id === GD.sid), d = iDate(GD.due); if (!s || !d) return 'Pick a date.';
  if (gLeft(d) < 0) return 'That date has passed.';
  const rl = s.target ? Math.max(0, s.target - rowsDone(p, s.id)) : 0, n = gKnitDays(d, days);
  let o = !s.target ? 'This section has no row count yet, so there\'s no daily figure.' : !rl ? 'No rows left in this section.' : !n ? 'None of your knitting days fall before that date.' : (() => { const st = stats(p), xs = st.per.find(x => x.s.id === s.id); return xs && xs.est > 0 ? tightT(xs.est, n, gAvgSecPerDay(p), p) : tight({ kd: n, per: Math.ceil(rl / n) }, gAvgPerDay(p), rl, st); })();
  if (p.finishBy && GD.due > p.finishBy) o += `<div>That's after the project's finish-by date (${gDue(p.finishBy)}).</div>`;
  return o;
}
function goalSave() {
  const p = getProject(GD.pid); if (!p) return closeDialog();
  const days = GD.days.length === 7 ? [] : [...GD.days].sort(), g = S.goals || (S.goals = {});
  if (GD.tab === 'finish') { if (!GD.date) return; p.finishBy = GD.date; g.days = days; }
  else if (GD.tab === 'week') {
    const h = parseFloat(GD.hours) || 0, r = parseInt(GD.rows) || 0; if (!h && !r) return;
    g.sec = Math.round(h * 3600); g.rows = r; g.days = days;
  } else { const s = p.sections.find(x => x.id === GD.sid); if (!s || !GD.due) return; s.due = GD.due; g.days = days; }
  save(); closeDialog(); goalRefresh();
}
function goalRefresh() { const y = scrollY; render(); scrollTo(0, y); }

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act^="goal-"]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'goal-edit') goalOpen(t.dataset.pid, t.dataset.tab, t.dataset.sid);
  else if (a === 'goal-tab') { GD.tab = t.dataset.tab; goalSheet(); }
  else if (a === 'goal-day') { const i = +t.dataset.d, k = GD.days.indexOf(i); if (k < 0) GD.days.push(i); else if (GD.days.length > 1) GD.days.splice(k, 1); t.classList.toggle('on', GD.days.includes(i)); $('#g-live').innerHTML = gLive(); }
  else if (a === 'goal-save') goalSave();
  else if (a === 'goal-clear') {
    const p = getProject(GD.pid); if (!p) return closeDialog();
    if (GD.tab === 'finish') delete p.finishBy; else if (GD.tab === 'week') delete S.goals.sec, delete S.goals.rows;
    else { const s = p.sections.find(x => x.id === GD.sid); if (s) delete s.due; }
    save(); closeDialog(); goalRefresh();
  }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.gi; if (!k || !GD) return;
  GD[k] = e.target.value;
  if (k === 'sid') { const s = getProject(GD.pid).sections.find(x => x.id === GD.sid); GD.due = s && s.due || ''; return goalSheet(); }
  $('#g-live').innerHTML = gLive();
});

// the weekly strip on the home screen; with no weekly goal it is a quiet link to set one
function homeGoals() {
  const live = S.projects.filter(p => !['finished', 'frogged'].includes(projStatus(p))), pid = (S.active && getProject(S.active.pid) ? S.active.pid : (live[0] || S.projects[0] || {}).id);
  if (!pid) return '';
  const g = S.goals;
  if (!g || !(g.sec || g.rows)) return `<button class="linkbtn gset" data-act="goal-edit" data-pid="${pid}" data-tab="week">+ Set a weekly goal</button>`;
  const w = gWeek(), met = (!g.sec || w.sec >= g.sec) && (!g.rows || w.rows >= g.rows);
  const line = (label, have, want, fmt, color) => `<div class="grow"><span>${label}</span><span>${fmt(have)} of ${fmt(want)}</span></div>${gBar(have / want, color)}`;
  return `<button class="card gstrip" data-act="goal-edit" data-pid="${pid}" data-tab="week"><div class="ghead"><b>This week</b>${met ? '<span class="pill green">Goal reached</span>' : `<span class="label">${plural(w.left, 'day')} left</span>`}</div>
    ${g.sec ? line('Knitting time', w.sec, g.sec, fmtDur, '#7c94f8') : ''}${g.rows ? line('Rows', w.rows, g.rows, fmtNum, '#f5bb49') : ''}</button>`;
}
