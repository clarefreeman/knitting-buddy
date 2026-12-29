// ---------- store ----------
const KEY = 'knittingbuddy.v1';
const APP_VERSION = 184; // bump together with CACHE in sw.js, so the home screen shows which build this device is running
const uid = () => Math.random().toString(36).slice(2, 9);
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let S = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.projects) return s; } catch (e) {}
  return { projects: [], active: null, draft: null };
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
// A row can be flagged as a bind-off setup round ('bs') or a bind-off round ('bo'): it keeps its time, but stays out of the row counts and averages.
// While knitting, a.nk is the flag for the next Row done and a.fl maps tap number -> flag; saved sessions split those rows into their own log entries (log.kind).
const BKINDS = { bs: 'Bind-off setup round', bo: 'Bind-off round', co: 'Cast-on' };
// a.bt is the bind-off method chosen for the session; a.fb remembers it for each flagged tap (log.bt)
const BTYPES = { italian: 'Italian', jenny: "Jenny's", icelandic: 'Icelandic', pattern: 'In pattern', other: 'Other' };
// cast-on methods (a.ct while knitting); a flagged row's method is stored in log.bt whichever kind it is
const CTYPES = { italian: 'Italian', longtail: 'Long tail', german: 'German long tail', knitted: 'Knitted', cabled: 'Cabled', backward: 'Backward loop', provisional: 'Provisional', pickup: 'Pick up stitches', other: 'Other' };
// weaving in ends is a timed session of its own: it counts towards the time but is never a row
const KLABEL = { ...BKINDS, we: 'Weaving in ends' };
// a step's per-row instructions as ranges: rows 1-6 "Knit to end", row 7 "Increase by 2"
const rnGroups = rn => { const g = []; (rn || []).forEach((t, i) => { t = (t || '').trim(); if (!t) return; const l = g[g.length - 1]; if (l && l.t === t && l.b === i) l.b = i + 1; else g.push({ a: i + 1, b: i + 1, t }); }); return g; };
const methodsOf = k => k === 'co' ? CTYPES : BTYPES;
const tapRow = a => { if (a.we) return; a.taps.push(elapsed(a)); if (a.nk) { const i = a.taps.length - 1; (a.fl = a.fl || {})[i] = a.nk; (a.fb = a.fb || {})[i] = (a.nk === 'co' ? a.ct : a.bt) || ''; a.nk = ''; } };
const untapRow = a => { if (a.we) return; if (a.fl) delete a.fl[a.taps.length - 1]; if (a.fb) delete a.fb[a.taps.length - 1]; a.taps.pop(); };
const plainTaps = a => a.taps.length - (a.fl ? Object.keys(a.fl).filter(i => +i < a.taps.length).length : 0);
const getProject = id => S.projects.find(p => p.id === id);

// ---------- formatting ----------
function fmtDur(sec) {
  sec = Math.round(sec || 0);
  if (sec < 60) return sec + 's';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h > 0) return h + 'h' + String(m).padStart(2, '0') + 'm';
  return m + 'm ' + String(sec % 60).padStart(2, '0') + 's';
}
const fmtClock = sec => {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
};
const fmtNum = n => Math.round(n).toLocaleString();
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

// ---------- parsing the sections text ----------
// one per line: "Name, target rows, stitches per row"
function parseSections(text, existing = []) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map((line, i) => {
    const [name, rows, sts] = line.split(',').map(x => x.trim());
    const prev = existing.find(s => s.name === name);
    return { id: prev ? prev.id : uid(), name, target: parseInt(rows) || 0, sts: parseInt(sts) || 0 };
  });
}
const sectionsText = secs => secs.map(s => [s.name, s.target || '', s.sts || ''].join(', ').replace(/(, )+$/, '')).join('\n');

