/* Test af staevneplan/js/focuspoints.js (6 faste fokuspunkter + tidligere katalog) og raceplan-felter/status:  node tests/focuspoints_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console };
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/focuspoints.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var FP = sb.SPFocusPoints, RP = sb.SPRaceplan, I = sb.SSI18n;
var ALL = 'warmup,prerace,start,streamline,breathing,pull,kick,frequency,power,turn,splits,pacing,backend,finish', NOTURN = ALL.replace(',turn', '');
function ids(ctx) { return FP.pointsFor(ctx).map(function (p) { return p.id; }); }

/* ---- fast liste ---- */
check('liste: 14 punkter med stabile id\'er i fast rækkefølge', FP.POINTS.length === 14 && FP.POINTS.map(function (p) { return p.id; }).join() === ALL);
check('liste: danske tekster', FP.POINTS.map(function (p) { return p.label; }).join() === 'Opvarmning,Fokus før løb,Startspring,Streamline,Vejrtrækning,Armtag,Benspark,Frekvens,Power,Vending,Splittider,Udlæg,Backend speed,Indslag');
I.setLang && I.setLang('en');
check('liste: engelske tekster', FP.POINTS.map(function (p) { return p.label; }).join() === 'Warm-up,Pre-race focus,Start/dive,Streamline,Breathing,Arm stroke,Kick,Stroke rate,Power,Turn,Splits,Pacing,Back-end speed,Finish');
I.setLang && I.setLang('da');
check('byId/label: kendt, tidligere og ukendt', FP.byId('kick').id === 'kick' && FP.byId('findes.ikke') === null && FP.byId('constructor') === null && FP.byId('start.reaction') === null &&
  FP.label('findes.ikke') === 'Ukendt fokuspunkt' && FP.label('constructor') === 'Ukendt fokuspunkt' && FP.label('pull') === 'Armtag');

/* ---- vending ---- */
var fri100 = { evLabel: '100m Fri Piger', legs: 1, distance: 100, poolLength: 25 };
check('alle 14 for 100 m i 25 m-bassin', ids(fri100).join() === ALL);
check('samme liste for alle discipliner', ['100m Ryg Piger', '100m Bryst Piger', '200m Butterfly Piger', '400m Fri Piger'].every(function (l) {
  return ids({ evLabel: l, legs: 1, poolLength: 25 }).join() === ALL;
}) && ids({ evLabel: '4x100m Medley Mix', legs: 4, distance: 400, poolLength: 25 }).join() === ALL);

/* ---- individuel medley: punkter pr. disciplin ---- */
check('isMedley: individuel medley (også "IM") men ikke stafet/holdmedley', FP.isMedley({ evLabel: '200m Medley Herrer', legs: 1 }) && FP.isMedley({ evLabel: '100m Medley Piger' }) && FP.isMedley({ evLabel: '200m Individuel Medley Damer' }) && FP.isMedley({ evLabel: '200m IM Damer' }) &&
  !FP.isMedley({ evLabel: '4x50m Holdmedley Mix' }) && !FP.isMedley({ evLabel: '4x50m Medley Mix', legs: 4 }) && !FP.isMedley({ evLabel: '200m Medley Mix', legs: 4, distance: 200 }) && !FP.isMedley({ evLabel: 'Holdkap Medley' }) && !FP.isMedley({ evLabel: '100m Fri Piger' }) && !FP.isMedley(null));
