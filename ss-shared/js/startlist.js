/* SSStartlist: sammenligning og opdatering af startlister (ren logik, ingen DOM).
 * - matchSession: ligner en indlæst startliste et eksisterende afsnit?
 * - diffSession: hvad er ændret (flyttede/tilføjede/fjernede starter og løb)?
 * - applyUpdate: nyt afsnit med samme id'er (afsnit + løb), men nye heats/baner/starter/tider
 * - recordConflicts: registreringer der peger på en bane hvor svømmeren er ændret eller væk
 * Delt mellem apps (Stævnestatistik, Stævneplan). */
(function () {
'use strict';

var MATCH_THRESHOLD = 0.6;

function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }
function swimmerKey(e) { e = e || {}; return norm(e.name) + '|' + norm(e.club); }
function descriptor(ev) { return [ev.legs > 1 ? ev.legs + 'x' : '', Math.round(ev.distance || 0), norm(ev.stroke), norm(ev.gender)].join('|'); }
function evLabel(ev) {
  var d = ev.legs > 1 ? ev.legs + 'x' + Math.round(ev.distance / ev.legs) + 'm' : (ev.distance || 0) + 'm';
  return d + ' ' + ev.stroke + ' ' + ev.gender;
}
function uid() {
  if (window.SSUtil && window.SSUtil.uid) return window.SSUtil.uid();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

function setOf(arr) { var o = {}; arr.forEach(function (x) { o[x] = 1; }); return o; }
function jaccard(a, b) {
  var sa = setOf(a), sb = setOf(b), inter = 0, uni = 0, k;
  for (k in sa) { uni++; if (sb[k]) inter++; }
  for (k in sb) if (!sa[k]) uni++;
  return uni ? inter / uni : 0;
}

/* Score 0..1 for hvor meget den indlæste liste ligner afsnittet: løbsnumre (0,5), løbsbeskrivelser (0,3), dato (0,2, kun hvis begge kendes) */
/* løbsnummer + runde-klasse: samme nummer i indledende og finale er forskellige løb (forskellige afsnit) */
function numTok(e) {
  var P = window.SSParser, r = P ? P.normRound(e.round) : '';
  return String(e.number) + (r === 'semi' || r === 'final' || r === 'finalA' || r === 'finalB' || r === 'swimoff' ? '~' + (r === 'finalA' ? 'final' : r) : '');
}
function scoreSession(parsed, s) {
  var pe = parsed.events || [], se = s.events || [];
  if (!pe.length || !se.length) return 0;
  var num = jaccard(pe.map(numTok), se.map(numTok));
  var des = jaccard(pe.map(descriptor), se.map(descriptor));
  var w = 0.8, sum = 0.5 * num + 0.3 * des;
  var sd = s.dateIso || s.isoDate || '';
  if (parsed.date && sd) { w += 0.2; if (parsed.date === sd) sum += 0.2; }
  return sum / w;
}
function matchSession(parsed, meet) {
  return ((meet && meet.sessions) || []).map(function (s) { return { session: s, score: scoreSession(parsed, s) }; })
    .filter(function (x) { return x.score > 0; })
    .sort(function (a, b) { return b.score - a.score; });
}
function bestMatch(parsed, meet, threshold) {
  var m = matchSession(parsed, meet)[0];
  return m && m.score >= (threshold == null ? MATCH_THRESHOLD : threshold) ? m : null;
}

function startsOf(ev) {   /* key -> entry (første forekomst) */
  var o = {};
  (ev.entries || []).forEach(function (x) { var k = swimmerKey(x); if (!o[k]) o[k] = x; });
  return o;
}
function byNumber(evs) { var o = {}; (evs || []).forEach(function (e) { o[e.number] = e; }); return o; }

function diffSession(oldS, parsed, focusKeys) {
  var d = { addedStarts: [], removedStarts: [], moved: [], addedEvents: [], removedEvents: [] };
  var oldBy = byNumber(oldS.events), newBy = byNumber(parsed.events);
  (parsed.events || []).forEach(function (ne) {
    var oe = oldBy[ne.number];
    if (!oe) { d.addedEvents.push({ number: ne.number, label: evLabel(ne), keys: Object.keys(startsOf(ne)) }); return; }
    var os = startsOf(oe), ns = startsOf(ne), k;
    for (k in ns) {
      var n = ns[k], o = os[k];
      if (!o) d.addedStarts.push({ key: k, name: n.name, club: n.club || '', ev: ne.number, evId: oe.id, heat: n.heat, lane: n.lane });
      else if (o.heat !== n.heat || o.lane !== n.lane) {
        d.moved.push({ key: k, name: n.name, ev: ne.number, evId: oe.id, from: { heat: o.heat, lane: o.lane }, to: { heat: n.heat, lane: n.lane } });
      }
    }
    for (k in os) if (!ns[k]) d.removedStarts.push({ key: k, name: os[k].name, club: os[k].club || '', ev: oe.number, evId: oe.id, heat: os[k].heat, lane: os[k].lane });
  });
  (oldS.events || []).forEach(function (oe) {
    if (!newBy[oe.number]) d.removedEvents.push({ number: oe.number, evId: oe.id, label: evLabel(oe), keys: Object.keys(startsOf(oe)) });
  });
  var timeChanges = 0;
  (parsed.events || []).forEach(function (ne) {
    var oe = oldBy[ne.number]; if (!oe) return;
    var a = oe.heatTimes || {}, b = ne.heatTimes || {};
    var ks = Object.keys(a).concat(Object.keys(b)), diff = false;
    ks.forEach(function (k) { if (a[k] !== b[k]) diff = true; });
    if (diff) timeChanges++;
  });
  d.timeChanges = timeChanges;
  d.focus = focusSubset(d, focusKeys);
  return d;
}
function focusSubset(d, focusKeys) {
  var f = setOf(focusKeys || []);
  function has(x) { return !!f[x.key]; }
  function evHas(e) { return (e.keys || []).some(function (k) { return f[k]; }); }
  return { addedStarts: d.addedStarts.filter(has), removedStarts: d.removedStarts.filter(has), moved: d.moved.filter(has),
           addedEvents: d.addedEvents.filter(evHas), removedEvents: d.removedEvents.filter(evHas) };
}
function isEmptyDiff(d) {
  return !d.addedStarts.length && !d.removedStarts.length && !d.moved.length && !d.addedEvents.length && !d.removedEvents.length && !d.timeChanges;
}

/* Nyt afsnit ud fra det gamle + den nye startliste. Rører ikke argumenterne. */
function applyUpdate(oldS, parsed) {
  var oldBy = byNumber(oldS.events);
  var s = clone(oldS);
  s.events = (parsed.events || []).map(function (e) {
    var oe = oldBy[e.number];
    return { id: oe ? oe.id : uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender,
             relay: e.relay, round: e.round || undefined, roundLabel: e.roundLabel || undefined, heats: e.heats, lanes: (e.lanes || []).slice(), heatTimes: clone(e.heatTimes || {}),
             entries: (e.entries || []).map(function (x) { return Object.assign({}, x); }) };
  });
  if (parsed.dateText) s.date = parsed.dateText;
  if (parsed.date) s.dateIso = parsed.date;
  s.laneNumbers = (parsed.laneNumbers || []).slice();
  var ids = {}; s.events.forEach(function (e) { ids[e.id] = 1; });
  if (!s.currentEventId || !ids[s.currentEventId]) s.currentEventId = s.events.length ? s.events[0].id : null;
  return { session: s, changes: diffSession(oldS, parsed) };
}

/* Registreringer (med eventId/heat/lane) hvis bane i det gamle afsnit nu har en anden svømmer, er tom, eller hvor løbet er fjernet */
function recordConflicts(oldS, newS, records) {
  var oldBy = {}, newBy = {};
  (oldS.events || []).forEach(function (e) { oldBy[e.id] = e; });
  (newS.events || []).forEach(function (e) { newBy[e.id] = e; });
  function at(ev, h, l) { for (var i = 0; i < ev.entries.length; i++) if (ev.entries[i].heat === h && ev.entries[i].lane === l) return ev.entries[i]; return null; }
  var out = [];
  (records || []).forEach(function (r) {
    var oe = oldBy[r.eventId]; if (!oe) return;
    var o = at(oe, r.heat, r.lane); if (!o) return;
    var ne = newBy[r.eventId];
    if (!ne) { out.push({ rec: r, ev: oe.number, heat: r.heat, lane: r.lane, oldName: o.name, newName: null, reason: 'eventRemoved' }); return; }
    var n = at(ne, r.heat, r.lane);
    if (!n) out.push({ rec: r, ev: oe.number, heat: r.heat, lane: r.lane, oldName: o.name, newName: null, reason: 'removed' });
    else if (swimmerKey(n) !== swimmerKey(o)) out.push({ rec: r, ev: oe.number, heat: r.heat, lane: r.lane, oldName: o.name, newName: n.name, reason: 'changed' });
  });
  return out;
}

window.SSStartlist = {
  MATCH_THRESHOLD: MATCH_THRESHOLD, swimmerKey: swimmerKey, matchSession: matchSession, bestMatch: bestMatch,
  diffSession: diffSession, isEmptyDiff: isEmptyDiff, applyUpdate: applyUpdate, recordConflicts: recordConflicts
};
})();
