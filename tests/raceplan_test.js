/* Test af staevneplan/js/raceplan.js (ren raceplan-logik):  node tests/raceplan_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
function b64u(s) { return Buffer.from(s, 'utf8').toString('base64').split('=').join('').split('+').join('-').split('/').join('_'); }

var sb = { console: console };
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/parser.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var RP = sb.SPRaceplan, SL = sb.SSStartlist;

/* ---- tid: indlæsning og normalisering ---- */
function norm(s) { var p = RP.parseTime(s); return p.ok ? (p.empty ? '' : p.text) : null; }
check('parse "1:05,32"', norm('1:05,32') === '1:05,32');
check('parse "1:05.32"', norm('1:05.32') === '1:05,32');
check('parse "65.32" -> 1:05,32', norm('65.32') === '1:05,32');
check('parse "32,10" -> 32,10', norm('32,10') === '32,10');
check('parse hele sekunder "32" -> 32,00', norm('32') === '32,00');
check('parse "1:05" -> 1:05,00', norm('1:05') === '1:05,00');
check('parse ét decimal "32,1" -> 32,10', norm('32,1') === '32,10');
check('parse "1:05,3" -> 1:05,30', norm('1:05,3') === '1:05,30');
check('parse med mellemrum', norm('  1:05 , 32 ') === '1:05,32');
check('parse "2:00,00" -> 2:00,00', norm('2:00,00') === '2:00,00');
check('parse "125,40" -> 2:05,40', norm('125,40') === '2:05,40');
check('parse tom er gyldig og tom', RP.parseTime('').ok && RP.parseTime('').empty && RP.parseTime(null).empty);
check('parse hs-værdi', RP.parseTime('1:05,32').hs === 6532 && RP.parseTime('32,10').hs === 3210);
['abc', '1:75,00', '1:2:3', '32,123', '-5', '0', '0,00', '1:05,', ',50', '1;05', '99999'].forEach(function (s) {
  var p = RP.parseTime(s); check('parse ugyldig: "' + s + '"', !p.ok && typeof p.error === 'string' && p.error.length > 0);
});
check('fmtTime', RP.fmtTime(6532) === '1:05,32' && RP.fmtTime(3210) === '32,10' && RP.fmtTime(5) === '0,05' && RP.fmtTime(360000) === '60:00,00');
check('fmtDiff', RP.fmtDiff(40) === '+0,40' && RP.fmtDiff(-105) === '−1,05' && RP.fmtDiff(0) === '±0,00' && RP.fmtDiff(null) === '');

/* ---- mellemtider ---- */
check('splitCount 100 m = 2', RP.splitCount(100, 1) === 2);
check('splitCount 400 m = 8', RP.splitCount(400, 1) === 8);
check('splitCount 1500 m = 30', RP.splitCount(1500, 1) === 30);
check('splitCount 50 m = 1', RP.splitCount(50, 1) === 1);
check('splitCount 25 m giver mindst 1', RP.splitCount(25, 1) === 1);
check('splitCount stafet 4x100 = 2 pr. ben', RP.splitCount(400, 4) === 2);
check('splitCount stafet 4x50 = 1 pr. ben', RP.splitCount(200, 4) === 1);
check('splitCount stafet 4x200 = 4 pr. ben', RP.splitCount(800, 4) === 4);
check('splitCount ukendt distance = 0', RP.splitCount(0, 1) === 0 && RP.splitCount(null) === 0);
check('legDistance', RP.legDistance(400, 4) === 100 && RP.legDistance(200, 1) === 200);

var hs = RP.splitValues(['31,20', '33,10', '', 'xx']);
check('splitValues: ugyldig/tom -> null', hs.join() === '3120,3310,,');
check('cumulative', RP.cumulative([3120, 3310]).join() === '3120,6430');
check('cumulative: hul stopper kumulering', RP.cumulative([3120, null, 3000]).join() === '3120,,');
var sm = RP.sumSplits([3120, 3310], 2);
check('sumSplits komplet', sm.sum === 6430 && sm.complete && sm.filled === 2);
check('sumSplits ufuldstændig', !RP.sumSplits([3120, null], 2).complete && RP.sumSplits([3120, null], 2).filled === 1);
check('forskel sum vs mål: 1:04,30 mod 1:05,00 = −0,70', RP.fmtDiff(6430 - RP.parseTime('1:05,00').hs) === '−0,70');
check('normSplits normaliserer', RP.normSplits(['31.2', '1:03,1'], 2).join('|') === '31,20|1:03,10');
check('normSplits alt tomt -> null', RP.normSplits(['', ' '], 2) === null);
check('normSplits fylder op til n', RP.normSplits(['31,20'], 3).join('|') === '31,20||');

