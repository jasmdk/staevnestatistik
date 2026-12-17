/* Test af staevneplan/js/history.js (svømmerhistorik, fokuspunkt-statistik, gentagne punkter, tidslinje og indlæser):  node tests/history_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

var sb = { console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/storage.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/focuspoints.js', 'staevneplan/js/history.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var H = sb.SPHistory, RP = sb.SPRaceplan, SPDocs = sb.SPDocs, SSStorage = sb.SSStorage, SL = sb.SSStartlist;

/* ---- identitet ---- */
check('sameSwimmer: samme navn+klub (store/små bogstaver, mellemrum)', H.sameSwimmer({ name: 'Ida Test', club: 'Testklubben' }, { name: ' ida  TEST ', club: 'TESTKLUBBEN' }));
check('sameSwimmer: samme navn, anden klub, uden fødselsår -> ikke samme', !H.sameSwimmer({ name: 'Ida Test', club: 'Testklubben' }, { name: 'Ida Test', club: 'Andenklub' }));
check('sameSwimmer: samme navn, anden klub, kun den ene kender fødselsår -> ikke samme', !H.sameSwimmer({ name: 'Ida Test', club: 'A', birthYear: 2012 }, { name: 'Ida Test', club: 'B' }));
check('sameSwimmer: samme navn + samme fødselsår, anden klub -> samme (klubskifte)', H.sameSwimmer({ name: 'Ida Test', club: 'A', birthYear: 2012 }, { name: 'ida test', club: 'B', birthYear: '2012' }));
check('sameSwimmer: samme navn, forskelligt fødselsår -> ikke samme', !H.sameSwimmer({ name: 'Ida Test', club: 'A', birthYear: 2012 }, { name: 'Ida Test', club: 'B', birthYear: 2013 }));
check('sameSwimmer: forskelligt navn, samme fødselsår og klub -> ikke samme', !H.sameSwimmer({ name: 'Ida Test', club: 'A', birthYear: 2012 }, { name: 'Ida Prøve', club: 'A', birthYear: 2012 }));
check('sameSwimmer: punktum/komma i navn ignoreres ved fødselsårsmatch', H.sameSwimmer({ name: 'Ida T. Test', club: 'A', birthYear: 2012 }, { name: 'Ida T Test', club: 'B', birthYear: 2012 }));
check('sameSwimmer: samme nøgle som SSStartlist.swimmerKey', H.sameSwimmer({ name: 'Åse Ørsted', club: 'Svømmeklubben Æ' }, { name: 'åse  ørsted', club: 'svømmeklubben æ' }) && SL.swimmerKey({ name: 'Åse Ørsted', club: 'X' }) === 'åse ørsted|x');

