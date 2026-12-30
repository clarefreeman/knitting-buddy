// ---------- pattern files: PDFs & images, stored in IndexedDB ----------
const idb = (() => {
  let db;
  const open = () => db ? Promise.resolve(db) : new Promise((res, rej) => {
    const r = indexedDB.open('kb-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => { db = r.result; res(db); };
    r.onerror = () => rej(r.error);
  });
  const tx = (mode, fn) => open().then(d => new Promise((res, rej) => {
    const t = d.transaction('files', mode), rq = fn(t.objectStore('files'));
    t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error);
  }));
  return { put: (k, v) => tx('readwrite', s => s.put(v, k)), get: k => tx('readonly', s => s.get(k)), del: k => tx('readwrite', s => s.delete(k)) };
})();

let pdfReady;
const loadPdfJs = () => window.pdfjsLib ? Promise.resolve() : (pdfReady = pdfReady || new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'vendor/pdf.min.js';
  s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; res(); };
  s.onerror = () => { pdfReady = null; rej(new Error('pdf.js failed to load')); };
  document.head.appendChild(s);
}));

function patternsCard(p) {
  const list = (p.patterns || []).map(pt => `<div class="list-item"><div style="min-width:0"><b>${esc(pt.name)}</b><div class="meta">${pt.type === 'pdf' ? 'PDF' : 'Image'}${pt.pages > 1 ? ' · ' + pt.pages + ' pages' : ''}${pt.page > 1 ? ' · page ' + pt.page : ''}</div></div>
    <div style="display:flex;gap:6px"><a class="btn sm dark" href="#/pattern/${p.id}/${pt.id}">Open</a><button class="btn sm" data-act="setup-pattern" data-pid="${p.id}" data-id="${pt.id}">Setup</button><button class="btn sm" data-act="del-pattern" data-pid="${p.id}" data-id="${pt.id}">Remove</button></div></div>`).join('');
  return `<div class="eyebrow">Patterns</div><div class="card">${list || '<div class="label">Attach a PDF or a photo of your pattern to follow along with a row marker.</div>'}
    <label class="btn" style="margin-top:12px;width:100%;cursor:pointer">Add PDF or image<input type="file" accept="application/pdf,image/*" multiple hidden data-upload="${p.id}"></label></div>`;
}

async function addPatternFiles(pid, files) {
  const p = getProject(pid); if (!p) return;
  p.patterns = p.patterns || [];
  for (const f of files) {
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!isPdf && !f.type.startsWith('image/')) continue;
    const id = uid();
    await idb.put(id, { blob: f, name: f.name, type: isPdf ? 'pdf' : 'img' });
    p.patterns.push({ id, name: f.name.replace(/\.[^.]+$/, ''), type: isPdf ? 'pdf' : 'img', pages: 1, page: 1, zoom: 1, focus: true, auto: true, marks: {} });
  }
  save(); render();
}
async function removePattern(pid, id) {
  const p = getProject(pid); if (!p) return;
  p.patterns = (p.patterns || []).filter(x => x.id !== id); await idb.del(id); save(); render();
}

// ---------- viewer ----------
let PV = null;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DEFAULT_KEYS = 'row, rnd, round, short row, set-up short row, setup short row, set-up row';

async function patternView(p, pat) {
  const el = $('#app');
  pat.sp = pat.sp || {}; if (pat.snap === undefined) pat.snap = true;
  PV = { p, pat, n: 1, token: 0, doc: null, img: null, boxes: {}, want: null };
  el.innerHTML = `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a>
    <div class="pv-top"><h2>${esc(pat.name)}</h2></div>
    <div id="pv-sections"></div>
    <div class="pv-tools">
      ${pat.type === 'pdf' && p.sections.length ? `<div class="pv-grp"><button class="btn sm" data-pv="pages">Pages</button></div>` : ''}
      ${pat.type === 'pdf' ? `<div class="pv-grp"><button class="btn sm" data-pv="rot" title="Turn this page a quarter" aria-label="Turn this page a quarter">⟳ Turn</button></div><div class="pv-grp"><button class="btn sm" data-pv="prev">‹</button><span id="pv-page" class="label"></span><button class="btn sm" data-pv="next">›</button></div>` : ''}
      <div class="pv-grp"><button class="btn sm" data-pv="zout">−</button><span class="label">Zoom</span><button class="btn sm" data-pv="zin">+</button></div>
      <div class="pv-grp" id="pv-free"><button class="btn sm" data-pv="hout">Thinner</button><button class="btn sm" data-pv="hin">Thicker</button></div>
      <div class="pv-grp"><button class="btn sm" data-pv="focus" id="pv-focus" title="Focus: dim everything except the current row"></button><button class="btn sm" data-pv="auto" id="pv-auto" title="Auto-advance: move to the next page or row group by itself"></button><button class="btn sm" data-pv="charts" id="pv-chart" title="Charts on this page: follow one, set one up, or use the row marker"></button><button class="btn sm" data-pv="key" id="pv-key" style="display:none">Key</button><button class="btn sm" data-pv="settings" title="Name, pages, charts and reading options">Settings</button><button class="btn sm dark" data-pv="setup" title="Step-by-step setup: name, pages, key, charts">Setup</button></div>
    </div>
    <div id="pv-rep"></div>
    <div class="pv-scroll" id="pv-scroll"><div class="pv-wrap" id="pv-wrap"><canvas id="pv-canvas"></canvas><div id="pv-rows"></div><div class="pv-band" id="pv-band"><i class="pv-grip" id="pv-grip"></i></div></div><div class="empty" id="pv-msg">Loading pattern…</div></div>
    <div class="label" id="pv-hint" style="margin:8px 4px 0"></div>
    <div class="pv-bar" id="pv-bar"></div>`;
  pvSections(); pvToggles(); pvBar();
  try {
    const rec = await idb.get(pat.id);
    if (!rec) throw new Error('File not found on this device.');
    if (pat.type === 'pdf') {
      await loadPdfJs();
      PV.doc = await pdfjsLib.getDocument({ data: await rec.blob.arrayBuffer() }).promise;
      if (pat.pages !== PV.doc.numPages) { pat.pages = PV.doc.numPages; save(); }
    } else {
      PV.img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(rec.blob); });
    }
    const [a, b] = pvRange(); PV.n = pvSnap(clamp(pat.page || 1, a, b));
    $('#pv-msg').remove(); pvBind(); pvRender();
    if (window.PV_SETUP) { window.PV_SETUP = false; pvWizard(); }
  } catch (e) {
    const m = $('#pv-msg'); if (m) m.innerHTML = `<h2>Couldn't open this file</h2><p>${esc(e.message || e)}</p>`;
  }
}

