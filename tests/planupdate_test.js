/* Test af staevneplan/js/planupdate.js (ren logik til opdatering af startlister):  node tests/planupdate_test.js  (opfundne navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console }; sb.window = sb; vm.createContext(sb);
['ss-shared/js/util.js', 'ss-shared/js/parser.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/planupdate.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var U = sb.SPUpdate, SL = sb.SSStartlist, RP = sb.SPRaceplan, parse = sb.SSParser.parseSwimifyText;

/* ---- kandidatliste og signatur ---- */
var d = { files: [
  { type: 'Startliste', name: 'Lørdag', url: 'x/Lordag.pdf', date: '2026-12-06' },
  { type: 'Startliste', name: 'Søndag', url: 'x/Sondag.pdf', date: '2026-12-07' },
  { type: 'Resultat', name: 'Res', url: 'x/res.pdf' }
], meet: { name: 'Testcup', startDate: '2026-12-06', endDate: '2026-12-07', venue: { name: 'Hallen', city: 'Byen' } }, source: { id: 1 } };
var m = { sessions: [{ id: 'S1', sourceFile: 'Lordag.pdf', events: [] }] };
check('kandidater uden allerede hentede', U.startlistCands(d, m, false).length === 1 && U.startlistCands(d, m, false)[0].name === 'Søndag');
var c2 = U.startlistCands(d, m, true);
check('kandidater med allerede hentede: nye først, _have markeret', c2.length === 2 && !c2[0]._have && c2[1]._have && c2[1].name === 'Lørdag');
check('hasNews: ny startliste', U.hasNews(m, d) === true);
var m2 = { sessions: [{ sourceFile: 'Lordag.pdf' }, { sourceFile: 'Sondag.pdf' }] };
U.applySource(m2, d, true);
check('hasNews: intet nyt når alt er hentet og signatur ens', U.hasNews(m2, d) === false);
var d2 = JSON.parse(JSON.stringify(d)); d2.files[0].url = 'x/Lordag2.pdf';
check('hasNews: ny fil (nyt navn) er en ny startliste', U.hasNews(m2, d2) === true && U.newsOf(m2, d2).added[0] === 'Lørdag');
var d3 = JSON.parse(JSON.stringify(d)); d3.meet.organizer = 'Ny arrangør'; d3.meet.venue = { name: 'Andet sted' };
check('hasNews: ændret arrangør/sted giver ingen besked', U.hasNews(m2, d3) === false);
var d4 = JSON.parse(JSON.stringify(d)); d4.files.reverse();
check('hasNews: anden rækkefølge giver ingen besked', U.hasNews(m2, d4) === false);
var d5 = JSON.parse(JSON.stringify(d)); d5.files[1].date = '2026-12-08';
var n5 = U.newsOf(m2, d5);
check('newsOf: ny dato på hentet startliste = ændret', n5 && n5.changed.length === 1 && n5.changed[0] === 'Søndag' && !n5.added.length);
check('newsText: ændret', U.newsText(n5) === 'Startlisten «Søndag» er ændret (svømmetider.dk)');
check('changedKeys finder den ændrede fil', JSON.stringify(U.changedKeys(m2.files, d5)) === '{"Sondag.pdf":1}');
var m3 = { sessions: [{ sourceFile: 'Lordag.pdf' }] }; U.applySource(m3, d, true);
check('hasNews: kendt, ikke-hentet startliste giver ingen besked', U.hasNews(m3, d) === false);
var d6 = JSON.parse(JSON.stringify(d)); d6.files.push({ type: 'Startliste', name: 'Mandag', url: 'x/Man.pdf', date: '2026-12-08' });
check('hasNews: ny startliste efter den kendte liste', U.newsOf(m3, d6).added.join() === 'Mandag');
check('newsOf giver samme sig for samme kilde', U.newsOf(m3, d6).sig === U.newsOf(m3, JSON.parse(JSON.stringify(d6))).sig);
check('hasNews rører ikke stævnet', m2.organizer === '');

/* ---- 30-minutters begrænsning ---- */
var T = 1000000000000;
check('kontrol: aldrig kontrolleret -> ja', U.shouldCheck(null, T) && U.shouldCheck(undefined, T) && U.shouldCheck('', T));
check('kontrol: 10 min siden -> nej', U.shouldCheck(String(T), T + 10 * 60000) === false);
check('kontrol: præcis 30 min -> ja', U.shouldCheck(String(T), T + 30 * 60000) === true);
check('kontrol: ur stillet tilbage -> ja', U.shouldCheck(String(T), T - 5000) === true);

