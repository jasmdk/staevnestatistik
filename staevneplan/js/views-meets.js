/* Stævneplan – fanen "Stævner": mine stævner, opret fra svømmetider.dk-link (med valg af startlister), hent flere startlister,
   del via e-mail (adgang) og slet (kun ejeren). Samme stævnetabel og samme kilde-flow som Stævnestatistik. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, core = SP.core, S = SP.S, U = window.SSUtil;
var errMsg = U.errMsg, fmtRange = U.fmtRange, fmtIso = U.fmtIso;
var svm = SSSources.register(SSSources.svommetider(core));
var parseSwimifyText = SSParser.parseSwimifyText;

ui.nm = null; ui.upd = null; ui.delPanel = null; ui.rmAccess = null; ui.inviteEmail = ''; ui.accErr = ''; ui.accBusy = false;

function newSt(extra) { return Object.assign({ url: '', busy: false, stage: '', error: '', data: null, cands: [], checked: [], errs: [], progress: '', done: false, made: 0 }, extra || {}); }
function refreshSt(st) { if ((ui.nm === st || ui.upd === st) && ui.screen === 'app' && ui.tab === 'meets') SP.renderView(); }

/* ---------- stævne- og afsnitsobjekter (som i Stævnestatistik) ---------- */
function newMeetObj(name) {
  return { id: U.uid(), name: name || 'Nyt stævne', venue: '', poolLength: 25, electronicTiming: false, laneNumbers: [], sessions: [], createdAt: U.now(), updatedAt: U.now() };
}
function addSessionFromParsed(m, parsed, name, source) {
  var s = { id: U.uid(), name: name, date: parsed.dateText || '', order: m.sessions.length + 1, currentEventId: null,
            importedFrom: source, laneNumbers: parsed.laneNumbers.slice(), events: [] };
  parsed.events.forEach(function (e) {
    s.events.push({ id: U.uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender,
                    relay: e.relay, heats: e.heats, lanes: (e.lanes || []).slice(), heatTimes: Object.assign({}, e.heatTimes || {}),
                    entries: e.entries.map(function (x) { return Object.assign({}, x); }) });
  });
  if (parsed.date) s.dateIso = parsed.date;
  s.currentEventId = s.events.length ? s.events[0].id : null;
  m.sessions.push(s);
  if (!m.name || m.name === 'Nyt stævne') m.name = parsed.meetName || m.name;
  if (!m.venue) m.venue = parsed.venue || '';
  if (m.sessions.length === 1 && parsed.poolLength) m.poolLength = parsed.poolLength;
  var lanes = {}; (m.laneNumbers || []).concat(parsed.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  core.touchMeet(m);
  return s;
}
function applySource(m, d, keepName) {
  var x = d.meet || {}, v = x.venue || {};
  if (!keepName) { m.name = x.name || m.name; if (x.poolLength) m.poolLength = x.poolLength; }
  m.source = d.source; m.startDate = x.startDate || null; m.endDate = x.endDate || null;
  m.organizer = x.organizer || ''; m.localOrganizer = x.localOrganizer || '';
  m.venueInfo = v;
  m.venue = [v.name, v.city].filter(Boolean).join(', ');
  m.files = d.files || [];
}

/* ---------- svømmetider.dk ---------- */
var WEEKDAY_RANK = { mandag: 0, tirsdag: 1, onsdag: 2, torsdag: 3, fredag: 4, 'lørdag': 5, 'søndag': 6 };
function fileKey(f) { var seg = String(f.url || '').split('/').pop(); try { return decodeURIComponent(seg); } catch (e) { return seg; } }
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
function startlistCands(d, m) {
  var have = {};
  if (m) m.sessions.forEach(function (s) { if (s.sourceFile) have[s.sourceFile] = 1; });
  return sortStartlists((d.files || []).filter(function (f) { return f.type === 'Startliste'; })).filter(function (f) { return !have[fileKey(f)]; });
}
async function srcLookup(st, input) {
  st.busy = true; st.stage = 'lookup'; st.error = ''; st.data = null; refreshSt(st);
  try { return await svm.lookup(input); }
  catch (e) { st.error = errMsg(e); return null; }
  finally { st.busy = false; st.stage = ''; }
}
async function importStartlists(mid, files, st) {
  var made = 0; st.errs = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i], m = S.meets[mid];
    if (!m || m.deleted) break;
    st.progress = 'Henter startliste ' + (i + 1) + ' af ' + files.length + ' (' + f.name + ') …'; refreshSt(st);
    try {
      var buf = await svm.fetchFile(m.source.id, f);
      var txt = await svm.extractPdfText(buf), p = null;
      try { p = parseSwimifyText(txt); } catch (e) { p = null; }
      if (!p || !p.events.length) throw new Error('Fandt ingen løb i PDF\'en – filen er sprunget over.');
      m = S.meets[mid]; if (!m || m.deleted) break;
      var s = addSessionFromParsed(m, p, f.name || fileKey(f), 'pdf');
      s.sourceFile = fileKey(f); core.touchMeet(m); made++;
    } catch (e) { st.errs.push(f.name + ': ' + errMsg(e)); }
  }
  st.progress = ''; st.made = made;
  return made;
}
async function nmFetch() {
  var st = ui.nm; if (!st || st.busy) return;
  var u = (st.url || '').trim();
  if (!u) { st.error = 'Indsæt linket til stævnet.'; SP.renderView(); return; }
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
  S.meets[m.id] = m; S.records[m.id] = {}; core.seqs[m.id] = 0; core.touchMeet(m);
  ui.meetId = m.id; SP.saveUi();
  st.busy = true; st.stage = 'create'; st.error = ''; refreshSt(st);
  var n = files.length ? await importStartlists(m.id, files, st) : 0;
  st.busy = false; st.stage = ''; st.done = true;
  if (!st.errs.length) { ui.nm = null; SP.toast('Stævnet er oprettet' + (n ? ' med ' + n + ' afsnit' : '')); }
  SP.renderAll();
}
async function updOpen() {
  var m = SP.curMeet(); if (!m || !m.source) return;
  var st = ui.upd = newSt({ mid: m.id });
  var d = await srcLookup(st, String(m.source.id));
  var mm = S.meets[st.mid];
  if (d && mm) { st.data = d; st.cands = startlistCands(d, mm); st.checked = st.cands.map(function () { return true; }); }
  refreshSt(st);
}
async function updRun() {
  var st = ui.upd; if (!st || !st.data || st.busy) return;
  var files = st.cands.filter(function (f, i) { return st.checked[i]; });
  if (!files.length) return;
  st.busy = true; st.stage = 'create'; refreshSt(st);
  var n = await importStartlists(st.mid, files, st);
  st.busy = false; st.stage = ''; st.done = true;
  if (!st.errs.length) { if (ui.upd === st) ui.upd = null; SP.toast(n + ' afsnit tilføjet'); }
  SP.renderAll();
}

