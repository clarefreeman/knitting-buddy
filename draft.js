// ---------- sweater drafting ----------
// All measurements are FLAT (laid-flat) widths, like a schematic. Circumference = 2 x flat.
const CONSTR = {
  'raglan-td': 'Top-down raglan',
  'circ-td': 'Top-down circular yoke',
  'bu': 'Seamless bottom-up (raglan yoke)',
  'drop': 'Drop shoulder (flat pieces)',
  'sock-cd-flap': 'Cuff-down, heel flap & gusset',
  'sock-cd-short': 'Cuff-down, short-row heel',
  'sock-cd-after': 'Cuff-down, afterthought heel',
  'sock-tu': 'Toe-up, short-row heel'
};
const isSock = d => String(d.construction).startsWith('sock');
const GARMENT_DEFAULT = { sweater: 'raglan-td', sock: 'sock-cd-flap' };
const SOCKS = ['sock-cd-flap', 'sock-cd-short', 'sock-cd-after', 'sock-tu'];
const GAUGE_DEFAULT = { sweater: [20, 28], sock: [32, 44] };
function draftSetGarment(d, g) {
  if (g === (isSock(d) ? 'sock' : 'sweater')) return;
  d.gstash = d.gstash || {}; d.gstash[isSock(d) ? 'sock' : 'sweater'] = [d.gs, d.gr];
  [d.gs, d.gr] = d.gstash[g] || GAUGE_DEFAULT[g]; d.construction = GARMENT_DEFAULT[g];
}
function defaultDraft() {
  return { unit: 'cm', construction: 'raglan-td', gs: 20, gr: 28, chest: 50, length: 62, rib: 6, sleeve: 44, cuff: 10, arm: 17, neck: 20, yoke: 22, under: 4, armhole: 22, shoulder: 40, neckDepth: 7, incRounds: 6,
    evenFrom: 100, evenTo: 120, sCirc: 20, sFoot: 24, sLeg: 16, sRib: 4, shoeSys: 'usw', shoeSize: 0 };
}
const SW = ['raglan-td', 'circ-td', 'bu', 'drop'];
const FIELDS = [
  ['sCirc', 'Foot circumference (around)', SOCKS], ['sFoot', 'Foot length (heel to toe)', SOCKS], ['sLeg', 'Leg length (cuff to start of heel)', SOCKS], ['sRib', 'Cuff ribbing length', SOCKS],
  ['chest', 'Chest width (flat)', SW], ['length', 'Total body length', SW], ['rib', 'Hem / cuff ribbing length', SW],
  ['sleeve', 'Sleeve length (underarm to cuff)', SW], ['cuff', 'Cuff width (flat)', SW], ['arm', 'Upper arm width (flat)', SW],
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

// sock geometry shared by the plan, the schematic and "save as project"
// shoe size -> foot length and a sock circumference (about 10% negative ease on the ball of the foot); every system is a straight offset from the EU size
const SHOE_SYS = { usw: ['US women', 31], usm: ['US men', 33], eu: ['EU', 0], uk: ['UK', 34] };
function draftApplyShoe(d) {
  if (!(d.shoeSize > 0)) return;
  const eu = d.shoeSize + SHOE_SYS[d.shoeSys][1], len = eu * 2 / 3 - 1.5, circ = Math.round(len * 0.81 * 2) / 2;
  const k = d.unit === 'in' ? 1 / 2.54 : 1;
  d.sFoot = +(len * k).toFixed(1); d.sCirc = +(circ * k).toFixed(1);
}
function sockGeo(d) {
  const g = d.gs / (d.unit === 'cm' ? 10 : 4), r = d.gr / (d.unit === 'cm' ? 10 : 4);
  const S = Math.max(8, rMult(d.sCirc * g, 4)), n = S / 2, c = d.construction;
  const ribRows = Math.round(d.sRib * r), legRows = Math.max(0, Math.round((d.sLeg - d.sRib) * r));
  const third = Math.max(1, Math.round(n / 3)), mid = n - 2 * third;
  const n1 = Math.max(0, Math.round((S - n) / 4)), n2 = Math.max(0, Math.round((n - 16) / 4)), toeRows = 2 * n1 + n2, toeEnd = Math.max(8, n - 4 * n2);
  let flapRows = 0, turnRows = 0, P = 0, gussetRows = 0, heelRows;
  if (c === 'sock-cd-flap') { flapRows = rEven(n); turnRows = 2 * third; P = flapRows / 2 + 1; gussetRows = 2 * Math.max(0, Math.ceil((mid + 2 * P - n) / 2)); heelRows = flapRows + turnRows + gussetRows; }
  else heelRows = c === 'sock-cd-after' ? toeRows : 4 * third; // an afterthought heel is worked like a second toe
  const heelAlong = c === 'sock-cd-flap' ? turnRows + gussetRows : Math.round(heelRows / 2); // a short-row heel only adds about half its rows to the foot length
  const toeLen = toeRows / r, heelLen = heelAlong / r;
  const footRows = c === 'sock-tu' ? Math.max(0, Math.round((d.sFoot - heelLen) * r) - toeRows) : Math.max(0, Math.round((d.sFoot - toeLen) * r) - heelAlong);
  return { g, r, S, n, c, ribRows, legRows, third, mid, n1, n2, toeRows, toeEnd, flapRows, turnRows, P, gussetRows, heelRows, heelAlong, toeLen, heelLen, footRows };
}
function sockPlan(d) {
  const k = sockGeo(d), pace = allTimePace(), est = (rows, sts) => pace ? fmtTime(rows * sts * pace) : '';
  const { S, n, third, mid } = k, out = [], warns = [];
  const legLines = [`Cast on ${S} sts, join in the round. Rib for ${k.ribRows} rounds (${d.sRib} ${d.unit}).`, `Knit ${k.legRows} rounds straight (${(d.sLeg - d.sRib).toFixed(1)} ${d.unit}) so the leg measures ${d.sLeg} ${d.unit} to the heel.`];
  const toeLines = [`Decrease 4 sts every other round ${k.n1} times (${S} → ${n} sts), then every round ${k.n2} times (→ ${k.toeEnd} sts). That's ${k.toeRows} rounds, about ${k.toeLen.toFixed(1)} ${d.unit}.`, `Graft the remaining ${k.toeEnd} sts closed.`];
  const shortHeel = [`Work over ${n} sts (half the round), the rest on hold.`, `Short rows: turn ${third} sts from the end of each row, one more stitch each time, until ${third} sts are left unworked on each side and ${mid} in the middle (${2 * third} rows).`, `Then work back out, closing the gaps, until all ${n} sts are worked again (${2 * third} more rows). ${k.heelRows} rows in all.`];
  if (k.c === 'sock-cd-flap') {
    out.push({ title: 'Cuff & leg', time: est(k.ribRows + k.legRows, S), lines: legLines });
    out.push({ title: 'Heel flap', time: est(k.flapRows, n), lines: [`Work back and forth on ${n} sts for ${k.flapRows} rows. Slip the first stitch of every row; [sl1, k1] across on right-side rows, purl on wrong-side rows.`, `That makes a square flap, ${k.flapRows / 2} slipped edge sts per side.`] });
    out.push({ title: 'Heel turn', time: est(k.turnRows, mid), lines: [`Divide the ${n} sts into ${third} / ${mid} / ${third}.`, `Work short rows over the middle ${mid}, decreasing 1 st at the gap on every row until the ${third} side sts on each side are used up (${k.turnRows} rows). About ${mid} sts remain.`] });
    out.push({ title: 'Gusset', time: est(k.gussetRows, (S + n) / 2), lines: [`Pick up ${k.P} sts along each side of the flap (${k.flapRows / 2} edge sts plus 1 in the gap), then knit across the instep.`, `Decrease 1 st each side of the instep every other round until you're back to ${S} sts (${k.gussetRows} rounds).`] });
    out.push({ title: 'Foot', time: est(k.footRows, S), lines: [`Knit ${k.footRows} rounds straight on ${S} sts, until the foot measures ${(d.sFoot - k.toeLen).toFixed(1)} ${d.unit} from the back of the heel.`] });
    out.push({ title: 'Toe', time: est(k.toeRows, (S + k.toeEnd) / 2), lines: toeLines });
  } else if (k.c === 'sock-cd-after') {
    out.push({ title: 'Cuff & leg', time: est(k.ribRows + k.legRows, S), lines: [...legLines, `Heel marker: knit ${n} sts (the sole half) with contrasting waste yarn, slide them back onto the left needle, and carry on with the main yarn across the same ${n} sts.`] });
    out.push({ title: 'Foot', time: est(k.footRows, S), lines: [`Knit ${k.footRows} rounds straight on ${S} sts after the waste yarn, (about ${(k.footRows / k.r).toFixed(1)} ${d.unit}) from the waste-yarn row to the start of the toe.`] });
    out.push({ title: 'Toe', time: est(k.toeRows, (S + k.toeEnd) / 2), lines: toeLines });
    out.push({ title: 'Heel (afterthought)', time: est(k.heelRows, (S + k.toeEnd) / 2), lines: [`Unpick the waste yarn and put the ${n} live sts below and ${n} above it on needles (pick up 1–2 extra at each corner to close the gaps, and decrease them away on the first round).`, `Join and decrease like the toe: 4 sts every other round ${k.n1} times (${S} → ${n} sts), then every round ${k.n2} times (→ ${k.toeEnd} sts). ${k.heelRows} rounds, about ${(k.heelRows / k.r).toFixed(1)} ${d.unit}.`, `Graft the remaining ${k.toeEnd} sts closed.`] });
  } else if (k.c === 'sock-cd-short') {
    out.push({ title: 'Cuff & leg', time: est(k.ribRows + k.legRows, S), lines: legLines });
    out.push({ title: 'Heel (short rows)', time: est(k.heelRows, n), lines: shortHeel });
    out.push({ title: 'Foot', time: est(k.footRows, S), lines: [`Rejoin in the round. Knit ${k.footRows} rounds straight on ${S} sts, until the foot measures ${(d.sFoot - k.toeLen).toFixed(1)} ${d.unit} from the back of the heel.`] });
    out.push({ title: 'Toe', time: est(k.toeRows, (S + k.toeEnd) / 2), lines: toeLines });
  } else {
    out.push({ title: 'Toe (from the tip)', time: est(k.toeRows, (S + k.toeEnd) / 2), lines: [`Cast on ${k.toeEnd} sts (a provisional or Turkish cast-on).`, `Increase 4 sts every round ${k.n2} times (→ ${n} sts), then every other round ${k.n1} times (→ ${S} sts). That's ${k.toeRows} rounds, about ${k.toeLen.toFixed(1)} ${d.unit}.`] });
    out.push({ title: 'Foot', time: est(k.footRows, S), lines: [`Knit ${k.footRows} rounds straight on ${S} sts, until the foot measures ${(d.sFoot - k.heelLen).toFixed(1)} ${d.unit} from the toe tip.`] });
    out.push({ title: 'Heel (short rows)', time: est(k.heelRows, n), lines: shortHeel });
    out.push({ title: 'Leg & cuff', time: est(k.legRows + k.ribRows, S), lines: [`Knit ${k.legRows} rounds straight on ${S} sts (leg ${d.sLeg} ${d.unit} including the rib).`, `Rib for ${k.ribRows} rounds (${d.sRib} ${d.unit}). Bind off loosely or with a stretchy bind-off.`] });
  }
  if (S < 16) warns.push('That is very few stitches for a sock — check the circumference and gauge.');
  if (k.footRows <= 0) warns.push('The foot is too short for the heel and toe at this gauge — increase the foot length.');
  if (d.sLeg < d.sRib) warns.push('The leg is shorter than the cuff ribbing.');
  out.push({ title: 'Make a pair', lines: ['Every figure is for one sock — work the second to match.'] });
  return { out, warns, g: k.g, r: k.r, body: S, pace, sock: true };
}
function sockSchematic(d) {
  const w = d.sCirc / 2, W = d.sFoot + 6, H = d.sLeg + w, sc = 300 / Math.max(W, H * .9);
  const x = v => 20 + v * sc, y = v => 20 + v * sc, k = `stroke="#222433" stroke-width="1.5" fill="#f3eee3" stroke-linejoin="round"`;
  const t = (px, py, s, a = 'middle') => `<text x="${px}" y="${py}" font-size="11" fill="#52584c" text-anchor="${a}" font-family="Instrument Sans,sans-serif">${s}</text>`;
  return `<svg viewBox="0 0 ${W * sc + 40} ${H * sc + 44}" class="chart" style="max-width:420px;margin:0 auto">
   <path d="M${x(0)} ${y(0)} H${x(w)} V${y(d.sLeg)} H${x(d.sFoot)} V${y(H)} H${x(0)}Z" ${k}/>
   <line x1="${x(0)}" y1="${y(d.sRib)}" x2="${x(w)}" y2="${y(d.sRib)}" stroke="#7c94f8" stroke-dasharray="4 4"/>
   ${t(x(w / 2), y(d.sRib) - 5, 'rib ' + d.sRib)}${t(x(w / 2), y(d.sLeg / 2) + 4, 'leg ' + d.sLeg)}${t(x(d.sFoot / 2 + w / 2), y(d.sLeg + w / 2) + 4, 'foot ' + d.sFoot + d.unit)}${t(x(w / 2), y(0) - 6, 'around ' + d.sCirc)}</svg>`;
}

function draftPlan(d) {
  if (isSock(d)) return sockPlan(d);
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
  return `<div class="card"><div class="head-row"><h2>${CONSTR[d.construction]}</h2><span class="pill blue">${P.body} ${P.sock ? 'sts around' : 'body sts'}</span></div>
    ${isSock(d) ? sockSchematic(d) : schematic(d)}</div>
    ${P.warns.map(w => `<div class="warn">${esc(w)}</div>`).join('')}
    <div class="card">${P.out.map(s => `<div class="step"><h3>${esc(s.title)}<em>${s.time || ''}</em></h3><ul>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      ${s.table ? `<table class="tbl"><tr><th>Inc round</th><th>Round #</th><th>Sts before</th><th>Sts after</th></tr>${s.table.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</table>` : ''}</div>`).join('')}
      ${P.pace ? `<div class="label">Time estimates use your pace so far: ${(P.pace).toFixed(2)} s per stitch.</div>` : '<div class="label">Knit and time a project to get time estimates here.</div>'}</div>`;
}

// the draft turned into project sections (rows + stitches per row), ready for the setup wizard
function draftSections(d) {
  if (isSock(d)) {
    const k = sockGeo(d), sec = (name, rows, a, b) => ({ ...wBlank(name), rows: rows || '', ...(a === b ? { stsMode: 'same', sts: a } : { stsMode: 'change', stsA: a, stsB: b }) });
    const leg = sec('Cuff & leg', k.ribRows + k.legRows, k.S, k.S), toe = sec('Toe', k.toeRows, k.S, k.toeEnd), foot = sec('Foot', k.footRows, k.S, k.S);
    if (k.c === 'sock-cd-flap') return [leg, sec('Heel', k.heelRows, k.n, k.n), foot, toe];
    if (k.c === 'sock-cd-short') return [leg, sec('Heel', k.heelRows, k.n, k.n), foot, toe];
    if (k.c === 'sock-cd-after') return [leg, foot, toe, sec('Heel', k.heelRows, k.S, k.toeEnd)];
    return [{ ...toe, stsA: k.toeEnd, stsB: k.S }, foot, sec('Heel', k.heelRows, k.n, k.n), leg];
  }
  const g = d.gs / (d.unit === 'cm' ? 10 : 4), r = d.gr / (d.unit === 'cm' ? 10 : 4);
  const body = rMult(2 * d.chest * g, 4), cuff = rEven(2 * d.cuff * g), arm = rEven(2 * d.arm * g), neck = rMult(2 * d.neck * g, 4);
  const ribRows = Math.round(d.rib * r), sleeveRows = Math.max(0, Math.round((d.sleeve - d.rib) * r)) + ribRows;
  const u = rEven(d.under * g), sleeveEnd = arm - u, totalEnd = body - 2 * u + 2 * sleeveEnd;
  const yokeRows = Math.round(d.yoke * r), bodyRows = Math.max(0, Math.round((d.length - d.yoke - d.rib) * r)) + ribRows;
  const sec = (name, rows, a, b) => ({ ...wBlank(name), rows: rows || '', ...(a === b || b == null ? { stsMode: 'same', sts: a || '' } : { stsMode: 'change', stsA: a, stsB: b }) });
  const sleeves = (a, b) => [sec('Sleeve 1', sleeveRows, a, b), sec('Sleeve 2', sleeveRows, a, b)];
  if (d.construction === 'drop') {
    const back = rEven(d.chest * g), c = rEven(d.cuff * g), a = rEven(d.arm * g), armRows = Math.round(d.armhole * r), toArm = Math.max(0, Math.round((d.length - d.armhole - d.rib) * r));
    const bodyR = ribRows + toArm + armRows;
    return [sec('Back', bodyR, back), sec('Front', bodyR, back), ...sleeves(c, a)];
  }
  if (d.construction === 'bu') return [sec('Body', bodyRows, body), ...sleeves(cuff, arm), sec('Yoke', yokeRows, totalEnd, neck)];
  return [sec('Yoke', yokeRows, neck, totalEnd), sec('Body', bodyRows, body), ...sleeves(sleeveEnd + u, cuff)];
}
function draftSaveAsProject() {
  const d = S.draft, u = d.unit;
  const gauge = { ...newGauge('Stockinette'), post: { s: String(d.gs), r: String(d.gr) }, pre: { s: '', r: '' } };
  WZ_SEED = { type: isSock(d) ? 'socks' : 'sweater', name: isSock(d) ? (d.construction === 'sock-tu' ? 'Sock (toe-up)' : 'Sock (cuff-down)') : CONSTR[d.construction] + ' sweater', unit: u, gauges: [gauge], basis: 'post', sections: draftSections(d).map(s => ({ ...s, work: isSock(d) ? (s.name === 'Heel' && d.construction !== 'sock-cd-after' ? 'flat' : 'round') : d.construction === 'drop' ? 'flat' : 'round' })) };
  location.hash = '#/setup/new';
}

// stitch counts from the current draft that are worth spreading evenly: [label, from, to]
function evenPresets(d) {
  const out = [];
  if (isSock(d)) {
    const k = sockGeo(d);
    // a one-round change to fit a stitch pattern repeat
    [6, 8, 10, 12].forEach(m => { const t = rMult(k.S, m); if (t !== k.S && t >= 8) out.push([`Fit a ${m}-stitch repeat`, k.S, t]); });
    return out;
  }
  const g = d.gs / (d.unit === 'cm' ? 10 : 4);
  const body = rMult(2 * d.chest * g, 4), cuff = rEven(2 * d.cuff * g), arm = rEven(2 * d.arm * g), neck = rMult(2 * d.neck * g, 4);
  const u = rEven(d.under * g), totalEnd = body - 2 * u + 2 * (arm - u);
  if (d.construction === 'circ-td') {
    const t = draftPlan(d).out.find(s => s.table);
    if (t) t.table.forEach(r => out.push([`Yoke increase round ${r[0]}`, r[2], r[3]]));
  } else if (d.construction !== 'drop') out.push([d.construction === 'bu' ? 'Yoke end → neck' : 'Neck → yoke end', d.construction === 'bu' ? totalEnd : neck, d.construction === 'bu' ? neck : totalEnd]);
  out.push(['Cuff → upper arm', cuff, arm]);
  return out;
}
function evenPresetsHTML(d) {
  return `<div class="label" style="margin-bottom:8px">From your draft — tap to fill in:</div><div class="chips">${evenPresets(d).map(([l, a, b]) => `<button class="chip" data-act="even-fill" data-a="${a}" data-b="${b}">${esc(l)} <small>${a} → ${b}</small></button>`).join('')}</div>`;
}
function evenOutputHTML() {
  const d = S.draft;
  return `<div style="margin-top:6px">${esc(evenSpread(+d.evenFrom, +d.evenTo))}</div>`;
}

function draftView() {
  if (!S.draft) S.draft = defaultDraft();
  const d = S.draft;
  const fields = FIELDS.filter(f => f[2].includes(d.construction)).map(([k, label]) => `<label class="field"><span>${label}${k === 'incRounds' ? '' : ' (' + d.unit + ')'}</span><input type="number" step="0.1" data-draft="${k}" value="${d[k]}"></label>`).join('');
  return `<header class="hd"><h1>Draft</h1><span class="date">Sweater &amp; sock maths</span></header>
    <div class="card"><div class="head-row"><h2>Setup</h2><div class="seg"><button class="${d.unit === 'cm' ? 'on' : ''}" data-act="unit" data-u="cm">cm</button><button class="${d.unit === 'in' ? 'on' : ''}" data-act="unit" data-u="in">in</button></div></div>
      <div class="field"><span>Garment</span><div class="seg"><button class="${isSock(d) ? '' : 'on'}" data-act="garment" data-g="sweater">Sweater</button><button class="${isSock(d) ? 'on' : ''}" data-act="garment" data-g="sock">Sock</button></div></div>
      <label class="field"><span>Construction</span><select data-draft="construction">${Object.entries(CONSTR).filter(([k]) => isSock(d) === k.startsWith('sock')).map(([k, v]) => `<option value="${k}" ${d.construction === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="two"><label class="field"><span>Stitches per ${d.unit === 'cm' ? '10 cm' : '4 in'}</span><input type="number" step="0.1" data-draft="gs" value="${d.gs}"></label>
      <label class="field"><span>Rows per ${d.unit === 'cm' ? '10 cm' : '4 in'}</span><input type="number" step="0.1" data-draft="gr" value="${d.gr}"></label></div>
      <div class="label" style="margin:2px 0 10px">${isSock(d) ? 'Sock measurements are finished: circumference is all the way around.' : 'Measurements are finished, laid flat — like a schematic.'}</div>
      ${isSock(d) ? `<div class="field"><span>Start from a shoe size (optional)</span><div class="two"><select data-draft="shoeSys">${Object.entries(SHOE_SYS).map(([k, v]) => `<option value="${k}" ${d.shoeSys === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select><input type="number" step="0.5" min="0" placeholder="Size" data-draft="shoeSize" value="${d.shoeSize || ''}"></div><div class="label" style="margin-top:6px">Fills in foot length and circumference — a typical foot, with a snug sock. Adjust them below to fit.</div></div>` : ''}
      <div class="two">${fields}</div></div>
    <div id="draft-out">${draftOutputHTML()}</div>
    <div class="card"><button class="tap" style="font-size:20px;padding:16px" data-act="draft-save">Save as project</button><div class="label" style="margin-top:10px">Opens the setup with these sections, row counts and your gauge filled in. Check it over, add yarn and needles, then save.</div></div>
    <div class="eyebrow">Even increase / decrease</div>
    <div class="card"><div id="even-presets">${evenPresetsHTML(d)}</div><div class="two"><label class="field"><span>Stitches now</span><input type="number" data-draft="evenFrom" value="${d.evenFrom}"></label><label class="field"><span>Stitches wanted</span><input type="number" data-draft="evenTo" value="${d.evenTo}"></label></div>
    <div id="even-out">${evenOutputHTML()}</div></div>`;
}
