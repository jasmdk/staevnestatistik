/* Stævneplan – fanen "Live": viser det heat der efter planen (inkl. tidsforskydning) er i vandet nu, med alle baner.
   Følger planen automatisk (tjekker hvert ~15. sekund), eller manuelt heat for heat med "‹ Forrige" / "Næste heat ›".
   Dev-hjælp: ?now=HH:MM[&date=YYYY-MM-DD] giver falsk klokkeslæt (løber videre fra sideindlæsning). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, SS = window.SSSchedule, L = window.SPLive;
var loadMs = Date.now(), timer = null;

/* aktuel tid (falsk når ?now= er sat) */
SP.now = function () { return L.clock(window.location.search, new Date(), loadMs, SS.parseHM); };
SP.sessionToday = function (session) { return L.isToday(session, SP.now().dateIso); };
SP.timeline = function (session) { return SS.heatTimeline(session); };

ui.live = { sid: null, evId: null, heat: 1, manual: false };
SP.openLiveAt = function (evId, heat) {
  var s = SP.curSession();
  ui.live = { sid: s ? s.id : null, evId: evId, heat: heat || 1, manual: true };
  SP.gotoTab('live');
};

/* aktuelt visningsindeks + auto-info */
function state(session) {
  var tl = SS.heatTimeline(session), now = SP.now(), off = SP.offsetMin(), today = L.isToday(session, now.dateIso);
  var auto = L.autoFollow(tl, now.min, off, today, SS), lv = ui.live;
  if (lv.sid !== (session && session.id)) { lv.sid = session && session.id; lv.manual = false; }
  var idx = auto.idx;
  if (lv.manual) {
    var mi = L.indexOfHeat(tl, lv.evId, lv.heat);
    if (mi >= 0) idx = mi; else lv.manual = false;
  }
  return { tl: tl, now: now, off: off, today: today, auto: auto, idx: idx, manual: lv.manual };
}
function fmt(min) { return SS.fmtHM(min); }
function evLabel(ev) {
  var d = ev.legs > 1 ? ev.legs + 'x' + Math.round(ev.distance / ev.legs) + 'm' : (ev.distance || 0) + 'm';
  return d + ' ' + (ev.stroke || '') + ' ' + (ev.gender || '');
}
function nHeats(ev) { return Math.max(1, ev.heats || 1); }
function hasFocus(item) { return L.heatEntries(item).some(function (e) { return SP.focusOf(e).on; }); }
function expText(item, off) { return item.expected == null ? null : fmt(item.expected + off); }

function statusLine(st) {
  var a = st.auto, first = st.tl[0];
  if (st.manual) return '';
  if (a.mode === 'notToday') return '<div class="note" id="liveNote">Afsnittet er ikke i dag (' + esc(SP.curSession().dateIso) + '). Viser første heat – brug Næste heat for at bladre.</div>';
  if (a.mode === 'before') return '<div class="live-st" id="liveStatus">Starter kl. ' + fmt(first.expected + st.off) + '</div>';
  if (a.mode === 'after') return '<div class="live-st over" id="liveStatus">Afsnittet er slut</div>';
  if (a.mode === 'notimes') return '<div class="note" id="liveNote">Der er ingen tider i dette afsnit endnu, så planen kan ikke følges automatisk.</div>';
  return '<div class="live-st on" id="liveStatus">Følger planen</div>';
}

function laneRows(item, session, meet) {
  var ents = L.heatEntries(item), lanes = L.lanesFor(item, session, meet), relay = !!item.ev.relay;
  if (!lanes.length && !ents.length) return '<p class="muted" style="padding:8px 0">Ingen deltagere i dette heat.</p>';
  return '<ol class="lanes" id="lanes">' + lanes.map(function (ln) {
    var es = ents.filter(function (e) { return e.lane === ln; });
    if (!es.length) return '<li class="ln empty"><span class="ln-n">' + ln + '</span><span class="ln-b muted">tom bane</span></li>';
    return es.map(function (e) {
      var f = SP.focusOf(e).on, meta = [];
      if (e.birthYear != null && !relay) meta.push('f. ' + esc(e.birthYear));
      if (e.entryTime) meta.push('tilmeldt ' + esc(e.entryTime));
      return '<li class="ln' + (f ? ' foc' : '') + '"><span class="ln-n">' + ln + '</span><span class="ln-b"><span class="ln-name' + (f ? ' ' + SP.hl(e) : '') + '">' + esc(e.name || '') + '</span>' +
        '<small>' + esc(e.club || '') + (meta.length ? ' · ' + meta.join(' · ') : '') + '</small></span>' + (SP.laneActions ? SP.laneActions(e, item.ev) : '') + '</li>';
    }).join('');
  }).join('') + '</ol>';
}

