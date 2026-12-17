/* Test af ss-shared/js/entrylist.js (deltagerliste + tidsplan, entries-afsnit, opgradering til startliste):  node tests/entrylist_test.js
   Opfundne navne.  Valgfrit afsnit til sidst kører kun hvis de ignorerede testdata-filer findes (testdata/12490/Deltagerliste.txt, testdata/13674/Tidsplan.txt). */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console }; sb.window = sb; vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/schedule.js', 'ss-shared/js/parser.js',
 'ss-shared/js/startlist.js', 'ss-shared/js/entrylist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/planupdate.js', 'staevneplan/js/live-logic.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sb, { filename: rel });
});
var EL = sb.SSEntryList, SL = sb.SSStartlist, RP = sb.SPRaceplan, U = sb.SPUpdate, LV = sb.SPLive, SS = sb.SSSchedule, parseStart = sb.SSParser.parseSwimifyText;
sb.SSI18n.setLang && sb.SSI18n.setLang('da');

var FOOT = '01-12-2026 22:42.02 Datahandling: Swimify 2.14 Licens til: Testforbundet Side 1/3';
var TEXT = [
  'Deltagerliste', 'Testcup Vinter', 'Placering: Testhallen Arrangør Testforbundet', 'Svømmeh 25m Stævne dato: 3. dec 2026 to 5. dec 2026',
  '1 100m Medley Herrer',
  'DR 51.73 Rekord Holder 2005 Testklubben (D Byen (DEN) 04-12-2025',
  'DJR 54.08 Rekord Junior 2006 Testklubben (D Byen (DEN) 27-08-2023',
  '# Navn Født Klub Nat Tilm Status',
  '1 Anders Testesen 2007 Alfa Svømmeklub DEN 53.48',
  '2 Bent Prøvesen 2005 Beta Svøm Klub DEN 54.28 EFT',
  '3 Carl Eksempel 2004 Gamma Svømmeklub Nord DEN 54.39',
  '4 Dan Opfundet 2006 Alfa Svømmeklub DEN 1:00.18',
  'Langesen',
  '5 Finn Dummy 2009 Gamma Svømmeklub DEN 1:01.00',
  'Nord',
  FOOT, '=====PAGE=====', 'Deltagerliste', '# Navn Født Klub Nat Tilm Status',
  '6 Gert Rigtigt 2010 Alfa Svømmeklub DEN 1:02.00 SB9, 3,5,12,+',
  '7 Hans Udenland 2003 Delta Club ABC FRA 1:03.10',
  '=====PAGE=====', 'Deltagerliste',
  '2 4x50m Frisvømning Damer',
  'DR 1:38.92 Hold Rekord Startfællesskabet X Greve (DEN) 01-05-2021',
  '# Navn Født Klub Nat Tilm Status',
  '1 Alfa Piger I 2004 Alfa Svømmeklub DEN 1:40.47',
  '2 Beta Damer 2 2000 Beta Svøm Klub DEN 1:41.08',
  FOOT,
  '3 50m Rygsvømning Damer',
  '# Navn Født Klub Nat Tilm Status',
  '1 Ida Eksempel 2008 Alfa Svømmeklub DEN 31.24',
  '2 Julie Fiktiv 2005 Gamma Svømmeklub Nord NOR',
  '3 Karen Prøve 2007 Beta Svøm Klub DEN EFT'
].join('\n');

