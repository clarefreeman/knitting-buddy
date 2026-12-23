// ---------- "Unraveled" share cards (canvas, 1080x1350) ----------
const W = 1080, H = 1350;
const C = { bg: '#f8f4ec', card: '#ffffff', line: '#e6dfd0', ink: '#222433', muted: '#52584c', blue: '#7c94f8', green: '#367272', pill: '#fbe5b4', pillInk: '#8d4829' };
const SERIF = `'Instrument Serif', Georgia, serif`, SANS = `'Instrument Sans', -apple-system, system-ui, sans-serif`;
const PALETTE = ['#7c94f8', '#367272', '#f5bb49', '#de76b9', '#ed6c34', '#4b1434'];

function mk(bg = C.bg, h = H) { const c = document.createElement('canvas'); c.width = W; c.height = h; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, W, h); return [c, x]; }
function rr(x, X, Y, w, h, r, fill, stroke) { x.beginPath(); x.roundRect(X, Y, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 2; x.stroke(); } }
function txt(x, s, X, Y, size, { font = SANS, weight = 500, color = C.ink, align = 'left', ls = 0, italic = false } = {}) {
  if (font === SERIF) weight = 400; // Instrument Serif: regular / italic only
  x.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`; x.fillStyle = color; x.textAlign = align; x.letterSpacing = ls + 'px'; x.fillText(s, X, Y);
}
function pill(x, s, X, Y) { x.font = `500 28px ${SANS}`; const w = x.measureText(s).width + 52; rr(x, X, Y, w, 56, 28, C.pill); txt(x, s, X + 26, Y + 38, 28, { color: C.pillInk }); return w; }
function trip(x, items, Y, vc = C.ink, lc = C.muted) {
  const colW = (W - 200) / items.length;
  items.forEach((it, i) => {
    const X = 100 + i * colW + (i ? 36 : 0);
    if (i) { x.fillStyle = C.line; x.fillRect(100 + i * colW, Y - 10, 2, 120); }
    txt(x, it[0], X, Y + 56, 62, { weight: 500, ls: -2, color: vc });
    txt(x, it[1], X, Y + 104, 30, { color: lc, weight: 400 });
  });
}
// the line at the foot of every card: your handle if you've typed one on the share page, else the app name
const shareFoot = () => (S.shareFoot || '').trim() || 'Knitting Buddy';
function footer(x, base = H - 92, color = C.muted) { txt(x, shareFoot(), W / 2, base, 28, { color, align: 'center', weight: 500 }); }

function strand(x, X, Y, w, h, color, thick = 9) {
  x.beginPath(); x.moveTo(X, Y + h * .7);
  x.bezierCurveTo(X + w * .2, Y - h * .1, X + w * .3, Y + h * 1.2, X + w * .5, Y + h * .5);
  x.bezierCurveTo(X + w * .7, Y - h * .2, X + w * .85, Y + h * 1.1, X + w, Y + h * .2);
  x.strokeStyle = color; x.lineWidth = thick; x.lineCap = 'round'; x.stroke();
}
function ball(x, cx, cy, r) {
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = C.blue; x.fill(); x.clip();
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 7; x.lineCap = 'round';
  for (let i = -3; i <= 3; i++) { x.beginPath(); x.ellipse(cx, cy, r * 1.25, r * (.35 + Math.abs(i) * .12), (i * .35), 0, 7); x.stroke(); }
  x.restore();
}

function insights(p) {
  const logs = p.logs.filter(l => l.src !== 'set' && !l.kind && p.sections.find(s => s.id === l.sid));
  const st = stats(p);
  const days = {}; const hours = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };
  logs.forEach(l => {
    const k = dayKey(l.start); days[k] = (days[k] || 0) + l.sec;
    const h = new Date(l.start).getHours();
    hours[h >= 5 && h < 12 ? 'Morning' : h < 17 && h >= 12 ? 'Afternoon' : h >= 17 && h < 22 ? 'Evening' : 'Night'] += l.sec;
  });
  const keys = Object.keys(days);
  const times = keys.map(k => { const [y, m, d] = k.split('-').map(Number); return +new Date(y, m - 1, d); }).sort((a, b) => a - b);
  let best = times.length ? 1 : 0, run = 1;
  for (let i = 1; i < times.length; i++) { run = Math.round((times[i] - times[i - 1]) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); }
  const busiestKey = keys.sort((a, b) => days[b] - days[a])[0];
  const timed = logs.filter(l => l.rows >= 5 && l.sec > 0 && !isCast(p, l.sid)).map(l => l.sec / l.rows);
  const fav = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  const first = Math.min(...logs.map(l => l.start)), last = Math.max(...logs.map(l => l.start));
  // early estimate: pace over first 20% of rows x total target rows (if no manual guess)
  let early = 0;
  const chrono = [...logs].sort((a, b) => a.start - b.start); const need = st.targetRows * .2;
  let r = 0, s = 0; for (const l of chrono) { if (r >= need && r > 0) break; r += l.rows; s += l.sec; }
  if (r) early = s / r * st.targetRows;
  const stitches = p.sections.reduce((a, sc) => a + (sc.sts ? (st.per.find(x => x.s.id === sc.id).rows * sc.sts) : 0), 0);
  return {
    st, logs, nDays: keys.length, span: logs.length ? Math.max(1, Math.round((last - first) / 864e5) + 1) : 0, streak: best,
    busiest: busiestKey ? { key: busiestKey, sec: days[busiestKey] } : null,
    fastest: timed.length ? Math.min(...timed) : 0, slowest: timed.length ? Math.max(...timed) : 0,
    fav: fav && fav[1] ? fav[0] : '–', early, stitches, sessions: logs.length
  };
}

// ---- Project cards: feed (1080 x 1350) and story (1080 x 1920) are drawn separately, from the same facts ----
// Layout comes from the Figma "Share" frames: white card inset 52, radius 64, 64 of padding, so content runs x 116 → 964.
const AU = '#4b1434', AU7 = 'rgba(75,20,52,.7)', L = 116, R = W - 116, CW = R - L, PAL = ['#7c94f8', '#367272', '#f5bb49', '#de76b9', '#ed6c34', '#4b1434', '#ab9e36', '#deddfa'];
const card = (x, h) => rr(x, 52, 52, W - 104, h - 104, 64, C.card);
const foot = (x, h, size = 28) => txt(x, shareFoot(), W / 2, h - 116 - size * .25, size, { color: AU7, align: 'center', weight: 500 });
// largest size (down to `min`) at which one line of serif text fits `maxW`
function fitSerif(x, s, size, ls, italic, maxW, min = 48) {
  for (; size > min; size -= 4) { x.font = `${italic ? 'italic ' : ''}400 ${size}px ${SERIF}`; x.letterSpacing = ls + 'px'; if (x.measureText(s).width <= maxW) break; }
  return size;
}
function clip(x, s, font, maxW) { x.font = font; if (x.measureText(s).width <= maxW) return s; while (s.length > 1 && x.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s.trim() + '…'; }
// big heading: serif, top at y = 116 (a line of serif sits .99 of its size below its top)
function head(x, title, size = 128) { const s = fitSerif(x, title, size, -2, false, CW); txt(x, title, L, 116 + s * .99, s, { font: SERIF, ls: -2, color: AU }); }
const SHARE_STATUS = { finished: 'Finished Object', progress: 'Work in progress', planned: 'Planned', hold: 'On hold', frogged: 'Frogged' };

// "name unraveled", the time it took, and rows / stitches / days knit. The story adds a status pill and a photo.
function drawTotal(o, H) {
  const story = H > 1400, [c, x] = mk('#deddfa', H); card(x, H);
  let top = 116;
  if (story) {
    x.font = `600 34px ${SANS}`; x.letterSpacing = '0px'; const w = x.measureText(o.status).width + 60;
    rr(x, L, 116, w, 69, 35, '#ed6c34'); txt(x, o.status, L + 30, 163, 34, { weight: 600, color: C.bg }); top = 225;
  }
  const s = fitSerif(x, o.name, 120, -2, false, CW, 56), nm = clip(x, o.name, x.font, CW), b2 = top + 206.4;
  txt(x, nm, L, b2 - .92 * s, s, { font: SERIF, ls: -2, color: AU }); txt(x, 'unraveled', L, b2, s, { font: SERIF, italic: true, ls: -2, color: '#de76b9' });
  if (story) {
    const Y = 493, h = 489;
    x.save(); x.beginPath(); x.roundRect(L, Y, CW, h, 52); x.clip();
    if (o.photo) { const k = Math.max(CW / o.photo.width, h / o.photo.height), w = o.photo.width * k, hh = o.photo.height * k; x.drawImage(o.photo, L + (CW - w) / 2, Y + (h - hh) / 2, w, hh); }
    else { x.fillStyle = C.bg; x.fillRect(L, Y, CW, h); ball(x, 280, Y + 250, 130); strand(x, 360, Y + 190, 540, 130, C.blue); strand(x, 360, Y + 235, 540, 130, '#c7d2fc', 6); }
    x.restore();
  }
  const sp = story ? 1093 : 435, nb = story ? 1378 : 753, ov = story ? 1502 : 882, sz = story ? 64 : 56;
  txt(x, 'I spent', L, sp, 64, { font: SERIF, italic: true, ls: -1, color: AU7 });
  let ns = story ? 300 : 330; for (; ns > 150; ns -= 6) { x.font = `400 ${ns}px ${SERIF}`; x.letterSpacing = '-4px'; if (x.measureText(o.time).width <= CW) break; }
  txt(x, o.time, L, nb, ns, { font: SERIF, ls: -4, color: AU });
  txt(x, `over ${o.days} of ${o.span} day${o.span === 1 ? '' : 's'}`, L, ov, sz, { font: SERIF, italic: true, ls: -1, color: AU7 });
  const T = story ? 1602 : 1002, XS = [L, 411, 707];
  o.stats.forEach((it, i) => {
    let fs = 64; for (; fs > 40; fs -= 2) { x.font = `600 ${fs}px ${SANS}`; x.letterSpacing = '0px'; if (x.measureText(it[0]).width <= 245) break; }
    txt(x, it[0], XS[i], T + 62, fs, { weight: 600, color: AU }); txt(x, it[1], XS[i], T + 113, 30, { color: AU7, weight: 400 });
    if (i) { x.fillStyle = C.line; x.fillRect(i === 1 ? 373 : 669, T, 2, 90); }
  });
  story ? foot(x, H, 34) : foot(x, H); return c;
}

// "Where the hours went": a strand of the sections and a row for each (the feed fits five, the story eight; the rest fold into Other)
function drawHours(o, H) {
  const story = H > 1400, [c, x] = mk('#f7c9db', H); card(x, H); head(x, 'Where the hours went', 88);
  const max = story ? 8 : 5, tot = o.list.reduce((a, r) => a + r.sec, 0) || 1; let list = o.list.map((r, i) => ({ ...r, col: PAL[i % PAL.length] }));
  if (list.length > max) { const rest = list.slice(max - 1); list = [...list.slice(0, max - 1), { name: 'Other', sec: rest.reduce((a, r) => a + r.sec, 0), col: '#cfc8b8' }]; }
  const avail = CW - 6 * (list.length - 1); let X = L;
  list.forEach(r => { const w = Math.max(14, r.sec / tot * avail); rr(x, X, 266, w, 28, 14, r.col); X += w + 6; });
  list.forEach((r, i) => {
    const t = 330 + i * 159, d = fmtDur(r.sec);
    x.fillStyle = r.col; x.beginPath(); x.arc(L + 13, t + 62, 13, 0, 7); x.fill();
    x.font = `600 48px ${SANS}`; x.letterSpacing = '0px'; const tw = x.measureText(d).width;
    txt(x, clip(x, r.name, `400 60px ${SERIF}`, R - tw - 40 - 162), 162, t + 82.4, 60, { font: SERIF, ls: -2, color: AU });
    txt(x, d, R, t + 60.7, 48, { weight: 600, color: AU, align: 'right' });
    txt(x, Math.round(r.sec / tot * 100) + '%', R, t + 102.2, 28, { color: AU7, weight: 400, align: 'right' });
  });
  foot(x, H); return c;
}

// "Your pace": the session-by-session line and five habits
function drawPaceCard(o, H) {
  const [c, x] = mk('#f5bb49', H); card(x, H); head(x, 'Your pace', 128);
  const pts = o.pts;
  if (pts.length > 1) {
    const min = Math.min(...pts), max = Math.max(...pts), sp = max - min || 1, yT = 352, hL = 93, yB = 471;
    const P = pts.map((v, i) => [L + i * CW / (pts.length - 1), yT + hL - (v - min) / sp * hL]);
    const g = x.createLinearGradient(0, yT, 0, yB); g.addColorStop(0, 'rgba(124,148,248,.35)'); g.addColorStop(1, 'rgba(124,148,248,0)');
    x.beginPath(); P.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.lineTo(R, yB); x.lineTo(L, yB); x.fillStyle = g; x.fill();
    x.beginPath(); P.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.strokeStyle = C.blue; x.lineWidth = 6; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke();
  }
  o.rows.forEach((r, i) => {
    const t = 507 + i * 135; x.fillStyle = C.line; x.fillRect(L, t + 97, CW, 2);
    txt(x, r[0], L, t + 61, 34, { color: AU7, weight: 400 });
    txt(x, clip(x, r[1], `400 56px ${SERIF}`, CW - 420), R, t + 67.4, 56, { font: SERIF, ls: -2, color: AU, align: 'right' });
  });
  foot(x, H); return c;
}

// "Plan vs. reality": your estimate against what it took
function drawPlan(o, H) {
  const [c, x] = mk('#7c94f8', H); card(x, H); head(x, 'Plan vs. reality', 128);
  if (o.guess && o.actual) {
    const mx = Math.max(o.guess, o.actual);
    [[o.label, o.guess, 353, 490, 544, '#f7c9db', '#ed6c34'], [o.actLabel, o.actual, 643, 780, 834, '#f8f4ec', '#ab9e36']].forEach(b => {
      txt(x, b[0], L, b[2], 36, { color: AU7, weight: 400 }); txt(x, fmtDur(b[1]), L, b[3], 110, { font: SERIF, ls: -2, color: AU });
      rr(x, L, b[4], CW, 28, 14, b[5]); rr(x, L, b[4], Math.max(28, CW * b[1] / mx), 28, 14, b[6]);
    });
    const d = Math.round((o.actual / o.guess - 1) * 100); rr(x, L, 898, CW, 230, 36, '#f8f4ec');
    txt(x, d === 0 ? 'Right on the money' : `${Math.abs(d)}% ${d > 0 ? 'longer' : 'faster'} than expected`, 152, 1005.3, 72, { font: SERIF, ls: -2, color: AU });
    txt(x, d > 0 ? 'Knitting always takes a little longer than we think.' : 'You knit faster than you planned.', 152, 1079.6, 40, { font: SERIF, italic: true, ls: -1, color: AU7 });
  } else txt(x, 'Log more rows to unlock this card.', L, 400, 44, { font: SERIF, color: AU });
  foot(x, H); return c;
}

// "What it took": yarn and dates, only when details were filled in
function drawTook(o, H) {
  const [c, x] = mk('#cfe5e2', H); card(x, H); head(x, 'What it took', 128);
  let Y = 350;
  if (o.total) { txt(x, 'Yarn used', L, Y, 46, { font: SERIF, italic: true, color: AU7 }); txt(x, o.total, L, Y + 150, fitSerif(x, o.total, 150, -4, false, CW, 80), { font: SERIF, ls: -4, color: AU }); Y += 250; }
  o.yarns.forEach(y => { rr(x, L, Y - 36, 18, 18, 9, y.col); x.font = `500 38px ${SANS}`; x.letterSpacing = '0px'; const aw = x.measureText(y.amt).width; txt(x, clip(x, y.name, `400 38px ${SERIF}`, R - aw - 30 - (L + 34)), L + 34, Y - 18, 38, { font: SERIF, color: AU }); txt(x, y.amt, R, Y - 18, 38, { align: 'right', color: AU }); Y += 74; });
  Y = Math.max(Y + 30, 840);
  o.rows.forEach((r, i) => { const yy = Y + i * 110; x.fillStyle = C.line; x.fillRect(L, yy - 40, CW, 2); txt(x, r[0], L, yy + 28, 34, { color: AU7, weight: 400 }); txt(x, r[1], R, yy + 28, 44, { font: SERIF, align: 'right', color: AU }); });
  foot(x, H); return c;
}

// "Good company": what was on while you knit, only when sessions were paired with something. The top title, a strand of everything, then a row each
function drawCompany(o, H) {
  const [c, x] = mk('#e3d4f2', H); card(x, H); head(x, 'Good company', 128);
  txt(x, 'Most time with', L, 360, 46, { font: SERIF, italic: true, color: AU7 });
  x.font = `500 40px ${SANS}`; x.letterSpacing = '-1px'; const tw = x.measureText(o.topT).width, fs = fitSerif(x, o.nm, 84, -3, false, CW - tw - 30, 56);
  txt(x, o.nm, L, 474, fs, { font: SERIF, ls: -3, color: o.cols[0] }); txt(x, o.topT, R, 474, 40, { ls: -1, color: AU, align: 'right' });
  txt(x, o.sub, L, 544, 40, { font: SERIF, italic: true, color: AU7 });
  const all = [{ sec: o.topSec }, ...o.more], tot = all.reduce((a, e) => a + e.sec, 0) || 1, avail = CW - 4 * (all.length - 1); let X = L;
  all.forEach((e, i) => { const w = Math.max(20, e.sec / tot * avail); rr(x, X, 615, w, 34, 17, i ? o.more[i - 1].col : o.cols[0]); X += w + 4; });
  o.more.forEach((e, i) => {
    const Y = 700 + i * 92; x.fillStyle = e.col; x.beginPath(); x.arc(L + 16, Y + 14, 12, 0, 7); x.fill();
    x.font = `500 40px ${SANS}`; x.letterSpacing = '-1px'; const room = R - x.measureText(e.t).width - 30 - (L + 50);
    const nm = clip(x, e.name, `400 44px ${SERIF}`, room); txt(x, nm, L + 50, Y + 28, 44, { font: SERIF, ls: -1, color: AU });
    if (e.author && nm === e.name) { x.font = `400 44px ${SERIF}`; x.letterSpacing = '-1px'; const nw = x.measureText(nm + ' ').width, ar = clip(x, 'by ' + e.author, `italic 400 44px ${SERIF}`, room - nw); if (nw < room) txt(x, ar, L + 50 + nw, Y + 28, 44, { font: SERIF, italic: true, ls: -1, color: 'rgba(75,20,52,.5)' }); }
    txt(x, e.t, R, Y + 28, 40, { align: 'right', ls: -1, color: AU });
  });
  o.rows.forEach((r, i) => { const Y = 1130 + i * 110; x.fillStyle = C.line; x.fillRect(L, Y - 40, CW, 2); txt(x, r[0], L, Y + 28, 32, { color: AU7, weight: 400 }); txt(x, r[1], R, Y + 28, 44, { font: SERIF, align: 'right', color: AU }); });
  foot(x, H); return c;
}

// the photo for the story card lives in IndexedDB beside the pattern files
async function loadPhoto(pid) {
  try { const r = await idb.get('photo:' + pid); return r && r.blob ? await createImageBitmap(r.blob) : null; } catch (e) { return null; }
}
async function savePhoto(pid, file) {
  const bm = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bm.width, bm.height)), c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
  c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); await idb.put('photo:' + pid, { blob, name: 'photo', type: 'img' });
}

async function buildSlides(p) {
  try { await Promise.all([document.fonts.load(`400 80px 'Instrument Serif'`), document.fonts.load(`italic 400 40px 'Instrument Serif'`), document.fonts.load(`500 30px "Instrument Sans"`), document.fonts.load(`600 30px "Instrument Sans"`)]); } catch (e) {}
  const I = insights(p), st = I.st, out = [], photo = await loadPhoto(p.id);
  const add = (draw, o) => { const c = draw(o, H); c._story = draw(o, 1920); out.push(c); };

  // 1 — total
  add(drawTotal, { name: p.name.replace(/\s*\(sample\)/, ''), photo, status: SHARE_STATUS[projStatus(p)] || 'Work in progress', time: fmtDur(st.totalSec), days: I.nDays, span: I.span, stats: [[fmtNum(st.totalRows), 'Rows'], [I.stitches ? fmtNum(I.stitches) : '–', 'Stitches'], [String(I.nDays), 'Days knit']] });

  // 2 — time by section
  add(drawHours, { list: [...st.per].filter(r => r.sec > 0).sort((a, b) => b.sec - a.sec).map(r => ({ name: r.s.name, sec: r.sec })) });

  // 3 — pace & habits
  { const rowsBy = {}; I.logs.forEach(l => { const s = p.sections.find(q => q.id === l.sid); if (s && s.kind && s.kind !== 'cast') rowsBy[s.kind] = (rowsBy[s.kind] || 0) + l.rows; });
    const topK = Object.entries(rowsBy).sort((a, b) => b[1] - a[1])[0], longest = Math.max(0, ...I.logs.map(l => l.sec));
    const best = I.busiest ? (() => { const [y, m, d] = I.busiest.key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); })() : '–';
    add(drawPaceCard, { pts: sessionPoints(p), rows: [['Average row', st.avg ? fmtDur(st.avg) : '–'], ['Average stitch', st.secPerStitch ? st.secPerStitch.toFixed(2) + 's' : '–'], ['Most used stitch pattern', topK ? kindName(topK[0]).toLowerCase() : '–'], ['Longest session', longest ? fmtDur(longest) : '–'], ['Best day', best]] }); }

  // 4 — vs estimate
  { const done = st.pct >= 0.98;
    add(drawPlan, { guess: p.estHours ? p.estHours * 3600 : I.early, actual: done ? st.totalSec : st.projected, label: p.estHours ? 'You estimated' : 'Early-pace estimate', actLabel: done ? 'It actually took' : 'Projected to take' }); }

  // 5 — materials & dates (only when details were filled in)
  if (typeof infoEnsure === 'function') {
    infoEnsure(p); const u = p.yarnUnit, tot = {}; let all = 0;
    p.sections.forEach(sc => Object.entries(sc.yarn || {}).forEach(([id, v]) => { const n = parseFloat(v) || 0; tot[id] = (tot[id] || 0) + n; all += n; }));
    const yarns = p.yarns.filter(y => tot[y.id] > 0 || y.name), start = infoStart(p), fin = ['finished'].includes(projStatus(p)) && p.logs.length ? new Date(Math.max(...p.logs.map(l => l.start))) : null, by = iDate(p.finishBy);
    const needles = [...new Set(p.needles.filter(n => parseFloat(n.mm)).map(n => n.mm + ' mm'))];
    // amounts as "710 g / 1200 m": the other unit comes from grams and metres per skein; left out when a yarn can't be converted
    const num = v => parseFloat(v) || 0, conv = (y, t) => { const sk = num(y.skein), mp = num(y.yds); let g = null, m = null; if (u === 'g') { g = t; if (sk && mp) m = t / sk * mp; } else if (u === 'm') { m = t; if (sk && mp) g = t / mp * sk; } else { m = t * .9144; if (sk && mp) g = m / mp * sk; } return { g, m: u === 'yd' ? t : m }; };
    const lenU = u === 'yd' ? 'yd' : 'm', fmtA = (g, m) => [g != null && `${fmtNum(Math.round(g))} g`, m != null && `${fmtNum(Math.round(m))} ${lenU}`].filter(Boolean).join(' / ');
    const used = p.yarns.filter(y => tot[y.id] > 0).map(y => conv(y, tot[y.id])), sumOf = k => used.length && used.every(c => c[k] != null) ? used.reduce((a, c) => a + c[k], 0) : null;
    const total = all ? fmtA(sumOf('g'), sumOf('m')) || `${fmtNum(all)} ${u}` : '';
    if (all || yarns.length || needles.length || start || by) {
      const fd = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      add(drawTook, { total, yarns: yarns.slice(0, 4).map(y => ({ col: PAL[p.yarns.indexOf(y) % PAL.length], name: y.name || 'Yarn', amt: tot[y.id] > 0 ? (() => { const c = conv(y, tot[y.id]); return fmtA(c.g, c.m) || `${fmtNum(tot[y.id])} ${u}`; })() : '' })),
        rows: [needles.length ? ['Needles', needles.slice(0, 3).join(' · ')] : null, start ? ['Started', fd(start)] : null, fin ? ['Finished', fd(fin)] : by ? ['Finish by', fd(by)] : null].filter(Boolean) });
    }
  }
  // 6 — what kept you company (only when sessions were paired with something)
  if (typeof mediaStats === 'function') {
    const arr = p.logs.filter(l => l.src !== 'set' && !l.kind).map(l => ({ l, s: p.sections.find(s => s.id === l.sid) })).filter(x => x.s), M = mediaStats(arr);
    if (M.items.length) {
      const top = M.items[0], none = Math.max(0, M.tot - M.withSec), COL = ['#7c94f8', '#de76b9', '#367272', '#f5bb49'], slots = none > 0 ? 3 : 4;
      let rest = M.items.slice(1).map(e => ({ name: e.m.name, author: e.m.type === 'book' ? e.m.author : '', sec: e.sec }));
      if (rest.length > slots) rest = [...rest.slice(0, slots - 1), { name: 'Other', sec: rest.slice(slots - 1).reduce((a, e) => a + e.sec, 0) }];
      rest = rest.map((e, i) => ({ ...e, col: e.name === 'Other' ? '#cfc8b8' : COL[i + 1], t: fmtDur(e.sec) })); if (none > 0) rest.push({ name: 'Nothing', sec: none, col: '#ed6c34', t: fmtDur(none) });
      add(drawCompany, { nm: top.m.name, topT: fmtDur(top.sec), topSec: top.sec, cols: COL, more: rest,
        sub: top.m.type === 'book' && top.m.author ? `${fmtDur(top.sec)} · by ${top.m.author}` : `${fmtDur(top.sec)} · ${top.sessions} session${top.sessions === 1 ? '' : 's'} · ${mediaTypeName(top.m.type).toLowerCase()}`,
        rows: [M.fast ? ['Fastest with', M.fast.m.name.length > 16 ? M.fast.m.name.slice(0, 15) + '…' : M.fast.m.name] : ['Different titles', String(M.items.length)]] });
    }
  }
  return out;
}

const photoField = async p => {
  const has = !!(await loadPhoto(p.id));
  return `<div class="field" style="margin:0 0 14px"><span>Photo for the story card</span><div style="display:flex;gap:8px;align-items:center"><label class="btn sm" style="cursor:pointer">${has ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" hidden id="share-photo" data-pid="${p.id}"></label>${has ? '<button class="btn sm" id="share-photo-del" data-pid="' + p.id + '">Remove</button>' : ''}</div></div>`;
};

async function shareView(p) {
  const el = $('#app');
  el.innerHTML = `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a><header class="hd"><h1>Unraveled</h1></header>${footField()}${await photoField(p)}<div class="slides" id="slides"><div class="label">Spinning up your cards…</div></div>`;
  if (!p.logs.length) { $('#slides').innerHTML = '<div class="card empty"><h2>Nothing to unravel yet</h2><p>Log a few sessions first.</p></div>'; return; }
  const cards = await buildSlides(p); const box = $('#slides'); if (!box) return;
  box.innerHTML = ''; box._build = () => buildSlides(p);
  box._base = cards; showSlides(box);
}
// Feed (1080 x 1350) is how the cards are drawn. Story (1080 x 1920) puts the same card in the middle on its own background colour, which leaves
// Instagram's top and bottom story controls clear.
const asStory = c => {
  const o = document.createElement('canvas'); o.width = W; o.height = 1920; const x = o.getContext('2d'), p = c.getContext('2d').getImageData(4, 4, 1, 1).data;
  x.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; x.fillRect(0, 0, W, 1920); x.drawImage(c, 0, (1920 - H) / 2); return o;
};
function showSlides(box) {
  const story = S.shareFmt === 'story', cards = box._base.filter(c => !(story && c._skipStory)).map(c => story ? (c._story || asStory(c)) : c);
  box.innerHTML = `<div class="seg wz-seg">${[['feed', 'Feed · 4:5'], ['story', 'Story · 9:16']].map(([v, l]) => `<button class="${(story ? 'story' : 'feed') === v ? 'on' : ''}" data-fmt="${v}">${l}</button>`).join('')}</div>`;
  cards.forEach((c, i) => {
    const d = document.createElement('div'); d.className = 'slide'; d.appendChild(c);
    d.insertAdjacentHTML('beforeend', `<div class="btns"><button class="btn" data-dl="${i}">Download</button><button class="btn dark" data-share="${i}">Share</button></div>`);
    box.appendChild(d);
  });
  box._cards = cards;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fmt]'), box = $('#slides'); if (!b || !box || !box._base) return;
  S.shareFmt = b.dataset.fmt; save(); const y = window.scrollY; showSlides(box); window.scrollTo(0, y);
});
const footField = () => `<label class="field" style="margin:0 0 14px"><span>Footer on the cards (your handle, say)</span><input id="share-foot" value="${esc(S.shareFoot || '')}" placeholder="Knitting Buddy" autocapitalize="off" autocomplete="off"></label>`;
document.addEventListener('change', async e => {
  if (e.target.id === 'share-photo') { const f = e.target.files[0]; if (!f) return; try { await savePhoto(e.target.dataset.pid, f); } catch (err) { alert('Could not read that photo.'); return; } const p = getProject(e.target.dataset.pid); if (p) shareView(p); return; }
  if (e.target.id !== 'share-foot') return;
  S.shareFoot = e.target.value.trim(); save(); const box = $('#slides'); if (!box || !box._build) return;
  box._base = await box._build(); const y = window.scrollY; showSlides(box); window.scrollTo(0, y);
});
async function exportCard(i, share) {
  const c = $('#slides')._cards[i]; const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], `${$('#slides').dataset.name || 'unraveled'}-${S.shareFmt === 'story' ? 'story' : 'feed'}-${i + 1}.png`, { type: 'image/png' });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// ---------- Stats share cards: the day, week or month shown on the Stats tab ----------
