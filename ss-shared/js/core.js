/* SSCore: API-klient, login/profil, lokal lagring pr. bruger og synkronisering af stævner/afsnit/registreringer.
   Ingen DOM og ingen visning: alt UI ligger i hooks, som appen leverer.

   var core = SSCore.create({ app:'stats', storage: SSStorage.local(), keyPrefix:'ss2', apiBase:'api/', ...hooks });
   Hooks (alle valgfrie):
     onStatus()                 sync-status ændret (kø, offline, fejl) -> opdatér chip
     onToast(text)              kort besked til brugeren
     onAuthLost()               serveren svarede 401 (kaldes højst én gang indtil login igen)
     onRemoteChange()           data fra serveren er lagt i S for det åbne stævne -> gentegn
     onMeetLoaded(id)           et stævne er hentet efter upload -> gentegn hvis det er åbent
     onMeetsRefreshed(before)   stævneliste hentet og ændret (before = åbent stævne-id før hentning)
     onPulled()                 startSync hentede ændringer
     onMeetDeleted(id)          det åbne stævne er slettet af en anden (lokalt allerede fjernet)
     onConflict(key, e)         skriv af kø-element afvist med 409; returnér true hvis håndteret (ellers sync-fejl)
     isReady()                  må der synkroniseres nu? (fx skærm = 'app')
     activeMeetId()             id på det åbne stævne (til pollChanges) */
