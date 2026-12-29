// ---------- printable notes: a black-and-white, letter-size sheet (print it, or "Save as PDF" from the print dialog) ----------
const NP = { empty: true, details: true, lines: true };

function npGauge(p) {
  const per = p.unit === 'in' ? '4 in' : '10 cm', pick = (g, k) => (p.gaugeBasis === 'pre' ? (parseFloat(g.pre[k]) || parseFloat(g.post[k])) : (parseFloat(g.post[k]) || parseFloat(g.pre[k]))) || 0;
  return (p.gauges || []).map(g => ({ g, s: pick(g, 's'), r: pick(g, 'r') })).filter(x => x.s || x.r)
    .map(x => `${esc(x.g.name || x.g.type || 'Swatch')}: ${x.s ? x.s + ' sts' : ''}${x.s && x.r ? ' × ' : ''}${x.r ? x.r + ' rows' : ''} per ${per}`);
}
function npSectionMeta(p, s) {
  const needle = (p.needles || []).find(n => n.id === s.needleId), bits = [];
  if (s.target) bits.push(`${fmtNum(s.target)} rows`);
  else if (s.mode === 'length' && s.length) bits.push(`${s.length} ${p.unit || 'cm'}`);
  if (s.sts) bits.push(`${Math.round(s.sts)} sts`);
  if (needle && parseFloat(needle.mm)) bits.push(`${needle.mm} mm${needle.type ? ' ' + needle.type.toLowerCase() : ''}`);
  if (s.kind) bits.push(kindName(s.kind));
  if (s.work) bits.push(WORKL[s.work] || s.work);
  return bits.join(' · ');
}
function npPart(p, s, pt) {
  const t = partTimes(pt), tot = partCount(s, pt), n = (pt.note ? ' — ' + esc(pt.note) : '') + (pt.rn && pt.rn.some(Boolean) ? ' — ' + rnGroups(pt.rn).map(g => `${g.a === g.b ? 'row ' + g.a : 'rows ' + g.a + '–' + g.b}: ${esc(g.t)}`).join('; ') : '');
  if (pt.type === 'rows') return (t > 1 ? `${plural(fmtNum(pt.val), 'row')}, worked ${t} times (${plural(fmtNum(tot), 'row')})` : plural(fmtNum(pt.val), 'row')) + n;
  if (pt.type === 'short') return `short rows (${plural(fmtNum(tot), 'row')})` + n;
  if (pt.type === 'every') return `${+pt.val === 1 ? 'every row' : 'every ' + ordinal(pt.val) + ' row'}, ${t} ${t === 1 ? 'time' : 'times'} (${plural(fmtNum(tot), 'row')})` + n;
  if (pt.type === 'again') return `repeat the step before ${t} more ${t === 1 ? 'time' : 'times'} (${plural(fmtNum(tot), 'row')})` + n;
  return `until ${pt.from === 'start' ? 'the section measures ' : ''}${pt.val} ${p.unit || 'cm'}` + n;
}

function notesView(p) {
  if (typeof infoEnsure === 'function') infoEnsure(p);
  const t = ptype(p), when = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const secs = p.sections.filter(s => NP.empty || s.note || (s.parts || []).length);
  const gauges = npGauge(p), yarns = (p.yarns || []).filter(y => y.name), needles = [...new Set((p.needles || []).filter(n => parseFloat(n.mm)).map(n => n.mm + ' mm' + (n.type ? ' ' + n.type.toLowerCase() : '')))];
  const details = NP.details && (gauges.length || yarns.length || needles.length || p.size) ? `<div class="np-details">
    ${p.size ? `<div><b>Size</b><span>${esc(p.size)}</span></div>` : ''}
    ${gauges.length ? `<div><b>Gauge</b><span>${gauges.join('<br>')}</span></div>` : ''}
    ${needles.length ? `<div><b>Needles</b><span>${needles.join(' · ')}</span></div>` : ''}
    ${yarns.length ? `<div><b>Yarn</b><span>${yarns.map(y => esc(y.name) + (yarnDesc(y) ? ` (${esc(yarnDesc(y))})` : '') + ((y.held || []).length ? ' — held with ' + y.held.map(id => esc(((p.yarns || []).find(x => x.id === id) || {}).name || 'another yarn')).join(', ') : '')).join('<br>')}</span></div>` : ''}</div>` : '';
  const body = secs.map((s, i) => `<section class="np-sec"><div class="np-head"><h2>${i + 1}. ${esc(s.name)}${s.finished ? ' ✓' : ''}</h2><span>${esc(npSectionMeta(p, s))}</span></div>
    ${(s.parts || []).length ? `<ul class="np-parts">${s.parts.map(pt => `<li><i></i>${npPart(p, s, pt)}</li>`).join('')}</ul>` : ''}
    ${s.note ? `<div class="np-note">${esc(s.note)}</div>` : ''}
    ${NP.lines ? `<div class="np-lines">${'<i></i>'.repeat(s.note ? 2 : 4)}</div>` : ''}</section>`).join('');
  return `<div class="np-controls">
      <a class="back" href="#/p/${p.id}">‹ ${esc(p.name)}</a>
      <header class="hd"><h1>Print notes</h1></header>
      <div class="card">
        <label class="np-opt"><input type="checkbox" data-np="empty" ${NP.empty ? 'checked' : ''}> Include sections with no notes</label>
        <label class="np-opt"><input type="checkbox" data-np="details" ${NP.details ? 'checked' : ''}> Include gauge, needles and yarn</label>
        <label class="np-opt"><input type="checkbox" data-np="lines" ${NP.lines ? 'checked' : ''}> Add lined space to write in</label>
        <button class="tap" style="font-size:20px;padding:16px;margin:14px 0 8px" data-act="print-notes">Print or save as PDF</button>
        <div class="label">Prints on letter paper in black and white. To make a PDF, choose “Save as PDF” in the print dialog (on iPhone: Share → Print, then pinch the preview and Save to Files).</div>
      </div>
      <div class="eyebrow">Preview</div></div>
    <article class="np-page"><header class="np-title"><h1>${esc(p.name)}</h1><div>${esc(t.name)}${p.size ? ' · ' + esc(p.size) : ''} · notes printed ${when}</div></header>
      ${details}${body || '<p class="np-empty">No sections to print.</p>'}</article>`;
}
document.addEventListener('change', e => {
  const k = e.target.dataset.np; if (!k) return;
  NP[k] = e.target.checked; const y = scrollY; render(); scrollTo(0, y);
});
