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

var full = path.join(__dirname, '..', 'testdata', '13674', 'Startliste.txt');
if (fs.existsSync(full)) {
  var rf = parse(fs.readFileSync(full, 'utf8'));
  var n = rf.events.reduce(function (s, e) { return s + e.entries.length; }, 0);
  check('testdata 13674: 385 starter (inkl. holdkap uden årgang)', n === 385);
}
console.log(fails ? fails + ' fejl' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
