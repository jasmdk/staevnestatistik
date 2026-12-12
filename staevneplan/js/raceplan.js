/* Stævneplan – ren logik til trænernes raceplaner (ingen DOM, testes i tests/raceplan_test.js).
   En raceplan er et bruger-dokument af slagsen 'rp' med id = SPDocs.docId('rp', '<løbsnummer>|<svømmernøgle>'),
   hvor svømmernøglen er SSStartlist.swimmerKey(entry) ("navn|klub", små bogstaver). Hvert felt gemmes for sig (flettes felt for felt).
   Tider i minutter er hundrededele sekunder (hs) internt og "m:ss,hh" / "ss,hh" som tekst. */
(function (root) {
'use strict';

/* Felter (hvert gemmes for sig).  Før løbet: focusPoints (valgte id'er, se focuspoints.js), swimmerNote (svømmerens uddybning), notes (trænerens uddybning), targetTime, splitsPlan.
   Efter løbet: wentWellPoints + wentWell, improvePoints + improve (svømmeren; valgte id'er og tekst), evalOverall (trænerens evaluering), actualTime, actualSplits.
   Et evalueringspunkt (wentWell / improve / evalOverall) er udfyldt, når enten dets fokuspunkter eller dets tekst er udfyldt.
   LEGACY_TEXT / focusEval: felter fra den tidligere udgave – tilbydes ikke længere, men bevares og vises skrivebeskyttet. */
var BEFORE = ['focusPoints', 'swimmerNote', 'notes', 'targetTime', 'splitsPlan'];
var AFTER = ['wentWellPoints', 'wentWell', 'improvePoints', 'improve', 'evalOverall', 'actualTime', 'actualSplits'];
var EVALS = ['wentWell', 'improve', 'evalOverall'];
var EVAL_FIELDS = { wentWell: ['wentWell', 'wentWellPoints'], improve: ['improve', 'improvePoints'], evalOverall: ['evalOverall'] };
var LEGACY_EVAL = ['evalStart', 'evalUnderwater', 'evalTurns', 'evalFinish', 'evalTempo'];
var LEGACY_TEXT = ['tempo', 'start', 'underwater', 'turns', 'finish'].concat(LEGACY_EVAL);
var LEGACY = LEGACY_TEXT.concat(['focusEval']);
var CONTEXT = ['evNumber', 'evLabel', 'swimmerName', 'club', 'sessionId', 'distance', 'legs', 'birthYear', 'poolLength'];
var MAX_HS = 3 * 3600 * 100;

/* tekster slås op i ordbogen (lang-views.js) ved brug */
function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
function loc() { var I = root.SSI18n; return I ? I.locale() : 'da-DK'; }

function pad2(n) { return (n < 10 ? '0' : '') + n; }

/* "1:05,32" | "1:05.32" | "65.32" | "32,10" | "32" -> { ok, empty, hs, text }.  Tomt er gyldigt (empty:true). */
function parseTime(input) {
  var s = String(input == null ? '' : input).replace(/\s+/g, '');
  if (!s) return { ok: true, empty: true, hs: null, text: '' };
  var m = /^(?:(\d{1,3}):)?(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return { ok: false, error: t('sp.race.err.format') };
  var min = m[1] == null ? null : parseInt(m[1], 10), sec = parseInt(m[2], 10), frac = m[3] == null ? 0 : parseInt((m[3] + '0').slice(0, 2), 10);
  if (min != null && (sec > 59 || m[2].length > 2)) return { ok: false, error: t('sp.race.err.seconds') };
  var hs = ((min || 0) * 60 + sec) * 100 + frac;
  if (hs <= 0) return { ok: false, error: t('sp.race.err.zero') };
  if (hs > MAX_HS) return { ok: false, error: t('sp.race.err.long') };
  return { ok: true, empty: false, hs: hs, text: fmtTime(hs) };
}
function fmtTime(hs) {
  if (hs == null || !isFinite(hs)) return '';
  hs = Math.round(Math.abs(hs));
  var m = Math.floor(hs / 6000), s = Math.floor((hs % 6000) / 100), c = hs % 100;
  var dec = root.SSI18n ? t('sp.race.decimal') : ',';
  return m ? m + ':' + pad2(s) + dec + pad2(c) : s + dec + pad2(c);
}
/* fortegnsbehæftet forskel: "+0,40" / "−1,05" / "±0,00" */
function fmtDiff(hs) {
  if (hs == null || !isFinite(hs)) return '';
  hs = Math.round(hs);
  return (hs > 0 ? '+' : hs < 0 ? '−' : '±') + fmtTime(Math.abs(hs));
}

/* antal 50 m-mellemtider; stafetter bruger distancen pr. stafetben. 0 når distancen er ukendt. */
function splitCount(distance, legs) {
  var d = Number(distance) || 0, l = Number(legs) > 1 ? Number(legs) : 1;
  if (d <= 0) return 0;
  var leg = d / l;
  return Math.max(1, Math.round(leg / 50));
}
function legDistance(distance, legs) { var l = Number(legs) > 1 ? Number(legs) : 1; return (Number(distance) || 0) / l; }

/* tekst-array -> hs-array (ugyldige/tomme -> null) */
function splitValues(arr) { return (arr || []).map(function (t) { var p = parseTime(t); return p.ok && !p.empty ? p.hs : null; }); }
/* kumulative tider; null fra og med første hul */
function cumulative(hsArr) {
  var out = [], sum = 0, gap = false;
  (hsArr || []).forEach(function (h) {
    if (h == null) gap = true;
    if (gap) out.push(null); else { sum += h; out.push(sum); }
  });
  return out;
}
/* { sum, filled, total, complete } */
function sumSplits(hsArr, total) {
  var sum = 0, filled = 0;
  (hsArr || []).forEach(function (h) { if (h != null) { sum += h; filled++; } });
  total = total == null ? (hsArr || []).length : total;
  return { sum: sum, filled: filled, total: total, complete: total > 0 && filled === total };
}
/* normaliser en række tekst-mellemtider til lagring: n pladser, normaliseret tekst eller ''; null når alt er tomt */
function normSplits(arr, n) {
  var out = [], any = false;
  for (var i = 0; i < n; i++) {
    var p = parseTime(arr && arr[i]);
    var t = p.ok && !p.empty ? p.text : '';
    if (t) any = true;
    out.push(t);
  }
  return any ? out : null;
}

/* ---- felter ---- */
function isFilled(v) {
  if (v == null) return false;
  if (Array.isArray(v)) return v.some(function (x) { return String(x == null ? '' : x).trim() !== ''; });
  if (typeof v === 'object') return Object.keys(v).some(function (k) { return isFilled(v[k]); });
  return String(v).trim() !== '';
}
function hasContent(v) {
  v = v || {};
  return BEFORE.concat(AFTER, LEGACY).some(function (k) { return isFilled(v[k]); });
}
/* tidligere evalueringsfelter (fra den gamle udgave) er udfyldt */
function legacyEvalFilled(v) {
  v = v || {};
  return LEGACY_EVAL.some(function (k) { return isFilled(v[k]); }) || focusRated(v);
}
/* mindst ét fokuspunkt er vurderet efter løbet (tidligere udgave) */
function focusRated(v) {
  var e = (v || {}).focusEval;
  return !!e && typeof e === 'object' && Object.keys(e).some(function (k) { return e[k] === 'good' || e[k] === 'ok' || e[k] === 'bad'; });
}
/* de tidligere felter (tekst), der er udfyldt */
function legacyFilled(v) { v = v || {}; return LEGACY_TEXT.filter(function (k) { return isFilled(v[k]); }); }
function evalTotal() { return EVALS.length; }
function evalFilled(v, k) { v = v || {}; return EVAL_FIELDS[k].some(function (f) { return isFilled(v[f]); }); }
function evalCount(v) { return EVALS.filter(function (k) { return evalFilled(v, k); }).length; }
/* der er skrevet evaluering efter løbet (nyt eller tidligere felt) */
function evaluated(v) { return evalCount(v) > 0 || legacyEvalFilled(v); }
/* kort status til oversigten */
function status(v) {
  v = v || {};
  var n = evalCount(v), tot = evalTotal(), done = isFilled(v.actualTime) || isFilled(v.actualSplits);
  if (n === tot) return t('sp.race.status.done');
  if (n > 0) return t('sp.race.status.progress', { n: n, total: tot });
  if (legacyEvalFilled(v)) return t('sp.race.status.done');
  if (done) return t('sp.race.status.timeNoted');
  return t('sp.race.status.none');
}

/* ---- id'er og start-indeks ---- */
function docKey(evNumber, swimmerKey) { return evNumber + '|' + swimmerKey; }
function docIdFor(evNumber, swimmerKey) { return root.SPDocs.docId('rp', docKey(evNumber, swimmerKey)); }
function evLabel(ev) {
  var d = ev.legs > 1 ? ev.legs + 'x' + Math.round(ev.distance / ev.legs) + 'm' : (ev.distance || 0) + 'm';
  return (d + ' ' + (ev.stroke || '') + ' ' + (ev.gender || '')).replace(/\s+/g, ' ').trim();
}
function buildContext(ev, entry, sessionId, poolLength) {
  return { evNumber: ev.number, evLabel: evLabel(ev), swimmerName: entry.name || '', club: entry.club || '', sessionId: sessionId || null,
           distance: ev.distance || 0, legs: ev.legs > 1 ? ev.legs : 1, birthYear: entry.birthYear || null, poolLength: poolLength || null };
}
/* alle starter i et stævne: doc-id -> { ev, entry, sessionId, heat } (den første start pr. løb+svømmer) */
function startIndex(meet, swimmerKeyFn) {
  var idx = {};
  ((meet && meet.sessions) || []).forEach(function (s) {
    (s.events || []).forEach(function (ev) {
      (ev.entries || []).forEach(function (e) {
        var id = docIdFor(ev.number, swimmerKeyFn(e));
        if (!idx[id]) idx[id] = { ev: ev, entry: e, sessionId: s.id, session: s, heat: e.heat };
      });
    });
  });
  return idx;
}
/* en plan uden start i den nuværende startliste */
function isOrphan(id, idx) { return !idx[id]; }
function splitOrphans(plans, idx) {
  var keep = [], orphans = [];
  plans.forEach(function (p) { (isOrphan(p.id, idx) ? orphans : keep).push(p); });
  return { withStart: keep, orphans: orphans };
}

/* plan-liste [{id, v}] -> [{ key, name, club, plans:[...] }] – svømmere A–Å, planer efter løbsnummer. */
function groupBySwimmer(plans, swimmerKeyFn) {
  var by = {};
  plans.forEach(function (p) {
    var v = p.v || {}, k = swimmerKeyFn({ name: v.swimmerName || '', club: v.club || '' });
    var g = by[k] || (by[k] = { key: k, name: v.swimmerName || t('sp.race.unknownSwimmer'), club: v.club || '', plans: [] });
    g.plans.push(p);
  });
  var out = Object.keys(by).map(function (k) { return by[k]; });
  out.sort(function (a, b) { return a.name.localeCompare(b.name, loc()) || a.club.localeCompare(b.club, loc()); });
  out.forEach(function (g) { g.plans.sort(function (a, b) { return (Number(a.v.evNumber) || 0) - (Number(b.v.evNumber) || 0); }); });
  return out;
}

var POINT_FIELDS = ['focusPoints', 'wentWellPoints', 'improvePoints'];   /* felter med valgte fokuspunkt-id'er */
var api = { POINT_FIELDS: POINT_FIELDS, BEFORE: BEFORE, AFTER: AFTER, EVALS: EVALS, EVAL_FIELDS: EVAL_FIELDS, evalFilled: evalFilled, LEGACY: LEGACY, LEGACY_TEXT: LEGACY_TEXT, LEGACY_EVAL: LEGACY_EVAL, CONTEXT: CONTEXT, focusRated: focusRated, legacyEvalFilled: legacyEvalFilled,
            legacyFilled: legacyFilled, evaluated: evaluated, evalTotal: evalTotal, parseTime: parseTime, fmtTime: fmtTime, fmtDiff: fmtDiff,
            splitCount: splitCount, legDistance: legDistance, splitValues: splitValues, cumulative: cumulative, sumSplits: sumSplits, normSplits: normSplits,
            isFilled: isFilled, hasContent: hasContent, evalCount: evalCount, status: status, docKey: docKey, docIdFor: docIdFor, evLabel: evLabel,
            buildContext: buildContext, startIndex: startIndex, isOrphan: isOrphan, splitOrphans: splitOrphans, groupBySwimmer: groupBySwimmer };
root.SPRaceplan = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