/* ---------- adgang ---------- */
async function inviteAccess() {
  var m = SP.curMeet(); if (!m) return;
  var em = (ui.inviteEmail || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) { ui.accErr = 'Skriv en gyldig e-mail.'; SP.renderView(); return; }
  if (S.queue.indexOf('m:' + m.id) !== -1) { ui.accErr = 'Stævnet er ikke sendt til serveren endnu. Vent til status viser "Online".'; SP.renderView(); return; }
  ui.accBusy = true; ui.accErr = ''; SP.renderView();
  try {
    var r = await core.api('POST', 'meets/' + m.id + '/access', { email: em });
    m.access = r.access || m.access; ui.inviteEmail = ''; core.saveMeetsLocal();
    SP.toast('Invitation sendt til ' + em);
  } catch (e) { ui.accErr = errMsg(e); }
  ui.accBusy = false; SP.renderView();
}
async function removeAccess() {
  var m = SP.curMeet(), em = ui.rmAccess; if (!m || !em) return;
  ui.rmAccess = null; ui.accErr = '';
  try {
    var r = await core.api('DELETE', 'meets/' + m.id + '/access?email=' + encodeURIComponent(em));
    m.access = r.access || m.access; core.saveMeetsLocal();
    SP.toast('Adgang fjernet');
  } catch (e) { ui.accErr = errMsg(e); }
  SP.renderView();
}