const TEMPLATES = {
  'Top-down raglan': 'Yoke, 60, 250\nBody, 140, 220\nLeft sleeve, 110, 60\nRight sleeve, 110, 60\nRibbing, 14, 220',
  'Seamless bottom-up': 'Body ribbing, 14, 220\nBody, 130, 220\nLeft sleeve, 110, 60\nRight sleeve, 110, 60\nYoke, 60, 250',
  'Flat pieces (drop shoulder)': 'Back, 160, 110\nFront, 160, 110\nLeft sleeve, 110, 60\nRight sleeve, 110, 60\nFinishing',
  'Custom': 'Section 1, 100\nSection 2, 100',
  'Cuff-down sock': 'Cuff & leg\nHeel\nFoot\nToe',
  'Toe-up sock': 'Toe\nFoot\nHeel\nLeg & cuff',
  'Bottom-up hat': 'Brim\nBody\nCrown',
  'Top-down hat': 'Crown\nBody\nBrim',
  'Triangle shawl': 'Cast-on\nBody\nBorder\nBind-off',
  'Scarf': 'Cast-on\nBody\nBind-off',
  'Mittens': 'Cuff\nHand\nThumb\nTop',
  'Blanket': 'Body\nBorder',
  'Blank': 'Section 1\nSection 2'
};
// kinds of project: what it's called, in the Unraveled cards and elsewhere, and the setup templates that go with it
const PTYPES = {
  sweater: { name: 'Sweater', noun: 'sweater', ph: 'e.g. Autumn Raglan', tpls: ['Top-down raglan', 'Seamless bottom-up', 'Flat pieces (drop shoulder)', 'Custom'] },
  socks: { name: 'Socks', noun: 'sock', ph: 'e.g. Cosy Socks', tpls: ['Cuff-down sock', 'Toe-up sock', 'Custom'] },
  hat: { name: 'Hat', noun: 'hat', ph: 'e.g. Slouchy Beanie', tpls: ['Bottom-up hat', 'Top-down hat', 'Custom'] },
  shawl: { name: 'Shawl', noun: 'shawl', ph: 'e.g. Crescent Shawl', tpls: ['Triangle shawl', 'Custom'] },
  scarf: { name: 'Scarf', noun: 'scarf', ph: 'e.g. Garter Scarf', tpls: ['Scarf', 'Custom'] },
  mittens: { name: 'Mittens', noun: 'mitten', ph: 'e.g. Fair Isle Mittens', tpls: ['Mittens', 'Custom'] },
  blanket: { name: 'Blanket', noun: 'blanket', ph: 'e.g. Baby Blanket', tpls: ['Blanket', 'Custom'] },
  other: { name: 'Something else', noun: 'project', ph: 'e.g. Market Bag', tpls: ['Blank', 'Custom'] }
};
// section parts: 'rows' (a block worked `times` times), 'every' (something on every Nth row: shaping, a cable, a pattern row; `times` times), 'again' (repeat the step before, `times` more times), 'length'
const plural = (n, w) => `${n} ${+n === 1 ? w : w + 's'}`;
const ordinal = n => { n = Math.round(+n); const m = n % 100; return n + (m >= 11 && m <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th'); };
const partTimes = pt => (pt && pt.type !== 'length' ? Math.max(1, Math.round(parseFloat(pt.times) || 1)) : 1);
const partPrev = (s, pt) => { const l = (s && s.parts) || []; let i = l.indexOf(pt) - 1; while (i >= 0 && l[i].type === 'again') i--; return i >= 0 && l.indexOf(pt) >= 0 ? l[i] : null; };
// rows a part takes; lenEst turns a "knit until" length into rows
function partCount(s, pt, lenEst) {
  const v = Math.round(parseFloat(pt.val) || 0);
  if (pt.type === 'rows' || pt.type === 'every' || pt.type === 'short') return v * partTimes(pt);
  if (pt.type === 'again') { const pr = partPrev(s, pt); return pr ? partCount(s, pr, lenEst) * partTimes(pt) : 0; }
  return lenEst ? lenEst(pt) : 0;
}
// the size of one pass, for "pass 2 of 3"
const partBlock = (s, pt, lenEst) => pt.type === 'again' ? (partPrev(s, pt) ? partCount(s, partPrev(s, pt), lenEst) : 0) : pt.type === 'length' ? 0 : Math.round(parseFloat(pt.val) || 0);
function partWhat(pt, unit, s) {
  const t = partTimes(pt), v = pt.val, tot = partCount(s, pt);
  if (pt.type === 'rows') return t > 1 ? `${plural(v, 'row')} × ${t} (${plural(tot, 'row')})` : plural(v, 'row');
  if (pt.type === 'short') return `Short Rows (${plural(tot, 'row')})`;
  if (pt.type === 'every') return `${+v === 1 ? 'Every row' : 'Every ' + ordinal(v) + ' row'} × ${t} (${plural(tot, 'row')})`;
  if (pt.type === 'again') { const pr = partPrev(s, pt); return `Repeat the step before ×${t}${tot ? ` (${plural(tot, 'row')})` : ''}`; }
  return `until ${pt.from === 'start' ? 'the section measures ' : ''}${v} ${unit || 'cm'}`;
}
const ptype = p => PTYPES[(p && p.type) || 'sweater'] || PTYPES.other;

// ---------- project status ----------
const STATUSES = [['planned', 'Planned', 'gray'], ['progress', 'In progress', ''], ['hold', 'On hold', 'blue'], ['finished', 'Finished', 'green'], ['frogged', 'Frogged', 'pink']];
// an explicit status wins; projects made before statuses existed are worked out from their progress
function projStatus(p) {
  if (p.status) return p.status;
  const s = stats(p); return s.pct >= 1 ? 'finished' : s.totalRows ? 'progress' : 'planned';
}
const statusPill = p => { const k = projStatus(p), x = STATUSES.find(s => s[0] === k) || STATUSES[0]; return `<span class="pill ${x[2]}">${x[1]}</span>`; };
const statusRank = p => STATUSES.findIndex(s => s[0] === projStatus(p));
// starting to knit a planned or paused project makes it "in progress"
function bumpStatus(p) { if (p && (p.status === 'planned' || p.status === 'hold')) p.status = 'progress'; }

// ---------- stitch types (per section) ----------
const KINDS = [['rib', 'Ribbing'], ['stock', 'Stockinette'], ['color', 'Colorwork'], ['dk', 'Double knitting'], ['pattern', 'In pattern'], ['cast', 'Cast-on / bind-off']];
// cast-on / bind-off time counts towards the total, but never towards a pace average
const isCast = (p, sid) => { const s = p.sections.find(x => x.id === sid); return !!s && s.kind === 'cast'; };
const kindName = k => (KINDS.find(x => x[0] === k) || [0, 'Not set'])[1];
// arr: [{l, s}] log entries with their section. Returns one row per stitch type (plus "not set" when mixed in), and the overall figures.
function kindSummary(arr) {
  const grp = {}, add = (k, x) => { const g = grp[k] = grp[k] || { k, sec: 0, rows: 0, ts: 0, tr: 0, ss: 0, st: 0 }; g.sec += x.l.sec; g.rows += x.l.rows; if (x.l.rows > 0 && x.l.sec > 0 && x.s.kind !== 'cast') { g.ts += x.l.sec; g.tr += x.l.rows; if (x.s.sts) { g.ss += x.l.sec; g.st += lsts(x.s, x.l); } } };
  arr.forEach(x => { add(x.s.kind || '', x); add('*', x); });
  const fin = g => g && ({ ...g, avg: g.tr ? g.ts / g.tr : 0, perSt: g.st ? g.ss / g.st : 0 });
  const all = fin(grp['*']);
  const rows = [...KINDS.map(k => k[0]), ''].map(k => fin(grp[k])).filter(g => g && (g.rows || g.sec));
  return { all, rows, anySet: rows.some(g => g.k) };
}
// flat vs in the round: a second per-section setting. KW is the filter chosen on the breakdown cards.
let KW = 'all';
const WORK = [['flat', 'Flat'], ['round', 'In the round'], ['dpn', 'DPNs'], ['magic', 'Magic loop']];
const WORKL = { flat: 'flat', round: 'in the round', dpn: 'on DPNs', magic: 'with magic loop' };
function kindHTML(arr, hint) {
  const hasW = arr.some(x => x.s.work), all0 = arr;
  if (KW !== 'all') arr = arr.filter(x => x.s.work === KW);
  const seg = hasW ? `<div class="seg kseg" style="margin-bottom:14px">${[['all', 'All'], ...WORK].map(([v, l]) => `<button class="${KW === v ? 'on' : ''}" data-kw="${v}">${l}</button>`).join('')}</div>` : '';
  if (hasW && !arr.length) return seg + `<div class="label">Nothing logged ${WORKL[KW] || KW} yet.</div>`;
  const ks = kindSummary(arr); if (!ks.all) return '';
  if (!ks.anySet) return seg + `<div class="label">${hint}</div>`;
  const mx = Math.max(1, ...ks.rows.map(g => g.avg));
  return seg + `<div class="kinds"><div class="kind all"><div><b>Overall</b><span class="label">${fmtNum(ks.all.rows)} rows · ${fmtDur(ks.all.sec)}</span></div><b>${ks.all.avg ? fmtDur(ks.all.avg) + '/row' : '–'}</b></div>
    ${ks.rows.map(g => `<div class="kind"><div><b>${kindName(g.k)}</b><span class="label">${g.k === 'cast' ? 'Not in the averages' : `${fmtNum(g.rows)} rows · ${fmtDur(g.sec)}${g.perSt ? ' · ' + (g.perSt).toFixed(2) + ' s/st' : ''}`}</span>${g.k === 'cast' ? '' : `<div class="bar" style="margin-top:6px"><i style="width:${g.avg / mx * 100}%"></i></div>`}</div><b>${g.k === 'cast' ? fmtDur(g.sec) : g.avg ? fmtDur(g.avg) + '/row' : '–'}</b></div>`).join('')}</div>`;
}

// ---------- bind-off and cast-on time ----------
// stitches on the needle when a section is cast on (where it starts) or bound off (where it ends); else its per-row count
const coSts = s => (s && ((s.prof && s.prof.length && s.prof[0][1]) || (s.stsMode === 'change' && s.stsA) || s.sts)) || 0;
const boSts = s => (s && ((s.prof && s.prof.length && s.prof[s.prof.length - 1][2]) || (s.stsMode === 'change' && s.stsB) || s.sts)) || 0;
// ---------- stitches row by row ----------
// A section that gains or loses stitches keeps a shape, s.prof = [[rows, from, to, jumps]]: each stretch runs from `from` to `to` sts in `jumps`
// equal steps (one per row for a gradual change; one per pass for "every Nth row"). A row is worked on the stitches on the needle when it starts.
// Without a shape a section falls back to one average (s.sts) for every row.
function profCum(prof, r) {
  let tot = 0, left = r;
  for (const [n, a, b, k0] of prof) {
    if (left <= 0) break; if (!(n > 0)) continue;
    const k = Math.max(1, Math.round(k0) || 1), B = n / k, dd = (b - a) / k, m = Math.min(left, n), j = Math.min(k, Math.floor(m / B + 1e-9)), rest = m - j * B;
    tot += B * (j * a + dd * j * (j - 1) / 2) + (rest > 1e-9 ? rest * (a + j * dd) : 0); left -= m;
  }
  return left > 0 && prof.length ? tot + left * prof[prof.length - 1][2] : tot;
}
// stitches worked in `rows` rows of a section, starting after `off` rows
const secSts = (s, off, rows) => s && s.prof && s.prof.length ? profCum(s.prof, off + rows) - profCum(s.prof, off) : rows * ((s && s.sts) || 0);
const SECP = new WeakMap(), OFFC = new WeakMap();
function projOfSec(s) { let p = SECP.get(s); if (p && p.sections.includes(s)) return p; p = S.projects.find(q => q.sections.includes(s)); if (p) SECP.set(s, p); return p; }
// how many rows of its section were already knitted before each log (so a session is counted on the stitches it really covered)
function logOffs(p) {
  const sig = p.logs.length + ':' + p.logs.reduce((a, l) => a + (l.rows || 0) * 7 + (l.start % 997), 0), c = OFFC.get(p); if (c && c.sig === sig) return c.m;
  const m = new Map(), run = {}; [...p.logs].sort((a, b) => a.start - b.start).forEach(l => { if (l.kind) return; m.set(l, run[l.sid] || 0); run[l.sid] = (run[l.sid] || 0) + (l.rows || 0); });
  OFFC.set(p, { sig, m }); return m;
}
// stitches worked in one log entry
function lsts(s, l) { if (!s || l.kind) return 0; if (!(s.prof && s.prof.length)) return l.rows * (s.sts || 0); const p = projOfSec(s); return p ? secSts(s, logOffs(p).get(l) || 0, l.rows) : l.rows * (s.sts || 0); }
// seconds per stitch for one method, from every such round logged in any project (setup round and bind-off round kept apart)
function methodRate(bt, cast) {
  const r = { bs: { sec: 0, st: 0 }, bo: { sec: 0, st: 0 }, co: { sec: 0, st: 0 } };
  S.projects.forEach(q => q.logs.forEach(l => {
    if (!l.kind || l.kind === 'we' || (l.kind === 'co') !== !!cast || (l.bt || '') !== bt || !(l.sec > 0 && l.rows > 0)) return;
    const n = (cast ? coSts : boSts)(q.sections.find(x => x.id === l.sid)); if (n) { r[l.kind].sec += l.sec; r[l.kind].st += l.rows * n; }
  }));
  const f = k => r[k].st ? r[k].sec / r[k].st : 0;
  return { bo: f('bo'), bs: f('bs'), co: f('co') };
}
// the same bind-off and cast-on totals for any list of log entries (the Stats page uses it for a day, week or month)
function castTotals(logs, secs) {
  const special = {}, byType = {}, byCast = {};
  logs.forEach((l, i) => { if (!l.kind || l.kind === 'we') return; const n = secs && secs[i] ? (l.kind === 'co' ? coSts : boSts)(secs[i]) : 0; const add = (o, k) => { const x = o[k] = o[k] || { sec: 0, rows: 0, st: 0 }; x.sec += l.sec; x.rows += l.rows; x.st += l.rows * n; return x; }; add(special, l.kind); const bk = l.kind === 'co' ? byCast : byType; add(bk[l.bt || ''] = bk[l.bt || ''] || {}, l.kind); });
  return { special, byType, byCast };
}
// seconds per stitch for every method you have data for, across all projects: what the section estimates use
function castRatesHTML() {
  const rows = [];
  [[BTYPES, false, 'bind-off'], [CTYPES, true, 'cast-on']].forEach(([names, cast, label]) => Object.entries(names).forEach(([k, n]) => {
    const r = methodRate(k, cast), t = cast ? r.co : r.bo + r.bs; if (t) rows.push(`<div class="kind"><div><b>${n} ${label}</b><span class="label">${cast ? '' : (r.bs ? 'setup round + bind-off round' : 'bind-off round')}${cast ? 'per stitch' : ''}</span></div><b>${t.toFixed(2)} s/st</b></div>`);
  }));
  return rows.length ? `<div class="eyebrow" style="margin:16px 0 6px">Time per stitch, all projects</div><div class="kinds">${rows.join('')}</div>` : '';
}

// time still to come for a section's bind-off and cast-on: stitches x the method's rate, for whichever part isn't logged yet
function castEstimates(p, s, rowsDone) {
  const out = { bo: 0, boNote: '', co: 0, coNote: '' }; if (s.finished) return out;
  const has = (k, sid) => p.logs.some(l => l.sid === s.id && l.kind === k);
  if (s.bo) {
    const n = boSts(s), name = BTYPES[s.bt || ''] || 'bind-off';
    if (!n) out.boNote = "Add this section's stitch count to include its bind-off in the estimate.";
    else { const r = methodRate(s.bt || '', false); out.bo = n * ((has('bo') ? 0 : r.bo) + (has('bs') ? 0 : r.bs)); if (!r.bo && !has('bo')) out.boNote = `No ${name} bind-off logged yet, so it isn't in the estimate.`; }
  }
  if (s.co && !has('co') && !(rowsDone > 0)) {
    const n = coSts(s), name = CTYPES[s.ct || ''] || 'cast-on';
    if (!n) out.coNote = "Add this section's stitch count to include its cast-on in the estimate.";
    else { const r = methodRate(s.ct || '', true); out.co = n * r.co; if (!r.co) out.coNote = `No ${name} cast-on logged yet, so it isn't in the estimate.`; }
  }
  return out;
}

// ---------- stats ----------
// time and timed rows per section of a project, for comparing one knit with the next (src 'set' entries carry no time)
function prevTotals(pp) {
  const t = {}; if (!pp) return t;
  pp.sections.forEach(s => { t[s.id] = { sec: 0, rows: 0, ts: 0, tr: 0, cast: s.kind === 'cast' }; });
  pp.logs.forEach(l => { const x = t[l.sid]; if (!x || l.kind) return; x.sec += l.sec; x.rows += l.rows; if (l.rows > 0 && l.sec > 0) { x.ts += l.sec; x.tr += l.rows; } });
  return t;
}
// Seconds per stitch from everything you've logged in every project, split by stitch type and flat / in the round.
// A row's time is its stitches x this rate, so a 15-stitch band and a 220-stitch body are never treated alike.
// Looks for the most specific group with enough stitches behind it, then widens: type + flat/round, type, flat/round, everything.
function paceRates() {
  const g = {}, add = (k, sec, st) => { const x = g[k] = g[k] || { sec: 0, st: 0 }; x.sec += sec; x.st += st; };
  S.projects.forEach(q => q.logs.forEach(l => {
    if (l.kind || !(l.rows > 0 && l.sec > 0)) return;
    const s = q.sections.find(x => x.id === l.sid); if (!s || !s.sts || s.kind === 'cast') return;
    const st = lsts(s, l); add((s.kind || '') + '|' + (s.work || ''), l.sec, st); add((s.kind || '') + '|', l.sec, st); add('|' + (s.work || ''), l.sec, st); add('|', l.sec, st);
  }));
  const MIN = 500, wl = WORKL;
  return s => {
    if (!s || !s.sts || s.kind === 'cast') return null;
    const tries = [[(s.kind || '') + '|' + (s.work || ''), [s.kind && kindName(s.kind).toLowerCase(), s.work && wl[s.work]].filter(Boolean).join(', ')], [(s.kind || '') + '|', s.kind && kindName(s.kind).toLowerCase()], ['|' + (s.work || ''), s.work && wl[s.work]], ['|', 'overall']];
    for (const [k, name] of tries) if (name && g[k] && g[k].st >= MIN) return { rate: g[k].sec / g[k].st, basis: name };
    return null;
  };
}
function stats(p) {
  const rateOf = paceRates();
  const prevP = p.prev ? getProject(p.prev) : null, prevT = prevTotals(prevP); let prevUsed = false;
  const sec = {}, rows = {}, timedSec = {}, timedRows = {}, timedSts = {};
  p.sections.forEach(s => { sec[s.id] = 0; rows[s.id] = 0; timedSec[s.id] = 0; timedRows[s.id] = 0; timedSts[s.id] = 0; });
  let totalSec = 0, totalRows = 0, tS = 0, tR = 0; const special = {}, byType = {}, byCast = {}, castIds = new Set(p.sections.filter(s => s.kind === 'cast').map(s => s.id));
  p.logs.forEach(l => {
    if (!(l.sid in sec)) return;
    if (l.kind === 'we') { sec[l.sid] += l.sec; totalSec += l.sec; const w = special.we = special.we || { sec: 0, rows: 0, st: 0 }; w.sec += l.sec; w.rows++; return; } // weaving in ends: time counts, nothing else does
    if (l.kind) { sec[l.sid] += l.sec; totalSec += l.sec; const sc = p.sections.find(q => q.id === l.sid), nst = l.rows * ((l.kind === 'co' ? coSts : boSts)(sc) || 0), x = special[l.kind] = special[l.kind] || { sec: 0, rows: 0, st: 0 }; x.sec += l.sec; x.rows += l.rows; x.st += nst; const bk = l.kind === 'co' ? byCast : byType, y = bk[l.bt || ''] = bk[l.bt || ''] || {}, z = y[l.kind] = y[l.kind] || { sec: 0, rows: 0, st: 0 }; z.sec += l.sec; z.rows += l.rows; z.st += nst; return; } // bind-off rounds: time counts, rows and averages don't
    sec[l.sid] += l.sec; rows[l.sid] += l.rows; totalSec += l.sec; totalRows += l.rows;
    if (l.rows > 0 && l.sec > 0) { timedSec[l.sid] += l.sec; timedRows[l.sid] += l.rows; timedSts[l.sid] += lsts(p.sections.find(q => q.id === l.sid), l); if (!castIds.has(l.sid)) { tS += l.sec; tR += l.rows; } }
  });
  // seconds per stitch across sections with known stitches/row
  let ps = 0, pst = 0;
  p.sections.forEach(s => { if (s.sts && timedRows[s.id] && s.kind !== 'cast') { ps += timedSec[s.id]; pst += timedSts[s.id]; } });
  const secPerStitch = pst ? ps / pst : 0;
  const avg = tR ? tS / tR : 0;
  let remaining = 0, targetRows = 0, doneCapped = 0, workTotal = 0, workDone = 0, missing = false, manual = 0; const skipped = [];
  const per = p.sections.map(s => {
    const avgS = timedRows[s.id] ? timedSec[s.id] / timedRows[s.id] : 0;
    const fin = !!s.finished, left = fin ? 0 : Math.max(0, s.target - rows[s.id]);
    const pv = prevT[s.prevId], avgPrev = pv && pv.tr ? pv.ts / pv.tr : 0;
    // lean on the previous knit until this one has a few timed rows of its own
    const mdl = rateOf(s); let rowSec, basis;
    // a shaped section is paced by the stitches still to knit, not by its average row
    const shaped = !!(s.prof && s.prof.length), perRow = shaped && left ? secSts(s, rows[s.id], left) / left : (s.sts || 0), perSt = timedSts[s.id] ? timedSec[s.id] / timedSts[s.id] : 0, ownRow = shaped && perSt ? perSt * perRow : avgS;
    if (timedRows[s.id] >= 8 && avgS) { rowSec = ownRow; basis = 'your pace on this section'; }
    else if (avgPrev) { rowSec = avgPrev; basis = 'the previous knit'; }
    else if (timedRows[s.id] >= 3 && avgS) { rowSec = ownRow; basis = 'your pace so far on this section'; }
    else if (mdl) { rowSec = perRow * mdl.rate; basis = `${shaped ? '~' : ''}${Math.round(perRow)} sts × your ${mdl.basis} rate`; }
    else if (avgS) { rowSec = ownRow; basis = 'your pace on this section'; }
    else if (s.sts && secPerStitch) { rowSec = perRow * secPerStitch; basis = 'this project\'s stitch rate'; }
    else { rowSec = avg; basis = avg ? 'the project\'s average row' : ''; }
    if (avgPrev && !(timedRows[s.id] >= 8 && avgS) && s.target && left) prevUsed = true;
    const ce = castEstimates(p, s, rows[s.id]), est = left * rowSec + (s.target ? ce.bo + ce.co : 0);
    if (s.target) { targetRows += s.target; doneCapped += fin ? s.target : Math.min(rows[s.id], s.target); remaining += est; const wt = rowSec || (s.sts ? s.sts * (secPerStitch || 1) : avg || 1); workTotal += s.target * wt; workDone += (fin ? s.target : Math.min(rows[s.id], s.target)) * wt; if (left && !rowSec) missing = true; }
    if (!s.target) { if (s.estH > 0) { manual++; remaining += fin ? 0 : Math.max(0, s.estH * 3600 - sec[s.id]); } else if (prevT[s.prevId] && prevT[s.prevId].sec > 0 && s.kind !== 'cast') { manual++; remaining += fin ? 0 : Math.max(0, prevT[s.prevId].sec - sec[s.id]); if (!fin) prevUsed = true; } else if (s.kind !== 'cast' && !fin) skipped.push(s.name); }
    return { s, sec: sec[s.id], rows: rows[s.id], avg: avgS, left, est, basis, boEst: s.target ? ce.bo : 0, coEst: s.target ? ce.co : 0, boNote: ce.boNote, coNote: ce.coNote, pct: s.target ? (fin ? 1 : Math.min(1, rows[s.id] / s.target)) : 0, finished: fin };
  });
  return { special, byType, byCast, totalSec, totalRows, avg, secPerStitch, per, remaining, targetRows, pct: targetRows ? doneCapped / targetRows : 0, wpct: workTotal ? workDone / workTotal : 0, wp: workTotal ? workDone / workTotal : (targetRows ? doneCapped / targetRows : 0), projected: totalSec + remaining, missing, manual, skipped, prevUsed, prevP };
}
function allTimePace() {
  let s = 0, st = 0;
  S.projects.forEach(p => { const x = stats(p); if (x.secPerStitch) { s += 1; st += x.secPerStitch; } });
  return s ? st / s : 0;
}
const sessionPoints = p => p.logs.filter(l => l.rows > 0 && l.sec > 0 && !isCast(p, l.sid) && !l.kind).sort((a, b) => a.start - b.start).map(l => l.sec / l.rows);

// ---------- charts ----------
function areaChart(vals, { w = 520, h = 120, color = '#7c94f8', dot = true, id = 'g' } = {}) {
  if (vals.length < 2) return `<div class="label" style="padding:18px 0">Log a couple of sessions to see your pace.</div>`;
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pad = 8;
  const pts = vals.map((v, i) => [pad + i * (w - 2 * pad) / (vals.length - 1), h - pad - 14 - (v - min) / span * (h - 2 * pad - 30)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const last = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${line} L${last[0]} ${h} L${pts[0][0]} ${h}Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${dot ? `<circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="${color}"/>` : ''}</svg>`;
}
function spark(vals, color = '#367272', fill = '') {
  if (vals.length < 2) return '<svg class="chart" viewBox="0 0 200 50" style="height:46px"></svg>';
  const w = 200, h = 50, min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [4 + i * (w - 8) / (vals.length - 1), h - 6 - (v - min) / span * (h - 14)]);
  const ln = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="height:46px">${fill ? `<path d="${ln} L${pts[pts.length - 1][0]} ${h} L${pts[0][0]} ${h} Z" fill="${fill}"/>` : ''}<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------- sample data ----------
function makeSample() {
  const secs = parseSections(TEMPLATES['Top-down raglan']);
  const p = { id: uid(), name: 'Autumn Raglan (sample)', type: 'sweater', created: Date.now() - 40 * 864e5, sections: secs, logs: [], estHours: 9, unit: 'cm', gaugeBasis: 'post', size: 'M (chest 96 cm)', sizeIdx: 2, yarnUnit: 'g' };
  // materials, so the Details page, Unraveled cards and print sheet have something to show
  const gSt = { id: uid(), name: 'Stockinette', type: 'Stockinette', pre: { s: '19', r: '27' }, post: { s: '20', r: '28' } };
  const gCw = { id: uid(), name: 'Colorwork', type: 'Colorwork', pre: { s: '21', r: '29' }, post: { s: '22', r: '30' } };
  p.gauges = [gSt, gCw]; p.patternGauge = { s: '22', r: '30', note: 'over stockinette, after blocking' };
  const yMain = { id: uid(), name: 'Cascade 220 · Heather Grey', weight: 'Worsted', fibre: '100% wool', skein: '100', yds: '201' }, yCon = { id: uid(), name: 'Cascade 220 · Cream (contrast)', weight: 'Worsted', fibre: '100% wool', skein: '100', yds: '201' };
  p.yarns = [yMain, yCon];
  const n40 = { id: uid(), mm: '4.0', type: 'Circular', len: '80', note: 'body & yoke' }, n35 = { id: uid(), mm: '3.5', type: 'Circular', len: '40', note: 'ribbing & sleeves' };
  p.needles = [n40, n35];
  const [yoke, body, lSl, rSl, rib] = secs;
  Object.assign(yoke, { kind: 'color', work: 'round', gid: gCw.id, needleId: n40.id, yarn: { [yMain.id]: '90', [yCon.id]: '55' }, note: 'Colourwork chart rows 1–24, then 6 plain rounds.\nKeep the contrast yarn loose across the back.' });
  Object.assign(body, { kind: 'stock', work: 'round', gid: gSt.id, needleId: n40.id, yarn: { [yMain.id]: '320' }, mode: 'steps', parts: [{ type: 'rows', val: 8, note: 'hem rib' }, { type: 'length', val: 32, note: 'stockinette until the body measures 32 cm' }] });
  [lSl, rSl].forEach(s => Object.assign(s, { kind: 'stock', work: 'round', gid: gSt.id, needleId: n35.id, yarn: { [yMain.id]: '105' } }));
  lSl.note = 'Decrease every 6th round. Try it on before the cuff.';
  Object.assign(rib, { kind: 'rib', work: 'round', needleId: n35.id, yarn: { [yMain.id]: '35' }, note: '1×1 twisted rib.' });
  const order = [secs[4], secs[1], secs[2], secs[3], secs[0]]; // ribbing, body, sleeves, yoke
  const doneAt = { [secs[0].id]: 0.5 };
  let day = 38, oi = 0, done = 0;
  while (oi < order.length && day > 1) {
    const s = order[oi], goal = s.target * (doneAt[s.id] ?? 1);
    const rows = Math.min(Math.ceil(10 + Math.random() * 30), goal - done);
    if (rows <= 0) { oi++; done = 0; continue; }
    const learn = 1.15 - 0.2 * (38 - day) / 38; // gets faster
    const secPerRow = s.sts * 0.62 * learn * (0.9 + Math.random() * 0.25);
    const hour = Math.random() < .7 ? 19 + Math.floor(Math.random() * 3) : 8 + Math.floor(Math.random() * 10);
    const start = new Date(Date.now() - day * 864e5); start.setHours(hour, Math.floor(Math.random() * 50), 0, 0);
    p.logs.push({ id: uid(), sid: s.id, start: +start, sec: Math.round(rows * secPerRow), rows, src: Math.random() < .5 ? 'taps' : 'timer' });
    done += rows; day -= Math.random() < .55 ? 1 : 2;
    if (Math.random() < .12) day -= 3;
  }
  // time-only sections: cast-on / bind-off (kept out of the averages) and finishing, which has a time guess instead of a row count
  const cast = { id: uid(), name: 'Cast-on & bind-off', target: 0, sts: 0, kind: 'cast', work: 'round' }, ends = { id: uid(), name: 'Weaving in ends', target: 0, sts: 0, estH: 1.5, note: 'Block before sewing down the neckband.' };
  p.sections.push(cast, ends);
  const castStart = new Date(Date.now() - 39 * 864e5); castStart.setHours(20, 10, 0, 0);
  p.logs.push({ id: uid(), sid: cast.id, start: +castStart, sec: 1260, rows: 0, src: 'manual' });
  // dates, and what was on while knitting
  const first = Math.min(...p.logs.map(l => l.start)), ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  p.startDate = ymd(first); p.finishBy = ymd(Date.now() + 14 * 864e5);
  if (typeof mediaResolve === 'function') {
    const m = [mediaResolve('The Great British Bake Off', 'watch'), mediaResolve('Pride and Prejudice', 'book', 'Jane Austen'), mediaResolve('Lo-fi beats', 'music'), mediaResolve('Reply All', 'pod')];
    p.logs.forEach(l => { if (l.sid !== cast.id && Math.random() < .8) l.media = m[Math.floor(Math.random() * m.length)]; });
  }
  return p;
}

// keep the selected pill of a scrolling .seg bar in view after the page is redrawn
function centerSegs(root = document) {
  root.querySelectorAll('.seg').forEach(sg => { const b = sg.querySelector('button.on'); if (!b || sg.scrollWidth <= sg.clientWidth + 2) return;
    sg.scrollLeft += b.getBoundingClientRect().left - sg.getBoundingClientRect().left - (sg.clientWidth - b.offsetWidth) / 2; });
}
