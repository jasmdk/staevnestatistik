/* Test af ss-shared/js/schedule.js:  node tests/schedule_test.js */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var sb = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'ss-shared', 'js', 'schedule.js'), 'utf8'), sb, { filename: 'schedule.js' });
var S = sb.window.SSSchedule;
var fails = 0;
function check(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }

function sess(evs) { return { id: 's1', events: evs }; }
var A = { id: 'a', heats: 3, heatTimes: { '1': '10:00', '3': '10:08' } };
var B = { id: 'b', heats: 2, heatTimes: { '2': '10:14' } };
var C = { id: 'c', heats: 1, heatTimes: {} };
var tl = S.heatTimeline(sess([A, B, C]));
check('tidslinje: 6 heats i rækkefølge', tl.length === 6 && tl[0].ev === A && tl[3].ev === B && tl[3].heat === 1 && tl[5].ev === C && tl[4].evIndex === 1);
check('planned: kun kendte', tl[0].planned === 600 && tl[1].planned === null && tl[2].planned === 608 && tl[4].planned === 614);
check('interpolation mellem ankre', tl[1].expected === 604);
check('interpolation over løbsgrænse', tl[3].expected === 611);
var gap = (608 - 600) / 2;   /* 4, 6/2=3 -> median af [4,3] = 3.5 */
check('ekstrapolation efter sidste: median-afstand', tl[5].expected === 614 + 3.5);
var tl2 = S.heatTimeline(sess([{ id: 'x', heats: 2, heatTimes: {} }, { id: 'y', heats: 2, heatTimes: { '1': '11:00', '2': '11:05' } }]));
check('ekstrapolation før første', tl2[1].expected === 11 * 60 - 5 && tl2[0].expected === 11 * 60 - 10);
var tl3 = S.heatTimeline(sess([{ id: 'x', heats: 3, heatTimes: { '2': '09:30' } }]));
check('ét anker: 3 min pr. heat', tl3[0].expected === 567 && tl3[2].expected === 573);
var tl4 = S.heatTimeline(sess([{ id: 'x', heats: 2, heatTimes: {} }]));
check('ingen tider: expected null', tl4[0].expected === null && S.currentIndex(tl4, 700, 0) === -1);
check('heats uden tal tæller som 1', S.heatTimeline(sess([{ id: 'z' }])).length === 1);
check('expectedTime med forskydning', S.expectedTime(sess([A, B, C]), 'a', 2, 0) === 604 && S.expectedTime(sess([A, B, C]), 'a', 2, 5) === 609);
check('expectedTime: ukendt løb -> null', S.expectedTime(sess([A]), 'q', 1, 0) === null);
check('currentIndex: før start', S.currentIndex(tl, 599, 0) === -1);
check('currentIndex: præcis ved start', S.currentIndex(tl, 600, 0) === 0);
check('currentIndex: midt i', S.currentIndex(tl, 609, 0) === 2);
check('currentIndex: med forsinkelse', S.currentIndex(tl, 609, 3) === 1);
check('currentIndex: efter alt', S.currentIndex(tl, 900, 0) === 5);
check('fmtHM', S.fmtHM(605) === '10:05' && S.fmtHM(0) === '00:00' && S.fmtHM(604.5) === '10:05' && S.fmtHM(null) === '');
console.log(fails ? fails + ' fejl' : 'Alle tests bestået');
process.exit(fails ? 1 : 0);
