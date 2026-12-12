/* Stævneplan – standard-fokuspunkter til raceplaner (ren logik uden DOM, testes i tests/focuspoints_test.js).
   Et fokuspunkt har et stabilt id (gemmes i raceplanen), en dansk tekst, en kategori og regler for, hvilke løb det passer til.
   Raceplan-felter:  focusPoints = [id, …] (valgt før løbet),  focusEval = { id: 'good' | 'ok' | 'bad' } (vurdering efter løbet).
   Ukendte id'er (fx fra en nyere version af kataloget) ignoreres ved visning, men slettes aldrig.

   Disciplin udledes af løbets tekst (fx "100m Ryg Piger", "4x50m Medley Mix") + antal stafetben:
     stroke: 'fri' | 'ryg' | 'bryst' | 'fly' | 'medley' | null (ukendt), relay: legs > 1, distance (i alt), legDistance (pr. ben).
   Regler pr. punkt: strokes (kun disse slag), relay ('only' | 'no'), turns (kræver vending: benets længde > bassinlængden),
   minLeg / maxLeg (benets længde i m).  Stafetter har ingen individuelle tempo-punkter; medley-skift gælder kun individuel medley. */
(function (root) {
'use strict';

/* brugersynlige tekster slås op i ordbogen (lang-views.js) ved visning, så sprogskift virker uden genindlæsning */
function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
var T = {
  cats: {
    get start() { return t('sp.fp.cat.start'); }, get uw() { return t('sp.fp.cat.uw'); }, get turn() { return t('sp.fp.cat.turn'); },
    get pace() { return t('sp.fp.cat.pace'); }, get tech() { return t('sp.fp.cat.tech'); }, get finish() { return t('sp.fp.cat.finish'); },
    get team() { return t('sp.fp.cat.team'); }
  },
  ratings: { get good() { return t('sp.fp.rating.good'); }, get ok() { return t('sp.fp.rating.ok'); }, get bad() { return t('sp.fp.rating.bad'); } },
  get unknown() { return t('sp.fp.unknown'); }
};
var CATEGORIES = ['start', 'uw', 'turn', 'pace', 'tech', 'finish', 'team'].map(function (id) {
  return { id: id, get label() { return T.cats[id]; } };
});
var RATINGS = ['good', 'ok', 'bad'].map(function (id) { return { id: id, get label() { return T.ratings[id]; } }; });

var NO_BR = ['fri', 'ryg', 'fly', 'medley'];   /* slag med delfinspark under vand */
var CAT = [
  /* id, kategori, regler  (teksten ligger i ordbogen under 'sp.fp.<id>', se pointLabel) */
  ['start.reaction', 'start', { relay: 'no' }],
  ['start.dive', 'start', { strokes: ['fri', 'bryst', 'fly', 'medley'], relay: 'no' }],
  ['bk.start', 'start', { strokes: ['ryg'], relay: 'no' }],

  ['uw.kicks', 'uw', { strokes: NO_BR }],
  ['uw.turn', 'uw', { strokes: NO_BR, turns: true }],
  ['br.pullout', 'uw', { strokes: ['bryst', 'medley'] }],

  ['turn.approach', 'turn', { turns: true }],
  ['turn.flip', 'turn', { strokes: ['fri', 'ryg'], turns: true }],
  ['turn.open', 'turn', { strokes: ['bryst', 'fly', 'medley'], turns: true }],
  ['bk.turn', 'turn', { strokes: ['ryg'], turns: true }],

  ['pace.fast', 'pace', { relay: 'no', maxLeg: 100 }],
  ['pace.even', 'pace', { relay: 'no', minLeg: 200 }],
  ['pace.plan', 'pace', { relay: 'no', minLeg: 200 }],
  ['pace.last', 'pace', { relay: 'no', minLeg: 200 }],

  ['fri.catch', 'tech', { strokes: ['fri'] }],
  ['fri.breathing', 'tech', { strokes: ['fri'], minLeg: 100 }],
  ['bk.body', 'tech', { strokes: ['ryg'] }],
  ['br.timing', 'tech', { strokes: ['bryst'] }],
  ['br.kick', 'tech', { strokes: ['bryst'] }],
  ['fly.rhythm', 'tech', { strokes: ['fly'] }],
  ['fly.breathing', 'tech', { strokes: ['fly'] }],
  ['medley.transition', 'tech', { strokes: ['medley'], relay: 'no' }],

  ['finish.nobreath', 'finish', { strokes: ['fri', 'bryst', 'fly', 'medley'] }],
  ['finish.bk', 'finish', { strokes: ['ryg'] }],

  ['relay.exchange', 'team', { relay: 'only' }],
  ['relay.takeoff', 'team', { relay: 'only' }],
  ['relay.order', 'team', { relay: 'only' }],
  ['relay.cheer', 'team', { relay: 'only' }],
  ['relay.team', 'team', { relay: 'only' }]
];
/* punktets tekst på det valgte sprog */
function pointLabel(id) {
  /* i18n-dyn: sp.fp.start.reaction sp.fp.start.dive sp.fp.bk.start sp.fp.uw.kicks sp.fp.uw.turn sp.fp.br.pullout sp.fp.turn.approach sp.fp.turn.flip sp.fp.turn.open sp.fp.bk.turn
     sp.fp.pace.fast sp.fp.pace.even sp.fp.pace.plan sp.fp.pace.last sp.fp.fri.catch sp.fp.fri.breathing sp.fp.bk.body sp.fp.br.timing sp.fp.br.kick sp.fp.fly.rhythm
     sp.fp.fly.breathing sp.fp.medley.transition sp.fp.finish.nobreath sp.fp.finish.bk sp.fp.relay.exchange sp.fp.relay.takeoff sp.fp.relay.order sp.fp.relay.cheer sp.fp.relay.team */
  return t('sp.fp.' + id);
}
var CATALOGUE = CAT.map(function (c) { var id = c[0]; return { id: id, cat: c[1], get label() { return pointLabel(id); }, rules: c[2] || {} }; });
var BY_ID = {};
CATALOGUE.forEach(function (p) { BY_ID[p.id] = p; });

function byId(id) { return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null; }
function label(id) { var p = byId(id); return p ? p.label : T.unknown; }
function catLabel(cat) { return T.cats[cat] || cat; }

/* ---- disciplin ---- */
function strokeOf(text) {
  var s = String(text == null ? '' : text).toLowerCase();
  if (/medley|\bim\b/.test(s)) return 'medley';
  if (/\bryg|back/.test(s)) return 'ryg';
  if (/bryst|breast/.test(s)) return 'bryst';
  if (/butterfly|\bfly\b|sommerfugl/.test(s)) return 'fly';
  if (/\bfri|freestyle|crawl/.test(s)) return 'fri';
  return null;
}
/* "100m Ryg Piger" / "4x50m Medley Mix" + legs -> { stroke, relay, legs, distance, legDistance }  (afstande i m; 0 = ukendt) */
function discipline(evLabel, legs) {
  var s = String(evLabel == null ? '' : evLabel), m = /(?:(\d+)\s*[x×]\s*)?(\d{2,4})\s*m\b/i.exec(s);
  var n = Number(legs) > 1 ? Math.round(Number(legs)) : (m && m[1] ? parseInt(m[1], 10) : 1);
  if (!(n > 1)) n = 1;
  var d = m ? parseInt(m[2], 10) : 0, total, leg;
  if (m && m[1]) { total = d * parseInt(m[1], 10); leg = d; }      /* "4x100m": afstanden i teksten er pr. ben */
  else { total = d; leg = n > 1 ? d / n : d; }
  return { stroke: strokeOf(s), relay: n > 1, legs: n, distance: total, legDistance: leg };
}

function applies(p, dc, pool) {
  var r = p.rules;
  if (r.strokes && r.strokes.indexOf(dc.stroke) === -1) return false;
  if (r.relay === 'only' && !dc.relay) return false;
  if (r.relay === 'no' && dc.relay) return false;
  if (r.turns && !(dc.legDistance > pool)) return false;
  if (r.minLeg && !(dc.legDistance >= r.minLeg)) return false;
  if (r.maxLeg && !(dc.legDistance > 0 && dc.legDistance <= r.maxLeg)) return false;
  return true;
}
/* context: { evLabel, legs, distance (i alt, valgfri), poolLength (m, standard 25) } -> relevante punkter i katalogets rækkefølge.
   Ukendt slag giver kun de punkter, der ikke kræver et bestemt slag. */
function pointsFor(context) {
  context = context || {};
  var dc = discipline(context.evLabel, context.legs);
  if (Number(context.distance) > 0) {
    dc.distance = Number(context.distance);
    dc.legDistance = dc.legs > 1 ? dc.distance / dc.legs : dc.distance;
  }
  var pool = Number(context.poolLength) > 0 ? Number(context.poolLength) : 25;
  return CATALOGUE.filter(function (p) { return applies(p, dc, pool); });
}
/* punkter -> [{ cat, label, points }] i kategoriernes rækkefølge; tomme kategorier udelades */
function groupByCategory(points) {
  return CATEGORIES.map(function (c) {
    return { cat: c.id, label: c.label, points: points.filter(function (p) { return p.cat === c.id; }) };
  }).filter(function (g) { return g.points.length; });
}

/* ---- gemte værdier ---- */
function isRating(r) { return r === 'good' || r === 'ok' || r === 'bad'; }
function ratingLabel(r) { return T.ratings[r] || ''; }
/* valgte id'er (array af tekst; dubletter fjernes) – kender ikke til kataloget */
function chosenIds(v) {
  var out = [], seen = {};
  (Array.isArray(v) ? v : []).forEach(function (id) { if (typeof id === 'string' && id && !seen[id]) { seen[id] = 1; out.push(id); } });
  return out;
}
/* kun de kendte punkter blandt de valgte, i den rækkefølge de blev valgt */
function knownChosen(v) { return chosenIds(v).filter(function (id) { return !!byId(id); }); }
/* vurderinger som rent objekt id -> 'good'|'ok'|'bad' (ugyldige værdier udelades; rører ikke argumentet) */
function evalMap(v) {
  var o = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach(function (k) { if (isRating(v[k])) o[k] = v[k]; });
  return o;
}
/* nyt valg: slår id til/fra og bevarer alle andre (også ukendte) id'er */
function toggled(v, id, on) {
  var ids = chosenIds(v), i = ids.indexOf(id);
  if (on && i === -1) ids.push(id);
  if (!on && i !== -1) ids.splice(i, 1);
  return ids;
}
/* ny vurdering: sæt id til rating; samme rating igen (eller null) fjerner den. Øvrige poster bevares uændret. */
function rated(v, id, rating) {
  var o = {}, cur = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  Object.keys(cur).forEach(function (k) { o[k] = cur[k]; });
  if (!isRating(rating) || o[id] === rating) delete o[id]; else o[id] = rating;
  return o;
}

var api = { T: T, CATEGORIES: CATEGORIES, RATINGS: RATINGS, CATALOGUE: CATALOGUE, byId: byId, label: label, catLabel: catLabel, discipline: discipline,
            pointsFor: pointsFor, groupByCategory: groupByCategory, isRating: isRating, ratingLabel: ratingLabel, chosenIds: chosenIds, knownChosen: knownChosen,
            evalMap: evalMap, toggled: toggled, rated: rated };
root.SPFocusPoints = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
