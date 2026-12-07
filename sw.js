/* Hub offline cache: the Hub's own files, network first, so the game dashboard opens with no signal.
   API calls (supabase.co) are not touched; the dashboard keeps its own copy of the day's data. */
var C = 'waf-hub-v5';
var FILES = ['dash.html', 'dash.css', 'dash.js', 'engine.js', 'import.js', 'stats.html', 'stats.js', 'film.html', 'film.js', 'film.css', 'plays.html', 'plays.js', 'plays.css', 'plays.json', 'scout.js', 'style.css', 'config.js', 'favicon.svg', 'index.html', 'app.js', 'md.js'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== C; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && u.hostname !== 'fonts.googleapis.com' && u.hostname !== 'fonts.gstatic.com')) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(C).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