/* ---- data ---- */
function plan(mid, meet, ev, label, name, club, v) {
  var base = { evNumber: ev, evLabel: label, swimmerName: name, club: club };
  Object.keys(v || {}).forEach(function (k) { base[k] = v[k]; });
  return { meetId: mid, meet: meet, id: RP.docIdFor(ev, SL.swimmerKey({ name: name, club: club })), v: base };
}
var mA = { id: 'mA', name: 'Efterårsstævnet', startDate: '2026-10-10', endDate: '2026-10-11', createdAt: 1, archived: true };
var mB = { id: 'mB', name: 'Vinterstævnet', startDate: '2026-12-05', endDate: '2026-12-06', createdAt: 2 };
var mC = { id: 'mC', name: 'Forårsstævnet', startDate: '2026-03-01', endDate: '2026-03-02', createdAt: 3 };
var ida = { name: 'Ida Test', club: 'Testklubben' };
var LONG = 'Fin race, men for langsom start. ' + new Array(40).join('Lang tekst ');
var recs = [
  plan('mA', mA, 12, '100m Fri Piger', ida.name, ida.club, { targetTime: '1:05,00', actualTime: '1:05,40', focusPoints: ['start', 'turn', 'breathing'], wentWellPoints: ['turn'], improvePoints: ['start', 'pacing'], improve: 'Startspringet var for fladt', evalOverall: LONG, wentWell: 'God vending' }),
  plan('mA', mA, 3, '50m Fri Piger', ida.name, ida.club, { targetTime: '30,00', actualTime: '29,50', focusPoints: ['start'] }),
  plan('mB', mB, 5, '100m Ryg Piger', ida.name, ida.club, { targetTime: '1:10,00', focusPoints: ['streamline', 'start', 'findes.ikke'], improvePoints: ['start', 'findes.ikke'], improve: 'Mere streamline efter vending' }),
  plan('mB', mB, 9, '200m Fri Piger', ida.name, ida.club, { notes: 'kun noter' }),
  plan('mC', mC, 4, '100m Fri Piger', ida.name, ida.club, { targetTime: '1:07,00', actualTime: '1:06,00', focusPoints: ['turn'], wentWellPoints: ['turn', 'finish'], evalOverall: 'Godt løb' }),
  plan('mC', mC, 6, '100m Fri Piger', 'Bo Prøve', 'Andenklub', { targetTime: '1:00,00', actualTime: '1:01,00', focusPoints: ['start'], improve: 'Bos tekst' }),
  plan('mC', mC, 7, '100m Bryst Piger', ida.name, ida.club, { focusPoints: [], focusEval: {} }),                       /* tom plan: tæller ikke */
  plan('mC', mC, 8, '100m Fri Piger', 'ida test', 'Nyklub', { birthYear: 2012, targetTime: '1:06,00', focusPoints: ['start'] })   /* klubskifte, genkendt via fødselsår */
];
recs[0].v.birthYear = 2012;   /* kendt fødselsår på én post med korrekt klub, så klubskiftet kan genkendes */
var res = H.build({ name: 'Ida Test', club: 'Testklubben' }, recs, {});
check('build: kun Idas planer med indhold (klubskifte matcher via fødselsår, Bo og tom plan udenfor)', res.races.length === 6 && res.stats.races === 6);
check('build: grupper pr. stævne, nyeste stævne først (arkiverede med)', res.groups.map(function (g) { return g.meetId; }).join() === 'mB,mA,mC' && res.groups[1].meet.archived === true);
check('build: løb i løbsrækkefølge inden for stævnet', res.groups[1].races.map(function (r) { return r.evNumber; }).join() === '3,12');
var r12 = res.groups[1].races[1];
check('løb: mål, opnået og forskel (opnået − mål = +0,40)', r12.targetText === '1:05,00' && r12.actualText === '1:05,40' && r12.diffHs === 40 && RP.fmtDiff(r12.diffHs) === '+0,40');
check('løb: valgte fokuspunkter med tekst i valgrækkefølge', r12.points.map(function (p) { return p.id + ':' + p.label; }).join() === 'start:Startspring,turn:Vending,breathing:Vejrtrækning' && r12.oldPoints.length === 0);
var r5 = res.groups[0].races[0];
check('løb: gik godt / kan forbedres-chips (ukendte ignoreres)', r12.wellPoints.map(function (p) { return p.id; }).join() === 'turn' && r12.improvePoints.map(function (p) { return p.id + ':' + p.label; }).join() === 'start:Startspring,pacing:Udlæg' && r5.improvePoints.length === 1);
check('løb: tekster i rækkefølgen forbedres, træner, gik godt', r12.evals.map(function (e) { return e.key; }).join() === 'improve,evalOverall,wentWell' && r12.evals[0].text === 'Startspringet var for fladt');
check('shorten kan forkorte lang tekst', H.shorten(r12.evals[1].text, 60).length <= 60 && /…$/.test(H.shorten(r12.evals[1].text, 60)) && H.shorten('kort', 60) === 'kort');
check('løb: ukendt fokuspunkt-id ignoreres ved visning', r5.points.length === 2 && r5.points.every(function (p) { return p.id !== 'findes.ikke'; }) && r5.diffHs === null && r5.actualText === '');
check('løb uden mål/tid: ingen forskel', res.groups[0].races.filter(function (r) { return r.diffHs !== null; }).length === 0);
var st = res.stats;
check('statistik: evaluerede løb (12, 5 og 4)', st.evaluated === 3);
check('statistik: gennemsnitlig afvigelse = (40 − 50 − 100)/3 hs', st.diffCount === 3 && st.avgDiffHs === Math.round((40 - 50 - 100) / 3));
var sp = function (id) { return st.points.filter(function (p) { return p.id === id; })[0]; };
check('statistik pr. punkt: Startspring fokus 4/6 (67 %), kan forbedres 2 (33 %), gik godt 0', sp('start').focus === 4 && sp('start').focusPct === 67 && sp('start').improve === 2 && sp('start').improvePct === 33 && sp('start').well === 0 && sp('start').label === 'Startspring');
check('statistik pr. punkt: Vending gik godt 2, Indslag gik godt 1, Udlæg kan forbedres 1', sp('turn').focus === 2 && sp('turn').well === 2 && sp('turn').wellPct === 33 && sp('finish').well === 1 && sp('finish').focus === 0 && sp('pacing').improve === 1);
check('statistik: sorteret efter kan forbedres, så fokus, så listens rækkefølge', st.points.map(function (p) { return p.id; }).join() === 'start,pacing,turn,streamline,breathing,finish');
check('statistik: ukendte id\'er tælles ikke', !st.points.some(function (p) { return p.id === 'findes.ikke'; }));
check('gentaget problem = kan forbedres i mindst 2 løb (fokus alene tæller ikke)', st.repeated.map(function (p) { return p.id; }).join() === 'start' && !sp('turn').repeated && !sp('pacing').repeated);
check('dublet-id i samme plan tælles én gang', H.build(ida, [plan('mA', mA, 1, '100m Fri Piger', ida.name, ida.club, { focusPoints: ['kick', 'kick', 'pull'] })], {}).stats.points.filter(function (p) { return p.id === 'kick'; })[0].focus === 1);
check('ét løb er ikke gentaget; tomt resultat', H.build(ida, [recs[1]], {}).stats.repeated.length === 0 && H.build(ida, [], {}).stats.races === 0 && H.build(ida, [], {}).races.length === 0 && H.build(ida, [], {}).stats.points.length === 0 && H.build(ida, [], {}).timeline.length === 0);

