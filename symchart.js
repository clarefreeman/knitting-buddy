// ---------- reading charts drawn with symbols (shaped charts, several charts on a page) ----------
// A printed chart can be shaped (increases and decreases make the rows different widths), sit beside other charts on the page, and use
// symbols instead of filled squares. This finds each chart's grid, works out which grid squares really exist, and sorts the symbols
// into groups, so the follower can read them like any other chart. Rows start at the right-hand square that exists.
const SYM_SCALE = 4.4;

// long dark runs along rows / columns = grid lines (text, symbols and legend boxes are too short to count)
function symLines(lum, W, H, minRun) {
  const hm = new Uint8Array(W * H), vm = new Uint8Array(W * H), T = 200, GAP = 2; // a line drawn square by square can have 1-2 light pixels at each joint
  for (let y = 0; y < H; y++) {
    const o = y * W; let x = 0;
    while (x < W) {
      if (lum[o + x] >= T) { x++; continue; }
      let e = x + 1, last = x; while (e < W && e - last <= GAP + 1) { if (lum[o + e] < T) last = e; e++; }
      if (last - x + 1 >= minRun) for (let k = x; k <= last; k++) hm[o + k] = 1;
      x = last + 1;
    }
  }
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (lum[y * W + x] >= T) { y++; continue; }
      let e = y + 1, last = y; while (e < H && e - last <= GAP + 1) { if (lum[e * W + x] < T) last = e; e++; }
      if (last - y + 1 >= minRun) for (let k = y; k <= last; k++) vm[k * W + x] = 1;
      y = last + 1;
    }
  }
  return { hm, vm };
}

// groups of grid lines that sit together on the page → one box per chart
function symClusters(L, W, H, blk, grow) {
  const bw = Math.ceil(W / blk), bh = Math.ceil(H / blk), on = new Uint8Array(bw * bh);
  for (let y = 0; y < H; y++) { const o = y * W, by = (y / blk) | 0; for (let x = 0; x < W; x++) if (L.hm[o + x] || L.vm[o + x]) on[by * bw + ((x / blk) | 0)] = 1; }
  const dil = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (on[y * bw + x]) for (let dy = -grow; dy <= grow; dy++) for (let dx = -grow; dx <= grow; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) dil[yy * bw + xx] = 1; }
  const seen = new Uint8Array(bw * bh), out = [];
  for (let s = 0; s < dil.length; s++) {
    if (!dil[s] || seen[s]) continue;
    const q = [s]; seen[s] = 1; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    while (q.length) {
      const c = q.pop(), cx = c % bw, cy = (c / bw) | 0;
      if (on[c]) { x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = cx + dx, yy = cy + dy; if (xx >= 0 && xx < bw && yy >= 0 && yy < bh && dil[yy * bw + xx] && !seen[yy * bw + xx]) { seen[yy * bw + xx] = 1; q.push(yy * bw + xx); } }
    }
    if (x1 >= 0) out.push({ x0: x0 * blk, y0: y0 * blk, x1: (x1 + 1) * blk, y1: (y1 + 1) * blk });
  }
  return out;
}

// where the grid lines are along one axis: groups of line pixels → centres → spacing and phase by a least-squares fit on their numbering
function symAxis(a, lo, hi) {
  const cs = []; let i = lo;
  while (i < hi) { if (!(a[i] > 0)) { i++; continue; } let e = i, sum = 0, wt = 0, gap = 0; for (let k = i; k < hi && gap <= 2; k++) { if (a[k] > 0) { e = k; gap = 0; sum += k * a[k]; wt += a[k]; } else gap++; } cs.push(sum / wt); i = e + 1; }
  if (cs.length < 5) return null;
  const diffs = cs.slice(1).map((c, k) => c - cs[k]).filter(d => d > 2).sort((p, q) => p - q); if (diffs.length < 4) return null;
  const med = diffs[Math.floor(diffs.length / 2)], unit = diffs.filter(d => d < 1.5 * med); // the mean of the one-square gaps is much finer than the median
  let s = unit.reduce((p, q) => p + q, 0) / unit.length, o = cs[0], keep = cs.map((c, k) => k);
  for (let pass = 0; pass < 3; pass++) {
    const pts = keep.map(k => [Math.round((cs[k] - cs[0]) / s), cs[k]]); let n = pts.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; }); const den = n * sxx - sx * sx; if (!den) return null;
    s = (n * sxy - sx * sy) / den; o = (sy - s * sx) / n;
    keep = cs.map((c, k) => k).filter(k => Math.abs(cs[k] - (o + Math.round((cs[k] - o) / s) * s)) < .25 * s);
    if (keep.length < 5) return null;
  }
  const idx = keep.map(k => Math.round((cs[k] - o) / s));
  return { s, o, kmin: Math.min(...idx), kmax: Math.max(...idx) };
}