/* ---- indhold og status ---- */
check('hasContent: tom/kun kontekst', !RP.hasContent({}) && !RP.hasContent({ evNumber: 3, swimmerName: 'Ida Test', club: 'Testklubben' }) && !RP.hasContent({ notes: '  ', splitsPlan: ['', ''] }));
check('hasContent: felt udfyldt', RP.hasContent({ notes: 'x' }) && RP.hasContent({ splitsPlan: ['', '31,20'] }));
check('hasContent: nye felter (svømmer-uddyb, gik godt, forbedres) og tidligere felter', RP.hasContent({ swimmerNote: 'x' }) && RP.hasContent({ wentWell: 'x' }) && RP.hasContent({ improve: 'x' }) && RP.hasContent({ evalOverall: 'x' }) && RP.hasContent({ tempo: 'x' }) && RP.hasContent({ evalStart: 'x' }) && !RP.hasContent({ improve: ' ' }));
check('status', RP.status({}) === 'Ikke evalueret' && RP.status({ actualTime: '1:05,32' }) === 'Tid noteret' &&
  RP.status({ improve: 'ok', evalOverall: 'ok' }) === 'Evaluering 2/3' && RP.status({ wentWell: 'a', improve: 'a', evalOverall: 'a' }) === 'Evalueret');
check('status: tidligere evalueringsfelter tæller som evalueret', RP.status({ evalStart: 'a', evalTurns: 'a' }) === 'Evalueret' && RP.status({ tempo: 'x' }) === 'Ikke evalueret');
check('hasContent/status: evalueringschips', RP.hasContent({ wentWellPoints: ['pull'] }) && RP.status({ improvePoints: ['kick'] }) === 'Evaluering 1/3' && RP.AFTER.indexOf('wentWellPoints') !== -1 && RP.AFTER.indexOf('improvePoints') !== -1);
check('felter: før/efter/tidligere', RP.BEFORE.indexOf('swimmerNote') !== -1 && RP.BEFORE.indexOf('notes') !== -1 && RP.AFTER.indexOf('wentWell') !== -1 && RP.AFTER.indexOf('improve') !== -1 && RP.AFTER.indexOf('evalOverall') !== -1 && RP.EVALS.length === 3 &&
  RP.LEGACY.indexOf('focusEval') !== -1 && RP.LEGACY.indexOf('evalTempo') !== -1 && RP.LEGACY.indexOf('start') !== -1 && RP.BEFORE.concat(RP.AFTER).every(function (k) { return RP.LEGACY.indexOf(k) === -1; }));

/* ---- dokument-id ---- */
var ida = { name: 'Ida Test', club: 'Testklubben' };
var key = '12|' + SL.swimmerKey(ida);
check('docKey = løbsnummer|svømmernøgle', RP.docKey(12, SL.swimmerKey(ida)) === key && key === '12|ida test|testklubben');
check('docId = rp:base64url(nøgle)', RP.docIdFor(12, SL.swimmerKey(ida)) === 'rp:' + b64u(key));
check('docId ignorerer store/små bogstaver og ekstra mellemrum', RP.docIdFor(12, SL.swimmerKey({ name: ' IDA  test ', club: 'TESTKLUBBEN' })) === RP.docIdFor(12, SL.swimmerKey(ida)));
check('docId: andet løb giver andet id', RP.docIdFor(13, SL.swimmerKey(ida)) !== RP.docIdFor(12, SL.swimmerKey(ida)));
check('docId er gyldigt', sb.SPDocs.validId(RP.docIdFor(12, SL.swimmerKey({ name: 'Åse Ørsted-Næsby', club: 'Svømmeklubben Æ' }))));

