// ---------- project setup wizard ----------
// Steps: Basics → Gauge → Sections → Details (size each section, by rows or by length) → Review.
// Everything but the section names is optional. Section sizes in "length" mode are turned into rows with that section's gauge.
const WZ_STEPS = ['Basics', 'Materials', 'Gauge', 'Sections', 'Details', 'Pattern', 'Review'];
const GTYPES = ['Stockinette', 'Ribbing', 'Colorwork', 'In pattern', 'Other'];
let WZ = null;

const newGauge = type => ({ id: uid(), name: type, type, pre: { s: '', r: '' }, post: { s: '', r: '' } });
const wRef = d => (d.unit === 'in' ? 4 : 10);
const wNum = v => parseFloat(v) || 0;
const wGauge = (d, s) => d.gauges.find(g => g.id === s.gid) || d.gauges[0];
// the gauge value that drives the maths: the chosen basis (post/pre-block), falling back to the other one
function wGval(d, g, k) { const a = d.basis === 'pre' ? 'pre' : 'post', b = a === 'pre' ? 'post' : 'pre'; return wNum(g[a][k]) || wNum(g[b][k]); }
function wCalcRows(d, s) { const g = wGauge(d, s), gr = g && wGval(d, g, 'r'), len = wNum(s.length); return gr && len ? Math.round(len / wRef(d) * gr) : 0; }
// a section can be a list of parts: "6 rows of ribbing, then knit until 12 cm"
function wPartRows(d, s, pt) { if (pt.type === 'rows') return Math.round(wNum(pt.val)); const g = wGauge(d, s), gr = g && wGval(d, g, 'r'); return gr && wNum(pt.val) ? Math.round(wNum(pt.val) / wRef(d) * gr) : 0; }
const wTarget = (d, s) => (s.mode === 'steps' ? (s.parts || []).reduce((a, pt) => a + wPartRows(d, s, pt), 0) : s.mode === 'length' ? wCalcRows(d, s) : Math.round(wNum(s.rows)));
const wAvgSts = s => (s.stsMode === 'change' && wNum(s.stsA) && wNum(s.stsB) ? Math.round((wNum(s.stsA) + wNum(s.stsB)) / 2) : Math.round(wNum(s.sts)));

let WZ_SEED = null;
const DRAFT_TPL = 'From your draft';
function wizInit(key) {
  const p = key === 'new' ? null : getProject(key);
  if (key !== 'new' && !p) { location.hash = '#/'; return; }
  const tpl = 'Top-down raglan';
  const d = p ? {
    name: p.name, type: p.type || 'sweater', status: projStatus(p), unit: p.unit || 'cm', est: p.estHours || '', basis: p.gaugeBasis || 'post', tpl: '',
    gauges: JSON.parse(JSON.stringify(p.gauges || [])), pg: { s: '', r: '', note: '', ...(p.patternGauge || {}) }, size: p.size || '', sizeIdx: p.sizeIdx != null ? p.sizeIdx + 1 : '', yarns: JSON.parse(JSON.stringify(p.yarns || [])), needles: JSON.parse(JSON.stringify(p.needles || [])), pats: (p.patterns || []).map(x => ({ id: x.id, name: x.name, type: x.type, pages: x.pages || 1, sp: JSON.parse(JSON.stringify(x.sp || {})) })), removed: [],
    sections: p.sections.map(s => ({
      done: '', note: s.note || '', kind: s.kind || '', work: s.work || '', estH: s.estH || '', needleMm: ((p.needles || []).find(n => n.id === s.needleId) || {}).mm || '', parts: JSON.parse(JSON.stringify(s.parts || [])),
      id: s.id, name: s.name, mode: s.mode || 'rows', rows: s.mode === 'length' ? (s.rows || '') : (s.target || ''), length: s.length || '', gid: s.gid || '',
      stsMode: s.stsMode || (s.stsA && s.stsB ? 'change' : 'same'), sts: s.sts || '', stsA: s.stsA || '', stsB: s.stsB || ''
    }))
  } : { name: '', type: 'sweater', status: 'planned', unit: 'cm', est: '', basis: 'post', tpl, gauges: [], pg: { s: '', r: '', note: '' }, size: '', sizeIdx: '', yarns: [], needles: [], pats: [], removed: [], sections: wTplSections(tpl) };
  if (key === 'new' && WZ_SEED) { Object.assign(d, WZ_SEED, { tpl: DRAFT_TPL }); d.seedSecs = JSON.parse(JSON.stringify(d.sections)); WZ_SEED = null; }
  if (!d.gauges.length) d.gauges.push(newGauge('Stockinette'));
  WZ = { key, step: 0, d };
}
const wBlank = name => ({ id: uid(), name, done: '', note: '', kind: '', work: '', estH: '', needleMm: '', parts: [], mode: 'rows', rows: '', length: '', gid: '', stsMode: 'same', sts: '', stsA: '', stsB: '' });
const wTplSections = k => parseSections(TEMPLATES[k] || TEMPLATES.Custom).map(s => wBlank(s.name));

