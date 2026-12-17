// ---------- following a colorwork chart ----------
// A printed chart page is a picture. This finds its stitch grid, then shows it magnified a few rounds at a time with your place marked,
// and reads the squares ahead of you as colour runs ("5 dark, 3 light…"). Settings live in pattern.cf[page]; the page picture is only held in memory.
// Charts are read from the bottom: round 1 is the bottom row, stitch 1 is the right-hand square (in the round, every round runs right to left).
let CF = null, CFC = null, cfTick = null; // CFC keeps the rendered page so coming back from the pattern is instant
const CF_BELOW = 2, CF_ZOOMS = [32, 22, 16, 11, 8]; // columns on screen, zoomed out → zoomed in
const cfZoomIx = c => clamp(c.zoom == null ? 2 : c.zoom, 0, CF_ZOOMS.length - 1);
const cfNames = c => Object.assign({ d: 'Dark', l: 'Light', m: 'Light +' }, c.names || {});

async function cfPageCanvas() {
  let cv;
  if (PV.doc) {
    const page = await PV.doc.getPage(PV.n), v1 = page.getViewport({ scale: 1 }); let sc = 3.3;
    while (v1.width * sc * v1.height * sc > 14e6 && sc > 1) sc -= .1;
    const vp = page.getViewport({ scale: sc }); cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
  } else {
    const im = PV.img; cv = document.createElement('canvas'); cv.width = im.naturalWidth || im.width; cv.height = im.naturalHeight || im.height;
    cv.getContext('2d').drawImage(im, 0, 0);
  }
  return cv;
}
function cfLum(cv) {
  const W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data, l = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < l.length; i++, j += 4) l[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8;
  return l;
}
// spacing and phase of the grid lines along one axis: lines that fall on the grid minus what sits halfway between them
function cfFit(a, lo, hi) {
  let best = null;
  for (let s = 5; s <= 26; s += .02) {
    const step = Math.max(.25, s / 36);
    for (let o = 0; o < s; o += step) {
      let on = 0, off = 0, n = 0;
      for (let p = lo + (((o - lo) % s) + s) % s; p < hi - 1; p += s) {
        const i = Math.round(p), m = Math.round(p + s / 2);
        on += Math.max(a[i - 1] || 0, a[i] || 0, a[i + 1] || 0); off += Math.max(a[m - 1] || 0, a[m] || 0, a[m + 1] || 0); n++;
      }
      if (n < 8) continue; const sc = on - off * 1.5;
      if (!best || sc > best.sc) best = { s, o, sc };
    }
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
  const sx = (g.x1 - g.x0) / g.w, sy = (g.y1 - g.y0) / g.h, out = new Uint8Array(g.w * g.h);
  const at = (x, y) => { let t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += lum[(Math.round(y) + dy) * W + Math.round(x) + dx] || 0; return t / 9; };
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const cx = g.x0 + i * sx, cy = g.y0 + j * sy;
    const v = [at(cx + .25 * sx, cy + .25 * sy), at(cx + .75 * sx, cy + .25 * sy), at(cx + .25 * sx, cy + .75 * sy), at(cx + .75 * sx, cy + .75 * sy)].sort((a, b) => a - b);
    const dark = (v[1] + v[2]) / 2 < 150;
    out[j * g.w + i] = dark ? 1 : at(cx + .5 * sx, cy + .5 * sy) < 125 ? 2 : 0;
  }
  return out;
}

// ---------- state helpers ----------
const cfFlatRev = c => !!c.flat;                                    // flat knitting reads even rounds left to right
const cfDir = (c, r) => (cfFlatRev(c) && r % 2 === 0 ? 1 : -1);      // -1: right to left
const cfCol = (c, r, k) => (cfDir(c, r) < 0 ? c.w - k : k - 1);      // grid column of the k-th stitch of round r
const cfCellAt = (r, k) => CF.cls[(CF.cf.h - r) * CF.cf.w + cfCol(CF.cf, r, k)];
function cfRuns(r, from) {
  const runs = []; for (let k = from; k <= CF.cf.w; k++) {
    const v = cfCellAt(r, k), kind = v === 1 ? 'd' : v === 2 ? 'm' : 'l', last = runs[runs.length - 1];
    if (last && last.kind === kind) last.n++; else runs.push({ kind, n: 1 });
  }
  return runs;
}
const cfGrid = () => { const c = CF.cf, W = CF.cv.width, H = CF.cv.height; return { x0: c.fx0 * W, y0: c.fy0 * H, x1: c.fx1 * W, y1: c.fy1 * H, w: c.w, h: c.h }; };