var p = EL.parseEntryList(TEXT);
check('overskrift: navn, placering, pool, datoer', p.meetName === 'Testcup Vinter' && /Testhallen/.test(p.venue) && p.poolLength === 25 && p.dates.start === '2026-12-03' && p.dates.end === '2026-12-05');
check('3 løb', p.events.length === 3 && p.events.map(function (e) { return e.number; }).join() === '1,2,3');
var e1 = p.events[0], e2 = p.events[1], e3 = p.events[2];
check('løb 1: medley herrer, label, ikke stafet', e1.stroke === 'Medley' && e1.gender === 'Herrer' && e1.distance === 100 && e1.legs === 1 && !e1.relay && e1.label === '100m Medley Herrer');
check('løb 2: stafet 4x50 frisvømning damer', e2.relay && e2.legs === 4 && e2.distance === 200 && e2.stroke === 'Frisvømning' && e2.gender === 'Damer' && e2.label === '4x50m Frisvømning Damer');
check('rekordlinjer (DR/DJR) er ikke deltagere', e1.entries.length === 7 && e2.entries.length === 2);
check('sidefod og sideskift lækker ikke ind', !JSON.stringify(p).match(/Datahandling|PAGE|Licens/));
check('række: navn, år, klub, nat, tid', JSON.stringify(e1.entries[0]) === JSON.stringify({ rank: 1, name: 'Anders Testesen', birthYear: 2007, club: 'Alfa Svømmeklub', nat: 'DEN', entryTime: '53.48', status: '' }));
check('status efter tid (EFT) og lang status', e1.entries[1].status === 'EFT' && e1.entries[5].status === 'SB9, 3,5,12,+' && e1.entries[5].entryTime === '1:02.00');
check('ombrudt navn: linjen efter rækken sættes bag på navnet', e1.entries[3].name === 'Dan Opfundet Langesen' && e1.entries[3].club === 'Alfa Svømmeklub');
check('ombrudt klub: kendt klub + linje bliver klubnavnet', e1.entries[4].name === 'Finn Dummy' && e1.entries[4].club === 'Gamma Svømmeklub Nord');
check('klub med tre store bogstaver (Delta Club ABC) – nationen er sidste ord før tiden', e1.entries[6].club === 'Delta Club ABC' && e1.entries[6].nat === 'FRA');
check('mangler tid (NOR) og "EFT" uden tid', e3.entries[1].nat === 'NOR' && e3.entries[1].entryTime === '' && e3.entries[2].club === 'Beta Svøm Klub' && e3.entries[2].status === 'EFT');
check('hold: holdnavn, år og klub', e2.entries[0].name === 'Alfa Piger I' && e2.entries[0].birthYear === 2004 && e2.entries[0].club === 'Alfa Svømmeklub');
check('gentaget kolonneoverskrift midt i et løb fortsætter samme løb', e1.entries[5].name === 'Gert Rigtigt');

/* samme læsning af løbsbeskrivelsen som startlisten */
var st = parseStart(['Testcup Vinter', 'Svømmeh 25m Stævne dato: 3. dec 2026 to 3. dec 2026', 'Startliste',
  'Løb 1, 100m Medley Herrer Final 1 (1)', 'Bane Navn Født Klub 10:00Start:Tilm', '3 Anders Testesen 2007 Alfa Svømmeklub 53.48',
  'Løb 2, 4x50m Frisvømning Damer Final 1 (1)', 'Bane Navn Født Klub 10:10Start:Tilm', '3 Alfa Piger I 2004 Alfa Svømmeklub 1:40.47'].join('\n'));
check('løbsbeskrivelse = startlistens (stroke, køn, stafet, ben, distance)', [0, 1].every(function (i) {
  var a = p.events[i], b = st.events[i];
  return a.stroke === b.stroke && a.gender === b.gender && a.relay === b.relay && a.legs === b.legs && a.distance === b.distance && a.label === EL.evLabel(b);
}));
check('samme svømmernøgle som startlistens række', SL.swimmerKey(e1.entries[0]) === SL.swimmerKey(st.events[0].entries[0]));

