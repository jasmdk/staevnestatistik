/* SSSchedule: tidsplan for heats (planlagt/forventet starttid, "hvilket heat er i vandet nu"). Rene funktioner, ingen DOM.
 * Tider er minutter siden midnat. Delt mellem apps (Stævnestatistik, Stævneplan). */
(function () {
'use strict';

var DEFAULT_GAP = 3;   /* minutter pr. heat når intet andet kendes */

function parseHM(s) {
  var m = /^(\d{1,2})[:.](\d\d)$/.exec(String(s == null ? '' : s).trim());
  if (!m || +m[1] > 47 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}
function fmtHM(min) {
  if (min == null || isNaN(min)) return '';
  var t = Math.round(min), neg = t < 0;
  t = Math.abs(t);
  var h = Math.floor(t / 60) % 24, m = t % 60;
  return (neg ? '-' : '') + (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
function median(a) {
  var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length;
  if (!n) return null;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/* Udfylder item.expected: kendte tider bevares, huller interpoleres lineært (efter position),
   før første/efter sidste kendte tid ekstrapoleres med medianen af afstanden mellem kendte tider. */
function fillExpected(tl) {
  var anchors = [], i, k;
  for (i = 0; i < tl.length; i++) if (tl[i].planned != null) anchors.push(i);
  if (!anchors.length) {
    for (i = 0; i < tl.length; i++) tl[i].expected = null;
    return tl;
  }
  var gaps = [];
  for (k = 1; k < anchors.length; k++) {
    var d = (tl[anchors[k]].planned - tl[anchors[k - 1]].planned) / (anchors[k] - anchors[k - 1]);
    if (d > 0) gaps.push(d);
  }
  var gap = median(gaps);
  if (gap == null) gap = DEFAULT_GAP;
  var first = anchors[0], last = anchors[anchors.length - 1];
  for (i = 0; i < tl.length; i++) {
    var it = tl[i];
    if (it.planned != null) { it.expected = it.planned; continue; }
    if (i < first) { it.expected = tl[first].planned - (first - i) * gap; continue; }
    if (i > last) { it.expected = tl[last].planned + (i - last) * gap; continue; }
    var a = 0;
    while (anchors[a + 1] < i) a++;
    var i0 = anchors[a], i1 = anchors[a + 1], p0 = tl[i0].planned, p1 = tl[i1].planned;
    it.expected = p0 + (p1 - p0) * (i - i0) / (i1 - i0);
  }
  return tl;
}

function heatTimeline(session) {
  var tl = [];
  if (session && session.kind === 'entries') return tl;   /* deltagerliste: ingen heat – se SPLive.entryStarts */
  ((session && session.events) || []).forEach(function (ev, evIndex) {
    var n = Math.max(1, ev.heats || 1), ht = ev.heatTimes || {};
    for (var h = 1; h <= n; h++) tl.push({ ev: ev, evIndex: evIndex, heat: h, planned: parseHM(ht[h]), expected: null });
  });
  return fillExpected(tl);
}

function expectedTime(session, evId, heat, offsetMin) {
  var tl = heatTimeline(session);
  for (var i = 0; i < tl.length; i++) {
    if (tl[i].ev.id === evId && tl[i].heat === heat) return tl[i].expected == null ? null : tl[i].expected + (offsetMin || 0);
  }
  return null;
}

/* Indeks i tidslinjen for det heat der efter planen skal være i vandet nu (-1: før start / ingen tider) */
function currentIndex(tl, nowMinutes, offsetMin) {
  var idx = -1, off = offsetMin || 0;
  for (var i = 0; i < tl.length; i++) {
    if (tl[i].expected != null && tl[i].expected + off <= nowMinutes) idx = i;
  }
  return idx;
}

window.SSSchedule = { parseHM: parseHM, fmtHM: fmtHM, fillExpected: fillExpected, heatTimeline: heatTimeline, expectedTime: expectedTime, currentIndex: currentIndex };
})();