// pages that belong to the selected section
// pages picked one by one for a section (pat.pg) leave gaps, so moving between pages skips the ones that aren't hers
function pvAllowed(n) { const { p, pat } = PV, l = pat.pg && pat.pg[selectedSection(p)]; return pat.secOnly === false || !l || l.includes(n); }
function pvStepPage(n, dir) { const [a, b] = pvRange(); for (let k = n + dir; k >= a && k <= b; k += dir) if (pvAllowed(k)) return k; return null; }
function pvSnap(n) { const [a, b] = pvRange(); for (let k = Math.max(n, a); k <= b; k++) if (pvAllowed(k)) return k; for (let k = Math.min(n, b); k >= a; k--) if (pvAllowed(k)) return k; return a; }
function pvRange() {
  const { p, pat } = PV, N = pat.pages || 1, r = pat.sp && pat.sp[selectedSection(p)];
  if (pat.secOnly !== false && r && r[0]) { const a = clamp(r[0], 1, N); return [a, clamp(r[1] || r[0], a, N)]; }
  return [1, N];
}
function pvLabel() {
  const el = $('#pv-page'); if (!el) return; const [a, b] = pvRange(), N = PV.pat.pages;
  const gl = PV.pat.secOnly !== false && PV.pat.pg && PV.pat.pg[selectedSection(PV.p)];
  el.textContent = gl ? `p. ${PV.n} · ${pgText(gl)}` : a === 1 && b === N ? `${PV.n} / ${N}` : `p. ${PV.n} · pages ${a}–${b}`;
}
function pvSections() {
  const box = $('#pv-sections'); if (!box) return; const p = PV.p;
  if (p.sections.length < 2) { box.innerHTML = ''; return; }
  const cur = selectedSection(p);
  box.innerHTML = `<div class="seg" style="margin-bottom:10px">${p.sections.map(s => `<button class="${s.id === cur ? 'on' : ''}" data-pv="sec" data-id="${s.id}">${esc(s.name)}</button>`).join('')}</div>`; centerSegs(box);
}

