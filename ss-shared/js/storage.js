/* SSStorage: nøgle/værdi-adaptere med samme synkrone API: { get(k), set(k,v), del(k), keys(prefix) }.
   local(): localStorage (værdier er strenge; fejl sluges som i den oprindelige app).
   idb(dbName): IndexedDB; alt forhåndsindlæses i et map ved `await store.ready()`, derefter synkron læsning/skrivning
   med write-behind til IDB. memory(): ren hukommelse (tests). */
(function () {
'use strict';

function local(ls) {
  function L() { return ls || window.localStorage; }
  return {
    get: function (k) { try { return L().getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { L().setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { L().removeItem(k); } catch (e) { /* ignore */ } },
    keys: function (prefix) {
      var out = [];
      try {
        var s = L();
        for (var i = 0; i < s.length; i++) { var k = s.key(i); if (k && (!prefix || k.indexOf(prefix) === 0)) out.push(k); }
      } catch (e) { /* ignore */ }
      return out;
    }
  };
}

function memory() {
  var m = {};
  return {
    get: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    set: function (k, v) { m[k] = v; return true; },
    del: function (k) { delete m[k]; },
    keys: function (prefix) { return Object.keys(m).filter(function (k) { return !prefix || k.indexOf(prefix) === 0; }); }
  };
}

/* idbFactory (valgfri) = indexedDB-lignende objekt, til tests */
function idb(dbName, idbFactory) {
  var STORE = 'kv', map = {}, db = null, readyP = null, chain = Promise.resolve();
  function factory() { return idbFactory || window.indexedDB; }
  function open() {
    return new Promise(function (res, rej) {
      var rq = factory().open(dbName, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function loadAll(d) {
    return new Promise(function (res, rej) {
      var tx = d.transaction(STORE, 'readonly'), os = tx.objectStore(STORE), rq = os.openCursor();
      rq.onsuccess = function () {
        var c = rq.result;
        if (c) { map[c.key] = c.value; c.continue(); } else res();
      };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  /* skrivninger køres efter hinanden; fejl sluges (cachen i hukommelsen er stadig korrekt) */
  function behind(fn) {
    chain = chain.then(function () {
      if (!db) return;
      return new Promise(function (res) {
        try {
          var tx = db.transaction(STORE, 'readwrite');
          fn(tx.objectStore(STORE));
          tx.oncomplete = function () { res(); };
          tx.onerror = tx.onabort = function () { res(); };
        } catch (e) { res(); }
      });
    });
  }
  return {
    ready: function () {
      if (!readyP) readyP = open().then(function (d) { db = d; return loadAll(d); }).then(function () { return true; });
      return readyP;
    },
    flushed: function () { return chain; },   /* afventer afsluttede skrivninger (tests, før logud) */
    get: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    set: function (k, v) { map[k] = v; behind(function (os) { os.put(v, k); }); return true; },
    del: function (k) { delete map[k]; behind(function (os) { os.delete(k); }); },
    keys: function (prefix) { return Object.keys(map).filter(function (k) { return !prefix || k.indexOf(prefix) === 0; }); }
  };
}

window.SSStorage = { local: local, memory: memory, idb: idb };
})();
