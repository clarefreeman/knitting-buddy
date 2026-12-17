// ---------- knitting a project again ----------
// "Knit again" copies a project's setup into a new project. The two are linked (p.series is shared, p.run counts 1, 2, 3…, p.prev is the one
// it was copied from, and each section remembers its twin as s.prevId), so estimates can lean on the earlier knit and Stats can compare them.
const seriesBase = n => String(n || '').replace(/\s*·\s*knit \d+$/i, '');
const seriesRuns = p => (p.series ? S.projects.filter(x => x.series === p.series) : [p]).sort((a, b) => (a.run || 1) - (b.run || 1));

async function knitAgain(pid) {
  const src = getProject(pid); if (!src) return;
  if (!src.series) { src.series = src.id; src.run = src.run || 1; }
  const run = Math.max(...seriesRuns(src).map(x => x.run || 1)) + 1;
  const p = JSON.parse(JSON.stringify(src));
  Object.assign(p, { id: uid(), created: Date.now(), logs: [], name: `${seriesBase(src.name)} · knit ${run}`, series: src.series, run, prev: src.id, status: 'planned' });
  delete p.startDate; delete p.finishBy; delete p.estHours;
  const map = {};
  p.sections.forEach(s => { const nid = uid(); map[s.id] = nid; s.prevId = s.id; s.id = nid; delete s.finished; s.yarn = {}; (s.parts || []).forEach(pt => { delete pt.actual; }); });
  p.charts = (p.charts || []).map(ch => ({ ...ch, id: uid(), done: 0, col_: 0 }));
  for (const pat of p.patterns || []) { // the files live in IndexedDB, so each one is copied under a new id
    const old = pat.id; pat.id = uid(); pat.page = 1; pat.marks = {};
    if (pat.sp) { const sp = {}; Object.entries(pat.sp).forEach(([k, v]) => { if (map[k]) sp[map[k]] = v; }); pat.sp = sp; }
    if (pat.pg) { const pg = {}; Object.entries(pat.pg).forEach(([k, v]) => { if (map[k]) pg[map[k]] = v; }); pat.pg = pg; }
    try { const f = await idb.get(old); if (f) await idb.put(pat.id, f); } catch (e) {}
  }
  S.projects.push(p); save(); location.hash = '#/p/' + p.id;
}

const pctChange = (now, before) => before ? Math.round((now / before - 1) * 100) : null;
const chgText = c => c === null ? '' : c === 0 ? 'same' : `${Math.abs(c)}% ${c < 0 ? 'faster' : 'slower'}`;

// project page: this knit against the one before it
function seriesCompareHTML(p) {
  const pp = p.prev ? getProject(p.prev) : null; if (!pp) return '';
  const cur = prevTotals(p), prv = prevTotals(pp), st = stats(p), pst = stats(pp);
  const rows = p.sections.filter(s => prv[s.prevId]).map(s => {
    const a = cur[s.id], b = prv[s.prevId], pa = a.tr ? a.ts / a.tr : 0, pb = b.tr ? b.ts / b.tr : 0;
    const both = pa && pb, c = both ? pctChange(pa, pb) : null, timeOnly = !b.tr && !a.tr;
    const side = (x, pace) => x.sec ? `${fmtDur(x.sec)}${pace ? ' · ' + fmtDur(pace) + '/row' : ''}` : '–';
    return `<div class="cmp"><div><b>${s.finished ? '✓ ' : ''}${esc(s.name)}</b><span class="label">Before: ${side(b, pb)}</span><span class="label">Now: ${side(a, pa)}</span></div>
      <em class="${c === null ? '' : c < 0 ? 'good' : c > 0 ? 'slow' : ''}">${timeOnly ? '' : chgText(c)}</em></div>`;
  }).join('');
  const total = pctChange(st.avg, pst.avg);
  return `<div class="eyebrow">Compared with knit ${pp.run || 1}</div>
    <div class="card"><div class="trip"><div><b>${fmtDur(pst.totalSec)}</b><span>Last time</span></div><div><b>${fmtDur(st.totalSec)}</b><span>So far</span></div><div><b>${total === null ? '–' : (total > 0 ? '+' : '') + total + '<small>%</small>'}</b><span>Row pace</span></div></div>
    ${rows ? `<div class="cmps">${rows}</div>` : ''}
    <div class="label" style="margin-top:12px">Pace is seconds per row; a negative change is faster than last time. <a href="#/p/${pp.id}">Open knit ${pp.run || 1}</a></div></div>`;
}

// Stats tab: every project that has been knit more than once
function seriesStatsHTML() {
  const groups = {}; S.projects.forEach(p => { if (p.series) (groups[p.series] = groups[p.series] || []).push(p); });
  const list = Object.values(groups).filter(g => g.length > 1).map(g => g.sort((a, b) => (a.run || 1) - (b.run || 1)));
  if (!list.length) return '';
  return `<div class="eyebrow">Knit more than once</div>` + list.map(g => {
    const rows = g.map(p => { const st = stats(p); return { p, st, done: projStatus(p) === 'finished' }; }), mx = Math.max(1, ...rows.map(r => r.st.totalSec));
    return `<div class="card"><h2 style="margin-bottom:10px">${esc(seriesBase(g[0].name))}</h2><div class="kinds">${rows.map((r, i) => {
      const prev = i ? rows[i - 1] : null, c = prev ? pctChange(r.st.avg, prev.st.avg) : null;
      return `<a class="kind linkrow" href="#/p/${r.p.id}" style="text-decoration:none"><div><b>Knit ${r.p.run || 1}${r.done ? '' : ' · in progress'}</b><span class="label">${fmtNum(r.st.totalRows)} rows · ${r.st.avg ? fmtDur(r.st.avg) + '/row' : 'no pace yet'}${c !== null && c !== 0 ? ' · ' + chgText(c) + ' than knit ' + (prev.p.run || 1) : ''}</span><div class="bar" style="margin-top:6px"><i style="width:${r.st.totalSec / mx * 100}%"></i></div></div><b>${fmtDur(r.st.totalSec)}</b></a>`;
    }).join('')}</div></div>`;
  }).join('');
}
