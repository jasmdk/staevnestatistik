/* Stævnestatistik – appen (index.html): visninger og handlinger. Bruger window.SS (shared.js) og de delte moduler i ../ss-shared/js (SSUtil, SSStorage, SSParser, SSCore, SSSources) */
(function () {
'use strict';
var SS = window.SS, esc = SS.esc, DQ_CODES = SS.DQ_CODES, DQ_BY_CODE = SS.DQ_BY_CODE, GROUPS = SS.GROUPS;
/* Sprog: al brugerrettet tekst slås op lazily ved visning (ordbog: js/lang.js, nøgler 'st.*') */
function t(k, v) { return SSI18n.t(k, v); }
function tn(k, n, v) { return SSI18n.tn(k, n, v); }

/* ---- Swimify start-list text parser: ss-shared/js/parser.js ---- */
var parseSwimifyText = SSParser.parseSwimifyText;
var SL = SSStartlist;

var TYPES = {
  DSQ: { el: false }, DNS: { el: false }, BACKUP: { el: true }, OVER03: { el: true }, SPOTON: { el: true }, UNDER01: { el: true }, NOBACKUP: { el: true }
};
/* i18n-dyn: st.type.DSQ st.type.DNS st.type.BACKUP st.type.OVER03 st.type.SPOTON st.type.UNDER01 st.type.NOBACKUP */
function typeLabel(ty) { return TYPES[ty] ? t('st.type.' + ty) : ty; }
/* El-tidstyperne udelukker hinanden: højst én pr. bane i et heat (håndhæves også af serveren) */
var EL_TYPES = ['BACKUP', 'NOBACKUP', 'SPOTON', 'UNDER01', 'OVER03'];
var STROKE_GROUP = { 'Butterfly': 'Butterfly', 'Rygsvømning': 'Ryg', 'Brystsvømning': 'Bryst', 'Frisvømning': 'Fri', 'Medley': 'Medley' };
/* Parsede svømmeart/køn vises oversat, når de er kendte; ukendte vises uændret */
var STROKE_KEY = { 'Butterfly': 'fly', 'Rygsvømning': 'back', 'Brystsvømning': 'breast', 'Frisvømning': 'free', 'Medley': 'medley' };
var GENDER_KEY = { 'Damer': 'f', 'Herrer': 'm', 'Mix': 'x' };
/* i18n-dyn: st.stroke.fly st.stroke.back st.stroke.breast st.stroke.free st.stroke.medley */
function strokeLabel(s) { return STROKE_KEY[s] ? t('st.stroke.' + STROKE_KEY[s]) : s; }
/* i18n-dyn: st.gender.f st.gender.m st.gender.x */
function genderLabel(g) { return GENDER_KEY[g] ? t('st.gender.' + GENDER_KEY[g]) : g; }
function dqTxt(c) { return c ? ((SS.dqText && SS.dqText(c.code)) || c.text) : ''; }
function dqGrp(g) { return (SS.dqGroup && SS.dqGroup(g)) || g; }
function isDefaultMeetName(n) {
  var d = SSI18n.dict;
  return !n || n === t('st.meets.newName') || n === d.da['st.meets.newName'] || n === d.en['st.meets.newName'];
}
/* Statiske tekster i index.html (data-i18n / data-i18n-aria / data-i18n-title) og dokumenttitel */
function applyStatic() {
  document.title = t('st.shell.title');
  var each = function (sel, fn) { [].forEach.call(document.querySelectorAll(sel), fn); };
  var md = document.querySelector('meta[name="description"]'); if (md) md.setAttribute('content', t('st.shell.desc'));
  var at = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (at) at.setAttribute('content', t('st.shell.title'));
  each('[data-i18n]', function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
  each('[data-i18n-aria]', function (n) { n.setAttribute('aria-label', t(n.getAttribute('data-i18n-aria'))); });
  each('[data-i18n-title]', function (n) { n.setAttribute('title', t(n.getAttribute('data-i18n-title'))); });
}
/* DA | EN-vælger (login, profil, kontomenu) */
function langSwitchHtml(id) {
  var cur = SSI18n.getLang();
  return '<div class="seg langsw" id="' + id + '" role="group" aria-label="' + esc(t('ss.lang.switch')) + '">' +
    '<button type="button" data-act="setLang" data-lang="da" lang="da" aria-pressed="' + (cur === 'da') + '" title="' + esc(t('ss.lang.da')) + '">DA</button>' +
    '<button type="button" data-act="setLang" data-lang="en" lang="en" aria-pressed="' + (cur === 'en') + '" title="' + esc(t('ss.lang.en')) + '">EN</button></div>';
}

/* =====================================================================
   3. STATE / STORAGE (localStorage-cache pr. bruger)
   ===================================================================== */
var store = SSStorage.local();   /* localStorage-adapter: nøgler 'ss2.<bruger>.<navn>' */
var ui = { screen: 'boot', tab: 'setup', meetId: null, sessionId: null, eventId: null, heat: 1, imp: null, nm: null, upd: null, sheet: null,
           confirmKey: null, statScope: 'all', expandEv: null, showRecon: false, bootError: '',
           login: { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' },
           profile: { name: '', club: '', busy: false, error: '', cancelable: false },
           menu: false, logoutAsk: false, logoutErr: '',
           delPanel: null, rmAccess: null, inviteEmail: '', accErr: '', accBusy: false,
           shareConfirm: false, shareBusy: false, shareErr: '',
           admin: { users: null, loading: false, error: '', confirmId: null, confirmTo: false, busy: false } };

var U = window.SSUtil;
var now = U.now, uid = U.uid, clone = U.clone, errMsg = U.errMsg, parseDt = U.parseDt, fmtDate = U.fmtDate, fmtDateTime = U.fmtDateTime, fmtRel = U.fmtRel, fmtRange = U.fmtRange, fmtIso = U.fmtIso;
function $(s, r) { return (r || document).querySelector(s); }

/* Delt kerne (ss-shared/js/core.js): API-klient, login, lager pr. bruger og synkronisering. Al visning sker via hooks herfra. */
var core = SSCore.create({
  app: 'stats', storage: store, keyPrefix: 'ss2', apiBase: 'api/',
  onStatus: function () { updateChip(); },
  onToast: function (t) { showToast(t); },
  onAuthLost: function () { onAuthLost(); },
  onRemoteChange: function () { onRemoteChange(); },
  onMeetLoaded: function (id) { if (ui.meetId === id) onRemoteChange(); },
  onMeetsRefreshed: function (before) {
    ensureSelection();
    if (ui.sheet && !curMeet()) ui.sheet = null;
    if (ui.meetId !== before) saveUi();
    onRemoteChange();
  },
  onPulled: function () { ensureSelection(); renderAll(); },
  onMeetDeleted: function () { ensureSelection(); saveUi(); renderAll(); showToast(t('st.toast.deletedByOther')); },
  onConflict: function (key, e) { if (e.error === 'el_taken') { elRejected(key, e); return true; } return false; },
  isReady: function () { return ui.screen === 'app'; },
  activeMeetId: function () { return ui.meetId; }
});
var S = core.S, api = core.api, K = core.K;
var saveMeetsLocal = core.saveMeetsLocal, saveRecsLocal = core.saveRecsLocal, enqueue = core.enqueue, touchMeet = core.touchMeet, saveRecord = core.saveRecord;
var flush = core.flush, loadFull = core.loadFull, dropLocalMeet = core.dropLocalMeet, pollChanges = core.pollChanges, refreshMeets = core.refreshMeets, startSync = core.startSync;
/* Kilde til stævneimport (svømmetider.dk) */
var svm = SSSources.register(SSSources.svommetider(core));

function saveUi() {
  if (core.user) store.set(K('ui'), JSON.stringify({ tab: ui.tab, meetId: ui.meetId, sessionId: ui.sessionId, statScope: ui.statScope }));
}
function resetUi() {
  ui.meetId = null; ui.sessionId = null; ui.eventId = null; ui.imp = null; ui.sheet = null; ui.tab = 'setup'; ui.statScope = 'all';
  ui.delPanel = null; ui.rmAccess = null; ui.admin = { users: null, loading: false, error: '', confirmId: null, confirmTo: false, busy: false };
}
function resetState() { core.resetState(); resetUi(); }
function loadAll() {
  resetState();
  core.loadStored();
  var u = store.get(K('ui'));
  if (u) {
    try {
      var uo = JSON.parse(u);
      ui.tab = uo.tab || 'setup'; ui.meetId = uo.meetId || null; ui.sessionId = uo.sessionId || null; ui.statScope = uo.statScope || 'all';
    } catch (e) { /* ignore */ }
  }
  if (ui.tab === 'admin' && !(core.user && core.user.isAdmin)) ui.tab = 'setup';
}
function liveMeets() {
  return Object.keys(S.meets).map(function (id) { return S.meets[id]; })
    .filter(function (m) { return !m.deleted; })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
}
function curMeet() { return ui.meetId && S.meets[ui.meetId] && !S.meets[ui.meetId].deleted ? S.meets[ui.meetId] : null; }
/* Deltagerliste-afsnit (kind 'entries', fra Stævneplan) har ingen heat/baner: de kan ikke vælges til registrering og tæller ikke med i statistikken */
function regular(s) { return !!s && s.kind !== 'entries'; }
function curSession() {
  var m = curMeet(); if (!m) return null;
  for (var i = 0; i < m.sessions.length; i++) if (m.sessions[i].id === ui.sessionId && regular(m.sessions[i])) return m.sessions[i];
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
  if (!curSession()) { var rs0 = m.sessions.filter(regular); ui.sessionId = rs0.length ? rs0[0].id : null; ui.eventId = null; }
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
  return d + ' ' + strokeLabel(e.stroke) + ' ' + genderLabel(e.gender);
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
   4. SYNC-HOOKS (selve API-klienten og køen ligger i ss-shared/js/core.js)
   ===================================================================== */
function updateChip() {
  var c = $('#syncChip'); if (!c) return;
  var txt, cls = 'chip';
  if (core.F.authLost) { txt = t('st.chip.relogin'); cls += ' warn'; }
  else if (core.F.syncErr) { txt = t('st.chip.syncError'); cls += ' warn'; }
  else if (!navigator.onLine || core.F.netDown) { if (S.queue.length) { txt = t('st.chip.waiting'); cls += ' warn'; } else txt = t('st.chip.offline'); }
  else if (S.queue.length || core.F.flushing) { txt = t('st.chip.waiting'); cls += ' warn'; }
  else { txt = t('st.chip.synced'); cls += ' ok'; }
  c.textContent = txt; c.className = cls;
}
/* kaldes af kernen én gang, når serveren svarer 401 (kernen har sat core.F.authLost) */
function onAuthLost() {
  ui.screen = 'login';
  ui.login = { step: 'email', email: core.user ? core.user.email : '', code: '', busy: false, error: t('st.login.loggedOut'), devCode: '' };
  ui.menu = false;
  renderAll();
}

/* En anden enhed nåede at gemme en el-tidsregistrering på samme bane: fjern vores (den kom aldrig på serveren) og hent deres. */
function elRejected(key, e) {
  var p = key.split(':'), recs = S.records[p[1]] || {}, r = recs[p[2]];
  if (r) {
    delete recs[p[2]]; saveRecsLocal(p[1]);
    var lb = function (ty) { return TYPES[ty] ? typeLabel(ty).toLowerCase() : ''; };
    var mine = lb(r.type) || r.type, theirs = lb(e.data && e.data.type) || t('st.toast.elOther');
    showToast(t('st.toast.elRejected', { lane: r.lane, heat: r.heat, mine: mine, theirs: theirs }));
  }
  setTimeout(function () { pollChanges(); renderAll(); }, 0);
}

function onRemoteChange() {
  ensureSelection();
  renderHeader();
  var ae = document.activeElement, v = $('#view');
  if (!(ae && v && v.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) renderView();
  if (ui.sheet && ui.sheet.kind === 'lane') renderSheet();
}

core.installTimers();

/* =====================================================================
   4b. LOGIN, PROFIL, LOG UD
   ===================================================================== */
function setUser(u, offline) {
  if (core.setUser(u, offline)) loadAll();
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
    setUser(await core.me(), false);
  } catch (e) {
    if (e && e.status === 401) {
      ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' };
      renderAll();
    } else if (e && e.net) {
      var cached = core.cachedUser();
      if (cached) { setUser(cached, true); }
      else { ui.screen = 'boot'; ui.bootError = t('st.boot.noNet'); renderAll(); }
    } else { ui.screen = 'boot'; ui.bootError = errMsg(e); renderAll(); }
  }
}
async function loginRequest(email) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try {
    var r = await core.loginRequest(email);
    ui.login.step = 'code'; ui.login.email = email; ui.login.code = ''; ui.login.devCode = r.devCode ? String(r.devCode) : '';
  } catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function loginVerify(code) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try {
    var u = await core.loginVerify(ui.login.email, code);
    ui.login.busy = false;
    setUser(u, false);
    return;
  } catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function saveProfile() {
  var p = ui.profile, name = (p.name || '').trim(), club = (p.club || '').trim();
  if (!name || !club) { p.error = t('st.profile.fill'); renderView(); return; }
  p.busy = true; p.error = ''; renderView();
  try {
    await core.saveProfile(name, club);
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
  try { await core.logout(); }
  catch (e) {
    if (!(e && e.status === 401)) { ui.logoutErr = e && e.net ? t('st.menu.logoutNeedsNet') : errMsg(e); ui.logoutAsk = false; renderHeader(); return; }
  }
  core.clearSession(); resetUi();
  ui.menu = false; ui.logoutAsk = false;
  ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' };
  renderAll();
}


/* =====================================================================
   6. ACTIONS (data mutations)
   ===================================================================== */
function newMeetObj(name) {
  return { id: uid(), name: name || t('st.meets.newName'), venue: '', poolLength: 25, electronicTiming: false,
           laneNumbers: [], sessions: [], createdAt: now(), updatedAt: now() };
}
function addSessionFromParsed(m, parsed, name, source) {
  var s = { id: uid(), name: name, date: parsed.dateText || '', order: m.sessions.length + 1, currentEventId: null,
            importedFrom: source, laneNumbers: parsed.laneNumbers.slice(), events: [] };
  parsed.events.forEach(function (e) {
    s.events.push({ id: uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender,
                    relay: e.relay, round: e.round || undefined, roundLabel: e.roundLabel || undefined, heats: e.heats, lanes: (e.lanes || []).slice(), heatTimes: Object.assign({}, e.heatTimes || {}),
                    entries: e.entries.map(function (x) { return Object.assign({}, x); }) });
  });
  if (parsed.date) s.dateIso = parsed.date;   /* s.date er den løse tekst fra startlisten; dateIso er ÅÅÅÅ-MM-DD */
  s.currentEventId = s.events.length ? s.events[0].id : null;
  m.sessions.push(s);
  if (isDefaultMeetName(m.name)) m.name = parsed.meetName || m.name;
  if (!m.venue) m.venue = parsed.venue || '';
  if (m.sessions.length === 1 && parsed.poolLength) m.poolLength = parsed.poolLength;
  var lanes = {}; (m.laneNumbers || []).concat(parsed.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  touchMeet(m);
  return s;
}
/* ---------- Import fra svømmetider.dk (API.md "Import fra svømmetider.dk") ---------- */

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
function startlistCands(d, m, withHave) {
  var have = {};
  if (m) m.sessions.forEach(function (s) { if (s.sourceFile) have[s.sourceFile] = 1; });
  var all = sortStartlists((d.files || []).filter(function (f) { return f.type === 'Startliste'; }));
  var fresh = all.filter(function (f) { return !have[fileKey(f)]; });
  if (!withHave) return fresh;
  /* allerede hentede kan hentes igen (fx hvis arrangøren har rettet listen): de foreslås som opdatering af afsnittet */
  return fresh.concat(all.filter(function (f) { return have[fileKey(f)]; }).map(function (f) { return Object.assign({}, f, { _have: true }); }));
}
function changeLines(ch) {
  var l = [];
  if (ch.moved.length) l.push(tn('st.chg.moved', ch.moved.length));
  if (ch.addedStarts.length) l.push(tn('st.chg.added', ch.addedStarts.length));
  if (ch.removedStarts.length) l.push(tn('st.chg.removed', ch.removedStarts.length));
  if (ch.addedEvents.length) l.push(tn('st.chg.addedEv', ch.addedEvents.length, { list: ch.addedEvents.map(function (e) { return e.number; }).join(', ') }));
  if (ch.removedEvents.length) l.push(tn('st.chg.removedEv', ch.removedEvents.length, { list: ch.removedEvents.map(function (e) { return e.number; }).join(', ') }));
  if (ch.timeChanges) l.push(tn('st.chg.times', ch.timeChanges));
  return l.length ? l : [t('st.chg.none')];
}
function conflictLines(cf) {
  return cf.map(function (c) {
    var what = c.reason === 'eventRemoved' ? t('st.conf.evRemoved') : c.reason === 'removed' ? t('st.conf.laneEmpty') : t('st.conf.now', { name: c.newName });
    return t('st.conf.line', { ev: c.ev, heat: c.heat, lane: c.lane, type: typeLabel(c.rec.type), old: c.oldName, what: what });
  });
}
/* Spørger (inline i panelet) om en indlæst liste skal opdatere det lignende afsnit eller blive et nyt. Svar: afsnit eller null */
function askUpdate(st, mid, p, f) {
  var m = S.meets[mid], best = m && SL.bestMatch(p, { sessions: m.sessions.filter(regular) });
  if (!best || st !== ui.upd) return Promise.resolve(null);
  var ch = SL.diffSession(best.session, p);
  return new Promise(function (resolve) {
    st.ask = { sid: best.session.id, name: best.session.name, file: f.name || fileKey(f), lines: changeLines(ch), resolve: resolve };
    refreshSt(st);
  });
}
function answerAsk(upd) {
  var st = ui.upd, a = st && st.ask; if (!a) return;
  st.ask = null; a.resolve(upd ? a.sid : null);
}
function updateSessionFromParsed(mid, sid, p) {
  var m = S.meets[mid], idx = -1;
  m.sessions.forEach(function (x, i) { if (x.id === sid) idx = i; });
  if (idx < 0) return null;
  var old = m.sessions[idx], res = SL.applyUpdate(old, p);
  var recs = liveRecs(mid).filter(function (r) { return r.sessionId === sid || !r.sessionId; });
  var cf = SL.recordConflicts(old, res.session, recs);
  m.sessions[idx] = res.session;
  var lanes = {}; (m.laneNumbers || []).concat(p.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  touchMeet(m);
  return { name: old.name, lines: changeLines(res.changes), warn: conflictLines(cf) };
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
  try { return await svm.lookup(input); }
  catch (e) { st.error = errMsg(e); return null; }
  finally { st.busy = false; st.stage = ''; }
}
/* Henter hver valgt startliste (pdf.js + parseSwimifyText) som afsnit; fejl pr. fil afbryder ikke de andre */
async function importStartlists(mid, files, st) {
  var made = 0; st.errs = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i], m = S.meets[mid];
    if (!m || m.deleted) break;
    st.progress = t('st.imp.progress', { i: i + 1, n: files.length, file: f.name }); refreshSt(st);
    try {
      var buf = await svm.fetchFile(m.source.id, f);
      var txt = await svm.extractPdfText(buf), p = null;
      try { p = SSParser.dateFromLabel(parseSwimifyText(txt), f.name || fileKey(f)); } catch (e) { p = null; }
      if (!p || !p.events.length) throw new Error(t('st.imp.noEvents'));
      m = S.meets[mid]; if (!m || m.deleted) break;
      var sid = await askUpdate(st, mid, p, f);
      m = S.meets[mid]; if (!m || m.deleted) break;
      if (sid) {
        var rep = updateSessionFromParsed(mid, sid, p);
        if (rep) { (st.reports = st.reports || []).push(rep); made++; continue; }
      }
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
  if (!u) { st.error = t('st.nm.needUrl'); renderView(); return; }
  var d = await srcLookup(st, u);
  if (d) { st.data = d; st.cands = startlistCands(d, null); st.checked = st.cands.map(function () { return true; }); }
  refreshSt(st);
}
async function nmCreate() {
  var st = ui.nm; if (!st || !st.data || st.busy) return;
  var d = st.data, files = st.cands.filter(function (f, i) { return st.checked[i]; });
  var m = newMeetObj(d.meet.name);
  m.ownerId = core.user.id; m.ownerName = core.user.name; m.isOwner = true; m.access = null; m.publicToken = null;
  applySource(m, d, false);
  S.meets[m.id] = m; S.records[m.id] = {}; core.seqs[m.id] = 0; touchMeet(m);
  ui.meetId = m.id; ui.sessionId = null; ui.eventId = null; ui.imp = null; resetMeetUi(); saveUi();
  st.busy = true; st.stage = 'create'; st.error = ''; refreshSt(st);
  var n = files.length ? await importStartlists(m.id, files, st) : 0;
  st.busy = false; st.stage = ''; st.done = true;
  if (!st.errs.length) { ui.nm = null; showToast(n ? tn('st.nm.createdWith', n) : t('st.nm.created')); }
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
    st.data = d; st.cands = startlistCands(d, mm, true); st.checked = st.cands.map(function (f) { return !f._have; });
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
  if (!st.errs.length && !(st.reports && st.reports.length)) { if (ui.upd === st) ui.upd = null; showToast(tn('st.upd.added', n)); }
  renderAll();
}
function addRecord(ev, heat, lane, type, extra) {
  var m = curMeet(), s = curSession();
  var rec = Object.assign({ id: uid(), meetId: m.id, sessionId: s.id, eventId: ev.id, heat: heat, lane: lane, type: type, createdAt: now(), updatedAt: 0 }, extra || {});
  saveRecord(rec);
  return rec;
}
function removeRecord(rec) { rec.deleted = true; saveRecord(rec); }
function swimmerName(ev, heat, lane) { var e = entryAt(ev, heat, lane); return e ? e.name : t('st.run.emptyLaneLc'); }
/* Årsagen gemmes som dansk tekst (data); vises oversat */
function reasonLabel(r) { return r === 'Manglende pladetid' ? t('st.reason.plate') : r === 'Andet' ? t('st.reason.other') : r; }
function recText(r) {
  if (r.type === 'DSQ') {
    var c = DQ_BY_CODE[r.code];
    return (r.leg ? legText(r) + ': ' : '') + (r.code || 'DSQ') + (c ? ' – ' + dqTxt(c) : '') + (r.meters != null ? ' · ' + t('st.dsq.approxM', { m: r.meters }) : '');
  }
  if (r.type === 'BACKUP') return typeLabel('BACKUP') + (r.reason ? ' (' + reasonLabel(r.reason) + ')' : '');
  return typeLabel(r.type);
}
function saveAndToast(ev, heat, lane, type, extra) {
  if ((type === 'DSQ' || type === 'DNS') && !entryAt(ev, heat, lane)) return;   /* ingen DSQ/DNS på tom bane */
  var rec = addRecord(ev, heat, lane, type, extra);
  showToast(t('st.run.saved', { label: typeLabel(type), lane: lane, name: swimmerName(ev, heat, lane), leg: rec.leg ? ' · ' + legText(rec) : '' }), function () { removeRecord(rec); renderAll(); });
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
  if (next) { ui.eventId = next.id; ui.heat = 1; s.currentEventId = next.id; showToast(t('st.run.evFinished', { n: ev.number })); }
  else showToast(t('st.run.allFinished'));
  saveMeetsLocal();
}

/* =====================================================================
   7. TOAST + SHEET HELPERS
   ===================================================================== */
var toastTimer = null;
function showToast(text, undo) {
  var root = $('#toastRoot'); clearTimeout(toastTimer);
  root.innerHTML = '<div><span>' + esc(text) + '</span>' + (undo ? '<button class="btn sm" id="toastUndo" data-act="undo">' + esc(t('st.toast.undo')) + '</button>' : '') + '</div>';
  root._undo = undo || null;
  toastTimer = setTimeout(function () { root.innerHTML = ''; root._undo = null; }, 6500);
}
function closeSheet() { ui.sheet = null; renderSheet(); }

/* =====================================================================
   8. VIEWS
   ===================================================================== */
function confirmBtn(key, label, act, cls, attrs) {
  var on = ui.confirmKey === key;
  return '<button class="btn sm ' + (on ? 'danger' : (cls || '')) + '" data-act="' + act + '" data-confirm="' + esc(key) + '" ' + (attrs || '') + '>' + (on ? esc(t('st.confirm.delete')) : label) + '</button>';
}
function renderAll() { renderHeader(); renderView(); renderSheet(); }
function renderHeader() {
  var app = ui.screen === 'app';
  document.body.classList.toggle('noauth', !app);
  var m = app ? curMeet() : null;
  $('#brandMeet').textContent = app ? (m ? m.name : t('st.shell.noMeet')) : '';
  var tabs = [['setup', t('st.tab.setup'), 'tabSetup'], ['run', t('st.tab.run'), 'tabRun'], ['recon', t('st.tab.recon'), 'tabRecon'], ['stats', t('st.tab.stats'), 'tabStats']];
  if (core.user && core.user.isAdmin) tabs.push(['admin', t('st.tab.admin'), 'tabAdmin']);
  $('#tabs').innerHTML = tabs.map(function (tb) {
    return '<button class="tab" id="' + tb[2] + '" role="tab" data-act="tab" data-tab="' + tb[0] + '" aria-selected="' + (ui.tab === tb[0]) + '">' + esc(tb[1]) + '</button>';
  }).join('');
  renderAcct();
  updateChip();
}
function renderAcct() {
  var b = $('#btnAcct'), mn = $('#acctMenu');
  if (!b || !mn) return;
  var nm = core.user ? (core.user.name || core.user.email || '?') : '?';
  $('#acctInit').textContent = nm.trim().charAt(0).toUpperCase();
  b.setAttribute('aria-expanded', ui.menu ? 'true' : 'false');
  mn.hidden = !ui.menu;
  if (!ui.menu || !core.user) { mn.innerHTML = ''; return; }
  var user = core.user;
  var h = '<div><b>' + esc(user.name || t('st.menu.noName')) + '</b>' + (user.isAdmin ? ' <span class="pill acc">' + esc(t('st.menu.admin')) + '</span>' : '') +
    '<div class="small muted">' + esc(user.club || '') + '</div><div class="small muted ow">' + esc(user.email) + '</div></div>';
  if (ui.logoutAsk) {
    h += '<div class="panel danger"><p class="small">' + esc(t('st.menu.logoutWarn')) + '</p>' +
      '<button class="btn danger" id="btnLogoutGo" data-act="logoutGo">' + esc(t('st.menu.logoutAnyway')) + '</button><button class="btn" id="btnLogoutCancel" data-act="logoutCancel">' + esc(t('st.common.cancel')) + '</button></div>';
  } else {
    h += '<div class="small muted" style="margin-top:8px">' + esc(t('st.lang.menu')) + '</div>' + langSwitchHtml('acctLang') +
      '<button class="btn" id="btnEditProfile" data-act="editProfile">' + esc(t('st.profile.edit')) + '</button><button class="btn" id="btnLogout" data-act="logout">' + esc(t('st.menu.logout')) + '</button>';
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
  else if (ui.tab === 'admin' && core.user && core.user.isAdmin) h = viewAdmin();
  else h = viewStats(width);
  v.innerHTML = h;
  if (ui.tab === 'run') {
    var act = v.querySelector('.ev-chip.act'), box = v.querySelector('.chips');
    if (act && box) box.scrollLeft = act.offsetLeft - box.clientWidth / 2 + act.clientWidth / 2;
  }
}

/* ---------- Login / profil ---------- */
function viewBoot() {
  if (ui.bootError) return '<div class="card login"><h2>' + esc(t('st.boot.failed')) + '</h2><div class="err">' + esc(ui.bootError) + '</div><button class="btn primary" id="btnRetry" data-act="bootRetry">' + esc(t('st.common.retry')) + '</button></div>';
  return '<div class="card login"><p class="muted">' + esc(t('st.boot.loading')) + '</p></div>';
}
function viewLogin() {
  var l = ui.login, h = '';
  if (l.step === 'email') h += '<div class="card login teaser" id="loginTeaser"><h2>' + esc(t('st.login.teaserTitle')) + '</h2>' +
    '<p>' + esc(t('st.login.teaserIntro')) + '</p><ul>' +
    '<li>' + esc(t('st.login.teaser1')) + '</li>' +
    '<li>' + esc(t('st.login.teaser2')) + '</li>' +
    '<li>' + esc(t('st.login.teaser3')) + '</li>' +
    '<li>' + esc(t('st.login.teaser4')) + '</li></ul>' +
    '<p class="small muted">' + esc(t('st.login.teaserNote')) + '</p></div>';
  h += '<div class="card login"><h2>' + esc(t('st.login.title')) + '</h2>';
  if (l.step === 'email') {
    h += '<p class="muted" style="margin-top:6px">' + esc(t('st.login.intro')) + '</p>' +
      '<form data-form="loginEmail" novalidate><div class="field"><label for="loginEmail">' + esc(t('st.login.email')) + '</label>' +
      '<input type="email" id="loginEmail" data-input="loginEmail" autocomplete="email" inputmode="email" autocapitalize="off" value="' + esc(l.email) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary" id="btnSendCode" type="submit" style="width:100%"' + (l.busy ? ' disabled' : '') + '>' + esc(l.busy ? t('st.common.sending') : t('st.login.sendCode')) + '</button></form>';
  } else {
    h += '<p class="muted" style="margin-top:6px">' + t('st.login.codeSent', { email: '<b class="ow">' + esc(l.email) + '</b>' }) + '</p>';
    if (l.devCode) h += '<div class="note" id="devNote"><b>' + esc(t('st.login.devLabel')) + '</b> ' + esc(t('st.login.devIs')) + ' <b>' + esc(l.devCode) + '</b></div>';
    h += '<form data-form="loginCode" novalidate><div class="field"><label for="loginCode">' + esc(t('st.login.code')) + '</label>' +
      '<input type="text" class="code-in" id="loginCode" data-input="loginCode" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" value="' + esc(l.code) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary" id="btnLogin" type="submit" style="width:100%"' + (l.busy ? ' disabled' : '') + '>' + esc(l.busy ? t('st.login.loggingIn') : t('st.login.title')) + '</button></form>' +
      '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnResend" data-act="loginResend"' + (l.busy ? ' disabled' : '') + '>' + esc(t('st.login.resend')) + '</button>' +
      '<button class="btn ghost" id="btnChangeEmail" data-act="loginBack"' + (l.busy ? ' disabled' : '') + '>' + esc(t('st.login.changeEmail')) + '</button></div>';
  }
  return h + langSwitchHtml('loginLang') + '</div>';
}
function viewProfile() {
  var p = ui.profile;
  return '<div class="card login"><h2>' + esc(p.cancelable ? t('st.profile.edit') : t('st.profile.title')) + '</h2>' +
    '<p class="muted" style="margin-top:6px">' + (p.cancelable ? '' : esc(t('st.profile.intro')) + ' ') + esc(t('st.profile.emailLine', { email: core.user ? core.user.email : '' })) + '</p>' +
    '<form data-form="profile" novalidate><div class="field"><label for="profName">' + esc(t('st.profile.name')) + '</label><input type="text" id="profName" data-input="profName" autocomplete="name" value="' + esc(p.name) + '"></div>' +
    '<div class="field"><label for="profClub">' + esc(t('st.profile.club')) + '</label><input type="text" id="profClub" data-input="profClub" autocomplete="organization" value="' + esc(p.club) + '"></div>' +
    (p.error ? '<div class="err">' + esc(p.error) + '</div>' : '') +
    '<div class="row"><button class="btn primary" id="btnSaveProfile" type="submit"' + (p.busy ? ' disabled' : '') + '>' + esc(p.busy ? t('st.profile.saving') : t('st.common.save')) + '</button>' +
    (p.cancelable ? '<button class="btn ghost" id="btnProfCancel" type="button" data-act="profileCancel">' + esc(t('st.common.cancel')) + '</button>' : '') + '</div></form>' +
    '<div class="small muted" style="margin-top:12px">' + esc(t('st.lang.menu')) + '</div>' + langSwitchHtml('profLang') + '</div>';
}



function needMeet(msg) {
  return '<div class="card empty"><p>' + esc(msg) + '</p><button class="btn primary" data-act="tab" data-tab="setup" id="btnToSetup">' + esc(t('st.need.toSetup')) + '</button></div>';
}
function sessionSelect(id) {
  var m = curMeet();
  if (!m || m.sessions.filter(regular).length < 1) return '';
  return '<div class="field"><label for="' + id + '">' + esc(t('st.sess.label')) + '</label><select id="' + id + '" data-chg="session">' +
    m.sessions.filter(regular).map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === ui.sessionId ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') +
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
  h += '<section class="card"><div class="row between"><h2>' + esc(t('st.meets.title')) + '</h2><div class="row gap">' +
    '<button class="btn primary" id="btnNewMeet" data-act="newMeet">' + esc(t('st.meets.newName')) + '</button></div></div>';
  var all = liveMeets(), ms = all.filter(function (x) { return !x.archived; }), arch = all.filter(function (x) { return x.archived; });
  if (ui.nm) h += viewNewMeet();
  if (!ms.length) h += '<div class="empty">' + esc(arch.length ? t('st.meets.noneActive') : t('st.meets.none')) + '</div>';
  else h += meetListHtml(ms, m);
  if (arch.length) {
    h += '<button class="btn sm ghost" id="btnArchToggle" data-act="archToggle" aria-expanded="' + !!ui.showArch + '" style="margin-top:10px">' +
      (ui.showArch ? '&#9662;' : '&#9656;') + ' ' + esc(t('st.meets.archivedBtn', { n: arch.length })) + '</button>';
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
        esc(tn('st.meets.nSessions', x.sessions.length)) + ' · ' + esc(tn('st.meets.nEvents', ev)) + (x.electronicTiming ? ' · ' + esc(t('st.meets.elTag')) : '') +
        (x.isOwner === false && x.ownerName ? ' · ' + t('st.meets.sharedBy', { name: esc(x.ownerName) }) : '') + '</span>' +
        (x.startDate || x.venue ? '<span class="small muted" style="display:block">' + esc([fmtRange(x.startDate, x.endDate), x.venue].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' +
        (m && x.id === m.id ? '<span class="pill done">' + esc(t('st.meets.selected')) + '</span>' : (x.archived ? '<span class="pill">' + esc(t('st.meets.archivedPill')) + '</span>' : '')) + '</button>';
    }).join('') + '</div>';
  }
  return h;
}
function viewMeetSetup(m) {
  var h = '';

  h += '<section class="card"><h2>' + esc(t('st.meet.title')) + '</h2>' +
    '<div class="field" style="margin-top:8px"><label for="inpMeetName">' + esc(t('st.common.name')) + '</label><input type="text" id="inpMeetName" data-chg="meetName" value="' + esc(m.name) + '"></div>' +
    '<div class="row"><div class="field grow"><label for="selPool">' + esc(t('st.meet.pool')) + '</label><select id="selPool" data-chg="pool">' +
    [25, 50].map(function (n) { return '<option value="' + n + '"' + (poolLen(m) === n ? ' selected' : '') + '>' + n + ' m</option>'; }).join('') + '</select></div>' +
    '<label class="switch grow" for="chkEl"><input type="checkbox" id="chkEl" data-chg="el"' + (m.electronicTiming ? ' checked' : '') + '><span>' + esc(t('st.meet.el')) + ' <span class="small muted">' + esc(t('st.meet.elHint')) + '</span></span></label></div>' +
    meetInfoHtml(m);
  if (m.archived) h += '<div class="note" id="archNote" style="margin-top:8px"><b>' + esc(t('st.meet.archNoteB')) + '</b> ' + esc(t('st.meet.archNote')) + '</div>';
  h += '<div class="row" style="margin-top:6px"><button class="btn sm" id="btnArchive" data-act="' + (m.archived ? 'unarchive' : 'archive') + '"' + (ui.archBusy ? ' disabled' : '') + '>' +
    esc(m.archived ? t('st.meet.unarchive') : t('st.meet.archive')) + '</button></div>';
  if (ui.archErr) h += '<div class="err">' + esc(ui.archErr) + '</div>';
  if (ui.delPanel === m.id) {
    var nrec = liveRecs(m.id).length;
    h += '<div class="panel danger" id="delPanel" role="alertdialog" aria-label="' + esc(t('st.meet.delete')) + '"><h3>' + esc(t('st.meet.delTitle', { name: m.name })) + '</h3>' +
      '<p style="margin-top:6px">' + esc(t('st.meet.delBody', { sessions: tn('st.meets.nSessions', m.sessions.length), records: tn('st.meet.nRecords', nrec) })) + '</p>' +
      '<p><b>' + esc(t('st.meet.delWarn')) + '</b></p>' +
      '<div class="row"><button class="btn danger" id="btnDelGo" data-act="delMeetGo">' + esc(t('st.meet.delGo')) + '</button>' +
      '<button class="btn" id="btnDelCancel" data-act="delMeetCancel">' + esc(t('st.common.cancel')) + '</button></div></div>';
  } else if (m.isOwner !== false) {   /* kun ejeren kan slette (et nyt stævne, der endnu ikke er synkroniseret, er altid ens eget) */
    h += '<div class="row" style="margin-top:6px"><button class="btn sm ghost" id="btnDelMeet" data-act="delMeetAsk">' + esc(t('st.meet.delete')) + '</button></div>';
  } else {
    h += '<p class="small muted" id="delOwnerOnly" style="margin-top:6px">' + (m.ownerName ? t('st.meet.ownerOnlyNamed', { name: esc(m.ownerName) }) : esc(t('st.meet.ownerOnly'))) + '</p>';
  }
  h += '</section>';

  h += '<section class="card"><div class="row between"><h2>' + esc(t('st.sess.title')) + '</h2><button class="btn primary" id="btnAddSession" data-act="impOpen">' + esc(t('st.sess.add')) + '</button></div>';
  if (!m.sessions.length) h += '<p class="muted" style="margin-top:8px">' + esc(t('st.sess.none')) + '</p>';
  else {
    h += '<div class="list" style="margin-top:10px">' + m.sessions.map(function (s) {
      var st = sessionStats(s);
      return '<div class="item" style="flex-wrap:wrap"><div class="grow"><label class="lbl" for="inpSess-' + esc(s.id) + '">' + esc(t('st.common.name')) + '</label>' +
        '<input type="text" id="inpSess-' + esc(s.id) + '" data-chg="sessName" data-id="' + esc(s.id) + '" value="' + esc(s.name) + '">' +
        '<div class="small muted" style="margin-top:4px">' + esc(s.date) + (s.date ? ' · ' : '') + esc(tn('st.meets.nEvents', st.events)) + ' · ' + esc(regular(s) ? tn('st.sess.nHeats', st.heats) : t('st.sess.entriesOnly')) + ' · ' + esc(tn('st.sess.nSwimmers', st.swimmers)) +
        '</div></div>' +
        confirmBtn('delSess:' + s.id, esc(t('st.common.delete')), 'delSession', 'ghost', 'data-id="' + esc(s.id) + '"') + '</div>';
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
  if (m.startDate) rows.push(t('st.info.date', { v: esc(fmtRange(m.startDate, m.endDate)) }));
  var pl = m.venueInfo && m.venueInfo.name ? placeText(m.venueInfo) : (m.venue || '');
  if (pl) rows.push(t('st.info.venue', { v: esc(pl) }));
  if (m.organizer) rows.push(t('st.info.organizer', { v: esc(m.organizer) }));
  if (m.localOrganizer) rows.push(t('st.info.localOrganizer', { v: esc(m.localOrganizer) }));
  var h = rows.length ? '<p class="small muted">' + rows.join('<br>') + '</p>' : '';
  var link = srcLink(m);
  if (link) {
    h += '<div class="row" style="margin-top:6px"><a class="small" href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(t('st.info.view')) + '</a>' +
      '<button class="btn sm" id="btnUpdOpen" data-act="updOpen"' + (ui.upd && ui.upd.busy ? ' disabled' : '') + '>' + esc(t('st.upd.fetch')) + '</button></div>';
    if (ui.upd && ui.upd.mid === m.id) h += viewSrcPanel(ui.upd, 'upd');
  }
  return h;
}
function srcPreviewHtml(d) {
  var x = d.meet || {}, rows = [];
  var dt = fmtRange(x.startDate, x.endDate);
  rows.push(t('st.info.date', { v: dt ? esc(dt) : '–' }));
  rows.push(t('st.info.pool', { v: x.poolLength ? x.poolLength + ' m' : '–' }));
  if (x.organizer) rows.push(t('st.info.organizer', { v: esc(x.organizer) }));
  if (x.localOrganizer) rows.push(t('st.info.localOrganizer', { v: esc(x.localOrganizer) }));
  if (x.venue && x.venue.name) rows.push(t('st.info.venue', { v: esc(placeText(x.venue)) }));
  return '<h3 style="margin-top:12px">' + esc(x.name) + '</h3><p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
}
function srcCount(st) { return st.cands.filter(function (f, i) { return st.checked[i]; }).length; }
function srcFilesHtml(st, mode) {
  var h = '';
  if (st.cands.length) {
    h += '<h3 style="margin-top:12px">' + esc(t('st.src.found', { n: st.cands.length })) + '</h3><p class="small muted">' + esc(t('st.src.pick')) + '</p><div class="list">' +
      st.cands.map(function (f, i) {
        var id = 'srcF-' + mode + '-' + i;
        return '<label class="switch" for="' + id + '"' + '><input type="checkbox" id="' + id + '" data-chg="srcFile" data-mode="' + mode + '" data-i="' + i + '"' + (st.checked[i] ? ' checked' : '') + (st.busy ? ' disabled' : '') + '>' +
          '<span>' + esc(f.name) + (f.date ? ' <span class="small muted">· ' + esc(fmtIso(f.date)) + '</span>' : '') + (f._have ? ' <span class="small muted">· ' + esc(t('st.src.have')) + '</span>' : '') + '</span></label>';
      }).join('') + '</div>';
  } else {
    h += '<p class="small muted" style="margin-top:12px">' + esc(mode === 'nm' ? t('st.src.notYet') : t('st.src.noNew')) + '</p>';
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
  var st = ui.nm, h = '<div class="panel" id="nmCard" style="margin-top:10px"><h3>' + esc(t('st.nm.title')) + '</h3>';
  if (st.done) {
    h += '<p style="margin-top:6px">' + esc(t('st.nm.createdPartial', { what: st.made ? tn('st.nm.createdWith', st.made) : t('st.nm.created') })) + '</p>' + srcStatusHtml(st) +
      '<div class="row"><button class="btn" id="btnNmClose" data-act="nmCancel">' + esc(t('st.common.close')) + '</button></div></div>';
    return h;
  }
  h += '<form data-form="nmFetch"><div class="field" style="margin-top:8px"><label for="nmUrl">' + esc(t('st.nm.urlLabel')) + '</label>' +
    '<input type="text" id="nmUrl" data-input="nmUrl" inputmode="url" autocomplete="off" placeholder="https://svømmetider.dk/staevne/?13601/regionsmesterskaber_2026" value="' + esc(st.url) + '"' + (st.busy ? ' disabled' : '') + '></div>' +
    '<button class="btn primary" type="submit" id="btnNmFetch"' + (st.busy ? ' disabled' : '') + '>' + esc(t('st.nm.fetch')) + '</button></form>';
  if (st.stage === 'lookup') h += '<p class="muted" style="margin-top:8px">' + esc(t('st.nm.fetching')) + '</p>';
  h += srcStatusHtml(st);
  if (st.data) {
    var n = srcCount(st);
    h += srcPreviewHtml(st.data) + srcFilesHtml(st, 'nm') +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="btnNmCreate" data-act="nmCreate"' + (st.busy ? ' disabled' : '') + '>' +
      esc(n > 0 ? tn('st.nm.createAndFetch', n) : t('st.nm.create')) + '</button></div>';
  }
  h += '<div class="row" style="margin-top:12px"><button class="btn sm ghost" id="btnNmManual" data-act="nmManual"' + (st.busy ? ' disabled' : '') + '>' + esc(t('st.nm.manual')) + '</button>' +
    '<button class="btn sm ghost" id="btnNmCancel" data-act="nmCancel"' + (st.busy ? ' disabled' : '') + '>' + esc(t('st.common.cancel')) + '</button></div></div>';
  return h;
}
function viewSrcPanel(st, mode) {
  var h = '<div class="panel" id="updPanel" style="margin-top:10px"><h3>' + esc(t('st.upd.fetch')) + '</h3>';
  if (st.stage === 'lookup') h += '<p class="muted">' + esc(t('st.nm.fetching')) + '</p>';
  h += srcStatusHtml(st);
  if (st.ask) {
    h += '<div class="panel" id="updAsk" style="margin-top:8px"><p><b>' + esc(t('st.upd.similar', { name: st.ask.name })) + '</b> ' + esc(t('st.upd.similarQ')) + '</p>' +
      '<p class="small muted">' + esc(t('st.upd.list', { file: st.ask.file })) + '</p><ul class="small">' + st.ask.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '<p class="small muted">' + esc(t('st.upd.keeps')) + '</p>' +
      '<div class="row"><button class="btn primary" id="btnAskUpd" data-act="updAskUpdate">' + esc(t('st.upd.doUpdate')) + '</button><button class="btn" id="btnAskNew" data-act="updAskNew">' + esc(t('st.upd.doNew')) + '</button></div></div>';
  } else if (st.data && !st.done) {
    var n = srcCount(st), hv = st.cands.some(function (f, i) { return f._have && st.checked[i]; });
    h += srcFilesHtml(st, mode);
    if (st.cands.length) h += '<div class="row" style="margin-top:12px"><button class="btn primary" id="btnUpdRun" data-act="updRun"' + (st.busy || !n ? ' disabled' : '') + '>' + esc(hv ? tn('st.upd.runLists', n) : tn('st.upd.runSessions', n)) + '</button></div>';
  }
  (st.reports || []).forEach(function (r) {
    h += '<div class="panel" style="margin-top:8px"><p><b>' + esc(t('st.upd.updated', { name: r.name })) + '</b></p><ul class="small">' + r.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';
    if (r.warn.length) h += '<div class="err"><b>' + esc(t('st.upd.checkRecs', { n: r.warn.length })) + '</b> ' + esc(t('st.upd.checkRecs2')) + '<ul class="small">' + r.warn.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>';
    h += '</div>';
  });
  if (st.done && !st.errs.length) h += '<p class="small muted">' + esc(t('st.upd.done')) + '</p>';
  h += '<div class="row" style="margin-top:8px"><button class="btn sm ghost" id="btnUpdClose" data-act="updClose"' + (st.busy ? ' disabled' : '') + '>' + esc(t('st.common.close')) + '</button></div></div>';
  return h;
}
function viewAccess(m) {
  var h = '<section class="card" id="accCard"><h2>' + esc(t('st.acc.title')) + '</h2><p class="small muted" style="margin-top:4px">' + esc(t('st.acc.intro')) + '</p>';
  if (!m.access) h += '<p class="muted">' + esc(navigator.onLine ? t('st.acc.loading') : t('st.acc.needsNet')) + '</p>';
  else {
    h += '<div class="list" style="margin-top:8px">' + m.access.map(function (a) {
      var rm = ui.rmAccess === a.email, nm = a.name || '';
      return '<div class="item" style="flex-wrap:wrap"><div class="grow" style="min-width:140px"><span class="t ow" style="display:block">' + esc(nm || a.email) + '</span>' +
        (nm ? '<span class="small muted ow">' + esc(a.email) + '</span>' : '') + '</div>' +
        (a.isOwner ? '<span class="pill acc">' + esc(t('st.acc.owner')) + '</span>' : '') + (a.pending ? '<span class="pill warn">' + esc(t('st.acc.pending')) + '</span>' : '') +
        (a.isOwner ? '' : '<button class="btn sm ghost" data-act="rmAccAsk" data-email="' + esc(a.email) + '" aria-label="' + esc(t('st.acc.removeFor', { email: a.email })) + '">' + esc(t('st.acc.remove')) + '</button>') +
        (rm ? '<div class="panel danger" style="width:100%"><p class="small">' + esc(t('st.acc.removeAsk', { name: '\u0001' + (nm || a.email) + '\u0002' })).replace('\u0001', '<b class="ow">').replace('\u0002', '</b>') + '</p>' +
          '<div class="row"><button class="btn danger" id="btnRmGo" data-act="rmAccGo">' + esc(t('st.acc.removeGo')) + '</button><button class="btn" id="btnRmCancel" data-act="rmAccCancel">' + esc(t('st.common.cancel')) + '</button></div></div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }
  h += '<form data-form="invite" class="row" style="margin-top:12px;align-items:flex-end" novalidate><div class="field grow" style="margin:0"><label for="inpInvite">' + esc(t('st.acc.inviteLabel')) + '</label>' +
    '<input type="email" id="inpInvite" data-input="invite" autocomplete="off" inputmode="email" autocapitalize="off" placeholder="' + esc(t('st.acc.invitePh')) + '" value="' + esc(ui.inviteEmail) + '"></div>' +
    '<button class="btn primary" id="btnInvite" type="submit"' + (ui.accBusy ? ' disabled' : '') + '>' + esc(ui.accBusy ? t('st.common.sending') : t('st.acc.invite')) + '</button></form>';
  if (ui.accErr) h += '<div class="err">' + esc(ui.accErr) + '</div>';
  return h + '</section>';
}
function viewShare(m) {
  if (m.archived) return '<section class="card" id="shareCard"><h2>' + esc(t('st.share.title')) + '</h2><p class="small muted" style="margin-top:4px">' + esc(t('st.share.archived')) + '</p></section>';
  var on = !!m.publicToken;
  var h = '<section class="card" id="shareCard"><h2>' + esc(t('st.share.title')) + '</h2><p class="small muted" style="margin-top:4px">' + esc(t('st.share.intro')) + '</p>' +
    '<label class="switch" for="chkShare"><input type="checkbox" id="chkShare" data-chg="share"' + (on ? ' checked' : '') + (ui.shareBusy ? ' disabled' : '') + '><span>' + esc(t('st.share.toggle')) + '</span></label>';
  if (on) {
    var url = shareUrl(m);
    h += '<div class="copy-row"><input type="text" id="shareUrl" readonly value="' + esc(url) + '" aria-label="' + esc(t('st.share.title')) + '"><button class="btn" id="btnCopy" data-act="copyLink">' + esc(t('st.share.copy')) + '</button></div>' +
      '<div class="row"><button class="btn sm" id="btnNewLink" data-act="newLinkAsk"' + (ui.shareBusy ? ' disabled' : '') + '>' + esc(t('st.share.newLink')) + '</button>' +
      '<a class="btn sm ghost" id="lnkOpen" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(t('st.share.open')) + '</a></div>';
    if (ui.shareConfirm) h += '<div class="panel danger"><p class="small">' + esc(t('st.share.newAsk')) + '</p>' +
      '<div class="row"><button class="btn danger" id="btnNewLinkGo" data-act="newLinkGo">' + esc(t('st.share.newLink')) + '</button><button class="btn" id="btnNewLinkCancel" data-act="newLinkCancel">' + esc(t('st.common.cancel')) + '</button></div></div>';
  }
  if (ui.shareErr) h += '<div class="err">' + esc(ui.shareErr) + '</div>';
  return h + '</section>';
}

/* ---------- handlinger: adgang og deling (kræver net) ---------- */
function needOnlineMeet(m) {
  if (unsynced(m)) return t('st.err.unsynced');
  return '';
}
async function inviteAccess() {
  var m = curMeet(); if (!m) return;
  var em = (ui.inviteEmail || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) { ui.accErr = t('st.err.email'); renderView(); return; }
  var pre = needOnlineMeet(m); if (pre) { ui.accErr = pre; renderView(); return; }
  ui.accBusy = true; ui.accErr = ''; renderView();
  try {
    var r = await api('POST', 'meets/' + m.id + '/access', { email: em });
    m.access = r.access || m.access; ui.inviteEmail = ''; saveMeetsLocal();
    showToast(t('st.acc.invited', { email: em }));
  } catch (e) { ui.accErr = errMsg(e); }
  ui.accBusy = false; renderView();
}
async function removeAccess() {
  var m = curMeet(), em = ui.rmAccess; if (!m || !em) return;
  ui.rmAccess = null; ui.accErr = '';
  try {
    var r = await api('DELETE', 'meets/' + m.id + '/access?email=' + encodeURIComponent(em));
    m.access = r.access || m.access; saveMeetsLocal();
    showToast(t('st.acc.removed'));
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
    if (on) { ui.showArch = true; showToast(hadLink ? t('st.meet.archivedToastLink') : t('st.meet.archivedToast')); }
    else showToast(t('st.meet.unarchivedToast'));
  } catch (e) { ui.archErr = e && e.net ? t('st.meet.archNeedsNet') : errMsg(e); }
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
  SSUtil.copyText(t, { input: function () { return $('#shareUrl'); }, done: function (ok) { showToast(ok ? t('st.share.copied') : t('st.share.copyManual')); } });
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
    if (core.user && String(id) === String(core.user.id)) {
      var me = (a.users || []).filter(function (u) { return String(u.id) === String(core.user.id); })[0];
      if (me) { core.user.isAdmin = !!me.isAdmin; core.persistUser(); if (!core.user.isAdmin) { ui.tab = 'setup'; saveUi(); } }
    }
    showToast(a.confirmTo ? t('st.admin.added') : t('st.admin.removedToast'));
  } catch (e) { a.error = e && e.error === 'last_admin' ? t('st.admin.lastAdmin') : errMsg(e); }
  a.busy = false; a.confirmId = null; renderAll();
}
function viewAdmin() {
  var a = ui.admin, h = '<section class="card"><div class="row between"><h2>' + esc(t('st.admin.users')) + '</h2><button class="btn sm" id="btnAdminReload" data-act="adminReload">' + esc(t('st.admin.reload')) + '</button></div>';
  if (a.error) h += '<div class="err">' + esc(a.error) + '</div>';
  if (a.loading && !a.users) h += '<p class="muted">' + esc(t('st.admin.loading')) + '</p>';
  else if (a.users) {
    var admins = a.users.filter(function (u) { return u.isAdmin; }).length;
    if (a.confirmId != null) {
      var cu = a.users.filter(function (u) { return String(u.id) === String(a.confirmId); })[0];
      if (cu) h += '<div class="panel" id="adminConfirm"><p>' + esc(a.confirmTo ? t('st.admin.askMake', { name: '\u0001' + (cu.name || cu.email) + '\u0002' }) : t('st.admin.askRemove', { name: '\u0001' + (cu.name || cu.email) + '\u0002' })).replace('\u0001', '<b>').replace('\u0002', '</b>') +
        (!a.confirmTo && core.user && String(cu.id) === String(core.user.id) ? ' ' + esc(t('st.admin.selfLose')) : '') + '</p>' +
        '<div class="row"><button class="btn primary" id="btnAdminGo" data-act="adminGo"' + (a.busy ? ' disabled' : '') + '>' + esc(t('st.common.confirm')) + '</button><button class="btn" id="btnAdminCancel" data-act="adminCancel">' + esc(t('st.common.cancel')) + '</button></div></div>';
    }
    /* Sortérbare kolonner: klik på overskriften; klik igen vender rækkefølgen */
    var srt = a.sort || (a.sort = { key: 'name', dir: 1 });
    var cols = [
      { key: 'name', label: t('st.admin.colUser'), cls: 'l', title: t('st.admin.colUserTitle') },
      { key: 'club', label: t('st.admin.colClub'), cls: 'l' },
      { key: 'role', label: t('st.admin.colRole'), cls: 'l' },
      { key: 'created', label: t('st.admin.colCreated'), cls: 'l nw' },
      { key: 'login', label: t('st.admin.colLogin'), cls: 'l nw' },
      { key: 'seen', label: t('st.admin.colSeen'), cls: 'l nw', title: t('st.admin.colSeenTitle') },
      { key: 'meets', label: t('st.meets.title'), cls: '' }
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
          '<td class="l">' + (u.isAdmin ? '<span class="pill acc">' + esc(t('st.admin.pillAdmin')) + '</span>' : '<span class="pill">' + esc(t('st.admin.pillUser')) + '</span>') + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.createdAt)) + '">' + esc(fmtDate(u.createdAt)) + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.lastLoginAt)) + '">' + esc(fmtRel(u.lastLoginAt)) + '</td>' +
          '<td class="l nw" title="' + esc(fmtDateTime(u.lastSeenAt)) + '">' + esc(fmtRel(u.lastSeenAt)) + '</td>' +
          '<td>' + (u.meetsCreated || 0) + '</td>' +
          '<td class="nw"><button class="btn sm" data-act="adminAsk" data-id="' + esc(u.id) + '" data-to="' + (u.isAdmin ? '0' : '1') + '"' + (last ? ' disabled title="' + esc(t('st.admin.lastAdmin')) + '"' : '') + '>' +
          esc(u.isAdmin ? t('st.admin.removeAdmin') : t('st.admin.makeAdmin')) + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  return h + '</section>';
}

/* ---------- Statistik ---------- */
function viewStats(width) {
  var m = curMeet();
  if (!m) return needMeet(t('st.need.pick'));
  var rsAll = m.sessions.filter(regular);
  if (!rsAll.length) return needMeet(t('st.need.noSessions'));
  if (ui.statScope !== 'all' && !rsAll.some(function (s) { return s.id === ui.statScope; })) ui.statScope = 'all';
  var ids = ui.statScope === 'all' ? null : [ui.statScope];
  var h = '<div class="field"><label for="selScope">' + esc(t('st.stats.view')) + '</label><select id="selScope" data-chg="scope"><option value="all"' + (ui.statScope === 'all' ? ' selected' : '') + '>' + esc(t('st.stats.all')) + '</option>' +
    rsAll.map(function (s) { return '<option value="' + esc(s.id) + '"' + (ui.statScope === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>';
  return h + SS.statsBody({ st: calcStats(m, ids), per: rsAll.map(function (s) { return calcStats(m, [s.id]); }),
                            cats: rsAll.map(function (s) { return s.name; }), el: m.electronicTiming, width: width,
                            scopeLabel: ids ? m.sessions.filter(function (s) { return s.id === ids[0]; })[0].name : '' });
}

function viewImport() {
  var im = ui.imp, p = im.parsed, h = '<section class="card" id="impCard"><h2>' + esc(t('st.sess.add')) + '</h2>';
  h += '<div class="field" style="margin-top:8px"><label for="impFile">' + esc(t('st.imp.pdf')) + '</label><input type="file" id="impFile" accept="application/pdf,.pdf" data-chg="impFile"></div>';
  h += '<div class="field"><label for="impUrl">' + esc(t('st.imp.link')) + '</label><input type="text" id="impUrl" disabled placeholder="https://…"></div>' +
    '<p class="small muted">' + esc(t('st.imp.linkNo')) + '</p>';
  h += '<div class="field"><label for="impText">' + esc(t('st.imp.pasteLabel')) + '</label><textarea id="impText" data-input="impText" placeholder="Startliste&#10;Stævnenavn&#10;Løb 1, 50m Butterfly Damer Final 1 (4)&#10;…">' + esc(im.text || '') + '</textarea></div>' +
    '<button class="btn" id="btnParseText" data-act="impParseText">' + esc(t('st.imp.parse')) + '</button>';
  if (im.busy) h += '<p class="muted" style="margin-top:8px">' + esc(t('st.imp.reading')) + '</p>';
  if (im.error) h += '<div class="err">' + esc(im.error) + '</div>';
  if (p) {
    var sw = 0, hs = 0; p.events.forEach(function (e) { sw += e.entries.length; hs += e.heats; });
    h += '<h3 style="margin-top:14px">' + esc(t('st.imp.preview')) + '</h3><div class="kv">' +
      '<div><b>' + p.events.length + '</b><span>' + esc(t('st.imp.kvEvents')) + '</span></div><div><b>' + hs + '</b><span>' + esc(t('st.imp.kvHeats')) + '</span></div><div><b>' + sw + '</b><span>' + esc(t('st.imp.kvSwimmers')) + '</span></div>' +
      '<div><b>' + (p.laneNumbers.length ? p.laneNumbers[0] + '–' + p.laneNumbers[p.laneNumbers.length - 1] : '–') + '</b><span>' + esc(t('st.imp.kvLanes')) + '</span></div></div>' +
      '<p><b>' + esc(p.meetName || t('st.imp.noName')) + '</b><br><span class="muted small">' + esc(p.venue) + (p.poolLength ? ' · ' + p.poolLength + ' m' : '') + (p.dateText ? ' · ' + esc(p.dateText) : '') + '</span></p>';
    h += '<div class="field"><label for="impName">' + esc(t('st.imp.sessName')) + '</label><input type="text" id="impName" data-input="impName" value="' + esc(im.name) + '"></div>' +
      '<div class="row"><button class="btn primary" id="btnImpSave" data-act="impSave">' + esc(t('st.imp.save')) + '</button><button class="btn ghost" id="btnImpCancel" data-act="impCancel">' + esc(t('st.common.cancel')) + '</button></div>';
  } else {
    h += '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnImpCancel" data-act="impCancel">' + esc(t('st.common.close')) + '</button></div>';
  }
  return h + '</section>';
}
function setParsed(text, source) {
  var im = ui.imp || (ui.imp = {});
  im.busy = false; im.error = ''; im.source = source;
  var p;
  try { p = parseSwimifyText(text); } catch (e) { p = null; }
  if (!p || !p.events.length) { im.parsed = null; im.error = t('st.imp.noEventsText'); return; }
  im.parsed = p;
  var m = curMeet();
  im.name = t('st.imp.sessionName', { n: (m ? m.sessions.length : 0) + 1 });
}

/* ---------- Afvikling ---------- */
function viewRun() {
  var m = curMeet();
  if (!m) return needMeet(t('st.need.pick'));
  var s = curSession();
  if (!s) return needMeet(t('st.need.noSessionsRun'));
  var ev = curEvent();
  var recs = liveRecs(m.id), cnt = {};
  recs.forEach(function (r) { cnt[r.eventId] = (cnt[r.eventId] || 0) + 1; });
  var h = sessionSelect('selSessionRun');
  h += '<div class="chips" id="evChips" role="group" aria-label="' + esc(t('st.run.evGroup')) + '">' + s.events.map(function (e) {
    return '<button class="ev-chip' + (evDone(m, e) ? ' done' : '') + (ev && e.id === ev.id ? ' act' : '') + '" data-act="selEvent" data-id="' + esc(e.id) + '" aria-label="' + esc(evDone(m, e) ? t('st.run.evAriaDone', { n: e.number }) : t('st.run.evAria', { n: e.number })) + '">' +
      e.number + '<small>' + esc(evDone(m, e) ? t('st.run.done') : t('st.run.open')) + (cnt[e.id] ? ' · ' + cnt[e.id] : '') + '</small></button>';
  }).join('') + '</div>';
  if (!ev) return h + '<div class="card empty">' + esc(t('st.run.noEvents')) + '</div>';
  var idx = s.events.indexOf(ev), lanes = evLanes(ev, s, m);
  h += '<div class="card"><div class="ev-head"><button class="btn arrow" id="btnPrevEv" data-act="prevEv" aria-label="' + esc(t('st.run.prevEv')) + '"' + (idx <= 0 ? ' disabled' : '') + '>&#8249;</button>' +
    '<div class="ev-title"><h2>' + esc(t('st.run.evNo', { n: ev.number })) + ' · ' + esc(evLabel(ev)) + '</h2><div>' + esc(t('st.run.heatOf', { h: ui.heat, n: ev.heats })) + (evDone(m, ev) ? ' · <span class="pill done">' + esc(t('st.run.done')) + '</span>' : '') + '</div></div>' +
    '<button class="btn arrow" id="btnNextEv" data-act="nextEv" aria-label="' + esc(t('st.run.nextEv')) + '"' + (idx >= s.events.length - 1 ? ' disabled' : '') + '>&#8250;</button></div>';
  h += '<div class="seg" role="group" aria-label="' + esc(t('st.run.heatGroup')) + '">';
  for (var i = 1; i <= ev.heats; i++) h += '<button data-act="selHeat" data-heat="' + i + '" aria-pressed="' + (i === ui.heat) + '">' + esc(t('st.run.heatBtn', { n: i })) + '</button>';
  h += '</div>';
  h += '<div class="lanes">' + lanes.map(function (ln) {
    var en = entryAt(ev, ui.heat, ln), rs = laneRecs(ev, ui.heat, ln);
    var badges = rs.map(function (r) { return '<span class="badge ' + r.type + '">' + esc(typeLabel(r.type)) + (r.type === 'DSQ' && r.code ? ' ' + esc(r.code.replace('SW ', '')) : '') + (r.leg ? ' · ' + esc(t('st.leg.badge', { n: r.leg })) : '') + '</span>'; }).join('');
    return '<button class="lane' + (en ? '' : ' empty') + '" data-act="openLane" data-lane="' + ln + '" aria-label="' + esc(t('st.run.laneAria', { lane: ln, name: en ? en.name : t('st.run.laneEmptyShort') })) + '">' +
      '<span class="lane-no">' + ln + '</span><span class="lane-body">' +
      (en ? '<span class="lane-name">' + esc(en.name) + '</span><span class="lane-club">' + esc(en.club) + (en.birthYear ? ' · ' + en.birthYear : '') + '</span>' : '<span class="lane-name">' + esc(t('st.run.emptyLane')) + '</span>') +
      (badges ? '<span class="badges">' + badges + '</span>' : '') + '</span></button>';
  }).join('') + '</div>';
  h += '<p class="small muted" id="laneHint" style="margin:-4px 0 12px">' + esc(m.electronicTiming ? t('st.run.hintEl') : t('st.run.hintNoEl')) + '</p>';
  h += evDone(m, ev)
    ? '<button class="btn" id="btnReopen" data-act="reopenEv">' + esc(t('st.run.reopen')) + '</button>'
    : '<button class="btn primary" id="btnFinish" data-act="finishEv" style="width:100%">' + esc(t('st.run.finish')) + '</button>';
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
  var title = t('st.run.laneNo', { n: sh.lane }) + (en ? ' · ' + en.name : ' · ' + t('st.run.emptyLaneLc'));
  var foot = '<div class="sheet-foot">' + esc(t('st.dsq.footer')) + '</div>';
  var h = '';
  if (sh.kind === 'lane') {
    var rs = laneRecs(ev, sh.heat, sh.lane), m = curMeet();
    var have = {}; rs.forEach(function (r) { have[r.type] = true; });
    h = '<div class="sheet-back" data-act="closeSheet" data-back="1"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="row between"><div class="grow"><h2>' + esc(title) + '</h2><div class="small muted">' + esc(t('st.run.evNo', { n: ev.number })) + ' · ' + esc(evLabel(ev)) + ' · ' + esc(t('st.run.heatLc', { n: sh.heat })) + (en ? ' · ' + esc(en.club) : '') + '</div></div>' +
      '<button class="btn" id="btnSheetClose" data-act="closeSheet">' + esc(t('st.common.close')) + '</button></div>';
    if (sh.step === 'backup') {
      h += '<h3 style="margin-top:14px">' + esc(t('st.sheet.backupReason')) + '</h3><div class="actions"><button class="btn" id="btnReasonPlade" data-act="backupReason" data-reason="Manglende pladetid">' + esc(t('st.reason.plate')) + '</button>' +
        '<button class="btn" id="btnReasonAndet" data-act="backupReason" data-reason="Andet">' + esc(t('st.reason.other')) + '</button></div>' +
        '<button class="btn ghost" id="btnBackupBack" data-act="laneMenu">' + esc(t('st.common.back')) + '</button>';
    } else {
      if (!en) h += '<p class="note" id="emptyLaneNote">' + esc(t('st.sheet.emptyNote')) + '</p>';
      h += '<div class="actions">';
      if (en) {
        h += '<button class="btn danger" id="btnDsq" data-act="dsqOpen"' + (have.DSQ ? ' disabled' : '') + '>' + esc(typeLabel('DSQ')) + (have.DSQ ? ' (' + esc(t('st.sheet.registered')) + ')' : '') + '</button>' +
          '<button class="btn" id="btnDns" data-act="laneDns"' + (have.DNS ? ' disabled' : '') + '>' + esc(typeLabel('DNS')) + (have.DNS ? ' (' + esc(t('st.sheet.registered')) + ')' : '') + '</button>';
      }
      /* El-tidstyperne udelukker hinanden: højst én af dem pr. bane i et heat */
      var elHave = EL_TYPES.filter(function (t) { return have[t]; })[0] || '';
      if (m.electronicTiming) {
        var elBtn = function (id, act, type, label) {
          return '<button class="btn" id="' + id + '" data-act="' + act + '"' + (act === 'laneAdd' ? ' data-type="' + type + '"' : '') +
            (elHave ? ' disabled' : '') + '>' + esc(label) + (elHave === type ? ' (' + esc(t('st.sheet.registered')) + ')' : '') + '</button>';
        };
        h += elBtn('btnBackup', 'backupOpen', 'BACKUP', typeLabel('BACKUP')) + elBtn('btnNoBackup', 'laneAdd', 'NOBACKUP', typeLabel('NOBACKUP')) +
          elBtn('btnSpot', 'laneAdd', 'SPOTON', typeLabel('SPOTON')) + elBtn('btnUnder01', 'laneAdd', 'UNDER01', typeLabel('UNDER01')) + elBtn('btnOver03', 'laneAdd', 'OVER03', typeLabel('OVER03'));
      }
      h += '</div>';
      if (m.electronicTiming && elHave) h += '<p class="small muted" id="elExclNote">' + esc(t('st.sheet.elExcl')) + '</p>';
      h += '<h3>' + esc(t('st.sheet.onLane')) + '</h3>';
      if (!rs.length) h += '<p class="muted small">' + esc(t('st.sheet.noRecs')) + '</p>';
      else h += rs.map(function (r) {
        return '<div class="rec-row"><span class="badge ' + r.type + '">' + esc(typeLabel(r.type)) + '</span><span class="grow small">' + esc(recText(r)) + '</span>' +
          confirmBtn('delRec:' + r.id, esc(t('st.common.delete')), 'delRec', 'ghost', 'data-id="' + esc(r.id) + '"') + '</div>';
      }).join('');
    }
    h += '</div></div>';
    root.innerHTML = h;
    var f = root.querySelector('.actions .btn:not([disabled])'); if (f && !sh.focused) { f.focus(); sh.focused = true; }
    return;
  }
  /* DSQ picker */
  var mm = curMeet();
  h = '<div class="sheet-back"><div class="sheet full" role="dialog" aria-modal="true" aria-label="' + esc(t('st.dsq.pickAria')) + '">' +
    '<div class="sheet-top"><button class="btn" id="btnDqBack" data-act="' + (sh.step === 'meters' ? 'dqBack' : 'laneMenu') + '">&#8249; ' + esc(t('st.common.back')) + '</button>' +
    '<div class="grow"><b>' + esc(typeLabel('DSQ')) + ' · ' + esc(title) + '</b><div class="small muted">' + esc(t('st.run.evNo', { n: ev.number })) + ' · ' + esc(evLabel(ev)) + ' · ' + esc(t('st.run.heatLc', { n: sh.heat })) + '</div></div>' +
    '<button class="btn" id="btnDqClose" data-act="closeSheet">' + esc(t('st.common.close')) + '</button></div>';
  if (sh.step === 'meters') {
    var c = DQ_BY_CODE[sh.code], pl = poolLen(mm), relay = isRelay(ev);
    var n = Math.max(1, Math.round(legDist(ev) / pl)), base = relay && sh.leg ? (sh.leg - 1) * legDist(ev) : 0;
    var meters = sh.noMeters ? null : dqMeters(sh, pl, ev);
    h += '<div class="sheet-body"><div class="item sel"><b>' + esc(sh.code) + '</b><span class="grow">' + esc(dqTxt(c)) + '</span></div>';
    if (relay) {
      var legBtns = '';
      for (var g = 1; g <= ev.legs; g++) {
        legBtns += '<button data-act="dqLeg" data-leg="' + g + '" id="btnLeg' + g + '" aria-pressed="' + (sh.leg === g) + '"' + (legAllowed(sh.code, g) ? '' : ' disabled') + '>' + esc(legName(ev, g)) +
          '<span class="small" style="display:block;font-weight:400">' + ((g - 1) * legDist(ev)) + '–' + (g * legDist(ev)) + ' m</span></button>';
      }
      h += '<h3 style="margin-top:14px">' + esc(t('st.dsq.whichSwimmer')) + '</h3><div class="opt">' + legBtns + '</div>' +
        '<div class="field"><label for="dqSwimmer">' + esc(t('st.dsq.swimmerName')) + ' <span class="muted small">(' + esc(t('st.dsq.optional')) + ')</span></label>' +
        '<input type="text" id="dqSwimmer" data-input="dqSwimmer" autocomplete="off" value="' + esc(sh.swimmer || '') + '"></div>';
    }
    if (sh.noMeters) {
      h += '<div class="row" style="margin-top:12px"><button class="btn danger" id="btnDqSave" data-act="dqSave"' + (relay && !sh.leg ? ' disabled' : '') + '>' + esc(t('st.dsq.save')) + '</button></div></div>';
      h += foot + '</div></div>';
      root.innerHTML = h;
      return;
    }
    if (relay && !sh.leg) {
      h += '<p class="muted small">' + esc(t('st.dsq.pickLegFirst')) + '</p></div>';
      h += foot + '</div></div>';
      root.innerHTML = h;
      return;
    }
    var opts = '';
    for (var L = 1; L <= n; L++) opts += '<button data-act="dqLen" data-len="' + L + '" aria-pressed="' + (sh.length === L) + '">' + esc(t('st.dsq.lengthOpt', { n: L, a: base + (L - 1) * pl, b: base + L * pl })) + '</button>';
    h += '<h3 style="margin-top:14px">' + esc(relay ? t('st.dsq.whichLengthLeg', { leg: sh.leg }) : t('st.dsq.whichLength')) + '</h3><div class="opt">' + opts + '</div>';
    if (sh.length) {
      var L1 = sh.length;
      var posList = [{ k: 'start', l: L1 === 1 ? (relay && sh.leg > 1 ? t('st.dsq.posRelayStart') : t('st.dsq.posStart')) : t('st.dsq.posAfterTurn') }, { k: '5', l: '~5 m' }, { k: 'mid', l: t('st.dsq.posMid') }, { k: 'pre', l: t('st.dsq.posBeforeTurn') }, { k: 'end', l: t('st.dsq.posTurnFinish') }];
      h += '<h3>' + esc(t('st.dsq.whereInLength')) + '</h3><div class="opt">' + posList.map(function (p) {
        return '<button data-act="dqPos" data-pos="' + p.k + '" aria-pressed="' + (sh.pos === p.k) + '">' + esc(p.l) + '</button>';
      }).join('') + '</div>';
    }
    h += (meters != null ? '<div class="meters">' + esc(t('st.dsq.approxM', { m: meters })) + '</div>' : '') +
      '<div class="row"><button class="btn danger" id="btnDqSave" data-act="dqSave"' + (meters == null ? ' disabled' : '') + '>' + esc(t('st.dsq.save')) + '</button>' +
      '<button class="btn" id="btnDqSkip" data-act="dqSkip">' + esc(t('st.dsq.skipMeters')) + '</button></div></div>';
  } else {
    /* Søgning er et valg: på mobil fylder tastaturet det meste, og listen er ofte hurtigere */
    h += '<div class="sheet-body">' + (sh.searchOpen
      ? '<div class="field"><label for="dqSearch">' + esc(t('st.dsq.searchLabel')) + '</label><div class="row" style="gap:8px">' +
        '<input type="search" id="dqSearch" class="grow" data-input="dqSearch" autocomplete="off" placeholder="' + esc(t('st.dsq.searchPh')) + '" value="' + esc(sh.q || '') + '">' +
        '<button class="btn sm" id="btnDqSearchClose" data-act="dqSearchClose">' + esc(t('st.dsq.closeSearch')) + '</button></div></div>'
      : '<div class="row" style="margin-bottom:8px"><button class="btn sm" id="btnDqSearch" data-act="dqSearchOpen">&#128269; ' + esc(t('st.dsq.searchLabel')) + '</button></div>') +
      '<div id="dqList">' + dqListHtml(sh, ev) + '</div></div>';
  }
  h += foot + '</div></div>';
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
var MEDLEY_RELAY_ORDER = ['back', 'breast', 'fly', 'free'];
/* Løbets baner fra startlisten; ældre importer uden 'lanes' bruger afsnittets/stævnets baner */
function evLanes(ev, s, m) {
  if (ev && ev.lanes && ev.lanes.length) return ev.lanes;
  return (s && s.laneNumbers && s.laneNumbers.length) ? s.laneNumbers : ((m && m.laneNumbers) || []);
}
function isRelay(ev) { return !!(ev && ev.relay && ev.legs > 1); }
function legDist(ev) { return isRelay(ev) ? ev.distance / ev.legs : ev.distance; }
function legName(ev, i) {
  var s = t('st.leg.name', { n: i });
  /* i18n-dyn: st.leg.back st.leg.breast st.leg.fly st.leg.free */
  if (isRelay(ev) && /medley/i.test(ev.stroke) && ev.legs === 4) s += ' · ' + t('st.leg.' + MEDLEY_RELAY_ORDER[i - 1]);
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
  return t('st.leg.name', { n: r.leg }) + (r.swimmer ? ' (' + r.swimmer + ')' : '');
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
      var hay = norm(c.code + ' ' + c.group + ' ' + dqGrp(c.group) + ' ' + (c.area || '') + ' ' + c.text + ' ' + dqTxt(c) + ' ' + (c.kw || '') + ' ' + (SS.dqSearchText ? SS.dqSearchText(c) : ''));
      return toks.every(function (t) { return (SEARCH_SYN[t] || [t]).some(function (w) { return hay.indexOf(w) !== -1; }); });
    });
    if (!items.length) return;
    any = true;
    var isOpen = searching || (open[g] !== undefined ? open[g] : (g === sg || (ev.relay && g === 'Holdkap')));
    h += '<div class="grp"><button class="grp-h" data-act="dqGroup" data-group="' + esc(g) + '" aria-expanded="' + isOpen + '"><span>' + esc(dqGrp(g)) + ' <span class="muted small">(' + items.length + ')</span></span><span>' + (isOpen ? '&#9662;' : '&#9656;') + '</span></button>';
    if (isOpen) h += items.map(function (c) {
      return '<button class="code" data-act="dqPick" data-code="' + esc(c.code) + '"><b>' + esc(c.code) + '</b><span>' + esc(dqTxt(c)) + (c.area ? '<span class="small muted" style="display:block">' + esc(SS.dqArea ? SS.dqArea(c.area) : c.area) + '</span>' : '') + '</span></button>';
    }).join('');
    h += '</div>';
  });
  return any ? h : '<p class="muted">' + esc(t('st.dsq.noMatch')) + '</p>';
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
  if (!m) return needMeet(t('st.need.pick'));
  var s = curSession();
  if (!s) return needMeet(t('st.need.noSessions'));
  var recs = liveRecs(m.id);
  var tot = { sw: 0, dns: 0, dsq: 0, fin: 0 }, ok = 0;
  var rows = s.events.map(function (e) {
    var c = eventCounts(e, recs);
    tot.sw += c.sw; tot.dns += c.dns; tot.dsq += c.dsq; tot.fin += c.fin; if (evRecon(m, e)) ok++;
    if (evRecon(m, e) && !ui.showRecon) return '';   /* afstemte løb skjules, så man ikke skal scrolle forbi dem */
    var out = '<tr class="clk' + (c.fin < 0 ? ' bad' : '') + '" data-act="rowToggle" data-id="' + esc(e.id) + '"><td><b>' + e.number + '</b></td>' +
      '<td class="l">' + esc(evLabel(e)) + '<br><span class="pill' + (evDone(m, e) ? ' done' : '') + '">' + esc(evDone(m, e) ? t('st.recon.finished') : t('st.recon.open')) + '</span></td>' +
      '<td>' + c.sw + '</td><td>' + c.dns + '</td><td>' + c.dsq + '</td><td><b>' + c.fin + '</b></td>' +
      '<td><button class="btn sm' + (evRecon(m, e) ? ' primary' : '') + '" data-act="reconToggle" data-id="' + esc(e.id) + '" aria-pressed="' + (!!evRecon(m, e)) + '" aria-label="' + esc(t('st.recon.reconAria', { n: e.number })) + '">' + (evRecon(m, e) ? esc(t('st.recon.reconciled')) + ' &#10003;' : esc(t('st.recon.reconcile'))) + '</button></td></tr>';
    if (ui.expandEv === e.id) {
      var rs = recs.filter(function (r) { return r.eventId === e.id; }).sort(function (a, b) { return a.heat - b.heat || a.lane - b.lane; });
      out += '<tr><td colspan="7" class="l" style="background:var(--surface2)">' +
        (rs.length ? rs.map(function (r) { return '<div class="rec-row"><span class="badge ' + r.type + '">' + esc(typeLabel(r.type)) + '</span><span class="small grow">' + esc(t('st.recon.recLine', { heat: r.heat, lane: r.lane })) + ' · ' + esc(swimmerName(e, r.heat, r.lane)) + ' · ' + esc(recText(r)) + '</span></div>'; }).join('') : '<p class="muted small">' + esc(t('st.recon.noRecs')) + '</p>') +
        '<button class="btn sm" style="margin-top:8px" data-act="gotoRun" data-id="' + esc(e.id) + '">' + esc(t('st.recon.gotoRun')) + '</button></td></tr>';
    }
    return out;
  }).join('');
  if (!rows && ok) rows = '<tr><td colspan="7" class="muted">' + esc(t('st.recon.allDone')) + '</td></tr>';
  return sessionSelect('selSessionRecon') +
    '<div class="card"><div class="row between"><h2>' + esc(t('st.recon.title')) + '</h2><span class="muted small">' + esc(t('st.recon.progress', { ok: ok, n: s.events.length })) + '</span></div>' +
    (ok ? '<div class="row" style="margin:4px 0 8px"><button class="btn sm" id="btnReconShow" data-act="reconShow" aria-pressed="' + !!ui.showRecon + '">' +
      esc(ui.showRecon ? t('st.recon.hide') : t('st.recon.show', { n: ok })) + '</button></div>' : '') +
    '<div class="tw"><table><thead><tr><th>' + esc(t('st.recon.colEv')) + '</th><th class="l">' + esc(t('st.recon.colDisc')) + '</th><th>' + esc(t('st.recon.colSw')) + '</th><th>' + esc(typeLabel('DNS')) + '</th><th>' + esc(typeLabel('DSQ')) + '</th><th>' + esc(t('st.recon.colFin')) + '</th><th>' + esc(t('st.recon.colRecon')) + '</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td></td><td class="l">' + esc(t('st.recon.total')) + '</td><td>' + tot.sw + '</td><td>' + tot.dns + '</td><td>' + tot.dsq + '</td><td>' + tot.fin + '</td><td></td></tr></tfoot></table></div>' +
    '<p class="small muted" style="margin-top:8px">' + esc(t('st.recon.note')) + '</p></div>';
}

/* ---------- Statistik ---------- */
function calcStats(m, sessionIds) {
  var evMap = {};
  m.sessions.forEach(function (s) { s.events.forEach(function (e) { evMap[e.id] = e; }); });
  var st = { DSQ: 0, DNS: 0, BACKUP: 0, OVER03: 0, SPOTON: 0, UNDER01: 0, NOBACKUP: 0, backupPlade: 0, backupAndet: 0, byCode: {}, byGroup: {}, gender: { Damer: 0, Herrer: 0, Mix: 0 },
             entInd: 0, entRelay: 0, dnsInd: 0, dnsRelay: 0, dsqInd: 0, dsqRelay: 0 };
  /* Starter på startlisten: én pr. besat bane og heat (holdkap: ét pr. hold) */
  m.sessions.forEach(function (s) {
    if (!regular(s) || (sessionIds && sessionIds.indexOf(s.id) === -1)) return;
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
    case 'editProfile': ui.menu = false; ui.profile = { name: core.user.name || '', club: core.user.club || '', busy: false, error: '', cancelable: true }; ui.screen = 'profile'; break;
    case 'profileCancel': ui.screen = 'app'; break;
    case 'logout': if (S.queue.length) { ui.logoutAsk = true; renderAcct(); } else doLogout(); return;
    case 'logoutGo': doLogout(); return;
    case 'logoutCancel': ui.logoutAsk = false; renderAcct(); return;
    case 'bootRetry': boot(); return;
    case 'setLang': {
      var nl = el.dataset.lang;
      if (ui.screen === 'app' || ui.screen === 'profile') core.saveLang(nl); else SSI18n.setLang(nl);   /* onChange tegner om */
      return;
    }
    case 'loginBack': ui.login.step = 'email'; ui.login.error = ''; ui.login.devCode = ''; break;
    case 'loginResend': loginRequest(ui.login.email); return;
    case 'newMeet': ui.nm = ui.nm || newSt(); ui.imp = null; break;
    case 'nmCancel': if (ui.nm && !ui.nm.busy) ui.nm = null; break;
    case 'nmFetch': nmFetch(); return;
    case 'nmCreate': nmCreate(); return;
    case 'updOpen': updOpen(); return;
    case 'updRun': updRun(); return;
    case 'updAskUpdate': answerAsk(true); return;
    case 'updAskNew': answerAsk(false); return;
    case 'updClose': if (ui.upd && !ui.upd.busy) ui.upd = null; break;
    case 'nmManual': {
      ui.nm = null;
      var nm = { id: uid(), name: t('st.meets.newName'), venue: '', poolLength: 25, electronicTiming: false, laneNumbers: [], sessions: [], createdAt: now(), updatedAt: now(),
                 ownerId: core.user.id, ownerName: core.user.name, isOwner: true, access: null, publicToken: null };
      S.meets[nm.id] = nm; S.records[nm.id] = {}; core.seqs[nm.id] = 0; touchMeet(nm);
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
      resetMeetUi(); ui.meetId = null; ui.sessionId = null; ui.eventId = null; ui.imp = null; saveUi(); showToast(t('st.toast.deleted')); break;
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
      var ns = addSessionFromParsed(m, ui.imp.parsed, (ui.imp.name || '').trim() || t('st.imp.sessionName', { n: m.sessions.length + 1 }), ui.imp.source || 'tekst');
      ui.sessionId = ns.id; ui.eventId = null; ui.imp = null; saveUi(); showToast(t('st.imp.saved')); break;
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
        if (!ui.showRecon) showToast(t('st.recon.hiddenToast', { n: e2.number }), function () { setEvState(m, s, e2, 'reconciled', false); renderAll(); });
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
    if (!/^\S+@\S+\.\S+$/.test(em)) { ui.login.error = t('st.err.email'); renderView(); return; }
    loginRequest(em);
  } else if (k === 'loginCode') {
    var c = (ui.login.code || '').replace(/\D/g, '');
    if (c.length !== 6) { ui.login.error = t('st.login.code6'); renderView(); return; }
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
  var tg = e.target, k = tg.dataset && tg.dataset.chg, m = curMeet();
  if (!k) return;
  if (k === 'meetName' && m) { m.name = tg.value.trim() || t('st.meets.newName'); touchMeet(m); }
  else if (k === 'pool' && m) { m.poolLength = parseInt(tg.value, 10); touchMeet(m); }
  else if (k === 'el' && m) { m.electronicTiming = tg.checked; touchMeet(m); }
  else if (k === 'sessName' && m) { m.sessions.forEach(function (s) { if (s.id === tg.dataset.id) s.name = tg.value.trim() || s.name; }); touchMeet(m); }
  else if (k === 'session') { ui.sessionId = tg.value; ui.eventId = null; ui.heat = 1; saveUi(); }
  else if (k === 'scope') { ui.statScope = tg.value; saveUi(); }
  else if (k === 'share') { setShare(tg.checked ? 'on' : 'off'); return; }
  else if (k === 'srcFile') {
    var sst = tg.dataset.mode === 'upd' ? ui.upd : ui.nm;
    if (sst && !sst.busy) sst.checked[parseInt(tg.dataset.i, 10)] = tg.checked;
  }
  else if (k === 'impFile') {
    var f = tg.files && tg.files[0]; if (!f) return;
    ui.imp.busy = true; ui.imp.error = ''; ui.imp.parsed = null; renderView();
    var fr = new FileReader();
    fr.onerror = function () { ui.imp.busy = false; ui.imp.error = t('st.imp.cantRead'); renderView(); };
    fr.onload = function () {
      svm.extractPdfText(fr.result).then(function (txt) {
        ui.imp.text = txt; setParsed(txt, 'pdf');
        if (ui.imp.error) ui.imp.error += ' ' + t('st.imp.tryPaste');
        renderView();
      }).catch(function (err) {
        ui.imp.busy = false; ui.imp.error = t('st.imp.pdfFail', { msg: err && err.message ? err.message : t('st.imp.unknown') }); renderView();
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
applyStatic();
SSI18n.onChange(function () { applyStatic(); renderAll(); });
renderAll();
boot();
})();
