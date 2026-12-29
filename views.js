// ---------- session logic ----------
const elapsed = a => a.acc + (a.resumedAt ? (Date.now() - a.resumedAt) / 1000 : 0);
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
function startWeave(pid, sid) { S.active = { pid, sid, start: Date.now(), acc: 0, resumedAt: Date.now(), taps: [], we: true }; bumpStatus(getProject(pid)); save(); keepAwake(true); }
function startSession(pid, sid) {
  S.active = { pid, sid, start: Date.now(), acc: 0, resumedAt: Date.now(), taps: [] };
  bumpStatus(getProject(pid));
  save(); keepAwake(true);
}
// quick links to the pattern files for a section: the ones with pages set for it, else every file on the project
function secPatternLinks(p, s) {
  const pats = p.patterns || []; if (!pats.length) return '';
  const own = pats.filter(x => x.sp && x.sp[s.id] && x.sp[s.id][0]), list = own.length ? own : pats;
  return `<div class="secpats">${list.map(x => { const l = pgList(x, s.id), pg = l.length ? ' · ' + pgText(l).replace(/^pages?/, 'p.') : '';
    return `<button class="btn sm" data-act="open-pattern" data-pid="${p.id}" data-id="${x.id}" data-sid="${s.id}">${list.length > 1 || !own.length ? esc(x.name) : 'Open Pattern'}</button>`; }).join('')}${secChartLinks(p, s, own).map(ch => `<button class="btn sm dark" data-act="follow-chart" data-pid="${p.id}" data-id="${ch.id}" data-sid="${s.id}">${esc(ch.name || 'Follow chart')}</button>`).join('')}</div>`;
}
// the app charts made from this section's pattern pages
const secCharts = (p, s, own) => secChartLinks(p, s, own);
function secChartLinks(p, s, own) {
  const ids = [];
  own.forEach(x => pgList(x, s.id).forEach(pg => { const c = x.cf && x.cf[pg]; if (c && c.chartId) ids.push(c.chartId); ((x.sc || {})[pg] || []).forEach(i => ids.push(i)); }));
  return [...new Set(ids)].map(i => (p.charts || []).find(c => c.id === i)).filter(Boolean);
}
function selectedSection(p) {
  if (S.active && S.active.pid === p.id) return S.active.sid;
  const st = stats(p);
  const want = sel[p.id];
  if (want && p.sections.find(s => s.id === want)) return want;
  const next = st.per.find(x => x.s.target && x.left > 0) || st.per[0];
  return next ? next.s.id : null;
}
const sel = {};
function finishDialog() {
  const a = S.active; if (!a) return;
  const p = getProject(a.pid), s = p.sections.find(x => x.id === a.sid);
  const sec = Math.round(elapsed(a)), cnt = {};
  Object.keys(a.fl || {}).forEach(i => { if (+i < a.taps.length) { const k = a.fl[i], b = (a.fb || {})[i]; cnt[k] = cnt[k] || { n: 0, bt: {} }; cnt[k].n++; if (b) cnt[k].bt[b] = 1; } });
  const sp = Object.entries(cnt).map(([k, v]) => { const m = Object.keys(v.bt).map(b => methodsOf(k)[b]).join(', '); return `${v.n} ${BKINDS[k].toLowerCase()}${v.n === 1 ? '' : 's'}${m ? ' (' + m + ')' : ''}`; });
  openDialog(`<h2>Finish session</h2>
    <p class="label" style="margin-bottom:14px">${esc(s ? s.name : 'Section')} · ${fmtDur(sec)}</p>
    ${a.we ? '<p class="label" style="margin:-6px 0 14px">Weaving in ends: counts towards your time, not your rows.</p>' : `<label class="field"><span>${sp.length ? 'Regular rows' : 'Rows knitted'}</span><input id="f-rows" type="number" min="0" value="${plainTaps(a)}"></label>`}
    ${sp.length ? `<div class="wz-hint" style="margin:-6px 0 14px">Also logged, kept separate: ${sp.join(' and ')}.</div>` : ''}
    ${mediaField(a.media)}
    <div class="btns"><button class="btn" data-act="close">Keep going</button><button class="btn dark" data-act="finish-save">Save session</button></div>
    <button class="btn danger sm" style="margin-top:10px;width:100%" data-act="discard-session">Discard</button>`);
}
function saveActive(rowsOverride, media) {
  const a = S.active; if (!a) return;
  const p = getProject(a.pid); const sec = Math.round(elapsed(a));
  if (a.we) { if (sec > 0) p.logs.push({ id: uid(), sid: a.sid, start: a.start, sec, rows: 0, src: 'timer', kind: 'we', ...(media ? { media } : {}) }); S.active = null; save(); keepAwake(false); return; }
  const fl = a.fl || {}, all = a.taps.map((t, i) => Math.round(t - (a.taps[i - 1] || 0))), sp = {};
  Object.keys(fl).forEach(i => { if (+i < a.taps.length) { const bt = (a.fb || {})[i] || '', k = fl[i] + '|' + bt, x = sp[k] = sp[k] || { sec: 0, rows: 0 }; x.sec += all[i]; x.rows++; } });
  const nSp = Object.values(sp).reduce((n, x) => n + x.rows, 0), secSp = Object.values(sp).reduce((n, x) => n + x.sec, 0);
  const rows = rowsOverride != null ? rowsOverride : Math.max(0, a.taps.length - nSp), secReg = Math.max(0, sec - secSp);
  if (secReg > 0 || rows > 0) {
    const rt = all.filter((_, i) => !fl[i]);
    p.logs.push({ id: uid(), sid: a.sid, start: a.start, sec: secReg, rows, src: a.taps.length ? 'taps' : 'timer', rt, ...(media ? { media } : {}) });
  }
  Object.entries(sp).forEach(([k, x]) => { const [kind, bt] = k.split('|'); p.logs.push({ id: uid(), sid: a.sid, start: a.start, sec: x.sec, rows: x.rows, src: 'taps', kind, ...(bt ? { bt } : {}) }); });
  S.active = null; save(); keepAwake(false);
}

