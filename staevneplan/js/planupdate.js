/* SPUpdate: ren logik til opdatering af startlister i Stævneplan (ingen DOM) – kandidatliste inkl. allerede hentede, kildesignatur,
   ændringsrapport (fokus-svømmere først), raceplaner uden start og tids-begrænsning af den automatiske kontrol. Testes i tests/planupdate_test.js. */
(function (root) {
'use strict';
/* t()/tn(): ordbog i js/lang.js via SSI18n. Uden SSI18n (node-test uden i18n.js) bruges den lille danske reserve herunder. */
var FB = {
  'sp.update.pos': 'heat {heat}, bane {lane}',
  'sp.update.f.moved': 'Ny bane/heat: løb {ev}, fra {from} til {to}', 'sp.update.f.added': 'Ny start: løb {ev}, {pos}', 'sp.update.f.removed': 'Start fjernet: løb {ev}, var {pos}',
  'sp.update.f.evAdded': 'Nyt løb {number} ({label}) med dine svømmere', 'sp.update.f.evRemoved': 'Løb {number} ({label}) er fjernet – dine svømmere er ikke længere med',
  'sp.update.l.moved.one': '{n} start flyttet (heat/bane)', 'sp.update.l.moved.other': '{n} starter flyttet (heat/bane)',
  'sp.update.l.added.one': '{n} start tilføjet', 'sp.update.l.added.other': '{n} starter tilføjet',
  'sp.update.l.removed.one': '{n} start fjernet', 'sp.update.l.removed.other': '{n} starter fjernet',
  'sp.update.l.evAdded.one': '{n} nyt løb: {list}', 'sp.update.l.evAdded.other': '{n} nye løb: {list}',
  'sp.update.l.evRemoved.one': '{n} løb fjernet: {list}', 'sp.update.l.evRemoved.other': '{n} løb fjernet: {list}',
  'sp.update.l.times.one': 'Starttider opdateret for {n} løb', 'sp.update.l.times.other': 'Starttider opdateret for {n} løb',
  'sp.update.orphans.one': '{n} raceplan er nu uden start (de er gemt og slettes ikke)', 'sp.update.orphans.other': '{n} raceplaner er nu uden start (de er gemt og slettes ikke)',
  'sp.update.news.added.one': 'Ny startliste: {names}', 'sp.update.news.added.other': '{n} nye startlister: {names}',
  'sp.update.news.changed.one': 'Startlisten «{names}» er ændret', 'sp.update.news.changed.other': '{n} startlister er ændret: {names}'
};
function t(k, v) {
  var i = root.SSI18n;
  if (i) return i.t(k, v);
  return String(Object.prototype.hasOwnProperty.call(FB, k) ? FB[k] : k).replace(/\{(\w+)\}/g, function (m, x) { return v && v[x] != null ? String(v[x]) : m; });
}
function tn(k, n, v) { var i = root.SSI18n; return i ? i.tn(k, n, v) : t(k + (n === 1 ? '.one' : '.other'), Object.assign({ n: n }, v || {})); }
var WEEKDAY_RANK = { mandag: 0, tirsdag: 1, onsdag: 2, torsdag: 3, fredag: 4, 'lørdag': 5, 'søndag': 6 };
var CHECK_EVERY_MS = 30 * 60 * 1000;

function SL() { return root.SSStartlist; }
function RP() { return root.SPRaceplan || (typeof require !== 'undefined' ? require('./raceplan.js') : null); }

function fileKey(f) { var seg = String(f.url || '').split('/').pop(); try { return decodeURIComponent(seg); } catch (e) { return seg; } }
function weekRank(name) {
  var k = String(name || '').toLowerCase();
  for (var w in WEEKDAY_RANK) if (Object.prototype.hasOwnProperty.call(WEEKDAY_RANK, w) && k.indexOf(w) !== -1) return WEEKDAY_RANK[w];
  return 99;
}
function sortStartlists(a) {
  return a.slice().sort(function (x, y) {
    var dx = x.date || '9999', dy = y.date || '9999';
    if (dx !== dy) return dx < dy ? -1 : 1;
    var rx = weekRank(x.name), ry = weekRank(y.name);
    if (rx !== ry) return rx - ry;
    return String(x.name).localeCompare(String(y.name), 'da', { numeric: true });
  });
}
/* Startlister på kilden. Nye først; med withHave følger allerede hentede (_have) efter og kan hentes igen som opdatering. */
function startlistCands(d, m, withHave) {
  var have = {};
  if (m) m.sessions.forEach(function (s) { if (s.sourceFile) have[s.sourceFile] = 1; });
  var all = sortStartlists((d.files || []).filter(function (f) { return f.type === 'Startliste'; }));
  var fresh = all.filter(function (f) { return !have[fileKey(f)]; });
  if (!withHave) return fresh;
  return fresh.concat(all.filter(function (f) { return have[fileKey(f)]; }).map(function (f) { return Object.assign({}, f, { _have: true }); }));
}
function applySource(m, d, keepName) {
  var x = d.meet || {}, v = x.venue || {};
  if (!keepName) { m.name = x.name || m.name; if (x.poolLength) m.poolLength = x.poolLength; }
  m.source = d.source; m.startDate = x.startDate || null; m.endDate = x.endDate || null;
  m.organizer = x.organizer || ''; m.localOrganizer = x.localOrganizer || '';
  m.venueInfo = v;
  m.venue = [v.name, v.city].filter(Boolean).join(', ');
  m.files = d.files || [];
}
function sourceSig(m) { return JSON.stringify([m.source, m.startDate, m.endDate, m.organizer, m.localOrganizer, m.venueInfo, m.venue, m.files]); }
/* Startlister på en filliste som { filnøgle: {name, date} } */
function startlistMap(files) {
  var o = {};
  (files || []).forEach(function (f) { if (f && f.type === 'Startliste') o[fileKey(f)] = { name: f.name, date: f.date || null }; });
  return o;
}
/* Hvad er nyt på kilden i forhold til det, stævnet kender (meet.files og hentede afsnit)?
   Kun startlister tæller: nye filer, der hverken var på listen før eller er hentet, og kendte filer med ny dato.
   Ændringer i arrangør, sted o.l. giver ingen besked. Returnerer null eller { added:[navne], changed:[navne], sig }. (ændrer ikke stævnet) */
function newsOf(meet, d) {
  if (!meet || !d) return null;
  var cur = startlistMap(d.files), old = startlistMap(meet.files), have = {}, added = [], changed = [];
  (meet.sessions || []).forEach(function (s) { if (s.sourceFile) have[s.sourceFile] = 1; });
  Object.keys(cur).sort().forEach(function (k) {
    var c = cur[k], o = old[k];
    if (!o && !have[k]) added.push(c.name);
    else if (o && c.date && o.date && c.date !== o.date) changed.push(c.name);
  });
  if (!added.length && !changed.length) return null;
  var sig = JSON.stringify(Object.keys(cur).sort().map(function (k) { return [k, cur[k].date]; }));
  return { added: added, changed: changed, sig: sig };
}
function hasNews(meet, d) { return !!newsOf(meet, d); }
/* Filnøgler for startlister, der har fået ny dato på kilden i forhold til oldFiles */
function changedKeys(oldFiles, d) {
  var cur = startlistMap(d && d.files), old = startlistMap(oldFiles), out = {};
  Object.keys(cur).forEach(function (k) { if (old[k] && cur[k].date && old[k].date && cur[k].date !== old[k].date) out[k] = 1; });
  return out;
}
function newsText(n) {
  if (!n) return '';
  var parts = [];
  if (n.added.length) parts.push(tn('sp.update.news.added', n.added.length, { names: n.added.join(', ') }));
  if (n.changed.length) parts.push(tn('sp.update.news.changed', n.changed.length, { names: n.changed.join(', ') }));
  return parts.join('. ') + ' (svømmetider.dk)';
}
/* Højst én kontrol pr. stævne pr. 30 min. */
function shouldCheck(lastTs, nowTs, everyMs) {
  var last = Number(lastTs);
  if (!isFinite(last) || last <= 0) return true;
  return nowTs - last >= (everyMs || CHECK_EVERY_MS) || nowTs < last;
}

/* ---- raceplaner uden start ---- */
function orphanIds(meet, plans, swimmerKeyFn) {
  var idx = RP().startIndex(meet, swimmerKeyFn || SL().swimmerKey), out = [];
  (plans || []).forEach(function (p) { if (RP().isOrphan(p.id, idx)) out.push(p.id); });
  return out;
}
/* ids der er uden start efter, men ikke før */
function newOrphans(before, after) {
  var b = {}; (before || []).forEach(function (id) { b[id] = 1; });
  return (after || []).filter(function (id) { return !b[id]; });
}

/* ---- rapport ---- */
function entryByKey(sessions, key) {
  var SLx = SL(), hit = null;
  sessions.forEach(function (s) {
    if (!s) return;
    (s.events || []).forEach(function (ev) { (ev.entries || []).forEach(function (e) { if (!hit && SLx.swimmerKey(e) === key) hit = e; }); });
  });
  return hit;
}
function pos(p) { return t('sp.update.pos', { heat: p.heat, lane: p.lane }); }
/* changes = diffSession(gammelt, parsed, focusKeys). Returnerer { focus:[{kind,key,name,club,text}], lines:[…], orphans:n, empty:bool } */
function buildReport(changes, opts) {
  opts = opts || {};
  var f = changes.focus || { addedStarts: [], removedStarts: [], moved: [], addedEvents: [], removedEvents: [] };
  var sess = [opts.newSession, opts.oldSession];
  var focus = [];
  function who(x) { var e = entryByKey(sess, x.key) || { name: x.name, club: x.club || '' }; return { name: e.name || x.name, club: e.club || '', entry: e }; }
  f.moved.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'moved', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: t('sp.update.f.moved', { ev: x.ev, from: pos(x.from), to: pos(x.to) }) });
  });
  f.addedStarts.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'added', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: t('sp.update.f.added', { ev: x.ev, pos: pos(x) }) });
  });
  f.removedStarts.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'removed', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: t('sp.update.f.removed', { ev: x.ev, pos: pos(x) }) });
  });
  f.addedEvents.forEach(function (x) { focus.push({ kind: 'evAdded', key: null, name: '', club: '', entry: null, text: t('sp.update.f.evAdded', { number: x.number, label: x.label }) }); });
  f.removedEvents.forEach(function (x) { focus.push({ kind: 'evRemoved', key: null, name: '', club: '', entry: null, text: t('sp.update.f.evRemoved', { number: x.number, label: x.label }) }); });
  var lines = [];
  if (changes.moved.length) lines.push(tn('sp.update.l.moved', changes.moved.length));
  if (changes.addedStarts.length) lines.push(tn('sp.update.l.added', changes.addedStarts.length));
  if (changes.removedStarts.length) lines.push(tn('sp.update.l.removed', changes.removedStarts.length));
  if (changes.addedEvents.length) lines.push(tn('sp.update.l.evAdded', changes.addedEvents.length, { list: changes.addedEvents.map(function (e) { return e.number; }).join(', ') }));
  if (changes.removedEvents.length) lines.push(tn('sp.update.l.evRemoved', changes.removedEvents.length, { list: changes.removedEvents.map(function (e) { return e.number; }).join(', ') }));
  if (changes.timeChanges) lines.push(tn('sp.update.l.times', changes.timeChanges));
  var orphans = opts.orphans || 0;
  return { focus: focus, lines: lines, orphans: orphans,
           orphanText: orphans ? tn('sp.update.orphans', orphans) : '',
           empty: !focus.length && !lines.length && !orphans };
}

var api = { CHECK_EVERY_MS: CHECK_EVERY_MS, fileKey: fileKey, sortStartlists: sortStartlists, startlistCands: startlistCands, applySource: applySource,
            sourceSig: sourceSig, hasNews: hasNews, newsOf: newsOf, newsText: newsText, changedKeys: changedKeys, startlistMap: startlistMap, shouldCheck: shouldCheck, orphanIds: orphanIds, newOrphans: newOrphans, buildReport: buildReport };
root.SPUpdate = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
