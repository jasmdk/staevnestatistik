/* Stævnestatistik – appen (index.html): startliste-parser, lager og synkronisering, visninger og handlinger. Bruger window.SS fra shared.js */
(function () {
'use strict';
var SS = window.SS, esc = SS.esc, DQ_CODES = SS.DQ_CODES, DQ_BY_CODE = SS.DQ_BY_CODE, GROUPS = SS.GROUPS;

/* ---- Swimify start-list text parser (ES2019, pure) ---- */
function parseSwimifyText(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n');
  var res = { meetName: '', venue: '', poolLength: null, dateText: '', laneNumbers: [], events: [] };
  var byNum = {};
  var cur = null, curHeat = 1, inTable = false, maxLane = 0, seenEvent = false, allLanes = {};

  function normGender(w) {
    w = String(w || '').toLowerCase();
    if (w === 'damer' || w === 'piger') return 'Damer';
    if (w === 'herrer' || w === 'drenge') return 'Herrer';
    return 'Mix';
  }

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^=+\s*PAGE\s*=+$/i.test(line)) continue;

    // ---- event / heat header ----
    var hm = line.match(/^L[øo]b\s+(\d+)\s*[,.:]?\s*(.*)$/i);
    if (hm) {
      seenEvent = true;
      var num = parseInt(hm[1], 10);
      var rest = hm[2];
      var dm = rest.match(/^(?:(\d+)\s*[xX]\s*)?(\d+)\s*m\s+(.+?)\s+(Damer|Herrer|Mixed|Mix|Drenge|Piger)\b\s*(.*)$/i);
      var legs = 1, leg = 0, stroke = '', gender = 'Mix', tail = '';
      if (dm) {
        legs = dm[1] ? parseInt(dm[1], 10) : 1;
        leg = parseInt(dm[2], 10);
        stroke = dm[3].trim();
        gender = normGender(dm[4]);
        tail = dm[5] || '';
      } else {
        var dm2 = rest.match(/^(?:(\d+)\s*[xX]\s*)?(\d+)\s*m\s+(.+?)(?:\s+(?:Final|Heat|Afd)\b.*)?$/i);
        if (!dm2) { cur = null; inTable = false; continue; }
        legs = dm2[1] ? parseInt(dm2[1], 10) : 1;
        leg = parseInt(dm2[2], 10);
        stroke = dm2[3].trim();
        tail = rest.slice(rest.indexOf(dm2[3]) + dm2[3].length);
      }
      var hh = tail.match(/(\d+)\s*\(\s*(\d+)\s*\)/);
      var declared = 1;
      curHeat = 1;
      if (hh) { curHeat = parseInt(hh[1], 10); declared = parseInt(hh[2], 10); }
      else {
        var h1 = tail.match(/(?:Final|Heat|Afd\.?)\s+(\d+)/i);
        if (h1) { curHeat = parseInt(h1[1], 10); declared = curHeat; }
      }
      var ev = byNum[num];
      if (!ev) {
        ev = { number: num, distance: leg * legs, legs: legs, stroke: stroke, gender: gender,
               relay: legs > 1, heats: 1, entries: [], lanes: [] };
        byNum[num] = ev;
        res.events.push(ev);
      }
      ev.heats = Math.max(ev.heats, declared, curHeat);
      cur = ev;
      inTable = true;
      continue;
    }

    // ---- header block before the first event ----
    if (!seenEvent) {
      var pm = line.match(/Placering\s*:\s*(.*)$/i);
      if (pm) res.venue = pm[1].trim();
      var dmm = line.match(/St[æa]vne\s*dato\s*:\s*(.*)$/i);
      if (dmm) res.dateText = dmm[1].trim();
      if (!res.poolLength) {
        var pl = line.match(/(?:^|\s)(25|50)\s?m(?:\s|$)/i);
        if (pl) res.poolLength = parseInt(pl[1], 10);
      }
      if (!res.meetName && !/^Startliste$/i.test(line) && !/Placering\s*:/i.test(line) &&
          !/St[æa]vne\s*dato/i.test(line) && !/^Svømmeh/i.test(line)) {
        res.meetName = line;
      }
      continue;
    }

    // ---- table header line ----
    if (/^Bane\b.*\bNavn\b/i.test(line)) { inTable = !!cur; continue; }
    if (/^Startliste$/i.test(line)) continue;

    // ---- lane lines ----
    var lm = line.match(/^(\d{1,2})(?:\s+(.*))?$/);
    if (lm && inTable && cur) {
      var lane = parseInt(lm[1], 10);
      if (lane < 1 || lane > 16) continue;
      if (lane > maxLane) maxLane = lane;
      if (cur.lanes.indexOf(lane) === -1) cur.lanes.push(lane);   /* trykte baner, også tomme */
      allLanes[lane] = 1;
      var rem = (lm[2] || '').trim();
      if (!rem) continue; // empty lane
      var time = '';
      var tm = rem.match(/(?:^|\s)(\d+:\d\d\.\d\d|\d{1,2}\.\d\d)$/);
      if (tm) { time = tm[1]; rem = rem.slice(0, rem.length - tm[0].length).trim(); }
      var em = rem.match(/^(.*?)\s+((?:19|20)\d\d)(?:\s+(.*))?$/);
      if (em) {
        cur.entries.push({ heat: curHeat, lane: lane, name: em[1].trim(), birthYear: parseInt(em[2], 10), club: (em[3] || '').trim(), entryTime: time });
      } else if (rem) {
        /* Uden årgang (typisk holdkap): navn og klub skilles bagefter ud fra klubber set andre steder i listen */
        cur.entries.push({ heat: curHeat, lane: lane, name: rem, birthYear: null, club: '', entryTime: time, _raw: true });
      }
      continue;
    }

    // any other text line (e.g. "Medalje overrækkelse ...") ends the table; footers start with a digit and are ignored
    if (/^[^\d]/.test(line)) inTable = false;
  }

  /* Starter uden årgang: find klubben som længste kendte klubnavn i slutningen af linjen */
  var clubs = {};
  res.events.forEach(function (e) { e.entries.forEach(function (x) { if (!x._raw && x.club) clubs[x.club] = 1; }); });
  var clubList = Object.keys(clubs).sort(function (a, b) { return b.length - a.length; });
  res.events.forEach(function (e) {
    e.entries.forEach(function (x) {
      if (!x._raw) return;
      delete x._raw;
      for (var c = 0; c < clubList.length; c++) {
        var cl = clubList[c];
        if (x.name.length > cl.length + 1 && x.name.slice(-cl.length - 1) === ' ' + cl) {
          x.club = cl;
          x.name = x.name.slice(0, -cl.length - 1).trim();
          break;
        }
      }
    });
  });

  res.events.sort(function (a, b) { return a.number - b.number; });
  res.events.forEach(function (e) {
    e.entries.sort(function (a, b) { return a.heat - b.heat || a.lane - b.lane; });
  });
  /* Kun de baner, startlisten faktisk viser (fx 2–7 når bane 1 ikke bruges) */
  res.events.forEach(function (e) { e.lanes.sort(function (a, b) { return a - b; }); });
  res.laneNumbers = Object.keys(allLanes).map(Number).sort(function (a, b) { return a - b; });
  return res;
}

var TYPES = {
  DSQ: { label: 'DSQ', el: false },
  DNS: { label: 'DNS', el: false },
  BACKUP: { label: 'Backuptid', el: true },
  OVER03: { label: '>0,3 s', el: true },
  SPOTON: { label: 'Spot-on', el: true },
  UNDER01: { label: 'Under 0,1 s', el: true },
  NOBACKUP: { label: 'Manglende backuptid', el: true }
};
/* El-tidstyperne udelukker hinanden: højst én pr. bane i et heat (håndhæves også af serveren) */
var EL_TYPES = ['BACKUP', 'NOBACKUP', 'SPOTON', 'UNDER01', 'OVER03'];
var STROKE_GROUP = { 'Butterfly': 'Butterfly', 'Rygsvømning': 'Ryg', 'Brystsvømning': 'Bryst', 'Frisvømning': 'Fri', 'Medley': 'Medley' };

/* =====================================================================
   3. STATE / STORAGE (localStorage-cache pr. bruger)
   ===================================================================== */
var API = 'api/';
var LS = {
  get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
  set: function (k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  remove: function (k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};
var user = null;
var S = { meets: {}, records: {}, queue: [] };
var ui = { screen: 'boot', tab: 'setup', meetId: null, sessionId: null, eventId: null, heat: 1, imp: null, nm: null, upd: null, sheet: null,
           confirmKey: null, statScope: 'all', expandEv: null, showRecon: false, bootError: '',
           login: { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' },
           profile: { name: '', club: '', busy: false, error: '', cancelable: false },
           menu: false, logoutAsk: false, logoutErr: '',
           delPanel: null, rmAccess: null, inviteEmail: '', accErr: '', accBusy: false,
           shareConfirm: false, shareBusy: false, shareErr: '',
           admin: { users: null, loading: false, error: '', confirmId: null, confirmTo: false, busy: false } };

function now() { return Date.now(); }
function uid() { return 'x' + now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function $(s, r) { return (r || document).querySelector(s); }
function K(n) { return 'ss2.' + (user ? user.id : '0') + '.' + n; }

/* meets are stored locally with entries as compact arrays */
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
  if (!user) return;
  var o = {};
  Object.keys(S.meets).forEach(function (id) { o[id] = packMeet(S.meets[id]); });
  LS.set(K('meets'), JSON.stringify(o));
}
function saveRecsLocal(meetId) { if (user) LS.set(K('rec.' + meetId), JSON.stringify(S.records[meetId] || {})); }
function saveQueueLocal() { if (user) LS.set(K('queue'), JSON.stringify(S.queue)); }
function saveUi() {
  if (user) LS.set(K('ui'), JSON.stringify({ tab: ui.tab, meetId: ui.meetId, sessionId: ui.sessionId, statScope: ui.statScope }));
}
function resetState() {
  S = { meets: {}, records: {}, queue: [] };
  lastSent = {}; seqs = {};
  ui.meetId = null; ui.sessionId = null; ui.eventId = null; ui.imp = null; ui.sheet = null; ui.tab = 'setup'; ui.statScope = 'all';
  ui.delPanel = null; ui.rmAccess = null; ui.admin = { users: null, loading: false, error: '', confirmId: null, confirmTo: false, busy: false };
}
function loadAll() {
  resetState();
  var raw = LS.get(K('meets'));
  if (raw) {
    try { var o = JSON.parse(raw); Object.keys(o).forEach(function (id) { S.meets[id] = unpackMeet(o[id]); }); } catch (e) { /* ignore */ }
  }
  Object.keys(S.meets).forEach(function (id) {
    var r = LS.get(K('rec.' + id));
    S.records[id] = {};
    if (r) { try { S.records[id] = JSON.parse(r) || {}; } catch (e) { /* ignore */ } }
  });
  var q = LS.get(K('queue'));
  if (q) { try { S.queue = JSON.parse(q) || []; } catch (e) { S.queue = []; } }
  var u = LS.get(K('ui'));
  if (u) {
    try {
      var uo = JSON.parse(u);
      ui.tab = uo.tab || 'setup'; ui.meetId = uo.meetId || null; ui.sessionId = uo.sessionId || null; ui.statScope = uo.statScope || 'all';
    } catch (e) { /* ignore */ }
  }
  if (ui.tab === 'admin' && !(user && user.isAdmin)) ui.tab = 'setup';
}
function clearUserStorage(uidv) {
  var pre = 'ss2.' + uidv + '.', del = [];
  try {
    for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); if (k && k.indexOf(pre) === 0) del.push(k); }
  } catch (e) { /* ignore */ }
  del.forEach(function (k) { LS.remove(k); });
}
function enqueue(key) {
  var i = S.queue.indexOf(key);
  if (i > 0 || (i === 0 && !flushing)) { return; }
  S.queue.push(key);
  saveQueueLocal();
  flush();
  updateChip();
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
function liveMeets() {
  return Object.keys(S.meets).map(function (id) { return S.meets[id]; })
    .filter(function (m) { return !m.deleted; })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
}
function curMeet() { return ui.meetId && S.meets[ui.meetId] && !S.meets[ui.meetId].deleted ? S.meets[ui.meetId] : null; }
function curSession() {
  var m = curMeet(); if (!m) return null;
  for (var i = 0; i < m.sessions.length; i++) if (m.sessions[i].id === ui.sessionId) return m.sessions[i];
  return null;
}
function curEvent() {
  var s = curSession(); if (!s) return null;
  for (var i = 0; i < s.events.length; i++) if (s.events[i].id === ui.eventId) return s.events[i];
  return null;
}
function liveRecs(meetId) {   /* bane-registreringer (ikke løbsstatus) */
  var o = S.records[meetId] || {};
  return Object.keys(o).map(function (k) { return o[k]; }).filter(function (r) { return !r.deleted && r.type !== 'EVSTATE'; });
}
/* Løbsstatus ("afsluttet") og afstemning gemmes som én lille registrering pr. løb og felt (type EVSTATE),
   så to enheder ikke overskriver hinanden. Ingen registrering = åben / ikke afstemt. */
var EVF = { status: 'es', reconciled: 'er' };
function evStateRec(m, e, f) { var r = m && (S.records[m.id] || {})[EVF[f] + e.id]; return r && !r.deleted ? r : null; }
function evDone(m, e) { var r = evStateRec(m, e, 'status'); return !!r && r.value === 'done'; }
function evRecon(m, e) { var r = evStateRec(m, e, 'reconciled'); return !!r && !!r.value; }
function setEvState(m, s, e, f, v) {
  var id = EVF[f] + e.id, old = (S.records[m.id] || {})[id] || {};
  saveRecord(Object.assign({}, old, { id: id, meetId: m.id, sessionId: s.id, eventId: e.id, type: 'EVSTATE', field: f, value: v, deleted: false }));
}
function ensureSelection() {
  var ms = liveMeets();
  if (!curMeet()) { var act = ms.filter(function (x) { return !x.archived; }); ui.meetId = act.length ? act[0].id : null; }
  var m = curMeet();
  if (!m) { ui.sessionId = null; ui.eventId = null; return; }
  if (!curSession()) { ui.sessionId = m.sessions.length ? m.sessions[0].id : null; ui.eventId = null; }
  var s = curSession();
  if (!s) { ui.eventId = null; return; }
  if (!curEvent()) {
    var cand = s.events.filter(function (e) { return e.id === s.currentEventId; })[0] ||
               s.events.filter(function (e) { return !evDone(m, e); })[0] || s.events[0] || null;
    ui.eventId = cand ? cand.id : null;
    ui.heat = 1;
  }
}
function poolLen(m) { return (m && m.poolLength) || 25; }
function evLabel(e) {
  var d = e.relay && e.legs > 1 ? e.legs + 'x' + Math.round(e.distance / e.legs) + 'm' : e.distance + 'm';
  return d + ' ' + e.stroke + ' ' + e.gender;
}
function entryAt(ev, heat, lane) {
  for (var i = 0; i < ev.entries.length; i++) if (ev.entries[i].heat === heat && ev.entries[i].lane === lane) return ev.entries[i];
  return null;
}
function elTaken(ev, heat, lane) {   /* er backuptid, >0,3 s eller spot-on allerede registreret på banen? */
  return laneRecs(ev, heat, lane).some(function (r) { return EL_TYPES.indexOf(r.type) !== -1; });
}
function laneRecs(ev, heat, lane) {
  return liveRecs(ui.meetId).filter(function (r) { return r.eventId === ev.id && r.heat === heat && r.lane === lane; });
}

/* =====================================================================
   4. API-KLIENT + SYNC (kø → PUT/DELETE, hentning af ændringer)
   ===================================================================== */
var flushing = false, syncErr = false, authLost = false, netDown = false, retryTimer = null, pullRetry = null;
var uploadGen = 0, seqs = {}, lastSent = {}, polling = false, refreshing = false;

function withTimeout(p, ms) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { rej({ code: 'unavailable', message: 'timeout' }); }, ms);
    p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
  });
}
function errMsg(e) {
  if (!e) return 'Ukendt fejl';
  if (e.net) return 'Ingen forbindelse til serveren. Prøv igen, når du har net.';
  return e.message || 'Ukendt fejl';
}
async function api(method, path, body) {
  var opt = { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json' } };
  if (method !== 'GET') {
    opt.headers['X-SS'] = '1';
    opt.headers['Content-Type'] = 'application/json';
    if (body !== undefined) opt.body = JSON.stringify(body);
  }
  var res;
  try { res = await withTimeout(fetch(API + path, opt), 20000); }
  catch (e) { netDown = true; updateChip(); throw { net: true, message: 'Ingen forbindelse' }; }
  netDown = false;
  var data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (res.ok) return data || {};
  var err = { status: res.status, error: data && data.error, message: (data && data.message) || ('Fejl (' + res.status + ')'), data: data };
  if (res.status === 401 && path !== 'me' && path.indexOf('auth/') !== 0) onAuthLost();
  throw err;
}
function updateChip() {
  var c = $('#syncChip'); if (!c) return;
  var txt, cls = 'chip';
  if (authLost) { txt = 'Log ind igen'; cls += ' warn'; }
  else if (syncErr) { txt = 'Sync-fejl'; cls += ' warn'; }
  else if (!navigator.onLine || netDown) { if (S.queue.length) { txt = 'Venter på net'; cls += ' warn'; } else txt = 'Offline'; }
  else if (S.queue.length || flushing) { txt = 'Venter på net'; cls += ' warn'; }
  else { txt = 'Synkroniseret'; cls += ' ok'; }
  c.textContent = txt; c.className = cls;
}
function onAuthLost() {
  if (authLost) return;
  authLost = true;
  ui.screen = 'login';
  ui.login = { step: 'email', email: user ? user.email : '', code: '', busy: false, error: 'Du er logget ud. Log ind igen – dine ændringer er gemt på enheden og sendes bagefter.', devCode: '' };
  ui.menu = false;
  renderAll();
}

/* ---- pakning af afsnit og metadata (API.md §3) ---- */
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
  if (!m.access) loadFull(m.id).then(function () { if (ui.meetId === m.id) onRemoteChange(); }, function () { /* ignorer */ });
  if (rm && S.meets[m.id]) {
    ['ownerId', 'ownerName', 'isOwner', 'archived'].forEach(function (f) { if (rm[f] !== undefined) S.meets[m.id][f] = rm[f]; });
  }
}
var staleMeets = {};
/* En anden enhed nåede at gemme en el-tidsregistrering på samme bane: fjern vores (den kom aldrig på serveren) og hent deres. */
function elRejected(key, e) {
  var p = key.split(':'), recs = S.records[p[1]] || {}, r = recs[p[2]];
  if (r) {
    delete recs[p[2]]; saveRecsLocal(p[1]);
    var lb = function (t) { return TYPES[t] ? TYPES[t].label.toLowerCase() : ''; };
    var mine = lb(r.type) || r.type, theirs = lb(e.data && e.data.type) || 'en el-tidsregistrering';
    showToast('Bane ' + r.lane + ', heat ' + r.heat + ': ' + mine + ' blev ikke gemt – en anden har allerede registreret ' + theirs + '.');
  }
  setTimeout(function () { pollChanges(); renderAll(); }, 0);
}
async function flush() {
  if (!user || authLost || flushing) return;
  flushing = true;
  syncErr = false;
  updateChip();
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
        if (e && e.status === 409 && e.error === 'el_taken' && key.indexOf('r:') === 0) {
          elRejected(key, e);
        } else {
          syncErr = true;
          showToast('Sync-fejl: ' + errMsg(e));
        }
      }
      var qi = S.queue.indexOf(key);
      if (qi !== -1) S.queue.splice(qi, 1);
      saveQueueLocal();
    }
  } finally {
    flushing = false;
    updateChip();
  }
  var stale = Object.keys(staleMeets);
  if (stale.length) { staleMeets = {}; refreshMeets(true); }
}

