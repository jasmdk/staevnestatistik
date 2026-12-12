/* Stævneplan – kerne: tilstand, kerne/docs-opsætning, login, rolle, header, faner, indstillinger og hændelser.
   Faner og handlinger registreres fra views-*.js via SP.registerTab / SP.act / SP.chg / SP.inp / SP.sub.
   Offentlig overflade til andre filer: window.SP. */
(function () {
'use strict';
var U = window.SSUtil, errMsg = U.errMsg;
var t = window.SSI18n.t, tn = window.SSI18n.tn;   /* ordbog: js/lang.js (nøgler sp.shell./sp.login./sp.profile./sp.role./sp.settings./sp.acct.) */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function $(s, r) { return (r || document).querySelector(s); }

var SP = window.SP = { tabs: [], act: {}, chg: {}, inp: {}, sub: {}, esc: esc, $: $, t: t, tn: tn };

var store = SSStorage.idb('staevneplan');
SP.store = store;
var ui = SP.ui = {
  screen: 'boot', tab: 'swimmers', meetId: null, bootError: '', menu: false, logoutAsk: false, logoutErr: '',
  login: { step: 'email', email: '', code: '', busy: false, error: '', errKey: '', devCode: '' },
  profile: { name: '', club: '', busy: false, error: '', errKey: '' },
  role: { busy: false, error: '' },
  set: { name: '', club: '', role: '', busy: false, error: '', errKey: '', saved: false }
};

/* ---------- kerne og bruger-dokumenter ---------- */
var core = SP.core = SSCore.create({
  app: 'plan', storage: store, keyPrefix: 'sp1', apiBase: 'api/',
  onStatus: function () { updateChip(); },
  onToast: function (msg) { showToast(msg); },
  onAuthLost: function () { onAuthLost(); },
  onRemoteChange: function () { onRemoteChange(); },
  onMeetLoaded: function (id) { if (ui.meetId === id) onRemoteChange(); },
  onMeetsRefreshed: function (before) { pruneDocs(); ensureSelection(); if (ui.meetId !== before) { saveUi(); pullDocs(); } onRemoteChange(); },
  onPulled: function () { pruneDocs(); ensureSelection(); renderAll(); pullDocs(); },
  onMeetDeleted: function (id) { docs.drop(id); ensureSelection(); saveUi(); renderAll(); showToast(t('sp.shell.meetDeletedByOther')); },
  isReady: function () { return ui.screen === 'app'; },
  activeMeetId: function () { return ui.meetId; }
});
var S = SP.S = core.S;
var docs = SP.docs = SPDocs.create({
  api: core.api, storage: store, key: core.K,
  online: function () { return navigator.onLine; },
  onChange: function () { onDocsChange(); }, onStatus: function () { updateChip(); }, onError: function (msg) { showToast(msg); }
});
var focus = SP.focus = SPFocus.create({ docs: docs, meetId: function () { return ui.meetId; } });
SP.focusOf = focus.focusOf; SP.hl = focus.hl;

/* tekstfelter må ikke miste fokus midt i indtastning; afkrydsninger og knapper må gerne gentegnes */
function isTyping(el) { return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|tel|url|number|password)$/i.test(el.type || 'text'))); }
SP.isTyping = isTyping;
function pruneDocs() { docs.mids().forEach(function (mid) { if (!S.meets[mid]) docs.drop(mid); }); }
function pullDocs() { if (ui.screen === 'app' && ui.meetId) docs.pull(ui.meetId); }
function onDocsChange() {
  var v = $('#view'), ae = document.activeElement;
  if (ui.screen !== 'app') return;
  renderHeader();
  if (!(ae && v && v.contains(ae) && isTyping(ae))) renderView();
}

/* ---------- valgt stævne / afsnit ---------- */
SP.liveMeets = function () {
  return Object.keys(S.meets).map(function (id) { return S.meets[id]; }).filter(function (m) { return !m.deleted; })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
};
var curMeet = SP.curMeet = function () { return ui.meetId && S.meets[ui.meetId] && !S.meets[ui.meetId].deleted ? S.meets[ui.meetId] : null; };
/* valgt afsnit gemmes i prefs-dokumentet (følger med mellem enheder); ellers det første */
var curSession = SP.curSession = function () {
  var m = curMeet(); if (!m || !m.sessions.length) return null;
  var id = docs.val(m.id, 'prefs', 'sessionId', null);
  for (var i = 0; i < m.sessions.length; i++) if (m.sessions[i].id === id) return m.sessions[i];
  return m.sessions[0];
};
SP.offsetMin = function () { var m = curMeet(); var v = m ? docs.val(m.id, 'prefs', 'offsetMin', 0) : 0; return typeof v === 'number' && isFinite(v) ? Math.round(v) : 0; };
SP.setOffset = function (n) { var m = curMeet(); if (!m) return; docs.set(m.id, 'prefs', 'offsetMin', Math.max(-240, Math.min(240, Math.round(n)))); };
SP.isCoach = function () { return !!(core.user && core.user.app_role === 'coach'); };