var med200 = { evLabel: '200m Medley Herrer', legs: 1, distance: 200, poolLength: 25 }, med100 = { evLabel: '100m Medley Piger', legs: 1, distance: 100, poolLength: 25 };
var lay = FP.medleyLayout(med200);
check('medley: generelle punkter som én række', lay.general.map(function (p) { return p.id; }).join() === 'warmup,prerace,start,splits,pacing,backend,finish' && FP.medleyLayout({ evLabel: '100m Fri' }) === null);
check('medley: fire discipliner i rækkefølge fly, ryg, bryst, fri med danske navne', lay.strokes.map(function (s) { return s.id + ':' + s.label; }).join() === 'fly:Butterfly,back:Ryg,breast:Bryst,free:Fri');
check('medley: punkter pr. disciplin (200 m i 25 m: fri-vending vises)', lay.strokes.every(function (s) { return s.points.map(function (p) { return p.base; }).join() === 'streamline,breathing,pull,kick,frequency,power,turn'; }) && lay.strokes[0].points[2].id === 'fly:pull' && lay.strokes[3].points[6].id === 'free:turn');
var l100 = FP.medleyLayout(med100);
check('medley: 100 m i 25 m-bassin: fri-strækket er 25 m -> ingen fri-vending, de øvrige har vending', l100.strokes[3].points.map(function (p) { return p.base; }).indexOf('turn') === -1 && l100.strokes.slice(0, 3).every(function (s) { return s.points.some(function (p) { return p.base === 'turn'; }); }));
check('medley: 200 m i 50 m-bassin: fri-strækket 50 m -> ingen fri-vending; ukendt distance viser den', FP.medleyLayout({ evLabel: '200m Medley Piger', distance: 200, poolLength: 50 }).strokes[3].points.length === 6 && FP.medleyLayout({ evLabel: 'Medley', poolLength: 25 }).strokes[3].points.length === 7);
check('medley: pointsFor giver generelle + pr. disciplin (7 + 28; 6 uden fri-vending)', ids(med200).length === 35 && ids(med100).length === 34 && ids(med200)[7] === 'fly:streamline' && ids(med100).indexOf('free:turn') === -1 && ids(med200).indexOf('turn') === -1);
check('namespacede id\'er: label "Butterfly: Armtag", ukendt/ikke-medley tæller ikke', FP.label('fly:pull') === 'Butterfly: Armtag' && FP.label('free:kick') === 'Fri: Benspark' && FP.byId('fly:pull').short === 'Armtag' && FP.byId('fly:pull').stroke === 'fly' && FP.byId('fly:nope') === null && FP.byId('swim:pull') === null);
check('namespacede id\'er: toggled/knownChosen bevarer alt, gamle ikke-namespacede punkter er stadig gyldige', FP.toggled(['pull'], 'fly:pull', true).join() === 'pull,fly:pull' && FP.knownChosen(['pull', 'fly:pull', 'back:xx', 'free:turn']).join() === 'pull,fly:pull,free:turn' && FP.toggled(['fly:pull'], 'fly:pull', false).length === 0);
check('rækkefølge (ALL): generelle, derefter butterfly...fri', FP.ALL.length === 14 + 28 && FP.ALL.indexOf(FP.byId('fly:pull')) < FP.ALL.indexOf(FP.byId('back:streamline')) && FP.ALL.indexOf(FP.byId('free:turn')) === FP.ALL.length - 1);
sb.SSI18n.setLang('en');
check('engelske disciplinnavne', FP.label('back:pull') === 'Backstroke: Arm stroke' && FP.label('breast:turn') === 'Breaststroke: Turn' && FP.medleyLayout(med200).strokes.map(function (s) { return s.label; }).join() === 'Butterfly,Backstroke,Breaststroke,Freestyle');
sb.SSI18n.setLang('da');

check('ingen vending når distancen <= bassinlængden (25 m i 25 m, 50 m i 50 m)', ids({ evLabel: '25m Fri Piger', legs: 1, distance: 25, poolLength: 25 }).join() === NOTURN &&
  ids({ evLabel: '50m Fri Piger', legs: 1, distance: 50, poolLength: 50 }).indexOf('turn') === -1);
check('vending når distancen > bassinlængden', ids({ evLabel: '50m Fri Piger', legs: 1, distance: 50, poolLength: 25 }).indexOf('turn') !== -1 && ids({ evLabel: '100m Fri Piger', legs: 1, distance: 100, poolLength: 50 }).indexOf('turn') !== -1);
check('stafet: benets længde afgør (4x50 i 50 m: ingen vending; 4x100 i 50 m: vending)', ids({ evLabel: '4x50m Fri Mix', legs: 4, distance: 200, poolLength: 50 }).indexOf('turn') === -1 &&
  ids({ evLabel: '4x50m Fri Mix', legs: 4, distance: 200, poolLength: 25 }).indexOf('turn') !== -1 && ids({ evLabel: '4x100m Fri Mix', legs: 4, distance: 400, poolLength: 50 }).indexOf('turn') !== -1);
