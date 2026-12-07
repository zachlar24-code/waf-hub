/* WAF game dashboard: the next opponent's scout sheet plus Game mode for the bench.
   Data: GET /waf/dash (one snapshot per team, opponent and day, built by the same tools the AI uses),
   kept in localStorage so the page still works with no signal. Every in-game answer is computed here
   (engine.js = the AI's own late-game and box-score math), so it costs nothing and needs no network.
   Anything else goes to the coach's own Claude or ChatGPT (their pick, kept on this device) with the game context attached. */
(function () {
  'use strict';
  var coAIch = window.WAF || {}, E = window.WAFE, root = document.documentElement;
  var KEY = 'waf_key', SNAP = 'waf_dash_snap', GAME = 'waf_dash_game', THEME = 'waf_theme';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* full or private */ } }
  function $(s, el) { return (el || document).querySelector(s); }
  function $all(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f1(v) { return v == null || isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1); }
  function f2(v) { return v == null || isNaN(v) ? '–' : (Math.round(v * 100) / 100).toFixed(2); }
  function pc(v) { return v == null || isNaN(v) ? '–' : Math.round(v) + '%'; }
  function icon(id) { return '<svg class="icon" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 2200); }

  /* names: "Jr., Lateef Patrick" -> "Lateef Patrick Jr."; match ignores punctuation and suffixes */
  function nm(s) { s = String(s || '').trim(); var m = s.match(/^(Jr\.?|Sr\.?|II|III|IV),\s*(.+)$/i); return m ? m[2] + ' ' + m[1] : s; }
  function nkey(s) { return nm(s).toLowerCase().replace(/[^a-z ]/g, '').replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/\s+/g, ' ').trim(); }

  /* ---------- theme ---------- */
  function setTheme(t) { root.setAttribute('data-theme', t); lsSet(THEME, t); var b = $('[data-theme-toggle]'); if (b) { b.innerHTML = icon(t === 'dark' ? 'i-sun' : 'i-moon'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); } }
  setTheme(lsGet(THEME) === 'light' ? 'light' : 'dark');

  /* ---------- data ---------- */
  var D = null, G = null, ans = { scout: '', game: '' }, activeQ = { scout: '', game: '' };
  function qs(name) { return new URLSearchParams(location.search).get(name) || ''; }

  function load(refresh) {
    var key = (lsGet(KEY) || '').trim();
    if (!key) return renderSignedOut();
    if (qs('chart')) return startManual();
    var p = [];
    if (qs('opp')) p.push('opp=' + encodeURIComponent(qs('opp')));
    if (qs('team')) p.push('team=' + encodeURIComponent(qs('team')));
    if (refresh) p.push('refresh=1');
    var url = String(WAF.api).replace(/\/+$/, '') + '/dash' + (p.length ? '?' + p.join('&') : '');
    var fresh = $('#fresh'); if (refresh) fresh.textContent = 'Updating…';
    return fetch(url, { headers: { 'x-waf-key': key, Accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { if (r.status === 401) throw { auth: true, msg: j.error }; if (!r.ok) throw { msg: j.error || 'Server error' }; return j; }); })
      .then(function (j) { if (j.need_team) return startManual(); j.offline = false; lsSet(SNAP + ':' + (qs('opp') || 'next'), JSON.stringify(j)); start(j); })
      .catch(function (e) {
        if (e && e.auth) return renderSignedOut(e.msg);
        var c = lsGet(SNAP + ':' + (qs('opp') || 'next'));
        if (c) { var j = JSON.parse(c); j.offline = true; start(j); return; }
        $('#dz-root').innerHTML = '<div class="dz-note">' + icon('i-plug') + '<div><b>Could not load the dashboard.</b> Check your connection and reload. Once it loads, it keeps working with no signal.</div></div>';
      });
  }

  /* ---------- no database team (high school, most small schools): the coach's own numbers and charting ---------- */
  var MAN = 'waf_dash_manual';
  function startManual() {
    var m = JSON.parse(lsGet(MAN) || 'null');
    if (!m) {
      var key = (lsGet(KEY) || '').trim();
      fetch(String(WAF.api).replace(/\/+$/, '') + '/profile', { headers: { 'x-waf-key': key, Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) { setupForm((j && j.profile) || {}); }, function () { setupForm({}); });
      return;
    }
    var started = false, go = function (rows) {
      var us = side(m.us, m.our_ft, m.our_3p, rows), th = side(m.them, m.their_ft, m.their_3p, rows);
      if (started) { D.us = us; D.them = th; return render(); }
      started = true;
      start({ manual: true, built: new Date().toISOString(), day: new Date().toISOString().slice(0, 10), level: m.level, noShotClock: m.level === 'high_school' && m.sc === 'none', g: m.level === 'college_women' ? 'womens' : 'mens', upcoming: [], us: us, them: th, league: {} });
    };
    var cached = JSON.parse(lsGet(STATS) || '[]');
    go(cached);
    fetch(String(WAF.api).replace(/\/+$/, '') + '/stats?full=1', { headers: { 'x-waf-key': (lsGet(KEY) || '').trim(), Accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (!j || !j.stats) return; var s = JSON.stringify(j.stats); if (s !== JSON.stringify(cached)) { lsSet(STATS, s); go(j.stats); } }, function () { /* offline: the cached copy stands */ });
  }
  // one side of a manual game: what the coach typed wins; otherwise their saved box scores (Your stats page)
  var STATS = 'waf_dash_stats';
  function side(name, ft, p3, rows) {
    var a = window.WAFImport && rows.length ? WAFImport.aggregate(rows, name) : null, T = (a && a.totals) || {}, r = {}, src = [];
    if (+ft) { r.ft = +ft / 100; src.push('FT% you entered'); } else if ((T.fta || 0) >= 20) r.ft = T.ftm / T.fta;
    if (+p3) { r.p3 = +p3 / 100; src.push('3PT% you entered'); } else if ((T.tpa || 0) >= 20) r.p3 = T.tpm / T.tpa;
    var f2a = (T.fga || 0) - (T.tpa || 0); if (f2a >= 40) r.p2 = ((T.fgm || 0) - (T.tpm || 0)) / f2a;
    var ps = a ? a.players.filter(function (p) { return (p.fta || 0) >= 8; }).map(function (p) { return { num: p.num || '', name: p.name || '', ft: Math.round((100 * p.ftm) / p.fta) }; }).sort(function (x, y) { return x.ft - y.ft; }) : [];
    if (ps.length) r.ftShooters = ps;
    if (a) src.push(a.from + ' saved');
    return { name: name, rates: Object.keys(r).length ? r : null, stats: a, src: src.join(', ') };
  }
  function setupForm(p, cur) {
    cur = cur || JSON.parse(lsGet(MAN) || 'null') || {};
    var f = function (n, label, v, hint) { return '<label class="dz-field"><span>' + label + '</span><input name="' + n + '" value="' + esc(v || '') + '"' + (hint ? ' inputmode="decimal" placeholder="' + hint + '"' : '') + '></label>'; };
    var lv = cur.level || (/high|hs|varsity/i.test(String(p.level || p.division || '')) ? 'high_school' : 'high_school');
    $('#fresh').textContent = '';
    $('#dz-root').innerHTML = '<section class="dz-sec dz-setup"><h2>Set up tonight\'s game</h2><p class="sub">Your team is not in coAIch\'s college database, so tonight runs on your numbers and what you chart. Every tap in Game mode is saved with the clock and score, and becomes your own play-by-play.</p>' +
      '<form id="setup"><div class="dz-fields">' + f('us', 'Your team', cur.us || p.team_name) + f('them', 'Opponent', cur.them || p.next_opponent) +
      '<label class="dz-field"><span>Level</span><select name="level">' + [['high_school', 'High school'], ['college_men', 'College men'], ['college_women', 'College women']].map(function (o) { return '<option value="' + o[0] + '"' + (lv === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
      (lv === 'high_school' ? '<div class="dz-fields dz-mt"><label class="dz-field"><span>Shot clock</span><select name="sc"><option value="35"' + (cur.sc !== 'none' ? ' selected' : '') + '>35 seconds</option><option value="none"' + (cur.sc === 'none' ? ' selected' : '') + '>None</option></select></label></div>' : '') +
      '<p class="dz-small dz-mt">Season shooting. Leave these blank if you saved box scores on <a href="stats.html">Your stats</a>: coAIch adds them up. Optional, but late-game calls are much better with numbers.</p><div class="dz-fields">' +
      f('our_ft', 'Our FT%', cur.our_ft, 'e.g. 64') + f('our_3p', 'Our 3PT%', cur.our_3p, 'e.g. 31') + f('their_ft', 'Their FT%', cur.their_ft, 'e.g. 60') + f('their_3p', 'Their 3PT%', cur.their_3p, 'e.g. 29') + '</div>' +
      '<div class="dz-box-bar"><button class="btn btn-primary" type="submit">Start</button></div></form></section>';
  }
  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'setup') return; e.preventDefault();
    var fd = new FormData(e.target), o = {}; fd.forEach(function (v, k) { o[k] = String(v).trim().slice(0, 60); });
    if (!o.us || !o.them) return toast('Add both team names');
    lsSet(MAN, JSON.stringify(o)); $('body').setAttribute('data-mode', 'game'); startManual();
  });

  /* a charted game, saved to the Hub as a note the coach's AI can read (hub_items) */
  function chartMarkdown() {
    var U = teamName(D.us, 'Us'), T = teamName(D.them, 'Them');
    var o = E.clipboard({ level: D.level, period: G.per, clock: G.clock, us: { name: U, score: G.us, fouls: G.fu, players: [boxFor('us')] }, th: { name: T, score: G.th, fouls: G.ft, players: [boxFor('th')] } });
    var a = o.box.us.totals, b = o.box.them.totals, row = function (l, k) { return '| ' + l + ' | ' + (a[k] == null ? '–' : a[k]) + ' | ' + (b[k] == null ? '–' : b[k]) + ' |'; };
    var sum = '**' + U + ' ' + G.us + ', ' + T + ' ' + G.th + '** (' + G.per + ' ' + G.clock + ' when saved)\n\n| | ' + U + ' | ' + T + ' |\n|---|---|---|\n' +
      [['Points a trip', 'points_per_possession'], ['eFG%', 'efg_pct'], ['FG', 'fg'], ['3PT', 'three'], ['FT', 'ft'], ['Turnover %', 'turnover_pct'], ['Off. rebound %', 'oreb_pct'], ['Turnovers', 'turnovers'], ['Fouls', 'fouls']].map(function (r) { return row(r[0], r[1]); }).join('\n') +
      ((o.suggestions || []).length ? '\n\n' + o.suggestions.map(function (s) { return '- **' + s.call + '.** ' + s.why; }).join('\n') : '');
    var lab = function (ev) { var who = ev.sd === 'us' ? U : T; if (ev.t === 'pts') return who + (ev.n > 0 ? ' +' : ' ') + ev.n + ' (score fix)'; if (ev.t === 'foul') return who + ' team foul ' + (ev.n > 0 ? '+1' : '-1'); var s = STATS.filter(function (x) { return x[0] === ev.k; })[0]; return who + ' ' + (s ? s[1].toLowerCase() : ev.k); };
    var pbp = '| Period | Clock | Event | Score |\n|---|---|---|---|\n' + G.log.map(function (ev) { return '| ' + (ev.per || '') + ' | ' + (ev.clock || '') + ' | ' + lab(ev) + ' | ' + (ev.score || '') + ' |'; }).join('\n');
    var data = '```json\n' + JSON.stringify({ waf_chart: 1, level: D.level, us: U, them: T, final: [G.us, G.th], period: G.per, clock: G.clock, events: G.log }) + '\n```';
    return { title: 'Charted game: ' + U + ' vs ' + T + ' (' + D.day + ')', tabs: [{ name: 'Summary', markdown: sum }, { name: 'Play-by-play', markdown: pbp || '_No events._' }, { name: 'Data', markdown: 'Every tap from the game, for your AI to add up across games.\n\n' + data }] };
  }
  function saveChart(btn) {
    var key = (lsGet(KEY) || '').trim(), m = chartMarkdown();
    btn.disabled = true;
    fetch(String(WAF.api).replace(/\/+$/, '') + '/hub', { method: 'POST', headers: { 'x-waf-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ kind: 'note', title: m.title, data: { title: m.title, tabs: m.tabs } }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); })
      .then(function (j) { toast('Saved to your Hub'); btn.disabled = false; G.saved = j.id; saveGame(); if (D.manual) saveChartStats(key); }, function (e) { btn.disabled = false; toast((e && e.error) || 'Could not save. It stays on this device; try again with signal.'); });
  }
  // the charted game as two box scores (team lines), so the next game's numbers include it
  function saveChartStats(key) {
    var U = teamName(D.us, 'Us'), T = teamName(D.them, 'Them'), url = String(WAF.api).replace(/\/+$/, '') + '/stats';
    var one = function (sd, team, opp, pts) {
      var b = boxFor(sd); b.name = 'Team'; delete b.player; b.pts = pts;
      var evs = G.log.filter(function (e) { return e.sd === sd && e.t === 'stat'; }).map(function (e) { return { t: 'stat', sd: sd, k: e.k, per: e.per, clock: e.clock, score: e.score }; });
      return fetch(url, { method: 'POST', headers: { 'x-waf-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ kind: 'game', side: sd === 'us' ? 'us' : 'opp', team: team, opponent: opp, game_date: D.day, source: 'charted', level: D.level, final: [G.us, G.th], players: [b], events: evs }) }).then(function (r) { return r.json(); });
    };
    // saving again replaces the earlier copy of this game
    (G.statIds || []).forEach(function (id) { if (id) fetch(url + '/' + encodeURIComponent(id), { method: 'DELETE', headers: { 'x-waf-key': key } }); });
    Promise.all([one('us', U, T, G.us), one('th', T, U, G.th)]).then(function (r) { G.statIds = r.map(function (x) { return x.id; }); saveGame(); }, function () { /* the Hub note is saved; box scores can be added on Your stats */ });
  }
  function renderSignedOut(msg) {
    $('#dz-root').innerHTML = '<section class="dz-sec dz-narrow"><h2>Open your Hub first</h2><p class="sub">' + esc(msg || 'The dashboard uses your season pass key.') + '</p><a class="btn btn-primary" href="index.html">Go to your Hub</a></section>';
  }

  function start(j) {
    D = j;
    var gk = GAME + ':' + [D.us && (D.us.id || D.us.name), D.them && (D.them.id || D.them.name), D.day].join('|');
    G = JSON.parse(lsGet(gk) || 'null') || newGame();
    G.key = gk;
    var f = $('#fresh');
    var t = new Date(D.built); var hh = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    f.textContent = (D.offline ? 'Offline · data from ' : 'Updated ') + t.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + hh;
    f.classList.toggle('is-off', !!D.offline);
    render();
  }
  function newGame() {
    var w = D.level !== 'college_men';
    return { us: 0, th: 0, per: w ? 'Q1' : '1H', clock: D.level === 'high_school' ? '8:00' : w ? '10:00' : '20:00', sc: D.noShotClock ? 'none' : D.level === 'high_school' ? 35 : 30, ball: 'us', fu: 0, ft: 0, box: { us: {}, th: {} }, log: [] };
  }
  function saveGame() { lsSet(G.key, JSON.stringify(G)); }

  /* ---------- derived facts ---------- */
  function roster(side) { var s = {}; ((side && side.report && side.report.players) || []).forEach(function (p) { s[nkey(p.name)] = p; }); return s; }
  function onRoster(side, name) { return !!roster(side)[nkey(name)]; }
  function sit(side, sc) { return side && side.sit && side.sit[sc]; }
  function lg(sc) { return D.league && D.league[sc]; }
  function ppp(x) { return x && (x.points_per_play != null ? x.points_per_play : null); }
  function takers(side, sc, n) {
    var s = sit(side, sc); return ((s && s.who_takes_them) || []).slice(0, n || 3).map(function (w) {
      var here = onRoster(side, w.player);
      return { name: nm(w.player), num: w.num, share: w.share_pct, plays: w.plays, ppp: w.outcomes && w.outcomes.points_per_play, type: w.season_profile && w.season_profile.type, gone: !here };
    });
  }
  function whoLine(list) {
    if (!list.length) return '';
    return list.map(function (w) { return '<span class="' + (w.gone ? 'dz-gone' : '') + '"><b>' + (w.num ? '#' + esc(w.num) + ' ' : '') + esc(w.name) + '</b> ' + pc(w.share) + (w.gone ? ' (not on this roster)' : '') + '</span>'; }).join(' · ');
  }
  function ftShooters(side, worst) {
    var r = side && side.rates && side.rates.ftShooters || [];
    var list = r.filter(function (p) { return onRoster(side, p.name); });
    list.sort(function (a, b) { return worst ? a.ft - b.ft : b.ft - a.ft; });
    return list;
  }
  function mixText(m) {
    if (!m) return '';
    var L = [['rim', 'rim'], ['three', 'three'], ['mid_range', 'mid-range'], ['free_throw_trip', 'FT trip'], ['turnover', 'turnover']];
    return L.filter(function (x) { return m[x[0]] > 0; }).sort(function (a, b) { return m[b[0]] - m[a[0]]; }).map(function (x) { return x[1] + ' ' + pc(m[x[0]]); }).join(' · ');
  }

  /* ---------- scouting keys: plain statements from the data ---------- */
  function keys() {
    var T = D.them, K = [];
    if (!T || !T.report || T.report.error) return K;
    var R = T.report, sd = R.shot_diet_offense || {}, off = R.offense || {}, def = R.defense_opponents || {};
    var top = (R.players || []).slice().sort(function (a, b) { return b.ppg - a.ppg; })[0];
    if (top) K.push(['Stop ' + (top.num ? '#' + top.num + ' ' : '') + nm(top.name), f1(top.ppg) + ' points a game in ' + f1(top.mpg) + ' minutes, ' + f1(top.ts) + '% true shooting, threes ' + top.three + ', free throws ' + top.ft + '.']);
    if (sd.shots) K.push([sd.three_share >= 40 ? 'They live behind the arc' : sd.rim_share >= 42 ? 'They attack the rim' : 'Balanced shot diet', 'Rim ' + pc(sd.rim_share) + ' of shots (' + pc(sd.rim_fg) + ' FG), three ' + pc(sd.three_share) + ' (' + pc(sd.three_fg) + '), mid-range ' + pc(sd.mid_share) + ' (' + pc(sd.mid_fg) + ').']);
    var at = sit(T, 'after_timeout'), atl = lg('after_timeout');
    if (at && at.team && at.team.plays >= 15 && atl) {
      var d = ppp(at.team) - (ppp(atl) || 0.8);
      K.push([d > 0.05 ? 'Be ready after their timeouts' : 'Their after-timeout plays are below average', f2(ppp(at.team)) + ' points a play on ' + at.team.plays + ' plays, against ' + f2(ppp(atl)) + ' across college. Mix: ' + mixText(at.team.mix_pct) + '.']);
    }
    if (off.tov_pct != null) K.push(['Possessions', 'They turn it over on ' + pc(off.tov_pct) + ' of trips and get ' + pc(off.oreb_pct) + ' of their misses back. Opponents turn it over ' + pc(def.tov_pct) + ' against them.']);
    var w = ftShooters(T, true).slice(0, 2);
    if (w.length) K.push(['Late, foul ' + w.map(function (p) { return '#' + p.num + ' ' + nm(p.name); }).join(' or '), w.map(function (p) { return nm(p.name) + ' ' + f1(p.ft) + '% (' + p.raw + ' this season, blended with last)'; }).join('; ') + '.']);
    return K.slice(0, 5);
  }

  /* ---------- questions: computed answers ---------- */
  var SCOUT_Q = [
    ['last', 'Who takes their last shot?'], ['ato', 'What do they do after timeouts?'], ['foulwho', 'Who do we foul late?'],
    ['foulup', 'Do they foul up 3?'], ['close', 'Who has the ball in a close game?'], ['ours', 'Who takes our last shot?']
  ];
  var GAME_Q = [
    ['up3_defense', 'Up 3: foul?'], ['down2_last', 'Down 2: go for 2 or 3?'], ['down3_last', 'Down 3, last shot'],
    ['trailing_late', 'Behind: start fouling?'], ['leading_late', 'Protect the lead'], ['two_for_one', '2-for-1?']
  ];
  function teamName(side, d) { return (side && side.name) || d; }
  function answerScout(id) {
    var T = D.them, U = D.us, o = { call: '', why: [], nums: [], q: '' };
    var them = teamName(T, 'They');
    if (id === 'last' || id === 'close' || id === 'ato') {
      var sc = id === 'last' ? 'last_shot' : id === 'close' ? 'late_close' : 'after_timeout', s = sit(T, sc), l = lg(sc);
      o.q = SCOUT_Q.filter(function (x) { return x[0] === id; })[0][1];
      if (!s || !s.team || !s.team.plays) { o.call = 'No ' + (id === 'ato' ? 'after-timeout' : 'late-game') + ' plays stored for ' + them + ' yet.'; return o; }
      var tk = takers(T, sc, 4).filter(function (w) { return !w.gone; }), first = tk[0];
      o.call = id === 'ato' ? them + ' score ' + f2(ppp(s.team)) + ' points a play after timeouts (' + f2(ppp(l)) + ' across college). Most common: ' + mixText(s.team.mix_pct).split(' · ').slice(0, 2).join(', ') + '.'
        : first ? 'Expect #' + first.num + ' ' + first.name + (first.type ? ', a ' + first.type + ',' : '') + ' to take it: ' + pc(first.share) + ' of these plays.' : 'No clear go-to player on the current roster.';
      o.why.push(s.meaning + ': ' + s.team.plays + ' plays in ' + s.games_with_data + ' games.');
      o.why.push('Mix: ' + mixText(s.team.mix_pct) + '. FG ' + pc(s.team.fg_pct && s.team.fg_pct.all) + ', rim ' + pc(s.team.fg_pct && s.team.fg_pct.rim) + ', three ' + pc(s.team.fg_pct && s.team.fg_pct.three) + '.');
      if (tk.length) o.why.push('Who: ' + tk.map(function (w) { return '#' + w.num + ' ' + w.name + ' ' + pc(w.share) + ' (' + f2(w.ppp) + ' a play)'; }).join(', ') + '.');
      var gone = takers(T, sc, 6).filter(function (w) { return w.gone; });
      if (gone.length) o.why.push('Left off (not on this season\'s roster): ' + gone.map(function (w) { return w.name; }).join(', ') + '.');
      if (s.sample_note) o.why.push(s.sample_note);
      o.nums = [['Points a play', f2(ppp(s.team))], ['College', f2(ppp(l))], ['Plays', s.team.plays]];
      return o;
    }
    if (id === 'foulwho') {
      o.q = 'Who do we foul late?';
      var w = ftShooters(T, true);
      if (!w.length) { o.call = 'Not enough free throws on file for ' + them + '\'s current players.'; return o; }
      o.call = 'Foul ' + w.slice(0, 2).map(function (p) { return '#' + p.num + ' ' + nm(p.name) + ' (' + f1(p.ft) + '%)'; }).join(', then ') + '.';
      o.why.push('Free-throw rates blend this season with last season and lean toward the team rate when attempts are few.');
      o.why.push('Avoid: ' + ftShooters(T, false).slice(0, 2).map(function (p) { return '#' + p.num + ' ' + nm(p.name) + ' ' + f1(p.ft) + '%'; }).join(', ') + '.');
      var lf = sit(T, 'late_free_throws'); if (lf && lf.team && lf.team.plays) o.why.push('Late and close they shoot ' + pc(lf.team.ft_pct) + ' on ' + lf.team.plays + ' trips.');
      o.nums = w.slice(0, 4).map(function (p) { return ['#' + p.num + ' ' + nm(p.name).split(' ').slice(-1)[0], f1(p.ft) + '% (' + p.raw + ')']; });
      return o;
    }
    if (id === 'foulup') {
      o.q = 'Do they foul up 3?';
      var fu = sit(T, 'foul_when_up'), lf2 = lg('foul_when_up');
      var n = fu && fu.team ? fu.team.count : 0, per = fu && fu.team ? fu.team.per_game : 0;
      o.call = n >= 4 && per > (lf2 ? lf2.per_team_game * 1.5 : 0.04) ? them + ' do foul when up late. Have the intentional-miss play ready.' : them + ' rarely foul when up 1-3 late (' + n + ' time' + (n === 1 ? '' : 's') + ' in ' + ((fu && fu.games_with_data) || 0) + ' games). Expect them to defend the three.';
      o.why.push('College teams do it about ' + (lf2 ? lf2.per_team_game : '–') + ' times a game.');
      var fd = sit(T, 'fouling_when_down'); if (fd && fd.team) o.why.push('When behind in the last minute they foul ' + fd.team.per_game + ' times a game (' + fd.team.count + ' total).');
      if (fu && fu.sample_note) o.why.push(fu.sample_note);
      return o;
    }
    if (id === 'ours') {
      o.q = 'Who takes our last shot?';
      var tk2 = takers(U, 'late_close', 4).filter(function (w) { return !w.gone; }), ls = sit(U, 'last_shot');
      o.call = tk2.length ? '#' + tk2[0].num + ' ' + tk2[0].name + ' has it most late and close (' + pc(tk2[0].share) + ', ' + f2(tk2[0].ppp) + ' a play).' : 'Not enough late-game plays on file for your team yet.';
      if (tk2.length > 1) o.why.push('Next: ' + tk2.slice(1).map(function (w) { return '#' + w.num + ' ' + w.name + ' ' + pc(w.share) + ' (' + f2(w.ppp) + ')'; }).join(', ') + '.');
      if (ls && ls.team && ls.team.plays) o.why.push('Your last-shot plays: ' + f2(ppp(ls.team)) + ' a play on ' + ls.team.plays + ' (college ' + f2(ppp(lg('last_shot'))) + ').');
      var best = ftShooters(U, false).slice(0, 3); if (best.length) o.why.push('Best free-throw shooters to inbound to: ' + best.map(function (p) { return '#' + p.num + ' ' + nm(p.name) + ' ' + f1(p.ft) + '%'; }).join(', ') + '.');
      return o;
    }
    return o;
  }
  function secs(c) { var m = String(c || '').match(/^(\d+):(\d{1,2})$/); return m ? +m[1] * 60 + +m[2] : (+c || 0); }

  /* ---------- what is going on right now ---------- */
  function lastPeriod() { return /^(2H|Q4|OT)/.test(G.per); }
  function bonusFor(fouls) { var w = D.level !== 'college_men'; return w ? (fouls >= 5 ? 'two shots' : '') : (fouls >= 10 ? 'double bonus' : fouls >= 7 ? 'one-and-one' : ''); }
  // which late-game calls fit the scoreboard, best first
  function relevant() {
    var m = G.us - G.th, s = secs(G.clock), late = lastPeriod(), us = G.ball === 'us', L = [];
    if (late && s <= 25 && m === 3 && !us) L.push('up3_defense');
    if (late && s <= 40 && m === -2 && us) L.push('down2_last');
    if (late && s <= 40 && m === -3 && us) L.push('down3_last');
    if (late && s <= 240 && m < 0 && (m <= -4 || !us)) L.push('trailing_late');
    if (late && s <= 240 && m > 0) L.push('leading_late');
    if (us && s >= 28 && s <= 60 && G.sc !== 'none') L.push('two_for_one');
    if (D.manual) return L;
    // tendencies that matter for the next possession
    if (late && s <= 60 && Math.abs(m) <= 3 && !us) L.push('last');
    if (late && s <= 60 && m < 0) L.push('foulwho');
    if (late && s <= 60 && Math.abs(m) <= 3 && us) L.push('ours');
    if (late && s <= 30 && m >= -3 && m < 0 && us) L.push('foulup');
    return L;
  }
  function nowLine() {
    var m = G.us - G.th, b = [];
    b.push(G.per + ' ' + G.clock);
    b.push(m === 0 ? 'tied' : (m > 0 ? 'up ' + m : 'down ' + -m));
    b.push(G.ball === 'us' ? 'our ball' : 'their ball');
    var ub = bonusFor(G.ft), tb = bonusFor(G.fu);
    if (ub) b.push('we shoot ' + ub); if (tb) b.push('they shoot ' + tb);
    return b.join(' · ');
  }
  // tonight's shooting, blended into the season rate (a hot or cold night moves it, a few shots barely do)
  function tonight(sd) {
    var b = (G.box && G.box[sd]) || {}, z = function (k) { return b[k] || 0; };
    return { p3: [z('tpm'), z('tpm') + z('tpa')], ft: [z('ftm'), z('ftm') + z('fta')], p2: [z('fgm'), z('fgm') + z('fga')] };
  }
  function liveRates(side, sd) {
    var base = side && side.rates, t = tonight(sd), K = { p3: 40, ft: 25, p2: 50 }, P = { p3: 0.34, ft: 0.71, p2: 0.51 }, out = base ? JSON.parse(JSON.stringify(base)) : null, notes = [];
    ['p3', 'ft', 'p2'].forEach(function (k) {
      var m = t[k][0], a = t[k][1]; if (a < 3) return;
      out = out || {}; var prior = out[k] != null ? out[k] : P[k];
      out[k] = (m + K[k] * prior) / (a + K[k]);
      notes.push({ p3: '3PT', ft: 'FT', p2: '2PT' }[k] + ' ' + m + '-' + a);
    });
    return { r: out, note: notes.join(', ') };
  }
  function lcFirst(s) { var m = String(s).match(/^[A-Z][A-Z']+(?: [A-Z][A-Z']+)*\b/); return m ? m[0].toLowerCase() + s.slice(m[0].length) : s.charAt(0).toLowerCase() + s.slice(1); }
  function answerGame(id) {
    var margin = G.us - G.th, sec = secs(G.clock), dflt = { up3_defense: 3, down2_last: -2, down3_last: -3, trailing_late: -6, leading_late: 4, two_for_one: 0 }[id];
    var fits = id === 'up3_defense' ? margin === 3 : id === 'down2_last' ? margin === -2 : id === 'down3_last' ? margin === -3 : id === 'trailing_late' ? margin < 0 : id === 'leading_late' ? margin > 0 : true;
    var m = fits ? margin : dflt, U = liveRates(D.us, 'us'), T = liveRates(D.them, 'th');
    var a = E.analyze({ situation: id, margin: m, seconds: sec, shot_clock: G.sc === 'none' ? sec + 60 : (+G.sc || 30), level: D.level, fouls: G.fu, period: G.per, our_ball: G.ball === 'us' }, U.r, T.r);
    var generic = function (s) { return D.manual ? String(s).replace(/D-I averages/g, 'general averages') : s; };
    var o = { q: GAME_Q.filter(function (x) { return x[0] === id; })[0][1], call: generic(a.call), why: a.why.map(generic), nums: [] };
    // the engine plans the whole ending; the coach needs this possession first
    if (id === 'trailing_late' && G.ball === 'us') o.call = 'Score fast on this trip: rim attack or an open three, no clock burned. Then, when they have it: ' + lcFirst(o.call);
    if (id === 'leading_late' && G.ball === 'th') o.call = 'Get a stop without fouling a shooter; no open threes. With the ball back: ' + lcFirst(o.call);
    o.why.unshift(fits ? 'Scoreboard: ' + nowLine() + '.' : 'Scoreboard says ' + nowLine() + ', so this is the call for ' + (m > 0 ? 'up ' + m : 'down ' + -m) + ' with ' + G.clock + ' left, ahead of time.');
    if (G.sc === 'none') {
      o.call = o.call.replace(/a shot-clock violation is fine/, 'with no shot clock, hold it and make them foul you');
      if (id === 'trailing_late') o.why.splice(1, 0, 'No shot clock: they can hold the ball, so fouling is how you get it back.');
    }
    if (!lastPeriod() && id !== 'two_for_one') o.why.splice(1, 0, 'This is an end-of-game call; it is ' + G.per + ' now.');
    Object.keys(a.numbers || {}).slice(0, 6).forEach(function (k) { o.nums.push([k.replace(/_pct$/, ' %').replace(/_/g, ' '), a.numbers[k]]); });
    o.foot = 'Numbers: ' + generic(a.used.us) + (U.note ? ' + tonight (' + U.note + ')' : '') + ' for you, ' + generic(a.used.them) + (T.note ? ' + tonight (' + T.note + ')' : '') + ' for them.';
    return o;
  }
  function claudePrompt(q) {
    var us = teamName(D.us, 'my team'), th = teamName(D.them, 'the opponent'), live = $('body').getAttribute('data-mode') === 'game';
    var ctx = 'Use the coAIch tools. I coach ' + us + '; ' + (D.them ? 'next opponent ' + th + (D.them.id ? ' (team_id ' + D.them.id + ')' : '') : 'no opponent picked') + (D.us && D.us.id ? ', our team_id ' + D.us.id : '') + ', league ' + D.g + '.';
    if (live) ctx += ' LIVE GAME: ' + G.per + ' ' + G.clock + ', ' + us + ' ' + G.us + ' - ' + th + ' ' + G.th + ', ' + (G.ball === 'us' ? 'our' : 'their') + ' ball, shot clock ' + G.sc + ', team fouls us ' + G.fu + ' them ' + G.ft + '. Answer in 3 short lines.';
    return ctx + '\n\n' + q;
  }
  // which assistant the coach uses: Claude or ChatGPT, both with the same WAF tools
  function ai() { return lsGet('waf_ai') === 'chatgpt' ? 'chatgpt' : 'claude'; }
  // the WAF GPT (it has the WAF tools); plain ChatGPT until its link is set
  function gptBase() { var u = lsGet('waf_gpt_url') || ''; return /^https:\/\/chatgpt\.com\//.test(u) ? u.replace(/[?#].*$/, '') : 'https://chatgpt.com/'; }
  function aiName() { return ai() === 'chatgpt' ? 'ChatGPT' : 'Claude'; }
  function askClaude(q) {
    var p = claudePrompt(q), name = aiName();
    var done = function () { toast('Question copied. Opening ' + name); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(p).then(done, done); else done();
    window.open((ai() === 'chatgpt' ? gptBase() + '?q=' : 'https://claude.ai/new?q=') + encodeURIComponent(p), '_blank', 'noopener');
  }
  function ansHTML(o) {
    if (!o) return '';
    return '<div class="dz-call">' + esc(o.call) + '</div>' + (o.why.length ? '<ul>' + o.why.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' : '') +
      (o.nums && o.nums.length ? '<div class="dz-nums">' + o.nums.map(function (n) { return '<span>' + esc(n[0]) + ' <b>' + esc(n[1]) + '</b></span>'; }).join('') + '</div>' : '') +
      '<div class="dz-ans-foot"><small>' + esc(o.foot || 'From coAIch play-by-play and box scores, updated daily.') + '</small><button type="button" class="btn btn-sm" data-claude="' + esc(o.q) + '">' + icon('i-chat') + 'Ask ' + aiName() + ' for more</button></div>';
  }

  /* ---------- render ---------- */
  function bar(v, l, max) {
    var w = Math.max(0, Math.min(100, (v / max) * 100)), t = l != null ? Math.max(0, Math.min(100, (l / max) * 100)) : null;
    return '<div class="dz-bar" role="img" aria-label="' + f2(v) + ' points a play' + (l != null ? ', college ' + f2(l) : '') + '"><i data-w="' + w + '"></i>' + (t != null ? '<u data-l="' + t + '" title="College ' + f2(l) + '"></u>' : '') + '</div>';
  }
  function sitRows(side, list) {
    var rows = list.map(function (x) {
      var s = sit(side, x[0]), l = lg(x[0]);
      if (!s || !s.team || !s.team.plays) return '<div class="dz-sit-row"><div class="dz-sit-top"><b>' + esc(x[1]) + '</b><small>no plays yet</small></div></div>';
      var v = ppp(s.team), lv = ppp(l);
      return '<div class="dz-sit-row"><div class="dz-sit-top"><b>' + esc(x[1]) + '</b><small>' + s.team.plays + ' plays' + (s.sample_note ? ' · small sample' : '') + '</small></div>' + bar(v, lv, 1.6) +
        '<div class="dz-bar-cap"><span><span class="dz-bar-val">' + f2(v) + '</span> a play</span><span>college ' + f2(lv) + '</span></div>' +
        '<div class="dz-who">' + esc(mixText(s.team.mix_pct)) + '</div>' + (takers(side, x[0], 3).length ? '<div class="dz-who">' + whoLine(takers(side, x[0], 3)) + '</div>' : '') + '</div>';
    });
    return '<div class="dz-sit">' + rows.join('') + '</div>';
  }
  function playerTable(side) {
    var P = ((side.report && side.report.players) || []).slice().sort(function (a, b) { return b.mpg - a.mpg; }).slice(0, 11);
    var types = {};
    Object.keys(side.sit || {}).forEach(function (k) { ((side.sit[k] && side.sit[k].who_takes_them) || []).forEach(function (w) { if (w.season_profile && !types[nkey(w.player)]) types[nkey(w.player)] = w.season_profile.type; }); });
    return '<div class="dz-tw"><table><thead><tr><th>Player</th><th class="n">Min</th><th class="n">Pts</th><th class="n dz-hide-sm">Reb</th><th class="n dz-hide-sm">Ast</th><th class="n">3PT</th><th class="n">FT</th><th class="n dz-hide-sm">TS%</th></tr></thead><tbody>' +
      P.map(function (p) {
        return '<tr><td><span class="jr">' + (p.num ? '#' + esc(p.num) : '') + '</span>' + esc(nm(p.name)) + (types[nkey(p.name)] ? '<span class="pt">' + esc(types[nkey(p.name)]) + '</span>' : '') + '</td><td class="n">' + f1(p.mpg) + '</td><td class="n">' + f1(p.ppg) + '</td><td class="n dz-hide-sm">' + f1(p.rpg) + '</td><td class="n dz-hide-sm">' + f1(p.apg) + '</td><td class="n">' + esc(String(p.three || '').replace(/ \(.*/, '')) + '<span class="pt">' + esc((String(p.three || '').match(/\((.*)\)/) || [])[1] || '') + '</span></td><td class="n">' + esc(String(p.ft || '').replace(/ \(.*/, '')) + '<span class="pt">' + esc((String(p.ft || '').match(/\((.*)\)/) || [])[1] || '') + '</span></td><td class="n dz-hide-sm">' + f1(p.ts) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function qButtons(list, mode) {
    return '<div class="dz-qs">' + list.map(function (q) { return '<button type="button" class="dz-q" data-q="' + q[0] + '" data-qmode="' + mode + '" aria-pressed="' + (activeQ[mode] === q[0]) + '">' + esc(q[1]) + '</button>'; }).join('') + '</div>';
  }
  function askBox(mode) {
    return '<form class="dz-ask" data-ask="' + mode + '"><input name="q" placeholder="Anything else? It goes to your ' + aiName() + ' with the game attached" aria-label="Ask ' + aiName() + '"><select data-ai aria-label="Your assistant"><option value="claude"' + (ai() === 'claude' ? ' selected' : '') + '>Claude</option><option value="chatgpt"' + (ai() === 'chatgpt' ? ' selected' : '') + '>ChatGPT</option></select><button class="btn" type="submit">' + icon('i-chat') + 'Ask</button></form>';
  }
  function fmtDay(s) { var d = new Date(s + 'T12:00:00'); return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); }

  function headHTML() {
    var T = D.them, g = D.game, up = D.upcoming || [];
    var opts = up.map(function (x) { return '<option value="' + esc(x.opp_id || '') + '"' + (x.opp_id ? '' : ' disabled') + (T && x.opp_id === T.id ? ' selected' : '') + '>' + esc(fmtDay(x.date) + ' ' + (x.home ? 'vs ' : 'at ') + x.opp + (x.opp_id ? '' : ' (no data)')) + '</option>'; }).join('');
    var sw = T && T.colors && T.colors[0] ? '<span class="dz-swatch" data-bg="' + esc(T.colors[0]) + '" aria-hidden="true"></span>' : '';
    var title = T ? (g && !g.home ? 'at ' : 'vs ') + esc(T.name) : 'No opponent picked';
    var R = T && T.report && !T.report.error ? T.report : null;
    var meta = g ? '<b>' + esc(fmtDay(g.date)) + '</b>' + (g.home ? ' · home' : ' · away') : '';
    if (R) meta += (meta ? ' · ' : '') + '<b>' + esc(R.record) + '</b> (' + esc(R.season) + ') · home ' + esc(R.home) + ' · away ' + esc(R.away) + ' · within 5: ' + esc(R.within_5_pts);
    var note = '';
    var first = up[0];
    if (first && !first.opp_id) note = '<div class="dz-note only-scout">' + icon('i-cal') + '<div><b>' + esc(fmtDay(first.date)) + ' ' + (first.home ? 'vs ' : 'at ') + esc(first.opp) + '</b> is not in coAIch\'s database yet, so this shows the next game that is. Ask ' + aiName() + ' about that game and it will use what you upload.</div></div>';
    if (D.manual) return '<div class="dz-head"><div><h1>' + esc(D.us.name) + ' vs ' + esc(D.them.name) + '</h1><div class="dz-meta">' + (D.level === 'high_school' ? 'High school' : D.level === 'college_women' ? 'College women' : 'College men') + ' · ' + (D.us.src || D.them.src ? 'numbers: ' + esc([D.us.src && 'you (' + D.us.src + ')', D.them.src && 'them (' + D.them.src + ')'].filter(Boolean).join('; ')) : 'no season numbers yet: add box scores on Your stats') + (D.noShotClock ? ' · no shot clock' : '') + '</div></div><button type="button" class="btn" data-setup>Edit game setup</button></div>';
    return '<div class="dz-head"><div><h1>' + sw + title + '</h1><div class="dz-meta">' + meta + '</div></div>' +
      (up.length ? '<label class="dz-pick">Opponent<select id="opp">' + opts + '</select></label>' : '') + '</div>' + note;
  }

  function playersHTML(s) {
    var a = s.stats, T = a.totals, pct = function (m, x) { return x ? Math.round((100 * m) / x) + '%' : '–'; }, pg = function (v, g) { return v == null ? '–' : f1(v / (g || 1)); };
    var rows = a.players.slice().sort(function (x, y) { return (y.pts || 0) / (y.gp || 1) - (x.pts || 0) / (x.gp || 1); });
    return '<section class="dz-sec dz-mt20"><h2>' + esc(s.name) + '</h2><p class="sub">From ' + esc(a.from) + ' you saved. Team: FT ' + pct(T.ftm, T.fta) + ' · 3PT ' + pct(T.tpm, T.tpa) + ' · FG ' + pct(T.fgm, T.fga) + '</p><div class="st-scroll"><table class="dz-players"><thead><tr><th scope="col">Player</th><th scope="col">GP</th><th scope="col">PTS</th><th scope="col">3PT</th><th scope="col">FT</th><th scope="col">REB</th><th scope="col">TO</th></tr></thead><tbody>' +
      rows.map(function (p) { var reb = p.reb != null ? p.reb : (p.or != null || p.dr != null ? (p.or || 0) + (p.dr || 0) : null); return '<tr><td>' + esc((p.num ? '#' + p.num + ' ' : '') + (p.name || '')) + '</td><td>' + (p.gp || '–') + '</td><td>' + pg(p.pts, p.gp) + '</td><td>' + (p.tpa ? p.tpm + '-' + p.tpa : '–') + '</td><td>' + (p.fta ? p.ftm + '-' + p.fta + ' (' + pct(p.ftm, p.fta) + ')' : '–') + '</td><td>' + pg(reb, p.gp) + '</td><td>' + pg(p.to, p.gp) + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
  }
  function scoutHTML() {
    var T = D.them, U = D.us;
    if (D.manual && (D.them.stats || D.us.stats)) return [D.them, D.us].filter(function (s) { return s.stats; }).map(playersHTML).join('') + '<p class="dz-small dz-mt20"><a href="stats.html">Add or fix box scores</a> · chart tonight in Game mode and it is added after you save.</p>';
    if (D.manual) return '<section class="dz-sec"><h2>Scouting comes from your charts</h2><p class="sub">There is no public play-by-play for this level, so coAIch builds it from what you chart. Chart each game in Game mode and tap Save game to Hub. Then ask your AI things like: what did they run after timeouts in the games we charted? It adds up every saved chart. Box scores and film you upload to your AI count too.</p><div class="dz-box-bar"><a class="btn" href="stats.html">Add box scores</a><button type="button" class="btn btn-primary" data-set-mode="game">Open Game mode</button><button type="button" class="btn" data-setup>Edit game setup</button></div></section>';
    if (!T) return '<section class="dz-sec"><h2>No upcoming opponent with data</h2><p class="sub">When your schedule shows a game against a team in coAIch\'s database, it appears here.</p></section>';
    var K = keys(), R = T.report || {}, o = R.offense || {}, d = R.defense_opponents || {};
    var keysH = '<section class="dz-sec"><h2>Keys</h2><p class="sub">Straight from their box scores and play-by-play</p><ol class="dz-keys">' + K.map(function (k, i) { return '<li><span class="k">' + (i + 1) + '</span><div><strong>' + esc(k[0]) + '</strong><span>' + esc(k[1]) + '</span></div></li>'; }).join('') + '</ol></section>';
    var qH = '<section class="dz-sec"><h2>Ask</h2><p class="sub">Answers are instant and work with no signal</p>' + qButtons(SCOUT_Q, 'scout') + '<div class="dz-ans" id="ans-scout">' + ans.scout + '</div>' + askBox('scout') + '</section>';
    var plH = '<section class="dz-sec"><h2>Their players</h2><p class="sub">Sorted by minutes. Types come from coAIch play-by-play.</p>' + playerTable(T) + '</section>';
    var ff = '<section class="dz-sec"><h2>Team profile</h2><p class="sub">Per 100 possessions and rates, ' + esc(R.season || '') + '</p><div class="dz-tw"><table><thead><tr><th></th><th class="n">Offense</th><th class="n">Defense</th></tr></thead><tbody>' +
      [['Points per 100', 'pts_per_100'], ['Pace (poss.)', 'poss_per_game'], ['eFG%', 'efg'], ['Turnover %', 'tov_pct'], ['Off. rebound %', 'oreb_pct'], ['FT rate', 'ft_rate'], ['3PT rate', 'three_rate'], ['3PT%', 'three_pct']]
        .map(function (r) { return '<tr><td>' + r[0] + '</td><td class="n">' + f1(o[r[1]]) + '</td><td class="n">' + f1(d[r[1]]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (R.play_types && R.play_types.offense ? '<p class="dz-small dz-mt">Top play types: ' + esc(R.play_types.offense.slice(0, 4).join(' · ')) + '</p>' : '') + '</section>';
    var lateH = '<section class="dz-sec"><h2>Their late game</h2><p class="sub">Bar: their points a play. Tick: college average.</p>' + sitRows(T, [['after_timeout', 'After their timeouts'], ['last_shot', 'Last shot, down 1-3 or tied'], ['late_close', 'Last 4:00, within 5'], ['end_of_half', 'End of half']]) + '</section>';
    var usH = U ? '<section class="dz-sec"><h2>' + esc(U.name) + ' late</h2><p class="sub">' + esc((U.report && U.report.record) || '') + (U.rates ? ' · FT ' + pc(U.rates.ft * 100) + ' · 3PT ' + pc(U.rates.p3 * 100) : '') + '</p>' + sitRows(U, [['after_timeout', 'After our timeouts'], ['last_shot', 'Our last shot'], ['late_close', 'Last 4:00, within 5']]) + '</section>' : '';
    return '<div class="dz-grid"><div class="dz-col">' + keysH + plH + ff + '</div><div class="dz-col">' + qH + lateH + usH + '</div></div>';
  }

  var STATS = [['fgm', 'FG make', 2], ['fga', 'FG miss', 0], ['tpm', '3 make', 3], ['tpa', '3 miss', 0], ['ftm', 'FT make', 1], ['fta', 'FT miss', 0], ['or', 'Off reb', 0], ['dr', 'Def reb', 0], ['to', 'Turnover', 0], ['ast', 'Assist', 0], ['stl', 'Steal', 0], ['pf', 'Foul', 0]];
  function gameHTML() {
    var U = teamName(D.us, 'Us'), T = teamName(D.them, 'Them'), w = D.level !== 'college_men';
    var pers = w ? ['Q1', 'Q2', 'Q3', 'Q4', 'OT'] : ['1H', '2H', 'OT'];
    var bon = function (f) { return w ? (f >= 5 ? 'Bonus' : '') : (f >= 10 ? 'Double bonus' : f >= 7 ? 'Bonus' : ''); };
    var side = function (sd, name, score, fouls, oppFouls) {
      return '<div class="dz-side"><h2>' + esc(name) + '</h2><div class="dz-score" aria-live="polite">' + score + '</div>' +
        '<div class="dz-pts">' + [1, 2, 3].map(function (n) { return '<button type="button" class="dz-tap" data-pts="' + sd + ':' + n + '" aria-label="' + esc(name) + ' plus ' + n + '">+' + n + '</button>'; }).join('') + '<button type="button" class="dz-tap minus" data-pts="' + sd + ':-1" aria-label="' + esc(name) + ' minus 1">−1</button></div>' +
        '<div class="dz-fouls">Fouls <button type="button" class="dz-tap minus" data-foul="' + sd + ':-1" aria-label="' + esc(name) + ' team fouls minus 1">−</button><b class="num">' + fouls + '</b><button type="button" class="dz-tap" data-foul="' + sd + ':1" aria-label="' + esc(name) + ' team fouls plus 1">+</button>' + (bon(oppFouls) ? '<span class="dz-bonus">' + bon(oppFouls) + '</span>' : '') + '</div></div>';
    };
    var board = '<div class="dz-board">' + side('us', U, G.us, G.fu, G.ft) +
      '<div class="dz-mid"><label>Period<select data-g="per">' + pers.map(function (p) { return '<option' + (p === G.per ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label>' +
      '<label>Clock<input data-g="clock" value="' + esc(G.clock) + '" inputmode="numeric" autocomplete="off"></label>' +
      (G.sc === 'none' ? '<label>Shot clock<input value="None" disabled></label>' : '<label>Shot clock<input data-g="sc" value="' + esc(G.sc) + '" inputmode="numeric" autocomplete="off"></label>') +
      '<div class="dz-ball" role="group" aria-label="Possession"><button type="button" data-ball="us" aria-pressed="' + (G.ball === 'us') + '">Our ball</button><button type="button" data-ball="th" aria-pressed="' + (G.ball === 'th') + '">Theirs</button></div></div>' +
      side('th', T, G.th, G.ft, G.fu) + '</div>';
    var rel = relevant(), ALL = GAME_Q.concat(SCOUT_Q), pick = function (ids) { return ids.map(function (id) { return ALL.filter(function (q) { return q[0] === id; })[0]; }).filter(Boolean); };
    var rest = (D.manual ? GAME_Q : ALL).filter(function (q) { return !(G.sc === 'none' && q[0] === 'two_for_one'); }).filter(function (q) { return rel.indexOf(q[0]) < 0; });
    var qH = '<section class="dz-sec"><h2>Right now</h2><p class="sub dz-now">' + esc(nowLine()) + '</p>' +
      (rel.length ? '<div class="dz-qgroup"><p>Fits this moment</p>' + qButtons(pick(rel), 'game') + '</div>' : '<p class="dz-small">No end-of-game call fits yet. Late in the game, the right questions show up here and answer themselves.</p>') +
      '<div class="dz-ans" id="ans-game">' + ans.game + '</div><details class="dz-more"><summary>Other questions</summary><div class="dz-qgroup">' + qButtons(rest, 'game') + '</div></details>' + askBox('game') + '</section>';
    var box = function (sd, name) { var b = G.box[sd] || {}; return '<div class="dz-box-side"><h3>' + esc(name) + '</h3><div class="dz-box-grid">' + STATS.map(function (s) { return '<button type="button" class="dz-stat' + (s[2] ? ' make' : '') + '" data-stat="' + sd + ':' + s[0] + '"><b>' + (b[s[0]] || 0) + '</b>' + s[1] + '</button>'; }).join('') + '</div></div>'; };
    var boxH = '<section class="dz-sec"><h2>Quick box score</h2><p class="sub">Tap as it happens. Makes add to the score. Read it at any timeout.</p><div class="dz-box">' + box('us', U) + box('th', T) + '</div>' +
      '<div class="dz-box-bar"><button type="button" class="btn btn-primary" data-read>' + icon('i-board') + 'Read the game</button><button type="button" class="btn" data-undo' + (G.log.length ? '' : ' disabled') + '>' + icon('i-undo') + 'Undo</button><button type="button" class="btn" data-save>' + icon('i-report') + 'Save game to Hub</button><button type="button" class="btn btn-ghost" data-reset>New game</button></div><div id="read"></div></section>';
    return board + '<div class="dz-grid dz-mt20"><div class="dz-col">' + qH + '</div><div class="dz-col">' + boxH + '</div></div>';
  }

  function render() {
    var mode = $('body').getAttribute('data-mode');
    $all('[data-set-mode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-set-mode') === mode)); });
    $('#dz-root').innerHTML = headHTML() + (mode === 'game' ? gameHTML() : scoutHTML()) + (mode === 'scout' && !D.manual ? '<p class="dz-small dz-mt20">Rebuilt each morning from official box scores and play-by-play. <button type="button" class="btn btn-ghost btn-sm" data-refresh>' + icon('i-refresh') + 'Update now</button></p>' : '');
    paint();
  }
  function paint() {
    $all('[data-w]').forEach(function (e) { e.style.width = e.getAttribute('data-w') + '%'; });
    $all('[data-l]').forEach(function (e) { e.style.left = 'calc(' + e.getAttribute('data-l') + '% - 1px)'; });
    $all('[data-bg]').forEach(function (e) { if (/^#[0-9a-f]{3,8}$/i.test(e.getAttribute('data-bg'))) e.style.background = e.getAttribute('data-bg'); });
  }

  /* ---------- game actions ---------- */
  function apply(ev, sign) {
    if (ev.t === 'pts') G[ev.sd] = Math.max(0, G[ev.sd] + sign * ev.n);
    if (ev.t === 'foul') { var k = ev.sd === 'us' ? 'fu' : 'ft'; G[k] = Math.max(0, G[k] + sign * ev.n); }
    if (ev.t === 'stat') {
      var b = G.box[ev.sd] = G.box[ev.sd] || {}; b[ev.k] = Math.max(0, (b[ev.k] || 0) + sign);
      var s = STATS.filter(function (x) { return x[0] === ev.k; })[0]; if (s && s[2]) G[ev.sd] = Math.max(0, G[ev.sd] + sign * s[2]);
      if (ev.k === 'pf') { var fk = ev.sd === 'us' ? 'fu' : 'ft'; G[fk] = Math.max(0, G[fk] + sign); }
    }
  }
  function act(ev) { ev.per = G.per; ev.clock = G.clock; apply(ev, 1); ev.score = G.us + '-' + G.th; G.log.push(ev); if (G.log.length > 600) G.log.shift(); changed(); }
  // after any change: save, and when the situation calls for a different decision, answer it
  function changed() {
    var r = relevant(), sig = (r[0] || '') + '|' + nowLine();
    if (r.length && sig !== G.autoSig) { G.autoSig = sig; activeQ.game = r[0]; ans.game = ansHTML(GAME_Q.some(function (x) { return x[0] === r[0]; }) ? answerGame(r[0]) : answerScout(r[0])); }
    saveGame(); render();
  }
  function boxFor(sd) {
    var b = G.box[sd] || {}, z = function (k) { return b[k] || 0; };
    // the box keeps makes and misses apart; the engine wants made and attempted
    var tpm = z('tpm'), tpa = tpm + z('tpa'), fgm = z('fgm') + tpm, fga = fgm + z('fga') + z('tpa');
    return { player: 'Team', fgm: fgm, fga: fga, tpm: tpm, tpa: tpa, ftm: z('ftm'), fta: z('ftm') + z('fta'), or: z('or'), dr: z('dr'), ast: z('ast'), stl: z('stl'), blk: 0, to: z('to'), pf: z('pf') };
  }
  function readGame() {
    var o = E.clipboard({ level: D.level, period: G.per, clock: G.clock, us: { name: teamName(D.us, 'Us'), score: G.us, fouls: G.fu, players: [boxFor('us')] }, th: { name: teamName(D.them, 'Them'), score: G.th, fouls: G.ft, players: [boxFor('th')] } });
    var a = o.box.us.totals, b = o.box.them.totals;
    var cell = function (l, x, y) { return '<div><small>' + l + '</small><b>' + x + '</b> · ' + y + '</div>'; };
    $('#read').innerHTML = '<div class="dz-read">' + cell('Points a trip (us · them)', f2(a.points_per_possession), f2(b.points_per_possession)) + cell('eFG%', pc(a.efg_pct), pc(b.efg_pct)) + cell('Turnover %', pc(a.turnover_pct), pc(b.turnover_pct)) + cell('Off. rebound %', pc(a.oreb_pct), pc(b.oreb_pct)) + cell('FT rate', pc(a.ft_rate), pc(b.ft_rate)) + '</div>' +
      '<div class="dz-ans">' + ((o.suggestions || []).length ? '<ul class="dz-flush">' + o.suggestions.map(function (s) { return '<li><b class="dz-strong">' + esc(s.call) + '.</b> ' + esc(s.why) + '</li>'; }).join('') + '</ul>' : '<div class="dz-small">Tap in more of the game for a read.</div>') +
      ((o.play_calls || []).length ? '<div class="dz-nums">' + o.play_calls.map(function (p) { return '<span>' + esc(p.side) + ' <b>' + esc(p.play) + '</b></span>'; }).join('') + '</div>' : '') + '</div>';
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) return setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    if (t.hasAttribute('data-set-mode')) { var m = t.getAttribute('data-set-mode'); $('body').setAttribute('data-mode', m); history.replaceState(null, '', m === 'game' ? '#game' : location.pathname + location.search); wake(m === 'game'); if (D) render(); return; }
    if (!D) return;
    if (t.hasAttribute('data-q')) {
      var md = t.getAttribute('data-qmode'), id = t.getAttribute('data-q');
      var o = GAME_Q.some(function (x) { return x[0] === id; }) ? answerGame(id) : answerScout(id);
      activeQ[md] = id; ans[md] = ansHTML(o); render(); var box = $('#ans-' + md); if (box && box.scrollIntoView && window.matchMedia('(max-width: 960px)').matches) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
    }
    if (t.hasAttribute('data-claude')) return askClaude(t.getAttribute('data-claude'));
    if (t.hasAttribute('data-refresh')) return load(true);
    if (t.hasAttribute('data-pts')) { var p = t.getAttribute('data-pts').split(':'); return act({ t: 'pts', sd: p[0], n: +p[1] }); }
    if (t.hasAttribute('data-foul')) { var q = t.getAttribute('data-foul').split(':'); return act({ t: 'foul', sd: q[0], n: +q[1] }); }
    if (t.hasAttribute('data-stat')) { var s = t.getAttribute('data-stat').split(':'); return act({ t: 'stat', sd: s[0], k: s[1] }); }
    if (t.hasAttribute('data-ball')) { G.ball = t.getAttribute('data-ball'); return changed(); }
    if (t.hasAttribute('data-undo')) { var ev = G.log.pop(); if (ev) apply(ev, -1); return changed(); }
    if (t.hasAttribute('data-reset')) { if (t.getAttribute('data-armed') !== '1') { t.setAttribute('data-armed', '1'); t.textContent = 'Tap again to clear'; setTimeout(function () { if (t.isConnected) { t.removeAttribute('data-armed'); t.textContent = 'New game'; } }, 3000); return; } var k = G.key; G = newGame(); G.key = k; ans.game = ''; activeQ.game = ''; saveGame(); return render(); }
    if (t.hasAttribute('data-read')) return readGame();
    if (t.hasAttribute('data-save')) return saveChart(t);
    if (t.hasAttribute('data-setup')) return setupForm({});
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'opp' && t.value) { var u = new URL(location.href); u.searchParams.set('opp', t.value); history.replaceState(null, '', u); ans = { scout: '', game: '' }; activeQ = { scout: '', game: '' }; $('#dz-root').innerHTML = '<div class="dz-loading" role="status"><div class="sk sk-h"></div><div class="sk sk-tall"></div></div>'; return load(false); }
    if (t.hasAttribute('data-ai')) { lsSet('waf_ai', t.value); ['scout', 'game'].forEach(function (m) { ans[m] = ans[m].replace(/Ask (Claude|ChatGPT) for more/g, 'Ask ' + aiName() + ' for more'); }); return render(); }
    if (t.hasAttribute('data-g') && G) {
      var k = t.getAttribute('data-g'), v = t.value.trim();
      if (k === 'clock') { var d = v.replace(/\D/g, ''); if (/^\d{3,4}$/.test(d) && v.indexOf(':') < 0) v = d.slice(0, -2) + ':' + d.slice(-2); if (!/^\d{1,2}:\d{2}$/.test(v)) { t.value = G.clock; return toast('Clock as m:ss, like 0:24'); } }
      if (k === 'sc') v = String(Math.max(0, Math.min(35, +v || 0)));
      G[k] = v; changed();
    }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-ask]'); if (!f) return; e.preventDefault();
    var q = f.q.value.trim(); if (!q) return f.q.focus(); askClaude(q); f.q.value = '';
  });

  /* keep the screen on during a game */
  var lock = null;
  function wake(on) {
    if (!('wakeLock' in navigator)) return;
    if (on && !lock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () { /* denied */ });
    if (!on && lock) { lock.release(); lock = null; }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && $('body').getAttribute('data-mode') === 'game') wake(true); });

  if (location.hash === '#game') $('body').setAttribute('data-mode', 'game');
  // remember the WAF GPT link for Ask ChatGPT
  if ((lsGet(KEY) || '').trim()) fetch(String(WAF.api).replace(/\/+$/, '') + '/me', { headers: { 'x-waf-key': (lsGet(KEY) || '').trim(), Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.connect) lsSet('waf_gpt_url', j.connect.gpt_url || ''); }, function () { /* offline */ });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is a bonus */ });
  load(false);
})();
