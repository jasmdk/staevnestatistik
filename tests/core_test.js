/* Test af de delte klientmoduler i ss-shared/js (util, storage, core):  node tests/core_test.js
 * Scripts køres i en vm-kontekst med falsk window/localStorage/navigator/document/fetch. Ingen netværk, ingen rigtige data. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');

var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

function fakeLocalStorage() {
  var m = {};
  return {
    m: m,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    removeItem: function (k) { delete m[k]; },
    key: function (i) { return Object.keys(m)[i] || null; },
    get length() { return Object.keys(m).length; }
  };
}

/* ét miljø = ét window; fetchImpl(method, url, body) -> { status, json } */
function env(fetchImpl) {
  var ls = fakeLocalStorage(), calls = [];
  var sb = {
    navigator: { onLine: true }, document: { hidden: false, addEventListener: function () {} },
    setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: function () { return 0; }, console: console
  };
  sb.window = sb; sb.localStorage = ls;
  sb.fetch = function (url, opt) {
    var body = opt && opt.body ? JSON.parse(opt.body) : undefined;
    calls.push({ method: opt.method, url: String(url), body: body, headers: opt.headers });
    var r = fetchImpl(opt.method, String(url), body) || { status: 200, json: {} };
    return Promise.resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(r.json); } });
  };
  vm.createContext(sb);
  ['i18n', 'lang-shared', 'util', 'storage', 'core'].forEach(function (n) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ss-shared', 'js', n + '.js'), 'utf8'), sb, { filename: n + '.js' });
  });
  return { win: sb, ls: ls, calls: calls };
}
function mk(e, extra) {
  var o = { app: 'stats', storage: e.win.SSStorage.local(e.ls), keyPrefix: 'ss2', apiBase: 'api/' };
  Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
  return e.win.SSCore.create(o);
}
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

