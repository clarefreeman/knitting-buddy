// ---------- sweater drafting ----------
// All measurements are FLAT (laid-flat) widths, like a schematic. Circumference = 2 x flat.
const CONSTR = {
  'raglan-td': 'Top-down raglan',
  'circ-td': 'Top-down circular yoke',
  'bu': 'Seamless bottom-up (raglan yoke)',
  'drop': 'Drop shoulder (flat pieces)'
};
function defaultDraft() {
  return { unit: 'cm', construction: 'raglan-td', gs: 20, gr: 28, chest: 50, length: 62, rib: 6, sleeve: 44, cuff: 10, arm: 17, neck: 20, yoke: 22, under: 4, armhole: 22, shoulder: 40, neckDepth: 7, incRounds: 6,
    evenFrom: 100, evenTo: 120 };
}
const FIELDS = [
  ['chest', 'Chest width (flat)', null], ['length', 'Total body length', null], ['rib', 'Hem / cuff ribbing length', null],
  ['sleeve', 'Sleeve length (underarm to cuff)', null], ['cuff', 'Cuff width (flat)', null], ['arm', 'Upper arm width (flat)', null],
  ['neck', 'Neck width (flat)', ['raglan-td', 'circ-td', 'bu', 'drop']], ['yoke', 'Yoke depth', ['raglan-td', 'circ-td', 'bu']],
  ['under', 'Underarm gap (each side)', ['raglan-td', 'circ-td', 'bu']], ['armhole', 'Armhole depth', ['drop']],
  ['shoulder', 'Shoulder to shoulder width', ['drop']], ['neckDepth', 'Front neck depth', ['drop']], ['incRounds', 'Number of increase rounds', ['circ-td']]
];
const rEven = x => Math.round(x / 2) * 2, rMult = (x, m) => Math.round(x / m) * m;

function draftSetUnit(d, unit) {
  if (unit === d.unit) return;
  const k = unit === 'in' ? 1 / 2.54 : 2.54;
  FIELDS.forEach(([f]) => { if (f !== 'incRounds') d[f] = +(d[f] * k).toFixed(1); });
  const gk = unit === 'in' ? 4 / 10 * 1 : 10 / 4; // per 10cm <-> per 4in (stitch count changes by length ratio)
  d.gs = +(d.gs * (unit === 'in' ? 10.16 / 10 : 10 / 10.16)).toFixed(1); d.gr = +(d.gr * (unit === 'in' ? 10.16 / 10 : 10 / 10.16)).toFixed(1);
  d.unit = unit;
}

function fmtTime(sec) { return sec ? '≈ ' + fmtDur(sec) : ''; }

// Even spacing: A sts -> B sts across one round
function evenSpread(A, B) {
  if (A <= 0 || A === B) return 'No change.';
  const n = Math.abs(B - A), inc = B > A;
  if (inc) {
    const q = Math.floor(A / n), r = A - q * n; // r segments of q+1, n-r of q
    if (q < 1) return `Increase of ${n} on ${A} sts is more than one per stitch — work it over two rounds.`;
    const parts = [];
    if (n - r > 0) parts.push(`[k${q}, M1] × ${n - r}`);
    if (r > 0) parts.push(`[k${q + 1}, M1] × ${r}`);
    return `Increase ${n}: ${parts.join(', then ')}. (Alternate the two groups for the most even look.)`;
  }
  const size = Math.floor(A / n), r = A - size * n;
  if (size < 2) return `Decrease of ${n} from ${A} sts is too aggressive for one round.`;
  const parts = [];
  if (n - r > 0) parts.push(`[k${size - 2}, k2tog] × ${n - r}`);
  if (r > 0) parts.push(`[k${size - 1}, k2tog] × ${r}`);
  return `Decrease ${n}: ${parts.join(', then ')}.`;
}

function shapeLines(fromSts, toSts, rows, word, where = 'each side') {
  // pairs of inc/dec (one at each edge) spaced evenly over rows
  const pairs = Math.abs(toSts - fromSts) / 2;
  if (!pairs) return [`Straight, ${toSts} sts.`];
  const gap = Math.floor(rows / pairs);
  if (gap < 2) return [`${word} 1 st ${where} every ${gap < 1 ? 'row' : 'other row'} — your sleeve is short for that width change.`];
  const plain = Math.max(0, rows - gap * pairs);
  return [`${word} 1 st ${where} every ${gap} rows, ${pairs} times (${gap * pairs} rows).`, `Work ${plain} plain ${plain === 1 ? 'row' : 'rows'} to finish.`];
}

function yokeRoundsPlan(total, neck, rows) {
  const N = Math.max(0, Math.round((total - neck) / 8));
  const b = rows - N, a = 2 * N - rows;
  return { N, a, b, plain: Math.max(0, rows - 2 * N) };
}

