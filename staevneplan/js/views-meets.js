/* Stævneplan – fanen "Stævner": mine stævner, opret fra svømmetider.dk-link (med valg af startlister), hent flere startlister,
   del via e-mail (adgang) og slet (kun ejeren). Samme stævnetabel og samme kilde-flow som Stævnestatistik. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, core = SP.core, S = SP.S, U = window.SSUtil;
var errMsg = U.errMsg, fmtRange = U.fmtRange, fmtIso = U.fmtIso;
var t = SP.t, tn = SP.tn;   /* ordbog: js/lang.js (nøgler sp.meets./sp.update.) */
var svm = SSSources.register(SSSources.svommetider(core));
var parseSwimifyText = SSParser.parseSwimifyText;

ui.arcOpen = false; ui.nm = null; ui.upd = null; ui.delPanel = null; ui.rmAccess = null; ui.news = {}; ui.inviteEmail = ''; ui.accErr = ''; ui.accBusy = false;

function newSt(extra) { return Object.assign({ url: '', busy: false, stage: '', error: '', data: null, cands: [], checked: [], errs: [], progress: '', done: false, made: 0 }, extra || {}); }
function refreshSt(st) { if ((ui.nm === st || ui.upd === st) && ui.screen === 'app' && ui.tab === 'meets') SP.renderView(); }