// ---------- views ----------
const wf = (label, path, val, o = {}) => `<label class="field"><span>${label}</span><input data-wp="${path}" ${o.num ? 'type="number" inputmode="decimal" step="any" min="0"' : ''} value="${esc(val)}" placeholder="${esc(o.ph || '')}"></label>`;
const wSeg = (path, cur, opts) => `<div class="seg wz-seg">${opts.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" data-w="set" data-p="${path}" data-v="${v}">${l}</button>`).join('')}</div>`;

function wizBasics(d) {
  const T = PTYPES[d.type] || PTYPES.sweater;
  const tpl = [...(d.seedSecs ? [DRAFT_TPL] : []), ...T.tpls].map(k => `<option ${d.tpl === k ? 'selected' : ''}>${k}</option>`).join('');
  return `<p class="wz-sub">Let's name it and pick your units. Everything after this is optional — skip anything you don't know yet.</p>
    <div class="card"><label class="field"><span>What are you making?</span><select data-wsel="type">${Object.entries(PTYPES).map(([k, v]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
    ${wf('Name', 'name', d.name, { ph: T.ph })}
    ${WZ.key === 'new' ? `<label class="field"><span>Start from</span><select data-wsel="tpl">${tpl}</select></label>` : ''}
    <label class="field"><span>Status</span><select data-wp="status">${STATUSES.map(s => `<option value="${s[0]}" ${d.status === s[0] ? 'selected' : ''}>${s[1]}</option>`).join('')}</select></label>
    <div class="field"><span>Units</span>${wSeg('unit', d.unit, [['cm', 'Centimetres'], ['in', 'Inches']])}</div>
    ${wf('Your own time guess, in hours (for the share card)', 'est', d.est, { num: true })}</div>`;
}
function wizMaterials(d) {
  const types = typeof NEEDLE_TYPES !== 'undefined' ? NEEDLE_TYPES : ['Circular', 'DPN', 'Straight', 'Interchangeable'];
  const yarns = d.yarns.map((y, i) => `<div class="card wz-card"><div class="head-row"><input class="wz-title" data-wp="yarns.${i}.name" value="${esc(y.name)}" placeholder="Brand · colourway" aria-label="Yarn name"><button class="btn sm" data-w="rmyarn" data-i="${i}">Remove</button></div>
    ${wf('Weight / fibre (optional)', `yarns.${i}.weight`, y.weight, { ph: 'e.g. DK merino' })}
    <div class="two">${wf('Grams per skein', `yarns.${i}.skein`, y.skein, { num: true })}${wf('Metres per skein', `yarns.${i}.yds`, y.yds, { num: true })}</div></div>`).join('');
  const needles = d.needles.map((n, i) => `<div class="card wz-card"><div class="head-row"><b style="font-size:17px">${n.mm ? esc(n.mm) + ' mm' : 'Needles'}</b><button class="btn sm" data-w="rmneedle" data-i="${i}">Remove</button></div>
    <div class="two">${wf('Size (mm)', `needles.${i}.mm`, n.mm, { num: true })}<label class="field"><span>Type</span><select data-wp="needles.${i}.type">${types.map(t => `<option ${n.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="two">${wf('Length (cm)', `needles.${i}.len`, n.len, { num: true })}${wf('Note', `needles.${i}.note`, n.note, { ph: 'e.g. ribbing' })}</div></div>`).join('');
  return `<p class="wz-sub">What you're making it with. All optional — you can fill these in later from the project's Details.</p>
    <div class="card">${wf('Size you\'re making', 'size', d.size, { ph: 'e.g. M, or 40 in chest' })}
    ${wf('Position in the pattern\'s size list (1 = first, 2 = second…)', 'sizeIdx', d.sizeIdx, { num: true, ph: 'e.g. 3' })}
    <div class="wz-hint" style="margin-bottom:0">Used for repeat counts like “another 4 (4, 5, 5, 6) times” in the pattern viewer.</div></div>
    <div class="eyebrow">Yarn</div>${yarns}<button class="btn sm" data-w="addyarn" style="margin-bottom:14px">+ Add a yarn</button>
    <div class="eyebrow">Needles</div>${needles}<button class="btn sm" data-w="addneedle" style="margin-bottom:14px">+ Add needles</button>`;
}
function wizGauge(d) {
  const L = wRef(d), u = d.unit;
  const cards = d.gauges.map((g, i) => `<div class="card wz-card">
    <div class="head-row"><input class="wz-title" data-wp="gauges.${i}.name" value="${esc(g.name)}" aria-label="Gauge name">${d.gauges.length > 1 ? `<button class="btn sm" data-w="rmgauge" data-i="${i}">Remove</button>` : ''}</div>
    <label class="field"><span>Type</span><select data-wp="gauges.${i}.type">${GTYPES.map(t => `<option ${g.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="wz-g"><span></span><span class="label">Stitches / ${L} ${u}</span><span class="label">Rows / ${L} ${u}</span>
      <span class="label">Before blocking</span><input type="number" inputmode="decimal" step="any" min="0" data-wp="gauges.${i}.pre.s" value="${esc(g.pre.s)}"><input type="number" inputmode="decimal" step="any" min="0" data-wp="gauges.${i}.pre.r" value="${esc(g.pre.r)}">
      <span class="label">After blocking</span><input type="number" inputmode="decimal" step="any" min="0" data-wp="gauges.${i}.post.s" value="${esc(g.post.s)}"><input type="number" inputmode="decimal" step="any" min="0" data-wp="gauges.${i}.post.r" value="${esc(g.post.r)}"></div></div>`).join('');
  const pg = d.pg, cmp = infoCompare({ patternGauge: pg, gauges: d.gauges, gaugeBasis: d.basis, unit: d.unit });
  const patCard = `<div class="card wz-card"><h2>Pattern gauge</h2><div class="label" style="margin-bottom:10px">What the pattern asks for, over ${L} ${u}. Just for comparing with your swatch.</div>
    <div class="two">${wf(`Stitches / ${L} ${u}`, 'pg.s', pg.s, { num: true })}${wf(`Rows / ${L} ${u}`, 'pg.r', pg.r, { num: true })}</div>
    ${wf('Over (optional)', 'pg.note', pg.note, { ph: 'e.g. stockinette in the round, blocked' })}<div class="wz-hint" data-hint="pg" style="margin-bottom:0">${esc(cmp)}</div></div>`;
  return `<p class="wz-sub">Enter the pattern's gauge, then measure a swatch over ${L} ${u}. Add a gauge for each kind of fabric in the ${ptype({ type: d.type }).noun} — they can differ a lot.</p>
    <div class="field"><span>Which measurement should the estimates use?</span>${wSeg('basis', d.basis, [['post', 'After blocking'], ['pre', 'Before blocking']])}</div>
    ${patCard}<div class="eyebrow">Your gauge</div>${cards}<div class="eyebrow">Add another gauge</div><div class="wz-chips">${GTYPES.map(t => `<button class="btn sm" data-w="addgauge" data-v="${t}">+ ${t}</button>`).join('')}</div>`;
}
function wizSections(d) {
  const rows = d.sections.map((s, i) => `<div class="wz-row"><input data-wp="sections.${i}.name" value="${esc(s.name)}" aria-label="Section name">
    <button class="btn sm" data-w="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">▲</button><button class="btn sm" data-w="down" data-i="${i}" ${i < d.sections.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button>
    <button class="btn sm" data-w="rmsec" data-i="${i}" aria-label="Remove">✕</button></div>`).join('');
  return `<p class="wz-sub">The parts you want to time — in the order you'll knit them. You'll size each one next.</p>
    <div class="card">${rows || '<div class="label">No sections yet.</div>'}<button class="btn sm" style="margin-top:10px" data-w="addsec">+ Add a section</button></div>`;
}
function wParts(d, s, i) {
  const u = d.unit, list = (s.parts || []).map((pt, k) => `<div class="wz-part"><div class="head-row" style="margin-bottom:6px"><b>${k + 1}. ${pt.type === 'rows' ? 'Rows' : 'Knit until it measures'}</b><button class="btn sm" data-w="rmpart" data-i="${i}" data-k="${k}" aria-label="Remove part">✕</button></div>
    <div class="two">${wf(pt.type === 'rows' ? 'How many rows' : `Length (${u})`, `sections.${i}.parts.${k}.val`, pt.val, { num: true })}${wf('Note (optional)', `sections.${i}.parts.${k}.note`, pt.note, { ph: pt.type === 'rows' ? 'e.g. rows 1–6' : 'e.g. until 12 cm' })}</div></div>`).join('');
  return `${list || '<div class="label" style="margin-bottom:8px">Add the parts in the order you\'ll knit them.</div>'}<div class="wz-chips"><button class="btn sm" data-w="addpart" data-i="${i}" data-v="rows">+ Rows</button><button class="btn sm" data-w="addpart" data-i="${i}" data-v="length">+ Until length</button></div><div class="wz-hint" data-hint="p" data-i="${i}"></div>`;
}
function wizDetails(d) {
  const L = wRef(d), u = d.unit;
  const cards = d.sections.map((s, i) => {
    const g = wGauge(d, s);
    const gsel = d.gauges.length > 1 ? `<label class="field"><span>Gauge for this section</span><select data-wp="sections.${i}.gid" data-wr="1">${d.gauges.map(x => `<option value="${x.id}" ${g && g.id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '';
    const size = s.mode === 'steps' ? wParts(d, s, i) : s.mode === 'length'
      ? `${wf(`How long, in ${u}`, `sections.${i}.length`, s.length, { num: true })}<div class="wz-hint" data-hint="r" data-i="${i}"></div>`
      : wf('How many rows (optional)', `sections.${i}.rows`, s.rows, { num: true });
    const sts = s.stsMode === 'change'
      ? `<div class="two">${wf('Starts with (sts)', `sections.${i}.stsA`, s.stsA, { num: true })}${wf('Ends with (sts)', `sections.${i}.stsB`, s.stsB, { num: true })}</div><div class="wz-hint" data-hint="s" data-i="${i}"></div>`
      : wf('Stitches per row (optional)', `sections.${i}.sts`, s.sts, { num: true });
    return `<div class="card wz-card"><h2>${esc(s.name || 'Section')}</h2>${gsel}
      ${s.mode === 'steps' ? '' : ''}<label class="field"><span>Rows already finished (optional — for a project you've started)</span><input data-wp="sections.${i}.done" type="number" inputmode="numeric" min="0" value="${esc(s.done)}" placeholder="e.g. 24"></label>
      <label class="field"><span>Notes (optional)</span><textarea data-wp="sections.${i}.note" rows="3" placeholder="Reminders for this section">${esc(s.note)}</textarea></label>
      <label class="field"><span>Stitch type (optional — for the averages by type)</span><select data-wp="sections.${i}.kind"><option value="">Not set</option>${KINDS.map(k => `<option value="${k[0]}" ${s.kind === k[0] ? 'selected' : ''}>${k[1]}</option>`).join('')}</select></label>
      <label class="field"><span>Worked (optional)</span><select data-wp="sections.${i}.work"><option value="">Not set</option>${WORK.map(k => `<option value="${k[0]}" ${s.work === k[0] ? 'selected' : ''}>${k[1]}</option>`).join('')}</select></label>
      <label class="field"><span>Needles (mm, optional)</span><input data-wp="sections.${i}.needleMm" type="number" inputmode="decimal" step="any" min="0" list="wz-mm" value="${esc(s.needleMm)}" placeholder="e.g. 4.5"></label>
      <label class="field"><span>Time estimate (hours, optional — used for the pace estimate only when this section has no row count)</span><input data-wp="sections.${i}.estH" type="number" inputmode="decimal" step="any" min="0" value="${esc(s.estH)}" placeholder="e.g. 6"></label>
      <div class="field"><span>Measured by</span>${wSeg(`sections.${i}.mode`, s.mode, [['rows', 'Rows'], ['length', 'Length'], ['steps', 'Rows + length']])}</div>${size}
      <div class="field"><span>Stitch count</span>${wSeg(`sections.${i}.stsMode`, s.stsMode, [['same', 'Stays the same'], ['change', 'Inc. / dec.']])}</div>${sts}</div>`;
  }).join('');
  return `<datalist id="wz-mm">${[...new Set([...d.needles.map(n => n.mm), ...d.sections.map(s => s.needleMm)].filter(Boolean))].map(m => `<option value="${esc(m)}">`).join('')}</datalist><p class="wz-sub">Size each section by <b>rows</b>, by <b>length</b> and let the gauge work out the rows, or in <b>parts</b> (e.g. 6 rows, then knit until 12 ${d.unit}). For a section that grows or shrinks, like a yoke, give the stitches at the start and the end.</p>${cards || '<div class="card empty">Add a section first.</div>'}`;
}
function wizReview(d) {
  let rows = 0, sts = 0;
  const list = d.sections.map(s => {
    const t = wTarget(d, s), a = wAvgSts(s); rows += t; sts += t * a;
    const bits = [t ? `${fmtNum(t)} rows${s.mode === 'length' && wNum(s.length) ? ` (${s.length} ${d.unit})` : s.mode === 'steps' ? ' (in parts)' : ''}` : 'rows not set', wNum(s.needleMm) ? s.needleMm + ' mm' : '', a ? (s.stsMode === 'change' && wNum(s.stsA) && wNum(s.stsB) ? `${s.stsA} → ${s.stsB} sts` : `${a} sts`) : ''].filter(Boolean).join(' · ');
    return `<div class="wz-sum"><b>${esc(s.name)}</b><span class="label">${bits}</span></div>`;
  }).join('');
  const pace = allTimePace(), est = pace && sts ? fmtDur(sts * pace) : '';
  return `<p class="wz-sub">Here's what you've set up. You can change any of it later from the project page.</p>
    <div class="card"><div class="trip"><div><b>${d.sections.length}</b><span>Sections</span></div><div><b>${rows ? fmtNum(rows) : '–'}</b><span>Rows</span></div><div><b>${sts ? fmtNum(sts) : '–'}</b><span>Stitches</span></div></div></div>
    <div class="card">${list || '<div class="label">No sections.</div>'}</div>
    ${wpReview(d)}
    ${est ? `<div class="card"><div class="label">At your usual pace across projects, that's about</div><div class="wz-big">${est}</div></div>` : '<div class="label" style="margin:0 4px 12px">Once you\'ve logged some rows, the estimate fills in here from your own pace.</div>'}
    ${WZ.key !== 'new' ? `<button class="btn danger sm" style="width:100%" data-act="delete-project" data-id="${WZ.key}">Delete project</button>` : ''}`;
}
function wizHtml() {
  const d = WZ.d, i = WZ.step, last = i === WZ_STEPS.length - 1;
  const body = [wizBasics, wizMaterials, wizGauge, wizSections, wizDetails, wizPattern, wizReview][i](d);
  return `<div class="wz-top"><a class="back" href="#/${WZ.key === 'new' ? '' : 'p/' + WZ.key}" data-w="cancel">‹ Cancel</a>
    <div class="wz-dots" role="list">${WZ_STEPS.map((n, k) => `<button class="${k === i ? 'on' : k < i ? 'done' : ''}" data-w="goto" data-i="${k}" aria-label="${n}"></button>`).join('')}</div></div>
    <div class="eyebrow" style="margin:6px 4px 0">Step ${i + 1} of ${WZ_STEPS.length}</div>
    <header class="hd" style="margin:0 0 6px"><h1>${WZ_STEPS[i]}</h1></header>${body}
`;
}
// the bottom bar while setting up: Cancel / Back / Next (or Create) instead of the app tabs
function wizBar() {
  const nav = $('.tabs'); if (!nav || !WZ) return;
  const i = WZ.step, last = i === WZ_STEPS.length - 1;
  nav.dataset.mode = 'setup'; nav.className = 'tabs pj wz';
  nav.innerHTML = `<a href="#/${WZ.key === 'new' ? '' : 'p/' + WZ.key}" class="cancel-tab" data-w="cancel">Cancel</a>
    <button data-w="back" ${i ? '' : 'disabled'}>Back</button>
    <button class="go" data-w="${last ? 'save' : 'next'}">${last ? (WZ.key === 'new' ? 'Create project' : 'Save changes') : 'Next'}</button>`;
}
function wizView(key) { if (!WZ || WZ.key !== key) wizInit(key); if (!WZ) return; $('#app').innerHTML = wizHtml(); wizBar(); wizHints(); if (typeof wizThumbs === 'function') wizThumbs(); }
function wizRender(keepScroll = true) { const y = window.scrollY; $('#app').innerHTML = wizHtml(); wizBar(); wizHints(); if (typeof wizThumbs === 'function') wizThumbs(); window.scrollTo(0, keepScroll ? y : 0); centerSegs(); }

// live "≈ N rows" and "averages N sts" hints on the Details step
function wizHints() {
  if (!WZ) return; const d = WZ.d;
  document.querySelectorAll('[data-hint]').forEach(el => {
    const s = d.sections[+el.dataset.i]; if (!s && el.dataset.hint !== 'pg') return;
    if (el.dataset.hint === 'pg') { el.textContent = infoCompare({ patternGauge: d.pg, gauges: d.gauges, gaugeBasis: d.basis, unit: d.unit }); return; }
    const s0 = d.sections[+el.dataset.i];
    if (el.dataset.hint === 'p') { const n = s0 ? wTarget(d, s0) : 0, miss = s0 && (s0.parts || []).some(pt => pt.type === 'length' && wNum(pt.val) && !wPartRows(d, s0, pt)); el.textContent = miss ? 'Add a row gauge for this section to turn the lengths into rows.' : n ? `≈ ${fmtNum(n)} rows in total.` : ''; return; }
    if (el.dataset.hint === 'r') {
      const g = wGauge(d, s), gr = g && wGval(d, g, 'r'), n = wCalcRows(d, s);
      el.textContent = n ? `≈ ${fmtNum(n)} rows  (${s.length} ${d.unit} at ${gr} rows per ${wRef(d)} ${d.unit}, ${g.name})` : gr ? '' : `Add a row gauge for “${g ? g.name : 'a gauge'}” to turn this length into rows.`;
    } else { const a = wAvgSts(s); el.textContent = a && s.stsMode === 'change' ? `The estimate uses the average: ${a} sts per row.` : ''; }
  });
}

// ---------- actions ----------
function wSet(path, val) { const k = path.split('.'); let o = WZ.d; for (let i = 0; i < k.length - 1; i++) o = o[k[i]]; o[k[k.length - 1]] = val; }
function wizSave() {
  const d = WZ.d, isNew = WZ.key === 'new';
  const p = isNew ? { id: uid(), created: Date.now(), logs: [], sections: [] } : getProject(WZ.key);
  p.type = d.type || 'sweater'; p.name = d.name.trim() || 'Untitled ' + ptype(p).noun; p.status = d.status; p.unit = d.unit; p.estHours = wNum(d.est); p.gaugeBasis = d.basis;
  p.gauges = d.gauges.map(g => ({ id: g.id, name: g.name.trim() || g.type, type: g.type, pre: { s: wNum(g.pre.s), r: wNum(g.pre.r) }, post: { s: wNum(g.post.s), r: wNum(g.post.r) } }));
  p.size = d.size.trim(); p.sizeIdx = wNum(d.sizeIdx) ? Math.max(0, Math.round(wNum(d.sizeIdx)) - 1) : undefined; if (p.sizeIdx === undefined) delete p.sizeIdx;
  p.yarns = d.yarns.filter(y => (y.name || '').trim() || wNum(y.skein) || wNum(y.yds)).map(y => ({ ...y, name: (y.name || '').trim() }));
  p.needles = d.needles.filter(n => wNum(n.mm)).map(n => ({ ...n }));
  p.patternGauge = { s: wNum(d.pg.s) || '', r: wNum(d.pg.r) || '', note: d.pg.note || '' };
  const oldSecs = p.sections;
  const needleFor = mm => { const m = wNum(mm); if (!m) return ''; let n = p.needles.find(x => wNum(x.mm) === m); if (!n) { n = { id: uid(), mm: String(m), type: 'Circular', len: '', note: '' }; p.needles.push(n); } return n.id; };
  p.sections = d.sections.filter(s => s.name.trim()).map(s => ({
    ...(oldSecs.find(o => o.id === s.id) || {}), // keep what the Details page stored (yarn used, needles)
    id: s.id, name: s.name.trim(), target: wTarget(d, s), sts: wAvgSts(s), mode: s.mode, rows: Math.round(wNum(s.rows)), length: wNum(s.length), gid: wGauge(d, s) ? wGauge(d, s).id : '',
    stsMode: s.stsMode, stsA: wNum(s.stsA), stsB: wNum(s.stsB), needleId: needleFor(s.needleMm), estH: wNum(s.estH) || 0, note: (s.note || '').trim(), kind: s.kind || '', work: s.work || '',
    parts: s.mode === 'steps' ? (s.parts || []).map(pt => ({ type: pt.type, val: wNum(pt.val), note: pt.note || '' })) : []
  }));
  const yids = new Set(p.yarns.map(y => y.id)), nids = new Set(p.needles.map(n => n.id));
  p.sections.forEach(sc => { Object.keys(sc.yarn || {}).forEach(k => { if (!yids.has(k)) delete sc.yarn[k]; }); if (sc.needleId && !nids.has(sc.needleId)) sc.needleId = ''; });
  d.sections.forEach(s => { if (s.done !== '' && s.done != null && p.sections.some(x => x.id === s.id)) { if (!p.logs) p.logs = []; setRowsDone(p, s.id, wNum(s.done)); } });
  wpSave(d, p);
  if (isNew) S.projects.push(p);
  save(); WZ = null; location.hash = '#/p/' + p.id;
}
document.addEventListener('input', e => {
  const path = e.target.dataset.wp; if (!path || !WZ) return;
  wSet(path, e.target.value); if (e.target.dataset.wr) return;
  if (/^sections\./.test(path) || path === 'basis' || /^gauges\./.test(path) || /^pg\./.test(path)) wizHints();
});
document.addEventListener('change', e => {
  if (!WZ) return;
  if (e.target.dataset.wsel === 'type') {
    const d = WZ.d; d.type = e.target.value;
    if (WZ.key === 'new' && d.tpl !== DRAFT_TPL) { d.tpl = PTYPES[d.type].tpls[0]; d.sections = wTplSections(d.tpl); }
    return wizRender();
  }
  if (e.target.dataset.wsel === 'tpl') {
    const v = e.target.value, d = WZ.d;
    if (v === DRAFT_TPL) { d.sections = JSON.parse(JSON.stringify(d.seedSecs)); d.tpl = v; return; }
    if (d.tpl === DRAFT_TPL && !confirm('Replace the sections from your draft with this template? You can switch back to "From your draft" afterwards.')) { e.target.value = d.tpl; return; }
    d.tpl = v; d.sections = wTplSections(v); return;
  }
  if (e.target.dataset.wr) { wSet(e.target.dataset.wp, e.target.value); wizRender(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-w]'); if (!t || !WZ) return; const d = WZ.d, i = +t.dataset.i, a = t.dataset.w;
  if (a === 'cancel') { wpClean(); WZ = null; return; }
  e.preventDefault();
  if (a === 'set') {
    wSet(t.dataset.p, t.dataset.v);
    const m = t.dataset.p.match(/^sections\.(\d+)\.mode$/);
    if (m && t.dataset.v === 'steps') { const s = d.sections[+m[1]]; if (!(s.parts || []).length) s.parts = [{ type: 'rows', val: wNum(s.rows) || '', note: '' }]; }
    if (m && t.dataset.v === 'rows') { const s = d.sections[+m[1]], n = wCalcRows(d, s); if (n && !wNum(s.rows)) s.rows = n; } // keep the calculated number as a starting point
    return wizRender();
  }
  if (a === 'next') { WZ.step = Math.min(WZ.step + 1, WZ_STEPS.length - 1); return wizRender(false); }
  if (a === 'back') { WZ.step = Math.max(WZ.step - 1, 0); return wizRender(false); }
  if (a === 'goto') { WZ.step = i; return wizRender(false); }
  if (a === 'addyarn') { d.yarns.push({ id: uid(), name: '', weight: '', skein: '', yds: '' }); return wizRender(); }
  if (a === 'rmyarn') { d.yarns.splice(i, 1); return wizRender(); }
  if (a === 'addneedle') { d.needles.push({ id: uid(), mm: '', type: 'Circular', len: '', note: '' }); return wizRender(); }
  if (a === 'rmneedle') { d.needles.splice(i, 1); return wizRender(); }
  if (a === 'addgauge') { d.gauges.push(newGauge(t.dataset.v)); return wizRender(); }
  if (a === 'rmgauge') { const g = d.gauges[i]; d.gauges.splice(i, 1); d.sections.forEach(s => { if (s.gid === g.id) s.gid = ''; }); return wizRender(); }
  if (a === 'addsec') { d.sections.push(wBlank('')); wizRender(); const ins = document.querySelectorAll('.wz-row input'); if (ins.length) ins[ins.length - 1].focus(); return; }
  if (a === 'rmsec') {
    const s = d.sections[i], p = WZ.key !== 'new' && getProject(WZ.key), n = p ? p.logs.filter(l => l.sid === s.id).length : 0;
    if (n && !confirm(`“${s.name}” has ${n} logged entr${n === 1 ? 'y' : 'ies'}. Removing it hides them from your stats. Remove anyway?`)) return;
    d.sections.splice(i, 1); return wizRender();
  }
  if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; if (j < 0 || j >= d.sections.length) return; [d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]]; return wizRender(); }
  if (a === 'addpart') { const s = d.sections[i]; (s.parts = s.parts || []).push({ type: t.dataset.v, val: '', note: '' }); return wizRender(); }
  if (a === 'rmpart') { d.sections[i].parts.splice(+t.dataset.k, 1); return wizRender(); }
  if (a === 'save') return wizSave();
});
