/* Stævneplan – trænernes raceplaner: editor (fuldskærm), fanen "Raceplaner", delte raceplaner og deling.
   Data: bruger-dokumenter 'rp' (se raceplan.js). Forældre ser aldrig noget herfra (alt er bag SP.isCoach()). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, core = SP.core, RP = window.SPRaceplan, SL = window.SSStartlist, SS = window.SSSchedule, L = window.SPLive, D = window.SPDocs, FP = window.SPFocusPoints, t = window.SSI18n.t, tn = window.SSI18n.tn;

/* tekster slås op i ordbogen (lang-views.js) ved visning, så sprogskift virker uden genindlæsning */
var FT = { get head() { return t('sp.plans.fp.head'); }, get oldHead() { return t('sp.hist.ptHead'); }, get times() { return t('sp.plans.times'); }, get ph() { return t('sp.plans.ph.elab'); },
  get swimmer() { return t('sp.plans.role.swimmer'); }, get coach() { return t('sp.plans.role.coach'); },
  get legacyHead() { return t('sp.plans.legacy.head'); }, get legacyHelp() { return t('sp.plans.legacy.help'); } };

var LABELS = {
  get targetTime() { return t('sp.plans.f.targetTime'); }, get splitsPlan() { return t('sp.plans.f.splitsPlan'); }, get actualTime() { return t('sp.plans.f.actualTime'); },
  get actualSplits() { return t('sp.plans.f.actualSplits'); }, get wentWell() { return t('sp.plans.f.wentWell'); }, get improve() { return t('sp.plans.f.improve'); },
  get evalOverall() { return t('sp.plans.f.evalOverall'); },
  /* tidligere felter (kun visning) */
  get tempo() { return t('sp.plans.f.tempo'); }, get start() { return t('sp.plans.f.start'); }, get underwater() { return t('sp.plans.f.underwater'); },
  get turns() { return t('sp.plans.f.turns'); }, get finish() { return t('sp.plans.f.finish'); }, get evalStart() { return t('sp.plans.f.evalStart'); },
  get evalUnderwater() { return t('sp.plans.f.evalUnderwater'); }, get evalTurns() { return t('sp.plans.f.evalTurns'); }, get evalFinish() { return t('sp.plans.f.evalFinish'); },
  get evalTempo() { return t('sp.plans.f.evalTempo'); } };
var TIME_GROUP = { targetTime: 'splitsPlan', actualTime: 'actualSplits' };

ui.rp = null; ui.rpSw = null; ui.rpShared = null;
var saveTimer = null, prevInert = false;

function mid() { var m = SP.curMeet(); return m ? m.id : null; }
function sk(e) { return SL.swimmerKey(e); }
function planId(ev, entry) { return RP.docIdFor(ev.number, sk(entry)); }
function vals(id) { var m = mid(); return m ? docs.get(m, id) : {}; }
function hasPlan(id) { return RP.hasContent(vals(id)); }
function startIdx() { return RP.startIndex(SP.curMeet(), sk); }
function findStart(evId, key) {
  var m = SP.curMeet(); if (!m) return null;
  for (var i = 0; i < m.sessions.length; i++) {
    var s = m.sessions[i];
    for (var j = 0; j < s.events.length; j++) {
      var ev = s.events[j]; if (ev.id !== evId) continue;
      for (var k = 0; k < (ev.entries || []).length; k++) if (sk(ev.entries[k]) === key) return { ev: ev, entry: ev.entries[k], session: s, sessionId: s.id, heat: ev.entries[k].heat };
    }
  }
  return null;
}

/* ---------- knapper andre faner bruger ---------- */
function startBtn(entry, ev, cls) {
  if (!SP.isCoach()) return '';
  var has = hasPlan(planId(ev, entry));
  return '<button class="btn sm rp-b' + (cls ? ' ' + cls : '') + (has ? ' has' : '') + '" data-act="rpOpen" data-ev="' + esc(ev.id) + '" data-sk="' + esc(sk(entry)) + '" aria-label="' + esc(has ? t('sp.plans.startAriaHas', { name: entry.name || '', no: ev.number }) : t('sp.plans.startAria', { name: entry.name || '', no: ev.number })) + '">' +
    esc(has ? t('sp.plans.btnHas') : t('sp.plans.btn')) + '</button>';
}
SP.startActions = function (entry, ev) { return startBtn(entry, ev, ''); };
SP.laneActions = function (entry, ev) { return startBtn(entry, ev, 'rp-ln'); };

