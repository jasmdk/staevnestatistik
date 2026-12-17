/* Stævneplan – "Historik for <svømmer>": alle brugerens raceplaner for en svømmer på tværs af stævner (også tidligere og arkiverede),
   statistik pr. fokuspunkt (hvor ofte valgt, gentagne) og en tidslinje med forbedringer og evalueringer. Logik og identitetsregler: history.js. Åbnes fra Svømmere, Raceplaner og raceplan-editoren.
   Andre stævners dokumenter hentes først, når historikken åbnes (kun dem der ikke allerede ligger lokalt), og gemmes i samme lager som appens øvrige dokumenter. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, S = SP.S, RP = window.SPRaceplan, H = window.SPHistory, FP = window.SPFocusPoints, SL = window.SSStartlist, U = window.SSUtil;

/* brugersynlige tekster slås op i ordbogen (lang-views.js) ved visning; flere står i history.js (H.T) */
var t = window.SSI18n.t, tn = window.SSI18n.tn;
var HT = {
  get btn() { return t('sp.hist.btn'); }, get btnFor() { return t('sp.hist.btnFor'); }, get back() { return t('sp.hist.back'); }, get aria() { return t('sp.hist.aria'); },
  get archived() { return t('sp.hist.archived'); }, get target() { return t('sp.hist.target'); }, get actual() { return t('sp.hist.actual'); },
  get noTimes() { return t('sp.hist.noTimes'); }, get sumHead() { return t('sp.hist.sumHead'); }, get diffHint() { return t('sp.hist.diffHint'); },
  diffOver: function (n) { return tn('sp.hist.diffOver', n); },
  get ptHead() { return t('sp.hist.ptHead'); }, get statFocus() { return t('sp.hist.statFocus'); }, get statWell() { return t('sp.hist.statWell'); }, get statImprove() { return t('sp.hist.statImprove'); }, get repeatedHelp() { return t('sp.hist.repeatedHelp'); }, get noPoints() { return t('sp.hist.noPoints'); },
  countIn: function (n, of, pct) { return t('sp.hist.countIn', { n: n, of: of, pct: pct }); },
  get evHead() { return t('sp.hist.evHead'); }, get evNone() { return t('sp.hist.evNone'); }, get legacy() { return t('sp.hist.legacy'); },
  evalLabels: {
    get improve() { return t('sp.hist.eval.improve'); }, get evalOverall() { return t('sp.hist.eval.coach'); }, get wentWell() { return t('sp.hist.eval.wentWell'); },
    /* tidligere evalueringsfelter */
    get evalStart() { return t('sp.hist.eval.start'); }, get evalUnderwater() { return t('sp.hist.eval.underwater'); },
    get evalTurns() { return t('sp.hist.eval.turns'); }, get evalFinish() { return t('sp.hist.eval.finish'); }, get evalTempo() { return t('sp.hist.eval.tempo'); }
  },
  get noRating() { return t('sp.hist.noRating'); }
};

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
/* trænerens noter (dokumenter 'sn') på samme form */
function noteRecords() {
  var out = [];
  SP.liveMeets().forEach(function (m) {
    var meta = { id: m.id, name: m.name, startDate: m.startDate || '', endDate: m.endDate || '', createdAt: m.createdAt || 0, archived: SP.isArchived(m) };
    docs.list(m.id, 'sn').forEach(function (p) { out.push({ meetId: m.id, meet: meta, id: p.id, v: p.v }); });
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
function chipsHtml(list) { return list.length ? '<ul class="hi-chips">' + list.map(function (p) { return '<li>' + esc(p.label) + '</li>'; }).join('') + '</ul>' : ''; }
function raceHtml(x) {
  var times = [];
  if (x.targetText) times.push(HT.target + ' ' + esc(x.targetText));
  if (x.actualText) times.push(HT.actual + ' ' + esc(x.actualText) + (x.diffHs != null ? ' (' + esc(RP.fmtDiff(x.diffHs)) + ')' : ''));
  return '<article class="hi-race"><div class="hi-rh"><b>' + esc(t('sp.hist.race', { no: x.evNumber || '?' })) + (x.evLabel ? ' · ' + esc(x.evLabel) : '') + '</b><small>' + esc(x.status) + '</small></div>' +
    '<p class="hi-t">' + (times.length ? times.join(' · ') : '<span class="muted">' + esc(HT.noTimes) + '</span>') + '</p>' +
    (x.points.length ? '<p class="small muted hi-cl">' + esc(HT.statFocus) + '</p>' + chipsHtml(x.points) : '') +
    (x.wellPoints.length ? '<p class="small muted hi-cl">' + esc(HT.evalLabels.wentWell) + '</p>' + chipsHtml(x.wellPoints) : '') +
    (x.improvePoints.length ? '<p class="small muted hi-cl">' + esc(HT.evalLabels.improve) + '</p>' + chipsHtml(x.improvePoints) : '') +
    (x.oldPoints.length ? '<p class="small muted hi-old">' + esc(HT.legacy) + '</p><ul class="hi-pts">' + x.oldPoints.map(function (p) { return '<li>' + esc(p.label) + ' ' + ratingPill(p.rating) + '</li>'; }).join('') + '</ul>' : '') + '</article>';
}
function statsHtml(st) {
  var h = '<section class="hi-stats" id="hiStats"><h2>' + esc(HT.sumHead) + '</h2><div class="hi-sum">' +
    '<div><b>' + st.races + '</b><small>' + esc(H.T.races) + '</small></div><div><b>' + st.evaluated + '</b><small>' + esc(H.T.evaluated) + '</small></div>' +
    '<div><b>' + (st.avgDiffHs != null ? esc(RP.fmtDiff(st.avgDiffHs)) : '–') + '</b><small>' + esc(H.T.avgDiff) + (st.diffCount ? ' · ' + esc(HT.diffOver(st.diffCount)) : '') + '<br>' + esc(HT.diffHint) + '</small></div></div>';
  h += '<h3 class="hi-h3">' + esc(HT.ptHead) + '</h3>';
  if (st.points.length) {
    h += '<p class="small muted hi-rephelp">' + esc(HT.repeatedHelp) + '</p><div class="hi-ptl" id="hiPoints">' + st.points.map(function (p) {
      function line(lab, n, pct) { return '<small><b>' + esc(lab) + ':</b> ' + esc(HT.countIn(n, st.races, pct)) + '</small>'; }
      return '<div class="hi-pr' + (p.repeated ? ' rep' : '') + '"><span class="hi-pn">' + esc(p.label) + (p.repeated ? ' <span class="pill warn">' + esc(H.T.repeated) + '</span>' : '') + '</span>' +
        line(HT.statFocus, p.focus, p.focusPct) + line(HT.statWell, p.well, p.wellPct) + line(HT.statImprove, p.improve, p.improvePct) +
        '<span class="hi-bar" aria-hidden="true"><i style="width:' + p.improvePct + '%"></i></span></div>';
    }).join('') + '</div>';
  } else h += '<p class="small muted" id="hiNoPoints">' + esc(HT.noPoints) + '</p>';
  return h + '</section>';
}
/* tekster og punkter i rækkefølgen forbedres, træner, gik godt, og til sidst tidligere evalueringsfelter */
function timelineItems(x) {
  var pts = { improve: x.improvePoints, wentWell: x.wellPoints }, h = '', done = {};
  ['improve', 'evalOverall', 'wentWell'].concat(RP.LEGACY_EVAL).forEach(function (k) {
    var e = x.evals.filter(function (z) { return z.key === k; })[0], c = pts[k] || [];
    if (!e && !c.length) return;
    h += '<div class="hi-ti"><b>' + esc(HT.evalLabels[k]) + (e ? ':' : '') + '</b>' + chipsHtml(c) + (e ? ' <span class="hi-tx">' + esc(e.text) + '</span>' : '') + '</div>';
  });
  return h;
}
/* forbedringer og evalueringer pr. løb (nyeste stævne først) */
function timelineHtml(list) {
  var h = '<section class="hi-stats" id="hiEvals"><h2>' + esc(HT.evHead) + '</h2>';
  if (!list.length) return h + '<p class="small muted" id="hiEvNone">' + esc(HT.evNone) + '</p></section>';
  return h + list.map(function (e) {
    var x = e.race;
    return '<article class="hi-tl"><div class="hi-rh"><b>' + esc(e.meet.name || '') + (e.meet.startDate ? ' · ' + esc(dates(e.meet)) : '') + '</b><small>' +
      esc(t('sp.hist.race', { no: x.evNumber || '?' })) + (x.evLabel ? ' · ' + esc(x.evLabel) : '') + '</small></div>' +
      timelineItems(x) + '</article>';
  }).join('') + '</section>';
}
function histHtml() {
  var tg = ui.hist, res = H.build({ name: tg.name, club: tg.club, birthYear: tg.birthYear }, records(), { birthYearOf: birthYearOf, notes: noteRecords() }), ls = loader.state;
  var h = '<div class="rp-top"><button class="btn" id="hiBack" data-act="histClose" aria-label="' + esc(t('sp.hist.backAria')) + '">' + esc(HT.back) + '</button>' +
    '<div class="rp-ttl"><b>' + esc(H.T.title + tg.name) + '</b><small>' + esc(tg.club || '') + '</small></div></div><div class="rp-body">';
  if (ls.pending > 0) h += '<p class="small muted" id="hiLoading" role="status">' + esc(H.T.loading(ls.pending)) + '</p>';
  else if (ls.done && ls.missing.length) h += '<div class="note" id="hiMissing">' + esc(H.T.missing(ls.missing.length)) + '</div>';
  if (!res.groups.length) return h + '<p class="muted" id="hiEmpty">' + esc(H.T.empty) + '</p></div>';
  if (res.races.length) h += '<div class="rp-hrow"><button class="btn sm" id="hiPdf" data-act="sumOpenHist">' + esc(t('sp.sum.btnHist')) + '</button></div>' + statsHtml(res.stats) + timelineHtml(res.timeline);
  res.groups.forEach(function (g) {
    h += '<section class="hi-meet"><div class="hi-mh"><h3>' + esc(g.meet.name || '') + '</h3><small class="muted">' + esc(dates(g.meet)) + '</small>' + (g.meet.archived ? ' <span class="pill">' + esc(HT.archived) + '</span>' : '') + '</div>' +
      (g.note ? '<div class="hi-note"><b>' + esc(t('sp.note.head')) + '</b><p>' + esc(g.note) + '</p></div>' : '') +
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
  ui.hist = { name: name, club: club, birthYear: by };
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
/* PDF-opsamling for svømmeren på tværs af stævner (samme data som historikken) */
SP.act.sumOpenHist = function () {
  var tg = ui.hist; if (!tg || !SP.openSummary) return;
  var items = H.collect({ name: tg.name, club: tg.club, birthYear: tg.birthYear }, records(), birthYearOf).filter(function (r) { return RP.hasContent(r.v); }).map(function (r) { return { meet: r.meet, id: r.id, v: r.v }; });
  var nb = {}; H.build({ name: tg.name, club: tg.club, birthYear: tg.birthYear }, [], { birthYearOf: birthYearOf, notes: noteRecords() }).groups.forEach(function (g) { if (g.note) nb[g.meetId] = g.note; });
  items.forEach(function (it) { if (nb[it.meet.id]) it.note = nb[it.meet.id]; });
  SP.openSummary({ items: items, single: { name: tg.name, club: tg.club, birthYear: tg.birthYear } });
};
/* Esc lukker historikken først (registreres før editorens egen Esc-lytter) */
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.hist) { e.stopImmediatePropagation(); closeHist(); } });
})();
