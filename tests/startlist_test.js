/* Test af ss-shared/js/startlist.js:  node tests/startlist_test.js  (opfundne navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var sb = { window: {} };
['util.js', 'parser.js', 'startlist.js'].forEach(function (f) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'ss-shared', 'js', f), 'utf8'), sb, { filename: f });
});
var SL = sb.window.SSStartlist, parse = sb.window.SSParser.parseSwimifyText;
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

var OLD = [
  'Testcup', 'Svømmeh 25m Stævne dato: 6. dec  2026 to 6. dec  2026', 'Startliste',
  'Løb 1, 50m Fri Damer Final 1 (2)', 'Bane Navn Født Klub 10:00Start:Tilm',
  '3 Anna Test 2012 Klub A 0:40.00', '4 Bente Prøve 2013 Klub B', '5 Cecilie Eks 2011 Klub A',
  'Løb 1, 50m Fri Damer Final 2 (2)', 'Bane Navn Født Klub 10:03Start:Tilm',
  '3 Dorte Demo 2012 Klub C', '4 Eva Fiktiv 2010 Klub B',
  'Løb 2, 4x50m Medley Mixed Final 1 (1)', 'Bane Navn Født Klub 10:10Start:Tilm',
  '3 Hold Et Klub A', '4 Hold To Klub B',
  'Løb 3, 100m Ryg Herrer Final 1 (1)', 'Bane Navn Født Klub 10:20Start:Tilm',
  '3 Frode Fake 2009 Klub A'
].join('\n');
var NEW = [
  'Testcup', 'Svømmeh 25m Stævne dato: 6. dec  2026 to 6. dec  2026', 'Startliste',
  'Løb 1, 50m Fri Damer Final 1 (2)', 'Bane Navn Født Klub 10:00Start:Tilm',
  '2 Anna Test 2012 Klub A 0:40.00',                     /* flyttet bane 3 -> 2 */
  '4 Bente Prøve 2013 Klub B', '5 Gitte Ny 2012 Klub D', /* Cecilie fjernet, Gitte tilføjet i bane 5 */
  'Løb 1, 50m Fri Damer Final 2 (2)', 'Bane Navn Født Klub 10:05Start:Tilm',
  '3 Dorte Demo 2012 Klub C', '4 Eva Fiktiv 2010 Klub B',
  'Løb 2, 4x50m Medley Mixed Final 1 (2)', 'Bane Navn Født Klub 10:10Start:Tilm',
  '3 Hold To Klub B', '4 Hold Et Klub A',                  /* relæ uden årgang: byttet bane */
  'Løb 2, 4x50m Medley Mixed Final 2 (2)', 'Bane Navn Født Klub 10:14Start:Tilm',
  '3 Hold Tre Klub C'
].join('\n');
/* løb 3 er væk i NEW */
var po = parse(OLD), pn = parse(NEW);
function mkSession(p) {
  return { id: 'S1', name: 'Lørdag', order: 2, date: p.dateText, dateIso: p.date, importedFrom: 'pdf', sourceFile: 'a.pdf', currentEventId: null,
    laneNumbers: p.laneNumbers.slice(),
    events: p.events.map(function (e, i) { return Object.assign({ id: 'E' + e.number }, JSON.parse(JSON.stringify(e))); }) };
}
var old = mkSession(po);
old.currentEventId = 'E3';

check('swimmerKey normaliserer', SL.swimmerKey({ name: '  Åse  Test ', club: 'Klub  A' }) === 'åse test|klub a');
check('relæ-nøgle uden årgang', SL.swimmerKey({ name: 'Hold Et', club: 'Klub A', birthYear: null }) === 'hold et|klub a');

var d = SL.diffSession(old, pn);
check('moved: bane 3 -> 2 (Anna)', d.moved.some(function (m) { return m.name === 'Anna Test' && m.ev === 1 && m.from.lane === 3 && m.to.lane === 2 && m.from.heat === 1 && m.to.heat === 1; }));
check('moved: relæ-hold byttet', d.moved.filter(function (m) { return m.ev === 2; }).length === 2);
check('removed: Cecilie', d.removedStarts.length === 1 && d.removedStarts[0].name === 'Cecilie Eks' && d.removedStarts[0].lane === 5);
check('added: Gitte + nyt relæhold i heat 2', d.addedStarts.length === 2 && d.addedStarts.some(function (a) { return a.name === 'Gitte Ny' && a.lane === 5; }) && d.addedStarts.some(function (a) { return a.name === 'Hold Tre' && a.heat === 2; }));
check('removed event: løb 3', d.removedEvents.length === 1 && d.removedEvents[0].number === 3);
check('ingen nye løb (heat 2 af løb 2 er ikke et nyt løb)', d.addedEvents.length === 0);
check('tidsændringer registreres', d.timeChanges >= 1);