// ---------- reading the PDF's text: columns, lines, rows ----------
function rowRegex() {
  const keys = (PV.pat.rowKey || DEFAULT_KEYS).split(',').map(s => s.trim()).filter(Boolean);
  const src = keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + 's?').join('|');
  return new RegExp('^\\s*(?:' + src + ')\\b(?:[^:\\d]{0,14}\\d|[^:]{0,24}:)', 'i');
}
// Where does the right-hand column start? Look for a common left edge in the middle of the page,
// backed by a common left margin, with very little text running across the gutter.
function pvColumnSplit(items) {
  const n = items.length; if (n < 12) return null;
  const hist = new Array(102).fill(0); items.forEach(i => { hist[clamp(Math.round(i.x0 * 100), 0, 100)]++; });
  const agg = b => (hist[b - 1] || 0) + hist[b] + (hist[b + 1] || 0);
  let r = -1, rc = 0; for (let b = 30; b <= 80; b++) { const c = agg(b); if (c > rc) { rc = c; r = b; } }
  if (r < 0 || rc < Math.max(5, n * .1)) return null;
  let lc = 0; for (let b = 0; b <= r - 15; b++) lc = Math.max(lc, agg(b)); if (lc < Math.max(5, n * .1)) return null;
  const split = (r - 2) / 100;
  if (items.filter(i => i.x0 < split - .02 && i.x1 > split + .02).length > n * .12) return null;
  return split;
}
function pvGapSplit(items) { // fallback: an empty vertical strip near the middle
  const bins = new Array(100).fill(0);
  items.forEach(i => { if (i.x1 - i.x0 > .6) return; for (let b = Math.floor(i.x0 * 100); b <= Math.min(99, Math.floor(i.x1 * 100)); b++) bins[b]++; });
  let split = null, best = 0;
  for (let b = 25; b < 75;) { if (bins[b] === 0) { let e = b; while (e < 75 && bins[e] === 0) e++; if (e - b >= 2 && e - b > best) { best = e - b; split = (b + e) / 200; } b = e; } else b++; }
  return split;
}
function lineColored(cv, l) { // coloured (e.g. blue) text is usually a note or heading, not a row
  const W = cv.width, H = cv.height, x = Math.max(0, Math.floor(l.x0 * W)), y = Math.max(0, Math.floor(l.y0 * H));
  const w = Math.min(W - x, Math.ceil((l.x1 - l.x0) * W)), h = Math.min(H - y, Math.ceil((l.y1 - l.y0) * H)); if (w <= 0 || h <= 0) return false;
  const d = cv.getContext('2d').getImageData(x, y, w, h).data; let n = 0, sat = 0;
  for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx < 170) { n++; sat += mx - mn; } }
  return n > 20 && sat / n > 45;
}
const REPROWS = /^\s*rep(?:eat)?\s+(?:rows?|rnds?|rounds?)\b/i; // "Repeat rows 1-4..." but not a wrapped "repeat from * to *"
const chartLabel = t => /^\s*(?:rows?|rnds?|rounds?)\s*\d+\s*(?:\([^)]*\))?\s*$/i.test(t) || /^\s*rep(?:eat)?\s+[-\d(]/i.test(t);
// a row start needs a colon soon after its label, or a stitch instruction straight after it (so a chart label merged into a sentence doesn't count)
const realRow = t => { const m = t.match(/^\s*[A-Za-z\- ]+?\s*\d+(?:\s*(?:to|and|[-\u2013\u2014&])\s*\d+)?(?:\s*\([^)]*\))*/); const rest = m ? t.slice(m[0].length) : t; return /^\s*[:;]/.test(rest) || /:/.test(t.slice(0, 48)) || /^\s*(?:\*|[a-z]|[A-Z][a-z]?\d*\b)/.test(rest); };
async function pvAnalyze(n) {
  if (PV.boxes[n]) return PV.boxes[n];
  const page = await PV.doc.getPage(n), vp = pgVp(page, 1, PV.pat, n), tc = await page.getTextContent(), items = [];
  for (const i of tc.items) {
    if (!i.str || !i.str.trim()) continue;
    const t = pdfjsLib.Util.transform(vp.transform, i.transform), h = Math.hypot(t[2], t[3]) || 10;
    items.push({ s: i.str, x0: t[4] / vp.width, x1: Math.min(1.2, (t[4] + i.width) / vp.width), yb: t[5] / vp.height, h: h / vp.height });
  }
  if (items.length < 8) return PV.boxes[n] = { steps: [] };
  let cols = [items];
  const split = pvColumnSplit(items) ?? pvGapSplit(items);
  if (split) { const L = items.filter(i => i.x0 < split), R = items.filter(i => i.x0 >= split); if (L.length >= 6 && R.length >= 6) cols = [L, R]; }
  const re = rowRegex(), cv = $('#pv-canvas');
  const colLines = cols.map(ci => {
    ci.sort((a, b) => a.yb - b.yb || a.x0 - b.x0);
    const lines = [];
    for (const it of ci) { const L = lines[lines.length - 1]; if (L && Math.abs(it.yb - L.yb) < Math.max(it.h, L.h) * .5) L.items.push(it); else lines.push({ yb: it.yb, items: [it] }); }
    return lines.map(L => { L.items.sort((a, b) => a.x0 - b.x0); const h = Math.max(...L.items.map(i => i.h)), yb = L.items.reduce((s, i) => s + i.yb, 0) / L.items.length;
      return { text: L.items.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim(), x0: Math.min(...L.items.map(i => i.x0)), x1: Math.min(1, Math.max(...L.items.map(i => i.x1))), y0: yb - h * .85, y1: yb + h * .28, h }; });
  });
  // coloured lines (notes, headings) are skipped, unless nearly everything is coloured
  let skipColor = PV.pat.skipColor !== false && PV.doc && cv && cv.width > 0;
  if (skipColor) {
    const all = colLines.flat(); all.forEach(l => { l.colored = lineColored(cv, l); });
    if (all.filter(l => l.colored).length > all.length * .6) { all.forEach(l => { l.colored = false; }); skipColor = false; }
  }
  const rowish = colLines.flat().filter(l => !l.colored && re.test(l.text)).length >= 2;
  const steps = [];
  colLines.forEach(lines => {
    let cur = null;
    lines.forEach((l, i) => {
      if (l.colored) { cur = null; return; }
      // chart labels printed beside a chart ("Row 3", "Row 2 (RS)", "repeat 7 (-) - (8) times") are not instructions
      if (chartLabel(l.text)) { cur = null; return; }
      const prev = lines[i - 1], gap = prev ? l.y0 - prev.y1 : 0, close = cur && gap < l.h * .6, start = re.test(l.text) && realRow(l.text);
      const extend = () => { cur.x0 = Math.min(cur.x0, l.x0); cur.x1 = Math.max(cur.x1, l.x1); cur.y1 = l.y1; cur.text += ' ' + l.text; };
      const begin = () => { cur = { x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1, text: l.text }; steps.push(cur); };
      if (rowish) { if (start) begin(); else if (close) extend(); else if (REPROWS.test(l.text)) begin(); else cur = null; }
      else if (close) extend(); else begin();
    });
  });
  steps.forEach(st => { // row number(s) this box starts with, and whether it is only an instruction ("Rows 3-10: Rep rows 1 and 2...")
    const m = st.text.match(/^\s*(?:set-?up\s+)?(?:short\s+)?(?:rows?|rnds?|rounds?)\s*(\d+)(?:\s*(?:to|and|[^\d\sA-Za-z:(]{1,3})\s*(\d+))?/i);
    st.label = m ? +m[1] : null; st.label2 = m && m[2] ? +m[2] : null;
    st.pure = REPROWS.test(st.text) || /^[^:]{0,30}:\s*rep(?:eat)?\s+(?:rows?|rnds?|rounds?)\b/i.test(st.text);
  });
  return PV.boxes[n] = { steps, rowish, columns: cols.length, skipColor };
}
const pvSteps = () => { const b = PV.boxes[PV.n], free = PV.pat.free && PV.pat.free[PV.n]; return PV.pat.snap !== false && !free && b && b.steps.length ? b.steps : null; };
function nearestStep(steps, cx, cy) {
  let bi = 0, bd = 1e9;
  steps.forEach((s, i) => { const dx = Math.max(0, s.x0 - cx, cx - s.x1), dy = Math.max(0, s.y0 - cy, cy - s.y1), d = Math.hypot(dx * .7, dy); if (d < bd) { bd = d; bi = i; } });
  return bi;
}

// ---------- drawing ----------
async function pvRender() {
  if (!PV || !PV.p) return;
  const tok = ++PV.token, pat = PV.pat, cv = $('#pv-canvas'), box = $('#pv-scroll'); if (!cv || !box) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), cssW = Math.round((box.clientWidth - 2) * pat.zoom);
  let cssH;
  if (PV.doc) {
    const page = await PV.doc.getPage(PV.n); if (tok !== PV.token) return;
    const v1 = pgVp(page, 1, pat, PV.n), sc = cssW / v1.width, vp = pgVp(page, sc * dpr, pat, PV.n);
    const off = document.createElement('canvas'); off.width = vp.width; off.height = vp.height;
    await page.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise; if (tok !== PV.token) return;
    cv.width = off.width; cv.height = off.height; cv.getContext('2d').drawImage(off, 0, 0); cssH = vp.height / dpr;
    await pvAnalyze(PV.n); if (tok !== PV.token) return;
  } else {
    cssH = cssW * PV.img.height / PV.img.width; cv.width = cssW * dpr; cv.height = cssH * dpr; cv.getContext('2d').drawImage(PV.img, 0, 0, cv.width, cv.height);
  }
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px'; $('#pv-wrap').style.width = cssW + 'px';
  const steps = pvSteps();
  if (PV.want !== null) { if (steps) { pvMark().ix = PV.want === 'last' ? steps.length - 1 : 0; save(); } PV.want = null; }
  pvToggles(); pvLabel(); pvBand(); pvVisible();
}
const pvMark = () => (PV.pat.marks[PV.n] = PV.pat.marks[PV.n] || { y: 0.08, h: 0.035 });
function pvBand() {
  const b = $('#pv-band'), cv = $('#pv-canvas'); if (!b || !cv) return;
  pvCheckLoop();
  const W = cv.clientWidth, H = cv.clientHeight, m = pvMark(), steps = pvSteps();
  const free = $('#pv-free'), hint = $('#pv-hint');
  if (free) free.style.display = steps ? 'none' : '';
  if (steps) {
    if (m.ix == null || m.ix >= steps.length) m.ix = 0;
    const s = steps[m.ix]; m.y = s.y0; m.h = s.y1 - s.y0;
    b.style.left = Math.max(0, s.x0 * W - 6) + 'px'; b.style.width = Math.min(W, (s.x1 - s.x0) * W + 12) + 'px';
    b.style.top = (s.y0 * H - 2) + 'px'; b.style.height = ((s.y1 - s.y0) * H + 4) + 'px'; b.classList.add('snap');
    if (hint) hint.textContent = `Row ${m.ix + 1} of ${steps.length} on this page${PV.boxes[PV.n].columns > 1 ? ' · 2 columns' : ''}. Tap a row to jump to it.`;
  } else {
    b.style.left = '0px'; b.style.width = '100%'; b.classList.remove('snap');
    b.style.top = m.y * H + 'px'; b.style.height = Math.max(14, m.h * H) + 'px';
    if (hint) hint.textContent = PV.pat.free && PV.pat.free[PV.n] ? 'Chart mode: drag the band over one chart row and size it with the handle (or Thinner / Thicker). Row done and ▲ ▼ then step one band at a time.' : PV.doc && PV.pat.snap !== false ? 'No rows detected on this page (scanned, or different wording) — drag the band, or add your row words in Settings.' : 'Drag the band, or tap the page to move it. Drag the handle to change thickness.';
  }
  b.classList.toggle('dim', !!PV.pat.focus);
  pvRepUi();
  const ov = $('#pv-rows'); if (ov) ov.innerHTML = PV.pat.showRows && steps ? steps.map((q, i) => `<i style="left:${q.x0 * W - 4}px;top:${q.y0 * H - 1}px;width:${(q.x1 - q.x0) * W + 8}px;height:${(q.y1 - q.y0) * H + 2}px"><b>${i + 1}</b></i>`).join('') : '';
}
function pvToggles() {
  const vc = $('#pv-vc'); if (vc) { vc.style.display = pvLinked().length ? '' : 'none'; }
  const f = $('#pv-focus'), a = $('#pv-auto'); if (!f) return;
  f.textContent = 'Focus'; f.classList.toggle('dark', !!PV.pat.focus); f.setAttribute('aria-pressed', !!PV.pat.focus);
  a.textContent = 'Auto'; a.classList.toggle('dark', !!PV.pat.auto); a.setAttribute('aria-pressed', !!PV.pat.auto);
  const c = $('#pv-chart'); if (c) { const on = !!(PV.pat.free && PV.pat.free[PV.n]); c.textContent = 'Charts'; c.classList.toggle('dark', on); c.setAttribute('aria-pressed', on); }
  const k = $('#pv-key'); if (k) k.style.display = PV.doc || PV.pat.type === 'pdf' ? (PV.pat.key ? '' : 'none') : 'none';
}
function pvVisible() {
  const b = $('#pv-band'), box = $('#pv-scroll'); if (!b || !box) return;
  const top = b.offsetTop, bot = top + b.offsetHeight;
  if (bot > box.scrollTop + box.clientHeight - 24 || top < box.scrollTop + 8) box.scrollTop = Math.max(0, top - box.clientHeight * .3);
}
// the thinnest the band can go: one row of a followed chart on this page, else a hair
// the app charts made from this page: the pixel chart's own link, and any symbol charts
function pvLinked() {
  const ids = [], cc = PV.pat.cf && PV.pat.cf[PV.n]; if (cc && cc.chartId) ids.push(cc.chartId); ((PV.pat.sc || {})[PV.n] || []).forEach(i => ids.push(i));
  return ids.map(i => (PV.p.charts || []).find(x => x.id === i)).filter(Boolean);
}
function pvMinH() { const c = PV.pat.cf && PV.pat.cf[PV.n]; return c && c.h ? Math.max(.0008, (c.fy1 - c.fy0) / c.h) : .002; }
function pvGoPage(n, want) {
  const [a, b] = pvRange(); if (n < a || n > b || !pvAllowed(n)) return false;
  PV.n = n; PV.pat.page = n; PV.want = want; save(); pvRender(); if (want === 0) $('#pv-scroll').scrollTop = 0; return true;
}
// ---------- repeats: "Rep rows 1-4 another 4 times" ----------
function parseRepeats(text, sizeIdx) {
  const out = [], re = /rep(?:eat)?\.?\s+(?:short\s+)?(?:rows?|rnds?|rounds?)\s+(\d+)\s*(?:to|through|and|&|[^\d\sA-Za-z]{1,3})\s*(\d+)([^.;]*?)\btimes?\b/gi; let m;
  while ((m = re.exec(text))) {
    const nums = (m[3].match(/\d+/g) || []).map(Number); let n = nums[sizeIdx] ?? nums[0];
    if (n === undefined) n = /\btwice\b/i.test(m[3]) ? 2 : /\bonce\b/i.test(m[3]) ? 1 : 1;
    out.push({ a: +m[1], b: +m[2], n });
  }
  return out;
}
// Does finishing the row at `ix` trigger a repeat? Returns the list of repeat blocks (with step positions) and where to go after.
function pvRepeatFor(steps, ix) {
  const cur = steps[ix]; if (!cur || cur.pure || !cur.label) return null;
  let text = cur.text, exitIx = ix + 1; const nx = steps[ix + 1];
  if (nx && nx.pure) { text += ' ' + nx.text; exitIx = ix + 2; }
  const ins = parseRepeats(text, PV.pat.sizeIdx ?? PV.p.sizeIdx ?? 0).filter(r => r.n > 0); if (!ins.length || ins[0].b !== (cur.label2 || cur.label)) return null;
  const find = lab => { for (let i = ix; i >= 0; i--) if (!steps[i].pure && (steps[i].label === lab || (steps[i].label <= lab && steps[i].label2 >= lab))) return i; return -1; };
  const blocks = []; for (const r of ins) { const ixA = find(r.a), ixB = find(r.b); if (ixA < 0 || ixB < 0 || ixA > ixB) break; blocks.push({ ...r, ixA, ixB }); }
  return blocks.length ? { blocks, exitIx } : null;
}
function pvLoopFrom(steps, blk, rest, exitIx, first) {
  return { page: PV.n, a: blk.ixA, b: blk.ixB, left: first ? blk.n - 1 : blk.n - 1, total: first ? blk.n + 1 : blk.n, pass: first ? 2 : 1, exitIx, queue: rest };
}
function pvCheckLoop() {
  const L = PV.pat.loop; if (!L) return;
  const i = pvMark().ix; if (L.page !== PV.n || i == null || i < L.a || i > L.b || !pvSteps()) PV.pat.loop = null;
}
function pvAdvance() {
  const steps = pvSteps(), pat = PV.pat; if (!steps) return pvNudge(1);
  const m = pvMark(), goto = i => { m.ix = clamp(i, 0, steps.length - 1); pvBand(); save(); pvVisible(); };
  let L = pat.loop; if (L && L.page !== PV.n) L = pat.loop = null;
  if (L) {
    if (m.ix === L.b) {
      if (L.left > 0) { L.left--; L.pass++; return goto(L.a); }
      if (L.queue.length) { const [q, ...rest] = L.queue; pat.loop = pvLoopFrom(steps, q, rest, L.exitIx, false); return goto(pat.loop.a); }
      const ex = L.exitIx; pat.loop = null; if (ex >= steps.length) { m.ix = steps.length - 1; return pvNudge(1); } return goto(ex);
    }
    return goto(m.ix + 1);
  }
  const r = pvRepeatFor(steps, m.ix);
  if (r) { const [b0, ...rest] = r.blocks; pat.loop = pvLoopFrom(steps, b0, rest, r.exitIx, true); return goto(b0.ixA); }
  pvNudge(1);
}
function pvRepUi() {
  const box = $('#pv-rep'); if (!box) return; const pat = PV.pat, L = pat.loop, steps = pvSteps();
  if (L && steps && steps[L.a]) {
    box.innerHTML = `<div class="rep"><div><b>Repeating rows ${steps[L.a].label}–${steps[L.b].label}</b><div class="meta">Pass ${L.pass} of ${L.total}${L.queue.length ? ' · then another repeat' : ''}</div></div>
      <div style="display:flex;gap:6px;align-items:center"><button class="btn sm" data-pv="repless" aria-label="One fewer pass">−</button><button class="btn sm" data-pv="repmore" aria-label="One more pass">+</button><button class="btn sm" data-pv="repstop">Done repeating</button></div></div>`; return;
  }
  const r = steps && pvRepeatFor(steps, pvMark().ix);
  box.innerHTML = r ? `<div class="rep soft">Rows ${r.blocks[0].a}–${r.blocks[0].b} repeat another ${r.blocks[0].n} times${r.blocks.length > 1 ? ', then more' : ''}. Finish row ${r.blocks[0].b} with “Row done” and it goes back to row ${r.blocks[0].a}.</div>` : '';
}
function pvBack() {
  // undo the last "Row done": drop the logged tap (if a timer is running) and step the marker back, including back through a repeat pass
  const a = S.active && S.active.pid === PV.p.id ? S.active : null, steps = pvSteps(), pat = PV.pat;
  if (a && a.taps.length) untapRow(a);
  const m = pvMark(), L = pat.loop;
  if (steps && L && L.page === PV.n && m.ix === L.a && L.pass > 1) { L.pass--; L.left++; m.ix = L.b; pvBand(); save(); pvVisible(); }
  else pvNudge(-1);
  if (navigator.vibrate) navigator.vibrate([8, 40, 8]);
  save(); pvBar();
}
function pvEdge(msg) { const h = $('#pv-hint'); if (h) h.textContent = msg; }
const pvChartUp = () => !!(PV.pat.free && PV.pat.free[PV.n] && PV.pat.cf && PV.pat.cf[PV.n] && !PV.pat.cf[PV.n].flatPage);
function pvNudge(dir) {
  const steps = pvSteps(), m = pvMark();
  if (steps) {
    const i = m.ix + dir;
    if (i >= steps.length) return (pvStepPage(PV.n, 1) && pvGoPage(pvStepPage(PV.n, 1), 0)) || pvEdge('That was the last row on this section\'s pages.');
    if (i < 0) return (pvStepPage(PV.n, -1) && pvGoPage(pvStepPage(PV.n, -1), 'last')) || pvEdge('This is the first row on this section\'s pages.');
    m.ix = i; pvBand(); save(); pvVisible(); return;
  }
  const up = pvChartUp(); // a colorwork chart is knit from the bottom row upwards, so "next" moves the band up the page
  if (dir > 0 && PV.n < PV.pat.pages && (up ? m.y <= .004 : m.y >= 1 - m.h - .004) && pvStepPage(PV.n, 1)) { const nx = pvStepPage(PV.n, 1); if (pvGoPage(nx, null)) { const t = PV.pat.marks[nx] = PV.pat.marks[nx] || { y: .05, h: m.h }; t.y = .05; t.h = m.h; pvBand(); save(); return; } }
  if (dir < 0 && pvStepPage(PV.n, -1) && (up ? m.y >= 1 - m.h - .004 : m.y <= .004) && pvGoPage(pvStepPage(PV.n, -1), null)) { const t = PV.pat.marks[PV.n] = PV.pat.marks[PV.n] || { y: .05, h: m.h }; t.y = up ? 0 : 1 - t.h; pvBand(); save(); return; }
  m.y = clamp(m.y + (up ? -dir : dir) * m.h, 0, 1 - m.h); pvBand(); save(); pvVisible();
}
function pvBar() {
  const bar = $('#pv-bar'); if (!bar || !PV) return; const p = PV.p;
  const a = S.active && S.active.pid === p.id ? S.active : null, other = S.active && !a;
  const st = stats(p), sid = selectedSection(p), per = st.per.find(x => x.s.id === sid);
  bar.innerHTML = `<div style="min-width:0"><b>${per ? esc(per.s.name) : ''}</b><div class="meta">${per ? 'Row ' + (per.rows + (a ? plainTaps(a) : 0) + 1) + (per.s.target ? ' of ' + per.s.target : '') : ''}${a ? ' · <span data-timer>' + fmtClock(elapsed(a)) + '</span>' : ''}</div>
      <button class="btn sm" style="margin-top:6px" data-pv="back" aria-label="Go back a row and undo the last Row done">↶ Back a row</button></div>
    <div style="display:flex;gap:8px"><button class="btn" data-pv="up" aria-label="Previous row">▲</button><button class="btn" data-pv="down" aria-label="Next row">▼</button>
    ${a ? '' : `<button class="btn" data-pv="timer" ${other ? 'disabled' : ''}>Timer</button>`}<button class="btn dark" data-pv="tap">Row done</button></div>
    ${a ? `<div class="barsess"><span class="meta">${a.resumedAt ? 'Timer running' : 'Timer paused'}</span><button class="btn sm" data-pv="pause">${a.resumedAt ? 'Pause' : 'Resume'}</button><button class="btn sm" data-pv="finish">Finish session</button></div>` : ''}`;
}

