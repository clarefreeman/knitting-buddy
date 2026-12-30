// ---------- router ----------
function render() {
  const h = location.hash.slice(1) || '/';
  const [, a, b, c] = h.split('/');
  const el = $('#app');
  const p = b && getProject(b);
  renderTabs(a, p);
  if (a === 'p' && p) el.innerHTML = projectView(p);
  else if (a === 'share' && p) { shareView(p); }
  else if (a === 'chart' && p && (p.charts || []).find(x => x.id === c)) { chartView(p, p.charts.find(x => x.id === c)); }
  else if (a === 'pattern' && p && (p.patterns || []).find(x => x.id === c)) { patternView(p, p.patterns.find(x => x.id === c)); }
  else if (a === 'info' && p) el.innerHTML = infoView(p);
  else if (a === 'notes' && p) el.innerHTML = notesView(p);
  else if (a === 'stats' && b === 'share') statsShareView();
  else if (a === 'stats') el.innerHTML = statsView();
  else if (a === 'setup') wizView(b || 'new');
  else if (a === 'draft') el.innerHTML = draftView();
  else el.innerHTML = homeView();
  el.classList.toggle('wide', a === 'pattern' || a === 'chart');
  if (a !== 'setup') WZ = null;
  window.scrollTo(0, 0); centerSegs();
}
window.addEventListener('hashchange', render);

