// ---------- media pairing: what you were watching / listening to while you knit ----------
// A small library (S.media = [{id, name, type}]) so a title is picked, not re-typed. Matching ignores case, accents, punctuation, spacing
// and a leading "the" — "The Bear", "the bear" and "Bear!" are one entry. A session just stores the entry's id (log.media).
const MEDIA_TYPES = [['watch', 'Show / film'], ['pod', 'Podcast'], ['book', 'Audiobook'], ['music', 'Music'], ['other', 'Other']];
const mediaTypeName = t => (MEDIA_TYPES.find(x => x[0] === t) || [0, 'Other'])[1];
const mediaKey = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an) /, '');
const mediaAll = () => (S.media = S.media || []);
const mediaById = id => id ? mediaAll().find(m => m.id === id) : null;
const mediaFind = name => { const k = mediaKey(name); return k ? mediaAll().find(m => mediaKey(m.name) === k) || null : null; };
function mediaResolve(name, type, author) {
  name = String(name || '').trim().replace(/\s+/g, ' '); if (!mediaKey(name)) return '';
  let m = mediaFind(name); if (!m) { m = { id: uid(), name, type: type || 'other' }; if (type === 'book' && author) m.author = String(author).trim().replace(/\s+/g, ' '); mediaAll().push(m); }
  return m.id;
}
function mediaRecent() {
  const last = {}; S.projects.forEach(p => p.logs.forEach(l => { if (l.media) last[l.media] = Math.max(last[l.media] || 0, l.start); }));
  return [...mediaAll()].sort((a, b) => (last[b.id] || 0) - (last[a.id] || 0));
}
const mediaTypeChips = sel => `<div class="chips">${MEDIA_TYPES.map(t => `<button type="button" class="chip ${sel === t[0] ? 'on' : ''}" data-media-type="${t[0]}">${t[1]}</button>`).join('')}</div>`;

// the picker that goes inside the finish / manual-entry dialogs
function mediaField(selId) {
  const sel = mediaById(selId), rec = mediaRecent().slice(0, 8);
  return `<div class="field mediaf"><span>Watching or listening to (optional)</span>
    <input id="m-name" list="m-list" autocomplete="off" placeholder="${rec.length ? 'Pick one below, or type a new title' : 'e.g. a show, podcast or album'}" value="${esc(sel ? sel.name : '')}">
    <datalist id="m-list">${mediaAll().map(m => `<option value="${esc(m.name)}">`).join('')}</datalist>
    ${rec.length ? `<div class="chips m-chips">${rec.map(m => `<button type="button" class="chip ${sel && sel.id === m.id ? 'on' : ''}" data-media-pick="${esc(m.name)}">${esc(m.name)}</button>`).join('')}</div>` : ''}
    <div id="m-type" data-t="other" hidden><span class="label">New title — what kind?</span>${mediaTypeChips('')}</div>
    <label class="field" id="m-author-f" hidden><span>Author</span><input id="m-author" autocomplete="off" placeholder="e.g. Jane Austen"></label></div>`;
}
const mediaFromDialog = () => { const t = $('#m-type'); return mediaResolve(($('#m-name') || {}).value, t ? t.dataset.t : 'other', ($('#m-author') || {}).value); };
const mediaAuthorVis = () => { const t = $('#m-type'), a = $('#m-author-f'); if (a && t) a.hidden = t.hidden || t.dataset.t !== 'book'; const e = $('#me-type'), b = $('#me-author-f'); if (e && b) b.hidden = e.dataset.t !== 'book'; };
function mediaSync() {
  const i = $('#m-name'); if (!i) return;
  const v = i.value, known = mediaFind(v);
  $('#m-type').hidden = !mediaKey(v) || !!known; mediaAuthorVis();
  document.querySelectorAll('[data-media-pick]').forEach(b => b.classList.toggle('on', !!known && mediaKey(b.dataset.mediaPick) === mediaKey(known.name)));
}
document.addEventListener('input', e => { if (e.target.id === 'm-name') mediaSync(); });
document.addEventListener('click', e => {
  const pk = e.target.closest('[data-media-pick]');
  if (pk) { const i = $('#m-name'), same = mediaKey(i.value) === mediaKey(pk.dataset.mediaPick); i.value = same ? '' : pk.dataset.mediaPick; mediaSync(); return; }
  const ty = e.target.closest('[data-media-type]');
  if (ty) { const box = ty.closest('[data-t]'); if (box) { box.dataset.t = ty.dataset.mediaType; box.querySelectorAll('[data-media-type]').forEach(b => b.classList.toggle('on', b === ty)); mediaAuthorVis(); } }
});