/* ---- tidsplan ---- */
var SCHED = [
  'Tidsplan', 'Testcup Vinter', 'Placering: Testhallen', 'Svømmeh 25m Stævne dato: 3. dec 2026 to 5. dec 2026',
  'torsdag Indledende afsnit', 'Start Varighed Løb Antal heat',
  '10:00 1 100m Medley Herrer Indledende heat 3',
  '10:20 20 min 0 secs Pause',
  '10:40 2 4x50m Frisvømning Damer Langsomste heat 1',
  'Afsnit færdig: 11:05',
  FOOT, '=====PAGE=====',
  'lørdag Finaler', 'Start Varighed Løb Antal heat',
  '16:00 3 50m Rygsvømning Damer Final 2',
  'Afsnit færdig: 16:20'
].join('\n');
var sc = EL.parseSchedule(SCHED);
check('tidsplan: 2 afsnit med navn og ugedag', sc.sessions.length === 2 && sc.sessions[0].name === 'torsdag Indledende afsnit' && sc.sessions[0].dayName === 'torsdag' && sc.sessions[1].dayName === 'lørdag');
check('tidsplan: løb med start, heat og runde', JSON.stringify([sc.sessions[0].events[0].number, sc.sessions[0].events[0].start, sc.sessions[0].events[0].heats, sc.sessions[0].events[0].round]) === JSON.stringify([1, '10:00', 3, 'Indledende heat']) && sc.sessions[0].events[1].round === 'Langsomste heat');
check('tidsplan: pause og afsnit færdig', sc.pauses.length === 1 && sc.pauses[0].start === '10:20' && sc.pauses[0].minutes === 20 && sc.sessions[0].end === '11:05' && sc.sessions[1].end === '16:20');
check('tidsplan: ingen footer/pauser som løb', sc.sessions[0].events.length === 2 && sc.sessions[1].events.length === 1);
check('ugedag -> dato i stævnets periode', EL.weekdayDate('torsdag', '2026-12-03', '2026-12-05') === '2026-12-03' && EL.weekdayDate('lørdag', '2026-12-03', '2026-12-05') === '2026-12-05' && EL.weekdayDate('mandag', '2026-12-03', '2026-12-05') === '');
var sc1 = EL.parseSchedule('Tidsplan\nTestcup\nSvømmeh 25m Stævne dato: 6. dec 2026 to 6. dec 2026\nSession 1\nStart Varighed Løb Antal heat\n10:00 1 200m Frisvømning Herrer Final 3\n10:11 2 200m Frisvømning Damer Final 2\nAfsnit færdig: 10:20');
check('tidsplan med "Session 1": ét afsnit', sc1.sessions.length === 1 && sc1.sessions[0].name === 'Session 1' && sc1.sessions[0].events.length === 2 && sc1.sessions[0].end === '10:20');
check('billede-PDF (kun sideskift) giver ingen tidsplan', !EL.scheduleOk(EL.parseSchedule('=====PAGE=====\n=====PAGE=====\n')));

/* ---- afsnit i stævnet ---- */
function newMeet() { return { id: 'M1', name: 'Testcup Vinter', sessions: [] }; }
var m = newMeet();
var r1 = EL.importEntries(m, p, null, { sourceFile: 'Deltagerliste.pdf' });
var es = m.sessions;
check('uden tidsplan: ét afsnit "Deltagerliste" af slagsen entries', es.length === 1 && es[0].name === 'Deltagerliste' && es[0].kind === 'entries' && es[0].sourceFile === 'Deltagerliste.pdf' && es[0].dateIso === '2026-12-03');
check('entries har heat:null og lane:null og tid, ingen heats', es[0].events.length === 3 && es[0].events[0].heats === 0 && es[0].events[0].entries[0].heat === null && es[0].events[0].entries[0].lane === null && es[0].events[0].entries[0].entryTime === '53.48');
check('JSON-rundtur (som lagring/synk) bevarer null heat/bane', JSON.stringify(JSON.parse(JSON.stringify(es[0]))) === JSON.stringify(es[0]));
check('heatTimeline giver ingen heat for entries-afsnit', SS.heatTimeline(es[0]).length === 0);
check('første import: ingen ændringer at vise (hadOld=false)', r1.hadOld === false);