/* tidslinje: løb med tekst, nyeste stævne først, løbsrækkefølge i stævnet; med stævne og løb */
var tl = res.timeline;
check('tidslinje: kun løb med evaluering (5, 12, 4), nyeste stævne først', tl.map(function (e) { return e.meetId + ':' + e.race.evNumber; }).join() === 'mB:5,mA:12,mC:4' && tl[0].meet.name === 'Vinterstævnet' && tl[1].race.evLabel === '100m Fri Piger');
check('tidslinje: løb med kun chips kommer med (tekst eller punkter)', H.build(ida, [plan('mA', mA, 30, '50m Fri Piger', ida.name, ida.club, { improvePoints: ['kick'] })], {}).timeline.length === 1);
check('tidslinje: løbets tekster med', tl[0].race.evals.length === 1 && tl[0].race.evals[0].key === 'improve' && tl[2].race.evals[0].key === 'evalOverall' && tl[2].race.evals[0].text === 'Godt løb');

/* medley: namespacede id'er er egne poster i statistikken (ikke slået sammen med det almindelige punkt) */
var medRecs = [
  plan('mA', mA, 30, '200m Medley Piger', ida.name, ida.club, { focusPoints: ['fly:pull', 'pull'], improvePoints: ['fly:pull', 'free:turn'] }),
  plan('mB', mB, 31, '200m Medley Piger', ida.name, ida.club, { focusPoints: ['fly:pull'], improvePoints: ['fly:pull'], wentWellPoints: ['back:kick'] })
];
var ms = H.build(ida, medRecs, {}).stats;
var mp = function (id) { return ms.points.filter(function (p) { return p.id === id; })[0]; };
check('medley-statistik: Butterfly: Armtag som eget punkt (fokus 2, kan forbedres 2 = gentaget), almindeligt Armtag for sig', mp('fly:pull').label === 'Butterfly: Armtag' && mp('fly:pull').focus === 2 && mp('fly:pull').improve === 2 && mp('fly:pull').repeated && mp('pull').focus === 1 && mp('pull').improve === 0 && !mp('pull').repeated);
check('medley-statistik: sortering uændret (kan forbedres, så fokus), øvrige punkter', ms.points.map(function (p) { return p.id; }).join() === 'fly:pull,free:turn,pull,back:kick' && mp('back:kick').well === 1 && mp('free:turn').improve === 1);
check('medley: løbets punkter har fulde tekster', H.build(ida, medRecs, {}).races.filter(function (r) { return r.evNumber === 30; })[0].points.map(function (p) { return p.label; }).join() === 'Butterfly: Armtag,Armtag');

/* tidligere udgave: gamle fokuspunkter og evalueringsfelter bevares og vises, men tæller ikke i den nye statistik */
var oldRec = plan('mA', mA, 20, '100m Fri Piger', ida.name, ida.club, { focusPoints: ['start.reaction', 'start'], focusEval: { 'start.reaction': 'bad' }, evalStart: 'For sen reaktion', tempo: 'gammel plan' });
var ro = H.build(ida, [oldRec], {}), rx = ro.races[0];
check('tidligere: gammelt punkt med vurdering vises som oldPoints, nyt punkt som points', rx.oldPoints.length === 1 && rx.oldPoints[0].id === 'start.reaction' && rx.oldPoints[0].rating === 'bad' && rx.oldPoints[0].label === 'Hurtig reaktion på startsignalet' && rx.points.map(function (p) { return p.id; }).join() === 'start');
check('tidligere: gammelt evalueringsfelt med i tidslinjen og tæller som evalueret; gamle punkter ikke i statistikken', rx.evals.length === 1 && rx.evals[0].key === 'evalStart' && rx.evaluated && ro.timeline.length === 1 && ro.stats.points.length === 1 && ro.stats.points[0].id === 'start');
check('tidligere: plan med kun gamle felter tæller som plan', H.build(ida, [plan('mA', mA, 21, '50m Fri Piger', ida.name, ida.club, { tempo: 'x' })], {}).races.length === 1);