function dropLocalMeetData(id) {
  delete S.records[id];
  LS.remove(K('rec.' + id));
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
  if (!d.meta) throw { message: 'Ugyldigt svar fra serveren' };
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
function onRemoteChange() {
  ensureSelection();
  renderHeader();
  var ae = document.activeElement, v = $('#view');
  if (!(ae && v && v.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) renderView();
  if (ui.sheet && ui.sheet.kind === 'lane') renderSheet();
}
async function refreshMeets(force) {
  if (!user || authLost || ui.screen !== 'app' || refreshing || !navigator.onLine || (document.hidden && !force)) return;
  refreshing = true;
  try {
    var before = ui.meetId;
    if (await pullMeets()) {
      ensureSelection();
      if (ui.sheet && !curMeet()) ui.sheet = null;
      if (ui.meetId !== before) saveUi();
      onRemoteChange();
    }
  } catch (e) { /* prøv igen ved næste interval */ }
  refreshing = false;
}
/* Hent ændringer mens et stævne er åbent: hvert 10. sek. og når siden får fokus. */
async function pollChanges() {
  if (!user || authLost || ui.screen !== 'app' || !ui.meetId || !navigator.onLine || document.hidden || polling) return;
  var id = ui.meetId;
  if (!S.meets[id]) return;
  polling = true;
  try {
    if (seqs[id] == null) { await loadFull(id); onRemoteChange(); }
    else {
      var r = await api('GET', 'meets/' + id + '/changes?since=' + encodeURIComponent(seqs[id]));
      if (r.deleted) {
        dropLocalMeet(id); ensureSelection(); saveUi(); renderAll();
        showToast('Stævnet er slettet af en anden');
        return;
      }
      var ch = mergeRecords(id, r.records, false);
      if (r.seq != null) seqs[id] = Math.max(seqs[id], r.seq);
      var loc = S.meets[id];
      if (loc && (r.metaUpdatedAt || 0) > (loc.updatedAt || 0)) { await loadFull(id); ch = true; }
      if (ch) onRemoteChange();
    }
  } catch (e) { /* ignorer – næste interval */ }
  finally { polling = false; }
}
async function startSync() {
  authLost = false;
  updateChip();
  await flush();
  try { if (await pullMeets()) { ensureSelection(); renderAll(); } }
  catch (e) { if (!(e && e.status === 401)) { clearTimeout(pullRetry); pullRetry = setTimeout(startSync, 20000); } }
  pollChanges();
}
setInterval(function () { refreshMeets(); }, 60000);
setInterval(pollChanges, 10000);
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) { refreshMeets(); pollChanges(); flush(); }
});

/* =====================================================================
   4b. LOGIN, PROFIL, LOG UD
   ===================================================================== */
function setUser(u, offline) {
  var same = user && user.id === u.id;
  user = u;
  if (!offline) LS.set('ss2.lastUser', JSON.stringify(u));
  if (!same) loadAll();
  authLost = false;
  ui.screen = u.needsProfile ? 'profile' : 'app';
  if (u.needsProfile) ui.profile = { name: u.name || '', club: u.club || '', busy: false, error: '', cancelable: false };
  if (ui.tab === 'admin' && !u.isAdmin) ui.tab = 'setup';
  ensureSelection();
  renderAll();
  startSync();
}
async function boot() {
  ui.screen = 'boot'; ui.bootError = '';
  renderAll();
  try {
    var r = await api('GET', 'me');
    if (!r.user) throw { message: 'Serveren svarede ikke som forventet.' };
    setUser(r.user, false);
  } catch (e) {
    if (e && e.status === 401) {
      ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' };
      renderAll();
    } else if (e && e.net) {
      var cached = null;
      try { cached = JSON.parse(LS.get('ss2.lastUser') || 'null'); } catch (x) { cached = null; }
      if (cached && cached.id) { setUser(cached, true); }
      else { ui.screen = 'boot'; ui.bootError = 'Ingen forbindelse til serveren. Du skal have net første gang, du logger ind.'; renderAll(); }
    } else { ui.screen = 'boot'; ui.bootError = errMsg(e); renderAll(); }
  }
}
async function loginRequest(email) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try {
    var r = await api('POST', 'auth/request', { email: email });
    ui.login.step = 'code'; ui.login.email = email; ui.login.code = ''; ui.login.devCode = r.devCode ? String(r.devCode) : '';
  } catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function loginVerify(code) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try {
    var r = await api('POST', 'auth/verify', { email: ui.login.email, code: code });
    if (!r.user) throw { message: 'Serveren svarede ikke som forventet.' };
    ui.login.busy = false;
    setUser(r.user, false);
    return;
  } catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function saveProfile() {
  var p = ui.profile, name = (p.name || '').trim(), club = (p.club || '').trim();
  if (!name || !club) { p.error = 'Udfyld både navn og klub.'; renderView(); return; }
  p.busy = true; p.error = ''; renderView();
  try {
    var r = await api('PUT', 'me', { name: name, club: club });
    if (!r.user) throw { message: 'Serveren svarede ikke som forventet.' };
    user = r.user; LS.set('ss2.lastUser', JSON.stringify(user));
    p.busy = false; ui.screen = 'app';
    renderAll();
    if (!ui.sync_started) { ui.sync_started = true; }
    startSync();
    return;
  } catch (e) { p.error = errMsg(e); }
  p.busy = false; renderView();
}
async function doLogout() {
  ui.logoutErr = '';
  try { await api('POST', 'auth/logout', {}); }
  catch (e) {
    if (!(e && e.status === 401)) { ui.logoutErr = e && e.net ? 'Du skal have net for at logge ud.' : errMsg(e); ui.logoutAsk = false; renderHeader(); return; }
  }
  var old = user;
  if (old && !S.queue.length) clearUserStorage(old.id);
  LS.remove('ss2.lastUser');
  user = null; resetState();
  authLost = false; syncErr = false;
  ui.menu = false; ui.logoutAsk = false;
  ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' };
  renderAll();
}

/* =====================================================================
   5. PDF -> text
   ===================================================================== */
async function extractPdfText(buf) {
  if (!window.pdfjsLib) throw new Error('pdf.js kunne ikke indlæses');
  var pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  var out = [];
  for (var p = 1; p <= pdf.numPages; p++) {
    var page = await pdf.getPage(p);
    var tc = await page.getTextContent();
    var items = tc.items.filter(function (i) { return i.str && i.str.trim(); })
      .map(function (i) { return { s: i.str.trim(), x: i.transform[4], y: Math.round(i.transform[5]) }; });
    items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    items.forEach(function (it) {
      var l = lines[lines.length - 1];
      if (l && Math.abs(l.y - it.y) <= 2) l.items.push(it); else lines.push({ y: it.y, items: [it] });
    });
    lines.forEach(function (l) {
      l.items.sort(function (a, b) { return a.x - b.x; });
      out.push(l.items.map(function (i) { return i.s; }).join(' '));
    });
    out.push('=====PAGE=====');
  }
  return out.join('\n');
}

/* =====================================================================
   6. ACTIONS (data mutations)
   ===================================================================== */
