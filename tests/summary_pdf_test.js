/* Test af staevneplan/js/summary-pdf.js (PDF-layout med en lille jsPDF-stub):  node tests/summary_pdf_test.js  (opdigtede navne) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console };
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/util.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/raceplan.js', 'staevneplan/js/focuspoints.js', 'staevneplan/js/summary.js', 'staevneplan/js/summary-pdf.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var SM = sb.SPSummary, PDF = sb.SPSummaryPdf, SL = sb.SSStartlist, sk = function (o) { return SL.swimmerKey(o); };

/* jsPDF-stub: husker sider og tekster; splitTextToSize bryder ved ca. 6 tegn pr. mm */
var last = null;
function Stub() {
  var d = this; last = d; d.pages = [[]]; d.cur = 0; d.font = null; d.size = 10; d.opts = arguments[0];
  d.setFont = function (f, s) { d.font = f + ':' + s; };
  d.setFontSize = function (s) { d.size = s; };
  d.text = function (s, x, y, o) { d.pages[d.cur].push({ s: s, x: x, y: y, o: o, font: d.font, size: d.size }); };
  d.line = function () { };
  d.splitTextToSize = function (s, w) {
    var max = Math.max(5, Math.floor(w * 1.6)), words = String(s).split(' '), out = [], cur = '';
    words.forEach(function (x) { if ((cur + ' ' + x).trim().length > max) { out.push(cur); cur = x; } else cur = (cur + ' ' + x).trim(); });
    if (cur) out.push(cur);
    return out;
  };
  d.addPage = function () { d.pages.push([]); d.cur = d.pages.length - 1; };
  d.getNumberOfPages = function () { return d.pages.length; };
  d.setPage = function (n) { d.cur = n - 1; };
}
function all(doc) { var a = []; doc.pages.forEach(function (p, i) { p.forEach(function (x) { a.push({ page: i + 1, s: x.s, x: x, y: x.y }); }); }); return a; }
function texts(doc, i) { return doc.pages[i].map(function (x) { return x.s; }).join('\n'); }

/* ---- tegn og filnavne ---- */
check('safe: æøå/ÆØÅ/é bevares', PDF.safe('Åse Ørsted æble Ærø é ö') === 'Åse Ørsted æble Ærø é ö');
check('safe: minus, tankestreger, citationstegn, ellipse mappes', PDF.safe('1:05 − 0,40 – — “god” ’s…') === '1:05 - 0,40 - - "god" \'s...');
check('safe: emoji og symboler fjernes, mellemrum samles', PDF.safe('Flot 👍 ✓ start 中') === 'Flot start' && PDF.safe('a b') === 'a b' && PDF.safe(null) === '');
check('safe: intet tegn over 255 tilbage', !/[Ā-￿]/.test(PDF.safe('−–“😀Ł€→x')) && PDF.safe('€5') === 'EUR5');
check('slug: æ->ae, ø->oe, å->aa, ASCII', PDF.slug('Efterårsstævnet Øst!') === 'efteraarsstaevnet-oest' && PDF.slug('  Åse Müller ') === 'aase-muller' && PDF.slug('') === '' && /^[a-z0-9-]*$/.test(PDF.slug('Æ Ø Å é / \\ ?')));

var mA = { id: 'mA', name: 'Efterårsstævnet', startDate: '2026-10-10', endDate: '2026-10-11' };
var mB = { id: 'mB', name: 'Vinterstævnet', startDate: '2026-12-05', endDate: '2026-12-06' };
function it(meet, ev, label, name, club, v) { var b = { evNumber: ev, evLabel: label, swimmerName: name, club: club, distance: 100, legs: 1 }; Object.keys(v || {}).forEach(function (k) { b[k] = v[k]; }); return { meet: meet, id: 'd' + meet.id + ev + name, v: b, heat: 1, lane: 2 }; }
var LONG = new Array(3000).join('lang tekst ');
var items = [
  it(mA, 12, '100m Fri Piger', 'Ida Test', 'Testklubben', { focusPoints: ['warmup', 'start'], improvePoints: ['start'], improve: 'Startspring − for fladt 👍', targetTime: '1:05,00', actualTime: '1:05,40' }),
  it(mA, 3, '50m Fri Piger', 'Ida Test', 'Testklubben', { focusPoints: ['kick'], improvePoints: ['start'] }),
  it(mA, 7, '100m Ryg Drenge', 'Bo Prøve', 'Andenklub', { improve: 'Vending' }),
  it(mA, 8, '200m Fri Drenge', 'Cy Eksempel', 'Andenklub', { evalOverall: 'Godt' })
];
var sum = SM.build(items, { swimmerKey: sk });
check('fileName: stævne + startdato', PDF.fileName(SM.build(items, { swimmerKey: sk })) === 'raceplaner-efteraarsstaevnet-2026-10-10.pdf' && PDF.fileName(sum, { date: '2027-01-02' }) === 'raceplaner-efteraarsstaevnet-2027-01-02.pdf');
check('fileName: flere stævner', PDF.fileName(SM.build(items.concat([it(mB, 1, '50m Fri', 'Ida Test', 'Testklubben', { improve: 'x' })]), { swimmerKey: sk })) === 'raceplaner-flere-staevner-2026-10-10.pdf');
check('fileName: én svømmer', PDF.fileName(SM.build(items.slice(0, 2), { swimmerKey: sk, single: { name: 'Ida Test', club: 'Testklubben' } })) === 'raceplaner-ida-test.pdf');