/* ---- kontekst, start-indeks og forældreløse planer ---- */
var ev12 = { id: 'e12', number: 12, distance: 100, legs: 1, stroke: 'Fri', gender: 'Piger', entries: [{ name: 'Ida Test', club: 'Testklubben', heat: 2, lane: 3 }, { name: 'Bo Prøve', club: 'Andenklub', heat: 1, lane: 1 }] };
var ev20 = { id: 'e20', number: 20, distance: 400, legs: 4, stroke: 'Medley', gender: 'Mix', relay: true, entries: [{ name: 'Testklubben A', club: 'Testklubben', heat: 1, lane: 4 }] };
var meet = { sessions: [{ id: 's1', events: [ev12] }, { id: 's2', events: [ev20] }] };
var ctx = RP.buildContext(ev12, ev12.entries[0], 's1');
check('buildContext', ctx.evNumber === 12 && ctx.evLabel === '100m Fri Piger' && ctx.swimmerName === 'Ida Test' && ctx.club === 'Testklubben' && ctx.sessionId === 's1' && ctx.distance === 100 && ctx.legs === 1);
check('buildContext stafet', RP.buildContext(ev20, ev20.entries[0], 's2').evLabel === '4x100m Medley Mix' && RP.buildContext(ev20, ev20.entries[0], 's2').legs === 4);
var idx = RP.startIndex(meet, SL.swimmerKey);
check('startIndex: ét id pr. start over afsnit', Object.keys(idx).length === 3 && idx[RP.docIdFor(12, SL.swimmerKey(ida))].sessionId === 's1' && idx[RP.docIdFor(12, SL.swimmerKey(ida))].heat === 2);
var plans = [
  { id: RP.docIdFor(12, SL.swimmerKey(ida)), v: { evNumber: 12, swimmerName: 'Ida Test', club: 'Testklubben', notes: 'a' } },
  { id: RP.docIdFor(99, SL.swimmerKey(ida)), v: { evNumber: 99, swimmerName: 'Ida Test', club: 'Testklubben', notes: 'b' } },
  { id: RP.docIdFor(12, SL.swimmerKey({ name: 'Mads Væk', club: 'Testklubben' })), v: { evNumber: 12, swimmerName: 'Mads Væk', club: 'Testklubben', notes: 'c' } }
];
check('isOrphan: findes / nyt løbsnummer / svømmer væk', !RP.isOrphan(plans[0].id, idx) && RP.isOrphan(plans[1].id, idx) && RP.isOrphan(plans[2].id, idx));
var so = RP.splitOrphans(plans, idx);
check('splitOrphans: 1 med start, 2 forældreløse (ingen slettes)', so.withStart.length === 1 && so.orphans.length === 2 && so.withStart.length + so.orphans.length === plans.length);
/* efter en opdatering hvor Ida flytter fra løb 12 til 13: planen for 12 bliver forældreløs, den bevares */
ev12.entries = ev12.entries.slice(1); var ev13 = { id: 'e13', number: 13, distance: 100, legs: 1, stroke: 'Ryg', gender: 'Piger', entries: [ida] };
meet.sessions[0].events.push(ev13);
var idx2 = RP.startIndex(meet, SL.swimmerKey);
check('orphan efter startlisteopdatering', RP.isOrphan(plans[0].id, idx2) && !RP.isOrphan(RP.docIdFor(13, SL.swimmerKey(ida)), idx2));

/* ---- gruppering ---- */
var g = RP.groupBySwimmer(plans.concat([{ id: 'rp:x', v: { evNumber: 5, swimmerName: 'Zoe Alm', club: 'Testklubben' } }, { id: 'rp:y', v: { evNumber: 2, swimmerName: 'ida test', club: 'TESTKLUBBEN' } }]), SL.swimmerKey);
check('groupBySwimmer: A–Å og samlet pr. svømmer', g.map(function (x) { return x.name; }).join() === 'Ida Test,Mads Væk,Zoe Alm' && g[0].plans.length === 3);
check('groupBySwimmer: planer sorteret efter løbsnummer', g[0].plans.map(function (p) { return p.v.evNumber; }).join() === '2,12,99');

