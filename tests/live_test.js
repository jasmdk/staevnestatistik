/* Test af staevneplan/js/live-logic.js:  node tests/live_test.js  (opdigtede data) */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var sb = {};
sb.window = sb;
vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevneplan/js/lang-views.js', 'ss-shared/js/schedule.js', 'staevneplan/js/live-logic.js'].forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), sb, { filename: rel });
});
var SS = sb.SSSchedule, L = sb.SPLive;
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

var e1 = { id: 'e1', number: 1, heats: 2, heatTimes: { '1': '10:00', '2': '10:05' }, entries: [
  { heat: 1, lane: 1, name: 'Anna Test', club: 'K1' }, { heat: 1, lane: 3, name: 'Bo Test', club: 'K2' }, { heat: 2, lane: 2, name: 'Cy Test', club: 'K1' }] };
var e2 = { id: 'e2', number: 2, heats: 1, relay: true, heatTimes: { '1': '10:20' }, entries: [{ heat: 1, lane: 4, name: 'Hold A', club: 'K1' }] };
var sess = { id: 's', dateIso: '2026-12-06', events: [e1, e2] };
var tl = SS.heatTimeline(sess);
var af = function (now, off, today) { return L.autoFollow(tl, now, off, today, SS); };

check('autoFollow: før start -> heat 0 (before)', af(590, 0, true).mode === 'before' && af(590, 0, true).idx === 0);
check('autoFollow: midt i -> aktuelt heat', af(603, 0, true).idx === 0 && af(605, 0, true).idx === 1 && af(610, 0, true).idx === 1);
check('autoFollow: forskydning +10 forsinker', af(605, 10, true).mode === 'before' && af(615, 10, true).idx === 1);
check('autoFollow: forskydning -5 fremrykker', af(600, -5, true).idx === 1);
check('autoFollow: efter sidste + 3 min -> after', af(623.5, 0, true).mode === 'after' && af(623.5, 0, true).idx === 2);
check('autoFollow: inden for 3 min af sidste -> during', af(622, 0, true).mode === 'during' && af(622, 0, true).idx === 2);
check('autoFollow: ikke i dag -> første heat', af(615, 0, false).mode === 'notToday' && af(615, 0, false).idx === 0);
check('autoFollow: tomt afsnit', L.autoFollow([], 600, 0, true, SS).mode === 'empty');
var tlNo = SS.heatTimeline({ events: [{ id: 'x', heats: 2 }] });
check('autoFollow: ingen tider', L.autoFollow(tlNo, 600, 0, true, SS).mode === 'notimes');

check('isToday: dato matcher / mangler / falsk uden dato', L.isToday(sess, '2026-12-06') && !L.isToday(sess, '2026-12-07') && L.isToday({}, '2026-12-07') && L.isToday(sess, ''));
check('indexOfHeat', L.indexOfHeat(tl, 'e1', 2) === 1 && L.indexOfHeat(tl, 'e2', 1) === 2 && L.indexOfHeat(tl, 'zz', 1) === -1);

var lanes = L.lanesFor(tl[0], { laneNumbers: [] }, { laneNumbers: [1, 2, 3, 4, 5, 6] });
check('lanesFor: stævnets baner', lanes.join() === '1,2,3,4,5,6');
check('lanesFor: fallback til deltagere', L.lanesFor(tl[0], sess, null).join() === '1,3');
check('lanesFor: ekstra bane tages med', L.lanesFor(tl[0], { laneNumbers: [1, 2] }, null).join() === '1,2,3');

var focus = function (e) { return e.club === 'K1'; };
var rows = L.nextStarts(tl, focus, 603, 0, true);
check('nextStarts: 3 rækker i tidsorden', rows.length === 3 && rows[0].entry.name === 'Anna Test' && rows[1].entry.name === 'Cy Test' && rows[2].entry.name === 'Hold A');
check('nextStarts: diff og over', rows[0].diff === -3 && !rows[0].over && rows[1].diff === 2 && rows[2].diff === 17);
check('nextStarts: overstået efter 3 min', L.nextStarts(tl, focus, 604, 0, true)[0].over === true);
var r10 = L.nextStarts(tl, focus, 603, 10, true);
check('nextStarts: forskydning flytter tider', r10[0].expected === 610 && r10[0].diff === 7 && !r10[0].over);
var rn = L.nextStarts(tl, focus, 700, 0, false);
check('nextStarts: ikke i dag -> ingen diff/over', rn.every(function (r) { return r.diff === null && r.over === false; }) && rn[0].expected === 600);
check('nextStarts: ingen fokus -> tom', L.nextStarts(tl, function () { return false; }, 600, 0, true).length === 0);
check('nextStarts: hold og bane', rows[2].lane === 4 && rows[2].ev === e2);

check('relText', L.relText(12) === 'om 12 min' && L.relText(0.2) === 'nu' && L.relText(-4) === 'for 4 min siden' && L.relText(75) === 'om 1 t 15 min' && L.relText(null) === '');

var d = new Date(2026, 11, 10, 8, 30, 0), pad = SS.parseHM;
var c1 = L.clock('', d, d.getTime(), pad);
check('clock: rigtig tid', c1.min === 510 && c1.dateIso === '2026-12-10' && !c1.fake);
var c2 = L.clock('?now=10:40&date=2026-12-06', d, d.getTime(), pad);
check('clock: falsk tid og dato', c2.min === 640 && c2.dateIso === '2026-12-06' && c2.fake);
var c3 = L.clock('?now=10:40', new Date(d.getTime() + 120000), d.getTime(), pad);
check('clock: falsk tid løber videre; uden dato ingen datokontrol', c3.min === 642 && c3.dateIso === '' && L.isToday(sess, c3.dateIso));
check('clock: ugyldig now ignoreres', !L.clock('?now=xx', d, d.getTime(), pad).fake);

console.log(fails ? fails + ' FEJL' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