check('stafet kun fra tekst ("4x25m") uden distance/legs', ids({ evLabel: '4x25m Fri Mix', poolLength: 25 }).indexOf('turn') === -1 && ids({ evLabel: '4x50m Fri Mix', poolLength: 25 }).indexOf('turn') !== -1);
check('standard-bassin 25 m når poolLength mangler', ids({ evLabel: '50m Fri Piger', legs: 1, distance: 50 }).indexOf('turn') !== -1 && ids({ evLabel: '25m Fri Piger', legs: 1, distance: 25 }).indexOf('turn') === -1);
check('ukendt distance: vending vises (vi gætter ikke)', ids({ evLabel: 'Særløb', legs: 1 }).indexOf('turn') !== -1 && ids(null).indexOf('turn') !== -1 && ids({}).length === 14);
var d2 = FP.discipline('4x50m Medley Mix', 4);
check('discipline: stafet, benlængde og total', d2.relay && d2.legs === 4 && d2.distance === 200 && d2.legDistance === 50 && FP.discipline('100m Ryg Piger', 1).legDistance === 100 && FP.discipline('', 1).distance === 0 &&
  FP.discipline('400m Fri Mix', 4).legDistance === 100);
check('pointsFor rører ikke listen', FP.POINTS.length === 14 && ids({ evLabel: '25m Fri', legs: 1, distance: 25 }).length === 13 && FP.POINTS.length === 14);

/* ---- gemte værdier ---- */
var t1 = FP.toggled(['a.ukendt', 'start.reaction'], 'kick', true);
check('toggled: tilføjer og bevarer ukendte og tidligere id\'er', t1.join() === 'a.ukendt,start.reaction,kick');
check('toggled: fjerner kun det ene; ingen dubletter', FP.toggled(t1, 'start.reaction', false).join() === 'a.ukendt,kick' && FP.toggled(t1, 'kick', true).length === 3 && FP.toggled(null, 'x', true).join() === 'x');
check('knownChosen: kun de nuværende; chosenIds beholder alt', FP.knownChosen(['a.ukendt', 'start.reaction', 'pull', 'start']).join() === 'pull,start' &&
  FP.chosenIds(['a.ukendt', 'pull', 'pull', 7, '']).join() === 'a.ukendt,pull');
check('legacyChosen: kun id\'er fra det tidligere katalog', FP.legacyChosen(['a.ukendt', 'start.reaction', 'pull', 'relay.team']).join() === 'start.reaction,relay.team' && FP.LEGACY.length === 29 &&
  FP.LEGACY.every(function (id) { return FP.isLegacy(id) && FP.byId(id) === null && FP.label(id) !== 'Ukendt fokuspunkt' && FP.label(id).length > 5; }));
check('tidligere id\'er har dansk og engelsk tekst', FP.label('start.reaction') === 'Hurtig reaktion på startsignalet' && (I.setLang('en'), FP.label('start.reaction') === 'Fast reaction off the blocks') && (I.setLang('da'), true));
check('evalMap: kun gyldige tidligere vurderinger', JSON.stringify(FP.evalMap({ a: 'good', b: 'fantastisk', c: 'bad' })) === '{"a":"good","c":"bad"}' && JSON.stringify(FP.evalMap(['good'])) === '{}' && JSON.stringify(FP.evalMap(null)) === '{}');
check('ratingLabel', FP.ratingLabel('good') === 'Godt' && FP.ratingLabel('ok') === 'OK' && FP.ratingLabel('bad') === 'Skal trænes' && FP.ratingLabel('x') === '');

/* ---- raceplan: felter, indhold og status ---- */
check('felter: før/efter/evalueringer', RP.BEFORE.join() === 'focusPoints,swimmerNote,notes,targetTime,splitsPlan' && RP.AFTER.join() === 'wentWellPoints,wentWell,improvePoints,improve,evalOverall,actualTime,actualSplits' && RP.EVALS.join() === 'wentWell,improve,evalOverall' && RP.POINT_FIELDS.join() === 'focusPoints,wentWellPoints,improvePoints');
check('nye punkter: warmup/prerace først, splits/pacing/finish sidst, tekster', FP.byId('warmup') && FP.byId('prerace') && FP.byId('splits').label === 'Splittider' && FP.byId('pacing').label === 'Udlæg' && FP.byId('finish').label === 'Indslag' && FP.byId('finish.nobreath') === null && FP.isLegacy('finish.nobreath'));
check('hasContent: kun evaluerings-chips tæller', RP.hasContent({ wentWellPoints: ['pull'] }) && RP.hasContent({ improvePoints: ['kick'] }) && !RP.hasContent({ improvePoints: [], wentWellPoints: null }));
check('status: et evalueringspunkt er udfyldt med chips ELLER tekst (stadig n/3)', RP.status({ improvePoints: ['kick'] }) === 'Evaluering 1/3' && RP.status({ improvePoints: ['kick'], improve: 'x' }) === 'Evaluering 1/3' && RP.status({ wentWellPoints: ['pull'], improve: 'x' }) === 'Evaluering 2/3' &&
  RP.status({ wentWellPoints: ['pull'], improvePoints: ['kick'], evalOverall: 'x' }) === 'Evalueret' && RP.evalCount({ wentWell: 'a', wentWellPoints: ['pull'] }) === 1 && RP.evalTotal({}) === 3);
