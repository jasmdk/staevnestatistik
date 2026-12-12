/* Test af staevneplan/js/archive.js (arkivering af stævner pr. bruger, gruppering og automatisk valg):  node tests/archive_test.js  (opdigtede stævner) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
var sb = { console: console };
sb.window = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'staevneplan/js/archive.js'), 'utf8'), sb, { filename: 'archive.js' });
var A = sb.SPArchive;
function names(l) { return l.map(function (m) { return m.id; }).join(); }

var TODAY = '2026-12-12';
var M = {
  old: { id: 'old', name: 'Gammelt Stævne', startDate: '2026-03-07', endDate: '2026-03-08', createdAt: 1 },
  older: { id: 'older', name: 'Ældre Stævne', startDate: '2025-11-01', endDate: '2025-11-02', createdAt: 2 },
  now: { id: 'now', name: 'Igangværende', startDate: '2026-12-11', endDate: '2026-12-13', createdAt: 3 },
  endsToday: { id: 'endsToday', name: 'Slutter i dag', startDate: '2026-12-12', endDate: '2026-12-12', createdAt: 4 },
  soon: { id: 'soon', name: 'Snart', startDate: '2027-01-10', endDate: '2027-01-11', createdAt: 5 },
  later: { id: 'later', name: 'Senere', startDate: '2027-03-01', endDate: '2027-03-02', createdAt: 6 },
  nodate: { id: 'nodate', name: 'Uden dato', createdAt: 7 },
  srv: { id: 'srv', name: 'Serverarkiveret', startDate: '2027-02-01', endDate: '2027-02-02', createdAt: 8, archived: true }
};
var all = Object.keys(M).map(function (k) { return M[k]; });
var flags = {};
function flag(m) { return flags[m.id]; }

check('isArchived: server eller brugerflag', A.isArchived({ archived: true }, undefined) && A.isArchived({}, true) && !A.isArchived({}, false) && !A.isArchived({}, undefined) && A.isArchived({ archived: true }, false));
check('serverArchived', A.serverArchived({ archived: true }) && !A.serverArchived({}) && !A.serverArchived(null));

var g = A.groupMeets(all, TODAY, flag);
check('current: igangværende/slutter i dag/kommende efter startdato, uden dato til sidst', names(g.current) === 'now,endsToday,soon,later,nodate');
check('past: kun stævner der sluttede før i dag, nyeste først', names(g.past) === 'old,older');
check('archive: serverarkiverede', names(g.archive) === 'srv');

flags.old = true; flags.soon = true;
g = A.groupMeets(all, TODAY, flag);
check('brugerens arkiv-flag flytter stævnet til Arkiv (også kommende)', g.archive.length === 3 && g.archive.some(function (m) { return m.id === 'old'; }) && g.archive.some(function (m) { return m.id === 'soon'; }));
check('arkiv sorteret nyeste først (efter slutdato)', names(g.archive) === 'srv,soon,old' && names(g.past) === 'older' && names(g.current) === 'now,endsToday,later,nodate');
flags.old = false; flags.srv = false;
g = A.groupMeets(all, TODAY, flag);
check('flag false tager et stævne ud af brugerens arkiv, men serverens flag gælder stadig', names(g.past) === 'old,older' && names(g.archive) === 'srv,soon');
check('arkivering er pr. bruger: en anden brugers flag påvirker ikke', names(A.groupMeets(all, TODAY, function () { return undefined; }).archive) === 'srv');
check('gruppering rører ikke input', all.length === 8 && all[0].id === 'old');

/* automatisk valg */
flags = {};
check('pick: første aktuelle/kommende (igangværende først)', A.pick(all, TODAY, flag).id === 'now');
flags.now = true; flags.endsToday = true;
check('pick: arkiveret vælges aldrig – næste kommende', A.pick(all, TODAY, flag).id === 'soon');
flags.soon = true; flags.later = true; flags.nodate = true;
check('pick: ingen kommende -> seneste tidligere', A.pick(all, TODAY, flag).id === 'old');
flags.old = true; flags.older = true;
check('pick: alt arkiveret -> null', A.pick(all, TODAY, flag) === null);
check('pick: ingen stævner -> null', A.pick([], TODAY, flag) === null);

/* datoer */
var one = { id: 'x', name: 'x', startDate: '2026-12-05' };
check('kun startdato bruges som slutdato', A.groupMeets([one], TODAY).past.length === 1 && A.groupMeets([one], '2026-12-05').current.length === 1);
check('ukendt i dag: alt der ikke er arkiveret er aktuelt', A.groupMeets([one, M.old], '').current.length === 2);
check('tekster findes', A.T.archiveBtn === 'Arkivér' && A.T.unarchiveBtn === 'Tag ud af arkiv' && /^Arkiv/.test(A.T.archive) && A.T.current === 'Aktuelle og kommende' && A.T.past === 'Tidligere');

console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestod');
process.exit(fails ? 1 : 0);