// ---------- actions ----------
const actions = {
  close: closeDialog,
  'part-done': el => { const p = getProject(location.hash.split('/')[2]), s = p && p.sections.find(x => x.id === el.dataset.sid); if (!s) return; s.parts[+el.dataset.k].actual = +el.dataset.n; save(); render(); },
  'part-undo': el => { const p = getProject(location.hash.split('/')[2]), s = p && p.sections.find(x => x.id === el.dataset.sid); if (!s) return; delete s.parts[+el.dataset.k].actual; save(); render(); },
  'sess-toggle': el => { SESS_OPEN[el.dataset.id] = !SESS_OPEN[el.dataset.id]; const y = window.scrollY; render(); window.scrollTo(0, y); },
  'toggle-archive': () => { S.archiveOpen = !S.archiveOpen; save(); render(); },
  'new-project': () => { WZ = null; location.hash = '#/setup/new'; },
  'edit-project': t => { WZ = null; location.hash = '#/setup/' + t.dataset.id; },
  sample: () => { const p = makeSample(); S.projects.push(p); save(); location.hash = '#/p/' + p.id; render(); },
  'save-project': t => {
    const name = $('#p-name').value.trim() || 'Untitled sweater';
    const est = parseFloat($('#p-est').value) || 0;
    if (t.dataset.id) { const p = getProject(t.dataset.id); p.name = name; p.estHours = est; p.sections = parseSections($('#p-secs').value, p.sections); }
    else { const p = { id: uid(), name, created: Date.now(), sections: parseSections($('#p-secs').value), logs: [], estHours: est }; S.projects.push(p); location.hash = '#/p/' + p.id; }
    save(); closeDialog(); render();
  },
  'delete-project': t => { const dp = getProject(t.dataset.id); if (!dp) return; const nl = dp.logs.length, np = (dp.patterns || []).length, nc = (dp.charts || []).length; if (!confirm(`Delete “${dp.name}”?\n\nThis permanently removes its ${nl} logged entr${nl === 1 ? 'y' : 'ies'}${np ? `, ${np} pattern file${np === 1 ? '' : 's'}` : ''}${nc ? ` and ${nc} chart${nc === 1 ? '' : 's'}` : ''}. It can't be undone.`)) return; (getProject(t.dataset.id).patterns || []).forEach(x => idb.del(x.id)); if (S.active && S.active.pid === t.dataset.id) S.active = null; S.projects = S.projects.filter(p => p.id !== t.dataset.id); save(); closeDialog(); location.hash = '#/'; render(); },
  pick: t => {
    const p = getProject(location.hash.split('/')[2]); if (!p) return;
    if (S.active && S.active.pid === p.id && S.active.sid !== t.dataset.id) { saveActive(); startSession(p.id, t.dataset.id); }
    sel[p.id] = t.dataset.id; render();
  },
  'more-tog': () => { MORE_OPEN = !MORE_OPEN; const y = window.scrollY; render(); window.scrollTo(0, y); },
  'parts-tog': t => { const o = PARTS_OPEN[t.dataset.sid] = PARTS_OPEN[t.dataset.sid] || {}; o[t.dataset.k] = !o[t.dataset.k]; const y = window.scrollY; render(); window.scrollTo(0, y); },
  'pace-v': t => { PACEV = t.dataset.k; const y = window.scrollY; render(); window.scrollTo(0, y); },
  'hab-v': t => { HABV = t.dataset.k; const y = window.scrollY; render(); window.scrollTo(0, y); },
  'start-weave': () => { const p = getProject(location.hash.split('/')[2]); if (!p || S.active || !selectedSection(p)) return; startWeave(p.id, selectedSection(p)); render(); },
  start: () => { const p = getProject(location.hash.split('/')[2]); startSession(p.id, selectedSection(p)); render(); },
  tap: () => {
    const p = getProject(location.hash.split('/')[2]); if (!p) return;
    if (!S.active) { if (selectedSection(p)) { startSession(p.id, selectedSection(p)); render(); } return; } // first press just starts the clock
    if (S.active.pid !== p.id) return;
    if (!S.active.resumedAt) { S.active.resumedAt = Date.now(); }
    tapRow(S.active); save();
    if (navigator.vibrate) navigator.vibrate(12);
    const y = window.scrollY; render(); window.scrollTo(0, y); // stay put, so the next Row done is right where you left it
  },
  bindtype: t => { const a = S.active; if (!a) return; const f = a.nk === 'co' ? 'ct' : 'bt'; a[f] = a[f] === t.dataset.k ? '' : t.dataset.k; save(); const y = window.scrollY; render(); window.scrollTo(0, y); },
  rowkind: t => { if (!S.active) return; S.active.nk = t.dataset.k || ''; save(); const y = window.scrollY; render(); window.scrollTo(0, y); },
  undo: () => { if (S.active) { untapRow(S.active); save(); const y = window.scrollY; render(); window.scrollTo(0, y); } },
  toggle: () => { const a = S.active; if (!a) return; if (a.resumedAt) { a.acc = elapsed(a); a.resumedAt = null; } else a.resumedAt = Date.now(); save(); const y = window.scrollY; render(); window.scrollTo(0, y); },
  finish: finishDialog,
  'finish-save': () => { const p = S.active && getProject(S.active.pid); saveActive(parseInt(($('#f-rows') || {}).value) || 0, mediaFromDialog()); closeDialog(); render(); },
  'discard-session': () => { if (confirm('Discard this session?')) { S.active = null; save(); keepAwake(false); closeDialog(); render(); } },
  'set-row': t => setRowDialog(getProject(t.dataset.pid)),
  'save-setrow': t => { const p = getProject(t.dataset.pid), n = parseInt($('#sr-n').value); if (isNaN(n) || n < 0) return; if (setRowsDone(p, $('#sr-sid').value, n)) bumpStatus(p); save(); closeDialog(); render(); },
  'add-log': t => logDialog(getProject(t.dataset.pid), null),
  'edit-log': t => logDialog(getProject(t.dataset.pid), t.dataset.id),
  'save-log': t => {
    const p = getProject(t.dataset.pid); const when = new Date($('#l-when').value);
    const data = { sid: $('#l-sid').value, start: isNaN(+when) ? Date.now() : +when, sec: Math.round((parseFloat($('#l-min').value) || 0) * 60), rows: parseInt($('#l-rows').value) || 0 }, kind = $('#l-kind').value, bt = kind && kind !== 'we' ? (kind === 'co' ? $('#l-ct').value : $('#l-bt').value) : '';
    const media = mediaFromDialog();
    if (t.dataset.id) { const lg = p.logs.find(l => l.id === t.dataset.id); Object.assign(lg, data); if (kind) lg.kind = kind; else delete lg.kind; if (bt) lg.bt = bt; else delete lg.bt; if (media) lg.media = media; else delete lg.media; }
    else { p.logs.push({ id: uid(), src: 'manual', ...data, ...(kind ? { kind } : {}), ...(bt ? { bt } : {}), ...(media ? { media } : {}) }); bumpStatus(p); }
    save(); closeDialog(); render();
  },
  'delete-log': t => { const p = getProject(t.dataset.pid); p.logs = p.logs.filter(l => l.id !== t.dataset.id); save(); closeDialog(); render(); },
  'del-pattern': t => { if (confirm('Remove this pattern file from the project?')) removePattern(t.dataset.pid, t.dataset.id); },
  garment: t => { draftSetGarment(S.draft, t.dataset.g); save(); render(); },
  'even-fill': t => { S.draft.evenFrom = +t.dataset.a; S.draft.evenTo = +t.dataset.b; save(); const y = scrollY; render(); scrollTo(0, y); },
  'active-media': () => { if (!S.active) return; openDialog(`<h2>What's on?</h2>${mediaField(S.active.media)}
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="active-media-save">Save</button></div>`); },
  'active-media-save': () => { if (!S.active) return closeDialog(); const m = mediaFromDialog(); if (m) S.active.media = m; else delete S.active.media; save(); closeDialog(); render(); },
  'sec-note': t => { const p = getProject(t.dataset.pid), s = p && p.sections.find(x => x.id === t.dataset.id); if (!s) return;
    openDialog(`<h2>Notes · ${esc(s.name)}</h2><label class="field"><span>Stitch counts, reminders, pattern changes…</span><textarea id="sn-text" rows="7" placeholder="e.g. Dec every 4th row. Switch to 3.5 mm after the ribbing.">${esc(s.note || '')}</textarea></label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="sec-note-save" data-pid="${p.id}" data-id="${s.id}">Save</button></div>`); setTimeout(() => { const a = $('#sn-text'); if (a) a.focus(); }, 50); },
  'follow-chart': t => { sel[t.dataset.pid] = t.dataset.sid; followChartOpen(t.dataset.pid, t.dataset.id); },
  'setup-pattern': t => { window.PV_SETUP = true; location.hash = '#/pattern/' + t.dataset.pid + '/' + t.dataset.id; },
  'open-pattern': t => { sel[t.dataset.pid] = t.dataset.sid; location.hash = '#/pattern/' + t.dataset.pid + '/' + t.dataset.id; },
  'sec-finish': t => { const p = getProject(t.dataset.pid), s = p && p.sections.find(x => x.id === t.dataset.id); if (!s) return;
    if (s.finished) { delete s.finished; sel[p.id] = s.id; }
    else {
      s.finished = true; const i = p.sections.indexOf(s), rest = [...p.sections.slice(i + 1), ...p.sections.slice(0, i)].find(x => !x.finished && x.target);
      if (!(S.active && S.active.pid === p.id)) { if (rest) sel[p.id] = rest.id; }
    }
    bumpStatus(p); save(); render(); },
  'sec-note-save': t => { const p = getProject(t.dataset.pid), s = p && p.sections.find(x => x.id === t.dataset.id); if (!s) return closeDialog(); const v = $('#sn-text').value.trim(); if (v) s.note = v; else delete s.note; save(); closeDialog(); render(); },
  'print-notes': () => window.print(),
  'knit-again': async t => { const p = getProject(t.dataset.id); if (!p) return;
    if (!confirm(`Start a new knit of “${seriesBase(p.name)}”?\n\nIt copies the setup — sections, gauge, needles, yarn list, patterns, charts and notes — with no sessions or progress. Estimates will lean on this knit's timings, and Stats can compare the two.`)) return;
    await knitAgain(p.id); render(); },
  'media-edit': t => mediaEditDialog(t.dataset.id),
  'media-save': t => mediaSave(t.dataset.id),
  'media-delete': t => mediaDelete(t.dataset.id),
  'draft-save': () => draftSaveAsProject(),
  unit: t => { draftSetUnit(S.draft, t.dataset.u); save(); render(); }
};
document.addEventListener('change', e => { const sid = e.target.dataset.status; if (sid) { const sp = getProject(sid); if (sp) { sp.status = e.target.value; save(); render(); } return; } const u = e.target.dataset.upload; if (u && e.target.files.length) { addPatternFiles(u, [...e.target.files]); e.target.value = ''; } });
document.addEventListener('click', e => {
  const pv = e.target.closest('[data-pv]'); if (pv) return pvAction(pv.dataset.pv, pv);
  const dl = e.target.closest('[data-dl]'); if (dl) return exportCard(+dl.dataset.dl, false);
  const sh = e.target.closest('[data-share]'); if (sh) return exportCard(+sh.dataset.share, true);
  const t = e.target.closest('[data-act]'); if (t && actions[t.dataset.act]) actions[t.dataset.act](t);
});
document.addEventListener('input', e => {
  const k = e.target.dataset.draft; if (!k) return;
  if (!S.draft) S.draft = defaultDraft();
  S.draft[k] = e.target.tagName === 'SELECT' ? e.target.value : parseFloat(e.target.value) || 0;
  if (k === 'shoeSys' || k === 'shoeSize') {
    draftApplyShoe(S.draft);
    if (k === 'shoeSize') ['sFoot', 'sCirc'].forEach(f => { const i = document.querySelector(`[data-draft="${f}"]`); if (i) i.value = S.draft[f]; });
  }
  save();
  if (e.target.tagName === 'SELECT') return render();
  if (k === 'evenFrom' || k === 'evenTo') $('#even-out').innerHTML = evenOutputHTML();
  else { $('#draft-out').innerHTML = draftOutputHTML(); const ep = $('#even-presets'); if (ep) ep.innerHTML = evenPresetsHTML(S.draft); }
});