// does the cell at (i, j) have its four sides drawn? (squares outside a shaped chart have none)
function symExists(lum, W, g, i, j) {
  const sx = g.sx, sy = g.sy, X = g.x0 + i * sx, Y = g.y0 + j * sy; let edges = 0;
  const ink = (x, y, horiz) => { x = Math.round(x); y = Math.round(y); for (let d = -2; d <= 2; d++) { const v = horiz ? lum[(y + d) * W + x] : lum[y * W + x + d]; if (v < 205) return 1; } return 0; };
  const side = (ax, ay, bx, by, horiz) => { let n = 0, t = 0; for (let k = .2; k <= .8; k += .05) { n += ink(ax + (bx - ax) * k, ay + (by - ay) * k, horiz); t++; } return n / t >= .6 ? 1 : 0; };
  edges += side(X, Y, X + sx, Y, true) + side(X, Y + sy, X + sx, Y + sy, true) + side(X, Y, X, Y + sy, false) + side(X + sx, Y, X + sx, Y + sy, false);
  return edges >= 3;
}

// all the charts on the page: {x0,y0,x1,y1 (pixels), w, h, sx, sy, exist[], fill: share of squares that are shaded}
function symFind(cv, lum) {
  const W = cv.width, H = cv.height, minRun = Math.round(W / 70), L = symLines(lum, W, H, minRun), blk = 6;
  // line pixels per row and column, for each box
  let boxes = symClusters(L, W, H, blk, 1).filter(b => b.x1 - b.x0 > W / 25 && b.y1 - b.y0 > W / 25);
  const out = [];
  const fitBox = b => {
    const colP = new Float32Array(W), rowP = new Float32Array(H);
    for (let y = b.y0; y < b.y1; y++) { const o = y * W; for (let x = b.x0; x < b.x1; x++) { if (L.vm[o + x]) colP[x]++; if (L.hm[o + x]) rowP[y]++; } }
    const fx = symAxis(colP, b.x0, b.x1), fy = symAxis(rowP, b.y0, b.y1); if (!fx || !fy) return null;
    return { fx, fy };
  };
  let fits = boxes.map(b => ({ b, f: fitBox(b) }));
  // a chart can have a narrow strip beside it (too few lines to measure on its own): it belongs to the chart next to it
  const big = fits.filter(q => q.f).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0))[0], sref = big ? big.f.fx.s : 0;
  fits.filter(q => !q.f).forEach(q => {
    const host = fits.filter(h => h.f).map(h => ({ h, gap: Math.max(q.b.x0 - h.b.x1, h.b.x0 - q.b.x1), ov: Math.min(q.b.y1, h.b.y1) - Math.max(q.b.y0, h.b.y0) }))
      .filter(m => m.gap < 5 * sref && m.ov > .5 * (q.b.y1 - q.b.y0)).sort((a, b) => a.gap - b.gap)[0];
    if (host) { host.h.b = { x0: Math.min(host.h.b.x0, q.b.x0), y0: Math.min(host.h.b.y0, q.b.y0), x1: Math.max(host.h.b.x1, q.b.x1), y1: Math.max(host.h.b.y1, q.b.y1) }; host.h.f = fitBox(host.h.b) || host.h.f; }
  });
  fits = fits.filter(q => q.f);
  for (const { b, f } of fits) {
    const sx = f.fx.s, sy = f.fy.s;
    if (sx < 8 || sy < 8) continue;
    const w = f.fx.kmax - f.fx.kmin, h = f.fy.kmax - f.fy.kmin;
    if (w < 3 || h < 3 || w > 400 || h > 400) continue;
    const g = { x0: f.fx.o + f.fx.kmin * sx, y0: f.fy.o + f.fy.kmin * sy, x1: f.fx.o + f.fx.kmax * sx, y1: f.fy.o + f.fy.kmax * sy, sx, sy, w, h };
    { // the outermost lines can be missing where symbols crowd them: keep adding rows / columns while squares really are there
      const any = (fn, cnt) => { let k = 0; for (let t = 0; t < cnt; t++) if (fn(t)) k++; return k >= 2; };
      const grow = (dir) => { let add = 0; for (; add < 8; add++) {
        const ok = dir === 'u' ? any(i => symExists(lum, W, g, i, -(add + 1)), g.w) : dir === 'd' ? any(i => symExists(lum, W, g, i, g.h + add), g.w) : dir === 'l' ? any(j => symExists(lum, W, g, -(add + 1), j), g.h) : any(j => symExists(lum, W, g, g.w + add, j), g.h);
        if (!ok) break; } return add; };
      const u = grow('u'), d = grow('d'), l = grow('l'), r = grow('r');
      g.x0 -= l * sx; g.y0 -= u * sy; g.w += l + r; g.h += u + d; g.x1 = g.x0 + g.w * sx; g.y1 = g.y0 + g.h * sy;
    }
    const w2 = g.w, h2 = g.h, exist = new Uint8Array(w2 * h2); let n = 0;
    for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) if (symExists(lum, W, g, i, j)) { exist[j * w2 + i] = 1; n++; }
    // a stitch at the edge of a shaped chart (an increase or decrease mark) can be drawn with some sides missing: a mark touching a real square counts
    for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) {
      if (exist[j * w2 + i]) continue;
      const nb = (i > 0 && exist[j * w2 + i - 1]) || (i < w2 - 1 && exist[j * w2 + i + 1]); if (!nb) continue;
      const ty = symType(symThumb(lum, W, g, i, j)); if (ty === 'x' || ty === 'dot' || ty === 'bs' || ty === 'fs' || ty === 'bs2' || ty === 'fs2') { exist[j * w2 + i] = 2; n++; }
    }
    for (let k = 0; k < exist.length; k++) if (exist[k] === 2) exist[k] = 1;
    if (n < 20) continue;
    out.push(symTrim({ ...g, exist, n }));
  }
  // blank rows right across a box mean it holds several charts stacked up (page 5): cut it there
  const parts = [];
  out.forEach(c => {
    let j0 = 0;
    const rowHas = j => { for (let i = 0; i < c.w; i++) if (c.exist[j * c.w + i]) return true; return false; };
    for (let j = 0; j <= c.h; j++) if (j === c.h || !rowHas(j)) {
      if (j > j0) { const h = j - j0, ex = c.exist.slice(j0 * c.w, j * c.w); parts.push(symTrim({ ...c, y0: c.y0 + j0 * c.sy, y1: c.y0 + j * c.sy, h, exist: ex, n: ex.reduce((p, q) => p + q, 0) })); }
      j0 = j + 1;
    }
  });
  const res = parts.filter(c => c.n >= 30 && c.w >= 4 && c.h >= 4);
  res.sort((p, q) => (Math.abs(p.y0 - q.y0) < H * .12 ? p.x0 - q.x0 : p.y0 - q.y0));
  return res;
}
// drop rows and columns with no squares at all (a stray line beside the chart can leave some)
function symTrim(c) {
  let { w, h, exist } = c, r0 = 0, r1 = h - 1, c0 = 0, c1 = w - 1;
  const rowHas = j => { for (let i = 0; i < w; i++) if (exist[j * w + i]) return true; return false; }, colHas = i => { for (let j = 0; j < h; j++) if (exist[j * w + i]) return true; return false; };
  while (r0 < r1 && !rowHas(r0)) r0++; while (r1 > r0 && !rowHas(r1)) r1--; while (c0 < c1 && !colHas(c0)) c0++; while (c1 > c0 && !colHas(c1)) c1--;
  if (!r0 && !c0 && r1 === h - 1 && c1 === w - 1) return c;
  const nw = c1 - c0 + 1, nh = r1 - r0 + 1, ne = new Uint8Array(nw * nh);
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) ne[j * nw + i] = exist[(j + r0) * w + i + c0];
  return { ...c, x0: c.x0 + c0 * c.sx, y0: c.y0 + r0 * c.sy, x1: c.x0 + (c1 + 1) * c.sx, y1: c.y0 + (r1 + 1) * c.sy, w: nw, h: nh, exist: ne };
}