/* fødselsår fra startlisten (ældre planer uden birthYear) */
var old = [
  plan('mA', mA, 1, '100m Fri Piger', 'Ida Test', 'Testklubben', { notes: 'a' }),
  plan('mB', mB, 1, '100m Fri Piger', 'Ida Test', 'Nyklub', { notes: 'b' })
];
check('uden fødselsår matches kun på navn+klub', H.build(ida, old, {}).races.length === 1);
var by = function (v) { return 2012; };
check('birthYearOf fra startlisten forbinder klubskifte', H.build({ name: 'Ida Test', club: 'Testklubben', birthYear: 2012 }, old, { birthYearOf: by }).races.length === 2 && H.build(ida, old, { birthYearOf: by }).races.length === 2);
check('forkert fødselsår på målet matcher ikke klubskifte', H.build({ name: 'Ida Test', club: 'Testklubben', birthYear: 2011 }, old, { birthYearOf: by }).races.length === 1);

/* ---- trænerens note pr. stævne ---- */
function noteRec(mid, meet, name, club, text, by) { return { meetId: mid, meet: meet, id: sb.SPDocs.docId('sn', SL.swimmerKey({ name: name, club: club })), v: { note: text, swimmerName: name, club: club, birthYear: by || null } }; }
var nres = H.build(ida, recs, { notes: [noteRec('mA', mA, ida.name, ida.club, 'Lige kommet over en skulderskade'), noteRec('mB', mB, ida.name, ida.club, '  '), noteRec('mA', mA, 'Bo Prøve', 'Andenklub', 'andens note')] });
check('historik: note pr. stævne på stævnets gruppe', nres.groups.filter(function (g) { return g.meetId === 'mA'; })[0].note === 'Lige kommet over en skulderskade');
check('historik: tom note og andres noter ignoreres', !nres.groups.filter(function (g) { return g.meetId === 'mB'; })[0].note && nres.groups.every(function (g) { return g.note !== 'andens note'; }));
var nOnly = H.build(ida, [], { notes: [noteRec('mC', mC, ida.name, ida.club, 'fokus på det sociale')] });
check('historik: stævne med note men uden planer får en gruppe uden løb', nOnly.groups.length === 1 && nOnly.groups[0].races.length === 0 && nOnly.groups[0].note === 'fokus på det sociale' && nOnly.races.length === 0 && nOnly.stats.races === 0);
check('historik: note følger klubskifte via fødselsår', H.build({ name: 'Ida Test', club: 'Nyklub', birthYear: 2012 }, [], { notes: [noteRec('mA', mA, 'Ida Test', 'Testklubben', 'x', 2012)] }).groups.length === 1);
check('historik uden notes er uændret', H.build(ida, recs, {}).groups.every(function (g) { return g.note === undefined; }));

