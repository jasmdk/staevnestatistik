/* SSUtil: små, app-uafhængige hjælpere (id'er, datoer, timeout, fejltekst, kopiér til udklipsholder). */
(function () {
'use strict';

function now() { return Date.now(); }
function uid() { return 'x' + now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

function withTimeout(p, ms) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { rej({ code: 'unavailable', message: 'timeout' }); }, ms);
    p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
  });
}
function errMsg(e) {
  if (!e) return 'Ukendt fejl';
  if (e.net) return 'Ingen forbindelse til serveren. Prøv igen, når du har net.';
  return e.message || 'Ukendt fejl';
}

/* ---------- datoer ---------- */
var MON = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
function p2(n) { return (n < 10 ? '0' : '') + n; }
function parseDt(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return new Date(s);
  var t = String(s);
  if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T');
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}
function fmtDate(s) { var d = parseDt(s); return d ? d.getDate() + '. ' + MON[d.getMonth()] + ' ' + d.getFullYear() : '–'; }
function fmtDateTime(s) { var d = parseDt(s); return d ? fmtDate(s) + ' kl. ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) : '–'; }
function fmtRel(s) {
  var d = parseDt(s); if (!d) return 'Aldrig';
  var diff = Date.now() - d.getTime(), n = new Date();
  if (diff < 0) return fmtDate(s);
  if (diff < 60000) return 'lige nu';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min. siden';
  var hm = p2(d.getHours()) + ':' + p2(d.getMinutes());
  if (d.toDateString() === n.toDateString()) return 'i dag kl. ' + hm;
  var y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'i går kl. ' + hm;
  if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + ' dage siden';
  return fmtDate(s);
}
function isoParts(s) { return /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); }
function fmtIso(s) {
  var m = isoParts(s);
  return m ? parseInt(m[3], 10) + '. ' + MON[parseInt(m[2], 10) - 1] + ' ' + m[1] : '';
}
function fmtRange(a, b) {
  if (!a) return '';
  var x = isoParts(a), y = isoParts(b);
  if (!b || b === a || !y) return fmtIso(a);
  if (x[1] === y[1] && x[2] === y[2]) return parseInt(x[3], 10) + '.–' + fmtIso(b);
  return fmtIso(a) + ' – ' + fmtIso(b);
}

/* Kopiér tekst. o.input: element (eller funktion der returnerer et) der markeres hvis udklipsholderen ikke kan bruges;
   o.done(ok): kaldes med resultatet (ok=false: teksten er kun markeret, brugeren skal kopiere selv). */
function copyText(t, o) {
  o = o || {};
  function done(ok) { if (o.done) o.done(ok); }
  function fallback() {
    var inp = typeof o.input === 'function' ? o.input() : o.input, ok = false;
    if (inp) { inp.focus(); inp.select(); try { inp.setSelectionRange(0, 99999); } catch (e) { /* ignore */ } }
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    done(ok);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, fallback);
  else fallback();
}

window.SSUtil = {
  now: now, uid: uid, clone: clone, withTimeout: withTimeout, errMsg: errMsg,
  MON: MON, p2: p2, parseDt: parseDt, fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtRel: fmtRel,
  isoParts: isoParts, fmtIso: fmtIso, fmtRange: fmtRange, copyText: copyText
};
})();