(function () {
'use strict';
var U = window.SSUtil;
function t(k, v) { return U.t(k, v); }
function curLang() { return U.lang(); }

function create(opts) {
  opts = opts || {};
  var storage = opts.storage, PREFIX = opts.keyPrefix || 'ss2', BASE = opts.apiBase || 'api/';
  function noop() {}
  var H = {
    onStatus: opts.onStatus || noop, onToast: opts.onToast || noop, onAuthLost: opts.onAuthLost || noop,
    onRemoteChange: opts.onRemoteChange || noop, onMeetLoaded: opts.onMeetLoaded || noop,
    onMeetsRefreshed: opts.onMeetsRefreshed || noop, onPulled: opts.onPulled || noop, onMeetDeleted: opts.onMeetDeleted || noop,
    onConflict: opts.onConflict || function () { return false; },
    isReady: opts.isReady || function () { return true; }, activeMeetId: opts.activeMeetId || function () { return null; }
  };
  var now = U.now, clone = U.clone, withTimeout = U.withTimeout, errMsg = U.errMsg;
  var LAST_USER = PREFIX + '.lastUser';

  var core = { app: opts.app || '', user: null };
  var S = core.S = { meets: {}, records: {}, queue: [] };
  var F = core.F = { flushing: false, syncErr: false, authLost: false, netDown: false };
  var retryTimer = null, pullRetry = null, uploadGen = 0, polling = false, refreshing = false, staleMeets = {};
  var seqs = core.seqs = {}, lastSent = {};

  function clearObj(o) { Object.keys(o).forEach(function (k) { delete o[k]; }); }
  function status() { H.onStatus(); }

  /* ---------- lagring pr. bruger ---------- */
  function K(n) { return PREFIX + '.' + (core.user ? core.user.id : '0') + '.' + n; }
  core.K = K;

  /* stævner gemmes lokalt med deltagere som kompakte arrays */
  function packMeet(m) {
    var o = clone(Object.assign({}, m, { sessions: [] }));
    o.sessions = (m.sessions || []).map(function (s) {
      var so = Object.assign({}, s);
      so.events = (s.events || []).map(function (e) {
        var eo = Object.assign({}, e);
        eo.entries = (e.entries || []).map(function (x) { return [x.heat, x.lane, x.name, x.birthYear, x.club, x.entryTime || '']; });
        return eo;
      });
      return clone(so);
    });
    return o;
  }
  function unpackMeet(d) {
    var m = clone(d);
    (m.sessions || []).forEach(function (s) {
      (s.events || []).forEach(function (e) {
        e.entries = (e.entries || []).map(function (x) {
          return Array.isArray(x) ? { heat: x[0], lane: x[1], name: x[2], birthYear: x[3], club: x[4], entryTime: x[5] || '' } : x;
        });
      });
    });
    if (!m.sessions) m.sessions = [];
    return m;
  }
  function saveMeetsLocal() {
    if (!core.user) return;
    var o = {};
    Object.keys(S.meets).forEach(function (id) { o[id] = packMeet(S.meets[id]); });
    storage.set(K('meets'), JSON.stringify(o));
  }
  function saveRecsLocal(meetId) { if (core.user) storage.set(K('rec.' + meetId), JSON.stringify(S.records[meetId] || {})); }
  function saveQueueLocal() { if (core.user) storage.set(K('queue'), JSON.stringify(S.queue)); }

  /* nulstiller S og sync-hukommelsen på stedet (S beholder identitet) */
  function resetState() {
    S.meets = {}; S.records = {}; S.queue = [];
    clearObj(lastSent); clearObj(seqs);
  }
  /* læser stævner, registreringer og kø fra lager (kalder IKKE resetState) */
  function loadStored() {
    var raw = storage.get(K('meets'));
    if (raw) {
      try { var o = JSON.parse(raw); Object.keys(o).forEach(function (id) { S.meets[id] = unpackMeet(o[id]); }); } catch (e) { /* ignore */ }
    }
    Object.keys(S.meets).forEach(function (id) {
      var r = storage.get(K('rec.' + id));
      S.records[id] = {};
      if (r) { try { S.records[id] = JSON.parse(r) || {}; } catch (e) { /* ignore */ } }
    });
    var q = storage.get(K('queue'));
    if (q) { try { S.queue = JSON.parse(q) || []; } catch (e) { S.queue = []; } }
  }
  function clearUserStorage(uidv) {
    storage.keys(PREFIX + '.' + uidv + '.').forEach(function (k) { storage.del(k); });
  }

  /* ---------- kø ---------- */
  function enqueue(key) {
    var i = S.queue.indexOf(key);
    if (i > 0 || (i === 0 && !F.flushing)) { return; }
    S.queue.push(key);
    saveQueueLocal();
    flush();
    status();
  }
  function touchMeet(m) {
    m.updatedAt = now();
    saveMeetsLocal();
    enqueue('m:' + m.id);
  }
  function saveRecord(rec) {
    rec.updatedAt = now();
    if (!S.records[rec.meetId]) S.records[rec.meetId] = {};
    S.records[rec.meetId][rec.id] = rec;
    saveRecsLocal(rec.meetId);
    enqueue('r:' + rec.meetId + ':' + rec.id);
  }

  /* ---------- API-klient ---------- */
  function authLostNow() {
    if (F.authLost) return;
    F.authLost = true;
    H.onAuthLost();
  }
  async function api(method, path, body) {
    var opt = { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'X-SS-Lang': curLang() } };
    if (method !== 'GET') {
      opt.headers['X-SS'] = '1';
      opt.headers['Content-Type'] = 'application/json';
      if (body !== undefined) opt.body = JSON.stringify(body);
    }
    var res;
    try { res = await withTimeout(fetch(BASE + path, opt), 20000); }
    catch (e) { F.netDown = true; status(); throw { net: true, message: t('ss.err.noconn') }; }
    F.netDown = false;
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.ok) return data || {};
    var err = { status: res.status, error: data && data.error, message: (data && data.message) || t('ss.err.http', { status: res.status }), data: data };
    if (res.status === 401 && path !== 'me' && path.indexOf('auth/') !== 0) authLostNow();
    throw err;
  }
  /* binær hentning (PDF'er): samme base og samme 401-håndtering */
  async function fetchBinary(path, timeoutMs) {
    var res;
    try { res = await withTimeout(fetch(BASE + path, { credentials: 'same-origin', cache: 'no-store', headers: { 'X-SS-Lang': curLang() } }), timeoutMs || 60000); }
    catch (e) { throw { net: true, message: t('ss.err.noconn') }; }
    if (!res.ok) {
      var j = null; try { j = await res.json(); } catch (e) { j = null; }
      if (res.status === 401) authLostNow();
      throw new Error((j && j.message) || t('ss.err.http', { status: res.status }));
    }
    return await res.arrayBuffer();
  }

  /* ---------- pakning af afsnit og metadata (API.md §3) ---------- */
  function packSessionDoc(s) {
    var clubs = [], ci = {};
    var so = Object.assign({}, s);
    so.events = (s.events || []).map(function (e) {
      var eo = Object.assign({}, e);
      eo.entries = (e.entries || []).map(function (x) {
        var c = x.club || '';
        if (!(c in ci)) { ci[c] = clubs.length; clubs.push(c); }
        return [x.heat, x.lane, x.name, x.birthYear, ci[c], x.entryTime || ''];
      });
      return eo;
    });
    so.clubs = clubs;
    delete so.updatedAt;
    return clone(so);
  }
  function unpackSessionDoc(d) {
    var s = clone(d), clubs = s.clubs || [];
    delete s.clubs; delete s.updatedAt;
    (s.events || []).forEach(function (e) {
      e.entries = (e.entries || []).map(function (x) {
        if (!Array.isArray(x)) return x;
        return { heat: x[0], lane: x[1], name: x[2], birthYear: x[3], club: typeof x[4] === 'number' ? (clubs[x[4]] || '') : (x[4] || ''), entryTime: x[5] || '' };
      });
    });
    if (!s.events) s.events = [];
    return s;
  }
  function packMetaDoc(m) {
    var o = Object.assign({}, m);
    ['sessions', '_purge', 'access', 'publicToken', 'ownerId', 'ownerName', 'isOwner', 'archived', 'deleted'].forEach(function (k) { delete o[k]; });
    o.v = 2;
    o.sessionOrder = (m.sessions || []).map(function (s) { return s.id; });
    return clone(o);
  }
  function recOf(x) { return x && x.data && typeof x.data === 'object' && !x.type ? x.data : x; }

  /* Skriver ét kø-element. Kaster ved fejl; kalderen afgør om det prøves igen. */
  async function flushKey(key) {
    var p = key.split(':');
    if (p[0] === 'r') {
      var r = (S.records[p[1]] || {})[p[2]]; if (!r) return;
      await api('PUT', 'meets/' + p[1] + '/records/' + p[2], { data: clone(r) });
      return;
    }
    if (p[0] === 'x') {
      try { await api('DELETE', 'meets/' + p[1]); }
      catch (e) { if (!(e && e.status === 404)) throw e; }
      return;
    }
    if (p[0] !== 'm') return;
    var m = S.meets[p[1]]; if (!m) return;
    var base = 'meets/' + m.id;
    if (m._purge) {
      var pu = m._purge;
      for (var i = 0; i < (pu.sessions || []).length; i++) {
        try { await api('DELETE', base + '/sessions/' + pu.sessions[i]); }
        catch (e) { if (!(e && e.status === 404)) throw e; }
        delete lastSent[m.id + '/' + pu.sessions[i]];
      }
      delete m._purge; saveMeetsLocal();
    }
    /* afsnit først, så en anden enhed aldrig ser metadata der peger på afsnit der ikke findes endnu */
    for (var k = 0; k < m.sessions.length; k++) {
      var s = m.sessions[k], doc = packSessionDoc(s), js = JSON.stringify(doc), lk = m.id + '/' + s.id;
      if (lastSent[lk] === js) continue;
      doc.updatedAt = now();
      await api('PUT', base + '/sessions/' + s.id, { data: doc });
      lastSent[lk] = js;
    }
    var res = await api('PUT', base, { meta: packMetaDoc(m) });
    if (res.stale) staleMeets[m.id] = true;
    var rm = res.meet;
    if (!m.access) loadFull(m.id).then(function () { H.onMeetLoaded(m.id); }, function () { /* ignorer */ });
    if (rm && S.meets[m.id]) {
      ['ownerId', 'ownerName', 'isOwner', 'archived'].forEach(function (f) { if (rm[f] !== undefined) S.meets[m.id][f] = rm[f]; });
    }
  }
  async function flush() {
    if (!core.user || F.authLost || F.flushing) return;
    F.flushing = true;
    F.syncErr = false;
    status();
    try {
      while (S.queue.length) {
        if (!navigator.onLine) break;
        var key = S.queue[0];
        try {
          await flushKey(key);
          uploadGen++;
        } catch (e) {
          if (e && e.status === 401) return;
          if (e && (e.net || e.status >= 500 || e.status === 429)) { clearTimeout(retryTimer); retryTimer = setTimeout(flush, 15000); break; }
          if (e && e.status === 409 && key.indexOf('r:') === 0 && H.onConflict(key, e)) {
            /* håndteret af appen (fx el-tid afvist) */
          } else {
            F.syncErr = true;
            H.onToast(t('ss.sync.error', { msg: errMsg(e) }));
          }
        }
        var qi = S.queue.indexOf(key);
        if (qi !== -1) S.queue.splice(qi, 1);
        saveQueueLocal();
      }
    } finally {
      F.flushing = false;
      status();
    }
    var stale = Object.keys(staleMeets);
    if (stale.length) { staleMeets = {}; refreshMeets(true); }
  }

  function dropLocalMeetData(id) {
    delete S.records[id];
    storage.del(K('rec.' + id));
  }
  function dropLocalMeet(id) {
    delete S.meets[id];
    dropLocalMeetData(id);
    S.queue = S.queue.filter(function (k) { return k !== 'm:' + id && k !== 'x:' + id && k.indexOf('r:' + id + ':') !== 0; });
    saveQueueLocal(); saveMeetsLocal();
    Object.keys(lastSent).forEach(function (k) { if (k.indexOf(id + '/') === 0) delete lastSent[k]; });
    delete seqs[id];
  }
  function mergeRecords(mid, arr, full, gen) {
    var recs = S.records[mid] || (S.records[mid] = {}), changed = false, seen = {};
    (arr || []).forEach(function (x) {
      var r = recOf(x);
      if (!r || !r.id) return;
      seen[r.id] = true;
      r.meetId = r.meetId || mid;
      var loc = recs[r.id], key = 'r:' + mid + ':' + r.id;
      if (!loc || (r.updatedAt || 0) > (loc.updatedAt || 0)) { recs[r.id] = r; changed = true; }
      else if ((loc.updatedAt || 0) > (r.updatedAt || 0) && S.queue.indexOf(key) === -1) enqueue(key);
    });
    if (full && gen === uploadGen) {
      /* En lokal registrering, der mangler hos serveren og ikke venter i køen, er slettet et andet sted:
         fjern den lokalt i stedet for at sende den op igen. */
      Object.keys(recs).forEach(function (rid) {
        if (!seen[rid] && S.queue.indexOf('r:' + mid + ':' + rid) === -1) { delete recs[rid]; changed = true; }
      });
    }
    if (changed) saveRecsLocal(mid);
    return changed;
  }
  function applyFull(id, d, gen) {
    var meta = d.meta || {}, loc = S.meets[id];
    var rU = meta.updatedAt || 0, lU = loc ? (loc.updatedAt || 0) : -1;
    var m = loc;
    if (!loc || rU > lU) {
      m = Object.assign({}, meta);
      delete m.v; delete m.sessionOrder; delete m.deleted;
      m.id = id;
      m.sessions = (d.sessions || []).map(function (sd) {
        var s = unpackSessionDoc(sd);
        lastSent[id + '/' + s.id] = JSON.stringify(packSessionDoc(s));
        return s;
      });
      S.meets[id] = m;
    } else {
      ['ownerId', 'ownerName', 'isOwner', 'archived'].forEach(function (f) { if (meta[f] !== undefined) loc[f] = meta[f]; });
    }
    m.access = d.access || [];
    m.publicToken = d.publicToken || null;
    if (!S.records[id]) S.records[id] = {};
    mergeRecords(id, d.records, true, gen);
    if (d.seq != null) seqs[id] = d.seq;
    saveMeetsLocal();
  }
  async function loadFull(id) {
    var gen = uploadGen;
    var d = await api('GET', 'meets/' + id + '/full');
    if (!d.meta) throw { message: t('ss.err.badresponse') };
    applyFull(id, d, gen);
  }
  async function pullMeets() {
    var gen = uploadGen;
    var r = await api('GET', 'meets');
    var list = r.meets || [], changed = false, remote = {};
    for (var i = 0; i < list.length; i++) {
      var meta = list[i], id = meta.id;
      if (!id) continue;
      remote[id] = true;
      if (S.queue.indexOf('x:' + id) !== -1) continue;
      var loc = S.meets[id], rU = meta.updatedAt || 0, lU = loc ? (loc.updatedAt || 0) : -1;
      if (!loc || rU > lU) {
        try { await loadFull(id); changed = true; } catch (e) { if (e && e.status === 401) throw e; }
      } else {
        ['ownerId', 'ownerName', 'isOwner', 'archived'].forEach(function (f) { if (meta[f] !== undefined) loc[f] = meta[f]; });
        if (loc.archived && loc.publicToken) loc.publicToken = null;
        if (lU > rU && S.queue.indexOf('m:' + id) === -1) enqueue('m:' + id);
      }
    }
    if (gen === uploadGen) {
      Object.keys(S.meets).forEach(function (id) {
        if (!remote[id] && S.queue.indexOf('m:' + id) === -1 && S.queue.indexOf('x:' + id) === -1) { dropLocalMeet(id); changed = true; }
      });
    }
    if (changed) saveMeetsLocal();
    return changed;
  }
  async function refreshMeets(force) {
    if (!core.user || F.authLost || !H.isReady() || refreshing || !navigator.onLine || (document.hidden && !force)) return;
    refreshing = true;
    try {
      var before = H.activeMeetId();
      if (await pullMeets()) H.onMeetsRefreshed(before);
    } catch (e) { /* prøv igen ved næste interval */ }
    refreshing = false;
  }
  /* Hent ændringer mens et stævne er åbent: hvert 10. sek. og når siden får fokus. */
  async function pollChanges() {
    var id = H.activeMeetId();
    if (!core.user || F.authLost || !H.isReady() || !id || !navigator.onLine || document.hidden || polling) return;
    if (!S.meets[id]) return;
    polling = true;
    try {
      if (seqs[id] == null) { await loadFull(id); H.onRemoteChange(); }
      else {
        var r = await api('GET', 'meets/' + id + '/changes?since=' + encodeURIComponent(seqs[id]));
        if (r.deleted) {
          dropLocalMeet(id);
          H.onMeetDeleted(id);
          return;
        }
        var ch = mergeRecords(id, r.records, false);
        if (r.seq != null) seqs[id] = Math.max(seqs[id], r.seq);
        var loc = S.meets[id];
        if (loc && (r.metaUpdatedAt || 0) > (loc.updatedAt || 0)) { await loadFull(id); ch = true; }
        if (ch) H.onRemoteChange();
      }
    } catch (e) { /* ignorer – næste interval */ }
    finally { polling = false; }
  }
  async function startSync() {
    F.authLost = false;
    status();
    await flush();
    try { if (await pullMeets()) H.onPulled(); }
    catch (e) { if (!(e && e.status === 401)) { clearTimeout(pullRetry); pullRetry = setTimeout(startSync, 20000); } }
    pollChanges();
  }
  function installTimers() {
    setInterval(function () { refreshMeets(); }, 60000);
    setInterval(pollChanges, 10000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { refreshMeets(); pollChanges(); flush(); }
    });
  }

  /* ---------- login / profil / log ud (kun serverkald og brugerlager; visning er appens) ---------- */
  /* brugerens gemte sprog (profilen) vinder; er det null/fraværende, beholdes det nuværende (gemt/registreret) sprog */