function newMeetObj(name) {
  return { id: uid(), name: name || 'Nyt stævne', venue: '', poolLength: 25, electronicTiming: false,
           laneNumbers: [], sessions: [], createdAt: now(), updatedAt: now() };
}
function addSessionFromParsed(m, parsed, name, source) {
  var s = { id: uid(), name: name, date: parsed.dateText || '', order: m.sessions.length + 1, currentEventId: null,
            importedFrom: source, laneNumbers: parsed.laneNumbers.slice(), events: [] };
  parsed.events.forEach(function (e) {
    s.events.push({ id: uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender,
                    relay: e.relay, heats: e.heats, lanes: (e.lanes || []).slice(), entries: e.entries.map(function (x) { return Object.assign({}, x); }) });
  });
  s.currentEventId = s.events.length ? s.events[0].id : null;
  m.sessions.push(s);
  if (!m.name || m.name === 'Nyt stævne') m.name = parsed.meetName || m.name;
  if (!m.venue) m.venue = parsed.venue || '';
  if (m.sessions.length === 1 && parsed.poolLength) m.poolLength = parsed.poolLength;
  var lanes = {}; (m.laneNumbers || []).concat(parsed.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  touchMeet(m);
  return s;
}
/* ---------- Import fra svømmetider.dk (API.md "Import fra svømmetider.dk") ---------- */
function isoParts(s) { return /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); }
function fmtIso(s) {
  var m = isoParts(s);
  return m ? parseInt(m[3], 10) + '. ' + MON[parseInt(m[2], 10) - 1] + ' ' + m[1] : '';
}
function fmtRange(a, b) {
  if (!a) return '';
  var x = isoParts(a), y = isoParts(b);
  if (!b || b === a || !y) return fmtIso(a);
  if (x[1] === y[1] && x[2] === y[2]) return parseInt(x[3], 10) + '.–' + fmtIso(b);
  return fmtIso(a) + ' – ' + fmtIso(b);
}
var WEEKDAY_RANK = { mandag: 0, tirsdag: 1, onsdag: 2, torsdag: 3, fredag: 4, 'lørdag': 5, 'søndag': 6 };
/* Afsnittet hedder præcis som "Filnavn" på svømmetider.dk (f.name); sourceFile er filnavnet i URL'en */
function fileKey(f) {
  var seg = String(f.url || '').split('/').pop();
  try { return decodeURIComponent(seg); } catch (e) { return seg; }
}
function weekRank(name) {
  var k = String(name || '').toLowerCase();
  for (var w in WEEKDAY_RANK) if (Object.prototype.hasOwnProperty.call(WEEKDAY_RANK, w) && k.indexOf(w) !== -1) return WEEKDAY_RANK[w];
  return 99;
}
function sortStartlists(a) {
  return a.slice().sort(function (x, y) {
    var dx = x.date || '9999', dy = y.date || '9999';
    if (dx !== dy) return dx < dy ? -1 : 1;
    var rx = weekRank(x.name), ry = weekRank(y.name);
    if (rx !== ry) return rx - ry;
    return String(x.name).localeCompare(String(y.name), 'da', { numeric: true });
  });
}
/* Startlister der ikke allerede er importeret som afsnit (sourceFile) */
function startlistCands(d, m) {
  var have = {};
  if (m) m.sessions.forEach(function (s) { if (s.sourceFile) have[s.sourceFile] = 1; });
  return sortStartlists((d.files || []).filter(function (f) { return f.type === 'Startliste' && !have[fileKey(f)]; }));
}
function applySource(m, d, keepName) {
  var x = d.meet || {}, v = x.venue || {};
  if (!keepName) { m.name = x.name || m.name; if (x.poolLength) m.poolLength = x.poolLength; }
  m.source = d.source; m.startDate = x.startDate || null; m.endDate = x.endDate || null;
  m.organizer = x.organizer || ''; m.localOrganizer = x.localOrganizer || '';
  m.venueInfo = v;
  m.venue = [v.name, v.city].filter(Boolean).join(', ');   /* tekst, bruges af statistiksiden */
  m.files = d.files || [];
}
function sourceSig(m) { return JSON.stringify([m.source, m.startDate, m.endDate, m.organizer, m.localOrganizer, m.venueInfo, m.venue, m.files]); }
function refreshSt(st) { if ((ui.nm === st || ui.upd === st) && ui.screen === 'app') renderView(); }
function newSt(extra) { return Object.assign({ url: '', busy: false, stage: '', error: '', data: null, cands: [], checked: [], errs: [], progress: '', done: false, made: 0 }, extra || {}); }
async function srcLookup(st, input) {
  st.busy = true; st.stage = 'lookup'; st.error = ''; st.data = null; refreshSt(st);
  try { return await api('POST', 'import/svommetider', { url: input }); }
  catch (e) { st.error = errMsg(e); return null; }
  finally { st.busy = false; st.stage = ''; }
}
async function fetchStartlistPdf(srcId, f) {
  var seg = String(f.url || '').split('/').pop();
  var res;
  try { res = await withTimeout(fetch(API + 'import/svommetider/file?id=' + encodeURIComponent(srcId) + '&f=' + seg, { credentials: 'same-origin', cache: 'no-store' }), 60000); }
  catch (e) { throw { net: true, message: 'Ingen forbindelse' }; }
  if (!res.ok) {
    var j = null; try { j = await res.json(); } catch (e) { j = null; }
    if (res.status === 401) onAuthLost();
    throw new Error((j && j.message) || ('Fejl (' + res.status + ')'));
  }
  return await res.arrayBuffer();
}
/* Henter hver valgt startliste (pdf.js + parseSwimifyText) som afsnit; fejl pr. fil afbryder ikke de andre */
async function importStartlists(mid, files, st) {
  var made = 0; st.errs = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i], m = S.meets[mid];
    if (!m || m.deleted) break;
    st.progress = 'Henter startliste ' + (i + 1) + ' af ' + files.length + ' (' + f.name + ') …'; refreshSt(st);
    try {
      var buf = await fetchStartlistPdf(m.source.id, f);
      var txt = await extractPdfText(buf), p = null;
      try { p = parseSwimifyText(txt); } catch (e) { p = null; }
      if (!p || !p.events.length) throw new Error('Fandt ingen løb i PDF\'en – filen er sprunget over.');
      m = S.meets[mid]; if (!m || m.deleted) break;
      var s = addSessionFromParsed(m, p, f.name || fileKey(f), 'pdf');
      s.sourceFile = fileKey(f); touchMeet(m); made++;
    } catch (e) { st.errs.push(f.name + ': ' + errMsg(e)); }
  }
  st.progress = ''; st.made = made;
  return made;
}
async function nmFetch() {
  var st = ui.nm; if (!st || st.busy) return;
  var u = (st.url || '').trim();
  if (!u) { st.error = 'Indsæt linket til stævnet.'; renderView(); return; }
  var d = await srcLookup(st, u);
  if (d) { st.data = d; st.cands = startlistCands(d, null); st.checked = st.cands.map(function () { return true; }); }
  refreshSt(st);
}
async function nmCreate() {
  var st = ui.nm; if (!st || !st.data || st.busy) return;
  var d = st.data, files = st.cands.filter(function (f, i) { return st.checked[i]; });
  var m = newMeetObj(d.meet.name);
  m.ownerId = user.id; m.ownerName = user.name; m.isOwner = true; m.access = null; m.publicToken = null;
  applySource(m, d, false);
  S.meets[m.id] = m; S.records[m.id] = {}; seqs[m.id] = 0; touchMeet(m);
  ui.meetId = m.id; ui.sessionId = null; ui.eventId = null; ui.imp = null; resetMeetUi(); saveUi();
  st.busy = true; st.stage = 'create'; st.error = ''; refreshSt(st);
  var n = files.length ? await importStartlists(m.id, files, st) : 0;
  st.busy = false; st.stage = ''; st.done = true;
  if (!st.errs.length) { ui.nm = null; showToast('Stævnet er oprettet' + (n ? ' med ' + n + ' afsnit' : '')); }
  renderAll();
}
async function updOpen() {
  var m = curMeet(); if (!m || !m.source) return;
  var st = ui.upd = newSt({ mid: m.id });
  var d = await srcLookup(st, String(m.source.id));
  var mm = S.meets[st.mid];
  if (d && mm) {
    var sig = sourceSig(mm);
    applySource(mm, d, true);
    if (sourceSig(mm) !== sig) touchMeet(mm);
    st.data = d; st.cands = startlistCands(d, mm); st.checked = st.cands.map(function () { return true; });
  }
  refreshSt(st);
}
async function updRun() {
  var st = ui.upd; if (!st || !st.data || st.busy) return;
  var files = st.cands.filter(function (f, i) { return st.checked[i]; });
  if (!files.length) return;
  st.busy = true; st.stage = 'create'; refreshSt(st);
  var n = await importStartlists(st.mid, files, st);
  st.busy = false; st.stage = ''; st.done = true;
  if (!st.errs.length) { if (ui.upd === st) ui.upd = null; showToast(n + ' afsnit tilføjet'); }
  renderAll();
}
function addRecord(ev, heat, lane, type, extra) {
  var m = curMeet(), s = curSession();
  var rec = Object.assign({ id: uid(), meetId: m.id, sessionId: s.id, eventId: ev.id, heat: heat, lane: lane, type: type, createdAt: now(), updatedAt: 0 }, extra || {});
  saveRecord(rec);
  return rec;
}
function removeRecord(rec) { rec.deleted = true; saveRecord(rec); }
function swimmerName(ev, heat, lane) { var e = entryAt(ev, heat, lane); return e ? e.name : 'tom bane'; }
function recText(r) {
  if (r.type === 'DSQ') {
    var c = DQ_BY_CODE[r.code];
    return (r.leg ? legText(r) + ': ' : '') + (r.code || 'DSQ') + (c ? ' – ' + c.text : '') + (r.meters != null ? ' · ca. ' + r.meters + ' m' : '');
  }
  if (r.type === 'BACKUP') return 'Backuptid' + (r.reason ? ' (' + r.reason + ')' : '');
  return TYPES[r.type] ? TYPES[r.type].label : r.type;
}
function saveAndToast(ev, heat, lane, type, extra) {
  if ((type === 'DSQ' || type === 'DNS') && !entryAt(ev, heat, lane)) return;   /* ingen DSQ/DNS på tom bane */
  var rec = addRecord(ev, heat, lane, type, extra);
  var lbl = TYPES[type] ? TYPES[type].label : type;
  showToast(lbl + ' gemt – bane ' + lane + ', ' + swimmerName(ev, heat, lane) + (rec.leg ? ' · ' + legText(rec) : ''), function () { removeRecord(rec); renderAll(); });
  closeSheet();
  renderAll();
}
function gotoEvent(id, heat) {
  ui.eventId = id; ui.heat = heat || 1;
  var s = curSession(); if (s) { s.currentEventId = id; saveMeetsLocal(); }
}
function finishEvent() {
  var m = curMeet(), s = curSession(), ev = curEvent(); if (!m || !s || !ev) return;
  setEvState(m, s, ev, 'status', 'done');
  var idx = s.events.indexOf(ev), next = null, i;
  for (i = idx + 1; i < s.events.length; i++) if (!evDone(m, s.events[i])) { next = s.events[i]; break; }
  if (!next) for (i = 0; i < idx; i++) if (!evDone(m, s.events[i])) { next = s.events[i]; break; }
  if (next) { ui.eventId = next.id; ui.heat = 1; s.currentEventId = next.id; showToast('Løb ' + ev.number + ' afsluttet'); }
  else showToast('Alle løb i afsnittet er afsluttet');
  saveMeetsLocal();
}

/* =====================================================================
   7. TOAST + SHEET HELPERS
   ===================================================================== */
var toastTimer = null;
function showToast(text, undo) {
  var root = $('#toastRoot'); clearTimeout(toastTimer);
  root.innerHTML = '<div><span>' + esc(text) + '</span>' + (undo ? '<button class="btn sm" id="toastUndo" data-act="undo">Fortryd</button>' : '') + '</div>';
  root._undo = undo || null;
  toastTimer = setTimeout(function () { root.innerHTML = ''; root._undo = null; }, 6500);
}
function closeSheet() { ui.sheet = null; renderSheet(); }

/* =====================================================================
   8. VIEWS
   ===================================================================== */
function confirmBtn(key, label, act, cls, attrs) {
  var on = ui.confirmKey === key;
  return '<button class="btn sm ' + (on ? 'danger' : (cls || '')) + '" data-act="' + act + '" data-confirm="' + esc(key) + '" ' + (attrs || '') + '>' + (on ? 'Bekræft slet' : label) + '</button>';
}
function renderAll() { renderHeader(); renderView(); renderSheet(); }
function renderHeader() {
  var app = ui.screen === 'app';
  document.body.classList.toggle('noauth', !app);
  var m = app ? curMeet() : null;
  $('#brandMeet').textContent = app ? (m ? m.name : 'Intet stævne valgt') : '';
  var tabs = [['setup', 'Opsætning', 'tabSetup'], ['run', 'Afvikling', 'tabRun'], ['recon', 'Afstemning', 'tabRecon'], ['stats', 'Statistik', 'tabStats']];
  if (user && user.isAdmin) tabs.push(['admin', 'Admin', 'tabAdmin']);
  $('#tabs').innerHTML = tabs.map(function (t) {
    return '<button class="tab" id="' + t[2] + '" role="tab" data-act="tab" data-tab="' + t[0] + '" aria-selected="' + (ui.tab === t[0]) + '">' + t[1] + '</button>';
  }).join('');
  renderAcct();
  updateChip();
}
function renderAcct() {
  var b = $('#btnAcct'), mn = $('#acctMenu');
  if (!b || !mn) return;
  var nm = user ? (user.name || user.email || '?') : '?';
  $('#acctInit').textContent = nm.trim().charAt(0).toUpperCase();
  b.setAttribute('aria-expanded', ui.menu ? 'true' : 'false');
  mn.hidden = !ui.menu;
  if (!ui.menu || !user) { mn.innerHTML = ''; return; }
  var h = '<div><b>' + esc(user.name || '(uden navn)') + '</b>' + (user.isAdmin ? ' <span class="pill acc">Administrator</span>' : '') +
    '<div class="small muted">' + esc(user.club || '') + '</div><div class="small muted ow">' + esc(user.email) + '</div></div>';
  if (ui.logoutAsk) {
    h += '<div class="panel danger"><p class="small">Der er ændringer, der ikke er sendt til serveren endnu. De gemmes på enheden og sendes, næste gang du logger ind.</p>' +
      '<button class="btn danger" id="btnLogoutGo" data-act="logoutGo">Log ud alligevel</button><button class="btn" id="btnLogoutCancel" data-act="logoutCancel">Annuller</button></div>';
  } else {
    h += '<button class="btn" id="btnEditProfile" data-act="editProfile">Rediger profil</button><button class="btn" id="btnLogout" data-act="logout">Log ud</button>';
  }
  if (ui.logoutErr) h += '<div class="err">' + esc(ui.logoutErr) + '</div>';
  mn.innerHTML = h;
}
function renderView() {
  var v = $('#view');
  if (ui.screen !== 'app') {
    v.innerHTML = ui.screen === 'login' ? viewLogin() : ui.screen === 'profile' ? viewProfile() : viewBoot();
    var f = v.querySelector('input:not([disabled])');
    if (f && !(document.activeElement && v.contains(document.activeElement))) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return;
  }
  ensureSelection();
  var width = v.clientWidth;
  var h;
  if (ui.tab === 'setup') h = viewSetup();
  else if (ui.tab === 'run') h = viewRun();
  else if (ui.tab === 'recon') h = viewRecon();
  else if (ui.tab === 'admin' && user && user.isAdmin) h = viewAdmin();
  else h = viewStats(width);
  v.innerHTML = h;
  if (ui.tab === 'run') {
    var act = v.querySelector('.ev-chip.act'), box = v.querySelector('.chips');
    if (act && box) box.scrollLeft = act.offsetLeft - box.clientWidth / 2 + act.clientWidth / 2;
  }
}

/* ---------- Login / profil ---------- */
function viewBoot() {
  if (ui.bootError) return '<div class="card login"><h2>Kunne ikke starte</h2><div class="err">' + esc(ui.bootError) + '</div><button class="btn primary" id="btnRetry" data-act="bootRetry">Prøv igen</button></div>';
  return '<div class="card login"><p class="muted">Indlæser…</p></div>';
}
function viewLogin() {
  var l = ui.login, h = '';
  if (l.step === 'email') h += '<div class="card login teaser" id="loginTeaser"><h2>Til Ledende mål</h2>' +
    '<p>Stævnestatistik samler op undervejs i et svømmestævne:</p><ul>' +
    '<li>Diskvalifikationer med kode og omtrentlig placering samt DNS</li>' +
    '<li>Brug af backuptider, tider over 0,3 s og spot-on ved el-tid</li>' +
    '<li>Afstemning af hvert løb mod sekretariatets foreløbige resultatliste, før overdommeren godkender</li>' +
    '<li>Statistik for hvert afsnit og hele stævnet – med et offentligt link, du kan dele</li></ul>' +
    '<p class="small muted">Virker på iPad og mobil, også uden net under afviklingen.</p></div>';
  h += '<div class="card login"><h2>Log ind</h2>';
  if (l.step === 'email') {
    h += '<p class="muted" style="margin-top:6px">Skriv din e-mail, så sender vi en 6-cifret kode. Du behøver ingen adgangskode.</p>' +
      '<form data-form="loginEmail" novalidate><div class="field"><label for="loginEmail">E-mail</label>' +
      '<input type="email" id="loginEmail" data-input="loginEmail" autocomplete="email" inputmode="email" autocapitalize="off" value="' + esc(l.email) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary" id="btnSendCode" type="submit" style="width:100%"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Sender…' : 'Send kode') + '</button></form>';
  } else {
    h += '<p class="muted" style="margin-top:6px">Vi har sendt en kode til <b class="ow">' + esc(l.email) + '</b>. Den gælder i 15 minutter.</p>';
    if (l.devCode) h += '<div class="note" id="devNote"><b>Udviklingstilstand:</b> koden er <b>' + esc(l.devCode) + '</b></div>';
    h += '<form data-form="loginCode" novalidate><div class="field"><label for="loginCode">Kode</label>' +
      '<input type="text" class="code-in" id="loginCode" data-input="loginCode" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" value="' + esc(l.code) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary" id="btnLogin" type="submit" style="width:100%"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Logger ind…' : 'Log ind') + '</button></form>' +
      '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnResend" data-act="loginResend"' + (l.busy ? ' disabled' : '') + '>Send ny kode</button>' +
      '<button class="btn ghost" id="btnChangeEmail" data-act="loginBack"' + (l.busy ? ' disabled' : '') + '>Skift e-mail</button></div>';
  }
  return h + '</div>';
}
function viewProfile() {
  var p = ui.profile;
  return '<div class="card login"><h2>' + (p.cancelable ? 'Rediger profil' : 'Din profil') + '</h2>' +
    '<p class="muted" style="margin-top:6px">' + (p.cancelable ? '' : 'Fortæl os, hvem du er, så andre kan se, hvem der har adgang til et stævne. ') + 'E-mail: ' + esc(user ? user.email : '') + '</p>' +
    '<form data-form="profile" novalidate><div class="field"><label for="profName">Navn</label><input type="text" id="profName" data-input="profName" autocomplete="name" value="' + esc(p.name) + '"></div>' +
    '<div class="field"><label for="profClub">Svømmeklub</label><input type="text" id="profClub" data-input="profClub" autocomplete="organization" value="' + esc(p.club) + '"></div>' +
    (p.error ? '<div class="err">' + esc(p.error) + '</div>' : '') +
    '<div class="row"><button class="btn primary" id="btnSaveProfile" type="submit"' + (p.busy ? ' disabled' : '') + '>' + (p.busy ? 'Gemmer…' : 'Gem') + '</button>' +
    (p.cancelable ? '<button class="btn ghost" id="btnProfCancel" type="button" data-act="profileCancel">Annuller</button>' : '') + '</div></form></div>';
}

