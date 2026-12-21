// ---------- "Unraveled" share cards (canvas, 1080x1350) ----------
const W = 1080, H = 1350;
const C = { bg: '#f8f4ec', card: '#ffffff', line: '#e6dfd0', ink: '#222433', muted: '#52584c', blue: '#7c94f8', green: '#367272', pill: '#fbe5b4', pillInk: '#8d4829' };
const SERIF = `'Instrument Serif', Georgia, serif`, SANS = `'Instrument Sans', -apple-system, system-ui, sans-serif`;
const PALETTE = ['#7c94f8', '#367272', '#f5bb49', '#de76b9', '#ed6c34', '#4b1434'];

function mk(bg = C.bg) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, W, H); return [c, x]; }
function rr(x, X, Y, w, h, r, fill, stroke) { x.beginPath(); x.roundRect(X, Y, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 2; x.stroke(); } }
function txt(x, s, X, Y, size, { font = SANS, weight = 500, color = C.ink, align = 'left', ls = 0, italic = false } = {}) {
  if (font === SERIF) weight = 400; // Instrument Serif: regular / italic only
  x.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`; x.fillStyle = color; x.textAlign = align; x.letterSpacing = ls + 'px'; x.fillText(s, X, Y);
}
function pill(x, s, X, Y) { x.font = `500 28px ${SANS}`; const w = x.measureText(s).width + 52; rr(x, X, Y, w, 56, 28, C.pill); txt(x, s, X + 26, Y + 38, 28, { color: C.pillInk }); return w; }
function frame(x, title, tag) {
  rr(x, 48, 48, W - 96, H - 96, 44, C.card, C.line);
  let size = 120, avail = W - 200 - (tag ? 260 : 0);
  do { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; size -= 4; } while (x.measureText(title).width > avail && size > 40);
  txt(x, title, 100, 190, size + 4, { font: SERIF, weight: 500, ls: -3 });
  if (tag) { x.font = `500 28px ${SANS}`; x.letterSpacing = '0px'; const w = x.measureText(tag).width + 52; pill(x, tag, W - 100 - w, 110); }
}
function trip(x, items, Y) {
  const colW = (W - 200) / items.length;
  items.forEach((it, i) => {
    const X = 100 + i * colW + (i ? 36 : 0);
    if (i) { x.fillStyle = C.line; x.fillRect(100 + i * colW, Y - 10, 2, 120); }
    txt(x, it[0], X, Y + 56, 62, { weight: 500, ls: -2 });
    txt(x, it[1], X, Y + 104, 30, { color: C.muted, weight: 400 });
  });
}
function footer(x) { txt(x, 'Knitting Buddy', W / 2, H - 92, 28, { color: C.muted, align: 'center', weight: 500 }); }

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

async function buildSlides(p) {
  try { await Promise.all([document.fonts.load(`400 80px 'Instrument Serif'`), document.fonts.load(`italic 400 40px 'Instrument Serif'`), document.fonts.load(`500 30px "Instrument Sans"`)]); } catch (e) {}
  const I = insights(p), st = I.st, out = [];
  const name = p.name.replace(/\s*\(sample\)/, '');

  // 1 — total
  { const [c, x] = mk('#deddfa'); frame(x, name, 'Unraveled');
    txt(x, `Your ${ptype(p).noun} took`, 100, 330, 46, { font: SERIF, italic: true, color: C.muted });
    txt(x, fmtDur(st.totalSec), 100, 520, 230, { font: SERIF, ls: -6 });
    txt(x, `over ${I.span} day${I.span === 1 ? '' : 's'} · ${I.sessions} session${I.sessions === 1 ? '' : 's'}`, 100, 628, 46, { font: SERIF, italic: true, color: C.muted });
    trip(x, [[fmtNum(st.totalRows), 'Rows'], [I.stitches ? fmtNum(I.stitches) : '–', 'Stitches'], [I.nDays, 'Days knit']], 700);
    ball(x, 250, 1090, 130); strand(x, 330, 1030, 640, 130, C.blue); strand(x, 330, 1075, 640, 130, '#c7d2fc', 6);
    footer(x); out.push(c); }

  // 2 — time by section
  { const [c, x] = mk('#f7c9db'); frame(x, 'Where the hours went', null);
    const top = [...st.per].filter(r => r.sec > 0).sort((a, b) => b.sec - a.sec).slice(0, 6);
    const tot = top.reduce((a, r) => a + r.sec, 0) || 1;
    // stacked strand
    let X = 100; const bw = W - 200;
    top.forEach((r, i) => { const w = Math.max(6, r.sec / tot * bw); rr(x, X, 270, w - 4, 34, 17, PALETTE[i % PALETTE.length]); X += w; });
    top.forEach((r, i) => {
      const Y = 400 + i * 138; x.fillStyle = PALETTE[i % PALETTE.length]; x.beginPath(); x.arc(116, Y + 22, 14, 0, 7); x.fill();
      txt(x, r.s.name, 150, Y + 36, 52, { font: SERIF, ls: -1 });
      txt(x, fmtDur(r.sec), W - 100, Y + 36, 44, { align: 'right', ls: -1 });
      txt(x, `${r.rows} rows${r.avg ? ' · ' + fmtDur(r.avg) + '/row' : ''}`, 150, Y + 80, 28, { color: C.muted, weight: 400 });
      txt(x, Math.round(r.sec / tot * 100) + '%', W - 100, Y + 80, 28, { color: C.muted, weight: 400, align: 'right' });
    });
    footer(x); out.push(c); }

  // 3 — pace & habits
  { const [c, x] = mk('#f5bb49'); frame(x, 'Your pace', null);
    trip(x, [[st.avg ? fmtDur(st.avg) : '–', 'Avg row'], [I.fastest ? fmtDur(I.fastest) : '–', 'Fastest'], [I.slowest ? fmtDur(I.slowest) : '–', 'Slowest']], 270);
    const pts = sessionPoints(p);
    if (pts.length > 1) {
      const min = Math.min(...pts), max = Math.max(...pts), sp = max - min || 1, X0 = 100, Y0 = 520, w = W - 200, h = 220;
      const P = pts.map((v, i) => [X0 + i * w / (pts.length - 1), Y0 + h - (v - min) / sp * (h - 20) - 10]);
      const g = x.createLinearGradient(0, Y0, 0, Y0 + h); g.addColorStop(0, 'rgba(124,148,248,.35)'); g.addColorStop(1, 'rgba(124,148,248,0)');
      x.beginPath(); P.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.lineTo(X0 + w, Y0 + h); x.lineTo(X0, Y0 + h); x.fillStyle = g; x.fill();
      x.beginPath(); P.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.strokeStyle = C.blue; x.lineWidth = 6; x.lineJoin = 'round'; x.stroke();
      const l = P[P.length - 1]; x.beginPath(); x.arc(l[0], l[1], 12, 0, 7); x.fillStyle = C.blue; x.fill();
      txt(x, 'seconds per row, session by session', 100, Y0 + h + 50, 36, { font: SERIF, italic: true, color: C.muted });
    }
    const rows = [['Favorite time', I.fav], ['Longest streak', I.streak + (I.streak === 1 ? ' day' : ' days')], ['Busiest day', I.busiest ? (() => { const [y, m, d] = I.busiest.key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + fmtDur(I.busiest.sec); })() : '–']];
    rows.forEach((r, i) => { const Y = 880 + i * 120; x.fillStyle = C.line; x.fillRect(100, Y - 40, W - 200, 2); txt(x, r[0], 100, Y + 30, 34, { color: C.muted, weight: 400 }); txt(x, r[1], W - 100, Y + 30, 46, { font: SERIF, align: 'right' }); });
    footer(x); out.push(c); }

  // 4 — vs estimate
  { const [c, x] = mk('#7c94f8'); frame(x, 'Plan vs. reality', null);
    const guess = p.estHours ? p.estHours * 3600 : I.early;
    const label = p.estHours ? 'Your estimate' : 'Early-pace estimate';
    const actual = st.pct >= 0.98 ? st.totalSec : st.projected;
    const actLabel = st.pct >= 0.98 ? 'Actual' : 'Projected';
    if (guess && actual) {
      const mx = Math.max(guess, actual), bw = W - 200;
      [[label, guess, C.line, C.ink], [actLabel, actual, C.blue, C.ink]].forEach((b, i) => {
        const Y = 330 + i * 230; txt(x, b[0], 100, Y, 36, { color: C.muted, weight: 400 }); txt(x, fmtDur(b[1]), 100, Y + 100, 110, { font: SERIF, ls: -3 });
        rr(x, 100, Y + 130, bw, 26, 13, '#efe9dc'); rr(x, 100, Y + 130, Math.max(30, bw * b[1] / mx), 26, 13, b[2] === C.line ? '#cfc8b8' : b[2]);
      });
      const d = Math.round((actual / guess - 1) * 100);
      rr(x, 100, 860, W - 200, 150, 28, '#f3eee3');
      txt(x, d === 0 ? 'Right on the money' : `${Math.abs(d)}% ${d > 0 ? 'longer' : 'faster'} than expected`, 140, 945, 50, { font: SERIF, ls: -1 });
      txt(x, d > 0 ? 'Knitting always takes a little longer than we think.' : 'You knit faster than you planned.', 140, 988, 34, { font: SERIF, italic: true, color: C.muted });
    } else txt(x, 'Log more rows to unlock this card.', 100, 400, 44, { font: SERIF });
    if (st.totalRows) txt(x, `That's ${(st.totalRows / Math.max(1, I.nDays)).toFixed(1)} rows every day you knit.`, 100, 1120, 34, { color: C.muted, weight: 400 });
    footer(x); out.push(c); }
  // 5 — materials & dates (only when details were filled in)
  if (typeof infoEnsure === 'function') {
    infoEnsure(p); const u = p.yarnUnit, tot = {}; let all = 0;
    p.sections.forEach(sc => Object.entries(sc.yarn || {}).forEach(([id, v]) => { const n = parseFloat(v) || 0; tot[id] = (tot[id] || 0) + n; all += n; }));
    const yarns = p.yarns.filter(y => tot[y.id] > 0 || y.name), start = infoStart(p), fin = ['finished'].includes(projStatus(p)) && p.logs.length ? new Date(Math.max(...p.logs.map(l => l.start))) : null, by = iDate(p.finishBy);
    const needles = [...new Set(p.needles.filter(n => parseFloat(n.mm)).map(n => n.mm + ' mm'))];
    if (all || yarns.length || needles.length || start || by) {
      const [c, x] = mk('#cfe5e2'); frame(x, 'What it took', null);
      let Y = 300;
      if (all) { txt(x, 'Yarn used', 100, Y, 46, { font: SERIF, italic: true, color: C.muted }); txt(x, `${fmtNum(all)} ${u}`, 100, Y + 150, 150, { font: SERIF, ls: -4 }); Y += 250; }
      yarns.slice(0, 4).forEach(y => { rr(x, 100, Y - 36, 18, 18, 9, PALETTE[p.yarns.indexOf(y) % PALETTE.length]); txt(x, (y.name || 'Yarn').slice(0, 26), 134, Y - 18, 38, { font: SERIF }); txt(x, `${fmtNum(tot[y.id] || 0)} ${u}`, W - 100, Y - 18, 38, { align: 'right' }); Y += 74; });
      Y = Math.max(Y + 30, 820);
      const fd = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      const rows = [needles.length ? ['Needles', needles.slice(0, 3).join(' · ')] : null, start ? ['Started', fd(start)] : null, fin ? ['Finished', fd(fin)] : by ? ['Finish by', fd(by)] : null].filter(Boolean);
      rows.forEach((r, i) => { const yy = Y + i * 110; x.fillStyle = C.line; x.fillRect(100, yy - 40, W - 200, 2); txt(x, r[0], 100, yy + 28, 34, { color: C.muted, weight: 400 }); txt(x, r[1], W - 100, yy + 28, 44, { font: SERIF, align: 'right' }); });
      footer(x); out.push(c);
    }
  }
  // 6 — what kept you company (only when sessions were paired with something)
  if (typeof mediaStats === 'function') {
    const arr = p.logs.filter(l => l.src !== 'set' && !l.kind).map(l => ({ l, s: p.sections.find(s => s.id === l.sid) })).filter(x => x.s), M = mediaStats(arr);
    if (M.items.length) {
      const [c, x] = mk('#e3d4f2'); frame(x, 'Good company', null);
      const top = M.items[0], nm = top.m.name.length > 28 ? top.m.name.slice(0, 27) + '…' : top.m.name, fs = nm.length > 18 ? 84 : nm.length > 11 ? 116 : 150;
      txt(x, 'Most time with', 100, 330, 46, { font: SERIF, italic: true, color: C.muted });
      txt(x, nm, 100, 330 + fs + 30, fs, { font: SERIF, ls: -3 });
      txt(x, `${fmtDur(top.sec)} · ${top.sessions} session${top.sessions === 1 ? '' : 's'} · ${mediaTypeName(top.m.type).toLowerCase()}`, 100, 330 + fs + 100, 40, { font: SERIF, italic: true, color: C.muted });
      M.items.slice(1, 4).forEach((e, i) => {
        const Y = 720 + i * 92; x.fillStyle = PALETTE[(i + 1) % PALETTE.length]; x.beginPath(); x.arc(116, Y + 14, 12, 0, 7); x.fill();
        txt(x, e.m.name.length > 24 ? e.m.name.slice(0, 23) + '…' : e.m.name, 150, Y + 28, 44, { font: SERIF, ls: -1 });
        txt(x, fmtDur(e.sec), W - 100, Y + 28, 40, { align: 'right', ls: -1 });
      });
      const rows = [['Knitting with something on', M.tot ? Math.round(M.withSec / M.tot * 100) + '%' : '–'], M.fast ? ['Fastest with', (M.fast.m.name.length > 16 ? M.fast.m.name.slice(0, 15) + '…' : M.fast.m.name)] : ['Different titles', String(M.items.length)]];
      rows.forEach((r, i) => { const Y = 1040 + i * 110; x.fillStyle = C.line; x.fillRect(100, Y - 40, W - 200, 2); txt(x, r[0], 100, Y + 28, 32, { color: C.muted, weight: 400 }); txt(x, r[1], W - 100, Y + 28, 44, { font: SERIF, align: 'right' }); });
      footer(x); out.push(c);
    }
  }
  return out;
}

async function shareView(p) {
  const el = $('#app');
  el.innerHTML = `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a><header class="hd"><h1>Unraveled</h1></header><div class="slides" id="slides"><div class="label">Spinning up your cards…</div></div>`;
  if (!p.logs.length) { $('#slides').innerHTML = '<div class="card empty"><h2>Nothing to unravel yet</h2><p>Log a few sessions first.</p></div>'; return; }
  const cards = await buildSlides(p); const box = $('#slides'); if (!box) return;
  box.innerHTML = '';
  cards.forEach((c, i) => {
    const d = document.createElement('div'); d.className = 'slide'; d.appendChild(c);
    d.insertAdjacentHTML('beforeend', `<div class="btns"><button class="btn" data-dl="${i}">Download</button><button class="btn dark" data-share="${i}">Share</button></div>`);
    box.appendChild(d);
  });
  box._cards = cards;
}
async function exportCard(i, share) {
  const c = $('#slides')._cards[i]; const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], `unraveled-${i + 1}.png`, { type: 'image/png' });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}
