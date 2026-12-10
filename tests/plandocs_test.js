/* Test af staevneplan/js/docs.js (SPDocs) og focus.js (SPFocus):  node tests/plandocs_test.js
 * LWW-flet (som serverens ud_merge), dokument-id'er, offline-kø og synkronisering mod en falsk server. Opfundne navne. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');

var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
function b64u(s) { return Buffer.from(s, 'utf8').toString('base64').split('=').join('').split('+').join('-').split('/').join('_'); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

var sb = { console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
sb.window = sb;
vm.createContext(sb);
function load(rel) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel }); }
['ss-shared/js/util.js', 'ss-shared/js/storage.js', 'ss-shared/js/startlist.js', 'staevneplan/js/docs.js', 'staevneplan/js/focus.js'].forEach(load);
var SPDocs = sb.SPDocs, SPFocus = sb.SPFocus, SSStorage = sb.SSStorage;

/* falsk server med samme flet-regler som ud_merge: mid -> id -> {fields}, global seq */
function fakeServer() {
  var srv = { docs: {}, seq: 0, calls: [], down: false, fail: null };
  srv.api = function (method, url, body) {
    srv.calls.push(method + ' ' + url);
    if (srv.down) return Promise.reject({ net: true, message: 'Ingen forbindelse' });
    var m = /^meets\/([^/]+)\/mine(?:\/(changes)\?since=(\d+)|\/(.+))?$/.exec(url);
    if (!m) return Promise.reject({ status: 404, message: 'ukendt' });
    var mid = m[1], docs = srv.docs[mid] || (srv.docs[mid] = {});
    if (method === 'PUT') {
      if (srv.fail) return Promise.reject(srv.fail);
      var id = m[4], cur = docs[id] || { id: id, fields: {}, seq: 0 };
      cur.fields = SPDocs.merge(cur.fields, JSON.parse(JSON.stringify(body.fields)));
      cur.seq = ++srv.seq; docs[id] = cur;
      return Promise.resolve({ doc: { id: id, fields: cur.fields, seq: cur.seq }, seq: cur.seq });
    }
    var since = m[2] ? parseInt(m[3], 10) : -1, out = [];
    Object.keys(docs).forEach(function (id) {
      var d = docs[id], del = SPDocs.isDeleted(d.fields);
      if (m[2] ? d.seq > since : !del) out.push({ id: id, fields: d.fields, deleted: del, seq: d.seq });
    });
    var seq = 0; Object.keys(docs).forEach(function (id) { seq = Math.max(seq, docs[id].seq); });
    return Promise.resolve({ docs: out, seq: m[2] ? Math.max(seq, since) : seq });
  };
  return srv;
}
function mk(srv, store, extra) {
  var o = { api: srv.api, storage: store, key: function (n) { return 'sp1.7.' + n; }, online: function () { return !srv.down; }, now: function () { return 1000; } };
  Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
  return SPDocs.create(o);
}
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 15); }); }

