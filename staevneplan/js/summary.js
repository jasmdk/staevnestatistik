/* Stævneplan – opsamling af raceplaner til udskrift/PDF/deling (ren logik uden DOM, testes i tests/summary_test.js).
   Input: punkter [{ meet: { id, name, startDate, endDate }, id, v: raceplan-værdier, heat, lane, dateIso }] (fx fra et stævne eller fra svømmerhistorikken).
   build() giver { meets, clubs, swimmers: [{ key, name, club, birthYear, races, improve }], times, multi } – kun svømmere med indhold og (valgfrit) en udvalgt delmængde.
   Hvert løb har rows: [{ key, label, points: [tekst], text }] i fast rækkefølge; HTML-visningen og tekstudgaven (toText) bruger de samme rækker.
   Trænerens eget navn/e-mail indgår aldrig.  Tekster slås op i ordbogen ved opbygning (sprog på det tidspunkt). */
(function (root) {
'use strict';

function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
function RP() { return root.SPRaceplan; }
function FP() { return root.SPFocusPoints; }
function str(x) { return String(x == null ? '' : x); }
function defaultKey(o) { return str(o.name).toLowerCase().replace(/\s+/g, ' ').trim() + '|' + str(o.club).toLowerCase().replace(/\s+/g, ' ').trim(); }
function year(y) { var n = Number(y); return isFinite(n) && n > 0 ? Math.round(n) : null; }

/* i18n-dyn: sp.plans.f.tempo sp.plans.f.start sp.plans.f.underwater sp.plans.f.turns sp.plans.f.finish sp.plans.f.evalStart sp.plans.f.evalUnderwater sp.plans.f.evalTurns sp.plans.f.evalFinish sp.plans.f.evalTempo */
function splitsText(arr, v) {
  var rp = RP(), leg = rp.legDistance(v.distance, v.legs);
  return (Array.isArray(arr) ? arr : []).map(function (x, i) { return str(x).trim() ? Math.min((i + 1) * 50, leg || 1e9) + ' m: ' + str(x).trim() : ''; }).filter(Boolean).join(' · ');
}

/* ét løb: overskriftsdata + rækker */
function raceOf(item, times, fmtDate) {
  var v = item.v || {}, rp = RP(), fp = FP(), rows = [];
  function pts(f) { return fp.knownChosen(v[f]).map(function (id) { return fp.label(id); }); }
  function txt(f) { return rp.isFilled(v[f]) ? str(v[f]).trim() : ''; }
  function add(key, label, points, text) { if (points.length || text) rows.push({ key: key, label: label, points: points, text: text || '' }); }
  add('focus', t('sp.plans.fp.head'), pts('focusPoints'), '');
  add('swimmerNote', t('sp.sum.swimmerNote'), [], txt('swimmerNote'));
  add('notes', t('sp.sum.coachNote'), [], txt('notes'));
  if (times) {
    var th = rp.parseTime(v.targetTime), ah = rp.parseTime(v.actualTime);
    var tHs = th.ok && !th.empty ? th.hs : null, aHs = ah.ok && !ah.empty ? ah.hs : null;
    add('targetTime', t('sp.plans.f.targetTime'), [], tHs != null ? th.text : '');
    add('splitsPlan', t('sp.plans.f.splitsPlan'), [], splitsText(v.splitsPlan, v));
    add('actualTime', t('sp.plans.f.actualTime'), [], aHs != null ? ah.text + (tHs != null ? ' (' + rp.fmtDiff(aHs - tHs) + ')' : '') : '');
    add('actualSplits', t('sp.plans.f.actualSplits'), [], splitsText(v.actualSplits, v));
  }
  add('wentWell', t('sp.plans.f.wentWell'), pts('wentWellPoints'), txt('wentWell'));
  add('improve', t('sp.plans.f.improve'), pts('improvePoints'), txt('improve'));
  add('evalOverall', t('sp.sum.coachEval'), [], txt('evalOverall'));
  /* tidligere udgave: kun hvis udfyldt */
  var ev = fp.evalMap(v.focusEval);
  add('legacyPoints', t('sp.hist.legacy'), fp.legacyChosen(v.focusPoints).map(function (id) { return fp.label(id) + (ev[id] ? ' (' + fp.ratingLabel(ev[id]) + ')' : ''); }), '');
  rp.legacyFilled(v).forEach(function (k) { add('legacy.' + k, t('sp.plans.f.' + k), [], txt(k)); });
  var meet = item.meet || {};
  return {
    meetId: meet.id || '', meetName: meet.name || '', meetStart: meet.startDate || '', meetDates: meet.startDate ? fmtRange(meet.startDate, meet.endDate) : '',
    no: Number(v.evNumber) || 0, label: str(v.evLabel) + (rp.roundTextOf(v) ? ' · ' + rp.roundTextOf(v) : ''), heat: item.heat || null, lane: item.lane != null ? item.lane : null,
    date: item.dateIso && fmtDate ? fmtDate(item.dateIso) : '', rows: rows,
    improveIds: fp.knownChosen(v.improvePoints)
  };
}
var fmtRange = function (a, b) { var U = root.SSUtil; return U && U.fmtRange ? U.fmtRange(a, b) : (b && b !== a ? a + ' – ' + b : a); };

/* de svømmere (med indhold) i punkterne: [{ key, name, club, birthYear, items }] A–Å.  opts: { swimmerKey({name, club}), single: { name, club, birthYear } } */
function groupItems(items, opts) {
  opts = opts || {};
  var rp = RP(), keyFn = opts.swimmerKey || defaultKey, by = {}, order = [];
  (items || []).forEach(function (it) {
    var v = it.v || {}; if (!rp.hasContent(v)) return;
    var who = opts.single ? { name: opts.single.name, club: opts.single.club } : { name: v.swimmerName || '', club: v.club || '' };
    var k = opts.single ? '*' : keyFn(who);
    var g = by[k];
    if (!g) { g = by[k] = { key: opts.single ? keyFn(who) : k, name: who.name || t('sp.plans.unknownSwimmer'), club: who.club || '', birthYear: opts.single ? year(opts.single.birthYear) : null, items: [] }; order.push(g); }
    if (!g.birthYear) g.birthYear = year(v.birthYear);
    var nt = str(it.note).trim();
    if (nt) {
      var mm = it.meet || {}, mk = mm.id || '';
      if (!g.notes) g.notes = [];
      if (!g.notes.some(function (n) { return n.meetId === mk; })) g.notes.push({ meetId: mk, meetName: mm.name || '', start: mm.startDate || '', text: nt });
    }
    g.items.push(it);
  });
  var I = root.SSI18n, loc = I ? I.locale() : 'da-DK';
  order.sort(function (a, b) { return a.name.localeCompare(b.name, loc) || a.club.localeCompare(b.club, loc); });
  return order;
}
/* til valglisten: [{ key, name, club, count }] */
function swimmersOf(items, opts) { return groupItems(items, opts).map(function (g) { return { key: g.key, name: g.name, club: g.club, count: g.items.length }; }); }

/* opts: { keys: [svømmernøgler] (udeladt = alle), times (standard true), swimmerKey, single, fmtDate } */
function build(items, opts) {
  opts = opts || {};
  var times = opts.times !== false, sel = null, fp = FP();
  if (opts.keys) { sel = {}; opts.keys.forEach(function (k) { sel[k] = 1; }); }
  var meets = {}, meetList = [], clubs = {}, order = {};
  fp.ALL.forEach(function (p, i) { order[p.id] = i; });
  var swimmers = groupItems(items, opts).filter(function (g) { return !sel || sel[g.key]; }).map(function (g) {
    var races = g.items.map(function (it) { return raceOf(it, times, opts.fmtDate); });
    races.sort(function (a, b) { return a.meetStart < b.meetStart ? -1 : a.meetStart > b.meetStart ? 1 : (a.meetId < b.meetId ? -1 : a.meetId > b.meetId ? 1 : a.no - b.no); });
    var cnt = {};
    races.forEach(function (r) {
      if (r.meetId && !meets[r.meetId]) { meets[r.meetId] = 1; meetList.push({ id: r.meetId, name: r.meetName, dates: r.meetDates, start: r.meetStart }); }
      r.improveIds.forEach(function (id) { cnt[id] = (cnt[id] || 0) + 1; });
    });
    if (g.club) clubs[g.club] = 1;
    var improve = Object.keys(cnt).map(function (id) { return { id: id, label: fp.label(id), count: cnt[id] }; });
    improve.sort(function (a, b) { return b.count - a.count || order[a.id] - order[b.id]; });
    var notes = (g.notes || []).slice().sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    return { key: g.key, name: g.name, club: g.club, birthYear: g.birthYear, notes: notes, races: races, improve: improve };
  });
  meetList.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
  return { meets: meetList, clubs: Object.keys(clubs).sort(), swimmers: swimmers, times: times, multi: meetList.length > 1, single: !!opts.single };
}

/* ---- tekster ---- */
function raceTitle(r) { return t('sp.plans.race', { no: r.no || '?' }) + (r.label ? ' · ' + r.label : ''); }
function raceMeta(r, multi) {
  var m = [];
  if (multi && r.meetName) m.push(r.meetName + (r.meetDates ? ' (' + r.meetDates + ')' : ''));
  if (r.date) m.push(r.date);
  if (r.heat) m.push(t('sp.plans.heat', { n: r.heat }));
  if (r.lane != null) m.push(t('sp.plans.lane', { n: r.lane }));
  return m;
}
function swimmerTitle(s) { var m = [s.club]; if (s.birthYear) m.push(t('sp.sum.born', { year: s.birthYear })); return { name: s.name, meta: m.filter(Boolean).join(' · ') }; }
/* trænerens note(r) for svømmeren: [{ meetName (kun ved flere stævner), text }] */
function noteLines(s, multi) { return (s.notes || []).map(function (n) { return { meetName: multi ? n.meetName : '', text: n.text }; }); }
function improveLine(s) {
  return s.improve.length ? s.improve.map(function (p) { return t('sp.sum.improveCount', { label: p.label, n: p.count, of: s.races.length }); }).join(', ') : t('sp.sum.noImprove');
}
function heading(sum) {
  return sum.meets.map(function (m) { return m.name; }).filter(Boolean).join(' · ');
}
function toText(sum) {
  var L = [], head = heading(sum);
  L.push(t('sp.sum.title') + (head ? ' – ' + head : ''));
  if (!sum.multi && sum.meets[0] && sum.meets[0].dates) L.push(sum.meets[0].dates);
  if (sum.clubs.length) L.push(sum.clubs.join(', '));
  sum.swimmers.forEach(function (s) {
    var st = swimmerTitle(s);
    L.push('', '== ' + st.name + (st.meta ? ' (' + st.meta + ')' : '') + ' ==');
    noteLines(s, sum.multi).forEach(function (n) { L.push(t('sp.note.head') + (n.meetName ? ' (' + n.meetName + ')' : '') + ': ' + n.text); });
    s.races.forEach(function (r) {
      var m = raceMeta(r, sum.multi);
      L.push('', raceTitle(r) + (m.length ? ' (' + m.join(', ') + ')' : ''));
      r.rows.forEach(function (row) {
        var line = '  ' + row.label + ':' + (row.points.length ? ' ' + row.points.join(', ') : '');
        if (row.text) line += row.points.length ? '\n    ' + row.text : ' ' + row.text;
        L.push(line);
      });
    });
    L.push('', t('sp.sum.summary') + ': ' + improveLine(s));
  });
  return L.join('\n');
}

var api = { build: build, swimmersOf: swimmersOf, toText: toText, raceTitle: raceTitle, raceMeta: raceMeta, swimmerTitle: swimmerTitle, noteLines: noteLines, improveLine: improveLine, heading: heading };
root.SPSummary = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
