/* Test af staevneplan/js/focuspoints.js (standard-fokuspunkter) og raceplan-status med focusEval:  node tests/focuspoints_test.js  (opdigtede navne) */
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
var FP = sb.SPFocusPoints, RP = sb.SPRaceplan;
function ids(ctx) { return FP.pointsFor(ctx).map(function (p) { return p.id; }); }
function has(ctx, id) { return ids(ctx).indexOf(id) !== -1; }

/* ---- katalog ---- */
var seen = {}, dup = false;
FP.CATALOGUE.forEach(function (p) { if (seen[p.id]) dup = true; seen[p.id] = 1; });
check('katalog: unikke id\'er', !dup && FP.CATALOGUE.length > 20);
check('katalog: alle kategorier findes og har dansk tekst', FP.CATALOGUE.every(function (p) { return FP.CATEGORIES.some(function (c) { return c.id === p.cat; }) && p.label.length > 3; }));
check('katalog: kategorierne', FP.CATEGORIES.map(function (c) { return c.label; }).join() === 'Start,Undervand,Vendinger,Tempo/taktik,Teknik,Afslutning,Holdkap');
check('byId/label: kendt og ukendt', FP.byId('start.reaction').cat === 'start' && FP.byId('findes.ikke') === null && FP.label('findes.ikke') === FP.T.unknown && FP.byId('constructor') === null);

/* ---- disciplin ---- */
var d1 = FP.discipline('100m Ryg Piger', 1), d2 = FP.discipline('4x50m Medley Mix', 4), d3 = FP.discipline('200m Butterfly Drenge', 1), d4 = FP.discipline('400m Fri Damer', 1);
check('discipline: ryg 100', d1.stroke === 'ryg' && d1.distance === 100 && d1.legDistance === 100 && !d1.relay);
check('discipline: medley-stafet 4x50', d2.stroke === 'medley' && d2.relay && d2.legs === 4 && d2.distance === 200 && d2.legDistance === 50);
check('discipline: butterfly/fri', d3.stroke === 'fly' && d4.stroke === 'fri' && d4.distance === 400);
check('discipline: bryst og individuel medley', FP.discipline('50m Bryst Herrer', 1).stroke === 'bryst' && FP.discipline('200m Medley Piger', 1).stroke === 'medley' && !FP.discipline('200m Medley Piger', 1).relay);
check('discipline: svømmetider.dk-navne (Frisvømning, Rygsvømning, Brystsvømning)', FP.discipline('100m Frisvømning Piger', 1).stroke === 'fri' && FP.discipline('100m Rygsvømning Herrer', 1).stroke === 'ryg' && FP.discipline('50m Brystsvømning Piger', 1).stroke === 'bryst' && FP.discipline('4x100m Medley Mix', 4).stroke === 'medley');
check('discipline: legs-parameter uden "NxM" i teksten (afstand er i alt)', FP.discipline('400m Fri Mix', 4).relay && FP.discipline('400m Fri Mix', 4).legDistance === 100);
check('discipline: ukendt tekst', FP.discipline('', 1).stroke === null && FP.discipline(null).distance === 0);

/* ---- filtrering ---- */
var ryg100 = { evLabel: '100m Ryg Piger', legs: 1, distance: 100, poolLength: 25 };
var bryst100 = { evLabel: '100m Bryst Piger', legs: 1, distance: 100, poolLength: 25 };
var fri100 = { evLabel: '100m Fri Piger', legs: 1, distance: 100, poolLength: 25 };
var fly100 = { evLabel: '100m Butterfly Piger', legs: 1, distance: 100, poolLength: 25 };
var im200 = { evLabel: '200m Medley Piger', legs: 1, distance: 200, poolLength: 25 };
var fri4x100 = { evLabel: '4x100m Fri Mix', legs: 4, distance: 400, poolLength: 25 };
var med4x50 = { evLabel: '4x50m Medley Mix', legs: 4, distance: 200, poolLength: 25 };
check('rygstart kun for ryg', has(ryg100, 'bk.start') && !has(fri100, 'bk.start') && !has(bryst100, 'bk.start') && !has(fly100, 'bk.start') && !has(im200, 'bk.start') && !has(med4x50, 'bk.start'));
check('bryst-pullout kun bryst/medley', has(bryst100, 'br.pullout') && has(im200, 'br.pullout') && !has(fri100, 'br.pullout') && !has(ryg100, 'br.pullout') && !has(fly100, 'br.pullout'));
check('afløsning kun stafetter', has(fri4x100, 'relay.exchange') && has(med4x50, 'relay.exchange') && !has(fri100, 'relay.exchange') && !has(im200, 'relay.exchange'));
check('holdkap-kategorien kun i stafetter', FP.pointsFor(fri100).every(function (p) { return p.cat !== 'team'; }) && FP.pointsFor(fri4x100).some(function (p) { return p.cat === 'team'; }));
check('medley-overgange kun individuel medley', has(im200, 'medley.transition') && !has(med4x50, 'medley.transition') && !has(fri100, 'medley.transition'));
check('rulning (flip) kun fri/ryg', has(fri100, 'turn.flip') && has(ryg100, 'turn.flip') && !has(bryst100, 'turn.flip') && !has(fly100, 'turn.flip') && !has(im200, 'turn.flip'));
check('tohåndsberøring kun bryst/fly/medley', has(bryst100, 'turn.open') && has(fly100, 'turn.open') && has(im200, 'turn.open') && !has(fri100, 'turn.open') && !has(ryg100, 'turn.open'));
check('vendinger kun når distancen er større end bassinet', has({ evLabel: '25m Fri Piger', legs: 1, distance: 25, poolLength: 25 }, 'turn.approach') === false &&
  has({ evLabel: '50m Fri Piger', legs: 1, distance: 50, poolLength: 25 }, 'turn.approach') === true &&
  has({ evLabel: '50m Fri Piger', legs: 1, distance: 50, poolLength: 50 }, 'turn.approach') === false &&
  has({ evLabel: '100m Fri Piger', legs: 1, distance: 100, poolLength: 50 }, 'turn.flip') === true);