// "This week unraveled": drawn at feed size (1080 x 1350) or story size (1080 x 1920), where the card fills the screen and adds "where the hours went"
// two-tone heading: plain words in aubergine, then an italic accent ("When I knit *this week*"), shrunk to fit one line
function twoTone(x, plain, accent, accCol, base, color = '#4b1434') {
  let size = 120, w1 = 0;
  for (; ; size -= 4) { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; w1 = x.measureText(plain + ' ').width; x.font = `italic 400 ${size}px ${SERIF}`; if (w1 + x.measureText(accent).width <= 880 || size <= 44) break; }
  txt(x, plain + ' ', 100, base, size, { font: SERIF, ls: -3, color }); txt(x, accent, 100 + w1, base, size, { font: SERIF, italic: true, color: accCol, ls: -3 });
}
const AUBG = '#4b1434', DASH = '#e6dfd0';
const dashRule = (x, Y) => { x.save(); x.setLineDash([12, 12]); x.strokeStyle = DASH; x.lineWidth = 2; x.beginPath(); x.moveTo(100, Y); x.lineTo(W - 100, Y); x.stroke(); x.restore(); };
const PACEC = ['#7c94f8', '#de76b9', '#f5bb49', '#367272', '#ed6c34', '#4b1434'];
// "When I knit this week": the day bars and the three little facts under them
function drawWhen(x, o, T) {
  const X0 = 100, Y0 = T + 157, h = 400, w = W - 200, vals = o.vals, labels = o.labels, gap = vals.length > 10 ? 6 : 22, bw = (w - gap * (vals.length - 1)) / vals.length, mx = Math.max(1, ...vals);
  const DAYCOL = ['#de76b9', '#4b1434', '#367272', '#ab9e36', '#ed6c34', '#f5bb49', '#f7c9db'];
  vals.forEach((v, i) => { const bh = v ? Math.max(14, v / mx * h) : 6, bx = X0 + i * (bw + gap); rr(x, bx, Y0 + h - bh, bw, bh, Math.min(14, bw / 2), DAYCOL[i % 7]);
    if (labels[i]) txt(x, labels[i], bx + bw / 2, Y0 + h + 49, vals.length > 10 ? 28 : 34, { align: 'center', color: AUBG, weight: 500 }); });
  let Y = Y0 + h + 88; o.rows.forEach(r => { dashRule(x, Y); txt(x, r[0], 100, Y + 70, 34, { color: AUBG, weight: 400 }); txt(x, r[1], W - 100, Y + 70, 46, { font: SERIF, align: 'right', color: AUBG }); Y += 108; });
  if (!o.noEnd) dashRule(x, Y); return Y;
}
// "What I knit this week": a strand of the projects and a list under it (4 rows at most, the rest folded into Other)
function drawKnit(x, list, T) {
  const tot = list.reduce((a, e) => a + e.sec, 0) || 1, avail = 880 - 4 * (list.length - 1), ws = list.map(e => Math.max(34, e.sec / tot * avail)), k = avail / ws.reduce((a, b) => a + b, 0); let X = 100;
  list.forEach((e, i) => { rr(x, X, T + 163, ws[i] * k, 34, 17, e.col); X += ws[i] * k + 4; });
  const first = T + 226;
  list.forEach((e, i) => { const top = first + i * 121; x.fillStyle = e.col; x.beginPath(); x.arc(114, top + 30, 14, 0, 7); x.fill();
    const nm = e.name.length > 22 ? e.name.slice(0, 21) + '…' : e.name;
    txt(x, nm, 148, top + 44, 52, { font: SERIF, color: AUBG }); txt(x, fmtDur(e.sec), W - 100, top + 44, 44, { align: 'right', ls: -1, color: AUBG });
    txt(x, plural(e.rows, 'row'), 148, top + 89, 28, { color: 'rgba(75,20,52,.7)', weight: 400 }); txt(x, Math.round(e.sec / tot * 100) + '%', W - 100, top + 89, 28, { color: 'rgba(75,20,52,.7)', weight: 400, align: 'right' }); });
}
// "Pace by stitch type" / "Pace by method": seconds per stitch with a bar each
function drawPace(x, rows, firstTop) {
  const mx = Math.max(...rows.map(g => g.rate));
  rows.forEach((g, i) => { const top = firstTop + i * 126, col = PACEC[i % PACEC.length];
    txt(x, g.name, 100, top + 46, 54, { font: SERIF, ls: -1, color: AUBG }); txt(x, g.rate.toFixed(2) + 's / stitch', W - 100, top + 46, 44, { align: 'right', ls: -1, color: AUBG });
    x.save(); x.globalAlpha = .28; rr(x, 100, top + 72, 880, 22, 11, col); x.restore(); rr(x, 100, top + 72, Math.max(24, 880 * g.rate / mx), 22, 11, col); });
}
// "December unraveled": the month at a glance, with a shaded calendar and the best day (story size adds the best-day box)
function drawMonth(o) {
  const story = o.story, h = story ? 1920 : H, [c, x] = mk(story ? '#ff6117' : '#4b1434', h), AUB = '#4b1434', OL = '#ab9e36', PINK = '#de76b9';
  rr(x, 48, 48, W - 96, h - 96, 44, C.card, story ? '#f7c9db' : '#ed6c34');
  const T = story ? 124 : 88, TB = T + 102, B = TB + 268; let size = 120, w1 = 0;
  for (; ; size -= 4) { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; w1 = x.measureText(o.title + ' ').width; x.font = `italic 400 ${size}px ${SERIF}`; if (w1 + x.measureText('unraveled').width <= W - 200 || size <= 44) break; }
  txt(x, o.title + ' ', 100, TB, size, { font: SERIF, ls: -3, color: AUB }); txt(x, 'unraveled', 100 + w1, TB, size, { font: SERIF, italic: true, color: C.blue, ls: -3 });
  txt(x, fmtDur(o.sum.sec), 100, B, 230, { font: SERIF, ls: -6, color: AUB });
  const lab = 'rgba(75,20,52,.8)';
  trip(x, [[fmtNum(o.sum.rows), 'Rows'], [o.sum.sts ? fmtNum(o.sum.sts) : '–', 'Stitches'], [o.rate, 'Avg stitch rate']], B + 63, OL, lab);
  trip(x, [[String(o.projects), o.projects === 1 ? 'Project' : 'Projects'], [String(o.finished), o.finished === 1 ? 'Finished object' : 'Finished objects'], [plural(o.sum.days, 'day'), 'Of knitting']], B + 199, OL, lab);
  const ruleY = B + 349; x.save(); x.setLineDash([12, 12]); x.strokeStyle = '#d9cfc2'; x.lineWidth = 2; x.beginPath(); x.moveTo(100, ruleY); x.lineTo(W - 100, ruleY); x.stroke(); x.restore();
  // calendar
  const lead = (o.m0.getDay() + 6) % 7, n = o.days.length, rows = Math.ceil((lead + n) / 7), colW = 880 / 7;
  const pitch = story ? (rows > 5 ? 96 : 115.7) : (rows > 5 ? 58 : 72), cell = story ? (rows > 5 ? 86 : 101) : pitch - 10, hd = ruleY + (story ? 61 : 55), r0 = ruleY + (story ? 145.5 : 100), mx = Math.max(1, ...o.days);
  'MTWTFSS'.split('').forEach((ch, i) => txt(x, ch, 100 + colW * i + colW / 2, hd + (story ? 6 : 2), story ? 30 : 24, { weight: 500, color: '#367272', align: 'center' }));
  for (let i = 0; i < n; i++) {
    const idx = lead + i, cx = 100 + colW * (idx % 7) + colW / 2, cy = r0 + Math.floor(idx / 7) * pitch, sec = o.days[i], a = sec ? .5 + .5 * sec / mx : 0;
    if (sec) rr(x, cx - cell / 2, cy - cell / 2, cell, cell, story ? 25 : 18, `rgba(222,118,185,${a.toFixed(2)})`);
    txt(x, String(i + 1), cx, cy + (story ? 13 : 9), story ? 35 : 28, { color: sec ? `rgba(75,20,52,${a.toFixed(2)})` : AUB, align: 'center' });
  }
  const bottom = r0 + (rows - 1) * pitch + cell / 2;
  if (story && o.best) {
    const R2 = bottom + 15, Y = R2 + 42, SUBC = 'rgba(75,20,52,.7)'; x.save(); x.setLineDash([12, 12]); x.strokeStyle = '#d9cfc2'; x.lineWidth = 2; x.beginPath(); x.moveTo(100, R2); x.lineTo(W - 100, R2); x.stroke(); x.restore();
    rr(x, 99, Y, 882, 212, 20, '#f7c9db');
    txt(x, 'Best day of knitting', 139, Y + 62, 28, { color: SUBC, weight: 400 });
    const nm = fmtD(o.best.d, { weekday: 'long', month: 'long', day: 'numeric' }).replace(/(\d+)$/, v => v + ordinalSuffix(+v));
    txt(x, nm, 139, Y + 124, 52, { font: SERIF, color: AUB }); txt(x, fmtDur(o.best.sec), 941, Y + 124, 44, { align: 'right', ls: -1, color: AUB });
    txt(x, `${plural(o.best.rows, 'row')} • ${fmtNum(o.best.sts)} stitches`, 139, Y + 166, 28, { color: SUBC, weight: 400 }); txt(x, 'across ' + plural(o.best.projects, 'project'), 941, Y + 166, 28, { color: SUBC, weight: 400, align: 'right' });
  }
  footer(x, h - (story ? 86 : 92), 'rgba(75,20,52,.7)'); return [c, x];
}
const ordinalSuffix = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10];
function drawUnraveled(o) {
  const h = o.story ? 1920 : H, T = o.story ? 140 : 88, [c, x] = mk(o.story ? '#ff6117' : '#4b1434', h), I = '#d9cfc2', INK = '#4b1434', SUB = o.story ? 'rgba(75,20,52,.7)' : INK;
  rr(x, 48, 48, W - 96, h - 96, 44, C.card, o.story ? '#f7c9db' : '#ed6c34');
  let size = o.older ? 60 : 120, w1 = 0;
  const TB = o.older ? 150 : T + 102, B = o.older ? 401 : T + 432;
  for (; ; size -= 4) { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; w1 = x.measureText(o.title + ' ').width; x.font = `italic 400 ${size}px ${SERIF}`; if (w1 + x.measureText('unraveled').width <= W - 200 || size <= 44) break; }
  txt(x, o.title + ' ', 100, TB, size, { font: SERIF, ls: -3, color: INK }); txt(x, 'unraveled', 100 + w1, TB, size, { font: SERIF, italic: true, color: C.blue, ls: -3 });
  if (!o.older) txt(x, o.range, 100, T + 216, 46, { font: SERIF, italic: true, color: SUB });
  txt(x, fmtDur(o.sum.sec), 100, B, 230, { font: SERIF, ls: -6, color: INK });
  trip(x, [[fmtNum(o.sum.rows), 'Rows'], [o.sum.sts ? fmtNum(o.sum.sts) : '–', 'Stitches'], [o.rate, 'Avg stitch rate']], B + 63, INK, SUB);
  const dash = Y => { x.save(); x.setLineDash([12, 12]); x.strokeStyle = I; x.lineWidth = 2; x.beginPath(); x.moveTo(100, Y); x.lineTo(W - 100, Y); x.stroke(); x.restore(); };
  const strand2 = (Y, items) => { const n = items.length, avail = 880 - 4 * (n - 1), tot = items.reduce((a, e) => a + e.sec, 0) || 1, ws = items.map(e => Math.max(34, e.sec / tot * avail)), k = avail / ws.reduce((a, b) => a + b, 0); let X = 100; items.forEach((e, i) => { rr(x, X, Y, ws[i] * k, 34, 17, e.col); X += ws[i] * k + 4; }); };
  const fit = (s, px, wmax, font) => { x.font = `${font} ${px}px ${SERIF}`; x.letterSpacing = '0px'; while (x.measureText(s).width > wmax && s.length > 3) s = s.slice(0, -2); return s; };
  const footBase = h - (o.story ? 86 : 92), listLimit = footBase - 8;
  let Y = B + 216;
  if (o.media.length) {
    dash(Y); txt(x, 'Accompanied by...', 100, Y + 75, 46, { font: SERIF, italic: true, color: SUB }); strand2(Y + 111, o.media);
    o.media.forEach((e, i) => { const top = Y + 174 + i * 80; x.fillStyle = e.col; x.beginPath(); x.arc(114, top + 26, 14, 0, 7); x.fill(); const nm = e.name.length > 38 ? fit(e.name, 52, 800, '400') + '…' : e.name; txt(x, nm, 148, top + 44, 52, { font: SERIF, ls: 0, color: INK }); });
    Y = Y + 174 + (o.media.length - 1) * 80 + 52 + 36;
  }
  if (o.story && o.projects.length) {
    dash(Y); txt(x, 'Where the hours went', 100, Y + 75, 46, { font: SERIF, italic: true, color: SUB });
    const first = Y + 174, fitN = Math.max(1, Math.floor((listLimit - first + 29) / 121));
    let list = o.projects; if (list.length > fitN) list = [...list.slice(0, fitN - 1), { name: 'Other', sec: list.slice(fitN - 1).reduce((a, e) => a + e.sec, 0), rows: list.slice(fitN - 1).reduce((a, e) => a + e.rows, 0), col: '#f5bb49' }];
    const tot = list.reduce((a, e) => a + e.sec, 0) || 1; strand2(Y + 111, list);
    list.forEach((e, i) => { const top = first + i * 121; x.fillStyle = e.col; x.beginPath(); x.arc(114, top + 26, 14, 0, 7); x.fill();
      txt(x, e.name.length > 22 ? fit(e.name, 52, 560, '400') + '…' : e.name, 148, top + 44, 52, { font: SERIF, color: INK }); txt(x, fmtDur(e.sec), W - 100, top + 44, 44, { align: 'right', ls: -1, color: INK });
      txt(x, plural(e.rows, 'row'), 148, top + 88, 28, { color: SUB, weight: 400 }); txt(x, Math.round(e.sec / tot * 100) + '%', W - 100, top + 88, 28, { color: SUB, weight: 400, align: 'right' }); });
  }
  footer(x, footBase, SUB); return [c, x];
}
async function buildStatsSlides() {
  try { await Promise.all([document.fonts.load(`400 80px 'Instrument Serif'`), document.fonts.load(`italic 400 40px 'Instrument Serif'`), document.fonts.load(`500 30px "Instrument Sans"`)]); } catch (e) {}
  const all = stAllLogs(), [from, to] = stRange(), inR = all.filter(x => x.l.start >= +from && x.l.start < +to), sum = stSum(inR), out = [], title = stTitle();
  const sub = ST.mode === 'day' ? 'day' : ST.mode === 'week' ? 'week' : 'month';
  const tag = ST.mode === 'week' ? 'Weekly stats' : ST.mode === 'month' ? 'Monthly stats' : 'Daily stats';
  const range = ST.mode === 'day' ? fmtD(from, { weekday: 'long', month: 'long', day: 'numeric' }) : ST.mode === 'week' ? `${fmtD(from, { month: 'short', day: 'numeric' })} – ${fmtD(addDays(to, -1), { month: 'short', day: 'numeric' })}` : fmtD(from, { month: 'long', year: 'numeric' });

  // 1 — "This week unraveled": time, rows, stitches, stitch rate, what kept you company, and (on the story) where the hours went
  { const tm = inR.filter(q => !q.l.kind && q.l.rows > 0 && q.l.sec > 0 && q.s.sts && q.s.kind !== 'cast'), tst = tm.reduce((a, q) => a + q.l.rows * q.s.sts, 0), tsec = tm.reduce((a, q) => a + q.l.sec, 0);
    const reg = inR.filter(q => !q.l.kind && q.l.src !== 'set');
    // what was on: top titles by time, then "Nothing" and "Other"; at most four entries
    const byM = {}; let none = 0; reg.forEach(q => { const m = typeof mediaById === 'function' ? mediaById(q.l.media) : null; if (m) { const e = byM[m.id] = byM[m.id] || { name: m.name, sec: 0 }; e.sec += q.l.sec; } else none += q.l.sec; });
    const titles = Object.values(byM).sort((a, b) => b.sec - a.sec).filter(e => e.sec > 0), slots = 4 - (none > 0 && titles.length ? 1 : 0);
    let media = titles.length > slots ? [...titles.slice(0, slots - 1), { name: 'Other', sec: titles.slice(slots - 1).reduce((a, e) => a + e.sec, 0), other: 1 }] : titles;
    const MC = ['#ab9e36', '#de76b9', '#367272'];
    media = media.map((e, i) => ({ ...e, col: e.other ? '#f5bb49' : MC[i % 3] })); if (none > 0 && titles.length) media.push({ name: 'Nothing', sec: none, col: '#ed6c34' });
    const byP = {}; reg.forEach(q => { const e = byP[q.p.id] = byP[q.p.id] || { name: q.p.name.replace(/\s*\(sample\)/, ''), sec: 0, rows: 0 }; e.sec += q.l.sec; e.rows += q.l.rows; });
    const projects = Object.values(byP).sort((a, b) => b.sec - a.sec), PC = ['#4b1434', '#7c94f8', '#367272', '#f5bb49'];
    const lastMon = addDays(mondayOf(Date.now()), -7), wkTitle = ST.mode === 'week' ? (+from === +mondayOf(Date.now()) ? 'This week' : +from === +lastMon ? 'Last week' : '') : '';
    const shortD = (d, withMon) => { const m = fmtD(d, { month: 'short' }); return (m === 'May' ? m : m.replace(/\.$/, '') + '.') + ' ' + d.getDate(); };
    const last = addDays(to, -1), older = ST.mode === 'week' && !wkTitle, olderT = shortD(from) + ' – ' + (from.getMonth() === last.getMonth() ? last.getDate() : shortD(last));
    const d = { title: ST.mode === 'month' ? fmtD(from, { month: 'long' }) : wkTitle || (older ? olderT : title === 'Today' ? title : range), older, range, sum, rate: tst ? (tsec / tst).toFixed(2) + 's' : '–', media, projects: projects.map((e, i) => ({ ...e, col: PC[i % 4] })) };
    let draw = drawUnraveled;
    if (ST.mode === 'month') {
      const nD = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate(), days = Array(nD).fill(0), byDay = {};
      inR.forEach(q => { const dt = new Date(q.l.start), i = dt.getDate() - 1; days[i] += q.l.sec; const e = byDay[i] = byDay[i] || { sec: 0, rows: 0, sts: 0, ps: new Set() }; e.sec += q.l.sec; if (!q.l.kind) { e.rows += q.l.rows; e.sts += q.s.sts ? q.l.rows * q.s.sts : 0; } e.ps.add(q.p.id); });
      const bi = days.indexOf(Math.max(...days)), be = byDay[bi];
      const ids = new Set(inR.map(q => q.p.id)), lastLog = {}; all.forEach(q => { lastLog[q.p.id] = Math.max(lastLog[q.p.id] || 0, q.l.start); });
      const finished = [...ids].filter(id => { const pr = S.projects.find(z => z.id === id); return pr && projStatus(pr) === 'finished' && lastLog[id] >= +from && lastLog[id] < +to; }).length;
      Object.assign(d, { m0: from, days, projects: ids.size, finished, best: be ? { d: addDays(from, bi), sec: be.sec, rows: be.rows, sts: Math.round(be.sts), projects: be.ps.size } : null }); draw = drawMonth;
    }
    const [c] = draw({ ...d, story: false }); c._story = draw({ ...d, story: true })[0]; out.push(c); }

  // phrase for the headings: "this week", "last week", "Dec. 6 – 14", "this month", "today" …
  const nowD0 = sod(Date.now()), lastMon0 = addDays(mondayOf(Date.now()), -7), shortD0 = d => { const m = fmtD(d, { month: 'short' }); return (m === 'May' ? m : m.replace(/\.$/, '') + '.') + ' ' + d.getDate(); }, last0 = addDays(to, -1);
  const per = ST.mode === 'week' ? (+from === +mondayOf(Date.now()) ? 'this week' : +from === +lastMon0 ? 'last week' : shortD0(from) + ' – ' + (from.getMonth() === last0.getMonth() ? last0.getDate() : shortD0(last0)))
    : ST.mode === 'month' ? (from.getMonth() === nowD0.getMonth() && from.getFullYear() === nowD0.getFullYear() ? 'this month' : 'in ' + fmtD(from, { month: 'long' }))
    : (+from === +nowD0 ? 'today' : 'on ' + shortD0(from));
  // what each section needs
  let vals, labels;
  if (ST.mode === 'week') { vals = Array.from({ length: 7 }, (_, i) => all.filter(q => dayKey(q.l.start) === dayKey(addDays(from, i))).reduce((a, q) => a + q.l.sec, 0)); labels = 'MTWTFSS'.split(''); }
  else if (ST.mode === 'month') { const n = Math.round((to - from) / 864e5); vals = Array.from({ length: n }, (_, i) => all.filter(q => dayKey(q.l.start) === dayKey(addDays(from, i))).reduce((a, q) => a + q.l.sec, 0)); labels = vals.map((_, i) => (i === 0 || (i + 1) % 7 === 0) ? String(i + 1) : ''); }
  else { vals = stTimeOfDay(inR); labels = ST_PARTS.map(p => p[0]); }
  const sk = stStreaks(all), tod = stTimeOfDay(inR), todMax = Math.max(...tod), top = todMax ? tod.indexOf(todMax) : -1, dayTot = {};
  inR.forEach(q => { const k = dayKey(q.l.start); dayTot[k] = (dayTot[k] || 0) + q.l.sec; });
  const bk = Object.keys(dayTot).sort((a, b) => dayTot[b] - dayTot[a])[0], bestTxt = bk ? (() => { const [y, m, d] = bk.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + fmtDur(dayTot[bk]); })() : '–';
  const favR = ['Favorite time', top >= 0 ? ST_PARTS[top][0] : '–'], strR = ['Longest Streak', `${sk.best} ${sk.best === 1 ? 'Day' : 'Days'}`], busR = ST.mode !== 'day' ? ['Busiest day', bestTxt] : ['Sessions', String(sum.sessions)];
  const byP2 = {}; inR.filter(q => !q.l.kind || true).forEach(q => { const e = byP2[q.p.id] = byP2[q.p.id] || { name: q.p.name.replace(/\s*\(sample\)/, ''), sec: 0, rows: 0 }; e.sec += q.l.sec; e.rows += q.l.kind ? 0 : q.l.rows; });
  let plist = Object.values(byP2).sort((a, b) => b.sec - a.sec); const KC = ['#4b1434', '#7c94f8', '#f7c9db'];
  if (plist.length > 4) plist = [...plist.slice(0, 3), { name: 'Other', sec: plist.slice(3).reduce((a, e) => a + e.sec, 0), rows: plist.slice(3).reduce((a, e) => a + e.rows, 0) }];
  plist = plist.map((e, i) => ({ ...e, col: e.name === 'Other' && i === 3 ? '#ed6c34' : (KC[i] || '#ed6c34') }));
  // stitch rates, by stitch type and by how it's worked
  const timed = inR.filter(q => !q.l.kind && q.l.src !== 'set' && q.l.rows > 0 && q.l.sec > 0 && q.s.sts > 0);
  const rateBy = (keyOf, order, nameOf) => { const g = {}; timed.forEach(q => { const k = keyOf(q); if (!k) return; const e = g[k] = g[k] || { sec: 0, sts: 0 }; e.sec += q.l.sec; e.sts += q.l.rows * q.s.sts; }); return order.filter(k => g[k] && g[k].sts > 0).map(k => ({ name: nameOf(k), rate: g[k].sec / g[k].sts })); };
  const kindRows = rateBy(q => q.s.kind && q.s.kind !== 'cast' ? q.s.kind : '', KINDS.map(k => k[0]), kindName).slice(0, 6);
  const workRows = rateBy(q => q.s.work, ['round', 'flat', 'dpn', 'magic'], k => ({ round: 'In the round', flat: 'Flat', dpn: 'DPNs', magic: 'Magic loop' })[k]);
  const hasAny = inR.length > 0, ft = '#4b1434';

  // 2 — "When I knit this week": the days, with (on the story) what you knit as well
  if (hasAny) {
    const rows = [favR, strR, busR], plain = 'When I knit';
    const [c, x] = mk('#f5bb49'); rr(x, 48, 48, W - 96, H - 96, 44, C.card, DASH); twoTone(x, plain, per, '#7c94f8', 88 + 102);
    drawWhen(x, { vals, labels, rows }, 88); footer(x, H - 92, ft);
    const [c2, x2] = mk('#f5bb49', 1920); rr(x2, 48, 48, W - 96, 1818, 44, C.card, DASH); twoTone(x2, plain, per, '#367272', 124 + 102);
    const endY = drawWhen(x2, { vals, labels, rows: [favR, busR], noEnd: true }, 124);
    if (plist.length) { const T2 = endY + 48; twoTone(x2, 'What I knit', per, '#367272', T2 + 102); drawKnit(x2, plist, T2); }
    footer(x2, 1834, ft); c._story = c2; out.push(c);
  }

  // 3 — "What I knit this week" (feed only: the story card folds it into card 2)
  if (plist.length) {
    const [c, x] = mk('#f7c9db'); rr(x, 48, 48, W - 96, H - 96, 44, C.card, DASH); twoTone(x, 'What I knit', per, '#367272', 88 + 102); drawKnit(x, plist, 88); footer(x, H - 92, ft); c._skipStory = true; out.push(c);
  }

  // 4 — "Pace by stitch type" (+ "Pace by method" on the story)
  if (kindRows.length || workRows.length) {
    const [c, x] = mk('#ab9e36'); rr(x, 48, 48, W - 96, H - 96, 44, C.card, DASH); twoTone(x, kindRows.length ? 'Pace by' : 'Pace by', kindRows.length ? 'stitch type' : 'method', '#ed6c34', 88 + 102);
    drawPace(x, kindRows.length ? kindRows : workRows, 258); footer(x, H - 92, ft);
    const [c2, x2] = mk('#ab9e36', 1920); rr(x2, 48, 48, W - 96, 1818, 44, C.card, DASH);
    if (kindRows.length) { twoTone(x2, 'Pace by', 'stitch type', '#ed6c34', 124 + 102); drawPace(x2, kindRows, 294);
      if (workRows.length) { const ry = 294 + (kindRows.length - 1) * 126 + 94 + 73; dashRule(x2, ry); twoTone(x2, 'Pace by', 'method', '#ed6c34', ry + 73 + 102); drawPace(x2, workRows, ry + 73 + 170); } }
    else { twoTone(x2, 'Pace by', 'method', '#ed6c34', 124 + 102); drawPace(x2, workRows, 294); }
    footer(x2, 1834, ft); c._story = c2; out.push(c);
  }
  return out;
}
async function statsShareView() {
  const el = $('#app');
  el.innerHTML = `<a class="back" href="#/stats">‹ Stats</a><header class="hd"><h1>Share ${esc(stTitle().toLowerCase())}</h1></header>${footField()}<div class="slides" id="slides"><div class="label">Spinning up your cards…</div></div>`;
  const [from, to] = stRange();   const cards = await buildStatsSlides(); const box = $('#slides'); if (!box) return;
  box.innerHTML = ''; box.dataset.name = 'knitting-stats'; box._build = buildStatsSlides;
  box._base = cards; showSlides(box);
}

document.addEventListener('click', async e => {
  const b = e.target.closest('#share-photo-del'); if (!b) return;
  await idb.del('photo:' + b.dataset.pid); const p = getProject(b.dataset.pid); if (p) shareView(p);
});
