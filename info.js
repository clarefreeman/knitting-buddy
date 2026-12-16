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
  p.yarns = p.yarns || []; p.needles = p.needles || []; p.patternGauge = p.patternGauge || { s: '', r: '', note: '' }; p.yarnUnit = p.yarnUnit || 'g';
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
// yarn used: per yarn and overall
function infoTotals(p) {
  const u = p.yarnUnit, tot = {}; let all = 0;
  p.sections.forEach(s => Object.entries(s.yarn || {}).forEach(([id, v]) => { const n = iNum(v); tot[id] = (tot[id] || 0) + n; all += n; }));
  const rows = p.yarns.map(y => {
    const t = tot[y.id] || 0, sk = u === 'g' && iNum(y.skein) ? t / iNum(y.skein) : u === 'm' && iNum(y.yds) ? t / iNum(y.yds) : 0;
    return `<div class="wz-sum"><div class="head-row" style="margin:0"><b>${esc(y.name || 'Yarn')}</b><b>${fmtNum(t)} ${u}</b></div>${sk ? `<span class="label">≈ ${sk.toFixed(1)} skeins</span>` : ''}</div>`;
  }).join('');
  return `${rows || '<div class="label">Add a yarn above, then enter how much each section used.</div>'}${p.yarns.length > 1 ? `<div class="wz-sum"><div class="head-row" style="margin:0"><b>Total</b><b>${fmtNum(all)} ${u}</b></div></div>` : ''}`;
}

const iField = (label, path, val, o = {}) => `<label class="field"><span>${label}</span><input data-ip="${path}" ${o.type === 'date' ? 'type="date"' : o.num ? 'type="number" inputmode="decimal" step="any" min="0"' : ''} value="${esc(val ?? '')}" placeholder="${esc(o.ph || '')}"></label>`;

function infoView(p) {
  infoEnsure(p); const u = p.yarnUnit, unit = p.unit || 'cm', L = unit === 'in' ? 4 : 10, st = infoStart(p);
  const yarns = p.yarns.map((y, i) => `<div class="card wz-card">
    <div class="head-row"><input class="wz-title" data-ip="yarns.${i}.name" value="${esc(y.name)}" placeholder="Brand · colourway" aria-label="Yarn name"><button class="btn sm" data-in="rmyarn" data-i="${i}">Remove</button></div>
    ${iField('Weight / fibre (optional)', `yarns.${i}.weight`, y.weight, { ph: 'e.g. DK merino' })}
    <div class="two">${iField('Grams per skein', `yarns.${i}.skein`, y.skein, { num: true })}${iField('Metres per skein', `yarns.${i}.yds`, y.yds, { num: true })}</div></div>`).join('');
  const needles = p.needles.map((n, i) => `<div class="card wz-card">
    <div class="head-row"><b style="font-size:17px">${n.mm ? n.mm + ' mm' : 'Needles'}</b><button class="btn sm" data-in="rmneedle" data-i="${i}">Remove</button></div>
    <div class="two">${iField('Size (mm)', `needles.${i}.mm`, n.mm, { num: true })}<label class="field"><span>Type</span><select data-ip="needles.${i}.type">${NEEDLE_TYPES.map(t => `<option ${n.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="two">${iField(`Length (cm)`, `needles.${i}.len`, n.len, { num: true })}${iField('Note', `needles.${i}.note`, n.note, { ph: 'e.g. ribbing' })}</div></div>`).join('');
  const secs = p.sections.map((s, si) => `<div class="card wz-card"><h2>${esc(s.name)}</h2>
    ${(s.parts || []).length ? `<div class="label" style="margin-bottom:10px">${s.parts.map(pt => (pt.type === 'rows' ? pt.val + ' rows' : 'until ' + pt.val + ' ' + (p.unit || 'cm')) + (pt.note ? ' (' + esc(pt.note) + ')' : '')).join(' → ')}</div>` : ''}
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
  let all = 0; p.sections.forEach(s => Object.values(s.yarn || {}).forEach(v => { all += iNum(v); }));
  const rows = [
    p.size ? ['Size', esc(p.size)] : null,
    st || fb ? ['Dates', `${st ? 'Started ' + iFmt(st) : ''}${st && fb ? ' · ' : ''}${fb ? 'Finish by ' + iFmt(fb) : ''}`] : null,
    cd ? ['', cd] : null,
    p.yarns.length ? ['Yarn', p.yarns.map(y => esc(y.name || 'Yarn')).join(', ')] : null,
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
  iSet(p, path, e.target.value); save();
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
  else if (a === 'addyarn') p.yarns.push({ id: uid(), name: '', weight: '', skein: '', yds: '' });
  else if (a === 'rmyarn') { const y = p.yarns[i]; if (p.sections.some(s => iNum((s.yarn || {})[y.id])) && !confirm(`Remove “${y.name || 'this yarn'}” and the amounts recorded for it?`)) return; p.sections.forEach(s => { delete (s.yarn || {})[y.id]; }); p.yarns.splice(i, 1); }
  else if (a === 'addneedle') p.needles.push({ id: uid(), mm: '', type: 'Circular', len: '', note: '' });
  else if (a === 'rmneedle') { const n = p.needles[i]; p.sections.forEach(s => { if (s.needleId === n.id) s.needleId = ''; }); p.needles.splice(i, 1); }
  save(); infoRender(p);
});

// ---------- section parts ("6 rows, then knit until 12 cm"): where you are now ----------
function partEst(p, s, pt) {
  if (pt.type === 'rows') return Math.round(iNum(pt.val));
  const g = (p.gauges || []).find(x => x.id === s.gid) || (p.gauges || [])[0]; if (!g || !iNum(pt.val)) return 0;
  const a = p.gaugeBasis === 'pre' ? 'pre' : 'post', b = a === 'pre' ? 'post' : 'pre', r = iNum(g[a].r) || iNum(g[b].r);
  return r ? Math.round(iNum(pt.val) / (p.unit === 'in' ? 4 : 10) * r) : 0;
}
// rowNow = rows already done in this section (the same number the counter shows, minus one)
function partsPanel(p, s, rowNow) {
  const parts = s.parts || []; if (!parts.length) return '';
  let start = 0, curK = -1;
  const rows = parts.map((pt, k) => {
    const len = pt.actual != null ? pt.actual : partEst(p, s, pt), end = start + len, done = pt.actual != null || (len > 0 && rowNow >= end), isCur = !done && curK < 0; if (isCur) curK = k;
    const what = pt.type === 'rows' ? `${pt.val} rows` : `Knit until ${pt.val} ${p.unit || 'cm'}`, span = len ? `rows ${start + 1}–${end}${pt.type === 'length' && pt.actual == null ? ' (est.)' : ''}` : '';
    const btn = pt.type === 'length' && isCur ? `<button class="btn sm" data-act="part-done" data-sid="${s.id}" data-k="${k}" data-n="${Math.max(0, rowNow - start)}">Reached it</button>` : pt.actual != null && pt.type === 'length' ? `<button class="btn sm" data-act="part-undo" data-sid="${s.id}" data-k="${k}">Undo</button>` : '';
    const row = `<div class="pt ${done ? 'done' : isCur ? 'cur' : ''}"><i>${done ? '✓' : isCur ? '▶' : k + 1}</i><div><b>${what}</b>${pt.note ? ` · ${esc(pt.note)}` : ''}<span class="label">${span}</span></div>${btn}</div>`;
    start = end; return row;
  }).join('');
  return `<div class="parts">${rows}</div>`;
}
