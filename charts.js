// ---------- stitch & colorwork charts ----------
// Data: ch = { id, name, w, h, round, colors[], sym[r][c], col[r][c], done, col(cursor) }
// r = 0 is chart row 1 (bottom). c = 0 is the leftmost column on screen.
const SYMS = [
  { id: 'k', label: 'Knit', rs: 'k', ws: 'p' },
  { id: 'p', label: 'Purl', rs: 'p', ws: 'k' },
  { id: 'yo', label: 'Yarn over', rs: 'yo', ws: 'yo' },
  { id: 'k2tog', label: 'K2tog (leans right)', rs: 'k2tog', ws: 'p2tog' },
  { id: 'ssk', label: 'SSK (leans left)', rs: 'ssk', ws: 'ssp' },
  { id: 'm1', label: 'Make 1', rs: 'm1', ws: 'm1' },
  { id: 'm1l', label: 'Make 1 left (M1-L)', rs: 'M1-L', ws: 'M1-L' },
  { id: 'm1r', label: 'Make 1 right (M1-R)', rs: 'M1-R', ws: 'M1-R' },
  { id: 'sl', label: 'Slip', rs: 'sl1', ws: 'sl1 wyif' },
  { id: 'p2tog', label: 'P2tog', rs: 'p2tog', ws: 'k2tog' },
  { id: 'ssp', label: 'SSP', rs: 'ssp', ws: 'ssk' },
  { id: 'm1lp', label: 'Make 1 left, purled (M1-Lp)', rs: 'M1-Lp', ws: 'M1-Lp' },
  { id: 'm1rp', label: 'Make 1 right, purled (M1-Rp)', rs: 'M1-Rp', ws: 'M1-Rp' },
  { id: 'gsr', label: 'German short row (GSR)', rs: 'GSR', ws: 'GSR' },
  // cables: one square per stitch it crosses; a 3/3 cable (C3F) is six squares of the same symbol
  ...[1, 2, 3, 4, 5, 6].flatMap(h => [{ id: 'cf' + h, label: `Cable ${h}/${h} front (C${h}F, ${2 * h} sts)`, rs: `C${h}F`, ws: `C${h}F`, span: 2 * h, dir: 'f' }, { id: 'cb' + h, label: `Cable ${h}/${h} back (C${h}B, ${2 * h} sts)`, rs: `C${h}B`, ws: `C${h}B`, span: 2 * h, dir: 'b' }]),
  { id: 'ns', label: 'No stitch', rs: '', ws: '' }
];
const DEFAULT_COLORS = ['#f8f4ec', '#222433', '#7c94f8', '#f5bb49', '#ed6c34', '#de76b9', '#367272', '#4b1434']; // cream, black, blue, yellow, red, pink, phthalo, aubergine
const LETTERS = 'ABCDEFGH';
const MG = { l: 34, r: 34, t: 8, b: 26 };

// the yarn colours a project uses (set in setup or Details); a new chart starts with them as colours A, B, C…
// a yarn held together with an earlier coloured one is the same strand, so it doesn't take a letter of its own
const chPalette = p => { const out = []; (p.yarns || []).forEach(y => { if (y.color && !out.some(o => (y.held || []).includes(o.id))) out.push(y); }); return out.slice(0, 8); };
const yarnLabel = (p, y) => [y, ...(y.held || []).map(id => (p.yarns || []).find(x => x.id === id)).filter(Boolean)].map(x => (x.name || '').trim()).filter(Boolean).join(' + ');
const chYarnName = (p, ch, i) => { const y = ch.yarns && ch.yarns[i] && (p.yarns || []).find(x => x.id === ch.yarns[i]); return y ? yarnLabel(p, y) : ''; };
const chColName = (p, ch, i) => 'Color ' + LETTERS[i] + (chYarnName(p, ch, i) ? ' · ' + chYarnName(p, ch, i) : '');
function chSyncYarns(p) { // keep chart colours that were taken from a yarn in step with that yarn
  (p.charts || []).forEach(ch => (ch.yarns || []).forEach((id, i) => { if (!id) return; const y = (p.yarns || []).find(x => x.id === id); if (!y) ch.yarns[i] = null; else if (y.color) ch.colors[i] = y.color; }));
}
function newChart(name, w, h, round, pal) {
  const colors = [...DEFAULT_COLORS], yarns = Array(8).fill(null); (pal || []).slice(0, 8).forEach((y, i) => { colors[i] = y.color; yarns[i] = y.id; });
  return { id: uid(), name, w, h, round, colors, yarns, sym: Array.from({ length: h }, () => Array(w).fill('k')), col: Array.from({ length: h }, () => Array(w).fill(0)), done: 0, col_: 0 };
}
function resizeChart(ch, w, h) { // anchored bottom-right, since charts start at the bottom right
  const sym = Array.from({ length: h }, () => Array(w).fill('k')), col = Array.from({ length: h }, () => Array(w).fill(0));
  for (let r = 0; r < Math.min(h, ch.h); r++) for (let d = 0; d < Math.min(w, ch.w); d++) { sym[r][w - 1 - d] = ch.sym[r][ch.w - 1 - d]; col[r][w - 1 - d] = ch.col[r][ch.w - 1 - d]; }
  ch.marks = (ch.marks || []).filter(m => m.r < h && m.x < w); ch.w = w; ch.h = h; ch.sym = sym; ch.col = col; ch.done = Math.min(ch.done, h * 1000); ch.col_ = Math.min(ch.col_, w - 1);
}
// Float marks: ch.marks = [{ k, r, x }]. r is the row counted from the bottom (0 = row 1) and x counts from the right edge, so resizing keeps them in place.
//   'catch'  : the float is caught on one stitch; x is that stitch's column from the right (0 = the rightmost stitch).
//   'ladder' : a ladderback jacquard stitch sits between two stitches of that row; x is how many stitches lie to the right of the gap (1 .. w-1).
const FMARKS = { catch: { name: 'Catch float', color: '#367272' }, ladder: { name: 'Ladderback', color: '#de76b9' } };
// each kind has a default colour; a chart can pick its own in ch.mcol
const markColor = (ch, k) => ((ch.mcol || {})[k]) || (FMARKS[k] || FMARKS.catch).color;
// o: { x0, y0, cs, iL, jT, cols, rows } - where the chart's left column / top row land on the canvas, and which part of the chart is showing
function chPaintMarks(x, ch, o) {
  const X = c => o.x0 + (c - o.iL) * o.cs, Y = j => o.y0 + (j - o.jT) * o.cs;
  (ch.marks || []).forEach(m => {
    const f = { color: markColor(ch, m.k) }, j = ch.h - 1 - m.r; if (j < o.jT || j >= o.jT + o.rows) return;
    x.save(); x.lineCap = 'round';
    if (m.k === 'ladder') {
      const bx = X(ch.w - m.x); if (bx < o.x0 - 1 || bx > o.x0 + o.cols * o.cs + 1) { x.restore(); return; }
      const y0 = Y(j) + o.cs * .12, y1 = Y(j + 1) - o.cs * .12;
      x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.moveTo(bx, y0); x.lineTo(bx, y1); x.stroke();
      x.strokeStyle = f.color; x.lineWidth = 3.5; x.beginPath(); x.moveTo(bx, y0); x.lineTo(bx, y1); x.stroke();
    } else {
      const c = ch.w - 1 - m.x; if (c < o.iL || c >= o.iL + o.cols) { x.restore(); return; }
      const cx = X(c) + o.cs / 2, cy = Y(j) + o.cs / 2, rad = Math.max(3, o.cs * .3);
      x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.stroke();
      x.strokeStyle = f.color; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.stroke();
      x.fillStyle = f.color; x.beginPath(); x.arc(cx, cy, Math.max(1.5, rad * .32), 0, 7); x.fill();
    }
    x.restore();
  });
}
const isRS = (ch, r) => ch.round || r % 2 === 0;
const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };

