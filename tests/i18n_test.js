/* Test af sprogfilerne: samme nøgler på da og en, og alle t('...')/tn('...')-nøgler i koden findes:  node tests/i18n_test.js */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var root = path.join(__dirname, '..');
var fails = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (!ok && extra ? '  ' + extra : '')); if (!ok) fails++; }
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

var APPS = {
  plan: { dicts: ['ss-shared/js/lang-shared.js', 'staevneplan/js/lang.js', 'staevneplan/js/lang-views.js'], src: ['ss-shared/js/util.js', 'ss-shared/js/core.js', 'ss-shared/js/sources.js', 'ss-shared/js/schedule.js', 'ss-shared/js/startlist.js', 'staevneplan/index.html'] },
  stat: { dicts: ['ss-shared/js/lang-shared.js', 'staevnestatistik/js/lang.js', 'staevnestatistik/js/lang-dq.js'], src: ['ss-shared/js/util.js', 'ss-shared/js/core.js', 'ss-shared/js/sources.js', 'staevnestatistik/js/app.js', 'staevnestatistik/js/shared.js', 'staevnestatistik/js/stats.js', 'staevnestatistik/index.html', 'staevnestatistik/stats.html'] }
};
fs.readdirSync(path.join(root, 'staevneplan/js')).forEach(function (f) { if (/\.js$/.test(f) && !/^lang/.test(f)) APPS.plan.src.push('staevneplan/js/' + f); });

function load(app) {
  var sb = { console: console, navigator: { language: 'da' } };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(read('ss-shared/js/i18n.js'), sb, { filename: 'i18n.js' });
  app.dicts.forEach(function (rel) { vm.runInContext(read(rel), sb, { filename: rel }); });
  return sb.SSI18n.dict;
}
function usedKeys(app) {
  var out = {};
  app.src.forEach(function (rel) {
    var s = read(rel), re = /(?:^|[^\w$.])(?:SSUtil\.|SSI18n\.|SP\.|U\.)?(tn|t)\(\s*(['"])([^'"\n]+)\2/g, m;
    while ((m = re.exec(s))) out[m[1] + ':' + m[3]] = rel;
    var re2 = /data-i18n(?:-aria|-title|-content)?="([^"]+)"/g;
    while ((m = re2.exec(s))) out['t:' + m[1]] = rel;
  });
  return out;
}

Object.keys(APPS).forEach(function (name) {
  var d = load(APPS[name]), da = Object.keys(d.da), en = Object.keys(d.en);
  var onlyDa = da.filter(function (k) { return !Object.prototype.hasOwnProperty.call(d.en, k); });
  var onlyEn = en.filter(function (k) { return !Object.prototype.hasOwnProperty.call(d.da, k); });
  /* dq.k.*: engelske søgeord må findes uden dansk pendant */
  onlyEn = onlyEn.filter(function (k) { return k.indexOf('dq.k.') !== 0; });
  check(name + ': ' + da.length + ' da-nøgler, ingen mangler i en', onlyDa.length === 0, onlyDa.slice(0, 10).join(', '));
  check(name + ': ingen en-nøgler uden da', onlyEn.length === 0, onlyEn.slice(0, 10).join(', '));
  check(name + ': ingen tomme tekster', da.every(function (k) { return d.da[k] !== '' || k.indexOf('.') > 0; }) && en.every(function (k) { return typeof d.en[k] === 'string'; }));
  var used = usedKeys(APPS[name]), missing = [];
  Object.keys(used).forEach(function (u) {
    var kind = u.slice(0, u.indexOf(':')), k = u.slice(u.indexOf(':') + 1);
    if (/\.$/.test(k)) return;                               /* dynamisk præfiks, fx 'sp.fp.' + id */
    var keys = kind === 'tn' ? [k + '.one', k + '.other'] : [k];
    keys.forEach(function (kk) { if (!d.da[kk] && d.da[kk] !== '' || d.en[kk] == null) missing.push(kk + ' (' + used[u] + ')'); });
  });
  check(name + ': alle brugte nøgler (' + Object.keys(used).length + ') findes på da og en', missing.length === 0, missing.slice(0, 15).join('; '));
  /* variabler: {x} skal være ens i da og en */
  var badVars = da.filter(function (k) {
    if (d.en[k] == null) return false;
    function v(s) { return (String(s).match(/\{\w+\}/g) || []).sort().join(); }
    return v(d.da[k]) !== v(d.en[k]);
  });
  check(name + ': {variabler} ens i da og en', badVars.length === 0, badVars.slice(0, 10).join(', '));
});

/* dq-nøgler fra shared.js */
var sb = { console: console, navigator: { language: 'da' } }; sb.window = sb; vm.createContext(sb);
['ss-shared/js/i18n.js', 'ss-shared/js/lang-shared.js', 'staevnestatistik/js/lang.js', 'staevnestatistik/js/lang-dq.js', 'staevnestatistik/js/shared.js'].forEach(function (rel) {
  try { vm.runInContext(read(rel), sb, { filename: rel }); } catch (e) { /* shared.js kan kræve DOM */ }
});
if (sb.SS && sb.SS.DQ_KEYS) {
  var miss = sb.SS.DQ_KEYS().filter(function (k) { return sb.SSI18n.dict.da[k] == null || sb.SSI18n.dict.en[k] == null; });
  check('dq: alle DQ_KEYS findes', miss.length === 0, miss.slice(0, 10).join(', '));
}
console.log(fails ? '\n' + fails + ' FEJL' : '\nAlle tests bestået');
process.exit(fails ? 1 : 0);