check('tidsændring fra manglende heatTimes til udfyldt', (function () {
  var o = JSON.parse(JSON.stringify(old)); o.events.forEach(function (e) { delete e.heatTimes; });
  var dd = SL.diffSession(o, po);
  return dd.timeChanges === po.events.length && !SL.isEmptyDiff(dd) && SL.isEmptyDiff(SL.diffSession(old, po));
})());

/* flyttet heat */
var p2 = parse(['Løb 1, 50m Fri Damer Final 1 (2)', 'Bane Navn Født Klub 10:00Start:Tilm', '3 Anna Test 2012 Klub A',
  'Løb 1, 50m Fri Damer Final 2 (2)', 'Bane Navn Født Klub 10:03Start:Tilm', '3 Bente Prøve 2013 Klub B'].join('\n'));
var o2 = { id: 'S', events: [{ id: 'e1', number: 1, distance: 50, legs: 1, stroke: 'Fri', gender: 'Damer', heats: 2, entries: [
  { heat: 1, lane: 3, name: 'Anna Test', birthYear: 2012, club: 'Klub A' }, { heat: 1, lane: 4, name: 'Bente Prøve', birthYear: 2013, club: 'Klub B' }] }] };
var d2 = SL.diffSession(o2, p2);
check('flyttet heat', d2.moved.length === 1 && d2.moved[0].key === 'bente prøve|klub b' && d2.moved[0].from.heat === 1 && d2.moved[0].to.heat === 2 && d2.moved[0].to.lane === 3);

var f = SL.diffSession(old, pn, [SL.swimmerKey({ name: 'Anna Test', club: 'Klub A' })]);
check('focus: kun Anna', f.focus.moved.length === 1 && f.focus.removedStarts.length === 0 && f.focus.addedStarts.length === 0);
check('focus uden nøgler er tom', d.focus.moved.length === 0);

/* applyUpdate */
var before = JSON.stringify(old), beforeP = JSON.stringify(pn);
var res = SL.applyUpdate(old, pn), ns = res.session;
check('applyUpdate muterer ikke input', JSON.stringify(old) === before && JSON.stringify(pn) === beforeP);
check('beholder id, navn, orden, kilde', ns.id === 'S1' && ns.name === 'Lørdag' && ns.order === 2 && ns.sourceFile === 'a.pdf');
check('beholder løbs-id ved samme nummer', ns.events[0].id === 'E1' && ns.events[1].id === 'E2');
check('fjernet løb er væk; currentEventId flyttes', !ns.events.some(function (e) { return e.number === 3; }) && ns.currentEventId === 'E1');
check('nye entries og heatTimes', ns.events[0].entries.some(function (x) { return x.name === 'Gitte Ny' && x.lane === 5; }) && ns.events[0].heatTimes['2'] === '10:05');
check('relæ heat 2 tilføjet', ns.events[1].heats === 2 && ns.events[1].entries.some(function (x) { return x.name === 'Hold Tre'; }));
check('changes = diff', res.changes.moved.length === d.moved.length && res.changes.removedEvents.length === 1);
check('nyt id ved nyt løbsnummer', (function () {
  var p3 = parse(NEW + '\nLøb 9, 50m Bryst Herrer Final 1 (1)\nBane Navn Født Klub 11:00Start:Tilm\n3 Hans Hypotese 2010 Klub A');
  var r = SL.applyUpdate(old, p3), e9 = r.session.events.filter(function (e) { return e.number === 9; })[0];
  return e9 && /^x/.test(e9.id) && e9.id !== 'E1' && r.changes.addedEvents.length === 1 && r.changes.addedEvents[0].number === 9;
})());
check('ny dato bevares/overskrives', ns.dateIso === '2026-12-06');

