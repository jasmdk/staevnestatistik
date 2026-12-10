/* SPUpdate: ren logik til opdatering af startlister i Stævneplan (ingen DOM) – kandidatliste inkl. allerede hentede, kildesignatur,
   ændringsrapport (fokus-svømmere først), raceplaner uden start og tids-begrænsning af den automatiske kontrol. Testes i tests/planupdate_test.js. */
(function (root) {
'use strict';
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
/* Er der nye startlister, eller er kildens signatur ændret i forhold til stævnet? (ændrer ikke stævnet) */
function hasNews(meet, d) {
  if (!meet || !d) return false;
  if (startlistCands(d, meet, false).length) return true;
  var probe = { source: meet.source, startDate: meet.startDate, endDate: meet.endDate, organizer: meet.organizer, localOrganizer: meet.localOrganizer,
                venueInfo: meet.venueInfo, venue: meet.venue, files: meet.files };
  applySource(probe, d, true);
  return sourceSig(probe) !== sourceSig(meet);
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
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function pos(t) { return 'heat ' + t.heat + ', bane ' + t.lane; }
/* changes = diffSession(gammelt, parsed, focusKeys). Returnerer { focus:[{kind,key,name,club,text}], lines:[…], orphans:n, empty:bool } */
function buildReport(changes, opts) {
  opts = opts || {};
  var f = changes.focus || { addedStarts: [], removedStarts: [], moved: [], addedEvents: [], removedEvents: [] };
  var sess = [opts.newSession, opts.oldSession];
  var focus = [];
  function who(x) { var e = entryByKey(sess, x.key) || { name: x.name, club: x.club || '' }; return { name: e.name || x.name, club: e.club || '', entry: e }; }
  f.moved.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'moved', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: 'Ny bane/heat: løb ' + x.ev + ', fra ' + pos(x.from) + ' til ' + pos(x.to) });
  });
  f.addedStarts.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'added', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: 'Ny start: løb ' + x.ev + ', ' + pos(x) });
  });
  f.removedStarts.forEach(function (x) {
    var w = who(x); focus.push({ kind: 'removed', key: x.key, name: w.name, club: w.club, entry: w.entry,
      text: 'Start fjernet: løb ' + x.ev + ', var ' + pos(x) });
  });
  f.addedEvents.forEach(function (x) { focus.push({ kind: 'evAdded', key: null, name: '', club: '', entry: null, text: 'Nyt løb ' + x.number + ' (' + x.label + ') med dine svømmere' }); });
  f.removedEvents.forEach(function (x) { focus.push({ kind: 'evRemoved', key: null, name: '', club: '', entry: null, text: 'Løb ' + x.number + ' (' + x.label + ') er fjernet – dine svømmere er ikke længere med' }); });
  var lines = [];
  if (changes.moved.length) lines.push(plural(changes.moved.length, 'start flyttet', 'starter flyttet') + ' (heat/bane)');
  if (changes.addedStarts.length) lines.push(plural(changes.addedStarts.length, 'start tilføjet', 'starter tilføjet'));
  if (changes.removedStarts.length) lines.push(plural(changes.removedStarts.length, 'start fjernet', 'starter fjernet'));
  if (changes.addedEvents.length) lines.push(plural(changes.addedEvents.length, 'nyt løb', 'nye løb') + ': ' + changes.addedEvents.map(function (e) { return e.number; }).join(', '));
  if (changes.removedEvents.length) lines.push(plural(changes.removedEvents.length, 'løb fjernet', 'løb fjernet') + ': ' + changes.removedEvents.map(function (e) { return e.number; }).join(', '));
  if (changes.timeChanges) lines.push('Starttider opdateret for ' + plural(changes.timeChanges, 'løb', 'løb'));
  var orphans = opts.orphans || 0;
  return { focus: focus, lines: lines, orphans: orphans,
           orphanText: orphans ? plural(orphans, 'raceplan er nu uden start', 'raceplaner er nu uden start') + ' (de er gemt og slettes ikke)' : '',
           empty: !focus.length && !lines.length && !orphans };
}

var api = { CHECK_EVERY_MS: CHECK_EVERY_MS, fileKey: fileKey, sortStartlists: sortStartlists, startlistCands: startlistCands, applySource: applySource,
            sourceSig: sourceSig, hasNews: hasNews, shouldCheck: shouldCheck, orphanIds: orphanIds, newOrphans: newOrphans, buildReport: buildReport };
root.SPUpdate = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
