// game.js: the "Kitchen Party" game mode.
//
// It reuses the same ears as practice mode (pitch.js) and the same tunes
// (tunes.js). What's new here:
//   - a level ladder with unlocks (plus optional Free Play), saved in this browser
//   - the highway: a canvas redrawn ~60 times a second, with chord & section markers
//   - pause/resume with count-in, bar-by-bar miss heatmap, and Practice mode drill links
//   - scoring: Perfect / Good / Miss, streaks, multiplier, grades, daily streak
{
  const P = window.TradPitch, T = window.TradTunes;
  const $ = id => document.getElementById(id);
  const tuneById = id => T.TUNES.find(t => t.id === id);

  // ---- Levels. part = index into the tune's practice list (0 = whole tune, 1 = A part).
  // needs = the level you must clear (grade B or better) to unlock this one.
  const L = (tune, name, desc, part, bpm, needs, extra = {}) => Object.assign({ id: `${tune}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, tune, name, desc, part, bpm, needs }, extra);
  const three = (tune, slow, steady, fast, needs) => [
    L(tune, 'Warm-up', 'A part, slow', 1, slow, needs, { repeat: 2 }),
    L(tune, 'Session', 'Whole tune, steady', 0, steady, `${tune}-warm-up`, { repeat: 2 }),
    L(tune, 'Full tilt', 'Whole tune, up to speed', 0, fast, `${tune}-session`, { repeat: 3 })
  ];
  // Christmas songs: whole song at three speeds, all open from the start.
  const carol = (tune, slow, steady, full) => [
    L(tune, 'Warm-up', 'Whole song, slow', 0, slow, null, { repeat: 1 }),
    L(tune, 'Session', 'Whole song, steady', 0, steady, null, { repeat: 2 }),
    L(tune, 'Full tilt', 'Whole song, up to speed', 0, full, null, { repeat: 2 })
  ];
  const BASE_LEVELS = [
    ...carol('jinglebells', 60, 85, 110),
    ...carol('wewish', 60, 85, 110),
    ...carol('silentnight', 45, 60, 72),
    // Tier 1: starter polkas (2/4 quarter-note bpm; real session ~115-130)
    ...three('kettle', 75, 100, 125, null),
    ...three('johnryans', 75, 100, 125, 'kettle-session'),
    ...three('egans', 75, 100, 125, 'johnryans-session'),
    ...three('maggie', 75, 100, 125, 'egans-session'),
    ...three('britches', 75, 100, 125, 'maggie-session'),
    // Mussels is always open: it's week 1 of your practice plan.
    ...three('mussels', 70, 95, 115, null),
    // Tier 2: more polkas and slides
    ...three('ballydesmond', 75, 100, 125, 'mussels-session'),
    ...three('denismurphy', 65, 90, 115, 'ballydesmond-session'),
    // Tier 3: jigs (6/8 dotted-quarter bpm; real session ~105-120)
    ...three('washerwoman', 65, 90, 112, 'denismurphy-session'),
    ...three('quaker', 65, 90, 112, 'washerwoman-session'),
    ...three('haste', 65, 90, 112, 'quaker-session'),
    ...three('ocean', 65, 90, 112, 'haste-session'),
    ...three('blarney', 65, 90, 112, 'ocean-session'),
    ...three('swallowtail', 65, 90, 112, 'blarney-session'),
    ...three('kesh', 65, 90, 112, 'swallowtail-session'),
    ...three('morrisons', 65, 90, 112, 'kesh-session'),
    // Tier 4: hornpipes (4/4 quarter-note bpm, swung; real session ~135-150) & first reels
    ...three('harvest', 90, 120, 148, 'morrisons-session'),
    ...three('bluehill', 90, 120, 148, 'harvest-session'),
    ...three('soldiers', 100, 140, 175, 'bluehill-session'),
    ...three('stannes', 100, 140, 175, 'soldiers-session'),
    L('silver', 'Warm-up', 'A part, slow', 1, 100, 'stannes-session', { repeat: 2 }),
    L('silver', 'High B part', 'B part, slow: frets 5 and 7', 2, 100, 'silver-warm-up', { repeat: 2 }),
    L('silver', 'Session', 'Whole tune, steady', 0, 140, 'silver-high-b-part', { repeat: 2 }),
    L('silver', 'Full tilt', 'Whole tune, up to speed', 0, 175, 'silver-session', { repeat: 3 }),
    // Tier 5: reels (4/4 quarter-note bpm; real session ~170-200 = 85-100 cut time)
    ...three('mcleods', 100, 140, 175, 'silver-session'),
    ...three('blacksmith', 100, 140, 175, 'mcleods-session'),
    L('drowsy', 'Warm-up', 'A part, slow', 1, 100, 'blacksmith-session', { repeat: 2 }),
    L('drowsy', 'B part', 'B part, slow', 2, 100, 'drowsy-warm-up', { repeat: 2 }),
    L('drowsy', 'Session', 'Whole tune, steady', 0, 140, 'drowsy-b-part', { repeat: 2 }),
    L('drowsy', 'Full tilt', 'Whole tune, quick', 0, 175, 'drowsy-session', { repeat: 3 }),
    ...three('maid', 100, 140, 175, 'drowsy-session'),
    ...three('cooleys', 100, 140, 175, 'maid-session'),
    // The final boss (195 quarter-note bpm = 97.5 cut-time bpm, real Irish session pace!)
    L('apron', 'Warm-up', 'A part, slow', 1, 100, 'cooleys-session', { repeat: 2 }),
    L('apron', 'Drill 1', 'B part bars 1–2, four times', 3, 95, 'apron-warm-up', { repeat: 4, fixedRepeat: true }),
    L('apron', 'Drill 2', 'B part bars 3–4, four times', 4, 95, 'apron-drill-1', { repeat: 4, fixedRepeat: true }),
    L('apron', 'B part', 'Whole B part, slow', 2, 105, 'apron-drill-2', { repeat: 2 }),
    L('apron', 'Slow session', 'Whole tune, slow', 0, 135, 'apron-b-part', { repeat: 2 }),
    L('apron', 'Session', 'Whole tune, steady', 0, 165, 'apron-slow-session', { repeat: 2 }),
    L('apron', 'Final boss', 'Whole tune at a real session pace', 0, 195, 'apron-session', { boss: true, repeat: 3 })
  ];
  // Multi-tune Session Sets (medleys played back-to-back seamlessly like a real kitchen session).
  const SET_DEFS = [
    {
      id: 'set-polkas', name: 'Kitchen Polka Set', meta: '3-tune polka medley · 2/4 · D major',
      tunes: ['kettle', 'johnryans', 'egans'],
      levels: [
        { name: 'Steady', desc: 'All 3 polkas back-to-back', bpm: 100, needs: 'egans-session', repeat: 2 },
        { name: 'Full tilt', desc: 'All 3 polkas at session pace', bpm: 125, needs: 'set-polkas-steady', repeat: 2 }
      ]
    },
    {
      id: 'set-jigs', name: 'Classic Jig Set', meta: '3-tune jig medley · 6/8 · G → E dorian',
      tunes: ['washerwoman', 'kesh', 'morrisons'],
      levels: [
        { name: 'Steady', desc: 'Washerwoman → Kesh → Morrison\'s', bpm: 90, needs: 'morrisons-session', repeat: 2 },
        { name: 'Full tilt', desc: 'All 3 jigs at full session pace', bpm: 112, needs: 'set-jigs-steady', repeat: 2 }
      ]
    },
    {
      id: 'set-hornpipes', name: 'Swung Hornpipe Set', meta: '2-tune hornpipe medley · 4/4 swung · D major',
      tunes: ['harvest', 'bluehill'],
      levels: [
        { name: 'Steady', desc: 'Harvest Home → Boys of Bluehill', bpm: 120, needs: 'bluehill-session', repeat: 2 },
        { name: 'Full tilt', desc: 'Both hornpipes up to speed', bpm: 148, needs: 'set-hornpipes-steady', repeat: 2 }
      ]
    },
    {
      id: 'set-reels', name: 'Grand Reel Boss Set', meta: '3-tune marathon reel set · 4/4 · D → Em → A',
      tunes: ['silver', 'cooleys', 'apron'], boss: true,
      levels: [
        { name: 'Session', desc: 'Silver Spear → Cooley\'s → Mason\'s Apron', bpm: 160, needs: 'apron-session', repeat: 2 },
        { name: 'Grand Finale', desc: 'All 3 reels flat out (~3½ min)', bpm: 190, needs: 'set-reels-session', repeat: 2, boss: true }
      ]
    }
  ];
  const SET_LEVELS = SET_DEFS.flatMap(sd =>
    sd.levels.map(lv => L(sd.id, lv.name, lv.desc, 0, lv.bpm, lv.needs, {
      set: sd.tunes, setName: sd.name, setMeta: sd.meta, repeat: lv.repeat, boss: !!(sd.boss || lv.boss)
    }))
  );
  // Append unlocked levels for any custom ABC tunes imported in Practice mode.
  const CUSTOM_LEVELS = T.TUNES.filter(t => t.custom).flatMap(t => {
    const base = t.bpm || 100;
    const hasA = t.practice.length > 1;
    return [
      L(t.id, 'Warm-up', hasA ? 'A part, slow' : 'Whole tune, slow', hasA ? 1 : 0, Math.max(40, base - 20), null, { custom: true, repeat: 2 }),
      L(t.id, 'Session', 'Whole tune, steady', 0, base, null, { custom: true, repeat: 2 }),
      L(t.id, 'Full tilt', 'Whole tune, up to speed', 0, Math.min(200, base + 30), null, { custom: true, repeat: 3 })
    ];
  });
  const LEVELS = [...BASE_LEVELS, ...SET_LEVELS, ...CUSTOM_LEVELS];
  const GRADES = [['S', 0.95], ['A', 0.85], ['B', 0.7], ['C', 0.5], ['D', 0]];
  const gradeFor = acc => GRADES.find(g => acc >= g[1])[0];
  const passes = g => g && 'SAB'.includes(g);

  // One colour per string, top (high e) to bottom (low E).
  const STRING_COL = ['#f2b45a', '#e8781a', '#e0605a', '#7fbf6a', '#59a9cf', '#b393db'];

  // Accordion mode (accordion.js): ten lanes instead of six strings, one per
  // button, with button 1 (nearest your chin) at the top, just as the box sits
  // when you hold it. A note's colour and arrow give the bellows direction:
  // red → means PUSH (bellows in), blue ← means PULL (bellows out).
  const ACC = window.TradAccordion;
  const ACC_LANES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
  const ACC_COL = ['#e0605a', '#7fc4e8'];               // [push, pull]
  const ACC_LANE_COL = Array(10).fill('#f3e6cc');       // cream, like the buttons
  const accCol = n => ACC_COL[n.dir === 'pull' ? 1 : 0];
  // Optional left-hand lanes under the 10 buttons, one per bass button (L1-L4).
  // Shown as squares so they don't look like melody notes; they're a guide
  // and aren't scored, because the mic can't pick bass out from the melody.
  const accBassLanes = () => (ACC.BASS[ACC_BOX] || []).map(b => 'L' + b.button);
  const ACC_BOX = 'C';
  const isAcc = () => G.instrument === 'accordion';

  // ---- Saved progress + shared hardware settings ----
  const KEY = 'trad-game-v1';
  const shared = T.loadShared();
  const G = {
    best: {}, day: { last: null, streak: 0, top: 0 },
    freePlay: false, speed: 1, rounds: 0,
    mix: { drum: 0.8, chords: 0.6, melody: 0.8, crowd: 0.35, click: 0 }, melodyMode: 'hits',
    sens: shared.sens, lat: shared.lat, oct: shared.oct,
    tuning: shared.tuning, capo: shared.capo, swing: shared.swing,
    instrument: shared.instrument || 'guitar', bassLane: true
  };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    Object.assign(G, saved, { mix: Object.assign(G.mix, saved.mix || {}) });
    Object.assign(G, T.loadShared());
  } catch (e) {}
  // Free play (every tune and level open) is now on by default. Switch it on
  // once for players who saved before that change; the checkbox still works.
  if (!G.freePlayDefault) { G.freePlay = true; G.freePlayDefault = true; }
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {}
    T.saveShared({ sens: G.sens, lat: G.lat, oct: G.oct, tuning: G.tuning, capo: G.capo, swing: G.swing, instrument: G.instrument });
  };
  // Level ids used to be "mussels-1" etc.; carry old scores over to the new names.
  for (const [k, v] of Object.entries(G.best)) {
    const m = /^(\w+)-([123])$/.exec(k);
    if (m) { G.best[`${m[1]}-${['warm-up', 'session', 'full-tilt'][m[2] - 1]}`] = v; delete G.best[k]; }
  }
  const unlocked = lv => G.freePlay || !lv.needs || passes((G.best[lv.needs] || {}).grade);
  const currentTuning = () => T.TUNINGS[G.tuning] || T.TUNINGS.standard;
  const effectiveBpm = lv => Math.max(10, Math.round(lv.bpm * (G.speed || 1)));
  // Speed of the k-th tune in a level. Sets you build yourself (`bpms`) can mix
  // rhythms, so each tune has its own; everything else has one speed throughout.
  const scaleBpm = bpm => Math.max(10, Math.round(bpm * (G.speed || 1)));
  const tuneBpm = (lv, k) => scaleBpm(lv.bpms ? lv.bpms[k] : lv.bpm);
  const bpmText = lv => [...new Set((lv.bpms || [lv.bpm]).map(scaleBpm))].join(' → ') + ' bpm';
  const effectiveRounds = lv => lv.fixedRepeat ? (lv.repeat || 1) : (G.rounds ? G.rounds : (lv.repeat || 1));
  const levelGroupName = lv => lv.set ? lv.setName : (tuneById(lv.tune) ? tuneById(lv.tune).name : lv.tune);
  function estDurationStr(lv) {
    const tids = lv.set || [lv.tune];
    const rds = effectiveRounds(lv);
    let secs = 0;
    tids.forEach((id, k) => {
      const t = tuneById(id);
      if (!t) return;
      const sd = 60 / tuneBpm(lv, k) / t.slotsPerBeat;
      const play = t.practice[lv.set ? 0 : lv.part].play;
      let slots = 0;
      play.forEach(([, a, b]) => { for (let i = a; i <= b; i++) slots += t.bars[i].slots; });
      secs += slots * sd * rds;
    });
    const m = Math.floor(secs / 60), s = Math.round(secs % 60);
    return m > 0 ? `~${m}:${String(s).padStart(2, '0')}` : `~${s}s`;
  }

  // ---- Daily streak. Dates are your local calendar days, like "2026-11-30".
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function currentStreak() {
    const today = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    return (G.day.last === dayKey(today) || G.day.last === dayKey(y)) ? G.day.streak : 0;
  }
  function countToday() {
    const today = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    if (G.day.last === dayKey(today)) return false;
    G.day.streak = G.day.last === dayKey(y) ? G.day.streak + 1 : 1;
    G.day.last = dayKey(today);
    G.day.top = Math.max(G.day.top || 0, G.day.streak);
    save();
    return true;
  }
  function showStreak() {
    $('dayStreak').textContent = currentStreak();
    $('dayBest').textContent = G.day.top ? `best ${G.day.top}` : '';
  }

  // ---- Levels screen (with category tabs, search, progress hero, and medal badges) ----
  let activeCat = T.linkedTuneId ? 'custom' : 'all', searchQuery = '';
  function tuneCategory(gid, lvs) {
    if (lvs[0].set) return 'sets';
    const t = tuneById(gid);
    if (!t) return 'other';
    if (t.custom) return 'custom';
    const m = (t.meta || '').toLowerCase();
    if (m.includes('christmas')) return 'christmas';
    if (m.includes('polka') || m.includes('2/4')) return 'polkas';
    if (m.includes('jig') || m.includes('slide') || m.includes('6/8') || m.includes('12/8')) return 'jigs';
    if (m.includes('hornpipe')) return 'hornpipes';
    return 'reels';
  }
  function nextSuggestedLevel() {
    const open = LEVELS.filter(unlocked);
    return open.find(l => !passes((G.best[l.id] || {}).grade)) || open[open.length - 1] || LEVELS[0];
  }
  function renderHero() {
    const next = nextSuggestedLevel();
    const cleared = LEVELS.filter(l => passes((G.best[l.id] || {}).grade)).length;
    const sCount = LEVELS.filter(l => (G.best[l.id] || {}).grade === 'S').length;
    const pct = LEVELS.length ? Math.round(cleared / LEVELS.length * 100) : 0;
    const grp = levelGroupName(next);
    const rds = effectiveRounds(next);
    $('heroKicker').textContent = cleared === 0 ? 'Ready to play' : 'Continue your ladder';
    $('heroTitle').textContent = `${grp} — ${next.name}`;
    $('heroMeta').textContent = `${next.desc} · ${effectiveBpm(next)} bpm${next.fixedRepeat ? '' : ` · ${rds}×`} (${estDurationStr(next)})`;
    $('heroProgFill').style.width = pct + '%';
    $('heroProgText').textContent = `${cleared} / ${LEVELS.length} cleared${sCount ? ` · ${sCount} S-rank` : ''}`;
    $('continueBtn').onclick = () => play(next.id, { demo: $('demoPick').checked });
  }
  // The level a tune's "Hear it" button plays: the whole tune at its steady speed.
  const hearLevel = lvs => lvs.find(l => /-(session|steady)$/.test(l.id) && !/slow/.test(l.id)) || lvs.find(l => l.part === 0) || lvs[0];
  function renderMenu() {
    const byGroup = {};
    LEVELS.forEach(lv => (byGroup[lv.tune] = byGroup[lv.tune] || []).push(lv));
    const allIds = Object.keys(byGroup);
    const ladderIds = allIds.filter(id => !byGroup[id][0].set && !byGroup[id][0].custom);

    // Build category filter tabs with live counts.
    const counts = { all: allIds.length, christmas: 0, polkas: 0, jigs: 0, hornpipes: 0, reels: 0, sets: 0, custom: 0 };
    allIds.forEach(id => { const c = tuneCategory(id, byGroup[id]); if (counts[c] !== undefined) counts[c]++; });
    const CATS = [
      ['all', 'All'], ['christmas', 'Christmas'], ['polkas', 'Polkas'], ['jigs', 'Jigs & Slides'],
      ['hornpipes', 'Hornpipes'], ['reels', 'Reels'], ['sets', 'Session Sets']
    ];
    if (counts.custom > 0) CATS.push(['custom', 'Custom']);
    if (!CATS.some(c => c[0] === activeCat)) activeCat = 'all';
    $('catTabs').innerHTML = CATS.map(([id, label]) =>
      `<button type="button" class="cat-tab${activeCat === id ? ' active' : ''}" data-cat="${id}" role="tab" aria-selected="${activeCat === id}">${label}<span class="cnt">${counts[id]}</span></button>`
    ).join('');

    const q = searchQuery.trim().toLowerCase();
    const filteredIds = allIds.filter(gid => {
      const lvs = byGroup[gid];
      if (activeCat !== 'all' && tuneCategory(gid, lvs) !== activeCat) return false;
      if (!q) return true;
      const isSet = !!lvs[0].set;
      const t = isSet ? null : tuneById(gid);
      const hay = (isSet ? `${lvs[0].setName} ${lvs[0].setMeta} ${lvs[0].set.map(id => tuneById(id).name).join(' ')}` : `${t.name} ${t.meta}`).toLowerCase();
      return hay.includes(q);
    });

    const lockSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" stroke="currentColor" stroke-width="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    let shownSetHeader = false;
    if (!filteredIds.length) {
      $('tunes').innerHTML = `<div class="empty-state">No tunes match "${searchQuery}". Try clearing your search or switching category tabs.</div>`;
    } else {
      $('tunes').innerHTML = filteredIds.map(gid => {
        const lvs = byGroup[gid];
        const isSet = !!lvs[0].set;
        const t = isSet ? null : tuneById(gid);
        if (!isSet && !t) return '';
        const boss = lvs.some(l => l.boss);
        const custom = !isSet && !!t.custom;
        const title = isSet ? lvs[0].setName : t.name;
        const meta = isSet
          ? `${lvs[0].setMeta} · ${lvs[0].set.map(id => tuneById(id).name).join(' → ')}`
          : t.meta;
        const clearedHere = lvs.filter(lv => passes((G.best[lv.id] || {}).grade)).length;
        const stepIdx = ladderIds.indexOf(gid);
        const badgeCls = boss ? ' boss' : isSet ? ' set' : custom ? ' custom' : '';
        const badgeTxt = isSet
          ? (boss ? 'Marathon Set' : 'Session Set')
          : custom
            ? 'Custom ABC'
            : (boss ? `Step ${stepIdx + 1} · Final Boss` : `Step ${stepIdx + 1} of ${ladderIds.length}`);
        const divider = isSet && activeCat === 'all' && !shownSetHeader
          ? (shownSetHeader = true, `<div id="setsSection" class="section-divider"><h2>Session Sets (Medleys)</h2><p class="small" style="margin:3px 0 0">Seamless 2- and 3-tune medleys played back-to-back like a real kitchen session.</p></div>`)
          : '';
        return divider +
          `<div class="tune${boss ? ' boss' : ''}">` +
          `<div class="tune-head"><div><div class="tune-title-row"><h2>${title}</h2><span class="badge${badgeCls}">${badgeTxt}</span></div><div class="small" style="margin-top:2px">${meta}</div></div>` +
          `<div class="tune-side"><button type="button" class="hear" data-hear="${hearLevel(lvs).id}" title="Listen to the whole ${isSet ? 'set' : 'tune'}, no mic needed">Hear it</button>` +
          `<div class="tune-prog"><span>${clearedHere}/${lvs.length}</span><div class="tune-bar"><i style="width:${Math.round(clearedHere / lvs.length * 100)}%"></i></div></div></div></div>` +
          `<div class="levels">` +
          lvs.map(lv => {
            const b = G.best[lv.id], open = unlocked(lv);
            const need = lv.needs && LEVELS.find(x => x.id === lv.needs);
            const showBpm = effectiveBpm(lv);
            const rds = effectiveRounds(lv);
            const dur = estDurationStr(lv);
            const gradeEl = open
              ? (b ? `<span class="g grade-${b.grade}">${b.grade}</span>` : `<span class="g empty"></span>`)
              : `<span class="g" title="Locked">${lockSvg}</span>`;
            return `<button type="button" class="lvl${open ? '' : ' locked'}" data-id="${lv.id}"${open ? '' : ' disabled'}>` +
              gradeEl +
              `<span class="n">${lv.name}</span><span class="d">${lv.desc}</span>` +
              `<div class="pills"><span class="chip">${showBpm} bpm</span>${lv.fixedRepeat ? '' : `<span class="chip">${rds}×</span>`}<span class="chip">${dur}</span></div>` +
              `<span class="hs">${open ? (b ? `Best ${b.score.toLocaleString()} · streak ${b.streak}` : 'Not played yet') : `Pass ${levelGroupName(need)}: ${need.name} (B+)`}</span></button>`;
          }).join('') + `</div></div>`;
      }).join('');
    }
    renderHero();
    renderMySet();
    showStreak();
  }
  $('catTabs').addEventListener('click', e => {
    const b = e.target.closest('.cat-tab');
    if (!b) return;
    activeCat = b.dataset.cat;
    renderMenu();
  });
  $('searchBox').oninput = e => { searchQuery = e.target.value; renderMenu(); };
  $('tunes').addEventListener('click', e => {
    const h = e.target.closest('.hear');
    if (h) { play(h.dataset.hear, { demo: true }); return; }
    const b = e.target.closest('.lvl');
    if (b && !b.disabled) play(b.dataset.id, { demo: $('demoPick').checked });
  });

  // ---- Build your own set: pick any tunes, in any order ----
  // G.mySet is just a list of tune ids, e.g. ['kesh', 'morrisons'], saved with
  // your progress. mySetLevel() turns it into a level shaped like the built-in
  // Session Sets, so the highway, band, scoring and demo all work unchanged.
  const mySetTunes = () => (Array.isArray(G.mySet) ? G.mySet : []).filter(tuneById);
  function mySetLevel() {
    const ids = mySetTunes();
    if (!ids.length) return null;
    // Tunes of the same kind share the tempo of the first one, so a jig set
    // holds one steady speed. A new kind of tune brings its own.
    const tempoOf = {};
    const bpms = ids.map(id => {
      const t = tuneById(id);
      const kind = `${tuneCategory(id, [{}])}-${t.beatsPerBar}-${t.slotsPerBeat}`;
      const session = LEVELS.find(l => l.id === `${id}-session`);
      return tempoOf[kind] = tempoOf[kind] || (session ? session.bpm : t.bpm || 100);
    });
    const names = ids.map(id => tuneById(id).name).join(' → ');
    // The tunes are part of the id, so each set you build keeps its own best score.
    return { id: `myset:${ids.join('+')}`, tune: 'myset', name: 'My set', desc: names, part: 0,
      bpm: bpms[0], bpms, needs: null, repeat: 2, set: ids, setName: 'My set', mine: true };
  }
  function renderMySet() {
    const ids = mySetTunes(), lv = mySetLevel();
    const list = $('mySetList');
    list.textContent = '';
    ids.forEach((id, i) => {
      const t = tuneById(id), li = document.createElement('li');
      const text = document.createElement('div'), name = document.createElement('b'), meta = document.createElement('span');
      name.textContent = t.name; meta.textContent = t.meta || ''; meta.className = 'small';
      text.append(name, meta);
      li.append(text);
      [['up', '↑', `Move ${t.name} earlier`, i === 0], ['down', '↓', `Move ${t.name} later`, i === ids.length - 1], ['remove', '✕', `Remove ${t.name}`, false]]
        .forEach(([act, sign, label, off]) => {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = sign; b.disabled = off;
          b.dataset.act = act; b.dataset.i = i; b.setAttribute('aria-label', label);
          li.append(b);
        });
      list.append(li);
    });
    const best = lv && G.best[lv.id];
    $('mySetInfo').textContent = lv
      ? `${bpmText(lv)} · each tune ${effectiveRounds(lv)}× · ${estDurationStr(lv)}${best ? ` · best ${best.score.toLocaleString()} (${best.grade})` : ''}`
      : 'Add tunes in the order you want to play them. They run straight into each other.';
    $('mySetPlay').disabled = $('mySetHear').disabled = !lv;
  }
  function fillMySetPicker() {
    const groups = {};
    T.TUNES.forEach(t => { const c = tuneCategory(t.id, [{}]); (groups[c] = groups[c] || []).push(t); });
    [['jigs', 'Jigs & slides'], ['reels', 'Reels'], ['polkas', 'Polkas'], ['hornpipes', 'Hornpipes'], ['christmas', 'Christmas'], ['custom', 'Custom ABC']].forEach(([c, label]) => {
      if (!groups[c]) return;
      const og = document.createElement('optgroup');
      og.label = label;
      groups[c].forEach(t => og.append(new Option(t.name, t.id)));
      $('mySetAdd').append(og);
    });
  }
  const changeMySet = ids => { G.mySet = ids; save(); renderMySet(); };
  $('mySetAdd').onchange = e => {
    if (e.target.value) changeMySet([...mySetTunes(), e.target.value]);
    e.target.value = '';                   // back to "Add a tune…", ready for the next
  };
  $('mySetList').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ids = mySetTunes(), i = +b.dataset.i;
    const [moved] = ids.splice(i, 1);      // take the tune out…
    if (b.dataset.act !== 'remove') ids.splice(i + (b.dataset.act === 'up' ? -1 : 1), 0, moved);   // …and put it back one place over
    changeMySet(ids);
  });
  $('mySetPlay').onclick = () => { const lv = mySetLevel(); if (lv) play(lv.id); };
  $('mySetHear').onclick = () => { const lv = mySetLevel(); if (lv) play(lv.id, { demo: true }); };

  // ---- Microphone (YIN disabled in game mode; released cleanly when returning to levels) ----
  let ctx = null, analyser = null, micStream = null, micSource = null, buf = null, timer = null, wakeLock = null;
  let cal = null;
  const listener = new P.NoteListener({ needPitch: false });
  async function ensureMic() {
    if (analyser) return true;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      micStream = stream;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 16384;
      micSource = ctx.createMediaStreamSource(stream);
      micSource.connect(analyser);
      buf = new Float32Array(analyser.fftSize);
      listener.reset();
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 16);
      try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
      warn('');
      return true;
    } catch (e) {
      warn('The game needs the microphone. Allow it for this page (the icon at the left of the address bar), then pick the level again.');
      return false;
    }
  }
  function stopMic() {
    if (cal) return;
    if (timer) { clearInterval(timer); timer = null; }
    if (micSource) { try { micSource.disconnect(); } catch (e) {} micSource = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    analyser = null;
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
    $('level').style.width = '0%';
  }
  function warn(t) { $('warn').textContent = t; $('warn').classList.toggle('show', !!t); }

  function tick() {
    if (!analyser) return;
    analyser.getFloatTimeDomainData(buf);
    const r = listener.process(buf, ctx.sampleRate, ctx.currentTime);
    $('level').style.width = Math.min(100, r.level * 600) + '%';
    for (const ev of r.events) {
      if (cal) onCalNote(ev);
      else onNote(ev);
    }
    if (cal && ctx.currentTime > cal.endAt) finishCal();
  }

  // ---- Auto Mic-Delay Calibration Wizard ----
  function clickTo(bus, time, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 3600 : 3100;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    o.connect(g); g.connect(bus); o.start(time); o.stop(time + 0.05);
  }
  async function startCal() {
    if (cal) { stopCal(); return; }
    if (!(await ensureMic())) return;
    const step = 0.75, t0 = ctx.currentTime + 0.35;
    const clicks = [];
    const bus = ctx.createGain(); bus.connect(ctx.destination);
    for (let i = 0; i < 6; i++) { const t = t0 + i * step; clicks.push(t); clickTo(bus, t, i < 2); }
    cal = { clicks, bus, samples: [], endAt: t0 + 6 * step + 0.3 };
    $('calBtn').textContent = 'Cancel calibration';
    $('calBox').classList.add('show');
    $('calMsg').textContent = 'Listen to clicks 1–2, then pluck any open string right on clicks 3, 4, 5, and 6…';
  }
  function onCalNote(ev) {
    if (!cal) return;
    let best = null, bestErr = Infinity;
    for (let i = 2; i < cal.clicks.length; i++) {
      const err = ev.time - cal.clicks[i];
      if (Math.abs(err) < Math.abs(bestErr)) { bestErr = err; best = i; }
    }
    if (best !== null && bestErr > -0.15 && bestErr < 0.35) {
      cal.samples.push(bestErr);
      $('calMsg').textContent = `Got ${cal.samples.length} of 4 plucks (latest: ${Math.round(bestErr * 1000)} ms)…`;
    }
  }
  function finishCal() {
    if (!cal) return;
    const c = cal; stopCal();
    if (c.samples.length < 2) {
      $('calBox').classList.add('show');
      $('calMsg').textContent = 'Heard fewer than 2 plucks. Move closer to the mic and try again.';
      return;
    }
    const sorted = c.samples.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const ms = Math.max(0, Math.min(300, Math.round((med * 1000) / 10) * 10));
    G.lat = ms; lat.value = ms; $('latV').textContent = ms; save();
    $('calBox').classList.add('show');
    $('calMsg').textContent = `Measured ${Math.round(med * 1000)} ms across ${c.samples.length} plucks — set Mic delay correction to ${ms} ms.`;
  }
  function stopCal() {
    if (cal && cal.bus) { try { cal.bus.disconnect(); } catch (e) {} }
    cal = null;
    $('calBtn').textContent = 'Calibrate delay';
  }

  // ---- A run of one level
  let run = null;
  let level = null;
  let isDemo = false;
  let raf = 0;

  function spawnHitVisuals(r, si, perfect, text, col, now) {
    // Replace any previous feedback word on this string lane so fast runs never smear.
    r.fx = r.fx.filter(f => f.si !== si);
    r.fx.push({ si, text, col, t: now });
    r.strVib[si] = now;
    const count = perfect ? 9 : 5;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.75 + Math.random() * Math.PI * 1.5;
      const spd = (perfect ? 90 : 55) + Math.random() * (perfect ? 130 : 75);
      r.sparks.push({
        si,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        col: i % 2 === 0 ? '#ffe08a' : (r.acc ? ACC_LANE_COL : STRING_COL)[si],
        r: (perfect ? 2.4 : 1.8) + Math.random() * 1.8,
        t: now
      });
    }
    if (r.sparks.length > 90) r.sparks.splice(0, r.sparks.length - 90);
  }

  async function play(id, opts = {}) {
    const mine = mySetLevel();
    level = mine && mine.id === id ? mine : LEVELS.find(l => l.id === id) || LEVELS[0];
    isDemo = !!opts.demo;
    if (isDemo) {
      stopMic();
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
      warn('');
    } else {
      if (!(await ensureMic())) return;
    }
    $('menu').style.display = 'none';
    $('play').style.display = 'block';
    start();
  }

  function scheduleBandForRun(r, startSlot, beginTime) {
    if (r.band) { try { r.band.stop(); } catch (e) {} }
    if (r.bus) { setTimeout(((b) => () => { try { b.disconnect(); } catch (e) {} })(r.bus), 350); }
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    r.bus = ctx.createGain();
    r.bus.connect(ctx.destination);
    // In Demo mode, pull the synth fiddle back slightly so the acoustic guitar leads the mix.
    const mixForRun = r.demo ? Object.assign({}, G.mix, { melody: Math.min(G.mix.melody, 0.35), chords: Math.min(G.mix.chords, 0.48) }) : G.mix;
    r.band = TradBand.create(ctx, r.bus, mixForRun);
    r.band.schedule({
      begin: beginTime,
      sections: r.sections,
      bars: r.bars,
      transpose: r.capo,
      startSlot,
      withClicks: true,
      demoNotes: r.demo ? r.notes.slice(r.judged) : null
    });
    r.band.crowdMood(0.3 + 0.12 * r.mult);
    const sec = r.map.sectionAt(startSlot);
    r.countBeat = sec.sd * sec.slotsPerBeat;
    r.firstClick = beginTime - r.countBeat * sec.beatsPerBar;
  }

  function start() {
    stopCal();
    stop();
    const tuneIds = level.set || [level.tune];
    const tune = tuneById(tuneIds[0]);
    const playBpm = effectiveBpm(level);
    const rounds = effectiveRounds(level);
    const sd = 60 / playBpm / tune.slotsPerBeat;
    const beat = sd * tune.slotsPerBeat;
    const acc = isAcc();
    const capo = acc ? 0 : (G.capo || 0);

    const notes = [];
    const bars = [];
    const barMeta = [];
    const sections = []; // one per tune: where it starts, its speed and its beat pattern
    const segments = []; // one segment per (tune, round) for clean set/multi-round heatmaps
    let slots = 0;
    let prevFret = null;

    tuneIds.forEach((tid, k) => {
      const curTune = tuneById(tid);
      const curBpm = tuneBpm(level, k);
      const swing = !!(G.swing && curTune.swing);
      const curSd = 60 / curBpm / curTune.slotsPerBeat;
      sections.push({ slot: slots, sd: curSd, slotsPerBeat: curTune.slotsPerBeat, beatsPerBar: curTune.beatsPerBar, swing });
      const partIdx = level.set ? 0 : level.part;
      const playPlan = curTune.practice[partIdx].play;
      for (let rr = 0; rr < rounds; rr++) {
        const segIdx = segments.length;
        const segLabel = level.set
          ? `${curTune.name}${rounds > 1 ? ` (${rr + 1}/${rounds})` : ''}`
          : (rounds > 1 ? `Round ${rr + 1}` : curTune.name);
        segments.push({ idx: segIdx, tuneId: curTune.id, tuneName: curTune.name, bpm: curBpm, partIdx, round: rr + 1, label: segLabel });
        let firstBarOfRound = true;
        playPlan.forEach(([label, a, b]) => {
          for (let i = a; i <= b; i++) {
            const bar = curTune.bars[i];
            const barNum = bars.length + 1;
            bars.push(bar);
            let displayLabel = i === a ? label : '';
            if (firstBarOfRound) {
              if (level.set) displayLabel = rr === 0 ? `▶ ${curTune.name}` : `${curTune.name} (${rr + 1}/${rounds})`;
              else if (rounds > 1 && rr > 0) displayLabel = `Round ${rr + 1}${label ? ' · ' + label : ''}`;
              firstBarOfRound = false;
            }
            barMeta.push({
              num: barNum,
              segIdx,
              tuneId: curTune.id,
              tuneName: curTune.name,
              startSlot: slots,
              slots: bar.slots,
              dur: bar.slots * curSd,
              label: displayLabel,
              chords: (bar.chords || []).map(c => c.slice())
            });
            bar.notes.forEach(n => {
              const rm = T.remapNote(n, G.tuning, prevFret);
              prevFret = rm.fret;
              const swungSlot = slots + T.swingSlot(n.slot, curTune.slotsPerBeat, swing);
              notes.push({
                midi: rm.midi + capo,
                si: rm.si,
                fret: rm.fret,
                sd: curSd,
                len: n.len * curSd,
                long: n.len >= 2,
                at: swungSlot,
                barNum,
                segIdx,
                state: ''
              });
            });
            slots += bar.slots;
          }
        });
      }
    });

    // Accordion: move each tune onto the box's buttons (accordion.js). A
    // Session Set can mix keys, so each tune is fitted on its own. Lane 0 is
    // push and lane 1 is pull; `fret` holds the button number to show.
    let accBars = bars;
    let bassNotes = [];
    if (acc) {
      const shiftOf = {};
      for (const tid of new Set(notes.map(n => segments[n.segIdx].tuneId))) {
        const mine = notes.filter(n => segments[n.segIdx].tuneId === tid);
        const fit = ACC.fitTune(mine, ACC_BOX, tuneById(tid));
        shiftOf[tid] = fit.shift;
        mine.forEach((n, k) => {
          const f = fit.notes[k];
          n.midi = f.midi; n.si = (f.button || 1) - 1; n.dir = f.dir || 'push'; n.fret = n.dir === 'pull' ? '←' : '→'; n.moved = f.moved;
        });
      }
      // Chords follow the tune into the box's key, for the band and the labels.
      barMeta.forEach(bm => { bm.chords = bm.chords.map(([sl, nm]) => [sl, ACC.transposeChord(nm, shiftOf[bm.tuneId])]); });
      accBars = bars.map((b, i) => Object.assign({}, b, { chords: barMeta[i].chords.map(c => c.slice()) }));
      if (G.bassLane) {
        const plan = sections.flatMap((sec, k) => {
          const to = k + 1 < sections.length ? sections[k + 1].slot : slots;
          const here = s => s >= sec.slot - 0.001 && s < to - 0.001;
          return ACC.planBass(notes.filter(n => here(n.at)), barMeta.filter(b => here(b.startSlot)), sec.slotsPerBeat, ACC_BOX);
        });
        bassNotes = plan.map(p => ({ at: p.at, si: 10 + p.button - 1, dir: p.dir, kind: p.kind, chord: p.chord, swap: p.swap }));
      }
    }

    const maxMidi = notes.length ? Math.max(...notes.map(n => n.midi)) : 76;
    const minMidi = notes.length ? Math.min(...notes.map(n => n.midi)) : 40;
    // Accordion boxes differ by an octave between makers, so listen wide.
    listener.noteOpts = acc ? { lo: 40, hi: 100 } : { lo: Math.max(36, minMidi - 2), hi: Math.min(96, maxMidi + 12) };
    listener.pitchOnsets = acc;
    listener.reset();

    // Pre-warm Karplus-Strong guitar buffers & room IR BEFORE capturing the audio clock
    // so the very first beat starts cleanly with zero synthesis stall.
    if (isDemo && TradBand.warm) TradBand.warm(ctx, notes.map(n => n.midi));

    const t0 = ctx.currentTime + 0.25;
    const lead = isDemo ? Math.max(1.8, beat * tune.beatsPerBar) : Math.max(3, beat * tune.beatsPerBar);
    const begin = t0 + lead;
    const map = TradBand.tempoMap(sections);
    bassNotes.forEach(b => { b.due = begin + map.secAt(b.at); });
    notes.forEach((n, idx) => {
      n.due = begin + map.secAt(n.at);
      const nextAt = idx + 1 < notes.length ? notes[idx + 1].at : slots;
      n.len = Math.max(0.08, map.secAt(nextAt) - map.secAt(n.at));
    });
    barMeta.forEach(bm => {
      bm.due = begin + map.secAt(bm.startSlot);
      bm.chordTimes = bm.chords.map(([s, name]) => [begin + map.secAt(bm.startSlot + s), name]);
    });

    run = {
      tune, playBpm, rounds, sections, map, capo, notes, bars: accBars, barMeta, segments, totalSlots: slots, demo: isDemo, acc, bassNotes, bass: acc && bassNotes.length > 0,
      beat, begin, t0, judged: 0, demoBooked: 0, score: 0, streak: 0, bestStreak: 0, mult: 1,
      perfect: 0, good: 0, miss: 0, fx: [], sparks: [], strVib: Array(14).fill(-9),
      callout: null,
      end: notes[notes.length - 1].due + notes[notes.length - 1].len + 0.6,
      bus: null, band: null,
      paused: false, pausedAtSlot: 0,
      lastHudTune: '',
      leadOn: true,
      echoes: []
    };
    $('road').classList.toggle('tall', run.bass);   // 14 lanes need more height
    scheduleBandForRun(run, 0, begin);
    $('lvlTune').textContent = `${tune.name}${acc ? ` · ${ACC_BOX} box` : capo ? ` · Capo ${capo}` : ''}`;
    $('lvlName').textContent = `${isDemo ? 'Demo · ' : ''}${level.name} (${bpmText(level)}${!level.fixedRepeat && rounds > 1 ? ` · ${rounds}×` : ''})`;
    $('pauseBtn').innerHTML = 'Pause <kbd>P</kbd>';
    $('pauseBtn').disabled = false;
    $('results').classList.remove('show');
    hud();
    raf = requestAnimationFrame(draw);
  }

  // The slot where the beat containing `slot` begins.
  function beatStart(map, slot) {
    const sec = map.sectionAt(slot);
    return sec.slot + Math.floor((slot - sec.slot) / sec.slotsPerBeat) * sec.slotsPerBeat;
  }

  function togglePause() {
    if (!run || run.done) return;
    if (!run.paused) {
      // Pause: stop band audio and record elapsed musical slot.
      run.paused = true;
      const elapsedSec = Math.max(0, ctx.currentTime - run.begin);
      // Resume cleanly from the start of the current beat (never before judged notes).
      const rawSlot = run.map.slotAt(elapsedSec);
      const minSlot = run.judged < run.notes.length ? beatStart(run.map, run.notes[run.judged].at) : rawSlot;
      run.pausedAtSlot = Math.max(0, Math.min(rawSlot, minSlot));
      if (run.band) { try { run.band.stop(); } catch (e) {} }
      cancelAnimationFrame(raf);
      $('pauseBtn').innerHTML = 'Resume <kbd>P</kbd>';
      $('banner').innerHTML = '<b>Paused</b><span class="small">Press <kbd>P</kbd> or click Resume to continue with a count-in</span>';
    } else {
      // Resume: give a 1-bar count-in into `pausedAtSlot`.
      run.paused = false;
      const resumeSlot = run.pausedAtSlot;
      const sec = run.map.sectionAt(resumeSlot);
      const newResumeTime = ctx.currentTime + 0.15 + sec.sd * sec.slotsPerBeat * sec.beatsPerBar;
      const newBegin = newResumeTime - run.map.secAt(resumeSlot);
      const shift = newBegin - run.begin;
      run.begin = newBegin;
      run.end += shift;
      run.notes.forEach(n => { n.due += shift; n.booked = false; });
      run.bassNotes.forEach(b => { b.due += shift; });
      run.barMeta.forEach(bm => {
        bm.due += shift;
        bm.chordTimes.forEach(ct => { ct[0] += shift; });
      });
      run.echoes = [];
      run.fx = [];
      run.demoBooked = run.judged;
      scheduleBandForRun(run, resumeSlot, newResumeTime);
      run.resumeUntil = newResumeTime;
      $('pauseBtn').innerHTML = 'Pause <kbd>P</kbd>';
      raf = requestAnimationFrame(draw);
    }
  }

  function stop() {
    if (run) {
      if (run.band) { try { run.band.stop(); } catch (e) {} }
      if (run.bus) setTimeout(((b) => () => { try { b.disconnect(); } catch (e) {} })(run.bus), 400);
    }
    cancelAnimationFrame(raf);
    run = null;
    $('banner').innerHTML = '';
  }

  // ---- Judging. Same windows as practice mode's "Play in time".
  const windows = sd => ({ early: Math.min(0.15, sd * 0.5), late: Math.min(0.2, sd * 0.6) });
  const PERFECT = 0.07;

  function onNote(ev) {
    $('heard').textContent = `Heard ${ev.name}`;
    if (!run || run.done || run.paused || run.demo) return;
    const t = ev.time - G.lat / 1000;

    // Filter out our own fiddle coming back through laptop speakers: match pitch
    // class AND echo arrival window, without blocking a real upcoming note due now.
    const evPc = ((ev.midi % 12) + 12) % 12;
    const isEchoTime = run.echoes.some(e =>
      e.pc === evPc && ev.time >= e.t - 0.02 && ev.time <= e.t + 0.1 + G.lat / 1000
    );
    if (isEchoTime) {
      let dueRightNow = false;
      for (let k = run.judged; k < run.notes.length; k++) {
        const n = run.notes[k];
        if (n.due - 0.065 > t) break;
        if (!n.state && Math.abs(t - n.due) <= 0.065 && P.matches(ev, n.midi, G.oct || run.acc)) {
          dueRightNow = true; break;
        }
      }
      if (!dueRightNow) return;
    }

    for (let k = run.judged; k < run.notes.length; k++) {
      const n = run.notes[k];
      const { early, late } = windows(n.sd);
      if (n.due - early > t) break;
      if (n.state || t > n.due + late) continue;
      if (P.matches(ev, n.midi, G.oct || run.acc)) {
        const off = t - n.due;
        const perfect = Math.abs(off) <= PERFECT;
        n.state = perfect ? 'perfect' : 'good';
        n.off = off;
        run[perfect ? 'perfect' : 'good']++;
        run.streak++;
        run.bestStreak = Math.max(run.bestStreak, run.streak);
        run.mult = Math.min(4, 1 + Math.floor(run.streak / 10));
        run.score += (perfect ? 100 : 50) * run.mult;
        spawnHitVisuals(run, n.si, perfect, perfect ? 'Perfect' : off < 0 ? 'Early' : 'Late', perfect ? '#e3b55a' : '#f6ebdd', ctx.currentTime);
        if (G.melodyMode === 'hits') {
          const at = ctx.currentTime + 0.01;
          run.band.lead(n.midi, at, n.len);
          run.echoes.push({ pc: ((n.midi % 12) + 12) % 12, t: at });
          run.echoes = run.echoes.filter(e => at - e.t < 1);
        }
        run.leadOn = true;
        run.band.crowdMood(0.3 + 0.12 * run.mult);
        if (run.streak % 10 === 0 && run.streak <= 40) {
          run.band.cheer(run.streak / 30 + 0.4);
          run.callout = { text: run.streak >= 30 ? `${run.streak} STREAK · ×4 ON FIRE!` : `${run.streak} STREAK · ×${run.mult}!`, col: '#f7d88b', t: ctx.currentTime };
        }
        hud();
        return;
      }
    }
  }

  function hud() {
    const r = run;
    const done = r.perfect + r.good + r.miss;
    $('score').textContent = r.score.toLocaleString();
    $('mult').textContent = '×' + r.mult;
    $('streak').textContent = r.streak;
    $('acc').textContent = done ? Math.round((r.perfect + r.good / 2) / done * 100) + '%' : '–';
    const pips = $('multPips') ? $('multPips').children : [];
    const filled = r.mult >= 4 ? 10 : (r.streak % 10);
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < filled);
  }

  // ---- Drawing the highway. Called every frame by the browser.
  const cv = $('cv'), g2 = cv.getContext('2d');
  // Scale scroll lookahead with tempo so fast reels scroll briskly and keep crisp note spacing.
  const lookaheadFor = sd => Math.max(1.6, Math.min(2.6, sd * 11));

  function draw() {
    if (!run || run.paused) return;
    const now = ctx.currentTime, r = run;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);

    // In Demo mode, audio is already sample-accurately booked on the Web Audio
    // thread in scheduleBandForRun(); draw() only triggers the visual hits on cue.
    if (r.demo && !r.done) {
      while (r.judged < r.notes.length && now >= r.notes[r.judged].due) {
        const n = r.notes[r.judged++];
        n.state = 'perfect';
        n.off = 0;
        r.perfect++;
        r.streak++;
        r.bestStreak = Math.max(r.bestStreak, r.streak);
        r.mult = Math.min(4, 1 + Math.floor(r.streak / 10));
        r.score += 100 * r.mult;
        spawnHitVisuals(r, n.si, true, 'Perfect', '#e5b85c', now);
        $('heard').textContent = `Demo · ${P.noteName(n.midi)}`;
        r.band.crowdMood(0.3 + 0.12 * r.mult);
        if (r.streak % 10 === 0 && r.streak <= 40) {
          r.band.cheer(r.streak / 30 + 0.4);
          r.callout = { text: r.streak >= 30 ? `${r.streak} STREAK · ×4 ON FIRE!` : `${r.streak} STREAK · ×${r.mult}!`, col: '#f7d88b', t: now };
        }
        hud();
      }
    }

    // Mark notes whose window has passed as missed.
    while (!r.demo && r.judged < r.notes.length && now - G.lat / 1000 > r.notes[r.judged].due + windows(r.notes[r.judged].sd).late) {
      const n = r.notes[r.judged++];
      if (!n.state) {
        n.state = 'miss'; r.miss++; r.streak = 0; r.mult = 1;
        r.leadOn = false;
        r.band.crowdDip();
        r.fx = r.fx.filter(f => f.si !== n.si);
        r.fx.push({ si: n.si, text: 'Miss', col: '#ef7a5e', t: now });
        hud();
      }
    }

    // Melody, "plays along" mode (for headphones, real mic play only — Demo already books lead).
    if (!r.demo && G.melodyMode === 'along') {
      for (let k = r.judged; k < r.notes.length && r.notes[k].due < now + 0.15; k++) {
        const n = r.notes[k];
        if (n.booked || n.due < now) continue;
        n.booked = true;
        if (r.leadOn) r.band.lead(n.midi, n.due, n.len);
      }
    }

    const railH = 26;
    const nLanes = r.acc ? (r.bass ? 10 + accBassLanes().length : 10) : 6;
    const laneCol = r.acc ? ACC_LANE_COL.concat(['#c9b48f', '#c9b48f', '#c9b48f', '#c9b48f']) : STRING_COL;
    const top = railH + 10, laneH = (H - top - 14) / nLanes;
    const hitX = Math.max(90, W * 0.14);
    const pps = (W - hitX) / lookaheadFor(Math.min(...r.sections.map(s => s.sd)));   // one scroll speed, set by the fastest tune
    const xAt = time => hitX + (time - now) * pps;
    const strings = r.acc ? (r.bass ? ACC_LANES.concat(accBassLanes()) : ACC_LANES) : currentTuning().labels;

    // Board, multiplier energy glow (x3 / x4), and top chord/section rail.
    g2.clearRect(0, 0, W, H);
    const wood = g2.createLinearGradient(0, 0, 0, H);
    wood.addColorStop(0, '#3a2216'); wood.addColorStop(1, '#22130c');
    g2.fillStyle = wood; g2.fillRect(0, 0, W, H);
    if (r.mult >= 3) {
      const pulse = r.mult >= 4 ? 0.5 + 0.5 * Math.sin(((now - r.begin) / r.beat) * Math.PI * 2) : 0.4;
      const glow = g2.createRadialGradient(hitX, H * 0.5, 10, hitX, H * 0.5, W * 0.45);
      const alpha = (r.mult >= 4 ? 0.16 : 0.09) + pulse * 0.07;
      glow.addColorStop(0, `rgba(227,181,90,${alpha.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(227,181,90,0)');
      g2.fillStyle = glow; g2.fillRect(0, railH, W, H - railH);
    }
    g2.fillStyle = 'rgba(18,10,6,.55)';
    g2.fillRect(0, 0, W, railH);

    // Subtle alternating lane shading so the 6 strings read effortlessly at speed.
    for (let i = 0; i < nLanes; i++) {
      if (i % 2 === 1) {
        g2.fillStyle = 'rgba(0,0,0,.11)';
        g2.fillRect(0, top + laneH * i, W, laneH);
      }
    }

    // Beat lines scroll with the music, brighter on each bar.
    r.sections.forEach((sec, k) => {
      const beat = sec.sd * sec.slotsPerBeat;
      const from = r.begin + r.map.secAt(sec.slot);
      // Lines run on past the end of the last tune, and before the start of the first.
      const to = k + 1 < r.sections.length ? r.begin + r.map.secAt(r.sections[k + 1].slot) - 0.001 : Infinity;
      const b0 = Math.floor((now - from) / beat) - Math.ceil(hitX / pps / beat) - 1;
      for (let b = k ? Math.max(0, b0) : b0; from + b * beat < to; b++) {
        const x = xAt(from + b * beat);
        if (x > W) break;
        if (x < 0) continue;
        const isBar = ((b % sec.beatsPerBar) + sec.beatsPerBar) % sec.beatsPerBar === 0;
        g2.fillStyle = isBar ? 'rgba(207,211,214,.35)' : 'rgba(207,211,214,.12)';
        g2.fillRect(x - 1, top, isBar ? 3 : 2, H - top - 14);
      }
    });

    // Section markers and chord symbols scrolling along the top rail.
    g2.textBaseline = 'middle';
    for (const bm of r.barMeta) {
      const bx = xAt(bm.due);
      if (bx > W + 80) break;
      if (bx + bm.dur * pps < -80) continue;
      let labelRight = -Infinity;
      if (bm.label) {
        const lx = Math.max(hitX + 4, bx + 4);
        g2.fillStyle = '#e8781a';
        g2.font = '800 13px Archivo, sans-serif';
        g2.textAlign = 'left';
        g2.fillText(bm.label, lx, railH * 0.5);
        labelRight = lx + g2.measureText(bm.label).width + 14;
      }
      for (const [ct, cname] of bm.chordTimes) {
        const cx = xAt(ct);
        if (cx < 40 || cx > W + 40) continue;
        g2.fillStyle = '#f6ebdd';
        g2.font = '700 14px "Source Sans 3", sans-serif';
        const nearLabel = bm.label && cx < labelRight + 8;
        g2.textAlign = nearLabel ? 'left' : 'center';
        g2.fillText(cname, nearLabel ? labelRight : cx, railH * 0.5);
      }
    }

    // Strings (physically vibrate and glow briefly when plucked).
    strings.forEach((s, i) => {
      const y = top + laneH * (i + 0.5);
      const vibAge = now - r.strVib[i];
      const baseThick = r.acc ? 1.6 : 1 + i * 0.7;
      if (vibAge >= 0 && vibAge < 0.26) {
        const env = 1 - vibAge / 0.26;
        const amp = env * 5.2 * Math.sin(vibAge * (44 - i * 3) * Math.PI * 2);
        g2.save();
        g2.beginPath();
        g2.moveTo(0, y);
        g2.lineTo(hitX, y);
        g2.quadraticCurveTo((hitX + W) * 0.5, y + amp, W, y);
        g2.strokeStyle = laneCol[i];
        g2.lineWidth = baseThick + env * 1.4;
        g2.shadowColor = laneCol[i];
        g2.shadowBlur = 8 * env;
        g2.stroke();
        g2.restore();
      } else {
        g2.fillStyle = 'rgba(230,230,230,.55)';
        g2.fillRect(0, y - baseThick * 0.5, W, baseThick);
      }
      g2.fillStyle = '#160e0a';
      g2.beginPath(); g2.arc(26, y, 14, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = laneCol[i];
      g2.font = r.acc ? (i >= 10 ? '800 12px Archivo, sans-serif' : '800 15px Archivo, sans-serif') : '800 18px Archivo, sans-serif';
      g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(s, 26, y + 1);
    });

    // Hit line + 6 brass target receptors (one per string, pulsing bright on hit).
    g2.fillStyle = '#e5b85c';
    g2.shadowColor = '#e5b85c'; g2.shadowBlur = 6 + r.mult * 6;
    g2.fillRect(hitX - 2.5, top - 4, 5, H - top - 4);
    g2.shadowBlur = 0;
    const R = Math.min(19, laneH * 0.36);
    for (let i = 0; i < nLanes; i++) {
      const y = top + laneH * (i + 0.5);
      const vibAge = now - r.strVib[i];
      const pulse = vibAge >= 0 && vibAge < 0.2 ? (1 - vibAge / 0.2) : 0;
      g2.save();
      g2.beginPath();
      g2.arc(hitX, y, R + 2 + pulse * 5, 0, Math.PI * 2);
      g2.fillStyle = pulse > 0 ? `rgba(247,216,139,${(0.18 * pulse).toFixed(3)})` : 'rgba(18,11,7,.45)';
      g2.fill();
      g2.lineWidth = 2 + pulse * 1.5;
      g2.strokeStyle = pulse > 0 ? laneCol[i] : 'rgba(229,184,92,.45)';
      if (pulse > 0) { g2.shadowColor = laneCol[i]; g2.shadowBlur = 12 * pulse; }
      g2.stroke();
      g2.restore();
    }

    // Notes: open strings (0) use a crisp hollow ring; fretted notes are solid;
    // high-position shifts (fret 5+) carry a bright outer halo ring for early sight-reading.
    for (const n of r.notes) {
      const x = xAt(n.due);
      if (x > W + 40) break;
      const tail = n.len * pps;
      if (x + tail < -40) continue;
      const y = top + laneH * (n.si + 0.5);
      const hitAge = n.state && n.state !== 'miss' ? now - (n.hitAt = n.hitAt || now) : 0;
      if (hitAge > 0.25) continue;
      const col = n.state === 'miss' ? '#6b5647' : r.acc ? accCol(n) : laneCol[n.si];
      if (n.long && tail > R * 2.5 && n.state !== 'miss') {
        g2.fillStyle = col + '55';
        g2.fillRect(x, y - R * 0.3, tail - R, R * 0.6);
      }
      const scale = 1 + hitAge * 3;
      const rad = R * scale;
      g2.globalAlpha = hitAge ? 1 - hitAge / 0.25 : n.state === 'miss' ? 0.6 : 1;
      if (n.fret === 0) {
        g2.beginPath(); g2.arc(x, y, rad, 0, Math.PI * 2);
        g2.fillStyle = '#1d120c'; g2.fill();
        g2.lineWidth = 4; g2.strokeStyle = col; g2.stroke();
        g2.fillStyle = col;
      } else {
        if (!r.acc && n.fret >= 5 && n.state !== 'miss') {
          g2.beginPath(); g2.arc(x, y, rad + 3.5, 0, Math.PI * 2);
          g2.strokeStyle = 'rgba(246,235,221,.85)'; g2.lineWidth = 2; g2.stroke();
        }
        g2.beginPath(); g2.arc(x, y, rad, 0, Math.PI * 2);
        g2.fillStyle = col; g2.fill();
        g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.stroke();
        g2.fillStyle = '#1d120c';
      }
      g2.font = `800 ${Math.round(R * 1.05)}px Archivo, sans-serif`;
      g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(n.fret, x, y + 1);
      g2.globalAlpha = 1;
    }

    // Left-hand bass guide (accordion): squares on the L lanes, red for push
    // and blue for pull like the melody, each labelled with the note or chord
    // that button gives in that direction. A dashed outline means the written chord
    // isn't on the box in that direction, so the home chord stands in.
    if (r.bass) {
      // A thin brass rule between the melody buttons and the left hand.
      g2.fillStyle = 'rgba(229,184,92,.45)';
      g2.fillRect(0, top + laneH * 10 - 1, W, 2);
      const S = Math.min(14, laneH * 0.34);
      for (const b of r.bassNotes) {
        const x = xAt(b.due);
        if (x > W + 30) break;
        if (x < hitX - 30) continue;
        const y = top + laneH * (b.si + 0.5);
        g2.globalAlpha = x < hitX ? Math.max(0, (x - hitX + 30) / 30) : 1;
        g2.fillStyle = ACC_COL[b.dir === 'pull' ? 1 : 0];
        g2.beginPath(); g2.roundRect(x - S, y - S, S * 2, S * 2, 4); g2.fill();
        if (b.swap) { g2.setLineDash([3, 2]); g2.strokeStyle = '#f6ebdd'; g2.lineWidth = 1.5; g2.stroke(); g2.setLineDash([]); }
        g2.fillStyle = '#1d120c';
        g2.font = `800 ${Math.round(S * 0.95)}px Archivo, sans-serif`;
        g2.textAlign = 'center'; g2.textBaseline = 'middle';
        g2.fillText(b.chord, x, y + 1);
        g2.globalAlpha = 1;
      }
    }

    // Golden spark particles bursting from the hit line.
    r.sparks = r.sparks.filter(sp => now - sp.t < 0.36);
    for (const sp of r.sparks) {
      const a = now - sp.t, life = 1 - a / 0.36;
      const sx = hitX + sp.vx * a;
      const sy = top + laneH * (sp.si + 0.5) + sp.vy * a + 120 * a * a;
      g2.globalAlpha = life;
      g2.fillStyle = sp.col;
      g2.beginPath(); g2.arc(sx, sy, sp.r * life, 0, Math.PI * 2); g2.fill();
    }
    g2.globalAlpha = 1;

    // Floating feedback words beside the hit line (one clean label per string lane).
    r.fx = r.fx.filter(f => now - f.t < 0.52);
    for (const f of r.fx) {
      const a = now - f.t, y = top + laneH * (f.si + 0.5) - a * 34;
      g2.globalAlpha = 1 - a / 0.52;
      g2.fillStyle = f.col; g2.font = '800 17px Archivo, sans-serif'; g2.textAlign = 'left';
      g2.fillText(f.text, hitX + R + 12, y);
      g2.globalAlpha = 1;
    }

    // Update HUD tune name dynamically as a multi-tune Session Set transitions between tunes.
    if (level && level.set && now >= r.begin) {
      let activeTuneName = r.tune.name;
      for (let i = r.barMeta.length - 1; i >= 0; i--) {
        if (now >= r.barMeta[i].due) { activeTuneName = r.barMeta[i].tuneName; break; }
      }
      if (activeTuneName !== r.lastHudTune) {
        if (r.lastHudTune) r.callout = { text: `NOW PLAYING · ${activeTuneName.toUpperCase()}`, col: '#8be2af', t: now };
        r.lastHudTune = activeTuneName;
        $('lvlTune').textContent = `${activeTuneName}${r.acc ? ` · ${ACC_BOX} box` : r.capo ? ` · Capo ${r.capo}` : ''}`;
      }
    }

    // Floating milestone / tune-transition callout badge near top-center of highway.
    if (r.callout && now - r.callout.t < 1.35) {
      const a = now - r.callout.t;
      const alpha = a < 0.15 ? a / 0.15 : a > 0.95 ? Math.max(0, 1 - (a - 0.95) / 0.4) : 1;
      const cy = railH + 26 - a * 6;
      g2.save();
      g2.globalAlpha = alpha;
      g2.font = '800 15px Archivo, sans-serif';
      const tw = g2.measureText(r.callout.text).width;
      const bx = (W - tw) * 0.5 - 14;
      g2.fillStyle = 'rgba(18,11,7,.82)';
      g2.strokeStyle = r.callout.col;
      g2.lineWidth = 1.5;
      g2.beginPath();
      g2.roundRect(bx, cy - 14, tw + 28, 28, 14);
      g2.fill(); g2.stroke();
      g2.fillStyle = r.callout.col;
      g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(r.callout.text, W * 0.5, cy);
      g2.restore();
    }

    // Count-in banner (initial or post-pause) and progress bar.
    const countTarget = r.resumeUntil && now < r.resumeUntil ? r.resumeUntil : (now < r.begin ? r.begin : 0);
    if (countTarget) {
      const beatsLeft = Math.ceil((countTarget - now) / r.countBeat);
      const readyTip = r.acc
        ? 'Each lane is a button: 1 (nearest your chin) at the top, 10 at the bottom. Red → = push the bellows in, blue ← = pull them out.'
        : level.set ? level.desc : r.tune.tip;
      $('banner').innerHTML = now >= r.firstClick
        ? `<b>${beatsLeft}</b>`
        : `<b>Get ready</b><span class="small">${bpmText(level)} · ${readyTip}</span>`;
    } else if ($('banner').innerHTML) {
      $('banner').innerHTML = '';
    }
    $('prog').style.width = Math.max(0, Math.min(100, (now - r.begin) / (r.end - r.begin) * 100)) + '%';

    if (now > r.end && r.judged >= r.notes.length) finish();
    else raf = requestAnimationFrame(draw);
  }

  // ---- End of run: grade, high score, unlocks, missed-bar heatmap, Practice link ----
  function finish() {
    const r = run;
    r.done = true;
    $('pauseBtn').disabled = true;
    const total = r.notes.length;
    const acc = (r.perfect + r.good / 2) / total;
    const grade = gradeFor(acc);
    const prev = G.best[level.id];
    const wasOpen = LEVELS.filter(unlocked).map(l => l.id);
    const newHigh = !r.demo && (!prev || r.score > prev.score);
    let counted = false;
    if (!r.demo) {
      G.best[level.id] = {
        score: Math.max(r.score, prev ? prev.score : 0),
        grade: prev && 'SABCD'.indexOf(prev.grade) < 'SABCD'.indexOf(grade) ? prev.grade : grade,
        streak: Math.max(r.bestStreak, prev ? prev.streak : 0)
      };
      counted = countToday();
      save();
    }
    if (passes(grade)) r.band.cheer(grade === 'S' ? 1.6 : 1.1);
    const opened = r.demo ? [] : LEVELS.filter(l => unlocked(l) && !wasOpen.includes(l.id));
    const next = level.mine ? null : LEVELS[LEVELS.indexOf(level) + 1];

    // Per-bar (or per-round/tune segment for long sets) breakdown for heatmap & Practice drill link.
    const practiceBase = $('practiceLink').getAttribute('href') || 'index.html';
    let drillUrl = `${practiceBase}?tune=${encodeURIComponent(level.set ? level.set[0] : level.tune)}&part=${level.set ? 0 : level.part}&bpm=${r.playBpm}`;
    let drillLabel = 'Practise in Follow me';
    let heatmapHtml = '';

    if (r.barMeta.length > 40) {
      const segStats = r.segments.map(seg => {
        const sn = r.notes.filter(n => n.segIdx === seg.idx);
        const misses = sn.filter(n => n.state === 'miss').length;
        const goods = sn.filter(n => n.state === 'good').length;
        return Object.assign({}, seg, { total: sn.length, misses, goods });
      });
      const worstSeg = segStats.slice().sort((a, b) => b.misses - a.misses)[0];
      if (worstSeg && worstSeg.misses > 0) {
        drillUrl = `${practiceBase}?tune=${encodeURIComponent(worstSeg.tuneId)}&part=${worstSeg.partIdx}&bpm=${worstSeg.bpm}`;
        drillLabel = `Practise ${worstSeg.tuneName}`;
      }
      heatmapHtml = `<div class="heatmap" title="Section accuracy (green = clean, gold = early/late, red = missed notes)">` +
        segStats.map(s => `<span class="hm-bar ${s.misses ? 'bad' : s.goods ? 'warn' : 'ok'}" style="padding:0 8px" title="${s.label}: ${s.misses} missed">${s.label}</span>`).join('') +
        `</div>`;
    } else {
      const barStats = r.barMeta.map(bm => {
        const bn = r.notes.filter(n => n.barNum === bm.num);
        const misses = bn.filter(n => n.state === 'miss').length;
        const goods = bn.filter(n => n.state === 'good').length;
        return { num: bm.num, total: bn.length, misses, goods };
      });
      const missedBars = barStats.filter(b => b.misses > 0);
      let drillRange = null;
      if (missedBars.length && r.rounds === 1) {
        let bestStart = missedBars[0].num, bestEnd = missedBars[0].num, bestScore = -1;
        const winSize = Math.min(4, barStats.length);
        for (let i = 0; i < barStats.length; i++) {
          const j = Math.min(barStats.length - 1, i + winSize - 1);
          const mSum = barStats.slice(i, j + 1).reduce((a, b) => a + b.misses, 0);
          if (mSum > bestScore) { bestScore = mSum; bestStart = barStats[i].num; bestEnd = barStats[j].num; }
        }
        while (bestStart < bestEnd && barStats[bestStart - 1].misses === 0) bestStart++;
        while (bestEnd > bestStart && barStats[bestEnd - 1].misses === 0) bestEnd--;
        if (bestEnd === bestStart && bestEnd < barStats.length) bestEnd++;
        drillRange = [bestStart, bestEnd];
      }
      if (drillRange && !(level.repeat > 1)) {
        drillUrl = `${practiceBase}?tune=${encodeURIComponent(level.tune)}&part=${level.part}&bars=${drillRange[0]}-${drillRange[1]}&bpm=${r.playBpm}`;
        drillLabel = `Drill bars ${drillRange[0]}–${drillRange[1]} in Practice`;
      }
      heatmapHtml = `<div class="heatmap" title="Bar-by-bar accuracy (green = clean, gold = early/late, red = missed notes)">` +
        barStats.map(b => `<span class="hm-bar ${b.misses ? 'bad' : b.goods ? 'warn' : 'ok'}" title="Bar ${b.num}: ${b.misses} missed">${b.num}</span>`).join('') +
        `</div>`;
    }

    // Average timing offset across hits (suggest mic delay adjustment if off by >= 30 ms).
    const hitNotes = r.notes.filter(n => n.off !== undefined);
    const avgMs = hitNotes.length ? Math.round(hitNotes.reduce((a, n) => a + n.off, 0) / hitNotes.length * 1000) : 0;
    let suggestedLat = null;
    if (hitNotes.length >= Math.max(6, total * 0.5) && Math.abs(avgMs) >= 30) {
      suggestedLat = Math.max(0, Math.min(300, Math.round((G.lat + avgMs) / 10) * 10));
      if (suggestedLat === G.lat) suggestedLat = null;
    }

    $('results').innerHTML =
      `<div class="grade">${grade}</div>` +
      `<h2>${r.demo ? 'Demo complete · ' : ''}${r.score.toLocaleString()} points${newHigh ? ' · new high score' : ''}</h2>` +
      `<div class="row"><div><b>${Math.round(acc * 100)}%</b><span>accuracy</span></div><div><b>${r.perfect}</b><span>Perfect</span></div>` +
      `<div><b>${r.good}</b><span>Good</span></div><div><b>${r.miss}</b><span>Missed</span></div><div><b>${r.bestStreak}</b><span>best streak</span></div>` +
      (!r.demo && hitNotes.length ? `<div><b>${Math.abs(avgMs)} ms</b><span>${avgMs < 0 ? 'avg early' : 'avg late'}</span></div>` : '') +
      `</div>` +
      `<div>${heatmapHtml}` +
      `${opened.map(l => `<p class="unlock">Unlocked: ${levelGroupName(l)}, ${l.name}</p>`).join('')}` +
      `${counted ? `<p class="small">Practice counted for today. Streak: ${G.day.streak} day${G.day.streak > 1 ? 's' : ''}.</p>` : ''}` +
      `${r.demo ? '<p class="small">That was an automated demo preview. Grab your guitar and press Play for real to try it with your mic!</p>' : (passes(grade) || level.mine ? '' : '<p class="small">Get a B (70%) to unlock the next level.</p>')}` +
      `<div class="btns">` +
      (r.demo ? `<button type="button" class="go" id="playReal">Play for real (with mic)</button><button type="button" id="again">Watch demo again <kbd>Space</kbd></button>`
              : `<button type="button" class="go" id="again">Play again <kbd>Space</kbd></button>`) +
      (!r.demo && next && unlocked(next) ? `<button type="button" id="next">Next: ${levelGroupName(next)}, ${next.name} <kbd>Enter</kbd></button>` : '') +
      `<a class="btn" href="${drillUrl}">${drillLabel}</a>` +
      (!r.demo && suggestedLat !== null ? `<button type="button" id="applyLat">Adjust mic delay to ${suggestedLat} ms</button>` : '') +
      `<button type="button" id="levels">Levels <kbd>Esc</kbd></button></div></div>`;
    $('results').classList.add('show');
    if ($('playReal')) $('playReal').onclick = () => play(level.id, { demo: false });
    $('again').onclick = start;
    if ($('next')) $('next').onclick = () => play(next.id);
    if ($('applyLat') && suggestedLat !== null) {
      $('applyLat').onclick = () => {
        G.lat = suggestedLat; lat.value = suggestedLat; $('latV').textContent = suggestedLat; save();
        $('applyLat').textContent = `Mic delay set to ${suggestedLat} ms`;
        $('applyLat').disabled = true;
      };
    }
    $('levels').onclick = toMenu;
    setTimeout(() => { if (run === r) r.band.stop(); }, 3500);
    showStreak();
  }

  function toMenu() {
    stop();
    stopMic();
    $('play').style.display = 'none';
    $('menu').style.display = 'block';
    renderMenu();
  }

  // ---- Controls and keyboard ----
  $('quit').onclick = toMenu;
  $('pauseBtn').onclick = togglePause;
  $('retry').onclick = () => run && start();
  $('mixerToggle').onclick = () => {
    const open = $('mixerWrap').classList.toggle('show');
    $('mixerToggle').classList.toggle('pill-on', open);
    $('mixerToggle').setAttribute('aria-expanded', String(open));
  };
  $('demoBtn').onclick = () => play('set-jigs-full-tilt', { demo: true });
  $('freePlay').checked = !!G.freePlay;
  $('freePlay').onchange = e => { G.freePlay = e.target.checked; save(); renderMenu(); };
  $('roundsSel').value = String(G.rounds || 0);
  $('roundsSel').onchange = e => { G.rounds = +e.target.value || 0; save(); renderMenu(); };
  // Speed: one setting for every level, 10% to 200% of the level's own tempo.
  // The menu slider sets it; Slower / Faster (or [ and ]) change it mid-game
  // and restart the level at the new speed.
  const showSpeedVal = () => {
    const pct = Math.round((G.speed || 1) * 100);
    $('speedSel').value = pct; $('speedV').textContent = pct + '%'; $('playSpeed').textContent = pct + '%';
  };
  const setSpeed = pct => {
    G.speed = Math.max(0.1, Math.min(2, Math.round(pct / 5) * 5 / 100));
    save(); showSpeedVal();
  };
  showSpeedVal();
  $('speedSel').oninput = e => { setSpeed(+e.target.value); renderMenu(); };
  const nudgeSpeed = d => { setSpeed(Math.round((G.speed || 1) * 100) + d); if (run) start(); };
  $('slowerBtn').onclick = () => nudgeSpeed(-10);
  $('fasterBtn').onclick = () => nudgeSpeed(10);

  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    const playing = $('play').style.display === 'block';
    if (e.key === 'Escape' && playing) toMenu();
    else if ((e.key === '[' || e.key === ']') && playing) { e.preventDefault(); nudgeSpeed(e.key === '[' ? -10 : 10); }
    else if ((e.key === 'p' || e.key === 'P') && playing && run && !run.done) { e.preventDefault(); togglePause(); }
    else if ((e.key === ' ' || e.key === 'r' || e.key === 'R') && playing && (!run || run.done || e.key !== ' ')) { e.preventDefault(); start(); }
    else if (e.key === ' ' && !playing) {
      e.preventDefault();
      const open = LEVELS.filter(unlocked);
      const firstUnbeaten = open.find(l => !passes((G.best[l.id] || {}).grade)) || open[open.length - 1];
      if (firstUnbeaten) play(firstUnbeaten.id);
    } else if (e.key === 'Enter' && playing && run && run.done && $('next')) { e.preventDefault(); $('next').click(); }
  });

  const sens = $('sens'), lat = $('lat'), capo = $('capo');
  sens.value = G.sens; listener.onsetRatio = G.sens;
  sens.oninput = () => { G.sens = +sens.value; listener.onsetRatio = G.sens; save(); };
  // Mic check (miccheck.js): its own pop-up; keep this page's sensitivity in step.
  $('micCheck').onclick = () => window.TradMicCheck.show({
    onSens: v => { G.sens = v; listener.onsetRatio = v; sens.value = v; save(); }
  });
  lat.value = G.lat; $('latV').textContent = G.lat;
  lat.oninput = () => { G.lat = +lat.value; $('latV').textContent = G.lat; save(); };
  $('calBtn').onclick = startCal;
  $('tuning').value = G.tuning;
  $('tuning').onchange = e => { G.tuning = e.target.value; save(); };
  capo.value = G.capo || 0; $('capoV').textContent = G.capo || 0;
  capo.oninput = () => { G.capo = +capo.value; $('capoV').textContent = G.capo; save(); };
  $('oct').checked = G.oct; $('oct').onchange = e => { G.oct = e.target.checked; save(); };
  $('swing').checked = G.swing; $('swing').onchange = e => { G.swing = e.target.checked; save(); };
  $('bassLane').checked = G.bassLane !== false;
  $('bassLane').onchange = e => { G.bassLane = e.target.checked; save(); };
  $('instSel').value = G.instrument === 'accordion' ? 'accordion' : 'guitar';
  $('instSel').onchange = e => { G.instrument = e.target.value; save(); };

  // Export / Import progress backup
  $('exportBtn').onclick = () => {
    const blob = new Blob([T.exportBackup()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `trad-tune-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('backupMsg').textContent = 'Backup downloaded.';
  };
  $('importBtn').onclick = () => $('importFile').click();
  $('importFile').onchange = async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const n = T.importBackup(await f.text());
      $('backupMsg').textContent = `Restored ${n} saved section(s). Reloading…`;
      setTimeout(() => location.reload(), 600);
    } catch (err) {
      $('backupMsg').textContent = err.message || 'Could not import that file.';
    }
    e.target.value = '';
  };

  // Mixer: one slider per band track. Changes apply instantly, even mid-tune.
  document.querySelectorAll('[data-mix]').forEach(el => {
    const k = el.dataset.mix;
    el.value = G.mix[k];
    el.oninput = () => { G.mix[k] = +el.value; save(); if (run && !run.done && run.band) run.band.setVolume(k, G.mix[k]); };
  });
  const mm = $('melodyMode');
  mm.value = G.melodyMode;
  mm.onchange = () => { G.melodyMode = mm.value; save(); };

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && analyser) {
      try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
    }
  });

  fillMySetPicker();
  renderMenu();

  // Hook for automated tests only.
  window.__game = { get run() { return run; }, LEVELS, G, togglePause, play };
}