function drawSym(x, id, X, Y, s, ink) {
  x.save(); x.strokeStyle = ink; x.fillStyle = ink; x.lineWidth = Math.max(1.5, s / 14); x.lineCap = 'round';
  const m = s * 0.22, cx = X + s / 2, cy = Y + s / 2;
  if (id === 'p') { x.beginPath(); x.arc(cx, cy, s * 0.13, 0, 7); x.fill(); }
  else if (id === 'yo') { x.beginPath(); x.arc(cx, cy, s * 0.22, 0, 7); x.stroke(); }
  else if (id === 'k2tog') { x.beginPath(); x.moveTo(X + m, Y + s - m); x.lineTo(X + s - m, Y + m); x.stroke(); }
  else if (id === 'ssk') { x.beginPath(); x.moveTo(X + m, Y + m); x.lineTo(X + s - m, Y + s - m); x.stroke(); }
  else if (id === 'm1') { x.beginPath(); x.moveTo(cx, Y + m); x.lineTo(cx, Y + s - m); x.moveTo(X + m, cy); x.lineTo(X + s - m, cy); x.stroke(); }
  else if (id === 'm1l') { x.beginPath(); x.moveTo(X + m, Y + m); x.lineTo(X + s - m, Y + s - m); x.stroke(); x.beginPath(); x.arc(X + s * .3, Y + s * .78, s * .1, 0, 7); x.fill(); }
  else if (id === 'm1r') { x.beginPath(); x.moveTo(X + m, Y + s - m); x.lineTo(X + s - m, Y + m); x.stroke(); x.beginPath(); x.arc(X + s * .7, Y + s * .78, s * .1, 0, 7); x.fill(); }
  else if (id === 'gsr') { x.fillRect(X + s * .2, Y + s * .2, s * .6, s * .6); }
  else if (id === 'sl') { x.beginPath(); x.moveTo(X + m, Y + m); x.lineTo(cx, Y + s - m); x.lineTo(X + s - m, Y + m); x.stroke(); }
  else if (id === 'p2tog' || id === 'ssp') { x.beginPath(); id === 'p2tog' ? (x.moveTo(X + m, Y + s - m), x.lineTo(X + s - m, Y + m)) : (x.moveTo(X + m, Y + m), x.lineTo(X + s - m, Y + s - m)); x.stroke(); x.beginPath(); x.arc(cx, id === 'p2tog' ? Y + s * .8 : Y + s * .8, s * .09, 0, 7); x.fill(); }
  else if (id === 'm1lp' || id === 'm1rp') { x.beginPath(); id === 'm1rp' ? (x.moveTo(X + m, Y + s - m), x.lineTo(X + s - m, Y + m)) : (x.moveTo(X + m, Y + m), x.lineTo(X + s - m, Y + s - m)); x.stroke(); x.beginPath(); x.arc(cx, Y + s * .8, s * .1, 0, 7); x.fill(); x.beginPath(); x.arc(cx, Y + s * .2, s * .1, 0, 7); x.fill(); }
  else if (/^c[fb]\d$/.test(id)) { // a band across the squares with a slant: leaning up to the right is a front cable, down to the right a back cable
    x.beginPath(); x.moveTo(X, Y + m); x.lineTo(X + s, Y + m); x.moveTo(X, Y + s - m); x.lineTo(X + s, Y + s - m); x.stroke();
    x.beginPath(); id[1] === 'f' ? (x.moveTo(X + m, Y + s - m), x.lineTo(X + s - m, Y + m)) : (x.moveTo(X + m, Y + m), x.lineTo(X + s - m, Y + s - m)); x.stroke();
    if (s >= 40) { x.font = '600 ' + Math.round(s * .27) + 'px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(id[2], id[1] === 'f' ? X + s * .27 : X + s * .73, Y + s * .47); } }
  else if (id === 'ns') { x.fillStyle = '#d3cdbf'; x.fillRect(X, Y, s, s); x.strokeStyle = '#a6a198'; x.beginPath(); x.moveTo(X, Y + s); x.lineTo(X + s, Y); x.stroke(); }
  x.restore();
}
const iconCache = {};
function symIcon(id) {
  if (iconCache[id]) return iconCache[id];
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); drawSym(x, id, 0, 0, 64, '#222433');
  return iconCache[id] = c.toDataURL();
}

// ---------- list card on the project screen ----------
function chartsCard(p) {
  const list = (p.charts || []).map(ch => `<div class="list-item"><div><b>${esc(ch.name)}</b><div class="meta">${ch.w} sts × ${ch.h} rows · ${ch.round ? 'in the round' : 'flat'}</div></div>
    <div class="ch-btns"><button class="btn sm dark" data-ch="follow" data-pid="${p.id}" data-id="${ch.id}">Follow</button><a class="btn sm" href="#/chart/${p.id}/${ch.id}">Edit</a><button class="btn sm danger ch-x" data-ch="delete" data-pid="${p.id}" data-id="${ch.id}" aria-label="Delete ${esc(ch.name)}">✕</button></div></div>`).join('');
  return `<div class="eyebrow">Charts</div><div class="card">${list || '<div class="label">Draw a stitch or colorwork chart and follow it row by row.</div>'}
    <button class="btn" style="margin-top:12px;width:100%" data-ch="new" data-pid="${p.id}">New chart</button></div>`;
}

// ---------- editor / tracker ----------
let CH = null;
function chartView(p, ch) {
  CH = { p, ch, mode: 'edit', layer: 'sym', sym: 'p', col: 1, cs: ch.w > 60 ? 12 : 28, mirror: false, pan: false };
  chRenderAll();
}
function chRenderAll() {
  const { p, ch } = CH;
  $('#app').innerHTML = `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a>
    <div class="pv-top"><h2>${esc(ch.name)}</h2></div>
    <div class="pv-tools"><div class="seg"><button class="${CH.mode === 'edit' ? 'on' : ''}" data-ch="mode" data-m="edit">Edit</button><button class="${CH.mode === 'knit' ? 'on' : ''}" data-ch="mode" data-m="knit">Knit</button></div>
      <button class="btn sm" data-ch="settings">Size &amp; settings</button></div>
    <div id="ch-tools"></div>
    <div class="pv-scroll" id="ch-scroll"><canvas id="ch-canvas"></canvas></div>
    <div class="card" style="margin-top:14px"><details id="ch-written"><summary style="cursor:pointer;font:400 24px var(--serif)">Written instructions</summary><div id="ch-text"></div></details></div>
    <div class="pv-bar" id="ch-bar" style="display:none"></div>`;
  chTools(); chSync(true); chBind();
}
function chTools() {
  const box = $('#ch-tools'); if (!box) return;
  const { ch } = CH;
  if (CH.mode === 'edit') {
    box.innerHTML = `<div class="card" style="padding:12px">
      <div class="symrow">${SYMS.map(s => `<button class="symbtn ${CH.layer === 'sym' && CH.sym === s.id ? 'on' : ''}" title="${s.label}" data-ch="sym" data-id="${s.id}"><img src="${symIcon(s.id)}" alt="${s.label}"></button>`).join('')}</div>
      <div class="label" style="margin:6px 0 10px">${CH.layer === 'line' ? 'Placing floats and ladderbacks' : 'Painting: ' + (CH.layer === 'sym' ? SYMS.find(s => s.id === CH.sym).label.toLowerCase() : chColName(CH.p, ch, CH.col).toLowerCase().replace(/^color /, 'color '))}</div>
      <div class="symrow">${ch.colors.map((c, i) => `<button class="swatch ${CH.layer === 'col' && CH.col === i ? 'on' : ''}" style="background:${c}" title="${esc(chColName(CH.p, ch, i))}" data-ch="color" data-i="${i}">${LETTERS[i]}</button>`).join('')}
        <label class="btn sm" style="margin-left:auto">Change color <input type="color" hidden data-chcolor value="${ch.colors[CH.col]}"></label></div>
      <div class="flines"><button class="btn sm ${CH.layer === 'line' ? 'dark' : ''}" data-ch="linemode">Floats &amp; ladderbacks</button>${CH.layer === 'line' ? `<div class="seg">${Object.entries(FMARKS).map(([k, f]) => `<button class="${CH.lk === k ? 'on' : ''}" data-ch="linekind" data-k="${k}"><i style="background:${markColor(ch, k)}"></i>${f.name}</button>`).join('')}</div>
        <label class="btn sm">Change color <input type="color" hidden data-mcolor value="${markColor(ch, CH.lk || 'catch')}"></label>
        <div class="label" style="margin:8px 0 0;flex-basis:100%">${CH.lk === 'ladder' ? 'Tap the edge between two stitches, in the row where the ladderback goes.' : 'Tap the stitch where the float gets caught.'} Tap a mark again to remove it.${(ch.marks || []).length ? ' <button class="linkbtn" data-ch="lineclear">Remove all</button>' : ''}</div>` : ''}</div>
      <div class="pv-tools" style="margin:12px 0 0"><div class="pv-grp"><button class="btn sm" data-ch="zout">−</button><span class="label">Size</span><button class="btn sm" data-ch="zin">+</button></div>
        <button class="btn sm ${CH.mirror ? 'dark' : ''}" data-ch="mirror">Mirror: ${CH.mirror ? 'on' : 'off'}</button>
        <button class="btn sm ${CH.pan ? 'dark' : ''}" data-ch="pan">Touch scroll: ${CH.pan ? 'on' : 'off'}</button>
        ${chOvSrc() ? `<button class="btn sm ${CH.ov ? 'dark' : ''}" data-ch="overlay">Overlay: ${['off', 'half', 'PDF'][CH.ov || 0]}</button>` : ''}</div></div>`;
  } else {
    box.innerHTML = `<div class="pv-tools"><div class="pv-grp"><button class="btn sm" data-ch="zout">−</button><span class="label">Size</span><button class="btn sm" data-ch="zin">+</button></div>
      <button class="btn sm" data-ch="rowdown">Row −</button><button class="btn sm" data-ch="rowup">Row +</button></div>`;
  }
}

// the pattern page this chart was read from, laid over the squares so edits can be checked against it
function chOvSrc() {
  if (typeof cfSource !== 'function') return null; const s = cfSource(CH.p, CH.ch); if (!s) return null;
  if (s.cells) return { ...s, g: null };
  const g = s.geo || (s.pat.cf && s.pat.cf[s.page]); return g && g.w === CH.ch.w && g.h === CH.ch.h ? { ...s, g } : null;
}
// one square of a chart that was put together from pieces: the bit of the printed page it came from (j counts from the top of the chart)
function chOvCell(x, o, src, w, j, i, X, Y, cs) {
  const k = (j * w + i) * 3, pi = src.cells[k]; if (pi < 0) return; const pc = src.pieces[pi], W = o.width, H = o.height, ci = src.cells[k + 1], cj = src.cells[k + 2];
  x.drawImage(o, (pc[0] + ci * pc[2]) * W, (pc[1] + cj * pc[3]) * H, pc[2] * W, pc[3] * H, X, Y, cs, cs);
}
async function chOvLoad() {
  const s = chOvSrc(); if (!s || (CH.ovCv && CH.ovCv.k === s.pat.id + ':' + s.page)) return;
  const rec = await idb.get(s.pat.id); if (!rec) return; let cv;
  if (s.pat.type === 'pdf') { await loadPdfJs(); const doc = await pdfjsLib.getDocument({ data: await rec.blob.arrayBuffer() }).promise; cv = await cfRenderPage(doc, s.page, s.pat); }
  else { const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(rec.blob); }); cv = cfImgCanvas(im); }
  CH.ovCv = { k: s.pat.id + ':' + s.page, cv, g: s.g, src: s.cells ? s : null };
}
function chDraw() {
  const { ch, cs } = CH, cv = $('#ch-canvas'); if (!cv) return;
  const W = ch.w * cs + MG.l + MG.r, H = ch.h * cs + MG.t + MG.b, dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(14e6 / (W * H))); // phones cap a canvas at about 16M pixels
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const knit = CH.mode === 'knit', cur = ch.done % ch.h;
  for (let r = 0; r < ch.h; r++) for (let c = 0; c < ch.w; c++) {
    const X = MG.l + c * cs, Y = MG.t + (ch.h - 1 - r) * cs, color = ch.colors[ch.col[r][c]] || '#fff';
    x.fillStyle = color; x.fillRect(X, Y, cs, cs);
    drawSym(x, ch.sym[r][c], X, Y, cs, lum(color) < 140 ? '#ffffff' : '#222433');
  }
  if (CH.ov && CH.ovCv && CH.ovCv.src) { x.save(); x.globalAlpha = CH.ov === 2 ? 1 : .5; for (let j = 0; j < ch.h; j++) for (let c = 0; c < ch.w; c++) chOvCell(x, CH.ovCv.cv, CH.ovCv.src, ch.w, j, c, MG.l + c * cs, MG.t + j * cs, cs); x.restore(); }
  else if (CH.ov && CH.ovCv) { const o = CH.ovCv.cv, g = CH.ovCv.g, W = o.width, H = o.height; x.save(); x.globalAlpha = CH.ov === 2 ? 1 : .5; x.drawImage(o, g.fx0 * W, g.fy0 * H, (g.fx1 - g.fx0) * W, (g.fy1 - g.fy0) * H, MG.l, MG.t, ch.w * cs, ch.h * cs); x.restore(); }
  { const reps = chReps(ch); if (reps.length) { x.save(); x.strokeStyle = '#ed6c34'; x.lineWidth = 2; x.setLineDash([6, 4]); x.beginPath(); for (const R of reps) for (const cc of [ch.w - R.b, ch.w - R.a + 1]) { const X = MG.l + cc * cs + .5; x.moveTo(X, MG.t - 4); x.lineTo(X, MG.t + ch.h * cs + 4); } x.stroke(); x.setLineDash([]); x.lineWidth = 3; for (const R of reps) if (R.rows) x.strokeRect(MG.l + (ch.w - R.b) * cs + 1, MG.t + (ch.h - R.rows[1]) * cs + 1, (R.b - R.a + 1) * cs - 2, (R.rows[1] - R.rows[0] + 1) * cs - 2); x.restore(); } }
  x.strokeStyle = '#d5cdbb'; x.lineWidth = 1; x.beginPath();
  for (let c = 0; c <= ch.w; c++) { x.moveTo(MG.l + c * cs + .5, MG.t); x.lineTo(MG.l + c * cs + .5, MG.t + ch.h * cs); }
  for (let r = 0; r <= ch.h; r++) { x.moveTo(MG.l, MG.t + r * cs + .5); x.lineTo(MG.l + ch.w * cs, MG.t + r * cs + .5); }
  x.stroke();
  // 5-stitch guides
  x.strokeStyle = '#8d8981'; x.beginPath();
  for (let c = 0; c <= ch.w; c += 5) { const X = MG.l + (ch.w - c) * cs + .5; x.moveTo(X, MG.t); x.lineTo(X, MG.t + ch.h * cs); }
  x.stroke();
  // numbers: RS rows on the right, WS on the left
  x.font = `500 ${Math.min(13, cs * .5)}px "Instrument Sans", sans-serif`; x.textBaseline = 'middle'; x.fillStyle = '#52584c';
  for (let r = 0; r < ch.h; r++) { const rs = isRS(ch, r), Y = MG.t + (ch.h - 1 - r) * cs + cs / 2; x.textAlign = rs ? 'left' : 'right'; x.fillText(String(r + 1), rs ? MG.l + ch.w * cs + 8 : MG.l - 8, Y); }
  x.textAlign = 'center'; x.textBaseline = 'top';
  for (let c = 0; c < ch.w; c++) { const n = ch.w - c; if (cs >= 20 || n % 5 === 0 || n === 1) x.fillText(String(n), MG.l + c * cs + cs / 2, MG.t + ch.h * cs + 6); }
  chPaintMarks(x, ch, { x0: MG.l, y0: MG.t, cs, iL: 0, jT: 0, cols: ch.w, rows: ch.h });
  if (knit) {
    const rtl = isRS(ch, cur);
    for (let r = 0; r < ch.h; r++) if (r < cur) { x.fillStyle = 'rgba(34,36,51,.16)'; x.fillRect(MG.l, MG.t + (ch.h - 1 - r) * cs, ch.w * cs, cs); }
    const Y = MG.t + (ch.h - 1 - cur) * cs;
    for (let i = 0; i < ch.col_; i++) { const c = rtl ? ch.w - 1 - i : i; x.fillStyle = 'rgba(34,36,51,.3)'; x.fillRect(MG.l + c * cs, Y, cs, cs); }
    x.strokeStyle = '#f5bb49'; x.lineWidth = 3; x.strokeRect(MG.l + 1.5, Y + 1.5, ch.w * cs - 3, cs - 3);
    const ci = ch.col_ < ch.w ? (rtl ? ch.w - 1 - ch.col_ : ch.col_) : -1;
    if (ci >= 0) { x.strokeStyle = '#ed6c34'; x.lineWidth = 3.5; x.strokeRect(MG.l + ci * cs + 2, Y + 2, cs - 4, cs - 4); }
    x.fillStyle = '#f5bb49'; x.font = `600 ${Math.min(16, cs * .6)}px "Instrument Sans", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(rtl ? '←' : '→', rtl ? MG.l + ch.w * cs + 8 + 22 : MG.l - 30 + 4, Y + cs / 2);
  }
}


// the repeats drawn on a chart: [{ a, b, n? }], counted from the right edge, rightmost first. Older charts hold a single ch.rep.
function chReps(ch) {
  const l = ch.reps || (ch.rep ? [ch.rep] : []), keep = R => ({ a: R.a, b: R.b, ...(R.n > 1 ? { n: Math.min(99, R.n) } : {}), ...(R.rows && R.rows[0] <= R.rows[1] && (R.rows[0] > 1 || R.rows[1] < ch.h) ? { rows: [Math.max(1, R.rows[0]), Math.min(ch.h, R.rows[1])] } : {}) });
  return l.filter(R => R && R.a >= 1 && R.b >= R.a && R.b <= ch.w).map(keep).sort((x, y) => x.a - y.a || (x.rows ? x.rows[0] : 1) - (y.rows ? y.rows[0] : 1));
}
function chSetReps(ch, list) { delete ch.rep; const l = (list || []).map(R => ({ ...R })); if (l.length) { ch.reps = l; ch.reps = chReps(ch); } else delete ch.reps; }
// The stitches of a repeat are repeated across every round. Its drawn rounds (if it's shorter than the chart) are the block that carries on upward
// once the chart runs out: the rounds to keep repeating as you continue past the top. null when the chart has no such block.
function chVBlock(ch) { const l = chReps(ch).filter(R => R.rows); return l.length ? [Math.min(...l.map(R => R.rows[0])), Math.max(...l.map(R => R.rows[1]))] : null; }
const chRepText = ch => chReps(ch).map(R => `stitches ${R.a}–${R.b}${R.n ? ' × ' + R.n : ''}${R.rows ? ', then repeat rounds ' + R.rows[0] + '–' + R.rows[1] + ' upward' : ''}`).join('; ');
// ---------- written instructions ----------
function rowText(ch, r) {
  const rs = isRS(ch, r), rtl = rs, colorwork = ch.col.some(row => row.some(v => v));
  const cells = []; for (let k = 0; k < ch.w; k++) cells.push([ch.sym[r][k], ch.col[r][k]]);
  const say = list => { // a cable is one instruction over several squares: a run of six C3F squares is two cables
    const live = list.filter(q => q[0] !== 'ns'), tok = [];
    for (let i = 0; i < live.length;) {
      const [s, col] = live[i], d = SYMS.find(x => x.id === s), t = (rs ? d.rs : d.ws) + (colorwork ? ' ' + LETTERS[col] : '');
      if (d.span > 1) { let n = 1; while (i + n < live.length && live[i + n][0] === s && live[i + n][1] === col) n++; for (let q = 0; q < Math.max(1, Math.round(n / d.span)); q++) tok.push(t); i += n; } else { tok.push(t); i++; }
    }
    const runs = []; tok.forEach(t => { const l = runs[runs.length - 1]; if (l && l[0] === t) l[1]++; else runs.push([t, 1]); });
    return { text: runs.map(([t, n]) => { const [a, ...rest] = t.split(' '); return a + (n > 1 ? n : '') + (rest.length ? ' (' + rest.join(' ') + ')' : ''); }).join(', '), n: live.length };
  };
  // the row in the order it is worked, cut into stretches: plain ones and each repeat
  const reps = chReps(ch), segs = []; let hi = ch.w - 1;
  reps.forEach(R => { const c0 = ch.w - R.b, c1 = ch.w - R.a; if (hi > c1) segs.push({ c0: c1 + 1, c1: hi }); segs.push({ c0, c1, R }); hi = c0 - 1; });
  if (hi >= 0) segs.push({ c0: 0, c1: hi });
  if (!rtl) segs.reverse();
  const cellsOf = g => { const a = cells.slice(g.c0, g.c1 + 1); return rtl ? a.reverse() : a; };
  const fixed = reps.some(R => R.n > 1); let text, sts;
  if (fixed) { // with a set number of repeats the row is written out: before, (the repeat) × n, after, and so on
    const out = []; sts = 0;
    segs.forEach(g => { const t = say(cellsOf(g)); if (g.R && g.R.n > 1) { if (t.text) out.push(`(${t.text}) × ${g.R.n}`); sts += t.n * g.R.n; } else { if (t.text) out.push(t.text); sts += t.n; } });
    text = out.join(', ');
  } else { const all = [].concat(...segs.map(cellsOf)), t = say(all); text = t.text; sts = t.n; }
  const loose = reps.filter(R => !(R.n > 1)).map(R => `${R.a}–${R.b}`);
  return { head: `Row ${r + 1}${ch.round ? '' : rs ? ' (RS)' : ' (WS)'}`, text: (text || '—') + (loose.length ? ` · repeat stitches ${loose.join(' and ')} as needed` : ''), sts };
}
// the marks on a row, in the order you meet them: stitch numbers count the way you work the row (right to left on right-side rows)
function markText(ch, r) {
  const rtl = isRS(ch, r), ms = (ch.marks || []).filter(m => m.r === r); if (!ms.length) return '';
  const num = m => (m.k === 'catch' ? (rtl ? m.x + 1 : ch.w - m.x) : (rtl ? m.x : ch.w - m.x)); // catch: its stitch number; ladder: the stitch before the gap
  const sorted = [...ms].sort((a, b) => num(a) - num(b) || (a.k < b.k ? -1 : 1));
  return sorted.map(m => m.k === 'catch'
    ? `<div class="label" style="margin-bottom:4px;color:${markColor(ch, 'catch')}">Catch the float on stitch ${num(m)}</div>`
    : `<div class="label" style="margin-bottom:4px;color:${markColor(ch, 'ladder')}">Ladderback between stitch ${num(m)} and ${num(m) + 1}</div>`).join('');
}
function chWritten() {
  const { ch } = CH, cur = ch.done % ch.h, colorwork = ch.col.some(row => row.some(v => v));
  const legend = colorwork ? `<div class="label" style="margin:8px 0">${ch.colors.map((c, i) => `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${c};border:1px solid #d5cdbb;vertical-align:-1px"></span> ${LETTERS[i]}${chYarnName(CH.p, ch, i) ? ' ' + esc(chYarnName(CH.p, ch, i)) : ''}`).join(' &nbsp; ')}</div>` : '';
  $('#ch-text').innerHTML = legend + Array.from({ length: ch.h }, (_, r) => { const t = rowText(ch, r); const on = CH.mode === 'knit' && r === cur;
    return `<div class="step" style="${on ? 'background:#fdf0cf;border-radius:12px;padding:10px 12px;margin:6px 0;border-top:0' : ''}"><h3>${t.head}<em>${t.sts} sts</em></h3>${markText(ch, r)}<div style="margin-bottom:8px">${esc(t.text)}</div></div>`; }).join('');
}

// ---------- tracking ----------
function chBar() {
  const bar = $('#ch-bar'); if (!bar) return;
  if (CH.mode !== 'knit') { bar.style.display = 'none'; return; }
  bar.style.display = 'flex'; const { ch, p } = CH, cur = ch.done % ch.h, a = S.active && S.active.pid === p.id ? S.active : null, other = S.active && !a;
  const rs = isRS(ch, cur);
  bar.innerHTML = `<div style="min-width:0"><b>Row ${cur + 1} of ${ch.h}${ch.round ? '' : rs ? ' · RS' : ' · WS'} ${rs ? '←' : '→'}</b><div class="meta">stitch ${Math.min(ch.col_ + 1, ch.w)} of ${ch.w} · rep ${Math.floor(ch.done / ch.h) + 1}${a ? ' · <span data-timer>' + fmtClock(elapsed(a)) + '</span>' : ''}</div></div>
    <div style="display:flex;gap:8px">${a || other ? '' : '<button class="btn" data-ch="start">Timer</button>'}<button class="btn" data-ch="stitch">+1 st</button><button class="btn dark" data-ch="rowdone">Row done</button></div>
    ${a ? `<div class="barsess"><span class="meta">${a.resumedAt ? 'Timer running' : 'Timer paused'}</span><button class="btn sm" data-ch="pause">${a.resumedAt ? 'Pause' : 'Resume'}</button><button class="btn sm" data-ch="finish">Finish session</button></div>` : ''}`;
}
function chSync(scroll) {
  chDraw(); chBar(); chWritten();
  const cv = $('#ch-canvas'); if (cv) cv.style.touchAction = CH.mode === 'edit' && !CH.pan ? 'none' : 'auto';
  if (scroll && CH.mode === 'knit') chScrollToRow();
}
function chScrollToRow() {
  const box = $('#ch-scroll'); if (!box) return; const { ch, cs } = CH, cur = ch.done % ch.h, Y = MG.t + (ch.h - 1 - cur) * cs;
  if (Y < box.scrollTop + 30 || Y > box.scrollTop + box.clientHeight - 90) box.scrollTop = Y - box.clientHeight * .35;
}
function chRowDone() {
  const { ch, p } = CH; ch.done++; ch.col_ = 0;
  if (S.active && S.active.pid === p.id) { if (!S.active.resumedAt) S.active.resumedAt = Date.now(); tapRow(S.active); }
  if (navigator.vibrate) navigator.vibrate(12);
  save(); chSync(true);
}

function chDialog(p, ch) {
  openDialog(`<h2>${ch ? 'Chart settings' : 'New chart'}</h2>
    <label class="field"><span>Name</span><input id="c-name" value="${esc(ch ? ch.name : '')}" placeholder="e.g. Yoke colorwork"></label>
    <div class="two"><label class="field"><span>Stitches wide</span><input id="c-w" type="number" min="1" max="400" value="${ch ? ch.w : 20}"></label>
    <label class="field"><span>Rows tall</span><input id="c-h" type="number" min="1" max="400" value="${ch ? ch.h : 20}"></label></div>
    <label class="field"><span>Worked</span><select id="c-round"><option value="0" ${ch && !ch.round ? 'selected' : ''}>Flat (RS right-to-left, WS left-to-right)</option><option value="1" ${ch && ch.round ? 'selected' : ''}>In the round (every row right-to-left)</option></select></label>
    ${ch ? `<div class="label" style="margin:4px 0 6px">Parts of the chart that repeat${chReps(ch).length ? ': <b>' + chRepText(ch) + '</b>' : ''}. Draw a box over each one on the chart and give the number of times (the “×13” on the printed chart). Leave the number blank to choose to repeat or continue as you follow.</div>
    <button class="btn" style="width:100%;margin:0 0 8px" data-ch="reppick" data-pid="${p.id}" data-id="${ch.id}">${chReps(ch).length ? 'Change the repeats on the chart…' : 'Draw the repeats on the chart…'}</button>` : ''}
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-ch="save" data-pid="${p.id}" data-id="${ch ? ch.id : ''}">Save</button></div>
    ${ch ? `<button class="btn" style="margin-top:10px;width:100%" data-ch="clear" data-pid="${p.id}" data-id="${ch.id}">Reset progress</button><button class="btn danger sm" style="margin-top:10px;width:100%" data-ch="delete" data-pid="${p.id}" data-id="${ch.id}">Delete chart</button>` : ''}`);
}

function chAction(el) {
  const k = el.dataset.ch, d = el.dataset;
  const tools = () => { chTools(); chSync(); };
  const A = {
    reppick: () => { const p = getProject(d.pid), ch = p.charts.find(x => x.id === d.id); repPicker(ch, r => { if (r !== undefined) { chSetReps(ch, r); save(); if (CH && CH.ch === ch) chRenderAll(); } chDialog(p, ch); }); },
    new: () => chDialog(getProject(d.pid), null),
    settings: () => chDialog(CH.p, CH.ch),
    save: () => {
      const p = getProject(d.pid), w = clampInt($('#c-w').value, 1, 400), h = clampInt($('#c-h').value, 1, 400), name = $('#c-name').value.trim() || 'Chart', round = $('#c-round').value === '1';
      p.charts = p.charts || [];
      if (d.id) { const ch = p.charts.find(c => c.id === d.id); ch.name = name; ch.round = round; if (w !== ch.w || h !== ch.h) resizeChart(ch, w, h);
        save(); closeDialog(); if (CH && CH.ch === ch) chRenderAll(); else render(); }
      else { const ch = newChart(name, w, h, round, chPalette(p)); p.charts.push(ch); save(); closeDialog(); location.hash = '#/chart/' + p.id + '/' + ch.id; }
    },
    clear: () => { const ch = getProject(d.pid).charts.find(c => c.id === d.id); ch.done = 0; ch.col_ = 0; save(); closeDialog(); if (CH) chSync(true); },
    delete: () => { if (!confirm('Delete this chart?')) return; const p = getProject(d.pid); p.charts = p.charts.filter(c => c.id !== d.id); save(); closeDialog(); const h = '#/p/' + p.id; if (location.hash === h) render(); else location.hash = h; },
    mode: () => { if (d.m === 'knit') return followChartOpen(CH.p.id, CH.ch.id); CH.mode = d.m; chRenderAll(); },
    follow: () => followChartOpen(d.pid, d.id),
    linemode: () => { CH.layer = CH.layer === 'line' ? 'sym' : 'line'; if (!CH.lk) CH.lk = 'catch'; tools(); },
    linekind: () => { CH.lk = d.k; tools(); },
    lineclear: () => { if (!confirm('Remove all the float and ladderback marks from this chart?')) return; CH.ch.marks = []; save(); tools(); },
    sym: () => { CH.layer = 'sym'; CH.sym = d.id; tools(); },
    color: () => { CH.layer = 'col'; CH.col = +d.i; tools(); },
    zin: () => { CH.cs = Math.min(56, CH.cs + 4); chSync(); },
    zout: () => { CH.cs = Math.max(4, CH.cs - 4); chSync(); },
    mirror: () => { CH.mirror = !CH.mirror; tools(); },
    pan: () => { CH.pan = !CH.pan; tools(); },
    overlay: async () => { CH.ov = ((CH.ov || 0) + 1) % 3; tools(); if (CH.ov) await chOvLoad(); chDraw(); },
    stitch: () => { const ch = CH.ch; ch.col_++; if (ch.col_ >= ch.w) return chRowDone(); save(); chSync(); },
    rowdone: chRowDone,
    pause: () => { const a = S.active; if (!a) return; if (a.resumedAt) { a.acc = elapsed(a); a.resumedAt = null; } else a.resumedAt = Date.now(); save(); chBar(); },
    finish: finishDialog,
    start: () => { startSession(CH.p.id, selectedSection(CH.p)); chSync(); },
    rowup: () => { CH.ch.done++; CH.ch.col_ = 0; save(); chSync(true); },
    rowdown: () => { CH.ch.done = Math.max(0, CH.ch.done - 1); CH.ch.col_ = 0; if (S.active && S.active.pid === CH.p.id) untapRow(S.active); save(); chSync(true); }
  };
  if (A[k]) A[k]();
}
const clampInt = (v, a, b) => Math.min(b, Math.max(a, parseInt(v) || a));

function chBind() {
  const cv = $('#ch-canvas'); let down = false;
  const cellAt = e => { const r = cv.getBoundingClientRect(), { ch, cs } = CH, c = Math.floor((e.clientX - r.left - MG.l) / cs), y = Math.floor((e.clientY - r.top - MG.t) / cs), row = ch.h - 1 - y; return c >= 0 && c < ch.w && row >= 0 && row < ch.h ? [row, c] : null; };
  const paint = t => {
    if (!t) return; const { ch } = CH, [r, c] = t, cols = CH.mirror ? [c, ch.w - 1 - c] : [c];
    cols.forEach(cc => { if (CH.layer === 'sym') ch.sym[r][cc] = CH.sym; else ch.col[r][cc] = CH.col; });
    chDraw();
  };
  const placeMark = e => { // a stitch (catch float) or the edge between two stitches (ladderback), in the row that was tapped
    const r = cv.getBoundingClientRect(), { ch, cs } = CH, px = e.clientX - r.left - MG.l, py = e.clientY - r.top - MG.t, j = Math.floor(py / cs), row = ch.h - 1 - j;
    if (row < 0 || row >= ch.h || px < -cs / 2 || px > ch.w * cs + cs / 2) return;
    let m;
    if (CH.lk === 'ladder') { const bc = Math.round(px / cs); if (bc < 1 || bc > ch.w - 1) return; m = { k: 'ladder', r: row, x: ch.w - bc }; }
    else { const c = Math.floor(px / cs); if (c < 0 || c >= ch.w) return; m = { k: 'catch', r: row, x: ch.w - 1 - c }; }
    const ls = ch.marks = ch.marks || [], i = ls.findIndex(q => q.k === m.k && q.r === m.r && q.x === m.x);
    if (i >= 0) ls.splice(i, 1); else ls.push(m);
    save(); chDraw(); chWritten(); chTools();
  };
  cv.addEventListener('pointerdown', e => { if (CH.mode !== 'edit' || (CH.pan && e.pointerType === 'touch')) return; if (CH.layer === 'line') return placeMark(e); down = true; cv.setPointerCapture(e.pointerId); paint(cellAt(e)); });
  cv.addEventListener('pointermove', e => { if (down) paint(cellAt(e)); });
  const up = () => { if (down) { down = false; save(); chWritten(); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('click', e => {
    if (CH.mode !== 'knit') return; const t = cellAt(e); if (!t) return;
    const { ch } = CH, [r, c] = t, base = Math.floor(ch.done / ch.h) * ch.h;
    ch.done = base + r; ch.col_ = isRS(ch, r) ? ch.w - 1 - c : c; save(); chSync();
  });
}
document.addEventListener('click', e => { const t = e.target.closest('[data-ch]'); if (t) chAction(t); });
document.addEventListener('input', e => {
  if (e.target.dataset.chcolor === undefined || !CH) return;
  CH.ch.colors[CH.col] = e.target.value; chDraw(); chWritten();
  const yid = CH.ch.yarns && CH.ch.yarns[CH.col], y = yid && (CH.p.yarns || []).find(x => x.id === yid); if (y) { y.color = e.target.value; chSyncYarns(CH.p); } // a colour taken from a yarn changes that yarn too
  const sw = document.querySelector(`.swatch[data-i="${CH.col}"]`); if (sw) sw.style.background = e.target.value;
});
document.addEventListener('change', e => { if (e.target.dataset.chcolor !== undefined) save(); });

// the colour of the float / ladderback marks, per kind, saved with the chart
document.addEventListener('input', e => {
  if (e.target.dataset.mcolor === undefined || !CH) return;
  const k = CH.lk || 'catch', ch = CH.ch; (ch.mcol = ch.mcol || {})[k] = e.target.value; chDraw(); chWritten();
  const dot = document.querySelector(`[data-ch="linekind"][data-k="${k}"] i`); if (dot) dot.style.background = e.target.value;
});
document.addEventListener('change', e => { if (e.target.dataset.mcolor !== undefined) save(); });

// ---------- draw the repeats on the chart ----------
// Shows the whole chart; drag a box over each part that repeats (as many as the chart has). A box's width gives its stitches, counted from the
// right edge like the printed chart; give each its number of times. done(list) gets [{ a, b, n? }], an empty list for no repeats, or undefined if cancelled.
function repPicker(ch, done) {
  closeDialog(); document.getElementById('rp')?.remove();
  let boxes = chReps(ch).map(R => ({ c0: ch.w - R.b, c1: ch.w - R.a, r0: R.rows ? ch.h - R.rows[1] : 0, r1: R.rows ? ch.h - R.rows[0] : ch.h - 1, n: R.n || '' })), live = null, zoom = 1, mode = 'draw', drag = null;
  const d = document.createElement('div'); d.id = 'rp'; d.className = 'cf'; d.style.zIndex = 95;
  d.innerHTML = `<div class="cf-top"><button class="btn sm" data-rp="cancel">‹ Cancel</button><b>Mark the repeats</b><span></span></div>
    <div class="label" style="margin:0 2px 8px">Drag a box over each part that repeats, one box per repeat. Its width is the stitches that repeat across every round. If the box is shorter than the chart, its rounds are the ones that carry on upward when you go past the top of the chart. Use Scroll to move around when zoomed in.</div>
    <div class="seg" style="margin:0 0 8px"><button class="on" data-rp="draw">Draw</button><button data-rp="scroll">Scroll</button><button data-rp="zout" aria-label="Zoom out">−</button><button data-rp="zin" aria-label="Zoom in">+</button></div>
    <div class="cf-scroll" id="rp-frame" style="background:#fbf8f1;border:1px solid var(--line);border-radius:10px;padding:0"><canvas id="rp-cv" style="display:block;touch-action:none"></canvas></div>
    <div id="rp-list" style="max-height:30vh;overflow-y:auto;margin-top:8px"></div>
    <div class="btns" style="padding-top:8px;flex-wrap:nowrap;gap:8px"><button class="btn" style="flex:1" data-rp="clear">No repeats</button><button class="btn dark" style="flex:1.5" data-rp="use">Use these</button></div>`;
  document.body.appendChild(d);
  const frame = d.querySelector('#rp-frame'), cv = d.querySelector('#rp-cv'), list = d.querySelector('#rp-list');
  const gl = 26, gt = 18, geo = () => { const avail = frame.clientWidth - gl - 2, cs0 = Math.min(34, avail / ch.w); return { cs: cs0 * zoom }; };
  const order = () => boxes.slice().sort((x, y) => y.c1 - x.c1 || x.r0 - y.r0); // rightmost first, the way the stitches are counted
  const rounds = q => ch.h - q.r1 === 1 && ch.h - q.r0 === ch.h ? 'whole chart' : `then rounds ${ch.h - q.r1}–${ch.h - q.r0} repeat upward`;
  function showList() {
    const o = order();
    list.innerHTML = o.length ? o.map((q, i) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 2px;border-top:1px solid var(--line)"><b style="width:18px;color:#ed6c34">${i + 1}</b><span style="flex:1;font-size:14px">stitches <b>${ch.w - q.c1}–${ch.w - q.c0}</b> · ${q.c1 - q.c0 + 1} wide · ${rounds(q)}</span><label style="display:flex;align-items:center;gap:6px;font-size:14px">× <input type="number" min="2" max="99" placeholder="ask" data-rpn="${boxes.indexOf(q)}" value="${q.n}" style="width:64px"></label><button class="btn sm" data-rp="rm" data-i="${boxes.indexOf(q)}" aria-label="Remove this repeat">✕</button></div>`).join('') : '<div class="label" style="margin:4px 2px">Nothing marked yet.</div>';
  }
  function draw() {
    const { cs } = geo(), W = Math.ceil(gl + ch.w * cs + 2), H = Math.ceil(gt + ch.h * cs + 2), dpr = Math.min(2, window.devicePixelRatio || 1, 4096 / Math.max(W, H));
    cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, W, H);
    for (let jj = 0; jj < ch.h; jj++) for (let cc = 0; cc < ch.w; cc++) {
      const r = ch.h - 1 - jj, X = gl + cc * cs, Y = gt + jj * cs, col = ch.colors[ch.col[r][cc]] || '#fff';
      x.fillStyle = col; x.fillRect(X, Y, cs, cs); drawSym(x, ch.sym[r][cc], X, Y, cs, lum(col) < 140 ? '#ffffff' : '#222433');
    }
    if (cs >= 6) { x.strokeStyle = 'rgba(80,70,50,.28)'; x.lineWidth = 1; x.beginPath(); for (let cc = 0; cc <= ch.w; cc++) { x.moveTo(gl + cc * cs + .5, gt); x.lineTo(gl + cc * cs + .5, gt + ch.h * cs); } for (let jj = 0; jj <= ch.h; jj++) { x.moveTo(gl, gt + jj * cs + .5); x.lineTo(gl + ch.w * cs, gt + jj * cs + .5); } x.stroke(); }
    x.fillStyle = '#52584c'; x.font = `500 ${Math.min(12, Math.max(8, cs * .7))}px Instrument Sans, system-ui, sans-serif`; x.textBaseline = 'middle';
    x.textAlign = 'center'; const step = cs >= 16 ? 5 : cs >= 8 ? 10 : 20; for (let cc = 0; cc < ch.w; cc++) { const k = ch.w - cc; if (k === 1 || k % step === 0) x.fillText(k, gl + (cc + .5) * cs, gt / 2 + 1); }
    x.textAlign = 'right'; const rs = cs >= 16 ? 5 : cs >= 8 ? 10 : 20; for (let jj = 0; jj < ch.h; jj++) { const rr = ch.h - jj; if (rr === 1 || rr % rs === 0) x.fillText(rr, gl - 4, gt + (jj + .5) * cs); }
    const paint = (q, strong, label) => {
      const xa = gl + q.c0 * cs, wd = (q.c1 - q.c0 + 1) * cs;
      const ya = gt + q.r0 * cs, ht = (q.r1 - q.r0 + 1) * cs;
      x.fillStyle = 'rgba(237,108,52,.14)'; x.fillRect(xa, ya, wd, ht);
      x.strokeStyle = '#ed6c34'; x.lineWidth = strong ? 3 : 2; x.setLineDash(strong ? [] : [6, 4]); x.strokeRect(xa + 1, ya + 1, wd - 2, ht - 2); x.setLineDash([]);
      if (label) { x.fillStyle = '#ed6c34'; x.font = `700 ${Math.min(16, Math.max(10, cs * .8))}px Instrument Sans, system-ui, sans-serif`; x.textAlign = 'center'; x.fillText(label, xa + wd / 2, ya + ht - Math.min(10, cs * .5)); }
    };
    order().forEach((q, i) => paint(q, false, String(i + 1))); if (live) paint(live, true);
  }
  const at = e => { const { cs } = geo(), q = cv.getBoundingClientRect(); return { c: Math.max(0, Math.min(ch.w - 1, Math.floor((e.clientX - q.left - gl) / cs))), r: Math.max(0, Math.min(ch.h - 1, Math.floor((e.clientY - q.top - gt) / cs))) }; };
  cv.addEventListener('pointerdown', e => { if (mode !== 'draw') return; e.preventDefault(); cv.setPointerCapture(e.pointerId); const q = at(e); drag = q; live = { c0: q.c, c1: q.c, r0: q.r, r1: q.r }; draw(); });
  cv.addEventListener('pointermove', e => { if (!drag) return; const q = at(e); live = { c0: Math.min(drag.c, q.c), c1: Math.max(drag.c, q.c), r0: Math.min(drag.r, q.r), r1: Math.max(drag.r, q.r) }; draw(); });
  const end = () => { if (!drag) return; drag = null; if (live) { const q = live; boxes = boxes.filter(b => b.c1 < q.c0 || b.c0 > q.c1); boxes.push({ c0: q.c0, c1: q.c1, r0: q.r0, r1: q.r1, n: '' }); live = null; showList(); draw(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  list.addEventListener('input', e => { const i = e.target.dataset.rpn; if (i !== undefined) boxes[+i].n = parseInt(e.target.value) || ''; });
  const close = v => { d.remove(); done(v); };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-rp]'); if (!b) return; const a = b.dataset.rp;
    if (a === 'cancel') return close(undefined);
    if (a === 'clear') return close([]);
    if (a === 'use') return close(order().map(q => ({ a: ch.w - q.c1, b: ch.w - q.c0, rows: [ch.h - q.r1, ch.h - q.r0], ...(q.n >= 2 ? { n: q.n } : {}) })));
    if (a === 'rm') { boxes.splice(+b.dataset.i, 1); showList(); draw(); return; }
    if (a === 'draw' || a === 'scroll') { mode = a; cv.style.touchAction = a === 'draw' ? 'none' : 'auto'; d.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x.dataset.rp === a)); return; }
    if (a === 'zin' || a === 'zout') { zoom = Math.max(1, Math.min(8, a === 'zin' ? zoom * 1.5 : zoom / 1.5)); draw(); }
  });
  showList(); draw();
}