/* ---- rapport + raceplaner uden start ---- */
var OLD = ['Testcup', 'Svømmeh 25m Stævne dato: 6. dec  2026 to 6. dec  2026', 'Startliste',
  'Løb 1, 50m Fri Damer Final 1 (2)', 'Bane Navn Født Klub 10:00Start:Tilm',
  '3 Anna Test 2012 Klub A', '4 Bente Prøve 2013 Klub B', '5 Cecilie Eks 2011 Klub A',
  'Løb 3, 100m Ryg Herrer Final 1 (1)', 'Bane Navn Født Klub 10:20Start:Tilm', '3 Frode Fake 2009 Klub A'].join('\n');
var NEW = ['Testcup', 'Svømmeh 25m Stævne dato: 6. dec  2026 to 6. dec  2026', 'Startliste',
  'Løb 1, 50m Fri Damer Final 1 (2)', 'Bane Navn Født Klub 10:05Start:Tilm',
  '2 Anna Test 2012 Klub A', '4 Bente Prøve 2013 Klub B', '5 Gitte Ny 2012 Klub D'].join('\n');
var po = parse(OLD), pn = parse(NEW);
var old = { id: 'S1', name: 'Lørdag', events: po.events.map(function (e) { return Object.assign({ id: 'E' + e.number }, JSON.parse(JSON.stringify(e))); }) };
var res = SL.applyUpdate(old, pn);
var focusKeys = [SL.swimmerKey({ name: 'Anna Test', club: 'Klub A' }), SL.swimmerKey({ name: 'Cecilie Eks', club: 'Klub A' }), SL.swimmerKey({ name: 'Frode Fake', club: 'Klub A' })];
var ch = SL.diffSession(old, pn, focusKeys);
var rep = U.buildReport(ch, { oldSession: old, newSession: res.session, orphans: 2 });
check('rapport: fokus-svømmere først med navn og klub', rep.focus.length === 3 && rep.focus.filter(function (x) { return x.key; }).every(function (x) { return x.name && x.club; }));
check('rapport: ny bane/heat', rep.focus.some(function (x) { return x.kind === 'moved' && x.name === 'Anna Test' && /Ny bane\/heat/.test(x.text) && /bane 3/.test(x.text) && /bane 2/.test(x.text); }));
check('rapport: start fjernet', rep.focus.some(function (x) { return x.kind === 'removed' && x.name === 'Cecilie Eks' && /Start fjernet/.test(x.text); }));
check('rapport: løb fjernet for fokus-svømmer', rep.focus.some(function (x) { return x.kind === 'evRemoved' && /Løb 3/.test(x.text); }));
check('rapport: Gitte (ikke fokus) kun i samlede linjer', !rep.focus.some(function (x) { return x.name === 'Gitte Ny'; }) && rep.lines.some(function (l) { return /1 start tilføjet/.test(l); }));
check('rapport: starttider opdateret', rep.lines.some(function (l) { return /Starttider opdateret for 1 løb/.test(l); }));
check('rapport: raceplaner uden start', rep.orphanText.indexOf('2 raceplaner er nu uden start') === 0);
check('rapport: ental', U.buildReport(ch, { orphans: 1 }).orphanText.indexOf('1 raceplan er nu uden start') === 0);
check('rapport: tom når intet ændret', U.buildReport(SL.diffSession(old, po, focusKeys), {}).empty === true);

/* raceplaner: planer overlever opdateringen men tæller som uden start, når starten er væk */
function plan(evNo, name, club) { return { id: RP.docIdFor(evNo, SL.swimmerKey({ name: name, club: club })), v: { swimmerName: name } }; }
var plans = [plan(1, 'Anna Test', 'Klub A'), plan(1, 'Cecilie Eks', 'Klub A'), plan(3, 'Frode Fake', 'Klub A')];
var meetBefore = { sessions: [old] }, meetAfter = { sessions: [res.session] };
var b = U.orphanIds(meetBefore, plans), a = U.orphanIds(meetAfter, plans);
check('orphans før: ingen', b.length === 0);
check('orphans efter: Cecilie og Frode', a.length === 2);
check('newOrphans: kun nye', U.newOrphans(b, a).length === 2 && U.newOrphans(a, a).length === 0);
check('planer slettes ikke (ids uændrede)', plans.length === 3);

console.log(fails ? fails + ' FEJL' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
