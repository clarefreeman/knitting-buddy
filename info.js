// ---------- project details: dates, yarn, pattern gauge, needles, yarn used per section ----------
// Edited in place and saved as you type. Data on the project:
//   startDate, finishBy ('YYYY-MM-DD'), yarnUnit ('g' | 'm' | 'yd'),
//   yarns [{id, name, weight, skein, yds}], needles [{id, mm, type, len, note}], patternGauge {s, r, note},
//   sections[].yarn {yarnId: amount}, sections[].needleId
const NEEDLE_TYPES = ['Circular', 'DPN', 'Straight', 'Interchangeable'];
const YARN_UNITS = [['g', 'Grams'], ['m', 'Metres'], ['yd', 'Yards']];
const iNum = v => parseFloat(v) || 0;
const iDate = s => (s ? new Date(s + 'T00:00:00') : null);
const iToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const iFmt = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function infoEnsure(p) {
  p.yarns = p.yarns || []; p.yarns.forEach(yarnSplit); p.needles = p.needles || []; p.patternGauge = p.patternGauge || { s: '', r: '', note: '' }; p.yarnUnit = p.yarnUnit || 'g';
  p.sections.forEach(s => { s.yarn = s.yarn || {}; });
}
const infoStart = p => { if (p.startDate) return iDate(p.startDate); const first = p.logs.length ? Math.min(...p.logs.map(l => l.start)) : 0; return first ? new Date(first) : null; };

// "23 days left — about 38m a day at your pace"
function infoCountdown(p) {
  const fb = iDate(p.finishBy); if (!fb) return '';
  if (['finished', 'frogged'].includes(projStatus(p))) return '';
  const left = Math.round((fb - iToday()) / 864e5), st = stats(p);
  if (left < 0) return `${-left} day${left === -1 ? '' : 's'} past the finish-by date.`;
  if (left === 0) return 'Due today.';
  const need = (st.targetRows || st.manual) && !st.missing && (st.pct < 1 || st.manual) && st.remaining > 0 ? st.remaining / left : 0;
  return `${left} day${left === 1 ? '' : 's'} left${need ? ` — about ${fmtDur(need)} of knitting a day at your pace.` : '.'}`;
}
// pattern gauge vs your own swatch
function infoCompare(p) {
  const pg = p.patternGauge, ps = iNum(pg.s), pr = iNum(pg.r); if (!ps && !pr) return '';
  const g = (p.gauges || []).find(x => x.type === 'Stockinette') || (p.gauges || [])[0]; if (!g) return 'Add your own gauge in Edit project to compare it with the pattern.';
  const d = { basis: p.gaugeBasis || 'post' }, ms = wGval(d, g, 's'), mr = wGval(d, g, 'r'), out = [];
  if (ps && ms) { const diff = +(ms - ps).toFixed(1), pct = Math.round(Math.abs(diff) / ps * 100);
    out.push(!diff ? 'Your stitch gauge matches the pattern.' : `You get ${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} stitches per ${p.unit === 'in' ? 4 : 10} ${p.unit || 'cm'} than the pattern (${pct}% ${diff > 0 ? 'tighter' : 'looser'}), so it would come out about ${Math.round(Math.abs(1 - ps / ms) * 100)}% ${diff > 0 ? 'smaller' : 'bigger'} than the pattern's measurements unless you size up or down.`); }
  if (pr && mr) { const diff = +(mr - pr).toFixed(1); out.push(!diff ? 'Your row gauge matches too.' : `Rows: ${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} per ${p.unit === 'in' ? 4 : 10} ${p.unit || 'cm'} than the pattern.`); }
  return out.join(' ');
}
// yarn used per yarn: the sum of the section amounts, unless a project total was typed for that yarn (it wins)
function yarnUsed(p) {
  const tot = {}; let all = 0;
  p.sections.forEach(s => Object.entries(s.yarn || {}).forEach(([id, v]) => { tot[id] = (tot[id] || 0) + iNum(v); }));
  p.yarns.forEach(y => { if (iNum(y.total) > 0) tot[y.id] = iNum(y.total); });
  Object.values(tot).forEach(v => { all += v; }); return { tot, all };
}
// yarn used: per yarn and overall
function infoTotals(p) {
  const u = p.yarnUnit, { tot, all } = yarnUsed(p);
  const rows = p.yarns.map(y => {
    const t = tot[y.id] || 0, sk = u === 'g' && iNum(y.skein) ? t / iNum(y.skein) : u === 'm' && iNum(y.yds) ? t / iNum(y.yds) : 0;
    return `<div class="wz-sum"><div class="head-row" style="margin:0"><b>${esc(y.name || 'Yarn')}</b><b>${fmtNum(t)} ${u}</b></div>${sk ? `<span class="label">≈ ${sk.toFixed(1)} skeins</span>` : ''}</div>`;
  }).join('');
  return `${rows || '<div class="label">Add a yarn above, then enter how much each section used.</div>'}${p.yarns.length > 1 ? `<div class="wz-sum"><div class="head-row" style="margin:0"><b>Total</b><b>${fmtNum(all)} ${u}</b></div></div>` : ''}`;
}