/* ---------- visning ---------- */
function srcCount(st) { return st.cands.filter(function (f, i) { return st.checked[i]; }).length; }
function srcStatusHtml(st) {
  var h = '';
  if (st.progress) h += '<p class="muted" style="margin-top:8px">' + esc(st.progress) + '</p>';
  if (st.error) h += '<div class="err">' + esc(st.error) + '</div>';
  st.errs.forEach(function (e) { h += '<div class="err">' + esc(e) + '</div>'; });
  return h;
}
function placeText(v) { return v ? [v.name, v.address, [v.postcode, v.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''; }
function srcPreviewHtml(d) {
  var x = d.meet || {}, rows = [], dt = fmtRange(x.startDate, x.endDate);
  rows.push('Dato: ' + (dt ? esc(dt) : '–'));
  rows.push('Bassin: ' + (x.poolLength ? x.poolLength + ' m' : '–'));
  if (x.organizer) rows.push('Arrangør: ' + esc(x.organizer));
  if (x.venue && x.venue.name) rows.push('Sted: ' + esc(placeText(x.venue)));
  return '<h3 style="margin-top:12px">' + esc(x.name) + '</h3><p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
}
function srcFilesHtml(st, mode) {
  if (!st.cands.length) return '<p class="small muted" style="margin-top:12px">' + (mode === 'nm' ? 'Startlisterne er ikke lagt op endnu – du kan hente dem senere.' : 'Ingen nye startlister er lagt op endnu.') + '</p>';
  return '<h3 style="margin-top:12px">Startlister fundet (' + st.cands.length + ')</h3><p class="small muted">Vælg hvilke der skal hentes som afsnit:</p><div class="list">' +
    st.cands.map(function (f, i) {
      var id = 'srcF-' + mode + '-' + i;
      return '<label class="switch" for="' + id + '"><input type="checkbox" id="' + id + '" data-chg="srcFile" data-mode="' + mode + '" data-i="' + i + '"' + (st.checked[i] ? ' checked' : '') + (st.busy ? ' disabled' : '') + '>' +
        '<span>' + esc(f.name) + (f.date ? ' <span class="small muted">· ' + esc(fmtIso(f.date)) + '</span>' : '') + '</span></label>';
    }).join('') + '</div>';
}
function viewNewMeet() {
  var st = ui.nm, h = '<div class="panel" id="nmCard"><h3>Nyt stævne</h3>';
  if (st.done) {
    return h + '<p style="margin-top:6px">Stævnet er oprettet' + (st.made ? ' med ' + st.made + ' afsnit' : '') + '. Nogle startlister kunne ikke hentes:</p>' + srcStatusHtml(st) +
      '<div class="row"><button class="btn" id="btnNmClose" data-act="nmCancel">Luk</button></div></div>';
  }
  h += '<form data-form="nmFetch"><div class="field" style="margin-top:8px"><label for="nmUrl">Link til stævnet på svømmetider.dk</label>' +
    '<input type="text" id="nmUrl" data-input="nmUrl" inputmode="url" autocomplete="off" placeholder="https://svømmetider.dk/staevne/?13601/…" value="' + esc(st.url) + '"' + (st.busy ? ' disabled' : '') + '></div>' +
    '<button class="btn primary" type="submit" id="btnNmFetch"' + (st.busy ? ' disabled' : '') + '>Hent stævne</button></form>';
  if (st.stage === 'lookup') h += '<p class="muted" style="margin-top:8px">Henter stævne…</p>';
  h += srcStatusHtml(st);
  if (st.data) {
    var n = srcCount(st);
    h += srcPreviewHtml(st.data) + srcFilesHtml(st, 'nm') +
      '<div class="row"><button class="btn primary" id="btnNmCreate" data-act="nmCreate"' + (st.busy ? ' disabled' : '') + '>' + (n > 0 ? 'Opret stævne og hent ' + n + ' afsnit' : 'Opret stævne') + '</button></div>';
  }
  return h + '<div class="row"><button class="btn sm ghost" id="btnNmCancel" data-act="nmCancel"' + (st.busy ? ' disabled' : '') + '>Annuller</button></div></div>';
}
function viewUpd(st) {
  var h = '<div class="panel" id="updPanel"><h3>Hent flere startlister</h3>';
  if (st.stage === 'lookup') h += '<p class="muted">Henter stævne…</p>';
  h += srcStatusHtml(st);
  if (st.data && !st.done) {
    var n = srcCount(st);
    h += srcFilesHtml(st, 'upd');
    if (st.cands.length) h += '<div class="row"><button class="btn primary" id="btnUpdRun" data-act="updRun"' + (st.busy || !n ? ' disabled' : '') + '>Hent ' + n + ' som afsnit</button></div>';
  }
  return h + '<div class="row"><button class="btn sm ghost" id="btnUpdClose" data-act="updClose"' + (st.busy ? ' disabled' : '') + '>Luk</button></div></div>';
}
function sessionStats(s) {
  var sw = {}, hs = 0;
  s.events.forEach(function (e) { hs += e.heats; e.entries.forEach(function (x) { sw[SSStartlist.swimmerKey(x)] = 1; }); });
  return { events: s.events.length, heats: hs, swimmers: Object.keys(sw).length };
}
function meetListHtml() {
  var all = SP.liveMeets();
  if (!all.length) return '<div class="empty">Ingen stævner endnu. Opret et nyt stævne ud fra et link til stævnet på svømmetider.dk.</div>';
  return '<div class="list" style="margin-top:10px">' + all.map(function (x) {
    var ev = 0; x.sessions.forEach(function (s) { ev += s.events.length; });
    var sel = x.id === ui.meetId;
    return '<button class="item' + (sel ? ' sel' : '') + '" data-act="selMeet" data-id="' + esc(x.id) + '" style="text-align:left;cursor:pointer;width:100%">' +
      '<span class="grow"><span class="t" style="display:block">' + esc(x.name) + '</span><span class="small muted">' + x.sessions.length + ' afsnit · ' + ev + ' løb' +
      (x.isOwner === false && x.ownerName ? ' · delt af ' + esc(x.ownerName) : '') + '</span>' +
      (x.startDate || x.venue ? '<span class="small muted" style="display:block">' + esc([fmtRange(x.startDate, x.endDate), x.venue].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' +
      (sel ? '<span class="pill done">Valgt</span>' : (x.archived ? '<span class="pill">Arkiveret</span>' : '')) + '</button>';
  }).join('') + '</div>';
}
function meetDetailHtml(m) {
  var h = '<section class="card"><h2>' + esc(m.name) + '</h2>';
  var rows = [];
  if (m.startDate) rows.push('Dato: ' + esc(fmtRange(m.startDate, m.endDate)));
  var pl = m.venueInfo && m.venueInfo.name ? placeText(m.venueInfo) : (m.venue || '');
  if (pl) rows.push('Sted: ' + esc(pl));
  if (m.organizer) rows.push('Arrangør: ' + esc(m.organizer));
  if (rows.length) h += '<p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
  var id = m.source && parseInt(m.source.id, 10);
  if (id) {
    h += '<div class="row" style="margin-top:8px"><a class="small" href="https://xn--svmmetider-1cb.dk/staevne/?' + id + '" target="_blank" rel="noopener">Se på svømmetider.dk</a>' +
      '<button class="btn sm" id="btnUpdOpen" data-act="updOpen"' + (ui.upd && ui.upd.busy ? ' disabled' : '') + '>Hent flere startlister</button></div>';
    if (ui.upd && ui.upd.mid === m.id) h += viewUpd(ui.upd);
  }
  h += '<h3 style="margin-top:14px">Afsnit</h3>';
  if (!m.sessions.length) h += '<p class="muted">Ingen afsnit endnu.</p>';
  else h += '<div class="list" style="margin-top:6px">' + m.sessions.map(function (s) {
    var st = sessionStats(s);
    return '<div class="item"><div class="grow"><span class="t" style="display:block">' + esc(s.name) + '</span><span class="small muted">' + esc(s.date || '') + (s.date ? ' · ' : '') + st.events + ' løb · ' + st.heats + ' heats · ' + st.swimmers + ' svømmere/hold</span></div></div>';
  }).join('') + '</div>';
  if (ui.delPanel === m.id) {
    h += '<div class="panel danger" id="delPanel" role="alertdialog" aria-label="Slet stævne"><h3>Slet &quot;' + esc(m.name) + '&quot;?</h3>' +
      '<p style="margin-top:6px">Stævnet og alle dets afsnit slettes for alle med adgang. <b>Kan ikke fortrydes.</b></p>' +
      '<div class="row"><button class="btn danger" id="btnDelGo" data-act="delMeetGo">Slet stævne permanent</button><button class="btn" id="btnDelCancel" data-act="delMeetCancel">Annuller</button></div></div>';
  } else if (m.isOwner !== false) h += '<div class="row" style="margin-top:12px"><button class="btn sm ghost" id="btnDelMeet" data-act="delMeetAsk">Slet stævne</button></div>';
  else h += '<p class="small muted" id="delOwnerOnly" style="margin-top:12px">Kun ejeren' + (m.ownerName ? ' (' + esc(m.ownerName) + ')' : '') + ' kan slette stævnet.</p>';
  return h + '</section>' + viewAccess(m);
}
function viewAccess(m) {
  var h = '<section class="card" id="accCard"><h2>Adgang</h2><p class="small muted" style="margin-top:4px">Inviter andre med e-mail, så de også kan bruge stævnet. De ser kun deres egne valg og planer.</p>';
  if (!m.access) h += '<p class="muted">' + (navigator.onLine ? 'Henter adgangslisten…' : 'Adgangslisten kræver net.') + '</p>';
  else h += '<div class="list" style="margin-top:8px">' + m.access.map(function (a) {
    var nm = a.name || '', rm = ui.rmAccess === a.email;
    return '<div class="item" style="flex-wrap:wrap"><div class="grow" style="min-width:140px"><span class="t ow" style="display:block">' + esc(nm || a.email) + '</span>' + (nm ? '<span class="small muted ow">' + esc(a.email) + '</span>' : '') + '</div>' +
      (a.isOwner ? '<span class="pill acc">Ejer</span>' : '') + (a.pending ? '<span class="pill warn">Afventer login</span>' : '') +
      (a.isOwner ? '' : '<button class="btn sm ghost" data-act="rmAccAsk" data-email="' + esc(a.email) + '" aria-label="Fjern adgang for ' + esc(a.email) + '">Fjern</button>') +
      (rm ? '<div class="panel danger" style="width:100%"><p class="small">Fjern adgang for <b class="ow">' + esc(nm || a.email) + '</b>?</p><div class="row"><button class="btn danger" id="btnRmGo" data-act="rmAccGo">Fjern adgang</button><button class="btn" data-act="rmAccCancel">Annuller</button></div></div>' : '') + '</div>';
  }).join('') + '</div>';
  h += '<form data-form="invite" class="row" style="margin-top:12px;align-items:flex-end" novalidate><div class="field grow" style="margin:0"><label for="inpInvite">Inviter e-mail</label>' +
    '<input type="email" id="inpInvite" data-input="invite" autocomplete="off" inputmode="email" autocapitalize="off" placeholder="navn@eksempel.dk" value="' + esc(ui.inviteEmail) + '"></div>' +
    '<button class="btn primary" id="btnInvite" type="submit"' + (ui.accBusy ? ' disabled' : '') + '>' + (ui.accBusy ? 'Sender…' : 'Inviter') + '</button></form>';
  if (ui.accErr) h += '<div class="err">' + esc(ui.accErr) + '</div>';
  if (SP.sharePlansHtml) h += SP.sharePlansHtml(m);
  return h + '</section>';
}
function viewMeets() {
  var m = SP.curMeet();
  var h = '<section class="card"><div class="row between"><h2>Stævner</h2><button class="btn primary" id="btnNewMeet" data-act="newMeet">Nyt stævne</button></div>';
  if (ui.nm) h += viewNewMeet();
  h += meetListHtml() + '</section>';
  return h + (m ? meetDetailHtml(m) : '');
}

SP.registerTab({ id: 'meets', label: 'Stævner', order: 90, needsMeet: false, render: viewMeets });

SP.act.newMeet = function () { ui.nm = newSt(); SP.renderView(); var f = SP.$('#nmUrl'); if (f) f.focus(); };
SP.act.nmCancel = function () { if (ui.nm && ui.nm.busy) return; ui.nm = null; SP.renderView(); };
SP.act.nmCreate = nmCreate;
SP.act.selMeet = function (el) { ui.nm = null; ui.upd = null; ui.delPanel = null; ui.rmAccess = null; ui.accErr = ''; SP.openMeet(el.dataset.id); SP.renderAll(); };
SP.act.delMeetAsk = function () { var m = SP.curMeet(); ui.delPanel = m && m.isOwner !== false ? m.id : null; SP.renderView(); };
SP.act.delMeetCancel = function () { ui.delPanel = null; SP.renderView(); };
SP.act.delMeetGo = function () {
  var dm = S.meets[ui.delPanel];
  if (dm && dm.isOwner !== false) { var did = dm.id; core.dropLocalMeet(did); SP.docs.drop(did); core.enqueue('x:' + did); }
  ui.delPanel = null; ui.meetId = null; SP.saveUi();
  var ms = SP.liveMeets().filter(function (x) { return !x.archived; }); ui.meetId = ms.length ? ms[0].id : null; SP.saveUi();
  SP.toast('Stævnet er slettet'); SP.renderAll();
};
SP.act.rmAccAsk = function (el) { ui.rmAccess = el.dataset.email; SP.renderView(); };
SP.act.rmAccCancel = function () { ui.rmAccess = null; SP.renderView(); };
SP.act.rmAccGo = removeAccess;
SP.act.updOpen = updOpen;
SP.act.updRun = updRun;
SP.act.updClose = function () { if (ui.upd && ui.upd.busy) return; ui.upd = null; SP.renderView(); };
SP.sub.nmFetch = nmFetch;
SP.sub.invite = inviteAccess;
SP.inp.nmUrl = function (v) { if (ui.nm) ui.nm.url = v; };
SP.inp.invite = function (v) { ui.inviteEmail = v; };
SP.chg.srcFile = function (t) {
  var st = t.dataset.mode === 'upd' ? ui.upd : ui.nm;
  if (st && !st.busy) st.checked[parseInt(t.dataset.i, 10)] = t.checked;
  SP.renderView();
};
})();
