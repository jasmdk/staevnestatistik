/* SSI18n: sprogvalg (dansk/engelsk), ordbøger og t(). Ingen DOM-afhængighed ud over <html lang>.
   Ordbøger registreres af separate filer: SSI18n.register({ da: { 'nøgle': 'tekst {navn}' }, en: { ... } }).
   t('nøgle', { navn: 'x' })  -> tekst med {navn} erstattet. Mangler nøglen på det valgte sprog, bruges dansk, derefter selve nøglen.
   tn('nøgle', n, vars)       -> flertal: slår 'nøgle.one' (n === 1) eller 'nøgle.other' op; {n} er med i vars automatisk.
   Sprogvalg: setLang('da'|'en'[, save]) gemmer i localStorage (ss.lang) og kalder onChange-lyttere.
   detect(): gemt valg, ellers navigator.language (da* -> da, ellers en). Dansk er standard hvis intet kan afgøres. */
(function () {
'use strict';
var KEY = 'ss.lang';
var dict = { da: {}, en: {} };
var lang = 'da';
var listeners = [];
var LOCALES = { da: 'da-DK', en: 'en-GB' };

function norm(l) { l = String(l || '').toLowerCase().slice(0, 2); return l === 'da' || l === 'en' ? l : null; }
function store() { try { return window.localStorage || null; } catch (e) { return null; } }

function register(d) {
  ['da', 'en'].forEach(function (l) {
    var src = d && d[l]; if (!src) return;
    Object.keys(src).forEach(function (k) { dict[l][k] = src[k]; });
  });
}
function fill(s, vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : m; });
}
function lookup(key) {
  if (Object.prototype.hasOwnProperty.call(dict[lang], key)) return dict[lang][key];
  if (Object.prototype.hasOwnProperty.call(dict.da, key)) return dict.da[key];
  return null;
}
function t(key, vars) { var s = lookup(key); return fill(s == null ? key : s, vars); }
function tn(key, n, vars) {
  var v = Object.assign({ n: n }, vars || {});
  return t(key + (n === 1 ? '.one' : '.other'), v);
}
function getLang() { return lang; }
function locale() { return LOCALES[lang]; }
function stored() { var s = store(); try { return s ? norm(s.getItem(KEY)) : null; } catch (e) { return null; } }
function detect() {
  var s = stored(); if (s) return s;
  var nl = (typeof navigator !== 'undefined' && (navigator.language || (navigator.languages && navigator.languages[0]))) || '';
  if (!nl) return 'da';
  return String(nl).toLowerCase().indexOf('da') === 0 ? 'da' : 'en';
}
function applyDoc() { try { if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang; } catch (e) { /* ignore */ } }
/* setLang(l, opts): opts.persist === false gemmer ikke i localStorage (fx når sproget kommer fra brugerprofilen og ikke skal overstyre valget før login) */
function setLang(l, opts) {
  l = norm(l); if (!l) return false;
  var changed = l !== lang;
  lang = l; applyDoc();
  var s = store();
  if (s && !(opts && opts.persist === false)) { try { s.setItem(KEY, l); } catch (e) { /* ignore */ } }
  if (changed) listeners.slice().forEach(function (fn) { try { fn(l); } catch (e) { /* ignore */ } });
  return changed;
}
function onChange(fn) { listeners.push(fn); }
function init() { lang = detect(); applyDoc(); return lang; }
function words(prefix, n) { var a = []; for (var i = 0; i < n; i++) a.push(t(prefix + '.' + i)); return a; }
/* dato-hjælpere med sprogets locale */
function dateLocale(d, opts) { try { return d.toLocaleDateString(locale(), opts); } catch (e) { return d.toDateString(); } }

window.SSI18n = {
  register: register, t: t, tn: tn, getLang: getLang, setLang: setLang, detect: detect, init: init, onChange: onChange,
  locale: locale, words: words, dateLocale: dateLocale, dict: dict, LANGS: ['da', 'en']
};
init();
})();
