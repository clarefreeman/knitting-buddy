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
function frame(x, title, tag) {
  rr(x, 48, 48, W - 96, H - 96, 44, C.card, C.line);
  let size = 120, avail = W - 200 - (tag ? 260 : 0);
  do { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; size -= 4; } while (x.measureText(title).width > avail && size > 40);
  txt(x, title, 100, 190, size + 4, { font: SERIF, weight: 500, ls: -3 });
  if (tag) { x.font = `500 28px ${SANS}`; x.letterSpacing = '0px'; const w = x.measureText(tag).width + 52; pill(x, tag, W - 100 - w, 110); }
}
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
function footer(x, base = H - 92) { txt(x, shareFoot(), W / 2, base, 28, { color: C.muted, align: 'center', weight: 500 }); }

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
  el.innerHTML = `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a><header class="hd"><h1>Unraveled</h1></header>${footField()}<div class="slides" id="slides"><div class="label">Spinning up your cards…</div></div>`;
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
  const story = S.shareFmt === 'story', cards = box._base.map(c => story ? (c._story || asStory(c)) : c);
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
  const pitch = story ? (rows > 5 ? 96 : 115) : (rows > 5 ? 58 : 72), cell = story ? pitch - (rows > 5 ? 10 : 15) : pitch - 10, hd = ruleY + (story ? 61 : 55), r0 = ruleY + (story ? 148 : 100), mx = Math.max(1, ...o.days);
  'MTWTFSS'.split('').forEach((ch, i) => txt(x, ch, 100 + colW * i + colW / 2, hd, story ? 26 : 22, { font: SERIF, italic: true, color: AUB, align: 'center' }));
  for (let i = 0; i < n; i++) {
    const idx = lead + i, cx = 100 + colW * (idx % 7) + colW / 2, cy = r0 + Math.floor(idx / 7) * pitch, sec = o.days[i], a = sec ? .25 + .75 * sec / mx : 0;
    if (sec) rr(x, cx - cell / 2, cy - cell / 2, cell, cell, story ? 24 : 18, `rgba(222,118,185,${a.toFixed(2)})`);
    txt(x, String(i + 1), cx, cy + (story ? 13 : 9), story ? 38 : 28, { color: sec && a < .55 ? 'rgba(75,20,52,.6)' : AUB, align: 'center' });
  }
  const bottom = r0 + (rows - 1) * pitch + cell / 2;
  if (story && o.best) {
    const Y = bottom + 49; rr(x, 99, Y, 882, 216, 20, '#f7c9db'); x.save(); x.strokeStyle = '#8d4829'; x.lineWidth = 2; x.beginPath(); x.roundRect(99, Y, 882, 216, 20); x.stroke(); x.restore();
    txt(x, 'Best day of knitting', 141, Y + 69, 35, { font: SERIF, italic: true, color: 'rgba(75,20,52,.7)' });
    const nm = fmtD(o.best.d, { weekday: 'long', month: 'long', day: 'numeric' }).replace(/(\d+)$/, v => v + ordinalSuffix(+v));
    txt(x, nm, 141, Y + 130, 52, { font: SERIF, color: AUB }); txt(x, fmtDur(o.best.sec), 939, Y + 130, 44, { align: 'right', ls: -1, color: AUB });
    txt(x, `${plural(o.best.rows, 'row')} • ${fmtNum(o.best.sts)} stitches`, 141, Y + 172, 28, { color: 'rgba(75,20,52,.7)', weight: 400 }); txt(x, plural(o.best.projects, 'project'), 939, Y + 172, 28, { color: 'rgba(75,20,52,.7)', weight: 400, align: 'right' });
  }
  footer(x, h - (story ? 107 : 92)); return [c, x];
}
const ordinalSuffix = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10];
function drawUnraveled(o) {
  const h = o.story ? 1920 : H, T = o.story ? 140 : 88, [c, x] = mk(o.story ? '#ff6117' : '#4b1434', h), I = '#d9cfc2';
  rr(x, 48, 48, W - 96, h - 96, 44, C.card, o.story ? '#f7c9db' : '#ed6c34');
  let size = o.older ? 60 : 120, w1 = 0;
  const TB = o.older ? 150 : T + 102, B = o.older ? 401 : T + 432;
  for (; ; size -= 4) { x.font = `400 ${size}px ${SERIF}`; x.letterSpacing = '-3px'; w1 = x.measureText(o.title + ' ').width; x.font = `italic 400 ${size}px ${SERIF}`; if (w1 + x.measureText('unraveled').width <= W - 200 || size <= 44) break; }
  txt(x, o.title + ' ', 100, TB, size, { font: SERIF, ls: -3 }); txt(x, 'unraveled', 100 + w1, TB, size, { font: SERIF, italic: true, color: C.blue, ls: -3 });
  if (!o.older) txt(x, o.range, 100, T + 216, 46, { font: SERIF, italic: true, color: C.muted });
  txt(x, fmtDur(o.sum.sec), 100, B, 230, { font: SERIF, ls: -6 });
  trip(x, [[fmtNum(o.sum.rows), 'Rows'], [o.sum.sts ? fmtNum(o.sum.sts) : '–', 'Stitches'], [o.rate, 'Avg stitch rate']], B + 63);
  const dash = Y => { x.save(); x.setLineDash([12, 12]); x.strokeStyle = I; x.lineWidth = 2; x.beginPath(); x.moveTo(100, Y); x.lineTo(W - 100, Y); x.stroke(); x.restore(); };
  const strand2 = (Y, items) => { const n = items.length, avail = 880 - 4 * (n - 1), tot = items.reduce((a, e) => a + e.sec, 0) || 1, ws = items.map(e => Math.max(34, e.sec / tot * avail)), k = avail / ws.reduce((a, b) => a + b, 0); let X = 100; items.forEach((e, i) => { rr(x, X, Y, ws[i] * k, 34, 17, e.col); X += ws[i] * k + 4; }); };
  const fit = (s, px, wmax, font) => { x.font = `${font} ${px}px ${SERIF}`; x.letterSpacing = '0px'; while (x.measureText(s).width > wmax && s.length > 3) s = s.slice(0, -2); return s; };
  const footBase = h - (o.story ? 107 : 92), listLimit = footBase - 44;
  let Y = B + 216;
  if (o.media.length) {
    dash(Y); txt(x, 'Accompanied by...', 100, Y + 75, 46, { font: SERIF, italic: true, color: C.muted }); strand2(Y + 111, o.media);
    o.media.forEach((e, i) => { const top = Y + 174 + i * 80; x.fillStyle = e.col; x.beginPath(); x.arc(114, top + 26, 14, 0, 7); x.fill(); const nm = e.name.length > 38 ? fit(e.name, 52, 800, '400') + '…' : e.name; txt(x, nm, 148, top + 44, 52, { font: SERIF, ls: 0 }); });
    Y = Y + 174 + (o.media.length - 1) * 80 + 52 + 36;
  }
  if (o.story && o.projects.length) {
    dash(Y); txt(x, 'Where the hours went', 100, Y + 75, 46, { font: SERIF, italic: true, color: C.muted });
    const first = Y + 174, fitN = Math.max(1, Math.floor((listLimit - first + 29) / 121));
    let list = o.projects; if (list.length > fitN) list = [...list.slice(0, fitN - 1), { name: 'Other', sec: list.slice(fitN - 1).reduce((a, e) => a + e.sec, 0), rows: list.slice(fitN - 1).reduce((a, e) => a + e.rows, 0), col: '#f5bb49' }];
    const tot = list.reduce((a, e) => a + e.sec, 0) || 1; strand2(Y + 111, list);
    list.forEach((e, i) => { const top = first + i * 121; x.fillStyle = e.col; x.beginPath(); x.arc(114, top + 26, 14, 0, 7); x.fill();
      txt(x, e.name.length > 22 ? fit(e.name, 52, 560, '400') + '…' : e.name, 148, top + 44, 52, { font: SERIF }); txt(x, fmtDur(e.sec), W - 100, top + 44, 44, { align: 'right', ls: -1 });
      txt(x, plural(e.rows, 'row'), 148, top + 88, 28, { color: C.muted, weight: 400 }); txt(x, Math.round(e.sec / tot * 100) + '%', W - 100, top + 88, 28, { color: C.muted, weight: 400, align: 'right' }); });
  }
  footer(x, footBase); return [c, x];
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
    const MC = ['#ab9e36', '#de76b9', '#ed6c34', '#f5bb49'];
    media = media.map((e, i) => ({ ...e, col: e.other ? '#f5bb49' : MC[i % 3] })); if (none > 0 && titles.length) media.push({ name: 'Nothing', sec: none, col: '#367272' });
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

  // 2 — when you knit
  { const [c, x] = mk('#f5bb49'); frame(x, 'When you knit', null);
    let vals, labels, valFmt = true;
    if (ST.mode === 'week') { vals = Array.from({ length: 7 }, (_, i) => all.filter(q => dayKey(q.l.start) === dayKey(addDays(from, i))).reduce((a, q) => a + q.l.sec, 0)); labels = 'MTWTFSS'.split(''); }
    else if (ST.mode === 'month') { const n = Math.round((to - from) / 864e5); vals = Array.from({ length: n }, (_, i) => all.filter(q => dayKey(q.l.start) === dayKey(addDays(from, i))).reduce((a, q) => a + q.l.sec, 0)); labels = vals.map((_, i) => (i === 0 || (i + 1) % 7 === 0) ? String(i + 1) : ''); }
    else { vals = stTimeOfDay(inR); labels = ST_PARTS.map(p => p[0]); }
    const DAYCOL = ['#de76b9', '#4b1434', '#367272', '#ab9e36', '#ed6c34', '#f5bb49', '#f7c9db'], mx = Math.max(1, ...vals), X0 = 100, Y0 = 280, w = W - 200, h = 400, gap = vals.length > 10 ? 6 : 22, bw = (w - gap * (vals.length - 1)) / vals.length;
    vals.forEach((v, i) => { const bh = v ? Math.max(14, v / mx * h) : 6, bx = X0 + i * (bw + gap); rr(x, bx, Y0 + h - bh, bw, bh, Math.min(14, bw / 2), DAYCOL[i % 7]);
      if (labels[i]) txt(x, labels[i], bx + bw / 2, Y0 + h + 46, vals.length > 10 ? 28 : 34, { align: 'center', color: C.ink, weight: 500 }); });
    const sk = stStreaks(all), tod = stTimeOfDay(inR), todMax = Math.max(...tod), top = todMax ? tod.indexOf(todMax) : -1;
    const dayTot = {}; inR.forEach(q => { const k = dayKey(q.l.start); dayTot[k] = (dayTot[k] || 0) + q.l.sec; });
    const bk = Object.keys(dayTot).sort((a, b) => dayTot[b] - dayTot[a])[0];
    const rows = [['Favourite time', top >= 0 ? ST_PARTS[top][0] : '–'], ['Longest streak', plural(sk.best, 'day')], ST.mode !== 'day' ? ['Busiest day', bk ? (() => { const [y, m, d] = bk.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + fmtDur(dayTot[bk]); })() : '–'] : ['Sessions', String(sum.sessions)]];
    rows.forEach((r, i) => { const Y = 820 + i * 120; x.fillStyle = 'rgba(34,36,51,.18)'; x.fillRect(100, Y - 40, W - 200, 2); txt(x, r[0], 100, Y + 30, 34, { color: C.ink, weight: 400 }); txt(x, r[1], W - 100, Y + 30, 46, { font: SERIF, align: 'right' }); });
    footer(x); out.push(c); }

  // 3 — what you worked on
  { const by = {}; inR.forEach(q => { const e = by[q.p.id] = by[q.p.id] || { p: q.p, sec: 0, rows: 0 }; e.sec += q.l.sec; e.rows += q.l.kind ? 0 : q.l.rows; });
    const list = Object.values(by).sort((a, b) => b.sec - a.sec).slice(0, 5), tot = list.reduce((a, r) => a + r.sec, 0) || 1;
    if (list.length) {
      const [c, x] = mk('#f7c9db'); frame(x, list.length === 1 ? 'What you worked on' : 'Where the hours went', null);
      let X = 100; const bw = W - 200;
      list.forEach((r, i) => { const w = Math.max(6, r.sec / tot * bw); rr(x, X, 270, w - 4, 34, 17, PALETTE[i % PALETTE.length]); X += w; });
      list.forEach((r, i) => {
        const Y = 400 + i * 138, nm = r.p.name.replace(/\s*\(sample\)/, ''); x.fillStyle = PALETTE[i % PALETTE.length]; x.beginPath(); x.arc(116, Y + 22, 14, 0, 7); x.fill();
        txt(x, nm.length > 22 ? nm.slice(0, 21) + '…' : nm, 150, Y + 36, 52, { font: SERIF, ls: -1 });
        txt(x, fmtDur(r.sec), W - 100, Y + 36, 44, { align: 'right', ls: -1 });
        txt(x, `${plural(r.rows, 'row')}`, 150, Y + 80, 28, { color: C.muted, weight: 400 });
        txt(x, Math.round(r.sec / tot * 100) + '%', W - 100, Y + 80, 28, { color: C.muted, weight: 400, align: 'right' });
      });
      footer(x); out.push(c);
    } }

  // 4 — pace by stitch type (only when sections have a stitch type)
  { const ks = kindSummary(inR.filter(q => !q.l.kind && q.l.src !== 'set')), rows = ks.rows.filter(g => g.k && g.k !== 'cast' && g.avg);
    if (rows.length) {
      const [c, x] = mk('#ab9e36'); frame(x, 'Pace by stitch', null);
      const mx = Math.max(...rows.map(g => g.avg));
      rows.slice(0, 5).forEach((g, i) => {
        const Y = 290 + i * 150; txt(x, kindName(g.k), 100, Y + 40, 54, { font: SERIF, ls: -1 }); txt(x, fmtDur(g.avg) + '/row', W - 100, Y + 40, 44, { align: 'right', ls: -1 });
        rr(x, 100, Y + 66, W - 200, 22, 11, 'rgba(34,36,51,.10)'); rr(x, 100, Y + 66, Math.max(24, (W - 200) * g.avg / mx), 22, 11, PALETTE[i % PALETTE.length]);
        txt(x, `${fmtNum(g.rows)} rows${g.perSt ? ' · ' + g.perSt.toFixed(2) + ' s/st' : ''}`, 100, Y + 124, 28, { color: C.muted, weight: 400 });
      });
      footer(x); out.push(c);
    } }
  return out;
}
async function statsShareView() {
  const el = $('#app');
  el.innerHTML = `<a class="back" href="#/stats">‹ Stats</a><header class="hd"><h1>Share ${esc(stTitle().toLowerCase())}</h1></header>${footField()}<div class="slides" id="slides"><div class="label">Spinning up your cards…</div></div>`;
  const [from, to] = stRange(); if (!stAllLogs().some(x => x.l.start >= +from && x.l.start < +to)) { $('#slides').innerHTML = '<div class="card empty"><h2>Nothing logged here yet</h2><p>Pick a day, week or month with some knitting in it.</p></div>'; return; }
  const cards = await buildStatsSlides(); const box = $('#slides'); if (!box) return;
  box.innerHTML = ''; box.dataset.name = 'knitting-stats'; box._build = buildStatsSlides;
  box._base = cards; showSlides(box);
}
