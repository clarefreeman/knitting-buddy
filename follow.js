// ---------- following a colorwork chart ----------
// A printed chart page is a picture. This finds its stitch grid, then shows it magnified a few rounds at a time with your place marked,
// and reads the squares ahead of you as colour runs ("5 dark, 3 light…"). Settings live in pattern.cf[page]; the page picture is only held in memory.
// Charts are read from the bottom: round 1 is the bottom row, stitch 1 is the right-hand square (in the round, every round runs right to left).
const cfPv = () => { if (typeof pvBar === 'function' && document.getElementById('pv-bar')) pvBar(); };
let CF = null, CFC = null, cfTick = null; // CFC keeps the rendered page so coming back from the pattern is instant
const CF_BELOW = 2, CF_ZOOMS = [32, 22, 16, 11, 8]; // columns on screen, zoomed out → zoomed in
const cfZoomIx = c => clamp(c.zoom == null ? 2 : c.zoom, 0, CF_ZOOMS.length - 1);
const cfNames = c => Object.assign({ d: 'Dark', l: 'Light', m: 'Light +' }, c.names || {});

// a PDF page the knitter has turned (a chart printed sideways): pat.rot[page] = 90 / 180 / 270 on top of the page's own turn
const pgRot = (pat, n) => (pat && pat.rot && pat.rot[n]) || 0;
const pgVp = (page, scale, pat, n) => page.getViewport({ scale, rotation: ((page.rotate || 0) + pgRot(pat, n)) % 360 });
async function cfPageCanvas() { return PV.doc ? cfRenderPage(PV.doc, PV.n, PV.pat) : cfImgCanvas(PV.img); }
function cfImgCanvas(im) { const cv = document.createElement('canvas'); cv.width = im.naturalWidth || im.width; cv.height = im.naturalHeight || im.height; cv.getContext('2d').drawImage(im, 0, 0); return cv; }
async function cfRenderPage(doc, n, pat) {
  let cv;
  {
    const page = await doc.getPage(n), v1 = pgVp(page, 1, pat, n); let sc = 3.3;
    while (v1.width * sc * v1.height * sc > 14e6 && sc > 1) sc -= .1;
    const vp = pgVp(page, sc, pat, n); cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
  }
  return cv;
}
function cfLum(cv) {
  const W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data, l = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < l.length; i++, j += 4) l[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8;
  return l;
}
// spacing and phase of the grid lines along one axis: lines that fall on the grid minus what sits halfway between them
function cfFit(a, lo, hi, smax, smin) {
  let best = null; const sym = !!smax; // wide searches (symbol charts) favour the biggest spacing when a half-spacing scores the same
  for (let s = sym ? smax : 5; sym ? s >= (smin || 5) : s <= 26; s += sym ? -.02 : .02) {
    const step = Math.max(.25, s / 36);
    for (let o = 0; o < s; o += step) {
      let on = 0, off = 0, n = 0;
      for (let p = lo + (((o - lo) % s) + s) % s; p < hi - 1; p += s) {
        const i = Math.round(p), m = Math.round(p + s / 2);
        on += Math.max(a[i - 1] || 0, a[i] || 0, a[i + 1] || 0); off += Math.max(a[m - 1] || 0, a[m] || 0, a[m + 1] || 0); n++;
      }
      if (n < 8) continue; const sc = on - off * 1.5;
      if (!best || sc > best.sc * (sym ? 1.02 : 1)) best = { s, o, sc };
    }
  }
  if (sym && best) { // settle on the exact spacing around the coarse answer
    const s0 = best.s, o0 = best.o; let ref = best;
    for (let s = s0 * .985; s <= s0 * 1.015; s += .004) for (let o = o0 - s0 * .08; o <= o0 + s0 * .08; o += .15) {
      const oo = ((o % s) + s) % s; let on = 0, off = 0, n = 0;
      for (let p = lo + (((oo - lo) % s) + s) % s; p < hi - 1; p += s) { const i = Math.round(p), m = Math.round(p + s / 2); on += Math.max(a[i - 1] || 0, a[i] || 0, a[i + 1] || 0); off += Math.max(a[m - 1] || 0, a[m] || 0, a[m + 1] || 0); n++; }
      const sc = on - off * 1.5; if (sc > ref.sc) ref = { s, o: oo, sc };
    }
    best = ref;
  }
  return best;
}
// → {x0, y0, x1, y1, w, h} (pixel box of the grid and its stitch count), or null when the page has no grid
function cfDetect(cv, lum) {
  const W = cv.width, H = cv.height, cc = new Uint32Array(W), rc = new Uint32Array(H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lum[y * W + x] < 160) { cc[x]++; rc[y]++; }
  const first = (a, t) => a.findIndex(v => v > t), last = (a, t) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] > t) return i; return -1; };
  const bx0 = first(cc, 12), bx1 = last(cc, 12), by0 = first(rc, 12), by1 = last(rc, 12);
  if (bx1 - bx0 < 120 || by1 - by0 < 120) return null;
  const colP = new Float32Array(W), rowP = new Float32Array(H);
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (lum[y * W + x] < 45) { colP[x]++; rowP[y]++; }
  const axis = (a, lo, hi) => {
    const f = cfFit(a, lo, hi); if (!f) return null;
    const pos = [], str = [];
    for (let p = lo + (((f.o - lo) % f.s) + f.s) % f.s; p < hi; p += f.s) { const i = Math.round(p); pos.push(p); str.push(Math.max(a[i - 1] || 0, a[i] || 0, a[i + 1] || 0)); }
    const sorted = [...str].sort((m, n) => m - n), thr = sorted[Math.floor(sorted.length * .8)] * .3;
    let best = null, k = 0;
    while (k < str.length) { // longest run of real lines, forgiving a few weak ones in a row
      if (str[k] < thr) { k++; continue; }
      let e = k, gap = 0; for (let j = k + 1; j < str.length; j++) { if (str[j] >= thr) { e = j; gap = 0; } else if (++gap > 4) break; }
      if (!best || e - k > best.e - best.k) best = { k, e }; k = e + 1;
    }
    if (!best || best.e - best.k < 6) return null;
    const snap = p => { let q = Math.round(p), b = q; for (let d = -2; d <= 2; d++) if ((a[q + d] || 0) > (a[b] || 0)) b = q + d; return b; };
    const n = best.e - best.k, p0 = snap(pos[best.k]), p1 = snap(pos[best.e]);
    return { p0, p1, n, s: (p1 - p0) / n };
  };
  const ax = axis(colP, bx0, bx1 + 1), ay = axis(rowP, by0, by1 + 1); if (!ax || !ay) return null;
  return { x0: ax.p0, x1: ax.p1, y0: ay.p0, y1: ay.p1, w: ax.n, h: ay.n };
}
// light or dark for every square (0 light, 1 dark, 2 light with a mark in it), read from the four corners so a symbol in the middle can't fool it
function cfClassify(lum, W, g) {
  const sx = (g.x1 - g.x0) / g.w, sy = (g.y1 - g.y0) / g.h, out = new Uint8Array(g.w * g.h), conf = new Uint8Array(g.w * g.h);
  const at = (x, y) => { let t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += lum[(Math.round(y) + dy) * W + Math.round(x) + dx] || 0; return t / 9; };
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const cx = g.x0 + i * sx, cy = g.y0 + j * sy;
    // four points well inside the square (clear of the grid lines), and the centre. Three kinds show up clearly in a printed chart:
    // dark squares (dark all over), plain light squares (bright all over), and squares with a symbol — a mid-grey background with a dark centre
    const v = [at(cx + .32 * sx, cy + .32 * sy), at(cx + .68 * sx, cy + .32 * sy), at(cx + .32 * sx, cy + .68 * sy), at(cx + .68 * sx, cy + .68 * sy)].sort((a, b) => a - b);
    const med = (v[1] + v[2]) / 2, mid = at(cx + .5 * sx, cy + .5 * sy); let k;
    if (med < 95) { out[j * g.w + i] = 1; k = (95 - med) * 4; }
    else if (mid >= 170) { out[j * g.w + i] = 0; k = Math.min((mid - 150) * 3, (med - 120) * 2); }
    else { out[j * g.w + i] = 2; k = Math.min((170 - mid) * 3, (med - 95) * 4 + 40); }
    conf[j * g.w + i] = clamp(Math.round(k), 0, 255);
  }
  return { cls: out, conf };
}
const CF_DOUBT = 40; // below this the square is worth a second look
function cfLoadCls(lum) {
  const r = cfClassify(lum, CF.cv.width, cfGrid()); CF.cls = r.cls; CF.conf = r.conf; CF.orig = r.cls.slice();
  const fix = CF.cf.fix || {}; for (const k in fix) CF.cls[k] = fix[k];
}

