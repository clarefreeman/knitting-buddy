// ---------- backup & restore: one .json file with your projects and attached pattern files ----------
const bkRead = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
async function backupExport() {
  const files = {};
  for (const p of S.projects) for (const pt of (p.patterns || [])) { const rec = await idb.get(pt.id); if (rec && rec.blob) files[pt.id] = { name: rec.name, type: rec.type, data: await bkRead(rec.blob) }; }
  const blob = new Blob([JSON.stringify({ app: 'knitting-buddy', v: 1, saved: Date.now(), state: S, files })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `knitting-buddy-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function backupImport(file) {
  let d; try { d = JSON.parse(await file.text()); } catch (e) { return alert('That file isn\'t a Knitting Buddy backup.'); }
  if (d.app !== 'knitting-buddy' || !d.state || !Array.isArray(d.state.projects)) return alert('That file isn\'t a Knitting Buddy backup.');
  if (!confirm(`Replace everything in this browser with the backup (${d.state.projects.length} project${d.state.projects.length === 1 ? '' : 's'})? What's here now will be lost.`)) return;
  for (const [id, f] of Object.entries(d.files || {})) await idb.put(id, { blob: await (await fetch(f.data)).blob(), name: f.name, type: f.type });
  localStorage.setItem(KEY, JSON.stringify(d.state)); location.hash = '#/'; location.reload();
}
// ---------- one project at a time: export it as a file, import a file as a new project (nothing else is touched) ----------
async function projectExport(pid) {
  const p = getProject(pid); if (!p) return; const files = {};
  for (const pt of (p.patterns || [])) { const rec = await idb.get(pt.id); if (rec && rec.blob) files[pt.id] = { name: rec.name, type: rec.type, data: await bkRead(rec.blob) }; }
  const mids = new Set((p.logs || []).map(l => l.media).filter(Boolean)), media = (S.media || []).filter(m => mids.has(m.id));
  const blob = new Blob([JSON.stringify({ app: 'knitting-buddy', v: 1, kind: 'project', saved: Date.now(), project: p, media, files })], { type: 'application/json' });
  const name = (p.name || 'project').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.knitting-buddy.json', file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: p.name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } // phones: the share sheet (AirDrop, Files, Messages…)
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function projectImport(file) {
  let d; try { d = JSON.parse(await file.text()); } catch (e) { return alert('That file isn\'t a Knitting Buddy project.'); }
  if (d && d.app === 'knitting-buddy' && d.state && !d.project) return alert('That file is a full backup, not a single project. Use Restore to load a full backup (it replaces everything here).');
  if (!d || d.app !== 'knitting-buddy' || d.kind !== 'project' || !d.project || !Array.isArray(d.project.sections)) return alert('That file isn\'t a Knitting Buddy project.');
  const p = JSON.parse(JSON.stringify(d.project)), nLogs = (p.logs || []).length;
  if (!confirm(`Add “${p.name}” (${p.sections.length} section${p.sections.length === 1 ? '' : 's'}, ${nLogs} logged entr${nLogs === 1 ? 'y' : 'ies'}) as a new project? Nothing else here is changed.`)) return;
  if (S.projects.some(x => x.id === p.id)) p.id = uid();
  if (S.projects.some(x => x.name === p.name)) p.name += ' (imported)';
  const map = {}; // pattern files are kept in the browser's file store under their id; give any that would clash a new one
  for (const pt of (p.patterns || [])) { const old = pt.id; if (await idb.get(old)) pt.id = uid(); map[old] = pt.id; const f = (d.files || {})[old]; if (f) await idb.put(pt.id, { blob: await (await fetch(f.data)).blob(), name: f.name, type: f.type }); }
  (p.charts || []).forEach(ch => { if (ch.src && map[ch.src.pat]) ch.src.pat = map[ch.src.pat]; });
  S.media = S.media || []; const mmap = {};
  (d.media || []).forEach(m => { const twin = typeof mediaKey === 'function' && S.media.find(x => mediaKey(x.name) === mediaKey(m.name)); if (twin) mmap[m.id] = twin.id; else { const id = S.media.some(x => x.id === m.id) ? uid() : m.id; S.media.push({ ...m, id }); mmap[m.id] = id; } });
  (p.logs || []).forEach(l => { if (l.media && mmap[l.media]) l.media = mmap[l.media]; });
  S.projects.push(p); save(); location.hash = '#/p/' + p.id; render();
}
document.addEventListener('click', e => { const t = e.target.closest('[data-bk]'); if (!t) return; if (t.dataset.bk === 'export') backupExport(); else if (t.dataset.bk === 'export-project') projectExport(t.dataset.id); });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-bk-import-project]')) { const f = e.target.files[0]; e.target.value = ''; if (f) projectImport(f); } });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-bk-import]')) { const f = e.target.files[0]; e.target.value = ''; if (f) backupImport(f); } });
