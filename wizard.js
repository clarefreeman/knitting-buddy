// ---------- project setup wizard ----------
// Steps: Basics → Gauge → Sections → Details (size each section, by rows or by length) → Review.
// Everything but the section names is optional. Section sizes in "length" mode are turned into rows with that section's gauge.
// the Colours and Charts steps only appear when the matching feature is switched on in Basics
const WZ_ALL = [['Basics', d => wizBasics(d)], ['Materials', d => wizMaterials(d)], ['Colours', d => wizColours(d), d => d.features.colorwork], ['Gauge', d => wizGauge(d)], ['Sections', d => wizSections(d)],
  ['Details', d => wizDetails(d)], ['Pattern', d => wizPattern(d)], ['Charts', d => wizCharts(d), d => d.features.charts], ['Review', d => wizReview(d)]];
const wzSteps = d => WZ_ALL.filter(s => !s[2] || s[2](d));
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
function wPartRows(d, s, pt) { if (pt.type !== 'length') return partCount(s, pt, x => wPartRows(d, s, x)); const g = wGauge(d, s), gr = g && wGval(d, g, 'r'); if (!gr || !wNum(pt.val)) return 0; const tot = Math.round(wNum(pt.val) / wRef(d) * gr); if (pt.from !== 'start') return tot; const k = (s.parts || []).indexOf(pt); return Math.max(0, tot - (s.parts || []).slice(0, Math.max(0, k)).reduce((a, x) => a + wPartRows(d, s, x), 0)); }
const wTarget = (d, s) => (s.mode === 'steps' ? (s.parts || []).reduce((a, pt) => a + wPartRows(d, s, pt), 0) : s.mode === 'length' ? wCalcRows(d, s) : Math.round(wNum(s.rows)));
// the section's stitch shape from its steps: it starts at "Starts with" and each step that has a count after it moves the count there
// (a step left blank keeps the count). See profCum in core.js.
function wProf(d, s) {
  if (s.mode !== 'steps' || s.stsMode !== 'change') return null;
  const parts = s.parts || [], any = parts.some(pt => wNum(pt.end) > 0 || wNum(pt.begin) > 0), a0 = wNum(s.stsA) || (parts.find(pt => wNum(pt.begin) > 0) || {}).begin; if (!a0 || !any) return null;
  let cur = wNum(a0); const prof = [];
  parts.forEach(pt => { const b = wNum(pt.begin) > 0 ? wNum(pt.begin) : cur, n = wPartRows(d, s, pt), e = wNum(pt.end) > 0 ? wNum(pt.end) : b; if (n > 0) prof.push([n, b, e, pt.type === 'every' ? partTimes(pt) : n]); cur = e; });
  return prof.length ? prof : null;
}
// stitches in the whole section, and its average per row (what the estimates use)
const wStsTotal = (d, s) => { const pr = wProf(d, s), t = wTarget(d, s); return pr ? profCum(pr, t) : t * wAvgSts(s); };
const wAvgSts = (s, d) => { const pr = d && wProf(d, s), t = pr && wTarget(d, s); return pr && t ? Math.round(profCum(pr, t) / t * 100) / 100 : s.stsMode === 'change' && wNum(s.stsA) && wNum(s.stsB) ? Math.round((wNum(s.stsA) + wNum(s.stsB)) / 2) : Math.round(wNum(s.sts)); };

let WZ_SEED = null;
const DRAFT_TPL = 'From your draft';
function wizInit(key) {
  const p = key === 'new' ? null : getProject(key);
  if (key !== 'new' && !p) { location.hash = '#/'; return; }
  const tpl = 'Top-down raglan';
  const d = p ? {
    name: p.name, type: p.type || 'sweater', status: projStatus(p), unit: p.unit || 'cm', est: p.estHours || '', basis: p.gaugeBasis || 'post', tpl: '',
    gauges: JSON.parse(JSON.stringify(p.gauges || [])), pg: { s: '', r: '', note: '', ...(p.patternGauge || {}) }, size: p.size || '', sizeIdx: p.sizeIdx != null ? p.sizeIdx + 1 : '', yarns: JSON.parse(JSON.stringify(p.yarns || [])), needles: JSON.parse(JSON.stringify(p.needles || [])), pats: (p.patterns || []).map(x => ({ id: x.id, name: x.name, type: x.type, pages: x.pages || 1, sp: JSON.parse(JSON.stringify(x.sp || {})), pg: JSON.parse(JSON.stringify(x.pg || {})) })), removed: [],
    sections: p.sections.map(s => ({
      done: '', note: s.note || '', kind: s.kind || '', work: s.work || '', firstSide: s.firstSide || '', bo: s.bo ? '1' : '', bt: s.bt || '', co: s.co ? '1' : '', ct: s.ct || '', estH: s.estH || '', needleMm: ((p.needles || []).find(n => n.id === s.needleId) || {}).mm || '', parts: JSON.parse(JSON.stringify(s.parts || [])),
      id: s.id, name: s.name, mode: s.mode || 'rows', rows: s.mode === 'length' ? (s.rows || '') : (s.target || ''), length: s.length || '', gid: s.gid || '',
      stsMode: s.stsMode || (s.stsA && s.stsB ? 'change' : 'same'), sts: s.sts || '', stsA: s.stsA || '', stsB: s.stsB || ''
    }))
  } : { name: '', type: 'sweater', status: 'planned', unit: 'cm', est: '', basis: 'post', tpl, gauges: [], pg: { s: '', r: '', note: '' }, size: '', sizeIdx: '', yarns: [], needles: [], pats: [], removed: [], sections: wTplSections(tpl) };
  if (key === 'new' && WZ_SEED) { Object.assign(d, WZ_SEED, { tpl: DRAFT_TPL }); d.seedSecs = JSON.parse(JSON.stringify(d.sections)); WZ_SEED = null; }
  if (!d.gauges.length) d.gauges.push(newGauge('Stockinette'));
  d.yarns.forEach(yarnSplit);
  d.features = p ? (p.features ? { ...p.features } : { colorwork: (p.yarns || []).some(y => y.color), charts: (p.charts || []).length > 0 }) : (d.features || { colorwork: false, charts: false });
  d.newCharts = [];
  WZ = { key, step: 0, d };
}
const wBlank = name => ({ id: uid(), name, done: '', note: '', kind: '', work: '', estH: '', needleMm: '', parts: [], mode: 'rows', rows: '', length: '', gid: '', stsMode: 'same', sts: '', stsA: '', stsB: '' });
const wTplSections = k => parseSections(TEMPLATES[k] || TEMPLATES.Custom).map(s => wBlank(s.name));

