/* Stævneplan – "Historik for <svømmer>": alle brugerens raceplaner for en svømmer på tværs af stævner (også tidligere og arkiverede),
   statistik pr. fokuspunkt og "Gentagne problemer". Logik og identitetsregler: history.js. Åbnes fra Svømmere, Raceplaner og raceplan-editoren.
   Andre stævners dokumenter hentes først, når historikken åbnes (kun dem der ikke allerede ligger lokalt), og gemmes i samme lager som appens øvrige dokumenter. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, S = SP.S, RP = window.SPRaceplan, H = window.SPHistory, FP = window.SPFocusPoints, SL = window.SSStartlist, U = window.SSUtil;

/* brugersynlige tekster slås op i ordbogen (lang-views.js) ved visning; flere står i history.js (H.T) og focuspoints.js (FP.T) */
var t = window.SSI18n.t, tn = window.SSI18n.tn;
var HT = {
  get btn() { return t('sp.hist.btn'); }, get btnFor() { return t('sp.hist.btnFor'); }, get back() { return t('sp.hist.back'); }, get aria() { return t('sp.hist.aria'); },
  get archived() { return t('sp.hist.archived'); }, get target() { return t('sp.hist.target'); }, get actual() { return t('sp.hist.actual'); },
  get noTimes() { return t('sp.hist.noTimes'); }, get more() { return t('sp.hist.moreEval'); }, get less() { return t('sp.hist.lessEval'); },
  get sumHead() { return t('sp.hist.sumHead'); }, get diffHint() { return t('sp.hist.diffHint'); },
  diffOver: function (n) { return tn('sp.hist.diffOver', n); },
  badIn: function (n, of) { return t('sp.hist.badIn', { n: n, of: of }); },
  get ptHead() { return t('sp.hist.ptHead'); }, times: function (n) { return tn('sp.hist.times', n); },
  evalLabels: {
    get evalOverall() { return t('sp.hist.eval.overall'); }, get evalStart() { return t('sp.hist.eval.start'); }, get evalUnderwater() { return t('sp.hist.eval.underwater'); },
    get evalTurns() { return t('sp.hist.eval.turns'); }, get evalFinish() { return t('sp.hist.eval.finish'); }, get evalTempo() { return t('sp.hist.eval.tempo'); }
  },
  get noRating() { return t('sp.hist.noRating'); }
};
var SHORT = 140;

ui.hist = null;
var prevInert = false, lockedHere = false, byIdx = null;
var loader = H.createLoader({
  docs: docs, online: function () { return navigator.onLine; },
  meetIds: function () { return SP.liveMeets().map(function (m) { return m.id; }); }
});

/* ---------- knapper ---------- */
SP.histBtn = function (name, club, birthYear, cls) {
  return '<button class="btn sm rp-b rp-hb' + (cls ? ' ' + cls : '') + '" data-act="histOpen" data-hn="' + esc(name || '') + '" data-hc="' + esc(club || '') + '" data-hb="' + esc(birthYear || '') + '" aria-label="' + esc(HT.btnFor + (name || '')) + '">' + esc(HT.btn) + '</button>';
};
/* forældre: kun for markerede svømmere (trænere åbner den fra Plan-listen) */
SP.swimmerHistBtn = function (entry, on) {
  if (SP.isCoach() || !on || !entry) return '';
  return SP.histBtn(entry.name, entry.club, entry.birthYear, 'rp-sw');
};

/* ---------- data ---------- */
function records() {
  var out = [];
  SP.liveMeets().forEach(function (m) {
    var meta = { id: m.id, name: m.name, startDate: m.startDate || '', endDate: m.endDate || '', createdAt: m.createdAt || 0, archived: SP.isArchived(m) };
    docs.list(m.id, 'rp').forEach(function (p) { out.push({ meetId: m.id, meet: meta, id: p.id, v: p.v }); });
  });
  return out;
}
/* fødselsår fra stævnernes startlister (for planer uden birthYear): svømmernøgle -> år */
function birthIndex() {
  var idx = {};
  Object.keys(S.meets).forEach(function (id) {
    (S.meets[id].sessions || []).forEach(function (s) { (s.events || []).forEach(function (ev) {
      if (ev.relay) return;
      (ev.entries || []).forEach(function (e) { if (e.birthYear) { var k = SL.swimmerKey(e); if (!idx[k]) idx[k] = e.birthYear; } });
    }); });
  });
  return idx;
}
function birthYearOf(v) { return byIdx ? byIdx[SL.swimmerKey({ name: v.swimmerName, club: v.club })] || null : null; }