/* ---- indlæser: kun manglende stævner, offline-tilpasset, cache pr. session ---- */
function fakeServer() {
  var srv = { docs: {}, seq: 0, calls: [], down: false };
  srv.api = function (method, url) {
    srv.calls.push(method + ' ' + url);
    if (srv.down) return Promise.reject({ net: true, message: 'Ingen forbindelse' });
    var m = /^meets\/([^/]+)\/mine(?:\/changes\?since=(\d+))?$/.exec(url);
    if (!m || method !== 'GET') return Promise.reject({ status: 404, message: 'ukendt' });
    var docs = srv.docs[m[1]] || {}, out = Object.keys(docs).map(function (id) { return { id: id, fields: docs[id], seq: 1 }; });
    return Promise.resolve({ docs: out, seq: Math.max(1, srv.seq) });
  };
  return srv;
}
function fields(o) { var f = {}; Object.keys(o).forEach(function (k) { f[k] = { v: o[k], t: 5 }; }); return f; }
(async function () {
  var srv = fakeServer(), store = SSStorage.memory();
  var idB = RP.docIdFor(5, SL.swimmerKey(ida)), idC = RP.docIdFor(4, SL.swimmerKey(ida));
  srv.docs.mB = {}; srv.docs.mB[idB] = fields({ evNumber: 5, evLabel: '100m Ryg Piger', swimmerName: 'Ida Test', club: 'Testklubben', focusPoints: ['kick'], improve: 'Mere benspark' });
  srv.docs.mC = {}; srv.docs.mC[idC] = fields({ evNumber: 4, evLabel: '100m Fri Piger', swimmerName: 'Ida Test', club: 'Testklubben', targetTime: '1:07,00' });
  srv.docs.mA = {};
  var docs = SPDocs.create({ api: srv.api, storage: store, key: function (n) { return 'sp1.u.' + n; }, online: function () { return !srv.down; } });
  docs.load();
  await docs.pull('mA');                        /* mA ligger allerede lokalt (som det aktuelle stævne) */
  srv.calls.length = 0;
  var updates = 0, pendSeen = [];
  var ld = H.createLoader({ docs: docs, online: function () { return !srv.down; }, meetIds: function () { return ['mA', 'mB', 'mC']; } });
  await ld.load(function (s) { updates++; pendSeen.push(s.pending); });
  check('indlæser: henter kun de stævner der ikke er lokale (mB, mC – ikke mA)', srv.calls.length === 2 && srv.calls.every(function (c) { return /meets\/m[BC]\/mine$/.test(c); }));
  check('indlæser: tilstand — ingen mangler, 2 hentet, "henter"-tæller gik 2 -> 0', ld.state.done && ld.state.fetched === 2 && ld.state.missing.length === 0 && pendSeen[0] === 2 && pendSeen[pendSeen.length - 1] === 0 && updates >= 3);
  check('indlæser: dokumenterne ligger nu i docs (samme lager som appen)', docs.list('mB', 'rp').length === 1 && docs.list('mC', 'rp').length === 1);
  var docs2 = SPDocs.create({ api: srv.api, storage: store, key: function (n) { return 'sp1.u.' + n; }, online: function () { return false; } });
  docs2.load();
  check('cachet i lageret: efter genstart (offline) findes dokumenterne og seq', docs2.list('mC', 'rp').length === 1 && docs2.seq('mB') != null);
  srv.calls.length = 0;
  await ld.load();
  check('cache pr. session: andet kald henter ikke igen', srv.calls.length === 0);

  /* offline med delvise data */
  var srv2 = fakeServer(); srv2.docs.mB = srv.docs.mB; srv2.docs.mC = srv.docs.mC; srv2.down = true;
  var d3 = SPDocs.create({ api: srv2.api, storage: SSStorage.memory(), key: function (n) { return 'sp1.v.' + n; }, online: function () { return !srv2.down; } });
  d3.load();
  d3.setMany('mA', idB, { evNumber: 5, swimmerName: 'Ida Test', club: 'Testklubben', notes: 'lokal' });   /* kun lokalt data i mA */
  var l3 = H.createLoader({ docs: d3, online: function () { return !srv2.down; }, meetIds: function () { return ['mA', 'mB', 'mC']; } });
  await l3.load();
  check('offline: intet hentes, alle tre markeret som ikke hentet, ingen fejl', srv2.calls.length === 0 && l3.state.done && l3.state.pending === 0 && l3.state.missing.length === 3);
  check('offline: delvise data kan stadig bruges til historik', H.build(ida, [{ meetId: 'mA', meet: mA, id: idB, v: d3.get('mA', idB) }], {}).races.length === 1);
  srv2.down = false;
  await l3.load();
  check('online igen: de manglende hentes (mB, mC) – mA hentes også, da den ikke var hentet fra serveren', l3.state.missing.length === 0 && srv2.calls.length === 3);
  var before = srv2.calls.length;
  await l3.load();
  check('og så ikke mere', srv2.calls.length === before);

  /* fejl midtvejs: net forsvinder, ingen undtagelse */
  var srv4 = fakeServer(); srv4.docs.mB = {}; srv4.down = true;
  var d4 = SPDocs.create({ api: srv4.api, storage: SSStorage.memory(), key: function (n) { return 'sp1.w.' + n; }, online: function () { return true; } });
  d4.load();
  var l4 = H.createLoader({ docs: d4, online: function () { return true; }, meetIds: function () { return ['mB']; } });
  await l4.load();
  check('serverfejl: stævnet står som ikke hentet, uden undtagelse', l4.state.missing.join() === 'mB' && l4.state.fetched === 0 && !l4.state.running);

  console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
  process.exit(fails ? 1 : 0);
})();
