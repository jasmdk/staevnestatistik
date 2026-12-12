/* Offentlig statistikside (stats.html): henter api/public/{token} og viser den med SS.statsBody fra shared.js */
(function () {
'use strict';
var esc = SS.esc, t = SSI18n.t;
var token = new URLSearchParams(window.location.search).get('t') || '';
var data = null, scope = 'all', fetchedAt = null, errKey = '', errArg = null, notFound = false, busy = false;
function $(s) { return document.querySelector(s); }
function p2(n) { return (n < 10 ? '0' : '') + n; }
function timeOf(v) {
  var d = null;
  if (typeof v === 'number') d = new Date(v < 1e12 ? v * 1000 : v);
  else if (v) { var t = String(v); if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T'); d = new Date(t); }
  if (!d || isNaN(d.getTime())) d = new Date();
  return d;
}
/* i18n-dyn: pub.err.fetch pub.err.offline */
function errText() { return t(errKey, errArg || undefined); }
function render() {
  var v = $('#view');
  if (notFound) {
    $('#meetName').textContent = t('pub.title'); $('#meetSub').textContent = ''; $('#updated').textContent = '';
    v.innerHTML = '<div class="card empty"><p>' + esc(t('pub.invalid')) + '</p></div>';
    return;
  }
  if (!data) {
    $('#updated').textContent = '';
    v.innerHTML = errKey ? '<div class="err">' + esc(errText()) + '</div>' : '<p class="muted">' + esc(t('pub.loading')) + '</p>';
    return;
  }
  var meet = data.meet || {}, sessions = data.sessions || [];
  $('#meetName').textContent = meet.name || t('pub.title');
  document.title = (meet.name ? meet.name + ' – ' : '') + t('pub.title');
  $('#meetSub').textContent = [meet.venue, meet.poolLength ? meet.poolLength + ' m' : ''].filter(Boolean).join(' · ');
  var d = timeOf(data.generatedAt || fetchedAt);
  $('#updated').textContent = t('pub.updated', { time: p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) }) + (errKey ? t('pub.update_failed') : '');
  if (scope !== 'all' && !sessions.some(function (s) { return s.id === scope; })) scope = 'all';
  var st = scope === 'all' ? data.total : sessions.filter(function (s) { return s.id === scope; })[0].stats;
  var h = '<div class="field"><label for="selScope">' + esc(t('pub.view')) + '</label><select id="selScope"><option value="all"' + (scope === 'all' ? ' selected' : '') + '>' + esc(t('pub.all')) + '</option>' +
    sessions.map(function (s) { return '<option value="' + esc(s.id) + '"' + (scope === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>';
  h += SS.statsBody({ st: st, per: sessions.map(function (s) { return s.stats; }), cats: sessions.map(function (s) { return s.name; }),
                      el: !!meet.electronicTiming, width: v.clientWidth,
                      scopeLabel: scope === 'all' ? '' : sessions.filter(function (s) { return s.id === scope; })[0].name });
  v.innerHTML = h;
  var sel = $('#selScope');
  sel.addEventListener('change', function () { scope = sel.value; render(); });
}
async function load() {
  if (busy || !token) return;
  busy = true;
  try {
    var res = await fetch('api/public/' + encodeURIComponent(token), { credentials: 'omit', cache: 'no-store', headers: { 'Accept': 'application/json' } });
    if (res.status === 404) { notFound = true; data = null; }
    else if (!res.ok) throw new Error('http ' + res.status);
    else {
      var j = await res.json();
      if (!j || !j.total) throw new Error('bad response');
      data = j; notFound = false; errKey = ''; errArg = null; fetchedAt = Date.now();
    }
  } catch (e) {
    errKey = navigator.onLine ? 'pub.err.fetch' : 'pub.err.offline'; errArg = null;
  }
  busy = false;
  render();
}
if (!token) { notFound = true; render(); }
else { render(); load(); setInterval(function () { if (!document.hidden) load(); }, 60000); }
document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
window.addEventListener('online', load);
/* Sprogskifter: to knapper (DA | EN); gen-tegner med allerede hentede data */
function syncChrome() {
  document.title = t('pub.title');
  var gh = $('#ghLink'); if (gh) { gh.setAttribute('aria-label', t('pub.gh')); gh.title = t('pub.gh'); }
  var fb = $('#fbLabel'); if (fb) fb.textContent = t('pub.feedback');
  var lw = $('#langSw'); if (lw) lw.setAttribute('aria-label', t('ss.lang.switch'));
  ['da', 'en'].forEach(function (l) {
    var b = $('#lang-' + l); if (!b) return;
    b.setAttribute('aria-pressed', SSI18n.getLang() === l ? 'true' : 'false');
    b.title = l === 'da' ? t('ss.lang.da') : t('ss.lang.en');
  });
}
['da', 'en'].forEach(function (l) {
  var b = $('#lang-' + l); if (b) b.addEventListener('click', function () { SSI18n.setLang(l); });
});
SSI18n.onChange(function () { syncChrome(); render(); });
syncChrome();
var rsz = null;
window.addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(render, 200); });
})();
