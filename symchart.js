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
// the thumbnail of square k of a chart, or of a chart put together from pieces (each square remembers where on the page it came from)
const symCell = (lum, W, c, k) => c.srcs ? symThumb(lum, W, c.srcs[k].c, c.srcs[k].i, c.srcs[k].j) : symThumb(lum, W, c, k % c.w, (k / c.w) | 0);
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
function symGroups(lum, W, c, merge) {
  const n = c.w * c.h, ids = new Uint8Array(n).fill(255), types = new Array(n), ths = {};
  for (let k = 0; k < n; k++) if (c.exist[k]) { const t = symCell(lum, W, c, k), ty = symType(t); types[k] = ty; (ths[ty] = ths[ty] || []).push([k, t]); }
  // a kind with only a couple of squares is probably a misread of another: call it "other"
  Object.keys(ths).forEach(ty => { if (ty !== 'blank' && ty !== 'other' && ths[ty].length < 2) { ths.other = (ths.other || []).concat(ths[ty]); delete ths[ty]; } });
  // inside each kind, squares that differ in shape (a plain cross and a cross with a heavy stroke) are told apart; small odd ones join the nearest group
  const all = [], groups = [];
  Object.keys(ths).forEach(ty => {
    if (ty === 'blank') { all.push({ ty, mean: new Float32Array(SYM_T * SYM_T + 2), cells: ths[ty].map(q => q[0]), n: ths[ty].length }); return; }
    if (merge) { // one group per kind of mark (without colours there is no reason to tell a bold cross from a plain one)
      const m = new Float32Array(SYM_T * SYM_T + 2); ths[ty].forEach(([k, t]) => { for (let i = 0; i < m.length; i++) m[i] += t[i] / ths[ty].length; }); all.push({ ty, mean: m, cells: ths[ty].map(q => q[0]), n: ths[ty].length }); return;
    }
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
const SYM_STITCHES = ['k', 'p', 'yo', 'k2tog', 'ssk', 'p2tog', 'ssp', 'm1l', 'm1r', 'm1lp', 'm1rp', 'm1', 'gsr', 'sl', 'cf1', 'cb1', 'cf2', 'cb2', 'cf3', 'cb3', 'cf4', 'cb4', 'cf5', 'cb5', 'cf6', 'cb6'];
// the setup runs in steps: 1 what is on the chart (and which way up the page is) · 2 which chart, if the page has several · last: what each symbol means
const symTotal = () => (CF.symPieces && CF.symPieces.length > 1 ? 3 : 2), symTop = n => `<div class="cf-top"><button class="btn sm" data-cf="close">‹ Pattern</button><b>Chart setup · step ${n} of ${symTotal()}</b><span></span></div>`;
// a first guess at what the chart holds, from the kinds of mark the squares carry
function symGuessOpts(sy) {
  const lum = CF.lum || cfLum(CF.cv), n = {}; (sy || []).forEach(c => { for (let k = 0; k < c.w * c.h; k++) if (c.exist[k]) { const t = symType(symThumb(lum, CF.cv.width, c, k % c.w, (k / c.w) | 0)); n[t] = (n[t] || 0) + 1; } });
  return { color: false, cables: (n.other || 0) >= 15, lace: false, shape: false }; // only cables are easy to tell by their look; lace and shaping marks are drawn like each other
}
// a chart drawn as pieces side by side (fronts, raglan lines, sleeves, back) is cut where a narrow column of squares stands against a tall one
// the pieces of a chart page are often pasted together, each with its own grid (a little offset or a slightly different size):
// line the grid up on each piece's own printed lines, so every square is cut out where it really is
function symRefit(c, lum, W, H) {
  if (!lum) return c;
  const ink = (x, y) => lum[y * W + x] < 150;
  const ax = (n, s0, start, count, prof) => {
    const L = p => { const i = Math.round(p); return Math.max(prof[i - 1] || 0, prof[i] || 0, prof[i + 1] || 0); };
    let best = null;
    for (let k = -12; k <= 12; k++) { const s = s0 * (1 + k * .004);
      for (let sh = -.6 * s0; sh <= .6 * s0; sh += .25) {
        let on = 0, off = 0; for (let i = 0; i <= n; i++) on += L(start + sh + i * s); for (let i = 0; i < n; i++) off += L(start + sh + (i + .5) * s);
        const sc = on - .7 * off; if (!best || sc > best.sc) best = { sc, s, o: start + sh };
      } }
    return best;
  };
  const xa = Math.max(0, Math.floor(c.x0 - c.sx)), xb = Math.min(W - 1, Math.ceil(c.x1 + c.sx)), ya = Math.max(0, Math.floor(c.y0 - c.sy)), yb = Math.min(H - 1, Math.ceil(c.y1 + c.sy));
  const colP = new Float32Array(W), rowP = new Float32Array(H), r0 = Math.max(0, Math.round(c.y0)), r1 = Math.min(H - 1, Math.round(c.y1)), q0 = Math.max(0, Math.round(c.x0)), q1 = Math.min(W - 1, Math.round(c.x1));
  for (let x = xa; x <= xb; x++) for (let y = r0; y <= r1; y++) if (ink(x, y)) colP[x]++;
  for (let y = ya; y <= yb; y++) for (let x = q0; x <= q1; x++) if (ink(x, y)) rowP[y]++;
  const fx = ax(c.w, c.sx, c.x0, c.w, colP), fy = ax(c.h, c.sy, c.y0, c.h, rowP); if (!fx || !fy) return c;
  const g = { ...c, x0: fx.o, y0: fy.o, sx: fx.s, sy: fy.s, x1: fx.o + c.w * fx.s, y1: fy.o + c.h * fy.s };
  const ex = new Uint8Array(c.w * c.h); let n = 0; for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) if (symExists(lum, W, g, i, j)) { ex[j * c.w + i] = 1; n++; }
  return n >= .8 * c.n ? { ...g, exist: ex, n } : c;
}
function symSplit(c) {
  const lum = CF && CF.lum, W = CF && CF.cv && CF.cv.width, H = CF && CF.cv && CF.cv.height, fin = a => a.map(p => symRefit(p, lum, W, H));
  return fin(symSplit0(c));
}
function symSplit0(c) {
  const h = c.h, occ = []; for (let i = 0; i < c.w; i++) { let n = 0; for (let j = 0; j < h; j++) if (c.exist[j * c.w + i]) n++; occ.push(n); }
  const lo = Math.max(2, h * .12), hi = h * .6, cuts = []; for (let i = 0; i < c.w - 1; i++) if ((occ[i] <= lo && occ[i + 1] >= hi) || (occ[i + 1] <= lo && occ[i] >= hi)) cuts.push(i + 1);
  if (!cuts.length) return [c];
  const b = [0, ...cuts, c.w], out = [];
  for (let k = 0; k < b.length - 1; k++) {
    const a = b[k], z = b[k + 1], w = z - a, ex = new Uint8Array(w * h); let n = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (c.exist[j * c.w + a + i]) { ex[j * w + i] = 1; n++; }
    if (n >= 8) out.push({ ...c, x0: c.x0 + a * c.sx, x1: c.x0 + z * c.sx, w, exist: ex, n });
  }
  return out.length ? out : [c];
}
const symLetter = i => String.fromCharCode(65 + (i % 26));
function symStart(sy) {
  CF.syms = sy; CF.symOpts = symGuessOpts(sy); if (CF.symRound === undefined) CF.symRound = false; if (!CF.symDir) CF.symDir = 'rtl';
  CF.symPieces = sy.flatMap(symSplit); CF.symOrder = CF.symPieces.map((_, i) => ({ p: i, flip: false }));
  CF.symMode = sy.some(c => symSplit(c).length > 1) ? 'many' : 'one'; CF.stage = 'symtype'; cfBody();
}
function symBegin() { // called with CF.cv, CF.lum set: look for symbol charts on the page
  const sy = symFind(CF.cv, CF.lum || cfLum(CF.cv)); CF.syms = sy;
  if (!sy.length) { CF.stage = 'none'; return cfBody(); }
  symStart(sy);
}
// turn the page a quarter (a chart printed sideways) and look again
async function symTurn() {
  const pat = CF.pat; if (!pat || !PV || !PV.doc) return; pat.rot = pat.rot || {}; pat.rot[CF.page] = ((pat.rot[CF.page] || 0) + 90) % 360; if (!pat.rot[CF.page]) delete pat.rot[CF.page]; if (pat.cf) delete pat.cf[CF.page]; if (PV.boxes) delete PV.boxes[CF.page]; save();
  CF.stage = 'load'; cfBody(); await new Promise(r => setTimeout(r, 30));
  CF.cv = await cfPageCanvas(); CF.lum = cfLum(CF.cv); CF.det = null; CFC = null; const sy = symFind(CF.cv, CF.lum);
  if (sy.length) symStart(sy); else { CF.syms = []; CF.stage = 'none'; cfBody(); }
}
function symNext() { if (CF.symPieces.length > 1) { CF.stage = 'sympick'; cfBody(); } else symChoose(0); }
// put the pieces in the order they are worked into one chart: the app reads a right-side row from the right, so the first piece goes on the right.
// A chart that is drawn the other way round (right-side rows read left to right, in the order you work them) is mirrored.
function symAssemble(pieces, order, dir) {
  const used = order.map(e => ({ c: pieces[e.p], flip: e.flip, adj: e.adj || 0 }));
  // line the pieces up by where they sit on the printed page, not just by their bottom rows: a piece whose first round is empty (shaded) starts one row higher than its neighbours
  const bot = c => c.y0 + c.h * c.sy, ref = used.map(u => u.c).sort((a, b) => b.h - a.h)[0];
  used.forEach(u => { const d = Math.round((bot(ref) - bot(u.c)) / ref.sy); u.dy = (u.c !== ref && Math.abs(d) <= 3 ? d : 0) + u.adj; });
  const lo = Math.min(...used.map(u => u.dy)); used.forEach(u => { u.dy -= lo; });
  const H = Math.max(...used.map(u => u.c.h + u.dy));
  let cols = []; // each column: the source square of every row, bottom aligned
  used.forEach(({ c, flip, dy }) => { const idx = Array.from({ length: c.w }, (_, i) => i); (flip ? idx.reverse() : idx).forEach(i => cols.push({ c, i, dy })); });
  const blocks = []; let s = 0; used.forEach(u => { blocks.push(cols.slice(s, s + u.c.w)); s += u.c.w; });
  cols = dir === 'ltr' ? cols.slice().reverse() : blocks.reverse().flat();
  const W = cols.length, exist = new Uint8Array(W * H), srcs = new Array(W * H); let n = 0;
  cols.forEach(({ c, i, dy }, x) => { for (let r = 0; r < c.h; r++) { const j = c.h - 1 - r, y = H - 1 - r - dy; if (c.exist[j * c.w + i]) { exist[y * W + x] = 1; srcs[y * W + x] = { c, i, j }; n++; } } });
  const uniq = [...new Set(used.map(u => u.c))];
  return { w: W, h: H, n, exist, srcs, pieces: uniq, x0: Math.min(...uniq.map(u => u.x0)), y0: Math.min(...uniq.map(u => u.y0)), x1: Math.max(...uniq.map(u => u.x1)), y1: Math.max(...uniq.map(u => u.y1)) };
}
// cables: a printed cable is a slanted line across 2h squares (descending to the right = front, rising = back). Squares in the middle of
// the line carry a thin stroke that steps steadily up or down; the two end squares have it right on the grid line, so a run of steady
// strokes plus one square either side is one cable.
function symCables(lum, W, c) {
  const n = c.w * c.h, info = k => c.srcs ? { g: c.srcs[k].c, i: c.srcs[k].i, j: c.srcs[k].j } : { g: c, i: k % c.w, j: (k / c.w) | 0 };
  const stroke = (q, fx) => { // y (0..1) of the one thin dark stroke in a column of the square, else null
    const { g, i, j } = q, X = g.x0 + i * g.sx + fx * g.sx, Y = g.y0 + j * g.sy, a = Math.ceil(Y + .1 * g.sy), b = Math.floor(Y + .9 * g.sy); let runs = [], cur = null;
    for (let y = a; y <= b; y++) { let d = 0; for (let t = -1; t <= 1; t++) if (lum[y * W + Math.round(X) + t] < 150) d++; if (d >= 2) { if (cur) cur.e = y; else runs.push(cur = { s: y, e: y }); } else cur = null; }
    runs = runs.filter(q => q.s > a || q.e < b ? q.s > a && q.e < b : false); if (runs.length !== 1 || runs[0].e - runs[0].s + 1 > .3 * g.sy) return null; // a run touching the edge of the window is the grid line, not the stroke
     return ((runs[0].s + runs[0].e) / 2 - Y) / g.sy;
  };
  const prof = new Array(n).fill(null);
  for (let k = 0; k < n; k++) { if (!c.exist[k]) continue; const q = info(k), a = stroke(q, .25), m = stroke(q, .5), z = stroke(q, .75); if (a == null || m == null || z == null) continue; if (Math.abs(z - a) > .34 || Math.abs(z - a) < .02) continue; if (!((a <= m && m <= z) || (a >= m && m >= z))) continue; prof[k] = { a, z, up: z < a, x: q.g.x0 + q.i * q.g.sx, g: q.g, j: q.j }; }
  const list = [], runs = [];
  for (let r = 0; r < c.h; r++) for (let i = 0; i < c.w; i++) {
    const k = r * c.w + i; if (!prof[k] || (i > 0 && prof[k - 1] && prof[k - 1].up === prof[k].up && prof[k - 1].g === prof[k].g && Math.abs(prof[k - 1].z - prof[k].a) < .14)) continue;
    let e = i; while (e + 1 < c.w && prof[r * c.w + e + 1] && prof[r * c.w + e + 1].up === prof[k].up && prof[r * c.w + e + 1].g === prof[k].g && Math.abs(prof[r * c.w + e].z - prof[r * c.w + e + 1].a) < .14) e++;
    const d = e - i + 1, up = prof[k].up, first = prof[k], last = prof[r * c.w + e]; if (d < 2) continue;
    const dy = Math.abs(last.z - first.a), L0 = .84 * (d - .5) / Math.max(dy, .05); runs.push({ r, i, up, a: first.a, L0 });
  }
  const snap = L0 => [2, 4, 6, 8, 10, 12].reduce((p, q) => Math.abs(q - L0) < Math.abs(p - L0) ? q : p, 2), cnt = {}; runs.forEach(q => { const L = snap(q.L0); cnt[L] = (cnt[L] || 0) + 1; });
  const mode = +Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0]; // most cables on a page are the same size
  runs.forEach(q => {
    const L = mode && Math.abs(q.L0 - mode) <= 1.8 ? mode : snap(q.L0), h = L / 2, t0 = Math.round((((q.up ? .92 - q.a : q.a - .08) * L) / .84) - .25), lo = q.i - t0, hi = lo + L - 1;
    if (L < 4 || lo < 0 || hi >= c.w || !c.exist[q.r * c.w + lo] || !c.exist[q.r * c.w + hi]) return;
    if (list.some(z => z.r === q.r && z.lo <= hi && lo <= z.lo + z.L - 1)) return; // two cables can't share a square
    list.push({ r: q.r, lo, L, up: q.up });
  });
  return list;
}

// ---------- the cable review: every cable found, drawn on the picture, to move, resize, turn over, delete or add ----------
const symCabId = q => (q.up ? 'cb' : 'cf') + q.L / 2;
function symCabSync() { // the squares of the cables go into the fixes (other fixes stay)
  const S_ = CF.sym, c = S_.c; for (const k in S_.fix) if (/^c[fb]\d$/.test(S_.fix[k])) delete S_.fix[k];
  S_.cabs.forEach(q => { for (let t = q.lo; t < q.lo + q.L; t++) if (t >= 0 && t < c.w) S_.fix[q.r * c.w + t] = symCabId(q); });
}
function symCabView(el) {
  const w0 = el.querySelector('.sym-zoomwrap'), sl = w0 ? w0.scrollLeft : 0, st = w0 ? w0.scrollTop : 0;
  const S_ = CF.sym, cabs = S_.cabs, q = cabs[S_.cabSel], add = S_.cabAdd, by = {}; cabs.forEach(z => { const id = symCabId(z); by[id] = (by[id] || 0) + 1; });
  const btn = (a, t, d) => `<button class="btn sm" data-cf="symcab" data-a="${a}" ${d ? 'disabled' : ''}>${t}</button>`;
  el.innerHTML = `${symTop(symTotal())}<div class="cf-scroll"><div class="label" style="margin:2px 2px 8px"><b>${cabs.length}</b> cable${cabs.length === 1 ? '' : 's'} found${Object.keys(by).length ? ': ' + Object.keys(by).map(id => `${by[id]} × ${esc(SYMS.find(z => z.id === id).rs)}`).join(', ') : ''}. Tap a cable on the picture to select it, then move it, change its size, turn it over or delete it. Tap “Add a cable”, then a square, to add one that was missed.</div>
    <div class="sym-zoomwrap"><canvas id="cf-prev" class="cf-prev"></canvas></div>
    <div class="sym-fix"><span class="label">Zoom</span><button class="btn sm" data-cf="symzoom" data-d="-1" aria-label="Zoom out">−</button><button class="btn sm" data-cf="symzoom" data-d="1" aria-label="Zoom in">+</button></div>
    <div class="sym-cab">${q ? `<div class="label" style="margin:0 0 6px"><b>${esc(SYMS.find(z => z.id === symCabId(q)).label)}</b> · row ${q.r + 1} from the top of the picture, squares ${q.lo + 1}–${q.lo + q.L}</div>
      <div class="sym-fix">${btn('left', '◀ Move', q.lo <= 0)}${btn('right', 'Move ▶', q.lo + q.L >= S_.c.w)}${btn('shorter', 'Shorter', q.L <= 2)}${btn('longer', 'Longer', q.L >= 12)}${btn('flip', q.up ? 'Make it a front cable' : 'Make it a back cable')}${btn('del', 'Delete')}</div>` : '<div class="label" style="margin:0 0 6px">No cable selected.</div>'}
      <div class="sym-fix"><button class="btn sm ${add ? 'dark' : ''}" data-cf="symcab" data-a="addtog">${add ? 'Tap a square…' : 'Add a cable'}</button>${add ? `<select data-symcabadd="L">${[2, 4, 6, 8, 10, 12].map(L => `<option value="${L}" ${add.L === L ? 'selected' : ''}>${L} squares</option>`).join('')}</select><select data-symcabadd="up"><option value="0" ${add.up ? '' : 'selected'}>Front</option><option value="1" ${add.up ? 'selected' : ''}>Back</option></select>` : ''}</div></div>
    <div class="btns"><button class="btn dark" data-cf="symcab" data-a="done">Done</button></div></div>`;
  symPaint(); const w1 = el.querySelector('.sym-zoomwrap'); if (w1 && w0) { w1.scrollLeft = sl; w1.scrollTop = st; }
}
function symCabAt(q) { const c = CF.sym.c, r = (q / c.w) | 0, col = q % c.w; return CF.sym.cabs.findIndex(z => z.r === r && col >= z.lo && col < z.lo + z.L); }
document.addEventListener('click', e => {
  const cv = e.target.closest && e.target.closest('#cf-prev'); if (!cv || !CF || CF.stage !== 'symcabs' || !CF.sym.view) return;
  const r = cv.getBoundingClientRect(), V = CF.sym.view, px = V.bx + (e.clientX - r.left) / r.width * V.bw, py = V.by + (e.clientY - r.top) / r.height * V.bh, c = CF.sym.c;
  for (let q = 0; q < c.w * c.h; q++) {
    if (CF.sym.g.ids[q] === 255) continue; const s = c.srcs ? c.srcs[q] : { c, i: q % c.w, j: (q / c.w) | 0 }, g = s.c, X = g.x0 + s.i * g.sx, Y = g.y0 + s.j * g.sy;
    if (!(px >= X && px < X + g.sx && py >= Y && py < Y + g.sy)) continue;
    const S_ = CF.sym, hit = symCabAt(q);
    if (S_.cabAdd && hit < 0) { const rr = (q / c.w) | 0, L = S_.cabAdd.L, lo = Math.max(0, Math.min(c.w - L, q % c.w)); if (!S_.cabs.some(z => z.r === rr && z.lo < lo + L && lo < z.lo + z.L)) { S_.cabs.push({ r: rr, lo, L, up: !!S_.cabAdd.up }); S_.cabSel = S_.cabs.length - 1; S_.cabAdd = null; symCabSync(); } }
    else if (hit >= 0) { S_.cabSel = hit; S_.cabAdd = null; }
    return cfBody();
  }
});
function symCabAct(a) {
  const S_ = CF.sym, q = S_.cabs[S_.cabSel], c = S_.c, clash = z => S_.cabs.some(o => o !== z && o.r === z.r && o.lo < z.lo + z.L && z.lo < o.lo + o.L);
  if (a === 'done') { S_.cabAdd = null; CF.stage = 'symlegend'; return cfBody(); }
  if (a === 'addtog') S_.cabAdd = S_.cabAdd ? null : { L: 6, up: false };
  else if (q) { const keep = { ...q };
    if (a === 'left') q.lo--; else if (a === 'right') q.lo++; else if (a === 'shorter') q.L -= 2; else if (a === 'longer') q.L += 2; else if (a === 'flip') q.up = !q.up;
    else if (a === 'del') { S_.cabs.splice(S_.cabSel, 1); S_.cabSel = -1; }
    if (a !== 'del' && (q.lo < 0 || q.lo + q.L > c.w || clash(q))) Object.assign(q, keep);
  }
  symCabSync(); cfBody();
}
function symChooseObj(c, name) {
  const lum = CF.lum || cfLum(CF.cv), o = CF.symOpts || { color: false }, g = symGroups(lum, CF.cv.width, c, !o.color);
  CF.sym = { c, g, sel: 0, name, round: !!CF.symRound, map: symDefaultMap(g, o), fix: {}, cabs: o.cables ? symCables(lum, CF.cv.width, c) : [], cabSel: -1, cabAdd: null, paint: null }; symCabSync(); CF.stage = 'symlegend'; cfBody();
}
function symChoose(i) { // one chart as drawn (mirrored if its right-side rows read left to right)
  const c0 = CF.syms[i], name = `${CF.pat.name} · p. ${CF.page}${CF.syms.length > 1 ? ' · chart ' + (i + 1) : ''}`;
  CF.symMode = 'one'; symChooseObj(CF.symDir === 'ltr' && !CF.symRound ? symAssemble([c0], [{ p: 0, flip: false }], 'ltr') : c0, name);
}
function symChooseMany() {
  if (!CF.symOrder.length) return; symChooseObj(symAssemble(CF.symPieces, CF.symOrder, CF.symRound ? 'rtl' : CF.symDir), `${CF.pat.name} · p. ${CF.page} · pieces ${CF.symOrder.map(e => symLetter(e.p)).join('')}`);
}
// the stitches offered for a group, narrowed by what the knitter said is on the chart
function symChoices(o, cur) {
  const ids = ['k', 'p', 'sl']; if (o.lace) ids.push('yo', 'k2tog', 'ssk', 'p2tog', 'ssp'); if (o.shape) ids.push('k2tog', 'ssk', 'p2tog', 'ssp', 'm1l', 'm1r', 'm1lp', 'm1rp', 'm1', 'gsr'); if (o.cables) ids.push('cf1', 'cb1', 'cf2', 'cb2', 'cf3', 'cb3', 'cf4', 'cb4', 'cf5', 'cb5', 'cf6', 'cb6');
  if (cur && !ids.includes(cur)) ids.push(cur); return SYM_STITCHES.filter(id => ids.includes(id));
}
// fixing single squares: pick a stitch, then tap the squares on the picture that were read wrongly
const FIXCOL = ['59,120,235', '30,160,110', '175,70,200', '230,170,20', '220,60,90', '20,170,190', '120,90,50', '90,90,200'];
const fixCol = id => FIXCOL[Math.max(0, SYM_STITCHES.indexOf(id)) % FIXCOL.length];
function symFixBar() {
  const S_ = CF.sym, n = Object.keys(S_.fix || {}).length, on = S_.paint != null, by = {}; Object.values(S_.fix || {}).forEach(id => { by[id] = (by[id] || 0) + 1; });
  const chips = Object.keys(by).map(id => `<button class="btn sm ${S_.selFix === id ? 'dark' : ''}" data-cf="symfixsel" data-id="${id}"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgb(${fixCol(id)});margin-right:6px"></i>${esc(SYMS.find(q => q.id === id).label)} · ${by[id]}</button>`).join('');
  return `<div class="sym-fix"><button class="btn sm ${on ? 'dark' : ''}" data-cf="symfixtog">${on ? 'Done fixing' : 'Fix single squares'}</button>${n ? `<button class="btn sm" data-cf="symfixclear">Undo all ${n} fix${n === 1 ? '' : 'es'}</button>` : ''}${chips ? `<div style="flex:1 1 100%;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${chips}</div>` : ''}
    ${on ? `<span class="label" style="margin-left:auto">Zoom</span><button class="btn sm" data-cf="symzoom" data-d="-1" aria-label="Zoom out">−</button><button class="btn sm" data-cf="symzoom" data-d="1" aria-label="Zoom in">+</button>` : ''}${on ? `<label class="field" style="flex:1 1 100%;margin:8px 0 0"><span>Tap a square on the picture to make it this stitch (tap it again to undo)</span><select data-symfix>${SYM_STITCHES.filter(id => !/^c[fb]\d$/.test(id)).map(id => `<option value="${id}" ${S_.paint === id ? 'selected' : ''}>${esc(SYMS.find(q => q.id === id).label)}</option>`).join('')}</select></label>` : `<span class="label" style="margin-left:6px">${n ? 'Squares you fixed are coloured by their stitch.' : 'Wrong squares in a group? Fix them one by one.'}</span>`}</div>`;
}
function symView(el) {
  const o = CF.symOpts || {};
  if (CF.stage === 'symcabs') return symCabView(el);
  if (CF.stage === 'symtype') {
    const chk = (k, t, d) => `<label class="sym-opt ${o[k] ? 'on' : ''}"><input type="checkbox" data-symopt="${k}" ${o[k] ? 'checked' : ''}><span><b>${t}</b><em>${d}</em></span></label>`;
    el.innerHTML = `${symTop(1)}<div class="cf-scroll"><div class="label" style="margin:2px 2px 8px">I found ${CF.syms.length === 1 ? 'a chart' : CF.syms.length + ' charts'} on page ${CF.page}. Is the page the right way up?</div><canvas id="cf-prev" class="cf-prev"></canvas>
      ${PV && PV.doc ? `<button class="btn sm" data-cf="symturn" style="margin-bottom:6px">⟳ Turn the page</button>` : ''}
      <h3 class="sym-h">What is on this chart?</h3><div class="label" style="margin:0 2px 8px">Tick everything the chart's key shows. Knit and purl are always there.</div>
      ${chk('color', 'Colorwork', 'more than one yarn colour')}${chk('cables', 'Cables', 'stitches crossed over each other')}${chk('lace', 'Lace', 'yarn overs with decreases')}${chk('shape', 'Shaping', 'increases and decreases')}
      <h3 class="sym-h">How is it worked?</h3>
      <label class="sym-opt ${!CF.symRound ? 'on' : ''}"><input type="radio" name="symround" data-symround="0" ${!CF.symRound ? 'checked' : ''}><span><b>Back and forth</b><em>right side rows read right to left, wrong side rows left to right</em></span></label>
      <label class="sym-opt ${CF.symRound ? 'on' : ''}"><input type="radio" name="symround" data-symround="1" ${CF.symRound ? 'checked' : ''}><span><b>In the round</b><em>every round read right to left</em></span></label>
      ${CF.symRound ? '' : `<h3 class="sym-h">Which way do right-side rows read?</h3>
      <label class="sym-opt ${CF.symDir !== 'ltr' ? 'on' : ''}"><input type="radio" name="symdir" data-symdir="rtl" ${CF.symDir !== 'ltr' ? 'checked' : ''}><span><b>Right to left</b><em>the usual: row 1 starts at the right edge of the chart</em></span></label>
      <label class="sym-opt ${CF.symDir === 'ltr' ? 'on' : ''}"><input type="radio" name="symdir" data-symdir="ltr" ${CF.symDir === 'ltr' ? 'checked' : ''}><span><b>Left to right</b><em>the chart is laid out in the order you work it, like the garment</em></span></label>`}
      <div class="btns" style="margin-top:12px"><button class="btn" data-cf="close">Cancel</button><button class="btn dark" data-cf="symnext">Next</button></div></div>`;
    return symPaint();
  }
  if (CF.stage === 'sympick') {
    const P = CF.symPieces, many = CF.symMode === 'many', ord = CF.symOrder;
    const sel = i => `<select data-symord="${i}">${P.map((q, k) => `<option value="${k}" ${ord[i].p === k ? 'selected' : ''}>${symLetter(k)} · ${q.w} wide</option>`).join('')}</select>`;
    const wide = many && ord.length ? ord.reduce((a, e) => a + P[e.p].w, 0) : 0;
    el.innerHTML = `${symTop(2)}<div class="cf-scroll"><div class="label" style="margin:2px 2px 10px">${P.length} piece${P.length === 1 ? '' : 's'} on this page, lettered on the picture. Follow one chart, or put pieces together to make the row you really work.</div><canvas id="cf-prev" class="cf-prev"></canvas>
      <div class="seg" style="margin-bottom:12px"><button class="${many ? '' : 'on'}" data-cf="symmode1">One chart</button><button class="${many ? 'on' : ''}" data-cf="symmodeN">Pieces in one row</button></div>
      ${many ? `<div class="label" style="margin:0 2px 8px">List the pieces in the order you work them across a right-side row. Add a piece again to use it twice (a sleeve, a raglan line). Mirror flips a piece for the other side.</div>
        <div class="sym-order">${ord.map((e, i) => `<div class="sym-ord"><b>${i + 1}</b>${sel(i)}<label class="sym-flip"><input type="checkbox" data-symflip="${i}" ${e.flip ? 'checked' : ''}> Mirror</label><button class="btn sm" data-cf="symordrm" data-i="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
        <button class="btn sm" data-cf="symordadd" style="margin:4px 0 8px">+ Add a piece</button>
        <div class="label" style="margin:0 2px 10px">${ord.length ? `The row is ${wide} squares wide.` : 'Add at least one piece.'}</div>
        <div class="btns"><button class="btn" data-cf="symtypeback">‹ Back</button><button class="btn dark" data-cf="symordgo" ${ord.length ? '' : 'disabled'}>Next</button></div>`
      : `<div class="sym-picks">${CF.syms.map((c, i) => `<button class="btn" data-cf="sympick" data-i="${i}"><b>Chart ${i + 1}</b> · ${c.w} × ${c.h}</button>`).join('')}</div><div class="btns"><button class="btn" data-cf="symtypeback">‹ Back</button></div>`}</div>`;
    return symPaint();
  }
  const S_ = CF.sym, p = CF.p, tmp = newChart('', 1, 1, true, chPalette(p)), ncol = Math.max(4, chPalette(p).length), many = S_.g.groups.length;
  const card = (q, k) => `<div class="sym-g ${k === S_.sel ? 'on' : ''} ${o.color ? '' : 'nocol'}" data-cf="symsel" data-k="${k}"><img src="${symThumbURL(q.mean)}" alt="" width="40" height="40"><div class="sym-n"><b>${q.n}</b> squares</div>
      <label class="field"><span>Stitch</span><select data-sym="st" data-k="${k}">${symChoices(o, S_.map[k].sym).map(id => `<option value="${id}" ${S_.map[k].sym === id ? 'selected' : ''}>${esc(SYMS.find(s => s.id === id).label)}</option>`).join('')}</select></label>
      ${o.color ? `<label class="field"><span>Colour</span><select data-sym="co" data-k="${k}">${Array.from({ length: ncol }, (_, i) => `<option value="${i}" ${S_.map[k].col === i ? 'selected' : ''}>${esc(chColName(p, tmp, i))}</option>`).join('')}</select></label>` : ''}</div>`;
  const order = S_.g.groups.map((q, k) => k), big = order.filter(k => S_.g.groups[k].n >= 3 || k === S_.sel || (S_.g.groups[k].sym && S_.g.groups[k].sym !== 'k')), small = order.filter(k => !big.includes(k));
  el.innerHTML = `${symTop(symTotal())}<div class="cf-scroll"><div class="label" style="margin:2px 2px 8px">${S_.c.w} × ${S_.c.h} squares, ${S_.c.w * S_.c.h - S_.c.n} of them outside the shape. I sorted the marks into ${many} group${many === 1 ? '' : 's'}${o.color ? '' : ' (colours ignored)'}. Say what each one means; tap a group to see where it is.</div>
    <div class="sym-zoomwrap"><canvas id="cf-prev" class="cf-prev"></canvas></div>
    ${symFixBar()}
    <div class="label" style="margin:12px 2px 6px"><b>How the chart will look.</b> Check that the pieces line up row for row.</div><div class="sym-zoomwrap" style="max-height:none"><canvas id="sym-chartprev" style="display:block"></canvas></div>
    ${S_.c.srcs && CF.symOrder.length > 1 ? `<div class="label" style="margin:8px 2px 4px">A piece sitting a row too high or low? Move it. This sorts the marks again, so do it before the groups and fixes below.</div>${new Set(CF.symOrder.map(e => CF.symPieces[e.p].h)).size > 1 ? `<div class="label" style="margin:0 2px 6px"><b>The pieces have different numbers of rows</b> (${[...new Set(CF.symOrder.map(e => e.p))].map(p => symLetter(p) + ' ' + CF.symPieces[p].h).join(', ')}). Shorter ones are lined up at the bottom; if one belongs a row higher, move it.</div>` : ''}<div class="sym-fix">${CF.symOrder.map((e, i) => `<span class="sym-shift">${symLetter(e.p)}${CF.symOrder.length > 1 && CF.symOrder.filter(z => z.p === e.p).length > 1 ? ' (' + (i + 1) + ')' : ''} <button class="btn sm" data-cf="symshift" data-i="${i}" data-d="1" aria-label="Move piece up">▲</button><button class="btn sm" data-cf="symshift" data-i="${i}" data-d="-1" aria-label="Move piece down">▼</button>${e.adj ? ` <em class="label">${e.adj > 0 ? '+' : ''}${e.adj}</em>` : ''}</span>`).join('')}</div>` : ''}
    <div class="sym-groups">${big.map(k => card(S_.g.groups[k], k)).join('')}</div>
    ${small.length ? `<details class="sym-small"><summary>${small.length} smaller group${small.length === 1 ? '' : 's'} (${small.reduce((a, k) => a + S_.g.groups[k].n, 0)} squares) · I left them as they were guessed</summary><div class="sym-groups">${small.map(k => card(S_.g.groups[k], k)).join('')}</div></details>` : ''}
    ${o.cables ? `<button class="btn" style="width:100%;margin:4px 0 12px" data-cf="symcabs">Review the ${S_.cabs.length} cable${S_.cabs.length === 1 ? '' : 's'} I found</button>` : ''}
    <label class="field"><span>Chart name</span><input id="sym-name" value="${esc(S_.name)}"></label>
    <div class="btns"><button class="btn" data-cf="${CF.symPieces.length > 1 ? 'symback' : 'symtypeback'}">‹ Back</button><button class="btn dark" data-cf="symmake">Make the chart</button></div></div>`;
  symPaint(); symChartPreview();
}
// the chart as it will be made, drawn from the groups and fixes, so a piece that sits a row off shows before you commit
function symChartPreview() {
  const cv = $('#sym-chartprev'); if (!cv || !CF.sym) return; const S_ = CF.sym, c = S_.c, o = CF.symOpts, pal = chPalette(CF.p), box = cv.parentElement;
  const cs = Math.max(4, Math.min(22, Math.floor((box.clientWidth - 2) / c.w))), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = c.w * cs + 'px'; cv.style.height = c.h * cs + 'px'; cv.width = c.w * cs * dpr; cv.height = c.h * cs * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, c.w * cs, c.h * cs);
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) {
    const id = S_.g.ids[j * c.w + i], X = i * cs, Y = j * cs; if (id === 255) { drawSym(x, 'ns', X, Y, cs, '#222433'); continue; }
    const col = o.color ? pal[S_.map[id].col] || '#fff' : '#f8f4ec'; x.fillStyle = col; x.fillRect(X, Y, cs, cs); drawSym(x, (S_.fix && S_.fix[j * c.w + i]) || S_.map[id].sym, X, Y, cs, lum(col) < 140 ? '#ffffff' : '#222433');
  }
  if (cs >= 6) { x.strokeStyle = 'rgba(80,70,50,.28)'; x.lineWidth = 1; x.beginPath(); for (let i = 0; i <= c.w; i++) { x.moveTo(i * cs + .5, 0); x.lineTo(i * cs + .5, c.h * cs); } for (let j = 0; j <= c.h; j++) { x.moveTo(0, j * cs + .5); x.lineTo(c.w * cs, j * cs + .5); } x.stroke(); }
}
// the page with the chart(s) boxed; on the legend screen the chosen group's squares are tinted
function symPaint() {
  const cv = $('#cf-prev'); if (!cv) return; const src = CF.cv, picking = CF.stage === 'sympick' || CF.stage === 'symtype', c = picking ? null : CF.sym.c;
  const all = CF.syms.length ? CF.syms : [c];
  const box = picking ? { x0: Math.min(...all.map(q => q.x0)), y0: Math.min(...all.map(q => q.y0)), x1: Math.max(...all.map(q => q.x1)), y1: Math.max(...all.map(q => q.y1)) } : c;
  const pad = 14, bx = Math.max(0, box.x0 - pad), by = Math.max(0, box.y0 - pad), bw = Math.min(src.width - bx, box.x1 - box.x0 + 2 * pad), bh = Math.min(src.height - by, box.y1 - box.y0 + 2 * pad);
  const fixing = !picking && (CF.sym.paint != null || CF.stage === 'symcabs'), wcss = fixing ? Math.min(cv.parentElement.clientWidth * (CF.sym.zoom || 3.2), 3200) : Math.min(cv.parentElement.clientWidth, 560), sc = Math.min(wcss / bw, (fixing ? 4000 : 520) / bh), dpr = Math.min(fixing ? 1.5 : 2, window.devicePixelRatio || 1);
  cv.style.width = Math.round(bw * sc) + 'px'; cv.style.height = Math.round(bh * sc) + 'px'; cv.width = Math.round(bw * sc * dpr); cv.height = Math.round(bh * sc * dpr);
  const x = cv.getContext('2d'), k = sc * dpr; x.drawImage(src, bx, by, bw, bh, 0, 0, cv.width, cv.height); if (!picking) CF.sym.view = { bx, by, bw, bh };
  const frame = (q, label, col) => { x.strokeStyle = col || '#ed6c34'; x.lineWidth = 2 * dpr; x.strokeRect((q.x0 - bx) * k, (q.y0 - by) * k, (q.x1 - q.x0) * k, (q.y1 - q.y0) * k); if (label) { x.fillStyle = col || '#ed6c34'; x.font = `700 ${14 * dpr}px system-ui`; x.fillText(label, (q.x0 - bx) * k + 4 * dpr, (q.y0 - by) * k + 16 * dpr); } };
  if (picking) { if (CF.stage === 'sympick' && CF.symMode === 'many') CF.symPieces.forEach((q, i) => frame(q, symLetter(i))); else if (CF.stage === 'sympick') CF.syms.forEach((q, i) => frame(q, 'Chart ' + (i + 1))); else CF.symPieces.forEach(q => frame(q, '', '#ed6c34')); return; }
  (c.pieces || [c]).forEach(q => frame(q)); const ids = CF.sym.g.ids; x.fillStyle = 'rgba(237,108,52,.42)';
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) if (CF.stage === 'symcabs') { /* cables stage: no group tint */ } else if (CF.sym.selFix ? CF.sym.fix[j * c.w + i] === CF.sym.selFix : (ids[j * c.w + i] === CF.sym.sel && !CF.sym.fix[j * c.w + i])) {
    const s = c.srcs ? c.srcs[j * c.w + i] : { c, i, j }, g = s.c; x.fillRect((g.x0 + s.i * g.sx - bx) * k, (g.y0 + s.j * g.sy - by) * k, g.sx * k, g.sy * k);
  }
  for (const q in CF.sym.fix || {}) { const id = CF.sym.fix[q], s = c.srcs ? c.srcs[q] : { c, i: q % c.w, j: (q / c.w) | 0 }, g = s.c, X = (g.x0 + s.i * g.sx - bx) * k, Y = (g.y0 + s.j * g.sy - by) * k; if (CF.sym.selFix === id) continue; x.fillStyle = `rgba(${fixCol(id)},.45)`; x.fillRect(X, Y, g.sx * k, g.sy * k); if (g.sx * k > 14) { x.fillStyle = '#fff'; x.fillRect(X + g.sx * k * .12, Y + g.sy * k * .12, g.sx * k * .76, g.sy * k * .76); x.fillStyle = `rgba(${fixCol(id)},.35)`; x.fillRect(X + g.sx * k * .12, Y + g.sy * k * .12, g.sx * k * .76, g.sy * k * .76); drawSym(x, id, X, Y, g.sx * k, `rgb(${fixCol(id)})`); } }
  if (CF.stage === 'symcabs' && CF.sym.cabs[CF.sym.cabSel]) { const q = CF.sym.cabs[CF.sym.cabSel]; x.strokeStyle = '#ed6c34'; x.lineWidth = 3 * dpr;
    for (let t = q.lo; t < q.lo + q.L; t++) { const kk = q.r * c.w + t, s = c.srcs ? c.srcs[kk] : { c, i: t, j: q.r }, g = s.c; x.strokeRect((g.x0 + s.i * g.sx - bx) * k, (g.y0 + s.j * g.sy - by) * k, g.sx * k, g.sy * k); } }
}
function symMake() {
  const S_ = CF.sym, c = S_.c, p = CF.p, pat = CF.pat, ids = S_.g.ids, W = CF.cv.width, H = CF.cv.height;
  const ch = newChart($('#sym-name').value.trim() || S_.name, c.w, c.h, !!S_.round, chPalette(p));
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) {
    const r = c.h - 1 - j, id = ids[j * c.w + i];
    if (id === 255) { ch.sym[r][i] = 'ns'; ch.col[r][i] = 0; } else { ch.sym[r][i] = (S_.fix && S_.fix[j * c.w + i]) || S_.map[id].sym; ch.col[r][i] = S_.map[id].col; }
  }
  if (!c.srcs) ch.src = { pat: pat.id, page: CF.page, geo: { fx0: c.x0 / W, fy0: c.y0 / H, fx1: c.x1 / W, fy1: c.y1 / H, w: c.w, h: c.h, i: S_.i } }; // a chart put together from pieces has no single box on the page
  else { // pieces put together: remember where on the page each square came from, so the overlay can lay the printed page back over it
    const ps = c.pieces || [], cells = []; for (let k = 0; k < c.w * c.h; k++) { const s = c.srcs[k], pi = s ? ps.indexOf(s.c) : -1; cells.push(pi, pi < 0 ? 0 : s.i, pi < 0 ? 0 : s.j); }
    ch.src = { pat: pat.id, page: CF.page, pieces: ps.map(g => [+(g.x0 / W).toFixed(5), +(g.y0 / H).toFixed(5), +(g.sx / W).toFixed(6), +(g.sy / H).toFixed(6)]), cells };
  }
  ch.from = { pat: pat.id, page: CF.page }; p.charts = p.charts || []; p.charts.push(ch);
  pat.sc = pat.sc || {}; (pat.sc[CF.page] = pat.sc[CF.page] || []).push(ch.id);
  save(); const pid = p.id; followClose(); followChartOpen(pid, ch.id);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cf]'); if (!b || !CF) return; const k = b.dataset.cf;
  if (k === 'sympick') return symChoose(+b.dataset.i);
  if (k === 'symback') { CF.stage = 'sympick'; return cfBody(); }
  if (k === 'symtypeback') { CF.stage = 'symtype'; return cfBody(); }
  if (k === 'symnext') return symNext();
  if (k === 'symmode1') { CF.symMode = 'one'; return cfBody(); }
  if (k === 'symmodeN') { CF.symMode = 'many'; return cfBody(); }
  if (k === 'symshift') { const e = CF.symOrder[+b.dataset.i]; e.adj = (e.adj || 0) + +b.dataset.d; return symChooseMany(); }
  if (k === 'symordadd') { CF.symOrder.push({ p: 0, flip: false }); return cfBody(); }
  if (k === 'symordrm') { CF.symOrder.splice(+b.dataset.i, 1); return cfBody(); }
  if (k === 'symordgo') return symChooseMany();
  if (k === 'symturn') return symTurn();
  if (k === 'symfixtog') { CF.sym.paint = CF.sym.paint == null ? (CF.sym.paint0 || 'p') : null; return cfBody(); }
  if (k === 'symcabs') { CF.sym.paint = null; CF.sym.cabSel = CF.sym.cabs.length ? 0 : -1; CF.stage = 'symcabs'; return cfBody(); }
  if (k === 'symcab') return symCabAct(b.dataset.a);
  if (k === 'symzoom') { const w = $('.sym-zoomwrap'), cx = w ? (w.scrollLeft + w.clientWidth / 2) / w.scrollWidth : 0, cy = w ? (w.scrollTop + w.clientHeight / 2) / w.scrollHeight : 0; CF.sym.zoom = Math.max(1, Math.min(7, +((CF.sym.zoom || 3.2) * (b.dataset.d > 0 ? 1.4 : 1 / 1.4)).toFixed(2))); symPaint(); if (w) { w.scrollLeft = cx * w.scrollWidth - w.clientWidth / 2; w.scrollTop = cy * w.scrollHeight - w.clientHeight / 2; } return; }
  if (k === 'symfixclear') { CF.sym.fix = {}; CF.sym.selFix = null; return cfBody(); }
  if (k === 'symfixsel') { CF.sym.selFix = CF.sym.selFix === b.dataset.id ? null : b.dataset.id; const fb = document.querySelector('.sym-fix'); if (fb) fb.outerHTML = symFixBar(); return symPaint(); }
  if (k === 'symmake') return symMake();
  if (k === 'symmenu') { if (!confirm('Read this page again as a symbol chart? The squares I read so far (and your Check fixes) for this page are dropped. Charts already made from it are kept.')) return; closeDialog(); delete CF.pat.cf[CF.page]; CF.cf = null; CF.stage = 'load'; cfBody(); return cfRedetect(); }
  if (k === 'symmode') { closeDialog(); CF.lum = CF.lum || cfLum(CF.cv); return symBegin(); }
  if (k === 'symsel') { if (e.target.closest('select')) return; CF.sym.sel = +b.dataset.k; CF.sym.selFix = null; { const fb = document.querySelector('.sym-fix'); if (fb) fb.outerHTML = symFixBar(); } document.querySelectorAll('.sym-g').forEach((el, i) => el.classList.toggle('on', i === CF.sym.sel)); return symPaint(); }
});
document.addEventListener('click', e => { // tap a square on the legend picture while fixing
  const cv = e.target.closest && e.target.closest('#cf-prev'); if (!cv || !CF || !CF.sym || CF.sym.paint == null || !CF.sym.view) return;
  const r = cv.getBoundingClientRect(), V = CF.sym.view, px = V.bx + (e.clientX - r.left) / r.width * V.bw, py = V.by + (e.clientY - r.top) / r.height * V.bh, c = CF.sym.c;
  for (let q = 0; q < c.w * c.h; q++) {
    if (CF.sym.g.ids[q] === 255) continue; const s = c.srcs ? c.srcs[q] : { c, i: q % c.w, j: (q / c.w) | 0 }, g = s.c, X = g.x0 + s.i * g.sx, Y = g.y0 + s.j * g.sy;
    if (px >= X && px < X + g.sx && py >= Y && py < Y + g.sy) { if (CF.sym.fix[q] === CF.sym.paint) delete CF.sym.fix[q]; else CF.sym.fix[q] = CF.sym.paint; symPaint(); const b = document.querySelector('.sym-fix'); if (b) b.outerHTML = symFixBar(); return; }
  }
});
document.addEventListener('change', e => {
  const sca = e.target.closest('[data-symcabadd]'); if (sca && CF && CF.sym && CF.sym.cabAdd) { CF.sym.cabAdd[sca.dataset.symcabadd] = sca.dataset.symcabadd === 'L' ? +sca.value : sca.value === '1'; return; }
  const sf0 = e.target.closest('[data-symfix]'); if (sf0 && CF && CF.sym) { CF.sym.paint = sf0.value; CF.sym.paint0 = sf0.value; return; }
  const so = e.target.closest('[data-symopt]'); if (so && CF && CF.symOpts) { CF.symOpts[so.dataset.symopt] = so.checked; so.closest('.sym-opt').classList.toggle('on', so.checked); return; }
  const sd = e.target.closest('[data-symdir]'); if (sd && CF) { CF.symDir = sd.dataset.symdir; document.querySelectorAll('.sym-opt input[name=symdir]').forEach(i => i.closest('.sym-opt').classList.toggle('on', i.checked)); return; }
  const so2 = e.target.closest('[data-symord]'); if (so2 && CF) { CF.symOrder[+so2.dataset.symord].p = +so2.value; return cfBody(); }
  const sf = e.target.closest('[data-symflip]'); if (sf && CF) { CF.symOrder[+sf.dataset.symflip].flip = sf.checked; return; }
  const sr = e.target.closest('[data-symround]'); if (sr && CF) { CF.symRound = sr.dataset.symround === '1'; return cfBody(); }
  const s = e.target.closest('[data-sym]'); if (!s || !CF || !CF.sym) return; const m = CF.sym.map[+s.dataset.k];
  if (s.dataset.sym === 'st') m.sym = s.value; else m.col = +s.value;
});

