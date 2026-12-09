/* Offentlig statistikside (stats.html): henter api/public/{token} og viser den med SS.statsBody fra shared.js */
(function () {
'use strict';
var esc = SS.esc;
var token = new URLSearchParams(window.location.search).get('t') || '';
var data = null, scope = 'all', fetchedAt = null, errMsg = '', notFound = false, busy = false;
function $(s) { return document.querySelector(s); }
function p2(n) { return (n < 10 ? '0' : '') + n; }
function timeOf(v) {
  var d = null;
  if (typeof v === 'number') d = new Date(v < 1e12 ? v * 1000 : v);
  else if (v) { var t = String(v); if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T'); d = new Date(t); }
  if (!d || isNaN(d.getTime())) d = new Date();
  return d;
}
function render() {
  var v = $('#view');
  if (notFound) {
    $('#meetName').textContent = 'Stævnestatistik'; $('#meetSub').textContent = ''; $('#updated').textContent = '';
    v.innerHTML = '<div class="card empty"><p>Linket er ikke gyldigt eller deling er slået fra.</p></div>';
    return;
  }
  if (!data) {
    $('#updated').textContent = '';
    v.innerHTML = errMsg ? '<div class="err">' + esc(errMsg) + '</div>' : '<p class="muted">Henter statistik…</p>';
    return;
  }
  var meet = data.meet || {}, sessions = data.sessions || [];
  $('#meetName').textContent = meet.name || 'Stævnestatistik';
  document.title = (meet.name ? meet.name + ' – ' : '') + 'Stævnestatistik';
  $('#meetSub').textContent = [meet.venue, meet.poolLength ? meet.poolLength + ' m' : ''].filter(Boolean).join(' · ');
  var d = timeOf(data.generatedAt || fetchedAt);
  $('#updated').textContent = 'Opdateret ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + (errMsg ? ' · kunne ikke opdatere' : '');
  if (scope !== 'all' && !sessions.some(function (s) { return s.id === scope; })) scope = 'all';
  var st = scope === 'all' ? data.total : sessions.filter(function (s) { return s.id === scope; })[0].stats;
  var h = '<div class="field"><label for="selScope">Visning</label><select id="selScope"><option value="all"' + (scope === 'all' ? ' selected' : '') + '>Hele stævnet</option>' +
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
    else if (!res.ok) throw new Error('Fejl ' + res.status);
    else {
      var j = await res.json();
      if (!j || !j.total) throw new Error('Ugyldigt svar');
      data = j; notFound = false; errMsg = ''; fetchedAt = Date.now();
    }
  } catch (e) {
    errMsg = navigator.onLine ? 'Kunne ikke hente statistikken lige nu. Prøver igen om lidt.' : 'Ingen forbindelse. Prøver igen, når du har net.';
  }
  busy = false;
  render();
}
if (!token) { notFound = true; render(); }
else { render(); load(); setInterval(function () { if (!document.hidden) load(); }, 60000); }
document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
window.addEventListener('online', load);
var rsz = null;
window.addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(render, 200); });
})();
