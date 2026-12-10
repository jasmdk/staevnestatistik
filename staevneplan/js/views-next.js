/* Stævneplan – fanen "Næste start": markerede svømmeres kommende starter i det valgte afsnit, sorteret efter forventet tid (inkl. forskydning). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, SS = window.SSSchedule, L = window.SPLive;
var timer = null, lastSig = null;

/* Hook til raceplaner: returnér HTML med knapper til en starts handlingsfelt (fx "Raceplan" for trænere). Tilsidesættes af senere kode. */
if (!SP.startActions) SP.startActions = function (entry, ev) { return ''; };

function evLabel(ev) {
  var d = ev.legs > 1 ? ev.legs + 'x' + Math.round(ev.distance / ev.legs) + 'm' : (ev.distance || 0) + 'm';
  return d + ' ' + (ev.stroke || '');
}
function compute(session) {
  var now = SP.now(), off = SP.offsetMin(), today = L.isToday(session, now.dateIso);
  var rows = L.nextStarts(SS.heatTimeline(session), function (e) { return SP.focusOf(e).on; }, now.min, off, today);
  return { rows: rows, today: today, now: now };
}
function row(r, today) {
  var e = r.entry, ev = r.ev, relay = !!ev.relay || e.birthYear == null, f = SP.focusOf(e);
  var rel = L.relText(r.diff), t = r.expected == null ? '' : SS.fmtHM(r.expected);
  return '<li class="st' + (r.over ? ' over' : '') + '" data-ev="' + esc(ev.id) + '" data-heat="' + r.heat + '" data-lane="' + esc(r.lane) + '">' +
    '<button class="st-main" data-act="openLiveAt" data-ev="' + esc(ev.id) + '" data-heat="' + r.heat + '">' +
    '<span class="st-who"><span class="st-name ' + SP.hl(e) + '">' + esc(e.name || '') + '</span>' + (relay ? ' <span class="pill">hold</span>' : '') + ' <small>' + esc(e.club || '') + '</small></span>' +
    '<span class="st-what">Løb ' + esc(ev.number) + ' · ' + esc(evLabel(ev)) + ' · heat ' + r.heat + ' · bane ' + esc(r.lane == null ? '–' : r.lane) + '</span>' +
    '<span class="st-when">' + (t ? '<b>kl. ' + t + '</b>' : '<b>ukendt tid</b>') + (rel ? ' <span class="st-rel' + (rel === 'nu' ? ' now' : '') + '">' + rel + '</span>' : '') + '</span></button>' +
    '<div class="st-act" data-start-actions>' + (SP.startActions(e, ev) || '') + '</div></li>';
}
function render() {
  var s = SP.curSession();
  if (!s) return '<section class="card empty"><p>Stævnet har ingen afsnit endnu.</p><button class="btn primary" data-act="tab" data-tab="meets">Gå til Stævner</button></section>';
  var c = compute(s);
  if (!c.rows.length) {
    return '<section class="card empty" id="nextEmpty"><h2>Ingen svømmere markeret</h2><p class="muted" style="margin:6px 0 12px">' +
      (SP.collectSwimmers(s).length ? 'Markér de svømmere eller klubber, du vil følge, under Svømmere – så vises deres starter her.' : 'Der er ingen deltagere i dette afsnit endnu.') +
      '</p><button class="btn primary" id="btnToSwimmers" data-act="tab" data-tab="swimmers">Gå til Svømmere</button></section>';
  }
  var up = c.rows.filter(function (r) { return !r.over; }), done = c.rows.filter(function (r) { return r.over; });
  var h = '';
  if (!c.today) h += '<div class="note" id="nextNote">Afsnittet er ikke i dag (' + esc(s.dateIso) + '), så der vises kun forventede tider.</div>';
  h += up.length ? '<ul class="stl" id="nextList">' + up.map(function (r) { return row(r, c.today); }).join('') + '</ul>'
    : '<section class="card empty"><p>Ikke flere starter i dette afsnit.</p></section>';
  if (done.length) h += '<h3 class="st-hd">Overstået</h3><ul class="stl done" id="nextDone">' + done.map(function (r) { return row(r, c.today); }).join('') + '</ul>';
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
SP.registerTab({ id: 'next', label: 'Næste start', order: 30, needsMeet: true, render: render,
  after: function () { lastSig = sig(); stop(); timer = setInterval(tick, 15000); } });
})();