// ---------- dialogs ----------
// Keep the dialog inside the part of the screen the on-screen keyboard leaves free, and let it (not the page behind) scroll.
function fitDialog() {
  const d = $('#dlg'), vv = window.visualViewport; if (!d || !d.open || !vv) return;
  d.style.setProperty('--vvh', vv.height + 'px'); d.style.setProperty('--vvt', (vv.offsetTop + 10) + 'px');
  d.classList.toggle('kb', window.innerHeight - vv.height > 80);
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fitDialog); visualViewport.addEventListener('scroll', fitDialog); }
document.addEventListener('focusin', e => {
  const d = $('#dlg'); if (!d || !d.open || !d.contains(e.target) || !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  [150, 450].forEach(ms => setTimeout(() => { fitDialog(); e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, ms));
});
function openDialog(html) { const d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; fitDialog(); }
const closeDialog = () => { const d = $('#dlg'); if (d.open) d.close(); d.classList.remove('kb'); };

function projectDialog(p) {
  const tpl = Object.keys(TEMPLATES).map(k => `<option>${k}</option>`).join('');
  openDialog(`<h2>${p ? 'Edit project' : 'New project'}</h2>
    <label class="field"><span>Name</span><input id="p-name" value="${esc(p ? p.name : '')}" placeholder="e.g. Autumn Raglan"></label>
    ${p ? '' : `<label class="field"><span>Start from</span><select id="p-tpl">${tpl}</select></label>`}
    <label class="field"><span>Sections — one per line: name, target rows, stitches per row (optional)</span>
      <textarea id="p-secs">${esc(p ? sectionsText(p.sections) : TEMPLATES['Top-down raglan'])}</textarea></label>
    <label class="field"><span>Your own time guess, in hours (optional, for the share card)</span><input id="p-est" type="number" min="0" step="0.5" value="${p && p.estHours ? p.estHours : ''}"></label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="save-project" data-id="${p ? p.id : ''}">Save</button></div>
    ${p ? `<button class="btn danger sm" style="margin-top:10px;width:100%" data-act="delete-project" data-id="${p.id}">Delete project</button>` : ''}`);
  const t = $('#p-tpl'); if (t) t.onchange = () => { $('#p-secs').value = TEMPLATES[t.value]; };
}
// "I'm already N rows in": adds an untimed starting-point entry so rows count but pace, days knit and streaks don't
function rowsDone(p, sid) { return p.logs.filter(l => l.sid === sid && !l.kind).reduce((a, l) => a + l.rows, 0); }
function setRowsDone(p, sid, n) {
  const delta = Math.round(n) - rowsDone(p, sid); if (!delta) return 0;
  const first = p.logs.length ? Math.min(...p.logs.map(l => l.start)) : Date.now();
  p.logs.push({ id: uid(), sid, start: Math.min(first, Date.now()) - 1000, sec: 0, rows: delta, src: 'set' }); return delta;
}
function setRowDialog(p) {
  const sid = selectedSection(p), opts = p.sections.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  openDialog(`<h2>Set current row</h2>
    <p class="label" style="margin-bottom:12px">Already part-way through? Say how many rows you've finished. It counts toward progress but not your timing or knitting days.</p>
    <label class="field"><span>Section</span><select id="sr-sid">${opts}</select></label>
    <label class="field"><span>Rows finished</span><input id="sr-n" type="number" min="0" inputmode="numeric" value="${rowsDone(p, sid)}"></label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="save-setrow" data-pid="${p.id}">Save</button></div>`);
}
function logDialog(p, logId) {
  const l = logId ? p.logs.find(x => x.id === logId) : null;
  const dt = new Date(l ? l.start : Date.now()); dt.setMinutes(dt.getMinutes() - dt.getTimezoneOffset());
  const opts = p.sections.map(s => `<option value="${s.id}" ${l && l.sid === s.id || (!l && s.id === selectedSection(p)) ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  openDialog(`<h2>${l ? 'Edit entry' : 'Add manual entry'}</h2>
    <label class="field"><span>Section</span><select id="l-sid">${opts}</select></label>
    <label class="field"><span>When</span><input id="l-when" type="datetime-local" value="${dt.toISOString().slice(0, 16)}"></label>
    <div class="two"><label class="field"><span>Minutes</span><input id="l-min" type="number" min="0" step="1" value="${l ? Math.round(l.sec / 60) : ''}"></label>
    <label class="field"><span>Rows</span><input id="l-rows" type="number" min="0" value="${l ? l.rows : ''}"></label></div>
    <label class="field"><span>Counts as</span><select id="l-kind"><option value="">Regular rows</option>${Object.entries(BKINDS).map(([k, n]) => `<option value="${k}" ${l && l.kind === k ? 'selected' : ''}>${n}s (own stats)</option>`).join('')}<option value="we" ${l && l.kind === 'we' ? 'selected' : ''}>Weaving in ends (own stats)</option></select></label>
    <label class="field"><span>Bind-off method (if a bind-off)</span><select id="l-bt"><option value="">Not set</option>${Object.entries(BTYPES).map(([k, n]) => `<option value="${k}" ${l && l.kind !== 'co' && l.bt === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="field"><span>Cast-on method (if a cast-on)</span><select id="l-ct"><option value="">Not set</option>${Object.entries(CTYPES).map(([k, n]) => `<option value="${k}" ${l && l.kind === 'co' && l.bt === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    ${mediaField(l && l.media)}
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="save-log" data-pid="${p.id}" data-id="${l ? l.id : ''}">Save</button></div>
    ${l ? `<button class="btn danger sm" style="margin-top:10px;width:100%" data-act="delete-log" data-pid="${p.id}" data-id="${l.id}">Delete entry</button>` : ''}`);
}

// ---------- views ----------
const todayStr = () => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

function homeView() {
  const liveP = S.projects.filter(p => !['finished', 'frogged'].includes(projStatus(p))); // Time and Rows count every project, archived ones too; "Active" is only the live count
  const tot = S.projects.reduce((a, p) => { const s = stats(p); a.t += s.totalSec; a.r += s.totalRows; return a; }, { t: 0, r: 0 });
  const activeBanner = S.active ? (() => { const p = getProject(S.active.pid); return p ? `<div class="banner"><span>Session running · ${esc(p.name)}</span><a class="btn sm" href="#/p/${p.id}">Open</a></div>` : ''; })() : '';
  const card = p => {
    const s = stats(p), cur = s.per.find(x => x.s.target && x.left > 0);
    return `<a class="card" href="#/p/${p.id}" style="display:block">
      <div class="head-row"><div><h2>${esc(p.name)}</h2><div class="sub">${p.type && p.type !== 'sweater' ? esc(ptype(p).name) + ' · ' : ''}${cur ? esc(cur.s.name) + ' · ' : ''}${Math.round(s.wp * 100)}% done</div></div>${statusPill(p)}</div>
      <div class="trip"><div><b>${fmtDur(s.totalSec)}</b><span>Time</span></div><div><b>${fmtNum(s.totalRows)}</b><span>Rows</span></div><div><b>${s.avg ? fmtDur(s.avg) : '–'}</b><span>Avg row</span></div></div>
      <div class="bar"><i style="width:${s.wp * 100}%"></i></div></a>`;
  };
  const archRow = p => { const s = stats(p); return `<a class="arc" href="#/p/${p.id}"><div><b>${esc(p.name)}</b><span class="label">${fmtDur(s.totalSec)} · ${fmtNum(s.totalRows)} rows</span></div>${statusPill(p)}</a>`; };
  const sorted = [...S.projects].sort((a, b) => statusRank(a) - statusRank(b));
  const isArch = p => ['finished', 'frogged'].includes(projStatus(p));
  const live = sorted.filter(p => !isArch(p)), arch = sorted.filter(isArch);
  const cards = live.map(card).join('') || (arch.length ? '<div class="card empty" style="padding:22px">Nothing in progress right now.</div>' : '');
  const archive = arch.length ? `<button class="arch-head" data-act="toggle-archive" aria-expanded="${!!S.archiveOpen}"><span>Archive · ${arch.length}</span><span class="chev ${S.archiveOpen ? 'open' : ''}">›</span></button>${S.archiveOpen ? `<div class="card arch-list">${arch.map(archRow).join('')}</div>` : ''}` : '';
  return `<header class="hd"><h1>Knitting</h1><span class="date">${todayStr()}</span></header>${activeBanner}
    ${S.projects.length ? `<div class="card"><div class="trip"><div><b>${fmtDur(tot.t)}</b><span>Time</span></div><div><b>${fmtNum(tot.r)}</b><span>Rows</span></div><div><b>${liveP.length}</b><span>Active</span></div></div></div>
    ${homeGoals()}<div class="eyebrow">Projects</div>${cards}${archive}` : `<div class="card empty"><h2>No projects yet</h2><p>Start one, or load a sample to see what the stats look like.</p></div>`}
    <div class="btns"><button class="btn dark" data-act="new-project">New project</button><button class="btn" data-act="sample">Load sample</button></div>
    <div class="eyebrow" style="margin-top:22px">Your data</div><div class="card"><div class="label" style="margin-bottom:10px">Projects are stored in this browser only. Save a backup to move them to another device or keep a copy.</div>
    <div class="btns"><button class="btn" data-bk="export">Back up</button><label class="btn" style="cursor:pointer">Restore<input type="file" accept="application/json,.json" hidden data-bk-import></label></div>
    <div class="label" style="margin:14px 0 10px">Or move a single project: open it and tap Export this project, then add the file here on another device. This adds a new project and never replaces anything.</div>
    <label class="btn" style="cursor:pointer;width:100%">Import a project<input type="file" accept="application/json,.json" hidden data-bk-import-project></label></div>
    <div class="appver">Knitting Buddy · version ${APP_VERSION}</div>`;
}

let MORE_OPEN = false; // the "More" fold on the Knit card (resets on reload)
const SESS_OPEN = {}; // which projects have their whole session log showing (resets on reload)
function projectView(p) {
  const st = stats(p), a = S.active && S.active.pid === p.id ? S.active : null;
  const cur = selectedSection(p), curS = p.sections.find(s => s.id === cur);
  const curPer = st.per.find(x => x.s.id === cur);
  const other = S.active && !a ? getProject(S.active.pid) : null;
  const pts = sessionPoints(p);
  const segs = p.sections.map(s => `<button class="${s.id === cur ? 'on' : ''}" data-act="pick" data-id="${s.id}">${s.finished ? '✓ ' : ''}${esc(s.name)}</button>`).join('');
  const rowNow = curPer ? curPer.rows + (a ? plainTaps(a) : 0) : 0;
  const hasEst = st.targetRows || st.manual;
  const projectedStr = hasEst ? fmtDur(st.projected) : '–';
  const leftStr = hasEst ? (st.pct >= 1 && !st.manual ? 'Done' : st.missing ? '–' : fmtDur(st.remaining)) : '–';
  const grid = st.per.map(x => {
    const v = p.logs.filter(l => l.sid === x.s.id && !l.kind && l.rows > 0 && l.sec > 0).sort((m, n) => m.start - n.start).map(l => l.sec / l.rows);
    const chg = v.length > 1 ? Math.round((v[v.length - 1] / v[0] - 1) * -100) : null;
    return `<div><h3>${x.s.finished ? '✓ ' : ''}${esc(x.s.name)}</h3><div class="label">${x.s.finished ? 'Finished · ' : ''}${x.rows}${x.s.target ? ' / ' + x.s.target : ''} rows · ${fmtDur(x.sec)}</div>
      ${x.s.target ? `<div class="bar"><i style="width:${x.pct * 100}%"></i></div>` : ''}
      ${x.s.target && !x.finished && x.est > 0 ? `<div class="label est" style="margin-top:6px">≈ ${fmtDur(x.est)} left${x.coEst > 0 ? ` · incl. ${fmtDur(x.coEst)} cast-on` : ''}${x.boEst > 0 ? ` · incl. ${fmtDur(x.boEst)} bind-off` : ''}</div>${x.basis && x.left > 0 ? `<div class="label est" style="margin-top:2px">Rows estimated from ${esc(x.basis)}</div>` : ''}` : ''}${!x.finished && x.coNote ? `<div class="label est" style="margin-top:4px">${esc(x.coNote)}</div>` : ''}${!x.finished && x.boNote ? `<div class="label est" style="margin-top:4px">${esc(x.boNote)}</div>` : ''}
      ${spark(v, '#ed6c34', '#f7c9db')}<div class="up">${x.avg ? fmtDur(x.avg) + '/row' : ''}${chg !== null ? ' · ' + (chg >= 0 ? 'Up ' : 'Down ') + Math.abs(chg) + '%' : ''}</div></div>`;
  }).join('');
  const allLogs = [...p.logs].sort((m, n) => n.start - m.start), SESS_SHOW = 5, sessOpen = !!SESS_OPEN[p.id];
  const logs = allLogs.slice(0, sessOpen ? allLogs.length : SESS_SHOW).map(l => {
    const s = p.sections.find(x => x.id === l.sid);
    return `<div class="list-item"><div><b>${esc(s ? s.name : '?')}</b><div class="meta">${new Date(l.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${l.kind === 'we' ? '' : l.rows + ' rows · '}${fmtDur(l.sec)}${l.rows && l.kind !== 'we' ? ' · ' + fmtDur(l.sec / l.rows) + '/row' : ''}${l.kind ? ' · ' + KLABEL[l.kind].toLowerCase() + (l.bt ? ' (' + methodsOf(l.kind)[l.bt] + ')' : '') : ''}${l.src === 'manual' ? ' · manual' : ''}${mediaById(l.media) ? ' · ' + esc(mediaById(l.media).name) : ''}</div></div><button class="btn sm" data-act="edit-log" data-pid="${p.id}" data-id="${l.id}">Edit</button></div>`;
  }).join('');
  // pattern links, what you're listening to, and the row type sit behind one fold, so they don't push the buttons down
  const patLinks = curS ? secPatternLinks(p, curS) : '', mediaLine = a && a.pid === p.id ? `<button class="linkbtn media-line" data-act="active-media">${mediaById(a.media) ? '♪ ' + esc(mediaById(a.media).name) + ' · change' : '+ What are you watching or listening to?'}</button>` : '', kindRow = a && !a.we ? rowKindHTML(a) : '';
  const moreSum = [patLinks ? 'Pattern' : '', mediaLine ? (mediaById(a.media) ? '♪ ' + esc(mediaById(a.media).name) : 'Listening') : '', kindRow ? (a.nk ? 'Row flagged: ' + ({ co: 'cast-on', bs: 'bind-off setup', bo: 'bind-off' })[a.nk] : 'Row type') : ''].filter(Boolean).join(' · ');
  const more = patLinks || mediaLine || kindRow ? `<button type="button" class="morebtn ${a && a.nk ? 'flag' : ''}" data-act="more-tog" aria-expanded="${MORE_OPEN}"><b>More</b><span class="label">${moreSum}</span><span class="chev" style="transform:rotate(${MORE_OPEN ? 90 : 0}deg)" aria-hidden="true">›</span></button>${MORE_OPEN ? `<div class="morebody">${patLinks}${mediaLine}${kindRow}</div>` : ''}` : '';
  const pace = st.projected && st.targetRows && st.pct < 1 ? `<span class="pill">${Math.min(99, Math.round(st.wp * 100))}% done</span>` : st.pct >= 1 ? '<span class="pill blue">Finished</span>' : '';
  return `<a class="back" href="#/">‹ Projects</a>
    <header class="hd"><h1>${esc(p.name)}<button class="name-edit" data-act="edit-project" data-id="${p.id}" aria-label="Edit project"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg></button></h1></header>
    <label class="statusrow"><span class="label">Status</span><select class="statusel s-${projStatus(p)}" data-status="${p.id}" aria-label="Project status">${STATUSES.map(s => `<option value="${s[0]}" ${projStatus(p) === s[0] ? 'selected' : ''}>${s[1]}</option>`).join('')}</select></label>
    ${other ? `<div class="banner"><span>Session running on ${esc(other.name)}</span><a class="btn sm" href="#/p/${other.id}">Open</a></div>` : ''}
    <div class="trip top"><div><b>${fmtDur(st.totalSec)}</b><span>Time</span></div><div><b>${fmtNum(st.totalRows)}</b><span>Rows</span></div><div><b>${st.avg ? fmtDur(st.avg) : '–'}</b><span>Avg row</span></div></div>

    <div class="card" id="pj-knit">
      <div class="seg">${segs}</div>
      <div class="timer" data-timer>${a ? fmtClock(elapsed(a)) : '00:00'}</div>
      <div class="rowline">${a && a.we ? 'Weaving in ends' : curS ? `Row <b data-rownow>${rowNow + 1}</b>${curS.target ? ' of ' + curS.target : ''}${sideAt(p, curS, rowNow) ? ` · <b class="side-${sideAt(p, curS, rowNow)}">${sideAt(p, curS, rowNow)}</b>` : ''}` : ''}${a && !a.we ? ` · this session <b data-tapcount>+${a.taps.length}</b>` : ''}</div>
      ${curS && !(a && a.we) ? partsPanel(p, curS, rowNow) : ''}
      ${curS ? `<button class="secnote ${curS.note ? 'has' : ''}" data-act="sec-note" data-pid="${p.id}" data-id="${curS.id}" aria-label="${curS.note ? 'Edit note' : 'Add a note'}">${curS.note ? `<span class="note-text">${esc(curS.note)}</span><svg class="note-edit" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>` : '+ Add a note for this section'}</button>` : ''}
      ${a ? `<div class="tapline"><button class="pausebtn" data-act="toggle" aria-label="${a.resumedAt ? 'Pause' : 'Resume'}">${a.resumedAt ? '<svg viewBox="0 0 12 15" width="14" height="18" aria-hidden="true"><rect x="0" y="0" width="4" height="15" rx="1" fill="currentColor"/><rect x="8" y="0" width="4" height="15" rx="1" fill="currentColor"/></svg>' : '<svg viewBox="0 0 12 15" width="14" height="18" aria-hidden="true"><path d="M1 1l10 6.5L1 14z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'}</button>${a.we ? '<button class="tap" data-act="finish">Done weaving</button>' : `<button class="tap" data-act="tap" ${other ? 'disabled' : ''}>Row done</button>`}</div>` : `<button class="tap" data-act="tap" ${other ? 'disabled' : ''}>Start knitting</button>`}
      ${a ? `<div class="btns">${a.we ? '' : `<button class="btn pill" data-act="undo" ${a.taps.length ? '' : 'disabled'}>Undo row</button>`}<button class="btn stopbtn" data-act="finish">Stop session</button></div>`
      : `<div class="btns"><button class="btn" data-act="add-log" data-pid="${p.id}">Manual entry</button><button class="btn" data-act="set-row" data-pid="${p.id}">Set current row</button></div><button class="btn" style="width:100%;margin-top:10px" data-act="start-weave" ${other ? 'disabled' : ''}>Time weaving in ends</button>`}
      ${curS ? `<button class="btn sm secfin ${curS.finished ? 'is' : ''}" data-act="sec-finish" data-pid="${p.id}" data-id="${curS.id}">${curS.finished ? `✓ ${esc(curS.name)} finished · Reopen` : `Mark ${esc(curS.name)} finished`}</button>` : ''}
      ${more}
    </div>

    ${goalsCard(p, st)}

    <div class="card" id="pj-pace">
      <div class="head-row"><h2>Pace</h2>${pace}</div>
      <div class="trip"><div><b>${leftStr}</b><span>Est. left</span></div><div><b>${projectedStr}</b><span>Projected total</span></div><div><b>${st.pct < 1 ? Math.min(99, Math.round(st.wp * 100)) : 100}<small>%</small></b><span>Done</span></div></div>
      ${st.skipped.length && projStatus(p) !== 'finished' ? `<div class="label pace-note">Not in this estimate: ${st.skipped.map(esc).join(', ')} (no row count). <button class="linkbtn" data-act="edit-project" data-id="${p.id}">Add a time estimate</button></div>` : ''}
      ${st.prevUsed && st.prevP ? `<div class="label pace-note">Estimates lean on your previous knit (knit ${st.prevP.run || 1}) until this one has a few rows of its own.</div>` : ''}
      ${paceCardBody(p)}
    </div>
    ${habitsCard(p)}

    ${seriesCompareHTML(p)}
    <div class="eyebrow">Average by stitch type</div>
    <div class="card">${kindHTML(p.logs.map(l => ({ l, s: p.sections.find(x => x.id === l.sid) })).filter(x => x.s && x.l.src !== 'set' && !x.l.kind), `Set a stitch type on each section (Edit project → Sections) to see ribbing, stockinette, colorwork and pattern averages. Your overall average is ${st.avg ? fmtDur(st.avg) + ' a row' : 'not available yet'}.`)}</div>
    ${bindoffCard(p, st)}${weaveCard(p, st)}
    <div id="pj-patterns">${patternsCard(p)}</div>

    <div id="pj-charts">${chartsCard(p)}</div>

    <div id="pj-details">${detailsCard(p)}</div>
    <div class="eyebrow" id="pj-sections">Sections</div>
    <div class="card"><div class="grid2">${grid}</div></div>

    <div class="eyebrow" id="pj-sessions">Sessions</div>
    <div class="card">${logs || '<div class="label">Nothing logged yet.</div>'}${allLogs.length > SESS_SHOW ? `<button class="btn sm sess-more" data-act="sess-toggle" data-id="${p.id}">${sessOpen ? 'Show fewer' : `Show all ${allLogs.length} sessions`}</button>` : ''}</div>
    <div class="btns" style="margin-bottom:20px"><a class="btn dark" href="#/share/${p.id}">${ptype(p).noun[0].toUpperCase() + ptype(p).noun.slice(1)} unraveled</a><button class="btn" data-act="edit-project" data-id="${p.id}">Edit project</button></div>
    <div class="btns" style="margin:-8px 0 20px"><button class="btn" data-bk="export-project" data-id="${p.id}">Export this project</button></div>
    <div class="btns" style="margin-bottom:20px"><a class="btn" href="#/notes/${p.id}">Print notes</a><button class="btn" data-act="knit-again" data-id="${p.id}">Knit again</button></div>
    <button class="btn danger sm" style="width:100%;margin-bottom:28px" data-act="delete-project" data-id="${p.id}">Delete project</button>`;
}

function updateTimer() {
  const a = S.active; if (!a) return;
  const t = $('[data-timer]'); if (t) t.textContent = fmtClock(elapsed(a));
}
setInterval(updateTimer, 500);

// bind-off rounds get their own numbers; they never feed the row averages above
let BCF = 'all'; // bind-off / cast-on card: which pill is picked (all · co · bo)
// time spent weaving in ends: part of the knitting, never a row
function weaveCard(p, st) {
  const w = st.special && st.special.we; if (!w || !w.sec) return '';
  return `<div class="card"><div class="head-row"><h2>Weaving in ends</h2></div><div class="trip"><div><b>${fmtDur(w.sec)}</b><span>Time</span></div><div><b>${w.rows}</b><span>${w.rows === 1 ? 'Session' : 'Sessions'}</span></div><div><b>${st.totalSec ? Math.round(w.sec / st.totalSec * 100) : 0}<small>%</small></b><span>Of all time</span></div></div></div>`;
}
function bindoffCard(p, st, extra = '') {
  const k = Object.keys(BKINDS).filter(x => st.special[x] && (st.special[x].rows || st.special[x].sec)); if (!k.length) return '';
  const hasCo = k.includes('co'), hasBo = k.some(x => x !== 'co'), f = BCF === 'co' && hasCo ? 'co' : BCF === 'bo' && hasBo ? 'bo' : 'all';
  const kinds = f === 'all' ? k : f === 'co' ? ['co'] : k.filter(x => x !== 'co');
  const rate = v => v && v.st > 0 ? v.sec / v.st : 0, fmtR = r => r ? r.toFixed(2) + ' s/st' : '–';
  const unit = x => x === 'co' ? 'cast-on' : 'round';
  const tot = kinds.reduce((a, x) => ({ sec: a.sec + st.special[x].sec, st: a.st + (st.special[x].st || 0) }), { sec: 0, st: 0 });
  const seg = hasCo && hasBo ? `<div class="seg kseg" style="margin-bottom:14px">${[['all', 'All'], ['co', 'Cast-on'], ['bo', 'Bind-off']].map(([v, l]) => `<button class="${f === v ? 'on' : ''}" data-bcf="${v}">${l}</button>`).join('')}</div>` : '';
  const counts0 = [kinds.includes('co') ? plural(st.special.co.rows, 'cast-on') : '', ...kinds.filter(x => x !== 'co').length ? [plural(kinds.filter(x => x !== 'co').reduce((a, x) => a + st.special[x].rows, 0), 'round')] : []].filter(Boolean).join(' · ');
  const counts = counts0 + (f === 'all' ? '' : ' · ' + fmtDur(tot.sec));
  let rows = [];
  if (f === 'all') rows = kinds.map(x => ({ n: BKINDS[x] + 's', l: `${plural(st.special[x].rows, unit(x))} · ${fmtDur(st.special[x].sec)}`, r: rate(st.special[x]) }));
  else {
    const data = f === 'co' ? st.byCast : st.byType, names = f === 'co' ? CTYPES : BTYPES, ks = Object.keys(data || {}).filter(b => b || Object.keys(data).length > 1);
    rows = [...Object.keys(names), ''].filter(b => ks.includes(b)).map(b => {
      const d = data[b], parts = f === 'co' ? [['Cast-on', 'co']] : [['Setup', 'bs'], ['Bind-off', 'bo']];
      const lines = parts.filter(([, x]) => d[x]).map(([n, x]) => `${f === 'co' ? '' : n + ': '}${plural(d[x].rows, unit(x))} · ${rate(d[x]) ? fmtR(rate(d[x])) : fmtDur(d[x].sec)}`);
      return { n: b ? names[b] : 'Method not set', l: lines, r: parts.reduce((a, [, x]) => a + rate(d[x]), 0) };
    });
  }
  const mx = Math.max(0.0001, ...rows.map(r => r.r));
  return `<div class="eyebrow">Bind-off and cast-on</div><div class="card">${seg}<div class="kinds"><div class="kind all"><div><b>Overall</b><span class="label">${counts}</span></div><b>${f === 'all' ? fmtDur(tot.sec) : fmtR(rate(tot))}</b></div>
    ${rows.map(r => `<div class="kind"><div><b>${esc(r.n)}</b>${[].concat(r.l).map(t => `<span class="label">${t}</span>`).join('')}${r.r ? `<div class="bar" style="margin-top:6px"><i style="width:${r.r / mx * 100}%"></i></div>` : ''}</div><b>${fmtR(r.r)}</b></div>`).join('')}</div>
    ${tot.st ? '' : '<div class="label" style="margin-top:10px">Add a stitch count to each section (Edit project) to see time per stitch.</div>'}${extra}<div class="label" style="margin-top:10px">Kept out of your row counts and averages.</div></div>`;
}
function bindoffByType(st) {
  const blocks = [['By bind-off method', st.byType, BTYPES, [['Setup', 'bs'], ['Bind-off', 'bo']]], ['By cast-on method', st.byCast, CTYPES, [['Cast-on', 'co']]]];
  const line = (n, v) => v ? `<span class="label">${n}: ${plural(v.rows, n === 'Cast-on' ? 'cast-on' : 'round')} · ${v.rows ? fmtDur(v.sec / v.rows) + (n === 'Cast-on' ? ' each' : '/round') : fmtDur(v.sec)}</span>` : '';
  return blocks.map(([title, data, names, lines]) => {
    const ks = Object.keys(data || {}).filter(b => b || Object.keys(data).length > 1); if (!ks.length) return '';
    return `<div class="eyebrow" style="margin:16px 0 6px">${title}</div><div class="kinds">${[...Object.keys(names), ''].filter(b => ks.includes(b)).map(b => `<div class="kind"><div><b>${b ? names[b] : 'Method not set'}</b>${lines.map(([n, k]) => line(n, data[b][k])).join('')}</div></div>`).join('')}</div>`;
  }).join('');
}
// "The row you're on is…" under the timer: applied when you tap Row done (the tap finishes that row), then it goes back to Regular
const rowKindHTML = a => `<div class="rowkind"><span class="label">The row you're on is</span><div class="seg">${[['', 'Regular'], ['co', 'Cast-on'], ['bs', 'Bind-off setup'], ['bo', 'Bind-off']].map(([v, l]) => `<button class="${(a.nk || '') === v ? 'on' : ''}" data-act="rowkind" data-k="${v}">${l}</button>`).join('')}</div>${a.nk ? `<span class="label" style="margin-top:8px">${a.nk === 'co' ? 'Cast-on' : 'Bind-off'} method</span><div class="seg wrapseg">${Object.entries(methodsOf(a.nk)).map(([v, l]) => `<button class="${((a.nk === 'co' ? a.ct : a.bt) || '') === v ? 'on' : ''}" data-act="bindtype" data-k="${v}">${l}</button>`).join('')}</div>` : ''}</div>`;