// ---------- opening ----------
async function followOpen() {
  if (!PV || !(PV.doc || PV.img)) return;
  const pat = PV.pat; pat.cf = pat.cf || {};
  CF = { pat, page: PV.n, cf: pat.cf[PV.n] || null, cv: null, cls: null, stage: 'load', det: null };
  if (CFC && CFC.pat === pat && CFC.page === PV.n && CF.cf) { CF.cv = CFC.cv; CF.cls = CFC.cls; CF.stage = 'follow'; cfShell(); cfBody(); return; }
  cfShell(); cfBody();
  try {
    CF.cv = await cfPageCanvas();
    const lum = cfLum(CF.cv); CF.lum = lum;
    if (CF.cf) { CF.cls = cfClassify(lum, CF.cv.width, cfGrid()); CF.stage = 'follow'; CF.lum = null; }
    else { await new Promise(r => setTimeout(r, 30)); CF.det = cfDetect(CF.cv, lum); CF.stage = CF.det ? 'setup' : 'none'; }
  } catch (e) { CF.stage = 'none'; }
  cfBody();
}
function cfShell() {
  document.getElementById('cf')?.remove();
  const d = document.createElement('div'); d.id = 'cf'; d.className = 'cf'; document.body.appendChild(d); document.body.style.overflow = 'hidden';
}
function followClose() {
  document.getElementById('cf')?.remove(); document.body.style.overflow = ''; clearInterval(cfTick);
  if (CF && CF.stage === 'follow') CFC = { pat: CF.pat, page: CF.page, cv: CF.cv, cls: CF.cls };
  CF = null; if (PV) { save(); pvBar && pvBar(); }
}
window.addEventListener('hashchange', () => { if (CF) followClose(); CFC = null; });

