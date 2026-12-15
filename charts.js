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
  { id: 'sl', label: 'Slip', rs: 'sl1', ws: 'sl1 wyif' },
  { id: 'ns', label: 'No stitch', rs: '', ws: '' }
];
const DEFAULT_COLORS = ['#f8f4ec', '#222433', '#7c94f8', '#f5bb49', '#ed6c34', '#de76b9', '#367272', '#4b1434']; // cream, black, blue, yellow, red, pink, phthalo, aubergine
const LETTERS = 'ABCDEFGH';
const MG = { l: 34, r: 34, t: 8, b: 26 };

function newChart(name, w, h, round) {
  return { id: uid(), name, w, h, round, colors: [...DEFAULT_COLORS], sym: Array.from({ length: h }, () => Array(w).fill('k')), col: Array.from({ length: h }, () => Array(w).fill(0)), done: 0, col_: 0 };
}
function resizeChart(ch, w, h) { // anchored bottom-right, since charts start at the bottom right
  const sym = Array.from({ length: h }, () => Array(w).fill('k')), col = Array.from({ length: h }, () => Array(w).fill(0));
  for (let r = 0; r < Math.min(h, ch.h); r++) for (let d = 0; d < Math.min(w, ch.w); d++) { sym[r][w - 1 - d] = ch.sym[r][ch.w - 1 - d]; col[r][w - 1 - d] = ch.col[r][ch.w - 1 - d]; }
  ch.w = w; ch.h = h; ch.sym = sym; ch.col = col; ch.done = Math.min(ch.done, h * 1000); ch.col_ = Math.min(ch.col_, w - 1);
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
  else if (id === 'sl') { x.beginPath(); x.moveTo(X + m, Y + m); x.lineTo(cx, Y + s - m); x.lineTo(X + s - m, Y + m); x.stroke(); }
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
  const list = (p.charts || []).map(ch => `<div class="list-item"><div><b>${esc(ch.name)}</b><div class="meta">${ch.w} sts × ${ch.h} rows · ${ch.round ? 'in the round' : 'flat'}${ch.done ? ' · row ' + (ch.done % ch.h + 1) + ', rep ' + (Math.floor(ch.done / ch.h) + 1) : ''}</div></div>
    <a class="btn sm dark" href="#/chart/${p.id}/${ch.id}">Open</a></div>`).join('');
  return `<div class="eyebrow">Charts</div><div class="card">${list || '<div class="label">Draw a stitch or colorwork chart and follow it row by row.</div>'}
    <button class="btn" style="margin-top:12px;width:100%" data-ch="new" data-pid="${p.id}">New chart</button></div>`;
}