function draftPlan(d) {
  const g = d.gs / (d.unit === 'cm' ? 10 : 4), r = d.gr / (d.unit === 'cm' ? 10 : 4);
  const pace = allTimePace();
  const est = (rows, sts) => pace ? fmtTime(rows * sts * pace) : '';
  const out = [], warns = [];
  const body = rMult(2 * d.chest * g, 4), cuff = rEven(2 * d.cuff * g), arm = rEven(2 * d.arm * g), neck = rMult(2 * d.neck * g, 4);
  const ribRows = Math.round(d.rib * r);
  const sleeveShapeRows = Math.max(0, Math.round((d.sleeve - d.rib) * r));
  const u = rEven(d.under * g);
  const sleeveEnd = arm - u, frontEnd = (body - 2 * u) / 2, totalEnd = body - 2 * u + 2 * sleeveEnd;
  const yokeRows = Math.round(d.yoke * r);
  const bodyRows = Math.max(0, Math.round((d.length - d.yoke - d.rib) * r));
  const ch = rows => rows;

  if (d.construction === 'drop') {
    const back = rEven(d.chest * g), c = rEven(d.cuff * g), a = rEven(d.arm * g);
    const armRows = Math.round(d.armhole * r), toArm = Math.max(0, Math.round((d.length - d.armhole - d.rib) * r));
    const neckSts = rEven(d.neck * g), sh = rEven((d.shoulder - d.neck) / 2 * g);
    const neckDepthRows = Math.round(d.neckDepth * r);
    out.push({ title: 'Back', time: est(ribRows + toArm + armRows, back), lines: [`Cast on ${back} sts. Rib for ${ribRows} rows (${d.rib} ${d.unit}).`, `Knit ${toArm} rows straight to the armhole.`, `Continue ${armRows} rows straight (drop shoulder: no armhole shaping).`, `Shoulders: ${sh} sts each side, bind off ${back - 2 * sh} neck sts across the back.`] });
    out.push({ title: 'Front', time: est(ribRows + toArm + armRows, back), lines: [`Same as back until ${neckDepthRows} rows before the end.`, `Divide for neck: work each side separately. ${sh} sts shoulder; ${back - 2 * sh} sts for the neck.`, `Shape neck by binding off ${Math.round((back - 2 * sh) * .5)} sts at the center, then decreasing 1 st at the neck edge every other row over the remaining depth.`] });
    out.push({ title: 'Sleeves (each, flat)', time: est(ribRows + sleeveShapeRows, (c + a) / 2), lines: [`Cast on ${c} sts. Rib for ${ribRows} rows.`, ...shapeLines(c, a, sleeveShapeRows, 'Increase'), `Finish at ${a} sts, bind off. Sew into the dropped armhole — the top edge should measure ${d.arm} ${d.unit} flat.`] });
    if (back - 2 * sh < 0) warns.push('Shoulder width is narrower than the neck — increase shoulder width or reduce neck.');
  } else {
    // pieces shared by yoke constructions
    const yp = yokeRoundsPlan(totalEnd, neck, yokeRows);
    const plan = yp.a >= 0 ? `Increase every round ${yp.a} times, every other round ${Math.max(0, yp.b)} times${yp.plain ? `, plain rounds ${yp.plain}` : ''}.` : `Increase every other round ${yp.N} times, with ${yp.plain} plain rounds spread through the yoke.`;
    const sleeveLines = [`Cast on ${cuff} sts, join in the round. Rib for ${ribRows} rounds.`, ...shapeLines(cuff, sleeveEnd + u, sleeveShapeRows, 'Increase', 'each side of the underarm marker')];

    if (d.construction === 'raglan-td') {
      out.push({ title: 'Yoke (top-down)', time: est(yokeRows, (neck + totalEnd) / 2), lines: [
        `Cast on ${neck} sts for the neck (≈ ${(d.neck * 2).toFixed(1)} ${d.unit} around).`,
        `Raglan: 8 increases per increase round (2 at each of 4 raglan lines). You need ${yp.N} increase rounds to reach ${totalEnd} sts.`,
        plan,
        `At the join: ${frontEnd} sts each for front/back, ${sleeveEnd} for each sleeve (before underarm cast-ons).`] });
      out.push({ title: 'Split', lines: [`Hold ${sleeveEnd} sts per sleeve. Cast on ${u} sts at each underarm (body total ${body} sts).`] });
      out.push({ title: 'Body', time: est(bodyRows + ribRows, body), lines: [`Knit ${bodyRows} rounds (${(d.length - d.yoke - d.rib).toFixed(1)} ${d.unit}), then rib ${ribRows} rounds. Bind off.`] });
      out.push({ title: 'Sleeves (each)', time: est(sleeveShapeRows + ribRows, (cuff + sleeveEnd + u) / 2), lines: [`Pick up ${u} sts at the underarm to make ${sleeveEnd + u} sts.`, ...shapeLines(sleeveEnd + u, cuff, sleeveShapeRows, 'Decrease', 'each side of the underarm marker'), `Rib ${ribRows} rounds at ${cuff} sts. Bind off.`] });
    } else if (d.construction === 'bu') {
      out.push({ title: 'Body', time: est(ribRows + bodyRows, body), lines: [`Cast on ${body} sts, join. Rib ${ribRows} rounds.`, `Knit ${bodyRows} rounds (${(d.length - d.yoke - d.rib).toFixed(1)} ${d.unit}) to the underarm. Put ${u} sts each side on hold (${2 * u} total).`] });
      out.push({ title: 'Sleeves (each)', time: est(ribRows + sleeveShapeRows, (cuff + arm) / 2), lines: sleeveLines.concat([`Reach ${arm} sts, then put ${u} underarm sts on hold.`]) });
      out.push({ title: 'Join & yoke', time: est(yokeRows, (neck + totalEnd) / 2), lines: [`Join body (${body - 2 * u}) and 2 sleeves (${sleeveEnd} each) = ${totalEnd} sts.`, `Raglan decreases: 8 per round. You need ${yp.N} decrease rounds to reach ${neck} sts.`, plan.replace(/Increase/g, 'Decrease').replace(/increase/g, 'decrease'), `Neck rib ${ribRows} rounds, bind off. Graft underarms.`] });
    } else {
      const n = Math.max(2, Math.round(d.incRounds)); const every = Math.max(1, Math.floor(yokeRows / n));
      const ratio = Math.pow(totalEnd / neck, 1 / n); let cur = neck; const rows = [];
      for (let i = 1; i <= n; i++) { let nxt = i === n ? totalEnd : rMult(neck * Math.pow(ratio, i), 2); if (nxt <= cur) nxt = cur + 2; rows.push([i, 1 + (i - 1) * every + (i === 1 ? 0 : 0), cur, nxt]); cur = nxt; }
      out.push({ title: 'Circular yoke (top-down)', time: est(yokeRows, (neck + totalEnd) / 2), lines: [`Cast on ${neck} sts (≈ ${(d.neck * 2).toFixed(1)} ${d.unit} around) and join.`, `${n} increase rounds, one every ${every} rounds, ending at ${totalEnd} sts over ${yokeRows} rounds.`], table: rows });
      out.push({ title: 'Split', lines: [`${frontEnd} sts each for front/back, ${sleeveEnd} per sleeve. Cast on ${u} underarm sts each side.`] });
      out.push({ title: 'Body', time: est(bodyRows + ribRows, body), lines: [`Knit ${bodyRows} rounds, rib ${ribRows} rounds (${body} sts).`] });
      out.push({ title: 'Sleeves (each)', time: est(sleeveShapeRows + ribRows, (cuff + sleeveEnd + u) / 2), lines: [`Pick up ${u} sts, ${sleeveEnd + u} total.`, ...shapeLines(sleeveEnd + u, cuff, sleeveShapeRows, 'Decrease', 'each side of the underarm marker'), `Rib ${ribRows} rounds at ${cuff} sts.`] });
    }
    if (totalEnd < neck) warns.push('The yoke ends narrower than the neck — check chest, arm and neck widths.');
    if (yokeRows < 2 * yp.N) warns.push(`Yoke depth is shallow for this many increases (needs ${yp.N} inc rounds in ${yokeRows} rounds): some will be every round, which can pull. Consider a deeper yoke or a wider neck.`);
    if (sleeveEnd - 2 * yp.N < 0 || frontEnd - 2 * yp.N < 0) warns.push('The raglan lines would start with a negative number of stitches — widen the neck or reduce the yoke width.');
  }
  return { out, warns, g, r, body, pace };
}

