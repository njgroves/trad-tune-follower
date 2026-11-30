// game.js: the "Kitchen Party" game mode.
//
// It reuses the same ears as practice mode (pitch.js) and the same tunes
// (tunes.js). What's new here:
//   - a level ladder with unlocks, saved in this browser
//   - the highway: a canvas redrawn ~60 times a second, where each note's
//     x position is simply "how many seconds until it's due" x "pixels per second"
//   - scoring: Perfect / Good / Miss, streaks, multiplier, grades
//   - a daily streak counter
{
  const P = window.TradPitch, T = window.TradTunes;
  const $ = id => document.getElementById(id);
  const tuneById = id => T.TUNES.find(t => t.id === id);

  // ---- Levels. part = index into the tune's practice list (0 = whole tune, 1 = A part).
  // needs = the level you must clear (grade B or better) to unlock this one.
  // The ladder, easiest first. Each tune's Warm-up unlocks once you've cleared
  // the previous tune's Session. repeat = play the chunk that many times (for short drills).
  const L = (tune, name, desc, part, bpm, needs, extra = {}) => Object.assign({ id: `${tune}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, tune, name, desc, part, bpm, needs }, extra);
  // A standard three-step ladder for one tune: A part slow, whole tune steady, whole tune fast.
  // Part numbers: 0 = whole tune, 1 = A part, 2 = B part.
  const three = (tune, slow, steady, fast, needs) => [
    L(tune, 'Warm-up', 'A part, slow', 1, slow, needs),
    L(tune, 'Session', 'Whole tune, steady', 0, steady, `${tune}-warm-up`),
    L(tune, 'Full tilt', 'Whole tune, up to speed', 0, fast, `${tune}-session`)
  ];
  const LEVELS = [
    // Tier 1: starter polkas
    ...three('kettle', 60, 80, 100, null),
    ...three('johnryans', 60, 80, 100, 'kettle-session'),
    ...three('egans', 60, 80, 100, 'johnryans-session'),
    ...three('maggie', 60, 80, 100, 'egans-session'),
    ...three('britches', 60, 80, 100, 'maggie-session'),
    // Mussels is always open: it's week 1 of your practice plan.
    ...three('mussels', 50, 65, 80, null),
    // Tier 2: more polkas, slides, first jigs
    ...three('ballydesmond', 60, 80, 100, 'mussels-session'),
    ...three('denismurphy', 45, 60, 80, 'ballydesmond-session'),
    // Tier 3: jigs
    ...three('washerwoman', 40, 55, 80, 'denismurphy-session'),
    ...three('quaker', 40, 55, 80, 'washerwoman-session'),
    ...three('haste', 40, 55, 80, 'quaker-session'),
    ...three('ocean', 40, 55, 80, 'haste-session'),
    ...three('blarney', 40, 55, 80, 'ocean-session'),
    ...three('swallowtail', 40, 55, 80, 'blarney-session'),
    ...three('kesh', 40, 55, 80, 'swallowtail-session'),
    ...three('morrisons', 40, 55, 80, 'kesh-session'),
    // Tier 4: hornpipes and first reels
    ...three('harvest', 45, 60, 75, 'morrisons-session'),
    ...three('bluehill', 45, 60, 75, 'harvest-session'),
    ...three('soldiers', 50, 65, 85, 'bluehill-session'),
    ...three('stannes', 50, 65, 85, 'soldiers-session'),
    L('silver', 'Warm-up', 'A part, slow', 1, 50, 'stannes-session'),
    L('silver', 'High B part', 'B part, slow: frets 5 and 7', 2, 50, 'silver-warm-up'),
    L('silver', 'Session', 'Whole tune, steady', 0, 65, 'silver-high-b-part'),
    L('silver', 'Full tilt', 'Whole tune, plan target', 0, 80, 'silver-session'),
    // Tier 5: reels
    ...three('mcleods', 50, 65, 85, 'silver-session'),
    ...three('blacksmith', 50, 65, 85, 'mcleods-session'),
    L('drowsy', 'Warm-up', 'A part, slow', 1, 50, 'blacksmith-session'),
    L('drowsy', 'B part', 'B part, slow', 2, 50, 'drowsy-warm-up'),
    L('drowsy', 'Session', 'Whole tune, steady', 0, 65, 'drowsy-b-part'),
    L('drowsy', 'Full tilt', 'Whole tune, quick', 0, 85, 'drowsy-session'),
    ...three('maid', 50, 65, 85, 'drowsy-session'),
    ...three('cooleys', 50, 65, 85, 'maid-session'),
    // The final boss
    L('apron', 'Warm-up', 'A part, slow', 1, 50, 'cooleys-session'),
    L('apron', 'Drill 1', 'B part bars 1–2, four times', 3, 45, 'apron-warm-up', { repeat: 4 }),
    L('apron', 'Drill 2', 'B part bars 3–4, four times', 4, 45, 'apron-drill-1', { repeat: 4 }),
    L('apron', 'B part', 'Whole B part, slow', 2, 50, 'apron-drill-2'),
    L('apron', 'Slow session', 'Whole tune, slow', 0, 60, 'apron-b-part'),
    L('apron', 'Session', 'Whole tune, steady', 0, 75, 'apron-slow-session'),
    L('apron', 'Final boss', 'Whole tune at a real session pace', 0, 95, 'apron-session', { boss: true })
  ];
  const GRADES = [['S', 0.95], ['A', 0.85], ['B', 0.7], ['C', 0.5], ['D', 0]];
  const gradeFor = acc => GRADES.find(g => acc >= g[1])[0];
  const passes = g => g && 'SAB'.includes(g);

  // One colour per string, top (high e) to bottom (low E).
  const STRING_COL = ['#f2b45a', '#e8781a', '#e0605a', '#7fbf6a', '#59a9cf', '#b393db'];
  const STRINGS = ['e', 'B', 'G', 'D', 'A', 'E'];

  // ---- Saved progress. Starts from practice mode's settings if you have them.
  const KEY = 'trad-game-v1';
  const G = { best: {}, day: { last: null, streak: 0, top: 0 }, sens: 1.6, lat: 60, oct: true,
    mix: { drum: 0.8, chords: 0.6, melody: 0.8, crowd: 0.35, click: 0 }, melodyMode: 'hits' };
  try { const f = JSON.parse(localStorage.getItem('trad-follower-v1')); if (f) Object.assign(G, { sens: f.sens, lat: f.lat, oct: f.oct }); } catch (e) {}
  try { const saved = JSON.parse(localStorage.getItem(KEY)) || {}; Object.assign(G, saved, { mix: Object.assign(G.mix, saved.mix || {}) }); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {} };
  // Level ids used to be "mussels-1" etc.; carry old scores over to the new names.
  for (const [k, v] of Object.entries(G.best)) {
    const m = /^(\w+)-([123])$/.exec(k);
    if (m) { G.best[`${m[1]}-${['warm-up', 'session', 'full-tilt'][m[2] - 1]}`] = v; delete G.best[k]; }
  }
  const unlocked = lv => !lv.needs || passes((G.best[lv.needs] || {}).grade);

  // ---- Daily streak. Dates are your local calendar days, like "2026-11-30".
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function currentStreak() {
    const today = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    return (G.day.last === dayKey(today) || G.day.last === dayKey(y)) ? G.day.streak : 0;
  }
  function countToday() {
    const today = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    if (G.day.last === dayKey(today)) return false;            // already counted today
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

  // ---- Levels screen
  function renderMenu() {
    const byTune = {};
    LEVELS.forEach(lv => (byTune[lv.tune] = byTune[lv.tune] || []).push(lv));
    const ids = Object.keys(byTune);
    $('tunes').innerHTML = ids.map((tid, step) => {
      const t = tuneById(tid);
      const boss = byTune[tid].some(l => l.boss);
      return `<div class="tune${boss ? ' boss' : ''}"><div class="small">Step ${step + 1} of ${ids.length}${boss ? ' · the final boss' : ''}</div><h2>${t.name}</h2><div class="small">${t.meta}</div><div class="levels">` +
        byTune[tid].map(lv => {
          const b = G.best[lv.id], open = unlocked(lv);
          const need = lv.needs && LEVELS.find(x => x.id === lv.needs);
          return `<button type="button" class="lvl${open ? '' : ' locked'}" data-id="${lv.id}"${open ? '' : ' disabled'}>` +
            `<span class="g">${open ? (b ? b.grade : '') : 'Locked'}</span>` +
            `<span class="n">${lv.name}</span><span class="d">${lv.desc} · ${lv.bpm} bpm</span>` +
            `<span class="hs">${open ? (b ? `High score ${b.score.toLocaleString()} · best streak ${b.streak}` : 'Not played yet') : `Get a B on ${tuneById(need.tune).name}: ${need.name}`}</span></button>`;
        }).join('') + '</div></div>';
    }).join('');
    showStreak();
  }
  $('tunes').addEventListener('click', e => { const b = e.target.closest('.lvl'); if (b && !b.disabled) play(b.dataset.id); });

  // ---- Microphone (same set-up as practice mode)
  let ctx = null, analyser = null, buf = null, timer = null;
  const listener = new P.NoteListener();
  async function ensureMic() {
    if (analyser) return true;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      analyser = ctx.createAnalyser();
      analyser.fftSize = 16384;
      ctx.createMediaStreamSource(stream).connect(analyser);
      buf = new Float32Array(analyser.fftSize);
      listener.reset();
      timer = setInterval(tick, 16);
      try { await navigator.wakeLock.request('screen'); } catch (e) {}
      warn('');
      return true;
    } catch (e) {
      warn('The game needs the microphone. Allow it for this page (the icon at the left of the address bar), then pick the level again.');
      return false;
    }
  }
  function warn(t) { $('warn').textContent = t; $('warn').classList.toggle('show', !!t); }

  function tick() {
    analyser.getFloatTimeDomainData(buf);
    const r = listener.process(buf, ctx.sampleRate, ctx.currentTime);
    $('level').style.width = Math.min(100, r.level * 600) + '%';
    if (r.event) onNote(r.event);
  }

  // ---- A run of one level
  let run = null;
  let level = null;
  let raf = 0;            // id of the next scheduled frame, so restarts don't double up

  async function play(id) {
    level = LEVELS.find(l => l.id === id);
    if (!(await ensureMic())) return;
    $('menu').style.display = 'none';
    $('play').style.display = 'block';
    start();
  }
  function start() {
    stop();
    const tune = tuneById(level.tune);
    const sd = 60 / level.bpm / tune.slotsPerBeat;        // seconds per eighth-note slot
    const beat = sd * tune.slotsPerBeat;
    // Lay the notes out in time, exactly as practice mode does.
    const notes = [];
    let slots = 0;
    const plan = [];
    for (let r = 0; r < (level.repeat || 1); r++) plan.push(...tune.practice[level.part].play);
    plan.forEach(([, a, b]) => {
      for (let i = a; i <= b; i++) {
        const bar = tune.bars[i];
        bar.notes.forEach(n => notes.push({ midi: n.midi, si: n.si, fret: n.fret, len: n.len * sd, long: n.len >= 2, at: slots + n.slot, state: '' }));
        slots += bar.slots;
      }
    });
    // Only listen for notes up to an octave above this tune's highest note:
    // fewer candidates means fewer "heard a squeak way up high" mistakes.
    listener.noteOpts = { hi: Math.max(...notes.map(n => n.midi)) + 12 };
    // Notes need a few seconds to scroll in, and the last bar before the
    // first note is a count-in.
    const t0 = ctx.currentTime + 0.2;
    const lead = Math.max(3, beat * tune.beatsPerBar);
    const begin = t0 + lead;
    notes.forEach(n => { n.due = begin + n.at * sd; });
    const bars = [];
    plan.forEach(([, a, b]) => { for (let i = a; i <= b; i++) bars.push(tune.bars[i]); });
    run = {
      tune, notes, sd, beat, begin, t0, judged: 0, score: 0, streak: 0, bestStreak: 0, mult: 1,
      perfect: 0, good: 0, miss: 0, fx: [], end: notes[notes.length - 1].due + notes[notes.length - 1].len + 0.6,
      bus: ctx.createGain(),
      leadOn: true,       // is the fiddle playing along right now? (switches off after a miss)
      echoes: []          // fiddle notes we just played, so the mic doesn't mistake them for you
    };
    run.bus.connect(ctx.destination);
    // The band books every drum hit, chord and bass note for the whole run now.
    run.band = TradBand.create(ctx, run.bus, G.mix);
    run.band.schedule({ begin, sd, slotsPerBeat: tune.slotsPerBeat, beatsPerBar: tune.beatsPerBar, bars });
    run.band.crowdMood(0.3);
    // Metronome: every beat from the count-in to the end (its slider can mute it).
    const lastBeat = Math.ceil((run.end - begin) / beat);
    for (let i = -tune.beatsPerBar; i < lastBeat; i++) run.band.click(begin + i * beat, ((i % tune.beatsPerBar) + tune.beatsPerBar) % tune.beatsPerBar === 0);
    run.firstClick = begin - beat * tune.beatsPerBar;
    $('lvlTune').textContent = tune.name;
    $('lvlName').textContent = level.name;
    $('results').classList.remove('show');
    hud();
    raf = requestAnimationFrame(draw);
  }
  function stop() {
    if (run) { run.band.stop(); setTimeout(((b) => () => { try { b.disconnect(); } catch (e) {} })(run.bus), 400); }
    cancelAnimationFrame(raf);
    run = null;
    $('banner').innerHTML = '';
  }
  // ---- Judging. Same windows as practice mode's "Play in time".
  const windows = sd => ({ early: Math.min(0.15, sd * 0.5), late: Math.min(0.2, sd * 0.6) });
  const PERFECT = 0.07;

  function onNote(ev) {
    $('heard').textContent = `Heard ${ev.name}`;
    if (!run || run.done) return;
    // Was that just our own fiddle coming back through the speakers? We know
    // exactly when it played, so skip anything that starts within 80 ms of a
    // fiddle note. (Your next pick is always further away than that.)
    if (run.echoes.some(e => Math.abs(ev.time - e.t) < 0.08)) return;
    const t = ev.time - G.lat / 1000;                     // when you actually played it
    const { early, late } = windows(run.sd);
    for (let k = run.judged; k < run.notes.length; k++) {
      const n = run.notes[k];
      if (n.due - early > t) break;                      // this note and later ones aren't due yet
      if (n.state || t > n.due + late) continue;
      if (P.matches(ev, n.midi, G.oct)) {
        const off = t - n.due;
        const perfect = Math.abs(off) <= PERFECT;
        n.state = perfect ? 'perfect' : 'good';
        run[perfect ? 'perfect' : 'good']++;
        run.streak++;
        run.bestStreak = Math.max(run.bestStreak, run.streak);
        run.mult = Math.min(4, 1 + Math.floor(run.streak / 10));
        run.score += (perfect ? 100 : 50) * run.mult;
        run.fx.push({ si: n.si, text: perfect ? 'Perfect' : off < 0 ? 'Early' : 'Late', col: perfect ? '#e3b55a' : '#f6ebdd', t: ctx.currentTime });
        // Melody, "answers your hits" mode: the fiddle plays the note you
        // just nailed. It's a fraction of a second behind you, so we note it
        // down and the mic ignores it.
        if (G.melodyMode === 'hits') {
          const at = ctx.currentTime + 0.01;
          run.band.lead(n.midi, at, n.len);
          run.echoes.push({ pc: n.midi % 12, t: at });
          run.echoes = run.echoes.filter(e => at - e.t < 1);
        }
        run.leadOn = true;
        // The crowd warms up as the multiplier climbs, and cheers each time it goes up.
        run.band.crowdMood(0.3 + 0.12 * run.mult);
        if (run.streak % 10 === 0 && run.streak <= 40) run.band.cheer(run.streak / 30 + 0.4);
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
  }

  // ---- Drawing the highway. Called every frame by the browser.
  const cv = $('cv'), g2 = cv.getContext('2d');
  const LOOKAHEAD = 2.6;                                  // seconds of music visible ahead of the line

  function draw() {
    if (!run) return;
    const now = ctx.currentTime, r = run;
    // Match the canvas to its on-screen size (sharp on high-DPI laptop screens).
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Mark notes whose window has passed as missed.
    const { late } = windows(r.sd);
    while (r.judged < r.notes.length && now - G.lat / 1000 > r.notes[r.judged].due + late) {
      const n = r.notes[r.judged++];
      if (!n.state) {
        n.state = 'miss'; r.miss++; r.streak = 0; r.mult = 1;
        r.leadOn = false;                                // the fiddle drops out until you hit again
        r.band.crowdDip();
        r.fx.push({ si: n.si, text: 'Miss', col: '#ef7a5e', t: now });
        hud();
      }
    }

    // Melody, "plays along" mode (for headphones): book each fiddle note just
    // before it's due, but only while you're on a run of hits.
    if (G.melodyMode === 'along') {
      for (let k = r.judged; k < r.notes.length && r.notes[k].due < now + 0.15; k++) {
        const n = r.notes[k];
        if (n.booked || n.due < now) continue;
        n.booked = true;
        if (r.leadOn) r.band.lead(n.midi, n.due, n.len);
      }
    }

    const top = 18, laneH = (H - top * 2) / 6;
    const hitX = Math.max(90, W * 0.14);
    const pps = (W - hitX) / LOOKAHEAD;                  // pixels per second
    const xAt = time => hitX + (time - now) * pps;

    // Board and strings.
    g2.clearRect(0, 0, W, H);
    const wood = g2.createLinearGradient(0, 0, 0, H);
    wood.addColorStop(0, '#3a2216'); wood.addColorStop(1, '#22130c');
    g2.fillStyle = wood; g2.fillRect(0, 0, W, H);
    // Beat lines scroll with the music, a brighter one on each bar.
    for (let b = Math.floor((now - r.begin) / r.beat) - 2; ; b++) {
      const x = xAt(r.begin + b * r.beat);
      if (x > W) break;
      if (x < 0) continue;
      g2.fillStyle = b % r.tune.beatsPerBar === 0 ? 'rgba(207,211,214,.35)' : 'rgba(207,211,214,.12)';
      g2.fillRect(x - 1, top, b % r.tune.beatsPerBar === 0 ? 3 : 2, H - top * 2);
    }
    STRINGS.forEach((s, i) => {
      const y = top + laneH * (i + 0.5);
      g2.fillStyle = 'rgba(230,230,230,.55)';
      g2.fillRect(0, y - (0.5 + i * 0.35), W, 1 + i * 0.7);
      g2.fillStyle = '#160e0a';
      g2.beginPath(); g2.arc(26, y, 14, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = STRING_COL[i];
      g2.font = '800 18px Archivo, sans-serif';
      g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(s, 26, y + 1);
    });
    // The hit line: a brass bar that glows brighter as the multiplier rises.
    g2.fillStyle = '#e3b55a';
    g2.shadowColor = '#e3b55a'; g2.shadowBlur = 6 + r.mult * 6;
    g2.fillRect(hitX - 3, top - 6, 6, H - top * 2 + 12);
    g2.shadowBlur = 0;

    // Notes.
    const R = Math.min(18, laneH * 0.36);
    for (const n of r.notes) {
      const x = xAt(n.due);
      if (x > W + 40) break;
      const tail = n.len * pps;
      if (x + tail < -40) continue;
      const y = top + laneH * (n.si + 0.5);
      const hitAge = n.state && n.state !== 'miss' ? now - (n.hitAt = n.hitAt || now) : 0;
      if (hitAge > 0.25) continue;                      // played notes pop and vanish
      const col = n.state === 'miss' ? '#6b5647' : STRING_COL[n.si];
      // Long notes (a quarter note or more) get a faint tail showing how long they ring.
      if (n.long && tail > R * 2.5 && n.state !== 'miss') {
        g2.fillStyle = col + '55';
        g2.fillRect(x, y - R * 0.3, tail - R, R * 0.6);
      }
      const scale = 1 + hitAge * 3;
      g2.globalAlpha = hitAge ? 1 - hitAge / 0.25 : n.state === 'miss' ? 0.6 : 1;
      g2.beginPath(); g2.arc(x, y, R * scale, 0, Math.PI * 2);
      g2.fillStyle = col; g2.fill();
      g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.stroke();
      g2.fillStyle = '#1d120c';
      g2.font = `800 ${Math.round(R * 1.05)}px Archivo, sans-serif`;
      g2.fillText(n.fret, x, y + 1);
      g2.globalAlpha = 1;
    }

    // Floating "Perfect" / "Late" / "Miss" words beside the hit line.
    r.fx = r.fx.filter(f => now - f.t < 0.6);
    for (const f of r.fx) {
      const a = now - f.t, y = top + laneH * (f.si + 0.5) - a * 40;
      g2.globalAlpha = 1 - a / 0.6;
      g2.fillStyle = f.col; g2.font = '800 18px Archivo, sans-serif'; g2.textAlign = 'left';
      g2.fillText(f.text, hitX + R + 10, y);
      g2.globalAlpha = 1;
    }

    // Count-in banner and progress bar.
    if (now < r.begin) {
      const beatsLeft = Math.ceil((r.begin - now) / r.beat);
      $('banner').innerHTML = now >= r.firstClick ? `<b>${beatsLeft}</b>` : `<b>Get ready</b><span class="small">${level.bpm} bpm · ${r.tune.tip}</span>`;
    } else if ($('banner').innerHTML) $('banner').innerHTML = '';
    $('prog').style.width = Math.max(0, Math.min(100, (now - r.begin) / (r.end - r.begin) * 100)) + '%';

    if (now > r.end && r.judged >= r.notes.length) finish();
    else raf = requestAnimationFrame(draw);
  }

  // ---- End of run: grade, high score, unlocks, daily streak.
  function finish() {
    const r = run;
    r.done = true;
    const total = r.notes.length;
    const acc = (r.perfect + r.good / 2) / total;
    const grade = gradeFor(acc);
    const prev = G.best[level.id];
    const wasOpen = LEVELS.filter(unlocked).map(l => l.id);
    const newHigh = !prev || r.score > prev.score;
    G.best[level.id] = {
      score: Math.max(r.score, prev ? prev.score : 0),
      grade: prev && 'SABCD'.indexOf(prev.grade) < 'SABCD'.indexOf(grade) ? prev.grade : grade,
      streak: Math.max(r.bestStreak, prev ? prev.streak : 0)
    };
    if (passes(grade)) r.band.cheer(grade === 'S' ? 1.6 : 1.1);
    const counted = countToday();
    save();
    const opened = LEVELS.filter(l => unlocked(l) && !wasOpen.includes(l.id));
    const next = LEVELS[LEVELS.indexOf(level) + 1];
    $('results').innerHTML =
      `<div class="grade">${grade}</div>` +
      `<h2>${r.score.toLocaleString()} points${newHigh ? ' · new high score' : ''}</h2>` +
      `<div class="row"><div><b>${Math.round(acc * 100)}%</b><span>accuracy</span></div><div><b>${r.perfect}</b><span>Perfect</span></div>` +
      `<div><b>${r.good}</b><span>Good</span></div><div><b>${r.miss}</b><span>Missed</span></div><div><b>${r.bestStreak}</b><span>best streak</span></div></div>` +
      `<div>${opened.map(l => `<p class="unlock">Unlocked: ${tuneById(l.tune).name}, ${l.name}</p>`).join('')}` +
      `${counted ? `<p class="small">Practice counted for today. Streak: ${G.day.streak} day${G.day.streak > 1 ? 's' : ''}.</p>` : ''}` +
      `${passes(grade) ? '' : '<p class="small">Get a B (70%) to unlock the next level. Practice mode\'s "Follow me" is good for the tricky bars.</p>'}` +
      `<div class="btns"><button type="button" class="go" id="again">Play again <kbd>Space</kbd></button>` +
      (next && unlocked(next) ? `<button type="button" id="next">Next: ${tuneById(next.tune).name}, ${next.name} <kbd>Enter</kbd></button>` : '') +
      `<button type="button" id="levels">Levels <kbd>Esc</kbd></button></div></div>`;
    $('results').classList.add('show');
    $('again').onclick = start;
    if ($('next')) $('next').onclick = () => play(next.id);
    $('levels').onclick = toMenu;
    setTimeout(() => { if (run === r) r.band.stop(); }, 3500);   // let the last chord and the cheer ring out
    showStreak();
  }

  function toMenu() {
    stop();
    $('play').style.display = 'none';
    $('menu').style.display = 'block';
    renderMenu();
  }

  // ---- Controls and keyboard
  $('quit').onclick = toMenu;
  $('retry').onclick = () => run && start();
  document.addEventListener('keydown', e => {
    if (e.target.matches('input')) return;
    const playing = $('play').style.display === 'block';
    if (e.key === 'Escape' && playing) toMenu();
    else if ((e.key === ' ' || e.key === 'r' || e.key === 'R') && playing && (!run || run.done || e.key !== ' ')) { e.preventDefault(); start(); }
    else if (e.key === ' ' && !playing) {
      e.preventDefault();
      const open = LEVELS.filter(unlocked);
      const firstUnbeaten = open.find(l => !passes((G.best[l.id] || {}).grade)) || open[open.length - 1];
      play(firstUnbeaten.id);
    } else if (e.key === 'Enter' && playing && run && run.done && $('next')) { e.preventDefault(); $('next').click(); }
  });
  const sens = $('sens'), lat = $('lat');
  sens.value = G.sens; listener.onsetRatio = G.sens;
  sens.oninput = () => { G.sens = +sens.value; listener.onsetRatio = G.sens; save(); };
  lat.value = G.lat; $('latV').textContent = G.lat;
  lat.oninput = () => { G.lat = +lat.value; $('latV').textContent = G.lat; save(); };
  $('oct').checked = G.oct; $('oct').onchange = e => { G.oct = e.target.checked; save(); };
  // Mixer: one slider per band track. Changes apply instantly, even mid-tune.
  document.querySelectorAll('[data-mix]').forEach(el => {
    const k = el.dataset.mix;
    el.value = G.mix[k];
    el.oninput = () => { G.mix[k] = +el.value; save(); if (run && !run.done) run.band.setVolume(k, G.mix[k]); };
  });
  const mm = $('melodyMode');
  mm.value = G.melodyMode;
  mm.onchange = () => { G.melodyMode = mm.value; save(); };

  renderMenu();

  // Hook for automated tests only.
  window.__game = { get run() { return run; }, LEVELS, G };
}
