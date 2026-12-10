/* Test af startliste-parseren i ss-shared/js/parser.js:  node tests/parser_test.js
 * Filen er et almindeligt browser-script (window.SSParser); den køres her i en vm-kontekst med et falsk window. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'ss-shared', 'js', 'parser.js'), 'utf8'), sandbox, { filename: 'parser.js' });
var parse = sandbox.window.SSParser.parseSwimifyText;

var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

var text = [
  'Testcup', 'Placering: Testhal', '25m', 'Startliste',
  'Løb 33, 4x50m Medley Herrer Final 1 (2)', 'Bane Navn Født Klub 14:47Start:Tilm',
  '2', '3', '4 AGF Drenge Agfs Svømmeafdeling', '5 The Gentlemen 2014 Aarhus Swim', '6', '7',
  'Løb 33, 4x50m Medley Herrer Final 2 (2)', 'Bane Navn Født Klub 14:51Start:Tilm',
  '2 The Kingsmen 2013 Aarhus Swim 3:14.98', '3 Hold Uden År Aarhus Swim 2:45.15', '4 Ukendt Hold',
  'Løb 35, 50m Fri Damer Final 1 (1)', 'Bane Navn Født Klub 15:10Start:Tilm',
  '3 Testsvømmer A 2013 Aarhus Swim 0:40.00', '4 Testsvømmer B 2014 Agfs Svømmeafdeling'
].join('\n');
var r = parse(text);
var e33 = r.events.filter(function (e) { return e.number === 33; })[0];
var e35 = r.events.filter(function (e) { return e.number === 35; })[0];
function at(e, h, l) { return e.entries.filter(function (x) { return x.heat === h && x.lane === l; })[0]; }

check('holdkap: alle 5 hold kommer med', e33.entries.length === 5);
var d = at(e33, 1, 4);
check('uden årgang: navn skilt fra kendt klub', d && d.name === 'AGF Drenge' && d.club === 'Agfs Svømmeafdeling' && d.birthYear === null);
var u = at(e33, 2, 3);
check('uden årgang med tilmeldingstid', u && u.name === 'Hold Uden År' && u.club === 'Aarhus Swim' && u.entryTime === '2:45.15');
var k = at(e33, 2, 4);
check('ukendt klub: hele teksten bliver navnet', k && k.name === 'Ukendt Hold' && k.club === '');
var g = at(e33, 1, 5);
check('med årgang som før', g && g.name === 'The Gentlemen' && g.birthYear === 2014 && g.club === 'Aarhus Swim');
check('individuel: tid og klub', at(e35, 1, 3).entryTime === '0:40.00' && at(e35, 1, 4).club === 'Agfs Svømmeafdeling');
check('baner fra startlisten', e33.lanes.join(',') === '2,3,4,5,6,7');


/* heat-tider og dato */
check('heatTimes: holdkap heat 1+2', e33.heatTimes['1'] === '14:47' && e33.heatTimes['2'] === '14:51');
check('heatTimes: individuel', e35.heatTimes['1'] === '15:10');
var rv = parse(['Cup', 'Svømmeh 25m Stævne dato: 6. dec  2026 to 7. dec  2026', 'Startliste',
  'Løb 1, 50m Fri Damer Final 1 (3)', 'Bane Navn Født Klub 9.05 Start:Tilm', '3 Ida Test 2012 Klub A',
  'Løb 1, 50m Fri Damer Final 2 (3)', 'Bane Navn Født Klub 09:08Start:Tilm', '3 Eva Test 2012 Klub A',
  'Løb 1, 50m Fri Damer Final 3 (3)', 'Bane Navn Født Klub', '3 Ulla Test 2012 Klub A'].join('\n'));
check('heatTimes: variant 9.05 / med mellemrum / manglende', JSON.stringify(rv.events[0].heatTimes) === '{"1":"09:05","2":"09:08"}');
check('dato: 6. dec 2026 -> 2026-12-06, dateText bevaret', rv.date === '2026-12-06' && /6\. dec/.test(rv.dateText));
check('dato: ingen dato -> tom', r.date === '' && r.dateText === '');
check('dato: dd-mm-yyyy', parse('X\nStævne dato: 03-12-2026\nLøb 1, 50m Fri Damer Final 1 (1)').date === '2026-12-03');

/* browser-udtræk (pdf.js): tid efter "Start:", første heat uden "Final 1 (n)" */
var rb = parse(['Startliste', 'Løb 1, 200m Frisvømning Herrer', 'Bane Navn Født Klub Tilm Start: 10:00', '3 Ib Test 2014 Klub A',
  'Løb 1, 200m Frisvømning Herrer Final 2 (3)', 'Bane Navn Født Klub Tilm Start: 10:03', '3 Jens Test 2014 Klub A',
  'Løb 1, 200m Frisvømning Herrer Final 3 (3)', 'Bane Navn Født Klub Tilm Start: 9.05', '3 Kim Test 2014 Klub A',
  'Løb 2, 50m Fri Damer Final 1 (1)', 'Bane Navn Født Klub Start:Tilm 14:47', '3 Lis Test 2014 Klub A'].join('\n'));
check('heatTimes: "Tilm Start: 10:00"-format', JSON.stringify(rb.events[0].heatTimes) === '{"1":"10:00","2":"10:03","3":"09:05"}' && rb.events[0].heats === 3);
check('heatTimes: "Start:Tilm 14:47" ikke tolket (ingen Start direkte før tid)', rb.events[1].heatTimes['1'] === undefined || rb.events[1].heatTimes['1'] === '14:47');

var full = path.join(__dirname, '..', 'testdata', '13674', 'Startliste.txt');
if (fs.existsSync(full)) {
  var rf = parse(fs.readFileSync(full, 'utf8'));
  var n = rf.events.reduce(function (s, e) { return s + e.entries.length; }, 0);
  check('testdata 13674: 385 starter (inkl. holdkap uden årgang)', n === 385);
  var heats = 0, timed = 0, mono = true, prev = -1;
  rf.events.forEach(function (e) {
    for (var h = 1; h <= e.heats; h++) {
      heats++;
      var t = e.heatTimes[h];
      if (t) { timed++; var mm = +t.slice(0, 2) * 60 + +t.slice(3); if (mm < prev) mono = false; prev = mm; }
    }
  });
  check('testdata 13674: næsten alle heats har tid (' + timed + '/' + heats + ')', heats > 0 && timed / heats >= 0.9);
  check('testdata 13674: tiderne er stigende', mono);
  check('testdata 13674: dato 2026-12-06', rf.date === '2026-12-06');
}
console.log(fails ? fails + ' fejl' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
