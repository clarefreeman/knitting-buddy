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
document.addEventListener('click', e => { const t = e.target.closest('[data-bk]'); if (!t) return; if (t.dataset.bk === 'export') backupExport(); });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-bk-import]')) { const f = e.target.files[0]; e.target.value = ''; if (f) backupImport(f); } });