/* ---------- visning ---------- */
function ovl() {
  var o = document.getElementById('hiRoot');
  if (!o) {
    o = document.createElement('div'); o.id = 'hiRoot'; o.className = 'rp-ov hi-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', HT.aria);
    document.body.appendChild(o);
  }
  return o;
}
function dates(m) { return m.startDate ? U.fmtRange(m.startDate, m.endDate) : ''; }
function ratingPill(r) { return r ? '<span class="fp-pill fp-' + r + '">' + esc(FP.ratingLabel(r)) + '</span>' : '<span class="fp-pill fp-none">' + esc(HT.noRating) + '</span>'; }
function raceHtml(x) {
  var h = ui.hist, times = [];
  if (x.targetText) times.push(HT.target + ' ' + esc(x.targetText));
  if (x.actualText) times.push(HT.actual + ' ' + esc(x.actualText) + (x.diffHs != null ? ' (' + esc(RP.fmtDiff(x.diffHs)) + ')' : ''));
  var open = !!h.open[x.docId], all = x.evals, first = all.length ? H.shorten(all[0].text, SHORT) : '';
  var needMore = all.length > 1 || (all.length === 1 && all[0].text.replace(/\s+/g, ' ').trim().length > SHORT);
  var ev = '';
  if (open) ev = '<div class="hi-ev">' + all.map(function (e) { return '<p><b>' + esc(HT.evalLabels[e.key]) + ':</b> ' + esc(e.text) + '</p>'; }).join('') + '</div>';
  else if (first) ev = '<div class="hi-ev"><p>' + esc(first) + '</p></div>';
  return '<article class="hi-race"><div class="hi-rh"><b>' + esc(t('sp.hist.race', { no: x.evNumber || '?' })) + (x.evLabel ? ' · ' + esc(x.evLabel) : '') + '</b><small>' + esc(x.status) + '</small></div>' +
    '<p class="hi-t">' + (times.length ? times.join(' · ') : '<span class="muted">' + esc(HT.noTimes) + '</span>') + '</p>' +
    (x.points.length ? '<ul class="hi-pts">' + x.points.map(function (p) { return '<li>' + esc(p.label) + ' ' + ratingPill(p.rating) + '</li>'; }).join('') + '</ul>' : '') + ev +
    (needMore ? '<button class="btn sm ghost hi-more" data-act="histMore" data-id="' + esc(x.docId) + '" aria-expanded="' + open + '">' + esc(open ? HT.less : HT.more) + '</button>' : '') + '</article>';
}
function statsHtml(st) {
  var h = '<section class="hi-stats" id="hiStats"><h2>' + esc(HT.sumHead) + '</h2><div class="hi-sum">' +
    '<div><b>' + st.races + '</b><small>' + esc(H.T.races) + '</small></div><div><b>' + st.evaluated + '</b><small>' + esc(H.T.evaluated) + '</small></div>' +
    '<div><b>' + (st.avgDiffHs != null ? esc(RP.fmtDiff(st.avgDiffHs)) : '–') + '</b><small>' + esc(H.T.avgDiff) + (st.diffCount ? ' · ' + esc(HT.diffOver(st.diffCount)) : '') + '<br>' + esc(HT.diffHint) + '</small></div></div>';
  h += '<h3 class="hi-h3">' + esc(H.T.repeated) + '</h3>';
  if (st.repeated.length) {
    h += '<ul class="hi-rep" id="hiRepeated">' + st.repeated.map(function (p) {
      return '<li><b>' + esc(p.label) + '</b><small>' + esc(FP.catLabel(p.cat)) + ' · ' + esc(HT.badIn(p.bad, p.chosen)) + '</small></li>';
    }).join('') + '</ul>';
  } else h += '<p class="small muted" id="hiNoRep">' + esc(H.T.repeatedNone) + '</p>';
  if (st.points.length) {
    h += '<h3 class="hi-h3">' + esc(HT.ptHead) + '</h3><div class="hi-ptl">' + st.points.map(function (p) {
      return '<div class="hi-pr"><span class="hi-pn">' + esc(p.label) + '</span><small>' + esc(H.T.chosen + ' ' + HT.times(p.chosen)) + '</small><span class="hi-cnt">' +
        '<span class="fp-pill fp-good">' + esc(FP.ratingLabel('good')) + ' ' + p.good + '</span><span class="fp-pill fp-ok">' + esc(FP.ratingLabel('ok')) + ' ' + p.ok + '</span><span class="fp-pill fp-bad">' + esc(FP.ratingLabel('bad')) + ' ' + p.bad + '</span></span></div>';
    }).join('') + '</div>';
  }
  return h + '</section>';
}
function histHtml() {
  var tg = ui.hist, res = H.build({ name: tg.name, club: tg.club, birthYear: tg.birthYear }, records(), { birthYearOf: birthYearOf }), ls = loader.state;
  var h = '<div class="rp-top"><button class="btn" id="hiBack" data-act="histClose" aria-label="' + esc(t('sp.hist.backAria')) + '">' + esc(HT.back) + '</button>' +
    '<div class="rp-ttl"><b>' + esc(H.T.title + tg.name) + '</b><small>' + esc(tg.club || '') + '</small></div></div><div class="rp-body">';
  if (ls.pending > 0) h += '<p class="small muted" id="hiLoading" role="status">' + esc(H.T.loading(ls.pending)) + '</p>';
  else if (ls.done && ls.missing.length) h += '<div class="note" id="hiMissing">' + esc(H.T.missing(ls.missing.length)) + '</div>';
  if (!res.races.length) return h + '<p class="muted" id="hiEmpty">' + esc(H.T.empty) + '</p></div>';
  h += statsHtml(res.stats);
  res.groups.forEach(function (g) {
    h += '<section class="hi-meet"><div class="hi-mh"><h3>' + esc(g.meet.name || '') + '</h3><small class="muted">' + esc(dates(g.meet)) + '</small>' + (g.meet.archived ? ' <span class="pill">' + esc(HT.archived) + '</span>' : '') + '</div>' +
      g.races.map(raceHtml).join('') + '</section>';
  });
  return h + '</div>';
}
function paint(focusSel) {
  var root = document.getElementById('hiRoot'); if (!root || !ui.hist) return;
  var y = root.scrollTop;
  root.innerHTML = histHtml(); root.scrollTop = y;
  if (focusSel) { var b = root.querySelector(focusSel); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
}

SP.act.histOpen = function (el) {
  var name = el.dataset.hn || '', club = el.dataset.hc || '';
  byIdx = birthIndex();
  var by = parseInt(el.dataset.hb, 10) || byIdx[SL.swimmerKey({ name: name, club: club })] || null;
  ui.hist = { name: name, club: club, birthYear: by, open: {} };
  var app = document.getElementById('app');
  if (!document.body.classList.contains('rp-lock')) { lockedHere = true; if (app) { prevInert = !!app.inert; app.inert = true; } document.body.classList.add('rp-lock'); } else lockedHere = false;
  var root = ovl(); root.setAttribute('aria-label', HT.aria); root.hidden = false; root.scrollTop = 0; paint();
  var b = document.getElementById('hiBack'); if (b) b.focus({ preventScroll: true });
  var mine = ui.hist;
  loader.load(function () { if (ui.hist === mine) paint(); });
};
function closeHist() {
  var root = document.getElementById('hiRoot');
  ui.hist = null;
  if (root) { root.hidden = true; root.innerHTML = ''; }
  if (lockedHere) { var app = document.getElementById('app'); if (app) app.inert = prevInert; document.body.classList.remove('rp-lock'); lockedHere = false; }
}
SP.act.histClose = closeHist;
window.SSI18n.onChange(function () { if (ui.hist) paint(); });
SP.act.histMore = function (el) {
  if (!ui.hist) return;
  var id = el.dataset.id; ui.hist.open[id] = !ui.hist.open[id];
  paint('button[data-act="histMore"][data-id="' + id.replace(/"/g, '') + '"]');
};
/* Esc lukker historikken først (registreres før editorens egen Esc-lytter) */
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.hist) { e.stopImmediatePropagation(); closeHist(); } });
})();
