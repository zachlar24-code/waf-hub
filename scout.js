/* WAF scout writer (window.WAFScout): turns tagged possessions into a scouting report with fixed rules.
   No AI: every key comes from a threshold on the numbers, and every sentence names the number behind it.
   summarize() must match supabase/functions/_shared/film.js. */
(function () {
  'use strict';
  var PLAYS = { trans: 'Transition', pnr: 'P&R ball handler', roll: 'P&R roll man', iso: 'Isolation', post: 'Post up', spot: 'Spot up', offscr: 'Off screen', dho: 'Handoff', cut: 'Cut', putback: 'Putback', other: 'Other' };
  var DEFS = { man: 'Man', zone: 'Zone', press: 'Press' };
  var PLAY_KEYS = { Transition: 'trans', 'P&R ball handler': 'pnr', 'P&R roll man': 'roll', Isolation: 'iso', 'Post up': 'post', 'Spot up': 'spot', 'Off screen': 'offscr', Handoff: 'dho', Cut: 'cut', Putback: 'putback', Other: 'other' };
  // average points per possession by play type (rough high school / college baseline) used to judge "good" and "bad"
  var BASE = { trans: 1.05, pnr: 0.85, roll: 1.05, iso: 0.82, post: 0.88, spot: 0.95, offscr: 0.92, dho: 0.9, cut: 1.2, putback: 1.05, other: 0.85, all: 0.92 };
  var STOP = {
    trans: 'Get back first: three players sprint to the paint before anyone crashes the glass.',
    pnr: 'Pick one ball-screen coverage before the game and drill it. Make the handler give it up.',
    roll: 'Tag the roll man from the weak side every time. No free layups off the screen.',
    iso: 'Force the driver to his weak hand and have help one pass away, ready.',
    post: 'Front the post or send a double on the catch. Make them throw it back out.',
    spot: 'Close out high and run shooters off the line. No help off their shooters.',
    offscr: 'Trail every screen and talk early. Switch the late ones.',
    dho: 'Jump the handoff and deny the receiver.',
    cut: 'See man and ball. No ball-watching on the weak side.',
    putback: 'Hit a body on every shot and finish the possession with the rebound.',
    other: 'Keep them in the half court and make them run offense.'
  };
  var ATTACK = {
    trans: 'Push the pace: run on every miss and every turnover.',
    pnr: 'Put them in ball screens: high pick and roll until they stop it.',
    roll: 'Hit the roll man: screen, slip and dive hard.',
    iso: 'Clear a side for your best driver.',
    post: 'Throw it inside early and play off the post.',
    spot: 'Drive and kick: get catch-and-shoot threes.',
    offscr: 'Run your shooters off screens.',
    dho: 'Use handoffs to get downhill.',
    cut: 'Cut hard behind ball-watchers.',
    putback: 'Send two to the offensive glass.',
    other: 'Run your base offense.'
  };
  var GUARD = {
    spot: 'Stay attached. Never help off him.', pnr: 'Go over screens and make him give it up.', iso: 'Force him to his weak hand and show help early.',
    post: 'Front him and make every catch hard.', trans: 'Find him first in transition.', roll: 'Tag him on every roll.', offscr: 'Chase him over screens.',
    cut: 'Stay between him and the rim.', dho: 'Deny the handoff.', putback: 'Box him out every shot.', other: 'Make him work for every catch.'
  };

  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function pct(m, a) { return a ? Math.round((m / a) * 1000) / 10 : null; }
  function f2(v) { return (Math.round(v * 100) / 100).toFixed(2); }
  function points(t) { return (t.r === 'm2' ? 2 : t.r === 'm3' ? 3 : 0) + (t.ft || 0); }
  function zone(t) {
    if (t.r === 'm3' || t.r === 'x3') return 'three';
    if (t.x == null) return null;
    var fx = (t.x - 0.5) * 50, fy = t.y * 47 - 5.25, d = Math.hypot(fx, fy);
    if (d <= 4.5) return 'rim';
    if (Math.abs(fx) <= 7 && t.y * 47 <= 19) return 'paint';
    return 'mid';
  }
  function entries(o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); }

  function summarize(tags) {
    var S = { poss: tags.length, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, to: 0, fouled: 0 }, by = {}, def = {}, pl = {}, zn = {};
    tags.forEach(function (t) {
      var p = points(t), sh = /^[mx][23]$/.test(t.r), made = sh && t.r[0] === 'm', three = /3$/.test(t.r);
      S.pts += p; S.ftm += t.ft || 0;
      if (sh) { S.fga++; if (made) S.fgm++; if (three) { S.tpa++; if (made) S.tpm++; } }
      if (t.r === 'to') S.to++;
      if (t.r === 'fl' || t.ft) S.fouled++;
      var b = by[t.pt] || (by[t.pt] = { poss: 0, pts: 0, fgm: 0, fga: 0, to: 0 });
      b.poss++; b.pts += p; if (sh) { b.fga++; if (made) b.fgm++; } if (t.r === 'to') b.to++;
      if (t.df) { var d = def[t.df] || (def[t.df] = { poss: 0, pts: 0 }); d.poss++; d.pts += p; }
      if (t.n) {
        var q = pl[t.n] || (pl[t.n] = { num: t.n, poss: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, to: 0, plays: {} });
        q.poss++; q.pts += p; if (sh) { q.fga++; if (made) q.fgm++; if (three) { q.tpa++; if (made) q.tpm++; } } if (t.r === 'to') q.to++;
        q.plays[t.pt] = (q.plays[t.pt] || 0) + 1;
      }
      var z = sh ? zone(t) : null;
      if (z) { var w = zn[z] || (zn[z] = { fgm: 0, fga: 0 }); w.fga++; if (made) w.fgm++; }
    });
    var n = S.poss || 1, zones;
    if (Object.keys(zn).length) { zones = {}; entries(zn).forEach(function (e) { zones[e[0]] = { made: e[1].fgm, att: e[1].fga, pct: pct(e[1].fgm, e[1].fga), share_pct: r1((e[1].fga / (S.fga || 1)) * 100) }; }); }
    return {
      possessions: S.poss, points: S.pts, ppp: r2(S.pts / n),
      fg: S.fgm + '-' + S.fga, fg_pct: pct(S.fgm, S.fga), three: S.tpm + '-' + S.tpa, three_pct: pct(S.tpm, S.tpa),
      turnover_pct: r1((S.to / n) * 100), fouled_pct: r1((S.fouled / n) * 100), ft_made: S.ftm,
      play_types: entries(by).sort(function (a, b) { return b[1].poss - a[1].poss; }).map(function (e) {
        var v = e[1]; return { play: PLAYS[e[0]], poss: v.poss, freq_pct: r1((v.poss / n) * 100), ppp: r2(v.pts / v.poss), fg_pct: pct(v.fgm, v.fga), to: v.to };
      }),
      vs_defense: entries(def).map(function (e) { return { defense: DEFS[e[0]], poss: e[1].poss, ppp: r2(e[1].pts / e[1].poss) }; }),
      players: Object.keys(pl).map(function (k) { return pl[k]; }).sort(function (a, b) { return b.poss - a.poss; }).slice(0, 15).map(function (q) {
        return { num: q.num, poss: q.poss, usage_pct: r1((q.poss / n) * 100), pts: q.pts, ppp: r2(q.pts / q.poss), fg: q.fgm + '-' + q.fga, three: q.tpm + '-' + q.tpa, to: q.to,
          top_plays: entries(q.plays).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3).map(function (e) { return PLAYS[e[0]] + ' ' + e[1]; }).join(', '),
          top: entries(q.plays).sort(function (a, b) { return b[1] - a[1]; })[0][0] };
      }),
      shot_zones: zones
    };
  }

  /* ---------- the rules ---------- */
  function keysFor(team, off, def) {
    var K = [], n = off.possessions;
    off.play_types.forEach(function (p) {
      var k = PLAY_KEYS[p.play];
      if (p.poss < 5 || p.freq_pct < 10 || k === 'other') return;
      var edge = p.ppp - BASE[k];
      if (edge >= 0) K.push({ score: (p.freq_pct / 100) * (edge + 0.15) * 10, text: '**Take away their ' + p.play.toLowerCase().replace('p&r', 'P&R') + '.** ' + p.freq_pct + '% of their possessions, ' + f2(p.ppp) + ' points per possession (' + p.poss + ' possessions). ' + STOP[k] });
    });
    var star = off.players[0];
    if (star && star.usage_pct >= 20 && star.poss >= 8) K.push({ score: star.usage_pct / 40 + star.ppp / 3, text: '**Know #' + star.num + '.** He uses ' + star.usage_pct + '% of their possessions and scores ' + f2(star.ppp) + ' per possession (' + star.top_plays + '). ' + GUARD[star.top] });
    if (off.turnover_pct >= 18 && n >= 20) K.push({ score: off.turnover_pct / 30, text: '**Pressure the ball.** They turn it over on ' + off.turnover_pct + '% of possessions.' });
    var man = off.vs_defense.filter(function (d) { return d.defense === 'Man'; })[0], zn = off.vs_defense.filter(function (d) { return d.defense === 'Zone'; })[0];
    if (man && zn && man.poss >= 8 && zn.poss >= 8 && Math.abs(man.ppp - zn.ppp) >= 0.15) {
      var better = man.ppp < zn.ppp ? man : zn, worse = better === man ? zn : man;
      K.push({ score: Math.abs(man.ppp - zn.ppp) * 3, text: '**Play more ' + better.defense.toLowerCase() + '.** They score ' + f2(better.ppp) + ' per possession against ' + better.defense.toLowerCase() + ' (' + better.poss + ' possessions) and ' + f2(worse.ppp) + ' against ' + worse.defense.toLowerCase() + ' (' + worse.poss + ').' });
    }
    var z = off.shot_zones || {};
    if (z.three && z.three.share_pct >= 40 && z.three.pct >= 33 && z.three.att >= 10) K.push({ score: z.three.share_pct / 60, text: '**Run them off the line.** ' + z.three.share_pct + '% of their shots are threes, and they make ' + z.three.pct + '% (' + z.three.made + ' of ' + z.three.att + ').' });
    if (z.rim && z.rim.share_pct >= 35 && z.rim.att >= 8) K.push({ score: z.rim.share_pct / 60, text: '**Wall up the paint.** ' + z.rim.share_pct + '% of their shots are at the rim, at ' + z.rim.pct + '%.' });
    if (def && def.possessions >= 15) {
      var soft = def.play_types.filter(function (p) { return p.poss >= 5 && PLAY_KEYS[p.play] !== 'other' && p.ppp >= BASE[PLAY_KEYS[p.play]] + 0.1; }).sort(function (a, b) { return b.ppp - a.ppp; })[0];
      if (soft) K.push({ score: (soft.ppp - BASE[PLAY_KEYS[soft.play]]) * 2 + 0.3, text: '**Attack them with ' + soft.play.toLowerCase().replace('p&r', 'P&R') + '.** Their defense gives up ' + f2(soft.ppp) + ' per possession to it (' + soft.poss + ' possessions). ' + ATTACK[PLAY_KEYS[soft.play]] });
    }
    return K.sort(function (a, b) { return b.score - a.score; }).slice(0, 5).map(function (k) { return k.text; });
  }

  // women's teams: she/her for every player
  function she(md) { return md.replace(/He/g, 'She').replace(/he/g, 'she').replace(/him/g, 'her').replace(/his/g, 'her').replace(/His/g, 'Her'); }
  function table(head, rows) {
    return '| ' + head.join(' | ') + ' |\n|' + head.map(function () { return '---'; }).join('|') + '|\n' + rows.map(function (r) { return '| ' + r.join(' | ') + ' |'; }).join('\n');
  }
  function playTable(s) { return table(['Play type', 'Poss', 'Share', 'PPP', 'FG%', 'TO'], s.play_types.map(function (p) { return [p.play, p.poss, p.freq_pct + '%', f2(p.ppp), p.fg_pct == null ? '-' : p.fg_pct + '%', p.to]; })); }

  // team: the team being scouted. off = their offense, def = what their defense allowed. meta: { games, level, us }
  function report(team, off, def, meta) {
    meta = meta || {};
    var small = off.possessions < 40, keys = keysFor(team, off, def);
    var head = '**' + off.possessions + ' possessions** from ' + (meta.games || 1) + ' game' + (meta.games === 1 ? '' : 's') + ': ' + off.points + ' points, ' + f2(off.ppp) + ' per possession, ' + (off.fg_pct == null ? '-' : off.fg_pct + '%') + ' from the field, ' + (off.three_pct == null ? '-' : off.three_pct + '%') + ' from three (' + off.three + '), turnovers on ' + off.turnover_pct + '%.';
    var tabs = [];
    tabs.push({ name: 'Keys', markdown: '## Keys to the game\n\n' + (keys.length ? keys.map(function (k, i) { return (i + 1) + '. ' + k; }).join('\n') : 'Not enough tagged possessions yet to call keys. Tag at least one full game.') + '\n\n' + head + (small ? '\n\n_Small sample: fewer than 40 possessions. Treat these as early reads._' : '') });
    tabs.push({ name: 'Play types', markdown: '## What they run\n\n' + playTable(off) + '\n\n_PPP = points per possession. A typical possession is worth about ' + f2(BASE.all) + '._' });
    tabs.push({ name: 'Players', markdown: '## Every player\n\n' + table(['#', 'Poss', 'Usage', 'Pts', 'PPP', 'FG', '3PT', 'TO', 'Most used'], off.players.map(function (p) { return ['#' + p.num, p.poss, p.usage_pct + '%', p.pts, f2(p.ppp), p.fg, p.three, p.to, p.top_plays]; })) +
      '\n\n### How to guard them\n\n' + off.players.filter(function (p) { return p.poss >= 4; }).map(function (p) { return '- **#' + p.num + '** (' + p.usage_pct + '% usage, ' + f2(p.ppp) + ' PPP): ' + GUARD[p.top]; }).join('\n') });
    var z = off.shot_zones, zTxt = z ? table(['Zone', 'Made-Att', 'FG%', 'Share of shots'], ['rim', 'paint', 'mid', 'three'].filter(function (k) { return z[k]; }).map(function (k) { return [{ rim: 'At the rim', paint: 'Paint', mid: 'Midrange', three: 'Three' }[k], z[k].made + '-' + z[k].att, z[k].pct + '%', z[k].share_pct + '%']; })) : '_No shot spots tagged. Click the court while tagging to get shot zones._';
    var dTxt = off.vs_defense.length ? table(['Against', 'Poss', 'PPP'], off.vs_defense.map(function (d) { return [d.defense, d.poss, f2(d.ppp)]; })) : '_No defense tagged._';
    tabs.push({ name: 'Shots', markdown: '## Where they shoot\n\n' + zTxt + '\n\n## Against man, zone and press\n\n' + dTxt });
    if (def && def.possessions) tabs.push({ name: 'Their defense', markdown: '## What scores against them\n\n' + def.possessions + ' opponent possessions: ' + f2(def.ppp) + ' points per possession allowed, turnovers forced on ' + def.turnover_pct + '%.\n\n' + playTable(def) });
    if (meta.women) tabs.forEach(function (t) { t.markdown = she(t.markdown); });
    return {
      kind: 'report', title: team + ' scouting report', subtitle: (meta.games || 1) + ' game' + (meta.games === 1 ? '' : 's') + ' of film, ' + off.possessions + ' possessions',
      sources: 'Possessions tagged in the coAIch Film Room' + (meta.hudl ? ' and imported from Hudl breakdowns' : '') + '. Written by coAIch rules from the numbers; no AI.', tabs: tabs
    };
  }

  window.WAFScout = { summarize: summarize, report: report, keysFor: keysFor, points: points, zone: zone, PLAYS: PLAYS, DEFS: DEFS };
})();