/* Svømmere: knap i rækken + liste over svømmerens starter i afsnittet */
SP.swimmerPlansBtn = function (key, name) {
  if (!SP.isCoach()) return '';
  return '<button class="btn sm rp-b rp-sw" data-act="rpSwToggle" data-sk="' + esc(key) + '" aria-expanded="' + (ui.rpSw === key) + '" aria-label="' + esc(t('sp.plans.swAria', { name: name })) + '">' + esc(t('sp.plans.swBtn')) + '</button>';
};
SP.swimmerPlansList = function (key, entry) {
  if (!SP.isCoach() || ui.rpSw !== key) return '';
  var s = SP.curSession(), rows = '';
  ((s && s.events) || []).forEach(function (ev) {
    (ev.entries || []).forEach(function (e) {
      if (sk(e) !== key) return;
      rows += '<div class="rp-sl"><span class="grow">' + esc(t('sp.plans.race', { no: ev.number })) + ' · ' + esc(RP.evLabel(ev)) + (e.heat ? '<small> ' + esc(t('sp.plans.heat', { n: e.heat })) + (e.lane != null ? ' · ' + esc(t('sp.plans.lane', { n: e.lane })) : '') + '</small>' : '') + '</span>' + startBtn(e, ev, '') + '</div>';
    });
  });
  var hist = entry && SP.histBtn ? '<div class="rp-sl">' + SP.histBtn(entry.name, entry.club, entry.birthYear, '') + '</div>' : '';
  return '<div class="rp-swl" id="rpSwl">' + hist + (rows || '<p class="small muted">' + esc(t('sp.plans.noStarts')) + '</p>') + '</div>';
};
SP.act.rpSwToggle = function (el) { ui.rpSw = ui.rpSw === el.dataset.sk ? null : el.dataset.sk; SP.renderView(); };

/* ---------- editor ---------- */
function ovl() {
  var o = document.getElementById('rpRoot');
  if (!o) {
    o = document.createElement('div'); o.id = 'rpRoot'; o.className = 'rp-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', t('sp.plans.dialogAria'));
    document.body.appendChild(o);
  }
  return o;
}
function passed(start) {
  if (!start || !start.session) return false;
  var s = start.session, now = SP.now();
  if (s.dateIso && now.dateIso) { if (s.dateIso < now.dateIso) return true; if (s.dateIso > now.dateIso) return false; }
  var tl = SS.heatTimeline(s), i = L.indexOfHeat(tl, start.ev.id, start.heat || 1);
  if (i < 0 || tl[i].expected == null) return false;
  return tl[i].expected + SP.offsetMin() + L.OVER_GRACE < now.min;
}
function expText(start) {
  if (!start || !start.session) return '';
  var tl = SS.heatTimeline(start.session), i = L.indexOfHeat(tl, start.ev.id, start.heat || 1);
  return i >= 0 && tl[i].expected != null ? SS.fmtHM(tl[i].expected + SP.offsetMin()) : '';
}

function openEditor(o) {
  if (!SP.isCoach() && !o.shared) return;
  ui.rp = { mid: mid(), id: o.id, ctx: o.ctx, start: o.start || null, shared: o.shared || null, saved: false, orphan: !!o.orphan };
  if (!ui.rp.mid) { ui.rp = null; return; }
  var app = document.getElementById('app');
  if (app) { prevInert = !!app.inert; app.inert = true; }
  document.body.classList.add('rp-lock');
  var root = ovl(); root.setAttribute('aria-label', t('sp.plans.dialogAria')); root.hidden = false; root.innerHTML = editorHtml();
  root.scrollTop = 0;
  clearInterval(saveTimer); saveTimer = setInterval(updateSave, 1000); updateSave();
  var b = document.getElementById('rpBack'); if (b) b.focus({ preventScroll: true });
}
function closeEditor() {
  var ae = document.activeElement; if (ae && ae.blur && document.getElementById('rpRoot') && document.getElementById('rpRoot').contains(ae)) ae.blur();   /* udløser evt. ventende change = gem */
  clearInterval(saveTimer); saveTimer = null;
  ui.rp = null;
  var root = document.getElementById('rpRoot'); if (root) { root.hidden = true; root.innerHTML = ''; }
  var app = document.getElementById('app'); if (app) app.inert = prevInert;
  document.body.classList.remove('rp-lock');
  SP.renderView();
}
SP.act.rpClose = closeEditor;
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.rp) closeEditor(); });