function cfBody() {
  const el = document.getElementById('cf'); if (!el || !CF) return;
  if (CF.stage === 'load') { el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart follower</b><span></span></div><div class="cf-msg">Reading the chart…</div>`; return; }
  if (CF.stage === 'none') { el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart follower</b><span></span></div><div class="cf-msg">I couldn't find a grid of squares on page ${CF.page}. This works on a printed chart with a visible stitch grid. For other pages, use <b>Chart</b> mode in the pattern.</div>`; return; }
  if (CF.stage === 'setup') return cfSetupView(el);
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
    <div class="btns" style="margin-top:6px"><button class="btn" data-cf="close">Cancel</button><button class="btn dark" data-cf="start">Start following</button></div></div>`;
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
  CF.pat.cf[CF.page] = CF.cf = cf; CF.cls = cfClassify(CF.lum, W, cfGrid()); CF.lum = null; CF.stage = 'follow'; save(); cfBody();
}

// ---------- the follower ----------
function cfFollowView(el) {
  const c = CF.cf, nm = cfNames(c);
  el.innerHTML = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><div class="cf-pos" id="cf-pos"></div><button class="btn sm" data-cf="menu" aria-label="Chart settings">⚙</button></div>
    <div class="cf-sess" id="cf-sess"></div>
    <div class="cf-main" id="cf-main"><canvas id="cf-view"></canvas></div>
    <div class="cf-runrow"><div class="cf-runs" id="cf-runs"></div><canvas id="cf-mini" class="cf-mini" aria-label="Where you are in the whole chart"></canvas></div>
    <div class="cf-ctl"><div class="cf-step">
        <button class="btn" data-cf="s-5">−5</button><button class="btn" data-cf="s-1">−1</button><button class="btn" data-cf="s+1">+1</button><button class="btn" data-cf="s+5">+5</button><button class="btn" id="cf-zout" data-cf="zout" aria-label="Zoom out">−</button><button class="btn" id="cf-zin" data-cf="zin" aria-label="Zoom in">+</button></div>
      <div class="cf-go"><button class="btn" data-cf="back">↶ Back</button><button class="btn dark" id="cf-done" data-cf="done">Round done</button></div></div>`;
  cfDraw(); clearInterval(cfTick); cfTick = setInterval(() => { const t = document.querySelector('#cf-sess [data-timer]'); if (t && S.active) t.textContent = fmtClock(elapsed(S.active)); }, 1000);
}
// the project's section, row count and timer, so you can keep counting without leaving the chart
function cfSess() {
  const box = $('#cf-sess'); if (!box || !PV) return; const p = PV.p, a = S.active && S.active.pid === p.id ? S.active : null, other = S.active && !a;
  const st = stats(p), sid = selectedSection(p), per = st.per.find(x => x.s.id === sid);
  box.innerHTML = `<div class="cf-sec"><select id="cf-secsel" aria-label="Section">${p.sections.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
    <span class="meta">${per ? 'Row ' + (per.rows + (a ? a.taps.length : 0) + 1) + (per.s.target ? ' of ' + per.s.target : '') : ''}${a ? ' · <span data-timer>' + fmtClock(elapsed(a)) + '</span>' : ''}</span></div>
    <div class="cf-sbtn">${a ? `<button class="btn sm" data-cf="s-pause">${a.resumedAt ? 'Pause' : 'Resume'}</button><button class="btn sm" data-cf="s-finish">Finish</button>` : `<button class="btn sm" data-cf="s-timer" ${other ? 'disabled' : ''}>Start timer</button>`}</div>`;
}
function cfDraw() {
  if (!CF || CF.stage !== 'follow') return; const c = CF.cf, main = $('#cf-main'), cv = $('#cf-view'); if (!main || !cv) return;
  cfSync(); c.c = clamp(c.c, 1, c.w + 1);
  const r = c.r, k = Math.min(c.c, c.w), dir = cfDir(c, r), cols = Math.min(c.w, CF_ZOOMS[cfZoomIx(c)]);
  const gl = 30, gt = 18, wcss = main.clientWidth, cs = (wcss - gl) / cols, rows = Math.min(c.h, clamp(Math.floor((main.clientHeight - gt) / cs), 5, 20));
  const g = cfGrid(), sx = (g.x1 - g.x0) / g.w, sy = (g.y1 - g.y0) / g.h, i = cfCol(c, r, k), jc = c.h - r;
  const behind = Math.floor(cols * .3);
  let iL = dir < 0 ? i + behind - cols + 1 : i - behind; iL = clamp(iL, 0, c.w - cols);
  let jT = clamp(jc - (rows - 1 - CF_BELOW), 0, c.h - rows); // future rounds sit above the current one
  const hcss = Math.round(gt + rows * cs), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = wcss + 'px'; cv.style.height = hcss + 'px'; cv.width = wcss * dpr; cv.height = hcss * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, wcss, hcss); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(CF.cv, g.x0 + iL * sx, g.y0 + jT * sy, cols * sx, rows * sy, gl, gt, cols * cs, rows * cs);
  // veil the other rounds, and the stitches you've already worked in this one
  x.fillStyle = 'rgba(248,244,236,.62)';
  for (let jj = 0; jj < rows; jj++) if (jT + jj !== jc) x.fillRect(gl, gt + jj * cs, cols * cs, cs);
  const cy = gt + (jc - jT) * cs;
  x.fillStyle = 'rgba(248,244,236,.7)';
  for (let kk = 1; kk < k; kk++) { const col = cfCol(c, r, kk) - iL; if (col >= 0 && col < cols) x.fillRect(gl + col * cs, cy, cs, cs); }
  // frame the current round and the stitch you're on
  x.strokeStyle = '#ed6c34'; x.lineWidth = 2; x.strokeRect(gl + 1, cy + 1, cols * cs - 2, cs - 2);
  const cx = gl + (i - iL) * cs; if (c.c <= c.w) { x.lineWidth = 3.5; x.strokeStyle = '#222433'; x.strokeRect(cx + 1, cy + 1, cs - 2, cs - 2); x.lineWidth = 2; x.strokeStyle = '#fff'; x.strokeRect(cx + 3, cy + 3, cs - 6, cs - 6); }
  // numbers: rounds down the side, stitches (counted in the direction you knit) along the top
  x.fillStyle = '#52584c'; x.font = `500 ${Math.min(13, cs * .7)}px Instrument Sans, system-ui, sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'right';
  for (let jj = 0; jj < rows; jj++) { const rr = c.h - (jT + jj); x.font = `${rr === r ? '700' : '500'} ${Math.min(13, cs * .7)}px Instrument Sans, system-ui, sans-serif`; x.fillStyle = rr === r ? '#ed6c34' : '#52584c'; x.fillText(rr, gl - 5, gt + (jj + .5) * cs); }
  x.textAlign = 'center'; x.fillStyle = '#52584c'; x.font = `500 11px Instrument Sans, system-ui, sans-serif`;
  for (let cc = 0; cc < cols; cc++) { const kk = dir < 0 ? c.w - (iL + cc) : iL + cc + 1; if (kk % 5 === 0 || kk === 1) x.fillText(kk, gl + (cc + .5) * cs, gt / 2 + 1); }
  CF.view = { gl, gt, cs, cols, rows, iL, jT };
  cfMini(); cfReadout(); cfSess();
}
function cfMini() {
  const m = $('#cf-mini'); if (!m) return; const c = CF.cf, g = cfGrid(), dpr = Math.min(2, window.devicePixelRatio || 1), mw = 54, mh = Math.round(mw * (g.y1 - g.y0) / (g.x1 - g.x0));
  m.style.width = mw + 'px'; m.style.height = mh + 'px'; m.width = mw * dpr; m.height = mh * dpr;
  const x = m.getContext('2d'); x.drawImage(CF.cv, g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0, 0, 0, m.width, m.height);
  const v = CF.view, k = m.width / c.w, kh = m.height / c.h;
  x.fillStyle = 'rgba(248,244,236,.55)'; x.fillRect(0, 0, m.width, (c.h - c.r) * kh); // rounds still to come
  x.strokeStyle = '#ed6c34'; x.lineWidth = 2 * dpr; x.strokeRect(v.iL * k, v.jT * kh, v.cols * k, v.rows * kh);
}
function cfReadout() {
  const c = CF.cf, nm = cfNames(c), r = c.r, done = c.c > c.w, fin = r >= c.h && done, left = done ? [] : cfRuns(r, c.c);
  $('#cf-pos').innerHTML = `<b>Round ${r}</b> <span>of ${c.h}</span><span class="dot">·</span><b>${done ? 'Round complete' : 'Stitch ' + c.c}</b>${done ? '' : `<span> of ${c.w}</span>`}`;
  const runs = $('#cf-runs');
  runs.innerHTML = done ? `<div class="cf-hint">${fin ? 'That was the last round of the chart.' : 'Every stitch in this round is worked. Tap Round done.'}</div>` :
    `<div class="cf-runlist" dir="${cfDir(c, r) < 0 ? 'rtl' : 'ltr'}">${left.slice(0, 9).map((q, ix) => `<button class="cf-run ${q.kind} ${ix === 0 ? 'now' : ''}" data-cf="run" data-ix="${ix}"><b>${q.n}</b><span>${esc(nm[q.kind])}</span></button>`).join('')}${left.length > 9 ? `<span class="cf-more">+${left.length - 9} more</span>` : ''}</div>
    <div class="cf-hint">${left.length - 1 ? `${left.length - 1} colour change${left.length === 2 ? '' : 's'} left in this round` : 'No more colour changes in this round'} · tap a block when you've worked it · read right to left</div>`;
  const zi = $('#cf-zin'), zo = $('#cf-zout'); if (zi) { zi.disabled = cfZoomIx(c) >= CF_ZOOMS.length - 1; zo.disabled = cfZoomIx(c) <= 0; }
  const b = $('#cf-done'); if (b) { b.classList.toggle('pulse', done); b.textContent = fin ? 'Finish chart' : 'Round done'; }
}
// The chart round and the section's row are one counter: round = rows done in the selected section + 1 (+ a per-section offset, for a section that starts partway down the chart).
const cfSid = () => selectedSection(PV.p);
const cfTaps = () => (S.active && S.active.pid === PV.p.id && S.active.sid === cfSid() ? S.active.taps.length : 0);
const cfDoneRows = () => rowsDone(PV.p, cfSid()) + cfTaps();
const cfOff = () => ((CF.cf.off || {})[cfSid()] || 0);
function cfSync() {
  const c = CF.cf, want = cfDoneRows() + 1 + cfOff(), fin = want > c.h, r = clamp(want, 1, c.h);
  if (r !== c.r || fin !== !!c.fin) { c.r = r; c.c = fin ? c.w + 1 : (c.pend || 1); c.fin = fin; }
  c.pend = null;
}
const cfAdvanceTo = k => { CF.cf.c = clamp(k, 1, CF.cf.w + 1); save(); cfDraw(); };
function cfDone() {
  const c = CF.cf, p = PV.p; if (c.fin) return;
  // every finished round is a finished row of the section: timed when a timer is running, otherwise an untimed row so the count still moves
  c.hist = c.hist || []; if (c.hist.length > 40) c.hist.shift();
  if (S.active && S.active.pid === p.id) { if (!S.active.resumedAt) S.active.resumedAt = Date.now(); S.active.taps.push(elapsed(S.active)); c.hist.push('tap'); }
  else { const lg = { id: uid(), sid: cfSid(), start: Date.now(), sec: 0, rows: 1, src: 'set' }; p.logs.push(lg); bumpStatus(p); c.hist.push(lg.id); }
  if (navigator.vibrate) navigator.vibrate(12); save(); pvBar(); cfDraw();
}
function cfBack() {
  const c = CF.cf, p = PV.p;
  if (c.c > 1 && !c.fin) { c.c = 1; save(); return cfDraw(); }      // restart this round
  if (cfDoneRows() < 1) return;
  const h = (c.hist || []).pop();
  if (h === 'tap') { if (cfTaps()) S.active.taps.pop(); else setRowsDone(p, cfSid(), rowsDone(p, cfSid()) - 1); }
  else if (h && p.logs.some(l => l.id === h)) p.logs = p.logs.filter(l => l.id !== h);
  else if (cfTaps()) S.active.taps.pop(); else setRowsDone(p, cfSid(), rowsDone(p, cfSid()) - 1);
  c.pend = c.w + 1; save(); pvBar(); cfDraw();
}
function cfMenu() {
  const c = CF.cf, nm = cfNames(c);
  openDialog(`<h2>Chart settings</h2>
    <div class="field"><span>Go to round (sets the section's row to match)</span><input id="cf-gr" type="number" min="1" max="${c.h}" value="${c.r}"></div>
    <div class="field"><span>This section starts at chart round</span><input id="cf-go" type="number" min="1" max="${c.h}" value="${cfOff() + 1}"></div>
    <label style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><input type="checkbox" id="cf-gflat" ${c.flat ? 'checked' : ''}> Knit back and forth (even rows read left to right)</label>
    <div class="cf-fields3"><label class="field"><span>Dark squares</span><input id="cf-gd" value="${esc(nm.d)}"></label><label class="field"><span>Light squares</span><input id="cf-gl" value="${esc(nm.l)}"></label><label class="field"><span>Light with a mark</span><input id="cf-gm" value="${esc(nm.m)}"></label></div>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-cf="menusave">Save</button></div>
    <button class="btn sm" style="margin-top:12px;width:100%" data-cf="redo">Find the grid again</button>`);
}