if (!S.draft) S.draft = defaultDraft();
Object.keys(defaultDraft()).forEach(k => { if (!(k in S.draft)) S.draft[k] = defaultDraft()[k]; });
if (S.active && S.active.resumedAt) keepAwake(true);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

document.addEventListener('change', e => { if (e.target.id === 'sr-sid') { const p = getProject(location.hash.split('/')[2]); if (p) $('#sr-n').value = rowsDone(p, e.target.value); } });

// ---------- bottom bar: app tabs, or shortcuts when a project is open ----------
const PJ_TABS = [['pj-knit', 'Knit'], ['pj-patterns', 'Patterns'], ['pj-charts', 'Charts'], ['pj-details', 'Details'], ['pj-sessions', 'Sessions']];
function renderTabs(a, p) {
  const nav = $('.tabs'), mode = a === 'setup' ? 'setup' : a === 'p' && p ? 'project' : 'app';
  if (nav.dataset.mode !== mode) {
    nav.dataset.mode = mode; nav.className = 'tabs' + (mode === 'project' ? ' pj' : '');
    nav.innerHTML = mode === 'setup' ? '' : mode === 'project'
      ? '<a href="#/" class="back-tab" aria-label="All projects">‹</a>' + PJ_TABS.map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')
      : '<a href="#/" data-tab="home">Projects</a><a href="#/stats" data-tab="stats">Stats</a><a href="#/draft" data-tab="draft">Draft</a>';
  }
  if (mode === 'app') nav.querySelectorAll('a').forEach(t => t.classList.toggle('on', t.dataset.tab === (a === 'draft' ? 'draft' : a === 'stats' ? 'stats' : 'home')));
  else pjSpy();
}
function pjSpy() {
  const nav = $('.tabs'); if (nav.dataset.mode !== 'project') return;
  let cur = PJ_TABS[0][0];
  PJ_TABS.forEach(([id]) => { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top < innerHeight * .45) cur = id; });
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = PJ_TABS[PJ_TABS.length - 1][0];
  nav.querySelectorAll('[data-jump]').forEach(b => b.classList.toggle('on', b.dataset.jump === cur));
}
addEventListener('scroll', pjSpy, { passive: true });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-jump]'); if (!b) return;
  const el = document.getElementById(b.dataset.jump); if (!el) return;
  const top = b.dataset.jump === 'pj-knit' ? 0 : el.getBoundingClientRect().top + scrollY - 14;
  scrollTo({ top, behavior: 'smooth' });
});
render();

document.addEventListener('click', e => { const b = e.target.closest('[data-bcf]'); if (!b) return; BCF = b.dataset.bcf; const y = scrollY; render(); scrollTo(0, y); });
document.addEventListener('click', e => { const b = e.target.closest('[data-kw]'); if (!b) return; KW = b.dataset.kw; const y = scrollY; render(); scrollTo(0, y); });
