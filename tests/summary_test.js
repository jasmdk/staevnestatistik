/* Test af staevneplan/js/summary.js (opsamling af raceplaner til PDF/deling, ren logik):  node tests/summary_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console };
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/focuspoints.js', 'staevneplan/js/summary.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var SM = sb.SPSummary, SL = sb.SSStartlist;
var sk = function (o) { return SL.swimmerKey(o); };
var mA = { id: 'mA', name: 'Efterårsstævnet', startDate: '2026-10-10', endDate: '2026-10-11' };
var mB = { id: 'mB', name: 'Vinterstævnet', startDate: '2026-12-05', endDate: '2026-12-06' };
function it(meet, ev, label, name, club, v, extra) {
  var base = { evNumber: ev, evLabel: label, swimmerName: name, club: club, distance: 100, legs: 1 };
  Object.keys(v || {}).forEach(function (k) { base[k] = v[k]; });
  var o = { meet: meet, id: 'd' + meet.id + ev + name, v: base };
  Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
  return o;
}
var items = [
  it(mA, 12, '100m Fri Piger', 'Ida Test', 'Testklubben', { birthYear: 2012, focusPoints: ['warmup', 'start', 'turn'], swimmerNote: 'Rolig start', notes: 'Husk armtag', targetTime: '1:05,00', splitsPlan: ['31,00', '34,00'],
    actualTime: '1:05,40', actualSplits: ['31,20', '34,20'], wentWellPoints: ['turn'], wentWell: 'God vending', improvePoints: ['start', 'pacing'], improve: 'Startspring for fladt', evalOverall: 'Fin race' }, { heat: 2, lane: 4, dateIso: '2026-10-10' }),
  it(mA, 3, '50m Fri Piger', 'Ida Test', 'Testklubben', { focusPoints: ['kick'], improvePoints: ['start'] }, { heat: 1, lane: 3, dateIso: '2026-10-10' }),
  it(mA, 7, '100m Ryg Drenge', 'Bo Prøve', 'Andenklub', { improve: 'Vending', tempo: 'gammel tempoplan', focusPoints: ['start.reaction', 'pull'], focusEval: { 'start.reaction': 'bad' }, evalStart: 'gammel evaluering' }),
  it(mA, 9, '200m Fri Drenge', 'Bo Prøve', 'Andenklub', { focusPoints: [], notes: '  ' }),                     /* tom plan: udelades */
  it(mB, 5, '100m Fri Piger', 'Ida Test', 'Testklubben', { improvePoints: ['start', 'findes.ikke'], targetTime: '1:04,00' })
];

/* ---- valg af svømmere ---- */
var sws = SM.swimmersOf(items, { swimmerKey: sk });
check('swimmersOf: A–Å, kun svømmere med indhold, antal planer', sws.map(function (s) { return s.name + ':' + s.count; }).join() === 'Bo Prøve:1,Ida Test:3');