// ---------- sorting the symbols ----------
const SYM_T = 8; // each square becomes an 8 × 8 picture of its darkness
function symThumb(lum, W, g, i, j) {
  // the ink inside the square, cut to its own bounding box and shrunk to 8 × 8, so a symbol looks the same however the grid sits on it;
  // two more numbers say how big the mark is (a small dot, a full-height cross)
  const X = g.x0 + i * g.sx, Y = g.y0 + j * g.sy, ins = .13, ix = X + g.sx * ins, iy = Y + g.sy * ins, iw = Math.floor(g.sx * (1 - 2 * ins)), ih = Math.floor(g.sy * (1 - 2 * ins));
  const d = new Float32Array(iw * ih); let x0 = iw, y0 = ih, x1 = -1, y1 = -1;
  for (let v = 0; v < ih; v++) for (let u = 0; u < iw; u++) { const k = 1 - (lum[Math.round(iy + v) * W + Math.round(ix + u)] ?? 255) / 255; d[v * iw + u] = k; if (k > .35) { if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; } }
  const t = new Float32Array(SYM_T * SYM_T + 2); if (x1 < 0) return t;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  for (let v = 0; v < SYM_T; v++) for (let u = 0; u < SYM_T; u++) {
    let s = 0, n = 0; const a0 = x0 + bw * u / SYM_T, a1 = x0 + bw * (u + 1) / SYM_T, b0 = y0 + bh * v / SYM_T, b1 = y0 + bh * (v + 1) / SYM_T;
    for (let y = Math.floor(b0); y < Math.max(Math.ceil(b1), Math.floor(b0) + 1); y++) for (let x = Math.floor(a0); x < Math.max(Math.ceil(a1), Math.floor(a0) + 1); x++) { s += d[y * iw + x] || 0; n++; }
    t[v * SYM_T + u] = n ? s / n : 0;
  }
  t[SYM_T * SYM_T] = bw / iw * .6; t[SYM_T * SYM_T + 1] = bh / ih * .6;
  return t;
}
const symDist = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(a[k] - b[k]); return d / a.length; };
// what kind of mark is in a square (from its bounding-box picture): blank, cross, "\\", "/", heavy "\\" or "/" (a filled corner), dot, ring or other
function symType(t) {
  const S = SYM_T, at = (u, v) => t[v * S + u], mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const ink = mean(Array.from(t).slice(0, S * S)); if (ink < .02) return 'blank';
  const idx = [0, 1, 2, 3, 4, 5, 6, 7], d1 = mean(idx.map(k => at(k, k))), d2 = mean(idx.map(k => at(7 - k, k)));
  const centre = mean([at(3, 3), at(4, 3), at(3, 4), at(4, 4)]), edge = mean([at(0, 3), at(0, 4), at(7, 3), at(7, 4), at(3, 0), at(4, 0), at(3, 7), at(4, 7)]);
  const bw = t[S * S] / .6, bh = t[S * S + 1] / .6;
  if (bw < .12 && bh < .12) return 'blank';                                         // specks
  if (ink > .6) return 'dot';                                                       // solid: a filled dot
  if (d1 > .4 && d2 > .4 && centre > .4) return 'x';
  if (d1 > .4 && d2 < .35) return ink > .42 ? 'bs2' : 'bs';
  if (d2 > .4 && d1 < .35) return ink > .42 ? 'fs2' : 'fs';
  if (ink > .55 && centre > .55) return 'dot';
  if (centre < .3 && edge > .35) return 'ring';
  return 'other';
}
const SYM_GUESS = { blank: { col: 0, sym: 'k' }, x: { col: 1, sym: 'k' }, dot: { col: 2, sym: 'k' }, bs: { col: 0, sym: 'ssk' }, fs: { col: 0, sym: 'k2tog' }, bs2: { col: 0, sym: 'm1l' }, fs2: { col: 0, sym: 'm1r' }, ring: { col: 0, sym: 'yo' }, other: { col: 0, sym: 'k' } };
// groups of squares with the same kind of mark: {ids: per-square group number (255 = no square), groups: [{n, mean, col, sym}]}
function symGroups(lum, W, c) {
  const n = c.w * c.h, ids = new Uint8Array(n).fill(255), types = new Array(n), ths = {};
  for (let k = 0; k < n; k++) if (c.exist[k]) { const t = symThumb(lum, W, c, k % c.w, (k / c.w) | 0), ty = symType(t); types[k] = ty; (ths[ty] = ths[ty] || []).push([k, t]); }
  // a kind with only a couple of squares is probably a misread of another: call it "other"
  Object.keys(ths).forEach(ty => { if (ty !== 'blank' && ty !== 'other' && ths[ty].length < 2) { ths.other = (ths.other || []).concat(ths[ty]); delete ths[ty]; } });
  // inside each kind, squares that differ in shape (a plain cross and a cross with a heavy stroke) are told apart; small odd ones join the nearest group
  const all = [], groups = [];
  Object.keys(ths).forEach(ty => {
    if (ty === 'blank') { all.push({ ty, mean: new Float32Array(SYM_T * SYM_T + 2), cells: ths[ty].map(q => q[0]), n: ths[ty].length }); return; }
    const cl = []; ths[ty].forEach(([k, t]) => { let b = -1, bd = 1e9; cl.forEach((q, i) => { const d = symDist(t, q.mean); if (d < bd) { bd = d; b = i; } }); if (b >= 0 && bd < .16) { const q = cl[b]; q.cells.push(k); q.n++; for (let m = 0; m < t.length; m++) q.mean[m] += (t[m] - q.mean[m]) / q.n; } else cl.push({ ty, mean: Float32Array.from(t), n: 1, cells: [k] }); });
    const big = cl.filter(q => q.n >= 3), keep = big.length ? big : cl.slice(0, 1);
    cl.filter(q => !keep.includes(q)).forEach(q => { q.cells.forEach(k => { const t = ths[ty].find(z => z[0] === k)[1]; let b = keep[0], bd = 1e9; keep.forEach(z => { const d = symDist(t, z.mean); if (d < bd) { bd = d; b = z; } }); b.cells.push(k); b.n++; }); });
    keep.forEach(q => all.push(q));
  });
  all.sort((a, b) => (a.ty === 'blank' ? -1 : b.ty === 'blank' ? 1 : b.n - a.n)).forEach(q => { q.cells.forEach(k => { ids[k] = groups.length; }); groups.push({ n: q.cells.length, mean: q.mean, ...SYM_GUESS[q.ty] }); });
  return { ids, groups };
}
// a little picture of a group's average square, for the list
function symThumbURL(mean) {
  const c = document.createElement('canvas'); c.width = c.height = SYM_T; const x = c.getContext('2d'), d = x.createImageData(SYM_T, SYM_T);
  for (let k = 0; k < SYM_T * SYM_T; k++) { const v = 255 - Math.round(Math.min(1, mean[k] * 1.25) * 255); d.data.set([v, v, v, 255], k * 4); }
  x.putImageData(d, 0, 0); const o = document.createElement('canvas'); o.width = o.height = 64; const y = o.getContext('2d'); y.imageSmoothingEnabled = false; y.drawImage(c, 0, 0, 64, 64); return o.toDataURL();
}

