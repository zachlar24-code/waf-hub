/* WAF Coach's Hub app. Plain JS, no build step.
   Pages: index.html (data-page="hub") and report.html (data-page="report"). */
(function () {
  'use strict';

  var KEY = 'waf_key';
  var THEME = 'waf_theme';
  var DRAFT = 'waf_note_draft';
  var root = document.documentElement;
  var WAF = window.WAF || { api: '', buy: {} };
  var md = window.WAFmd;

  /* ---------- storage ---------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }

  /* ---------- theme (runs before first paint) ---------- */
  var savedTheme = lsGet(THEME);
  if (savedTheme === 'light' || savedTheme === 'dark') root.setAttribute('data-theme', savedTheme);

  /* ---------- mock mode (?mock=1 only) ---------- */
  var params = new URLSearchParams(location.search);
  var MOCK = params.get('mock') === '1';
  var ready = new Promise(function (resolve) {
    if (!MOCK) return resolve();
    var s = document.createElement('script');
    s.src = 'dev/mock.js';
    s.onload = resolve;
    s.onerror = resolve;
    document.head.appendChild(s);
  });
  function withMock(url) {
    if (!MOCK) return url;
    var hashAt = url.indexOf('#');
    var hash = hashAt >= 0 ? url.slice(hashAt) : '';
    var base = hashAt >= 0 ? url.slice(0, hashAt) : url;
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'mock=1' + hash;
  }

  /* ---------- key from the welcome email link: index.html#k=KEY ---------- */
  function consumeHashKey() {
    var m = /(?:^#|&)k=([^&]+)/.exec(location.hash);
    if (!m) return false;
    var k = '';
    try { k = decodeURIComponent(m[1]).trim(); } catch (e) { k = m[1].trim(); }
    if (k) lsSet(KEY, k);
    history.replaceState(null, '', location.pathname + location.search);
    return !!k;
  }
  consumeHashKey();
  // The welcome link can also be opened in a tab that already shows the Hub.
  window.addEventListener('hashchange', function () {
    if (consumeHashKey() && document.body.getAttribute('data-page') === 'hub') loadMe();
  });

  function getKey() { return (lsGet(KEY) || '').trim(); }

  /* ---------- API ---------- */
  function ApiError(message, status) { this.message = message; this.status = status; }
  ApiError.prototype = Object.create(Error.prototype);

  function api(method, path, body) {
    var key = getKey();
    return ready.then(function () {
      if (window.WAF_MOCK) return window.WAF_MOCK(method, path, body, key);
      var headers = { 'Accept': 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (key && path !== '/key-email') headers['x-waf-key'] = key;
      return fetch(String(WAF.api).replace(/\/+$/, '') + path, {
        method: method,
        headers: headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: 'no-store'
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j || {} }; });
      });
    }, null).then(function (res) {
      if (res.status === 401) throw new ApiError(res.body.error || 'That key did not work.', 401);
      if (res.status >= 400) throw new ApiError(res.body.error || 'Something went wrong. Try again.', res.status);
      return res.body;
    }, function (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError('Could not reach the Hub. Check your connection and try again.', 0);
    });
  }

  /* ---------- helpers ---------- */
  var esc = md.esc;
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function icon(id) { return '<svg class="icon" aria-hidden="true"><use href="#' + id + '"/></svg>'; }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parseDate(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    var d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
    return isNaN(d) ? null : d;
  }
  function fmtDate(s, long) {
    var d = parseDate(s);
    if (!d) return '';
    var now = new Date();
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = Math.round((today - day) / 86400000);
    if (!long && diff === 0) return 'Today';
    if (!long && diff === 1) return 'Yesterday';
    var out = MONTHS[d.getMonth()] + ' ' + d.getDate();
    if (long || d.getFullYear() !== now.getFullYear()) out += ', ' + d.getFullYear();
    return out;
  }

  var toastTimer;
  function toast(text) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function copyText(text, label) {
    function done() { toast(label + ' copied'); }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Select the text and copy it'); }
      ta.remove();
    }
  }

  function busy(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-busy', on);
    btn.disabled = on;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  /* ---------- theme toggle ---------- */
  var onThemeChange = [];
  function paintThemeButtons() {
    var dark = root.getAttribute('data-theme') !== 'light';
    $all('[data-theme-toggle]').forEach(function (b) {
      b.innerHTML = icon(dark ? 'i-sun' : 'i-moon');
      b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      b.title = dark ? 'Light theme' : 'Dark theme';
    });
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#121315' : '#efe6d4');
  }
  function bindTheme() {
    paintThemeButtons();
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-theme-toggle]');
      if (!b) return;
      var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      root.setAttribute('data-theme', next);
      lsSet(THEME, next);
      paintThemeButtons();
      onThemeChange.forEach(function (fn) { fn(); });
    });
  }

  /* =====================================================================
     HUB (index.html)
     ===================================================================== */
  var KINDS = {
    report:   { view: 'reports',  label: 'Reports',        one: 'Report',        say: function (o) { return 'Scout ' + o + ' and save the report to my Hub.'; } },
    plan:     { view: 'plans',    label: 'Game plans',     one: 'Game plan',     say: function (o) { return 'Make a game plan for ' + o + ' and save it to my Hub.'; } },
    practice: { view: 'practice', label: 'Practice plans', one: 'Practice plan', say: function (o) { return 'Build a 90-minute practice to get ready for ' + o + ' and save it.'; } },
    note:     { view: 'notes',    label: 'Notes',          one: 'Note',          say: function () { return 'Save a note to my Hub: ...'; } }
  };
  var VIEW_KIND = { reports: 'report', plans: 'plan', practice: 'practice', notes: 'note' };
  var VIEWS = ['week', 'reports', 'plans', 'practice', 'notes', 'profile', 'connect'];
  var LEVELS = { mens: "Men's college", womens: "Women's college", hs: 'High school', other: 'Other' };
  var STYLES = {
    detailed: 'Detailed, with every number',
    short: 'Short and to the point',
    coach: 'Written for the staff',
    player: 'Written for players',
    team: 'Written to share with the whole team'
  };

  var S = { me: null, items: null, itemsErr: null, profile: null, firstRoute: true, filter: '' };

  function hubBoot() {
    bindTheme();
    renderBuyButtons();
    bindSignedOut();
    if (!getKey()) return showSignedOut();
    loadMe();
  }

  function loadMe() {
    $('#boot').hidden = false;
    api('GET', '/me').then(function (me) {
      S.me = me;
      S.profile = me.profile || {};
      showApp();
      loadItems();
    }, function (err) {
      if (err.status === 401) {
        lsDel(KEY);
        showSignedOut('That key did not work or the pass has ended. Paste your key again, or email yourself a new copy.');
      } else {
        $('#boot').hidden = false;
        $('#boot').innerHTML = '<div class="error-page"><h1>Could not open your Hub</h1><p class="muted">' + esc(err.message) +
          '</p><button class="btn btn-primary" type="button" id="retry">Try again</button></div>';
        $('#retry').addEventListener('click', loadMe);
      }
    });
  }

  function loadItems() {
    S.items = null;
    S.itemsErr = null;
    api('GET', '/hub').then(function (r) {
      S.items = (r.items || []).slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
      paintCounts();
      renderView();
    }, function (err) {
      if (err.status === 401) return signOut('Your pass key stopped working. Sign in again.');
      S.itemsErr = err.message;
      renderView();
    });
  }

  /* ---------- signed out ---------- */
  function renderBuyButtons() {
    var names = { season: 'Buy Season Pass', film: 'Buy Film Pass', pack: 'Buy film pack' };
    $all('[data-buy]').forEach(function (el) {
      var k = el.getAttribute('data-buy');
      var url = WAF.buy && WAF.buy[k];
      if (url && /^https:\/\//.test(url)) {
        el.innerHTML = '<a class="btn ' + (k === 'season' ? 'btn-primary' : '') + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + names[k] + '</a>';
      } else {
        el.innerHTML = '<span class="soon">Coming soon</span>';
      }
    });
  }

  function showSignedOut(message) {
    $('#boot').hidden = true;
    $('#app').hidden = true;
    $('#signed-out').hidden = false;
    document.title = "Coach's Hub | WAF Basketball Analytics";
    var msg = $('#signin-msg');
    msg.className = 'msg err';
    msg.textContent = message || '';
  }

  function bindSignedOut() {
    $('#signin-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#key-input');
      var msg = $('#signin-msg');
      var k = input.value.trim();
      msg.className = 'msg err';
      if (!k) { msg.textContent = 'Paste your pass key first.'; input.focus(); return; }
      var btn = e.target.querySelector('button[type="submit"]');
      busy(btn, true);
      lsSet(KEY, k);
      msg.textContent = '';
      api('GET', '/me').then(function (me) {
        busy(btn, false);
        input.value = '';
        S.me = me;
        S.profile = me.profile || {};
        S.firstRoute = true;
        showApp();
        loadItems();
      }, function (err) {
        busy(btn, false);
        if (err.status === 401) lsDel(KEY);
        msg.textContent = err.status === 401 ? 'That key did not work. Check it against your email, or send yourself a new copy below.' : err.message;
        input.focus();
      });
    });

    $('#lost-toggle').addEventListener('click', function () {
      var box = $('#lost-form');
      var open = box.hidden;
      box.hidden = !open;
      this.setAttribute('aria-expanded', String(open));
      if (open) $('#email-input').focus();
    });

    $('#email-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#email-input');
      var msg = $('#email-msg');
      var v = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        msg.className = 'msg err';
        msg.textContent = 'Enter the email address you used to buy the pass.';
        input.focus();
        return;
      }
      var btn = e.target.querySelector('button[type="submit"]');
      busy(btn, true);
      api('POST', '/key-email', { email: v }).then(function () {
        busy(btn, false);
        msg.className = 'msg ok';
        msg.textContent = 'If that email has a pass, the key is on its way. Check spam if it does not show up in a few minutes.';
      }, function (err) {
        busy(btn, false);
        msg.className = 'msg err';
        msg.textContent = err.message;
      });
    });
  }

  function signOut(message) {
    lsDel(KEY);
    S.me = null; S.items = null; S.profile = null;
    history.replaceState(null, '', location.pathname + location.search);
    showSignedOut(message);
  }

  /* ---------- signed in shell ---------- */
  var shellBound = false;
  function showApp() {
    $('#boot').hidden = true;
    $('#signed-out').hidden = true;
    $('#app').hidden = false;
    paintTopbar();
    if (!shellBound) {
      shellBound = true;
      window.addEventListener('hashchange', function () { renderView(true); });
      $('#signout').addEventListener('click', function () { signOut(''); toast('Signed out'); });
      $('#main').addEventListener('click', onMainClick);
      $('#main').addEventListener('input', onMainInput);
      $('#main').addEventListener('submit', onMainSubmit);
    }
    renderView();
  }

  function planName(p) { return p === 'film' ? 'Film Pass' : 'Season Pass'; }

  function paintTopbar() {
    var me = S.me || {};
    var p = S.profile || {};
    $('#tb-team').textContent = p.team_name || 'Your Hub';
    $('#tb-plan').textContent = planName(me.plan);
    var n = Number(me.film_games_left) || 0;
    $('#tb-film-n').textContent = String(n);
    $('#tb-film').title = n + ' AI film ' + (n === 1 ? 'game' : 'games') + ' left';
    $('#tb-film').setAttribute('aria-label', n + ' AI film ' + (n === 1 ? 'game' : 'games') + ' left');
  }

  function paintCounts() {
    var counts = { report: 0, plan: 0, practice: 0, note: 0 };
    (S.items || []).forEach(function (it) { if (counts[it.kind] !== undefined) counts[it.kind]++; });
    $all('[data-count]').forEach(function (el) {
      var c = counts[el.getAttribute('data-count')];
      el.textContent = S.items ? String(c) : '';
    });
  }

  function currentView() {
    var h = location.hash.replace(/^#/, '');
    return VIEWS.indexOf(h) >= 0 ? h : 'week';
  }

  function renderView(fromNav) {
    if (!S.me) return;
    var v = currentView();
    $all('[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    var active = $('[data-nav="' + v + '"]');
    if (active && active.scrollIntoView && window.matchMedia('(max-width: 860px)').matches) {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    var main = $('#main');
    var html;
    if (v === 'week') html = viewWeek();
    else if (v === 'profile') html = viewProfile();
    else if (v === 'connect') html = viewConnect();
    else if (v === 'notes') html = viewNotes();
    else html = viewList(VIEW_KIND[v]);
    main.innerHTML = '<div class="view" data-view="' + v + '">' + html + '</div>';
    document.title = titleFor(v) + " | Coach's Hub";
    if (v === 'profile') afterProfileRender();
    if (v === 'notes') afterNotesRender();
    if (fromNav === true && !S.firstRoute) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
    S.firstRoute = false;
  }

  function titleFor(v) {
    return { week: 'This week', reports: 'Reports', plans: 'Game plans', practice: 'Practice plans', notes: 'Notes', profile: 'Profile', connect: 'Connect your AI' }[v];
  }

  function nextOpp() { return ((S.profile || {}).next_opponent || '').trim(); }

  /* ---------- rows ---------- */
  function itemHref(it) { return withMock('report.html?id=' + encodeURIComponent(it.id)); }

  function rowHtml(it, showKind) {
    var k = KINDS[it.kind] || KINDS.note;
    var vs = '';
    if (it.team_name && it.opponent_name) vs = esc(it.team_name) + ' vs ' + esc(it.opponent_name);
    else if (it.opponent_name) vs = 'vs ' + esc(it.opponent_name);
    else if (it.team_name) vs = esc(it.team_name);
    return '<li class="row" data-id="' + esc(it.id) + '">' +
      '<a class="row-main" href="' + esc(itemHref(it)) + '">' +
        '<span class="row-title">' + esc(it.title || 'Untitled') + '</span>' +
        '<span class="row-meta">' + (vs ? '<span class="vs">' + vs + '</span>' : '') +
          '<span class="num">' + esc(fmtDate(it.created_at)) + '</span></span>' +
      '</a>' +
      (showKind ? '<span class="tag">' + k.one + '</span>' : '<span></span>') +
      '<button class="btn btn-ghost btn-sm btn-icon" type="button" data-del="' + esc(it.id) + '" aria-label="Delete ' + esc(it.title || k.one) + '" title="Delete">' + icon('i-trash') + '</button>' +
      '</li>';
  }

  function skeleton(n) {
    var h = '<div class="skeleton" aria-hidden="true">';
    for (var i = 0; i < n; i++) h += '<div class="sk-row"></div>';
    return h + '</div><p class="sr-only" role="status">Loading</p>';
  }

  function listBody(items, kind, showKind) {
    if (S.itemsErr) {
      return '<div class="empty"><h3>Could not load your items</h3><p>' + esc(S.itemsErr) + '</p><button class="btn" type="button" data-retry>Try again</button></div>';
    }
    if (!S.items) return skeleton(4);
    if (!items.length) return emptyState(kind);
    return '<ul class="rows">' + items.map(function (it) { return rowHtml(it, showKind); }).join('') + '</ul>';
  }

  function emptyState(kind) {
    var opp = nextOpp() || 'our next opponent';
    if (!kind) {
      return '<div class="empty"><h3>Nothing saved yet</h3><p>Ask your AI for a scouting report, a game plan or a practice plan. It saves the finished work here.</p>' +
        '<span class="say">' + esc(KINDS.report.say(opp)) + '</span>' +
        '<a class="btn" href="#connect">Connect your AI</a></div>';
    }
    var k = KINDS[kind];
    if (S.filter) return '<div class="empty"><h3>No matches</h3><p>Nothing in ' + k.label.toLowerCase() + ' matches "' + esc(S.filter) + '".</p></div>';
    return '<div class="empty"><h3>No ' + k.label.toLowerCase() + ' yet</h3><p>Your AI saves ' + k.label.toLowerCase() + ' here when you ask it to.</p>' +
      '<span class="say">' + esc(k.say(opp)) + '</span></div>';
  }

  function filterItems(kind) {
    var q = S.filter.toLowerCase();
    return (S.items || []).filter(function (it) {
      if (kind && it.kind !== kind) return false;
      if (!q) return true;
      return [it.title, it.team_name, it.opponent_name].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }

  /* ---------- views ---------- */
  function viewWeek() {
    var me = S.me || {};
    var p = S.profile || {};
    var now = new Date();
    var dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var dateLine = dayNames[now.getDay()] + ', ' + fullMonths[now.getMonth()] + ' ' + now.getDate();
    var greet = p.call_me || p.name;

    var latest = (S.items || []).slice(0, 6);
    var opp = nextOpp();
    var oppPanel;
    if (opp) {
      var match = (S.items || []).filter(function (it) {
        return it.opponent_name && it.opponent_name.toLowerCase() === opp.toLowerCase();
      });
      var actions = match.map(function (it) {
        return '<a class="btn' + (it === match[0] ? ' btn-primary' : '') + '" href="' + esc(itemHref(it)) + '">Open ' + (KINDS[it.kind] || KINDS.note).one.toLowerCase() + '</a>';
      }).slice(0, 2).join('');
      oppPanel = '<span class="label">Next opponent</span><p class="opp-name">' + esc(opp) + '</p>' +
        (actions ? '<div class="actions">' + actions + '</div>' :
          '<p class="hint">Nothing saved for this game yet. Ask your AI:</p><span class="say">' + esc(KINDS.report.say(opp)) + '</span>') +
        '<a class="more" href="#profile" data-focus="f-next_opponent">Change opponent</a>';
    } else {
      oppPanel = '<span class="label">Next opponent</span><p class="opp-name muted">Not set</p>' +
        '<p class="hint">Add it in your profile, or tell your AI who you play next.</p>' +
        '<div class="actions"><a class="btn btn-sm" href="#profile" data-focus="f-next_opponent">Add next opponent</a></div>';
    }

    var counts = { report: 0, plan: 0, practice: 0, note: 0 };
    (S.items || []).forEach(function (it) { if (counts[it.kind] !== undefined) counts[it.kind]++; });
    var countsHtml = ['report', 'plan', 'practice', 'note'].map(function (k) {
      return '<a href="#' + KINDS[k].view + '"><b class="num">' + (S.items ? counts[k] : '–') + '</b>' + KINDS[k].label + '</a>';
    }).join('');

    var n = Number(me.film_games_left) || 0;
    var packUrl = WAF.buy && WAF.buy.pack;
    var pass = '<div class="panel panel-pad pass-panel"><h2 class="sr-only">Your pass</h2>' +
      '<div class="stat-line"><span class="muted">Plan</span><span class="v">' + planName(me.plan) + '</span></div>' +
      '<div class="stat-line"><span class="muted">AI film games left</span><span class="v num">' + n + '</span></div>' +
      (me.season_end ? '<div class="stat-line"><span class="muted">Pass runs through</span><span class="v num">' + esc(fmtDate(me.season_end, true)) + '</span></div>' : '') +
      '<div class="buy-pack">' + (packUrl && /^https:\/\//.test(packUrl)
        ? '<a class="btn btn-sm" href="' + esc(packUrl) + '" target="_blank" rel="noopener">Buy 3 more film games, $20</a>'
        : '<span class="soon">Film packs coming soon</span>') + '</div></div>';

    return '<div class="view-head"><div><h1>' + (greet ? 'This week, ' + esc(greet) : 'This week') + '</h1><p class="num">' + esc(dateLine) + '</p></div></div>' +
      '<div class="week-grid">' +
        '<section class="panel" aria-labelledby="latest-h">' +
          '<div class="panel-head"><h2 id="latest-h">Latest in your Hub</h2></div>' +
          listBody(latest, null, true) +
          '<nav class="kind-counts" aria-label="Sections">' + countsHtml + '</nav>' +
        '</section>' +
        '<div class="week-side">' +
          '<section class="panel panel-pad next-opp" aria-label="Next opponent">' + oppPanel + '</section>' +
          pass +
        '</div>' +
      '</div>';
  }

  function viewList(kind) {
    var k = KINDS[kind];
    var items = filterItems(kind);
    var total = (S.items || []).filter(function (it) { return it.kind === kind; }).length;
    var search = total > 3
      ? '<div class="tools"><label class="search"><span class="sr-only">Search ' + k.label.toLowerCase() + '</span>' + icon('i-search') +
        '<input class="input" type="search" data-filter placeholder="Search by team or title" value="' + esc(S.filter) + '"></label></div>'
      : '';
    return '<div class="view-head"><div><h1>' + k.label + '</h1><p>Saved by your AI. Open one to read it or print it.</p></div>' + search + '</div>' +
      '<section class="panel" aria-label="' + k.label + '"><div data-list="' + kind + '">' + listBody(items, kind, false) + '</div></section>';
  }

  function viewNotes() {
    var draft = {};
    try { draft = JSON.parse(lsGet(DRAFT) || '{}') || {}; } catch (e) { draft = {}; }
    var items = filterItems('note');
    return '<div class="view-head"><div><h1>Notes</h1><p>Write your own notes here. Your AI can read them and save notes for you too.</p></div></div>' +
      '<div class="notes-grid">' +
        '<section class="panel panel-pad" aria-labelledby="new-note-h">' +
          '<form class="editor" id="note-form" novalidate>' +
            '<h2 id="new-note-h" class="sr-only">New note</h2>' +
            '<label class="field"><span>Title</span><input class="input" id="note-title" maxlength="140" placeholder="Film thoughts after Tuesday" value="' + esc(draft.title || '') + '"></label>' +
            '<div class="field"><div class="editor-tabs" role="tablist" aria-label="Note editor">' +
              '<button class="btn btn-sm" type="button" role="tab" aria-selected="true" aria-controls="note-text" id="tab-write" data-ed="write">Write</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" role="tab" aria-selected="false" aria-controls="note-preview" id="tab-preview" data-ed="preview">Preview</button>' +
            '</div>' +
            '<label for="note-text" class="sr-only">Note text</label>' +
            '<textarea class="textarea" id="note-text" rows="8" placeholder="Write the note. Markdown works: ## heading, **bold**, - list">' + esc(draft.text || '') + '</textarea>' +
            '<div class="preview md" id="note-preview" role="tabpanel" aria-labelledby="tab-preview" hidden></div></div>' +
            '<div class="editor-foot"><p class="msg" id="note-msg" role="status"></p>' +
              '<button class="btn btn-primary" type="submit" id="note-save">Save note</button></div>' +
          '</form>' +
        '</section>' +
        '<section class="panel" aria-label="Saved notes"><div class="panel-head"><h2>Saved notes</h2></div><div data-list="note">' + listBody(items, 'note', false) + '</div></section>' +
      '</div>';
  }

  function afterNotesRender() { /* draft is restored inline */ }

  var PROFILE_FIELDS = ['name', 'call_me', 'role', 'team_name', 'level', 'division', 'state', 'offense', 'defense', 'terms', 'style', 'roster_notes', 'next_opponent', 'notes'];

  function fInput(name, label, ph, hint) {
    return '<label class="field"><span>' + label + '</span><input class="input" id="f-' + name + '" name="' + name + '" placeholder="' + esc(ph || '') + '" autocomplete="off">' +
      (hint ? '<small>' + hint + '</small>' : '') + '</label>';
  }
  function fArea(name, label, ph, hint, rows) {
    return '<label class="field span-all"><span>' + label + '</span><textarea class="textarea" id="f-' + name + '" name="' + name + '" rows="' + (rows || 3) + '" placeholder="' + esc(ph || '') + '"></textarea>' +
      (hint ? '<small>' + hint + '</small>' : '') + '</label>';
  }
  function fSelect(name, label, opts) {
    var h = '<label class="field"><span>' + label + '</span><select class="select" id="f-' + name + '" name="' + name + '"><option value="">Not set</option>';
    Object.keys(opts).forEach(function (k) { h += '<option value="' + k + '">' + esc(opts[k]) + '</option>'; });
    return h + '</select></label>';
  }

  function viewProfile() {
    return '<div class="view-head"><div><h1>Profile</h1><p>Your AI reads this before every answer, and updates it when you tell it something new. Change anything here.</p></div></div>' +
      '<form id="profile-form" class="form-sections" novalidate>' +
        '<fieldset class="fieldset"><legend>You</legend><p class="legend-note">How your AI addresses you.</p><div class="grid-3">' +
          fInput('name', 'Name', 'Jordan Reyes') + fInput('call_me', 'What to call you', 'Coach Reyes') + fInput('role', 'Role', 'Head coach') +
        '</div></fieldset>' +
        '<fieldset class="fieldset"><legend>Team</legend><p class="legend-note">Sets the stats, benchmarks and wording in your reports.</p><div class="grid-2">' +
          fInput('team_name', 'Team', 'Riverside') + fSelect('level', 'Level', LEVELS) + fInput('division', 'Division or class', 'D-II, NAIA, 5A') + fInput('state', 'State', 'Ohio') +
          fInput('next_opponent', 'Next opponent', 'Northgate', 'Shows on This week.') +
        '</div></fieldset>' +
        '<fieldset class="fieldset"><legend>Your system</legend><p class="legend-note">So plans fit what you already run.</p><div class="grid-2">' +
          fArea('offense', 'Offense', '5-out motion, ball screens late clock') + fArea('defense', 'Defense', 'Pack line, switch 1 through 4') +
          fArea('terms', 'Words your staff uses', 'Ice = force baseline on side ball screens; Red = trap the first pass') +
        '</div></fieldset>' +
        '<fieldset class="fieldset"><legend>Reports</legend><p class="legend-note">How your AI writes for you.</p><div class="grid-2">' +
          fSelect('style', 'Report style', STYLES) +
          fArea('roster_notes', 'Roster notes', '#3 Miller: best defender, guard their best scorer. #12 Ochoa: limited minutes, knee.', '', 4) +
          fArea('notes', 'Anything else', 'We play at 7 on Fridays. Our gym runs short corners.', '', 3) +
        '</div></fieldset>' +
        '<div class="form-actions"><button class="btn btn-primary" type="submit" id="profile-save">Save profile</button><p class="msg" id="profile-msg" role="status"></p></div>' +
      '</form>';
  }

  function fillProfile(p) {
    var form = $('#profile-form');
    if (!form) return;
    PROFILE_FIELDS.forEach(function (f) {
      var el = form.elements[f];
      if (el) el.value = p && p[f] != null ? String(p[f]) : '';
    });
  }

  var pendingFocus = null;
  function afterProfileRender() {
    fillProfile(S.profile);
    var form = $('#profile-form');
    form.setAttribute('aria-busy', 'true');
    api('GET', '/profile').then(function (r) {
      if (!$('#profile-form') || form.dataset.dirty) return;
      S.profile = r.profile || {};
      fillProfile(S.profile);
      form.removeAttribute('aria-busy');
    }, function (err) {
      form.removeAttribute('aria-busy');
      if (err.status === 401) return signOut('Your pass key stopped working. Sign in again.');
    });
    form.addEventListener('input', function () { form.dataset.dirty = '1'; });
    if (pendingFocus) {
      var el = $('#' + pendingFocus);
      pendingFocus = null;
      if (el) setTimeout(function () { el.focus(); el.scrollIntoView({ block: 'center' }); }, 30);
    }
  }

  function viewConnect() {
    var me = S.me || {};
    var c = me.connect || {};
    var key = getKey();
    var masked = key ? key.slice(0, 4) + '•'.repeat(Math.max(4, Math.min(16, key.length - 8))) + key.slice(-4) : '';
    var gpt = c.gpt_url && /^https:\/\//.test(c.gpt_url) ? c.gpt_url : '';
    return '<div class="view-head"><div><h1>Connect your AI</h1><p>Do your scouting by talking to Claude or ChatGPT. Use either one, or both. Everything they save shows up here.</p></div></div>' +
      '<div class="connect-grid">' +
        '<section class="panel" aria-labelledby="c-claude"><div class="panel-head"><h2 id="c-claude">Claude</h2></div><div class="panel-pad">' +
          '<ol class="how">' +
            '<li>In Claude, open <b>Settings</b>, then <b>Connectors</b>.</li>' +
            '<li>Choose <b>Add custom connector</b>.</li>' +
            '<li>Name it <b>WAF</b> and paste this URL:</li>' +
          '</ol>' +
          (c.mcp_url
            ? '<div class="copy-field"><label class="sr-only" for="mcp-url">Connector URL</label><input class="input" id="mcp-url" readonly value="' + esc(c.mcp_url) + '">' +
              '<button class="btn" type="button" data-copy="mcp">' + icon('i-copy') + 'Copy</button></div>'
            : '<p class="msg err">The connector URL is not ready yet. Check back soon.</p>') +
          '<ol class="how" start="4"><li>Start a new chat and turn on WAF from the tools menu. Then ask:</li></ol>' +
          '<span class="say">' + esc(KINDS.report.say(nextOpp() || 'our next opponent')) + '</span>' +
        '</div></section>' +
        '<section class="panel" aria-labelledby="c-gpt"><div class="panel-head"><h2 id="c-gpt">ChatGPT</h2></div><div class="panel-pad">' +
          '<ol class="how">' +
            '<li>Open the WAF GPT.</li>' +
          '</ol>' +
          (gpt ? '<div><a class="btn btn-primary" href="' + esc(gpt) + '" target="_blank" rel="noopener">Open the WAF GPT ' + icon('i-ext') + '</a></div>'
               : '<p class="msg err">The GPT link is not ready yet. Check back soon.</p>') +
          '<ol class="how" start="2"><li>When it asks for your pass key, paste it:</li></ol>' +
          '<div class="copy-field"><label class="sr-only" for="key-show">Your pass key</label><input class="input" id="key-show" readonly value="' + esc(masked) + '" data-masked="1">' +
            '<button class="btn btn-ghost" type="button" data-reveal aria-pressed="false">Show</button>' +
            '<button class="btn" type="button" data-copy="key">' + icon('i-copy') + 'Copy</button></div>' +
          '<ol class="how" start="3"><li>Ask it the same way you would ask an assistant coach.</li></ol>' +
          '<p class="note-line">Keep your key private. Anyone who has it can open your Hub.</p>' +
        '</div></section>' +
      '</div>';
  }

  /* ---------- events in main ---------- */
  function onMainClick(e) {
    var t = e.target;
    var del = t.closest('[data-del]');
    if (del) return askDelete(del.closest('.row'));
    var yes = t.closest('[data-del-yes]');
    if (yes) return doDelete(yes.closest('.row'), yes);
    var no = t.closest('[data-del-no]');
    if (no) return cancelDelete(no.closest('.row'));
    if (t.closest('[data-retry]')) { loadItems(); renderView(); return; }
    var f = t.closest('[data-focus]');
    if (f) pendingFocus = f.getAttribute('data-focus');
    var cp = t.closest('[data-copy]');
    if (cp) {
      if (cp.getAttribute('data-copy') === 'mcp') copyText(((S.me || {}).connect || {}).mcp_url || '', 'Connector URL');
      else copyText(getKey(), 'Pass key');
      return;
    }
    var rv = t.closest('[data-reveal]');
    if (rv) {
      var input = $('#key-show');
      var show = input.getAttribute('data-masked') === '1';
      var key = getKey();
      input.value = show ? key : key.slice(0, 4) + '•'.repeat(Math.max(4, Math.min(16, key.length - 8))) + key.slice(-4);
      input.setAttribute('data-masked', show ? '0' : '1');
      rv.textContent = show ? 'Hide' : 'Show';
      rv.setAttribute('aria-pressed', String(show));
      return;
    }
    var ed = t.closest('[data-ed]');
    if (ed) return switchEditor(ed.getAttribute('data-ed'));
  }

  function askDelete(row) {
    if (!row || row.classList.contains('is-confirming')) return;
    $all('.row.is-confirming').forEach(cancelDelete);
    var it = findItem(row.getAttribute('data-id'));
    var one = it ? (KINDS[it.kind] || KINDS.note).one.toLowerCase() : 'item';
    row.classList.add('is-confirming');
    var box = document.createElement('div');
    box.className = 'confirm';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Confirm delete');
    box.innerHTML = '<p>Delete this ' + one + '? It cannot be undone.</p>' +
      '<button class="btn btn-danger btn-sm" type="button" data-del-yes>Delete</button>' +
      '<button class="btn btn-sm" type="button" data-del-no>Keep it</button>';
    row.appendChild(box);
    box.querySelector('[data-del-no]').focus();
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') cancelDelete(row); });
  }
  function cancelDelete(row) {
    if (!row) return;
    row.classList.remove('is-confirming');
    var box = row.querySelector('.confirm');
    if (box) box.remove();
    var b = row.querySelector('[data-del]');
    if (b) b.focus();
  }
  function doDelete(row, btn) {
    var id = row.getAttribute('data-id');
    busy(btn, true);
    row.classList.add('is-removing');
    api('DELETE', '/hub/' + encodeURIComponent(id)).then(function () {
      S.items = (S.items || []).filter(function (it) { return String(it.id) !== String(id); });
      paintCounts();
      renderView();
      toast('Deleted');
    }, function (err) {
      if (err.status === 401) return signOut('Your pass key stopped working. Sign in again.');
      row.classList.remove('is-removing');
      busy(btn, false);
      var p = row.querySelector('.confirm p');
      if (p) p.textContent = 'Could not delete. ' + err.message;
    });
  }
  function findItem(id) {
    return (S.items || []).filter(function (it) { return String(it.id) === String(id); })[0];
  }

  function onMainInput(e) {
    var t = e.target;
    if (t.matches('[data-filter]')) {
      S.filter = t.value.trim();
      var list = $('[data-list]');
      if (list) list.innerHTML = listBody(filterItems(list.getAttribute('data-list')), list.getAttribute('data-list'), false);
      return;
    }
    if (t.id === 'note-title' || t.id === 'note-text') {
      lsSet(DRAFT, JSON.stringify({ title: $('#note-title').value, text: $('#note-text').value }));
    }
  }

  function switchEditor(mode) {
    var write = mode === 'write';
    var ta = $('#note-text');
    var pv = $('#note-preview');
    $('#tab-write').setAttribute('aria-selected', String(write));
    $('#tab-preview').setAttribute('aria-selected', String(!write));
    $('#tab-write').classList.toggle('btn-ghost', !write);
    $('#tab-preview').classList.toggle('btn-ghost', write);
    ta.hidden = !write;
    pv.hidden = write;
    if (!write) pv.innerHTML = ta.value.trim() ? md.render(ta.value) : '<p class="muted">Nothing to preview yet.</p>';
  }

  function onMainSubmit(e) {
    e.preventDefault();
    if (e.target.id === 'note-form') return saveNote(e.target);
    if (e.target.id === 'profile-form') return saveProfile(e.target);
  }

  function saveNote(form) {
    var title = $('#note-title').value.trim();
    var text = $('#note-text').value;
    var msg = $('#note-msg');
    msg.className = 'msg err';
    if (!text.trim()) { msg.textContent = 'Write something first.'; switchEditor('write'); $('#note-text').focus(); return; }
    if (!title) title = text.trim().split('\n')[0].replace(/^[#>*\-\s]+/, '').slice(0, 80) || 'Note';
    var p = S.profile || {};
    var data = { title: title, tabs: [{ name: 'Note', markdown: text }] };
    if (p.team_name) data.team = { name: p.team_name, colors: [] };
    if (p.level) data.level = p.level;
    var btn = $('#note-save');
    busy(btn, true);
    msg.textContent = '';
    api('POST', '/hub', { kind: 'note', title: title, data: data }).then(function (r) {
      busy(btn, false);
      lsDel(DRAFT);
      (S.items = S.items || []).unshift({ id: r.id, kind: 'note', title: title, created_at: new Date().toISOString(), team_name: p.team_name || '', opponent_name: '' });
      paintCounts();
      renderView();
      toast('Note saved');
    }, function (err) {
      busy(btn, false);
      if (err.status === 401) return signOut('Your pass key stopped working. Sign in again.');
      msg.textContent = 'Could not save. ' + err.message + ' Your note is still here.';
    });
  }

  function saveProfile(form) {
    var profile = {};
    PROFILE_FIELDS.forEach(function (f) {
      var el = form.elements[f];
      if (el) profile[f] = el.value.trim();
    });
    var btn = $('#profile-save');
    var msg = $('#profile-msg');
    busy(btn, true);
    msg.textContent = '';
    api('POST', '/profile', { profile: profile }).then(function (r) {
      busy(btn, false);
      S.profile = r.profile || profile;
      if (S.me) S.me.profile = S.profile;
      delete form.dataset.dirty;
      paintTopbar();
      msg.className = 'msg ok';
      msg.textContent = 'Saved. Your AI will use this from now on.';
    }, function (err) {
      busy(btn, false);
      if (err.status === 401) return signOut('Your pass key stopped working. Sign in again.');
      msg.className = 'msg err';
      msg.textContent = 'Could not save. ' + err.message;
    });
  }

  /* =====================================================================
     REPORT (report.html)
     ===================================================================== */
  var DEFAULT_TEAM = ['#d6a93e', '#2a2b2f'];
  var DEFAULT_OPP = ['#3b3e45', '#8b9098'];
  var KIND_LABEL = { report: 'Scouting report', plan: 'Game plan', practice: 'Practice plan', note: 'Note' };
  var LEVEL_LABEL = { mens: "Men's", womens: "Women's", hs: 'High school', other: '' };

  function hex(c) {
    var s = String(c || '').trim();
    if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
  }
  function lum(h) {
    var n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }).reduce(function (a, v, i) { return a + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function contrast(a, b) {
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function inkOn(bg) { return contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111'; }
  function colorsOf(side, fallback) {
    var cs = (side && Array.isArray(side.colors) ? side.colors : []).map(hex).filter(Boolean);
    return [cs[0] || fallback[0], cs[1] || cs[0] || fallback[1]];
  }

  function reportBoot() {
    bindTheme();
    var back = $('#back-link');
    back.href = withMock('index.html');
    var id = params.get('id');
    if (!getKey()) { location.replace(withMock('index.html')); return; }
    if (!id) return reportError('No report picked', 'Open a report from your Hub.');
    api('GET', '/hub/' + encodeURIComponent(id)).then(function (r) {
      renderReport(r.item || {});
    }, function (err) {
      if (err.status === 401) { lsDel(KEY); location.replace(withMock('index.html')); return; }
      if (err.status === 404) return reportError('This item is not in your Hub', 'It may have been deleted.');
      reportError('Could not open this report', err.message, true);
    });
  }

  function reportError(title, text, retry) {
    $('#boot').hidden = true;
    var box = $('#rp-error');
    box.hidden = false;
    box.innerHTML = '<h1>' + esc(title) + '</h1><p class="muted">' + esc(text) + '</p><div class="actions">' +
      (retry ? '<button class="btn btn-primary" type="button" id="rp-retry">Try again</button> ' : '') +
      '<a class="btn" href="' + esc(withMock('index.html')) + '">Back to Hub</a></div>';
    var rb = $('#rp-retry');
    if (rb) rb.addEventListener('click', function () { location.reload(); });
  }

  function slug(s, i) {
    var b = String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return b || 'tab-' + (i + 1);
  }

  function renderReport(item) {
    var data = item.data || {};
    var title = data.title || item.title || 'Untitled';
    var tabs = Array.isArray(data.tabs) && data.tabs.length ? data.tabs : [{ name: 'Report', markdown: '' }];
    document.title = title + " | Coach's Hub";

    // Header
    var team = data.team && data.team.name ? data.team : (item.team_name ? { name: item.team_name } : null);
    var opp = data.opponent && data.opponent.name ? data.opponent : (item.opponent_name ? { name: item.opponent_name } : null);
    var head = $('#rp-head');
    var tc = colorsOf(team, DEFAULT_TEAM);
    var oc = colorsOf(opp, DEFAULT_OPP);
    head.style.setProperty('--t1', tc[0]);
    var mu = $('#matchup');
    if (!team && !opp) mu.hidden = true;
    else {
      var parts = [];
      if (team) parts.push(sideHtml('team', team.name, item.kind === 'report' || item.kind === 'plan' ? 'Us' : 'Team'));
      if (team && opp) parts.push('<div class="vs-chip" aria-hidden="true">vs</div>');
      if (opp) parts.push(sideHtml('opp', opp.name, 'Opponent'));
      mu.innerHTML = parts.join('');
      mu.classList.toggle('solo', !(team && opp));
      var sides = $all('.side', mu);
      sides.forEach(function (el) {
        var c = el.classList.contains('opp') ? oc : tc;
        el.style.setProperty('--side-bg', c[0]);
        el.style.setProperty('--side-ink', inkOn(c[0]));
        var s2 = c[1] === c[0] ? inkOn(c[0]) : c[1];
        el.style.setProperty('--side-2', s2);
        el.style.setProperty('--side-2-ink', inkOn(s2));
      });
    }
    $('#rp-title').textContent = title;
    if (data.subtitle) { $('#rp-sub').textContent = data.subtitle; $('#rp-sub').hidden = false; }
    var meta = [KIND_LABEL[item.kind] || 'Report'];
    if (data.level && LEVEL_LABEL[data.level]) meta.push(LEVEL_LABEL[data.level]);
    if (item.created_at) meta.push('Saved ' + fmtDate(item.created_at, true));
    $('#rp-meta').innerHTML = meta.map(function (m) { return '<span class="num">' + esc(m) + '</span>'; }).join('');

    // Tabs + panels
    var tablist = $('#tabs');
    var panels = $('#panels');
    var used = {};
    var ids = tabs.map(function (t, i) {
      var s = slug(t.name, i);
      while (used[s]) s += '-' + (i + 1);
      used[s] = 1;
      return s;
    });
    tablist.innerHTML = tabs.map(function (t, i) {
      return '<button class="tab" type="button" role="tab" id="tab-' + ids[i] + '" aria-controls="panel-' + ids[i] + '" aria-selected="false" tabindex="-1">' + esc(t.name || 'Tab ' + (i + 1)) + '</button>';
    }).join('');
    panels.innerHTML = tabs.map(function (t, i) {
      return '<section class="tabpanel" role="tabpanel" id="panel-' + ids[i] + '" aria-labelledby="tab-' + ids[i] + '" tabindex="0" hidden>' +
        '<h2 class="print-tab-title">' + esc(t.name || 'Tab ' + (i + 1)) + '</h2>' +
        '<div class="md">' + (String(t.markdown || '').trim() ? md.render(t.markdown) : '<p class="muted">This tab is empty.</p>') + '</div></section>';
    }).join('');
    $('.tabs-bar').hidden = tabs.length < 2;

    if (data.sources) {
      var src = $('#rp-sources');
      src.innerHTML = '<b>Sources:</b> ' + md.inline(data.sources);
      src.hidden = false;
    }

    function tabFromHash() {
      var m = /(?:^#|&)t=([^&]+)/.exec(location.hash);
      var want = m ? decodeURIComponent(m[1]) : '';
      var i = ids.indexOf(want);
      return i >= 0 ? i : 0;
    }
    var current = -1;
    function select(i, opts) {
      opts = opts || {};
      if (i < 0 || i >= tabs.length) return;
      current = i;
      $all('.tab', tablist).forEach(function (b, k) {
        var on = k === i;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      $all('.tabpanel', panels).forEach(function (p, k) { p.hidden = k !== i; });
      var btn = $all('.tab', tablist)[i];
      if (opts.focus) btn.focus();
      if (btn.scrollIntoView) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (opts.push !== false) history.replaceState(null, '', location.pathname + location.search + '#t=' + ids[i]);
      renderPager();
      if (opts.scroll) {
        var bar = $('.tabs-bar');
        var top = bar.getBoundingClientRect().top + window.scrollY - (parseInt(getComputedStyle(root).getPropertyValue('--top-h'), 10) || 60);
        if (window.scrollY > top) window.scrollTo(0, top);
      }
    }
    function renderPager() {
      var pg = $('#pager');
      if (tabs.length < 2) { pg.innerHTML = ''; return; }
      var prev = current > 0 ? '<button class="btn" type="button" data-go="' + (current - 1) + '">Previous: ' + esc(tabs[current - 1].name) + '</button>' : '<span></span>';
      var next = current < tabs.length - 1 ? '<button class="btn" type="button" data-go="' + (current + 1) + '">Next: ' + esc(tabs[current + 1].name) + '</button>' : '<span></span>';
      pg.innerHTML = prev + next;
    }
    tablist.addEventListener('click', function (e) {
      var b = e.target.closest('.tab');
      if (b) select($all('.tab', tablist).indexOf(b));
    });
    tablist.addEventListener('keydown', function (e) {
      var n = tabs.length, i = current;
      if (e.key === 'ArrowRight') i = (current + 1) % n;
      else if (e.key === 'ArrowLeft') i = (current - 1 + n) % n;
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = n - 1;
      else return;
      e.preventDefault();
      select(i, { focus: true });
    });
    $('#pager').addEventListener('click', function (e) {
      var b = e.target.closest('[data-go]');
      if (b) select(+b.getAttribute('data-go'), { scroll: true });
    });
    window.addEventListener('hashchange', function () { var i = tabFromHash(); if (i !== current) select(i, { push: false }); });

    function paintAccent() {
      var bg = getComputedStyle(document.body).backgroundColor;
      var m = /(\d+),\s*(\d+),\s*(\d+)/.exec(bg);
      var bgHex = m ? '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + (+v).toString(16)).slice(-2); }).join('') : '#121315';
      var pick = [tc[0], tc[1]].filter(function (c) { return contrast(c, bgHex) >= 3; })[0];
      var r = $('#report');
      if (pick) r.style.setProperty('--tab-accent', pick);
      else r.style.removeProperty('--tab-accent');
      r.style.setProperty('--print-accent', contrast(tc[0], '#ffffff') >= 3 ? tc[0] : '#111111');
    }
    onThemeChange.push(paintAccent);

    $('#boot').hidden = true;
    $('#report').hidden = false;
    paintAccent();
    select(tabFromHash(), { push: !!location.hash });

    var pb = $('#print-btn');
    pb.disabled = false;
    pb.addEventListener('click', function () { window.print(); });
  }

  function sideHtml(cls, name, who) {
    return '<div class="side ' + cls + '"><span class="who">' + esc(who) + '</span><span class="tname">' + esc(name) + '</span></div>';
  }

  /* ---------- start ---------- */
  function start() {
    var page = document.body.getAttribute('data-page');
    if (page === 'hub') hubBoot();
    else if (page === 'report') reportBoot();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
