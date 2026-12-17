/* Stævneplan – svømmerhistorik på tværs af stævner (ren logik uden DOM + indlæser; testes i tests/history_test.js).

   Identitet på tværs af stævner (sameSwimmer):
     1. Samme svømmernøgle: SSStartlist.swimmerKey = små bogstaver, mellemrum sammenlagt, "navn|klub" -> samme svømmer.
     2. Ellers: samme normaliserede navn (små bogstaver, mellemrum sammenlagt, punktum/komma fjernet) OG samme fødselsår, når begge
        sider kender fødselsåret (klubskifte). Mangler fødselsåret på en af siderne, regnes de IKKE for samme (undgår at blande navnebrødre).
     Hold/stafetter har intet fødselsår og matcher derfor kun på reglen om nøglen.
   Fødselsåret står i raceplanens kontekst ('birthYear'); for ældre planer kan kalderen oplyse det via opts.birthYearOf(v).

   Optegnelser (records): [{ meetId, meet: { id, name, startDate, endDate, createdAt, archived }, id: docId, v: raceplan-værdier }].
   Resultat af build(): grupper pr. stævne (nyeste stævne først; løb i løbsrækkefølge) + statistik.
   Indlæser (createLoader): henter kun brugerens dokumenter for de stævner, der ikke allerede ligger i den lokale lagring (docs.pull),
   og kun når historikken åbnes; resultatet huskes resten af sessionen. Offline arbejdes der videre med de data, der er lokalt. */
