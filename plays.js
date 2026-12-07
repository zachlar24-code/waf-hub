/* coAIch animated plays: 142 plays (sets, ball screens, cuts, zone and man defense) drawn on a half court.
   Players glide between spots (eased, ~1.4s a beat) and draw their paths as they go: gold for cuts and screens,
   dotted orange for passes, gray for defensive slides. Earlier beats stay on the floor, faded.
   Play data: plays.json ({n name, c category, s summary, steps[], f frames: o offense, d defense, b ball}). */
(function () {
  'use strict';
  var root = document.documentElement, DUR = 1400, STEP = 3000;
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var icon = function (id) { return '<svg class="icon" aria-hidden="true"><use href="#' + id + '"/></svg>'; };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  function setTheme(t) { root.setAttribute('data-theme', t); lsSet('waf_theme', t); var b = $('[data-theme-toggle]'); if (b) { b.innerHTML = icon(t === 'dark' ? 'i-sun' : 'i-moon'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); } }
  setTheme(lsGet('waf_theme') === 'light' ? 'light' : 'dark');

  var P = [], cat = 'All', q = '', cur = 0, k = 0, raf = 0, timer = null;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- drawing (court 500 x 470, basket at the bottom)
  function court() {
    return '<defs><marker id="mo" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" class="pl-a-cut"/></marker>' +
      '<marker id="mb" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" class="pl-a-pass"/></marker></defs>' +
      '<rect x="10" y="10" width="480" height="450" class="pl-floor"/><rect x="170" y="280" width="160" height="180" class="pl-paint"/>' +
      '<circle cx="250" cy="280" r="60" class="pl-line"/><path d="M30 460 L30 230 A220 220 0 0 1 470 230 L470 460" class="pl-line"/>' +
      '<line x1="220" y1="412" x2="280" y2="412" class="pl-board"/><circle cx="250" cy="420" r="7" class="pl-rim"/>';
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function holder(f) { var h = -1, bd = 900; (f.o || []).forEach(function (o, i) { var d = Math.pow(o[0] + 11 - f.b[0], 2) + Math.pow(o[1] + 10 - f.b[1], 2); if (d < bd) { bd = d; h = i; } }); return h; }
  function seg(x1, y1, x2, y2, cls, op, arrow) {
    var L = Math.hypot(x2 - x1, y2 - y1); if (L < 12) return '';
    var ex = x2 - (x2 - x1) / L * (arrow ? 17 : 0), ey = y2 - (y2 - y1) / L * (arrow ? 17 : 0);
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" class="' + cls + '" opacity="' + op + '"' + (arrow ? ' marker-end="url(#' + arrow + ')"' : '') + '/>';
  }
  function trails(p, kk, t) {
    var h = '';
    for (var j = 1; j <= kk; j++) {
      var A = p.f[j - 1], B = p.f[j], last = j === kk, tt = last ? t : 1, op = last ? 0.95 : 0.3;
      (B.d || []).forEach(function (q2, i) { var a = (A.d || [])[i]; if (a) h += seg(a[0], a[1], lerp(a[0], q2[0], ease(tt)), lerp(a[1], q2[1], ease(tt)), 'pl-t-def', op * 0.8, ''); });
      B.o.forEach(function (q2, i) { var a = A.o[i]; h += seg(a[0], a[1], lerp(a[0], q2[0], ease(tt)), lerp(a[1], q2[1], ease(tt)), 'pl-t-cut', op, last && tt < 1 ? '' : 'mo'); });
      var h0 = holder(A), h1 = holder(B);
      if (h0 >= 0 && h1 >= 0 && h0 !== h1) {
        var pt = Math.max(0, Math.min(1, (tt - 0.3) / 0.7));
        if (pt > 0) { var a0 = A.o[h0], b1 = B.o[h1]; h += seg(a0[0], a0[1], lerp(a0[0], b1[0], ease(pt)), lerp(a0[1], b1[1], ease(pt)), 'pl-t-pass', op, pt < 1 ? '' : 'mb'); }
      }
    }
    return h;
  }
  function draw(t) {
    var p = P[cur], B = p.f[k], A = k > 0 ? p.f[k - 1] : B, e = ease(t), h = court() + trails(p, k, t);
    var at = function (a, b) { return [lerp(a[0], b[0], e), lerp(a[1], b[1], e)]; };
    (B.d || []).forEach(function (q2, j) { var a = (A.d || [])[j] || q2, x = at(a, q2); h += '<g transform="translate(' + x[0].toFixed(1) + ',' + x[1].toFixed(1) + ')"><path d="M-9 -9L9 9M9 -9L-9 9" class="pl-def"/></g>'; });
    var O = B.o.map(function (q2, j) { return at(A.o[j], q2); });
    O.forEach(function (x, j) { h += '<g transform="translate(' + x[0].toFixed(1) + ',' + x[1].toFixed(1) + ')"><circle r="15" class="pl-off"/><text text-anchor="middle" dy="5" class="pl-num">' + (j + 1) + '</text></g>'; });
    var h0 = holder(A), h1 = holder(B), bx, by;
    if (k > 0 && h0 >= 0 && h1 >= 0 && h0 !== h1) { var pt = ease(Math.max(0, Math.min(1, (t - 0.3) / 0.7))); bx = lerp(O[h0][0] + 11, O[h1][0] + 11, pt); by = lerp(O[h0][1] + 10, O[h1][1] + 10, pt) - Math.sin(pt * Math.PI) * 14; }
    else if (h1 >= 0) { bx = O[h1][0] + 11; by = O[h1][1] + 10; }
    else { bx = lerp(A.b[0], B.b[0], e); by = lerp(A.b[1], B.b[1], e); }
    h += '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="7" class="pl-ball"/>';
    $('#pl-court').innerHTML = h;
  }
  function go(kk, animate) {
    var p = P[cur], n = Math.max(1, p.f.length);
    cancelAnimationFrame(raf); k = ((kk % n) + n) % n;
    $('#pl-step').textContent = p.steps[k] || p.s;
    $('#pl-count').textContent = 'Step ' + (k + 1) + ' of ' + n;
    if (!animate || k === 0 || reduce) { draw(1); return; }
    var t0 = performance.now();
    (function fr(now) { var t = Math.min(1, (now - t0) / DUR); draw(t); if (t < 1) raf = requestAnimationFrame(fr); })(t0);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } var b = $('[data-a=play]'); if (b) { b.innerHTML = icon('i-play') + 'Play'; b.setAttribute('aria-pressed', 'false'); } }
  function play() {
    var p = P[cur], n = Math.max(1, p.f.length), b = $('[data-a=play]');
    if (timer) return stop();
    b.innerHTML = icon('i-stop') + 'Pause'; b.setAttribute('aria-pressed', 'true');
    if (k === n - 1) go(0, false);
    setTimeout(function () { if (timer) go(k + 1, true); }, 400);
    timer = setInterval(function () { if (k === Math.max(1, P[cur].f.length) - 1) return stop(); go(k + 1, true); }, STEP);
  }

  // ---- page
  function cats() { var c = ['All']; P.forEach(function (p) { if (c.indexOf(p.c) < 0) c.push(p.c); }); return c; }
  var title = function (s) { return String(s).toLowerCase().replace(/(^|[ /-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); };
  function list() {
    var ql = q.toLowerCase();
    return P.map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return (cat === 'All' || x.p.c === cat) && (!ql || (x.p.n + ' ' + x.p.s).toLowerCase().indexOf(ql) >= 0); });
  }
  function renderList() {
    var L = list();
    $('#pl-list').innerHTML = L.length ? L.map(function (x) {
      return '<li><button type="button" class="pl-item' + (x.i === cur ? ' on' : '') + '" data-i="' + x.i + '"' + (x.i === cur ? ' aria-current="true"' : '') + '><b>' + esc(x.p.n) + '</b><span>' + esc(title(x.p.c)) + '</span></button></li>';
    }).join('') : '<li class="pl-empty">No plays match.</li>';
    $('#pl-n').textContent = L.length + (L.length === 1 ? ' play' : ' plays');
  }
  function show(i) {
    stop(); cur = i; var p = P[i];
    $('#pl-name').textContent = p.n; $('#pl-cat').textContent = title(p.c); $('#pl-sum').textContent = p.s;
    go(0, false); renderList();
    if (history.replaceState) history.replaceState(null, '', '#' + encodeURIComponent(p.n.toLowerCase().replace(/[^a-z0-9]+/g, '-')));
  }
  function render() {
    $('#pl-root').innerHTML =
      '<div class="dz-head"><div><h1>Animated plays</h1><div class="dz-meta">' + P.length + ' plays you can step through or let run: sets, ball screens, cuts, spacing, transition, zone and man defense.</div></div></div>' +
      '<div class="pl-grid">' +
        '<aside class="dz-sec pl-side" aria-label="Play list">' +
          '<label class="pl-search">' + icon('i-search') + '<span class="sr-only">Search plays</span><input id="pl-q" type="search" placeholder="Search plays" autocomplete="off"></label>' +
          '<div class="pl-cats" role="group" aria-label="Category">' + cats().map(function (c) { return '<button type="button" class="pl-cat' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '" aria-pressed="' + (c === cat) + '">' + esc(c === 'All' ? 'All' : title(c)) + '</button>'; }).join('') + '</div>' +
          '<div class="pl-n" id="pl-n" aria-live="polite"></div><ul class="pl-list" id="pl-list"></ul>' +
        '</aside>' +
        '<section class="dz-sec pl-stage" aria-labelledby="pl-name">' +
          '<div class="pl-top"><div><div class="pl-catl" id="pl-cat"></div><h2 id="pl-name"></h2></div></div>' +
          '<p class="pl-sum" id="pl-sum"></p>' +
          '<svg id="pl-court" class="pl-court" viewBox="0 0 500 470" role="img" aria-label="Play diagram"></svg>' +
          '<div class="pl-ctl"><button type="button" class="btn btn-ghost" data-a="prev">' + icon('i-back') + 'Back</button>' +
            '<button type="button" class="btn btn-primary" data-a="play" aria-pressed="false">' + icon('i-play') + 'Play</button>' +
            '<button type="button" class="btn btn-ghost" data-a="next">Next step</button><span class="pl-count" id="pl-count"></span></div>' +
          '<p class="pl-step" id="pl-step" aria-live="polite"></p>' +
          '<p class="pl-key"><span class="pl-k pl-k-o">1</span>Offense <span class="pl-k pl-k-d">&times;</span>Defense <span class="pl-k pl-k-b"></span>Ball <span class="pl-k pl-k-c"></span>Cut or screen <span class="pl-k pl-k-p"></span>Pass</p>' +
        '</section>' +
      '</div>';
    var hash = decodeURIComponent(location.hash.slice(1)), start = 0;
    P.forEach(function (p, i) { if (hash && p.n.toLowerCase().replace(/[^a-z0-9]+/g, '-') === hash) start = i; });
    show(start);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) return setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    if (t.dataset.i) { show(+t.dataset.i); if (window.innerWidth < 900) $('#pl-name').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); return; }
    if (t.dataset.c) { cat = t.dataset.c; document.querySelectorAll('.pl-cat').forEach(function (b) { var on = b.dataset.c === cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return renderList(); }
    if (t.dataset.a === 'play') return play();
    if (t.dataset.a === 'next') { stop(); return go(k + 1, true); }
    if (t.dataset.a === 'prev') { stop(); return go(k - 1, false); }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'pl-q') { q = e.target.value; renderList(); } });
  fetch('plays.json').then(function (r) { return r.json(); }).then(function (j) { P = j; render(); })
    .catch(function () { $('#pl-root').innerHTML = '<div class="dz-sec"><h2>The plays did not load</h2><p class="sub">Check your connection and reload the page.</p></div>'; });
})();