// ---------- views ----------
const wf = (label, path, val, o = {}) => `<label class="field"><span>${label}</span><input data-wp="${path}" ${o.wr ? 'data-wr="1" ' : ''}${o.num ? 'type="number" inputmode="decimal" step="any" min="0"' : ''} value="${esc(val)}" placeholder="${esc(o.ph || '')}"></label>`;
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
    <div class="field"><span>Features — switch on what this project needs</span>
      <div class="wz-feats"><button class="btn ${d.features.colorwork ? 'dark' : ''}" data-w="feat" data-v="colorwork" aria-pressed="${d.features.colorwork}">Colorwork</button><button class="btn ${d.features.charts ? 'dark' : ''}" data-w="feat" data-v="charts" aria-pressed="${d.features.charts}">Charts</button></div>
      <div class="wz-hint" style="margin:8px 0 0">${d.features.colorwork ? 'Colorwork adds a step to pick the yarn colours, so your charts start with them. ' : ''}${d.features.charts ? 'Charts adds a step to set up stitch or colour charts.' : ''}${d.features.colorwork || d.features.charts ? '' : 'Colorwork adds a colours step; Charts adds a chart step. You can switch them on later.'}</div></div>
    ${wf('Your own time guess, in hours (for the share card)', 'est', d.est, { num: true })}</div>`;
}
function wizMaterials(d) {
  const types = typeof NEEDLE_TYPES !== 'undefined' ? NEEDLE_TYPES : ['Circular', 'DPN', 'Straight', 'Interchangeable'];
  const yarns = d.yarns.map((y, i) => `<div class="card wz-card"><div class="head-row"><input class="wz-title" data-wp="yarns.${i}.name" value="${esc(y.name)}" placeholder="Brand · colourway" aria-label="Yarn name"><button class="btn sm" data-w="rmyarn" data-i="${i}">Remove</button></div>
    ${yarnExtraHTML(d.yarns, i, 'data-wp', 'data-w')}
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
function wizColours(d) {
  // yarns held together are one colour in a chart, so they share a card and one split thumbnail
  const pal = chPalette(d), seen = new Set(), groups = [];
  d.yarns.forEach((y, i) => {
    if (seen.has(y.id)) return; const g = [], q = [i];
    while (q.length) { const k = q.shift(), m = d.yarns[k]; if (seen.has(m.id)) continue; seen.add(m.id); g.push(k); (m.held || []).forEach(id => { const j = d.yarns.findIndex(x => x.id === id); if (j >= 0) q.push(j); }); }
    groups.push(g);
  });
  const row = (y, i, solo) => `<div class="wz-mem"><div class="head-row"><input class="wz-title" data-wp="yarns.${i}.name" value="${esc(y.name)}" placeholder="Brand · colourway" aria-label="Yarn name"><button class="btn sm" data-w="rmyarn" data-i="${i}">Remove</button></div>
      <div class="wz-col"><input type="color" data-wp="yarns.${i}.color" value="${esc(y.color || '#cccccc')}" aria-label="Colour of ${esc(y.name || 'this yarn')}"><span class="label">${y.color ? (solo ? '' : 'Colour of this strand') : 'Pick this yarn\'s colour — or tap one below'}</span></div>
      <div class="wz-pre">${DEFAULT_COLORS.map(c => `<button class="wz-dot" style="background:${c}" data-w="yarncolor" data-i="${i}" data-v="${c}" aria-label="Use ${c}"></button>`).join('')}</div></div>`;
  const cards = groups.map(g => {
    const ys = g.map(i => d.yarns[i]), lead = ys.find(y => pal.includes(y)), k = lead ? pal.indexOf(lead) : -1, cols = ys.map(y => y.color).filter(Boolean);
    const title = ys.map(y => (y.name || '').trim() || 'Yarn').join(' + '), held = ys.length > 1;
    return `<div class="card wz-card"><div class="wz-gh">${splitSwatch(cols, 'big')}<div><b>${esc(title)}</b><div class="label">${k >= 0 ? `Colour ${LETTERS[k]} in your charts${held ? ' · held together' : ''}` : 'No colour yet'}</div></div></div>
      ${g.map(i => row(d.yarns[i], i, !held)).join('')}</div>`;
  }).join('');
  return `<p class="wz-sub">The yarns you'll knit with, and what colour each one is. These are the same yarns as on the Materials step: a chart starts with them as colours A, B, C… and keeps its colours in step with the yarn. Yarns held together share one thumbnail.</p>
    ${cards || '<div class="label" style="margin:0 4px 12px">No yarns yet — add the colours you\'ll use.</div>'}
    <button class="btn sm" data-w="addyarn" style="margin-bottom:14px">+ Add a colour</button>
    <div class="wz-hint">Only yarns with a colour set appear in charts (up to 8). The order here is the order of the letters.</div>`;
}
function wizCharts(d) {
  const p = WZ.key !== 'new' && getProject(WZ.key), have = p ? (p.charts || []) : [], pal = d.features.colorwork ? chPalette(d) : [];
  const old = have.length ? `<div class="eyebrow">Already in this project</div><div class="card">${have.map(c => `<div class="wz-sum"><b>${esc(c.name)}</b><span class="label">${c.w} × ${c.h} · ${c.round ? 'in the round' : 'flat'}</span></div>`).join('')}</div>` : '';
  const cards = d.newCharts.map((c, i) => {
    if (!c.from) c.from = d.pats.length ? 'page' : 'blank';
    if (c.from === 'page' && !d.pats.some(x => x.id === c.pat)) { c.pat = d.pats.length ? d.pats[0].id : ''; c.page = c.page || 1; }
    const pat = c.from === 'page' && d.pats.find(x => x.id === c.pat);
    const src = d.pats.length ? `<div class="field"><span>Start from</span>${wSeg(`newCharts.${i}.from`, c.from, [['page', 'A pattern page'], ['blank', 'A blank chart']])}</div>` : '';
    const where = pat ? `${d.pats.length > 1 ? `<label class="field"><span>Pattern</span><select data-wp="newCharts.${i}.pat" data-wr="1">${d.pats.map(x => `<option value="${x.id}" ${x.id === c.pat ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
      <div class="wz-pgrow"><label class="field"><span>Which page has the chart?</span><input type="number" min="1" max="${pat.pages || 1}" data-wp="newCharts.${i}.page" data-wr="1" value="${esc(c.page || 1)}"></label>
      <div class="wp-cell" style="width:90px"><div class="wp-th"><img alt="" data-th="${pat.id}:${clampInt(c.page, 1, pat.pages || 1)}"></div></div></div>
      <div class="wz-hint">I'll find the grid on that page and read every square as dark or light, so the chart is ready to follow. Squares I'm unsure of can be checked afterwards (Follow, then Check). Size, and which squares are which colour, come from the page.</div>` : `<div class="two">${wf('Stitches wide', `newCharts.${i}.w`, c.w, { num: true })}${wf('Rows tall', `newCharts.${i}.h`, c.h, { num: true })}</div>`;
    return `<div class="card wz-card"><div class="head-row"><input class="wz-title" data-wp="newCharts.${i}.name" value="${esc(c.name)}" placeholder="e.g. Yoke colorwork" aria-label="Chart name"><button class="btn sm" data-w="rmchart" data-i="${i}">Remove</button></div>
    ${src}${where}
    <div class="field"><span>Worked</span>${wSeg(`newCharts.${i}.round`, c.round, [['1', 'In the round'], ['0', 'Flat']])}</div>
    ${pal.length ? `<div class="label">Starts with your colours: ${pal.map((y, k) => `${splitSwatch(yarnGroupColors(d, y))} ${LETTERS[k]}${yarnLabel(d, y) ? ' ' + esc(yarnLabel(d, y)) : ''}`).join(' &nbsp; ')}</div>` : ''}</div>`;
  }).join('');
  return `<p class="wz-sub">Set up the charts you'll follow. Each starts blank at the size you give, with your yarn colours ready to paint. Draw it in the chart editor afterwards.</p>
    ${old}${d.newCharts.length ? '<div class="eyebrow">New</div>' : ''}${cards}
    <button class="btn sm" data-w="addchart" style="margin-bottom:14px">+ Add a chart</button>
    <div class="wz-hint">To make a chart from a PDF page, attach the pattern on the Pattern step first, then choose “A pattern page” here.</div>`;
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
// a step's per-row instructions as saved: one entry per row of the block ("every Nth row" steps are entered as "other rows" + "the shaping row")
function wRn(pt) {
  const n = Math.round(wNum(pt.val)); if (!['short', 'rows', 'every'].includes(pt.type) || n < 1) return null;
  const rn = pt.type === 'every' && pt.rnShape !== undefined ? Array.from({ length: n }, (_, j) => ((j === n - 1 ? pt.rnShape : pt.rnOther) || '').trim()) : Array.from({ length: n }, (_, j) => ((pt.rn || [])[j] || '').trim());
  return rn.some(Boolean) ? rn : null;
}
function wParts(d, s, i) {
  const u = d.unit, T = { rows: partTimes, every: partTimes }, title = pt => pt.type === 'short' ? 'Short rows' : pt.type === 'every' ? 'Every few rows' : pt.type === 'again' ? 'Repeat the step before' : pt.type === 'rows' ? (partTimes(pt) > 1 ? 'Rows, repeated' : 'Rows') : 'Knit until it measures';
  const list = (s.parts || []).map((pt, k) => {
    const fields = pt.type === 'every' ? `${wf('Every … rows', `sections.${i}.parts.${k}.val`, pt.val, { num: true, wr: true })}${wf('How many times', `sections.${i}.parts.${k}.times`, pt.times || '', { num: true })}`
      : pt.type === 'again' ? wf('Repeat it this many more times', `sections.${i}.parts.${k}.times`, pt.times || 1, { num: true })
      : pt.type === 'short' ? `${wf('Short rows per pass', `sections.${i}.parts.${k}.val`, pt.val, { num: true, wr: true })}${wf('Passes in total', `sections.${i}.parts.${k}.times`, pt.times || 1, { num: true })}`
      : pt.type === 'rows' ? `${wf('Rows in the block', `sections.${i}.parts.${k}.val`, pt.val, { num: true, wr: true })}${wf('Times worked in total', `sections.${i}.parts.${k}.times`, pt.times || 1, { num: true })}`
      : wf(`Length (${u})`, `sections.${i}.parts.${k}.val`, pt.val, { num: true }) + `<div class="field" style="grid-column:1/-1"><span>Measured</span>${wSeg(`sections.${i}.parts.${k}.from`, pt.from || '', [['', 'Added to the rows before'], ['start', 'From the start of the section']])}</div>`;
    const ph = pt.type === 'short' ? 'e.g. GSR, knit until 6 sts past the previous turn' : pt.type === 'every' ? 'e.g. increase 1 st each end, or cable on this row' : pt.type === 'again' ? 'e.g. rows 1–4 again' : pt.type === 'rows' ? 'e.g. rows 1–6' : 'e.g. until 12 cm';
    // instructions for each row of the block (short rows, a repeated block, or the rows between shaping rows)
    const nb = ['short', 'rows', 'every'].includes(pt.type) ? Math.round(wNum(pt.val)) : 0;
    if (pt.type === 'every' && pt.rnShape === undefined) { const r = pt.rn || []; pt.rnOther = nb > 1 ? r[0] || '' : ''; pt.rnShape = r[nb - 1] || ''; }
    const ta = (path, v, ph) => `<textarea rows="2" data-wp="${path}" placeholder="${ph}">${esc(v || '')}</textarea>`;
    const rnEvery = pt.type === 'every' && nb >= 1 ? `<div class="field wz-rn"><span>Instructions (optional)</span>${nb > 1 ? `<label class="rnrow"><b>${nb === 2 ? 'Row 1' : 'Rows 1–' + (nb - 1)}</b>${ta(`sections.${i}.parts.${k}.rnOther`, pt.rnOther, 'e.g. Knit to end')}</label>` : ''}<label class="rnrow"><b>${nb > 1 ? 'Row ' + nb + ' (every ' + ordinal(nb) + ' row)' : 'Every row'}</b>${ta(`sections.${i}.parts.${k}.rnShape`, pt.rnShape, 'e.g. Increase 1 st each end, or cross the cable')}</label></div>` : '';
    const rnList = pt.type === 'every' ? rnEvery : nb >= 1 && nb <= 24 ? (pt.rn = pt.rn || [], `<div class="field wz-rn"><span>${nb === 1 ? 'Instructions for the row' : 'Instructions for each row of the ' + (pt.type === 'short' ? 'pass' : 'block')} (optional)</span>${Array.from({ length: nb }, (_, j) => { const sd = s.work === 'flat' && pt.side ? (j % 2 ? (pt.side === 'RS' ? 'WS' : 'RS') : pt.side) : ''; return `<label class="rnrow"><b>${nb === 1 ? 'Row' : 'Row ' + (j + 1)}${sd ? ' · ' + sd : ''}</b><textarea rows="2" data-wp="sections.${i}.parts.${k}.rn.${j}" placeholder="${j === 0 ? 'e.g. K1, K2tog, knit to 3 sts rem, SSK, sl1 wyf' : ''}">${esc(pt.rn[j] || '')}</textarea></label>`; }).join('')}</div>`) : '';
    const stEnd = s.stsMode === 'change' ? `<div class="two">${wf('Starts with (sts)', `sections.${i}.parts.${k}.begin`, pt.begin || '', { num: true, ph: 'Where the last step ended' })}${wf('Ends with (sts)', `sections.${i}.parts.${k}.end`, pt.end || '', { num: true, ph: 'Same as it starts' })}</div>` : '';
    const side = s.work === 'flat' ? `<div class="field"><span>First row of this step is</span>${wSeg(`sections.${i}.parts.${k}.side`, pt.side || '', [['', 'Carry on'], ['RS', 'Right side'], ['WS', 'Wrong side']])}</div>` : '';
    return `<div class="wz-part"><div class="head-row" style="margin-bottom:6px"><b>${k + 1}. ${title(pt)}</b><span class="ptico-row"><button class="btn sm ptico" data-w="dupart" data-i="${i}" data-k="${k}" aria-label="Duplicate step" title="Duplicate step"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 017.5 4H15"/></svg></button><button class="btn sm ptico" data-w="rmpart" data-i="${i}" data-k="${k}" aria-label="Remove part" title="Remove step">✕</button></span></div>
    <div class="two" ${pt.type === 'again' ? 'style="grid-template-columns:1fr"' : ''}>${fields}</div>${pt.type === 'short' ? '<div class="wz-hint" style="margin:-4px 0 8px">For example, 2 short rows per pass = one WS row and one RS row.</div>' : ''}<div class="two" style="grid-template-columns:1fr">${wf('Note (optional)', `sections.${i}.parts.${k}.note`, pt.note, { ph })}</div>${rnList}${stEnd}${side}</div>`;
  }).join('');
  return `${list || '<div class="label" style="margin-bottom:8px">Add the parts in the order you\'ll knit them.</div>'}<div class="wz-chips"><button class="btn sm" data-w="addpart" data-i="${i}" data-v="rows">+ Rows</button><button class="btn sm" data-w="addpart" data-i="${i}" data-v="repeat">+ Rows, repeated</button><button class="btn sm" data-w="addpart" data-i="${i}" data-v="short">+ Short rows</button><button class="btn sm" data-w="addpart" data-i="${i}" data-v="every">+ Every Nth row</button>${(s.parts || []).length ? `<button class="btn sm" data-w="addpart" data-i="${i}" data-v="again">+ Repeat previous</button>` : ''}<button class="btn sm" data-w="addpart" data-i="${i}" data-v="length">+ Until length</button></div>${(() => { const src = d.sections.map((x, j) => [x, j]).filter(([x, j]) => j !== i && x.mode === 'steps' && (x.parts || []).length); return src.length ? `<label class="field" style="margin-top:10px"><span>Copy steps from another section</span><select data-wcopy="${i}"><option value="">Choose a section…</option>${src.map(([x, j]) => `<option value="${j}">${esc(x.name || 'Section')} (${plural(x.parts.length, 'step')})</option>`).join('')}</select></label>` : ''; })()}<div class="wz-hint" data-hint="p" data-i="${i}"></div>`;
}
// sections on the Details step fold away; with a few sections they start open, with many they start closed
const wSecOpen = (d, s) => (WZ.open && s.id in WZ.open ? WZ.open[s.id] : d.sections.length <= 3);
function wizDetails(d) {
  const L = wRef(d), u = d.unit;
  const cards = d.sections.map((s, i) => {
    const g = wGauge(d, s);
    const gsel = d.gauges.length > 1 ? `<label class="field"><span>Gauge for this section</span><select data-wp="sections.${i}.gid" data-wr="1">${d.gauges.map(x => `<option value="${x.id}" ${g && g.id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '';
    const size = s.mode === 'steps' ? wParts(d, s, i) : s.mode === 'length'
      ? `${wf(`How long, in ${u}`, `sections.${i}.length`, s.length, { num: true })}<div class="wz-hint" data-hint="r" data-i="${i}"></div>`
      : wf('How many rows (optional)', `sections.${i}.rows`, s.rows, { num: true });
    const sts = s.stsMode === 'change'
      ? `<div class="two">${wf('Starts with (sts)', `sections.${i}.stsA`, s.stsA, { num: true })}${wf('Ends with (sts)', `sections.${i}.stsB`, s.stsB, { num: true })}</div>${s.mode === 'steps' ? '<div class="wz-hint">For an exact count, fill in “Starts with” and “Ends with” on the steps above. A step left blank starts where the last one ended and stays there, so “50 sts for 100 rows, then decrease to 25” counts the 100 rows at 50. For something that grows and shrinks (a short-row triangle, say) split it into an up step and a down step.</div>' : ''}<div class="wz-hint" data-hint="s" data-i="${i}"></div>`
      : wf('Stitches per row (optional)', `sections.${i}.sts`, s.sts, { num: true });
    const open = wSecOpen(d, s), pr = wProf(d, s), tt = wTarget(d, s), av = wAvgSts(s, d);
    const sum = [tt ? plural(fmtNum(tt), 'row') : '', pr ? `${pr[0][1]} → ${pr[pr.length - 1][2]} sts` : av ? `${av} sts` : ''].filter(Boolean).join(' · ');
    const head = `<button type="button" class="wz-sechead" data-w="togsec" data-i="${i}" aria-expanded="${open}" style="display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;background:none;border:0;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer"><span style="min-width:0"><h2 style="margin:0">${esc(s.name || 'Section')}</h2>${open || !sum ? '' : `<span class="label">${sum}</span>`}</span><span aria-hidden="true" style="font-size:18px;transition:transform .15s;transform:rotate(${open ? 90 : 0}deg)">›</span></button>`;
    if (!open) return `<div class="card wz-card">${head}</div>`;
    return `<div class="card wz-card">${head}<div style="height:12px"></div>${gsel}
      ${s.mode === 'steps' ? '' : ''}<label class="field"><span>Rows already finished (optional — for a project you've started)</span><input data-wp="sections.${i}.done" type="number" inputmode="numeric" min="0" value="${esc(s.done)}" placeholder="e.g. 24"></label>
      <label class="field"><span>Notes (optional)</span><textarea data-wp="sections.${i}.note" rows="3" placeholder="Reminders for this section">${esc(s.note)}</textarea></label>
      <label class="field"><span>Stitch type (optional — for the averages by type)</span><select data-wp="sections.${i}.kind"><option value="">Not set</option>${KINDS.map(k => `<option value="${k[0]}" ${s.kind === k[0] ? 'selected' : ''}>${k[1]}</option>`).join('')}</select></label>
      <label class="field"><span>Worked (optional)</span><select data-wp="sections.${i}.work" data-wr="1"><option value="">Not set</option>${WORK.map(k => `<option value="${k[0]}" ${s.work === k[0] ? 'selected' : ''}>${k[1]}</option>`).join('')}</select></label>
      ${s.work === 'flat' ? `<div class="field"><span>First row of this section is</span>${wSeg(`sections.${i}.firstSide`, s.firstSide || '', [['', 'Not set'], ['RS', 'Right side'], ['WS', 'Wrong side']])}<div class="wz-hint" style="margin:6px 0 0">The row counter then shows RS or WS. Steps can still change the side part-way through.</div></div>` : ''}
      <div class="field"><span>This section includes the cast-on</span>${wSeg(`sections.${i}.co`, s.co || '', [['', 'No'], ['1', 'Yes']])}${s.co === '1' ? `<span class="label" style="display:block;margin:10px 0 6px 4px">Cast-on method</span>${wSeg(`sections.${i}.ct`, s.ct || '', Object.entries(CTYPES))}<div class="wz-hint" style="margin:6px 0 0">The time estimate adds the cast-on until you've started knitting the section, using how long this method has taken you per stitch. Flag the cast-on while knitting to build that up.</div>` : ''}</div>
      <div class="field"><span>This section includes a bind-off</span>${wSeg(`sections.${i}.bo`, s.bo || '', [['', 'No'], ['1', 'Yes']])}${s.bo === '1' ? `<span class="label" style="display:block;margin:10px 0 6px 4px">Bind-off method</span>${wSeg(`sections.${i}.bt`, s.bt || '', Object.entries(BTYPES))}<div class="wz-hint" style="margin:6px 0 0">The time estimate adds the bind-off, using how long this method has taken you per stitch on projects you've logged. Flag bind-off rounds while knitting to build that up.</div>` : ''}</div>
      <label class="field"><span>Needles (mm, optional)</span><input data-wp="sections.${i}.needleMm" type="number" inputmode="decimal" step="any" min="0" list="wz-mm" value="${esc(s.needleMm)}" placeholder="e.g. 4.5"></label>
      <label class="field"><span>Time estimate (hours, optional — used for the pace estimate only when this section has no row count)</span><input data-wp="sections.${i}.estH" type="number" inputmode="decimal" step="any" min="0" value="${esc(s.estH)}" placeholder="e.g. 6"></label>
      <div class="field"><span>Measured by</span>${wSeg(`sections.${i}.mode`, s.mode, [['rows', 'Rows'], ['length', 'Length'], ['steps', 'Multiple steps']])}</div>${size}
      <div class="field"><span>Stitch count</span>${wSeg(`sections.${i}.stsMode`, s.stsMode, [['same', 'Stays the same'], ['change', 'Inc. / dec.']])}</div>${sts}</div>`;
  }).join('');
  return `<datalist id="wz-mm">${[...new Set([...d.needles.map(n => n.mm), ...d.sections.map(s => s.needleMm)].filter(Boolean))].map(m => `<option value="${esc(m)}">`).join('')}</datalist><p class="wz-sub">Size each section by <b>rows</b>, by <b>length</b> and let the gauge work out the rows, or in <b>parts</b> (e.g. 6 rows, then knit until 12 ${d.unit}). For a section that grows or shrinks, like a yoke, give the stitches at the start and the end.</p>${cards || '<div class="card empty">Add a section first.</div>'}`;
}
function wizReview(d) {
  let rows = 0, sts = 0;
  const list = d.sections.map(s => {
    const t = wTarget(d, s), a = wAvgSts(s, d), pr = wProf(d, s); rows += t; sts += wStsTotal(d, s);
    const bits = [t ? `${fmtNum(t)} rows${s.mode === 'length' && wNum(s.length) ? ` (${s.length} ${d.unit})` : s.mode === 'steps' ? ' (in parts)' : ''}` : 'rows not set', wNum(s.needleMm) ? s.needleMm + ' mm' : '', a ? (pr ? `${pr[0][1]} → ${pr[pr.length - 1][2]} sts` : s.stsMode === 'change' && wNum(s.stsA) && wNum(s.stsB) ? `${s.stsA} → ${s.stsB} sts` : `${a} sts`) : ''].filter(Boolean).join(' · ');
    return `<div class="wz-sum"><b>${esc(s.name)}</b><span class="label">${bits}</span></div>`;
  }).join('');
  const pace = allTimePace(), est = pace && sts ? fmtDur(sts * pace) : '';
  return `<p class="wz-sub">Here's what you've set up. You can change any of it later from the project page.</p>
    <div class="card"><div class="trip"><div><b>${d.sections.length}</b><span>Sections</span></div><div><b>${rows ? fmtNum(rows) : '–'}</b><span>Rows</span></div><div><b>${sts ? fmtNum(sts) : '–'}</b><span>Stitches</span></div></div></div>
    <div class="card">${list || '<div class="label">No sections.</div>'}</div>
    ${d.features.colorwork && chPalette(d).length ? `<div class="card"><div class="label" style="margin-bottom:8px">Colours</div>${chPalette(d).map((y, k) => `<div class="wz-sum"><b>${splitSwatch(yarnGroupColors(d, y))} ${LETTERS[k]} · ${esc(yarnLabel(d, y) || 'Yarn')}</b></div>`).join('')}</div>` : ''}
    ${d.newCharts.length ? `<div class="card"><div class="label" style="margin-bottom:8px">Charts to create</div>${d.newCharts.map(c => `<div class="wz-sum"><b>${esc(c.name || 'Chart')}</b><span class="label">${c.from === 'page' ? 'from page ' + esc(c.page || 1) : esc(c.w || '?') + ' × ' + esc(c.h || '?')} · ${c.round === '0' ? 'flat' : 'in the round'}</span></div>`).join('')}</div>` : ''}
    ${wpReview(d)}
    ${est ? `<div class="card"><div class="label">At your usual pace across projects, that's about</div><div class="wz-big">${est}</div></div>` : '<div class="label" style="margin:0 4px 12px">Once you\'ve logged some rows, the estimate fills in here from your own pace.</div>'}
    ${WZ.key !== 'new' ? `<button class="btn danger sm" style="width:100%" data-act="delete-project" data-id="${WZ.key}">Delete project</button>` : ''}`;
}
function wizHtml() {
  const d = WZ.d, i = WZ.step, steps = wzSteps(d), last = i === steps.length - 1;
  const body = steps[i][1](d);
  return `<div class="wz-top"><a class="back" href="#/${WZ.key === 'new' ? '' : 'p/' + WZ.key}" data-w="cancel">‹ Cancel</a>
    <div class="wz-dots" role="list">${steps.map(([n], k) => `<button class="${k === i ? 'on' : k < i ? 'done' : ''}" data-w="goto" data-i="${k}" aria-label="${n}"></button>`).join('')}</div></div>
    <div class="eyebrow" style="margin:6px 4px 0">Step ${i + 1} of ${steps.length}</div>
    <header class="hd" style="margin:0 0 6px"><h1>${steps[i][0]}</h1></header>${body}
`;
}
// the bottom bar while setting up: Cancel / Back / Next (or Create) instead of the app tabs
function wizBar() {
  const nav = $('.tabs'); if (!nav || !WZ) return;
  const i = WZ.step, last = i === wzSteps(WZ.d).length - 1;
  nav.dataset.mode = 'setup'; nav.className = 'tabs pj wz';
  nav.innerHTML = `<a href="#/${WZ.key === 'new' ? '' : 'p/' + WZ.key}" class="cancel-tab" data-w="cancel">Cancel</a>
    <button data-w="back" ${i ? '' : 'disabled'}>Back</button>
    ${last ? '' : '<button class="savenow" data-w="save">Save</button>'}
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
    if (el.dataset.hint === 'p') { const n = s0 ? wTarget(d, s0) : 0, miss = s0 && (s0.parts || []).some(pt => pt.type === 'length' && wNum(pt.val) && !wPartRows(d, s0, pt)); el.textContent = miss ? 'Add a row gauge for this section to turn the lengths into rows.' : n ? `≈ ${plural(fmtNum(n), 'row')} in total.` : ''; return; }
    if (el.dataset.hint === 'r') {
      const g = wGauge(d, s), gr = g && wGval(d, g, 'r'), n = wCalcRows(d, s);
      el.textContent = n ? `≈ ${fmtNum(n)} rows  (${s.length} ${d.unit} at ${gr} rows per ${wRef(d)} ${d.unit}, ${g.name})` : gr ? '' : `Add a row gauge for “${g ? g.name : 'a gauge'}” to turn this length into rows.`;
    } else { const a = wAvgSts(s, d), pr = wProf(d, s); el.textContent = pr ? `Counted step by step: ${fmtNum(Math.round(wStsTotal(d, s)))} stitches in all, ${a.toFixed(1)} per row on average, ending on ${pr[pr.length - 1][2]}.` : a && s.stsMode === 'change' ? `The estimate uses the average: ${a} sts per row.` : ''; }
  });
}

// ---------- actions ----------
function wSet(path, val) { const k = path.split('.'); let o = WZ.d; for (let i = 0; i < k.length - 1; i++) o = o[k[i]]; o[k[k.length - 1]] = val; }
async function wizSave() {
  const jobs = [];
  const d = WZ.d, isNew = WZ.key === 'new';
  const p = isNew ? { id: uid(), created: Date.now(), logs: [], sections: [] } : getProject(WZ.key);
  p.type = d.type || 'sweater'; p.name = d.name.trim() || 'Untitled ' + ptype(p).noun; p.status = d.status; p.unit = d.unit; p.estHours = wNum(d.est); p.gaugeBasis = d.basis;
  p.gauges = d.gauges.map(g => ({ id: g.id, name: g.name.trim() || g.type, type: g.type, pre: { s: wNum(g.pre.s), r: wNum(g.pre.r) }, post: { s: wNum(g.post.s), r: wNum(g.post.r) } }));
  p.size = d.size.trim(); p.sizeIdx = wNum(d.sizeIdx) ? Math.max(0, Math.round(wNum(d.sizeIdx)) - 1) : undefined; if (p.sizeIdx === undefined) delete p.sizeIdx;
  p.yarns = d.yarns.filter(y => (y.name || '').trim() || wNum(y.skein) || wNum(y.yds)).map(y => ({ ...y, name: (y.name || '').trim() }));
  p.needles = d.needles.filter(n => wNum(n.mm)).map(n => ({ ...n }));
  { const ids = new Set(p.yarns.map(y => y.id)); p.yarns.forEach(y => { if (y.held) y.held = y.held.filter(x => ids.has(x)); }); }
  p.features = { ...d.features }; chSyncYarns(p);
  { const pal = d.features.colorwork ? chPalette(p) : [];
    (d.newCharts || []).forEach(c => {
      if (c.from === 'page' && d.pats.some(x => x.id === c.pat)) return jobs.push({ c, pal });
      if (!wNum(c.w) || !wNum(c.h)) return; (p.charts = p.charts || []).push(newChart((c.name || '').trim() || 'Chart', clampInt(c.w, 1, 400), clampInt(c.h, 1, 400), c.round !== '0', pal));
    }); }
  p.patternGauge = { s: wNum(d.pg.s) || '', r: wNum(d.pg.r) || '', note: d.pg.note || '' };
  const oldSecs = p.sections;
  const needleFor = mm => { const m = wNum(mm); if (!m) return ''; let n = p.needles.find(x => wNum(x.mm) === m); if (!n) { n = { id: uid(), mm: String(m), type: 'Circular', len: '', note: '' }; p.needles.push(n); } return n.id; };
  p.sections = d.sections.filter(s => s.name.trim()).map(s => ({
    ...(oldSecs.find(o => o.id === s.id) || {}), // keep what the Details page stored (yarn used, needles)
    id: s.id, name: s.name.trim(), target: wTarget(d, s), sts: wAvgSts(s, d), prof: wProf(d, s) || undefined, mode: s.mode, rows: Math.round(wNum(s.rows)), length: wNum(s.length), gid: wGauge(d, s) ? wGauge(d, s).id : '',
    stsMode: s.stsMode, stsA: wNum(s.stsA), stsB: (wProf(d, s) || [[0, 0, wNum(s.stsB)]]).slice(-1)[0][2], needleId: needleFor(s.needleMm), estH: wNum(s.estH) || 0, note: (s.note || '').trim(), kind: s.kind || '', work: s.work || '', ...(s.work === 'flat' && s.firstSide ? { firstSide: s.firstSide } : {}), bo: s.bo === '1', bt: s.bo === '1' ? (s.bt || '') : '', co: s.co === '1', ct: s.co === '1' ? (s.ct || '') : '',
    parts: s.mode === 'steps' ? (s.parts || []).map(pt => ({ type: pt.type, val: wNum(pt.val), note: pt.note || '', ...(pt.side ? { side: pt.side } : {}), ...(wRn(pt) ? { rn: wRn(pt) } : {}), ...(s.stsMode === 'change' && wNum(pt.begin) > 0 ? { begin: wNum(pt.begin) } : {}), ...(s.stsMode === 'change' && wNum(pt.end) > 0 ? { end: wNum(pt.end) } : {}), ...(pt.type === 'length' && pt.from === 'start' ? { from: 'start' } : {}), ...(pt.type !== 'length' && (partTimes(pt) > 1 || pt.type !== 'rows') ? { times: partTimes(pt) } : {}) })) : []
  }));
  const yids = new Set(p.yarns.map(y => y.id)), nids = new Set(p.needles.map(n => n.id));
  p.sections.forEach(sc => { Object.keys(sc.yarn || {}).forEach(k => { if (!yids.has(k)) delete sc.yarn[k]; }); if (sc.needleId && !nids.has(sc.needleId)) sc.needleId = ''; });
  d.sections.forEach(s => { if (s.done !== '' && s.done != null && p.sections.some(x => x.id === s.id)) { if (!p.logs) p.logs = []; setRowsDone(p, s.id, wNum(s.done)); } });
  wpSave(d, p);
  if (isNew) S.projects.push(p);
  save();
  const notes = [];
  if (jobs.length) { // charts taken from pattern pages: find the grid and read the squares now, so the chart is ready when the project opens
    $('#app').innerHTML = `<div class="empty"><h2>Reading your chart${jobs.length > 1 ? 's' : ''}…</h2><p>Finding the grid and reading every square. This takes a few seconds for each page.</p></div>`;
    const seen = {}; // charts that share a page are taken left to right, in the order you listed them
    for (const { c, pal } of jobs) {
      const pk = c.pat + ':' + c.page, idx = seen[pk] = (seen[pk] ?? -1) + 1;
      const pat = p.patterns.find(x => x.id === c.pat), name = (c.name || '').trim() || 'Chart', round = c.round !== '0';
      let r = null; try { r = await cfAutoChart(p, pat, clampInt(c.page, 1, pat.pages || 1), { name, round, pal, idx }); } catch (e) { r = null; }
      if (r) { (p.charts = p.charts || []).push(r.chart); if (r.sym) notes.push(`“${name}”: read as a symbol chart. I guessed what the marks mean, so open the pattern page and tap Follow to check them.`); if (r.unsure) notes.push(`“${name}”: ${r.unsure} squares are worth a second look. Open the pattern page, tap Follow, then Check.`); }
      else { (p.charts = p.charts || []).push(newChart(name, clampInt(c.w, 1, 400) || 20, clampInt(c.h, 1, 400) || 20, round, pal)); notes.push(`“${name}”: I couldn't read a single chart on page ${c.page} (it may have several, or be unusual), so I made a blank one. Open that pattern page and tap Follow to set it up there.`); }
      save();
    }
  }
  WZ = null; location.hash = '#/p/' + p.id;
  if (notes.length) setTimeout(() => alert(notes.join('\n\n')), 300);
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
  if (e.target.dataset.wcopy != null) {
    const d = WZ.d, to = d.sections[+e.target.dataset.wcopy], from = d.sections[+e.target.value]; if (!to || !from) return;
    (to.parts = to.parts || []).push(...JSON.parse(JSON.stringify(from.parts || []))); to.mode = 'steps';
    if (from.stsMode === 'change' && to.stsMode !== 'change') to.stsMode = 'change';
    if (to.stsMode === 'change' && !wNum(to.stsA) && wNum(from.stsA)) to.stsA = from.stsA;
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
  if (a === 'next') { WZ.step = Math.min(WZ.step + 1, wzSteps(d).length - 1); return wizRender(false); }
  if (a === 'back') { WZ.step = Math.max(WZ.step - 1, 0); return wizRender(false); }
  if (a === 'goto') { WZ.step = i; return wizRender(false); }
  if (a === 'feat') {
    const k = t.dataset.v; d.features[k] = !d.features[k];
    if (k === 'charts' && d.features.charts && !d.newCharts.length && !(WZ.key !== 'new' && (getProject(WZ.key).charts || []).length)) d.newCharts.push({ id: uid(), name: 'Chart 1', w: '', h: '', round: '1' });
    return wizRender();
  }
  if (a === 'yarncolor') { d.yarns[i].color = t.dataset.v; return wizRender(); }
  if (a === 'addchart') { d.newCharts.push({ id: uid(), name: 'Chart ' + (d.newCharts.length + 1 + (WZ.key !== 'new' ? (getProject(WZ.key).charts || []).length : 0)), w: '', h: '', round: '1', from: d.pats.length ? 'page' : 'blank', pat: d.pats.length ? d.pats[0].id : '', page: 1 }); return wizRender(); }
  if (a === 'rmchart') { d.newCharts.splice(i, 1); return wizRender(); }
  if (a === 'addyarn') { d.yarns.push({ id: uid(), name: '', weight: '', fibre: '', skein: '', yds: '' }); return wizRender(); }
  if (a === 'rmyarn') { yarnUnhold(d.yarns, d.yarns[i].id); d.yarns.splice(i, 1); return wizRender(); }
  if (a === 'held') { yarnToggleHeld(d.yarns, i, +t.dataset.j); return wizRender(); }
  if (a === 'yarnclear') { delete d.yarns[i].color; return wizRender(); }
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
  if (a === 'addpart') { const s = d.sections[i]; (s.parts = s.parts || []).push({ repeat: { type: 'rows', val: '', times: 2, note: '' }, every: { type: 'every', val: '', times: '', note: '' }, short: { type: 'short', val: 2, times: 1, note: '' }, again: { type: 'again', val: 0, times: 2, note: '' } }[t.dataset.v] || { type: t.dataset.v, val: '', note: '' }); return wizRender(); }
  if (a === 'togsec') { const sc = d.sections[i]; WZ.open = WZ.open || {}; WZ.open[sc.id] = !wSecOpen(d, sc); return wizRender(); }
  if (a === 'dupart') { const ps = d.sections[i].parts, k = +t.dataset.k; ps.splice(k + 1, 0, JSON.parse(JSON.stringify(ps[k]))); return wizRender(); }
  if (a === 'rmpart') { d.sections[i].parts.splice(+t.dataset.k, 1); return wizRender(); }
  if (a === 'save') return wizSave();
});