(function (root) {
'use strict';

/* tekster slås op i ordbogen (lang-views.js) ved brug */
function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
function tn(key, n, vars) { var I = root.SSI18n; return I ? I.tn(key, n, vars) : key; }
var T = {
  get title() { return t('sp.hist.title'); },
  loading: function (n) { return tn('sp.hist.loading', n); },
  missing: function (n) { return tn('sp.hist.missing', n); },
  get empty() { return t('sp.hist.empty'); }, get repeated() { return t('sp.hist.repeated'); },
  get races() { return t('sp.hist.races'); }, get evaluated() { return t('sp.hist.evaluated'); }, get avgDiff() { return t('sp.hist.avgDiff'); }
};

function normName(n) { return String(n == null ? '' : n).toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim(); }
function keyOf(name, club) { return normName(name) + '|' + String(club == null ? '' : club).toLowerCase().replace(/\s+/g, ' ').trim(); }
function year(y) { var n = Number(y); return isFinite(n) && n > 0 ? Math.round(n) : null; }

/* a, b: { name, club, birthYear } */
function sameSwimmer(a, b) {
  if (!a || !b) return false;
  if (keyOf(a.name, a.club) === keyOf(b.name, b.club)) return true;
  var ya = year(a.birthYear), yb = year(b.birthYear);
  return !!ya && ya === yb && normName(a.name) !== '' && normName(a.name) === normName(b.name);
}
function recSwimmer(r, birthYearOf) {
  var v = r.v || {};
  return { name: v.swimmerName || '', club: v.club || '', birthYear: year(v.birthYear) || (birthYearOf ? year(birthYearOf(v, r)) : null) };
}
/* de optegnelser der hører til svømmeren; target: { name, club, birthYear? } */
function collect(target, records, birthYearOf) {
  var t = { name: target.name, club: target.club, birthYear: year(target.birthYear) };
  var rs = (records || []).map(function (r) { return { r: r, s: recSwimmer(r, birthYearOf) }; });
  if (!t.birthYear) {   /* fødselsår fra en post, der matcher på navn+klub */
    rs.forEach(function (x) { if (!t.birthYear && x.s.birthYear && keyOf(x.s.name, x.s.club) === keyOf(t.name, t.club)) t.birthYear = x.s.birthYear; });
  }
  return rs.filter(function (x) { return sameSwimmer(t, x.s); }).map(function (x) { return x.r; });
}

function RP() { return root.SPRaceplan; }
function FP() { return root.SPFocusPoints; }
/* tekstfelter der vises pr. løb i historikken, i rækkefølge: hvad kan forbedres, trænerens evaluering, hvad gik godt (derefter de tidligere evalueringsfelter) */
var PROSE = ['improve', 'evalOverall', 'wentWell'];
var REPEAT_MIN = 2;   /* "gentaget problem": punkt markeret "kan forbedres" i mindst så mange løb */
function shorten(text, n) {
  var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); n = n || 140;
  return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
}
/* ét løb ud fra en optegnelse */
function raceOf(r) {
  var v = r.v || {}, rp = RP(), fp = FP();
  var th = rp.parseTime(v.targetTime), ah = rp.parseTime(v.actualTime);
  var tHs = th.ok && !th.empty ? th.hs : null, aHs = ah.ok && !ah.empty ? ah.hs : null;
  var rating = fp.evalMap(v.focusEval);
  return {
    meetId: r.meetId, docId: r.id, evNumber: Number(v.evNumber) || 0, evLabel: (v.evLabel || '') + (rp.roundTextOf(v) ? ' · ' + rp.roundTextOf(v) : ''), round: v.round || '', club: v.club || '',
    targetText: tHs != null ? th.text : '', actualText: aHs != null ? ah.text : '', targetHs: tHs, actualHs: aHs,
    diffHs: tHs != null && aHs != null ? aHs - tHs : null,
    points: fp.knownChosen(v.focusPoints).map(function (id) { return { id: id, label: fp.label(id) }; }),
    wellPoints: fp.knownChosen(v.wentWellPoints).map(function (id) { return { id: id, label: fp.label(id) }; }),
    improvePoints: fp.knownChosen(v.improvePoints).map(function (id) { return { id: id, label: fp.label(id) }; }),
    oldPoints: fp.legacyChosen(v.focusPoints).map(function (id) { return { id: id, label: fp.label(id), rating: rating[id] || null }; }),   /* tidligere katalog – kun visning */
    evals: PROSE.concat(rp.LEGACY_EVAL).filter(function (k) { return rp.isFilled(v[k]); }).map(function (k) { return { key: k, text: String(v[k]) }; }),
    status: rp.status(v), evaluated: rp.evaluated(v)
  };
}
/* statistik pr. punkt: i hvor mange af svømmerens planer det er valgt som fokus / "gik godt" / "kan forbedres" (antal og andel af planerne).
   Sorteret efter "kan forbedres" (flest først), så fokus, så listens rækkefølge. repeated = "kan forbedres" i mindst 2 løb. */
function statsOf(races) {
  var fp = FP(), by = {}, sum = 0, nd = 0, ev = 0, n = races.length;
  var KINDS = [['points', 'focus'], ['wellPoints', 'well'], ['improvePoints', 'improve']];
  races.forEach(function (x) {
    if (x.evaluated) ev++;
    if (x.diffHs != null) { sum += x.diffHs; nd++; }
    KINDS.forEach(function (kd) {
      x[kd[0]].forEach(function (p) { var s = by[p.id] || (by[p.id] = { id: p.id, label: p.label, focus: 0, well: 0, improve: 0 }); s[kd[1]]++; });
    });
  });
  var order = {}; fp.ALL.forEach(function (p, i) { order[p.id] = i; });
  var pct = function (c) { return n ? Math.round(c / n * 100) : 0; };
  var pts = Object.keys(by).map(function (k) {
    var s = by[k]; s.focusPct = pct(s.focus); s.wellPct = pct(s.well); s.improvePct = pct(s.improve); s.repeated = s.improve >= REPEAT_MIN; return s;
  });
  pts.sort(function (a, b) { return b.improve - a.improve || b.focus - a.focus || order[a.id] - order[b.id]; });
  return { races: n, evaluated: ev, diffCount: nd, avgDiffHs: nd ? Math.round(sum / nd) : null, points: pts, repeated: pts.filter(function (p) { return p.repeated; }) };
}
function meetKey(m) { return (m && (m.startDate || m.endDate)) || ''; }
/* target: { name, club, birthYear? }; opts: { birthYearOf(v, record) } -> { target, groups:[{ meetId, meet, races }], races, timeline, stats }
   timeline: løb med evaluering (tekst eller punkter: hvad kan forbedres / træner / hvad gik godt) som [{ meetId, meet, race }], nyeste stævne først, løbene i løbsrækkefølge */
function build(target, records, opts) {
  opts = opts || {};
  var rp = RP(), mine = collect(target, records, opts.birthYearOf).filter(function (r) { return rp.hasContent(r.v); });
  var by = {}, order = [];
  mine.forEach(function (r) {
    var g = by[r.meetId];
    if (!g) { g = by[r.meetId] = { meetId: r.meetId, meet: r.meet || { id: r.meetId, name: '' }, races: [] }; order.push(g); }
    g.races.push(raceOf(r));
  });
  /* trænerens noter pr. stævne (opts.notes: som records, dokumenter af slagsen 'sn'); et stævne med note men uden planer får en gruppe uden løb */
  collect(target, opts.notes || [], opts.birthYearOf).forEach(function (r) {
    var txt = r.v && r.v.note != null ? String(r.v.note).trim() : ''; if (!txt) return;
    var g = by[r.meetId];
    if (!g) { g = by[r.meetId] = { meetId: r.meetId, meet: r.meet || { id: r.meetId, name: '' }, races: [] }; order.push(g); }
    g.note = g.note && g.note !== txt ? g.note + '\n' + txt : txt;
  });
  order.sort(function (a, b) {
    var ka = meetKey(a.meet), kb = meetKey(b.meet);
    if (ka !== kb) return ka < kb ? 1 : -1;
    return ((b.meet && b.meet.createdAt) || 0) - ((a.meet && a.meet.createdAt) || 0);
  });
  var all = [], timeline = [];
  order.forEach(function (g) {
    g.races.sort(function (a, b) { return a.evNumber - b.evNumber; }); all = all.concat(g.races);
    g.races.forEach(function (x) { if (x.evals.length || x.wellPoints.length || x.improvePoints.length) timeline.push({ meetId: g.meetId, meet: g.meet, race: x }); });
  });
  return { target: target, groups: order, races: all, timeline: timeline, stats: statsOf(all) };
}

/* ---- indlæser ----
   opts: { docs: SPDocs-instans, meetIds(): [id], online(): bool }.  state: { pending, fetched, missing:[id], running, done } */
function createLoader(opts) {
  var docs = opts.docs, online = opts.online || function () { return true; };
  var state = { pending: 0, fetched: 0, missing: [], running: false, done: false };
  var run = null;
  function cached(mid) { return docs.seq(mid) != null; }
  function ids() { return opts.meetIds(); }
  function refreshMissing() { state.missing = ids().filter(function (m) { return !cached(m); }); }
  var l = { state: state };
  /* henter de stævner, der ikke ligger lokalt (højst én gang pr. kald; gentagne kald deler samme løb) */
  l.load = function (onUpdate) {
    if (run) return run;
    var notify = function () { if (onUpdate) { try { onUpdate(state); } catch (e) { /* ignore */ } } };
    var need = ids().filter(function (m) { return !cached(m); });
    state.done = false; state.fetched = 0;
    if (!need.length || !online()) { state.pending = 0; refreshMissing(); state.done = true; notify(); return Promise.resolve(state); }
    state.running = true; state.pending = need.length; notify();
    var p = (async function () {
      for (var i = 0; i < need.length; i++) {
        if (!online()) break;
        try { await docs.pull(need[i]); } catch (e) { /* ignore */ }
        if (cached(need[i])) state.fetched++;
        state.pending = need.length - i - 1; notify();
      }
      state.pending = 0; state.running = false; state.done = true; refreshMissing(); notify();
      return state;
    })();
    run = p; p.then(function () { if (run === p) run = null; });
    return p;
  };
  l.refreshMissing = refreshMissing;
  return l;
}

var api = { T: T, normName: normName, sameSwimmer: sameSwimmer, collect: collect, build: build, raceOf: raceOf, statsOf: statsOf, shorten: shorten, createLoader: createLoader, PROSE: PROSE };
root.SPHistory = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