SP.act.rpOpen = function (el) {
  var st = findStart(el.dataset.ev, el.dataset.sk); if (!st) return;
  openEditor({ id: planId(st.ev, st.entry), ctx: RP.buildContext(st.ev, st.entry, st.sessionId, (SP.curMeet() || {}).poolLength), start: st });
};
SP.act.rpOpenId = function (el) {
  var id = el.dataset.id, v = vals(id), idx = startIdx(), st = idx[id] || null;
  if (st) st = { ev: st.ev, entry: st.entry, session: st.session, sessionId: st.sessionId, heat: st.heat };
  openEditor({ id: id, ctx: ctxFrom(v), start: st, orphan: !st });
};
SP.act.rpOpenShared = function (el) {
  var sh = ui.rpShared, p = sh && sh.plans && sh.plans[parseInt(el.dataset.i, 10)]; if (!p) return;
  var v = D.values(p.fields), idx = startIdx(), st = idx[p.id] || null;
  if (st) st = { ev: st.ev, entry: st.entry, session: st.session, sessionId: st.sessionId, heat: st.heat };
  openEditor({ id: p.id, ctx: ctxFrom(v), start: st, orphan: !st, shared: { ownerName: p.ownerName, v: v } });
};
function ctxFrom(v) {
  var c = {}; RP.CONTEXT.forEach(function (k) { c[k] = v[k] == null ? null : v[k]; });
  return c;
}

function fieldVal(f) { var r = ui.rp; return r.shared ? r.shared.v[f] : docs.val(r.mid, r.id, f, null); }
/* o: { label } (synlig) eller { aria } (kun skjult label), ph = placeholder */
function taField(f, o) {
  var v = fieldVal(f);
  return '<div class="field">' + (o.label ? '<label for="rp-' + f + '">' + esc(o.label) + '</label>' : '') +
    '<textarea id="rp-' + f + '" rows="3" maxlength="2000"' + (o.label ? '' : ' aria-label="' + esc(o.aria) + '"') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + ' data-chg="rpf" data-f="' + f + '">\n' + esc(v == null ? '' : v) + '</textarea></div>';
}
function timeField(f, ph) {
  var v = fieldVal(f);
  return '<div class="field"><label for="rp-' + f + '">' + esc(LABELS[f]) + '</label>' +
    '<input type="text" id="rp-' + f + '" class="rp-time" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(ph) + '" value="' + esc(v == null ? '' : v) + '" data-chg="rpt" data-input="rpt" data-f="' + f + '">' +
    '<div class="err" id="rpe-' + f + '" role="alert" hidden></div></div>';
}
function splitsBlock(g) {
  var c = ui.rp.ctx, n = RP.splitCount(c.distance, c.legs), leg = RP.legDistance(c.distance, c.legs);
  if (n < 2) return '';
  var cur = fieldVal(g) || [], h = '<div class="rp-spl"><div class="lbl">' + esc(LABELS[g]) + '</div><div class="rp-spg">';
  for (var i = 0; i < n; i++) {
    var lab = Math.min((i + 1) * 50, leg);
    h += '<div class="rp-sp"><label for="rp-' + g + '-' + i + '">' + lab + ' m</label>' +
      '<input type="text" id="rp-' + g + '-' + i + '" class="rp-time" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t('sp.plans.splitPh')) + '" value="' + esc(cur[i] || '') + '" data-g="' + g + '" data-i="' + i + '" data-chg="rps" data-input="rps">' +
      '<small class="rp-cum" id="rp-cum-' + g + '-' + i + '"></small></div>';
  }
  return h + '</div><div class="err" id="rpe-' + g + '" role="alert" hidden></div><p class="small rp-sum" id="rp-sum-' + g + '"></p></div>';
}
/* ---------- fokuspunkter ---------- */
function fpContext() {
  var c = ui.rp.ctx, m = SP.curMeet();
  return { evLabel: c.evLabel, legs: c.legs, distance: c.distance, poolLength: c.poolLength || (m && m.poolLength) || 25 };
}
/* chip-række for feltet f (focusPoints / wentWellPoints / improvePoints); head = synlig overskrift */
function fpChoose(v, f, head) {
  var chosen = FP.chosenIds(v[f]), pts = FP.pointsFor(fpContext()).slice();
  chosen.forEach(function (id) { var p = FP.byId(id); if (p && pts.indexOf(p) === -1) pts.push(p); });   /* tidligere valgte vises altid */
  pts.sort(function (a, b) { return FP.POINTS.indexOf(a) - FP.POINTS.indexOf(b); });
  return '<div class="fp" id="fpBlock-' + f + '"><div class="lbl">' + esc(head) + '</div><div class="fp-chips" role="group" aria-label="' + esc(head) + '">' + pts.map(function (p) {
    return '<label class="fp-chip"><input type="checkbox" data-chg="fpTog" data-f="' + f + '" data-id="' + esc(p.id) + '"' + (chosen.indexOf(p.id) !== -1 ? ' checked' : '') + '><span>' + esc(p.label) + '</span></label>';
  }).join('') + '</div></div>';
}
SP.chg.fpTog = function (el) {
  var r = ui.rp, f = el.dataset.f; if (!r || r.shared || RP.POINT_FIELDS.indexOf(f) === -1) return;
  var next = FP.toggled(docs.val(r.mid, r.id, f, null), el.dataset.id, el.checked);
  saveField(f, next.length ? next : null);
};
/* skrivebeskyttet: valgte punkter fra felt f, evt. med overskrift og tekst */
function fpRo(v, f, head, textField) {
  var ids = FP.knownChosen(v[f]), text = textField && RP.isFilled(v[textField]) ? v[textField] : '';
  if (!ids.length && !text) return '';
  return '<div class="rp-ro">' + (head ? '<b>' + esc(head) + '</b>' : '') + (ids.length ? '<ul class="fp-ro">' + ids.map(function (id) { return '<li>' + esc(FP.label(id)) + '</li>'; }).join('') + '</ul>' : '') + (text ? '<p>' + esc(text) + '</p>' : '') + '</div>';
}
/* tider (valgfrit): foldet sammen, men åben når der står noget */
function timesBlock(tf, sf, hint) {
  var open = RP.isFilled(fieldVal(tf)) || RP.isFilled(fieldVal(sf));
  return '<details class="rp-times"' + (open ? ' open' : '') + '><summary>' + esc(FT.times) + '</summary><div class="rp-times-b">' + timeField(tf, t('sp.plans.timePh')) +
    (hint ? '<p class="small muted rp-help2">' + esc(t('sp.plans.ownTimeHint')) + '</p>' : '') + splitsBlock(sf) + '</div></details>';
}
function roleHead(k) { return '<div class="rp-role">' + esc(FT[k]) + '</div>'; }
/* tidligere felter og fokuspunkter (fra den gamle udgave): vises kun hvis de findes, aldrig til redigering */
function legacyHtml(v) {
  var texts = RP.legacyFilled(v), ids = FP.legacyChosen(v.focusPoints), ev = FP.evalMap(v.focusEval);
  if (!texts.length && !ids.length) return '';
  var b = ids.length ? '<div class="rp-ro"><b>' + esc(FT.oldHead) + '</b><ul class="fp-ro">' + ids.map(function (id) {
    var r = ev[id];
    return '<li>' + esc(FP.label(id)) + (r ? ' <span class="fp-pill fp-' + r + '">' + esc(FP.ratingLabel(r)) + '</span>' : '') + '</li>';
  }).join('') + '</ul></div>' : '';
  b += texts.map(function (k) { return '<div class="rp-ro"><b>' + esc(LABELS[k]) + '</b><p>' + esc(v[k]) + '</p></div>'; }).join('');
  return '<details class="rp-sec rp-legacy" id="rpLegacy"><summary>' + esc(FT.legacyHead) + '</summary><div class="rp-sec-b"><p class="small muted">' + esc(FT.legacyHelp) + '</p>' + b + '</div></details>';
}