// first guess at every group: blank squares are the main colour, each other mark is the next colour unless it looks like a stitch
function symDefaultMap(g, o) {
  let nxt = 1;
  return g.groups.map(q => {
    if (o && !o.color) { // no colorwork: every square is the one colour, and a mark that stood for a second colour is most likely a purl
      let sy = q.sym || 'k'; const lace = ['yo'], dec = ['k2tog', 'ssk'], inc = ['m1l', 'm1r'];
      if (lace.includes(sy) && !o.lace) sy = 'k'; if (dec.includes(sy) && !o.lace && !o.shape) sy = 'k'; if (inc.includes(sy) && !o.shape) sy = 'k';
      if (sy === 'k' && q.col > 0) sy = 'p';
      return { sym: sy, col: 0 };
    }
    const blank = q.mean.every(v => v < .02); return q.sym && q.sym !== 'k' ? { sym: q.sym, col: 0 } : { sym: 'k', col: blank ? 0 : Math.min(nxt++, 3) };
  });
}
// the setup wizard: one symbol chart on the page → make the app chart straight away from the guesses (the follower's legend step can correct them)
function symAutoChart(p, pat, page, cv, lum, c, o, idx) {
  const g = symGroups(lum, cv.width, c), map = symDefaultMap(g), W = cv.width, H = cv.height, ch = newChart(o.name, c.w, c.h, o.round, o.pal);
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) { const r = c.h - 1 - j, id = g.ids[j * c.w + i]; if (id === 255) { ch.sym[r][i] = 'ns'; ch.col[r][i] = 0; } else { ch.sym[r][i] = map[id].sym; ch.col[r][i] = map[id].col; } }
  ch.src = { pat: pat.id, page, geo: { fx0: c.x0 / W, fy0: c.y0 / H, fx1: c.x1 / W, fy1: c.y1 / H, w: c.w, h: c.h, i: idx || 0 } };
  pat.sc = pat.sc || {}; (pat.sc[page] = pat.sc[page] || []).push(ch.id);
  return { chart: ch, unsure: 0, sym: true };
}