(async function () {
  /* ---- merge ---- */
  var a = { x: { v: 1, t: 10 }, y: { v: 'a', t: 20 } };
  var m = SPDocs.merge(a, { x: { v: 2, t: 5 }, y: { v: 'b', t: 20 }, z: { v: true, t: 1 } });
  check('merge: ældre felt taber', m.x.v === 1 && m.x.t === 10);
  check('merge: lighed -> det indkomne vinder', m.y.v === 'b');
  check('merge: nyt felt tilføjes', m.z.v === true);
  check('merge: argumenterne røres ikke', a.y.v === 'a' && !a.z);
  check('merge: nyere felt vinder', SPDocs.merge({ x: { v: 1, t: 1 } }, { x: { v: 9, t: 2 } }).x.v === 9);
  check('merge: null-værdi kan slette et felts værdi (nyere)', SPDocs.merge({ x: { v: 1, t: 1 } }, { x: { v: null, t: 2 } }).x.v === null);
  check('values: null og _deleted udelades', eq(SPDocs.values({ a: { v: 1, t: 1 }, b: { v: null, t: 1 } }), { a: 1 }) && eq(SPDocs.values({ a: { v: 1, t: 1 }, _deleted: { v: true, t: 2 } }), {}));

  /* ---- id'er ---- */
  var id1 = SPDocs.docId('fc', 'klub a');
  check('id: kind:base64url(utf8)', id1 === 'fc:' + b64u('klub a'));
  var ud = SPDocs.docId('fs', 'søren ærø|åbenrå svømmeklub');
  check('id: æøå -> gyldigt id, samme som node base64url', /^[A-Za-z0-9:_\-.]{1,120}$/.test(ud) && ud === 'fs:' + b64u('søren ærø|åbenrå svømmeklub'));
  check('id: stabilt', SPDocs.docId('fs', 'x|y') === SPDocs.docId('fs', 'x|y') && SPDocs.docId('fs', 'x|y') !== SPDocs.docId('fs', 'x|z'));
  var long1 = 'a'.repeat(200) + '1', long2 = 'a'.repeat(200) + '2';
  var l1 = SPDocs.docId('fs', long1), l2 = SPDocs.docId('fs', long2);
  check('id: lang nøgle hashes til ≤120 tegn, gyldigt og stabilt', l1.length <= 120 && SPDocs.validId(l1) && l1 === SPDocs.docId('fs', long1) && l1 !== l2 && /^fs:\./.test(l1));
  var edge = SPDocs.docId('fs', 'a'.repeat(87)), edge2 = SPDocs.docId('fs', 'a'.repeat(88));
  check('id: grænsen ved 120 tegn', edge.length <= 120 && edge2.length <= 120 && SPDocs.validId(edge) && SPDocs.validId(edge2));
  check('id: fnv1a kendt værdi (a -> e40c292c)', SPDocs.fnv1a(SPDocs.utf8Bytes('a')) === 'e40c292c');
  check('id: utf8 af 4-byte tegn (emoji)', eq(SPDocs.utf8Bytes('\u{1F3CA}'), [0xF0, 0x9F, 0x8F, 0x8A]));
  check('validId: afviser mellemrum og tomme', !SPDocs.validId('fc:a b') && !SPDocs.validId('') && SPDocs.validId('prefs'));

  /* ---- lokal skrivning + offline-kø ---- */
  var srv = fakeServer(), store = SSStorage.memory();
  var changes = 0, d = mk(srv, store, { onChange: function () { changes++; } });
  d.load();
  srv.down = true;
  d.set('m1', 'prefs', 'offsetMin', 3);
  d.set('m1', 'prefs', 'sharePlans', true);
  d.set('m1', id1, 'on', true);
  await tick();
  check('set: lokal værdi med det samme (offline)', d.val('m1', 'prefs', 'offsetMin') === 3 && d.get('m1', id1).on === true && changes === 3);
  check('offline: 2 dokumenter i køen, intet sendt', d.pending() === 2 && srv.calls.length === 0);
  check('kø er gemt i lageret', JSON.parse(store.get('sp1.7.udq')).m1.prefs.offsetMin.v === 3);
  /* genstart: ny instans læser kø og dokumenter fra lageret */
  var d2 = mk(srv, store); d2.load();
  check('genindlæsning: kø og dokumenter bevaret', d2.pending() === 2 && d2.val('m1', 'prefs', 'offsetMin') === 3 && d2.list('m1', 'fc').length === 1);
  srv.down = false;
  await d2.flush();
  check('online: kø sendt og tom', d2.pending() === 0 && srv.calls.filter(function (c) { return c.indexOf('PUT') === 0; }).length === 2);
  check('server har det flettede dokument', srv.docs.m1.prefs.fields.offsetMin.v === 3 && srv.docs.m1[id1].fields.on.v === true);
  check('kø i lageret er tom efter flush', eq(JSON.parse(store.get('sp1.7.udq')), {}));

  /* ---- netfejl midt i flush: intet mistes ---- */
  var srvB = fakeServer(), dB = mk(srvB, SSStorage.memory()); dB.load();
  srvB.fail = { status: 503, message: 'nede' };
  dB.set('m1', 'prefs', 'offsetMin', 1);
  await tick();
  check('5xx: elementet bliver i køen', dB.pending() === 1);
  srvB.fail = null; await dB.flush();
  check('5xx: sendes ved næste forsøg', dB.pending() === 0 && srvB.docs.m1.prefs.fields.offsetMin.v === 1);
  srvB.fail = { status: 403, message: 'ingen adgang' };
  var errs = []; var dC = mk(srvB, SSStorage.memory(), { onError: function (t) { errs.push(t); } }); dC.load();
  dC.set('m1', 'prefs', 'offsetMin', 2); await tick();
  check('403: droppes fra køen og meldes (ingen evig løkke)', dC.pending() === 0 && errs.length === 1 && dC.F.err === true);
  srvB.fail = null;

  /* ---- ændring under flush: nyere værdi bliver i køen ---- */
  var srvD = fakeServer(), tt = 100, dD = mk(srvD, SSStorage.memory(), { now: function () { return ++tt; } }); dD.load();
  var origApi = srvD.api, once = true;
  var dE = SPDocs.create({ api: function (m2, u, b) { if (once && m2 === 'PUT') { once = false; dE.set('m1', 'prefs', 'offsetMin', 9); } return origApi(m2, u, b); },
    storage: SSStorage.memory(), key: function (n) { return n; }, online: function () { return true; }, now: function () { return ++tt; } });
  dE.load();
  dE.set('m1', 'prefs', 'offsetMin', 5);
  await tick(40);
  check('sat under flush: slutværdien når serveren, køen er tom', srvD.docs.m1.prefs.fields.offsetMin.v === 9 && dE.pending() === 0 && dE.val('m1', 'prefs', 'offsetMin') === 9);

  /* ---- ur stillet tilbage: egen nyere værdi overskrives ikke ---- */
  var dF = mk(fakeServer(), SSStorage.memory(), { now: function () { return 50; } }); dF.load();
  dF.set('m1', 'prefs', 'offsetMin', 1); dF.set('m1', 'prefs', 'offsetMin', 2);
  check('samme ms to gange: sidste skrivning vinder lokalt (t øges)', dF.val('m1', 'prefs', 'offsetMin') === 2 && dF.fields('m1', 'prefs').offsetMin.t === 51);

  /* ---- pull: fuld hentning, derefter changes?since ---- */
  var srvP = fakeServer(), tp = 10;
  var devA = mk(srvP, SSStorage.memory(), { now: function () { return ++tp; } }), devB = mk(srvP, SSStorage.memory(), { now: function () { return ++tp; } });
  devA.load(); devB.load();
  devA.set('m1', 'prefs', 'sessionId', 's1'); devA.set('m1', id1, 'color', 'pink');
  await tick();
  var chg = await devB.pull('m1');
  check('pull (første gang): henter alle dokumenter', chg === true && devB.val('m1', 'prefs', 'sessionId') === 's1' && devB.get('m1', id1).color === 'pink' && devB.seq('m1') > 0);
  var before = srvP.calls.length;
  chg = await devB.pull('m1');
  check('pull igen: changes?since og ingen ændring', chg === false && /changes\?since=\d+$/.test(srvP.calls[before]));
  devA.set('m1', id1, 'color', 'green'); await tick();
  chg = await devB.pull('m1');
  check('pull: ny ændring fra anden enhed', chg === true && devB.get('m1', id1).color === 'green');
  /* LWW mellem to enheder (A skriver senere, B skriver først men sendes sidst) */
  srvP.down = true;
  devB.set('m1', 'prefs', 'sessionId', 's-gammel');     /* t lavere end næste */
  devA.set('m1', 'prefs', 'sessionId', 's-ny');
  srvP.down = false;
  await devA.flush(); await devB.flush();                /* A først (nyest), B bagefter */
  await devA.pull('m1'); await devB.pull('m1');
  check('LWW: nyeste t vinder uanset sendeordre, begge enheder enige', devA.val('m1', 'prefs', 'sessionId') === 's-ny' && devB.val('m1', 'prefs', 'sessionId') === 's-ny');
  /* sletning og genoprettelse */
  devA.remove('m1', id1); await tick();
  await devB.pull('m1');
  check('remove: gravsten hentes, dokumentet skjules', devB.has('m1', id1) === false && devB.list('m1', 'fc').length === 0 && eq(devB.get('m1', id1), {}));
  devB.set('m1', id1, 'on', true); await tick();
  check('skriv i slettet dokument genopretter det', devB.has('m1', id1) === true && devB.get('m1', id1).on === true);
  await devA.pull('m1');
  check('genoprettelsen når den anden enhed', devA.has('m1', id1) === true);
  /* fuld hentning fjerner lokale dokumenter der ikke findes på serveren og ikke venter */
  var devC = mk(srvP, SSStorage.memory()); devC.load();
  devC.set('m9', 'prefs', 'offsetMin', 4);                /* afsendt */
  await tick();
  srvP.docs.m9 = {};                                      /* serveren har mistet det (fx stævnet gendannet) */
  var devC2 = mk(srvP, SSStorage.memory()); devC2.load();
  await devC.pull('m9');
  check('fuld pull: ikke-ventende lokale dokumenter der mangler på serveren fjernes', devC.has('m9', 'prefs') === false);

  /* ---- drop / liste ---- */
  devB.drop('m1');
  check('drop: stævnets dokumenter og kø væk', devB.list('m1', 'fc').length === 0 && devB.pending() === 0 && devB.mids().indexOf('m1') === -1);
  try { devB.set('m1', 'ikke gyldigt', 'a', 1); check('ugyldigt id afvises', false); } catch (e) { check('ugyldigt id afvises', true); }

  /* ---- SPFocus ---- */
  var srvF = fakeServer(), dG = mk(srvF, SSStorage.memory(), { now: (function () { var t = 1; return function () { return ++t; }; })() }); dG.load();
  var F = SPFocus.create({ docs: dG, meetId: function () { return 'm1'; } });
  var anna = { name: 'Anna Test', club: 'Klub A', birthYear: 2012 }, bo = { name: 'Bo Prøve', club: 'Klub A', birthYear: 2011 }, cy = { name: 'Cy Demo', club: 'Klub B', birthYear: 2010 };
  check('focus: ingen valgt som udgangspunkt, standardfarve gul', F.focusOf(anna).on === false && F.focusOf(anna).color === 'yellow' && F.hl(anna) === '');
  F.setClub('Klub A', true, [anna, bo]);
  check('focus: klub til -> alle i klubben, ikke andre klubber', F.focusOf(anna).on && F.focusOf(bo).on && !F.focusOf(cy).on && F.hl(anna) === 'hl hl-yellow');
  F.setClubColor('Klub A', 'blue');
  check('focus: klubfarve gælder svømmere', F.focusOf(bo).color === 'blue' && F.hl(bo) === 'hl hl-blue');
  F.setSwimmerColor(bo, 'pink');
  check('focus: svømmerfarve slår klubfarve', F.focusOf(bo).color === 'pink' && F.focusOf(anna).color === 'blue' && F.focusOf(bo).own === true);
  F.setSwimmer(bo, false);
  check('focus: fravalgt svømmer i valgt klub (off)', F.focusOf(bo).on === false && F.focusOf(anna).on === true && dG.get('m1', F.swimDocId(bo)).off === true);
  F.setSwimmer(cy, true);
  check('focus: enkelt svømmer valgt i klub der ikke er valgt', F.focusOf(cy).on === true && F.hl(cy).indexOf('hl-yellow') !== -1);
  F.setSwimmer(bo, true);
  check('focus: valg der svarer til klubbens fjerner markeringen', F.focusOf(bo).on === true && dG.get('m1', F.swimDocId(bo)).off === undefined);
  F.setSwimmer(anna, false); F.setClub('Klub A', false, [anna, bo]); F.setClub('Klub A', true, [anna, bo]);
  check('focus: klub til/fra nulstiller individuelle fravalg', F.focusOf(anna).on === true);
  check('focus: swimmerKey-identitet (store/små bogstaver og mellemrum)', F.focusOf({ name: '  ANNA  test', club: 'klub a' }).on === true);
  check('focus: ugyldig farve ignoreres', (F.setClubColor('Klub A', 'rød'), F.focusOf(anna).color === 'yellow'));
  await tick();
  check('focus: alle dokumenter nåede serveren med gyldige id\'er', dG.pending() === 0 && Object.keys(srvF.docs.m1).every(SPDocs.validId));

  console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestået');
  process.exit(fails ? 1 : 0);
})();