check('toggled bruges ens for de nye felter (null når tom via længde)', FP.toggled(null, 'pacing', true).join() === 'pacing' && FP.toggled(['pacing'], 'pacing', false).length === 0);
check('hasContent: valgte fokuspunkter tæller, tom liste/objekt gør ikke', RP.hasContent({ focusPoints: ['start'] }) && !RP.hasContent({ focusPoints: [] }) && !RP.hasContent({ focusPoints: null, focusEval: {} }));
check('hasContent: nye tekstfelter', RP.hasContent({ swimmerNote: 'x' }) && RP.hasContent({ wentWell: 'x' }) && RP.hasContent({ improve: 'x' }) && RP.hasContent({ evalOverall: 'x' }) && !RP.hasContent({ improve: '  ' }));
check('hasContent: tidligere felter og fokusvurdering tæller stadig (data mistes ikke)', ['tempo', 'start', 'underwater', 'turns', 'finish', 'evalStart', 'evalUnderwater', 'evalTurns', 'evalFinish', 'evalTempo'].every(function (k) { var v = {}; v[k] = 'x'; return RP.hasContent(v); }) &&
  RP.hasContent({ focusEval: { a: 'good' } }) && RP.hasContent({ focusPoints: ['start.reaction'] }));
check('status: tom = Ikke evalueret; kun valgte punkter = Ikke evalueret', RP.status({}) === 'Ikke evalueret' && RP.status({ focusPoints: ['start'] }) === 'Ikke evalueret' && RP.status({ swimmerNote: 'x', notes: 'y' }) === 'Ikke evalueret');
check('status: tid noteret', RP.status({ actualTime: '1:05,32' }) === 'Tid noteret');
check('status: evaluering n/3', RP.status({ improve: 'x' }) === 'Evaluering 1/3' && RP.status({ wentWell: 'x', evalOverall: 'y' }) === 'Evaluering 2/3');
check('status: alle 3 = Evalueret', RP.status({ wentWell: 'a', improve: 'b', evalOverall: 'c' }) === 'Evalueret');
check('status: tidligere evalueringsfelter tæller som evalueret', RP.status({ evalStart: 'ok' }) === 'Evalueret' && RP.status({ focusEval: { x: 'bad' } }) === 'Evalueret' && RP.status({ focusEval: { x: 'meget' } }) === 'Ikke evalueret');
check('evalCount, evalTotal og evaluated', RP.evalCount({ wentWell: 'a', improve: ' ', evalStart: 'x' }) === 1 && RP.evalTotal({}) === 3 && RP.evaluated({ evalTempo: 'x' }) && !RP.evaluated({ focusPoints: ['start'], swimmerNote: 'x' }) && RP.evaluated({ improve: 'x' }));
check('legacyFilled: kun udfyldte tidligere tekstfelter, i fast rækkefølge', RP.legacyFilled({ evalTurns: 'a', tempo: 'b', notes: 'c', improve: 'd', start: ' ' }).join() === 'tempo,evalTurns' && RP.legacyFilled(null).length === 0);
check('buildContext: fødselsår og bassinlængde med', (function () {
  var c = RP.buildContext({ number: 3, distance: 100, legs: 1, stroke: 'Fri', gender: 'Piger' }, { name: 'Ida Test', club: 'Testklubben', birthYear: 2012 }, 's1', 25);
  return c.birthYear === 2012 && c.poolLength === 25 && RP.CONTEXT.indexOf('birthYear') !== -1 && RP.CONTEXT.indexOf('poolLength') !== -1;
})());

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
