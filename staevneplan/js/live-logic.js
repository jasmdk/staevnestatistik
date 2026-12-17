/* Stævneplan – ren logik til Live og Næste start (ingen DOM, testes i tests/live_test.js).
   Tider er minutter siden midnat. */
(function (root) {
'use strict';
var OVER_GRACE = 3;   /* minutter efter forventet start, før en start regnes som overstået */

function isToday(session, todayIso) {
  return !session || !session.dateIso || !todayIso || session.dateIso === todayIso;
}

/* Hvilket heat følger man automatisk?  -> { mode, idx }
   mode: 'notToday' | 'notimes' | 'before' | 'during' | 'after' | 'empty' */
function autoFollow(tl, nowMin, offsetMin, today, schedule) {
  if (!tl.length) return { mode: 'empty', idx: -1 };
  if (!today) return { mode: 'notToday', idx: 0 };
  var off = offsetMin || 0, hasTimes = tl.some(function (t) { return t.expected != null; });
  if (!hasTimes) return { mode: 'notimes', idx: 0 };
  var cur = schedule.currentIndex(tl, nowMin, off);
  if (cur < 0) return { mode: 'before', idx: 0 };
  var last = tl.length - 1;
  if (cur === last && nowMin > tl[last].expected + off + OVER_GRACE) return { mode: 'after', idx: last };
  return { mode: 'during', idx: cur };
}

function indexOfHeat(tl, evId, heat) {
  for (var i = 0; i < tl.length; i++) if (tl[i].ev.id === evId && tl[i].heat === heat) return i;
  return -1;
}

/* Baner der vises i et heat: sessionens/stævnets baner, ellers løbets, ellers dem der er i brug; deltagernes baner tages altid med. */
function lanesFor(item, session, meet) {
  var base = (session && session.laneNumbers && session.laneNumbers.length ? session.laneNumbers :
    meet && meet.laneNumbers && meet.laneNumbers.length ? meet.laneNumbers :
    item.ev.lanes && item.ev.lanes.length ? item.ev.lanes : []).slice();
  heatEntries(item).forEach(function (e) { if (e.lane != null && base.indexOf(e.lane) === -1) base.push(e.lane); });
  return base.sort(function (a, b) { return a - b; });
}
function heatEntries(item) {
  return (item.ev.entries || []).filter(function (e) { return e.heat === item.heat; });
}

/* Næste starter for markerede svømmere.
   isFocus(entry)->bool. Returnerer rækker { entry, ev, evIndex, heat, lane, expected (inkl. forskydning, el. null), diff (min til start, el. null), over } sorteret efter tid. */
function nextStarts(tl, isFocus, nowMin, offsetMin, today) {
  var off = offsetMin || 0, rows = [];
  tl.forEach(function (it, i) {
    var exp = it.expected == null ? null : it.expected + off;
    heatEntries(it).forEach(function (e) {
      if (!isFocus(e)) return;
      var diff = exp == null || !today ? null : exp - nowMin;
      rows.push({ entry: e, ev: it.ev, evIndex: it.evIndex, heat: it.heat, lane: e.lane, expected: exp, diff: diff,
                  over: exp != null && today && exp + OVER_GRACE < nowMin, tlIndex: i });
    });
  });
  rows.sort(function (a, b) {
    return (a.expected == null ? 1e9 : a.expected) - (b.expected == null ? 1e9 : b.expected) || a.tlIndex - b.tlIndex || (a.lane || 0) - (b.lane || 0);
  });
  return rows;
}

/* Deltagerliste-afsnit (kind 'entries'): de markerede svømmeres løb i løbsrækkefølge. Rækker { entry, ev, start (min el. null), evIndex, over }.
   Starttid er løbets forventede start (ev.start fra tidsplanen); der er intet heat/bane. off: forskydning i minutter. */
function entryStarts(session, isFocus, nowMin, off, today) {
  var rows = [];
  ((session && session.events) || []).forEach(function (ev, i) {
    var m = /^(\d{1,2}):(\d\d)$/.exec(ev.start || ''), st = m ? +m[1] * 60 + +m[2] : null;
    (ev.entries || []).forEach(function (e) {
      if (!isFocus(e)) return;
      var exp = st == null ? null : st + (off || 0);
      rows.push({ entry: e, ev: ev, evIndex: i, start: exp, over: exp != null && !!today && exp + OVER_GRACE < nowMin });
    });
  });
  rows.sort(function (a, b) { return (a.ev.number - b.ev.number) || a.evIndex - b.evIndex; });
  return rows;
}

/* tekster slås op i ordbogen (lang-views.js) ved brug */
function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
/* "om 12 min" / "nu" / "for 4 min siden" ('' når der ikke kan sammenlignes) */
function relText(diff) {
  if (diff == null) return '';
  var r = Math.round(diff);
  if (r === 0) return t('sp.live.rel.now');
  var a = Math.abs(r), h = Math.floor(a / 60), m = a % 60;
  var amt = a >= 60 ? (m ? t('sp.live.rel.hmin', { h: h, m: m }) : t('sp.live.rel.h', { h: h })) : t('sp.live.rel.min', { n: a });
  return r > 0 ? t('sp.live.rel.in', { t: amt }) : t('sp.live.rel.ago', { t: amt });
}

/* Nuværende tid { min, dateIso } ud fra evt. ?now=HH:MM&date=YYYY-MM-DD. Uden date ignoreres datokontrol ved falsk tid.
   realNow: Date. loadMs: Date.now() ved sidestart (falsk tid løber videre derfra). */
function clock(search, realNow, loadMs, parseHM) {
  var q = {}; String(search || '').replace(/^\?/, '').split('&').forEach(function (p) { if (p) { var kv = p.split('='); q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); } });
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var realMin = realNow.getHours() * 60 + realNow.getMinutes() + realNow.getSeconds() / 60;
  var realDate = realNow.getFullYear() + '-' + pad(realNow.getMonth() + 1) + '-' + pad(realNow.getDate());
  var fake = q.now ? parseHM(q.now) : null;
  if (fake == null) return { min: realMin, dateIso: realDate, fake: false };
  var el = (realNow.getTime() - loadMs) / 60000;
  return { min: fake + el, dateIso: /^\d{4}-\d\d-\d\d$/.test(q.date || '') ? q.date : '', fake: true };
}

var api = { OVER_GRACE: OVER_GRACE, isToday: isToday, autoFollow: autoFollow, indexOfHeat: indexOfHeat, lanesFor: lanesFor, heatEntries: heatEntries,
            nextStarts: nextStarts, entryStarts: entryStarts, relText: relText, clock: clock };
root.SPLive = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
