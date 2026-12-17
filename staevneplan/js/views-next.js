/* Stævneplan – fanen "Næste start": markerede svømmeres kommende starter i det valgte afsnit, sorteret efter forventet tid (inkl. forskydning). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, SS = window.SSSchedule, L = window.SPLive, t = window.SSI18n.t;
var timer = null, lastSig = null;

/* Hook til raceplaner: returnér HTML med knapper til en starts handlingsfelt (fx "Raceplan" for trænere). Tilsidesættes af senere kode. */
if (!SP.startActions) SP.startActions = function (entry, ev) { return ''; };

function evLabel(ev) {
  var d = ev.legs > 1 ? ev.legs + 'x' + Math.round(ev.distance / ev.legs) + 'm' : (ev.distance || 0) + 'm';
  return d + ' ' + (ev.stroke || '') + (SP.roundTag ? SP.roundTag(ev) : '');
}
function compute(session) {
  var now = SP.now(), off = SP.offsetMin(), today = L.isToday(session, now.dateIso);
  var rows = L.nextStarts(SS.heatTimeline(session), function (e) { return SP.focusOf(e).on; }, now.min, off, today);
  return { rows: rows, today: today, now: now };
}
function row(r, today) {
  var e = r.entry, ev = r.ev, relay = !!ev.relay || e.birthYear == null, f = SP.focusOf(e);
  var rel = L.relText(r.diff), tm = r.expected == null ? '' : SS.fmtHM(r.expected), isNow = r.diff != null && Math.round(r.diff) === 0;
  return '<li class="st' + (r.over ? ' over' : '') + '" data-ev="' + esc(ev.id) + '" data-heat="' + r.heat + '" data-lane="' + esc(r.lane) + '">' +
    '<button class="st-main" data-act="openLiveAt" data-ev="' + esc(ev.id) + '" data-heat="' + r.heat + '">' +
    '<span class="st-who"><span class="st-name ' + SP.hl(e) + '">' + esc(e.name || '') + '</span>' + (relay ? ' <span class="pill">' + esc(t('sp.next.team')) + '</span>' : '') + ' <small>' + esc(e.club || '') + '</small></span>' +
    '<span class="st-what">' + esc(t('sp.next.what', { no: ev.number, label: evLabel(ev), heat: r.heat, lane: r.lane == null ? '–' : r.lane })) + '</span>' +
    '<span class="st-when">' + (tm ? '<b>' + esc(t('sp.next.atTime', { time: tm })) + '</b>' : '<b>' + esc(t('sp.next.unknownTime')) + '</b>') + (rel ? ' <span class="st-rel' + (isNow ? ' now' : '') + '">' + esc(rel) + '</span>' : '') + '</span></button>' +
    '<div class="st-act" data-start-actions>' + (SP.startActions(e, ev) || '') + '</div></li>';
}
/* deltagerliste-afsnit: ingen heat/bane/tider pr. svømmer – løbene i rækkefølge, med løbets forventede start når tidsplanen kendes */
function entryRow(r) {
  var e = r.entry, ev = r.ev, relay = !!ev.relay || e.birthYear == null, tm = r.start == null ? '' : SS.fmtHM(r.start);
  return '<li class="st' + (r.over ? ' over' : '') + '" data-ev="' + esc(ev.id) + '"><div class="st-main">' +
    '<span class="st-who"><span class="st-name ' + SP.hl(e) + '">' + esc(e.name || '') + '</span>' + (relay ? ' <span class="pill">' + esc(t('sp.next.team')) + '</span>' : '') + ' <small>' + esc(e.club || '') + '</small></span>' +
    '<span class="st-what">' + esc(t('sp.next.entryWhat', { no: ev.number, label: evLabel(ev) })) + (e.entryTime ? ' · ' + esc(t('sp.next.entryTime', { time: e.entryTime })) : '') + '</span>' +
    '<span class="st-when"><b>' + esc(tm ? t('sp.next.approxAt', { time: tm }) : t('sp.next.unknownTime')) + '</b></span></div>' +
    '<div class="st-act" data-start-actions>' + (SP.startActions(e, ev) || '') + '</div></li>';
}
function renderEntries(s) {
  var now = SP.now(), off = SP.offsetMin(), today = L.isToday(s, now.dateIso);
  var rows = L.entryStarts(s, function (e) { return SP.focusOf(e).on; }, now.min, off, today);
  var h = '<div class="note" id="nextEntriesNote">' + esc(t('sp.next.entriesNote')) + '</div>';
  if (!rows.length) {
    return h + '<section class="card empty" id="nextEmpty"><h2>' + esc(t('sp.next.noneMarked')) + '</h2><p class="muted" style="margin:6px 0 12px">' + esc(SP.collectSwimmers(s).length ? t('sp.next.markHint') : t('sp.next.noEntrants')) +
      '</p><button class="btn primary" id="btnToSwimmers" data-act="tab" data-tab="swimmers">' + esc(t('sp.next.toSwimmers')) + '</button></section>';
  }
  return h + '<ul class="stl" id="nextList">' + rows.map(entryRow).join('') + '</ul>';
}
function render() {
  var s = SP.curSession();
  if (!s) return '<section class="card empty"><p>' + esc(t('sp.next.noSession')) + '</p><button class="btn primary" data-act="tab" data-tab="meets">' + esc(t('sp.next.toMeets')) + '</button></section>';
  if (s.kind === 'entries') return renderEntries(s);
  var c = compute(s);
  if (!c.rows.length) {
    return '<section class="card empty" id="nextEmpty"><h2>' + esc(t('sp.next.noneMarked')) + '</h2><p class="muted" style="margin:6px 0 12px">' +
      esc(SP.collectSwimmers(s).length ? t('sp.next.markHint') : t('sp.next.noEntrants')) +
      '</p><button class="btn primary" id="btnToSwimmers" data-act="tab" data-tab="swimmers">' + esc(t('sp.next.toSwimmers')) + '</button></section>';
  }
  var up = c.rows.filter(function (r) { return !r.over; }), done = c.rows.filter(function (r) { return r.over; });
  var h = '';
  if (!c.today) h += '<div class="note" id="nextNote">' + esc(t('sp.next.notToday', { date: s.dateIso })) + '</div>';
  h += up.length ? '<ul class="stl" id="nextList">' + up.map(function (r) { return row(r, c.today); }).join('') + '</ul>'
    : '<section class="card empty"><p>' + esc(t('sp.next.noMore')) + '</p></section>';
  if (done.length) h += '<h3 class="st-hd">' + esc(t('sp.next.done')) + '</h3><ul class="stl done" id="nextDone">' + done.map(function (r) { return row(r, c.today); }).join('') + '</ul>';
  return h;
}
SP.act.openLiveAt = function (el) { SP.openLiveAt(el.dataset.ev, parseInt(el.dataset.heat, 10) || 1); };

function sig() {
  var s = SP.curSession(); if (!s) return '';
  var c = compute(s); return Math.floor(c.now.min) + '|' + c.rows.length;
}
function stop() { if (timer) { clearInterval(timer); timer = null; } }
function tick() {
  if (ui.screen !== 'app' || ui.tab !== 'next') { stop(); return; }
  var g = sig(); if (g !== lastSig) { lastSig = g; SP.renderView(); }
}
SP.registerTab({ id: 'next', get label() { return t('sp.next.tab'); }, order: 30, needsMeet: true, render: render,
  after: function () { lastSig = sig(); stop(); timer = setInterval(tick, 15000); } });
})();