function roView(v, ctx) {
  function txt(f, lab) { return RP.isFilled(v[f]) ? '<div class="rp-ro">' + (lab ? '<b>' + esc(lab) + '</b>' : '') + '<p>' + esc(v[f]) + '</p></div>' : ''; }
  function spl(g) {
    var a = v[g]; if (!RP.isFilled(a)) return '';
    var cum = RP.cumulative(RP.splitValues(a)), leg = RP.legDistance(ctx.distance, ctx.legs);
    return '<div class="rp-ro"><b>' + esc(LABELS[g]) + '</b><p>' + a.map(function (tx, i) { return tx ? Math.min((i + 1) * 50, leg || 1e9) + ' m: ' + esc(tx) + (cum[i] != null ? ' (' + esc(t('sp.plans.cum', { time: RP.fmtTime(cum[i]) })) + ')' : '') : ''; }).filter(Boolean).join('<br>') + '</p></div>';
  }
  function who(k, inner) { return inner ? roleHead(k) + inner : ''; }
  var b = who('swimmer', fpRo(v, 'focusPoints', FT.head) + txt('swimmerNote')) + who('coach', txt('notes')) + txt('targetTime', LABELS.targetTime) + spl('splitsPlan');
  var a = who('swimmer', fpRo(v, 'wentWellPoints', LABELS.wentWell, 'wentWell') + fpRo(v, 'improvePoints', LABELS.improve, 'improve')) + who('coach', txt('evalOverall', LABELS.evalOverall)) + txt('actualTime', LABELS.actualTime) + spl('actualSplits');
  return '<details class="rp-sec" open><summary>' + esc(t('sp.plans.before')) + '</summary><div class="rp-sec-b">' + (b || '<p class="muted">' + esc(t('sp.plans.noNotes')) + '</p>') + '</div></details>' +
    '<details class="rp-sec" open><summary>' + esc(t('sp.plans.after')) + '</summary><div class="rp-sec-b">' + (a || '<p class="muted">' + esc(t('sp.plans.noNotes')) + '</p>') + '</div></details>' + legacyHtml(v);
}
function editorHtml() {
  var r = ui.rp, c = r.ctx, ro = !!r.shared, st = r.start, v = ro ? r.shared.v : vals(r.id);
  var meta = [];
  meta.push(esc(t('sp.plans.race', { no: c.evNumber == null ? '?' : c.evNumber })) + (c.evLabel ? ' · ' + esc(c.evLabel) : ''));
  if (c.club) meta.push(esc(c.club));
  var when = [];
  if (st && st.entry) { if (st.heat) when.push(esc(t('sp.plans.heat', { n: st.heat }))); if (st.entry.lane != null) when.push(esc(t('sp.plans.lane', { n: st.entry.lane }))); var tm = expText(st); if (tm) when.push(esc(t('sp.plans.atTime', { time: tm }))); }
  var h = '<div class="rp-top"><button class="btn" id="rpBack" data-act="rpClose" aria-label="' + esc(t('sp.plans.backAria')) + '">' + esc(t('sp.plans.back')) + '</button>' +
    '<div class="rp-ttl"><b>' + esc(c.swimmerName || t('sp.plans.unknownSwimmer')) + '</b><small>' + meta.join(' · ') + (when.length ? '<br>' + when.join(' · ') : '') + '</small></div>' +
    (ro ? '' : '<span class="rp-save" id="rpSave" role="status" aria-live="polite"></span>') + '</div><div class="rp-body">';
  if (SP.histBtn && c.swimmerName) h += '<div class="rp-hrow">' + SP.histBtn(c.swimmerName, c.club, c.birthYear || (st && st.entry && st.entry.birthYear), '') + '</div>';
  if (ro) h += '<div class="note">' + esc(t('sp.plans.sharedNote', { name: r.shared.ownerName || t('sp.plans.otherCoach') })) + '</div>';
  if (r.orphan) h += '<div class="note" id="rpOrphan"><b>' + esc(t('sp.plans.orphanHead')) + '</b> ' + esc(t('sp.plans.orphanText')) + '</div>';
  if (ro) return h + roView(v, c) + '</div>';
  var passedNow = passed(st), afterOpen = passedNow || RP.legacyEvalFilled(v) || RP.AFTER.some(function (k) { return RP.isFilled(v[k]); });
  h += '<details class="rp-sec" id="rpBefore" open><summary>' + esc(t('sp.plans.before')) + '</summary><div class="rp-sec-b">' +
    roleHead('swimmer') + fpChoose(v, 'focusPoints', FT.head) + taField('swimmerNote', { aria: FT.swimmer + ': ' + FT.ph, ph: FT.ph }) +
    roleHead('coach') + taField('notes', { aria: FT.coach + ': ' + FT.ph, ph: FT.ph }) + timesBlock('targetTime', 'splitsPlan', false) + '</div></details>';
  h += '<details class="rp-sec" id="rpAfter"' + (afterOpen ? ' open' : '') + '><summary>' + esc(t('sp.plans.after')) + (afterOpen ? '' : ' <small class="muted">· ' + esc(t('sp.plans.afterAuto')) + '</small>') + '</summary><div class="rp-sec-b">' +
    roleHead('swimmer') + fpChoose(v, 'wentWellPoints', LABELS.wentWell) + taField('wentWell', { aria: LABELS.wentWell, ph: FT.ph }) +
    fpChoose(v, 'improvePoints', LABELS.improve) + taField('improve', { aria: LABELS.improve, ph: FT.ph }) +
    roleHead('coach') + taField('evalOverall', { label: LABELS.evalOverall }) + timesBlock('actualTime', 'actualSplits', true) + '</div></details>';
  h += legacyHtml(v);
  h += '<div class="rp-del" id="rpDelBox">' + (docs.has(r.mid, r.id) ? '<button class="btn ghost" id="rpDelAsk" data-act="rpDelAsk">' + esc(t('sp.plans.del')) + '</button>' : '') +
    '<div class="panel danger" id="rpDelPanel" role="alertdialog" aria-label="' + esc(t('sp.plans.del')) + '" hidden><p>' + t('sp.plans.delConfirm', { name: '<b>' + esc(c.swimmerName || '') + '</b>', no: esc(c.evNumber == null ? '?' : c.evNumber) }) + ' <b>' + esc(t('sp.plans.irreversible')) + '</b></p>' +
    '<div class="row"><button class="btn danger" id="rpDelGo" data-act="rpDelGo">' + esc(t('sp.plans.del')) + '</button><button class="btn" data-act="rpDelCancel">' + esc(t('sp.plans.cancel')) + '</button></div></div></div></div>';
  setTimeout(function () { updateHelper('splitsPlan'); updateHelper('actualSplits'); }, 0);
  return h;
}