var m2 = newMeet();
EL.importEntries(m2, p, sc, { sourceFile: 'Deltagerliste.pdf', scheduleFile: 'Tidsplan.pdf' });
var names = m2.sessions.map(function (s) { return s.name; });
check('med tidsplan: ét afsnit pr. tidsplan-afsnit', names.join('|') === 'torsdag Indledende afsnit|lørdag Finaler' && m2.sessions.every(function (s) { return s.kind === 'entries'; }));
check('dato fra ugedag', m2.sessions[0].dateIso === '2026-12-03' && m2.sessions[1].dateIso === '2026-12-05');
check('løb har forventet start, heat-antal og runde', m2.sessions[0].events[0].start === '10:00' && m2.sessions[0].events[0].heats === 3 && m2.sessions[0].events[1].start === '10:40' && m2.sessions[1].events[0].start === '16:00' && EL.eventStart(m2.sessions[1].events[0]) === 960);
check('tidsplan-afsnit kender tidsplanfilen og afsnitsslut', m2.sessions[0].schedFile === 'Tidsplan.pdf' && m2.sessions[0].end === '11:05');
/* løb uden for tidsplanen -> "Deltagerliste" */
var sc2 = EL.parseSchedule(SCHED.replace('16:00 3 50m Rygsvømning Damer Final 2', '16:00 9 50m Rygsvømning Damer Final 2'));
var m3 = newMeet();
EL.importEntries(m3, p, sc2, { sourceFile: 'D.pdf', scheduleFile: 'T.pdf' });
var left = m3.sessions.filter(function (s) { return s.name === 'Deltagerliste'; })[0];
check('løb uden for tidsplanen havner i "Deltagerliste"', left && left.events.length === 1 && left.events[0].number === 3 && !left.events[0].start && !left.schedFile);
/* ny version af deltagerlisten uden ny tidsplan: opdelingen og starttiderne bevares, id'er genbruges */
var ids = m2.sessions.map(function (s) { return s.id; }).concat(m2.sessions[0].events.map(function (e) { return e.id; }));
var p2 = JSON.parse(JSON.stringify(p)); p2.events[0].entries.push({ rank: 8, name: 'Ny Svømmer', birthYear: 2008, club: 'Alfa Svømmeklub', nat: 'DEN', entryTime: '59.00', status: '' });
var r2 = EL.importEntries(m2, p2, null, { sourceFile: 'Deltagerliste.pdf' });
check('opdatering bevarer afsnit, tider og id\'er', m2.sessions.length === 2 && m2.sessions[0].events[0].start === '10:00' && m2.sessions[0].schedFile === 'Tidsplan.pdf' &&
  ids.join() === m2.sessions.map(function (s) { return s.id; }).concat(m2.sessions[0].events.map(function (e) { return e.id; })).join());
check('opdatering: ny tilmelding vises som ny start', r2.hadOld && r2.changes.addedStarts.length === 1 && r2.changes.addedStarts[0].name === 'Ny Svømmer' && r2.changes.addedStarts[0].heat === null);
(function () {
  var fk = SL.swimmerKey({ name: 'Ny Svømmer', club: 'Alfa Svømmeklub' }), rep = U.buildReport(SL.diffSession({ events: JSON.parse(JSON.stringify(m2.sessions[0].events)).map(function (e) { e.entries = e.entries.filter(function (x) { return x.name !== 'Ny Svømmer'; }); return e; }) }, { events: m2.sessions[0].events }, [fk]), { newSession: m2.sessions[0] });
  check('rapporttekst for start uden heat: "heat og bane kendes ikke endnu"', rep.focus.length === 1 && /kendes ikke endnu/.test(rep.focus[0].text) && !/null|undefined/.test(rep.focus[0].text));
})();
/* tidsplan alene */
check('tidsplan alene importerer intet', EL.applySchedule(newMeet(), sc, { scheduleFile: 'T.pdf' }) === null);
var m4 = newMeet(); EL.importEntries(m4, p, null, { sourceFile: 'D.pdf' });
var ar = EL.applySchedule(m4, sc, { scheduleFile: 'T.pdf' });
check('ny tidsplan på eksisterende deltagerliste deler afsnittene', ar && m4.sessions.length === 2 && m4.sessions[0].events[0].start === '10:00' && m4.sessions[0].events[0].entries.length === 7);

/* ---- Næste start / Live ---- */
var focus = function (e) { return e.name === 'Anders Testesen' || e.name === 'Alfa Piger I'; };
var rows = LV.entryStarts(m2.sessions[0], focus, 9 * 60, 0, true);
check('entryStarts: markerede svømmere i løbsrækkefølge med løbets starttid', rows.length === 2 && rows[0].ev.number === 1 && rows[0].start === 600 && rows[1].ev.number === 2 && rows[1].start === 640 && !rows[0].over);
check('entryStarts: forskydning og overstået', LV.entryStarts(m2.sessions[0], focus, 11 * 60, 5, true)[0].over === true && LV.entryStarts(m2.sessions[0], focus, 11 * 60, 5, true)[0].start === 605);
check('entryStarts uden tidsplan: start null, stadig i løbsrækkefølge', (function () { var r = LV.entryStarts(es[0], focus, 0, 0, false); return r.length === 2 && r[0].start === null && r[1].ev.number === 2; })());

