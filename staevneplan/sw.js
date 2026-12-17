/* Stævneplan service worker: offline app-shell. Cacher aldrig noget under api/. */
var VERSION = 'sp-v16';
var CACHE = 'staevneplan-' + VERSION;
var SCOPE = self.registration.scope;
var API_PATH = new URL('api/', SCOPE).pathname;
var SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', '../ss-shared/css/base.css', 'css/plan.css', '../ss-shared/js/i18n.js', '../ss-shared/js/lang-shared.js', 'js/lang.js', 'js/lang-views.js', '../ss-shared/js/util.js', '../ss-shared/js/schedule.js', '../ss-shared/js/startlist.js', '../ss-shared/js/storage.js', '../ss-shared/js/parser.js', '../ss-shared/js/entrylist.js', '../ss-shared/js/core.js', '../ss-shared/js/sources.js', 'js/docs.js', 'js/archive.js', 'js/focuspoints.js', 'js/history.js', 'js/focus.js', 'js/plan.js', 'js/planupdate.js', 'js/views-meets.js', 'js/views-swimmers.js', 'js/live-logic.js', 'js/views-live.js', 'js/views-next.js', 'js/raceplan.js', 'js/notes.js', 'js/summary.js', 'js/summary-pdf.js', 'js/views-history.js', 'js/views-summary.js', 'js/views-plans.js', 'js/views-notes.js', 'js/views-stubs.js', 'js/start.js'];
var CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600&display=swap'
];
var CDN_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })).then(function () {
      /* CDN-filer hentes opportunistisk: en fejl her må ikke stoppe installationen */
      return Promise.all(CDN.map(function (u) { return c.add(new Request(u, { mode: 'no-cors' })).catch(function () { /* ignore */ }); }));
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('staevneplan-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function putCopy(req, res) {
  if (res && (res.ok || res.type === 'opaque')) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
  return res;
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var same = url.origin === self.location.origin;
  if (same && url.pathname.indexOf(API_PATH) === 0) return;          /* API: aldrig cache */
  if (!same && CDN_HOSTS.indexOf(url.hostname) === -1) return;        /* ukendte domæner: ikke vores sag */
  if (same) {
    /* egne filer: netværk først (en ny version vinder altid), cache som reserve */
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function fallback() {
        return caches.match(req, { ignoreSearch: true }).then(function (r) {
          return r || (req.mode === 'navigate' ? caches.match('index.html') : null) || Response.error();
        });
      }
      var timer = setTimeout(function () {
        if (done) return;
        caches.match(req, { ignoreSearch: true }).then(function (r) { if (r && !done) { done = true; resolve(r); } });
      }, 5000);
      fetch(req).then(function (res) {
        clearTimeout(timer);
        if (done) { putCopy(req, res); return; }
        done = true; resolve(putCopy(req, res));
      }, function () {
        clearTimeout(timer);
        if (!done) { done = true; resolve(fallback()); }
      });
    }));
    return;
  }
  /* CDN (pdf.js, skrifttyper): cache først */
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) { return putCopy(req, res); });
  }));
});