/* gem ét felt (hvert felt for sig); kontekstfelter følger med, så planen overlever opdateringer af startlisten */
function saveField(f, value) {
  var r = ui.rp; if (!r || r.shared) return;
  var cur = docs.val(r.mid, r.id, f, null);
  if (JSON.stringify(cur) === JSON.stringify(value)) return;
  if (value == null && cur == null) return;
  var o = {}; o[f] = value;
  RP.CONTEXT.forEach(function (k) { if (r.ctx[k] != null && docs.val(r.mid, r.id, k, null) !== r.ctx[k]) o[k] = r.ctx[k]; });
  docs.setMany(r.mid, r.id, o);
  r.saved = true; updateSave();
}
function updateSave() {
  var s = document.getElementById('rpSave'), r = ui.rp; if (!s || !r) return;
  var pend = docs.hasPending(r.mid);
  s.textContent = pend ? t('sp.plans.savedLocal') : (r.saved ? t('sp.plans.saved') : '');
  s.className = 'rp-save' + (pend ? ' pend' : '');
}
function setErr(key, msg) {
  var e = document.getElementById('rpe-' + key); if (!e) return;
  e.hidden = !msg; e.textContent = msg || '';
}
function updateHelper(g) {
  var o = document.getElementById('rpRoot'); if (!o || !ui.rp || ui.rp.shared) return;
  var ins = o.querySelectorAll('input[data-g="' + g + '"]'); if (!ins.length) return;
  var hs = [].map.call(ins, function (i) { var p = RP.parseTime(i.value); return p.ok && !p.empty ? p.hs : null; });
  var cum = RP.cumulative(hs);
  cum.forEach(function (c, i) { var e = document.getElementById('rp-cum-' + g + '-' + i); if (e) e.textContent = c == null ? '' : t('sp.plans.cum', { time: RP.fmtTime(c) }); });
  var s = RP.sumSplits(hs), el = document.getElementById('rp-sum-' + g); if (!el) return;
  if (!s.filled) { el.textContent = ''; return; }
  var tf = g === 'splitsPlan' ? 'targetTime' : 'actualTime', ti = document.getElementById('rp-' + tf), tp = ti ? RP.parseTime(ti.value) : { ok: false };
  var txt = t('sp.plans.splitSum', { sum: RP.fmtTime(s.sum) }) + (s.complete ? '' : ' ' + t('sp.plans.splitPartial', { filled: s.filled, total: s.total }));
  if (tp.ok && !tp.empty) { txt += ' · ' + LABELS[tf] + ' ' + tp.text; if (s.complete) txt += ' · ' + t('sp.plans.diff', { diff: RP.fmtDiff(s.sum - tp.hs) }); }
  el.textContent = txt;
}
SP.inp.rpt = function (v, el) { updateHelper(TIME_GROUP[el.dataset.f]); };
SP.inp.rps = function (v, el) { updateHelper(el.dataset.g); };
SP.chg.rpf = function (el) { saveField(el.dataset.f, el.value.trim() === '' ? null : el.value.replace(/\s+$/, '')); };
SP.chg.rpt = function (el) {
  var f = el.dataset.f, p = RP.parseTime(el.value);
  if (!p.ok) { setErr(f, p.error); el.setAttribute('aria-invalid', 'true'); return; }
  setErr(f, ''); el.removeAttribute('aria-invalid');
  el.value = p.text;
  saveField(f, p.empty ? null : p.text);
  updateHelper(TIME_GROUP[f]);
};
SP.chg.rps = function (el) {
  var g = el.dataset.g, ins = document.querySelectorAll('#rpRoot input[data-g="' + g + '"]'), bad = null, arr = [];
  [].forEach.call(ins, function (i, n) {
    var p = RP.parseTime(i.value);
    if (!p.ok) { i.setAttribute('aria-invalid', 'true'); if (!bad) bad = t('sp.plans.splitErr', { n: n + 1, msg: p.error }); } else i.removeAttribute('aria-invalid');
    arr.push(i.value);
  });
  if (bad) { setErr(g, bad); return; }
  setErr(g, '');
  var norm = RP.normSplits(arr, ins.length);
  [].forEach.call(ins, function (i, n) { i.value = norm ? norm[n] : ''; });
  saveField(g, norm);
  updateHelper(g);
};
SP.act.rpDelAsk = function () { var p = document.getElementById('rpDelPanel'), b = document.getElementById('rpDelAsk'); if (p) { p.hidden = false; if (b) b.hidden = true; var g = document.getElementById('rpDelGo'); if (g) g.focus(); } };
SP.act.rpDelCancel = function () { var p = document.getElementById('rpDelPanel'), b = document.getElementById('rpDelAsk'); if (p) p.hidden = true; if (b) { b.hidden = false; b.focus(); } };
SP.act.rpDelGo = function () {
  var r = ui.rp; if (!r || r.shared) return;
  if (docs.has(r.mid, r.id)) docs.remove(r.mid, r.id);
  closeEditor(); SP.toast(t('sp.plans.deleted'));
};

