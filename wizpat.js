// ---------- setup wizard: attach the pattern PDF and pick which pages belong to which section ----------
// Draft data: WZ.d.pats = [{id, name, type, pages, sp: {sectionId: [from, to]}, isNew}], stored on save in project.patterns (same shape the pattern viewer uses).
const WZP = { blobs: new Map(), docs: new Map(), thumbs: new Map(), queue: [], busy: false, prev: null };
let VPG = null; // the same page picker, opened from the pattern viewer
const wpSecs = () => (WZ ? WZ.d.sections.filter(s => s.name.trim()) : PV.p.sections);
const wpActive = () => { const s = wpSecs(), st = WZ || VPG; if (!s.length) return null; if (!s.some(x => x.id === st.pgSec)) st.pgSec = s[0].id; return st.pgSec; };
const wpColor = sid => PALETTE[Math.max(0, wpSecs().findIndex(s => s.id === sid)) % PALETTE.length];
const wpBlob = async pat => WZP.blobs.get(pat.id) || (await idb.get(pat.id) || {}).blob;
async function wpDoc(pat) {
  if (!WZP.docs.has(pat.id)) WZP.docs.set(pat.id, (async () => { await loadPdfJs(); return pdfjsLib.getDocument({ data: await (await wpBlob(pat)).arrayBuffer() }).promise; })());
  return WZP.docs.get(pat.id);
}