// ---------- the screens: pick a chart, say what the symbols mean, make the app chart ----------
const SYM_STITCHES = ['k', 'p', 'yo', 'k2tog', 'ssk', 'm1l', 'm1r', 'm1', 'sl'];
function symBegin() { // called with CF.cv, CF.lum set: look for symbol charts on the page
  CF.syms = symFind(CF.cv, CF.lum || cfLum(CF.cv));
  if (!CF.syms.length) { CF.stage = 'none'; return cfBody(); }
  if (CF.syms.length === 1) return symChoose(0);
  CF.stage = 'sympick'; cfBody();
}
function symChoose(i) {
  const c = CF.syms[i], lum = CF.lum || cfLum(CF.cv), g = symGroups(lum, CF.cv.width, c);
  CF.sym = { i, c, g, sel: 0, name: `${CF.pat.name} · p. ${CF.page}${CF.syms.length > 1 ? ' · chart ' + (i + 1) : ''}`, round: true,
    map: symDefaultMap(g) };
  CF.stage = 'symlegend'; cfBody();
}
function symView(el) {
  const top = `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Symbol chart</b><span></span></div>`;
  if (CF.stage === 'sympick') {
    el.innerHTML = `${top}<div class="cf-scroll"><div class="label" style="margin:2px 2px 10px">I found ${CF.syms.length} charts on page ${CF.page}. Which one do you want to follow?</div><canvas id="cf-prev" class="cf-prev"></canvas>
      <div class="sym-picks">${CF.syms.map((c, i) => `<button class="btn" data-cf="sympick" data-i="${i}"><b>Chart ${i + 1}</b> · ${c.w} × ${c.h}</button>`).join('')}</div></div>`;
    return symPaint();
  }
  const S_ = CF.sym, p = CF.p, tmp = newChart('', 1, 1, true, chPalette(p)), ncol = Math.max(4, chPalette(p).length);
  el.innerHTML = `${top}<div class="cf-scroll"><div class="label" style="margin:2px 2px 8px">${S_.c.w} × ${S_.c.h} squares, ${S_.c.w * S_.c.h - S_.c.n} of them outside the shape. I sorted the symbols into groups. Tell me what each one means (tap a group to see where it is).</div>
    <canvas id="cf-prev" class="cf-prev"></canvas>
    <div class="sym-groups">${S_.g.groups.map((q, k) => `<div class="sym-g ${k === S_.sel ? 'on' : ''}" data-cf="symsel" data-k="${k}"><img src="${symThumbURL(q.mean)}" alt="" width="40" height="40"><div class="sym-n"><b>${q.n}</b> squares</div>
      <label class="field"><span>Stitch</span><select data-sym="st" data-k="${k}">${SYM_STITCHES.map(id => `<option value="${id}" ${S_.map[k].sym === id ? 'selected' : ''}>${esc(SYMS.find(s => s.id === id).label)}</option>`).join('')}</select></label>
      <label class="field"><span>Colour</span><select data-sym="co" data-k="${k}">${Array.from({ length: ncol }, (_, i) => `<option value="${i}" ${S_.map[k].col === i ? 'selected' : ''}>${esc(chColName(p, tmp, i))}</option>`).join('')}</select></label></div>`).join('')}</div>
    <label class="field"><span>Chart name</span><input id="sym-name" value="${esc(S_.name)}"></label>
    <label style="display:flex;gap:8px;align-items:center;margin:0 2px 12px"><input type="checkbox" id="sym-round" ${S_.round ? 'checked' : ''}> Knit in the round (every round read right to left)</label>
    <div class="btns"><button class="btn" data-cf="${CF.syms.length > 1 ? 'symback' : 'close'}">${CF.syms.length > 1 ? 'Other chart' : 'Cancel'}</button><button class="btn dark" data-cf="symmake">Make the chart</button></div></div>`;
  symPaint();
}
// the page with the chart(s) boxed; on the legend screen the chosen group's squares are tinted
function symPaint() {
  const cv = $('#cf-prev'); if (!cv) return; const src = CF.cv, picking = CF.stage === 'sympick', c = picking ? null : CF.sym.c;
  const box = picking ? { x0: Math.min(...CF.syms.map(q => q.x0)), y0: Math.min(...CF.syms.map(q => q.y0)), x1: Math.max(...CF.syms.map(q => q.x1)), y1: Math.max(...CF.syms.map(q => q.y1)) } : c;
  const pad = 14, bx = Math.max(0, box.x0 - pad), by = Math.max(0, box.y0 - pad), bw = Math.min(src.width - bx, box.x1 - box.x0 + 2 * pad), bh = Math.min(src.height - by, box.y1 - box.y0 + 2 * pad);
  const wcss = Math.min(cv.parentElement.clientWidth, 560), sc = Math.min(wcss / bw, 520 / bh), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = Math.round(bw * sc) + 'px'; cv.style.height = Math.round(bh * sc) + 'px'; cv.width = Math.round(bw * sc * dpr); cv.height = Math.round(bh * sc * dpr);
  const x = cv.getContext('2d'), k = sc * dpr; x.drawImage(src, bx, by, bw, bh, 0, 0, cv.width, cv.height);
  const frame = (q, label) => { x.strokeStyle = '#ed6c34'; x.lineWidth = 2 * dpr; x.strokeRect((q.x0 - bx) * k, (q.y0 - by) * k, (q.x1 - q.x0) * k, (q.y1 - q.y0) * k); if (label) { x.fillStyle = '#ed6c34'; x.font = `700 ${14 * dpr}px system-ui`; x.fillText(label, (q.x0 - bx) * k + 4 * dpr, (q.y0 - by) * k - 4 * dpr); } };
  if (picking) { CF.syms.forEach((q, i) => frame(q, 'Chart ' + (i + 1))); return; }
  frame(c); const ids = CF.sym.g.ids; x.fillStyle = 'rgba(237,108,52,.42)';
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) if (ids[j * c.w + i] === CF.sym.sel) x.fillRect((c.x0 + i * c.sx - bx) * k, (c.y0 + j * c.sy - by) * k, c.sx * k, c.sy * k);
}
function symMake() {
  const S_ = CF.sym, c = S_.c, p = CF.p, pat = CF.pat, ids = S_.g.ids, W = CF.cv.width, H = CF.cv.height;
  const ch = newChart($('#sym-name').value.trim() || S_.name, c.w, c.h, $('#sym-round').checked, chPalette(p));
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) {
    const r = c.h - 1 - j, id = ids[j * c.w + i];
    if (id === 255) { ch.sym[r][i] = 'ns'; ch.col[r][i] = 0; } else { ch.sym[r][i] = S_.map[id].sym; ch.col[r][i] = S_.map[id].col; }
  }
  const geo = { fx0: c.x0 / W, fy0: c.y0 / H, fx1: c.x1 / W, fy1: c.y1 / H, w: c.w, h: c.h, i: S_.i };
  ch.src = { pat: pat.id, page: CF.page, geo }; p.charts = p.charts || []; p.charts.push(ch);
  pat.sc = pat.sc || {}; (pat.sc[CF.page] = pat.sc[CF.page] || []).push(ch.id);
  save(); const pid = p.id; followClose(); followChartOpen(pid, ch.id);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cf]'); if (!b || !CF) return; const k = b.dataset.cf;
  if (k === 'sympick') return symChoose(+b.dataset.i);
  if (k === 'symback') { CF.stage = 'sympick'; return cfBody(); }
  if (k === 'symmake') return symMake();
  if (k === 'symmenu') { if (!confirm('Read this page again as a symbol chart? The squares I read so far (and your Check fixes) for this page are dropped. Charts already made from it are kept.')) return; closeDialog(); delete CF.pat.cf[CF.page]; CF.cf = null; CF.stage = 'load'; cfBody(); return cfRedetect(); }
  if (k === 'symmode') { closeDialog(); CF.lum = CF.lum || cfLum(CF.cv); return symBegin(); }
  if (k === 'symsel') { if (e.target.closest('select')) return; CF.sym.sel = +b.dataset.k; document.querySelectorAll('.sym-g').forEach((el, i) => el.classList.toggle('on', i === CF.sym.sel)); return symPaint(); }
});
document.addEventListener('change', e => {
  const s = e.target.closest('[data-sym]'); if (!s || !CF || !CF.sym) return; const m = CF.sym.map[+s.dataset.k];
  if (s.dataset.sym === 'st') m.sym = s.value; else m.col = +s.value;
});