// ---------- state helpers ----------
const cfFlatRev = c => !!c.flat;                                    // flat knitting reads even rounds left to right
const cfDir = (c, r) => (cfFlatRev(c) && r % 2 === 0 ? 1 : -1);      // -1: right to left
// a shaped chart (some squares are "no stitch") has a different number of stitches in each round: CF.shaped, with the columns of round r in reading order
function cfRow(r) {
  const ch = CF.chart, c = CF.cf, rn = cfRn(), key = r + ':' + cfDir(c, r) + ':' + rn; CF.rcache = CF.rcache || {};
  if (!CF.rcache[key]) {
    let l = []; for (let i = c.w - 1; i >= 0; i--) if (ch.sym[r - 1][i] !== 'ns') l.push(i); // right to left: the "begin" edge first
    let seg = null, R = ch.rep;
    if (R) { // the repeat is worked as many times as asked: before it, the repeat (n times), after it
      const c0 = c.w - R.b, c1 = c.w - R.a, bef = l.filter(i => i > c1), mid = l.filter(i => i <= c1 && i >= c0), aft = l.filter(i => i < c0);
      l = bef.concat(...Array.from({ length: rn }, () => mid), aft); seg = { s: bef.length, len: mid.length, n: rn, tot: l.length };
    }
    if (cfDir(c, r) > 0) { l.reverse(); if (seg) seg.s = seg.tot - seg.s - seg.len * seg.n; }
    CF.rcache[key] = l; CF.rseg = CF.rseg || {}; CF.rseg[key] = seg;
  }
  return CF.rcache[key];
}
// how many times the repeat is worked: the number set on the chart, or (when it's left blank) as many as you've chosen so far
const cfRepFixed = () => !!(CF.chart && CF.chart.rep && CF.chart.rep.n > 1);
function cfRn() { return cfRepFixed() ? CF.chart.rep.n : (CF.cf.rn || 1); }
// which time through the repeat a stitch is (for the readout), or 0 outside it
const cfSeg = r => { cfRow(r); return CF.rseg && CF.rseg[r + ':' + cfDir(CF.cf, r) + ':' + cfRn()]; };
function cfRepAt(r, k) { const s = cfSeg(r); if (!s || !s.len) return null; const i = k - 1 - s.s; return i >= 0 && i < s.len * s.n ? { n: Math.floor(i / s.len) + 1, of: s.n } : null; }
// the first stitch after the repeat: the moment to choose "repeat" or "continue"
const cfAtRepeatEnd = (r, k) => { const s = cfSeg(r); return !cfRepFixed() && !!s && s.len > 0 && k === s.s + s.len * s.n + 1 && k <= cfRW(r); };
const cfRW = r => (CF.shaped ? cfRow(r).length : CF.cf.w);           // stitches in round r
const cfCol = (c, r, k) => (CF.shaped ? cfRow(r)[k - 1] : cfDir(c, r) < 0 ? c.w - k : k - 1); // grid column of the k-th stitch of round r
const cfCellAt = (r, k) => CF.cls[(CF.cf.h - r) * CF.cf.w + cfCol(CF.cf, r, k)];
function cfRuns(r, from) {
  const runs = [], seg = CF.chart && CF.chart.rep ? cfSeg(r) : null; for (let k = from, n = cfRW(r); k <= n; k++) {
    const v = cfCellAt(r, k), kind = CF.chart ? v : v === 1 ? 'd' : v === 2 ? 'm' : 'l', last = runs[runs.length - 1];
    const cut = seg && (k === seg.s + 1 || k === seg.s + seg.len * seg.n + 1); // a block never runs across the repeat's edges, so the choice at its end isn't skipped
    if (last && last.kind === kind && !(cut && k > from)) last.n++; else runs.push({ kind, n: 1 });
  }
  return runs;
}
const cfGrid = () => { const c = CF.cf, W = CF.cv.width, H = CF.cv.height; return { x0: c.fx0 * W, y0: c.fy0 * H, x1: c.fx1 * W, y1: c.fy1 * H, w: c.w, h: c.h }; };

// ---------- opening ----------
async function followOpen() {
  if (!PV || !(PV.doc || PV.img)) return;
  const pat = PV.pat; pat.cf = pat.cf || {};
  CF = { p: PV.p, pat, page: PV.n, cf: pat.cf[PV.n] || null, cv: null, cls: null, stage: 'load', det: null };
  if (CFC && CFC.pat === pat && CFC.page === PV.n && CF.cf) { CF.cv = CFC.cv; CF.cls = CFC.cls; CF.conf = CFC.conf; CF.orig = CFC.orig; CF.stage = 'follow'; cfShell(); cfBody(); return; }
  cfShell(); cfBody();
  try {
    CF.cv = await cfPageCanvas();
    const lum = cfLum(CF.cv); CF.lum = lum;
    if (CF.cf) { cfLoadCls(lum); CF.stage = 'follow'; CF.lum = null; }
    else {
      await new Promise(r => setTimeout(r, 30)); CF.det = cfDetect(CF.cv, lum);
      // several charts on the page, a shaped chart, or no plain grid found: read it as a chart drawn with symbols
      const sy = typeof symFind === 'function' ? symFind(CF.cv, lum) : [], shaped = sy.some(c => c.n < c.w * c.h * .97);
      if (sy.length && (!CF.det || sy.length > 1 || shaped)) { symStart(sy); }
      else CF.stage = CF.det ? 'setup' : 'none';
    }
  } catch (e) { console.error(e); CF.stage = 'none'; CF.err = String(e && e.message || e); }
  cfBody();
}
// Wizard: read a chart straight from a pattern page, with no screen in between — find the grid, read the squares, make the app chart
async function cfAutoChart(p, pat, page, o) {
  const rec = await idb.get(pat.id); if (!rec) return null; let cv;
  if (pat.type === 'pdf') { await loadPdfJs(); const doc = await pdfjsLib.getDocument({ data: await rec.blob.arrayBuffer() }).promise; cv = await cfRenderPage(doc, page, pat); }
  else { const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(rec.blob); }); cv = cfImgCanvas(im); }
  const lum = cfLum(cv), det = cfDetect(cv, lum);
  if (typeof symFind === 'function') { const sy = symFind(cv, lum); if (sy.length === 1 && sy[0].n < sy[0].w * sy[0].h * .97) return symAutoChart(p, pat, page, cv, lum, sy[0], o); if (sy.length > 1) return sy[o.idx || 0] ? symAutoChart(p, pat, page, cv, lum, sy[o.idx || 0], o, o.idx || 0) : null; }
  if (!det) return null; // symbol / shaped charts need the follower's legend step
  const W = cv.width, H = cv.height, g = { x0: det.x0, y0: det.y0, x1: det.x1, y1: det.y1, w: det.w, h: det.h }, { cls, conf } = cfClassify(lum, W, g);
  const ch = newChart(o.name, det.w, det.h, o.round, o.pal);
  const L = ch.colors.map(c => cfHexLum(c)), dk = L.indexOf(Math.min(...L.slice(0, Math.max(2, (o.pal || []).length)))), lt = L.indexOf(Math.max(...L.slice(0, Math.max(2, (o.pal || []).length))));
  for (let r = 0; r < det.h; r++) for (let i = 0; i < det.w; i++) ch.col[r][i] = cls[(det.h - 1 - r) * det.w + i] === 1 ? dk : lt;
  const cf = { fx0: det.x0 / W, fy0: det.y0 / H, fx1: det.x1 / W, fy1: det.y1 / H, w: det.w, h: det.h, r: 1, c: 1, flat: !o.round, zoom: 2, names: {}, chartId: ch.id };
  pat.cf = pat.cf || {}; pat.cf[page] = cf; ch.src = { pat: pat.id, page };
  return { chart: ch, unsure: conf.reduce((n, v) => n + (v < CF_DOUBT ? 1 : 0), 0) };
}
const cfHexLum = hex => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
// the pattern page a chart was made from (older charts are found through the page's own link to them)
function cfSource(p, ch) {
  if (ch.src) { const pat = (p.patterns || []).find(x => x.id === ch.src.pat); if (pat) return { pat, page: ch.src.page, geo: ch.src.geo, cells: ch.src.cells && ch.src.cells.length === ch.w * ch.h * 3 ? ch.src.cells : null, pieces: ch.src.pieces }; }
  for (const pat of p.patterns || []) for (const [pg, c] of Object.entries(pat.cf || {})) if (c.chartId === ch.id) return { pat, page: +pg };
  return null;
}
const cfOvLabel = () => ['Overlay: off', 'Overlay: half', 'Overlay: PDF'][CF.ov || 0];
// the page picture for the overlay is drawn once, the first time it is switched on
async function cfOvLoad() {
  const s = CF.src; if (!s || (CF.ovCv && CF.ovCv.k === s.pat.id + ':' + s.page + (s.geo ? ':g' : ''))) return;
  const rec = await idb.get(s.pat.id); if (!rec) return; let cv;
  if (s.pat.type === 'pdf') { await loadPdfJs(); const doc = await pdfjsLib.getDocument({ data: await rec.blob.arrayBuffer() }).promise; cv = await cfRenderPage(doc, s.page, s.pat); }
  else { const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(rec.blob); }); cv = cfImgCanvas(im); }
  CF.ovCv = { k: s.pat.id + ':' + s.page + (s.geo ? ':g' : ''), cv, c: s.geo || (s.pat.cf && s.pat.cf[s.page]) };
}
function cfViewPattern() {
  const s = CF.src, pid = CF.p.id; if (!s) return; s.pat.page = s.page; followClose(); location.hash = '#/pattern/' + pid + '/' + s.pat.id;
}
function cfViewChart() { const ch = cfChartOf(); if (!ch) return; const pid = CF.p.id; followClose(); followChartOpen(pid, ch.id); }
// open a native chart in the same follower
function followChartOpen(pid, chid) {
  const p = getProject(pid), ch = p && (p.charts || []).find(x => x.id === chid); if (!ch) return;
  const f = ch.fol = ch.fol || { zoom: 2 }; f.w = ch.w; f.h = ch.h; f.flat = !ch.round;
  // each square is its colour and its stitch in one number (colour × 32 + the stitch's place in SYMS), so a run is "same colour, same stitch"
  const cls = new Uint8Array(ch.w * ch.h); let shaped = !!ch.rep;
  for (let r = 0; r < ch.h; r++) for (let c = 0; c < ch.w; c++) { const s = ch.sym[r][c]; if (s === 'ns') shaped = true; cls[(ch.h - 1 - r) * ch.w + c] = ch.col[r][c] * 32 + Math.max(0, SYMS.findIndex(x => x.id === s)); }
  CF = { p, chart: ch, pat: null, page: 0, cf: f, cv: null, cls, stage: 'follow', src: cfSource(p, ch), ov: f.ov || 0, shaped };
  cfShell(); cfBody();
}
function cfShell() {
  document.getElementById('cf')?.remove();
  const d = document.createElement('div'); d.id = 'cf'; d.className = 'cf'; document.body.appendChild(d); document.body.style.overflow = 'hidden';
}
function followClose() {
  document.getElementById('cf')?.remove(); document.body.style.overflow = ''; clearInterval(cfTick);
  if (CF && CF.stage === 'follow' && !CF.chart) CFC = { pat: CF.pat, page: CF.page, cv: CF.cv, cls: CF.cls, conf: CF.conf, orig: CF.orig };
  CF = null; save(); cfPv();
}
window.addEventListener('hashchange', () => { if (CF) followClose(); CFC = null; });