function schematic(d) {
  const total = d.chest + 2 * d.sleeve, sc = 300 / Math.max(total, d.length * .9);
  const cw = d.chest * sc, lh = d.length * sc, sl = d.sleeve * sc, ah = d.arm * sc, ch = d.cuff * sc;
  const ox = 20 + sl, oy = 30, k = `stroke="#222433" stroke-width="1.5" fill="#f3eee3" stroke-linejoin="round"`;
  const t = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" font-size="11" fill="#52584c" text-anchor="${a}" font-family="Instrument Sans,sans-serif">${s}</text>`;
  const yd = (d.construction === 'drop' ? d.armhole : d.yoke) * sc;
  return `<svg viewBox="0 0 ${cw + 40 + 2 * sl} ${lh + 60}" class="chart" style="max-width:420px;margin:0 auto">
   <path d="M${ox} ${oy} L${ox - sl} ${oy + (ah - ch) / 2 + 0} L${ox - sl} ${oy + (ah + ch) / 2 + 0} L${ox} ${oy + ah}Z" ${k}/>
   <path d="M${ox + cw} ${oy} L${ox + cw + sl} ${oy + (ah - ch) / 2} L${ox + cw + sl} ${oy + (ah + ch) / 2} L${ox + cw} ${oy + ah}Z" ${k}/>
   <rect x="${ox}" y="${oy}" width="${cw}" height="${lh}" rx="4" ${k}/>
   <line x1="${ox}" y1="${oy + yd}" x2="${ox + cw}" y2="${oy + yd}" stroke="#7c94f8" stroke-dasharray="4 4"/>
   ${t(ox + cw / 2, oy + lh / 2, 'chest ' + d.chest + d.unit)}${t(ox + cw / 2, oy + lh / 2 + 14, 'length ' + d.length)}
   ${t(ox + cw / 2, oy + yd - 6, (d.construction === 'drop' ? 'armhole ' : 'yoke ') + (d.construction === 'drop' ? d.armhole : d.yoke))}
   ${t(ox - sl / 2, oy - 8, 'sleeve ' + d.sleeve)}${t(ox - sl + 2, oy + ah + 14, 'cuff ' + d.cuff, 'start')}${t(ox - 2, oy + ah + 14, 'arm ' + d.arm, 'end')}</svg>`;
}