/* ---- fil-liste, forvalg og nyheder ---- */
var files = [
  { type: 'Deltagerliste', name: 'Deltagerliste', url: 'x/Deltagerliste.pdf', date: '2026-11-20' },
  { type: 'Deltagerliste', name: 'Deltagerliste (gammel)', url: 'x/Gammel.pdf', date: '2026-10-01' },
  { type: 'Tidsplan', name: 'Tidsplan', url: 'x/Tidsplan.pdf', date: '2026-11-21' }
];
var cands = U.fileCands({ files: files }, newMeet(), false);
check('fileCands: deltagerlister og tidsplan med _kind', cands.length === 3 && cands.filter(function (f) { return f._kind === 'entries'; }).length === 2 && cands.some(function (f) { return f._kind === 'schedule'; }));
var chk = U.defaultChecks(cands, newMeet());
check('uden startlister: nyeste deltagerliste + tidsplan er valgt', chk.join() === 'true,false,true');
var withStart = U.fileCands({ files: files.concat([{ type: 'Startliste', name: 'Lørdag', url: 'x/Lordag.pdf', date: '2026-12-01' }]) }, newMeet(), false);
check('med startlister: kun startlisten er valgt', U.defaultChecks(withStart, newMeet()).join() === withStart.map(function (f) { return f._kind === 'startlist'; }).join() && withStart[0]._kind === 'startlist');
check('hentet deltagerliste uden ændring er ikke valgt; ændret er', (function () {
  var mm = { sessions: [{ id: 's', kind: 'entries', sourceFile: 'Deltagerliste.pdf', events: [] }] };
  var c = U.fileCands({ files: files }, mm, true), c2 = c.map(function (f) { return f._have && f.url.indexOf('Deltagerliste.pdf') > -1 ? Object.assign({}, f, { _changed: true }) : f; });
  var a = U.defaultChecks(c, mm), b = U.defaultChecks(c2, mm), i = c.findIndex(function (f) { return f._have; });
  return a[i] === false && b[i] === true;
})());
/* nyheder: kun en ny Startliste, når stævnet kun har en deltagerliste */
var meetE = newMeet(); meetE.files = files; EL.importEntries(meetE, p, null, { sourceFile: 'Deltagerliste.pdf' });
check('ingen nyhed før noget er ændret', U.newsOf(meetE, { files: files }) === null);
var n1 = U.newsOf(meetE, { files: files.concat([{ type: 'Startliste', name: 'Torsdag', url: 'x/Torsdag.pdf', date: '2026-12-02' }]) });
check('ny Startliste giver nyhed når stævnet kun har deltagerliste', n1 && n1.added.length === 1 && n1.added[0] === 'Torsdag');
var chgFiles = files.map(function (f) { return f.type === 'Deltagerliste' && f.url.indexOf('Deltagerliste.pdf') > -1 ? Object.assign({}, f, { date: '2026-11-25' }) : f; });
var n2 = U.newsOf(meetE, { files: chgFiles });
check('ny version af den hentede deltagerliste giver nyhed', n2 && n2.other.length === 1 && n2.added.length === 0 && /ændret/.test(U.newsText(n2)));
check('ændret deltagerliste der ikke er hentet giver ingen nyhed', U.newsOf({ files: files, sessions: [] }, { files: chgFiles }) === null);
check('changedKeys tæller deltagerliste/tidsplan med', U.changedKeys(files, { files: chgFiles })['Deltagerliste.pdf'] === 1);