function saveUi() { if (core.user) store.set(core.K('ui'), JSON.stringify({ tab: ui.tab, meetId: ui.meetId })); }
SP.saveUi = saveUi;
function loadAll() {
  core.resetState();
  core.loadStored();
  docs.load();
  ui.meetId = null; ui.pinMeet = null; ui.tab = 'swimmers';
  var u = store.get(core.K('ui'));
  if (u) { try { var o = JSON.parse(u); ui.tab = o.tab || 'swimmers'; ui.meetId = o.meetId || null; } catch (e) { /* ignore */ } }
}
/* arkiv: serverens flag eller brugerens eget flag i prefs-dokumentet (se archive.js) */
SP.userArchived = function (m) { return docs.val(m.id, 'prefs', 'archived', undefined); };
SP.isArchived = function (m) { return SPArchive.isArchived(m, SP.userArchived(m)); };
function todayIso() {
  var n = SP.now ? SP.now() : null;
  if (n && n.dateIso) return n.dateIso;
  var d = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
SP.todayIso = todayIso;
/* det stævne der vælges automatisk: aldrig et arkiveret */
SP.pickMeet = function () { return SPArchive.pick(SP.liveMeets(), todayIso(), SP.userArchived); };
SP.groupMeets = function () { return SPArchive.groupMeets(SP.liveMeets(), todayIso(), SP.userArchived); };
/* et arkiveret stævne som brugeren selv har åbnet (fra Arkiv) bliver valgt, til appen genindlæses */
ui.pinMeet = null;
function ensureSelection() {
  var cm = curMeet();
  if (!cm || (SP.isArchived(cm) && ui.pinMeet !== cm.id)) {
    var pk = SP.pickMeet();
    ui.meetId = pk ? pk.id : null;
  }
  var tb = tabById(ui.tab);
  if (ui.tab !== 'settings' && (!tb || (tb.show && !tb.show()))) ui.tab = 'swimmers';
}
SP.ensureSelection = ensureSelection;
SP.openMeet = function (id) {
  ui.meetId = id; ui.pinMeet = id; saveUi();
  if (navigator.onLine && S.meets[id]) core.loadFull(id).then(function () { if (ui.meetId === id) onRemoteChange(); }, function () { /* ignorer */ });
  docs.pull(id);
};
SP.selectSession = function (sid) {
  var m = curMeet(); if (m) docs.set(m.id, 'prefs', 'sessionId', sid);
};
SP.gotoTab = function (id) { ui.tab = id; ui.menu = false; saveUi(); renderAll(); window.scrollTo(0, 0); };

/* ---------- faner ---------- */
SP.registerTab = function (t) {
  SP.tabs = SP.tabs.filter(function (x) { return x.id !== t.id; });
  SP.tabs.push(t);
  SP.tabs.sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
};
function tabById(id) { for (var i = 0; i < SP.tabs.length; i++) if (SP.tabs[i].id === id) return SP.tabs[i]; return null; }
function visibleTabs() { return SP.tabs.filter(function (tb) { return !tb.show || tb.show(); }); }
/* fanens label må være en tekst eller en funktion (så den følger sproget) */
function tabLabel(tb) { return typeof tb.label === 'function' ? tb.label() : tb.label; }
SP.tabLabel = tabLabel;

/* ---------- toast ---------- */
var toastTimer = null;
function showToast(text) {
  var root = $('#toastRoot'); if (!root) return;
  clearTimeout(toastTimer);
  root.innerHTML = '<div><span>' + esc(text) + '</span></div>';
  toastTimer = setTimeout(function () { root.innerHTML = ''; }, 6000);
}
SP.toast = showToast;

/* ---------- synkroniseringsstatus ---------- */
SP.unsynced = function () { return S.queue.length + docs.pending(); };
function updateChip() {
  var c = $('#syncChip'); if (!c) return;
  var n = SP.unsynced(), txt, cls = 'chip';
  var un = tn('sp.shell.chip.unsynced', n);
  if (core.F.authLost) { txt = t('sp.shell.chip.relogin'); cls += ' warn'; }
  else if (core.F.syncErr || docs.F.err) { txt = t('sp.shell.chip.syncErr'); cls += ' warn'; }
  else if (!navigator.onLine || core.F.netDown) { if (n) { txt = un; cls += ' warn'; } else txt = t('sp.shell.chip.offline'); }
  else if (n) { txt = un; cls += ' warn'; }
  else { txt = t('sp.shell.chip.online'); cls += ' ok'; }
  c.textContent = txt; c.className = cls;
}
SP.updateChip = updateChip;
function onAuthLost() {
  ui.screen = 'login';
  ui.login = { step: 'email', email: core.user ? core.user.email : '', code: '', busy: false, error: t('sp.login.loggedOut'), errKey: 'sp.login.loggedOut', devCode: '' };
  ui.menu = false; renderAll();
}
function onRemoteChange() {
  if (ui.screen !== 'app') return;
  ensureSelection(); renderHeader();
  var ae = document.activeElement, v = $('#view');
  if (!(ae && v && v.contains(ae) && isTyping(ae))) renderView();
}
function syncDocs() { docs.flush().then(function () { pullDocs(); }); }

/* ---------- login, profil, rolle ---------- */
function setUser(u, offline) {
  if (core.setUser(u, offline)) loadAll();
  if (u.needsProfile) { ui.screen = 'profile'; ui.profile = { name: u.name || '', club: u.club || '', busy: false, error: '', errKey: '' }; renderAll(); return; }
  if (!u.app_role && !offline) { ui.screen = 'role'; ui.role = { busy: false, error: '' }; renderAll(); return; }
  enterApp();
}
function enterApp() {
  ui.screen = 'app';
  if (!SP.liveMeets().length) ui.tab = 'meets';
  ensureSelection(); renderAll();
  core.startSync(); syncDocs();
}
async function boot() {
  ui.screen = 'boot'; ui.bootError = ''; ui.bootErrKey = ''; renderAll();
  try { await store.ready(); }
  catch (e) { ui.bootError = t('sp.boot.noStorage'); ui.bootErrKey = 'sp.boot.noStorage'; renderAll(); return; }
  try { setUser(await core.me(), false); }
  catch (e) {
    if (e && e.status === 401) { ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', errKey: '', devCode: '' }; renderAll(); }
    else if (e && e.net) {
      var cached = core.cachedUser();
      if (cached) setUser(cached, true);
      else { ui.screen = 'boot'; ui.bootError = t('sp.boot.noNet'); ui.bootErrKey = 'sp.boot.noNet'; renderAll(); }
    } else { ui.screen = 'boot'; ui.bootError = errMsg(e); ui.bootErrKey = ''; renderAll(); }
  }
}
async function loginRequest(email) {
  ui.login.busy = true; ui.login.error = ''; ui.login.errKey = ''; renderView();
  try { var r = await core.loginRequest(email); ui.login.step = 'code'; ui.login.email = email; ui.login.code = ''; ui.login.devCode = r.devCode ? String(r.devCode) : ''; }
  catch (e) { ui.login.error = errMsg(e); ui.login.errKey = ''; }
  ui.login.busy = false; renderView();
}
async function loginVerify(code) {
  ui.login.busy = true; ui.login.error = ''; ui.login.errKey = ''; renderView();
  try { var u = await core.loginVerify(ui.login.email, code); ui.login.busy = false; setUser(u, false); return; }
  catch (e) { ui.login.error = errMsg(e); ui.login.errKey = ''; }
  ui.login.busy = false; renderView();
}
async function saveProfile() {
  var p = ui.profile, name = (p.name || '').trim(), club = (p.club || '').trim();
  if (!name || !club) { p.error = t('sp.profile.needBoth'); p.errKey = 'sp.profile.needBoth'; renderView(); return; }
  p.busy = true; p.error = ''; p.errKey = ''; renderView();
  try {
    var u = await core.saveProfile(name, club);
    p.busy = false;
    if (!u.app_role) { ui.screen = 'role'; ui.role = { busy: false, error: '' }; renderAll(); } else enterApp();
    return;
  } catch (e) { p.error = errMsg(e); p.errKey = ''; }
  p.busy = false; renderView();
}
/* PUT /me kræver navn og klub; app_role sendes med */
async function putMe(name, club, role) {
  var r = await core.api('PUT', 'me', { name: name, club: club, app_role: role });
  if (!r.user) throw { message: t('ss.err.unexpected') };
  core.user = r.user; core.persistUser();
  return r.user;
}
async function chooseRole(role) {
  ui.role.busy = true; ui.role.error = ''; renderView();
  try { await putMe(core.user.name, core.user.club, role); ui.role.busy = false; enterApp(); return; }
  catch (e) { ui.role.error = errMsg(e); }
  ui.role.busy = false; renderView();
}
async function saveSettings() {
  var s = ui.set, name = (s.name || '').trim(), club = (s.club || '').trim();
  if (!name || !club) { s.error = t('sp.profile.needBoth'); s.errKey = 'sp.profile.needBoth'; s.saved = false; renderView(); return; }
  s.busy = true; s.error = ''; s.errKey = ''; s.saved = false; renderView();
  try { await putMe(name, club, s.role || core.user.app_role); s.saved = true; ensureSelection(); renderHeader(); }
  catch (e) { s.error = e && e.net ? t('sp.settings.needNetSave') : errMsg(e); s.errKey = e && e.net ? 'sp.settings.needNetSave' : ''; }
  s.busy = false; renderView();
}
async function doLogout() {
  ui.logoutErr = '';
  try { await core.logout(); }
  catch (e) { if (!(e && e.status === 401)) { ui.logoutErr = e && e.net ? t('sp.acct.needNetLogout') : errMsg(e); ui.logoutErrKey = e && e.net ? 'sp.acct.needNetLogout' : ''; ui.logoutAsk = false; renderHeader(); return; } }
  core.clearSession(docs.pending() > 0);
  docs.reset(); ui.meetId = null; ui.tab = 'swimmers'; ui.menu = false; ui.logoutAsk = false;
  ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', errKey: '', devCode: '' };
  renderAll();
}

/* ---------- visning: header ---------- */
/* statiske tekster i index.html: data-i18n (tekst), data-i18n-aria, data-i18n-title, data-i18n-content */
function applyStatic() {
  document.title = t('sp.shell.title');
  [['data-i18n', null], ['data-i18n-aria', 'aria-label'], ['data-i18n-title', 'title'], ['data-i18n-content', 'content']].forEach(function (p) {
    var els = document.querySelectorAll('[' + p[0] + ']');
    for (var i = 0; i < els.length; i++) { var s = t(els[i].getAttribute(p[0])); if (p[1]) els[i].setAttribute(p[1], s); else els[i].textContent = s; }
  });
}
function renderAll() { applyStatic(); renderHeader(); renderView(false); }
SP.renderAll = renderAll;
function fmtOff(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + ' ' + t('sp.shell.min'); }
SP.fmtOffset = fmtOff;
function renderHeader() {
  var app = ui.screen === 'app';
  document.body.classList.toggle('noauth', !app);
  var m = app ? curMeet() : null;
  $('#brandMeet').textContent = app ? (m ? m.name : t('sp.shell.noMeet')) : '';
  $('#tabs').innerHTML = visibleTabs().map(function (tb) {
    return '<button class="tab" id="tab-' + tb.id + '" role="tab" data-act="tab" data-tab="' + tb.id + '" aria-selected="' + (ui.tab === tb.id) + '">' + esc(tabLabel(tb)) + '</button>';
  }).join('');
  var ob = $('#offsetBar');
  if (app && m) {
    var o = SP.offsetMin();
    ob.hidden = false;
    ob.innerHTML = '<button class="btn sm off-b" data-act="offset" data-d="-5" aria-label="' + esc(t('sp.shell.off.m5')) + '">−5</button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="-1" aria-label="' + esc(t('sp.shell.off.m1')) + '">−1</button>' +
      '<button class="off-v' + (o ? ' nz' : '') + '" data-act="offset" data-d="0" aria-label="' + esc(t('sp.shell.off.reset', { off: fmtOff(o) })) + '"><small>' + esc(t('sp.shell.off.label')) + '</small><b id="offVal">' + fmtOff(o) + '</b></button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="1" aria-label="' + esc(t('sp.shell.off.p1')) + '">+1</button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="5" aria-label="' + esc(t('sp.shell.off.p5')) + '">+5</button>';
  } else { ob.hidden = true; ob.innerHTML = ''; }
  renderAcct(); updateChip();
}
function renderAcct() {
  var b = $('#btnAcct'), mn = $('#acctMenu'); if (!b || !mn) return;
  var nm = core.user ? (core.user.name || core.user.email || '?') : '?';
  $('#acctInit').textContent = nm.trim().charAt(0).toUpperCase();
  b.setAttribute('aria-expanded', ui.menu ? 'true' : 'false');
  mn.hidden = !ui.menu;
  if (!ui.menu || !core.user) { mn.innerHTML = ''; return; }
  var u = core.user, role = u.app_role === 'coach' ? t('sp.role.coach') : u.app_role === 'parent' ? t('sp.role.parent') : '';
  var h = '<div><b>' + esc(u.name || t('sp.acct.noName')) + '</b><div class="small muted">' + esc(u.club || '') + (role ? ' · ' + role : '') + '</div><div class="small muted ow">' + esc(u.email) + '</div></div>';
  if (ui.logoutAsk) {
    h += '<div class="panel danger"><p class="small">' + esc(t('sp.acct.unsyncedAsk')) + '</p>' +
      '<button class="btn danger" id="btnLogoutGo" data-act="logoutGo">' + esc(t('sp.acct.logoutAnyway')) + '</button><button class="btn" data-act="logoutCancel">' + esc(t('sp.acct.cancel')) + '</button></div>';
  } else h += langSwitchHtml('acct') + '<button class="btn" id="btnSettings" data-act="settings">' + esc(t('sp.acct.settings')) + '</button><button class="btn" id="btnLogout" data-act="logout">' + esc(t('sp.acct.logout')) + '</button>';
  if (ui.logoutErr) h += '<div class="err">' + esc(ui.logoutErrKey ? t(ui.logoutErrKey) : ui.logoutErr) + '</div>';
  mn.innerHTML = h;
}

/* ---------- visning: hoved ---------- */
function renderView(keepScroll) {
  var v = $('#view'), y = window.pageYOffset, fid = document.activeElement && document.activeElement.id;
  if (ui.screen !== 'app') {
    var hadFocus = !!(document.activeElement && v.contains(document.activeElement));
    v.innerHTML = ui.screen === 'login' ? viewLogin() : ui.screen === 'profile' ? viewProfile() : ui.screen === 'role' ? viewRole() : viewBoot();
    var fe0 = fid && hadFocus ? document.getElementById(fid) : null;   /* fx sprogknappen beholder fokus ved gentegning */
    if (fe0 && v.contains(fe0) && fe0.tagName === 'BUTTON') { try { fe0.focus({ preventScroll: true }); } catch (e) { /* ignore */ } return; }
    var f = v.querySelector('input:not([disabled])');
    if (f && !(document.activeElement && v.contains(document.activeElement))) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return;
  }
  var tb = tabById(ui.tab), h;
  if (ui.tab === 'settings') h = viewSettings();
  else if (!tb) h = '';
  else if (tb.needsMeet && !curMeet()) h = '<div class="card empty"><p>' + esc(t('sp.shell.pickMeet')) + '</p><button class="btn primary" data-act="tab" data-tab="meets" id="btnToMeets">' + esc(t('sp.shell.gotoMeets')) + '</button></div>';
  else h = (tb.needsMeet ? ctxBar() : '') + ((ui.tab === 'meets' || ui.tab === 'next') && SP.newsBanner ? SP.newsBanner() : '') + tb.render();
  v.innerHTML = h;
  if (tb && ui.tab !== 'settings' && tb.after) tb.after(v);
  if (SP.afterView) SP.afterView();
  if (keepScroll !== false) {
    window.scrollTo(0, y);
    if (fid && !isTyping(document.activeElement)) { var fe = document.getElementById(fid); if (fe && v.contains(fe)) { try { fe.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
  }
}
SP.renderView = renderView;
function ctxBar() {
  var m = curMeet(), s = curSession(), ms = SP.liveMeets().filter(function (x) { return !SP.isArchived(x) || x.id === ui.meetId; });
  var h = '<div class="ctx">';
  if (ms.length > 1) {
    h += '<label class="sr-only" for="selMeet">' + esc(t('sp.shell.ctx.meet')) + '</label><select id="selMeet" data-chg="meet" class="ctx-sel">' +
      ms.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === ui.meetId ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
  } else h += '<span class="ctx-one" id="selMeet" title="' + esc(t('sp.shell.ctx.meet')) + '">' + esc(m ? m.name : '') + '</span>';
  if (m && m.sessions.length > 1) {
    h += '<label class="sr-only" for="selSess">' + esc(t('sp.shell.ctx.session')) + '</label><select id="selSess" data-chg="session" class="ctx-sel">' +
      m.sessions.map(function (x) { return '<option value="' + esc(x.id) + '"' + (s && x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
  } else if (m && m.sessions.length) h += '<span class="ctx-one" id="selSess" title="' + esc(t('sp.shell.ctx.session')) + '">' + esc(m.sessions[0].name) + '</span>';
  return h + '</div>' + (m && !m.sessions.length ? '<div class="note">' + esc(t('sp.shell.noSessions')) + '</div>' : '');
}

function errOf(o) { return o.errKey ? t(o.errKey) : o.error; }
/* DA | EN-knapper (login, profil, rolle og kontomenu). Knapperne har faste id'er pr. sted, så fokus bevares ved gentegning. */
var LANG_KEYS = { da: 'ss.lang.da', en: 'ss.lang.en' };
function langSwitchHtml(where) {
  var cur = SSI18n.getLang();
  return '<div class="lang-sw" role="group" aria-label="' + esc(t('ss.lang.switch')) + '">' + SSI18n.LANGS.map(function (l) {
    return '<button type="button" class="btn sm" id="lang-' + where + '-' + l + '" data-act="setLang" data-l="' + l + '" lang="' + l + '" aria-pressed="' + (cur === l) + '">' + esc(t(LANG_KEYS[l])) + '</button>';
  }).join('') + '</div>';
}
function chooseLang(l) {
  if (core.user && ui.screen !== 'login' && ui.screen !== 'boot') core.saveLang(l); else SSI18n.setLang(l);
}

function viewBoot() {
  if (ui.bootError) return '<div class="card login">' + langSwitchHtml('boot') + '<h2>' + esc(t('sp.boot.failed')) + '</h2><div class="err">' + esc(ui.bootErrKey ? t(ui.bootErrKey) : ui.bootError) + '</div><button class="btn primary" id="btnRetry" data-act="bootRetry">' + esc(t('sp.boot.retry')) + '</button></div>';
  return '<div class="card login"><p class="muted">' + esc(t('sp.boot.loading')) + '</p></div>';
}
function viewLogin() {
  var l = ui.login, h = '';
  if (l.step === 'email') h += '<div class="card login teaser">' + langSwitchHtml('login') + '<h2>' + esc(t('sp.shell.brand')) + '</h2><p>' + esc(t('sp.login.teaser')) + '</p></div>';
  h += '<div class="card login">' + (l.step === 'email' ? '' : langSwitchHtml('login')) + '<h2>' + esc(t('sp.login.title')) + '</h2>';
  if (l.step === 'email') {
    h += '<p class="muted" style="margin-top:6px">' + esc(t('sp.login.emailHelp')) + '</p>' +
      '<form data-form="loginEmail" novalidate><div class="field"><label for="loginEmail">' + esc(t('sp.login.email')) + '</label>' +
      '<input type="email" id="loginEmail" data-input="loginEmail" autocomplete="email" inputmode="email" autocapitalize="off" value="' + esc(l.email) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(errOf(l)) + '</div>' : '') +
      '<button class="btn primary wide" id="btnSendCode" type="submit"' + (l.busy ? ' disabled' : '') + '>' + esc(l.busy ? t('sp.login.sending') : t('sp.login.sendCode')) + '</button></form>';
  } else {
    h += '<p class="muted" style="margin-top:6px">' + t('sp.login.codeSent', { email: '<b class="ow">' + esc(l.email) + '</b>' }) + '</p>';
    if (l.devCode) h += '<div class="note" id="devNote">' + t('sp.login.devNote', { code: '<b>' + esc(l.devCode) + '</b>' }) + '</div>';
    h += '<form data-form="loginCode" novalidate><div class="field"><label for="loginCode">' + esc(t('sp.login.code')) + '</label>' +
      '<input type="text" class="code-in" id="loginCode" data-input="loginCode" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" value="' + esc(l.code) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(errOf(l)) + '</div>' : '') +
      '<button class="btn primary wide" id="btnLogin" type="submit"' + (l.busy ? ' disabled' : '') + '>' + esc(l.busy ? t('sp.login.loggingIn') : t('sp.login.title')) + '</button></form>' +
      '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnResend" data-act="loginResend"' + (l.busy ? ' disabled' : '') + '>' + esc(t('sp.login.resend')) + '</button>' +
      '<button class="btn ghost" id="btnChangeEmail" data-act="loginBack"' + (l.busy ? ' disabled' : '') + '>' + esc(t('sp.login.changeEmail')) + '</button></div>';
  }
  return h + '</div>';
}
function viewProfile() {
  var p = ui.profile;
  return '<div class="card login">' + langSwitchHtml('profile') + '<h2>' + esc(t('sp.profile.title')) + '</h2><p class="muted" style="margin-top:6px">' + esc(t('sp.profile.intro', { email: core.user ? core.user.email : '' })) + '</p>' +
    '<form data-form="profile" novalidate><div class="field"><label for="profName">' + esc(t('sp.profile.name')) + '</label><input type="text" id="profName" data-input="profName" autocomplete="name" value="' + esc(p.name) + '"></div>' +
    '<div class="field"><label for="profClub">' + esc(t('sp.profile.club')) + '</label><input type="text" id="profClub" data-input="profClub" autocomplete="organization" value="' + esc(p.club) + '"></div>' +
    (p.error ? '<div class="err">' + esc(errOf(p)) + '</div>' : '') +
    '<button class="btn primary wide" id="btnSaveProfile" type="submit"' + (p.busy ? ' disabled' : '') + '>' + esc(p.busy ? t('sp.profile.saving') : t('sp.profile.save')) + '</button></form></div>';
}
function roleButtons(cur, act) {
  return '<div class="roles"><button class="role-b" data-act="' + act + '" data-role="parent" aria-pressed="' + (cur === 'parent') + '"><b>' + esc(t('sp.role.parent')) + '</b><span>' + esc(t('sp.role.parentDesc')) + '</span></button>' +
    '<button class="role-b" data-act="' + act + '" data-role="coach" aria-pressed="' + (cur === 'coach') + '"><b>' + esc(t('sp.role.coach')) + '</b><span>' + esc(t('sp.role.coachDesc')) + '</span></button></div>';
}
function viewRole() {
  var r = ui.role;
  return '<div class="card login">' + langSwitchHtml('role') + '<h2>' + esc(t('sp.role.title')) + '</h2><p class="muted" style="margin-top:6px">' + esc(t('sp.role.change')) + '</p>' +
    roleButtons(null, 'chooseRole') + (r.busy ? '<p class="muted">' + esc(t('sp.role.saving')) + '</p>' : '') + (r.error ? '<div class="err">' + esc(r.error) + '</div>' : '') + '</div>';
}
function viewSettings() {
  var s = ui.set, un = SP.unsynced();
  return '<section class="card" id="settingsCard"><h2>' + esc(t('sp.settings.title')) + '</h2><p class="small muted" style="margin-top:4px">' + esc(t('sp.settings.emailLabel')) + ' <span class="ow">' + esc(core.user.email) + '</span></p>' +
    '<form data-form="settings" novalidate><div class="field" style="margin-top:10px"><label for="setName">' + esc(t('sp.profile.name')) + '</label><input type="text" id="setName" data-input="setName" autocomplete="name" value="' + esc(s.name) + '"></div>' +
    '<div class="field"><label for="setClub">' + esc(t('sp.profile.club')) + '</label><input type="text" id="setClub" data-input="setClub" autocomplete="organization" value="' + esc(s.club) + '"></div>' +
    '<div class="lbl" style="margin-bottom:4px">' + esc(t('sp.settings.role')) + '</div>' + roleButtons(s.role, 'setRole') +
    '<div class="lbl" style="margin-bottom:4px">' + esc(t('ss.lang.label')) + '</div>' + langSwitchHtml('set') +
    (s.error ? '<div class="err">' + esc(errOf(s)) + '</div>' : '') + (s.saved ? '<div class="note ok" id="setSaved">' + esc(t('sp.settings.saved')) + '</div>' : '') +
    '<button class="btn primary" id="btnSaveSettings" type="submit"' + (s.busy ? ' disabled' : '') + '>' + esc(s.busy ? t('sp.profile.saving') : t('sp.profile.save')) + '</button></form></section>' +
    '<section class="card"><h2>' + esc(t('sp.settings.account')) + '</h2><p class="small muted" style="margin:4px 0 8px">' + esc(un ? tn('sp.settings.unsynced', un) : t('sp.settings.allSynced')) + '</p>' +
    '<button class="btn" id="btnLogout2" data-act="logout">' + esc(t('sp.acct.logout')) + '</button></section>';
}

/* ---------- hændelser ---------- */
function doAct(el, ev) {
  var a = el.dataset.act;
  switch (a) {
    case 'tab': SP.gotoTab(el.dataset.tab); return;
    case 'acctMenu': ui.menu = !ui.menu; ui.logoutAsk = false; ui.logoutErr = ''; renderAcct(); return;
    case 'settings': ui.set = { name: core.user.name || '', club: core.user.club || '', role: core.user.app_role || '', busy: false, error: '', saved: false }; ui.tab = 'settings'; ui.menu = false; renderAll(); window.scrollTo(0, 0); return;
    case 'setRole': ui.set.role = el.dataset.role; ui.set.saved = false; renderView(); return;
    case 'chooseRole': chooseRole(el.dataset.role); return;
    case 'logout': if (SP.unsynced() > 0) { ui.logoutAsk = true; renderAcct(); } else doLogout(); return;
    case 'logoutGo': doLogout(); return;
    case 'logoutCancel': ui.logoutAsk = false; renderAcct(); return;
    case 'bootRetry': boot(); return;
    case 'setLang': chooseLang(el.dataset.l); return;
    case 'loginResend': loginRequest(ui.login.email); return;
    case 'loginBack': ui.login.step = 'email'; ui.login.error = ''; ui.login.errKey = ''; ui.login.devCode = ''; renderView(); return;
    case 'offset': {
      var d = parseInt(el.dataset.d, 10);
      SP.setOffset(d === 0 ? 0 : SP.offsetMin() + d);
      return;
    }
    default:
      if (SP.act[a]) SP.act[a](el, ev);
  }
}
document.addEventListener('click', function (e) {
  if (ui.menu && !e.target.closest('#acct')) { ui.menu = false; ui.logoutAsk = false; renderAcct(); }
  var el = e.target.closest('[data-act]');
  if (el && !el.disabled) doAct(el, e);
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.menu) { ui.menu = false; renderAcct(); } });
document.addEventListener('submit', function (e) {
  var f = e.target, k = f.dataset && f.dataset.form; if (!k) return;
  e.preventDefault();
  if (k === 'loginEmail') {
    var em = (ui.login.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { ui.login.error = t('sp.login.badEmail'); ui.login.errKey = 'sp.login.badEmail'; renderView(); return; }
    loginRequest(em);
  } else if (k === 'loginCode') {
    var c = (ui.login.code || '').replace(/\D/g, '');
    if (c.length !== 6) { ui.login.error = t('sp.login.badCode'); ui.login.errKey = 'sp.login.badCode'; renderView(); return; }
    loginVerify(c);
  } else if (k === 'profile') saveProfile();
  else if (k === 'settings') saveSettings();
  else if (SP.sub[k]) SP.sub[k](f);
});
document.addEventListener('input', function (e) {
  var t = e.target, k = t.dataset && t.dataset.input; if (!k) return;
  if (k === 'loginEmail') ui.login.email = t.value;
  else if (k === 'loginCode') { var d = t.value.replace(/\D/g, '').slice(0, 6); if (d !== t.value) t.value = d; ui.login.code = d; }
  else if (k === 'profName') ui.profile.name = t.value;
  else if (k === 'profClub') ui.profile.club = t.value;
  else if (k === 'setName') { ui.set.name = t.value; ui.set.saved = false; }
  else if (k === 'setClub') { ui.set.club = t.value; ui.set.saved = false; }
  else if (SP.inp[k]) SP.inp[k](t.value, t);
});
document.addEventListener('change', function (e) {
  var t = e.target, k = t.dataset && t.dataset.chg; if (!k) return;
  if (k === 'meet') { SP.openMeet(t.value); renderAll(); }
  else if (k === 'session') SP.selectSession(t.value);
  else if (SP.chg[k]) SP.chg[k](t);
});
window.addEventListener('online', function () { updateChip(); core.flush(); core.refreshMeets(true); core.pollChanges(); syncDocs(); });
window.addEventListener('offline', updateChip);
SSI18n.onChange(function () { renderAll(); });   /* sprogskifte: gentegn uden genindlæsning (formularfelter ligger i ui-tilstanden) */
document.addEventListener('visibilitychange', function () { if (!document.hidden) syncDocs(); });
setInterval(function () { if (!document.hidden && ui.screen === 'app' && navigator.onLine) { docs.flush(); pullDocs(); } }, 10000);
core.installTimers();

SP.start = function () {
  if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* ignore */ }); });
  }
  renderAll();
  boot();
};
})();