check('stafet 4x50 i 50 m-bassin: ingen vendinger, men afløsning', !has({ evLabel: '4x50m Fri Mix', legs: 4, distance: 200, poolLength: 50 }, 'turn.approach') && has({ evLabel: '4x50m Fri Mix', legs: 4, distance: 200, poolLength: 50 }, 'relay.exchange'));
check('standard-bassin 25 m når poolLength mangler', has({ evLabel: '50m Fri Piger', legs: 1, distance: 50 }, 'turn.approach'));
check('tempotaktik kun fra 200 m (individuelt)', has({ evLabel: '200m Fri Piger', legs: 1, distance: 200 }, 'pace.even') && has({ evLabel: '400m Fri Piger', legs: 1, distance: 400 }, 'pace.plan') &&
  !has(fri100, 'pace.even') && !has(fri100, 'pace.plan') && !has(fri4x100, 'pace.even') && !has(fri4x100, 'pace.fast'));
check('"fuld fart fra start" kun korte distancer', has(fri100, 'pace.fast') && has({ evLabel: '50m Fri Piger', legs: 1, distance: 50 }, 'pace.fast') && !has({ evLabel: '200m Fri Piger', legs: 1, distance: 200 }, 'pace.fast'));
check('slagspecifik teknik', has(fri100, 'fri.catch') && !has(ryg100, 'fri.catch') && has(fly100, 'fly.breathing') && !has(bryst100, 'fly.breathing') && has(bryst100, 'br.kick') && has(ryg100, 'bk.body'));
check('ingen vejrtrækning-afslutning ikke for ryg', has(fri100, 'finish.nobreath') && !has(ryg100, 'finish.nobreath') && has(ryg100, 'finish.bk'));
check('delfinspark under vand ikke for bryst', has(fri100, 'uw.kicks') && has(fly100, 'uw.kicks') && has(ryg100, 'uw.kicks') && !has(bryst100, 'uw.kicks'));
check('ukendt slag: kun generelle punkter (ingen slagspecifikke)', ids({ evLabel: 'Særløb', legs: 1, distance: 100 }).every(function (id) { return !FP.byId(id).rules.strokes; }));
var counts = [ryg100, bryst100, fri100, fly100, im200, fri4x100, med4x50, { evLabel: '400m Fri Piger', legs: 1, distance: 400 }].map(function (c) { return ids(c).length; });
check('ca. 6–12 relevante punkter pr. disciplin (' + counts.join(',') + ')', counts.every(function (n) { return n >= 6 && n <= 13; }));
check('pointsFor rører ikke kataloget og giver samme rækkefølge', ids(fri100).join() === FP.CATALOGUE.map(function (p) { return p.id; }).filter(function (id) { return has(fri100, id); }).join());

/* ---- gruppering ---- */
var gr = FP.groupByCategory(FP.pointsFor(fri100));
check('groupByCategory: i kategorirækkefølge og uden tomme', gr.length >= 4 && gr[0].label === 'Start' && gr.every(function (g) { return g.points.length > 0 && g.points.every(function (p) { return p.cat === g.cat; }); }) && !gr.some(function (g) { return g.cat === 'team'; }));

