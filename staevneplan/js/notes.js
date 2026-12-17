/* Stævneplan – trænerens note pr. svømmer for hele stævnet (ren logik uden DOM, testes i tests/notes_test.js).
   En note er et bruger-dokument af slagsen 'sn' med id = SPDocs.docId('sn', <svømmernøgle>) (svømmernøgle = SSStartlist.swimmerKey, "navn|klub"),
   så den deles af alle svømmerens løb i stævnet.  Felter (hvert gemmes for sig): note (tekst) + kontekst swimmerName, club, birthYear.
   Deles sammen med raceplanerne (GET meets/{id}/plans) og er kun synlig for trænere. */
(function (root) {
'use strict';

var CONTEXT = ['swimmerName', 'club', 'birthYear'];
var MAX_LEN = 1000;

function docId(swimmerKey) { return root.SPDocs.docId('sn', swimmerKey); }
function context(entry) {
  entry = entry || {};
  return { swimmerName: entry.name || entry.swimmerName || '', club: entry.club || '', birthYear: entry.birthYear || null };
}
/* noteteksten (afkortet af mellemrum), '' når der ingen er */
function text(v) { var s = v && v.note != null ? String(v.note).trim() : ''; return s; }
function hasNote(v) { return text(v) !== ''; }
/* tekst -> værdi der gemmes: null når tom */
function norm(input) {
  var s = String(input == null ? '' : input).replace(/\s+$/, '');
  if (s.trim() === '') return null;
  return s.length > MAX_LEN ? s.slice(0, MAX_LEN) : s;
}
/* kort udgave til lister: ét linjeskift-løst afsnit, afkortet med … */
function short(input, n) {
  var s = String(input == null ? '' : input).replace(/\s+/g, ' ').trim(); n = n || 80;
  return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
}
/* [{ id, v }] -> { svømmernøgle: { id, text, name, club, birthYear } } (kun dokumenter med tekst) */
function byKey(list, swimmerKeyFn) {
  var out = {};
  (list || []).forEach(function (d) {
    var v = d.v || {}; if (!hasNote(v)) return;
    var k = swimmerKeyFn({ name: v.swimmerName || '', club: v.club || '' });
    out[k] = { id: d.id, key: k, text: text(v), name: v.swimmerName || '', club: v.club || '', birthYear: v.birthYear || null };
  });
  return out;
}

var api = { CONTEXT: CONTEXT, MAX_LEN: MAX_LEN, docId: docId, context: context, text: text, hasNote: hasNote, norm: norm, short: short, byKey: byKey };
root.SPNotes = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