/* ---- runder: nøgle, id'er, kontekst, kopiér fra indledende ---- */
function mkEv(n, round, entries) { return { id: 'e' + n + (round || ''), number: n, distance: 100, legs: 1, stroke: 'Medley', gender: 'Herrer', round: round, entries: entries || [{ heat: 1, lane: 3, name: 'Ida Test', club: 'Klub A', birthYear: 2010 }] }; }
var kk = SL.swimmerKey({ name: 'Ida Test', club: 'Klub A' });
check('docIdFor uden/med tom runde = uændret id (bagudkompatibelt)', RP.docIdFor(1, kk) === 'rp:' + b64u('1|' + kk) && RP.docIdFor(1, kk, '') === RP.docIdFor(1, kk) && RP.docKey(1, kk, 'final') === '1~final|' + kk);
check('docIdFor: finale og indledende får hver sit id', RP.docIdFor(1, kk, 'final') !== RP.docIdFor(1, kk, '') && RP.docIdFor(1, kk, 'semi') !== RP.docIdFor(1, kk, 'final'));
var mPF = { sessions: [{ id: 'm', events: [mkEv(1, 'prelim'), mkEv(9, 'final')] }, { id: 'a', events: [mkEv(1, 'final'), mkEv(9, 'final')] }] };
check('roundKey: indledende + finale af samme løb -> "" og "final"', RP.roundKey(mPF.sessions[0].events[0], mPF) === '' && RP.roundKey(mPF.sessions[1].events[0], mPF) === 'final');
check('roundKey: tidsfinale (800 m formiddag + aften) deler grundnøgle', RP.roundKey(mPF.sessions[0].events[1], mPF) === '' && RP.roundKey(mPF.sessions[1].events[1], mPF) === '');
check('roundKey: finale importeret før/uden indledende, men tidsplanen (deltagerliste) har "Indledende heat"', RP.roundKey(mkEv(1, 'final'), { sessions: [{ id: 'x', kind: 'entries', events: [mkEv(1, 'prelim')] }, { id: 'y', events: [mkEv(1, 'final')] }] }) === 'final');
check('roundKey: stævne uden runder (ældre) -> altid grundnøgle', RP.roundKey(mkEv(1, undefined), { sessions: [{ events: [mkEv(1, undefined)] }] }) === '');
var idxPF = RP.startIndex(mPF, SL.swimmerKey);
check('startIndex: indledende og finale er to forskellige planer', idxPF[RP.docIdFor(1, kk, '')].sessionId === 'm' && idxPF[RP.docIdFor(1, kk, 'final')].sessionId === 'a' && idxPF[RP.docIdFor(9, kk, '')] && !idxPF[RP.docIdFor(9, kk, 'final')]);
check('ældre plan (uden runde) finder indledende start, når finalelisten kommer', !RP.isOrphan(RP.docIdFor(1, kk), idxPF));
check('buildContext: runde gemmes (final) / udelades (tidsfinale)', RP.buildContext(mPF.sessions[1].events[0], { name: 'Ida Test', club: 'Klub A' }, 'a', 25, mPF).round === 'final' && RP.buildContext(mPF.sessions[1].events[1], { name: 'Ida Test', club: 'Klub A' }, 'a', 25, mPF).round === null);
check('roundText: indledende vises kun når løbet har en senere runde', RP.roundText(mPF.sessions[0].events[0], mPF) === 'Indledende' && RP.roundText(mPF.sessions[1].events[0], mPF) === 'Finale' && RP.roundText(mPF.sessions[0].events[1], mPF) === '' && RP.roundText(mkEv(3, 'prelim'), { sessions: [{ events: [mkEv(3, 'prelim')] }] }) === '');
check('roundText: Finale A / B', RP.roundText(mkEv(1, 'finalA'), mPF) === 'Finale A' && RP.roundText(mkEv(1, 'finalB'), mPF) === 'Finale B' && RP.roundText(mkEv(1, 'semi'), mPF) === 'Semifinale');
sb.SSI18n.setLang('en');
check('roundText EN', RP.roundText(mPF.sessions[1].events[0], mPF) === 'Final' && RP.roundText(mPF.sessions[0].events[0], mPF) === 'Heats');
sb.SSI18n.setLang('da');
var grp = RP.groupBySwimmer([{ id: 'b', v: { swimmerName: 'Ida Test', club: 'Klub A', evNumber: 1, round: 'final' } }, { id: 'a', v: { swimmerName: 'Ida Test', club: 'Klub A', evNumber: 1 } }], SL.swimmerKey);
check('groupBySwimmer: indledende før finale i samme løb', grp[0].plans[0].id === 'a');
/* kopiér fra indledende */
var store = {};
store[RP.docIdFor(1, kk, '')] = { focusPoints: ['a', 'b'], swimmerNote: 'Rolig start', notes: 'Husk vendinger', targetTime: '1:05,00', splitsPlan: ['31,00', '34,00'], wentWell: 'God', actualTime: '1:06,00', evalOverall: 'Fint' };
var gv = function (id) { return store[id] || {}; };
var src = RP.copySource(1, kk, 'final', gv);
check('copySource: finale finder indledende plan', src && src.id === RP.docIdFor(1, kk, '') && src.key === '');
check('copySource: ingen kilde for indledende selv, eller uden indhold', RP.copySource(1, kk, '', gv) === null && RP.copySource(2, kk, 'final', gv) === null);
store[RP.docIdFor(1, kk, 'semi')] = { notes: 'Semi-note' };
check('copySource: finale foretrækker semifinalen', RP.copySource(1, kk, 'final', gv).key === 'semi' && RP.copySource(1, kk, 'semi', gv).key === '');
var cf = RP.copyFields(store[RP.docIdFor(1, kk, '')]);
check('copyFields: planlægning kopieres, evaluering ikke', JSON.stringify(Object.keys(cf).sort()) === JSON.stringify(['focusPoints', 'notes', 'splitsPlan', 'swimmerNote', 'targetTime']) && cf.splitsPlan !== store[RP.docIdFor(1, kk, '')].splitsPlan && cf.targetTime === '1:05,00');
console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