function needUser(r) {
    if (!r.user) throw { message: t('ss.err.unexpected') };
    if (r.user.lang === 'da' || r.user.lang === 'en') { if (window.SSI18n) window.SSI18n.setLang(r.user.lang); }
    return r.user;
  }
  /* returnerer true hvis brugeren er en anden end før (så appen skal indlæse lageret) */
  function setUser(u, offline) {
    var same = core.user && core.user.id === u.id;
    core.user = u;
    if (!offline) storage.set(LAST_USER, JSON.stringify(u));
    F.authLost = false;
    return !same;
  }
  function persistUser() { storage.set(LAST_USER, JSON.stringify(core.user)); }
  function cachedUser() {
    var c = null;
    try { c = JSON.parse(storage.get(LAST_USER) || 'null'); } catch (x) { c = null; }
    return c && c.id ? c : null;
  }
  /* efter logud på serveren: ryd lager (kun hvis intet venter i køen), glem bruger og tilstand */
  function clearSession(keep) {
    var old = core.user;
    if (old && !S.queue.length && !keep) clearUserStorage(old.id);
    storage.del(LAST_USER);
    core.user = null; resetState();
    F.authLost = false; F.syncErr = false;
  }

  core.api = api; core.fetchBinary = fetchBinary;
  core.status = status;
  core.packMeet = packMeet; core.unpackMeet = unpackMeet;
  core.packSessionDoc = packSessionDoc; core.unpackSessionDoc = unpackSessionDoc; core.packMetaDoc = packMetaDoc;
  core.saveMeetsLocal = saveMeetsLocal; core.saveRecsLocal = saveRecsLocal; core.saveQueueLocal = saveQueueLocal;
  core.resetState = resetState; core.loadStored = loadStored; core.clearUserStorage = clearUserStorage;
  core.enqueue = enqueue; core.touchMeet = touchMeet; core.saveRecord = saveRecord;
  core.flushKey = flushKey; core.flush = flush;
  core.mergeRecords = mergeRecords; core.applyFull = applyFull; core.loadFull = loadFull; core.pullMeets = pullMeets;
  core.dropLocalMeet = dropLocalMeet; core.refreshMeets = refreshMeets; core.pollChanges = pollChanges;
  core.startSync = startSync; core.installTimers = installTimers;
  core.setUser = setUser; core.persistUser = persistUser; core.cachedUser = cachedUser; core.clearSession = clearSession;
  core.me = async function () { return needUser(await api('GET', 'me')); };
  core.loginRequest = function (email) { return api('POST', 'auth/request', { email: email }); };
  core.loginVerify = async function (email, code) { return needUser(await api('POST', 'auth/verify', { email: email, code: code })); };
  core.saveProfile = async function (name, club) {
    var u = needUser(await api('PUT', 'me', { name: name, club: club, lang: curLang() }));
    core.user = u; persistUser();
    return u;
  };
  /* Skifter sprog (gemmes lokalt via SSI18n) og, hvis logget ind, i profilen. Netværksfejl sluges: {saved:false}. */
  core.saveLang = async function (lang) {
    if (window.SSI18n) window.SSI18n.setLang(lang);
    if (!core.user) return { saved: false };
    try {
      var r = await api('PUT', 'me', { lang: lang });
      if (r && r.user) { core.user.lang = r.user.lang || lang; persistUser(); }
      return { saved: true };
    } catch (e) { return { saved: false }; }
  };
  core.logout = function () { return api('POST', 'auth/logout', {}); };
  return core;
}

window.SSCore = { create: create };
})();