// ---------- numbers ----------
// arr: [{l, s}] log entries (with their section). Returns the titles ranked by time, and a few headline figures.
function mediaStats(arr) {
  const g = {}, rateOf = paceRates(); let withSec = 0, tot = 0;
  arr.forEach(x => {
    tot += x.l.sec; const m = mediaById(x.l.media); if (!m) return;
    const e = g[m.id] = g[m.id] || { m, sec: 0, rows: 0, sessions: 0, ts: 0, tr: 0, tst: 0, ex: 0, tsx: 0 };
    e.sec += x.l.sec; e.rows += x.l.rows; e.sessions++; withSec += x.l.sec;
    // pace is per stitch, since rows vary so much: only entries whose section has a stitch count are timed, and each is also compared with what that kind of knitting usually takes you
    if (x.l.rows > 0 && x.l.sec > 0 && x.s.kind !== 'cast' && x.s.sts) { const st = x.l.rows * x.s.sts, r = rateOf(x.s); e.ts += x.l.sec; e.tst += st; e.tr += x.l.rows; if (r) { e.ex += st * r.rate; e.tsx += x.l.sec; } }
  });
  const items = Object.values(g).map(e => ({ ...e, rate: e.tst ? e.ts / e.tst : 0, vs: e.ex ? e.tsx / e.ex : 0 })).sort((a, b) => b.sec - a.sec);
  const byType = {}; items.forEach(e => { byType[e.m.type || 'other'] = (byType[e.m.type || 'other'] || 0) + e.sec; });
  // fastest = furthest under your usual time for the same kind of knitting (so a title used for ribbing isn't judged against one used for stockinette)
  const fast = items.filter(e => e.tst >= 1000 && e.vs).sort((a, b) => a.vs - b.vs)[0] || null;
  return { items, tot, withSec, byType, fast };
}
function mediaCardHTML(arr) {
  const ms = mediaStats(arr);
  if (!ms.items.length) return mediaAll().length ? '' : `<div class="eyebrow">What you watch and listen to</div><div class="card"><div class="label">When you finish a session or add a manual entry, say what was on. You'll see your favourites here, and on the Unraveled cards.</div></div>`;
  const mx = ms.items[0].sec || 1, typ = Object.entries(ms.byType).sort((a, b) => b[1] - a[1]);
  return `<div class="eyebrow">What you watch and listen to</div><div class="card">
    <div class="trip"><div><b>${ms.items.length}</b><span>Titles</span></div><div><b>${ms.tot ? Math.round(ms.withSec / ms.tot * 100) : 0}<small>%</small></b><span>Of your time</span></div><div><b>${fmtDur(ms.withSec)}</b><span>Together</span></div></div>
    <div class="kinds" style="margin-top:16px">${ms.items.slice(0, 6).map(e => `<button class="kind linkrow" data-act="media-edit" data-id="${e.m.id}"><div><b>${esc(e.m.name)}</b><span class="label">${mediaTypeName(e.m.type)} · ${e.sessions} session${e.sessions === 1 ? '' : 's'}${e.rate ? ' · ' + e.rate.toFixed(2) + ' s/st' : ''}</span><div class="bar" style="margin-top:6px"><i style="width:${e.sec / mx * 100}%"></i></div></div><b>${fmtDur(e.sec)}</b></button>`).join('')}</div>
    ${typ.length > 1 ? `<div class="label" style="margin-top:12px">${typ.map(([t, s]) => `${mediaTypeName(t)} ${Math.round(s / ms.withSec * 100)}%`).join(' · ')}</div>` : ''}
    ${ms.fast ? `<div class="label" style="margin-top:8px">Fastest knitting with <b>${esc(ms.fast.m.name)}</b>: ${ms.fast.rate.toFixed(2)} s/st${ms.fast.vs < 1 ? `, ${Math.round((1 - ms.fast.vs) * 100)}% quicker than your usual for that kind of knitting` : ''}.</div>` : ''}
    <div class="label" style="margin-top:8px">Tap a title to rename or tidy it.</div></div>`;
}

// ---------- rename / merge / delete ----------
function mediaEditDialog(id) {
  const m = mediaById(id); if (!m) return;
  openDialog(`<h2>Edit title</h2>
    <label class="field"><span>Name</span><input id="me-name" value="${esc(m.name)}"></label>
    <div class="field" id="me-type" data-t="${m.type || 'other'}"><span>Kind</span>${mediaTypeChips(m.type || 'other')}</div>
    <label class="field" id="me-author-f" ${m.type === 'book' ? '' : 'hidden'}><span>Author</span><input id="me-author" value="${esc(m.author || '')}" placeholder="e.g. Jane Austen"></label>
    <div class="btns"><button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="media-save" data-id="${m.id}">Save</button></div>
    <button class="btn danger sm" style="margin-top:10px;width:100%" data-act="media-delete" data-id="${m.id}">Remove from all sessions</button>`);
}
function mediaRelink(from, to) { S.projects.forEach(p => p.logs.forEach(l => { if (l.media === from) { if (to) l.media = to; else delete l.media; } })); }
function mediaSave(id) {
  const m = mediaById(id), name = $('#me-name').value.trim().replace(/\s+/g, ' '); if (!m || !mediaKey(name)) return;
  const twin = mediaFind(name);
  if (twin && twin.id !== m.id) {
    if (!confirm(`“${twin.name}” already exists. Merge these sessions into it?`)) return;
    mediaRelink(m.id, twin.id); S.media = mediaAll().filter(x => x.id !== m.id);
  } else { m.name = name; m.type = $('#me-type').dataset.t; const au = ($('#me-author').value || '').trim().replace(/\s+/g, ' '); if (m.type === 'book' && au) m.author = au; else delete m.author; }
  save(); closeDialog(); render();
}
function mediaDelete(id) {
  const m = mediaById(id); if (!m) return;
  if (!confirm(`Remove “${m.name}” from your list and from every session it's on? The sessions themselves stay.`)) return;
  mediaRelink(id, ''); S.media = mediaAll().filter(x => x.id !== id); save(); closeDialog(); render();
}