(async function () {
  /* ---- storage.local: nøgleformat ss2.<bruger>.<navn> ---- */
  var e = env(function () { return { status: 200, json: {} }; });
  var core = mk(e);
  core.setUser({ id: 7, name: 'Test Bruger' }, false);
  var m = { id: 'mA', name: 'Testcup', sessions: [{ id: 's1', name: 'Lørdag', events: [{ id: 'e1', entries: [{ heat: 1, lane: 3, name: 'Testsvømmer A', birthYear: 2012, club: 'Testklub', entryTime: '' }] }] }] };
  core.S.meets.mA = m;
  core.saveMeetsLocal();
  core.S.records.mA = { r1: { id: 'r1', meetId: 'mA', updatedAt: 5 } };
  core.saveRecsLocal('mA');
  core.S.queue.push('m:mA'); core.saveQueueLocal();
  var keys = Object.keys(e.ls.m).sort();
  check('local: nøgler ss2.<id>.meets/rec.<mid>/queue + ss2.lastUser', JSON.stringify(keys) === JSON.stringify(['ss2.7.meets', 'ss2.7.queue', 'ss2.7.rec.mA', 'ss2.lastUser']));
  check('local: lastUser gemmer brugeren', JSON.parse(e.ls.m['ss2.lastUser']).id === 7);
  check('local: deltagere gemmes kompakt (array)', Array.isArray(JSON.parse(e.ls.m['ss2.7.meets']).mA.sessions[0].events[0].entries[0]));
  var st = e.win.SSStorage.local(e.ls);
  check('local: keys(prefix) og del', st.keys('ss2.7.').length === 3 && (st.del('ss2.7.queue'), st.get('ss2.7.queue') === null));
  st.set('ss2.7.queue', '["m:mA"]');

  /* ---- genindlæsning fra lager (offline-data overlever) ---- */
  var core2 = mk(e);
  core2.setUser({ id: 7 }, true);
  core2.resetState(); core2.loadStored();
  check('loadStored: stævne, deltager og kø genskabt', core2.S.meets.mA.sessions[0].events[0].entries[0].name === 'Testsvømmer A' &&
    core2.S.records.mA.r1.updatedAt === 5 && core2.S.queue.length === 1 && core2.S.queue[0] === 'm:mA');
  check('resetState bevarer S-identitet', (function () { var s = core2.S; core2.resetState(); return s === core2.S && s.queue.length === 0; })());

  /* ---- mergeRecords ---- */
  var e2 = env(function () { return { status: 200, json: {} }; });
  e2.win.navigator.onLine = false;   /* ingen flush under merge-testen */
  var c = mk(e2); c.setUser({ id: 1 }, true);
  c.S.records.m1 = { a: { id: 'a', meetId: 'm1', updatedAt: 10, v: 'lokal' }, b: { id: 'b', meetId: 'm1', updatedAt: 50, v: 'lokal-ny' }, gone: { id: 'gone', meetId: 'm1', updatedAt: 1 } };
  var ch = c.mergeRecords('m1', [{ id: 'a', updatedAt: 20, v: 'server' }, { id: 'b', updatedAt: 30, v: 'server-gl' }, { data: { id: 'c', updatedAt: 5, v: 'ny' } }], true, 0);
  check('merge: nyere server-version vinder', c.S.records.m1.a.v === 'server' && ch === true);
  check('merge: nyere lokal version beholdes og sættes i kø', c.S.records.m1.b.v === 'lokal-ny' && c.S.queue.indexOf('r:m1:b') !== -1);
  check('merge: {data:{...}}-indpakning pakkes ud, meetId udfyldes', c.S.records.m1.c && c.S.records.m1.c.meetId === 'm1');
  check('merge: fuld hentning fjerner lokal post som serveren ikke har (ikke i kø)', !c.S.records.m1.gone);

  /* ---- kø: rækkefølge og persistens ---- */
  var e3 = env(function (method, url) {
    if (method === 'GET' && /\/full$/.test(url)) return { status: 200, json: {} };   /* loadFull efter upload: ugyldigt svar ignoreres */
    return { status: 200, json: {} };
  });
  var c3 = mk(e3); c3.setUser({ id: 9 }, true); c3.resetState();
  var meet = { id: 'm9', name: 'Cup', sessions: [{ id: 's9', name: 'A', events: [] }], access: [] };
  c3.S.meets.m9 = meet; c3.S.records.m9 = {};
  c3.touchMeet(meet);
  c3.saveRecord({ id: 'r1', meetId: 'm9', type: 'DSQ' });
  c3.saveRecord({ id: 'r2', meetId: 'm9', type: 'DSQ' });
  check('kø: indeholder nøgler i rækkefølge og er gemt', JSON.stringify(c3.S.queue) === JSON.stringify(['m:m9', 'r:m9:r1', 'r:m9:r2']) &&
    JSON.parse(e3.ls.m['ss2.9.queue']).length === 3);
  await tick(100);
  var puts = e3.calls.filter(function (x) { return x.method === 'PUT'; }).map(function (x) { return x.url; });
  check('flush: afsnit før metadata, derefter registreringer i kø-rækkefølge',
    JSON.stringify(puts) === JSON.stringify(['api/meets/m9/sessions/s9', 'api/meets/m9', 'api/meets/m9/records/r1', 'api/meets/m9/records/r2']));
  check('flush: kø tom og persisteret som []', c3.S.queue.length === 0 && e3.ls.m['ss2.9.queue'] === '[]');
  check('flush: registrering sendes som {data: ...}', e3.calls.filter(function (x) { return x.url === 'api/meets/m9/records/r1'; })[0].body.data.id === 'r1');

  /* ---- offline: kø bevares, sendes når nettet er tilbage ---- */
  var e4 = env(function () { return { status: 200, json: {} }; });
  e4.win.navigator.onLine = false;
  var c4 = mk(e4); c4.setUser({ id: 4 }, true); c4.resetState();
  c4.S.meets.m4 = { id: 'm4', name: 'X', sessions: [], access: [] }; c4.S.records.m4 = {};
  c4.saveRecord({ id: 'r1', meetId: 'm4', type: 'DSQ' });
  await tick(30);
  check('offline: intet sendt, kø bevaret i lager', e4.calls.length === 0 && JSON.parse(e4.ls.m['ss2.4.queue']).length === 1);
  e4.win.navigator.onLine = true;
  await c4.flush();
  check('online igen: køen tømmes', c4.S.queue.length === 0 && e4.calls.some(function (x) { return x.url === 'api/meets/m4/records/r1'; }));

  /* ---- 409 el_taken -> onConflict-hook, 401 -> onAuthLost én gang ---- */
  var seen = [];
  var e5 = env(function (method, url) { if (/records\/rx$/.test(url)) return { status: 409, json: { error: 'el_taken', data: { type: 'BACKUP' } } }; });
  var c5 = mk(e5, { onConflict: function (k, err) { seen.push(k + '|' + err.error); return true; }, onToast: function () { seen.push('toast'); } });
  c5.setUser({ id: 5 }, true); c5.resetState();
  c5.S.records.m5 = {};
  c5.saveRecord({ id: 'rx', meetId: 'm5', type: 'BACKUP' });
  await tick(50);
  check('409: onConflict kaldt, ingen sync-fejl, post fjernet fra kø', seen.join() === 'r:m5:rx|el_taken' && c5.F.syncErr === false && c5.S.queue.length === 0);

  var lost = 0;
  var e6 = env(function (method, url) { return { status: 401, json: { message: 'x' } }; });
  var c6 = mk(e6, { onAuthLost: function () { lost++; } });
  c6.setUser({ id: 6 }, true); c6.resetState(); c6.S.records.m6 = {};
  var errs = [];
  try { await c6.api('GET', 'meets'); } catch (x) { errs.push(x.status); }
  try { await c6.api('GET', 'meets'); } catch (x) { errs.push(x.status); }
  try { await c6.api('GET', 'me'); } catch (x) { errs.push(x.status); }
  check('401: onAuthLost kaldt præcis én gang (me/auth/* udløser ikke)', lost === 1 && errs.join() === '401,401,401' && c6.F.authLost === true);

  /* ---- util ---- */
  var U = e.win.SSUtil;
  check('util: fmtRange / fmtIso / p2', U.fmtRange('2026-03-07', '2026-03-08') === '7.–8. mar. 2026' && U.fmtIso('2026-12-01') === '1. dec. 2026' && U.p2(3) === '03');
  check('util: errMsg / uid', U.errMsg({ net: true }).indexOf('Ingen forbindelse') === 0 && U.errMsg(null) === 'Ukendt fejl' && /^x/.test(U.uid()));

  /* ---- storage.idb mod fake IndexedDB ---- */
  var fake = (function () {
    var data = { seed: 'A' }, order = [];
    function req(fn) { var r = {}; setTimeout(function () { r.result = fn(); r.onsuccess && r.onsuccess(); }, 0); return r; }
    return {
      data: data,
      open: function () {
        var db = { createObjectStore: function () {}, transaction: function () {
          var tx = {};
          tx.objectStore = function () {
            return {
              put: function (v, k) { data[k] = v; order.push('put:' + k); setTimeout(function () { tx.oncomplete && tx.oncomplete(); }, 0); },
              delete: function (k) { delete data[k]; order.push('del:' + k); setTimeout(function () { tx.oncomplete && tx.oncomplete(); }, 0); },
              openCursor: function () {
                var keys = Object.keys(data), i = -1, r = {};
                function step() { i++; r.result = i < keys.length ? { key: keys[i], value: data[keys[i]], continue: function () { setTimeout(function () { step(); r.onsuccess && r.onsuccess(); }, 0); } } : null; }
                step(); setTimeout(function () { r.onsuccess && r.onsuccess(); }, 0); return r;
              }
            };
          };
          return tx;
        } };
        var r = {}; setTimeout(function () { r.result = db; r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }, 0); return r;
      }
    };
  })();
  var idb = e.win.SSStorage.idb('t', fake);
  await idb.ready();
  idb.set('p.a', '1'); idb.set('q.b', '2'); idb.del('q.b');
  await idb.flushed();
  check('idb: forhåndsindlæst + synkron get/keys, write-behind til IDB',
    idb.get('seed') === 'A' && idb.get('p.a') === '1' && idb.get('q.b') === null && idb.keys('p.').join() === 'p.a' && fake.data['p.a'] === '1' && !('q.b' in fake.data));

  /* ---- sprog: dansk som standard, engelsk efter setLang, X-SS-Lang, saveLang ---- */
  var le = env(function (m, u, b) { return { status: 200, json: { user: { id: 3, name: 'N', lang: b && b.lang ? b.lang : null } } }; });
  var U = le.win.SSUtil, I = le.win.SSI18n, dt = new Date(2026, 9, 12, 14, 5).getTime();
  check('sprog: dansk fmtDate/fmtDateTime', U.fmtDate(dt) === '12. okt. 2026' && U.fmtDateTime(dt) === '12. okt. 2026 kl. 14:05' && U.fmtRel(null) === 'Aldrig' && U.MON[4] === 'maj');
  check('sprog: dansk fmtRel', U.fmtRel(Date.now() - 5 * 60000) === '5 min. siden' && U.fmtRel(Date.now() - 5000) === 'lige nu' && U.fmtRange('2026-10-10', '2026-10-12') === '10.–12. okt. 2026');
  var lcore = mk(le);
  await lcore.api('GET', 'me');
  check('sprog: api sender X-SS-Lang da', le.calls[0].headers['X-SS-Lang'] === 'da');
  I.setLang('en');
  check('sprog: engelsk fmtDate/fmtDateTime', U.fmtDate(dt) === '12 Oct 2026' && U.fmtDateTime(dt) === '12 Oct 2026 at 14:05' && U.MON[4] === 'May' && U.fmtWeekday(dt) === 'Mon');
  check('sprog: engelsk fmtRel', U.fmtRel(null) === 'Never' && U.fmtRel(Date.now() - 5 * 60000) === '5 min ago' && U.fmtRel(Date.now() - 5000) === 'just now' && U.errMsg(null) === 'Unknown error' && U.fmtRange('2026-10-10', '2026-10-12') === '10–12 Oct 2026');
  await lcore.api('GET', 'me');
  check('sprog: api sender X-SS-Lang en', le.calls[le.calls.length - 1].headers['X-SS-Lang'] === 'en');
  lcore.setUser({ id: 3, name: 'N' }, true);
  var r1 = await lcore.saveLang('da');
  var lc = le.calls[le.calls.length - 1];
  check('sprog: saveLang sætter sprog og PUT me med kun lang', r1.saved === true && I.getLang() === 'da' && lc.method === 'PUT' && lc.url === 'api/me' && JSON.stringify(lc.body) === '{"lang":"da"}' && lcore.user.lang === 'da');
  await lcore.saveProfile('Nyt', 'Klub');
  check('sprog: saveProfile sender lang', le.calls[le.calls.length - 1].body.lang === 'da');
  var le2 = env(function (m, u, b) { return m === 'GET' ? { status: 200, json: { user: { id: 4, lang: 'en' } } } : { status: 200, json: { user: { id: 4, lang: null } } }; });
  var c2 = mk(le2);
  await c2.me();
  check('sprog: /me med lang=en sætter sproget', le2.win.SSI18n.getLang() === 'en');
  var le3 = env(function () { return { status: 200, json: { user: { id: 5, lang: null } } }; });
  le3.win.SSI18n.setLang('en'); await mk(le3).me();
  check('sprog: lang=null bevarer valgt sprog', le3.win.SSI18n.getLang() === 'en');
  var le4 = env(function () { throw new Error('x'); });
  var c4 = mk(le4); c4.setUser({ id: 9 }, true);
  var r4 = await c4.saveLang('en');
  check('sprog: saveLang sluger netværksfejl', r4.saved === false && le4.win.SSI18n.getLang() === 'en');

  var pk = { id: 's1', name: 'X', events: [{ id: 'e1', number: 1, round: 'final', roundLabel: 'Finale', entries: [{ heat: 1, lane: 3, name: 'Ida Test', birthYear: 2010, club: 'Klub A', entryTime: '' }] },
    { id: 'e2', number: 2, entries: [] }] };
  var pk2 = core.unpackSessionDoc(JSON.parse(JSON.stringify(core.packSessionDoc(pk))));
  check('runde bevares gennem pakning af afsnit (og ældre løb uden runde klarer sig)', pk2.events[0].round === 'final' && pk2.events[0].roundLabel === 'Finale' && pk2.events[1].round === undefined && pk2.events[0].entries[0].club === 'Klub A');
  var pm = core.unpackMeet(JSON.parse(JSON.stringify(core.packMeet({ id: 'm', sessions: [pk] }))));
  check('runde bevares i lokal lagring af stævner', pm.sessions[0].events[0].round === 'final' && pm.sessions[0].events[1].round === undefined);

  console.log(fails ? fails + ' FEJL' : 'Alle tests bestået');
  process.exit(fails ? 1 : 0);
})().catch(function (err) { console.log('FAIL  uventet fejl: ' + (err && err.stack || err)); process.exit(1); });