// a section's pages: usually a run (sp = [from, to]); when pages are picked one by one they are kept as a list in pg, with sp as its outer limits
function pgList(pat, sid) {
  if (pat.pg && pat.pg[sid]) return pat.pg[sid];
  const r = pat.sp && pat.sp[sid]; if (!r || !r[0]) return []; const out = []; for (let k = r[0]; k <= (r[1] || r[0]); k++) out.push(k); return out;
}
const pgHas = (pat, sid, n) => pgList(pat, sid).includes(n);
function pgSet(pat, sid, list) {
  list = [...new Set(list)].sort((a, b) => a - b); pat.sp = pat.sp || {}; pat.pg = pat.pg || {};
  if (!list.length) { delete pat.sp[sid]; delete pat.pg[sid]; return; }
  pat.sp[sid] = [list[0], list[list.length - 1]];
  if (list.length === list[list.length - 1] - list[0] + 1) delete pat.pg[sid]; else pat.pg[sid] = list;
}
function pgText(list) { // [9,10,11,13] → "pages 9–11, 13"
  const runs = []; list.forEach(n => { const l = runs[runs.length - 1]; if (l && n === l[1] + 1) l[1] = n; else runs.push([n, n]); });
  return (list.length === 1 ? 'page ' : 'pages ') + runs.map(([a, b]) => a === b ? a : b === a + 1 ? a + ', ' + b : a + '–' + b).join(', ');
}
const wpModeBar = () => { const st = WZ || VPG, run = st.pickMode === 'run'; return `<div class="seg wp-mode" style="margin-top:8px"><button class="${run ? '' : 'on'}" data-wpg="mode" data-v="one">Single pages</button><button class="${run ? 'on' : ''}" data-wpg="mode" data-v="run">A run of pages</button></div>${run ? `<div class="label" style="margin-top:6px">${st.runFrom ? 'Now tap the last page of the run.' : 'Tap the first page of the run.'}</div>` : ''}`; };
function wizPattern(d) {
  const secs = wpSecs(), act = wpActive();
  const bar = secs.length ? `<div class="wp-sticky"><div class="label" style="margin-bottom:6px">Assigning pages to</div><div class="seg wp-seg">${secs.map(s => `<button class="${s.id === act ? 'on' : ''}" data-wpg="sec" data-id="${s.id}"><i style="background:${wpColor(s.id)}"></i>${esc(s.name)}</button>`).join('')}</div>
    <div class="label" style="margin-top:8px">${wpSummary(d, act)}</div>${wpModeBar()}</div>` : '';
  const cards = d.pats.map(pt => {
    const cells = Array.from({ length: pt.pages || 1 }, (_, i) => {
      const n = i + 1, on = pgHas(pt, act, n), dots = secs.filter(s => pgHas(pt, s.id, n)).map(s => `<u style="background:${wpColor(s.id)}" title="${esc(s.name)}"></u>`).join('');
      return `<div class="wp-cell ${on ? 'sel' : ''} ${WZ.runFrom === n ? 'from' : ''}" data-wpg="pick" data-pat="${pt.id}" data-n="${n}" role="button" tabindex="0" aria-label="Page ${n}"><div class="wp-th"><img alt="" data-th="${pt.id}:${n}"></div><span class="wp-n">${n}</span><span class="wp-dots">${dots}</span><button class="wp-z" data-wpg="preview" data-pat="${pt.id}" data-n="${n}" aria-label="Preview page ${n}">⤢</button></div>`;
    }).join('');
    return `<div class="card wz-card"><div class="head-row"><b style="font-size:18px;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(pt.name)}</b><button class="btn sm" data-wpg="rm" data-pat="${pt.id}">Remove</button></div>
      <div class="wp-grid">${cells}</div></div>`;
  }).join('');
  return `<p class="wz-sub">Optional. Add your pattern, then pick a section and tap its pages. Each tap adds or removes one page, so they don't have to be next to each other; switch to “A run of pages” to tap just the first and last of a stretch. Tap ⤢ on any page to look at it full size.</p>
    ${bar}${cards}
    <label class="btn" style="width:100%;cursor:pointer;margin-bottom:12px">${d.pats.length ? 'Add another PDF or image' : 'Add a PDF or image'}<input type="file" accept="application/pdf,image/*" multiple hidden data-wupload></label>
    <div class="label" id="wp-msg" style="margin:0 4px 12px"></div>`;
}
// ---- from the pattern viewer ----
function vpgOpen() { VPG = { pgSec: selectedSection(PV.p), mode: 'grid' }; $('#dlg').classList.add('wide'); vpgRender(true); }
function vpgRender(first) {
  const dlg = $('#dlg'), y = dlg.scrollTop, pat = PV.pat, secs = wpSecs(), act = wpActive();
  const cells = Array.from({ length: pat.pages || 1 }, (_, i) => {
    const n = i + 1, on = pgHas(pat, act, n), dots = secs.filter(s => pgHas(pat, s.id, n)).map(s => `<u style="background:${wpColor(s.id)}" title="${esc(s.name)}"></u>`).join('');
    return `<div class="wp-cell ${on ? 'sel' : ''} ${VPG.runFrom === n ? 'from' : ''}" data-wpg="pick" data-pat="${pat.id}" data-n="${n}" role="button" tabindex="0" aria-label="Page ${n}"><div class="wp-th"><img alt="" data-th="${pat.id}:${n}"></div><span class="wp-n">${n}</span><span class="wp-dots">${dots}</span><button class="wp-z" data-wpg="preview" data-pat="${pat.id}" data-n="${n}" aria-label="Preview page ${n}">⤢</button></div>`;
  }).join('');
  const html = `<h2>Pages by section</h2><div class="wp-sticky" style="top:-22px"><div class="seg wp-seg">${secs.map(s => `<button class="${s.id === act ? 'on' : ''}" data-wpg="sec" data-id="${s.id}"><i style="background:${wpColor(s.id)}"></i>${esc(s.name)}</button>`).join('')}</div>
    <div class="label" style="margin-top:8px">${wpSummary({ pats: [pat] }, act)}</div>${wpModeBar()}</div><div class="wp-grid">${cells}</div>
    <div class="btns" style="margin-top:14px"><button class="btn dark" data-wpg="pdone">Done</button></div>`;
  if (first) openDialog(html); else dlg.innerHTML = html; dlg.scrollTop = first ? 0 : y; wizThumbs();
}
function wpRefresh() { if (WZ) wizRender(); else if (VPG) { save(); } }
function vpgClosed() { if (!VPG) return; VPG = null; $('#dlg').classList.remove('wide'); if (PV) { const { p, pat } = PV; location.hash.startsWith('#/pattern/') && patternView(p, pat); } }
document.addEventListener('DOMContentLoaded', () => $('#dlg').addEventListener('close', vpgClosed));

function wpSummary(d, sid) {
  const bits = d.pats.map(pt => { const l = pgList(pt, sid); return l.length ? `${d.pats.length > 1 ? esc(pt.name) + ': ' : ''}${pgText(l)}` : ''; }).filter(Boolean);
  return bits.length ? bits.join(' · ') : 'No pages yet — tap a page below.';
}