function draftOutputHTML() {
  const d = S.draft, P = draftPlan(d);
  return `<div class="card"><div class="head-row"><h2>${CONSTR[d.construction]}</h2><span class="pill blue">${P.body} body sts</span></div>
    ${schematic(d)}</div>
    ${P.warns.map(w => `<div class="warn">${esc(w)}</div>`).join('')}
    <div class="card">${P.out.map(s => `<div class="step"><h3>${esc(s.title)}<em>${s.time || ''}</em></h3><ul>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      ${s.table ? `<table class="tbl"><tr><th>Inc round</th><th>Round #</th><th>Sts before</th><th>Sts after</th></tr>${s.table.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</table>` : ''}</div>`).join('')}
      ${P.pace ? `<div class="label">Time estimates use your pace so far: ${(P.pace).toFixed(2)} s per stitch.</div>` : '<div class="label">Knit and time a project to get time estimates here.</div>'}</div>`;
}

function evenOutputHTML() {
  const d = S.draft;
  return `<div style="margin-top:6px">${esc(evenSpread(+d.evenFrom, +d.evenTo))}</div>`;
}

function draftView() {
  if (!S.draft) S.draft = defaultDraft();
  const d = S.draft;
  const fields = FIELDS.filter(f => !f[2] || f[2].includes(d.construction)).map(([k, label]) => `<label class="field"><span>${label}${k === 'incRounds' ? '' : ' (' + d.unit + ')'}</span><input type="number" step="0.1" data-draft="${k}" value="${d[k]}"></label>`).join('');
  return `<header class="hd"><h1>Draft</h1><span class="date">Sweater maths</span></header>
    <div class="card"><div class="head-row"><h2>Setup</h2><div class="seg"><button class="${d.unit === 'cm' ? 'on' : ''}" data-act="unit" data-u="cm">cm</button><button class="${d.unit === 'in' ? 'on' : ''}" data-act="unit" data-u="in">in</button></div></div>
      <label class="field"><span>Construction</span><select data-draft="construction">${Object.entries(CONSTR).map(([k, v]) => `<option value="${k}" ${d.construction === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="two"><label class="field"><span>Stitches per ${d.unit === 'cm' ? '10 cm' : '4 in'}</span><input type="number" step="0.1" data-draft="gs" value="${d.gs}"></label>
      <label class="field"><span>Rows per ${d.unit === 'cm' ? '10 cm' : '4 in'}</span><input type="number" step="0.1" data-draft="gr" value="${d.gr}"></label></div>
      <div class="label" style="margin:2px 0 10px">Measurements are finished, laid flat — like a schematic.</div>
      <div class="two">${fields}</div></div>
    <div id="draft-out">${draftOutputHTML()}</div>
    <div class="eyebrow">Even increase / decrease</div>
    <div class="card"><div class="two"><label class="field"><span>Stitches now</span><input type="number" data-draft="evenFrom" value="${d.evenFrom}"></label><label class="field"><span>Stitches wanted</span><input type="number" data-draft="evenTo" value="${d.evenTo}"></label></div>
    <div id="even-out">${evenOutputHTML()}</div></div>`;
}
