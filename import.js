/* WAF stat imports for the Hub (window.WAFImport): Excel (.xlsx) and CSV files, GameChanger / MaxPreps / Hudl
   exports, play-by-play exports, and scorebook photos. Files are read here in the browser (nothing leaves the
   device until the coach taps Save); photos go to /waf/stats/photo. Output is always the same shape:
   players [{ num, name, gp, min, pts, fgm, fga, tpm, tpa, ftm, fta, or, dr, reb, ast, stl, blk, to, pf }]. */
(function () {
  'use strict';
  var KEYS = ['gp', 'min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'or', 'dr', 'reb', 'ast', 'stl', 'blk', 'to', 'pf'];
  var LABEL = { num: '#', name: 'Player', gp: 'GP', min: 'Min', pts: 'PTS', fgm: 'FGM', fga: 'FGA', tpm: '3PM', tpa: '3PA', ftm: 'FTM', fta: 'FTA', or: 'OREB', dr: 'DREB', reb: 'REB', ast: 'AST', stl: 'STL', blk: 'BLK', to: 'TO', pf: 'PF' };

  /* ---------- .xlsx: a zip of XML files ---------- */
  function inflate(bytes) {
    var ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(buf) {
    var u = new Uint8Array(buf), v = new DataView(buf), e = -1;
    for (var i = u.length - 22; i >= Math.max(0, u.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) return Promise.reject(new Error('not a zip'));
    var n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), files = {}, jobs = [], dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      var name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      var start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), data = u.subarray(start, start + size);
      if (/^xl\/(sharedStrings|worksheets\/sheet\d+|workbook)\.xml$/.test(name)) jobs.push((function (nm, m, d) { return (m === 8 ? inflate(d) : Promise.resolve(d)).then(function (b) { files[nm] = dec.decode(b); }); })(name, method, data));
      p += 46 + nl + xl + cl;
    }
    return Promise.all(jobs).then(function () { return files; });
  }
  function colIndex(ref) { var m = String(ref).match(/^([A-Z]+)/), n = 0; if (!m) return 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }
  function readXlsx(buf) {
    return unzip(buf).then(function (f) {
      var P = new DOMParser(), shared = [];
      if (f['xl/sharedStrings.xml']) Array.prototype.forEach.call(P.parseFromString(f['xl/sharedStrings.xml'], 'application/xml').getElementsByTagName('si'), function (si) { shared.push(si.textContent); });
      var sheets = Object.keys(f).filter(function (k) { return /worksheets\/sheet\d+\.xml$/.test(k); }).sort();
      var best = null;
      sheets.forEach(function (s) {
        var doc = P.parseFromString(f[s], 'application/xml'), rows = [];
        Array.prototype.forEach.call(doc.getElementsByTagName('row'), function (r) {
          var row = [];
          Array.prototype.forEach.call(r.getElementsByTagName('c'), function (c) {
            var t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0], val = '';
            if (t === 's') val = shared[+(vEl && vEl.textContent)] || '';
            else if (t === 'inlineStr') val = c.textContent;
            else val = vEl ? vEl.textContent : '';
            row[colIndex(c.getAttribute('r'))] = val;
          });
          for (var i = 0; i < row.length; i++) if (row[i] == null) row[i] = '';
          rows.push(row);
        });
        if (!best || rows.length > best.length) best = rows;
      });
      return best || [];
    });
  }

  /* ---------- CSV ---------- */
  function readCsv(text) {
    var rows = [], row = [], cell = '', q = false, sep = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
  }

  /* ---------- headers: what each column means ---------- */
  var SYN = {
    num: ['#', 'no', 'num', 'number', 'jersey', 'jersey#', 'uni', 'jer'],
    name: ['player', 'name', 'playername', 'athlete', 'players', 'fullname'],
    first: ['first', 'firstname'], last: ['last', 'lastname'],
    gp: ['gp', 'g', 'games', 'gamesplayed'], min: ['min', 'mins', 'mp', 'minutes'],
    pts: ['pts', 'points', 'totalpoints', 'tp'],
    fgm: ['fgm', 'fgmade', 'fieldgoalsmade'], fga: ['fga', 'fgatt', 'fgattempts', 'fieldgoalsattempted', 'fieldgoalattempts'],
    fg: ['fg', 'fgm-a', 'fgm/a', 'fgma', 'fieldgoals'],
    tpm: ['3pm', '3fgm', '3ptm', '3pfgm', '3pmade', '3ptmade', 'tpm', '3fgmade', '3ptfgm', 'threepointersmade'],
    tpa: ['3pa', '3fga', '3pta', '3pattempts', '3ptatt', 'tpa', '3fgatt', '3ptfga', 'threepointersattempted'],
    tp: ['3pt', '3p', '3fg', '3ptfg', '3pm-a', '3fgm-a', '3ptm-a', '3pm/a', 'threepointers'],
    ftm: ['ftm', 'ftmade', 'freethrowsmade'], fta: ['fta', 'ftatt', 'ftattempts', 'freethrowsattempted'], ft: ['ft', 'ftm-a', 'ftm/a', 'freethrows'],
    or: ['oreb', 'or', 'off', 'offreb', 'offensiverebounds', 'orb', 'offrebounds'], dr: ['dreb', 'dr', 'def', 'defreb', 'defensiverebounds', 'drb', 'defrebounds'],
    reb: ['reb', 'tr', 'tot', 'totreb', 'rebounds', 'trb', 'rb', 'totalrebounds'],
    ast: ['ast', 'a', 'assists', 'as'], stl: ['stl', 'st', 'steals', 'sb'], blk: ['blk', 'bs', 'blocks', 'bk', 'b', 'blkshots'],
    to: ['to', 'tov', 'turnovers'], pf: ['pf', 'fouls', 'f', 'pfs', 'fls', 'personalfouls'],
    ppg: ['ppg', 'pts/g', 'ptspg', 'pointspergame', 'avg', 'pts/gm'], rpg: ['rpg', 'reb/g'], apg: ['apg', 'ast/g'],
    desc: ['description', 'play', 'event', 'action', 'playdescription', 'details', 'detail'], team: ['team', 'teamname', 'tm'], per: ['period', 'qtr', 'quarter', 'half', 'per'], clock: ['time', 'clock', 'gameclock']
  };
  var LOOK = {}; Object.keys(SYN).forEach(function (k) { SYN[k].forEach(function (s) { LOOK[s] = k; }); });
  function norm(h) { h = String(h || '').trim().toLowerCase(); if (h === '#' || h === 'no.') return h === '#' ? '#' : 'no'; return h.replace(/%$/, 'PCT').replace(/[^a-z0-9#\/\-]/g, ''); }
  function guess(h) { var n = norm(h); return /PCT$/.test(n) ? '' : (LOOK[n] || ''); }
  function headerRow(rows) {
    var best = -1, score = 0;
    for (var i = 0; i < Math.min(rows.length, 15); i++) { var s = rows[i].filter(function (c) { return guess(c); }).length; if (s > score) { score = s; best = i; } }
    return score >= 3 ? best : -1;
  }

  /* ---------- table -> players ---------- */
  function pair(v) { var m = String(v).match(/^\s*(\d+)\s*[-\/]\s*(\d+)\s*$/); return m ? [+m[1], +m[2]] : null; }
  function n(v) { var s = String(v == null ? '' : v).trim(); return s === '' || s === '-' || isNaN(+s) ? null : +s; }
  function toPlayers(rows, h, map) {
    var out = [], team = null;
    rows.slice(h + 1).forEach(function (r) {
      var p = {}, first = '', last = '';
      map.forEach(function (k, i) {
        if (!k) return; var v = r[i];
        if (k === 'num') p.num = String(v || '').trim().replace(/^#/, '');
        else if (k === 'name') p.name = String(v || '').trim();
        else if (k === 'first') first = String(v || '').trim(); else if (k === 'last') last = String(v || '').trim();
        else if (k === 'fg' || k === 'tp' || k === 'ft') { var pr = pair(v); if (pr) { p[{ fg: 'fgm', tp: 'tpm', ft: 'ftm' }[k]] = pr[0]; p[{ fg: 'fga', tp: 'tpa', ft: 'fta' }[k]] = pr[1]; } }
        else if (k === 'ppg' || k === 'rpg' || k === 'apg') { if (n(v) != null) p['_' + k] = n(v); }
        else if (KEYS.indexOf(k) >= 0) { if (n(v) != null) p[k] = n(v); }
      });
      if (!p.name && (first || last)) p.name = (first + ' ' + last).trim();
      if (p.name && /,/.test(p.name) && !first) { var sp = p.name.split(','); p.name = (sp[1] + ' ' + sp[0]).trim(); }
      // per-game averages only: turn them into totals
      if (p.pts == null && p._ppg != null && p.gp) p.pts = Math.round(p._ppg * p.gp);
      if (p.reb == null && p._rpg != null && p.gp) p.reb = Math.round(p._rpg * p.gp);
      if (p.ast == null && p._apg != null && p.gp) p.ast = Math.round(p._apg * p.gp);
      delete p._ppg; delete p._rpg; delete p._apg;
      var stats = KEYS.some(function (k) { return p[k] != null; });
      if (!stats || (!p.name && !p.num)) return;
      if (p.num && !/^\d{1,3}$/.test(p.num) && !p.name) { p.name = p.num; p.num = ''; }
      if (/^(totals?|team( totals?)?|opponents?)$/i.test(p.name || '')) { if (!team) { p.name = 'Team'; team = p; } return; }
      out.push(p);
    });
    if (!out.length && team) out.push(team);
    return out;
  }

  /* ---------- play-by-play exports (one row per play) ---------- */
  function classify(t) {
    t = String(t || '').toLowerCase();
    var miss = /miss/.test(t), make = !miss && /\b(made|makes|make|good|scores?|hits?)\b/.test(t), three = /\b3\s?-?(pt|pointer|point)|three|\b3fg|3-point/.test(t);
    if (/free throw|\bft\b/.test(t)) return make ? ['ftm'] : miss ? ['fta'] : [];
    if (make || miss) { if (!/(layup|jump|shot|dunk|tip|hook|fg|three|3|pointer|field goal|floater)/.test(t)) return []; return three ? [make ? 'tpm' : 'tpa'] : [make ? 'fgm' : 'fga']; }
    if (/rebound/.test(t)) return [/offensive|\boff\b/.test(t) ? 'or' : 'dr'];
    if (/turnover|travel|lost ball|bad pass|offensive foul|charge|\btov\b|3 sec|backcourt/.test(t)) return ['to'];
    if (/steal/.test(t)) return ['stl'];
    if (/block/.test(t)) return ['blk'];
    if (/foul/.test(t)) return ['pf'];
    if (/assist/.test(t)) return ['ast'];
    return [];
  }
  function fromPbp(rows, h, map) {
    var ix = function (k) { return map.indexOf(k); }, di = ix('desc'), ti = ix('team'), pi = ix('per'), ci = ix('clock'), ni = ix('name'), nui = ix('num');
    var teams = {}, events = [];
    rows.slice(h + 1).forEach(function (r) {
      var text = r[di], tm = ti >= 0 ? String(r[ti] || '').trim() : '', ks = classify(text);
      if (!ks.length || !tm) return;
      var num = nui >= 0 ? String(r[nui] || '').replace(/^#/, '').trim() : ((String(text).match(/#\s?(\d{1,2})\b/) || [])[1] || '');
      var name = ni >= 0 ? String(r[ni] || '').trim() : '';
      var lead = name.match(/^#?\s?(\d{1,2})\s+(.*)$/); if (lead) { if (!num) num = lead[1]; name = lead[2].trim(); }
      var T = teams[tm] = teams[tm] || {}, pk = (num || '') + '|' + (name || ''), P = T[pk] = T[pk] || { num: num, name: name || (num ? '#' + num : 'Team') };
      ks.forEach(function (k) {
        // the box keeps made and attempted: a make counts toward both, a miss only toward attempts
        if (k === 'fgm') { P.fgm = (P.fgm || 0) + 1; P.fga = (P.fga || 0) + 1; P.pts = (P.pts || 0) + 2; }
        else if (k === 'tpm') { P.tpm = (P.tpm || 0) + 1; P.tpa = (P.tpa || 0) + 1; P.fgm = (P.fgm || 0) + 1; P.fga = (P.fga || 0) + 1; P.pts = (P.pts || 0) + 3; }
        else if (k === 'fga') P.fga = (P.fga || 0) + 1;
        else if (k === 'tpa') { P.tpa = (P.tpa || 0) + 1; P.fga = (P.fga || 0) + 1; }
        else if (k === 'ftm') { P.ftm = (P.ftm || 0) + 1; P.fta = (P.fta || 0) + 1; P.pts = (P.pts || 0) + 1; }
        else if (k === 'fta') P.fta = (P.fta || 0) + 1;
        else P[k] = (P[k] || 0) + 1;
        events.push({ t: 'pbp', team: tm, k: k, num: num, per: pi >= 0 ? String(r[pi] || '') : '', clock: ci >= 0 ? String(r[ci] || '') : '' });
      });
    });
    return { teams: Object.keys(teams).map(function (t) { return { team: t, players: Object.keys(teams[t]).map(function (k) { return teams[t][k]; }) }; }), events: events };
  }

  /* ---------- a file -> one or more team sheets ---------- */
  function readFile(file) {
    var name = (file.name || '').toLowerCase();
    if (/\.xls$/.test(name)) return Promise.reject(new Error('This is an old .xls file. In Excel, choose File > Save As > .xlsx (or .csv) and upload that.'));
    var rowsP = /\.xlsx$/.test(name) ? file.arrayBuffer().then(readXlsx) : file.text().then(readCsv);
    return rowsP.then(function (rows) {
      var h = headerRow(rows);
      if (h < 0) throw new Error('Could not find a stats header row (like PTS, FGM, 3PA, FT) in this file.');
      var map = rows[h].map(guess);
      if (map.indexOf('desc') >= 0 && map.filter(function (k) { return KEYS.indexOf(k) >= 0; }).length < 3) {
        if (map.indexOf('team') < 0) throw new Error('This looks like a play-by-play export, but it has no team column, so plays cannot be split by team.');
        var pb = fromPbp(rows, h, map);
        if (!pb.teams.length) throw new Error('No plays in this export could be read.');
        return { kind: 'game', type: 'play-by-play', sheets: pb.teams, events: pb.events, header: rows[h], map: map };
      }
      var players = toPlayers(rows, h, map), seasonish = players.some(function (p) { return (p.gp || 0) > 1; });
      if (!players.length) throw new Error('Found the header row but no player lines under it.');
      return { kind: seasonish ? 'season' : 'game', type: 'table', sheets: [{ team: '', players: players }], header: rows[h], map: map, rows: rows, h: h };
    });
  }
  function remap(res, i, key) { res.map[i] = key; res.sheets = [{ team: res.sheets[0].team, players: toPlayers(res.rows, res.h, res.map) }]; return res; }

  /* ---------- photos: shrink on the device, then read on the server ---------- */
  function shrink(file) {
    return createImageBitmap(file).then(function (bm) {
      var s = Math.min(1, 2000 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
      c.width = Math.round(bm.width * s); c.height = Math.round(bm.height * s);
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
    }).then(function (blob) {
      return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = bad; r.readAsDataURL(blob); });
    });
  }

  /* ---------- a team's season from saved rows (same rules as the server's team_stats) ---------- */
  function same(a, b) { return String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '') === String(b || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function isTeam(p) { return /^(team|totals?)$/i.test(p.name || ''); }
  function aggregate(rows, team) {
    var mine = rows.filter(function (r) { return same(r.team, team); }); if (!mine.length) return null;
    var season = mine.filter(function (r) { return r.kind === 'season'; }).sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; })[0];
    var games = mine.filter(function (r) { return r.kind === 'game'; }), P = {}, T = {};
    var add = function (p, gp) { var k = (p.num ? '#' + p.num : '') + '|' + String(p.name || '').toLowerCase(), o = P[k] = P[k] || { num: p.num, name: p.name, gp: 0 }; KEYS.forEach(function (s) { if (s !== 'gp' && p[s] != null) o[s] = (o[s] || 0) + p[s]; }); o.gp += gp; };
    var sum = function (list) { list.forEach(function (p) { KEYS.forEach(function (s) { if (s !== 'gp' && p[s] != null) T[s] = (T[s] || 0) + p[s]; }); }); };
    (season ? [season] : games).forEach(function (g) {
      var ps = (g.data && g.data.players) || [], ind = ps.filter(function (p) { return !isTeam(p); });
      ps.forEach(function (p) { if (!isTeam(p)) add(p, season ? (p.gp || 0) : 1); });
      sum(ind.length ? ind : ps.filter(isTeam));
    });
    var players = Object.keys(P).map(function (k) { return P[k]; });
    return { team: team, from: season ? 'season sheet' : games.length + ' game' + (games.length === 1 ? '' : 's'), games: season ? Math.max.apply(null, [0].concat(players.map(function (p) { return p.gp || 0; }))) : games.length, totals: T, players: players, charted: games.filter(function (g) { return g.data && g.data.events; }).length };
  }

  window.WAFImport = { readFile: readFile, remap: remap, shrink: shrink, aggregate: aggregate, KEYS: KEYS, LABEL: LABEL, SYN: SYN, guess: guess };
})();