/* ---- gemte værdier ---- */
var t1 = FP.toggled(['a.ukendt', 'start.reaction'], 'uw.kicks', true);
check('toggled: tilføjer og bevarer ukendte id\'er', t1.join() === 'a.ukendt,start.reaction,uw.kicks');
check('toggled: fjerner kun det ene; ingen dubletter', FP.toggled(t1, 'start.reaction', false).join() === 'a.ukendt,uw.kicks' && FP.toggled(t1, 'uw.kicks', true).length === 3 && FP.toggled(null, 'x', true).join() === 'x');
check('knownChosen: ukendte ignoreres, men chosenIds beholder dem', FP.knownChosen(['a.ukendt', 'start.reaction']).join() === 'start.reaction' && FP.chosenIds(['a.ukendt', 'start.reaction', 'start.reaction', 7, '']).join() === 'a.ukendt,start.reaction');
var e1 = FP.rated({ 'start.reaction': 'good', 'a.ukendt': 'bad' }, 'uw.kicks', 'ok');
check('rated: sætter vurdering og bevarer øvrige (også ukendte)', e1['uw.kicks'] === 'ok' && e1['start.reaction'] === 'good' && e1['a.ukendt'] === 'bad');
check('rated: samme vurdering igen fjerner den; ugyldig fjerner', !('uw.kicks' in FP.rated(e1, 'uw.kicks', 'ok')) && !('uw.kicks' in FP.rated(e1, 'uw.kicks', 'meget')) && FP.rated(e1, 'uw.kicks', 'bad')['uw.kicks'] === 'bad');
check('rated: rører ikke argumentet', JSON.stringify(e1) === '{"start.reaction":"good","a.ukendt":"bad","uw.kicks":"ok"}' && FP.rated(null, 'x', 'good').x === 'good');
check('evalMap: kun gyldige værdier', JSON.stringify(FP.evalMap({ a: 'good', b: 'fantastisk', c: 'bad' })) === '{"a":"good","c":"bad"}' && JSON.stringify(FP.evalMap(['good'])) === '{}' && JSON.stringify(FP.evalMap(null)) === '{}');
check('ratingLabel', FP.ratingLabel('good') === 'Godt' && FP.ratingLabel('ok') === 'OK' && FP.ratingLabel('bad') === 'Skal trænes');

/* ---- raceplan: indhold og status med fokuspunkter ---- */
check('hasContent: valgte fokuspunkter tæller, tom liste/objekt gør ikke', RP.hasContent({ focusPoints: ['start.reaction'] }) && RP.hasContent({ focusEval: { a: 'good' } }) && !RP.hasContent({ focusPoints: [], focusEval: {} }) && !RP.hasContent({ focusPoints: null }));
check('status: valgte punkter alene = ikke evalueret', RP.status({ focusPoints: ['start.reaction'] }) === 'Ikke evalueret');
check('status: vurderet fokuspunkt tæller som evaluering (n/7)', RP.status({ focusPoints: ['start.reaction'], focusEval: { 'start.reaction': 'good' } }) === 'Evaluering 1/7');
check('status: prosa + fokuspunkter (2/7)', RP.status({ evalStart: 'ok', focusPoints: ['a'], focusEval: { a: 'bad' } }) === 'Evaluering 2/7');
var all6 = { evalStart: 'a', evalUnderwater: 'a', evalTurns: 'a', evalFinish: 'a', evalTempo: 'a', evalOverall: 'a' };
check('status: alle 6 prosa uden fokuspunkter = Evalueret (uændret)', RP.status(all6) === 'Evalueret');
check('status: alle 6 prosa + valgte men uvurderede fokuspunkter = ikke helt evalueret', RP.status(Object.assign({ focusPoints: ['x'] }, all6)) === 'Evaluering 6/7');
check('status: alt udfyldt = Evalueret', RP.status(Object.assign({ focusPoints: ['x'], focusEval: { x: 'ok' } }, all6)) === 'Evalueret');
check('status: ugyldig vurderingsværdi tæller ikke', RP.status({ focusPoints: ['x'], focusEval: { x: 'meget' } }) === 'Ikke evalueret');
check('evalCount og evalTotal', RP.evalCount({ focusEval: { x: 'ok' }, evalStart: 'a' }) === 2 && RP.evalTotal({}) === 6 && RP.evalTotal({ focusPoints: ['x'] }) === 7);
check('buildContext: fødselsår og bassinlængde med', (function () {
  var c = RP.buildContext({ number: 3, distance: 100, legs: 1, stroke: 'Fri', gender: 'Piger' }, { name: 'Ida Test', club: 'Testklubben', birthYear: 2012 }, 's1', 25);
  return c.birthYear === 2012 && c.poolLength === 25 && RP.CONTEXT.indexOf('birthYear') !== -1 && RP.CONTEXT.indexOf('poolLength') !== -1;
})());

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