/* ---------- fanen Raceplaner ---------- */
function summaryLine(v) {
  var p = [];
  if (v.targetTime) p.push(esc(t('sp.plans.target')) + ' ' + esc(v.targetTime));
  if (v.actualTime) p.push(esc(t('sp.plans.actual')) + ' ' + esc(v.actualTime));
  p.push(esc(RP.status(v)));
  return p.join(' · ');
}
function planRow(p, idx, act, extra) {
  var o = RP.isOrphan(p.id, idx);
  return '<button class="rp-pl' + (o ? ' orph' : '') + '" data-act="' + act + '" ' + extra + '><span class="rp-pl-t">' + esc(t('sp.plans.race', { no: p.v.evNumber == null ? '?' : p.v.evNumber })) + (p.v.evLabel ? ' · ' + esc(p.v.evLabel) : '') +
    (o ? ' <span class="pill warn">' + esc(t('sp.plans.noStart')) + '</span>' : '') + '</span><small>' + summaryLine(p.v) + '</small></button>';
}
function groupsHtml(plans, idx, act, attr) {
  return RP.groupBySwimmer(plans, sk).map(function (g) {
    var by = null; g.plans.forEach(function (p) { if (!by && p.v.birthYear) by = p.v.birthYear; });
    return '<section class="club open rp-g"><div class="rp-gh"><span class="club-n">' + esc(g.name) + '</span><small class="muted">' + esc(g.club) + ' · ' + esc(tn('sp.plans.nPlans', g.plans.length)) + '</small>' +
      (act === 'rpOpenId' && SP.histBtn ? SP.histBtn(g.name, g.club, by, 'rp-hist') : '') +
      (act === 'rpOpenId' ? '<button class="btn sm rp-b rp-hist" data-act="sumOpenSwimmer" data-k="' + esc(g.key) + '" aria-label="' + esc(t('sp.sum.btnSwAria', { name: g.name })) + '">' + esc(t('sp.sum.btnSw')) + '</button>' : '') + '</div>' +
      '<div class="rp-pls">' + g.plans.map(function (p) { return planRow(p, idx, act, attr(p)); }).join('') + '</div></section>';
  }).join('');
}
function sharedHtml(m) {
  var sh = ui.rpShared, h = '<section class="card" id="rpShared"><div class="row between"><h2>' + esc(t('sp.plans.sharedHead')) + '</h2>' +
    '<button class="btn sm" id="rpRefresh" data-act="rpRefresh"' + (sh && sh.busy ? ' disabled' : '') + '>' + esc(t('sp.plans.refresh')) + '</button></div>' +
    '<p class="small muted" style="margin:4px 0 8px">' + esc(t('sp.plans.sharedHelp')) + '</p>';
  if (!sh || (sh.busy && !sh.plans)) h += '<p class="muted">' + esc(t('sp.plans.loading')) + '</p>';
  else if (sh.err && !sh.plans) h += '<div class="err">' + esc(sh.err) + '</div>';
  else {
    var idx = startIdx(), ps = (sh.plans || []).map(function (p, i) { return { id: p.id, v: D.values(p.fields), owner: p.ownerName, i: i }; }).filter(function (p) { return RP.hasContent(p.v); });
    if (sh.err) h += '<div class="err">' + esc(sh.err) + '</div>';
    if (!ps.length) h += '<p class="muted" id="rpSharedEmpty">' + esc(t('sp.plans.sharedEmpty')) + '</p>';
    else {
      var owners = {}, order = [];
      ps.forEach(function (p) { var k = p.owner || ''; if (!owners[k]) { owners[k] = []; order.push(k); } owners[k].push(p); });
      order.sort(function (a, b) { return a.localeCompare(b, window.SSI18n.locale()); });
      order.forEach(function (o) {
        h += '<h3 class="rp-owner">' + esc(t('sp.plans.sharedByHead', { name: o || t('sp.plans.unknownOwner') })) + '</h3>' + groupsHtml(owners[o], idx, 'rpOpenShared', function (p) { return 'data-i="' + p.i + '"'; });
      });
    }
  }
  return h + '</section>';
}
function viewPlans() {
  var m = SP.curMeet(), idx = startIdx();
  var list = docs.list(m.id, 'rp').filter(function (p) { return RP.hasContent(p.v); });
  var h = '<section class="card" id="rpOverview"><div class="row between"><h2>' + esc(t('sp.plans.title')) + '</h2>' + (list.length ? '<button class="btn sm" id="sumOpen" data-act="sumOpen">' + esc(t('sp.sum.btn')) + '</button>' : '') + '</div>';
  if (!list.length) h += '<p class="muted" style="margin-top:6px" id="rpEmpty">' + esc(t('sp.plans.empty')) + '</p>';
  else {
    var n = RP.splitOrphans(list, idx).orphans.length;
    h += '<p class="small muted" style="margin:4px 0 8px">' + esc(tn('sp.plans.count', list.length)) + (n ? ' · ' + esc(t('sp.plans.orphans', { n: n })) : '') + '</p>' +
      groupsHtml(list, idx, 'rpOpenId', function (p) { return 'data-id="' + esc(p.id) + '"'; });
  }
  h += '</section>';
  return h + sharedHtml(m);
}
function fetchShared(force) {
  var m = SP.curMeet(); if (!m) return;
  var sh = ui.rpShared;
  if (sh && sh.mid === m.id && (sh.busy || (!force && sh.plans))) return;
  var cur = { mid: m.id, busy: true, err: '', plans: sh && sh.mid === m.id ? sh.plans : null };
  ui.rpShared = cur;
  if (!navigator.onLine) { cur.busy = false; cur.err = t('sp.plans.sharedNeedsNet'); return; }
  core.api('GET', 'meets/' + m.id + '/plans').then(function (r) { cur.plans = (r && r.plans) || []; cur.err = ''; },
    function (e) { cur.err = e && e.net ? t('sp.plans.sharedNeedsNet') : (e && e.message) || t('sp.plans.sharedFail'); })
    .then(function () { cur.busy = false; if (ui.screen === 'app' && ui.tab === 'plans' && ui.rpShared === cur && !ui.rp) SP.renderView(); });
}
SP.act.rpRefresh = function () { fetchShared(true); SP.renderView(); };
SP.registerTab({ id: 'plans', get label() { return t('sp.plans.tab'); }, order: 40, needsMeet: true, show: function () { return SP.isCoach(); }, render: viewPlans,
  after: function () { var m = SP.curMeet(), sh = ui.rpShared; if (m && (!sh || sh.mid !== m.id)) { fetchShared(false); if (ui.rpShared && !ui.rpShared.busy) SP.renderView(); } } });

/* ---------- deling (vises i Stævner > Adgang, kun for trænere) ---------- */
SP.sharePlansHtml = function (m) {
  if (!SP.isCoach()) return '';
  var on = docs.val(m.id, 'prefs', 'sharePlans', false) === true;
  return '<div class="rp-share" id="rpShareBox"><h3>' + esc(t('sp.plans.title')) + '</h3>' +
    '<label class="switch" for="rpShare"><input type="checkbox" id="rpShare" data-chg="sharePlans"' + (on ? ' checked' : '') + '><span>' + esc(t('sp.plans.shareLabel')) + '</span></label>' +
    '<p class="small muted">' + esc(on ? t('sp.plans.shareOn') : t('sp.plans.shareOff')) + ' ' + esc(t('sp.plans.shareTail')) + '</p></div>';
};
SP.chg.sharePlans = function (t) { var m = SP.curMeet(); if (!m) return; docs.set(m.id, 'prefs', 'sharePlans', !!t.checked); SP.renderView(); };

/* rolleskift væk fra træner lukker editoren */
setInterval(function () { if (ui.rp && !SP.isCoach()) closeEditor(); }, 2000);
})();
