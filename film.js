/* WAF Film Room. A coach plays their own game video (it never leaves this device), tags each possession with
   one key, or imports a Hudl breakdown. Tags save to /waf/film. scout.js writes the report from the tags
   with fixed rules: no AI anywhere, so it costs nothing per game and works for coaches with no AI account. */
(function () {
  'use strict';
  var coAIch = window.WAF || {}, SC = window.WAFScout, MD = window.WAFmd, I = window.WAFImport, root = document.documentElement;
  var API = String(WAF.api || '').replace(/\/+$/, '');
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(id) { return '<svg class="icon" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 2600); }
  function key() { return (lsGet('waf_key') || '').trim(); }
  function api(path, opt) {
    opt = opt || {}; opt.headers = Object.assign({ 'x-waf-key': key(), Accept: 'application/json' }, opt.body ? { 'Content-Type': 'application/json' } : {});
    return fetch(API + path, opt).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; if (!r.ok) throw j; return j; }); });
  }
  function setTheme(t) { root.setAttribute('data-theme', t); lsSet('waf_theme', t); var b = $('[data-theme-toggle]'); if (b) { b.innerHTML = icon(t === 'dark' ? 'i-sun' : 'i-moon'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); } }
  setTheme(lsGet('waf_theme') === 'light' ? 'light' : 'dark');
  function mmss(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }

  /* ---------- vocabulary (keys must match scout.js and supabase/functions/_shared/film.js) ---------- */
  var PLAYS = [['trans', 'Transition', 'Q'], ['pnr', 'P&R handler', 'W'], ['roll', 'P&R roll man', 'E'], ['spot', 'Spot up', 'R'], ['iso', 'Isolation', 'T'], ['post', 'Post up', 'Y'], ['offscr', 'Off screen', 'U'], ['dho', 'Handoff', 'I'], ['cut', 'Cut', 'O'], ['putback', 'Putback', 'P'], ['other', 'Other', 'L']];
  var DEFS = [['man', 'Man', 'A'], ['zone', 'Zone', 'S'], ['press', 'Press', 'D']];
  var RESULTS = [['m2', 'Made 2', 'Z'], ['x2', 'Missed 2', 'X'], ['m3', 'Made 3', 'C'], ['x3', 'Missed 3', 'V'], ['to', 'Turnover', 'B'], ['fl', 'Fouled', 'N']];
  var LEVELS = [['hs_boys', 'High school boys'], ['hs_girls', 'High school girls'], ['college_men', 'College men'], ['college_women', 'College women']];
  var PNAME = {}, RNAME = {}, DNAME = {}, BYKEY = {};
  PLAYS.forEach(function (p) { PNAME[p[0]] = p[1]; BYKEY[p[2]] = ['pt', p[0]]; });
  DEFS.forEach(function (d) { DNAME[d[0]] = d[1]; BYKEY[d[2]] = ['df', d[0]]; });
  RESULTS.forEach(function (r) { RNAME[r[0]] = r[1]; BYKEY[r[2]] = ['r', r[0]]; });

  var VIEW = 'list', GAMES = [], G = null, PROFILE = {}, VIDEO_URL = null, SAVE_T = null, SAVING = false, SAVE_STATE = '', FILTER = { o: 'a', pt: '', n: '', r: '' };
  var PEND = null, AWAIT_FT = null, CUT = null, HUDL = null, SCOUT = null, CONFIRM = null;
  function newPend() { return { o: PEND ? PEND.o : 'a', df: PEND ? PEND.df : '', pt: '', n: '', x: null, y: null, t: null }; }
  PEND = newPend();
  function teamName(o) { return o === 'b' ? (G.us || 'Other team') : (G.team || 'Team on film'); }
  function women(level) { return /girls|women/.test(level || '') || /women|girls|wbb/i.test(JSON.stringify(PROFILE || {})); }
  function guessLevel() { var p = JSON.stringify(PROFILE || {}); return /college|ncaa|d-?i|division/i.test(p) ? (/women|wbb/i.test(p) ? 'college_women' : 'college_men') : (/girls|women/i.test(p) ? 'hs_girls' : 'hs_boys'); }

  /* ---------- list of games ---------- */
  function render() {
    var r = $('#fr-root');
    if (!key()) { r.innerHTML = '<section class="dz-sec dz-narrow"><h2>Open your Hub first</h2><p class="sub">The Film Room uses your pass key.</p><a class="btn btn-primary" href="index.html">Go to your Hub</a></section>'; return; }
    if (VIEW === 'tag' && G) return renderTagger();
    if (VIEW === 'hudl' && HUDL) { r.innerHTML = hudlHTML(); return; }
    if (VIEW === 'scout' && SCOUT) { r.innerHTML = scoutHTML(); return; }
    var teams = teamList();
    r.innerHTML =
      '<div class="dz-head"><div><h1>Film Room</h1><div class="dz-meta">Tag your game film with one key per possession, or import a Hudl breakdown. coAIch adds it up and writes the scout. Your video stays on this computer.</div></div></div>' +
      '<section class="dz-sec"><h2>Add a game</h2><div class="st-ways fr-ways">' +
        '<button type="button" class="st-way" data-new>' + icon('i-film') + '<b>Tag a game</b><span>Load the video file from your computer (Hudl, GameChanger or phone video you downloaded). Press one key per possession while it plays.</span></button>' +
        '<label class="st-way"><input type="file" class="sr-only" data-hudl accept=".xlsx,.csv,.tsv,.txt,text/csv">' + icon('i-up') + '<b>Import a Hudl breakdown</b><span>In Hudl, export the breakdown data (Excel or CSV) for a game that is already tagged. Every possession comes in at once.</span></label>' +
        '<div class="st-way st-way-static">' + icon('i-report') + '<b>Write a scout</b><span>Pick a team you have film on. coAIch writes the keys, play types, player cards and shot chart from your tags.</span>' +
          (teams.length ? '<div class="fr-row"><select class="fr-select" data-scout-team aria-label="Team to scout">' + teams.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '</select><button type="button" class="btn btn-sm btn-primary" data-scout>Write it</button></div>' : '<span class="dz-small">Save a game first.</span>') +
        '</div></div></section>' + listHTML();
  }
  function teamList() { var s = {}; GAMES.forEach(function (g) { if (g.team) s[g.team] = 1; if (g.us) s[g.us] = 1; }); return Object.keys(s).sort(); }
  function listHTML() {
    if (!GAMES.length) return '<section class="dz-sec dz-mt"><h2>Saved film</h2><p class="sub">Nothing yet. Tag a game or import a Hudl breakdown above.</p></section>';
    return '<section class="dz-sec dz-mt"><h2>Saved film</h2><table><thead><tr><th>Game</th><th>Date</th><th class="n">Possessions</th><th>From</th><th></th></tr></thead><tbody>' +
      GAMES.map(function (g) {
        return '<tr><td><b>' + esc(g.team) + '</b>' + (g.us ? ' vs ' + esc(g.us) : '') + (g.video_name ? '<span class="pt">' + esc(g.video_name) + '</span>' : '') + '</td><td>' + esc(g.game_date || '') + '</td><td class="n num">' + (g.possessions || 0) + '</td><td>' + (g.source === 'hudl' ? 'Hudl' : 'Tagged') + '</td>' +
          '<td class="fr-acts"><button type="button" class="btn btn-sm" data-open="' + g.id + '">Open</button><button type="button" class="btn btn-sm btn-ghost" data-del="' + g.id + '">' + (CONFIRM === g.id ? 'Tap again to delete' : icon('i-trash')) + '</button></td></tr>';
      }).join('') + '</tbody></table></section>';
  }
  function loadList() {
    return api('/film').then(function (j) { GAMES = j.film || []; if (VIEW === 'list') render(); }).catch(function (e) { toast(e.error || 'Could not load your film.'); });
  }

  /* ---------- the tagger ---------- */
  function setupHTML() {
    var lv = G.level || guessLevel();
    return '<div class="dz-fields fr-setup">' +
      '<label class="dz-field"><span>Team on film (who you are studying)</span><input data-g="team" value="' + esc(G.team || '') + '" placeholder="Riverside"></label>' +
      '<label class="dz-field"><span>Other team</span><input data-g="us" value="' + esc(G.us || '') + '" placeholder="Northgate"></label>' +
      '<label class="dz-field"><span>Date</span><input type="date" data-g="game_date" value="' + esc(G.game_date || '') + '"></label>' +
      '<label class="dz-field"><span>Level</span><select data-g="level">' + LEVELS.map(function (o) { return '<option value="' + o[0] + '"' + (lv === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>';
  }
  function renderTagger() {
    var r = $('#fr-root');
    r.innerHTML =
      '<div class="dz-head fr-head"><div><h1><button type="button" class="btn btn-ghost btn-icon" data-back aria-label="Back to saved film">' + icon('i-back') + '</button><span id="fr-name">' + esc(G.team || 'New game') + (G.us ? ' <span class="fr-vs">vs ' + esc(G.us) + '</span>' : '') + '</span></h1><div class="dz-meta" id="fr-save">' + esc(SAVE_STATE) + '</div></div>' +
        '<div class="fr-head-acts"><button type="button" class="btn btn-sm" data-scout-game>' + icon('i-report') + 'Write the scout</button></div></div>' +
      setupHTML() +
      '<div class="fr-grid">' +
        '<div class="fr-left"><div class="fr-video-wrap">' + (VIDEO_URL ? '<video id="fr-video" controls preload="metadata" playsinline></video>' :
          '<label class="fr-load"><input type="file" class="sr-only" data-video accept="video/*,.mp4,.mov,.m4v,.webm">' + icon('i-film') + '<b>Load the game video</b><span>' + (G.video_name ? 'Last time: ' + esc(G.video_name) + '. ' : '') + 'MP4 or MOV from your computer. It plays here and is never uploaded.</span></label>') +
        '</div><div id="fr-pend" class="fr-pend"></div><div class="fr-keys" id="fr-keys"></div></div>' +
        '<div class="fr-right"><div class="fr-court-wrap"><div class="fr-court-h"><b>Shot spot</b><span class="dz-small">Click where the shot was taken (optional), then the result.</span></div>' + courtSVG() + '</div>' +
          '<div class="fr-live" id="fr-live"></div></div>' +
      '</div>' +
      '<section class="dz-sec dz-mt"><div class="fr-list-h"><h2>Possessions</h2><div class="fr-filters">' + filtersHTML() + '</div></div><div id="fr-cut" class="fr-cutbar"></div><div id="fr-list"></div></section>';
    if (VIDEO_URL) { var v = $('#fr-video'); v.src = VIDEO_URL; v.addEventListener('timeupdate', onTime); }
    paint();
  }
  function filtersHTML() {
    function sel(k, label, opts) { return '<label class="fr-f"><span class="sr-only">' + label + '</span><select data-f="' + k + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (FILTER[k] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
    var nums = {}; G.tags.forEach(function (t) { if (t.n && t.o === FILTER.o) nums[t.n] = 1; });
    return sel('o', 'Team with the ball', [['a', teamName('a')], ['b', teamName('b')], ['', 'Both teams']]) +
      sel('pt', 'Play type', [['', 'All plays']].concat(PLAYS.map(function (p) { return [p[0], p[1]]; }))) +
      sel('n', 'Player', [['', 'All players']].concat(Object.keys(nums).sort(function (a, b) { return a - b; }).map(function (n) { return [n, '#' + n]; }))) +
      sel('r', 'Result', [['', 'All results'], ['made', 'Scored'], ['miss', 'Missed'], ['to', 'Turnovers']]);
  }
  function filtered() {
    return G.tags.filter(function (t) {
      if (FILTER.o && t.o !== FILTER.o) return false;
      if (FILTER.pt && t.pt !== FILTER.pt) return false;
      if (FILTER.n && t.n !== FILTER.n) return false;
      if (FILTER.r === 'made' && !SC.points(t)) return false;
      if (FILTER.r === 'miss' && !/^x/.test(t.r)) return false;
      if (FILTER.r === 'to' && t.r !== 'to') return false;
      return true;
    }).sort(function (a, b) { return a.t - b.t; });
  }

  // court: 500 x 470 = 50 x 47 ft half court, baseline at the top, basket at (250, 52.5)
  function courtSVG() {
    var hs = /^hs/.test(G.level || guessLevel()), R = hs ? 197.5 : 221.5, c = hs ? 197.5 : 216.5, yc = 52.5 + Math.sqrt(Math.max(0, R * R - c * c));
    return '<svg class="fr-court" id="fr-court" viewBox="0 0 500 470" role="img" aria-label="Half court. Click to mark where the shot was taken.">' +
      '<rect x="1" y="1" width="498" height="468" class="fr-c-floor"/>' +
      '<rect x="190" y="0" width="120" height="190" class="fr-c-line"/><circle cx="250" cy="190" r="60" class="fr-c-line"/>' +
      '<path d="M' + (250 - c) + ' 0 L' + (250 - c) + ' ' + yc + ' A' + R + ' ' + R + ' 0 0 0 ' + (250 + c) + ' ' + yc + ' L' + (250 + c) + ' 0" class="fr-c-line"/>' +
      '<line x1="220" y1="40" x2="280" y2="40" class="fr-c-line"/><circle cx="250" cy="52.5" r="7.5" class="fr-c-line"/>' +
      '<g id="fr-dots"></g><circle id="fr-pin" r="11" cx="-50" cy="-50" class="fr-pin"/></svg>';
  }

  function paint() { paintPend(); paintLive(); paintList(); paintDots(); paintKeys(); }
  function paintPend() {
    var el = $('#fr-pend'); if (!el) return;
    var p = PEND;
    el.innerHTML = AWAIT_FT ? '<div class="fr-await"><b>Free throws made?</b> Press 0, 1, 2 or 3.' + [0, 1, 2, 3].map(function (k) { return '<button type="button" class="btn btn-sm" data-ft="' + k + '">' + k + '</button>'; }).join('') + '</div>' :
      '<div class="fr-pend-row">' +
        '<button type="button" class="fr-chip fr-team" data-swap title="F switches">' + esc(teamName(p.o)) + ' ball <kbd>F</kbd></button>' +
        '<span class="fr-chip' + (p.pt ? ' on' : '') + '">' + (p.pt ? esc(PNAME[p.pt]) : 'Play type?') + '</span>' +
        '<span class="fr-chip' + (p.n ? ' on' : '') + '">' + (p.n ? '#' + esc(p.n) : 'Player # (type digits)') + '</span>' +
        '<span class="fr-chip' + (p.df ? ' on' : '') + '">' + (p.df ? esc(DNAME[p.df]) + ' D' : 'Defense?') + '</span>' +
        (p.x != null ? '<span class="fr-chip on">Shot spot set</span>' : '') +
        (p.t != null ? '<span class="dz-small">at ' + mmss(p.t) + '</span>' : '') +
      '</div>';
  }
  function paintKeys() {
    var el = $('#fr-keys'); if (!el) return;
    function grp(title, list, kind) { return '<div class="fr-kg"><div class="fr-kt">' + title + '</div><div class="fr-kb">' + list.map(function (x) { var on = (kind === 'pt' && PEND.pt === x[0]) || (kind === 'df' && PEND.df === x[0]); return '<button type="button" class="fr-k' + (on ? ' on' : '') + (kind === 'r' ? ' fr-k-r' : '') + '" data-k="' + kind + ':' + x[0] + '"><kbd>' + x[2] + '</kbd>' + esc(x[1]) + '</button>'; }).join('') + '</div></div>'; }
    el.innerHTML = grp('1. Play type', PLAYS, 'pt') + grp('Defense (stays set)', DEFS, 'df') + grp('2. Result saves the possession', RESULTS, 'r') +
      '<div class="fr-kh"><kbd>0-9</kbd> player number · <kbd>F</kbd> switch team with the ball · <kbd>Shift</kbd>+<kbd>Z</kbd>/<kbd>C</kbd> and-one · <kbd>Space</kbd> play/pause · <kbd>←</kbd><kbd>→</kbd> 5 seconds (<kbd>Shift</kbd> 1 second) · <kbd>Backspace</kbd> fix number, then undo last</div>';
  }
  function paintLive() {
    var el = $('#fr-live'); if (!el) return;
    function line(o) { var s = SC.summarize(G.tags.filter(function (t) { return t.o === o; })); return '<div class="fr-lv"><b>' + esc(teamName(o)) + '</b><span class="num">' + s.possessions + ' poss · ' + s.points + ' pts · ' + s.ppp.toFixed(2) + ' PPP</span></div>'; }
    el.innerHTML = line('a') + line('b');
  }
  function paintList() {
    var el = $('#fr-list'), cut = $('#fr-cut'); if (!el) return;
    var list = filtered();
    if (cut) cut.innerHTML = list.length ? (CUT ? '<button type="button" class="btn btn-sm" data-cut-stop>' + icon('i-stop') + 'Stop cut-up</button><span class="dz-small">Clip ' + (CUT.i + 1) + ' of ' + CUT.list.length + '</span>' :
      '<button type="button" class="btn btn-sm" data-cut-play' + (VIDEO_URL ? '' : ' disabled') + '>' + icon('i-play') + 'Play these ' + list.length + ' as a cut-up</button>' + (VIDEO_URL ? '' : '<span class="dz-small">Load the video to play cut-ups.</span>')) : '';
    if (!list.length) { el.innerHTML = '<p class="dz-small">' + (G.tags.length ? 'No possessions match these filters.' : 'No possessions yet. Play the video, press a play type key, then the result key.') + '</p>'; return; }
    var show = list.slice(-300).reverse();
    el.innerHTML = '<table class="fr-tbl"><thead><tr><th>Time</th><th>Ball</th><th>Play</th><th>Player</th><th>Defense</th><th>Result</th><th class="n">Pts</th><th></th></tr></thead><tbody>' +
      show.map(function (t) {
        var i = G.tags.indexOf(t);
        return '<tr><td><button type="button" class="fr-time num" data-seek="' + t.t + '">' + mmss(t.t) + '</button></td><td>' + esc(teamName(t.o)) + '</td><td>' + esc(PNAME[t.pt] || '') + '</td><td>' + (t.n ? '#' + esc(t.n) : '') + '</td><td>' + esc(DNAME[t.df] || '') + '</td><td>' + esc(RNAME[t.r] || '') + (t.ft ? ' +' + t.ft + ' FT' : '') + '</td><td class="n num">' + SC.points(t) + '</td>' +
          '<td><button type="button" class="btn btn-sm btn-ghost btn-icon" data-rm="' + i + '" aria-label="Delete this possession">' + icon('i-trash') + '</button></td></tr>';
      }).join('') + '</tbody></table>' + (list.length > 300 ? '<p class="dz-small">Showing the last 300.</p>' : '');
  }
  function paintDots() {
    var g = $('#fr-dots'), pin = $('#fr-pin'); if (!g) return;
    g.innerHTML = G.tags.filter(function (t) { return t.x != null && (!FILTER.o || t.o === FILTER.o) && /^[mx]/.test(t.r); }).map(function (t) {
      return '<circle cx="' + (t.x * 500).toFixed(1) + '" cy="' + (t.y * 470).toFixed(1) + '" r="6" class="' + (t.r[0] === 'm' ? 'fr-made' : 'fr-miss') + '"/>';
    }).join('');
    if (pin) { pin.setAttribute('cx', PEND.x == null ? -50 : PEND.x * 500); pin.setAttribute('cy', PEND.y == null ? -50 : PEND.y * 470); }
  }

  function video() { return $('#fr-video'); }
  function now() { var v = video(); return v ? Math.round(v.currentTime * 10) / 10 : 0; }
  function stamp() { if (PEND.t == null) PEND.t = Math.max(0, now() - (PEND.pt ? 0 : 0)); }
  function set(kind, val) {
    if (kind === 'pt') { PEND.pt = val; stamp(); }
    else if (kind === 'df') PEND.df = PEND.df === val ? '' : val;
    else if (kind === 'r') return finish(val, false);
    paintPend(); paintKeys();
  }
  function finish(r, andOne) {
    if (PEND.t == null) PEND.t = Math.max(0, now() - 6);
    var t = { t: PEND.t, o: PEND.o, pt: PEND.pt || 'other', r: r };
    if (PEND.df) t.df = PEND.df;
    if (PEND.n) t.n = PEND.n;
    if (PEND.x != null && /^[mx]/.test(r)) { t.x = PEND.x; t.y = PEND.y; }
    if (andOne && /^m/.test(r)) t.ft = 1;
    G.tags.push(t);
    PEND = newPend();
    if (r === 'fl') AWAIT_FT = t;
    changed(); paint();
  }
  function changed() {
    SAVE_STATE = 'Not saved yet'; setSave();
    lsSet('waf_film_backup', JSON.stringify(G));
    clearTimeout(SAVE_T); SAVE_T = setTimeout(save, 1500);
  }
  function setSave() { var el = $('#fr-save'); if (el) el.textContent = SAVE_STATE; }
  function save() {
    if (SAVING) { clearTimeout(SAVE_T); SAVE_T = setTimeout(save, 800); return Promise.resolve(); }
    if (!G.team) { SAVE_STATE = 'Name the team on film to save'; setSave(); return Promise.resolve(); }
    SAVING = true; SAVE_STATE = 'Saving...'; setSave();
    var body = JSON.stringify({ team: G.team, us: G.us, opponent: G.us, game_date: G.game_date, level: G.level || guessLevel(), video_name: G.video_name, source: G.source || 'tagged', tags: G.tags });
    return api('/film' + (G.id ? '/' + G.id : ''), { method: 'POST', body: body }).then(function (j) {
      G.id = j.id; SAVE_STATE = 'Saved · ' + G.tags.length + ' possessions'; lsSet('waf_film_backup', '');
    }).catch(function (e) { SAVE_STATE = (e && e.error) || 'Not saved. Check your connection; it will retry.'; clearTimeout(SAVE_T); SAVE_T = setTimeout(save, 8000); })
      .then(function () { SAVING = false; setSave(); });
  }

  /* ---------- cut-ups: play the filtered possessions back to back ---------- */
  function cutPlay() {
    var v = video(); if (!v) return;
    CUT = { list: filtered(), i: 0 };
    if (!CUT.list.length) { CUT = null; return; }
    cutGo(); paintList();
  }
  function cutGo() { var v = video(), t = CUT.list[CUT.i]; v.currentTime = Math.max(0, t.t - 3); v.play(); }
  function cutStop() { CUT = null; var v = video(); if (v) v.pause(); paintList(); }
  function onTime() {
    if (!CUT) return;
    var v = video(), t = CUT.list[CUT.i];
    if (v.currentTime >= t.t + 8) { CUT.i++; if (CUT.i >= CUT.list.length) { cutStop(); toast('Cut-up finished'); return; } cutGo(); paintList(); }
  }

  /* ---------- keys ---------- */
  document.addEventListener('keydown', function (e) {
    if (VIEW !== 'tag' || !G) return;
    var tg = e.target, tag = (tg.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key, v = video();
    if (AWAIT_FT) { if (/^[0-3]$/.test(k)) { e.preventDefault(); if (+k) AWAIT_FT.ft = +k; AWAIT_FT = null; changed(); paint(); } else if (k === 'Escape') { AWAIT_FT = null; paint(); } return; }
    if (k === ' ') { e.preventDefault(); if (v) { if (v.paused) v.play(); else v.pause(); } return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); if (v) v.currentTime = Math.max(0, v.currentTime + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 5)); return; }
    if (/^[0-9]$/.test(k)) { e.preventDefault(); if (PEND.n.length < 3) PEND.n += k; stamp(); paintPend(); return; }
    if (k === 'Backspace') { e.preventDefault(); if (PEND.n) PEND.n = PEND.n.slice(0, -1); else if (PEND.pt || PEND.x != null) PEND = newPend(); else if (G.tags.length) { G.tags.pop(); changed(); toast('Removed the last possession'); } paint(); return; }
    if (k === 'Escape') { PEND = newPend(); paint(); return; }
    var up = k.toUpperCase();
    if (up === 'F') { e.preventDefault(); PEND.o = PEND.o === 'a' ? 'b' : 'a'; paintPend(); return; }
    var b = BYKEY[up]; if (!b) return;
    e.preventDefault();
    if (b[0] === 'r') finish(b[1], e.shiftKey); else set(b[0], b[1]);
  });

  /* ---------- Hudl breakdown import ---------- */
  var ROLES = [['side', 'Offense / defense (ODK)'], ['pt', 'Play type'], ['r', 'Result'], ['n', 'Player / jersey'], ['df', 'Defense'], ['per', 'Quarter / period'], ['t', 'Video time'], ['pts', 'Points'], ['shot', 'Shot type']];
  var HEAD = {
    side: /^(odk|o\/d|o-d|off\/def|offense\/defense|side|possession)$/, pt: /play ?type|playtype|action|^set$|^play$|offensive (set|play)/, r: /result|outcome/, n: /player|jersey|^#$|^no\.?$|shooter|ball ?handler/,
    df: /def(ense|ensive)? ?(type|front|call|set)?$|coverage|^def$/, per: /^(qtr|quarter|period|half|per)$/, t: /clock|time|timestamp|video|start/, pts: /^(pts|points|score value)$/, shot: /shot/
  };
  function hudlGuess(h) { var n = String(h || '').trim().toLowerCase(); for (var k in HEAD) if (HEAD[k].test(n)) return k; return ''; }
  function mapPlay(v) {
    v = String(v || '').toLowerCase();
    if (/transition|fast ?break|break|push/.test(v)) return 'trans';
    if (/roll|pop|screener|slip/.test(v)) return 'roll';
    if (/pick|p ?& ?r|pnr|ball ?screen|handler|pick-and-roll/.test(v)) return 'pnr';
    if (/spot|catch.?(and|&|n).?shoot|c&s/.test(v)) return 'spot';
    if (/iso/.test(v)) return 'iso';
    if (/post/.test(v)) return 'post';
    if (/off.?screen|pin ?down|flare|curl|stagger|down ?screen/.test(v)) return 'offscr';
    if (/hand.?off|dho/.test(v)) return 'dho';
    if (/cut/.test(v)) return 'cut';
    if (/put.?back|offensive reb|o.?reb|second chance|tip/.test(v)) return 'putback';
    return 'other';
  }
  function mapResult(v, pts, shot) {
    var s = String(v || '').toLowerCase(), sh = String(shot || '').toLowerCase(), p = parseFloat(pts);
    var three = /3|three/.test(s) || /3|three/.test(sh);
    if (/turnover|^to$|tov|steal|travel|charge|violation/.test(s)) return { r: 'to' };
    var andOne = /and.?1|and.?one/.test(s);
    if (/foul|fta|free throw|shooting foul/.test(s) && !andOne) return { r: 'fl', ft: isFinite(p) ? Math.min(3, Math.max(0, p)) : 0 };
    var made = /make|made|good|score|fgm|\bmk\b|\+/.test(s) || andOne, miss = /miss|no good|block|fga|\bms\b/.test(s);
    if (made) return { r: three ? 'm3' : 'm2', ft: andOne ? 1 : 0 };
    if (miss) return { r: three ? 'x3' : 'x2' };
    if (isFinite(p)) return p >= 3 ? { r: 'm3' } : p >= 2 ? { r: 'm2' } : null;
    return null;
  }
  function parseTime(v) {
    var s = String(v == null ? '' : v).trim(); if (!s) return 0;
    if (/^\d+(\.\d+)?$/.test(s)) return +s;
    var p = s.split(':').map(Number); if (p.some(isNaN)) return 0;
    return p.reduce(function (a, x) { return a * 60 + x; }, 0);
  }
  function hudlBuild() {
    var H = HUDL, m = H.map, rows = H.rows.slice(H.h + 1), out = [], skipped = 0, unk = {};
    function col(k) { return m.indexOf(k); }
    rows.forEach(function (row, i) {
      if (!row || !row.some(function (c) { return String(c || '').trim(); })) return;
      var res = mapResult(row[col('r')], row[col('pts')], row[col('shot')]);
      if (!res) { skipped++; var rv = String(row[col('r')] || '(blank)').slice(0, 30); unk[rv] = (unk[rv] || 0) + 1; return; }
      var sv = String(row[col('side')] || '').trim().toLowerCase();
      var t = { t: col('t') >= 0 ? parseTime(row[col('t')]) : i * 20, o: col('side') >= 0 && /^d|def/.test(sv) ? 'b' : 'a', pt: col('pt') >= 0 ? mapPlay(row[col('pt')]) : 'other', r: res.r };
      if (res.ft) t.ft = res.ft;
      var n = col('n') >= 0 ? String(row[col('n')] || '').replace(/[^0-9]/g, '').slice(0, 3) : ''; if (n) t.n = n;
      var d = col('df') >= 0 ? String(row[col('df')] || '').toLowerCase() : ''; if (/zone|2-3|3-2|1-3-1|match/.test(d)) t.df = 'zone'; else if (/press|full/.test(d)) t.df = 'press'; else if (/man|m2m/.test(d)) t.df = 'man';
      if (col('per') >= 0 && row[col('per')] != null) t.per = String(row[col('per')]).slice(0, 3);
      out.push(t);
    });
    H.tags = out; H.skipped = skipped; H.unknown = Object.keys(unk).sort(function (a, b) { return unk[b] - unk[a]; }).slice(0, 8).map(function (k) { return k + ' (' + unk[k] + ')'; });
  }
  function hudlOpen(file) {
    I.readRows(file).then(function (rows) {
      var h = -1;
      for (var i = 0; i < Math.min(rows.length, 15); i++) { var g = (rows[i] || []).map(hudlGuess).filter(Boolean); if (g.length >= 2 && (g.indexOf('r') >= 0 || g.indexOf('pt') >= 0)) { h = i; break; } }
      if (h < 0) throw new Error('Could not find the breakdown columns (like Play Type and Result). Pick them below or check this is a breakdown export.');
      var map = rows[h].map(hudlGuess), seen = {};
      map = map.map(function (k) { if (!k || seen[k]) return ''; seen[k] = 1; return k; });
      HUDL = { name: file.name, rows: rows, h: h, map: map, team: '', us: '', game_date: '', level: guessLevel() };
      hudlBuild(); VIEW = 'hudl'; render();
    }).catch(function (e) { toast(e.message || 'Could not read that file.'); });
  }
  function hudlHTML() {
    var H = HUDL, a = H.tags.filter(function (t) { return t.o === 'a'; }), b = H.tags.length - a.length, plays = {};
    a.forEach(function (t) { plays[t.pt] = (plays[t.pt] || 0) + 1; });
    var hasSide = H.map.indexOf('side') >= 0;
    return '<div class="dz-head"><div><h1><button type="button" class="btn btn-ghost btn-icon" data-back aria-label="Back">' + icon('i-back') + '</button>Hudl breakdown</h1><div class="dz-meta">' + esc(H.name) + '</div></div></div>' +
      '<section class="dz-sec"><h2>Check the columns</h2><p class="sub">coAIch matched the columns it recognized. Fix any that are wrong; the numbers below update.</p><div class="fr-map">' +
      H.rows[H.h].map(function (hd, i) { return '<label class="dz-field"><span>' + esc(hd || 'Column ' + (i + 1)) + '</span><select data-map="' + i + '"><option value="">Skip</option>' + ROLES.map(function (r) { return '<option value="' + r[0] + '"' + (H.map[i] === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></label>'; }).join('') +
      '</div></section>' +
      '<section class="dz-sec dz-mt"><h2>' + H.tags.length + ' possessions read</h2><p class="sub">' + (hasSide ? a.length + ' with the first team on offense, ' + b + ' with the other team.' : 'No offense/defense column, so every row counts as the team below on offense.') +
        (H.skipped ? ' ' + H.skipped + ' rows skipped because the result was not a shot, turnover or foul' + (H.unknown.length ? ': ' + esc(H.unknown.join(', ')) : '') + '.' : '') + '</p>' +
        '<div class="fr-chips">' + Object.keys(plays).map(function (k) { return '<span class="fr-chip on">' + esc(PNAME[k]) + ' ' + plays[k] + '</span>'; }).join('') + '</div>' +
        '<div class="dz-fields dz-mt">' +
          '<label class="dz-field"><span>' + (hasSide ? 'Team on offense in the O rows' : 'Team on offense') + '</span><input data-h="team" value="' + esc(H.team) + '" placeholder="Riverside"></label>' +
          (hasSide ? '<label class="dz-field"><span>Team on offense in the D rows</span><input data-h="us" value="' + esc(H.us) + '" placeholder="Northgate"></label>' : '<label class="dz-field"><span>Opponent</span><input data-h="us" value="' + esc(H.us) + '" placeholder="Northgate"></label>') +
          '<label class="dz-field"><span>Date</span><input type="date" data-h="game_date" value="' + esc(H.game_date) + '"></label>' +
          '<label class="dz-field"><span>Level</span><select data-h="level">' + LEVELS.map(function (o) { return '<option value="' + o[0] + '"' + (H.level === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
        '</div><div class="dz-box-bar"><button type="button" class="btn btn-primary" data-hudl-save' + (H.tags.length ? '' : ' disabled') + '>Save to the Film Room</button><button type="button" class="btn btn-ghost" data-back>Cancel</button></div></section>';
  }

  /* ---------- the scout ---------- */
  function scoutFor(team) {
    SCOUT = { team: team, busy: true }; VIEW = 'scout'; render();
    var games = GAMES.filter(function (g) { return same(g.team, team) || same(g.us, team); });
    Promise.all(games.map(function (g) { return api('/film/' + g.id).then(function (j) { return j.film; }); })).then(function (full) {
      var off = [], def = [], hudl = false, level = '';
      full.forEach(function (g) {
        var mine = same(g.team, team) ? 'a' : 'b';
        g.tags.forEach(function (t) { (t.o === mine ? off : def).push(t); });
        if (g.source === 'hudl') hudl = true; level = level || g.level;
      });
      SCOUT.report = SC.report(team, SC.summarize(off), SC.summarize(def), { games: full.length, hudl: hudl, women: women(level) });
      SCOUT.busy = false; SCOUT.tab = 0; render();
    }).catch(function (e) { SCOUT.busy = false; SCOUT.err = (e && e.error) || 'Could not load the film.'; render(); });
  }
  function same(a, b) { return String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '') === String(b || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function scoutHTML() {
    var S = SCOUT, head = '<div class="dz-head"><div><h1><button type="button" class="btn btn-ghost btn-icon" data-back aria-label="Back">' + icon('i-back') + '</button>' + esc(S.team) + ' scout</h1><div class="dz-meta">' + (S.report ? esc(S.report.subtitle) + '. Written by coAIch from your tags, no AI.' : '') + '</div></div>' +
      (S.report ? '<div class="fr-head-acts"><button type="button" class="btn btn-primary" data-scout-save>' + (S.savedUrl ? 'Saved' : 'Save to my Hub') + '</button>' + (S.savedUrl ? '<a class="btn" href="' + esc(S.savedUrl) + '">Open it</a>' : '') + '</div>' : '') + '</div>';
    if (S.busy) return head + '<div class="dz-loading" role="status"><div class="sk sk-h"></div><div class="sk"></div><div class="sk sk-tall"></div></div>';
    if (S.err) return head + '<p class="dz-small">' + esc(S.err) + '</p>';
    var tabs = S.report.tabs;
    return head + '<div class="tabs fr-tabs" role="tablist">' + tabs.map(function (t, i) { return '<button type="button" class="tab" role="tab" aria-selected="' + (i === S.tab) + '" data-tab="' + i + '">' + esc(t.name) + '</button>'; }).join('') + '</div>' +
      '<section class="dz-sec fr-report md">' + MD.render(tabs[S.tab].markdown) + '</section>';
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button, [data-seek]'); if (!b) return;
    var d = b.dataset;
    if (d.new != null) { G = { team: '', us: '', game_date: '', level: guessLevel(), tags: [], source: 'tagged' }; PEND = newPend(); VIEW = 'tag'; SAVE_STATE = 'Name the team on film, then load the video'; render(); return; }
    if (d.open) { api('/film/' + d.open).then(function (j) { G = j.film; G.tags = G.tags || []; PEND = newPend(); FILTER.o = 'a'; VIEW = 'tag'; SAVE_STATE = 'Saved · ' + G.tags.length + ' possessions'; render(); }).catch(function (x) { toast(x.error || 'Could not open that game.'); }); return; }
    if (d.del) { if (CONFIRM !== d.del) { CONFIRM = d.del; render(); return; } api('/film/' + d.del, { method: 'DELETE' }).then(function () { CONFIRM = null; toast('Deleted'); loadList(); }); return; }
    if (d.back != null) { if (VIEW === 'tag' && G && SAVE_STATE !== 'Saved · ' + G.tags.length + ' possessions' && G.tags.length) save(); cutStop(); VIEW = 'list'; HUDL = null; SCOUT = null; render(); loadList(); return; }
    if (d.k) { var p = d.k.split(':'); if (p[0] === 'r') finish(p[1], false); else set(p[0], p[1]); return; }
    if (d.swap != null) { PEND.o = PEND.o === 'a' ? 'b' : 'a'; paintPend(); return; }
    if (d.ft != null && AWAIT_FT) { if (+d.ft) AWAIT_FT.ft = +d.ft; AWAIT_FT = null; changed(); paint(); return; }
    if (d.seek != null) { var v = video(); if (v) { v.currentTime = Math.max(0, +d.seek - 2); v.play(); } else toast('Load the video to jump to a possession.'); return; }
    if (d.rm != null) { G.tags.splice(+d.rm, 1); changed(); paint(); return; }
    if (d.cutPlay != null) { cutPlay(); return; }
    if (d.cutStop != null) { cutStop(); return; }
    if (d.scout != null) { var sel = $('[data-scout-team]'); if (sel) scoutFor(sel.value); return; }
    if (d.scoutGame != null) { if (!G.team) { toast('Name the team on film first.'); return; } save().then(function () { return loadList(); }).then(function () { scoutFor(G.team); }); return; }
    if (d.tab != null && SCOUT) { SCOUT.tab = +d.tab; render(); return; }
    if (d.scoutSave != null && SCOUT && SCOUT.report && !SCOUT.savedUrl) {
      var R = SCOUT.report;
      api('/hub', { method: 'POST', body: JSON.stringify({ kind: 'report', title: R.title, data: { title: R.title, subtitle: R.subtitle, sources: R.sources, tabs: R.tabs } }) })
        .then(function (j) { SCOUT.savedUrl = 'report.html?id=' + j.id; toast('Saved to your Hub'); render(); }).catch(function (x) { toast(x.error || 'Could not save.'); });
      return;
    }
    if (d.hudlSave != null && HUDL) {
      if (!HUDL.team) { toast('Name the team on offense first.'); return; }
      api('/film', { method: 'POST', body: JSON.stringify({ team: HUDL.team, us: HUDL.us, opponent: HUDL.us, game_date: HUDL.game_date, level: HUDL.level, video_name: HUDL.name, source: 'hudl', tags: HUDL.tags }) })
        .then(function (j) { toast('Saved ' + j.possessions + ' possessions'); HUDL = null; VIEW = 'list'; loadList(); }).catch(function (x) { toast(x.error || 'Could not save.'); });
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target, d = t.dataset;
    if (d.video != null && t.files && t.files[0]) { if (VIDEO_URL) URL.revokeObjectURL(VIDEO_URL); VIDEO_URL = URL.createObjectURL(t.files[0]); G.video_name = t.files[0].name; changed(); renderTagger(); var v = video(); if (v) v.focus(); return; }
    if (d.hudl != null && t.files && t.files[0]) { hudlOpen(t.files[0]); t.value = ''; return; }
    if (d.g && G) {
      G[d.g] = t.value.trim(); changed();
      if (d.g === 'level') { $('#fr-court').outerHTML = courtSVG(); paintDots(); return; }
      // update names in place: rebuilding the page would reset the video
      var nm = $('#fr-name'); if (nm) nm.innerHTML = esc(G.team || 'New game') + (G.us ? ' <span class="fr-vs">vs ' + esc(G.us) + '</span>' : '');
      var f = $('.fr-filters'); if (f) f.innerHTML = filtersHTML();
      paintPend(); paintLive(); paintList(); return;
    }
    if (d.f != null) { FILTER[d.f] = t.value; if (d.f === 'o') FILTER.n = ''; var f2 = $('.fr-filters'); if (f2) f2.innerHTML = filtersHTML(); paintList(); paintDots(); return; }
    if (d.map != null && HUDL) { HUDL.map[+d.map] = t.value; hudlBuild(); render(); return; }
    if (d.h && HUDL) { HUDL[d.h] = t.value.trim(); if (d.h === 'level') return; return; }
  });
  document.addEventListener('pointerdown', function (e) {
    var svg = e.target.closest && e.target.closest('#fr-court'); if (!svg || !G) return;
    var r = svg.getBoundingClientRect();
    PEND.x = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 100) / 100;
    PEND.y = Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 100) / 100;
    stamp(); paintPend(); paintDots();
  });
  window.addEventListener('beforeunload', function (e) { if (VIEW === 'tag' && G && G.tags.length && /Not saved|Saving/.test(SAVE_STATE)) { save(); e.preventDefault(); e.returnValue = ''; } });

  render();
  if (key()) {
    api('/me').then(function (j) { PROFILE = j.profile || {}; }).catch(function () {});
    loadList();
  }
})();