function previewCard(st) {
  var n = st.tl[st.idx + 1];
  if (!n) return '';
  var t = expText(n, st.off), f = hasFocus(n);
  return '<section class="card live-next" id="livePreview"><div class="small muted">Næste heat</div>' +
    '<div class="ln-pv"><b>Løb ' + esc(n.ev.number) + ' · ' + esc(evLabel(n.ev)) + ' · heat ' + n.heat + '/' + nHeats(n.ev) + '</b>' +
    (t ? '<span>kl. ' + t + '</span>' : '') + '</div>' +
    (f ? '<div class="small"><span class="pill acc">Indeholder dine svømmere</span></div>' : '') + '</section>';
}

function render() {
  var s = SP.curSession(), m = SP.curMeet();
  if (!s) return '<section class="card empty"><p>Stævnet har ingen afsnit endnu.</p><button class="btn primary" data-act="tab" data-tab="meets">Gå til Stævner</button></section>';
  var st = state(s);
  if (!st.tl.length) return '<section class="card empty"><p>Afsnittet har ingen løb endnu.</p></section>';
  var it = st.tl[st.idx], t = expText(it, st.off), last = st.idx >= st.tl.length - 1, first = st.idx <= 0;
  var h = statusLine(st);
  h += '<section class="card live-cur" id="liveCur"><div class="live-h" id="liveHead">Løb ' + esc(it.ev.number) + ' · ' + esc(evLabel(it.ev)) + ' · heat ' + it.heat + '/' + nHeats(it.ev) +
    (t ? ' · forventet kl. ' + t : '') + '</div>' + laneRows(it, s, m) + '</section>';
  h += previewCard(st);
  h += '<div class="live-spacer"></div><div class="live-bar" id="liveBar"><div class="live-bar-in">' +
    '<button class="btn live-prev" id="livePrev" data-act="liveStep" data-d="-1"' + (first ? ' disabled' : '') + '>‹ Forrige</button>' +
    (st.manual ? '<button class="btn live-now" id="liveNow" data-act="liveNow">Nu</button>' : '') +
    '<button class="btn primary live-fwd" id="liveNext" data-act="liveStep" data-d="1"' + (last ? ' disabled' : '') + '>Næste heat ›</button></div></div>';
  return h;
}

SP.act.liveStep = function (el) {
  var s = SP.curSession(); if (!s) return;
  var st = state(s), i = st.idx + parseInt(el.dataset.d, 10);
  if (i < 0 || i >= st.tl.length) return;
  ui.live = { sid: s.id, evId: st.tl[i].ev.id, heat: st.tl[i].heat, manual: true };
  SP.renderView();
};
SP.act.liveNow = function () { ui.live.manual = false; SP.renderView(); window.scrollTo(0, 0); };

/* gentjek hvert ~15. sekund; stopper af sig selv, når fanen forlades */
var lastSig = null;
function sig() {
  var s = SP.curSession(); if (!s) return '';
  var st = state(s); return st.idx + '|' + st.auto.mode + '|' + st.manual;
}
function tick() {
  if (ui.screen !== 'app' || ui.tab !== 'live') { stop(); return; }
  var g = sig();
  if (g !== lastSig) { lastSig = g; SP.renderView(); }
}
function stop() { if (timer) { clearInterval(timer); timer = null; } }
SP.liveStop = stop;

SP.registerTab({ id: 'live', label: 'Live', order: 20, needsMeet: true, render: render,
  after: function () { lastSig = sig(); stop(); timer = setInterval(tick, 15000); } });
})();
