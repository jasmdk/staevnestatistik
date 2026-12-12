/* Stævneplan – arkivering af stævner pr. bruger (ren logik uden DOM, testes i tests/archive_test.js).
   Brugerens eget arkiv-valg gemmes i prefs-dokumentet for stævnet som feltet 'archived' (true/false) og påvirker ikke andre brugere.
   Et stævne som serveren har markeret som arkiveret (meet.archived fra Stævnestatistik) regnes også som arkiveret; det kan brugeren
   ikke tage ud af arkivet herfra.
   Gruppering til stævnelisten:
     current = ikke arkiveret og slutter i dag eller senere (eller uden datoer) – sorteret efter startdato, så igangværende/næste kommer først
     past    = ikke arkiveret og slutter før i dag – nyeste først
     archive = arkiveret (uanset dato) – nyeste først
   Arkiverede stævner vælges aldrig automatisk som aktuelt stævne (pick). */
(function (root) {
'use strict';

/* tekster slås op ved brug (sprogvalg kan skifte): ordbog i js/lang.js. Uden SSI18n (node-test) bruges dansk reserve. */
var FB = { 'sp.archive.current': 'Aktuelle og kommende', 'sp.archive.past': 'Tidligere', 'sp.archive.archive': 'Arkiv', 'sp.archive.archiveBtn': 'Arkivér',
  'sp.archive.unarchiveBtn': 'Tag ud af arkiv', 'sp.archive.archivedPill': 'Arkiveret', 'sp.archive.serverNote': 'Arkiveret i Stævnestatistik – kan ikke tages ud af arkivet her.' };
function t(k) { var i = root.SSI18n; return i ? i.t(k) : (Object.prototype.hasOwnProperty.call(FB, k) ? FB[k] : k); }
var T = {};
Object.defineProperty(T, 'current', { enumerable: true, get: function () { return t('sp.archive.current'); } });
Object.defineProperty(T, 'past', { enumerable: true, get: function () { return t('sp.archive.past'); } });
Object.defineProperty(T, 'archive', { enumerable: true, get: function () { return t('sp.archive.archive'); } });
Object.defineProperty(T, 'archiveBtn', { enumerable: true, get: function () { return t('sp.archive.archiveBtn'); } });
Object.defineProperty(T, 'unarchiveBtn', { enumerable: true, get: function () { return t('sp.archive.unarchiveBtn'); } });
Object.defineProperty(T, 'archivedPill', { enumerable: true, get: function () { return t('sp.archive.archivedPill'); } });
Object.defineProperty(T, 'serverNote', { enumerable: true, get: function () { return t('sp.archive.serverNote'); } });

function isoDay(s) { s = String(s == null ? '' : s); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
function startOf(m) { return isoDay(m && m.startDate) || isoDay(m && m.endDate); }
function endOf(m) { return isoDay(m && m.endDate) || isoDay(m && m.startDate); }

/* serverens flag eller brugerens eget flag (true) */
function isArchived(meet, userFlag) { return !!(meet && meet.archived) || userFlag === true; }
function serverArchived(meet) { return !!(meet && meet.archived); }

function cmpCurrent(a, b) {
  var sa = startOf(a), sb = startOf(b);
  if (sa && !sb) return -1;
  if (!sa && sb) return 1;
  if (sa !== sb) return sa < sb ? -1 : 1;
  return (b.createdAt || 0) - (a.createdAt || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'da');
}
function cmpNewest(a, b) {
  var ea = endOf(a), eb = endOf(b);
  if (ea !== eb) return ea < eb ? 1 : -1;
  return (b.createdAt || 0) - (a.createdAt || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'da');
}
/* meets: array af stævner (ikke slettede); todayIso: 'YYYY-MM-DD'; userFlag(meet) -> true/false/undefined */
function groupMeets(meets, todayIso, userFlag) {
  var g = { current: [], past: [], archive: [] }, today = isoDay(todayIso);
  (meets || []).forEach(function (m) {
    if (isArchived(m, userFlag ? userFlag(m) : undefined)) g.archive.push(m);
    else if (today && endOf(m) && endOf(m) < today) g.past.push(m);
    else g.current.push(m);
  });
  g.current.sort(cmpCurrent); g.past.sort(cmpNewest); g.archive.sort(cmpNewest);
  return g;
}
/* det stævne der vælges automatisk: første aktuelle/kommende, ellers det seneste tidligere; aldrig et arkiveret */
function pick(meets, todayIso, userFlag) {
  var g = groupMeets(meets, todayIso, userFlag);
  return g.current[0] || g.past[0] || null;
}

var api = { T: T, isArchived: isArchived, serverArchived: serverArchived, groupMeets: groupMeets, pick: pick, startOf: startOf, endOf: endOf };
root.SPArchive = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