function cfBody() {
  const el = document.getElementById('cf'); if (!el || !CF) return;
  if (CF.stage === 'load') { el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart follower</b><span></span></div><div class="cf-msg">Reading the chart…</div>`; return; }
  if (CF.stage === 'none') { el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart follower</b><span></span></div><div class="cf-msg">I couldn't find a grid of squares on page ${CF.page}${CF.err ? ' (error: ' + esc(CF.err) + ')' : ''}. This works on a printed chart with a visible stitch grid. For other pages, use <b>Chart</b> mode in the pattern.<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">${PV && PV.doc ? '<button class="btn" data-cf="symturn">⟳ Turn the page</button>' : ''}<button class="btn" data-cf="symmode">Try reading it as a symbol chart</button></div></div>`; return; }
  if (CF.stage === 'setup') return cfSetupView(el);
  if (CF.stage === 'symtype' || CF.stage === 'sympick' || CF.stage === 'symlegend' || CF.stage === 'symcabs') return symView(el);
  cfFollowView(el);
}

// ---------- setup: confirm what was found ----------
function cfSetupView(el) {
  const d = CF.det, c = CF.draft = CF.draft || { w: d.w, h: d.h, flat: false, names: {} };
  el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart follower</b><span></span></div>
    <div class="cf-scroll"><div class="label" style="margin:2px 2px 10px">I found a chart on page ${CF.page}. The red frame and lines (every 10 squares) should sit on the grid — check the corners.</div>
    <canvas id="cf-prev" class="cf-prev"></canvas>
    <div class="cf-fields">
      <label class="field"><span>Stitches wide</span><input id="cf-w" type="number" min="2" value="${c.w}"></label>
      <label class="field"><span>Rounds tall</span><input id="cf-h" type="number" min="2" value="${c.h}"></label></div>
    <div class="label" style="margin:0 2px 10px">Detected ${d.w} × ${d.h}. If your chart is a different size, change the numbers and the lines will follow.</div>
    <label style="display:flex;gap:8px;align-items:center;margin:0 2px 12px"><input type="checkbox" id="cf-flat" ${c.flat ? 'checked' : ''}> Knit back and forth (even rows read left to right)</label>
    <div class="cf-fields3">
      <label class="field"><span>Dark squares</span><input id="cf-nd" value="${esc(cfNames(c).d)}"></label>
      <label class="field"><span>Light squares</span><input id="cf-nl" value="${esc(cfNames(c).l)}"></label>
      <label class="field"><span>Light with a mark</span><input id="cf-nm" value="${esc(cfNames(c).m)}"></label></div>
    <div class="btns" style="margin-top:6px"><button class="btn" data-cf="close">Cancel</button><button class="btn dark" data-cf="start">Start following</button></div>
    <button class="btn sm" style="margin-top:12px;width:100%" data-cf="symmode">This chart uses symbols (X, dots, increases…) — read it that way</button></div>`;
  cfPreview();
}
function cfPreview() {
  const cv = $('#cf-prev'); if (!cv) return; const d = CF.det, c = CF.draft, src = CF.cv;
  const wcss = Math.min(cv.parentElement.clientWidth, 560), sc = wcss / src.width, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = wcss + 'px'; cv.style.height = Math.round(src.height * sc) + 'px'; cv.width = wcss * dpr; cv.height = Math.round(src.height * sc) * dpr;
  const x = cv.getContext('2d'); x.drawImage(src, 0, 0, cv.width, cv.height);
  const k = sc * dpr; x.strokeStyle = '#ed6c34'; x.lineWidth = 1.5 * dpr; x.strokeRect(d.x0 * k, d.y0 * k, (d.x1 - d.x0) * k, (d.y1 - d.y0) * k);
  x.strokeStyle = 'rgba(237,108,52,.55)'; x.lineWidth = dpr * .8; x.beginPath();
  for (let i = 10; i < c.w; i += 10) { const px = (d.x0 + (d.x1 - d.x0) * i / c.w) * k; x.moveTo(px, d.y0 * k); x.lineTo(px, d.y1 * k); }
  for (let j = 10; j < c.h; j += 10) { const py = (d.y0 + (d.y1 - d.y0) * j / c.h) * k; x.moveTo(d.x0 * k, py); x.lineTo(d.x1 * k, py); }
  x.stroke();
}
function cfStart() {
  const d = CF.det, w = parseInt($('#cf-w').value) || d.w, h = parseInt($('#cf-h').value) || d.h, W = CF.cv.width, H = CF.cv.height;
  const cf = { fx0: d.x0 / W, fy0: d.y0 / H, fx1: d.x1 / W, fy1: d.y1 / H, w, h, r: 1, c: 1, flat: $('#cf-flat').checked, zoom: 2, names: { d: $('#cf-nd').value.trim() || 'Dark', l: $('#cf-nl').value.trim() || 'Light', m: $('#cf-nm').value.trim() || 'Light +' } };
  CF.pat.cf[CF.page] = CF.cf = cf; cfLoadCls(CF.lum); CF.lum = null; CF.stage = 'follow'; save(); cfBody();
}

// ---------- the follower ----------
function cfFollowView(el) {
  const c = CF.cf, nm = cfNames(c);
  el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">${CF.chart ? '‹ Back' : '‹ Pattern'}</button><div class="cf-pos" id="cf-pos"></div>${CF.chart ? '' : '<button class="btn sm" data-cf="check" aria-label="Check how the squares were read">Check</button>'}<button class="btn sm" data-cf="menu" aria-label="Chart settings">⚙</button></div>
    <div class="cf-sess" id="cf-sess"></div>
    ${CF.chart ? (CF.src ? `<div class="cf-links"><button class="btn sm" data-cf="viewpat">View pattern · p. ${CF.src.page}</button><button class="btn sm ${CF.ov ? 'dark' : ''}" id="cf-ovb" data-cf="overlay">${cfOvLabel()}</button></div>` : '') : (cfChartOf() ? `<div class="cf-links"><button class="btn sm" data-cf="viewchart">View app chart</button></div>` : '')}
    <div class="cf-main" id="cf-main"><canvas id="cf-view"></canvas></div>
    <div class="cf-runrow"><div class="cf-runs" id="cf-runs"></div><canvas id="cf-mini" class="cf-mini" aria-label="Where you are in the whole chart"></canvas></div>
    <div class="cf-ctl"><div class="cf-step">
        <button class="btn" data-cf="s-5">−5</button><button class="btn" data-cf="s-1">−1</button><button class="btn" data-cf="s+1">+1</button><button class="btn" data-cf="s+5">+5</button><button class="btn" id="cf-zout" data-cf="zout" aria-label="Zoom out">−</button><button class="btn" id="cf-zin" data-cf="zin" aria-label="Zoom in">+</button></div>
      <div class="cf-go"><button class="btn" data-cf="back">↶ Back</button><button class="btn dark" id="cf-done" data-cf="done">Round done</button></div></div>`;
  cfDraw(); clearInterval(cfTick); cfTick = setInterval(() => { const t = document.querySelector('#cf-sess [data-timer]'); if (t && S.active) t.textContent = fmtClock(elapsed(S.active)); }, 1000);
}
// the project's section, row count and timer, so you can keep counting without leaving the chart
function cfSess() {
  const box = $('#cf-sess'); if (!box || !CF) return; const p = CF.p, a = S.active && S.active.pid === p.id ? S.active : null, other = S.active && !a;
  const st = stats(p), sid = selectedSection(p), per = st.per.find(x => x.s.id === sid);
  box.innerHTML = `<div class="cf-sec"><select id="cf-secsel" aria-label="Section">${p.sections.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
    <span class="meta">${per ? 'Row ' + (per.rows + (a ? plainTaps(a) : 0) + 1) + (per.s.target ? ' of ' + per.s.target : '') : ''}${a ? ' · <span data-timer>' + fmtClock(elapsed(a)) + '</span>' : ''}</span></div>
    <div class="cf-sbtn">${a ? `<button class="btn sm" data-cf="s-pause">${a.resumedAt ? 'Pause' : 'Resume'}</button><button class="btn sm" data-cf="s-finish">Finish</button>` : `<button class="btn sm" data-cf="s-timer" ${other ? 'disabled' : ''}>Start timer</button>`}</div>`;
}
function cfDraw() {
  if (!CF || CF.stage !== 'follow') return; const c = CF.cf, main = $('#cf-main'), cv = $('#cf-view'); if (!main || !cv) return;
  cfSync(); const rw = cfRW(c.r); c.c = clamp(c.c, 1, rw + 1);
  const chk = CF.chk, r = c.r, k = Math.min(c.c, rw), dir = cfDir(c, r), cols = Math.min(c.w, CF_ZOOMS[cfZoomIx(c)]);
  const gl = 30, gt = 18, wcss = main.clientWidth, cs = (wcss - gl) / cols, rows = Math.min(c.h, clamp(Math.floor((main.clientHeight - gt) / cs), 5, 20));
  const g = CF.chart ? null : cfGrid(), sx = g && (g.x1 - g.x0) / g.w, sy = g && (g.y1 - g.y0) / g.h, i = chk ? chk.idx % c.w : cfCol(c, r, k), jc = chk ? Math.floor(chk.idx / c.w) : c.h - r;
  const behind = Math.floor(cols * .3);
  let iL = chk ? i - Math.floor(cols / 2) : dir < 0 ? i + behind - cols + 1 : i - behind; iL = clamp(iL, 0, c.w - cols);
  let jT = chk ? jc - Math.floor(rows / 2) : jc - (rows - 1 - CF_BELOW); jT = clamp(jT, 0, c.h - rows); // future rounds sit above the current one
  const hcss = Math.round(gt + rows * cs), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = wcss + 'px'; cv.style.height = hcss + 'px'; cv.width = wcss * dpr; cv.height = hcss * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, wcss, hcss); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (CF.chart) cfPaintChart(x, { gl, gt, cs, cols, rows, iL, jT }); else x.drawImage(CF.cv, g.x0 + iL * sx, g.y0 + jT * sy, cols * sx, rows * sy, gl, gt, cols * cs, rows * cs);
  const cy = gt + (jc - jT) * cs;
  if (chk) cfCheckOverlay(x, { gl, gt, cs, cols, rows, iL, jT, i, jc });
  else {
  // veil the other rounds, and the stitches you've already worked in this one
  x.fillStyle = 'rgba(248,244,236,.62)';
  for (let jj = 0; jj < rows; jj++) if (jT + jj !== jc) x.fillRect(gl, gt + jj * cs, cols * cs, cs);
  x.fillStyle = 'rgba(248,244,236,.7)';
  for (let kk = 1; kk < k; kk++) { const col = cfCol(c, r, kk) - iL; if (col >= 0 && col < cols) x.fillRect(gl + col * cs, cy, cs, cs); }
  if (CF.chart && CF.chart.rep) { // the repeat's edges, all the way up the chart
    const R = CF.chart.rep, xa = gl + (c.w - R.b - iL) * cs, xb = gl + (c.w - R.a + 1 - iL) * cs; x.save(); x.strokeStyle = '#ed6c34'; x.lineWidth = 2; x.setLineDash([5, 4]); x.beginPath();
    for (const X of [xa, xb]) if (X >= gl - 1 && X <= gl + cols * cs + 1) { x.moveTo(X, gt); x.lineTo(X, gt + rows * cs); } x.stroke(); x.restore();
  }
  // frame the current round and the stitch you're on
  x.strokeStyle = '#ed6c34'; x.lineWidth = 2; x.strokeRect(gl + 1, cy + 1, cols * cs - 2, cs - 2);
  const cx = gl + (i - iL) * cs; if (c.c <= rw) { x.lineWidth = 3.5; x.strokeStyle = '#222433'; x.strokeRect(cx + 1, cy + 1, cs - 2, cs - 2); x.lineWidth = 2; x.strokeStyle = '#fff'; x.strokeRect(cx + 3, cy + 3, cs - 6, cs - 6); }
  }
  if (CF.chart) chPaintMarks(x, CF.chart, { x0: gl, y0: gt, cs, iL, jT, cols, rows });
  // numbers: rounds down the side, stitches (counted in the direction you knit) along the top
  x.fillStyle = '#52584c'; x.font = `500 ${Math.min(13, cs * .7)}px Instrument Sans, system-ui, sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'right';
  for (let jj = 0; jj < rows; jj++) { const rr = c.h - (jT + jj), hr = chk ? c.h - jc : r; x.font = `${rr === hr ? '700' : '500'} ${Math.min(13, cs * .7)}px Instrument Sans, system-ui, sans-serif`; x.fillStyle = rr === hr ? '#ed6c34' : '#52584c'; x.fillText(rr, gl - 5, gt + (jj + .5) * cs); }
  x.textAlign = 'center'; x.fillStyle = '#52584c'; x.font = `500 11px Instrument Sans, system-ui, sans-serif`;
  for (let cc = 0; cc < cols; cc++) { const kk = CF.shaped ? cfRow(r).indexOf(iL + cc) + 1 : dir < 0 ? c.w - (iL + cc) : iL + cc + 1; if (kk > 0 && (kk % 5 === 0 || kk === 1)) x.fillText(kk, gl + (cc + .5) * cs, gt / 2 + 1); }
  CF.view = { gl, gt, cs, cols, rows, iL, jT };
  if (chk) { cfMini(); cfCheckReadout(); } else { cfMini(); cfReadout(); cfSess(); }
}
// a native chart is painted from its own data: colour for every square, plus its stitch symbol
function cfPaintChart(x, q) {
  const ch = CF.chart;
  for (let jj = 0; jj < q.rows; jj++) for (let cc = 0; cc < q.cols; cc++) {
    const r = ch.h - 1 - (q.jT + jj), c = q.iL + cc, X = q.gl + cc * q.cs, Y = q.gt + jj * q.cs, col = ch.colors[ch.col[r][c]] || '#fff';
    x.fillStyle = col; x.fillRect(X, Y, q.cs, q.cs); drawSym(x, ch.sym[r][c], X, Y, q.cs, lum(col) < 140 ? '#ffffff' : '#222433');
  }
  const o = CF.ov && CF.ovCv && CF.ovCv.cv; // the original page, laid over the squares
  if (o && CF.src && CF.src.cells) { // a chart put together from pieces: each square shows the bit of the page it came from
    x.save(); x.beginPath(); x.rect(q.gl, q.gt, q.cols * q.cs, q.rows * q.cs); x.clip(); x.globalAlpha = CF.ov === 2 ? 1 : .5;
    for (let jj = 0; jj < q.rows; jj++) for (let cc = 0; cc < q.cols; cc++) chOvCell(x, o, CF.src, ch.w, q.jT + jj, q.iL + cc, q.gl + cc * q.cs, q.gt + jj * q.cs, q.cs);
    x.restore();
  } else if (o) {
    const sc = CF.ovCv.c, W = o.width, H = o.height, gx0 = sc.fx0 * W, gy0 = sc.fy0 * H, sx = (sc.fx1 - sc.fx0) * W / sc.w, sy = (sc.fy1 - sc.fy0) * H / sc.h;
    x.save(); x.beginPath(); x.rect(q.gl, q.gt, q.cols * q.cs, q.rows * q.cs); x.clip(); x.globalAlpha = CF.ov === 2 ? 1 : .5;
    x.drawImage(o, gx0 + q.iL * sx, gy0 + q.jT * sy, q.cols * sx, q.rows * sy, q.gl, q.gt, q.cols * q.cs, q.rows * q.cs); x.restore();
  }
  x.strokeStyle = 'rgba(80,70,50,.28)'; x.lineWidth = 1; x.beginPath();
  for (let cc = 0; cc <= q.cols; cc++) { x.moveTo(q.gl + cc * q.cs + .5, q.gt); x.lineTo(q.gl + cc * q.cs + .5, q.gt + q.rows * q.cs); }
  for (let jj = 0; jj <= q.rows; jj++) { x.moveTo(q.gl, q.gt + jj * q.cs + .5); x.lineTo(q.gl + q.cols * q.cs, q.gt + jj * q.cs + .5); }
  x.stroke();
}
function cfThumb() { // one pixel per square, so the whole chart fits in the little map
  if (CF.thumb) return CF.thumb; const ch = CF.chart, cv = document.createElement('canvas'); cv.width = ch.w; cv.height = ch.h; const x = cv.getContext('2d');
  for (let r = 0; r < ch.h; r++) for (let c = 0; c < ch.w; c++) { x.fillStyle = ch.sym[r][c] === 'ns' ? '#e4dfd2' : ch.colors[ch.col[r][c]] || '#fff'; x.fillRect(c, ch.h - 1 - r, 1, 1); }
  return CF.thumb = cv;
}
function cfMini() {
  const m = $('#cf-mini'); if (!m) return; const c = CF.cf, g = CF.chart ? { x0: 0, y0: 0, x1: c.w, y1: c.h } : cfGrid(), dpr = Math.min(2, window.devicePixelRatio || 1), mw = 54, mh = Math.round(mw * (g.y1 - g.y0) / (g.x1 - g.x0));
  m.style.width = mw + 'px'; m.style.height = mh + 'px'; m.width = mw * dpr; m.height = mh * dpr;
  const x = m.getContext('2d');
  if (CF.chart) { x.imageSmoothingEnabled = false; x.drawImage(cfThumb(), 0, 0, m.width, m.height); } else x.drawImage(CF.cv, g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0, 0, 0, m.width, m.height);
  const v = CF.view, k = m.width / c.w, kh = m.height / c.h;
  if (!CF.chk) { x.fillStyle = 'rgba(248,244,236,.55)'; x.fillRect(0, 0, m.width, (c.h - c.r) * kh); } // rounds still to come
  x.strokeStyle = '#ed6c34'; x.lineWidth = 2 * dpr; x.strokeRect(v.iL * k, v.jT * kh, v.cols * k, v.rows * kh);
}
function cfChartChip(q, ix) {
  const ci = q.kind >> 5, sy = SYMS[q.kind & 31], col = CF.chart.colors[ci] || '#fff', dark = lum(col) < 140, yn = chYarnName(CF.p, CF.chart, ci);
  const plainMulti = CF.chart.col.some(row => row.some(v => v)), what = sy && (sy.id !== 'k' || !plainMulti) ? (CF.chart.round || CF.cf.r % 2 === 0 ? sy.rs : sy.ws) + (sy.span > 1 ? ' ×' + +(q.n / sy.span).toFixed(1) : '') : ''; // a stitch other than a plain knit is named; the colour only if the chart uses more than one
  const multi = plainMulti;
  return `<button class="cf-run ${ix === 0 ? 'now' : ''}" style="background:${col};color:${dark ? '#fff' : '#222433'};border-color:${dark ? col : '#222433'}" data-cf="run" data-ix="${ix}"><b>${q.n}</b><span>${[what, !multi && what ? '' : yn ? esc(yn) : 'Color ' + LETTERS[ci]].filter(Boolean).join(' · ')}</span></button>`;
}
function cfReadout() {
  const c = CF.cf, nm = cfNames(c), r = c.r, rw = cfRW(r), times = c.times || 1, pass = Math.min(c.rp || 1, times), done = c.c > rw, fin = r >= c.h && done, left = done ? [] : cfRuns(r, c.c);
  $('#cf-pos').innerHTML = `<b>Round ${r}</b> <span>of ${c.h}</span>${times > 1 ? `<span class="dot">·</span><span>pass ${pass} of ${times}</span>` : ''}<span class="dot">·</span><b>${done ? 'Round complete' : 'Stitch ' + c.c}</b>${done ? '' : `<span> of ${rw}</span>`}${!done && CF.chart && CF.chart.rep && cfRepAt(r, c.c) ? `<span class="dot">·</span><span>repeat ${cfRepAt(r, c.c).n}${cfRepFixed() ? ' of ' + cfRepAt(r, c.c).of : ''}</span>` : ''}`;
  const runs = $('#cf-runs');
  runs.innerHTML = done ? `<div class="cf-hint">${fin ? 'That was the last round of the chart.' : (times > 1 && pass < times ? `Pass ${pass} of ${times} worked. Tap Round done to start pass ${pass + 1} of this round.` : 'Every stitch in this round is worked. Tap Round done.')}</div>` :
    (CF.chart && CF.chart.rep && cfAtRepeatEnd(r, c.c) ? `<div class="cf-rep"><span><b>End of the repeat</b>Work it again, or carry on?</span><button class="btn dark" data-cf="repeat">↻ Repeat</button><button class="btn" data-cf="cont">Continue →</button></div>` : '') +
    `<div class="cf-runlist" dir="${cfDir(c, r) < 0 ? 'rtl' : 'ltr'}">${left.slice(0, 9).map((q, ix) => CF.chart ? cfChartChip(q, ix) : `<button class="cf-run ${q.kind} ${ix === 0 ? 'now' : ''}" data-cf="run" data-ix="${ix}"><b>${q.n}</b><span>${esc(nm[q.kind])}</span></button>`).join('')}${left.length > 9 ? `<span class="cf-more">+${left.length - 9} more</span>` : ''}</div>
    <div class="cf-hint">${(w => left.length - 1 ? `${left.length - 1} ${w} change${left.length === 2 ? '' : 's'} left in this round` : `No more ${w} changes in this round`)(CF.chart && !CF.chart.col.some(row => row.some(v => v)) ? 'stitch' : 'colour')} · tap a block when you've worked it · read right to left</div>`;
  const zi = $('#cf-zin'), zo = $('#cf-zout'); if (zi) { zi.disabled = cfZoomIx(c) >= CF_ZOOMS.length - 1; zo.disabled = cfZoomIx(c) <= 0; }
  const b = $('#cf-done'); if (b) { b.classList.toggle('pulse', done); b.textContent = fin ? 'Finish chart' : 'Round done'; }
}
// The chart round and the section's row are one counter: round = rows done in the selected section + 1 (+ a per-section offset, for a section that starts partway down the chart).
const cfSid = () => selectedSection(CF.p);
const cfTaps = () => (S.active && S.active.pid === CF.p.id && S.active.sid === cfSid() ? plainTaps(S.active) : 0);
const cfDoneRows = () => rowsDone(CF.p, cfSid()) + cfTaps();
const cfOff = () => ((CF.cf.off || {})[cfSid()] || 0);
function cfSync() {
  const c = CF.cf, want = cfDoneRows() + 1 + cfOff(), fin = want > c.h, r = clamp(want, 1, c.h);
  if (r !== c.r || fin !== !!c.fin) { c.rn = 1; c.rp = c.rpset || 1; c.rpset = null; c.r = r; c.c = fin ? cfRW(r) + 1 : (c.pend || 1); c.fin = fin; }
  c.pend = null;
}
const cfAdvanceTo = k => { CF.cf.c = clamp(k, 1, cfRW(CF.cf.r) + 1); save(); cfDraw(); };
function cfDone() {
  const c = CF.cf, p = CF.p; if (c.fin) return;
  // every finished round is a finished row of the section: timed when a timer is running, otherwise an untimed row so the count still moves
  c.hist = c.hist || []; if (c.hist.length > 40) c.hist.shift();
  if (S.active && S.active.pid === p.id) { if (!S.active.resumedAt) S.active.resumedAt = Date.now(); tapRow(S.active); c.hist.push('tap'); }
  else { const lg = { id: uid(), sid: cfSid(), start: Date.now(), sec: 0, rows: 1, src: 'set' }; p.logs.push(lg); bumpStatus(p); c.hist.push(lg.id); }
  if (navigator.vibrate) navigator.vibrate(12); save(); cfPv(); cfDraw();
}
// Round done: a round worked several times counts a row each time but stays on the same round until the last pass
function cfRoundDone() {
  const c = CF.cf, times = c.times || 1; if (c.fin) return;
  cfDone();
  if (times > 1 && (c.rp || 1) < times) { c.rp = (c.rp || 1) + 1; c.off = c.off || {}; c.off[cfSid()] = cfOff() - 1; c.pend = 1; c.rn = 1; save(); cfPv(); cfDraw(); }
}
function cfBack() {
  const c = CF.cf, p = CF.p;
  if (c.c > 1 && !c.fin) { c.c = 1; c.rn = 1; CF.rcache = {}; CF.rseg = {}; save(); return cfDraw(); }      // restart this round
  if (cfDoneRows() < 1) return;
  const h = (c.hist || []).pop();
  if (h === 'tap') { if (cfTaps()) untapRow(S.active); else setRowsDone(p, cfSid(), rowsDone(p, cfSid()) - 1); }
  else if (h && p.logs.some(l => l.id === h)) p.logs = p.logs.filter(l => l.id !== h);
  else if (cfTaps()) untapRow(S.active); else setRowsDone(p, cfSid(), rowsDone(p, cfSid()) - 1);
  if ((c.rp || 1) > 1) { c.rp--; c.off = c.off || {}; c.off[cfSid()] = cfOff() + 1; } else if ((c.times || 1) > 1) c.rpset = c.times;
  c.pend = 9999; save(); cfPv(); cfDraw();
}
function cfMenu() {
  const c = CF.cf, nm = cfNames(c);
  openDialog(`<h2>Chart settings</h2>
    <div class="field"><span>Go to round (sets the section's row to match)</span><input id="cf-gr" type="number" min="1" max="${c.h}" value="${c.r}"></div>
    <div class="field"><span>This section starts at chart round</span><input id="cf-go" type="number" min="1" max="${c.h}" value="${cfOff() + 1}"></div>
    ${CF.chart ? `<button class="btn" style="width:100%;margin:2px 0 8px" data-cf="reppick">${CF.chart.rep ? 'Redraw the repeat on the chart…' : 'Draw the repeat on the chart…'}</button><div class="label" style="margin:2px 0 6px">Part of the chart repeats? Count stitches from the right edge, as on the printed chart. Give the number of times (the “×13” on the chart) and every round is laid out in full; leave it blank to choose to repeat or continue each time you reach the end. Leave the stitches blank if nothing repeats.</div>
      <div class="cf-fields3"><label class="field"><span>Repeat from stitch</span><input id="cf-ra" type="number" min="1" max="${c.w}" value="${CF.chart.rep ? CF.chart.rep.a : ''}"></label><label class="field"><span>to stitch</span><input id="cf-rb" type="number" min="1" max="${c.w}" value="${CF.chart.rep ? CF.chart.rep.b : ''}"></label><label class="field"><span>times</span><input id="cf-rn" type="number" min="2" max="99" placeholder="ask" value="${CF.chart.rep && CF.chart.rep.n ? CF.chart.rep.n : ''}"></label></div>` : ''}
    ${CF.chart ? `<label class="field"><span>Work each round this many times before the next (e.g. raglan increases)</span><input id="cf-times" type="number" min="1" max="99" value="${c.times || 1}"></label>` : ''}
    ${CF.chart ? '' : `<label style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><input type="checkbox" id="cf-gflat" ${c.flat ? 'checked' : ''}> Knit back and forth (even rows read left to right)</label>
    <div class="cf-fields3"><label class="field"><span>Dark squares</span><input id="cf-gd" value="${esc(nm.d)}"></label><label class="field"><span>Light squares</span><input id="cf-gl" value="${esc(nm.l)}"></label><label class="field"><span>Light with a mark</span><input id="cf-gm" value="${esc(nm.m)}"></label></div>`}
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-cf="menusave">Save</button></div>
    ${CF.chart ? '' : `${cfChartOf() ? `<button class="btn sm" style="margin-top:12px;width:100%" data-cf="openchart">Open the app chart</button>` : ''}
    <button class="btn sm" style="margin-top:${cfChartOf() ? 8 : 12}px;width:100%" data-cf="convert">${cfChartOf() ? 'Update the app chart from these squares…' : 'Convert this chart to an app chart…'}</button>
    <button class="btn sm" style="margin-top:8px;width:100%" data-cf="redo">Find the grid again</button>
    <button class="btn sm" style="margin-top:8px;width:100%" data-cf="symmenu">Chart has increases, decreases or symbols? Read it that way…</button>`}`);
}