/* ---- layout ---- */
var doc = PDF.render(sum, Stub), n = doc.getNumberOfPages();
check('A4 i mm bestilles', doc.opts.format === 'a4' && doc.opts.unit === 'mm');
check('hver svømmer starter på ny side (3 svømmere = 3 sider; første efter titelblokken)', n === 3 && /Raceplan-opsamling/.test(texts(doc, 0)) && /Bo Prøve/.test(texts(doc, 0)) && /Cy Eksempel/.test(texts(doc, 1)) && /Ida Test/.test(texts(doc, 2)) && !/Ida Test/.test(texts(doc, 0)));
check('titelblok: stævne og klubber', /Efterårsstævnet/.test(texts(doc, 0)) && /Andenklub, Testklubben/.test(texts(doc, 0)));
check('overskrifter er fed, brødtekst normal', doc.pages[0][0].font === 'helvetica:bold' && doc.pages[2].some(function (x) { return x.s === 'Ida Test' && x.font === 'helvetica:bold'; }) && doc.pages[2].some(function (x) { return /for fladt/.test(x.s) && x.font === 'helvetica:normal'; }));
check('fokuspunkter som kommasepareret liste', /Fokuspunkter: Opvarmning, Startspring/.test(texts(doc, 2)) && /Fokuspunkter: Benspark/.test(texts(doc, 2)));
check('tegn mappet: ingen tegn over Latin-1 i noget output', !all(doc).some(function (x) { return /[Ā-￿]/.test(x.s); }) && /Startspring - for fladt/.test(texts(doc, 2)));
check('sidetal i bunden: "Side x af y" midtstillet', [0, 1, 2].every(function (i) { var l = doc.pages[i][doc.pages[i].length - 1]; return l.s === 'Side ' + (i + 1) + ' af 3' && l.o && l.o.align === 'center' && l.y > 280; }));
check('indhold holder sig inden for marginerne (15 mm) og ned til bunden', all(doc).every(function (x) { return x.x.x >= 15 && x.y >= 15 && x.y <= 297; }));
check('opsummering til sidst for svømmeren', /Opsummering: kan forbedres/.test(texts(doc, 2)) && /Startspring \(2 af 2 løb\)/.test(texts(doc, 2)));
var en = (sb.SSI18n.setLang('en'), PDF.render(SM.build(items, { swimmerKey: sk }), Stub));
check('engelsk sidetal', /Page 1 of 3/.test(texts(en, 0)) && en.pages[0][0].s === 'Race plan summary');
sb.SSI18n.setLang('da');

/* tider fra: ingen tider i PDF'en */
check('Medtag tider fra: ingen måltid/opnået tid', /Måltid/.test(texts(doc, 2)) && !/Måltid|Opnået tid/.test(texts(PDF.render(SM.build(items, { swimmerKey: sk, times: false }), Stub), 2)));
check('valgte svømmere: kun de valgte', PDF.render(SM.build(items, { swimmerKey: sk, keys: [sk({ name: 'Bo Prøve', club: 'Andenklub' })] }), Stub).getNumberOfPages() === 1);

/* sideskift: løbsblokke holdes samlet; lange blokke brydes; mange løb giver flere sider */
var many = [];
for (var i = 1; i <= 14; i++) many.push(it(mA, i, '100m Fri Piger', 'Ida Test', 'Testklubben', { focusPoints: ['start', 'turn', 'finish'], improve: 'Tekst nummer ' + i + ' ' + new Array(30).join('ord '), evalOverall: 'Evaluering ' + i }));
var md = PDF.render(SM.build(many, { swimmerKey: sk }), Stub);
check('mange løb: flere sider for én svømmer', md.getNumberOfPages() >= 2);
function headY(doc2, p, no) { return doc2.pages[p].filter(function (x) { return x.s.indexOf('Løb ' + no + ' ') === 0; }); }
var okBlocks = true;
for (var r = 1; r <= 14; r++) {
  /* en løbsblok må ikke have sin overskrift på én side og sit sidste felt ("Evaluering r") på en anden */
  var hp = -1, ep = -1;
  md.pages.forEach(function (pg, p) { pg.forEach(function (x) { if (x.s.indexOf('Løb ' + r + ' ') === 0) hp = p; if (x.s === 'Evaluering ' + r) ep = p; }); });
  if (hp !== ep || hp < 0) okBlocks = false;
}
check('løbsblokke deles ikke mellem sider når de passer på en side', okBlocks);
var lng = PDF.render(SM.build([it(mA, 1, '100m Fri', 'Ida Test', 'Testklubben', { improve: LONG })], { swimmerKey: sk }), Stub);
check('en blok længere end en side brydes mellem linjer (flere sider, alt indhold med)', lng.getNumberOfPages() >= 2 && all(lng).filter(function (x) { return /lang tekst/.test(x.s); }).length > 20 && all(lng).every(function (x) { return x.y <= 297; }));

/* ---- trænerens note ---- */
var nd = PDF.render(SM.build([Object.assign(it(mA, 1, '100m Fri', 'Ida Test', 'Testklubben', { improve: 'x' }), { note: 'Lige kommet over en skulderskade' })], { swimmerKey: sk }), Stub);
var ndAll = all(nd);
var iName = ndAll.filter(function (x) { return x.s === 'Ida Test'; })[0], iNote = ndAll.filter(function (x) { return x.s === 'Note for stævnet'; })[0], iBody = ndAll.filter(function (x) { return /skulderskade/.test(x.s); })[0], iRace = ndAll.filter(function (x) { return /^Løb 1/.test(x.s); })[0];
check('pdf: noten står under svømmerens navn og før første løb', iName && iNote && iBody && iRace && iNote.y > iName.y && iBody.y > iNote.y && iRace.y > iBody.y);
check('pdf: uden note ingen note-linje', all(PDF.render(SM.build([it(mA, 1, '100m Fri', 'Ida Test', 'Testklubben', { improve: 'x' })], { swimmerKey: sk }), Stub)).every(function (x) { return x.s !== 'Note for stævnet'; }));

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