// thumbnails: rendered one at a time, then remembered so re-rendering the wizard is instant
function wizThumbs() {
  document.querySelectorAll('img[data-th]').forEach(im => { const u = WZP.thumbs.get(im.dataset.th); if (u) im.src = u; else if (!WZP.queue.includes(im.dataset.th)) WZP.queue.push(im.dataset.th); });
  wpPump();
}
async function wpPump() {
  if (WZP.busy) return; WZP.busy = true;
  while (WZP.queue.length) {
    const key = WZP.queue.shift(); if (WZP.thumbs.has(key)) continue; const [pid, n] = key.split(':'), pat = (WZ ? WZ.d.pats : PV ? [PV.pat] : []).find(x => x.id === pid); if (!pat) continue;
    try {
      let url;
      if (pat.type === 'pdf') {
        const page = await (await wpDoc(pat)).getPage(+n), vp0 = page.getViewport({ scale: 1 }), sc = 220 / vp0.width, vp = page.getViewport({ scale: sc }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; url = c.toDataURL('image/jpeg', .7);
      } else url = URL.createObjectURL(await wpBlob(pat));
      WZP.thumbs.set(key, url); document.querySelectorAll(`img[data-th="${key}"]`).forEach(im => { im.src = url; });
    } catch (e) { /* leave the tile blank */ }
  }
  WZP.busy = false;
}

async function wpAdd(files) {
  const msg = $('#wp-msg'); if (msg) msg.textContent = 'Reading…';
  for (const f of files) {
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name); if (!isPdf && !f.type.startsWith('image/')) continue;
    const pat = { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), type: isPdf ? 'pdf' : 'img', pages: 1, sp: {}, isNew: true };
    WZP.blobs.set(pat.id, f);
    try { if (isPdf) pat.pages = (await wpDoc(pat)).numPages; await idb.put(pat.id, { blob: f, name: f.name, type: pat.type }); } catch (e) { if (msg) msg.textContent = `Couldn't read “${f.name}”.`; WZP.blobs.delete(pat.id); continue; }
    WZ.d.pats.push(pat);
  }
  wizRender();
}
function wpPick(pat, n) { // a tap adds or removes that page; in "a run" mode two taps add everything between them
  const sid = wpActive(); if (!sid) return; const st = WZ || VPG, list = pgList(pat, sid);
  if (st.pickMode === 'run') {
    if (st.runFrom == null) { st.runFrom = n; return; }
    const a = Math.min(st.runFrom, n), b = Math.max(st.runFrom, n), add = []; st.runFrom = null; for (let k = a; k <= b; k++) add.push(k); return pgSet(pat, sid, [...list, ...add]);
  }
  pgSet(pat, sid, list.includes(n) ? list.filter(x => x !== n) : [...list, n]);
}
async function wpPreview(pat, n) {
  WZP.prev = { pat, n };
  const html = (`<h2 id="wp-ptitle"></h2><div class="wp-pv"><canvas id="wp-pcv"></canvas></div>
    <div class="btns" style="margin-top:12px"><button class="btn" data-wpg="pprev">‹</button><button class="btn" data-wpg="pnext">›</button></div>
    <div class="btns" style="margin-top:8px"><button class="btn dark" data-wpg="puse" id="wp-puse"></button><button class="btn" ${VPG ? 'data-wpg="pback"' : 'data-act="close"'}>${VPG ? 'Back to pages' : 'Close'}</button></div>`);
  if (VPG) $('#dlg').innerHTML = html; else openDialog(html);
  wpPaint();
}
async function wpPaint() {
  const { pat, n } = WZP.prev, t = $('#wp-ptitle'), cv = $('#wp-pcv'); if (!t || !cv) return;
  t.textContent = `${pat.name} · page ${n}${pat.pages > 1 ? ' of ' + pat.pages : ''}`;
  const sid = wpActive(), on = pgHas(pat, sid, n), s = wpSecs().find(x => x.id === sid), b = $('#wp-puse');
  if (b) { b.textContent = s ? (on ? `Page ${n} is in ${s.name} — tap to change` : `Use page ${n} for ${s.name}`) : 'Add a section first'; b.disabled = !s; }
  const token = WZP.tok = (WZP.tok || 0) + 1;
  try {
    if (pat.type === 'pdf') {
      const page = await (await wpDoc(pat)).getPage(n), vp0 = page.getViewport({ scale: 1 }), sc = Math.min(2.2, 900 / vp0.width), vp = page.getViewport({ scale: sc });
      if (token !== WZP.tok) return; cv.width = vp.width; cv.height = vp.height; await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    } else {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(WZP.blobs.get(pat.id) || null); });
      cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
    }
  } catch (e) { /* ignore */ }
}
function wpClean() { // leaving the wizard without saving: drop files added during this session
  if (!WZ) return; WZ.d.pats.filter(p => p.isNew).forEach(p => idb.del(p.id)); WZP.blobs.clear(); WZP.docs.clear(); WZP.queue.length = 0;
}
// on save: write the new files' records, keep existing ones, apply the page assignments, delete removed files
function wpSave(d, p) {
  p.patterns = p.patterns || []; const keep = new Set(d.pats.map(x => x.id));
  (d.removed || []).forEach(id => { if (!keep.has(id)) idb.del(id); });
  p.patterns = p.patterns.filter(x => keep.has(x.id));
  d.pats.forEach(pt => {
    const sp = {}, pg = {}; Object.entries(pt.sp).forEach(([sid, r]) => { if (d.sections.some(s => s.id === sid && s.name.trim())) { sp[sid] = r; if (pt.pg && pt.pg[sid]) pg[sid] = pt.pg[sid]; } });
    const ex = p.patterns.find(x => x.id === pt.id);
    if (ex) { ex.sp = sp; ex.pg = pg; ex.pages = pt.pages; } else p.patterns.push({ id: pt.id, name: pt.name, type: pt.type, pages: pt.pages, page: 1, zoom: 1, focus: true, auto: true, marks: {}, sp, pg });
  });
  WZP.blobs.clear(); WZP.docs.clear(); WZP.queue.length = 0;
}
function wpReview(d) {
  if (!d.pats.length) return '';
  const rows = d.sections.filter(s => s.name.trim()).map(s => { const t = wpSummary(d, s.id); return t.startsWith('No pages') ? '' : `<div class="wz-sum"><b>${esc(s.name)}</b><span class="label">${t}</span></div>`; }).join('');
  return `<div class="card"><div class="label" style="margin-bottom:8px">Pattern pages · ${d.pats.map(p => esc(p.name)).join(', ')}</div>${rows || '<div class="label">No pages assigned to sections yet.</div>'}</div>`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-wpg]'); if (!t || !(WZ || VPG)) return; const a = t.dataset.wpg, d = WZ ? WZ.d : null, pat = (WZ ? d.pats : [PV.pat]).find(x => x.id === t.dataset.pat), n = +t.dataset.n, redo = () => (WZ ? wizRender() : (save(), vpgRender()));
  e.preventDefault(); e.stopPropagation();
  if (a === 'sec') { (WZ || VPG).pgSec = t.dataset.id; return redo(); }
  if (a === 'mode') { const st = WZ || VPG; st.pickMode = t.dataset.v; st.runFrom = null; return redo(); }
  if (a === 'pick') { wpPick(pat, n); return redo(); }
  if (a === 'pback') { VPG.mode = 'grid'; return vpgRender(); }
  if (a === 'pdone') { return closeDialog(); }
  if (a === 'preview') return wpPreview(pat, n);
  if (a === 'rm') { if (!confirm(`Remove “${pat.name}” from this project?`)) return; d.pats = d.pats.filter(x => x !== pat); if (pat.isNew) { idb.del(pat.id); WZP.blobs.delete(pat.id); } else (d.removed = d.removed || []).push(pat.id); return wizRender(); }
  if (a === 'pprev' || a === 'pnext') { const q = WZP.prev, m = q.n + (a === 'pnext' ? 1 : -1); if (m >= 1 && m <= q.pat.pages) { q.n = m; wpPaint(); } return; }
  if (a === 'puse') { wpPick(WZP.prev.pat, WZP.prev.n); if (WZ) wizRender(); else save(); wpPaint(); }
}, true);
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.wp-cell') && e.target === document.activeElement) { e.preventDefault(); e.target.click(); } });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-wupload]') && WZ) { const f = [...e.target.files]; e.target.value = ''; wpAdd(f); } });
