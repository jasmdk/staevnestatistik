/* SSUtil: små, app-uafhængige hjælpere (id'er, datoer, timeout, fejltekst, kopiér til udklipsholder). */
(function () {
'use strict';

/* t(): oversættelse via SSI18n (ordbog i lang-shared.js). Uden SSI18n (fx i node-tests uden i18n.js) bruges en lille dansk reserve. */
var FB = {
  'ss.err.unknown': 'Ukendt fejl', 'ss.err.net': 'Ingen forbindelse til serveren. Prøv igen, når du har net.',
  'ss.err.noconn': 'Ingen forbindelse', 'ss.err.http': 'Fejl ({status})', 'ss.sync.error': 'Sync-fejl: {msg}',
  'ss.err.badresponse': 'Ugyldigt svar fra serveren', 'ss.err.unexpected': 'Serveren svarede ikke som forventet.',
  'ss.err.pdfjs': 'pdf.js kunne ikke indlæses',
  'ss.time.never': 'Aldrig', 'ss.time.now': 'lige nu', 'ss.time.min_ago': '{n} min. siden',
  'ss.time.today_at': 'i dag kl. {time}', 'ss.time.yesterday_at': 'i går kl. {time}',
  'ss.time.days_ago.one': '{n} dage siden', 'ss.time.days_ago.other': '{n} dage siden',
  'ss.time.at': '{date} kl. {time}', 'ss.date.fmt': '{d}. {mon} {y}', 'ss.date.range_day': '{d}.–',
  'ss.mon': 'jan.|feb.|mar.|apr.|maj|jun.|jul.|aug.|sep.|okt.|nov.|dec.',
  'ss.wd': 'søn.|man.|tirs.|ons.|tors.|fre.|lør.', 'ss.wdl': 'søndag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag'
};
function fill(s, v) {
  return v ? s.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? String(v[k]) : m; }) : s;
}
function fbWord(k) { var m = /^(ss\.(?:mon|wdl|wd))\.(\d+)$/.exec(k); return m ? FB[m[1]].split('|')[+m[2]] : null; }
function t(k, v) {
  var i = window.SSI18n;
  if (i) return i.t(k, v);
  var w = fbWord(k);
  return w != null ? w : fill(Object.prototype.hasOwnProperty.call(FB, k) ? FB[k] : k, v);
}
function tn(k, n, v) {
  var i = window.SSI18n;
  if (i) return i.tn(k, n, v);
  return t(k + (n === 1 ? '.one' : '.other'), Object.assign({ n: n }, v || {}));
}
function lang() { return window.SSI18n ? window.SSI18n.getLang() : 'da'; }
function locale() { return window.SSI18n ? window.SSI18n.locale() : 'da-DK'; }
function words(prefix, n) { var a = []; for (var i = 0; i < n; i++) a.push(t(prefix + '.' + i)); return a; }
function monthNames() { return words('ss.mon', 12); }
function weekdayNames() { return words('ss.wd', 7); }       /* korte, søndag = 0 */
function weekdayNamesLong() { return words('ss.wdl', 7); }
function fmtWeekday(s, long) { var d = parseDt(s); return d ? t((long ? 'ss.wdl.' : 'ss.wd.') + d.getDay()) : ''; }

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
  if (!e) return t('ss.err.unknown');
  if (e.net) return t('ss.err.net');
  return e.message || t('ss.err.unknown');
}

/* ---------- datoer ---------- */
function p2(n) { return (n < 10 ? '0' : '') + n; }
function parseDt(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return new Date(s);
  var t = String(s);
  if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T');
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}
function dayMonYear(d, m, y) { return t('ss.date.fmt', { d: d, mon: t('ss.mon.' + m), y: y }); }
function fmtDate(s) { var d = parseDt(s); return d ? dayMonYear(d.getDate(), d.getMonth(), d.getFullYear()) : '–'; }
function fmtDateTime(s) { var d = parseDt(s); return d ? t('ss.time.at', { date: fmtDate(s), time: p2(d.getHours()) + ':' + p2(d.getMinutes()) }) : '–'; }
function fmtRel(s) {
  var d = parseDt(s); if (!d) return t('ss.time.never');
  var diff = Date.now() - d.getTime(), n = new Date();
  if (diff < 0) return fmtDate(s);
  if (diff < 60000) return t('ss.time.now');
  if (diff < 3600000) return t('ss.time.min_ago', { n: Math.floor(diff / 60000) });
  var hm = p2(d.getHours()) + ':' + p2(d.getMinutes());
  if (d.toDateString() === n.toDateString()) return t('ss.time.today_at', { time: hm });
  var y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return t('ss.time.yesterday_at', { time: hm });
  if (diff < 7 * 86400000) return tn('ss.time.days_ago', Math.floor(diff / 86400000));
  return fmtDate(s);
}
function isoParts(s) { return /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); }
function fmtIso(s) {
  var m = isoParts(s);
  return m ? dayMonYear(parseInt(m[3], 10), parseInt(m[2], 10) - 1, m[1]) : '';
}
function fmtRange(a, b) {
  if (!a) return '';
  var x = isoParts(a), y = isoParts(b);
  if (!b || b === a || !y) return fmtIso(a);
  if (x[1] === y[1] && x[2] === y[2]) return t('ss.date.range_day', { d: parseInt(x[3], 10) }) + fmtIso(b);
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
  t: t, tn: tn, lang: lang, locale: locale, monthNames: monthNames, weekdayNames: weekdayNames, weekdayNamesLong: weekdayNamesLong, fmtWeekday: fmtWeekday,
  p2: p2, parseDt: parseDt, fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtRel: fmtRel,
  isoParts: isoParts, fmtIso: fmtIso, fmtRange: fmtRange, copyText: copyText
};
/* SSUtil.MON: altid månedsnavnene på det aktuelle sprog */
Object.defineProperty(window.SSUtil, 'MON', { enumerable: true, get: monthNames });
})();