/* recordConflicts */
var recs = [
  { id: 'r1', eventId: 'E1', heat: 1, lane: 3 },   /* Anna var her; nu bane 3 tom */
  { id: 'r2', eventId: 'E1', heat: 1, lane: 5 },   /* Cecilie -> Gitte */
  { id: 'r3', eventId: 'E1', heat: 1, lane: 4 },   /* uændret */
  { id: 'r4', eventId: 'E3', heat: 1, lane: 3 },   /* løb fjernet */
  { id: 'r5', eventId: 'E1', heat: 1, lane: 7 }    /* tom bane før */
];
var cf = SL.recordConflicts(old, ns, recs);
var by = {}; cf.forEach(function (c) { by[c.rec.id] = c; });
check('konflikt: fjernet svømmer på bane', by.r1 && by.r1.reason === 'removed' && by.r1.oldName === 'Anna Test');
check('konflikt: anden svømmer', by.r2 && by.r2.reason === 'changed' && by.r2.newName === 'Gitte Ny');
check('konflikt: løb fjernet', by.r4 && by.r4.reason === 'eventRemoved');
check('ingen konflikt for uændret/tom bane', !by.r3 && !by.r5 && cf.length === 3);

/* matchSession */
var meet = { sessions: [old, { id: 'S2', events: [{ id: 'z', number: 40, distance: 200, legs: 1, stroke: 'Fly', gender: 'Herrer', entries: [] }], dateIso: '2026-12-07' }] };
var ms = SL.matchSession(pn, meet);
check('match: sorteret, bedste først', ms[0].session.id === 'S1' && ms[0].score >= 0.6 && (ms.length === 1 || ms[1].score < ms[0].score));
check('bestMatch: ligner opdatering', SL.bestMatch(pn, meet) && SL.bestMatch(pn, meet).session.id === 'S1');
var other = parse('Løb 50, 200m Fly Herrer Final 1 (1)\nBane Navn Født Klub 09:00Start:Tilm\n3 Ib Ukendt 2008 Klub Z');
check('bestMatch: helt andet afsnit -> null', SL.bestMatch(other, meet) === null || SL.bestMatch(other, meet).session.id !== 'S1');
check('dato forskellig sænker score', (function () {
  var m2 = JSON.parse(JSON.stringify(meet)); m2.sessions[0].dateIso = '2026-12-13';
  return SL.matchSession(pn, m2)[0].score < ms[0].score;
})());
/* ---- runder i afsnit-matchning og opdatering ---- */
var PRE = parse(['Testcup', 'Svømmeh 25m Stævne dato: 6. dec 2026 to 6. dec 2026', 'Startliste',
  'Indledende heat 1 (1)', 'Løb 1, 50m Fri Damer', 'Bane Navn Født Klub Tilm Start: 09:00', '3 Anna Test 2012 Klub A',
  'Indledende heat 1 (1)', 'Løb 2, 50m Fri Herrer', 'Bane Navn Født Klub Tilm Start: 09:10', '3 Frode Fake 2009 Klub A'].join('\n'));
var FIN = parse(['Testcup', 'Svømmeh 25m Stævne dato: 6. dec 2026 to 6. dec 2026', 'Startliste',
  'Løb 1, 50m Fri Damer Finale 1 (1)', 'Bane Navn Født Klub Tilm Start: 17:00', '3 Anna Test 2012 Klub A',
  'Løb 2, 50m Fri Herrer Finale 1 (1)', 'Bane Navn Født Klub Tilm Start: 17:10', '3 Frode Fake 2009 Klub A'].join('\n'));
var meetR = { sessions: [{ id: 's-pre', events: PRE.events }] };
check('aftenens finaler matcher ikke formiddagens indledende afsnit (samme løbsnumre)', !SL.bestMatch(FIN, meetR) && !!SL.bestMatch(PRE, meetR));
var upd = SL.applyUpdate({ id: 's-pre', events: PRE.events.map(function (e) { return Object.assign({ id: 'i' + e.number }, e); }) }, PRE);
check('applyUpdate bevarer runde', upd.session.events[0].round === 'prelim' && upd.session.events[0].roundLabel === 'Indledende heat');
console.log(fails ? fails + ' fejl' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
