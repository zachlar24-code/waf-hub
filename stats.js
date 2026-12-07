/* WAF "Your stats" page: bring in box scores and season stats for teams with no public play-by-play
   (high school, most small schools). Files are read on this device by import.js; a coach checks the
   numbers, then Save sends them to /waf/stats, where the Game dashboard and the coach's AI read them. */
(function () {
  'use strict';
  var WAF = window.WAF || {}, I = window.WAFImport, root = document.documentElement;
  var API = String(WAF.api || '').replace(/\/+$/, '');
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function $(s, el) { return (el || document).querySelector(s); }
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

  var P = {}, SAVED = [], DRAFT = null, BUSY = '';
  var SHOW = ['num', 'name', 'gp', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'or', 'dr', 'reb', 'ast', 'stl', 'blk', 'to', 'pf'];
  var CLAUDE_PROMPT = 'Read the attached stat sheet (scorebook page, box score or export) and save it to WAF with save_stats. Copy the numbers exactly; leave out anything you cannot read and tell me what it was. Ask me which team is mine if the sheet does not say.';

  /* ---------- page ---------- */
  function render() {
    var r = $('#st-root');
    if (!key()) { r.innerHTML = '<section class="dz-sec dz-narrow"><h2>Open your Hub first</h2><p class="sub">This page uses your season pass key.</p><a class="btn btn-primary" href="index.html">Go to your Hub</a></section>'; return; }
    r.innerHTML =
      '<div class="dz-head"><div><h1>Your stats</h1><div class="dz-meta">Box scores and season stats for teams WAF has no play-by-play for. Your Game dashboard and your AI use them.</div></div></div>' +
      (DRAFT ? draftHTML() : addHTML()) + savedHTML();
  }
  function addHTML() {
    return '<section class="dz-sec"><h2>Add stats</h2><div class="st-ways">' +
      '<label class="st-way"><input type="file" class="sr-only" data-file accept=".xlsx,.csv,.tsv,.txt,text/csv">' + icon('i-up') + '<b>Upload a spreadsheet</b><span>Excel (.xlsx) or CSV: a MaxPreps, GameChanger or Hudl stats export, or your own sheet. Season totals, one game, or a play-by-play export.</span></label>' +
      '<label class="st-way"><input type="file" class="sr-only" data-photo accept="image/*" capture="environment">' + icon('i-cam') + '<b>Photo of the book</b><span>A scorebook page or a printed box score. Straight on, good light, one page per photo.</span></label>' +
      '<div class="st-way st-way-static">' + icon('i-chat') + '<b>Or send it to your Claude</b><span>Attach a photo, PDF or file in Claude and ask it to save the stats with WAF. Works for anything, and the numbers land here.</span><button type="button" class="btn btn-sm" data-copy-prompt>' + icon('i-copy') + 'Copy the ask</button></div>' +
      '</div>' + (BUSY ? '<p class="dz-small dz-mt" role="status">' + esc(BUSY) + '</p>' : '') + '</section>';
  }

  /* ---------- the draft: check it, name it, save it ---------- */
  function draftHTML() {
    var d = DRAFT, teams = d.sheets;
    var head = '<section class="dz-sec"><h2>Check before saving</h2><p class="sub">' + esc(d.note || 'Fix any number that looks wrong: tap a cell. Columns WAF did not recognize are skipped unless you pick what they are.') + '</p>';
    var body = teams.map(function (s, i) {
      var opts = function (v, list) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); };
      return '<div class="st-sheet" data-sheet="' + i + '"><div class="dz-fields">' +
        '<label class="dz-field"><span>Team</span><input data-k="team" value="' + esc(s.team) + '" placeholder="Team name"></label>' +
        '<label class="dz-field"><span>Whose stats</span><select data-k="side">' + opts(s.side, [['us', 'My team'], ['opp', 'An opponent'], ['skip', 'Do not save']]) + '</select></label>' +
        '<label class="dz-field"><span>What it covers</span><select data-k="kind">' + opts(s.kind, [['game', 'One game'], ['season', 'Season totals']]) + '</select></label>' +
        '<label class="dz-field"><span>Played</span><input data-k="opponent" value="' + esc(s.opponent || '') + '" placeholder="Opponent (one game)"></label>' +
        '<label class="dz-field"><span>Date</span><input data-k="game_date" type="date" value="' + esc(s.game_date || '') + '"></label>' +
        '</div>' + tableHTML(s, i) + '</div>';
    }).join('');
    var mapH = d.type === 'table' && d.header ? mapHTML(d) : '';
    return head + body + mapH + '<div class="dz-box-bar"><button type="button" class="btn btn-primary" data-save-draft>Save</button><button type="button" class="btn btn-ghost" data-cancel>Cancel</button></div></section>';
  }
  function cols(players) { return SHOW.filter(function (k) { return k === 'num' || k === 'name' || players.some(function (p) { return p[k] != null; }); }); }
  function tableHTML(s, i) {
    var c = cols(s.players);
    return '<div class="st-scroll"><table class="st-table"><thead><tr>' + c.map(function (k) { return '<th scope="col">' + esc(I.LABEL[k]) + '</th>'; }).join('') + '<th><span class="sr-only">Remove</span></th></tr></thead><tbody>' +
      s.players.map(function (p, r) {
        return '<tr>' + c.map(function (k) { return '<td><input aria-label="' + esc((p.name || '#' + p.num) + ' ' + I.LABEL[k]) + '" data-cell="' + i + ':' + r + ':' + k + '" value="' + esc(p[k] == null ? '' : p[k]) + '"' + (k === 'name' ? ' class="st-name"' : k === 'num' ? ' class="st-num"' : ' inputmode="decimal"') + '></td>'; }).join('') +
          '<td><button type="button" class="btn btn-ghost btn-icon btn-sm" data-drop="' + i + ':' + r + '" aria-label="Remove this row">' + icon('i-trash') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function mapHTML(d) {
    var opts = [['', 'Skip']].concat(SHOW.map(function (k) { return [k, I.LABEL[k]]; })).concat([['fg', 'FG made-att'], ['tp', '3PT made-att'], ['ft', 'FT made-att'], ['first', 'First name'], ['last', 'Last name']]);
    return '<details class="st-map"><summary>Columns (' + d.map.filter(Boolean).length + ' of ' + d.header.length + ' recognized)</summary><div class="dz-fields">' +
      d.header.map(function (h, i) { return '<label class="dz-field"><span>' + esc(h || '(blank)') + '</span><select data-map="' + i + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + ((d.map[i] || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'; }).join('') + '</div></details>';
  }
  function draftFrom(res, src) {
    var teamName = P.team_name || '';
    res.sheets.forEach(function (s, i) {
      s.kind = res.kind; s.source = src;
      if (!s.team && res.sheets.length === 1) s.team = '';
      // a two-team export: guess which one is the coach's
      var mine = teamName && String(s.team).toLowerCase().indexOf(String(teamName).toLowerCase().split(' ')[0]) >= 0;
      s.side = res.sheets.length === 1 ? 'opp' : (mine ? 'us' : 'opp');
      if (res.sheets.length === 2 && !s.opponent) s.opponent = res.sheets[1 - i].team;
    });
    return res;
  }

  /* ---------- saved ---------- */
  function savedHTML() {
    if (!SAVED.length) return '<section class="dz-sec dz-mt20"><h2>Saved</h2><p class="dz-small">Nothing yet. Charted games from Game mode show up here too.</p></section>';
    var byTeam = {};
    SAVED.forEach(function (r) { var k = r.team.toLowerCase().replace(/[^a-z0-9]/g, ''); (byTeam[k] = byTeam[k] || []).push(r); });
    return '<section class="dz-sec dz-mt20"><h2>Saved</h2><div class="st-teams">' + Object.keys(byTeam).map(function (k) {
      var rows = byTeam[k], a = I.aggregate(rows, rows[0].team), T = a.totals, pct = function (m, x) { return x ? Math.round((100 * m) / x) + '%' : '–'; };
      var top = a.players.slice().sort(function (x, y) { return (y.pts || 0) / (y.gp || 1) - (x.pts || 0) / (x.gp || 1); }).slice(0, 3);
      return '<article class="st-team"><header><h3>' + esc(rows[0].team) + '</h3><span class="dz-small">' + (rows[0].side === 'us' ? 'My team' : 'Opponent') + ' · ' + esc(a.from) + '</span></header>' +
        '<div class="st-kpis"><div><small>FT</small><b>' + pct(T.ftm, T.fta) + '</b><span>' + (T.fta ? T.ftm + '-' + T.fta : '') + '</span></div><div><small>3PT</small><b>' + pct(T.tpm, T.tpa) + '</b><span>' + (T.tpa ? T.tpm + '-' + T.tpa : '') + '</span></div><div><small>FG</small><b>' + pct(T.fgm, T.fga) + '</b><span>' + (T.fga ? T.fgm + '-' + T.fga : '') + '</span></div></div>' +
        (top.length ? '<p class="dz-small">Top scorers: ' + top.map(function (p) { return esc((p.num ? '#' + p.num + ' ' : '') + (p.name || '')) + ' ' + (p.gp ? (Math.round((10 * (p.pts || 0)) / p.gp) / 10) : p.pts || 0); }).join(', ') + ' a game</p>' : '') +
        '<ul class="st-rows">' + rows.map(function (r) { return '<li><span>' + (r.kind === 'season' ? 'Season totals' : 'vs ' + esc(r.opponent || '?')) + (r.game_date ? ' · ' + esc(r.game_date) : '') + ' · ' + esc(r.source) + '</span><button type="button" class="btn btn-ghost btn-sm" data-del="' + esc(r.id) + '">' + icon('i-trash') + 'Delete</button></li>'; }).join('') + '</ul></article>';
    }).join('') + '</div></section>';
  }
  // redraw without losing what the coach is typing into an open draft
  function refresh() { if (DRAFT && document.querySelector('[data-sheet]')) readDraftInputs(); render(); }
  function loadSaved() { return api('/stats?full=1').then(function (j) { SAVED = j.stats || []; refresh(); }, function (e) { if (e && e._status === 401) { lsSet('waf_key', ''); } refresh(); }); }

  /* ---------- reading ---------- */
  function onFile(file) {
    BUSY = 'Reading ' + file.name + '…'; render();
    I.readFile(file).then(function (res) {
      BUSY = ''; var src = /gamechanger|gc_/i.test(file.name) ? 'gamechanger' : /maxpreps/i.test(file.name) ? 'maxpreps' : /hudl/i.test(file.name) ? 'hudl' : /\.xlsx$/i.test(file.name) ? 'excel' : 'csv';
      DRAFT = draftFrom(res, src);
      DRAFT.note = res.type === 'play-by-play' ? 'Built box scores from ' + res.events.length + ' plays. Check the teams below; plays with no player name count for the team.' : '';
      render();
    }, function (e) { BUSY = ''; render(); toast(e.message || 'Could not read that file.'); });
  }
  function onPhoto(file) {
    BUSY = 'Reading the photo… this takes about 20 seconds.'; render();
    I.shrink(file).then(function (b64) { return api('/stats/photo', { method: 'POST', body: JSON.stringify({ image: b64, media_type: 'image/jpeg' }) }); })
      .then(function (j) {
        BUSY = '';
        var sheets = (j.teams || []).filter(function (t) { return (t.players || []).length; }).map(function (t) { return { team: t.team || '', players: t.players, final: t.final_score }; });
        if (!sheets.length) { render(); return toast('No player lines found in that photo. Try a closer, straighter shot.'); }
        DRAFT = draftFrom({ kind: 'game', type: 'photo', sheets: sheets }, 'photo');
        DRAFT.note = 'Read from your photo. Check every number against the book before saving' + (j.notes ? '. The reader said: ' + j.notes : '.');
        render();
      }, function (e) {
        BUSY = ''; render();
        if (e && (e.error === 'photo_reader_off' || e.error === 'photo_cap')) return handoff(e.note);
        toast((e && e.error) || 'Could not read the photo.');
      });
  }
  function handoff(note) {
    var r = $('#st-root .dz-sec');
    if (r) r.insertAdjacentHTML('beforeend', '<div class="dz-note dz-mt">' + icon('i-chat') + '<div><b>' + esc(note) + '</b><div class="dz-box-bar"><button type="button" class="btn btn-primary btn-sm" data-copy-prompt data-open>' + icon('i-copy') + 'Copy the ask and open Claude</button></div></div></div>');
  }

  function readDraftInputs() {
    document.querySelectorAll('[data-sheet]').forEach(function (el) {
      var s = DRAFT.sheets[+el.getAttribute('data-sheet')];
      el.querySelectorAll('[data-k]').forEach(function (inp) { s[inp.getAttribute('data-k')] = inp.value.trim(); });
    });
    document.querySelectorAll('[data-cell]').forEach(function (inp) {
      var p = inp.getAttribute('data-cell').split(':'), row = DRAFT.sheets[+p[0]].players[+p[1]], k = p[2], v = inp.value.trim();
      if (k === 'name' || k === 'num') row[k] = v; else if (v === '') delete row[k]; else if (!isNaN(+v)) row[k] = +v;
    });
  }
  function saveDraft(btn) {
    readDraftInputs();
    var todo = DRAFT.sheets.filter(function (s) { return s.side !== 'skip'; });
    if (!todo.length) return toast('Pick whose stats these are');
    var miss = todo.filter(function (s) { return !s.team; });
    if (miss.length) return toast('Add the team name');
    btn.disabled = true;
    var evs = DRAFT.events || [];
    Promise.all(todo.map(function (s) {
      var mine = evs.filter(function (e) { return e.team === s.team; }).map(function (e) { return { t: 'pbp', sd: s.side === 'us' ? 'us' : 'th', k: e.k, per: e.per, clock: e.clock, num: e.num }; });
      return api('/stats', { method: 'POST', body: JSON.stringify({ kind: s.kind, side: s.side, team: s.team, opponent: s.opponent, game_date: s.game_date, source: s.source, players: s.players, events: mine }) });
    })).then(function () { DRAFT = null; toast('Saved'); loadSaved(); }, function (e) { btn.disabled = false; toast((e && e.error) || 'Could not save. Try again.'); });
  }

  /* ---------- events ---------- */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-file') && t.files[0]) return onFile(t.files[0]);
    if (t.hasAttribute('data-photo') && t.files[0]) return onPhoto(t.files[0]);
    if (t.hasAttribute('data-map')) { readDraftInputs(); var old = DRAFT.sheets[0]; I.remap(DRAFT, +t.getAttribute('data-map'), t.value); ['team', 'side', 'kind', 'opponent', 'game_date', 'source'].forEach(function (k) { DRAFT.sheets[0][k] = old[k]; }); render(); }
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) return setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    if (t.hasAttribute('data-copy-prompt')) {
      var done = function () { toast('Copied. Paste it in Claude with the photo or file attached.'); if (t.hasAttribute('data-open')) window.open('https://claude.ai/new', '_blank', 'noopener'); };
      return navigator.clipboard ? navigator.clipboard.writeText(CLAUDE_PROMPT).then(done, done) : done();
    }
    if (t.hasAttribute('data-cancel')) { DRAFT = null; return render(); }
    if (t.hasAttribute('data-save-draft')) return saveDraft(t);
    if (t.hasAttribute('data-drop')) { readDraftInputs(); var d = t.getAttribute('data-drop').split(':'); DRAFT.sheets[+d[0]].players.splice(+d[1], 1); return render(); }
    if (t.hasAttribute('data-del')) {
      if (t.getAttribute('data-armed') !== '1') { t.setAttribute('data-armed', '1'); t.lastChild.textContent = 'Tap again'; setTimeout(function () { if (t.isConnected) { t.removeAttribute('data-armed'); t.lastChild.textContent = 'Delete'; } }, 3000); return; }
      t.disabled = true; return api('/stats/' + encodeURIComponent(t.getAttribute('data-del')), { method: 'DELETE' }).then(loadSaved, function () { t.disabled = false; toast('Could not delete. Try again.'); });
    }
  });

  render();
  if (key()) {
    api('/profile').then(function (j) { P = (j && j.profile) || {}; }, function () {});
    loadSaved();
  }
})();
