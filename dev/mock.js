/* Dev only. Loaded by app.js when the URL has ?mock=1. Fakes every Hub endpoint
   with made-up teams and numbers. Any key works except "bad" (returns 401).
   State lives in sessionStorage so deletes and new notes survive page changes. */
(function () {
  'use strict';

  var DAY = 86400000;
  function ago(days, hours) { return new Date(Date.now() - days * DAY - (hours || 0) * 3600000).toISOString(); }

  var RIV = { name: 'Riverside', colors: ['#0b3d91', '#f2a900'] };
  var NG = { name: 'Northgate', colors: ['#7a1f2b', '#e6e1d6'] };
  var LV = { name: 'Lakeview', colors: ['#1f6f50', '#ffffff'] };
  var EF = { name: 'Eastfield', colors: ['#f0f0f0', '#222222'] };

  var SCOUT = [
    { name: 'Game plan', markdown: [
      '## Keys to the game',
      '1. **Keep #4 Dorsey out of the paint.** He scores 1.08 points per possession on drives and gets to the line 7.2 times a game.',
      '  - Ice every side ball screen. Push him to the baseline and the big.',
      '  - Weak-side help comes from the low man, not the nail.',
      '2. **Win the glass on their misses.** Northgate grabs 34.1% of its own misses, 2nd in the conference.',
      '  - All five crash on our shots only when we have a guard back.',
      '  - Hit first on #33 Okafor. He has 41 offensive boards in 12 games.',
      '3. **Make them shoot over the zone.** They are 29.8% from three against zone, 36.4% against man.',
      '4. **Run after makes.** They take 4.1 seconds to get back on made baskets and give up 1.21 PPP in early offense.',
      '',
      '## The numbers that matter',
      '| | Northgate | Riverside | D-II rank (NG) |',
      '|:--|--:|--:|--:|',
      '| Pace (poss/40) | 71.8 | 68.2 | 54th |',
      '| Off. rating | 109.4 | 106.1 | 38th |',
      '| Def. rating | 101.7 | 99.8 | 61st |',
      '| eFG% | 52.6% | 51.0% | 44th |',
      '| TO% | 14.9% | 17.3% | 22nd |',
      '| OREB% | 34.1% | 28.7% | 17th |',
      '| FT rate | 0.362 | 0.298 | 31st |',
      '| 3PA rate | 33.5% | 41.2% | 198th |',
      '',
      '> They have won 6 straight, but four of those came against teams outside the top 150. Their two losses were to the only zone teams they played.',
      '',
      '## Rotation',
      'Starters play about 72% of minutes. **#11 Haines** is the first guard off the bench and plays the last 4 minutes of close games. Their bench scores 14.3 points a game, 9th of 11 in the conference.',
      '',
      '---',
      '*Built from Northgate box scores and play-by-play for 12 games through Dec 3.*'
    ].join('\n') },
    { name: 'Their offense', markdown: [
      '## How they score',
      '| Play type | Freq | PPP | Pctile |',
      '|:--|--:|--:|--:|',
      '| P&R ball handler | 21.4% | 0.94 | 71 |',
      '| Spot up | 19.8% | 0.98 | 58 |',
      '| Transition | 16.2% | 1.14 | 66 |',
      '| Post up | 11.0% | 0.91 | 63 |',
      '| Putbacks | 8.7% | 1.19 | 82 |',
      '| Cuts | 7.1% | 1.31 | 74 |',
      '| Isolation | 6.3% | 0.79 | 41 |',
      '| Handoffs | 5.2% | 0.88 | 49 |',
      '',
      '## Sets to know',
      '### Horns flare (their go-to out of timeouts)',
      '- 4 and 5 at the elbows, wings in the corners.',
      '- Ball goes to the 4, 5 sets a flare for the 2 coming off the top.',
      '  - If we top-lock the 2, the 4 hands off to Dorsey on the slip.',
      '- **Call:** switch the flare. Our 4 and 2 are interchangeable on this.',
      '',
      '### "Chicago" (pin-down into handoff)',
      '1. 2 runs off a pin-down from the 5 on the left block.',
      '2. 5 follows into a handoff at the top of the key.',
      '3. If the defender trails, 5 rolls hard. That is where Okafor gets his dunks.',
      '',
      '## Late clock',
      'Under 7 seconds they clear for Dorsey at the top. He shoots 31% on those possessions and passes out of only 1 in 5. Load up and live with the pull-up.'
    ].join('\n') },
    { name: 'Their defense', markdown: [
      '## What they play',
      '- **Man:** 81% of half-court possessions. Switch 1 through 3, show on ball screens with the 5.',
      '- **2-3 zone:** 14%, mostly after timeouts and free throws.',
      '- **1-2-2 press:** after made free throws in the second half only. They give up 1.09 PPP on it.',
      '',
      '## Where they break',
      '| Situation | PPP allowed | What we saw |',
      '|:--|--:|:--|',
      '| Short roll after the show | 1.18 | The 4 is late to tag the roller. |',
      '| Second side after a skip | 1.06 | Closeouts are flat and high. |',
      '| Post up vs switch | 1.02 | Their 1 ends up on our 4 after any switch. |',
      '| Transition after a miss | 1.21 | Only two get back when the 5 crashes. |',
      '',
      '## Things to run',
      '1. Spread ball screen with the 5 slipping early. Make the 4 make a decision.',
      '2. Skip-skip against the zone. Their back-line wing does not rotate on the second skip.',
      '3. Throw it to the switch. When #11 Haines is on Miller, post it every time.'
    ].join('\n') },
    { name: 'Player cards', markdown: [
      '## Starters',
      '| # | Player | Pos | MPG | PPG | 3P% | Notes |',
      '|--:|:--|:-:|--:|--:|--:|:--|',
      '| 4 | Marcus Dorsey | G | 33.1 | 18.7 | 33.9% | Right hand only on drives. Ice him. |',
      '| 2 | Theo Brandt | G | 30.4 | 11.2 | 41.0% | Catch and shoot. Run him off the line. |',
      '| 24 | Silas Grant | W | 27.8 | 9.4 | 35.2% | Cutter. Watch backdoor when we deny. |',
      '| 15 | Ray Whitfield | F | 25.6 | 8.1 | 28.6% | Pick and pop is a decoy. Help off. |',
      '| 33 | Dante Okafor | C | 26.9 | 12.6 | n/a | 3.4 offensive boards. Hit first. |',
      '',
      '## Bench',
      '- **#11 Kyle Haines** (G): 17 minutes, 6.4 points. Small and turnover prone. Pressure him.',
      '- **#21 Ben Osei** (F): 12 minutes. Plays when Okafor sits. 4 fouls in 3 of his last 5 games.',
      '- **#5 Jalen Ruiz** (G): 8 minutes, spot shooter, 9 of 20 from three.',
      '',
      '## Matchups',
      '| Our player | Guards | Why |',
      '|:--|:--|:--|',
      '| #3 Miller | #4 Dorsey | Best on-ball defender. Ice him. |',
      '| #10 Ochoa | #2 Brandt | Stay attached. No help off him. |',
      '| #22 Little | #33 Okafor | Body him before the shot goes up. |'
    ].join('\n') },
    { name: 'What to run', markdown: [
      '## Offense',
      '### 1. Spain pick and roll',
      '- **Why:** their 5 shows high, and the back screen on him frees our roller.',
      '- **Who:** Miller handles, Little rolls, Ochoa back-screens.',
      '- **Look for:** the lob first, then the pop to Ochoa.',
      '',
      '### 2. Zone: "Skip 2"',
      '1. Ball to the wing, 4 flashes high post.',
      '2. Skip to the opposite corner, then skip back to the wing.',
      '3. Shot or one drive to the rim. Their back-line wing will not get there.',
      '',
      '## Defense',
      '- Start in man, **ice** all side ball screens, switch 1 through 3 off the ball.',
      '- Go to the 2-3 zone after every timeout in the second half.',
      '- No press. They handle it well (0.71 TO per 10 press possessions).',
      '',
      '## Out of bounds',
      '| Situation | Call | Target |',
      '|:--|:--|:--|',
      '| Baseline, need a 3 | Box stack | Ochoa in the corner |',
      '| Baseline, need 2 | Ram | Little on the duck-in |',
      '| Sideline, under 5 sec | Zipper | Miller at the top |',
      '',
      'Clip list for film: [Northgate team page](https://example.com/northgate/basketball)'
    ].join('\n') }
  ];

  var GAMEPLAN_NG = [
    { name: 'Summary', markdown: '## Three things\n1. Ice Dorsey on every side ball screen.\n2. Hit Okafor before the shot goes up.\n3. Zone after second-half timeouts.\n\n## Minutes plan\n| Player | Target min | Note |\n|:--|--:|:--|\n| Miller | 34 | On Dorsey all night |\n| Ochoa | 30 | |\n| Little | 28 | Watch fouls |\n| Reed | 22 | First guard off |\n| Barnes | 18 | Zone back line |' },
    { name: 'Offense', markdown: '## Early\n- Run after makes. Their 5 jogs back.\n- Drag screen for Miller if nothing in 4 seconds.\n\n## Half court\n- Spain P&R, then Skip 2 against the zone.\n- Post the switch when Haines is on Miller.' },
    { name: 'Defense', markdown: '## Base\nMan, ice side ball screens, switch 1 through 3.\n\n## Special\n- Late clock: load up on Dorsey, make him pass.\n- After timeouts in the 2nd half: 2-3 zone.' }
  ];

  var PRACTICE = [
    { name: 'Plan', markdown: [
      '## Tuesday, 3:30 to 5:00',
      'Focus: **ice coverage** and **block-out first**.',
      '',
      '| Time | Min | Drill | Points of emphasis |',
      '|:--|--:|:--|:--|',
      '| 3:30 | 10 | Dynamic warm-up | |',
      '| 3:40 | 8 | Partner passing, 2 balls | Feet set before the catch |',
      '| 3:48 | 12 | Ice it 2-on-2 | Top foot high, force baseline |',
      '| 4:00 | 10 | Shell with skip | Closeout short, high hands |',
      '| 4:10 | 12 | Block-out war, 3-on-3 | Hit first, then find the ball |',
      '| 4:22 | 15 | Northgate sets vs scout team | Horns flare, Chicago |',
      '| 4:37 | 15 | 5-on-5, late clock | Load up on Dorsey |',
      '| 4:52 | 8 | Free throws, pairs | 1-and-1 pressure |',
      '',
      '## Scout team',
      '- #20 plays Dorsey: right hand only, attack every screen.',
      '- #41 plays Okafor: crash every shot.',
      '',
      '## Notes',
      '> Little sits out of the block-out war. Ankle.'
    ].join('\n') }
  ];

  var NOTE1 = [
    { name: 'Note', markdown: '## Northgate at Eastfield, Dec 1\n- Dorsey went left twice all game. Both were turnovers.\n- Okafor sits around the 12-minute mark of each half. That is when Osei comes in and they go small.\n- They ran Horns flare 5 times out of timeouts, scored on 3.\n\nAsk the AI for a clip list of their late-clock possessions.' }
  ];

  function plain(title, md) { return [{ name: 'Note', markdown: md }]; }

  function seed() {
    return {
      profile: {
        name: 'Jordan Reyes', call_me: 'Coach Reyes', role: 'Head coach', team_name: 'Riverside', team_id: 'riv-m-d2',
        level: 'mens', division: 'D-II', state: 'Ohio', offense: '5-out motion, ball screens late clock',
        defense: 'Man, ice side ball screens, switch 1 through 3', terms: 'Ice = force baseline on side ball screens. Red = trap the first pass.',
        style: 'detailed', roster_notes: '#3 Miller: best defender. #22 Little: ankle, limit to 28 minutes.', next_opponent: 'Northgate',
        notes: 'Home games at 7 on Fridays.'
      },
      items: [
        { id: 'r1', kind: 'report', title: 'Northgate scouting report', created_at: ago(0, 2), team_name: 'Riverside', opponent_name: 'Northgate',
          data: { title: 'Northgate scouting report', subtitle: 'Friday, Dec 11 at Riverside. 12 games scouted.', level: 'mens', team: RIV, opponent: NG, tabs: SCOUT,
            sources: 'Northgate and Riverside box scores and play-by-play from each school\'s stats page, through Dec 3. Play types tagged from play-by-play.' } },
        { id: 'p1', kind: 'plan', title: 'Game plan vs Northgate', created_at: ago(0, 1), team_name: 'Riverside', opponent_name: 'Northgate',
          data: { title: 'Game plan vs Northgate', level: 'mens', team: RIV, opponent: NG, tabs: GAMEPLAN_NG } },
        { id: 'pr1', kind: 'practice', title: 'Tuesday practice: Northgate prep', created_at: ago(1, 3), team_name: 'Riverside', opponent_name: 'Northgate',
          data: { title: 'Tuesday practice: Northgate prep', subtitle: '90 minutes, full squad', team: RIV, opponent: NG, tabs: PRACTICE } },
        { id: 'n1', kind: 'note', title: 'Film notes: Northgate at Eastfield', created_at: ago(3), team_name: 'Riverside', opponent_name: 'Northgate',
          data: { title: 'Film notes: Northgate at Eastfield', team: RIV, tabs: NOTE1 } },
        { id: 'pr2', kind: 'practice', title: 'Monday practice: transition defense', created_at: ago(6), team_name: 'Riverside', opponent_name: '',
          data: { title: 'Monday practice: transition defense', team: RIV, tabs: [{ name: 'Plan', markdown: '## Monday, 3:30 to 4:45\n| Time | Drill |\n|:--|:--|\n| 3:30 | Warm-up |\n| 3:40 | 3-on-2, 2-on-1 |\n| 4:00 | Sprint back, find the ball |\n| 4:20 | 5-on-5 make-it-take-it |' }] } },
        { id: 'r2', kind: 'report', title: 'Lakeview scouting report', created_at: ago(8), team_name: 'Riverside', opponent_name: 'Lakeview',
          data: { title: 'Lakeview scouting report', level: 'mens', team: RIV, opponent: LV, tabs: [{ name: 'Game plan', markdown: '## Keys\n1. Take away the corner three.\n2. Pressure their point guard full court.' }, { name: 'Player cards', markdown: '| # | Player | PPG |\n|--:|:--|--:|\n| 1 | A. Cole | 15.2 |\n| 14 | M. Price | 11.0 |' }] } },
        { id: 'p2', kind: 'plan', title: 'Game plan vs Lakeview', created_at: ago(8, 1), team_name: 'Riverside', opponent_name: 'Lakeview',
          data: { title: 'Game plan vs Lakeview', team: RIV, opponent: LV, tabs: [{ name: 'Summary', markdown: '- Press after makes.\n- Switch everything 1 through 4.' }] } },
        { id: 'n2', kind: 'note', title: 'Rotation thoughts', created_at: ago(11), team_name: 'Riverside', opponent_name: '',
          data: { title: 'Rotation thoughts', team: RIV, tabs: plain('', 'Reed earns more minutes. Try a small lineup with Barnes at the 4 for 3 to 4 minutes a half.') } },
        { id: 'r3', kind: 'report', title: 'Eastfield scouting report', created_at: ago(16), team_name: 'Riverside', opponent_name: 'Eastfield',
          data: { title: 'Eastfield scouting report', team: RIV, opponent: EF, tabs: [{ name: 'Game plan', markdown: '## Keys\n- Make them play in the half court.\n- Their bigs cannot guard in space.' }] } },
        { id: 'r4', kind: 'report', title: 'Self-scout: first 6 games', created_at: ago(18), team_name: 'Riverside', opponent_name: '',
          data: { title: 'Self-scout: first 6 games', team: RIV, tabs: [{ name: 'Summary', markdown: '## What is working\n- Ball screen offense: 1.02 PPP.\n\n## What is not\n- Defensive rebounding: 69.8% DREB, 9th of 11.' }] } }
      ],
      nextId: 1
    };
  }

  var SK = 'waf_mock_state';
  function load() {
    try { var s = JSON.parse(sessionStorage.getItem(SK)); if (s && s.items) return s; } catch (e) { /* fresh */ }
    return seed();
  }
  function save(s) { try { sessionStorage.setItem(SK, JSON.stringify(s)); } catch (e) { /* ignore */ } }

  function reply(status, body) {
    return new Promise(function (res) { setTimeout(function () { res({ status: status, body: body }); }, 220 + Math.random() * 200); });
  }

  window.WAF_MOCK = function (method, path, body, key) {
    var s = load();
    var url = new URL(path, 'https://mock.local');
    var p = url.pathname;
    if (p === '/key-email' && method === 'POST') return reply(200, { ok: true });
    if (!key || key === 'bad') return reply(401, { error: 'Unknown or expired key.' });
    if (key === 'empty') { s.items = []; s.profile = null; }

    if (p === '/me' && method === 'GET') {
      return reply(200, {
        email: 'coach.reyes@riverside.example', plan: key === 'season' ? 'season' : 'film', film_games_left: key === 'season' ? 2 : 14,
        season_end: '2027-03-31', profile: s.profile,
        connect: { mcp_url: 'https://jgtkawvydhrxjtpvqqfg.supabase.co/functions/v1/waf-mcp', gpt_url: 'https://chatgpt.com/g/g-example-waf-coach' }
      });
    }
    if (p === '/profile' && method === 'GET') return reply(200, { profile: s.profile || {} });
    if (p === '/profile' && method === 'POST') {
      s.profile = Object.assign({}, s.profile || {}, (body && body.profile) || {});
      save(s);
      return reply(200, { profile: s.profile });
    }
    if (p === '/hub' && method === 'GET') {
      var kind = url.searchParams.get('kind');
      var items = s.items.filter(function (it) { return !kind || it.kind === kind; }).map(function (it) {
        return { id: it.id, kind: it.kind, title: it.title, created_at: it.created_at, team_name: it.team_name, opponent_name: it.opponent_name };
      });
      return reply(200, { items: items });
    }
    if (p === '/hub' && method === 'POST') {
      if (!body || !body.kind || !body.title) return reply(400, { error: 'kind and title are required' });
      var id = 'new' + (s.nextId++);
      s.items.unshift({ id: id, kind: body.kind, title: body.title, created_at: new Date().toISOString(),
        team_name: (body.data && body.data.team && body.data.team.name) || '', opponent_name: '', data: body.data });
      save(s);
      return reply(200, { id: id });
    }
    var m = /^\/hub\/(.+)$/.exec(p);
    if (m) {
      var hid = decodeURIComponent(m[1]);
      var it = s.items.filter(function (x) { return x.id === hid; })[0];
      if (!it) return reply(404, { error: 'Not found' });
      if (method === 'GET') return reply(200, { item: { id: it.id, kind: it.kind, title: it.title, created_at: it.created_at, data: it.data } });
      if (method === 'DELETE') {
        s.items = s.items.filter(function (x) { return x.id !== hid; });
        save(s);
        return reply(200, { ok: true });
      }
    }
    return reply(404, { error: 'No such endpoint' });
  };
})();
