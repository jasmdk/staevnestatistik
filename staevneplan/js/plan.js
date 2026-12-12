/* Stævneplan – kerne: tilstand, kerne/docs-opsætning, login, rolle, header, faner, indstillinger og hændelser.
   Faner og handlinger registreres fra views-*.js via SP.registerTab / SP.act / SP.chg / SP.inp / SP.sub.
   Offentlig overflade til andre filer: window.SP. */
(function () {
'use strict';
var U = window.SSUtil, errMsg = U.errMsg;
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function $(s, r) { return (r || document).querySelector(s); }

var SP = window.SP = { tabs: [], act: {}, chg: {}, inp: {}, sub: {}, esc: esc, $: $ };

var store = SSStorage.idb('staevneplan');
SP.store = store;
var ui = SP.ui = {
  screen: 'boot', tab: 'swimmers', meetId: null, bootError: '', menu: false, logoutAsk: false, logoutErr: '',
  login: { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' },
  profile: { name: '', club: '', busy: false, error: '' },
  role: { busy: false, error: '' },
  set: { name: '', club: '', role: '', busy: false, error: '', saved: false }
};

/* ---------- kerne og bruger-dokumenter ---------- */
var core = SP.core = SSCore.create({
  app: 'plan', storage: store, keyPrefix: 'sp1', apiBase: 'api/',
  onStatus: function () { updateChip(); },
  onToast: function (t) { showToast(t); },
  onAuthLost: function () { onAuthLost(); },
  onRemoteChange: function () { onRemoteChange(); },
  onMeetLoaded: function (id) { if (ui.meetId === id) onRemoteChange(); },
  onMeetsRefreshed: function (before) { pruneDocs(); ensureSelection(); if (ui.meetId !== before) { saveUi(); pullDocs(); } onRemoteChange(); },
  onPulled: function () { pruneDocs(); ensureSelection(); renderAll(); pullDocs(); },
  onMeetDeleted: function (id) { docs.drop(id); ensureSelection(); saveUi(); renderAll(); showToast('Stævnet er slettet af en anden'); },
  isReady: function () { return ui.screen === 'app'; },
  activeMeetId: function () { return ui.meetId; }
});
var S = SP.S = core.S;
var docs = SP.docs = SPDocs.create({
  api: core.api, storage: store, key: core.K,
  online: function () { return navigator.onLine; },
  onChange: function () { onDocsChange(); }, onStatus: function () { updateChip(); }, onError: function (t) { showToast(t); }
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
  var t = tabById(ui.tab);
  if (ui.tab !== 'settings' && (!t || (t.show && !t.show()))) ui.tab = 'swimmers';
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
function visibleTabs() { return SP.tabs.filter(function (t) { return !t.show || t.show(); }); }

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
  var un = n + (n === 1 ? ' usynkroniseret' : ' usynkroniserede');
  if (core.F.authLost) { txt = 'Log ind igen'; cls += ' warn'; }
  else if (core.F.syncErr || docs.F.err) { txt = 'Sync-fejl'; cls += ' warn'; }
  else if (!navigator.onLine || core.F.netDown) { if (n) { txt = un; cls += ' warn'; } else txt = 'Offline'; }
  else if (n) { txt = un; cls += ' warn'; }
  else { txt = 'Online'; cls += ' ok'; }
  c.textContent = txt; c.className = cls;
}
SP.updateChip = updateChip;
function onAuthLost() {
  ui.screen = 'login';
  ui.login = { step: 'email', email: core.user ? core.user.email : '', code: '', busy: false, error: 'Du er logget ud. Log ind igen – dine valg er gemt på enheden og sendes bagefter.', devCode: '' };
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
  if (u.needsProfile) { ui.screen = 'profile'; ui.profile = { name: u.name || '', club: u.club || '', busy: false, error: '' }; renderAll(); return; }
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
  ui.screen = 'boot'; ui.bootError = ''; renderAll();
  try { await store.ready(); }
  catch (e) { ui.bootError = 'Kan ikke bruge lagring på enheden (privat tilstand?).'; renderAll(); return; }
  try { setUser(await core.me(), false); }
  catch (e) {
    if (e && e.status === 401) { ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' }; renderAll(); }
    else if (e && e.net) {
      var cached = core.cachedUser();
      if (cached) setUser(cached, true);
      else { ui.screen = 'boot'; ui.bootError = 'Ingen forbindelse til serveren. Du skal have net første gang, du logger ind.'; renderAll(); }
    } else { ui.screen = 'boot'; ui.bootError = errMsg(e); renderAll(); }
  }
}
async function loginRequest(email) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try { var r = await core.loginRequest(email); ui.login.step = 'code'; ui.login.email = email; ui.login.code = ''; ui.login.devCode = r.devCode ? String(r.devCode) : ''; }
  catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function loginVerify(code) {
  ui.login.busy = true; ui.login.error = ''; renderView();
  try { var u = await core.loginVerify(ui.login.email, code); ui.login.busy = false; setUser(u, false); return; }
  catch (e) { ui.login.error = errMsg(e); }
  ui.login.busy = false; renderView();
}
async function saveProfile() {
  var p = ui.profile, name = (p.name || '').trim(), club = (p.club || '').trim();
  if (!name || !club) { p.error = 'Udfyld både navn og klub.'; renderView(); return; }
  p.busy = true; p.error = ''; renderView();
  try {
    var u = await core.saveProfile(name, club);
    p.busy = false;
    if (!u.app_role) { ui.screen = 'role'; ui.role = { busy: false, error: '' }; renderAll(); } else enterApp();
    return;
  } catch (e) { p.error = errMsg(e); }
  p.busy = false; renderView();
}
/* PUT /me kræver navn og klub; app_role sendes med */
async function putMe(name, club, role) {
  var r = await core.api('PUT', 'me', { name: name, club: club, app_role: role });
  if (!r.user) throw { message: 'Serveren svarede ikke som forventet.' };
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
  if (!name || !club) { s.error = 'Udfyld både navn og klub.'; s.saved = false; renderView(); return; }
  s.busy = true; s.error = ''; s.saved = false; renderView();
  try { await putMe(name, club, s.role || core.user.app_role); s.saved = true; ensureSelection(); renderHeader(); }
  catch (e) { s.error = e && e.net ? 'Du skal have net for at gemme.' : errMsg(e); }
  s.busy = false; renderView();
}
async function doLogout() {
  ui.logoutErr = '';
  try { await core.logout(); }
  catch (e) { if (!(e && e.status === 401)) { ui.logoutErr = e && e.net ? 'Du skal have net for at logge ud.' : errMsg(e); ui.logoutAsk = false; renderHeader(); return; } }
  core.clearSession(docs.pending() > 0);
  docs.reset(); ui.meetId = null; ui.tab = 'swimmers'; ui.menu = false; ui.logoutAsk = false;
  ui.screen = 'login'; ui.login = { step: 'email', email: '', code: '', busy: false, error: '', devCode: '' };
  renderAll();
}

/* ---------- visning: header ---------- */
function renderAll() { renderHeader(); renderView(false); }
SP.renderAll = renderAll;
function fmtOff(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + ' min'; }
SP.fmtOffset = fmtOff;
function renderHeader() {
  var app = ui.screen === 'app';
  document.body.classList.toggle('noauth', !app);
  var m = app ? curMeet() : null;
  $('#brandMeet').textContent = app ? (m ? m.name : 'Intet stævne valgt') : '';
  $('#tabs').innerHTML = visibleTabs().map(function (t) {
    return '<button class="tab" id="tab-' + t.id + '" role="tab" data-act="tab" data-tab="' + t.id + '" aria-selected="' + (ui.tab === t.id) + '">' + esc(t.label) + '</button>';
  }).join('');
  var ob = $('#offsetBar');
  if (app && m) {
    var o = SP.offsetMin();
    ob.hidden = false;
    ob.innerHTML = '<button class="btn sm off-b" data-act="offset" data-d="-5" aria-label="5 minutter tidligere">−5</button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="-1" aria-label="1 minut tidligere">−1</button>' +
      '<button class="off-v' + (o ? ' nz' : '') + '" data-act="offset" data-d="0" aria-label="Tidsforskydning ' + fmtOff(o) + '. Tryk for at nulstille"><small>Forskydning</small><b id="offVal">' + fmtOff(o) + '</b></button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="1" aria-label="1 minut senere">+1</button>' +
      '<button class="btn sm off-b" data-act="offset" data-d="5" aria-label="5 minutter senere">+5</button>';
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
  var u = core.user, role = u.app_role === 'coach' ? 'Træner' : u.app_role === 'parent' ? 'Forælder / holdleder' : '';
  var h = '<div><b>' + esc(u.name || '(uden navn)') + '</b><div class="small muted">' + esc(u.club || '') + (role ? ' · ' + role : '') + '</div><div class="small muted ow">' + esc(u.email) + '</div></div>';
  if (ui.logoutAsk) {
    h += '<div class="panel danger"><p class="small">Der er ændringer, der ikke er sendt til serveren endnu. De gemmes på enheden og sendes, næste gang du logger ind.</p>' +
      '<button class="btn danger" id="btnLogoutGo" data-act="logoutGo">Log ud alligevel</button><button class="btn" data-act="logoutCancel">Annuller</button></div>';
  } else h += '<button class="btn" id="btnSettings" data-act="settings">Indstillinger</button><button class="btn" id="btnLogout" data-act="logout">Log ud</button>';
  if (ui.logoutErr) h += '<div class="err">' + esc(ui.logoutErr) + '</div>';
  mn.innerHTML = h;
}

/* ---------- visning: hoved ---------- */
function renderView(keepScroll) {
  var v = $('#view'), y = window.pageYOffset, fid = document.activeElement && document.activeElement.id;
  if (ui.screen !== 'app') {
    v.innerHTML = ui.screen === 'login' ? viewLogin() : ui.screen === 'profile' ? viewProfile() : ui.screen === 'role' ? viewRole() : viewBoot();
    var f = v.querySelector('input:not([disabled])');
    if (f && !(document.activeElement && v.contains(document.activeElement))) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return;
  }
  var t = tabById(ui.tab), h;
  if (ui.tab === 'settings') h = viewSettings();
  else if (!t) h = '';
  else if (t.needsMeet && !curMeet()) h = '<div class="card empty"><p>Vælg eller opret et stævne for at komme i gang.</p><button class="btn primary" data-act="tab" data-tab="meets" id="btnToMeets">Gå til Stævner</button></div>';
  else h = (t.needsMeet ? ctxBar() : '') + ((ui.tab === 'meets' || ui.tab === 'next') && SP.newsBanner ? SP.newsBanner() : '') + t.render();
  v.innerHTML = h;
  if (t && ui.tab !== 'settings' && t.after) t.after(v);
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
    h += '<label class="sr-only" for="selMeet">Stævne</label><select id="selMeet" data-chg="meet" class="ctx-sel">' +
      ms.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === ui.meetId ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
  } else h += '<span class="ctx-one" id="selMeet" title="Stævne">' + esc(m ? m.name : '') + '</span>';
  if (m && m.sessions.length > 1) {
    h += '<label class="sr-only" for="selSess">Afsnit</label><select id="selSess" data-chg="session" class="ctx-sel">' +
      m.sessions.map(function (x) { return '<option value="' + esc(x.id) + '"' + (s && x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
  } else if (m && m.sessions.length) h += '<span class="ctx-one" id="selSess" title="Afsnit">' + esc(m.sessions[0].name) + '</span>';
  return h + '</div>' + (m && !m.sessions.length ? '<div class="note">Stævnet har ingen afsnit endnu. Hent startlister under Stævner.</div>' : '');
}

function viewBoot() {
  if (ui.bootError) return '<div class="card login"><h2>Kunne ikke starte</h2><div class="err">' + esc(ui.bootError) + '</div><button class="btn primary" id="btnRetry" data-act="bootRetry">Prøv igen</button></div>';
  return '<div class="card login"><p class="muted">Indlæser…</p></div>';
}
function viewLogin() {
  var l = ui.login, h = '';
  if (l.step === 'email') h += '<div class="card login teaser"><h2>Stævneplan</h2><p>Din plan for svømmestævnet: markér dine svømmere, følg med i hvornår de skal i vandet, og få styr på tiderne – også uden net i hallen.</p></div>';
  h += '<div class="card login"><h2>Log ind</h2>';
  if (l.step === 'email') {
    h += '<p class="muted" style="margin-top:6px">Skriv din e-mail, så sender vi en 6-cifret kode. Du behøver ingen adgangskode.</p>' +
      '<form data-form="loginEmail" novalidate><div class="field"><label for="loginEmail">E-mail</label>' +
      '<input type="email" id="loginEmail" data-input="loginEmail" autocomplete="email" inputmode="email" autocapitalize="off" value="' + esc(l.email) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary wide" id="btnSendCode" type="submit"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Sender…' : 'Send kode') + '</button></form>';
  } else {
    h += '<p class="muted" style="margin-top:6px">Vi har sendt en kode til <b class="ow">' + esc(l.email) + '</b>. Den gælder i 15 minutter.</p>';
    if (l.devCode) h += '<div class="note" id="devNote"><b>Udviklingstilstand:</b> koden er <b>' + esc(l.devCode) + '</b></div>';
    h += '<form data-form="loginCode" novalidate><div class="field"><label for="loginCode">Kode</label>' +
      '<input type="text" class="code-in" id="loginCode" data-input="loginCode" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" value="' + esc(l.code) + '"' + (l.busy ? ' disabled' : '') + '></div>' +
      (l.error ? '<div class="err">' + esc(l.error) + '</div>' : '') +
      '<button class="btn primary wide" id="btnLogin" type="submit"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Logger ind…' : 'Log ind') + '</button></form>' +
      '<div class="row" style="margin-top:10px"><button class="btn ghost" id="btnResend" data-act="loginResend"' + (l.busy ? ' disabled' : '') + '>Send ny kode</button>' +
      '<button class="btn ghost" id="btnChangeEmail" data-act="loginBack"' + (l.busy ? ' disabled' : '') + '>Skift e-mail</button></div>';
  }
  return h + '</div>';
}
function viewProfile() {
  var p = ui.profile;
  return '<div class="card login"><h2>Din profil</h2><p class="muted" style="margin-top:6px">Fortæl os, hvem du er. E-mail: ' + esc(core.user ? core.user.email : '') + '</p>' +
    '<form data-form="profile" novalidate><div class="field"><label for="profName">Navn</label><input type="text" id="profName" data-input="profName" autocomplete="name" value="' + esc(p.name) + '"></div>' +
    '<div class="field"><label for="profClub">Svømmeklub</label><input type="text" id="profClub" data-input="profClub" autocomplete="organization" value="' + esc(p.club) + '"></div>' +
    (p.error ? '<div class="err">' + esc(p.error) + '</div>' : '') +
    '<button class="btn primary wide" id="btnSaveProfile" type="submit"' + (p.busy ? ' disabled' : '') + '>' + (p.busy ? 'Gemmer…' : 'Gem') + '</button></form></div>';
}
function roleButtons(cur, act) {
  return '<div class="roles"><button class="role-b" data-act="' + act + '" data-role="parent" aria-pressed="' + (cur === 'parent') + '"><b>Forælder / holdleder</b><span>Følg dine svømmere og hold, og se hvornår de skal i vandet.</span></button>' +
    '<button class="role-b" data-act="' + act + '" data-role="coach" aria-pressed="' + (cur === 'coach') + '"><b>Træner</b><span>Som forælder, plus raceplaner for svømmerne.</span></button></div>';
}
function viewRole() {
  var r = ui.role;
  return '<div class="card login"><h2>Hvordan bruger du Stævneplan?</h2><p class="muted" style="margin-top:6px">Du kan altid skifte under Indstillinger.</p>' +
    roleButtons(null, 'chooseRole') + (r.busy ? '<p class="muted">Gemmer…</p>' : '') + (r.error ? '<div class="err">' + esc(r.error) + '</div>' : '') + '</div>';
}
function viewSettings() {
  var s = ui.set;
  return '<section class="card" id="settingsCard"><h2>Indstillinger</h2><p class="small muted" style="margin-top:4px">E-mail: <span class="ow">' + esc(core.user.email) + '</span></p>' +
    '<form data-form="settings" novalidate><div class="field" style="margin-top:10px"><label for="setName">Navn</label><input type="text" id="setName" data-input="setName" autocomplete="name" value="' + esc(s.name) + '"></div>' +
    '<div class="field"><label for="setClub">Svømmeklub</label><input type="text" id="setClub" data-input="setClub" autocomplete="organization" value="' + esc(s.club) + '"></div>' +
    '<div class="lbl" style="margin-bottom:4px">Rolle</div>' + roleButtons(s.role, 'setRole') +
    (s.error ? '<div class="err">' + esc(s.error) + '</div>' : '') + (s.saved ? '<div class="note ok" id="setSaved">Gemt.</div>' : '') +
    '<button class="btn primary" id="btnSaveSettings" type="submit"' + (s.busy ? ' disabled' : '') + '>' + (s.busy ? 'Gemmer…' : 'Gem') + '</button></form></section>' +
    '<section class="card"><h2>Konto</h2><p class="small muted" style="margin:4px 0 8px">' + (SP.unsynced() ? SP.unsynced() + ' ændringer er endnu ikke sendt til serveren.' : 'Alt er synkroniseret.') + '</p>' +
    '<button class="btn" id="btnLogout2" data-act="logout">Log ud</button></section>';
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
    case 'loginResend': loginRequest(ui.login.email); return;
    case 'loginBack': ui.login.step = 'email'; ui.login.error = ''; ui.login.devCode = ''; renderView(); return;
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
    if (!/^\S+@\S+\.\S+$/.test(em)) { ui.login.error = 'Skriv en gyldig e-mail.'; renderView(); return; }
    loginRequest(em);
  } else if (k === 'loginCode') {
    var c = (ui.login.code || '').replace(/\D/g, '');
    if (c.length !== 6) { ui.login.error = 'Koden har 6 cifre.'; renderView(); return; }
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
