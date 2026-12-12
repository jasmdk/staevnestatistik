/* Stævneplan – trænernes raceplaner: editor (fuldskærm), fanen "Raceplaner", delte raceplaner og deling.
   Data: bruger-dokumenter 'rp' (se raceplan.js). Forældre ser aldrig noget herfra (alt er bag SP.isCoach()). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, core = SP.core, RP = window.SPRaceplan, SL = window.SSStartlist, SS = window.SSSchedule, L = window.SPLive, D = window.SPDocs, FP = window.SPFocusPoints;

/* tekster til fokuspunkterne (samlet til senere oversættelse) */
var FT = { head: 'Fokuspunkter', help: 'Vælg de 2–4 ting, du vil have fokus på i dette løb. Du kan stadig skrive frit i felterne nedenfor.', none: 'Ingen fokuspunkter valgt før løbet.',
  evalHelp: 'Hvordan gik det med hvert fokuspunkt?', hist: 'Historik for ', rate: 'Vurdering: ',
  icons: { good: '👍', ok: '➖', bad: '👎' } };

var LABELS = { targetTime: 'Måltid', splitsPlan: 'Mellemtider (pr. 50 m)', tempo: 'Tag- og tempoplan', start: 'Start', underwater: 'Undervandsfase', turns: 'Vendinger',
  finish: 'Afslutning', notes: 'Generelle noter', actualTime: 'Opnået tid', actualSplits: 'Faktiske mellemtider (pr. 50 m)', evalStart: 'Evaluering: start',
  evalUnderwater: 'Evaluering: undervandsfase', evalTurns: 'Evaluering: vendinger', evalFinish: 'Evaluering: afslutning', evalTempo: 'Evaluering: tag- og tempo', evalOverall: 'Samlet evaluering' };
var HELP = { tempo: 'Fx hvor mange tag på banen, og hvilken fart der holdes hvornår.', start: 'Fx reaktion, afsæt og vinkel.', underwater: 'Fx antal kick og hvor langt ud.',
  turns: 'Fx indsvømning, tilløb og afsæt.', finish: 'Fx sidste tag og berøring.' };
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
  return '<button class="btn sm rp-b' + (cls ? ' ' + cls : '') + (has ? ' has' : '') + '" data-act="rpOpen" data-ev="' + esc(ev.id) + '" data-sk="' + esc(sk(entry)) + '" aria-label="Raceplan for ' + esc(entry.name || '') + ', løb ' + esc(ev.number) + (has ? ' (findes)' : '') + '">' +
    (has ? 'Raceplan ✓' : 'Raceplan') + '</button>';
}
SP.startActions = function (entry, ev) { return startBtn(entry, ev, ''); };
SP.laneActions = function (entry, ev) { return startBtn(entry, ev, 'rp-ln'); };

/* Svømmere: knap i rækken + liste over svømmerens starter i afsnittet */
SP.swimmerPlansBtn = function (key, name) {
  if (!SP.isCoach()) return '';
  return '<button class="btn sm rp-b rp-sw" data-act="rpSwToggle" data-sk="' + esc(key) + '" aria-expanded="' + (ui.rpSw === key) + '" aria-label="Raceplaner for ' + esc(name) + '">Plan</button>';
};
SP.swimmerPlansList = function (key, entry) {
  if (!SP.isCoach() || ui.rpSw !== key) return '';
  var s = SP.curSession(), rows = '';
  ((s && s.events) || []).forEach(function (ev) {
    (ev.entries || []).forEach(function (e) {
      if (sk(e) !== key) return;
      rows += '<div class="rp-sl"><span class="grow">Løb ' + esc(ev.number) + ' · ' + esc(RP.evLabel(ev)) + (e.heat ? '<small> heat ' + e.heat + (e.lane != null ? ' · bane ' + esc(e.lane) : '') + '</small>' : '') + '</span>' + startBtn(e, ev, '') + '</div>';
    });
  });
  var hist = entry && SP.histBtn ? '<div class="rp-sl">' + SP.histBtn(entry.name, entry.club, entry.birthYear, '') + '</div>' : '';
  return '<div class="rp-swl" id="rpSwl">' + hist + (rows || '<p class="small muted">Ingen starter i afsnittet.</p>') + '</div>';
};
SP.act.rpSwToggle = function (el) { ui.rpSw = ui.rpSw === el.dataset.sk ? null : el.dataset.sk; SP.renderView(); };