/* ---- opbygning ---- */
var all = SM.build(items, { swimmerKey: sk });
check('build: begge svømmere, stævner i datorækkefølge, klubber', all.swimmers.length === 2 && all.meets.map(function (m) { return m.id; }).join() === 'mA,mB' && all.multi && all.clubs.join() === 'Andenklub,Testklubben' && all.times);
var ida = all.swimmers.filter(function (s) { return s.name === 'Ida Test'; })[0];
check('svømmer: fødselsår, løb i stævne- og løbsrækkefølge', ida.birthYear === 2012 && ida.races.map(function (r) { return r.meetId + ':' + r.no; }).join() === 'mA:3,mA:12,mB:5');
var r12 = ida.races[1];
function row(r, k) { return r.rows.filter(function (x) { return x.key === k; })[0]; }
check('løb: overskrift, heat/bane', r12.label === '100m Fri Piger' && SM.raceTitle(r12) === 'Løb 12 · 100m Fri Piger' && SM.raceMeta(r12, false).join() === 'heat 2,bane 4');
check('løb: dato med fmtDate', SM.build(items, { swimmerKey: sk, fmtDate: function (d) { return '[' + d + ']'; } }).swimmers[1].races[1].date === '[2026-10-10]' && r12.date === '');
check('rækker i fast rækkefølge', r12.rows.map(function (x) { return x.key; }).join() === 'focus,swimmerNote,notes,targetTime,splitsPlan,actualTime,actualSplits,wentWell,improve,evalOverall');
check('rækker: fokuspunkter som tekst, uddyb, evaluering', row(r12, 'focus').points.join() === 'Opvarmning,Startspring,Vending' && row(r12, 'swimmerNote').text === 'Rolig start' && row(r12, 'notes').text === 'Husk armtag' && row(r12, 'evalOverall').text === 'Fin race');
check('rækker: gik godt / kan forbedres med punkter og tekst', row(r12, 'wentWell').points.join() === 'Vending' && row(r12, 'wentWell').text === 'God vending' && row(r12, 'improve').points.join() === 'Startspring,Udlæg' && row(r12, 'improve').text === 'Startspring for fladt');
check('rækker: tider med forskel mod måltid og mellemtider', row(r12, 'targetTime').text === '1:05,00' && row(r12, 'actualTime').text === '1:05,40 (+0,40)' && row(r12, 'splitsPlan').text === '50 m: 31,00 · 100 m: 34,00');
var noTimes = SM.build(items, { swimmerKey: sk, times: false }).swimmers[1].races[1];
check('"Medtag tider" fra: ingen tidsrækker, resten uændret', !noTimes.rows.some(function (x) { return /Time|Splits/.test(x.key); }) && noTimes.rows.length === 6 && row(noTimes, 'improve') && !SM.build(items, { swimmerKey: sk, times: false }).times);
check('udvalgte svømmere (delmængde)', SM.build(items, { swimmerKey: sk, keys: [sk({ name: 'Bo Prøve', club: 'Andenklub' })] }).swimmers.map(function (s) { return s.name; }).join() === 'Bo Prøve' &&
  SM.build(items, { swimmerKey: sk, keys: [] }).swimmers.length === 0);
check('opsummering: "kan forbedres" talt på tværs af løb, flest først, ukendte ignoreres', ida.improve.map(function (p) { return p.id + ':' + p.count; }).join() === 'start:3,pacing:1' && SM.improveLine(ida) === 'Startspring (3 af 3 løb), Udlæg (1 af 3 løb)');
var bo = all.swimmers[0];
check('opsummering uden markeringer', bo.improve.length === 0 && SM.improveLine(bo) === 'Ingen punkter markeret som "kan forbedres".');
check('tidligere felter kun når udfyldt, med vurdering', bo.races.length === 1 && bo.races[0].rows.map(function (x) { return x.key; }).join() === 'focus,improve,legacyPoints,legacy.tempo,legacy.evalStart' &&
  row(bo.races[0], 'legacyPoints').points.join() === 'Hurtig reaktion på startsignalet (Skal trænes)' && !row(r12, 'legacyPoints'));
check('ingen trænerdata: kun planens egne felter i rækkerne', JSON.stringify(all).indexOf('owner') === -1 && JSON.stringify(all).indexOf('@') === -1);

/* medley: komma-listen bruger de fulde "Disciplin: Punkt"-tekster */
var medSum = SM.build([it(mA, 40, '200m Medley Piger', 'Ida Test', 'Testklubben', { focusPoints: ['warmup', 'fly:pull', 'free:turn'], improvePoints: ['back:kick', 'fly:pull'] })], { swimmerKey: sk });
check('medley: punkter i rækker og tekstudgave med fulde tekster; opsummering tæller namespacede id\'er', row(medSum.swimmers[0].races[0], 'focus').points.join() === 'Opvarmning, Butterfly: Armtag, Fri: Vending'.split(', ').join() && SM.toText(medSum).indexOf('Fokuspunkter: Opvarmning, Butterfly: Armtag, Fri: Vending') !== -1 &&
  SM.toText(medSum).indexOf('Hvad kan forbedres: Ryg: Benspark, Butterfly: Armtag') !== -1 && SM.improveLine(medSum.swimmers[0]) === 'Butterfly: Armtag (1 af 1 løb), Ryg: Benspark (1 af 1 løb)');

/* ---- én svømmer på tværs af stævner (historik) ---- */
var one = SM.build(items.filter(function (x) { return x.v.swimmerName === 'Ida Test'; }), { swimmerKey: sk, single: { name: 'Ida Test', club: 'Testklubben', birthYear: 2012 } });
check('single: én sektion, alle stævner, fødselsår fra målet', one.swimmers.length === 1 && one.swimmers[0].races.length === 3 && one.multi && one.swimmers[0].birthYear === 2012);
var sing2 = SM.build([it(mA, 1, '50m Fri', 'ida test', 'Nyklub', { focusPoints: ['kick'] }), it(mB, 2, '50m Fri', 'Ida Test', 'Testklubben', { focusPoints: ['pull'] })], { swimmerKey: sk, single: { name: 'Ida Test', club: 'Testklubben' } });
check('single: klubskifte samles i én sektion', sing2.swimmers.length === 1 && sing2.swimmers[0].races.length === 2);