// ---------- checking how the squares were read ----------
// Every square gets a small dot for what the app read (red dark, blue light, green light-with-mark); a yellow outline means it wasn't sure.
// Step through the unsure ones, least sure first, and fix or confirm each. Corrections are saved with the page (cf.fix).
const CF_DOT = ['#2b6fe0', '#e0342b', '#1aa14a'];
const cfKinds = () => { const n = cfNames(CF.cf); return [n.l, n.d, n.m]; };
const cfFixed = idx => CF.cf.fix && CF.cf.fix[idx] !== undefined;
const cfUnsure = idx => CF.conf[idx] < CF_DOUBT && !cfFixed(idx);
function cfCheckList() { const l = []; for (let i = 0; i < CF.conf.length; i++) if (CF.conf[i] < CF_DOUBT && !cfFixed(i)) l.push(i); return l.sort((a, b) => CF.conf[a] - CF.conf[b] || a - b); }
function cfCheckOpen() {
  const list = cfCheckList(), c = CF.cf, cur = (c.h - c.r) * c.w + cfCol(c, c.r, Math.min(c.c, c.w));
  CF.chk = { idx: list.length ? list[0] : cur, list, pos: 0 }; if (!(c.zoom >= 3)) CF.zoomWas = c.zoom, c.zoom = 3;
  cfCheckView(document.getElementById('cf'));
}
function cfCheckView(el) {
  const k = cfKinds();
  el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="chkdone">‹ Chart</button><div class="cf-pos" id="cf-pos"></div><span style="width:44px"></span></div>
    <div class="cf-main" id="cf-main"><canvas id="cf-view"></canvas></div>
    <div class="cf-runrow"><div class="cf-runs" id="cf-runs"></div><canvas id="cf-mini" class="cf-mini" aria-label="Where you are in the whole chart"></canvas></div>
    <div class="cf-ctl"><div class="cf-step3">${[1, 0, 2].map(v => `<button class="btn cf-val" data-cf="chkset" data-v="${v}" id="cf-v${v}"><i style="background:${CF_DOT[v]}"></i>${esc(k[v])}</button>`).join('')}<button class="btn" id="cf-zout" data-cf="zout" aria-label="Zoom out">−</button><button class="btn" id="cf-zin" data-cf="zin" aria-label="Zoom in">+</button></div>
      <div class="cf-go3"><button class="btn" data-cf="chkprev">‹ Prev</button><button class="btn dark" data-cf="chkok">✓ Looks right</button><button class="btn" data-cf="chknext">Next ›</button></div></div>`;
  cfDraw();
}
function cfCheckOverlay(x, q) {
  const c = CF.cf;
  for (let jj = 0; jj < q.rows; jj++) for (let cc = 0; cc < q.cols; cc++) {
    const idx = (q.jT + jj) * c.w + q.iL + cc, X = q.gl + cc * q.cs, Y = q.gt + jj * q.cs;
    x.beginPath(); x.arc(X + q.cs / 2, Y + q.cs / 2, Math.max(2.5, q.cs * .17), 0, 7); x.fillStyle = CF_DOT[CF.cls[idx]]; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#fff'; x.stroke();
    if (cfUnsure(idx)) { x.lineWidth = 2; x.strokeStyle = '#f5bb49'; x.strokeRect(X + 1.5, Y + 1.5, q.cs - 3, q.cs - 3); }
    else if (cfFixed(idx) && CF.cf.fix[idx] !== CF.orig[idx]) { x.lineWidth = 2; x.strokeStyle = '#1e4641'; x.strokeRect(X + 1.5, Y + 1.5, q.cs - 3, q.cs - 3); }
  }
  const sx = q.gl + (q.i - q.iL) * q.cs, sy = q.gt + (q.jc - q.jT) * q.cs;
  x.lineWidth = 3.5; x.strokeStyle = '#222433'; x.strokeRect(sx + 1, sy + 1, q.cs - 2, q.cs - 2); x.lineWidth = 2; x.strokeStyle = '#fff'; x.strokeRect(sx + 3, sy + 3, q.cs - 6, q.cs - 6);
}
function cfCheckReadout() {
  const c = CF.cf, ck = CF.chk, idx = ck.idx, j = Math.floor(idx / c.w), i = idx % c.w, v = CF.cls[idx], k = cfKinds(), left = cfCheckList().length;
  const changed = Object.keys(c.fix || {}).filter(q => c.fix[q] !== CF.orig[q]).length;
  $('#cf-pos').innerHTML = `<b>Check squares</b><br><span>${left ? left + ' unsure left' : 'Nothing unsure left'}${changed ? ' · ' + changed + ' fixed' : ''}</span>`;
  const doneBtn = $('[data-cf=chkdone]'); if (doneBtn) doneBtn.textContent = left ? '‹ Chart' : '✓ Done';
  if (!left) { // nothing unsure left: say so, and give the next steps in one place
    const ch = cfChartOf();
    $('#cf-runs').innerHTML = `<div class="cf-chkhead"><b>All squares checked ✓</b><span>${changed ? changed + ' corrected' : 'No corrections needed'} · tap any square if you still want to change one.</span></div>
      <div class="cf-fin"><button class="btn dark" data-cf="convert">${ch ? 'Update the app chart' : 'Make the app chart'}</button>${ch ? '<button class="btn" data-cf="openchart">Open it</button>' : ''}</div>`;
  } else
  $('#cf-runs').innerHTML = `<div class="cf-chkhead"><b>Round ${c.h - j} · stitch ${c.w - i}</b><span>read as <i class="cf-dot" style="background:${CF_DOT[v]}"></i><b>${esc(k[v])}</b>${cfUnsure(idx) ? ' · <em>unsure</em>' : cfFixed(idx) ? ' · checked' : ''}</span></div>
    ${left > 1 ? `<button class="linkbtn" data-cf="chkall">Accept the other ${left - 1} as read</button>` : ''}
    <div class="cf-hint">Dots show what was read: ${[1, 0, 2].map(q => `<i class="cf-dot" style="background:${CF_DOT[q]}"></i>${esc(k[q])}`).join(' ')}. A yellow outline means unsure. Tap any square to look at it.</div>`;
  [0, 1, 2].forEach(q => { const b = $('#cf-v' + q); if (b) b.classList.toggle('on', v === q); });
  const zi = $('#cf-zin'), zo = $('#cf-zout'); if (zi) { zi.disabled = cfZoomIx(c) >= CF_ZOOMS.length - 1; zo.disabled = cfZoomIx(c) <= 0; }
}
function cfCheckStep(dir, from) {
  const ck = CF.chk, n = ck.list.length; if (!n) return;
  let p = from === undefined ? ck.pos : from;
  for (let s = 0; s < n; s++) { p = (p + dir + n) % n; if (!cfFixed(ck.list[p])) { ck.pos = p; ck.idx = ck.list[p]; return; } }
}
function cfCheckSet(v) {
  const c = CF.cf, idx = CF.chk.idx; c.fix = c.fix || {}; c.fix[idx] = v; CF.cls[idx] = v; save();
  const at = CF.chk.list.indexOf(idx); if (at >= 0) CF.chk.pos = at; cfCheckStep(1); cfDraw();
}
function cfCheckClose() {
  CF.chk = null; if (CF.zoomWas !== undefined) { CF.cf.zoom = CF.zoomWas; CF.zoomWas = undefined; } save();
  cfFollowView(document.getElementById('cf'));
}

// ---------- stage 2: turn the read squares into a native chart you can edit and follow ----------
const cfChartOf = () => (CF.p.charts || []).find(x => x.id === CF.cf.chartId) || null;
function cfOpenChart() { const ch = cfChartOf(); if (!ch) return; const pid = CF.p.id; followClose(); location.hash = '#/chart/' + pid + '/' + ch.id; }
function cfConvertDialog() {
  const old = cfChartOf();
  const c = CF.cf, nm = cfNames(c), pal = old ? old.colors.map((col, i) => ({ col, name: chYarnName(CF.p, old, i) })) : (chPalette(CF.p).length ? chPalette(CF.p).map(y => ({ col: y.color, name: (y.name || '').trim() })) : DEFAULT_COLORS.map(col => ({ col, name: '' })));
  const lums = pal.map(q => lum(q.col)), dk = lums.indexOf(Math.min(...lums)), lt = lums.indexOf(Math.max(...lums)), sw = i => `<span class="cf-sw" style="background:${pal[i].col}"></span>`;
  const sel = (id, def) => `<select id="${id}">${pal.map((q, i) => `<option value="${i}" ${i === def ? 'selected' : ''}>${LETTERS[i]}${q.name ? ' · ' + esc(q.name) : ''}</option>`).join('')}</select>`;
  const n = [0, 0, 0]; CF.cls.forEach(v => n[v]++);
  closeDialog(); openDialog(`<h2>${old ? 'Update your app chart' : 'Convert to an app chart'}</h2>${old ? `<div class="cf-warn">You already made “${esc(old.name)}” from this page. Updating rebuilds its colours from the squares as they are now, so any changes you made in the chart editor are replaced. Your progress in it is kept. <button class="linkbtn" data-cf="openchart">Open it instead</button></div>` : ''}
    <div class="label" style="margin-bottom:12px">Makes a ${c.w} × ${c.h} chart from the squares I read (${n[1]} ${esc(nm.d.toLowerCase())}, ${n[0]} ${esc(nm.l.toLowerCase())}, ${n[2]} ${esc(nm.m.toLowerCase())}). Open it afterwards to correct any square I misread, then follow it like any chart. Your pattern page isn't changed.</div>
    <label class="field"><span>Chart name</span><input id="cv-name" value="${esc(old ? old.name : CF.pat.name + ' · p. ' + CF.page)}"></label>
    <div class="cf-fields3"><label class="field"><span>${esc(nm.d)}</span>${sel('cv-d', dk)}</label><label class="field"><span>${esc(nm.l)}</span>${sel('cv-l', lt)}</label><label class="field"><span>${esc(nm.m)}</span>${sel('cv-m', lt)}</label></div>
    <div class="label" style="margin:-4px 0 12px">${pal.slice(0, 8).map((q, i) => sw(i) + ' ' + LETTERS[i]).join(' &nbsp; ')} · ${chPalette(CF.p).length || old ? 'these are your project\'s yarn colours; ' : ''}you can recolor any of them in the chart.</div>
    <label style="display:flex;gap:8px;align-items:center;margin:0 0 14px"><input type="checkbox" id="cv-merge"> Treat “${esc(nm.m)}” squares as plain ${esc(nm.l.toLowerCase())}</label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-cf="convertgo">${old ? 'Update chart' : 'Create chart'}</button></div>`);
}
function cfConvert() {
  const c = CF.cf, p = CF.p, d = +$('#cv-d').value, l = +$('#cv-l').value, m = +$('#cv-m').value, merge = $('#cv-merge').checked;
  const old = cfChartOf(), ch = old && old.w === c.w && old.h === c.h ? old : newChart('', c.w, c.h, !c.flat, chPalette(p)); ch.name = $('#cv-name').value.trim() || 'Chart'; ch.round = !c.flat;
  for (let r = 0; r < c.h; r++) for (let i = 0; i < c.w; i++) {
    const v = CF.cls[(c.h - 1 - r) * c.w + i]; ch.col[r][i] = v === 1 ? d : v === 2 && !merge ? m : l; // chart row 1 is the bottom row of the page
  }
  if (ch !== old) { if (old) p.charts = p.charts.filter(x => x !== old); p.charts = p.charts || []; p.charts.push(ch); }
  c.chartId = ch.id; ch.src = { pat: CF.pat.id, page: CF.page }; save(); closeDialog(); followClose(); location.hash = '#/chart/' + p.id + '/' + ch.id;
}

// ---------- events ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cf]'); if (b && CF) {
    const k = b.dataset.cf, c = CF.cf;
    if (k === 'close') return followClose();
    if (k === 'start') return cfStart();
    if (k === 'done') return cfRoundDone();
    if (k === 'back') return cfBack();
    if (k === 'menu') return cfMenu();
    if (k === 'check') return cfCheckOpen();
    if (k === 'chkdone') return cfCheckClose();
    if (k === 'chkset') return cfCheckSet(+b.dataset.v);
    if (k === 'chkall') { const l = cfCheckList(); if (!confirm(`Accept all ${l.length} unsure squares as the app read them?`)) return; c.fix = c.fix || {}; l.forEach(q => { c.fix[q] = CF.cls[q]; }); save(); return cfDraw(); }
    if (k === 'chkok') return cfCheckSet(CF.cls[CF.chk.idx]);
    if (k === 'chknext') { cfCheckStep(1); return cfDraw(); }
    if (k === 'chkprev') { cfCheckStep(-1); return cfDraw(); }
    if (k === 's-timer') { startSession(CF.p.id, cfSid()); cfPv(); return cfDraw(); }
    if (k === 's-pause') { const a = S.active; if (a) { if (a.resumedAt) { a.acc = elapsed(a); a.resumedAt = null; } else a.resumedAt = Date.now(); save(); } cfPv(); return cfSess(); }
    if (k === 's-finish') return finishDialog();
    if (k === 'zin' || k === 'zout') { c.zoom = clamp(cfZoomIx(c) + (k === 'zin' ? 1 : -1), 0, CF_ZOOMS.length - 1); save(); return cfDraw(); }
    if (/^s[-+]\d$/.test(k)) return cfAdvanceTo(c.c + (k[1] === '-' ? -1 : 1) * +k.slice(2));
    if (k === 'run') { const runs = cfRuns(c.r, c.c), ix = +b.dataset.ix; let n = 0; for (let q = 0; q <= ix; q++) n += runs[q].n; return cfAdvanceTo(c.c + n); }
    if (k === 'menusave') {
      const o = clamp(parseInt($('#cf-go').value) || 1, 1, c.h) - 1; c.off = c.off || {}; c.off[cfSid()] = o;
      const g = clamp(parseInt($('#cf-gr').value) || c.r, 1, c.h);
      if (g !== c.r) { // move the section's row to match the round you asked for
        const sid = cfSid(), p = CF.p, need = g - 1 - o, target = Math.max(0, need - cfTaps()), delta = target - rowsDone(p, sid);
        if (delta && !confirm(`Go to round ${g}? That ${delta > 0 ? 'adds ' + delta : 'removes ' + -delta} untimed row${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'to' : 'from'} this section so the row count matches.`)) return;
        if (delta) { setRowsDone(p, sid, target); bumpStatus(p); } c.pend = 1; cfPv();
      }
      if (CF.chart) {
        c.times = clamp(parseInt($('#cf-times').value) || 1, 1, 99);
        const a = parseInt($('#cf-ra').value), b = parseInt($('#cf-rb').value), old = JSON.stringify(CF.chart.rep || null);
        const n = parseInt($('#cf-rn').value); if (a >= 1 && b >= a && b <= c.w) CF.chart.rep = n >= 2 ? { a, b, n: Math.min(99, n) } : { a, b }; else delete CF.chart.rep;
        if (JSON.stringify(CF.chart.rep || null) !== old) { CF.shaped = !!CF.chart.rep || CF.chart.sym.some(row => row.includes('ns')); CF.rcache = {}; CF.rseg = {}; c.c = 1; c.rn = 1; }
      }
      if (!CF.chart) { c.flat = $('#cf-gflat').checked; c.names = { d: $('#cf-gd').value.trim() || 'Dark', l: $('#cf-gl').value.trim() || 'Light', m: $('#cf-gm').value.trim() || 'Light +' }; }
      save(); closeDialog(); return cfDraw();
    }
    if (k === 'reppick') return repPicker(CF.chart, r => {
      if (r !== undefined) { const n = CF.chart.rep && CF.chart.rep.n; if (r) CF.chart.rep = n ? { ...r, n } : r; else delete CF.chart.rep; CF.shaped = !!CF.chart.rep || CF.chart.sym.some(row => row.includes('ns')); CF.rcache = {}; CF.rseg = {}; c.c = 1; c.rn = 1; save(); cfDraw(); }
      cfMenu();
    });
    if (k === 'repeat') { const s = cfSeg(c.r); c.rn = (c.rn || 1) + 1; c.c = s.s + s.len * (c.rn - 1) + 1; save(); return cfDraw(); }
    if (k === 'cont') { c.c = Math.min(c.c + 1, cfRW(c.r) + 1); save(); return cfDraw(); }
    if (k === 'convert') return cfConvertDialog();
    if (k === 'viewpat') return cfViewPattern();
    if (k === 'viewchart') return cfViewChart();
    if (k === 'overlay') {
      CF.ov = ((CF.ov || 0) + 1) % 3; CF.cf.ov = CF.ov; const b = $('#cf-ovb'); if (b) { b.textContent = cfOvLabel(); b.classList.toggle('dark', !!CF.ov); }
      if (CF.ov && !CF.ovCv) { if (b) b.textContent = 'Loading…'; return cfOvLoad().then(() => { if (CF && CF.chart) { if (b) b.textContent = cfOvLabel(); cfDraw(); } }); }
      return cfDraw();
    }
    if (k === 'openchart') { closeDialog(); return cfOpenChart(); }
    if (k === 'convertgo') return cfConvert();
    if (k === 'redo') { closeDialog(); delete CF.pat.cf[CF.page]; CF.cf = null; CF.stage = 'load'; cfBody(); cfRedetect(); return; }
  }
  const v = e.target.closest('#cf-view'); if (v && CF && CF.view && CF.chk) {
    const q = CF.view, r0 = v.getBoundingClientRect(), px = e.clientX - r0.left - q.gl, py = e.clientY - r0.top - q.gt; if (px < 0 || py < 0) return;
    const col = q.iL + Math.floor(px / q.cs), row = q.jT + Math.floor(py / q.cs), c = CF.cf; if (col >= c.w || row >= c.h) return;
    CF.chk.idx = row * c.w + col; const at = CF.chk.list.indexOf(CF.chk.idx); if (at >= 0) CF.chk.pos = at; return cfDraw();
  }
  if (v && CF && CF.view) { // tap a square: set your place (a different round jumps to it)
    const q = CF.view, r0 = v.getBoundingClientRect(), px = e.clientX - r0.left - q.gl, py = e.clientY - r0.top - q.gt; if (px < 0 || py < 0) return;
    const col = q.iL + Math.floor(px / q.cs), row = q.jT + Math.floor(py / q.cs), c = CF.cf, rr = c.h - row; if (col >= c.w || row >= c.h || col < 0) return;
    if (rr !== c.r) return; // other rounds are just for looking — jump rounds from ⚙ › Go to round
    if (CF.shaped) { const at = cfRow(rr).indexOf(col) + 1; if (!at) return; c.c = at; } else c.c = cfDir(c, rr) < 0 ? c.w - col : col + 1;
    save(); return cfDraw();
  }
});
async function cfRedetect() {
  try {
    CF.lum = CF.lum || cfLum(CF.cv); CF.det = cfDetect(CF.cv, CF.lum); CF.draft = null;
    const sy = typeof symFind === 'function' ? symFind(CF.cv, CF.lum) : [], shaped = sy.some(c => c.n < c.w * c.h * .97);
    if (sy.length && (!CF.det || sy.length > 1 || shaped)) { symStart(sy); return; } else CF.stage = CF.det ? 'setup' : 'none';
  } catch (e) { CF.stage = 'none'; } cfBody();
}
document.addEventListener('change', e => {
  if (e.target.id !== 'cf-secsel' || !CF) return;
  const p = CF.p, id = e.target.value; if (S.active && S.active.pid === p.id && S.active.sid !== id) { saveActive(); startSession(p.id, id); }
  sel[p.id] = id; cfPv(); cfDraw();
});
document.addEventListener('input', e => {
  if (!CF || CF.stage !== 'setup') return;
  if (e.target.id === 'cf-w' || e.target.id === 'cf-h') { CF.draft.w = parseInt($('#cf-w').value) || CF.draft.w; CF.draft.h = parseInt($('#cf-h').value) || CF.draft.h; cfPreview(); }
});
window.addEventListener('resize', () => { if (CF && CF.stage === 'follow') cfDraw(); });