const iField = (label, path, val, o = {}) => `<label class="field"><span>${label}</span><input data-ip="${path}" ${o.type === 'date' ? 'type="date"' : o.num ? 'type="number" inputmode="decimal" step="any" min="0"' : ''} value="${esc(val ?? '')}" placeholder="${esc(o.ph || '')}"></label>`;

// ---------- yarn details shared by the setup wizard and the Details page ----------
const YARN_WEIGHTS = ['Lace', 'Fingering', 'Sport', 'DK', 'Worsted', 'Aran', 'Bulky', 'Super bulky'];
// older yarns kept weight and fibre in one box ("DK merino"): split it the first time it is seen
function yarnSplit(y) {
  if (y.fibre !== undefined) return y;
  const t = String(y.weight || '').trim(), m = [...YARN_WEIGHTS].sort((a, b) => b.length - a.length).find(w => new RegExp('(^|[^a-z])' + w + '([^a-z]|$)', 'i').test(t));
  if (m) { y.fibre = t.replace(new RegExp(m, 'i'), '').replace(/\s+/g, ' ').replace(/^[\s,·\-]+|[\s,·\-]+$/g, ''); y.weight = m; } else { y.fibre = t; y.weight = ''; }
  return y;
}
const yarnDesc = y => [y.weight, y.fibre].filter(Boolean).join(' · ');
// yarns held together as one strand: a symmetrical "held" list of ids on each yarn
function yarnToggleHeld(yarns, i, j) {
  const a = yarns[i], b = yarns[j]; if (!a || !b || i === j) return; a.held = a.held || []; b.held = b.held || [];
  if (a.held.includes(b.id)) { a.held = a.held.filter(x => x !== b.id); b.held = b.held.filter(x => x !== a.id); } else { a.held.push(b.id); b.held.push(a.id); }
}
const yarnGroupColors = (p, y) => [y, ...(y.held || []).map(id => (p.yarns || []).find(x => x.id === id)).filter(Boolean)].map(x => x.color).filter(Boolean);
// one round thumbnail for a colour; yarns held together are split with a diagonal slash
function splitSwatch(cols, cls) {
  const n = cols.length; let bg = n ? cols[0] : '#e6e1d3';
  if (n > 1) bg = `linear-gradient(135deg, ${cols.map((c, i) => `${c} ${(i * 100 / n).toFixed(1)}% ${((i + 1) * 100 / n).toFixed(1)}%`).join(', ')})`;
  return `<span class="sw-split ${cls || ''}" style="background:${bg}">${n > 1 ? cols.slice(1).map((c, i) => `<i style="--p:${((i + 1) * 100 / n).toFixed(1)}%"></i>`).join('') : ''}</span>`;
}
const yarnUnhold = (yarns, id) => yarns.forEach(y => { if (y.held) y.held = y.held.filter(x => x !== id); });
// weight, fibre, colour and "held with" for yarn i; inp = the attribute inputs use (data-wp / data-ip), act = the one buttons use (data-w / data-in)
function yarnExtraHTML(yarns, i, inp, act) {
  const y = yarns[i], others = yarns.map((o, j) => [o, j]).filter(([, j]) => j !== i);
  return `<div class="two"><label class="field"><span>Weight</span><select ${inp}="yarns.${i}.weight"><option value="">Not set</option>${YARN_WEIGHTS.map(w => `<option ${y.weight === w ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
    <label class="field"><span>Fibre content</span><input ${inp}="yarns.${i}.fibre" value="${esc(y.fibre || '')}" placeholder="e.g. 80% merino, 20% nylon"></label></div>
    <div class="wz-col"><input type="color" ${inp}="yarns.${i}.color" value="${esc(y.color || '#cccccc')}" aria-label="Colour"><span class="label">${y.color ? 'Colour chosen — charts can use it' : 'Colour (optional) — pick one to use it in charts'}</span>${y.color ? `<button class="btn sm" ${act}="yarnclear" data-i="${i}">Clear</button>` : ''}</div>
    ${others.length ? `<div class="field" style="margin-bottom:6px"><span>Held together with</span><div class="wz-chips">${others.map(([o, j]) => `<button class="btn sm ${(y.held || []).includes(o.id) ? 'dark' : ''}" ${act}="held" data-i="${i}" data-j="${j}">${esc((o.name || '').trim() || 'Yarn ' + (j + 1))}</button>`).join('')}</div></div>` : ''}`;
}

function infoView(p) {
  infoEnsure(p); const u = p.yarnUnit, unit = p.unit || 'cm', L = unit === 'in' ? 4 : 10, st = infoStart(p);
  const yarns = p.yarns.map((y, i) => `<div class="card wz-card">
    <div class="head-row"><input class="wz-title" data-ip="yarns.${i}.name" value="${esc(y.name)}" placeholder="Brand · colourway" aria-label="Yarn name"><button class="btn sm" data-in="rmyarn" data-i="${i}">Remove</button></div>
    ${yarnExtraHTML(p.yarns, i, 'data-ip', 'data-in')}
    <div class="two">${iField('Grams per skein', `yarns.${i}.skein`, y.skein, { num: true })}${iField('Metres per skein', `yarns.${i}.yds`, y.yds, { num: true })}</div>
    ${iField(`Total used for the project (${u})`, `yarns.${i}.total`, y.total, { num: true, ph: 'optional' })}<div class="label" style="margin:-4px 0 4px">Didn't measure each section? Enter the project total here. It replaces the section amounts for this yarn.</div></div>`).join('');
  const needles = p.needles.map((n, i) => `<div class="card wz-card">
    <div class="head-row"><b style="font-size:17px">${n.mm ? n.mm + ' mm' : 'Needles'}</b><button class="btn sm" data-in="rmneedle" data-i="${i}">Remove</button></div>
    <div class="two">${iField('Size (mm)', `needles.${i}.mm`, n.mm, { num: true })}<label class="field"><span>Type</span><select data-ip="needles.${i}.type">${NEEDLE_TYPES.map(t => `<option ${n.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="two">${iField(`Length (cm)`, `needles.${i}.len`, n.len, { num: true })}${iField('Note', `needles.${i}.note`, n.note, { ph: 'e.g. ribbing' })}</div></div>`).join('');
  const secs = p.sections.map((s, si) => `<div class="card wz-card"><h2>${esc(s.name)}</h2>
    ${(s.parts || []).length ? `<div class="label" style="margin-bottom:10px">${s.parts.map(pt => partWhat(pt, p.unit, s) + (pt.note ? ' (' + esc(pt.note) + ')' : '')).join(' → ')}</div>` : ''}
    ${p.needles.length ? `<label class="field"><span>Needles</span><select data-ip="sections.${si}.needleId"><option value="">—</option>${p.needles.map(n => `<option value="${n.id}" ${s.needleId === n.id ? 'selected' : ''}>${n.mm ? n.mm + ' mm' : 'Needles'} ${esc(n.type || '')}${n.note ? ' · ' + esc(n.note) : ''}</option>`).join('')}</select></label>` : ''}
    ${p.yarns.length ? `<div class="two">${p.yarns.map(y => iField(`${esc(y.name || 'Yarn')} used (${u})`, `sections.${si}.yarn.${y.id}`, s.yarn[y.id], { num: true })).join('')}</div>` : '<div class="label">Add a yarn to record how much this section used.</div>'}</div>`).join('');
  return `<a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a>
    <header class="hd"><h1>Details</h1></header>
    <div class="eyebrow">Dates</div>
    <div class="card"><div class="two">${iField('Started', 'startDate', p.startDate, { type: 'date' })}${iField('Finish by', 'finishBy', p.finishBy, { type: 'date' })}</div>
      ${!p.startDate && st ? `<div class="wz-hint" style="margin-top:0">Started ${iFmt(st)} — your first logged entry. Pick a date to change it.</div>` : ''}<div class="wz-hint" id="info-cd" style="margin-bottom:0">${esc(infoCountdown(p))}</div></div>
    <div class="eyebrow">Yarn</div>${yarns}<button class="btn sm" data-in="addyarn" style="margin-bottom:12px">+ Add a yarn</button>
    <div class="card"><div class="field" style="margin:0"><span>Record yarn used in</span><div class="seg wz-seg">${YARN_UNITS.map(([v, l]) => `<button class="${u === v ? 'on' : ''}" data-in="unit" data-v="${v}">${l}</button>`).join('')}</div></div></div>
    <div class="eyebrow">Pattern gauge</div>
    <div class="card"><div class="two">${iField(`Stitches / ${L} ${unit}`, 'patternGauge.s', p.patternGauge.s, { num: true })}${iField(`Rows / ${L} ${unit}`, 'patternGauge.r', p.patternGauge.r, { num: true })}</div>
      ${iField('Over (optional)', 'patternGauge.note', p.patternGauge.note, { ph: 'e.g. stockinette in the round, blocked' })}<div class="wz-hint" id="info-cmp" style="margin-bottom:0">${esc(infoCompare(p))}</div></div>
    <div class="eyebrow">Needles</div>${needles}<button class="btn sm" data-in="addneedle" style="margin-bottom:12px">+ Add needles</button>
    <div class="eyebrow">By section</div>${secs}
    <div class="eyebrow">Yarn used in total</div><div class="card" id="info-totals">${infoTotals(p)}</div><div style="height:24px"></div>`;
}
function infoRender(p, keep = true) { const y = window.scrollY; $('#app').innerHTML = infoView(p); window.scrollTo(0, keep ? y : 0); }

// the short card on the project page
function detailsCard(p) {
  infoEnsure(p); const st = infoStart(p), fb = iDate(p.finishBy), cd = infoCountdown(p), u = p.yarnUnit;
  const all = yarnUsed(p).all;
  const rows = [
    p.size ? ['Size', esc(p.size)] : null,
    st || fb ? ['Dates', `${st ? 'Started ' + iFmt(st) : ''}${st && fb ? ' · ' : ''}${fb ? 'Finish by ' + iFmt(fb) : ''}`] : null,
    cd ? ['', cd] : null,
    p.yarns.length ? ['Yarn', p.yarns.map(y => esc(y.name || 'Yarn') + (yarnDesc(y) ? ' (' + esc(yarnDesc(y)) + ')' : '')).join(', ')] : null,
    all ? ['Yarn used', `${fmtNum(all)} ${u}`] : null,
    p.needles.length ? ['Needles', p.needles.map(n => (n.mm ? n.mm + ' mm' : '?') + (n.type ? ' ' + n.type.toLowerCase() : '')).join(', ')] : null,
    iNum(p.patternGauge.s) || iNum(p.patternGauge.r) ? ['Pattern gauge', `${p.patternGauge.s || '–'} sts × ${p.patternGauge.r || '–'} rows / ${p.unit === 'in' ? 4 : 10} ${p.unit || 'cm'}`] : null
  ].filter(Boolean);
  return `<div class="eyebrow">Project details</div><div class="card">${rows.length ? rows.map(r => `<div class="wz-sum"><span class="label">${r[0]}</span><b style="font-weight:500">${r[1]}</b></div>`).join('') : '<div class="label" style="margin-bottom:10px">Yarn, needles, dates and the pattern\'s gauge live here.</div>'}
    <a class="btn sm" style="margin-top:10px" href="#/info/${p.id}">${rows.length ? 'Edit details' : 'Add details'}</a></div>`;
}

// ---------- editing ----------
function iSet(p, path, val) { const k = path.split('.'); let o = p; for (let i = 0; i < k.length - 1; i++) o = o[k[i]] ??= {}; o[k[k.length - 1]] = val; }
const infoP = () => { const m = location.hash.match(/^#\/info\/([^/]+)/); return m ? getProject(m[1]) : null; };
document.addEventListener('input', e => {
  const path = e.target.dataset.ip, p = infoP(); if (!path || !p) return;
  iSet(p, path, e.target.value); save(); if (/\.color$/.test(path) && typeof chSyncYarns === 'function') chSyncYarns(p);
  const set = (id, html) => { const el = $('#' + id); if (el) el.innerHTML = html; };
  set('info-cd', esc(infoCountdown(p))); set('info-cmp', esc(infoCompare(p))); set('info-totals', infoTotals(p));
});
document.addEventListener('change', e => {
  const path = e.target.dataset.ip, p = infoP(); if (!path || !p || e.target.tagName !== 'SELECT') return;
  iSet(p, path, e.target.value); save();
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-in]'); const p = infoP(); if (!t || !p) return; e.preventDefault(); const a = t.dataset.in, i = +t.dataset.i;
  if (a === 'unit') p.yarnUnit = t.dataset.v;
  else if (a === 'addyarn') p.yarns.push({ id: uid(), name: '', weight: '', fibre: '', skein: '', yds: '' });
  else if (a === 'rmyarn') { const y = p.yarns[i]; if (p.sections.some(s => iNum((s.yarn || {})[y.id])) && !confirm(`Remove “${y.name || 'this yarn'}” and the amounts recorded for it?`)) return; p.sections.forEach(s => { delete (s.yarn || {})[y.id]; }); yarnUnhold(p.yarns, y.id); p.yarns.splice(i, 1); }
  else if (a === 'held') yarnToggleHeld(p.yarns, i, +t.dataset.j);
  else if (a === 'yarnclear') delete p.yarns[i].color;
  else if (a === 'addneedle') p.needles.push({ id: uid(), mm: '', type: 'Circular', len: '', note: '' });
  else if (a === 'rmneedle') { const n = p.needles[i]; p.sections.forEach(s => { if (s.needleId === n.id) s.needleId = ''; }); p.needles.splice(i, 1); }
  save(); infoRender(p);
});

// ---------- section parts ("6 rows, then knit until 12 cm"): where you are now ----------
function partEst(p, s, pt) {
  if (pt.type !== 'length') return partCount(s, pt, x => partEst(p, s, x));
  const g = (p.gauges || []).find(x => x.id === s.gid) || (p.gauges || [])[0]; if (!g || !iNum(pt.val)) return 0;
  const a = p.gaugeBasis === 'pre' ? 'pre' : 'post', b = a === 'pre' ? 'post' : 'pre', r = iNum(g[a].r) || iNum(g[b].r);
  if (!r) return 0; const tot = Math.round(iNum(pt.val) / (p.unit === 'in' ? 4 : 10) * r); if (pt.from !== 'start') return tot;
  // measured from the start of the section: only the rows still needed after the steps before it (using what you actually knit where you've marked a step done)
  const k = (s.parts || []).indexOf(pt); return Math.max(0, tot - (s.parts || []).slice(0, Math.max(0, k)).reduce((a, x) => a + (x.actual != null ? x.actual : partEst(p, s, x)), 0));
}
// flat sections: which side the row you're about to work is on (RS / WS). A step can say which side it starts on; steps that don't carry on from the one before.
function sideAt(p, s, rowNow) {
  if (s.work !== 'flat') return '';
  let start = 0, side = s.firstSide || '';
  for (const pt of s.parts || []) {
    const len = pt.actual != null ? pt.actual : partEst(p, s, pt);
    if (pt.side) side = pt.side;
    if (rowNow < start + len || pt === s.parts[s.parts.length - 1]) { if (!side) return ''; const flip = (rowNow - start) % 2; return flip ? (side === 'RS' ? 'WS' : 'RS') : side; }
    if (side && len % 2) side = side === 'RS' ? 'WS' : 'RS';
    start += len;
  }
  if (side && !(s.parts || []).length) return rowNow % 2 ? (side === 'RS' ? 'WS' : 'RS') : side; // no steps: the section's own first row decides
  return '';
}
// rowNow = rows already done in this section (the same number the counter shows, minus one)
const PARTS_OPEN = {}; // which sections have their finished / coming steps unfolded (resets on reload)
function partsPanel(p, s, rowNow) {
  const parts = s.parts || []; if (!parts.length) return '';
  let start = 0, curK = -1; const meta = [];
  const rows = parts.map((pt, k) => {
    const len = pt.actual != null ? pt.actual : partEst(p, s, pt), end = start + len, done = pt.actual != null || (len > 0 && rowNow >= end), isCur = !done && curK < 0; if (isCur) curK = k; meta.push({ len, a: start, b: end });
    const tm = partTimes(pt), blk = partBlock(s, pt, x => partEst(p, s, x)), within = isCur && (tm > 1 || pt.type === 'every' || pt.type === 'short') && blk ? Math.min(tm, Math.floor(Math.max(0, rowNow - start) / blk) + 1) : 0;
    const what = pt.type === 'length' ? `Knit until ${pt.from === 'start' ? 'the section measures' : ''} ${pt.val} ${p.unit || 'cm'}`.replace('  ', ' ') : pt.type === 'every' ? `${+pt.val === 1 ? 'Every row' : 'Every ' + ordinal(pt.val) + ' row'} × ${tm}` : pt.type === 'again' ? `Repeat the step before × ${tm}` : pt.type === 'short' ? 'Short Rows' : tm > 1 ? `${plural(pt.val, 'row')} × ${tm}` : plural(pt.val, 'row'), rIn = within ? Math.max(0, rowNow - start) % blk + 1 : 0, extra = within ? (pt.type === 'short' ? ` · short row ${rIn} of ${blk}${rIn === blk ? ' · last one before the next pass' : ''}${tm > 1 ? ` · pass ${within} of ${tm}` : ''}` : pt.type === 'every' ? ` · ${within} of ${tm} · ${rIn === blk ? 'this row' : 'next in ' + plural(blk - rIn + 1, 'row')}` : ` · pass ${within} of ${tm}, row ${rIn} of ${blk}`) : '', span = len ? `${len === 1 ? 'row ' + (start + 1) : 'rows ' + (start + 1) + '–' + end}${pt.type === 'length' && pt.actual == null ? ' (est.)' : ''}` : '';
    const btn = pt.type === 'length' && isCur ? `<button class="btn sm ptcheck" data-act="part-done" aria-label="Reached it" title="Reached it" data-sid="${s.id}" data-k="${k}" data-n="${Math.max(0, rowNow - start)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>` : pt.actual != null && pt.type === 'length' ? `<button class="btn sm ptcheck" data-act="part-undo" aria-label="Undo" title="Undo" data-sid="${s.id}" data-k="${k}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg></button>` : '';
    // instructions for each row of the block, with the row you're on picked out
    const src = pt.type === 'again' ? partPrev(s, pt) : pt, rn = src && src.rn, rnow = isCur && blk ? Math.max(0, rowNow - start) % blk + 1 : 0, sideOf = j => s.work === 'flat' && src && src.side ? (j % 2 ? (src.side === 'RS' ? 'WS' : 'RS') : src.side) : '';
    const rnHTML = rn && rn.some(Boolean) && isCur ? `<div class="rns">${rnGroups(rn).map(g => `<div class="rn ${rnow >= g.a && rnow <= g.b ? 'on' : ''}"><b>${blk <= 1 ? 'Row' : g.a === g.b ? g.a + (sideOf(g.a - 1) ? ' · ' + sideOf(g.a - 1) : '') : g.a + '–' + g.b}</b><span>${esc(g.t)}</span></div>`).join('')}</div>` : '';
    // short rows / shape every Nth row: title, the note under it, then pills (row of block · pass · rows)
    const pill = (t, c) => `<span class="pl ${c}">${t}</span>`;
    if (pt.type === 'short' || pt.type === 'every') {
      const ttl = pt.type === 'short' ? 'Short rows' : +pt.val === 1 ? 'Every row' : 'Every ' + ordinal(pt.val) + ' row';
      const pills = [within ? pill(`row ${rIn} of ${blk}`, pt.type === 'every' && rIn === blk ? 'shape' : 'row') : '',
        pt.type === 'every' || tm > 1 ? pill(`pass ${within || (done ? tm : 0)} of ${tm}`, within ? 'pass' : '') : '',
        len ? pill(span.replace('–', '-'), '') : '', pt.side && s.work === 'flat' ? pill('starts on ' + pt.side, '') : ''].join('');
      const r2 = `<div class="pt ${done ? 'done' : isCur ? 'cur' : ''}"><i>${done ? '✓' : isCur ? '▶' : k + 1}</i><div><b class="ptt">${ttl}</b>${pt.note ? `<em class="ptn">${esc(pt.note)}</em>` : ''}<span class="pills">${pills}</span>${rnHTML}</div></div>`;
      start = end; return r2;
    }
    const row = `<div class="pt ${done ? 'done' : isCur ? 'cur' : ''}"><i>${done ? '✓' : isCur ? '▶' : k + 1}</i><div><b>${isCur && len > 1 && tm <= 1 && !['length', 'every', 'again', 'short'].includes(pt.type) ? `${Math.min(len, Math.max(0, rowNow - start) + 1)}/${len} rows` : what}</b>${pt.note ? ` · ${esc(pt.note)}` : ''}<span class="label">${span}${pt.side && s.work === 'flat' ? ` · starts on ${pt.side}` : ''}${extra}</span>${rnHTML}</div>${btn}</div>`;
    start = end; return row;
  });
  // with a lot of steps, the ones already done and the ones still to come fold into a line each, so the current step stays close to the buttons
  if (parts.length > 3 && curK >= 0) {
    const O = PARTS_OPEN[s.id] || {}, sum = (k, html, open) => `<button type="button" class="ptsum ${k}" data-act="parts-tog" data-sid="${s.id}" data-k="${k}" aria-expanded="${!!open}">${html}</button>`;
    const prev = curK > 0 ? sum('prev', `<i>✓</i><div><b>${curK === 1 ? 'Previous step 1' : `Previous steps 1 – ${curK}`}</b><span class="label">${meta[curK - 1].b > 0 ? `rows 1–${meta[curK - 1].b}. ` : ''}Tap to ${O.prev ? 'hide' : 'expand'}.</span></div>`, O.prev) + (O.prev ? rows.slice(0, curK).join('') : '') : '';
    const nLeft = parts.length - curK - 1, rLeft = meta.slice(curK + 1).reduce((a, m) => a + m.len, 0);
    const next = nLeft > 0 ? sum('next', `${plural(nLeft, 'more step')}${rLeft ? ` and ~${fmtNum(rLeft)} more rows` : ''}. Tap to ${O.next ? 'hide' : 'expand'}.`, O.next) + (O.next ? rows.slice(curK + 1).join('') : '') : '';
    return `<div class="parts">${prev}${rows[curK]}${next}</div>`;
  }
  return `<div class="parts">${rows.join('')}</div>`;
}