// first guess at every group: blank squares are the main colour, each other mark is the next colour unless it looks like a stitch
function symDefaultMap(g) {
  let nxt = 1; return g.groups.map(q => { const blank = q.mean.every(v => v < .02); return q.sym && q.sym !== 'k' ? { sym: q.sym, col: 0 } : { sym: 'k', col: blank ? 0 : Math.min(nxt++, 3) }; });
}
// the setup wizard: one symbol chart on the page → make the app chart straight away from the guesses (the follower's legend step can correct them)
function symAutoChart(p, pat, page, cv, lum, c, o, idx) {
  const g = symGroups(lum, cv.width, c), map = symDefaultMap(g), W = cv.width, H = cv.height, ch = newChart(o.name, c.w, c.h, o.round, o.pal);
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) { const r = c.h - 1 - j, id = g.ids[j * c.w + i]; if (id === 255) { ch.sym[r][i] = 'ns'; ch.col[r][i] = 0; } else { ch.sym[r][i] = map[id].sym; ch.col[r][i] = map[id].col; } }
  ch.src = { pat: pat.id, page, geo: { fx0: c.x0 / W, fy0: c.y0 / H, fx1: c.x1 / W, fy1: c.y1 / H, w: c.w, h: c.h, i: idx || 0 } };
  pat.sc = pat.sc || {}; (pat.sc[page] = pat.sc[page] || []).push(ch.id);
  return { chart: ch, unsure: 0, sym: true };
}