// ---------- events ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cf]'); if (b && CF) {
    const k = b.dataset.cf, c = CF.cf;
    if (k === 'close') return followClose();
    if (k === 'start') return cfStart();
    if (k === 'done') return cfDone();
    if (k === 'back') return cfBack();
    if (k === 'menu') return cfMenu();
    if (k === 's-timer' || k === 's-pause' || k === 's-finish') { const t = document.querySelector({ 's-timer': '[data-pv="timer"]', 's-pause': '[data-pv="pause"]', 's-finish': '[data-pv="finish"]' }[k]); if (t) t.click(); return cfSess(); }
    if (k === 'zin' || k === 'zout') { c.zoom = clamp(cfZoomIx(c) + (k === 'zin' ? 1 : -1), 0, CF_ZOOMS.length - 1); save(); return cfDraw(); }
    if (/^s[-+]\d$/.test(k)) return cfAdvanceTo(c.c + (k[1] === '-' ? -1 : 1) * +k.slice(2));
    if (k === 'run') { const runs = cfRuns(c.r, c.c), ix = +b.dataset.ix; let n = 0; for (let q = 0; q <= ix; q++) n += runs[q].n; return cfAdvanceTo(c.c + n); }
    if (k === 'menusave') {
      const o = clamp(parseInt($('#cf-go').value) || 1, 1, c.h) - 1; c.off = c.off || {}; c.off[cfSid()] = o;
      const g = clamp(parseInt($('#cf-gr').value) || c.r, 1, c.h);
      if (g !== c.r) { // move the section's row to match the round you asked for
        const sid = cfSid(), p = PV.p, need = g - 1 - o, target = Math.max(0, need - cfTaps()), delta = target - rowsDone(p, sid);
        if (delta && !confirm(`Go to round ${g}? That ${delta > 0 ? 'adds ' + delta : 'removes ' + -delta} untimed row${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'to' : 'from'} this section so the row count matches.`)) return;
        if (delta) { setRowsDone(p, sid, target); bumpStatus(p); } c.pend = 1; pvBar();
      }
      c.flat = $('#cf-gflat').checked; c.names = { d: $('#cf-gd').value.trim() || 'Dark', l: $('#cf-gl').value.trim() || 'Light', m: $('#cf-gm').value.trim() || 'Light +' };
      save(); closeDialog(); return cfDraw();
    }
    if (k === 'redo') { closeDialog(); delete CF.pat.cf[CF.page]; CF.cf = null; CF.stage = 'load'; cfBody(); cfRedetect(); return; }
  }
  const v = e.target.closest('#cf-view'); if (v && CF && CF.view) { // tap a square: set your place (a different round jumps to it)
    const q = CF.view, r0 = v.getBoundingClientRect(), px = e.clientX - r0.left - q.gl, py = e.clientY - r0.top - q.gt; if (px < 0 || py < 0) return;
    const col = q.iL + Math.floor(px / q.cs), row = q.jT + Math.floor(py / q.cs), c = CF.cf, rr = c.h - row; if (col >= c.w || row >= c.h || col < 0) return;
    if (rr !== c.r) return; // other rounds are just for looking — jump rounds from ⚙ › Go to round
    c.c = cfDir(c, rr) < 0 ? c.w - col : col + 1;
    save(); return cfDraw();
  }
});
async function cfRedetect() { try { CF.lum = CF.lum || cfLum(CF.cv); CF.det = cfDetect(CF.cv, CF.lum); CF.draft = null; CF.stage = CF.det ? 'setup' : 'none'; } catch (e) { CF.stage = 'none'; } cfBody(); }
document.addEventListener('change', e => {
  if (e.target.id !== 'cf-secsel' || !CF) return;
  const b = document.querySelector(`#pv-sections [data-pv="sec"][data-id="${e.target.value}"]`); if (b) b.click(); cfDraw();
});
document.addEventListener('input', e => {
  if (!CF || CF.stage !== 'setup') return;
  if (e.target.id === 'cf-w' || e.target.id === 'cf-h') { CF.draft.w = parseInt($('#cf-w').value) || CF.draft.w; CF.draft.h = parseInt($('#cf-h').value) || CF.draft.h; cfPreview(); }
});
window.addEventListener('resize', () => { if (CF && CF.stage === 'follow') cfDraw(); });