/* ---------- datoer ---------- */
var MON = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
function p2(n) { return (n < 10 ? '0' : '') + n; }
function parseDt(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return new Date(s);
  var t = String(s);
  if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T');
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}
function fmtDate(s) { var d = parseDt(s); return d ? d.getDate() + '. ' + MON[d.getMonth()] + ' ' + d.getFullYear() : '–'; }
function fmtDateTime(s) { var d = parseDt(s); return d ? fmtDate(s) + ' kl. ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) : '–'; }
function fmtRel(s) {
  var d = parseDt(s); if (!d) return 'Aldrig';
  var diff = Date.now() - d.getTime(), n = new Date();
  if (diff < 0) return fmtDate(s);
  if (diff < 60000) return 'lige nu';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min. siden';
  var hm = p2(d.getHours()) + ':' + p2(d.getMinutes());
  if (d.toDateString() === n.toDateString()) return 'i dag kl. ' + hm;
  var y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'i går kl. ' + hm;
  if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + ' dage siden';
  return fmtDate(s);
}

function needMeet(msg) {
  return '<div class="card empty"><p>' + esc(msg) + '</p><button class="btn primary" data-act="tab" data-tab="setup" id="btnToSetup">Gå til Opsætning</button></div>';
}
function sessionSelect(id) {
  var m = curMeet();
  if (!m || m.sessions.length < 1) return '';
  return '<div class="field"><label for="' + id + '">Afsnit</label><select id="' + id + '" data-chg="session">' +
    m.sessions.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === ui.sessionId ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') +
    '</select></div>';
}

/* ---------- Opsætning ---------- */
function sessionStats(s) {
  var sw = 0, hs = 0;
  s.events.forEach(function (e) { sw += e.entries.length; hs += e.heats; });
  return { events: s.events.length, heats: hs, swimmers: sw };
}
function unsynced(m) { return S.queue.indexOf('m:' + m.id) !== -1; }
function shareUrl(m) {
  try { return new URL('stats.html?t=' + encodeURIComponent(m.publicToken), window.location.href).href; }
  catch (e) { return 'stats.html?t=' + m.publicToken; }
}
function viewSetup() {
  var m = curMeet(), h = '';
  h += '<section class="card"><div class="row between"><h2>Stævner</h2><div class="row gap">' +
    '<button class="btn primary" id="btnNewMeet" data-act="newMeet">Nyt stævne</button></div></div>';
  var all = liveMeets(), ms = all.filter(function (x) { return !x.archived; }), arch = all.filter(function (x) { return x.archived; });
  if (ui.nm) h += viewNewMeet();
  if (!ms.length) h += '<div class="empty">' + (arch.length ? 'Ingen aktive stævner. Opret et nyt, eller find et arkiveret nedenfor.' : 'Ingen stævner endnu. Opret et nyt stævne ud fra et link til stævnet på svømmetider.dk.') + '</div>';
  else h += meetListHtml(ms, m);
  if (arch.length) {
    h += '<button class="btn sm ghost" id="btnArchToggle" data-act="archToggle" aria-expanded="' + !!ui.showArch + '" style="margin-top:10px">' +
      (ui.showArch ? '&#9662;' : '&#9656;') + ' Arkiverede (' + arch.length + ')</button>';
    if (ui.showArch) h += meetListHtml(arch, m);
  }
  h += '</section>';
  if (!m) return h;
  return h + viewMeetSetup(m);
}
function meetListHtml(ms, m) {
  var h = '';
  {
    h += '<div class="list" style="margin-top:10px">' + ms.map(function (x) {
      var ev = 0; x.sessions.forEach(function (s) { ev += s.events.length; });
      return '<button class="item' + (m && x.id === m.id ? ' sel' : '') + '" data-act="selMeet" data-id="' + esc(x.id) + '" style="text-align:left;cursor:pointer;width:100%">' +
        '<span class="grow"><span class="t" style="display:block">' + esc(x.name) + '</span><span class="small muted">' +
        x.sessions.length + ' afsnit · ' + ev + ' løb' + (x.electronicTiming ? ' · el-tid' : '') +
        (x.isOwner === false && x.ownerName ? ' · delt af ' + esc(x.ownerName) : '') + '</span>' +
        (x.startDate || x.venue ? '<span class="small muted" style="display:block">' + esc([fmtRange(x.startDate, x.endDate), x.venue].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' +
        (m && x.id === m.id ? '<span class="pill done">Valgt</span>' : (x.archived ? '<span class="pill">Arkiveret</span>' : '')) + '</button>';
    }).join('') + '</div>';
  }
  return h;
}
function viewMeetSetup(m) {
  var h = '';

  h += '<section class="card"><h2>Stævne</h2>' +
    '<div class="field" style="margin-top:8px"><label for="inpMeetName">Navn</label><input type="text" id="inpMeetName" data-chg="meetName" value="' + esc(m.name) + '"></div>' +
    '<div class="row"><div class="field grow"><label for="selPool">Bassin</label><select id="selPool" data-chg="pool">' +
    [25, 50].map(function (n) { return '<option value="' + n + '"' + (poolLen(m) === n ? ' selected' : '') + '>' + n + ' m</option>'; }).join('') + '</select></div>' +
    '<label class="switch grow" for="chkEl"><input type="checkbox" id="chkEl" data-chg="el"' + (m.electronicTiming ? ' checked' : '') + '><span>El-tid <span class="small muted">(backuptid, manglende backuptid, spot-on, under 0,1 s, &gt;0,3 s – vises kun i statistikken, når el-tid er slået til)</span></span></label></div>' +
    meetInfoHtml(m);
  if (m.archived) h += '<div class="note" id="archNote" style="margin-top:8px"><b>Arkiveret.</b> Stævnet vises kun under Arkiverede, og statistikken kan ikke deles.</div>';
  h += '<div class="row" style="margin-top:6px"><button class="btn sm" id="btnArchive" data-act="' + (m.archived ? 'unarchive' : 'archive') + '"' + (ui.archBusy ? ' disabled' : '') + '>' +
    (m.archived ? 'Tag ud af arkivet' : 'Arkivér stævne') + '</button></div>';
  if (ui.archErr) h += '<div class="err">' + esc(ui.archErr) + '</div>';
  if (ui.delPanel === m.id) {
    var nrec = liveRecs(m.id).length;
    h += '<div class="panel danger" id="delPanel" role="alertdialog" aria-label="Slet stævne"><h3>Slet &quot;' + esc(m.name) + '&quot;?</h3>' +
      '<p style="margin-top:6px">' + m.sessions.length + ' afsnit og ' + nrec + ' registreringer slettes.</p>' +
      '<p><b>Kan ikke fortrydes. Stævnet slettes for alle med adgang.</b></p>' +
      '<div class="row"><button class="btn danger" id="btnDelGo" data-act="delMeetGo">Slet stævne permanent</button>' +
      '<button class="btn" id="btnDelCancel" data-act="delMeetCancel">Annuller</button></div></div>';
  } else if (m.isOwner !== false) {   /* kun ejeren kan slette (et nyt stævne, der endnu ikke er synkroniseret, er altid ens eget) */
    h += '<div class="row" style="margin-top:6px"><button class="btn sm ghost" id="btnDelMeet" data-act="delMeetAsk">Slet stævne</button></div>';
  } else {
    h += '<p class="small muted" id="delOwnerOnly" style="margin-top:6px">Kun ejeren' + (m.ownerName ? ' (' + esc(m.ownerName) + ')' : '') + ' kan slette stævnet.</p>';
  }
  h += '</section>';

  h += '<section class="card"><div class="row between"><h2>Afsnit</h2><button class="btn primary" id="btnAddSession" data-act="impOpen">Tilføj afsnit</button></div>';
  if (!m.sessions.length) h += '<p class="muted" style="margin-top:8px">Ingen afsnit endnu – tilføj en startliste (PDF eller indsat tekst).</p>';
  else {
    h += '<div class="list" style="margin-top:10px">' + m.sessions.map(function (s) {
      var st = sessionStats(s);
      return '<div class="item" style="flex-wrap:wrap"><div class="grow"><label class="lbl" for="inpSess-' + esc(s.id) + '">Navn</label>' +
        '<input type="text" id="inpSess-' + esc(s.id) + '" data-chg="sessName" data-id="' + esc(s.id) + '" value="' + esc(s.name) + '">' +
        '<div class="small muted" style="margin-top:4px">' + esc(s.date) + (s.date ? ' · ' : '') + st.events + ' løb · ' + st.heats + ' heats · ' + st.swimmers + ' svømmere' +
        '</div></div>' +
        confirmBtn('delSess:' + s.id, 'Slet', 'delSession', 'ghost', 'data-id="' + esc(s.id) + '"') + '</div>';
    }).join('') + '</div>';
  }
  h += '</section>';
  if (ui.imp) h += viewImport();
  h += viewAccess(m) + viewShare(m);
  return h;
}
function placeText(v) {
  if (!v) return '';
  return [v.name, v.address, [v.postcode, v.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}
function srcLink(m) {
  var id = m.source && parseInt(m.source.id, 10);
  return id ? 'https://xn--svmmetider-1cb.dk/staevne/?' + id : '';
}
function meetInfoHtml(m) {
  var rows = [];
  if (m.startDate) rows.push('Dato: ' + esc(fmtRange(m.startDate, m.endDate)));
  var pl = m.venueInfo && m.venueInfo.name ? placeText(m.venueInfo) : (m.venue || '');
  if (pl) rows.push('Sted: ' + esc(pl));
  if (m.organizer) rows.push('Arrangør: ' + esc(m.organizer));
  if (m.localOrganizer) rows.push('Lokalarrangør: ' + esc(m.localOrganizer));
  var h = rows.length ? '<p class="small muted">' + rows.join('<br>') + '</p>' : '';
  var link = srcLink(m);
  if (link) {
    h += '<div class="row" style="margin-top:6px"><a class="small" href="' + esc(link) + '" target="_blank" rel="noopener">Se på svømmetider.dk</a>' +
      '<button class="btn sm" id="btnUpdOpen" data-act="updOpen"' + (ui.upd && ui.upd.busy ? ' disabled' : '') + '>Hent nye startlister</button></div>';
    if (ui.upd && ui.upd.mid === m.id) h += viewSrcPanel(ui.upd, 'upd');
  }
  return h;
}
function srcPreviewHtml(d) {
  var x = d.meet || {}, rows = [];
  var dt = fmtRange(x.startDate, x.endDate);
  rows.push('Dato: ' + (dt ? esc(dt) : '–'));
  rows.push('Bassin: ' + (x.poolLength ? x.poolLength + ' m' : '–'));
  if (x.organizer) rows.push('Arrangør: ' + esc(x.organizer));
  if (x.localOrganizer) rows.push('Lokalarrangør: ' + esc(x.localOrganizer));
  if (x.venue && x.venue.name) rows.push('Sted: ' + esc(placeText(x.venue)));
  return '<h3 style="margin-top:12px">' + esc(x.name) + '</h3><p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
}
function srcCount(st) { return st.cands.filter(function (f, i) { return st.checked[i]; }).length; }
function srcFilesHtml(st, mode) {
  var h = '';
  if (st.cands.length) {
    h += '<h3 style="margin-top:12px">Startlister fundet (' + st.cands.length + ')</h3><p class="small muted">Vælg hvilke der skal hentes som afsnit:</p><div class="list">' +
      st.cands.map(function (f, i) {
        var id = 'srcF-' + mode + '-' + i;
        return '<label class="switch" for="' + id + '"' + '><input type="checkbox" id="' + id + '" data-chg="srcFile" data-mode="' + mode + '" data-i="' + i + '"' + (st.checked[i] ? ' checked' : '') + (st.busy ? ' disabled' : '') + '>' +
          '<span>' + esc(f.name) + (f.date ? ' <span class="small muted">· ' + esc(fmtIso(f.date)) + '</span>' : '') + '</span></label>';
      }).join('') + '</div>';
  } else {
    h += '<p class="small muted" style="margin-top:12px">' + (mode === 'nm'
      ? 'Startlisterne er ikke lagt op endnu – du kan hente dem senere.'
      : 'Ingen nye startlister er lagt op endnu.') + '</p>';
  }
  return h;
}
function srcStatusHtml(st) {
  var h = '';
  if (st.progress) h += '<p class="muted" style="margin-top:8px">' + esc(st.progress) + '</p>';
  if (st.error) h += '<div class="err">' + esc(st.error) + '</div>';
  st.errs.forEach(function (e) { h += '<div class="err">' + esc(e) + '</div>'; });
  return h;
}
function viewNewMeet() {
  var st = ui.nm, h = '<div class="panel" id="nmCard" style="margin-top:10px"><h3>Nyt stævne</h3>';
  if (st.done) {
    h += '<p style="margin-top:6px">Stævnet er oprettet' + (st.made ? ' med ' + st.made + ' afsnit' : '') + '. Nogle startlister kunne ikke hentes:</p>' + srcStatusHtml(st) +
      '<div class="row"><button class="btn" id="btnNmClose" data-act="nmCancel">Luk</button></div></div>';
    return h;
  }
  h += '<form data-form="nmFetch"><div class="field" style="margin-top:8px"><label for="nmUrl">Link til stævnet på svømmetider.dk</label>' +
    '<input type="text" id="nmUrl" data-input="nmUrl" inputmode="url" autocomplete="off" placeholder="https://svømmetider.dk/staevne/?13601/regionsmesterskaber_2026" value="' + esc(st.url) + '"' + (st.busy ? ' disabled' : '') + '></div>' +
    '<button class="btn primary" type="submit" id="btnNmFetch"' + (st.busy ? ' disabled' : '') + '>Hent stævne</button></form>';
  if (st.stage === 'lookup') h += '<p class="muted" style="margin-top:8px">Henter stævne…</p>';
  h += srcStatusHtml(st);
  if (st.data) {
    var n = srcCount(st);
    h += srcPreviewHtml(st.data) + srcFilesHtml(st, 'nm') +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="btnNmCreate" data-act="nmCreate"' + (st.busy ? ' disabled' : '') + '>' +
      (n > 0 ? 'Opret stævne og hent ' + n + ' afsnit' : 'Opret stævne') + '</button></div>';
  }
  h += '<div class="row" style="margin-top:12px"><button class="btn sm ghost" id="btnNmManual" data-act="nmManual"' + (st.busy ? ' disabled' : '') + '>Opret uden link (manuelt)</button>' +
    '<button class="btn sm ghost" id="btnNmCancel" data-act="nmCancel"' + (st.busy ? ' disabled' : '') + '>Annuller</button></div></div>';
  return h;
}
function viewSrcPanel(st, mode) {
  var h = '<div class="panel" id="updPanel" style="margin-top:10px"><h3>Hent nye startlister</h3>';
  if (st.stage === 'lookup') h += '<p class="muted">Henter stævne…</p>';
  h += srcStatusHtml(st);
  if (st.data && !st.done) {
    var n = srcCount(st);
    h += srcFilesHtml(st, mode);
    if (st.cands.length) h += '<div class="row" style="margin-top:12px"><button class="btn primary" id="btnUpdRun" data-act="updRun"' + (st.busy || !n ? ' disabled' : '') + '>Hent ' + n + ' som afsnit</button></div>';
  }
  if (st.done && !st.errs.length) h += '<p class="small muted">Færdig.</p>';
  h += '<div class="row" style="margin-top:8px"><button class="btn sm ghost" id="btnUpdClose" data-act="updClose"' + (st.busy ? ' disabled' : '') + '>Luk</button></div></div>';
  return h;
}
function viewAccess(m) {
  var h = '<section class="card" id="accCard"><h2>Adgang</h2><p class="small muted" style="margin-top:4px">Alle med adgang kan registrere, afstemme, importere og invitere andre. Kun ejeren kan slette stævnet.</p>';
  if (!m.access) h += '<p class="muted">' + (navigator.onLine ? 'Henter adgangslisten…' : 'Adgangslisten kræver net.') + '</p>';
  else {
    h += '<div class="list" style="margin-top:8px">' + m.access.map(function (a) {
      var rm = ui.rmAccess === a.email, nm = a.name || '';
      return '<div class="item" style="flex-wrap:wrap"><div class="grow" style="min-width:140px"><span class="t ow" style="display:block">' + esc(nm || a.email) + '</span>' +
        (nm ? '<span class="small muted ow">' + esc(a.email) + '</span>' : '') + '</div>' +
        (a.isOwner ? '<span class="pill acc">Ejer</span>' : '') + (a.pending ? '<span class="pill warn">Afventer login</span>' : '') +
        (a.isOwner ? '' : '<button class="btn sm ghost" data-act="rmAccAsk" data-email="' + esc(a.email) + '" aria-label="Fjern adgang for ' + esc(a.email) + '">Fjern</button>') +
        (rm ? '<div class="panel danger" style="width:100%"><p class="small">Fjern adgang for <b class="ow">' + esc(nm || a.email) + '</b>? Vedkommende kan ikke længere se stævnet.</p>' +
          '<div class="row"><button class="btn danger" id="btnRmGo" data-act="rmAccGo">Fjern adgang</button><button class="btn" id="btnRmCancel" data-act="rmAccCancel">Annuller</button></div></div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }
  h += '<form data-form="invite" class="row" style="margin-top:12px;align-items:flex-end" novalidate><div class="field grow" style="margin:0"><label for="inpInvite">Inviter e-mail</label>' +
    '<input type="email" id="inpInvite" data-input="invite" autocomplete="off" inputmode="email" autocapitalize="off" placeholder="navn@eksempel.dk" value="' + esc(ui.inviteEmail) + '"></div>' +
    '<button class="btn primary" id="btnInvite" type="submit"' + (ui.accBusy ? ' disabled' : '') + '>' + (ui.accBusy ? 'Sender…' : 'Inviter') + '</button></form>';
  if (ui.accErr) h += '<div class="err">' + esc(ui.accErr) + '</div>';
  return h + '</section>';
}
function viewShare(m) {
  if (m.archived) return '<section class="card" id="shareCard"><h2>Offentligt link</h2><p class="small muted" style="margin-top:4px">Arkiverede stævner kan ikke deles. Tag stævnet ud af arkivet for at slå det offentlige link til igen.</p></section>';
  var on = !!m.publicToken;
  var h = '<section class="card" id="shareCard"><h2>Offentligt link</h2><p class="small muted" style="margin-top:4px">Et link, der kun viser stævnets statistik (tal og grafer) – ingen navne, heats eller baner. Kan åbnes af alle uden login.</p>' +
    '<label class="switch" for="chkShare"><input type="checkbox" id="chkShare" data-chg="share"' + (on ? ' checked' : '') + (ui.shareBusy ? ' disabled' : '') + '><span>Del statistik offentligt</span></label>';
  if (on) {
    var url = shareUrl(m);
    h += '<div class="copy-row"><input type="text" id="shareUrl" readonly value="' + esc(url) + '" aria-label="Offentligt link"><button class="btn" id="btnCopy" data-act="copyLink">Kopiér</button></div>' +
      '<div class="row"><button class="btn sm" id="btnNewLink" data-act="newLinkAsk"' + (ui.shareBusy ? ' disabled' : '') + '>Lav nyt link</button>' +
      '<a class="btn sm ghost" id="lnkOpen" href="' + esc(url) + '" target="_blank" rel="noopener">Åbn</a></div>';
    if (ui.shareConfirm) h += '<div class="panel danger"><p class="small">Det nuværende link holder op med at virke. Alle, der har fået det, skal have det nye link.</p>' +
      '<div class="row"><button class="btn danger" id="btnNewLinkGo" data-act="newLinkGo">Lav nyt link</button><button class="btn" id="btnNewLinkCancel" data-act="newLinkCancel">Annuller</button></div></div>';
  }
  if (ui.shareErr) h += '<div class="err">' + esc(ui.shareErr) + '</div>';
  return h + '</section>';
}

/* ---------- handlinger: adgang og deling (kræver net) ---------- */
function needOnlineMeet(m) {
  if (unsynced(m)) return 'Stævnet er ikke sendt til serveren endnu. Vent til status viser "Synkroniseret".';
  return '';
}
async function inviteAccess() {
  var m = curMeet(); if (!m) return;
  var em = (ui.inviteEmail || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) { ui.accErr = 'Skriv en gyldig e-mail.'; renderView(); return; }
  var pre = needOnlineMeet(m); if (pre) { ui.accErr = pre; renderView(); return; }
  ui.accBusy = true; ui.accErr = ''; renderView();
  try {
    var r = await api('POST', 'meets/' + m.id + '/access', { email: em });
    m.access = r.access || m.access; ui.inviteEmail = ''; saveMeetsLocal();
    showToast('Invitation sendt til ' + em);
  } catch (e) { ui.accErr = errMsg(e); }
  ui.accBusy = false; renderView();
}
async function removeAccess() {
  var m = curMeet(), em = ui.rmAccess; if (!m || !em) return;
  ui.rmAccess = null; ui.accErr = '';
  try {
    var r = await api('DELETE', 'meets/' + m.id + '/access?email=' + encodeURIComponent(em));
    m.access = r.access || m.access; saveMeetsLocal();
    showToast('Adgang fjernet');
  } catch (e) { ui.accErr = errMsg(e); }
  renderView();
}
async function setArchived(on) {
  var m = curMeet(); if (!m) return;
  var pre = needOnlineMeet(m);
  if (pre) { ui.archErr = pre; renderView(); return; }
  var hadLink = !!m.publicToken;
  ui.archBusy = true; ui.archErr = ''; renderView();
  try {
    var r = await api('PUT', 'meets/' + m.id + '/archive', { archived: on });
    m.archived = !!(r.meet && r.meet.archived); m.publicToken = r.publicToken || null;
    saveMeetsLocal();
    if (on) { ui.showArch = true; showToast('Stævnet er arkiveret' + (hadLink ? ', og det offentlige link er slået fra' : '')); }
    else showToast('Stævnet er taget ud af arkivet');
  } catch (e) { ui.archErr = e && e.net ? 'Du skal have net for at arkivere.' : errMsg(e); }
  ui.archBusy = false; renderAll();
}
async function setShare(mode) {
  var m = curMeet(); if (!m) return;
  var pre = needOnlineMeet(m);
  if (pre) { ui.shareErr = pre; ui.shareConfirm = false; renderView(); return; }
  ui.shareBusy = true; ui.shareErr = ''; renderView();
  try {
    if (mode === 'off') { await api('DELETE', 'meets/' + m.id + '/share'); m.publicToken = null; }
    else { var r = await api('POST', 'meets/' + m.id + '/share'); m.publicToken = r.publicToken || null; }
    saveMeetsLocal();
  } catch (e) { ui.shareErr = errMsg(e); }
  ui.shareBusy = false; ui.shareConfirm = false; renderView();
}
function copyText(t) {
  function fallback() {
    var inp = $('#shareUrl'), ok = false;
    if (inp) { inp.focus(); inp.select(); try { inp.setSelectionRange(0, 99999); } catch (e) { /* ignore */ } }
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    showToast(ok ? 'Link kopieret' : 'Linket er markeret – kopiér det manuelt');
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { showToast('Link kopieret'); }, fallback);
  else fallback();
}

/* ---------- Admin ---------- */
async function loadAdmin() {
  ui.admin.loading = true; ui.admin.error = ''; renderView();
  try { var r = await api('GET', 'admin/users'); ui.admin.users = r.users || []; }
  catch (e) { ui.admin.error = errMsg(e); }
  ui.admin.loading = false;
  if (ui.tab === 'admin') renderView();
}
async function adminSet() {
  var a = ui.admin, id = a.confirmId; if (id == null) return;
  a.busy = true; a.error = ''; renderView();
  try {
    var r = await api('PUT', 'admin/users/' + encodeURIComponent(id), { isAdmin: !!a.confirmTo });
    a.users = r.users || a.users;
    if (user && String(id) === String(user.id)) {
      var me = (a.users || []).filter(function (u) { return String(u.id) === String(user.id); })[0];
      if (me) { user.isAdmin = !!me.isAdmin; LS.set('ss2.lastUser', JSON.stringify(user)); if (!user.isAdmin) { ui.tab = 'setup'; saveUi(); } }
    }
    showToast(a.confirmTo ? 'Administrator tilføjet' : 'Administrator fjernet');
  } catch (e) { a.error = e && e.error === 'last_admin' ? 'Der skal være mindst én administrator' : errMsg(e); }
  a.busy = false; a.confirmId = null; renderAll();
}
function viewAdmin() {
  var a = ui.admin, h = '<section class="card"><div class="row between"><h2>Brugere</h2><button class="btn sm" id="btnAdminReload" data-act="adminReload">Opdater</button></div>';
  if (a.error) h += '<div class="err">' + esc(a.error) + '</div>';
  if (a.loading && !a.users) h += '<p class="muted">Henter brugere…</p>';
  else if (a.users) {
    var admins = a.users.filter(function (u) { return u.isAdmin; }).length;
    if (a.confirmId != null) {
      var cu = a.users.filter(function (u) { return String(u.id) === String(a.confirmId); })[0];
      if (cu) h += '<div class="panel" id="adminConfirm"><p>' + (a.confirmTo ? 'Gøre <b>' : 'Fjerne administratorrollen fra <b>') + esc(cu.name || cu.email) + '</b>' + (a.confirmTo ? ' til administrator?' : '?') +
        (!a.confirmTo && user && String(cu.id) === String(user.id) ? ' Du mister selv adgang til administrationen.' : '') + '</p>' +
        '<div class="row"><button class="btn primary" id="btnAdminGo" data-act="adminGo"' + (a.busy ? ' disabled' : '') + '>Bekræft</button><button class="btn" id="btnAdminCancel" data-act="adminCancel">Annuller</button></div></div>';
    }
    /* Sortérbare kolonner: klik på overskriften; klik igen vender rækkefølgen */
    var srt = a.sort || (a.sort = { key: 'name', dir: 1 });
    var cols = [
      { key: 'name', label: 'Bruger', cls: 'l', title: 'Navn og e-mail' },
      { key: 'club', label: 'Klub', cls: 'l' },
      { key: 'role', label: 'Rolle', cls: 'l' },
      { key: 'created', label: 'Oprettet', cls: 'l nw' },
      { key: 'login', label: 'Sidst logget ind', cls: 'l nw' },
      { key: 'seen', label: 'Sidst aktiv', cls: 'l nw', title: 'Har åbnet eller brugt appen (opdateres højst hvert 10. minut)' },
      { key: 'meets', label: 'Stævner', cls: '' }
    ];
    /* dansk sortering (Æ, Ø, Å sidst), men "Aa" som A og ikke som Å – fx "Aarhus Swim" under A */
    var sk = function (s) { return String(s || '').toLowerCase().replace(/aa/g, 'a\u0001a'); };
    var val = function (u, k) {
      if (k === 'name') return sk(u.name || u.email);
      if (k === 'club') return sk(u.club);
      if (k === 'role') return u.isAdmin ? 0 : 1;
      if (k === 'created') return parseDt(u.createdAt) ? parseDt(u.createdAt).getTime() : 0;
      if (k === 'login') return parseDt(u.lastLoginAt) ? parseDt(u.lastLoginAt).getTime() : 0;
      if (k === 'seen') return parseDt(u.lastSeenAt) ? parseDt(u.lastSeenAt).getTime() : 0;
      return u.meetsCreated || 0;
    };
    var rows = a.users.slice().sort(function (x, y) {
      var p = val(x, srt.key), q = val(y, srt.key), c;
      if (typeof p === 'string') c = p.localeCompare(q, 'da'); else c = p - q;
      if (c === 0) c = val(x, 'name').localeCompare(val(y, 'name'), 'da');   /* ens værdi: sortér på navn */
      return c * srt.dir;
    });
    h += '<div class="tw"><table class="admin-users"><thead><tr>' + cols.map(function (c) {
      var on = srt.key === c.key;
      return '<th class="' + c.cls + '" aria-sort="' + (on ? (srt.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' +
        '<button class="th-sort" data-act="adminSort" data-key="' + c.key + '"' + (c.title ? ' title="' + esc(c.title) + '"' : '') + '>' + esc(c.label) +
        '<span class="sort-ind" aria-hidden="true">' + (on ? (srt.dir > 0 ? '▲' : '▼') : '') + '</span></button></th>';
    }).join('') + '<th></th></tr></thead><tbody>' +
      rows.map(function (u) {
        var last = u.isAdmin && admins <= 1;
        return '<tr><td class="l user-cell"><b>' + esc(u.name || '–') + '</b><span class="small muted">' + esc(u.email) + '</span></td><td class="l">' + esc(u.club || '–') + '</td>' +
          '<td class="l">' + (u.isAdmin ? '<span class="pill acc">Admin</span>' : '<span class="pill">Bruger</span>') + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.createdAt)) + '">' + esc(fmtDate(u.createdAt)) + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.lastLoginAt)) + '">' + esc(fmtRel(u.lastLoginAt)) + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.lastSeenAt)) + '">' + esc(fmtRel(u.lastSeenAt)) + '</td>' +
          '<td>' + (u.meetsCreated || 0) + '</td>' +
          '<td class="nw"><button class="btn sm" data-act="adminAsk" data-id="' + esc(u.id) + '" data-to="' + (u.isAdmin ? '0' : '1') + '"' + (last ? ' disabled title="Der skal være mindst én administrator"' : '') + '>' +
          (u.isAdmin ? 'Fjern administrator' : 'Gør til administrator') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  return h + '</section>';
}

/* ---------- Statistik ---------- */
function viewStats(width) {
  var m = curMeet();
  if (!m) return needMeet('Vælg eller opret et stævne først.');
  if (!m.sessions.length) return needMeet('Stævnet har ingen afsnit endnu.');
  if (ui.statScope !== 'all' && !m.sessions.some(function (s) { return s.id === ui.statScope; })) ui.statScope = 'all';
  var ids = ui.statScope === 'all' ? null : [ui.statScope];
  var h = '<div class="field"><label for="selScope">Visning</label><select id="selScope" data-chg="scope"><option value="all"' + (ui.statScope === 'all' ? ' selected' : '') + '>Hele stævnet</option>' +
    m.sessions.map(function (s) { return '<option value="' + esc(s.id) + '"' + (ui.statScope === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>';
  return h + SS.statsBody({ st: calcStats(m, ids), per: m.sessions.map(function (s) { return calcStats(m, [s.id]); }),
                            cats: m.sessions.map(function (s) { return s.name; }), el: m.electronicTiming, width: width,
                            scopeLabel: ids ? m.sessions.filter(function (s) { return s.id === ids[0]; })[0].name : '' });
}

function viewImport() {
  var im = ui.imp, p = im.parsed, h = '<section class="card" id="impCard"><h2>Tilføj afsnit</h2>';
  h += '<div class="field" style="margin-top:8px"><label for="impFile">PDF-startliste (Swimify)</label><input type="file" id="impFile" accept="application/pdf,.pdf" data-chg="impFile"></div>';
  h += '<div class="field"><label for="impUrl">Link til startliste</label><input type="text" id="impUrl" disabled placeholder="https://…"></div>' +
    '<p class="small muted">Import fra link er ikke understøttet endnu. Brug PDF eller indsæt tekst her.</p>';
  h += '<div class="field"><label for="impText">Eller indsæt tekst kopieret fra PDF\'en</label><textarea id="impText" data-input="impText" placeholder="Startliste&#10;Stævnenavn&#10;Løb 1, 50m Butterfly Damer Final 1 (4)&#10;…">' + esc(im.text || '') + '</textarea></div>' +
    '<button class="btn" id="btnParseText" data-act="impParseText">Læs tekst</button>';
  if (im.busy) h += '<p class="muted" style="margin-top:8px">Læser PDF…</p>';
  if (im.error) h += '<div class="err">' + esc(im.error) + '</div>';
  if (p) {
    var sw = 0, hs = 0; p.events.forEach(function (e) { sw += e.entries.length; hs += e.heats; });
    h += '<h3 style="margin-top:14px">Forhåndsvisning</h3><div class="kv">' +
      '<div><b>' + p.events.length + '</b><span>løb</span></div><div><b>' + hs + '</b><span>heats</span></div><div><b>' + sw + '</b><span>svømmere</span></div>' +
      '<div><b>' + (p.laneNumbers.length ? p.laneNumbers[0] + '–' + p.laneNumbers[p.laneNumbers.length - 1] : '–') + '</b><span>baner</span></div></div>' +
      '<p><b>' + esc(p.meetName || '(intet stævnenavn fundet)') + '</b><br><span class="muted small">' + esc(p.venue) + (p.poolLength ? ' · ' + p.poolLength + ' m' : '') + (p.dateText ? ' · ' + esc(p.dateText) : '') + '</span></p>';
    h += '<div class="field"><label for="impName">Navn på afsnit</label><input type="text" id="impName" data-input="impName" value="' + esc(im.name) + '"></div>' +
      '<div class="row"><button class="btn primary" id="btnImpSave" data-act="impSave">Gem afsnit</button><button class="btn ghost" id="btnImpCancel" data-act="impCancel">Annuller</button></div>';
  } else {
    h += '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnImpCancel" data-act="impCancel">Luk</button></div>';
  }
  return h + '</section>';
}
function setParsed(text, source) {
  var im = ui.imp || (ui.imp = {});
  im.busy = false; im.error = ''; im.source = source;
  var p;
  try { p = parseSwimifyText(text); } catch (e) { p = null; }
  if (!p || !p.events.length) { im.parsed = null; im.error = 'Fandt ingen løb i teksten. Tjek at det er en Swimify-startliste (linjer som "Løb 1, 50m Butterfly Damer Final 1 (4)").'; return; }
  im.parsed = p;
  var m = curMeet();
  im.name = 'Afsnit ' + ((m ? m.sessions.length : 0) + 1);
}

/* ---------- Afvikling ---------- */
function viewRun() {
  var m = curMeet();
  if (!m) return needMeet('Vælg eller opret et stævne først.');
  var s = curSession();
  if (!s) return needMeet('Stævnet har ingen afsnit endnu. Tilføj en startliste i Opsætning.');
  var ev = curEvent();
  var recs = liveRecs(m.id), cnt = {};
  recs.forEach(function (r) { cnt[r.eventId] = (cnt[r.eventId] || 0) + 1; });
  var h = sessionSelect('selSessionRun');
  h += '<div class="chips" id="evChips" role="group" aria-label="Løb">' + s.events.map(function (e) {
    return '<button class="ev-chip' + (evDone(m, e) ? ' done' : '') + (ev && e.id === ev.id ? ' act' : '') + '" data-act="selEvent" data-id="' + esc(e.id) + '" aria-label="Løb ' + e.number + (evDone(m, e) ? ' afsluttet' : '') + '">' +
      e.number + '<small>' + (evDone(m, e) ? 'afsluttet' : 'åben') + (cnt[e.id] ? ' · ' + cnt[e.id] : '') + '</small></button>';
  }).join('') + '</div>';
  if (!ev) return h + '<div class="card empty">Ingen løb i afsnittet.</div>';
  var idx = s.events.indexOf(ev), lanes = evLanes(ev, s, m);
  h += '<div class="card"><div class="ev-head"><button class="btn arrow" id="btnPrevEv" data-act="prevEv" aria-label="Forrige løb"' + (idx <= 0 ? ' disabled' : '') + '>&#8249;</button>' +
    '<div class="ev-title"><h2>Løb ' + ev.number + ' · ' + esc(evLabel(ev)) + '</h2><div>heat ' + ui.heat + '/' + ev.heats + (evDone(m, ev) ? ' · <span class="pill done">afsluttet</span>' : '') + '</div></div>' +
    '<button class="btn arrow" id="btnNextEv" data-act="nextEv" aria-label="Næste løb"' + (idx >= s.events.length - 1 ? ' disabled' : '') + '>&#8250;</button></div>';
  h += '<div class="seg" role="group" aria-label="Heat">';
  for (var i = 1; i <= ev.heats; i++) h += '<button data-act="selHeat" data-heat="' + i + '" aria-pressed="' + (i === ui.heat) + '">Heat ' + i + '</button>';
  h += '</div>';
  h += '<div class="lanes">' + lanes.map(function (ln) {
    var en = entryAt(ev, ui.heat, ln), rs = laneRecs(ev, ui.heat, ln);
    var badges = rs.map(function (r) { return '<span class="badge ' + r.type + '">' + esc(TYPES[r.type] ? TYPES[r.type].label : r.type) + (r.type === 'DSQ' && r.code ? ' ' + esc(r.code.replace('SW ', '')) : '') + (r.leg ? ' · ' + r.leg + '.sv' : '') + '</span>'; }).join('');
    return '<button class="lane' + (en ? '' : ' empty') + '" data-act="openLane" data-lane="' + ln + '" aria-label="Bane ' + ln + ' ' + (en ? esc(en.name) : 'tom') + '">' +
      '<span class="lane-no">' + ln + '</span><span class="lane-body">' +
      (en ? '<span class="lane-name">' + esc(en.name) + '</span><span class="lane-club">' + esc(en.club) + (en.birthYear ? ' · ' + en.birthYear : '') + '</span>' : '<span class="lane-name">Tom bane</span>') +
      (badges ? '<span class="badges">' + badges + '</span>' : '') + '</span></button>';
  }).join('') + '</div>';
  h += '<p class="small muted" id="laneHint" style="margin:-4px 0 12px">Tryk på en bane for at registrere DSQ eller DNS' +
    (m.electronicTiming ? ' eller el-tid: backuptid, manglende backuptid, spot-on, under 0,1 s eller &gt;0,3 s' : ' (el-tid slås til under Opsætning)') + '.</p>';
  h += evDone(m, ev)
    ? '<button class="btn" id="btnReopen" data-act="reopenEv">Genåbn løb</button>'
    : '<button class="btn primary" id="btnFinish" data-act="finishEv" style="width:100%">Afslut løb</button>';
  return h + '</div>';
}

/* ---------- Lane sheet / DSQ picker ---------- */
/* Når en dialog åbnes/skifter trin, eller lukkes, scrolles den ind i synsfeltet (og tilbage til toppen når den lukkes). */
var lastSheetKey = '';
function renderSheet() {
  renderSheetInner();
  var sh = ui.sheet, key = sh ? sh.kind + ':' + sh.step : '';
  if (key === lastSheetKey) return;
  var wasOpen = !!lastSheetKey;
  lastSheetKey = key;
  var target = sh ? $('#sheetRoot .sheet') : (wasOpen ? ($('#toastRoot').firstChild ? $('#toastRoot') : $('#app')) : null);
  if (target) { try { target.scrollIntoView({ block: 'start' }); } catch (e) { /* ignore */ } }
}
function renderSheetInner() {
  var root = $('#sheetRoot'), sh = ui.sheet;
  document.body.classList.toggle('lock', !!sh && ui.screen === 'app');
  if (!sh || ui.screen !== 'app') { root.innerHTML = ''; return; }
  var s = curSession(), ev = null;
  if (s) s.events.forEach(function (e) { if (e.id === sh.eventId) ev = e; });
  if (!ev) { ui.sheet = null; root.innerHTML = ''; document.body.classList.remove('lock'); return; }
  var en = entryAt(ev, sh.heat, sh.lane);
  var title = 'Bane ' + sh.lane + (en ? ' · ' + en.name : ' · tom bane');
  var h = '';
  if (sh.kind === 'lane') {
    var rs = laneRecs(ev, sh.heat, sh.lane), m = curMeet();
    var have = {}; rs.forEach(function (r) { have[r.type] = true; });
    h = '<div class="sheet-back" data-act="closeSheet" data-back="1"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="row between"><div class="grow"><h2>' + esc(title) + '</h2><div class="small muted">Løb ' + ev.number + ' · ' + esc(evLabel(ev)) + ' · heat ' + sh.heat + (en ? ' · ' + esc(en.club) : '') + '</div></div>' +
      '<button class="btn" id="btnSheetClose" data-act="closeSheet">Luk</button></div>';
    if (sh.step === 'backup') {
      h += '<h3 style="margin-top:14px">Årsag til backuptid</h3><div class="actions"><button class="btn" id="btnReasonPlade" data-act="backupReason" data-reason="Manglende pladetid">Manglende pladetid</button>' +
        '<button class="btn" id="btnReasonAndet" data-act="backupReason" data-reason="Andet">Andet</button></div>' +
        '<button class="btn ghost" id="btnBackupBack" data-act="laneMenu">Tilbage</button>';
    } else {
      if (!en) h += '<p class="note" id="emptyLaneNote">Tom bane – ingen svømmer på startlisten.</p>';
      h += '<div class="actions">';
      if (en) {
        h += '<button class="btn danger" id="btnDsq" data-act="dsqOpen"' + (have.DSQ ? ' disabled' : '') + '>DSQ' + (have.DSQ ? ' (registreret)' : '') + '</button>' +
          '<button class="btn" id="btnDns" data-act="laneDns"' + (have.DNS ? ' disabled' : '') + '>DNS' + (have.DNS ? ' (registreret)' : '') + '</button>';
      }
      /* El-tidstyperne udelukker hinanden: højst én af dem pr. bane i et heat */
      var elHave = EL_TYPES.filter(function (t) { return have[t]; })[0] || '';
      if (m.electronicTiming) {
        var elBtn = function (id, act, type, label) {
          return '<button class="btn" id="' + id + '" data-act="' + act + '"' + (act === 'laneAdd' ? ' data-type="' + type + '"' : '') +
            (elHave ? ' disabled' : '') + '>' + label + (elHave === type ? ' (registreret)' : '') + '</button>';
        };
        h += elBtn('btnBackup', 'backupOpen', 'BACKUP', 'Backuptid') + elBtn('btnNoBackup', 'laneAdd', 'NOBACKUP', 'Manglende backuptid') +
          elBtn('btnSpot', 'laneAdd', 'SPOTON', 'Spot-on') + elBtn('btnUnder01', 'laneAdd', 'UNDER01', 'Under 0,1 s') + elBtn('btnOver03', 'laneAdd', 'OVER03', '&gt;0,3 s');
      }
      h += '</div>';
      if (m.electronicTiming && elHave) h += '<p class="small muted" id="elExclNote">El-tidsvalgene udelukker hinanden. Slet den registrerede nedenfor for at vælge en anden.</p>';
      h += '<h3>Registreret på banen</h3>';
      if (!rs.length) h += '<p class="muted small">Ingen registreringer.</p>';
      else h += rs.map(function (r) {
        return '<div class="rec-row"><span class="badge ' + r.type + '">' + esc(TYPES[r.type].label) + '</span><span class="grow small">' + esc(recText(r)) + '</span>' +
          confirmBtn('delRec:' + r.id, 'Slet', 'delRec', 'ghost', 'data-id="' + esc(r.id) + '"') + '</div>';
      }).join('');
    }
    h += '</div></div>';
    root.innerHTML = h;
    var f = root.querySelector('.actions .btn:not([disabled])'); if (f && !sh.focused) { f.focus(); sh.focused = true; }
    return;
  }
  /* DSQ picker */
  var mm = curMeet();
  h = '<div class="sheet-back"><div class="sheet full" role="dialog" aria-modal="true" aria-label="Vælg diskkode">' +
    '<div class="sheet-top"><button class="btn" id="btnDqBack" data-act="' + (sh.step === 'meters' ? 'dqBack' : 'laneMenu') + '">&#8249; Tilbage</button>' +
    '<div class="grow"><b>DSQ · ' + esc(title) + '</b><div class="small muted">Løb ' + ev.number + ' · ' + esc(evLabel(ev)) + ' · heat ' + sh.heat + '</div></div>' +
    '<button class="btn" id="btnDqClose" data-act="closeSheet">Luk</button></div>';
  if (sh.step === 'meters') {
    var c = DQ_BY_CODE[sh.code], pl = poolLen(mm), relay = isRelay(ev);
    var n = Math.max(1, Math.round(legDist(ev) / pl)), base = relay && sh.leg ? (sh.leg - 1) * legDist(ev) : 0;
    var meters = sh.noMeters ? null : dqMeters(sh, pl, ev);
    h += '<div class="sheet-body"><div class="item sel"><b>' + esc(sh.code) + '</b><span class="grow">' + esc(c ? c.text : '') + '</span></div>';
    if (relay) {
      var legBtns = '';
      for (var g = 1; g <= ev.legs; g++) {
        legBtns += '<button data-act="dqLeg" data-leg="' + g + '" id="btnLeg' + g + '" aria-pressed="' + (sh.leg === g) + '"' + (legAllowed(sh.code, g) ? '' : ' disabled') + '>' + esc(legName(ev, g)) +
          '<span class="small" style="display:block;font-weight:400">' + ((g - 1) * legDist(ev)) + '–' + (g * legDist(ev)) + ' m</span></button>';
      }
      h += '<h3 style="margin-top:14px">Hvilken svømmer på holdet?</h3><div class="opt">' + legBtns + '</div>' +
        '<div class="field"><label for="dqSwimmer">Svømmerens navn <span class="muted small">(valgfrit)</span></label>' +
        '<input type="text" id="dqSwimmer" data-input="dqSwimmer" autocomplete="off" value="' + esc(sh.swimmer || '') + '"></div>';
    }
    if (sh.noMeters) {
      h += '<div class="row" style="margin-top:12px"><button class="btn danger" id="btnDqSave" data-act="dqSave"' + (relay && !sh.leg ? ' disabled' : '') + '>Gem DSQ</button></div></div>';
      h += '<div class="sheet-foot">Koder: World Aquatics svømmeregler + DSU Supplerende Stævnereglement (aug. 2026)</div></div></div>';
      root.innerHTML = h;
      return;
    }
    if (relay && !sh.leg) {
      h += '<p class="muted small">Vælg svømmer for at angive meter.</p></div>';
      h += '<div class="sheet-foot">Koder: World Aquatics svømmeregler + DSU Supplerende Stævnereglement (aug. 2026)</div></div></div>';
      root.innerHTML = h;
      return;
    }
    var opts = '';
    for (var L = 1; L <= n; L++) opts += '<button data-act="dqLen" data-len="' + L + '" aria-pressed="' + (sh.length === L) + '">' + L + '. længde (' + (base + (L - 1) * pl) + '–' + (base + L * pl) + ' m)</button>';
    h += '<h3 style="margin-top:14px">Hvilken længde' + (relay ? ' af ' + sh.leg + '. svømmers tur' : '') + '?</h3><div class="opt">' + opts + '</div>';
    if (sh.length) {
      var L1 = sh.length;
      var posList = [{ k: 'start', l: L1 === 1 ? (relay && sh.leg > 1 ? 'Skifte/udspring' : 'Start/udspring') : 'Efter vending' }, { k: '5', l: '~5 m' }, { k: 'mid', l: 'Midt' }, { k: 'pre', l: 'Før vending' }, { k: 'end', l: 'Vending/mål' }];
      h += '<h3>Hvor i længden?</h3><div class="opt">' + posList.map(function (p) {
        return '<button data-act="dqPos" data-pos="' + p.k + '" aria-pressed="' + (sh.pos === p.k) + '">' + p.l + '</button>';
      }).join('') + '</div>';
    }
    h += (meters != null ? '<div class="meters">ca. ' + meters + ' m</div>' : '') +
      '<div class="row"><button class="btn danger" id="btnDqSave" data-act="dqSave"' + (meters == null ? ' disabled' : '') + '>Gem DSQ</button>' +
      '<button class="btn" id="btnDqSkip" data-act="dqSkip">Spring over meter</button></div></div>';
  } else {
    /* Søgning er et valg: på mobil fylder tastaturet det meste, og listen er ofte hurtigere */
    h += '<div class="sheet-body">' + (sh.searchOpen
      ? '<div class="field"><label for="dqSearch">Søg kode eller tekst</label><div class="row" style="gap:8px">' +
        '<input type="search" id="dqSearch" class="grow" data-input="dqSearch" autocomplete="off" placeholder="fx vending, tyvstart, efb, 7.4" value="' + esc(sh.q || '') + '">' +
        '<button class="btn sm" id="btnDqSearchClose" data-act="dqSearchClose">Luk søgning</button></div></div>'
      : '<div class="row" style="margin-bottom:8px"><button class="btn sm" id="btnDqSearch" data-act="dqSearchOpen">&#128269; Søg kode eller tekst</button></div>') +
      '<div id="dqList">' + dqListHtml(sh, ev) + '</div></div>';
  }
  h += '<div class="sheet-foot">Koder: World Aquatics svømmeregler + DSU Supplerende Stævnereglement (aug. 2026)</div></div></div>';
  root.innerHTML = h;
  if (sh.step !== 'meters' && sh.focusSearch) { var q = $('#dqSearch'); if (q) q.focus({ preventScroll: true }); sh.focusSearch = false; sh.focused = true; }
  else if (sh.step !== 'meters' && !sh.focused) { var g1 = root.querySelector('.grp-h'); if (g1) g1.focus({ preventScroll: true }); sh.focused = true; }   /* fokus uden tastatur */
}
function dqMeters(sh, pl, ev) {
  if (!sh.length || !sh.pos) return null;
  var off = { start: 0, '5': 5, mid: Math.round(pl / 2), pre: pl - 5, end: pl }[sh.pos];
  var base = isRelay(ev) && sh.leg ? (sh.leg - 1) * legDist(ev) : 0;
  return base + (sh.length - 1) * pl + off;
}
/* ---- Holdkap: hvilken svømmer (tur) ---- */
var MEDLEY_RELAY_ORDER = ['ryg', 'bryst', 'butterfly', 'fri'];
/* Løbets baner fra startlisten; ældre importer uden 'lanes' bruger afsnittets/stævnets baner */
function evLanes(ev, s, m) {
  if (ev && ev.lanes && ev.lanes.length) return ev.lanes;
  return (s && s.laneNumbers && s.laneNumbers.length) ? s.laneNumbers : ((m && m.laneNumbers) || []);
}
function isRelay(ev) { return !!(ev && ev.relay && ev.legs > 1); }
function legDist(ev) { return isRelay(ev) ? ev.distance / ev.legs : ev.distance; }
function legName(ev, i) {
  var s = i + '. svømmer';
  if (isRelay(ev) && /medley/i.test(ev.stroke) && ev.legs === 4) s += ' · ' + MEDLEY_RELAY_ORDER[i - 1];
  return s;
}
function legAllowed(code, i) { return !((code === '10.4.4' || code === '10.4.5') && i === 1); }   /* skifte-koder: aldrig 1. svømmer */
function defaultLeg(c, ev) { return c && c.group === 'Start' ? 1 : (ev.legs === 1 ? 1 : null); }
function relayExtra(sh, ev) {
  if (!isRelay(ev)) return {};
  var o = { leg: sh.leg };
  var nm = String(sh.swimmer || '').trim();
  if (nm) o.swimmer = nm.slice(0, 80);
  return o;
}
function legText(r) {
  if (!r.leg) return '';
  return r.leg + '. svømmer' + (r.swimmer ? ' (' + r.swimmer + ')' : '');
}
function norm(s) {
  return String(s || '').toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}
/* Søgeord, der også matcher et synonym (fx "ej" = "ikke" som i "ej fortsat bevægelse") */
var SEARCH_SYN = { ej: ['ej', 'ikke'], ikke: ['ikke', 'ej'] };
function dqListHtml(sh, ev) {
  var toks = norm(sh.q).split(/\s+/).filter(Boolean), searching = toks.length > 0;
  var sg = STROKE_GROUP[ev.stroke] || '';
  var open = sh.open || (sh.open = {});
  var h = '', any = false;
  GROUPS.forEach(function (g) {
    var items = DQ_CODES.filter(function (c) {
      if (c.group !== g) return false;
      if (!searching) return true;
      var hay = norm(c.code + ' ' + c.group + ' ' + (c.area || '') + ' ' + c.text + ' ' + (c.kw || ''));
      return toks.every(function (t) { return (SEARCH_SYN[t] || [t]).some(function (w) { return hay.indexOf(w) !== -1; }); });
    });
    if (!items.length) return;
    any = true;
    var isOpen = searching || (open[g] !== undefined ? open[g] : (g === sg || (ev.relay && g === 'Holdkap')));
    h += '<div class="grp"><button class="grp-h" data-act="dqGroup" data-group="' + esc(g) + '" aria-expanded="' + isOpen + '"><span>' + esc(g) + ' <span class="muted small">(' + items.length + ')</span></span><span>' + (isOpen ? '&#9662;' : '&#9656;') + '</span></button>';
    if (isOpen) h += items.map(function (c) {
      return '<button class="code" data-act="dqPick" data-code="' + esc(c.code) + '"><b>' + esc(c.code) + '</b><span>' + esc(c.text) + (c.area ? '<span class="small muted" style="display:block">' + esc(c.area) + '</span>' : '') + '</span></button>';
    }).join('');
    h += '</div>';
  });
  return any ? h : '<p class="muted">Ingen koder matcher søgningen.</p>';
}

/* ---------- Afstemning ---------- */
function eventCounts(ev, recs) {
  var dns = 0, dsq = 0;
  recs.forEach(function (r) { if (r.eventId === ev.id) { if (r.type === 'DNS') dns++; else if (r.type === 'DSQ') dsq++; } });
  var sw = ev.entries.length;
  return { sw: sw, dns: dns, dsq: dsq, fin: sw - dns - dsq };
}
function viewRecon() {
  var m = curMeet();
  if (!m) return needMeet('Vælg eller opret et stævne først.');
  var s = curSession();
  if (!s) return needMeet('Stævnet har ingen afsnit endnu.');
  var recs = liveRecs(m.id);
  var tot = { sw: 0, dns: 0, dsq: 0, fin: 0 }, ok = 0;
  var rows = s.events.map(function (e) {
    var c = eventCounts(e, recs);
    tot.sw += c.sw; tot.dns += c.dns; tot.dsq += c.dsq; tot.fin += c.fin; if (evRecon(m, e)) ok++;
    if (evRecon(m, e) && !ui.showRecon) return '';   /* afstemte løb skjules, så man ikke skal scrolle forbi dem */
    var out = '<tr class="clk' + (c.fin < 0 ? ' bad' : '') + '" data-act="rowToggle" data-id="' + esc(e.id) + '"><td><b>' + e.number + '</b></td>' +
      '<td class="l">' + esc(evLabel(e)) + '<br><span class="pill' + (evDone(m, e) ? ' done' : '') + '">' + (evDone(m, e) ? 'Afsluttet' : 'Åben') + '</span></td>' +
      '<td>' + c.sw + '</td><td>' + c.dns + '</td><td>' + c.dsq + '</td><td><b>' + c.fin + '</b></td>' +
      '<td><button class="btn sm' + (evRecon(m, e) ? ' primary' : '') + '" data-act="reconToggle" data-id="' + esc(e.id) + '" aria-pressed="' + (!!evRecon(m, e)) + '" aria-label="Afstemt løb ' + e.number + '">' + (evRecon(m, e) ? 'Afstemt &#10003;' : 'Afstem') + '</button></td></tr>';
    if (ui.expandEv === e.id) {
      var rs = recs.filter(function (r) { return r.eventId === e.id; }).sort(function (a, b) { return a.heat - b.heat || a.lane - b.lane; });
      out += '<tr><td colspan="7" class="l" style="background:var(--surface2)">' +
        (rs.length ? rs.map(function (r) { return '<div class="rec-row"><span class="badge ' + r.type + '">' + esc(TYPES[r.type].label) + '</span><span class="small grow">Heat ' + r.heat + ', bane ' + r.lane + ' · ' + esc(swimmerName(e, r.heat, r.lane)) + ' · ' + esc(recText(r)) + '</span></div>'; }).join('') : '<p class="muted small">Ingen registreringer i dette løb.</p>') +
        '<button class="btn sm" style="margin-top:8px" data-act="gotoRun" data-id="' + esc(e.id) + '">Gå til løbet i Afvikling</button></td></tr>';
    }
    return out;
  }).join('');
  if (!rows && ok) rows = '<tr><td colspan="7" class="muted">Alle løb er afstemt.</td></tr>';
  return sessionSelect('selSessionRecon') +
    '<div class="card"><div class="row between"><h2>Afstemning</h2><span class="muted small">' + ok + ' af ' + s.events.length + ' løb afstemt</span></div>' +
    (ok ? '<div class="row" style="margin:4px 0 8px"><button class="btn sm" id="btnReconShow" data-act="reconShow" aria-pressed="' + !!ui.showRecon + '">' +
      (ui.showRecon ? 'Skjul afstemte løb' : 'Vis afstemte løb (' + ok + ')') + '</button></div>' : '') +
    '<div class="tw"><table><thead><tr><th>Løb</th><th class="l">Disciplin</th><th>Svøm.</th><th>DNS</th><th>DSQ</th><th>Gnm.</th><th>Afstemt</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td></td><td class="l">I alt</td><td>' + tot.sw + '</td><td>' + tot.dns + '</td><td>' + tot.dsq + '</td><td>' + tot.fin + '</td><td></td></tr></tfoot></table></div>' +
    '<p class="small muted" style="margin-top:8px">Svømmere = antal på startlisten (tomme baner tælles ikke). Gennemført = svømmere − DNS − DSQ. Tryk på en række for at se registreringerne. I alt tæller alle løb, også skjulte afstemte.</p></div>';
}

/* ---------- Statistik ---------- */
function calcStats(m, sessionIds) {
  var evMap = {};
  m.sessions.forEach(function (s) { s.events.forEach(function (e) { evMap[e.id] = e; }); });
  var st = { DSQ: 0, DNS: 0, BACKUP: 0, OVER03: 0, SPOTON: 0, UNDER01: 0, NOBACKUP: 0, backupPlade: 0, backupAndet: 0, byCode: {}, byGroup: {}, gender: { Damer: 0, Herrer: 0, Mix: 0 },
             entInd: 0, entRelay: 0, dnsInd: 0, dnsRelay: 0, dsqInd: 0, dsqRelay: 0 };
  /* Starter på startlisten: én pr. besat bane og heat (holdkap: ét pr. hold) */
  m.sessions.forEach(function (s) {
    if (sessionIds && sessionIds.indexOf(s.id) === -1) return;
    s.events.forEach(function (e) {
      var seen = {};
      (e.entries || []).forEach(function (x) { seen[x.heat + ':' + x.lane] = 1; });
      st[isRelay(e) ? 'entRelay' : 'entInd'] += Object.keys(seen).length;
    });
  });
  liveRecs(m.id).forEach(function (r) {
    if (sessionIds && sessionIds.indexOf(r.sessionId) === -1) return;
    if (!(r.type in st)) return;
    st[r.type]++;
    if (r.type === 'DNS' || r.type === 'DSQ') st[r.type.toLowerCase() + (isRelay(evMap[r.eventId]) ? 'Relay' : 'Ind')]++;
    if (r.type === 'BACKUP') { if (r.reason === 'Manglende pladetid') st.backupPlade++; else st.backupAndet++; }
    if (r.type === 'DSQ') {
      var ev = evMap[r.eventId], g = ev ? ev.gender : 'Mix';
      if (!(g in st.gender)) g = 'Mix';
      st.gender[g]++;
      var code = r.code || '(uden kode)';
      var bc = st.byCode[code] || (st.byCode[code] = { Damer: 0, Herrer: 0, Mix: 0, total: 0 });
      bc[g]++; bc.total++;
      var grp = DQ_BY_CODE[r.code] ? DQ_BY_CODE[r.code].group : 'Uden kode';
      var bg = st.byGroup[grp] || (st.byGroup[grp] = { Damer: 0, Herrer: 0, Mix: 0, total: 0 });
      bg[g]++; bg.total++;
    }
  });
  return st;
}

/* =====================================================================
   10. EVENTS
   ===================================================================== */
function resetMeetUi() { if (!(ui.upd && ui.upd.busy)) ui.upd = null; ui.delPanel = null; ui.archErr = ''; ui.rmAccess = null; ui.accErr = ''; ui.shareErr = ''; ui.shareConfirm = false; ui.inviteEmail = ''; }
function openMeet(id) {
  ui.meetId = id; ui.sessionId = null; ui.eventId = null; ui.imp = null; resetMeetUi(); saveUi();
  if (navigator.onLine && S.meets[id]) loadFull(id).then(function () { if (ui.meetId === id) onRemoteChange(); }, function () { /* ignorer */ });
}
function doAct(el) {
  var a = el.dataset.act, m = curMeet(), s = curSession(), ev = curEvent();
  if (el.dataset.confirm) {
    if (ui.confirmKey !== el.dataset.confirm) {
      ui.confirmKey = el.dataset.confirm;
      clearTimeout(doAct.t); doAct.t = setTimeout(function () { ui.confirmKey = null; renderAll(); }, 4000);
      renderAll(); return;
    }
    ui.confirmKey = null;
  }
  switch (a) {
    case 'tab':
      ui.tab = el.dataset.tab; ui.sheet = null; saveUi(); renderAll(); window.scrollTo(0, 0);   /* bane-panelet hører til Afvikling */
      if (ui.tab === 'admin') loadAdmin();
      return;
    case 'acctMenu': ui.menu = !ui.menu; ui.logoutAsk = false; ui.logoutErr = ''; renderAcct(); return;
    case 'editProfile': ui.menu = false; ui.profile = { name: user.name || '', club: user.club || '', busy: false, error: '', cancelable: true }; ui.screen = 'profile'; break;
    case 'profileCancel': ui.screen = 'app'; break;
    case 'logout': if (S.queue.length) { ui.logoutAsk = true; renderAcct(); } else doLogout(); return;
    case 'logoutGo': doLogout(); return;
    case 'logoutCancel': ui.logoutAsk = false; renderAcct(); return;
    case 'bootRetry': boot(); return;
    case 'loginBack': ui.login.step = 'email'; ui.login.error = ''; ui.login.devCode = ''; break;
    case 'loginResend': loginRequest(ui.login.email); return;
    case 'newMeet': ui.nm = ui.nm || newSt(); ui.imp = null; break;
    case 'nmCancel': if (ui.nm && !ui.nm.busy) ui.nm = null; break;
    case 'nmFetch': nmFetch(); return;
    case 'nmCreate': nmCreate(); return;
    case 'updOpen': updOpen(); return;
    case 'updRun': updRun(); return;
    case 'updClose': if (ui.upd && !ui.upd.busy) ui.upd = null; break;
    case 'nmManual': {
      ui.nm = null;
      var nm = { id: uid(), name: 'Nyt stævne', venue: '', poolLength: 25, electronicTiming: false, laneNumbers: [], sessions: [], createdAt: now(), updatedAt: now(),
                 ownerId: user.id, ownerName: user.name, isOwner: true, access: null, publicToken: null };
      S.meets[nm.id] = nm; S.records[nm.id] = {}; seqs[nm.id] = 0; touchMeet(nm);
      ui.meetId = nm.id; ui.sessionId = null; ui.imp = null; resetMeetUi(); saveUi(); break;
    }
    case 'selMeet': openMeet(el.dataset.id); break;
    case 'archToggle': ui.showArch = !ui.showArch; break;
    case 'archive': setArchived(true); return;
    case 'unarchive': setArchived(false); return;
    case 'delMeetAsk': ui.delPanel = m && m.isOwner !== false ? m.id : null; break;
    case 'delMeetCancel': ui.delPanel = null; break;
    case 'delMeetGo': {
      var dm = S.meets[ui.delPanel];
      if (dm && dm.isOwner !== false) { var did = dm.id; dropLocalMeet(did); enqueue('x:' + did); }
      resetMeetUi(); ui.meetId = null; ui.sessionId = null; ui.eventId = null; ui.imp = null; saveUi(); showToast('Stævnet er slettet'); break;
    }
    case 'rmAccAsk': ui.rmAccess = el.dataset.email; break;
    case 'rmAccCancel': ui.rmAccess = null; break;
    case 'rmAccGo': removeAccess(); return;
    case 'newLinkAsk': ui.shareConfirm = true; break;
    case 'newLinkCancel': ui.shareConfirm = false; break;
    case 'newLinkGo': setShare('new'); return;
    case 'copyLink': if (m && m.publicToken) copyText(shareUrl(m)); return;
    case 'adminReload': loadAdmin(); return;
    case 'adminSort': {
      var sk = el.dataset.key, so = ui.admin.sort || { key: 'name', dir: 1 };
      /* datoer og antal: nyeste/største først ved første klik; tekst: A–Å */
      ui.admin.sort = so.key === sk ? { key: sk, dir: -so.dir } : { key: sk, dir: (sk === 'created' || sk === 'login' || sk === 'seen' || sk === 'meets') ? -1 : 1 };
      break;
    }
    case 'adminAsk': ui.admin.confirmId = el.dataset.id; ui.admin.confirmTo = el.dataset.to === '1'; ui.admin.error = ''; break;
    case 'adminCancel': ui.admin.confirmId = null; break;
    case 'adminGo': adminSet(); return;
    case 'impOpen': ui.imp = { text: '', parsed: null, error: '', name: '', busy: false }; break;
    case 'impCancel': ui.imp = null; break;
    case 'impParseText': { var ta = $('#impText'); if (ta) ui.imp.text = ta.value; setParsed(ui.imp.text, 'tekst'); break; }
    case 'impSave': {
      if (!m || !ui.imp || !ui.imp.parsed) return;
      var ns = addSessionFromParsed(m, ui.imp.parsed, (ui.imp.name || '').trim() || ('Afsnit ' + (m.sessions.length + 1)), ui.imp.source || 'tekst');
      ui.sessionId = ns.id; ui.eventId = null; ui.imp = null; saveUi(); showToast('Afsnit gemt'); break;
    }
    case 'delSession': {
      if (!m) return;
      var sid = el.dataset.id;
      m.sessions = m.sessions.filter(function (x) { return x.id !== sid; });
      m._purge = m._purge || { sessions: [], records: [] }; m._purge.sessions.push(sid);
      var rr = S.records[m.id] || {};
      Object.keys(rr).forEach(function (k) { if (rr[k].sessionId === sid && !rr[k].deleted) { rr[k].deleted = true; saveRecord(rr[k]); } });
      touchMeet(m); if (ui.sessionId === sid) { ui.sessionId = null; ui.eventId = null; } break;
    }
    case 'selEvent': gotoEvent(el.dataset.id, 1); break;
    case 'prevEv': case 'nextEv': { if (!s || !ev) return; var ix = s.events.indexOf(ev) + (a === 'nextEv' ? 1 : -1); if (ix >= 0 && ix < s.events.length) gotoEvent(s.events[ix].id, 1); break; }
    case 'selHeat': ui.heat = parseInt(el.dataset.heat, 10); break;
    case 'finishEv': finishEvent(); break;
    case 'reopenEv': if (ev && m && s) setEvState(m, s, ev, 'status', 'open'); break;
    case 'openLane': ui.sheet = { kind: 'lane', step: 'menu', eventId: ev.id, heat: ui.heat, lane: parseInt(el.dataset.lane, 10) }; break;
    case 'closeSheet': closeSheet(); return;
    case 'laneMenu': ui.sheet.kind = 'lane'; ui.sheet.step = 'menu'; break;
    case 'laneDns': if (!entryAt(ev, ui.sheet.heat, ui.sheet.lane)) return; saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, 'DNS'); return;
    case 'laneAdd': if (elTaken(ev, ui.sheet.heat, ui.sheet.lane)) return; saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, el.dataset.type); return;
    case 'backupOpen': if (elTaken(ev, ui.sheet.heat, ui.sheet.lane)) return; ui.sheet.step = 'backup'; break;
    case 'backupReason': if (elTaken(ev, ui.sheet.heat, ui.sheet.lane)) return; saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, 'BACKUP', { reason: el.dataset.reason }); return;
    case 'delRec': { var rec = (S.records[ui.meetId] || {})[el.dataset.id]; if (rec) removeRecord(rec); break; }
    case 'dsqOpen': if (!entryAt(ev, ui.sheet.heat, ui.sheet.lane)) return; ui.sheet = { kind: 'dsq', step: 'code', eventId: ui.sheet.eventId, heat: ui.sheet.heat, lane: ui.sheet.lane, q: '', open: {} }; break;
    case 'dqSearchOpen': ui.sheet.searchOpen = true; ui.sheet.focusSearch = true; renderSheet(); return;
    case 'dqSearchClose': ui.sheet.searchOpen = false; ui.sheet.q = ''; renderSheet(); return;
    case 'dqGroup': { var o = ui.sheet.open, g = el.dataset.group; var def = (STROKE_GROUP[ev.stroke] === g) || (ev.relay && g === 'Holdkap'); var cur = o[g] !== undefined ? o[g] : def; o[g] = !cur; var L = $('#dqList'); if (L) L.innerHTML = dqListHtml(ui.sheet, ev); return; }
    case 'dqPick': {
      var code = DQ_BY_CODE[el.dataset.code];
      ui.sheet.code = code.code;
      if (code.noMeters && !isRelay(ev)) { saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, 'DSQ', { code: code.code, meters: null }); return; }
      ui.sheet.step = 'meters'; ui.sheet.length = null; ui.sheet.pos = null;
      ui.sheet.noMeters = !!code.noMeters; ui.sheet.swimmer = ui.sheet.swimmer || '';
      ui.sheet.leg = isRelay(ev) ? defaultLeg(code, ev) : null;
      break;
    }
    case 'dqBack': ui.sheet.step = 'code'; ui.sheet.focused = false; break;
    case 'dqLeg': ui.sheet.leg = parseInt(el.dataset.leg, 10); ui.sheet.length = null; ui.sheet.pos = null; break;
    case 'dqLen': ui.sheet.length = parseInt(el.dataset.len, 10); break;
    case 'dqPos': ui.sheet.pos = el.dataset.pos; break;
    case 'dqSave': {
      if (isRelay(ev) && !ui.sheet.leg) return;
      var mt = ui.sheet.noMeters ? null : dqMeters(ui.sheet, poolLen(m), ev);
      if (mt == null && !ui.sheet.noMeters) return;
      saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, 'DSQ', Object.assign({ code: ui.sheet.code, meters: mt, length: ui.sheet.noMeters ? null : ui.sheet.length }, relayExtra(ui.sheet, ev)));
      return;
    }
    case 'dqSkip': if (isRelay(ev) && !ui.sheet.leg) return; saveAndToast(ev, ui.sheet.heat, ui.sheet.lane, 'DSQ', Object.assign({ code: ui.sheet.code, meters: null }, relayExtra(ui.sheet, ev))); return;
    case 'reconToggle': {
      var e2 = s.events.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (!e2) return;
      var on = !evRecon(m, e2);
      setEvState(m, s, e2, 'reconciled', on);
      if (on) {
        if (ui.expandEv === e2.id) ui.expandEv = null;   /* luk løbet sammen */
        if (!ui.showRecon) showToast('Løb ' + e2.number + ' er afstemt og skjult', function () { setEvState(m, s, e2, 'reconciled', false); renderAll(); });
      }
      break;
    }
    case 'reconShow': ui.showRecon = !ui.showRecon; break;
    case 'rowToggle': ui.expandEv = ui.expandEv === el.dataset.id ? null : el.dataset.id; break;
    case 'gotoRun': gotoEvent(el.dataset.id, 1); ui.tab = 'run'; saveUi(); window.scrollTo(0, 0); break;
    case 'undo': { var root = $('#toastRoot'); if (root._undo) { var fn = root._undo; root._undo = null; root.innerHTML = ''; fn(); } return; }
    default: return;
  }
  renderAll();
}
document.addEventListener('click', function (e) {
  if (ui.menu && !e.target.closest('#acct')) { ui.menu = false; ui.logoutAsk = false; renderAcct(); }
  var el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.dataset.back) { if (e.target !== el) return; }  /* backdrop click only */
  if (el.tagName === 'TR' && e.target.closest('button')) return;
  doAct(el);
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    if (ui.menu) { ui.menu = false; renderAcct(); }
    else if (ui.sheet) closeSheet();
  }
});
document.addEventListener('submit', function (e) {
  var f = e.target, k = f.dataset && f.dataset.form;
  if (!k) return;
  e.preventDefault();
  if (k === 'loginEmail') {
    var em = (ui.login.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { ui.login.error = 'Skriv en gyldig e-mail.'; renderView(); return; }
    loginRequest(em);
  } else if (k === 'loginCode') {
    var c = (ui.login.code || '').replace(/\D/g, '');
    if (c.length !== 6) { ui.login.error = 'Koden har 6 cifre.'; renderView(); return; }
    loginVerify(c);
  } else if (k === 'profile') saveProfile();
  else if (k === 'invite') inviteAccess();
  else if (k === 'nmFetch') nmFetch();
});
document.addEventListener('input', function (e) {
  var t = e.target, k = t.dataset && t.dataset.input;
  if (!k) return;
  if (k === 'nmUrl' && ui.nm) ui.nm.url = t.value;
  else if (k === 'impText' && ui.imp) ui.imp.text = t.value;
  else if (k === 'impName' && ui.imp) ui.imp.name = t.value;
  else if (k === 'dqSwimmer' && ui.sheet) ui.sheet.swimmer = t.value;
  else if (k === 'loginEmail') ui.login.email = t.value;
  else if (k === 'loginCode') { var d = t.value.replace(/\D/g, '').slice(0, 6); if (d !== t.value) t.value = d; ui.login.code = d; }
  else if (k === 'profName') ui.profile.name = t.value;
  else if (k === 'profClub') ui.profile.club = t.value;
  else if (k === 'invite') ui.inviteEmail = t.value;
  else if (k === 'dqSearch' && ui.sheet) {
    ui.sheet.q = t.value;
    var ev = curEvent(), L = $('#dqList'); if (ev && L) L.innerHTML = dqListHtml(ui.sheet, ev);
  }
});
document.addEventListener('change', function (e) {
  var t = e.target, k = t.dataset && t.dataset.chg, m = curMeet();
  if (!k) return;
  if (k === 'meetName' && m) { m.name = t.value.trim() || 'Nyt stævne'; touchMeet(m); }
  else if (k === 'pool' && m) { m.poolLength = parseInt(t.value, 10); touchMeet(m); }
  else if (k === 'el' && m) { m.electronicTiming = t.checked; touchMeet(m); }
  else if (k === 'sessName' && m) { m.sessions.forEach(function (s) { if (s.id === t.dataset.id) s.name = t.value.trim() || s.name; }); touchMeet(m); }
  else if (k === 'session') { ui.sessionId = t.value; ui.eventId = null; ui.heat = 1; saveUi(); }
  else if (k === 'scope') { ui.statScope = t.value; saveUi(); }
  else if (k === 'share') { setShare(t.checked ? 'on' : 'off'); return; }
  else if (k === 'srcFile') {
    var sst = t.dataset.mode === 'upd' ? ui.upd : ui.nm;
    if (sst && !sst.busy) sst.checked[parseInt(t.dataset.i, 10)] = t.checked;
  }
  else if (k === 'impFile') {
    var f = t.files && t.files[0]; if (!f) return;
    ui.imp.busy = true; ui.imp.error = ''; ui.imp.parsed = null; renderView();
    var fr = new FileReader();
    fr.onerror = function () { ui.imp.busy = false; ui.imp.error = 'Kunne ikke læse filen.'; renderView(); };
    fr.onload = function () {
      extractPdfText(fr.result).then(function (txt) {
        ui.imp.text = txt; setParsed(txt, 'pdf');
        if (ui.imp.error) ui.imp.error += ' Du kan også prøve at indsætte teksten fra PDF\'en nedenfor.';
        renderView();
      }).catch(function (err) {
        ui.imp.busy = false; ui.imp.error = 'PDF\'en kunne ikke læses (' + (err && err.message ? err.message : 'ukendt fejl') + '). Indsæt i stedet teksten kopieret fra PDF\'en.'; renderView();
      });
    };
    fr.readAsArrayBuffer(f);
    return;
  }
  else return;
  renderAll();
});
var rsz = null;
window.addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(function () { if (ui.screen === 'app' && ui.tab === 'stats') renderView(); }, 200); });
window.addEventListener('online', function () { updateChip(); flush(); refreshMeets(true); pollChanges(); });
window.addEventListener('offline', updateChip);

/* =====================================================================
   11. INIT
   ===================================================================== */
if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* ignore */ }); });
}
renderAll();
boot();
})();