/* ---------- editor ---------- */
function ovl() {
  var o = document.getElementById('rpRoot');
  if (!o) {
    o = document.createElement('div'); o.id = 'rpRoot'; o.className = 'rp-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Raceplan');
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
  var root = ovl(); root.hidden = false; root.innerHTML = editorHtml();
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
function taField(f) {
  var v = fieldVal(f), help = HELP[f];
  return '<div class="field"><label for="rp-' + f + '">' + LABELS[f] + '</label>' + (help ? '<small class="muted rp-help">' + help + '</small>' : '') +
    '<textarea id="rp-' + f + '" rows="3" maxlength="2000" data-chg="rpf" data-f="' + f + '">\n' + esc(v == null ? '' : v) + '</textarea></div>';
}
function timeField(f, ph) {
  var v = fieldVal(f);
  return '<div class="field"><label for="rp-' + f + '">' + LABELS[f] + '</label>' +
    '<input type="text" id="rp-' + f + '" class="rp-time" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + ph + '" value="' + esc(v == null ? '' : v) + '" data-chg="rpt" data-input="rpt" data-f="' + f + '">' +
    '<div class="err" id="rpe-' + f + '" role="alert" hidden></div></div>';
}
function splitsBlock(g) {
  var c = ui.rp.ctx, n = RP.splitCount(c.distance, c.legs), leg = RP.legDistance(c.distance, c.legs);
  if (n < 2) return '';
  var cur = fieldVal(g) || [], h = '<div class="rp-spl"><div class="lbl">' + LABELS[g] + '</div><div class="rp-spg">';
  for (var i = 0; i < n; i++) {
    var lab = Math.min((i + 1) * 50, leg);
    h += '<div class="rp-sp"><label for="rp-' + g + '-' + i + '">' + lab + ' m</label>' +
      '<input type="text" id="rp-' + g + '-' + i + '" class="rp-time" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="31,20" value="' + esc(cur[i] || '') + '" data-g="' + g + '" data-i="' + i + '" data-chg="rps" data-input="rps">' +
      '<small class="rp-cum" id="rp-cum-' + g + '-' + i + '"></small></div>';
  }
  return h + '</div><div class="err" id="rpe-' + g + '" role="alert" hidden></div><p class="small rp-sum" id="rp-sum-' + g + '"></p></div>';
}
/* ---------- standard-fokuspunkter ---------- */
function fpContext() {
  var c = ui.rp.ctx, m = SP.curMeet();
  return { evLabel: c.evLabel, legs: c.legs, distance: c.distance, poolLength: c.poolLength || (m && m.poolLength) || 25 };
}
function fpChoose(v) {
  var chosen = FP.chosenIds(v.focusPoints), pts = FP.pointsFor(fpContext()).slice();
  chosen.forEach(function (id) { var p = FP.byId(id); if (p && !pts.some(function (x) { return x.id === id; })) pts.push(p); });   /* tidligere valgte vises altid */
  return '<div class="fp" id="fpBlock"><div class="lbl">' + FT.head + '</div><small class="muted rp-help">' + FT.help + '</small>' +
    FP.groupByCategory(pts).map(function (g) {
      return '<div class="fp-cat">' + esc(g.label) + '</div><div class="fp-chips" role="group" aria-label="' + esc(g.label) + '">' + g.points.map(function (p) {
        return '<label class="fp-chip"><input type="checkbox" data-chg="fpTog" data-id="' + esc(p.id) + '"' + (chosen.indexOf(p.id) !== -1 ? ' checked' : '') + '><span>' + esc(p.label) + '</span></label>';
      }).join('') + '</div>';
    }).join('') + '</div>';
}
function fpEvalHtml(v) {
  var ids = FP.knownChosen(v.focusPoints), ev = FP.evalMap(v.focusEval);
  if (!ids.length) return '<p class="small muted" id="fpNone">' + FT.none + '</p>';
  return '<div class="lbl">' + FT.head + '</div><small class="muted rp-help">' + FT.evalHelp + '</small>' + ids.map(function (id) {
    var lab = FP.label(id);
    return '<div class="fp-row"><div class="fp-q">' + esc(lab) + '</div><div class="fp-rate" role="group" aria-label="' + esc(FT.rate + lab) + '">' +
      FP.RATINGS.map(function (r) {
        return '<button type="button" class="fp-r fp-' + r.id + '" data-act="fpRate" data-id="' + esc(id) + '" data-r="' + r.id + '" aria-pressed="' + (ev[id] === r.id) + '"><span aria-hidden="true">' + FT.icons[r.id] + '</span> ' + esc(r.label) + '</button>';
      }).join('') + '</div></div>';
  }).join('');
}
function fpRefreshEval(focusSel) {
  var box = document.getElementById('fpEval'); if (!box || !ui.rp) return;
  box.innerHTML = fpEvalHtml(vals(ui.rp.id));
  if (focusSel) { var b = box.querySelector(focusSel); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
}
SP.chg.fpTog = function (el) {
  var r = ui.rp; if (!r || r.shared) return;
  var next = FP.toggled(docs.val(r.mid, r.id, 'focusPoints', null), el.dataset.id, el.checked);
  saveField('focusPoints', next.length ? next : null);
  fpRefreshEval();
};
SP.act.fpRate = function (el) {
  var r = ui.rp; if (!r || r.shared) return;
  var id = el.dataset.id, next = FP.rated(docs.val(r.mid, r.id, 'focusEval', null), id, el.dataset.r);
  saveField('focusEval', Object.keys(next).length ? next : null);
  fpRefreshEval('button[data-id="' + id.replace(/"/g, '') + '"][data-r="' + el.dataset.r + '"]');
};
function fpRo(v, withRating) {
  var ids = FP.knownChosen(v.focusPoints), ev = FP.evalMap(v.focusEval);
  if (!ids.length) return '';
  return '<div class="rp-ro"><b>' + FT.head + '</b><ul class="fp-ro">' + ids.map(function (id) {
    var r = ev[id];
    return '<li>' + esc(FP.label(id)) + (withRating && r ? ' <span class="fp-pill fp-' + r + '">' + esc(FP.ratingLabel(r)) + '</span>' : '') + '</li>';
  }).join('') + '</ul></div>';
}

function roView(v, ctx) {
  function txt(f) { return v[f] ? '<div class="rp-ro"><b>' + LABELS[f] + '</b><p>' + esc(v[f]) + '</p></div>' : ''; }
  function spl(g) {
    var a = v[g]; if (!RP.isFilled(a)) return '';
    var cum = RP.cumulative(RP.splitValues(a)), leg = RP.legDistance(ctx.distance, ctx.legs);
    return '<div class="rp-ro"><b>' + LABELS[g] + '</b><p>' + a.map(function (t, i) { return t ? Math.min((i + 1) * 50, leg || 1e9) + ' m: ' + esc(t) + (cum[i] != null ? ' (i alt ' + RP.fmtTime(cum[i]) + ')' : '') : ''; }).filter(Boolean).join('<br>') + '</p></div>';
  }
  var b = txt('targetTime') + spl('splitsPlan') + fpRo(v, false) + RP.BEFORE.slice(2).map(txt).join('');
  var a = txt('actualTime') + spl('actualSplits') + fpRo(v, true) + RP.AFTER.slice(2).map(txt).join('');
  return '<details class="rp-sec" open><summary>Før løbet</summary><div class="rp-sec-b">' + (b || '<p class="muted">Ingen noter.</p>') + '</div></details>' +
    '<details class="rp-sec" open><summary>Efter løbet</summary><div class="rp-sec-b">' + (a || '<p class="muted">Ingen noter.</p>') + '</div></details>';
}
function editorHtml() {
  var r = ui.rp, c = r.ctx, ro = !!r.shared, st = r.start, v = ro ? r.shared.v : vals(r.id);
  var meta = [];
  meta.push('Løb ' + esc(c.evNumber == null ? '?' : c.evNumber) + (c.evLabel ? ' · ' + esc(c.evLabel) : ''));
  if (c.club) meta.push(esc(c.club));
  var when = [];
  if (st && st.entry) { if (st.heat) when.push('heat ' + st.heat); if (st.entry.lane != null) when.push('bane ' + esc(st.entry.lane)); var t = expText(st); if (t) when.push('kl. ' + t); }
  var h = '<div class="rp-top"><button class="btn" id="rpBack" data-act="rpClose" aria-label="Tilbage">‹ Tilbage</button>' +
    '<div class="rp-ttl"><b>' + esc(c.swimmerName || '(ukendt svømmer)') + '</b><small>' + meta.join(' · ') + (when.length ? '<br>' + when.join(' · ') : '') + '</small></div>' +
    (ro ? '' : '<span class="rp-save" id="rpSave" role="status" aria-live="polite"></span>') + '</div><div class="rp-body">';
  if (SP.histBtn && c.swimmerName) h += '<div class="rp-hrow">' + SP.histBtn(c.swimmerName, c.club, c.birthYear || (st && st.entry && st.entry.birthYear), '') + '</div>';
  if (ro) h += '<div class="note">Delt af <b>' + esc(r.shared.ownerName || 'en anden træner') + '</b> – kun visning.</div>';
  if (r.orphan) h += '<div class="note" id="rpOrphan"><b>Uden start:</b> svømmeren har ikke længere dette løb i den nuværende startliste. Raceplanen bliver gemt og slettes ikke automatisk.</div>';
  if (ro) return h + roView(v, c) + '</div>';
  var passedNow = passed(st), afterOpen = passedNow || RP.focusRated(v) || RP.AFTER.some(function (k) { return RP.isFilled(v[k]); });
  h += '<details class="rp-sec" id="rpBefore" open><summary>Før løbet</summary><div class="rp-sec-b">' +
    timeField('targetTime', '1:05,32') + splitsBlock('splitsPlan') + fpChoose(v) + taField('tempo') + taField('start') + taField('underwater') + taField('turns') + taField('finish') + taField('notes') + '</div></details>';
  h += '<details class="rp-sec" id="rpAfter"' + (afterOpen ? ' open' : '') + '><summary>Efter løbet' + (afterOpen ? '' : ' <small class="muted">· åbner automatisk, når løbet er kørt</small>') + '</summary><div class="rp-sec-b">' +
    '<div class="fp fp-eval" id="fpEval">' + fpEvalHtml(v) + '</div>' + timeField('actualTime', '1:05,32') + '<p class="small muted rp-help2">Skriv din egen tid, også selv om den afviger fra de officielle resultater.</p>' + splitsBlock('actualSplits') +
    ['evalStart', 'evalUnderwater', 'evalTurns', 'evalFinish', 'evalTempo', 'evalOverall'].map(taField).join('') + '</div></details>';
  h += '<div class="rp-del" id="rpDelBox">' + (docs.has(r.mid, r.id) ? '<button class="btn ghost" id="rpDelAsk" data-act="rpDelAsk">Slet raceplan</button>' : '') +
    '<div class="panel danger" id="rpDelPanel" role="alertdialog" aria-label="Slet raceplan" hidden><p>Slet raceplanen for <b>' + esc(c.swimmerName || '') + '</b> i løb ' + esc(c.evNumber == null ? '?' : c.evNumber) + '? <b>Kan ikke fortrydes.</b></p>' +
    '<div class="row"><button class="btn danger" id="rpDelGo" data-act="rpDelGo">Slet raceplan</button><button class="btn" data-act="rpDelCancel">Annuller</button></div></div></div></div>';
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
  s.textContent = pend ? 'Gemt lokalt – synkroniseres' : (r.saved ? 'Gemt' : '');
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
  cum.forEach(function (c, i) { var e = document.getElementById('rp-cum-' + g + '-' + i); if (e) e.textContent = c == null ? '' : 'i alt ' + RP.fmtTime(c); });
  var s = RP.sumSplits(hs), el = document.getElementById('rp-sum-' + g); if (!el) return;
  if (!s.filled) { el.textContent = ''; return; }
  var tf = g === 'splitsPlan' ? 'targetTime' : 'actualTime', ti = document.getElementById('rp-' + tf), tp = ti ? RP.parseTime(ti.value) : { ok: false };
  var t = 'Sum af mellemtider: ' + RP.fmtTime(s.sum) + (s.complete ? '' : ' (' + s.filled + ' af ' + s.total + ')');
  if (tp.ok && !tp.empty) { t += ' · ' + LABELS[tf] + ' ' + tp.text; if (s.complete) t += ' · Forskel ' + RP.fmtDiff(s.sum - tp.hs); }
  el.textContent = t;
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
    if (!p.ok) { i.setAttribute('aria-invalid', 'true'); if (!bad) bad = 'Mellemtid ' + (n + 1) + ': ' + p.error; } else i.removeAttribute('aria-invalid');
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
  closeEditor(); SP.toast('Raceplanen er slettet');
};

/* ---------- fanen Raceplaner ---------- */
function summaryLine(v) {
  var p = [];
  if (v.targetTime) p.push('Mål ' + esc(v.targetTime));
  if (v.actualTime) p.push('Opnået ' + esc(v.actualTime));
  p.push(RP.status(v));
  return p.join(' · ');
}
function planRow(p, idx, act, extra) {
  var o = RP.isOrphan(p.id, idx);
  return '<button class="rp-pl' + (o ? ' orph' : '') + '" data-act="' + act + '" ' + extra + '><span class="rp-pl-t">Løb ' + esc(p.v.evNumber == null ? '?' : p.v.evNumber) + (p.v.evLabel ? ' · ' + esc(p.v.evLabel) : '') +
    (o ? ' <span class="pill warn">uden start</span>' : '') + '</span><small>' + summaryLine(p.v) + '</small></button>';
}
function groupsHtml(plans, idx, act, attr) {
  return RP.groupBySwimmer(plans, sk).map(function (g) {
    var by = null; g.plans.forEach(function (p) { if (!by && p.v.birthYear) by = p.v.birthYear; });
    return '<section class="club open rp-g"><div class="rp-gh"><span class="club-n">' + esc(g.name) + '</span><small class="muted">' + esc(g.club) + ' · ' + g.plans.length + (g.plans.length === 1 ? ' plan' : ' planer') + '</small>' +
      (act === 'rpOpenId' && SP.histBtn ? SP.histBtn(g.name, g.club, by, 'rp-hist') : '') + '</div>' +
      '<div class="rp-pls">' + g.plans.map(function (p) { return planRow(p, idx, act, attr(p)); }).join('') + '</div></section>';
  }).join('');
}
function sharedHtml(m) {
  var sh = ui.rpShared, h = '<section class="card" id="rpShared"><div class="row between"><h2>Delte raceplaner</h2>' +
    '<button class="btn sm" id="rpRefresh" data-act="rpRefresh"' + (sh && sh.busy ? ' disabled' : '') + '>Opdater</button></div>' +
    '<p class="small muted" style="margin:4px 0 8px">Raceplaner som andre trænere med adgang til stævnet har valgt at dele. Kun visning.</p>';
  if (!sh || (sh.busy && !sh.plans)) h += '<p class="muted">Henter…</p>';
  else if (sh.err && !sh.plans) h += '<div class="err">' + esc(sh.err) + '</div>';
  else {
    var idx = startIdx(), ps = (sh.plans || []).map(function (p, i) { return { id: p.id, v: D.values(p.fields), owner: p.ownerName, i: i }; }).filter(function (p) { return RP.hasContent(p.v); });
    if (sh.err) h += '<div class="err">' + esc(sh.err) + '</div>';
    if (!ps.length) h += '<p class="muted" id="rpSharedEmpty">Ingen trænere deler raceplaner i dette stævne.</p>';
    else {
      var owners = {}, order = [];
      ps.forEach(function (p) { var k = p.owner || ''; if (!owners[k]) { owners[k] = []; order.push(k); } owners[k].push(p); });
      order.sort(function (a, b) { return a.localeCompare(b, 'da'); });
      order.forEach(function (o) {
        h += '<h3 class="rp-owner">Delt af ' + esc(o || 'ukendt') + '</h3>' + groupsHtml(owners[o], idx, 'rpOpenShared', function (p) { return 'data-i="' + p.i + '"'; });
      });
    }
  }
  return h + '</section>';
}
function viewPlans() {
  var m = SP.curMeet(), idx = startIdx();
  var list = docs.list(m.id, 'rp').filter(function (p) { return RP.hasContent(p.v); });
  var h = '<section class="card" id="rpOverview"><h2>Raceplaner</h2>';
  if (!list.length) h += '<p class="muted" style="margin-top:6px" id="rpEmpty">Ingen raceplaner endnu. Åbn en svømmers start under Næste start, Live eller Svømmere, og tryk på Raceplan.</p>';
  else {
    var n = RP.splitOrphans(list, idx).orphans.length;
    h += '<p class="small muted" style="margin:4px 0 8px">' + list.length + (list.length === 1 ? ' raceplan' : ' raceplaner') + (n ? ' · ' + n + ' uden start i den nuværende startliste' : '') + '</p>' +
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
  if (!navigator.onLine) { cur.busy = false; cur.err = 'Delte raceplaner kræver net.'; return; }
  core.api('GET', 'meets/' + m.id + '/plans').then(function (r) { cur.plans = (r && r.plans) || []; cur.err = ''; },
    function (e) { cur.err = e && e.net ? 'Delte raceplaner kræver net.' : (e && e.message) || 'Kunne ikke hente delte raceplaner.'; })
    .then(function () { cur.busy = false; if (ui.screen === 'app' && ui.tab === 'plans' && ui.rpShared === cur && !ui.rp) SP.renderView(); });
}
SP.act.rpRefresh = function () { fetchShared(true); SP.renderView(); };
SP.registerTab({ id: 'plans', label: 'Raceplaner', order: 40, needsMeet: true, show: function () { return SP.isCoach(); }, render: viewPlans,
  after: function () { var m = SP.curMeet(), sh = ui.rpShared; if (m && (!sh || sh.mid !== m.id)) { fetchShared(false); if (ui.rpShared && !ui.rpShared.busy) SP.renderView(); } } });

/* ---------- deling (vises i Stævner > Adgang, kun for trænere) ---------- */
SP.sharePlansHtml = function (m) {
  if (!SP.isCoach()) return '';
  var on = docs.val(m.id, 'prefs', 'sharePlans', false) === true;
  return '<div class="rp-share" id="rpShareBox"><h3>Raceplaner</h3>' +
    '<label class="switch" for="rpShare"><input type="checkbox" id="rpShare" data-chg="sharePlans"' + (on ? ' checked' : '') + '><span>Del mine raceplaner med dem, der har adgang til stævnet</span></label>' +
    '<p class="small muted">' + (on ? 'Dine raceplaner er delt: andre trænere med adgang til stævnet kan se dem (kun læse, ikke ændre) under Raceplaner.' :
      'Dine raceplaner er private: kun du kan se dem. Slår du deling til, kan andre trænere med adgang til stævnet læse dem, men ikke ændre dem.') + ' Du kan til enhver tid slå deling fra igen. Forældre ser aldrig raceplaner.</p></div>';
};
SP.chg.sharePlans = function (t) { var m = SP.curMeet(); if (!m) return; docs.set(m.id, 'prefs', 'sharePlans', !!t.checked); SP.renderView(); };

/* rolleskift væk fra træner lukker editoren */
setInterval(function () { if (ui.rp && !SP.isCoach()) closeEditor(); }, 2000);
})();