// ---------- editor / tracker ----------
let CH = null;
function chartView(p, ch) {
  CH = { p, ch, mode: 'edit', layer: 'sym', sym: 'p', col: 1, cs: 28, mirror: false, pan: false };
  if (ch.done > 0) CH.mode = 'knit';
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
      <div class="label" style="margin:6px 0 10px">Painting: ${CH.layer === 'sym' ? SYMS.find(s => s.id === CH.sym).label.toLowerCase() : 'color ' + LETTERS[CH.col]}</div>
      <div class="symrow">${ch.colors.map((c, i) => `<button class="swatch ${CH.layer === 'col' && CH.col === i ? 'on' : ''}" style="background:${c}" title="Color ${LETTERS[i]}" data-ch="color" data-i="${i}">${LETTERS[i]}</button>`).join('')}
        <label class="btn sm" style="margin-left:auto">Change color <input type="color" hidden data-chcolor value="${ch.colors[CH.col]}"></label></div>
      <div class="pv-tools" style="margin:12px 0 0"><div class="pv-grp"><button class="btn sm" data-ch="zout">−</button><span class="label">Size</span><button class="btn sm" data-ch="zin">+</button></div>
        <button class="btn sm ${CH.mirror ? 'dark' : ''}" data-ch="mirror">Mirror: ${CH.mirror ? 'on' : 'off'}</button>
        <button class="btn sm ${CH.pan ? 'dark' : ''}" data-ch="pan">Touch scroll: ${CH.pan ? 'on' : 'off'}</button></div></div>`;
  } else {
    box.innerHTML = `<div class="pv-tools"><div class="pv-grp"><button class="btn sm" data-ch="zout">−</button><span class="label">Size</span><button class="btn sm" data-ch="zin">+</button></div>
      <button class="btn sm" data-ch="rowdown">Row −</button><button class="btn sm" data-ch="rowup">Row +</button></div>`;
  }
}

function chDraw() {
  const { ch, cs } = CH, cv = $('#ch-canvas'); if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = ch.w * cs + MG.l + MG.r, H = ch.h * cs + MG.t + MG.b;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const knit = CH.mode === 'knit', cur = ch.done % ch.h;
  for (let r = 0; r < ch.h; r++) for (let c = 0; c < ch.w; c++) {
    const X = MG.l + c * cs, Y = MG.t + (ch.h - 1 - r) * cs, color = ch.colors[ch.col[r][c]] || '#fff';
    x.fillStyle = color; x.fillRect(X, Y, cs, cs);
    drawSym(x, ch.sym[r][c], X, Y, cs, lum(color) < 140 ? '#ffffff' : '#222433');
  }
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

// ---------- written instructions ----------
function rowText(ch, r) {
  const rs = isRS(ch, r), rtl = rs, cells = [];
  for (let c = 0; c < ch.w; c++) cells.push([ch.sym[r][c], ch.col[r][c]]);
  if (rtl) cells.reverse();
  const colorwork = ch.col.some(row => row.some(v => v));
  const tok = cells.filter(c => c[0] !== 'ns').map(([s, col]) => { const d = SYMS.find(x => x.id === s); return (rs ? d.rs : d.ws) + (colorwork ? ' ' + LETTERS[col] : ''); });
  const runs = []; tok.forEach(t => { const l = runs[runs.length - 1]; if (l && l[0] === t) l[1]++; else runs.push([t, 1]); });
  const text = runs.map(([t, n]) => { const [a, ...rest] = t.split(' '); return a + (n > 1 ? n : '') + (rest.length ? ' (' + rest.join(' ') + ')' : ''); }).join(', ');
  return { head: `Row ${r + 1}${ch.round ? '' : rs ? ' (RS)' : ' (WS)'}`, text: text || '—', sts: tok.length };
}
function chWritten() {
  const { ch } = CH, cur = ch.done % ch.h, colorwork = ch.col.some(row => row.some(v => v));
  const legend = colorwork ? `<div class="label" style="margin:8px 0">${ch.colors.map((c, i) => `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${c};border:1px solid #d5cdbb;vertical-align:-1px"></span> ${LETTERS[i]}`).join(' &nbsp; ')}</div>` : '';
  $('#ch-text').innerHTML = legend + Array.from({ length: ch.h }, (_, r) => { const t = rowText(ch, r); const on = CH.mode === 'knit' && r === cur;
    return `<div class="step" style="${on ? 'background:#fdf0cf;border-radius:12px;padding:10px 12px;margin:6px 0;border-top:0' : ''}"><h3>${t.head}<em>${t.sts} sts</em></h3><div style="margin-bottom:8px">${esc(t.text)}</div></div>`; }).join('');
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
  if (S.active && S.active.pid === p.id) { if (!S.active.resumedAt) S.active.resumedAt = Date.now(); S.active.taps.push(elapsed(S.active)); }
  if (navigator.vibrate) navigator.vibrate(12);
  save(); chSync(true);
}

function chDialog(p, ch) {
  openDialog(`<h2>${ch ? 'Chart settings' : 'New chart'}</h2>
    <label class="field"><span>Name</span><input id="c-name" value="${esc(ch ? ch.name : '')}" placeholder="e.g. Yoke colorwork"></label>
    <div class="two"><label class="field"><span>Stitches wide</span><input id="c-w" type="number" min="1" max="120" value="${ch ? ch.w : 20}"></label>
    <label class="field"><span>Rows tall</span><input id="c-h" type="number" min="1" max="120" value="${ch ? ch.h : 20}"></label></div>
    <label class="field"><span>Worked</span><select id="c-round"><option value="0" ${ch && !ch.round ? 'selected' : ''}>Flat (RS right-to-left, WS left-to-right)</option><option value="1" ${ch && ch.round ? 'selected' : ''}>In the round (every row right-to-left)</option></select></label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-ch="save" data-pid="${p.id}" data-id="${ch ? ch.id : ''}">Save</button></div>
    ${ch ? `<button class="btn" style="margin-top:10px;width:100%" data-ch="clear" data-pid="${p.id}" data-id="${ch.id}">Reset progress</button><button class="btn danger sm" style="margin-top:10px;width:100%" data-ch="delete" data-pid="${p.id}" data-id="${ch.id}">Delete chart</button>` : ''}`);
}

function chAction(el) {
  const k = el.dataset.ch, d = el.dataset;
  const tools = () => { chTools(); chSync(); };
  const A = {
    new: () => chDialog(getProject(d.pid), null),
    settings: () => chDialog(CH.p, CH.ch),
    save: () => {
      const p = getProject(d.pid), w = clampInt($('#c-w').value, 1, 120), h = clampInt($('#c-h').value, 1, 120), name = $('#c-name').value.trim() || 'Chart', round = $('#c-round').value === '1';
      p.charts = p.charts || [];
      if (d.id) { const ch = p.charts.find(c => c.id === d.id); ch.name = name; ch.round = round; if (w !== ch.w || h !== ch.h) resizeChart(ch, w, h); save(); closeDialog(); if (CH && CH.ch === ch) chRenderAll(); else render(); }
      else { const ch = newChart(name, w, h, round); p.charts.push(ch); save(); closeDialog(); location.hash = '#/chart/' + p.id + '/' + ch.id; }
    },
    clear: () => { const ch = getProject(d.pid).charts.find(c => c.id === d.id); ch.done = 0; ch.col_ = 0; save(); closeDialog(); if (CH) chSync(true); },
    delete: () => { if (!confirm('Delete this chart?')) return; const p = getProject(d.pid); p.charts = p.charts.filter(c => c.id !== d.id); save(); closeDialog(); location.hash = '#/p/' + p.id; },
    mode: () => { CH.mode = d.m; chRenderAll(); },
    sym: () => { CH.layer = 'sym'; CH.sym = d.id; tools(); },
    color: () => { CH.layer = 'col'; CH.col = +d.i; tools(); },
    zin: () => { CH.cs = Math.min(56, CH.cs + 4); chSync(); },
    zout: () => { CH.cs = Math.max(10, CH.cs - 4); chSync(); },
    mirror: () => { CH.mirror = !CH.mirror; tools(); },
    pan: () => { CH.pan = !CH.pan; tools(); },
    stitch: () => { const ch = CH.ch; ch.col_++; if (ch.col_ >= ch.w) return chRowDone(); save(); chSync(); },
    rowdone: chRowDone,
    pause: () => { const a = S.active; if (!a) return; if (a.resumedAt) { a.acc = elapsed(a); a.resumedAt = null; } else a.resumedAt = Date.now(); save(); chBar(); },
    finish: finishDialog,
    start: () => { startSession(CH.p.id, selectedSection(CH.p)); chSync(); },
    rowup: () => { CH.ch.done++; CH.ch.col_ = 0; save(); chSync(true); },
    rowdown: () => { CH.ch.done = Math.max(0, CH.ch.done - 1); CH.ch.col_ = 0; if (S.active && S.active.pid === CH.p.id) S.active.taps.pop(); save(); chSync(true); }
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
  cv.addEventListener('pointerdown', e => { if (CH.mode !== 'edit' || (CH.pan && e.pointerType === 'touch')) return; down = true; cv.setPointerCapture(e.pointerId); paint(cellAt(e)); });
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
  const sw = document.querySelector(`.swatch[data-i="${CH.col}"]`); if (sw) sw.style.background = e.target.value;
});
document.addEventListener('change', e => { if (e.target.dataset.chcolor !== undefined) save(); });