/* ---- opgradering til startliste ---- */
var m5 = newMeet();
EL.importEntries(m5, p, sc, { sourceFile: 'D.pdf', scheduleFile: 'T.pdf' });
var plans = {};   /* raceplan lavet på deltagerlisten: løb 1, Anders Testesen */
var key = SL.swimmerKey({ name: 'Anders Testesen', club: 'Alfa Svømmeklub' }), planId = RP.docIdFor(1, key);
var idxBefore = RP.startIndex(m5, SL.swimmerKey);
check('raceplan på deltagerlisten finder sin start (uden heat)', idxBefore[planId] && idxBefore[planId].entry.heat === null && !RP.isOrphan(planId, idxBefore));
var sl1 = parseStart(['Testcup Vinter', 'Svømmeh 25m Stævne dato: 3. dec 2026 to 3. dec 2026', 'Startliste',
  'Løb 1, 100m Medley Herrer Indledende heat 1 (1)', 'Bane Navn Født Klub 10:00Start:Tilm',
  '3 Anders Testesen 2007 Alfa Svømmeklub 53.48', '4 Bent Prøvesen 2005 Beta Svøm Klub 54.28'].join('\n'));
sl1.events.forEach(function (e) { e.id = 'ev-start-' + e.number; });
var slSession = { id: 'sess-start', name: 'Torsdag', kind: undefined, order: 5, events: sl1.events, sourceFile: 'Torsdag.pdf' };
m5.sessions.push(slSession);
var rec = EL.reconcile(m5);
check('løb 1 fjernes fra deltagerlisten (efter løbsnummer); tom-afsnit fjernes ikke endnu', rec.events === 1 && m5.sessions.filter(function (s) { return s.kind === 'entries'; }).reduce(function (n, s) { return n + s.events.length; }, 0) === 2);
check('torsdags-afsnittet (kun løb 1,2) er stadig der med tidsplanen', m5.sessions.filter(function (s) { return s.kind === 'entries'; }).length === 2);
var idxAfter = RP.startIndex(m5, SL.swimmerKey);
check('raceplanen peger nu på startlisten: samme dokument-id, heat 1 / bane 3', idxAfter[planId] && idxAfter[planId].entry.heat === 1 && idxAfter[planId].entry.lane === 3 && idxAfter[planId].sessionId === 'sess-start' && !RP.isOrphan(planId, idxAfter));
check('svømmer der kun står i deltagerlisten for løb 2 beholder sin start', RP.startIndex(m5, SL.swimmerKey)[RP.docIdFor(2, SL.swimmerKey({ name: 'Alfa Piger I', club: 'Alfa Svømmeklub' }))].entry.heat === null);
check('svømmerne er ens før og efter (navn+klub)', SL.swimmerKey(idxBefore[planId].entry) === SL.swimmerKey(idxAfter[planId].entry));
/* alle løb dækket -> afsnit fjernes og lægges i purge */
var all = parseStart(['Testcup', 'Svømmeh 25m Stævne dato: 3. dec 2026 to 3. dec 2026', 'Startliste',
  'Løb 2, 4x50m Frisvømning Damer Final 1 (1)', 'Bane Navn Født Klub 10:10Start:Tilm', '3 Alfa Piger I 2004 Alfa Svømmeklub 1:40.47',
  'Løb 3, 50m Rygsvømning Damer Final 1 (1)', 'Bane Navn Født Klub 10:20Start:Tilm', '3 Ida Eksempel 2008 Alfa Svømmeklub 31.24'].join('\n'));
all.events.forEach(function (e) { e.id = 'ev-s2-' + e.number; });
var entryIds = m5.sessions.filter(function (s) { return s.kind === 'entries'; }).map(function (s) { return s.id; });
m5.sessions.push({ id: 'sess-start2', name: 'Fredag', events: all.events });
var rec2 = EL.reconcile(m5);
check('når alle løb er dækket, fjernes entries-afsnittene og meldes til sletning på serveren', rec2.sessions === 2 && !m5.sessions.some(function (s) { return s.kind === 'entries'; }) && entryIds.every(function (id) { return m5._purge.sessions.indexOf(id) !== -1; }));
check('reconcile uden entries-afsnit gør intet', EL.reconcile(m5).events === 0);
/* import af deltagerliste efter startlister: kun uddækkede løb */
var m6 = newMeet(); m6.sessions.push({ id: 'S', name: 'Alle', events: p.events.slice(0, 2).map(function (e) { return { id: 'x' + e.number, number: e.number, entries: [] }; }) });
var r6 = EL.importEntries(m6, p, null, { sourceFile: 'D.pdf' });
check('deltagerliste efter startlister: kun løb uden startliste', m6.sessions.filter(function (s) { return s.kind === 'entries'; }).length === 1 && m6.sessions[1].events.length === 1 && m6.sessions[1].events[0].number === 3);

