/* Stævneplan – fokuspunkter til raceplaner (ren logik uden DOM, testes i tests/focuspoints_test.js).
   Fast liste på 11 punkter, ens for alle discipliner; hvert punkt har et stabilt id der gemmes som array af id'er i raceplanens felter
   focusPoints (fokus for løbet), wentWellPoints (hvad gik godt) og improvePoints (hvad kan forbedres):
     warmup, prerace, start, streamline, breathing, pull, kick, frequency, power, turn, splits, pacing, backend, finish.   "turn" skjules, når løbet ingen vending har (benets længde <= bassinlængden).
   Ældre planer kan indeholde id'er fra det tidligere katalog på 31 punkter (LEGACY) og vurderinger i focusEval ({ id: 'good'|'ok'|'bad' }).
   De tilbydes ikke længere, men vises skrivebeskyttet (legacyChosen / evalMap) og slettes aldrig. Helt ukendte id'er ignoreres ved visning. */
(function (root) {
'use strict';

/* brugersynlige tekster slås op i ordbogen (lang-views.js) ved visning, så sprogskift virker uden genindlæsning */
function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }

/* i18n-dyn: sp.fp.warmup sp.fp.prerace sp.fp.start sp.fp.streamline sp.fp.breathing sp.fp.pull sp.fp.kick sp.fp.frequency sp.fp.power sp.fp.turn sp.fp.splits sp.fp.pacing sp.fp.backend sp.fp.finish */
var POINTS = ['warmup', 'prerace', 'start', 'streamline', 'breathing', 'pull', 'kick', 'frequency', 'power', 'turn', 'splits', 'pacing', 'backend', 'finish'].map(function (id) {
  return { id: id, turn: id === 'turn', get label() { return t('sp.fp.' + id); } };
});
/* individuel medley: de generelle punkter vises som én række, resten pr. disciplin (butterfly, ryg, bryst, fri) med id'er "<disciplin>:<punkt>", fx "fly:pull".
   "turn" pr. disciplin = vendingen/skiftet i slutningen af strækket: altid for fly/ryg/bryst, for fri kun hvis strækket (distance/4) er længere end bassinet. */
var STROKES = ['fly', 'back', 'breast', 'free'];
var GENERAL = ['warmup', 'prerace', 'start', 'splits', 'pacing', 'backend', 'finish'];
var STROKE_POINTS = ['streamline', 'breathing', 'pull', 'kick', 'frequency', 'power', 'turn'];
/* i18n-dyn: sp.fp.stroke.fly sp.fp.stroke.back sp.fp.stroke.breast sp.fp.stroke.free */
var STROKE_PTS = [];
STROKES.forEach(function (s) {
  STROKE_POINTS.forEach(function (b) {
    STROKE_PTS.push({ id: s + ':' + b, stroke: s, base: b, turn: b === 'turn', get short() { return t('sp.fp.' + b); }, get label() { return t('sp.fp.stroke.' + s) + ': ' + t('sp.fp.' + b); } });
  });
});
var ALL = POINTS.concat(STROKE_PTS);   /* fast rækkefølge til sortering */
/* de 31 id'er fra det tidligere katalog (kun til visning af gamle planer) */
var LEGACY = ['start.reaction', 'start.dive', 'bk.start', 'uw.kicks', 'uw.turn', 'br.pullout', 'turn.approach', 'turn.flip', 'turn.open', 'bk.turn',
  'pace.fast', 'pace.even', 'pace.plan', 'pace.last', 'fri.catch', 'fri.breathing', 'bk.body', 'br.timing', 'br.kick', 'fly.rhythm', 'fly.breathing',
  'medley.transition', 'finish.nobreath', 'finish.bk', 'relay.exchange', 'relay.takeoff', 'relay.order', 'relay.cheer', 'relay.team'];
var BY_ID = {};
ALL.forEach(function (p) { BY_ID[p.id] = p; });
var LEGACY_SET = {};
LEGACY.forEach(function (id) { LEGACY_SET[id] = 1; });
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function byId(id) { return own(BY_ID, id) ? BY_ID[id] : null; }
function isLegacy(id) { return own(LEGACY_SET, id); }
/* i18n-dyn: sp.fp.old.start.reaction sp.fp.old.start.dive sp.fp.old.bk.start sp.fp.old.uw.kicks sp.fp.old.uw.turn sp.fp.old.br.pullout sp.fp.old.turn.approach sp.fp.old.turn.flip
   sp.fp.old.turn.open sp.fp.old.bk.turn sp.fp.old.pace.fast sp.fp.old.pace.even sp.fp.old.pace.plan sp.fp.old.pace.last sp.fp.old.fri.catch sp.fp.old.fri.breathing sp.fp.old.bk.body
   sp.fp.old.br.timing sp.fp.old.br.kick sp.fp.old.fly.rhythm sp.fp.old.fly.breathing sp.fp.old.medley.transition sp.fp.old.finish.nobreath sp.fp.old.finish.bk sp.fp.old.relay.exchange
   sp.fp.old.relay.takeoff sp.fp.old.relay.order sp.fp.old.relay.cheer sp.fp.old.relay.team */
function label(id) {
  var p = byId(id);
  if (p) return p.label;
  return isLegacy(id) ? t('sp.fp.old.' + id) : t('sp.fp.unknown');
}

/* ---- vending? ---- */
/* "100m Ryg Piger" / "4x50m Medley Mix" + legs -> { relay, legs, distance, legDistance }  (afstande i m; 0 = ukendt) */
function discipline(evLabel, legs) {
  var s = String(evLabel == null ? '' : evLabel), m = /(?:(\d+)\s*[x×]\s*)?(\d{2,4})\s*m\b/i.exec(s);
  var n = Number(legs) > 1 ? Math.round(Number(legs)) : (m && m[1] ? parseInt(m[1], 10) : 1);
  if (!(n > 1)) n = 1;
  var d = m ? parseInt(m[2], 10) : 0, total, leg;
  if (m && m[1]) { total = d * parseInt(m[1], 10); leg = d; }      /* "4x100m": afstanden i teksten er pr. ben */
  else { total = d; leg = n > 1 ? d / n : d; }
  return { relay: n > 1, legs: n, distance: total, legDistance: leg };
}
/* context: { evLabel, legs, distance (i alt, valgfri), poolLength (m, standard 25) }.  Ukendt distance giver true (vi gætter ikke). */
function hasTurn(context) {
  context = context || {};
  var dc = discipline(context.evLabel, context.legs);
  if (Number(context.distance) > 0) {
    dc.distance = Number(context.distance);
    dc.legDistance = dc.legs > 1 ? dc.distance / dc.legs : dc.distance;
  }
  var pool = Number(context.poolLength) > 0 ? Number(context.poolLength) : 25;
  return !(dc.legDistance > 0 && dc.legDistance <= pool);
}
/* individuel medley (ikke stafet/holdmedley)?  Samme felter som hasTurn. */
function isMedley(context) {
  context = context || {};
  var s = String(context.evLabel == null ? '' : context.evLabel), dc = discipline(s, context.legs);
  if (dc.relay || /holdmedley|holdkap|\bhold\b|\brelay\b/i.test(s)) return false;
  return /medley|\bim\b/i.test(s);
}
/* medley: { general: [punkt], strokes: [{ id, label, points: [punkt] }] } ellers null.  Skjuler fri-vending, når fri-strækket ikke er længere end bassinet. */
function medleyLayout(context) {
  if (!isMedley(context)) return null;
  var dc = discipline(context.evLabel, context.legs), total = Number(context.distance) > 0 ? Number(context.distance) : dc.distance;
  var pool = Number(context.poolLength) > 0 ? Number(context.poolLength) : 25, freeTurn = !(total > 0 && total / 4 <= pool);
  return {
    general: GENERAL.map(byId),
    strokes: STROKES.map(function (s) {
      return { id: s, get label() { return t('sp.fp.stroke.' + s); }, points: STROKE_PTS.filter(function (p) { return p.stroke === s && (!p.turn || s !== 'free' || freeTurn); }) };
    })
  };
}
/* de punkter der tilbydes for løbet, i fast rækkefølge (medley: generelle + pr. disciplin) */
function pointsFor(context) {
  var lay = medleyLayout(context);
  if (lay) return lay.strokes.reduce(function (a, s) { return a.concat(s.points); }, lay.general.slice());
  var turn = hasTurn(context);
  return POINTS.filter(function (p) { return !p.turn || turn; });
}

/* ---- gemte værdier ---- */
function isRating(r) { return r === 'good' || r === 'ok' || r === 'bad'; }
function ratingLabel(r) { return r === 'good' ? t('sp.fp.rating.good') : r === 'ok' ? t('sp.fp.rating.ok') : r === 'bad' ? t('sp.fp.rating.bad') : ''; }
/* valgte id'er (array af tekst; dubletter fjernes) – kender ikke til listen */
function chosenIds(v) {
  var out = [], seen = {};
  (Array.isArray(v) ? v : []).forEach(function (id) { if (typeof id === 'string' && id && !seen[id]) { seen[id] = 1; out.push(id); } });
  return out;
}
/* kun de nuværende punkter blandt de valgte, i den rækkefølge de blev valgt */
function knownChosen(v) { return chosenIds(v).filter(function (id) { return !!byId(id); }); }
/* valgte id'er fra det tidligere katalog */
function legacyChosen(v) { return chosenIds(v).filter(isLegacy); }
/* tidligere vurderinger som rent objekt id -> 'good'|'ok'|'bad' (ugyldige værdier udelades; rører ikke argumentet) */
function evalMap(v) {
  var o = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach(function (k) { if (isRating(v[k])) o[k] = v[k]; });
  return o;
}
/* nyt valg: slår id til/fra og bevarer alle andre (også ældre og ukendte) id'er */
function toggled(v, id, on) {
  var ids = chosenIds(v), i = ids.indexOf(id);
  if (on && i === -1) ids.push(id);
  if (!on && i !== -1) ids.splice(i, 1);
  return ids;
}

var api = { POINTS: POINTS, ALL: ALL, STROKES: STROKES, GENERAL: GENERAL, STROKE_POINTS: STROKE_POINTS, isMedley: isMedley, medleyLayout: medleyLayout, LEGACY: LEGACY, byId: byId, isLegacy: isLegacy, label: label, discipline: discipline, hasTurn: hasTurn, pointsFor: pointsFor,
            isRating: isRating, ratingLabel: ratingLabel, chosenIds: chosenIds, knownChosen: knownChosen, legacyChosen: legacyChosen, evalMap: evalMap, toggled: toggled };
root.SPFocusPoints = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
