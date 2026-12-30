// ---------- pace graphs (project page) ----------
// "Over time" views (PACEV) sit on the Pace card; "how you knit" views (HABV) on their own card below it.
let PACEV = 'row', HABV = 'inses';
const PACE_VIEWS = [['row', 'Per row'], ['st', 'Per stitch'], ['hr', 'Per hour'], ['prog', 'Progress'], ['fc', 'Finish date'], ['vs', 'Vs last knit']];
const HAB_VIEWS = [['inses', 'In a session'], ['tod', 'Time of day'], ['dow', 'Day of week'], ['type', 'By type'], ['wk', 'Per week']];
const PC = { blue: '#7c94f8', orange: '#ed6c34', ink: '#4b1434', teal: '#367272', muted: '#8a8f84', line: '#e6dfd0' };
const pNote = t => `<div class="label" style="padding:14px 0 4px">${t}</div>`;
const pShort = t => fmtD(new Date(t), { month: 'short', day: 'numeric' });
const pPills = (list, cur, act) => `<div class="seg kseg" style="margin:4px 0 14px">${list.map(([k, n]) => `<button class="${cur === k ? 'on' : ''}" data-act="${act}" data-k="${k}">${n}</button>`).join('')}</div>`;
const pTrip = items => `<div class="trip" style="margin:6px 0 4px">${items.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;

// one entry per timed session of knitting (cast-on / bind-off, weaving, set-by-hand rows and blips under 30 seconds or 2 rows left out)
function paceSessions(p) {
  return p.logs.filter(l => l.rows >= 2 && l.sec >= 30 && !l.kind && l.src !== 'set' && !isCast(p, l.sid)).sort((a, b) => a.start - b.start)
    .map(l => { const s = p.sections.find(x => x.id === l.sid); return { l, s, t: l.start, sec: l.sec, rows: l.rows, sts: s ? lsts(s, l) : 0 }; });
}

// a line chart with a few labelled ticks. series: [{ pts: [{x, y}], color, dots, line, dash, width, area }], hlines: [{ y, label, color }]
function pChart(series, { yfmt = v => v, xfmt = pShort, hlines = [], yzero = false, w = 520, h = 190, lo = -Infinity, hi = Infinity } = {}) {
  const cl = v => Math.min(hi, Math.max(lo, v)); // one wild session shouldn't flatten the rest, so dots outside lo..hi sit on the edge
  series = series.map(s => ({ ...s, pts: s.pts.map(q => ({ x: q.x, y: cl(q.y) })) }));
  const all = series.flatMap(s => s.pts); if (!all.length) return '';
  const xs = all.map(q => q.x), ys = all.map(q => q.y).concat(hlines.map(l => l.y));
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = yzero ? 0 : Math.min(...ys), y1 = Math.max(...ys);
  if (x0 === x1) x1 = x0 + 1; if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * .08, pos = Math.min(...ys) >= 0; if (!yzero) y0 = pos ? Math.max(0, y0 - pad) : y0 - pad; y1 += pad;
  const L = 52, R = 10, T = 12, B = 26, X = x => L + (x - x0) / (x1 - x0) * (w - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);
  const tick = [y0, (y0 + y1) / 2, y1].map(v => `<line x1="${L}" x2="${w - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="${PC.line}"/><text x="${L - 6}" y="${(Y(v) + 5).toFixed(1)}" text-anchor="end" font-size="14" fill="${PC.muted}">${yfmt(v)}</text>`).join('');
  const body = series.map(s => {
    const d = s.pts.map((q, i) => (i ? 'L' : 'M') + X(q.x).toFixed(1) + ' ' + Y(q.y).toFixed(1)).join(' ');
    return `${s.area && s.pts.length > 1 ? `<path d="${d} L${X(s.pts[s.pts.length - 1].x).toFixed(1)} ${h - B} L${X(s.pts[0].x).toFixed(1)} ${h - B}Z" fill="${s.color}" opacity=".12"/>` : ''}
      ${s.line !== false && s.pts.length > 1 ? `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.5}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>` : ''}
      ${s.dots ? s.pts.map(q => `<circle cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${s.r || 3.5}" fill="${s.color}" opacity="${s.dotOp || .55}"/>`).join('') : ''}`;
  }).join('');
  const hl = hlines.map(l => `<line x1="${L}" x2="${w - R}" y1="${Y(l.y).toFixed(1)}" y2="${Y(l.y).toFixed(1)}" stroke="${l.color || PC.ink}" stroke-dasharray="5 4"/><text x="${w - R}" y="${(Y(l.y) - 5).toFixed(1)}" text-anchor="end" font-size="14" fill="${l.color || PC.ink}">${l.label}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block" role="img">${tick}${hl}${body}<text x="${L}" y="${h - 6}" font-size="14" fill="${PC.muted}">${xfmt(x0)}</text><text x="${w - R}" y="${h - 6}" text-anchor="end" font-size="14" fill="${PC.muted}">${xfmt(x1)}</text></svg>`;
}
// columns: items [{ v, label, sub }]; base draws a dashed reference line
function pColumns(items, { base = null, fmt = v => fmtNum(v), hi = -1, color = PC.blue } = {}) {
  const max = Math.max(...items.map(i => i.v), base || 0, 1e-9);
  return `<div style="display:flex;align-items:flex-end;gap:6px;height:140px;position:relative;border-bottom:1px solid ${PC.line}">${base != null ? `<div style="position:absolute;left:0;right:0;bottom:${(base / max * 80).toFixed(1)}%;border-top:1.5px dashed #c9bfa8"></div>` : ''}${items.map((it, i) => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0"><span class="label" style="font-size:11px;margin-bottom:3px;white-space:nowrap">${it.v > 0 ? fmt(it.v) : ''}</span><div style="width:100%;height:${(it.v / max * 80).toFixed(1)}%;background:${i === hi ? PC.orange : color};border-radius:6px 6px 0 0;min-height:${it.v > 0 ? 3 : 0}px"></div></div>`).join('')}</div>
    <div style="display:flex;gap:6px;margin-top:6px">${items.map(it => `<div class="label" style="flex:1;text-align:center;font-size:11px;min-width:0;line-height:1.3">${it.label}${it.sub ? `<br>${it.sub}` : ''}</div>`).join('')}</div>`;
}
// a moving figure: the ratio of the last n sessions' totals
const pRoll = (list, num, den, n = 5) => list.map((x, i) => { const w = list.slice(Math.max(0, i - n + 1), i + 1), d = w.reduce((a, y) => a + den(y), 0); return { x: x.t, y: d ? w.reduce((a, y) => a + num(y), 0) / d : 0 }; });

// ---- seconds per row, seconds per stitch, stitches per hour
function paceSessionView(p, kind) {
  const ss = paceSessions(p), nSt = ss.filter(x => x.sts > 0).length;
  let useRows = kind === 'hr' && nSt < 2;
  const D = {
    row: { ok: () => true, num: x => x.sec, den: x => x.rows, f: v => fmtDur(v), name: 'Seconds per row', better: 'lower', low: true },
    st: { ok: x => x.sts > 0, num: x => x.sec, den: x => x.sts, f: v => v.toFixed(2) + 's', name: 'Seconds per stitch', better: 'lower', low: true },
    hr: useRows ? { ok: () => true, num: x => x.rows * 3600, den: x => x.sec, f: v => fmtNum(v), name: 'Rows per hour', better: 'higher' } : { ok: x => x.sts > 0, num: x => x.sts * 3600, den: x => x.sec, f: v => fmtNum(v), name: 'Stitches per hour', better: 'higher' }
  }[kind];
  const list = ss.filter(D.ok);
  if (list.length < 2) return pNote(kind === 'row' ? 'Log a couple of sessions to see your pace.' : kind === 'st' ? 'Add stitch counts to your sections (Edit project → Sections) and log a couple of sessions to see seconds per stitch.' : 'Log a couple of sessions to see your pace per hour.');
  const pts = list.map(x => ({ x: x.t, y: D.num(x) / D.den(x) })), avg = pRoll(list, D.num, D.den), tot = list.reduce((a, x) => a + D.num(x), 0) / list.reduce((a, x) => a + D.den(x), 0);
  const best = D.low ? Math.min(...pts.map(q => q.y)) : Math.max(...pts.map(q => q.y));
  return `${pTrip([[D.f(avg[avg.length - 1].y), 'Last 5'], [D.f(tot), 'Overall'], [D.f(best), 'Best session']])}
    ${pChart([{ pts, color: PC.blue, dots: true, line: false }, { pts: avg, color: PC.ink, width: 2.5 }], { yfmt: D.f, ...pBand(pts.map(q => q.y)) })}
    <div class="label" style="margin-top:4px">${D.name}. Each dot is a session; the dark line averages your last five. ${D.better === 'lower' ? 'Lower is faster.' : 'Higher is faster.'}${kind === 'st' ? ' Stitches follow each section’s shape, so a decrease section isn’t scored on its average.' : ''}</div>`;
}

// ---- progress, finish date, and the previous knit: all drawn from "how much of the project was done, when"
function paceUnits(p) {
  const secs = p.sections.filter(s => s.target), tr = secs.reduce((a, s) => a + s.target, 0), wr = secs.filter(s => s.sts).reduce((a, s) => a + s.target, 0), useSts = tr > 0 && wr / tr >= .8;
  const mean = useSts && wr ? secs.filter(s => s.sts).reduce((a, s) => a + secSts(s, 0, s.target), 0) / wr : 1;
  const u = (s, rows) => useSts ? (s.sts ? secSts(s, 0, rows) : rows * mean) : rows;
  return { useSts, u, secs, total: secs.reduce((a, s) => a + u(s, s.target), 0), unit: useSts ? 'stitches' : 'rows' };
}
function paceProgress(p) {
  const U = paceUnits(p), rows = {}, per = {}, pts = []; let done = 0, sec = 0;
  U.secs.forEach(s => { rows[s.id] = 0; per[s.id] = 0; });
  [...p.logs].sort((a, b) => a.start - b.start).forEach(l => {
    sec += l.sec; const s = U.secs.find(x => x.id === l.sid);
    if (s && !l.kind) { rows[s.id] += l.rows; const v = U.u(s, Math.max(0, Math.min(rows[s.id], s.target))); done += v - per[s.id]; per[s.id] = v; }
    pts.push({ t: l.start, done, sec });
  });
  return { U, pts, done, total: U.total };
}
// units a week at your recent pace: what you got through in the last 28 days (or since you began, if that's shorter)
function paceRate(pts, at, total) {
  const upTo = pts.filter(q => q.t <= at); if (!upTo.length) return 0;
  const from = Math.max(upTo[0].t, at - 28 * 864e5), before = upTo.filter(q => q.t < from), base = before.length ? before[before.length - 1].done : 0, now = upTo[upTo.length - 1].done;
  const days = Math.max(3, (at - from) / 864e5); // days in the window, at least 3 so a project you've only just begun isn't judged on a day or two
  return (now - base) / days; // units per day
}
// when you'd finish at your recent pace (the same figure the Progress and Finish date views use); null if there isn't enough to go on
function paceProjected(p) {
  const P = paceProgress(p); if (!P.total || !P.pts.length) return null;
  const left = P.total - P.done; if (left <= 0) return null;
  const r = paceRate(P.pts, Date.now(), P.total); if (!(r > 0)) return null;
  const t = Date.now() + left / r * 864e5; return t - Date.now() < 3 * 365 * 864e5 ? t : null;
}
const pDate = t => fmtD(new Date(t), { month: 'short', day: 'numeric', year: 'numeric' });
const pBand = ys => { if (ys.length < 8) return {}; const a = [...ys].sort((x, y) => x - y), q = f => a[Math.floor((a.length - 1) * f)], l = q(.05), h = q(.95), sp = (h - l) || h || 1; return { lo: Math.max(0, l - sp * .25), hi: h + sp * .25 }; };
function paceProgView(p) {
  const P = paceProgress(p); if (!P.total || P.pts.length < 2) return pNote(P.total ? 'Log a couple of sessions to see your progress.' : 'Give your sections row counts (Edit project → Sections) to see progress.');
  const now = Date.now(), pts = [{ x: P.pts[0].t, y: 0 }, ...P.pts.map(q => ({ x: q.t, y: q.done }))], pct = Math.min(100, Math.round(P.done / P.total * 100)), rate = paceRate(P.pts, now, P.total) * 7, left = P.total - P.done;
  let proj = [], fin = '';
  if (left > 0 && rate > 0) { const t = now + left / (rate / 7) * 864e5; if (t - now < 3 * 365 * 864e5) { proj = [{ x: Math.max(now, P.pts[P.pts.length - 1].t), y: P.done }, { x: t, y: P.total }]; fin = pDate(t); } }
  const bits = [[pct + '<small>%</small>', 'Done'], [rate > 0 ? fmtNum(rate) : '–', P.U.unit + ' a week'], [left <= 0 ? 'Done' : fin || '–', 'Finish at this pace']];
  return `${pTrip(bits)}${pChart([{ pts, color: PC.blue, area: true, width: 2.5 }, ...(proj.length ? [{ pts: proj, color: PC.orange, dash: '6 5', width: 2.5 }] : [])], { yfmt: v => fmtNum(v), hlines: [{ y: P.total, label: 'Whole project', color: PC.ink }], yzero: true })}
    <div class="label" style="margin-top:4px">${fmtNum(P.done)} of ${fmtNum(P.total)} ${P.U.unit}. The dashed line carries on at your last four weeks’ pace${P.U.useSts ? '; stitches follow each section’s shape' : ''}.</div>`;
}
function paceFcView(p) {
  const P = paceProgress(p); if (!P.total || P.pts.length < 4) return pNote('Your projected finish date needs a few sessions to build on.');
  const pts = []; P.pts.forEach((q, i) => { if (i < 2 || q.t - P.pts[0].t < 7 * 864e5) return; const r = paceRate(P.pts, q.t, P.total); if (r > 0 && q.done < P.total) { const t = q.t + (P.total - q.done) / r * 864e5; if (t - q.t < 3 * 365 * 864e5) pts.push({ x: q.t, y: t }); } });
  if (pts.length < 2) return pNote('Your projected finish date needs a few more sessions spread over a couple of weeks.');
  const by = p.finishBy && typeof iDate === 'function' ? iDate(p.finishBy) : null, hl = by ? [{ y: +by, label: 'Finish by', color: PC.orange }] : [];
  const last = pts[pts.length - 1].y, first = pts[0].y, shift = Math.round((last - first) / 864e5);
  return `${pTrip([[pDate(last), 'Projected finish'], [shift === 0 ? 'No change' : Math.abs(shift) + ' days ' + (shift < 0 ? 'sooner' : 'later'), 'Since ' + pShort(pts[0].x)], [by ? (last <= +by ? 'On track' : Math.round((last - +by) / 864e5) + ' days over') : '–', by ? 'Finish by ' + pShort(+by) : 'No finish-by date']])}
    ${pChart([{ pts, color: PC.blue, dots: true, dotOp: .8, width: 2.5 }], { yfmt: v => pShort(v), hlines: hl })}
    <div class="label" style="margin-top:4px">Each point is where your finish date stood after that session, going on your pace over the previous four weeks.</div>`;
}
function paceVsView(p) {
  const pp = p.prev ? getProject(p.prev) : null; if (!pp) return pNote('Knit this pattern again (from the project menu) to compare one knit with the last.');
  const A = paceProgress(p), B = paceProgress(pp); if (!A.total || !B.total || A.pts.length < 2 || B.pts.length < 2) return pNote('Both knits need a few sessions and row counts to compare.');
  const mk = P => [{ x: 0, y: 0 }, ...P.pts.map(q => ({ x: Math.min(100, q.done / P.total * 100), y: q.sec / 3600 }))];
  const a = mk(A), b = mk(B), at = a[a.length - 1].x, interp = (pts, x) => { for (let i = 1; i < pts.length; i++) if (pts[i].x >= x) { const q = pts[i - 1], r = pts[i]; return r.x === q.x ? r.y : q.y + (r.y - q.y) * (x - q.x) / (r.x - q.x); } return pts[pts.length - 1].y; };
  const was = interp(b, at), now = a[a.length - 1].y, c = was ? Math.round((now / was - 1) * 100) : null;
  return `${pTrip([[fmtDur(now * 3600), 'This knit so far'], [fmtDur(was * 3600), `Knit ${pp.run || 1} at ${Math.round(at)}%`], [c === null ? '–' : (c > 0 ? '+' : '') + c + '<small>%</small>', c === null ? '' : c < 0 ? 'Faster' : c > 0 ? 'Slower' : 'Same']])}
    ${pChart([{ pts: b, color: PC.blue, width: 2.5, dash: '6 5' }, { pts: a, color: PC.orange, width: 3 }], { yfmt: v => fmtDur(v * 3600), xfmt: v => Math.round(v) + '%', yzero: true })}
    <div class="label" style="margin-top:4px"><b style="color:${PC.orange}">Orange</b> this knit, <b style="color:${PC.blue}">blue dashed</b> knit ${pp.run || 1}: total time against how far through the project you were. A lower line is a faster knit.</div>`;
}
function paceCardBody(p) {
  const views = PACE_VIEWS.filter(([k]) => k !== 'vs' || p.prev), v = views.some(x => x[0] === PACEV) ? PACEV : 'row';
  const body = v === 'prog' ? paceProgView(p) : v === 'fc' ? paceFcView(p) : v === 'vs' ? paceVsView(p) : paceSessionView(p, v);
  return `${pPills(views, v, 'pace-v')}${body}`;
}

// ---- how you knit: patterns across all your sessions on this project
const pHr = ss => { const a = ss.filter(x => x.sts > 0), useSts = a.length >= Math.max(2, ss.length / 2), list = useSts ? a : ss; return { list, useSts, rate: g => { const sec = g.reduce((t, x) => t + x.sec, 0); return sec ? g.reduce((t, x) => t + (useSts ? x.sts : x.rows), 0) * 3600 / sec : 0; } }; };
function pSlots(p, keyOf, labels, minTotal, unitWord) {
  const H = pHr(paceSessions(p)); if (H.list.length < minTotal) return pNote('A few more sessions will show this.');
  const g = labels.map(() => []); H.list.forEach(x => g[keyOf(x)].push(x));
  const items = labels.map((n, i) => ({ v: H.rate(g[i]), label: n[0], sub: g[i].length ? `${g[i].length} ${g[i].length === 1 ? 'session' : 'sessions'}` : '' })), vals = items.map(i => i.v), mx = Math.max(...vals), hi = mx > 0 ? vals.indexOf(mx) : -1, all = H.rate(H.list);
  return `${pTrip([[hi >= 0 ? labels[hi][1] : '–', 'Fastest'], [fmtNum(mx) , (H.useSts ? 'stitches' : 'rows') + ' an hour'], [fmtNum(all), 'Overall']])}${pColumns(items, { base: all, hi })}
    <div class="label" style="margin-top:8px">${H.useSts ? 'Stitches' : 'Rows'} an hour by when the session started${unitWord}. The dashed line is your overall pace. Slots with only one or two sessions are a guess.</div>`;
}
const h12 = h => h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p';
function habInSession(p) {
  const bins = {}; let n = 0;
  p.logs.filter(l => !l.kind && l.rt && l.rt.length >= 6 && l.rows >= 6).forEach(l => {
    const m = l.rt.reduce((a, b) => a + b, 0) / l.rt.length; if (!m) return; n++; let c = 0;
    l.rt.forEach(t => { const b = Math.min(8, Math.floor(c / 600)); const e = bins[b] = bins[b] || { rel: 0, n: 0 }; e.rel += t / m; e.n++; c += t; });
  });
  const keys = Object.keys(bins).map(Number).filter(b => bins[b].n >= 8).sort((a, b) => a - b);
  if (n < 3 || keys.length < 2) return pNote('Count rows with the tap button in a few sessions of 20 minutes or more to see how your speed changes as you go.');
  const items = keys.map(b => ({ v: 100 / (bins[b].rel / bins[b].n), label: b === 8 ? '80+' : `${b * 10}–${b * 10 + 10}`, sub: 'min' })), vals = items.map(i => i.v), hi = vals.indexOf(Math.max(...vals));
  return `${pTrip([[`${keys[0] * 10}–${keys[0] * 10 + 10} min`, 'First block'], [`${Math.round(items[hi].v)}%`, 'Best, vs your session average'], [items[items.length - 1].v >= 100 ? 'Holds up' : Math.round(100 - items[items.length - 1].v) + '% slower', 'By the end']])}${pColumns(items, { base: 100, fmt: v => Math.round(v) + '%', hi })}
    <div class="label" style="margin-top:8px">Your speed in each ten minutes of a session, against that session’s own average (the dashed 100%). Taller means faster. Based on ${n} sessions where you counted rows.</div>`;
}
function habType(p) {
  const ss = paceSessions(p), H = pHr(ss); if (H.list.length < 2) return pNote('A few more sessions will show this.');
  const grp = (keyOf, nameOf, order) => order.map(k => ({ k, g: H.list.filter(x => keyOf(x) === k) })).filter(e => e.g.length).map(e => ({ name: nameOf(e.k), v: H.rate(e.g), n: e.g.length }));
  const kinds = grp(x => x.s && x.s.kind && x.s.kind !== 'cast' ? x.s.kind : '', k => k ? kindName(k) : 'Not set', [...KINDS.map(k => k[0]), '']), works = grp(x => (x.s && x.s.work) || '', k => k ? ({ flat: 'Flat', round: 'In the round', dpn: 'On DPNs', magic: 'Magic loop' })[k] : 'Not set', ['round', 'flat', 'dpn', 'magic', '']);
  const real = a => a.filter(e => e.name !== 'Not set'); if (!real(kinds).length && !real(works).length) return pNote('Set a stitch type or “worked” on your sections (Edit project → Sections) to compare them.');
  const all = H.rate(H.list), mx = Math.max(...kinds.concat(works).map(e => e.v));
  const rows = a => a.sort((x, y) => y.v - x.v).map(e => `<div class="kind"><div><b>${e.name}</b><span class="label">${e.n} ${e.n === 1 ? 'session' : 'sessions'} · ${Math.round(e.v / all * 100)}% of your usual</span><div class="bar" style="margin-top:6px"><i style="width:${e.v / mx * 100}%;background:${e.v >= all ? PC.teal : PC.blue}"></i></div></div><b>${fmtNum(e.v)}/hr</b></div>`).join('');
  return `<div class="kinds">${real(kinds).length ? rows(kinds) : ''}${real(works).length ? `<div class="label" style="padding:10px 0 2px">How it’s worked</div>${rows(works)}` : ''}</div>
    <div class="label" style="margin-top:8px">${H.useSts ? 'Stitches' : 'Rows'} an hour. Your usual on this project is ${fmtNum(all)}.</div>`;
}
function habWeek(p) {
  const f0 = new Date(); f0.setHours(0, 0, 0, 0); f0.setDate(f0.getDate() - f0.getDay());
  const weeks = []; for (let i = 11; i >= 0; i--) weeks.push(+addDays(f0, -7 * i));
  const items = weeks.map((t, i) => { const to = i < 11 ? weeks[i + 1] : +addDays(f0, 7), ls = p.logs.filter(l => l.start >= t && l.start < to && l.src !== 'set'); return { t, sec: ls.reduce((a, l) => a + l.sec, 0), rows: ls.reduce((a, l) => a + (l.kind ? 0 : l.rows), 0), sts: ls.reduce((a, l) => a + (p.sections.find(s => s.id === l.sid) ? lsts(p.sections.find(s => s.id === l.sid), l) : 0), 0) }; });
  if (items.filter(i => i.sec > 0).length < 1) return pNote('Nothing logged in the last twelve weeks.');
  const cols = items.map(i => ({ v: i.sec / 3600, label: pShort(i.t).replace(' ', '<br>'), sub: '' })), best = Math.max(...cols.map(c => c.v)), hi = cols.findIndex(c => c.v === best), act = items.filter(i => i.sec > 0), now = items[11], avg = act.reduce((a, i) => a + i.sec, 0) / act.length;
  return `${pTrip([[fmtDur(now.sec), 'This week'], [fmtDur(avg), 'Typical week'], [fmtDur(best * 3600), 'Best week']])}${pColumns(cols, { hi, fmt: v => v >= 10 ? Math.round(v) + 'h' : v.toFixed(1).replace(/\.0$/, '') + 'h' })}
    <div class="label" style="margin-top:8px">Hours on this project each week (weeks start on Sunday). ${now.rows ? `This week: ${fmtNum(now.rows)} rows${now.sts ? ' · ' + fmtNum(now.sts) + ' stitches' : ''}. ` : ''}Best week ${fmtNum(items[hi].rows)} rows${items[hi].sts ? ' · ' + fmtNum(items[hi].sts) + ' stitches' : ''}.</div>`;
}
function habitsCard(p) {
  const v = HAB_VIEWS.some(x => x[0] === HABV) ? HABV : 'inses';
  const body = v === 'inses' ? habInSession(p) : v === 'tod' ? pSlots(p, x => Math.floor(new Date(x.t).getHours() / 3), [0, 3, 6, 9, 12, 15, 18, 21].map(h => [h12(h), `${h12(h)}–${h12((h + 3) % 24)}`]), 4, '') : v === 'dow' ? pSlots(p, x => new Date(x.t).getDay(), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => [d, d]), 4, '') : v === 'type' ? habType(p) : habWeek(p);
  return `<div class="card" id="pj-habits"><div class="head-row"><h2>How you knit</h2></div>${pPills(HAB_VIEWS, v, 'hab-v')}${body}</div>`;
}