/* ---- valgfri test på rigtige filer (gitignored) ---- */
var realEntries = path.join(ROOT, 'testdata', '12490', 'Deltagerliste.txt');
if (fs.existsSync(realEntries)) {
  var rp = EL.parseEntryList(fs.readFileSync(realEntries, 'utf8')), total = 0, bad = 0;
  rp.events.forEach(function (e) { e.entries.forEach(function (x) { total++; if (!x.club || !x.birthYear || !x.name || !x.nat) bad++; }); });
  check('rigtig deltagerliste: 46 løb', rp.events.length === 46);
  check('rigtig deltagerliste: tusindvis af tilmeldinger, alle med navn, klub, årgang og nation', total > 1500 && bad === 0);
  check('rigtig deltagerliste: løbsnumre 1..46 uden huller', rp.events.every(function (e, i) { return e.number === i + 1; }));
  check('rigtig deltagerliste: 10 stafetter, resten individuelle', rp.events.filter(function (e) { return e.relay; }).length === 10);
  check('rigtig deltagerliste: ingen sidefod eller sideskift i data', !/Datahandling|Licens|=====|Side \d/.test(JSON.stringify(rp)));
  check('rigtig deltagerliste: ombrudte navne er samlet (ingen enlige efternavne som rækker, rang uden huller i første løb)', rp.events[0].entries.map(function (x) { return x.rank; }).every(function (r, i) { return r === i + 1; }));
  check('rigtig deltagerliste: datoer og bane', rp.dates.start === '2026-12-17' && rp.dates.end === '2026-12-20' && rp.poolLength === 25);
  var asSession = (function () { var mm = newMeet(); EL.importEntries(mm, rp, null, { sourceFile: 'Deltagerliste.pdf' }); return mm.sessions[0]; })();
  check('rigtig deltagerliste: JSON-størrelse langt under serverens 1 MB-grænse (pakket)', JSON.stringify(asSession).length < 1000000 * 2);
}
var realSched = path.join(ROOT, 'testdata', '13674', 'Tidsplan.txt');
if (fs.existsSync(realSched)) {
  var rs = EL.parseSchedule(fs.readFileSync(realSched, 'utf8'));
  check('rigtig tidsplan: 1 afsnit, 34 løb, slut 15:05, 2 pauser', rs.sessions.length === 1 && rs.sessions[0].events.length === 34 && rs.sessions[0].end === '15:05' && rs.pauses.length === 2);
  check('rigtig tidsplan: løb 5 starter 10:31 med 3 heat; løb 34 = 4x50 medley damer 14:57', rs.sessions[0].events[4].start === '10:31' && rs.sessions[0].events[4].heats === 3 && rs.sessions[0].events[33].number === 34 && rs.sessions[0].events[33].start === '14:57' && rs.sessions[0].events[33].relay);
}

/* ---- reconcile pr. runde: formiddagens indledende startliste fjerner ikke aftenens finale i deltagerlisten ---- */
var mR = { id: 'MR', sessions: [
  { id: 'en1', kind: 'entries', name: 'Morgen', events: [{ id: 'x1', number: 1, round: 'prelim', roundLabel: 'Indledende heat', entries: [] }] },
  { id: 'en2', kind: 'entries', name: 'Aften', events: [{ id: 'x2', number: 1, round: 'final', roundLabel: 'Finale', entries: [] }] },
  { id: 'st1', name: 'Startliste', events: [{ id: 'y1', number: 1, round: 'prelim', entries: [] }] }] };
var recR = EL.reconcile(mR);
check('reconcile: indledende fjernes, finale af samme løb bliver i deltagerlisten', recR.events === 1 && mR.sessions.length === 2 && mR.sessions[0].id === 'en2');
mR.sessions.push({ id: 'st2', name: 'Aften-startliste', events: [{ id: 'y2', number: 1, round: 'final', entries: [] }] });
check('reconcile: finalens startliste fjerner finalen', EL.reconcile(mR).events === 1 && mR.sessions.length === 2);
console.log(fails ? '\n' + fails + ' fejlede' : '\nAlle tests bestået');
process.exit(fails ? 1 : 0);
