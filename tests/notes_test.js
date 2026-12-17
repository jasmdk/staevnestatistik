/* Test af staevneplan/js/notes.js (trænerens note pr. svømmer for stævnet):  node tests/notes_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console }; sb.window = sb; vm.createContext(sb);
['ss-shared/js/util.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/notes.js', 'staevneplan/js/raceplan.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var SN = sb.SPNotes, SL = sb.SSStartlist, D = sb.SPDocs;

var key = SL.swimmerKey({ name: 'Ida Test', club: 'Testklubben' });
check('docId: sn: + svømmernøgle (som raceplanerne bruger docId)', SN.docId(key) === D.docId('sn', key) && /^sn:/.test(SN.docId(key)) && D.validId(SN.docId(key)) && D.kindOf(SN.docId(key)) === 'sn');
check('docId: samme nøgle -> samme id, andre svømmere -> andet id', SN.docId(key) === SN.docId(SL.swimmerKey({ name: ' ida  TEST', club: 'testklubben' })) && SN.docId(key) !== SN.docId(SL.swimmerKey({ name: 'Bo Prøve', club: 'Testklubben' })));
check('docId: lange nøgler får hash-form og er stadig gyldige', D.validId(SN.docId('x'.repeat(300))) && SN.docId('x'.repeat(300)).length <= 120);
check('kontekst: navn, klub, fødselsår fra start', JSON.stringify(SN.context({ name: 'Ida Test', club: 'Testklubben', birthYear: 2012 })) === JSON.stringify({ swimmerName: 'Ida Test', club: 'Testklubben', birthYear: 2012 }) && SN.context({ name: 'Hold' }).birthYear === null);
check('norm: tom/blank -> null, afkortning, haleblanke fjernes', SN.norm('  ') === null && SN.norm(null) === null && SN.norm('hej  \n') === 'hej' && SN.norm('x'.repeat(2000)).length === SN.MAX_LEN);
check('text/hasNote', SN.text({ note: '  fin  ' }) === 'fin' && SN.hasNote({ note: 'a' }) && !SN.hasNote({ note: ' ' }) && !SN.hasNote({}) && !SN.hasNote(null));
check('short: ellipse ved ord, linjeskift samles', SN.short('en meget lang note om en svømmer der er kommet over en skade', 20) === 'en meget lang note…' && SN.short('a\nb') === 'a b');
var m = SN.byKey([{ id: 'sn:1', v: { note: 'Fokus på det sociale', swimmerName: 'Ida Test', club: 'Testklubben', birthYear: 2012 } }, { id: 'sn:2', v: { note: '', swimmerName: 'Bo Prøve', club: 'Andenklub' } }], SL.swimmerKey);
check('byKey: kun dokumenter med tekst, nøgle = svømmernøgle', Object.keys(m).join() === key && m[key].text === 'Fokus på det sociale' && m[key].birthYear === 2012);

/* feltvis flettelogik (som serveren): to trænere der skriver hver sit felt overskriver ikke hinanden */
var a = { note: { v: 'gammel', t: 100 }, club: { v: 'Testklubben', t: 100 } }, b = { note: { v: 'ny', t: 200 }, birthYear: { v: 2012, t: 150 } };
var mg = D.merge(a, b);
check('LWW pr. felt for note-dokumenter', mg.note.v === 'ny' && mg.club.v === 'Testklubben' && mg.birthYear.v === 2012 && D.values({ note: { v: null, t: 3 } }).note === undefined);

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