/* ---------- stævne- og afsnitsobjekter (som i Stævnestatistik) ---------- */
function newMeetObj(name) {
  return { id: U.uid(), name: name || t('sp.meets.defaultName'), venue: '', poolLength: 25, electronicTiming: false, laneNumbers: [], sessions: [], createdAt: U.now(), updatedAt: U.now() };
}
function addSessionFromParsed(m, parsed, name, source) {
  var s = { id: U.uid(), name: name, date: parsed.dateText || '', order: m.sessions.length + 1, currentEventId: null,
            importedFrom: source, laneNumbers: parsed.laneNumbers.slice(), events: [] };
  parsed.events.forEach(function (e) {
    s.events.push({ id: U.uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender,
                    relay: e.relay, round: e.round || undefined, roundLabel: e.roundLabel || undefined, heats: e.heats, lanes: (e.lanes || []).slice(), heatTimes: Object.assign({}, e.heatTimes || {}),
                    entries: e.entries.map(function (x) { return Object.assign({}, x); }) });
  });
  if (parsed.date) s.dateIso = parsed.date;
  s.currentEventId = s.events.length ? s.events[0].id : null;
  m.sessions.push(s);
  if (!m.name || m.name === 'Nyt stævne' || m.name === t('sp.meets.defaultName')) m.name = parsed.meetName || m.name;
  if (!m.venue) m.venue = parsed.venue || '';
  if (m.sessions.length === 1 && parsed.poolLength) m.poolLength = parsed.poolLength;
  var lanes = {}; (m.laneNumbers || []).concat(parsed.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  core.touchMeet(m);
  return s;
}
var applySource = SPUpdate.applySource;

/* ---------- svømmetider.dk ---------- */
var fileKey = SPUpdate.fileKey, EL = window.SSEntryList;
async function srcLookup(st, input) {
  st.busy = true; st.stage = 'lookup'; st.error = ''; st.data = null; refreshSt(st);
  try { return await svm.lookup(input); }
  catch (e) { st.error = errMsg(e); return null; }
  finally { st.busy = false; st.stage = ''; }
}
/* deltagerliste (+ tidsplan) ind i stævnet som afsnit af slagsen 'entries'. En tidsplan alene importeres ikke, men opdaterer eksisterende deltagerliste-afsnit. */
async function importEntryFiles(mid, ents, scs, st) {
  var made = 0, sc = null, scFile = null, i, m;
  for (i = 0; i < scs.length && !sc; i++) {
    st.progress = t('sp.meets.fetching', { i: i + 1, n: scs.length, name: scs[i].name }); refreshSt(st);
    try {
      var tx = await svm.extractPdfText(await svm.fetchFile(S.meets[mid].source.id, scs[i])), ps = EL.parseSchedule(tx);
      if (EL.scheduleOk(ps)) { sc = ps; scFile = scs[i]; } else (st.notes = st.notes || []).push(t('sp.meets.scheduleUnreadable', { name: scs[i].name }));
    } catch (e) { (st.notes = st.notes || []).push(t('sp.meets.scheduleUnreadable', { name: scs[i].name })); }
  }
  for (i = 0; i < ents.length; i++) {
    var f = ents[i]; m = S.meets[mid];
    if (!m || m.deleted) break;
    st.progress = t('sp.meets.fetching', { i: i + 1, n: ents.length, name: f.name }); refreshSt(st);
    try {
      var p = EL.parseEntryList(await svm.extractPdfText(await svm.fetchFile(m.source.id, f)));
      if (!p.events.length) throw new Error(t('sp.meets.noEvents'));
      m = S.meets[mid]; if (!m || m.deleted) break;
      var res = EL.importEntries(m, p, sc, { sourceFile: fileKey(f), scheduleFile: scFile ? fileKey(scFile) : null, focusKeys: focusKeysOf([{ events: p.events }].concat(EL.entriesSessions(m))) });
      if (!m.venue) m.venue = p.venue || '';
      if (!m.sessions.length && p.poolLength) m.poolLength = p.poolLength;
      core.touchMeet(m);
      if (!res.sessions.length) (st.notes = st.notes || []).push(t('sp.meets.entriesCovered'));
      else {
        made++;
        if (res.hadOld) {
          var rep = SPUpdate.buildReport(res.changes, { newSession: { events: p.events }, oldSession: null });
          rep.name = EL.ENTRY_NAME; (st.reports = st.reports || []).push(rep);
        }
      }
    } catch (e) { st.errs.push(f.name + ': ' + errMsg(e)); }
  }
  if (!ents.length && sc) {
    m = S.meets[mid];
    var ar = m && EL.applySchedule(m, sc, { scheduleFile: fileKey(scFile) });
    if (ar) { core.touchMeet(m); made++; } else (st.notes = st.notes || []).push(t('sp.meets.scheduleAlone'));
  }
  return made;
}
async function importStartlists(mid, allFiles, st) {
  var made = 0; st.errs = []; st.notes = [];
  var files = allFiles.filter(function (f) { return !f._kind || f._kind === 'startlist'; });
  var m0 = S.meets[mid], entN = m0 ? EL.entriesSessions(m0).reduce(function (n, s) { return n + s.events.length; }, 0) : 0;
  for (var i = 0; i < files.length; i++) {
    var f = files[i], m = S.meets[mid];
    if (!m || m.deleted) break;
    st.progress = t('sp.meets.fetching', { i: i + 1, n: files.length, name: f.name }); refreshSt(st);
    try {
      var buf = await svm.fetchFile(m.source.id, f);
      var txt = await svm.extractPdfText(buf), p = null;
      try { p = SSParser.dateFromLabel(parseSwimifyText(txt), f.name || fileKey(f)); } catch (e) { p = null; }
      if (!p || !p.events.length) throw new Error(t('sp.meets.noEvents'));
      m = S.meets[mid]; if (!m || m.deleted) break;
      var sid = await askUpdate(st, mid, p, f);
      m = S.meets[mid]; if (!m || m.deleted) break;
      if (sid) {
        var rep = updateSessionFromParsed(mid, sid, p);
        if (rep) { (st.reports = st.reports || []).push(rep); made++; continue; }
      }
      var s = addSessionFromParsed(m, p, f.name || fileKey(f), 'pdf');
      s.sourceFile = fileKey(f); core.touchMeet(m); made++;
    } catch (e) { st.errs.push(f.name + ': ' + errMsg(e)); }
  }
  var mm = S.meets[mid];
  if (mm && !mm.deleted) {
    made += await importEntryFiles(mid, allFiles.filter(function (f) { return f._kind === 'entries'; }), allFiles.filter(function (f) { return f._kind === 'schedule'; }), st);
    mm = S.meets[mid];
    /* opgradering: løb der nu står i en startliste forsvinder fra deltagerlisten */
    if (mm && !mm.deleted && entN) {
      var rec = EL.reconcile(mm);
      if (rec.events) { core.touchMeet(mm); st.notes.push(tn('sp.meets.entriesUpgraded', rec.events)); }
    }
  }
  st.progress = ''; st.made = made;
  return made;
}
/* ---------- opdatering af eksisterende afsnit ---------- */
function focusKeysOf(sessions) {
  var o = {};
  sessions.forEach(function (s) { (s.events || []).forEach(function (ev) { (ev.entries || []).forEach(function (e) { if (SP.focusOf(e).on) o[SSStartlist.swimmerKey(e)] = 1; }); }); });
  return Object.keys(o);
}
function planDocs(mid) { return SP.docs.list(mid, 'rp').filter(function (p) { return SPRaceplan.hasContent(p.v); }); }
function askUpdate(st, mid, p, f) {
  var m = S.meets[mid], best = m && SSStartlist.bestMatch(p, { sessions: m.sessions.filter(function (x) { return !EL.isEntries(x); }) });
  if (!best || st !== ui.upd) return Promise.resolve(null);
  var rep = SPUpdate.buildReport(SSStartlist.diffSession(best.session, p, focusKeysOf([best.session, { events: p.events }])), { oldSession: best.session });
  return new Promise(function (resolve) {
    st.ask = { sid: best.session.id, name: best.session.name, file: f.name || fileKey(f), lines: rep.focus.map(function (x) { return (x.name ? x.name + ': ' : '') + x.text; }).concat(rep.lines), resolve: resolve };
    refreshSt(st);
  });
}
function answerAsk(upd) { var st = ui.upd, a = st && st.ask; if (!a) return; st.ask = null; a.resolve(upd ? a.sid : null); }
function updateSessionFromParsed(mid, sid, p) {
  var m = S.meets[mid], idx = -1;
  m.sessions.forEach(function (x, i) { if (x.id === sid) idx = i; });
  if (idx < 0) return null;
  var old = m.sessions[idx], plans = planDocs(mid);
  var before = SPUpdate.orphanIds(m, plans);
  var changes = SSStartlist.diffSession(old, p, focusKeysOf([old].concat([{ events: p.events }])));
  var res = SSStartlist.applyUpdate(old, p);
  m.sessions[idx] = res.session;
  var lanes = {}; (m.laneNumbers || []).concat(p.laneNumbers).forEach(function (n) { lanes[n] = 1; });
  m.laneNumbers = Object.keys(lanes).map(Number).sort(function (a, b) { return a - b; });
  core.touchMeet(m);
  var after = SPUpdate.orphanIds(m, plans);
  var rep = SPUpdate.buildReport(changes, { oldSession: old, newSession: res.session, orphans: SPUpdate.newOrphans(before, after).length });
  rep.name = old.name;
  return rep;
}

async function nmFetch() {
  var st = ui.nm; if (!st || st.busy) return;
  var u = (st.url || '').trim();
  if (!u) { st.error = t('sp.meets.needLink'); SP.renderView(); return; }
  var d = await srcLookup(st, u);
  if (d) { st.data = d; st.cands = SPUpdate.fileCands(d, null); st.checked = SPUpdate.defaultChecks(st.cands, null); }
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
  if (!st.errs.length) { ui.nm = null; SP.toast((n ? tn('sp.meets.createdWith', n) : t('sp.meets.created')) + ((st.notes || []).length ? ' ' + st.notes.join(' ') : '')); }
  SP.renderAll();
}
async function updOpen() {
  var m = SP.curMeet(); if (!m || !m.source) return;
  var st = ui.upd = newSt({ mid: m.id });
  var d = await srcLookup(st, String(m.source.id));
  var mm = S.meets[st.mid];
  if (d && mm) {
    var sig = SPUpdate.sourceSig(mm), chg = SPUpdate.changedKeys(mm.files, d);
    applySource(mm, d, true);
    if (SPUpdate.sourceSig(mm) !== sig) core.touchMeet(mm);
    st.data = d; st.cands = SPUpdate.fileCands(d, mm, true).map(function (f) { return chg[fileKey(f)] ? Object.assign({}, f, { _changed: true }) : f; });
    st.checked = SPUpdate.defaultChecks(st.cands, mm);
    /* Listen er set: beskeden forsvinder, og den samme kilde giver ikke ny besked */
    ui.news[mm.id] = null;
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
  ui.news[st.mid] = null;
  if (!st.errs.length && !(st.reports && st.reports.length) && !(st.notes && st.notes.length)) { if (ui.upd === st) ui.upd = null; SP.toast(tn('sp.meets.added', n)); }
  SP.renderAll();
}

/* ---------- adgang ---------- */
async function inviteAccess() {
  var m = SP.curMeet(); if (!m) return;
  var em = (ui.inviteEmail || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) { ui.accErr = t('sp.login.badEmail'); SP.renderView(); return; }
  if (S.queue.indexOf('m:' + m.id) !== -1) { ui.accErr = t('sp.meets.notSynced'); SP.renderView(); return; }
  ui.accBusy = true; ui.accErr = ''; SP.renderView();
  try {
    var r = await core.api('POST', 'meets/' + m.id + '/access', { email: em });
    m.access = r.access || m.access; ui.inviteEmail = ''; core.saveMeetsLocal();
    SP.toast(t('sp.meets.invited', { email: em }));
  } catch (e) { ui.accErr = errMsg(e); }
  ui.accBusy = false; SP.renderView();
}
async function removeAccess() {
  var m = SP.curMeet(), em = ui.rmAccess; if (!m || !em) return;
  ui.rmAccess = null; ui.accErr = '';
  try {
    var r = await core.api('DELETE', 'meets/' + m.id + '/access?email=' + encodeURIComponent(em));
    m.access = r.access || m.access; core.saveMeetsLocal();
    SP.toast(t('sp.meets.accessRemoved'));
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
  (st.notes || []).forEach(function (n) { h += '<p class="small muted srcNote">' + esc(n) + '</p>'; });
  return h;
}
function placeText(v) { return v ? [v.name, v.address, [v.postcode, v.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''; }
function srcPreviewHtml(d) {
  var x = d.meet || {}, rows = [], dt = fmtRange(x.startDate, x.endDate);
  rows.push(esc(t('sp.meets.date')) + ' ' + (dt ? esc(dt) : '–'));
  rows.push(esc(t('sp.meets.pool')) + ' ' + (x.poolLength ? x.poolLength + ' m' : '–'));
  if (x.organizer) rows.push(esc(t('sp.meets.organizer')) + ' ' + esc(x.organizer));
  if (x.venue && x.venue.name) rows.push(esc(t('sp.meets.place')) + ' ' + esc(placeText(x.venue)));
  return '<h3 style="margin-top:12px">' + esc(x.name) + '</h3><p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
}
function srcFilesHtml(st, mode) {
  if (!st.cands.length) return '<p class="small muted" style="margin-top:12px">' + esc(mode === 'nm' ? t('sp.meets.noListsYet') : t('sp.meets.noNewLists')) + '</p>';
  return '<h3 style="margin-top:12px">' + esc(t('sp.meets.listsFound', { n: st.cands.length })) + '</h3><p class="small muted">' + esc(t('sp.meets.pickLists')) + '</p><div class="list">' +
    st.cands.map(function (f, i) {
      var id = 'srcF-' + mode + '-' + i;
      return '<label class="switch" for="' + id + '"><input type="checkbox" id="' + id + '" data-chg="srcFile" data-mode="' + mode + '" data-i="' + i + '"' + (st.checked[i] ? ' checked' : '') + (st.busy ? ' disabled' : '') + '>' +
        '<span>' + esc(f.name) + (f._kind === 'entries' ? ' <span class="small muted">· ' + esc(t('sp.meets.kind.entries')) + '</span>' : f._kind === 'schedule' ? ' <span class="small muted">· ' + esc(t('sp.meets.kind.schedule')) + '</span>' : '') + (f.date ? ' <span class="small muted">· ' + esc(fmtIso(f.date)) + '</span>' : '') + (f._have ? ' <span class="small muted">· ' + (f._changed ? t('sp.meets.changedSince') : esc(t('sp.meets.haveIt'))) + '</span>' : '') + '</span></label>';
    }).join('') + '</div>';
}
function viewNewMeet() {
  var st = ui.nm, h = '<div class="panel" id="nmCard"><h3>' + esc(t('sp.meets.new')) + '</h3>';
  if (st.done) {
    return h + '<p style="margin-top:6px">' + esc(st.made ? tn('sp.meets.doneErrsWith', st.made) : t('sp.meets.doneErrs')) + '</p>' + srcStatusHtml(st) +
      '<div class="row"><button class="btn" id="btnNmClose" data-act="nmCancel">' + esc(t('sp.meets.close')) + '</button></div></div>';
  }
  h += '<form data-form="nmFetch"><div class="field" style="margin-top:8px"><label for="nmUrl">' + esc(t('sp.meets.linkLabel')) + '</label>' +
    '<input type="text" id="nmUrl" data-input="nmUrl" inputmode="url" autocomplete="off" placeholder="https://svømmetider.dk/staevne/?13601/…" value="' + esc(st.url) + '"' + (st.busy ? ' disabled' : '') + '></div>' +
    '<button class="btn primary" type="submit" id="btnNmFetch"' + (st.busy ? ' disabled' : '') + '>' + esc(t('sp.meets.fetchMeet')) + '</button></form>';
  if (st.stage === 'lookup') h += '<p class="muted" style="margin-top:8px">' + esc(t('sp.meets.loadingMeet')) + '</p>';
  h += srcStatusHtml(st);
  if (st.data) {
    var n = srcCount(st);
    h += srcPreviewHtml(st.data) + srcFilesHtml(st, 'nm') +
      '<div class="row"><button class="btn primary" id="btnNmCreate" data-act="nmCreate"' + (st.busy ? ' disabled' : '') + '>' + esc(n > 0 ? tn('sp.meets.createAndFetch', n) : t('sp.meets.create')) + '</button></div>';
  }
  return h + '<div class="row"><button class="btn sm ghost" id="btnNmCancel" data-act="nmCancel"' + (st.busy ? ' disabled' : '') + '>' + esc(t('sp.meets.cancel')) + '</button></div></div>';
}
function reportHtml(r) {
  var h = '<div class="panel" id="updReport" style="margin-top:8px"><p><b>' + esc(t('sp.meets.sessionUpdated', { name: r.name })) + '</b></p>';
  if (r.focus.length) {
    h += '<p class="small" style="margin-top:6px"><b>' + esc(t('sp.meets.yourSwimmers')) + '</b></p><ul class="small" id="updFocus">' + r.focus.map(function (x) {
      return '<li>' + (x.name ? '<span class="' + SP.hl(x.entry) + '"><b>' + esc(x.name) + '</b></span> – ' : '') + esc(x.text) + '</li>';
    }).join('') + '</ul>';
  }
  if (r.lines.length) h += '<p class="small muted" style="margin-top:6px">' + esc(t('sp.meets.total')) + '</p><ul class="small">' + r.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';
  else if (!r.focus.length) h += '<p class="small muted">' + esc(t('sp.meets.noChanges')) + '</p>';
  if (r.orphans) h += '<div class="note" id="updOrphans"><b>' + esc(r.orphanText) + '</b> ' + esc(t('sp.meets.seePlans')) + '</div>';
  return h + '</div>';
}
function newsBanner() {
  var m = SP.curMeet();
  var n = m && ui.news[m.id];
  if (!n || SP.store.get(hideKey(m.id)) === n.sig) return '';
  return '<div class="note" id="newsBanner"><span>' + esc(SPUpdate.newsText(n)) + '</span> ' +
    '<span class="row" style="display:inline-flex;margin:4px 0 0"><button class="btn sm primary" id="btnNewsGet" data-act="newsGet">' + esc(t('sp.meets.newsGet')) + '</button><button class="btn sm ghost" id="btnNewsHide" data-act="newsHide">' + esc(t('sp.meets.newsHide')) + '</button></span></div>';
}
SP.newsBanner = newsBanner;

/* ---------- automatisk kontrol: banner, aldrig automatisk opdatering ---------- */
var checking = {};
/* "Skjul" huskes for præcis denne udgave af kildens startlister */
function hideKey(mid) { return core.K('newshide:' + mid); }
function chkKey(mid) { return core.K('updchk:' + mid); }
async function checkNews() {
  var m = SP.curMeet();
  if (!m || SP.isArchived(m) || !m.source || !m.source.id || checking[m.id] || ui.screen !== 'app') return;
  if (!navigator.onLine) return;
  if (S.queue.indexOf('m:' + m.id) !== -1) return;
  var now = Date.now();
  if (!SPUpdate.shouldCheck(SP.store.get(chkKey(m.id)), now)) return;
  SP.store.set(chkKey(m.id), String(now));
  checking[m.id] = true;
  try {
    var d = await svm.lookup(String(m.source.id)), mm = S.meets[m.id];
    var n = d && mm ? SPUpdate.newsOf(mm, d) : null;
    ui.news[m.id] = n;
    if (ui.meetId === m.id && (ui.tab === 'meets' || ui.tab === 'next')) SP.renderView();
  } catch (e) { /* offline eller fejl: ingen besked */ }
  checking[m.id] = false;
}
/* Afsnit fra et flerdagsstævne, der blev hentet før datoen blev læst af ugedagen i navnet, får den rigtige dato (én gang; synkroniseres som en almindelig ændring) */
function fixSessionDates(m) {
  if (!m || m.deleted) return;
  var changed = false;
  (m.sessions || []).forEach(function (s) {
    if (EL.isEntries(s) || !s.dateIso || !s.name) return;
    var iso = SSParser.dateFromLabel({ dateText: s.date || '', date: s.dateIso }, s.name).date;
    if (iso && iso !== s.dateIso) { s.dateIso = iso; changed = true; }
  });
  if (changed) core.touchMeet(m);
}
SP.afterView = function () { fixSessionDates(SP.curMeet()); checkNews(); };

function viewUpd(st) {
  var h = '<div class="panel" id="updPanel"><h3>' + esc(t('sp.meets.moreLists')) + '</h3>';
  if (st.stage === 'lookup') h += '<p class="muted">' + esc(t('sp.meets.loadingMeet')) + '</p>';
  h += srcStatusHtml(st);
  if (st.ask) {
    h += '<div class="panel" id="updAsk" style="margin-top:8px"><p>' + t('sp.meets.askLike', { name: esc(st.ask.name) }) + '</p>' +
      '<p class="small muted">' + esc(t('sp.meets.askFile', { file: st.ask.file })) + '</p><ul class="small">' + st.ask.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '<p class="small muted">' + esc(t('sp.meets.askKeep')) + '</p>' +
      '<div class="row"><button class="btn primary" id="btnAskUpd" data-act="updAskUpdate">' + esc(t('sp.meets.askUpdate')) + '</button><button class="btn" id="btnAskNew" data-act="updAskNew">' + esc(t('sp.meets.askNew')) + '</button></div></div>';
  } else if (st.data && !st.done) {
    var n = srcCount(st), hv = st.cands.some(function (f, i) { return f._have && st.checked[i]; });
    h += srcFilesHtml(st, 'upd');
    if (st.cands.length) h += '<div class="row"><button class="btn primary" id="btnUpdRun" data-act="updRun"' + (st.busy || !n ? ' disabled' : '') + '>' + esc(hv ? tn('sp.meets.getLists', n) : tn('sp.meets.getAsSessions', n)) + '</button></div>';
  }
  (st.reports || []).forEach(function (r) { h += reportHtml(r); });
  return h + '<div class="row"><button class="btn sm ghost" id="btnUpdClose" data-act="updClose"' + (st.busy ? ' disabled' : '') + '>' + esc(t('sp.meets.close')) + '</button></div></div>';
}
function sessionStats(s) {
  var sw = {}, hs = 0;
  s.events.forEach(function (e) { hs += e.heats || 0; e.entries.forEach(function (x) { sw[SSStartlist.swimmerKey(x)] = 1; }); });
  return { events: s.events.length, heats: hs, swimmers: Object.keys(sw).length };
}
/* ---------- arkiv (pr. bruger, se archive.js) ---------- */
var AT = SPArchive.T;
function archiveBtn(x, cls) {
  var mine = SP.userArchived(x) === true, server = SPArchive.serverArchived(x);
  if (server && !mine) return '';
  return '<button class="btn sm ghost' + (cls ? ' ' + cls : '') + '" data-act="arcToggle" data-id="' + esc(x.id) + '" data-to="' + (mine ? '0' : '1') + '" aria-label="' + esc((mine ? AT.unarchiveBtn : AT.archiveBtn) + ': ' + x.name) + '">' + (mine ? AT.unarchiveBtn : AT.archiveBtn) + '</button>';
}
function meetItemHtml(x) {
  var ev = 0; x.sessions.forEach(function (s) { ev += s.events.length; });
  var sel = x.id === ui.meetId, arch = SP.isArchived(x);
  return '<div class="item mt-item' + (sel ? ' sel' : '') + '"><button class="mt-sel" data-act="selMeet" data-id="' + esc(x.id) + '">' +
    '<span class="grow"><span class="t" style="display:block">' + esc(x.name) + '</span><span class="small muted">' + esc(tn('sp.meets.nSessions', x.sessions.length) + ' · ' + tn('sp.meets.nEvents', ev)) +
    (x.isOwner === false && x.ownerName ? ' · ' + esc(t('sp.meets.sharedBy', { name: x.ownerName })) : '') + '</span>' +
    (x.startDate || x.venue ? '<span class="small muted" style="display:block">' + esc([fmtRange(x.startDate, x.endDate), x.venue].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' +
    (sel ? '<span class="pill done">' + esc(t('sp.meets.selected')) + '</span>' : (arch ? '<span class="pill">' + AT.archivedPill + '</span>' : '')) + '</button>' + archiveBtn(x) + '</div>';
}
function meetListHtml() {
  if (!SP.liveMeets().length) return '<div class="empty">' + esc(t('sp.meets.none')) + '</div>';
  var g = SP.groupMeets(), h = '';
  function sec(title, list, id) { return list.length ? '<h3 class="mt-h" id="' + id + '">' + title + ' (' + list.length + ')</h3><div class="list">' + list.map(meetItemHtml).join('') + '</div>' : ''; }
  h += g.current.length ? sec(AT.current, g.current, 'mtCur') : '<p class="small muted" id="mtNoCur">' + esc(t('sp.meets.noCurrent')) + '</p>';
  h += sec(AT.past, g.past, 'mtPast');
  if (g.archive.length) {
    var open = ui.arcOpen || g.archive.some(function (x) { return x.id === ui.meetId; });
    h += '<button class="btn ghost mt-arc" id="mtArc" data-act="arcOpen" aria-expanded="' + open + '"><span>' + AT.archive + ' (' + g.archive.length + ')</span><span aria-hidden="true">' + (open ? '▾' : '▸') + '</span></button>' +
      (open ? '<div class="list" id="mtArcList">' + g.archive.map(meetItemHtml).join('') + '</div>' : '');
  }
  return '<div class="mt-lists">' + h + '</div>';
}
SP.act.arcOpen = function () { ui.arcOpen = !ui.arcOpen; SP.renderView(); };
SP.act.arcToggle = function (el) {
  var id = el.dataset.id, m = S.meets[id]; if (!m) return;
  var to = el.dataset.to === '1';
  SP.docs.set(id, 'prefs', 'archived', to);
  if (to) {
    if (ui.pinMeet === id) ui.pinMeet = null;
    var before = ui.meetId;
    SP.ensureSelection();
    if (ui.meetId !== before) { SP.saveUi(); if (ui.meetId) SP.openMeet(ui.meetId); }
  }
  SP.toast(to ? t('sp.meets.archivedToast') : t('sp.meets.unarchivedToast'));
  SP.renderAll();
};
/* andre enheder kan have arkiveret stævner: hent prefs (og de øvrige egne dokumenter) for stævner, der ikke er hentet endnu, og kun højst hvert minut */
var lastPrefsPull = 0;
function pullOthers() {
  if (!navigator.onLine || Date.now() - lastPrefsPull < 60000) return;
  lastPrefsPull = Date.now();
  SP.liveMeets().forEach(function (m) { if (m.id !== ui.meetId) SP.docs.pull(m.id); });
}
function meetDetailHtml(m) {
  var h = '<section class="card"><h2>' + esc(m.name) + '</h2>';
  var rows = [];
  if (m.startDate) rows.push(esc(t('sp.meets.date')) + ' ' + esc(fmtRange(m.startDate, m.endDate)));
  var pl = m.venueInfo && m.venueInfo.name ? placeText(m.venueInfo) : (m.venue || '');
  if (pl) rows.push(esc(t('sp.meets.place')) + ' ' + esc(pl));
  if (m.organizer) rows.push(esc(t('sp.meets.organizer')) + ' ' + esc(m.organizer));
  if (rows.length) h += '<p class="small muted" style="margin-top:4px">' + rows.join('<br>') + '</p>';
  var id = m.source && parseInt(m.source.id, 10);
  if (id) {
    h += '<div class="row" style="margin-top:8px"><a class="small" href="https://xn--svmmetider-1cb.dk/staevne/?' + id + '" target="_blank" rel="noopener">' + esc(t('sp.meets.viewSource')) + '</a>' +
      '<button class="btn sm" id="btnUpdOpen" data-act="updOpen"' + (ui.upd && ui.upd.busy ? ' disabled' : '') + '>' + esc(t('sp.meets.moreLists')) + '</button></div>';
    if (ui.upd && ui.upd.mid === m.id) h += viewUpd(ui.upd);
  }
  h += '<div class="row" style="margin-top:8px">' + archiveBtn(m) + (SPArchive.serverArchived(m) && SP.userArchived(m) !== true ? '<span class="small muted" id="arcServerNote">' + AT.serverNote + '</span>' : '') + (SP.isArchived(m) ? '<span class="pill">' + AT.archivedPill + '</span>' : '') + '</div>';
  h += '<h3 style="margin-top:14px">' + esc(t('sp.meets.sessions')) + '</h3>';
  if (!m.sessions.length) h += '<p class="muted">' + esc(t('sp.meets.noSessions')) + '</p>';
  else h += '<div class="list" style="margin-top:6px">' + m.sessions.map(function (s) {
    var st = sessionStats(s);
    return '<div class="item"><div class="grow"><span class="t" style="display:block">' + esc(s.name) + '</span><span class="small muted">' + esc(s.date || '') + (s.date ? ' · ' : '') + esc(tn('sp.meets.nEvents', st.events) + ' · ' + (s.kind === 'entries' ? t('sp.meets.noHeatsYet') : tn('sp.meets.nHeats', st.heats)) + ' · ' + tn('sp.meets.nSwimmers', st.swimmers)) + '</span></div></div>';
  }).join('') + '</div>';
  if (ui.delPanel === m.id) {
    h += '<div class="panel danger" id="delPanel" role="alertdialog" aria-label="' + esc(t('sp.meets.delAria')) + '"><h3>' + t('sp.meets.delTitle', { name: esc(m.name) }) + '</h3>' +
      '<p style="margin-top:6px">' + t('sp.meets.delWarn') + '</p>' +
      '<div class="row"><button class="btn danger" id="btnDelGo" data-act="delMeetGo">' + esc(t('sp.meets.delGo')) + '</button><button class="btn" id="btnDelCancel" data-act="delMeetCancel">' + esc(t('sp.meets.cancel')) + '</button></div></div>';
  } else if (m.isOwner !== false) h += '<div class="row" style="margin-top:12px"><button class="btn sm ghost" id="btnDelMeet" data-act="delMeetAsk">' + esc(t('sp.meets.del')) + '</button></div>';
  else h += '<p class="small muted" id="delOwnerOnly" style="margin-top:12px">' + esc(m.ownerName ? t('sp.meets.ownerOnlyNamed', { name: m.ownerName }) : t('sp.meets.ownerOnly')) + '</p>';
  return h + '</section>' + viewAccess(m);
}
function viewAccess(m) {
  var h = '<section class="card" id="accCard"><h2>' + esc(t('sp.meets.access')) + '</h2><p class="small muted" style="margin-top:4px">' + esc(t('sp.meets.accessHelp')) + '</p>';
  if (!m.access) h += '<p class="muted">' + esc(navigator.onLine ? t('sp.meets.accessLoading') : t('sp.meets.accessNeedsNet')) + '</p>';
  else h += '<div class="list" style="margin-top:8px">' + m.access.map(function (a) {
    var nm = a.name || '', rm = ui.rmAccess === a.email;
    return '<div class="item" style="flex-wrap:wrap"><div class="grow" style="min-width:140px"><span class="t ow" style="display:block">' + esc(nm || a.email) + '</span>' + (nm ? '<span class="small muted ow">' + esc(a.email) + '</span>' : '') + '</div>' +
      (a.isOwner ? '<span class="pill acc">' + esc(t('sp.meets.owner')) + '</span>' : '') + (a.pending ? '<span class="pill warn">' + esc(t('sp.meets.pendingLogin')) + '</span>' : '') +
      (a.isOwner ? '' : '<button class="btn sm ghost" data-act="rmAccAsk" data-email="' + esc(a.email) + '" aria-label="' + esc(t('sp.meets.removeFor', { email: a.email })) + '">' + esc(t('sp.meets.remove')) + '</button>') +
      (rm ? '<div class="panel danger" style="width:100%"><p class="small">' + t('sp.meets.removeAsk', { name: '<b class="ow">' + esc(nm || a.email) + '</b>' }) + '</p><div class="row"><button class="btn danger" id="btnRmGo" data-act="rmAccGo">' + esc(t('sp.meets.removeGo')) + '</button><button class="btn" data-act="rmAccCancel">' + esc(t('sp.meets.cancel')) + '</button></div></div>' : '') + '</div>';
  }).join('') + '</div>';
  h += '<form data-form="invite" class="row" style="margin-top:12px;align-items:flex-end" novalidate><div class="field grow" style="margin:0"><label for="inpInvite">' + esc(t('sp.meets.inviteLabel')) + '</label>' +
    '<input type="email" id="inpInvite" data-input="invite" autocomplete="off" inputmode="email" autocapitalize="off" placeholder="' + esc(t('sp.meets.invitePh')) + '" value="' + esc(ui.inviteEmail) + '"></div>' +
    '<button class="btn primary" id="btnInvite" type="submit"' + (ui.accBusy ? ' disabled' : '') + '>' + esc(ui.accBusy ? t('sp.login.sending') : t('sp.meets.invite')) + '</button></form>';
  if (ui.accErr) h += '<div class="err">' + esc(ui.accErr) + '</div>';
  if (SP.sharePlansHtml) h += SP.sharePlansHtml(m);
  return h + '</section>';
}
function viewMeets() {
  var m = SP.curMeet();
  var h = '<section class="card"><div class="row between"><h2>' + esc(t('sp.meets.title')) + '</h2><button class="btn primary" id="btnNewMeet" data-act="newMeet">' + esc(t('sp.meets.new')) + '</button></div>';
  if (ui.nm) h += viewNewMeet();
  h += meetListHtml() + '</section>';
  return h + (m ? meetDetailHtml(m) : '');
}

SP.registerTab({ id: 'meets', label: function () { return t('sp.meets.title'); }, order: 90, needsMeet: false, render: viewMeets, after: pullOthers });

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
  var pk = SP.pickMeet(); ui.meetId = pk ? pk.id : null; SP.saveUi();
  SP.toast(t('sp.meets.deleted')); SP.renderAll();
};
SP.act.rmAccAsk = function (el) { ui.rmAccess = el.dataset.email; SP.renderView(); };
SP.act.rmAccCancel = function () { ui.rmAccess = null; SP.renderView(); };
SP.act.rmAccGo = removeAccess;
SP.act.updOpen = updOpen;
SP.act.updAskUpdate = function () { answerAsk(true); };
SP.act.updAskNew = function () { answerAsk(false); };
SP.act.newsHide = function () { var m = SP.curMeet(), n = m && ui.news[m.id]; if (n) SP.store.set(hideKey(m.id), n.sig); SP.renderView(); };
SP.act.newsGet = function () { SP.gotoTab('meets'); updOpen(); };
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