// ---------- settings dialog ----------
// a full-screen sheet (the same on every screen size) for settings and the setup steps
function pwShell(title, body, foot) {
  document.getElementById('pw')?.remove();
  const d = document.createElement('div'); d.id = 'pw'; d.className = 'cf';
  d.innerHTML = `<div class="cf-top"><button class="btn sm" data-pv="pwclose">‹ Back</button><b>${title}</b><span></span></div><div class="cf-scroll">${body}</div>${foot ? `<div class="btns" style="padding-top:8px">${foot}</div>` : ''}`;
  document.body.appendChild(d); document.body.style.overflow = 'hidden';
}
const pwClose = () => { document.getElementById('pw')?.remove(); document.body.style.overflow = ''; };
const pvDismiss = () => { closeDialog(); pwClose(); };
// ---------- the setup steps: name · pages · key · charts · reading ----------
let PW = null;
const PW_STEPS = 5;
function pvWizard() {
  const { p, pat } = PV; PW = { step: 1, name: pat.name, pg: {}, key: pat.key ? [...pat.key] : [], size: (pat.sizeIdx ?? p.sizeIdx ?? 0) + 1, snap: pat.snap !== false, skipColor: pat.skipColor !== false, showRows: !!pat.showRows, rowKey: pat.rowKey || DEFAULT_KEYS, chartPage: PV.n };
  p.sections.forEach(s => { PW.pg[s.id] = pat.sp[s.id] ? [...pat.sp[s.id]] : []; }); pwView();
}
function pwRead() {
  if (!PW) return; const v = id => { const e = document.getElementById(id); return e ? e.value : undefined; }, c = id => { const e = document.getElementById(id); return e ? e.checked : undefined; }, n = x => parseInt(x) || 0;
  if (v('pw-name') !== undefined) PW.name = v('pw-name').trim();
  PV.p.sections.forEach(s => { if (v('pw-a-' + s.id) !== undefined) PW.pg[s.id] = [n(v('pw-a-' + s.id)), n(v('pw-b-' + s.id))]; });
  if (v('pw-ka') !== undefined) PW.key = [n(v('pw-ka')), n(v('pw-kb'))]; if (v('pw-size') !== undefined) PW.size = n(v('pw-size')) || 1;
  if (v('pw-cpage') !== undefined) PW.chartPage = n(v('pw-cpage')) || PV.n;
  if (c('pw-snap') !== undefined) { PW.snap = c('pw-snap'); PW.skipColor = c('pw-color'); PW.showRows = c('pw-show'); PW.rowKey = v('pw-key').trim() || DEFAULT_KEYS; }
}
function pwApply() {
  const { p, pat } = PV, W = PW; if (!W) return;
  if (W.name) { pat.name = W.name; const h = document.querySelector('.pv-top h2'); if (h) h.textContent = pat.name; }
  p.sections.forEach(s => { const r = W.pg[s.id] || []; if (r[0]) pat.sp[s.id] = [r[0], r[1] || r[0]]; else delete pat.sp[s.id]; if (pat.pg) delete pat.pg[s.id]; });
  const k = W.key || []; if (k[0] && pat.type === 'pdf') pat.key = [Math.min(k[0], pat.pages), clamp(k[1] || k[0], Math.min(k[0], pat.pages), pat.pages)]; else delete pat.key;
  pat.sizeIdx = Math.max(0, W.size - 1); pat.snap = W.snap; pat.skipColor = W.skipColor; pat.showRows = W.showRows; pat.rowKey = W.rowKey && W.rowKey !== DEFAULT_KEYS ? W.rowKey : ''; pat.loop = null;
  PV.boxes = {}; save(); pvToggles(); { const k2 = pvSnap(PV.n); if (k2 !== PV.n) { PV.n = k2; pat.page = k2; } } pvRender();
}
function pwStep(d) { pwRead(); PW.step = clamp(PW.step + d, 1, PW_STEPS); pwView(); }
async function pwChart() {
  pwRead(); const { pat } = PV, n = clamp(PW.chartPage || PV.n, 1, pat.pages || 1); pwApply(); pwClose();
  PV.n = n; pat.page = n; PV.want = null; save(); await pvRender(); followOpen();
}
function pwView() {
  const { p, pat } = PV, W = PW, st = W.step, hint = t => `<div class="label" style="margin:0 2px 12px">${t}</div>`;
  let body = '';
  if (st === 1) body = `${hint('What do you want to call this pattern? It shows in the project and at the top of the viewer.')}<label class="field"><span>Name</span><input id="pw-name" value="${esc(W.name)}"></label>
    ${pat.type === 'pdf' ? hint(`${pat.pages} page${pat.pages === 1 ? '' : 's'} · the file is “${esc((pat.name || '').slice(0, 60))}”.`) : ''}`;
  if (st === 2) body = `${hint('Which pages cover each part of the project? Leave a part empty if the pattern does not split that way. You can change this later in Settings.')}
    ${p.sections.map(s => { const r = W.pg[s.id] || []; return `<div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:8px;align-items:end"><div style="padding-bottom:14px;font-weight:500">${esc(s.name)}</div>
      <label class="field"><span>From page</span><input type="number" min="1" max="${pat.pages}" id="pw-a-${s.id}" value="${r[0] || ''}"></label><label class="field"><span>To page</span><input type="number" min="1" max="${pat.pages}" id="pw-b-${s.id}" value="${r[1] || ''}"></label></div>`; }).join('')}`;
  if (st === 3) body = `${hint('The abbreviations or key pages are available from a Key button while you knit.')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label class="field"><span>Key from page</span><input type="number" min="1" max="${pat.pages}" id="pw-ka" value="${(W.key || [])[0] || ''}"></label><label class="field"><span>To page</span><input type="number" min="1" max="${pat.pages}" id="pw-kb" value="${(W.key || [])[1] || ''}"></label></div>
    <label class="field"><span>Which size are you knitting? Its position in the pattern's size list (1 = first, 2 = second…). Used for repeat counts like “another 4 (4, 5, 5, 6) times”.</span><input type="number" min="1" id="pw-size" value="${W.size}"></label>`;
  if (st === 4) { const ch = pvPatCharts(); body = `${hint('Does this pattern have charts you want to follow? Pick the page with the chart. The chart steps ask what is on it (colourwork, cables, lace, shaping), turn a sideways page upright, and put pieces together in the order you work them.')}
    ${ch.length ? `<div class="label" style="margin:0 2px 6px">Already made</div><div class="sym-picks" style="margin-top:0">${ch.map(c => `<button class="btn" data-pv="openlinked" data-id="${c.id}">Follow · ${esc(c.name || 'Chart')}</button>`).join('')}</div>` : ''}
    <label class="field"><span>Page with the chart</span><input type="number" min="1" max="${pat.pages}" id="pw-cpage" value="${W.chartPage}"></label>
    <button class="btn dark" style="width:100%;margin-bottom:8px" data-pv="pwchart">Set up a chart from this page</button>
    ${hint('This saves what you have entered so far and opens the chart steps. You can come back with Setup for more charts, or skip this step.')}`; }
  if (st === 5) body = `${hint('How should rows be found on each page?')}
    <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="pw-snap" ${W.snap ? 'checked' : ''}> Snap the marker to detected rows (PDFs with text)</label>
    <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="pw-color" ${W.skipColor ? 'checked' : ''}> Skip coloured text (notes and headings)</label>
    <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="pw-show" ${W.showRows ? 'checked' : ''}> Outline the rows it found, so you can check them</label>
    <label class="field"><span>A row starts with these words (comma-separated)</span><input id="pw-key" value="${esc(W.rowKey)}"></label>`;
  const NAMES = ['Name', 'Pages', 'Key and size', 'Charts', 'Reading'];
  const head = `<div class="wz-top" style="margin:0 0 6px"><div class="eyebrow" style="margin:0 4px">Step ${st} of ${PW_STEPS}</div><div class="wz-dots" role="list">${NAMES.map((n, k) => `<button class="${k + 1 === st ? 'on' : k + 1 < st ? 'done' : ''}" data-pv="pwgoto" data-i="${k + 1}" aria-label="${n}"></button>`).join('')}</div></div><h2 style="margin:0 4px 12px;font-family:var(--serif,inherit)">${NAMES[st - 1]}</h2>`;
  const foot = `<button class="btn" data-pv="pwclose">Cancel</button><button class="btn" data-pv="pwprev" ${st > 1 ? '' : 'disabled'}>Back</button>${st < PW_STEPS ? '<button class="btn" data-pv="pwfinish" style="color:var(--action);font-weight:600">Save</button><button class="btn dark" data-pv="pwnext">Next</button>' : '<button class="btn dark" data-pv="pwfinish">Save changes</button>'}`;
  pwShell('Pattern setup', head + body, foot);
}
// the charts that belong to this pattern: made from its pages, or linked to them
function pvPatCharts() {
  const pat = PV.pat, ids = new Set(); Object.values(pat.sc || {}).forEach(l => l.forEach(i => ids.add(i))); Object.values(pat.cf || {}).forEach(c => c && c.chartId && ids.add(c.chartId));
  (PV.p.charts || []).forEach(ch => { if ((ch.src && ch.src.pat === pat.id) || (ch.from && ch.from.pat === pat.id)) ids.add(ch.id); });
  return [...ids].map(i => (PV.p.charts || []).find(x => x.id === i)).filter(Boolean);
}
// "Charts" on the toolbar: follow a chart made from this page, make one, or use the row marker on the printed chart
function pvChartTools() {
  const { pat } = PV, l = pvLinked(), on = !!(pat.free && pat.free[PV.n]);
  pwShell(`Charts on page ${PV.n}`, `
    ${l.length ? `<div class="label" style="margin-bottom:8px">Made from this page</div><div class="sym-picks" style="margin-top:0">${l.map(ch => `<button class="btn dark" data-pv="openlinked" data-id="${ch.id}">Follow · ${esc(ch.name || 'Chart')}</button>`).join('')}</div>` : '<div class="label" style="margin-bottom:10px">No chart has been made from this page yet.</div>'}
    <button class="btn" style="width:100%;margin-bottom:6px" data-pv="chartnew">${l.length ? 'Make another chart from this page' : 'Set up a chart from this page'}</button>
    <div class="label" style="margin:0 2px 14px">Reads the printed chart: colourwork, cables, lace or shaping. It walks you through it in steps.</div>
    <hr style="border:0;border-top:1px solid var(--line);margin:6px 0 14px">
    <button class="btn" style="width:100%;margin-bottom:6px" data-pv="chartmark">${on ? 'Turn off' : 'Turn on'} the row marker for a printed chart</button>
    <div class="label" style="margin:0 2px 14px">Skips row detection on this page so you can size the marker to one row of the printed chart, with Thinner and Thicker.</div>`, '<button class="btn" data-pv="pwclose">Close</button>');
}
// pattern setup: name, which pages are which section, charts, and how rows are read
function pvSettings() {
  const { p, pat } = PV, ch = pvPatCharts();
  const rows = p.sections.map(s => { const r = pat.sp[s.id] || []; return `<div style="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:8px;align-items:end"><div style="padding-bottom:14px;font-weight:500">${esc(s.name)}</div>
    <label class="field"><span>From page</span><input type="number" min="1" id="sp-a-${s.id}" value="${r[0] || ''}"></label><label class="field"><span>To page</span><input type="number" min="1" id="sp-b-${s.id}" value="${r[1] || ''}"></label></div>`; }).join('');
  const byPage = {}; ch.forEach(c => { const pg = c.src ? c.src.page : c.from ? c.from.page : 0; (byPage[pg] = byPage[pg] || []).push(c); });
  pwShell('Settings', `
    <div class="seg" style="margin-bottom:14px"><button class="on" data-pv="suptab" data-t="a">Details</button><button data-pv="suptab" data-t="b">Charts</button><button data-pv="suptab" data-t="c">Reading</button></div>
    <div class="sup" data-p="a">
      <label class="field"><span>Name</span><input id="s-name" value="${esc(pat.name)}"></label>
      <div class="label" style="margin:4px 0 8px">Which pages cover each section? (${pat.pages} page${pat.pages === 1 ? '' : 's'})</div>${rows}
      <div style="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:8px;align-items:end"><div style="padding-bottom:14px;font-weight:500">Key / abbreviations</div>
      <label class="field"><span>From page</span><input type="number" min="1" id="k-a" value="${(pat.key || [])[0] || ''}"></label><label class="field"><span>To page</span><input type="number" min="1" id="k-b" value="${(pat.key || [])[1] || ''}"></label></div>
      ${pat.type === 'pdf' ? `<button class="btn sm" style="margin:-4px 0 14px" data-pv="keycur">Use the page I'm on (p. ${PV.n})</button>` : ''}
      <label style="display:flex;gap:8px;align-items:center;margin:4px 0 14px"><input type="checkbox" id="s-sec" ${pat.secOnly !== false ? 'checked' : ''}> Only show the current section's pages</label>
      <label class="field"><span>Which size are you knitting? (position in the pattern's size list: 1 = first, 2 = second…). Used for repeat counts like "another 4 (4, 5, 5, 6) times".</span><input type="number" min="1" id="s-size" value="${(pat.sizeIdx ?? PV.p.sizeIdx ?? 0) + 1}"></label>
    </div>
    <div class="sup" data-p="b" style="display:none">
      <div class="label" style="margin-bottom:8px">${ch.length ? 'Charts made from this pattern' : 'No charts yet.'}</div>
      ${Object.keys(byPage).sort((x, y) => x - y).map(pg => `<div class="meta" style="margin:8px 2px 4px">${+pg ? 'Page ' + pg : 'Other'}</div><div class="sym-picks" style="margin:0 0 6px">${byPage[pg].map(c => `<button class="btn" data-pv="openlinked" data-id="${c.id}">Follow · ${esc(c.name || 'Chart')}</button>`).join('')}</div>`).join('')}
      <button class="btn dark" style="width:100%;margin:10px 0 6px" data-pv="chartnew">Set up a chart from page ${PV.n}</button>
      <div class="label" style="margin:0 2px 8px">Go to the page with the chart first. The steps ask what is on it (colourwork, cables, lace, shaping), turn a sideways page upright, and let you put pieces together in the order you work them.</div>
      <button class="btn" style="width:100%" data-pv="chartmark">${pat.free && pat.free[PV.n] ? 'Turn off' : 'Turn on'} the row marker for a printed chart on page ${PV.n}</button>
    </div>
    <div class="sup" data-p="c" style="display:none">
      <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="s-snap" ${pat.snap !== false ? 'checked' : ''}> Snap the marker to detected rows (PDFs with text)</label>
      <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="s-color" ${pat.skipColor !== false ? 'checked' : ''}> Skip coloured text (notes and headings)</label>
      <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="s-show" ${pat.showRows ? 'checked' : ''}> Outline the rows it found, so you can check them</label>
      <label class="field"><span>A row starts with these words (comma-separated)</span><input id="s-key" value="${esc(pat.rowKey || DEFAULT_KEYS)}"></label>
    </div>
    `, '<button class="btn" data-pv="pwclose">Cancel</button><button class="btn dark" data-pv="savesettings">Save</button>');
}
function pvSaveSettings() {
  const { p, pat } = PV;
  { const nm = $('#s-name').value.trim(); if (nm) pat.name = nm; const h = document.querySelector('.pv-top h2'); if (h) h.textContent = pat.name; }
  p.sections.forEach(s => { const a = parseInt($('#sp-a-' + s.id).value), b = parseInt($('#sp-b-' + s.id).value); if (a) pat.sp[s.id] = [a, b || a]; else delete pat.sp[s.id]; if (pat.pg) delete pat.pg[s.id]; });
  const ka = parseInt($('#k-a').value), kb = parseInt($('#k-b').value); if (ka && pat.type === 'pdf') pat.key = [Math.min(ka, pat.pages), clamp(kb || ka, Math.min(ka, pat.pages), pat.pages)]; else delete pat.key;
  pat.secOnly = $('#s-sec').checked; pat.snap = $('#s-snap').checked; pat.skipColor = $('#s-color').checked; pat.sizeIdx = Math.max(0, (parseInt($('#s-size').value) || 1) - 1); pat.loop = null; pat.showRows = $('#s-show').checked;
  const k = $('#s-key').value.trim(); pat.rowKey = k && k !== DEFAULT_KEYS ? k : '';
  PV.boxes = {}; pvDismiss(); save(); pvToggles();
  { const k = pvSnap(PV.n); if (k !== PV.n) { PV.n = k; pat.page = k; } }
  pvRender();
}

// ---------- key / abbreviations page, shown over the pattern without losing your place ----------
async function pvKey() {
  const pat = PV.pat; if (!PV.doc || !pat.key) return;
  const [a, b] = pat.key, d = $('#dlg');
  d.style.width = 'min(900px, calc(100vw - 16px))'; d.addEventListener('close', () => { d.style.width = ''; }, { once: true });
  openDialog(`<div class="head-row"><h2 style="margin:0">Key</h2><div style="display:flex;gap:6px"><button class="btn sm" data-pv="keyzoom">Zoom</button><button class="btn sm dark" data-act="close">Close</button></div></div>
    <div id="key-box" class="keybox"><div class="label" id="key-load">Loading…</div></div>`);
  const box = $('#key-box'), dpr = Math.min(2, window.devicePixelRatio || 1);
  for (let n = a; n <= b; n++) {
    const page = await PV.doc.getPage(n), w = Math.max(320, box.clientWidth - 4), v1 = pgVp(page, 1, PV.pat, n), vp = pgVp(page, w / v1.width * dpr * 1.6, PV.pat, n);
    const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = '100%';
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    const l = $('#key-load'); if (l) l.remove(); box.appendChild(cv);
  }
}

function pvAction(k, el) {
  if (!PV) return; const pat = PV.pat;
  const go = {
    pages: () => vpgOpen(),
    prev: () => { const k = pvStepPage(PV.n, -1); if (k) pvGoPage(k, 0); },
    next: () => { const k = pvStepPage(PV.n, 1); if (k) pvGoPage(k, 0); },
    rot: () => { pat.rot = pat.rot || {}; pat.rot[PV.n] = ((pat.rot[PV.n] || 0) + 90) % 360; if (!pat.rot[PV.n]) delete pat.rot[PV.n]; if (pat.cf) delete pat.cf[PV.n]; delete PV.boxes[PV.n]; save(); pvRender(); },
    zin: () => { pat.zoom = clamp(+(pat.zoom + .25).toFixed(2), 1, 3); save(); pvRender(); },
    zout: () => { pat.zoom = clamp(+(pat.zoom - .25).toFixed(2), 1, 3); save(); pvRender(); },
    hin: () => { const m = pvMark(); m.h = clamp(m.h * 1.4, pvMinH(), .3); pvBand(); save(); },
    hout: () => { const m = pvMark(); m.h = clamp(m.h / 1.4, pvMinH(), .3); pvBand(); save(); },
    viewchart: () => { const l = pvLinked(); if (l.length === 1) followChartOpen(PV.p.id, l[0].id); else if (l.length) openDialog(`<h2>Which chart?</h2><div class="sym-picks">${l.map(ch => `<button class="btn" data-pv="openlinked" data-id="${ch.id}">${esc(ch.name)}</button>`).join('')}</div>`); },
    openlinked: () => { pvDismiss(); followChartOpen(PV.p.id, el.dataset.id); },
    focus: () => { pat.focus = !pat.focus; pvToggles(); pvBand(); save(); },
    auto: () => { pat.auto = !pat.auto; pvToggles(); save(); },
    follow: () => followOpen(),
    chartmode: () => { // follow a printed chart: free marker on this page, sized by Thinner / Thicker or the grip
      pat.free = pat.free || {}; const was = pvSteps(), m = pvMark();
      if (!pat.free[PV.n] && was && was[m.ix]) { const st = was[m.ix]; m.y = clamp(st.y0, 0, .95); m.h = clamp(st.y1 - st.y0, .01, .3); }
      pat.free[PV.n] = !pat.free[PV.n]; pat.loop = null;
      { const cc = pat.cf && pat.cf[PV.n]; if (pat.free[PV.n] && cc && cc.h) { const mk = pvMark(); mk.h = pvMinH(); mk.y = clamp(cc.fy1 - mk.h, 0, 1 - mk.h); } } save(); pvToggles(); pvLabel(); pvBand(); pvVisible();
    },
    up: () => pvNudge(-1), down: () => pvNudge(1), back: pvBack,
    repless: () => { const L = pat.loop; if (L && L.left > 0) { L.left--; L.total--; save(); pvRepUi(); } },
    repmore: () => { const L = pat.loop; if (L) { L.left++; L.total++; save(); pvRepUi(); } },
    repstop: () => { const L = pat.loop, steps = pvSteps(); if (!L || !steps) return; pat.loop = null; pvMark().ix = clamp(L.exitIx, 0, steps.length - 1); pvBand(); save(); pvVisible(); },
    timer: () => { startSession(PV.p.id, selectedSection(PV.p)); pvBar(); },
    settings: pvSettings, setup: pvWizard, charts: pvChartTools, pwclose: pvDismiss, chartnew: () => { pvDismiss(); followOpen(); }, chartmark: () => { pvDismiss(); go.chartmode(); },
    pwgoto: () => { pwRead(); PW.step = clamp(+el.dataset.i, 1, PW_STEPS); pwView(); }, pwnext: () => pwStep(1), pwprev: () => pwStep(-1), pwfinish: () => { pwRead(); pwApply(); pvDismiss(); }, pwchart: pwChart,
    suptab: () => { document.querySelectorAll('.sup').forEach(d => { d.style.display = d.dataset.p === el.dataset.t ? '' : 'none'; }); document.querySelectorAll('[data-pv=suptab]').forEach(b => b.classList.toggle('on', b === el)); },
    savesettings: pvSaveSettings, key: pvKey, finish: finishDialog,
    pause: () => { const a = S.active; if (!a) return; if (a.resumedAt) { a.acc = elapsed(a); a.resumedAt = null; } else a.resumedAt = Date.now(); save(); pvBar(); },
    keycur: () => { $('#k-a').value = PV.n; $('#k-b').value = PV.n; },
    keyzoom: () => { const b = $('#key-box'); b.classList.toggle('zoomed'); },
    sec: () => {
      const p = PV.p, id = el.dataset.id;
      if (S.active && S.active.pid === p.id && S.active.sid !== id) { saveActive(); startSession(p.id, id); }
      sel[p.id] = id; pvSections(); pvBar();
      if (!pvAllowed(PV.n) || PV.n < pvRange()[0] || PV.n > pvRange()[1]) pvGoPage(pvSnap(PV.n), 0); else pvLabel();
    },
    tap: () => {
      const p = PV.p; // always moves the marker on; also logs the row when a timer is running
      if (S.active && S.active.pid === p.id) { if (!S.active.resumedAt) S.active.resumedAt = Date.now(); tapRow(S.active); save(); }
      if (navigator.vibrate) navigator.vibrate(12);
      if (pat.auto) pvAdvance();
      pvBar();
    }
  };
  if (go[k]) go[k]();
}

function pvBind() {
  const wrap = $('#pv-wrap'), band = $('#pv-band'), grip = $('#pv-grip'); if (!wrap) return;
  const H = () => $('#pv-canvas').clientHeight, Wd = () => $('#pv-canvas').clientWidth;
  let mode = null, off = 0;
  band.addEventListener('pointerdown', e => { mode = e.target === grip ? 'size' : 'move'; off = e.clientY - band.getBoundingClientRect().top; band.setPointerCapture(e.pointerId); e.preventDefault(); });
  band.addEventListener('pointermove', e => {
    if (!mode) return; const r = wrap.getBoundingClientRect(), steps = pvSteps();
    if (steps) { if (mode === 'move') band.style.top = clamp(e.clientY - r.top - off, 0, H() - 10) + 'px'; return; }
    const m = pvMark();
    if (mode === 'move') m.y = clamp((e.clientY - r.top - off) / H(), 0, 1 - m.h); else m.h = clamp((e.clientY - r.top) / H() - m.y, pvMinH(), .3);
    pvBand();
  });
  const end = e => {
    if (!mode) return; const was = mode; mode = null; const steps = pvSteps();
    if (steps && was === 'move') { const r = wrap.getBoundingClientRect(); pvMark().ix = nearestStep(steps, (e.clientX - r.left) / Wd(), (parseFloat(band.style.top) + band.offsetHeight / 2) / H()); pvBand(); }
    save();
  };
  band.addEventListener('pointerup', end); band.addEventListener('pointercancel', end);
  wrap.addEventListener('click', e => {
    if (e.target === band || e.target === grip) return;
    const r = wrap.getBoundingClientRect(), cx = (e.clientX - r.left) / Wd(), cy = (e.clientY - r.top) / H(), steps = pvSteps(), m = pvMark();
    if (steps) m.ix = nearestStep(steps, cx, cy); else m.y = clamp(cy - m.h / 2, 0, 1 - m.h);
    pvBand(); save();
  });
}
let pvResize; window.addEventListener('resize', () => { clearTimeout(pvResize); pvResize = setTimeout(() => { if (location.hash.startsWith('#/pattern/') && PV && (PV.doc || PV.img)) pvRender(); }, 250); });