/* ---- tekstudgave ---- */
var txt = SM.toText(SM.build(items, { swimmerKey: sk }));
check('tekst: overskrift med stævner og klubber, sektioner og løb', /^Raceplan-opsamling – Efterårsstævnet · Vinterstævnet\nAndenklub, Testklubben/.test(txt) && txt.indexOf('== Ida Test (Testklubben · f. 2012) ==') !== -1 && txt.indexOf('Løb 12 · 100m Fri Piger (Efterårsstævnet (') !== -1);
check('tekst: rækker og opsummering', txt.indexOf('  Fokuspunkter: Opvarmning, Startspring, Vending') !== -1 && txt.indexOf('  Hvad kan forbedres: Startspring, Udlæg\n    Startspring for fladt') !== -1 && txt.indexOf('  Opnået tid: 1:05,40 (+0,40)') !== -1 &&
  txt.indexOf('Opsummering: kan forbedres: Startspring (3 af 3 løb), Udlæg (1 af 3 løb)') !== -1);
var one1 = SM.toText(SM.build([items[0]], { swimmerKey: sk, times: false }));
check('tekst: ét stævne viser datoer, uden tider', one1.split('\n')[1] === '10. okt – 11. okt 2026' || /2026/.test(one1.split('\n')[1]) && one1.indexOf('Opnået tid') === -1 && one1.indexOf('Måltid') === -1);
sb.SSI18n.setLang('en');
var en = SM.toText(SM.build([items[0]], { swimmerKey: sk }));
check('engelsk: tekster og punkter oversat', en.indexOf('Race plan summary') === 0 && en.indexOf('Focus points: Warm-up, Start/dive, Turn') !== -1 && en.indexOf('Summary: can be improved: Start/dive (1 of 1 races)') !== -1 && en.indexOf('(b. 2012)') === -1 && en.indexOf('b. 2012') !== -1);
sb.SSI18n.setLang('da');

/* ---- trænerens note ---- */
var noted = items.map(function (x) { var y = Object.assign({}, x); if (x.v.swimmerName === 'Ida Test') y.note = x.meet.id === 'mA' ? 'Lige kommet over en skulderskade' : 'Husk at drikke rigeligt'; return y; });
var nsum = SM.build(noted, { swimmerKey: sk }), nIda = nsum.swimmers.filter(function (s) { return s.name === 'Ida Test'; })[0], nBo = nsum.swimmers.filter(function (s) { return s.name === 'Bo Prøve'; })[0];
check('opsamling: én note pr. stævne pr. svømmer (ikke pr. løb), i stævnerækkefølge', nIda.notes.length === 2 && nIda.notes[0].meetId === 'mA' && nIda.notes[0].text === 'Lige kommet over en skulderskade' && nIda.notes[1].meetId === 'mB');
check('opsamling: svømmer uden note har en tom liste', nBo.notes.length === 0);
var ntxt = SM.toText(nsum);
check('tekst: noten står under svømmerens overskrift, med stævnenavn ved flere stævner', ntxt.indexOf('== Ida Test (Testklubben · f. 2012) ==\nNote for stævnet (Efterårsstævnet): Lige kommet over en skulderskade\nNote for stævnet (Vinterstævnet): Husk at drikke rigeligt') !== -1);
var one = SM.toText(SM.build(noted.filter(function (x) { return x.meet.id === 'mA' && x.v.swimmerName === 'Ida Test'; }), { swimmerKey: sk }));
check('tekst: ét stævne – noten uden stævnenavn', one.indexOf('\nNote for stævnet: Lige kommet over en skulderskade\n') !== -1);
check('tekst: uden noter er den uændret', SM.toText(SM.build(items, { swimmerKey: sk })).indexOf('Note for stævnet') === -1);
sb.SSI18n.setLang('en');
check('engelsk: note-overskrift', SM.toText(SM.build(noted, { swimmerKey: sk })).indexOf('Note for the meet (Efterårsstævnet): Lige') !== -1);
sb.SSI18n.setLang('da');
check('noteLines: stævnenavn kun ved flere stævner', SM.noteLines(nIda, true)[0].meetName === 'Efterårsstævnet' && SM.noteLines(nIda, false)[0].meetName === '');

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
