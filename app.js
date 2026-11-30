// app.js: the screen and the "following" logic.
//
// Flow: you press Start listening -> we open the microphone -> every 16 ms
// tick() hands the latest sound to the NoteListener (pitch.js) -> whenever it
// reports a new note, onNote() checks it against the tab and moves along.
{
  const P = window.TradPitch, T = window.TradTunes;
  const $ = id => document.getElementById(id);
  const STRING_NAME = { e: 'high e string', B: 'B string', G: 'G string', D: 'D string', A: 'A string', E: 'low E string' };

  // ---- Settings, remembered in this browser ----
  const KEY = 'trad-follower-v1';
  const S = { tune: 0, part: 0, mode: 'follow', bpm: {}, loop: false, sens: 1.6, lat: 60, oct: true, click: true, streak: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

  // ---- Current tune, laid out as one long list of notes ----
  let tune, bars = [], notes = [], totalSlots = 0;
  let cur = 0;            // index of the note we're waiting for
  let run = null;         // what's happening now: null, or {kind:'follow'|'tempo'|'listen', ...}
  let wrongCount = 0;

  const bpm = () => S.bpm[tune.id] || tune.bpm;
  const slotDur = () => 60 / bpm() / tune.slotsPerBeat;   // seconds per eighth-note slot

  function build() {
    tune = T.TUNES[S.tune] || T.TUNES[0];
    const opt = tune.practice[S.part] || tune.practice[0];
    bars = []; notes = []; totalSlots = 0;
    opt.play.forEach(([label, a, b]) => {
      for (let i = a; i <= b; i++) {
        const src = tune.bars[i];
        const bar = { label: i === a ? label : '', num: bars.length + 1, slots: src.slots, notes: [] };
        src.notes.forEach(n => {
          const inst = Object.assign({}, n, { k: notes.length, at: totalSlots + n.slot, state: '' });
          notes.push(inst); bar.notes.push(inst);
        });
        totalSlots += src.slots;
        bars.push(bar);
      }
    });
    cur = 0; wrongCount = 0;
    // Only listen for notes up to an octave above this tune's highest note.
    listener.noteOpts = { hi: Math.max(...notes.map(n => n.midi)) + 12 };
    $('meta').textContent = tune.meta;
    $('tip').textContent = tune.tip;
    $('bpm').value = bpm();
    renderTab(); showNow(); hideResult();
  }

  // ---- Drawing the tab: each bar is a box with 6 lines and note "pills" ----
  function renderTab() {
    $('tab').innerHTML = bars.map((b, i) =>
      `<div class="bar${i % 4 === 0 ? ' first' : ''}">` +
      (b.label ? `<span class="lab">${b.label}</span>` : '') +
      `<div class="lines">${[0, 1, 2, 3, 4, 5].map(s => `<i style="top:${s * 20}%"></i>`).join('')}` +
      b.notes.map(n => `<button type="button" class="nt" id="n${n.k}" data-k="${n.k}" style="left:calc(14px + ${n.slot / b.slots} * (100% - 28px));top:${n.si * 20}%" aria-label="${STRING_NAME[n.string]} fret ${n.fret}">${n.fret}</button>`).join('') +
      `</div><span class="num">${b.num}</span></div>`).join('');
    refreshNotes();
  }
  function refreshNotes() {
    notes.forEach(n => {
      const el = $('n' + n.k);
      if (el) el.className = 'nt' + (n.state ? ' ' + n.state : '') + (n.k === cur && run ? ' cur' : '');
    });
  }
  function setCur(k) {
    const old = $('n' + cur); if (old) old.classList.remove('cur');
    cur = k;
    const el = $('n' + cur);
    if (el && run) {
      el.classList.add('cur');
      // Keep the current bar on screen, without jumping around too much.
      const r = el.getBoundingClientRect();
      const nowPanel = document.querySelector('.now').getBoundingClientRect();
      const topLimit = getComputedStyle(document.querySelector('.now')).position === 'sticky' ? nowPanel.bottom + 20 : 20;
      if (r.top < topLimit || r.bottom > innerHeight - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    showNow();
  }

  // ---- "Play this next" panel with a small fretboard picture ----
  function showNow() {
    const n = notes[cur];
    if (!n) { $('nowWhere').textContent = 'Done'; $('nowNote').textContent = ''; $('fb').innerHTML = fretboard(null); $('nextup').textContent = ''; return; }
    $('nowWhere').textContent = n.fret === 0 ? `${STRING_NAME[n.string]}, open` : `${STRING_NAME[n.string]}, fret ${n.fret}`;
    $('nowNote').textContent = P.noteName(n.midi);
    $('fb').innerHTML = fretboard(n);
    const after = notes.slice(cur + 1, cur + 4).map(m => `<b>${m.string}${m.fret}</b>`).join(' · ');
    $('nextup').innerHTML = after ? `Then ${after}` : 'Last note';
  }
  function fretboard(n) {
    const X0 = 40, FW = 60, Y0 = 18, SG = 22;          // nut x, fret width, top string y, string gap
    let s = `<rect x="${X0}" y="${Y0 - 8}" width="${FW * 8}" height="${SG * 5 + 16}" rx="4" fill="#3a2216"/>`;
    [3, 5, 7].forEach(f => { s += `<circle cx="${X0 + FW * (f - 0.5)}" cy="${Y0 + SG * 2.5}" r="6" fill="#d7cbb4" opacity=".8"/>`; });
    for (let f = 1; f <= 8; f++) s += `<line x1="${X0 + FW * f}" x2="${X0 + FW * f}" y1="${Y0 - 8}" y2="${Y0 + SG * 5 + 8}" stroke="#cfd3d6" stroke-width="3"/>`;
    s += `<rect x="${X0 - 6}" y="${Y0 - 8}" width="8" height="${SG * 5 + 16}" fill="#efe6d2"/>`;
    ['e', 'B', 'G', 'D', 'A', 'E'].forEach((str, i) => {
      const y = Y0 + SG * i;
      s += `<line x1="${X0}" x2="${X0 + FW * 8}" y1="${y}" y2="${y}" stroke="#e8e8e8" stroke-width="${1 + i * 0.5}"/>`;
      s += `<text x="${X0 - 16}" y="${y + 5}" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor">${str}</text>`;
    });
    for (let f = 1; f <= 7; f += 2) s += `<text x="${X0 + FW * (f - 0.5)}" y="${Y0 + SG * 5 + 26}" text-anchor="middle" font-size="13" fill="currentColor" opacity=".7">${f}</text>`;
    if (n) {
      const y = Y0 + SG * n.si;
      if (n.fret === 0) s += `<circle cx="${X0 - 28}" cy="${y}" r="9" fill="none" stroke="#e8781a" stroke-width="4"/>`;
      else {
        const x = X0 + FW * (Math.min(n.fret, 8) - 0.5);
        s += `<circle cx="${x}" cy="${y}" r="13" fill="#e8781a"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="#22160f">${n.fret}</text>`;
      }
    }
    return s;
  }

  // ---- Microphone and audio ----
  let ctx = null, analyser = null, buf = null, timer = null, wakeLock = null;
  const listener = new P.NoteListener();

  function audioCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  async function startMic() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
      // Turn off the phone-call processing: it would "clean up" the guitar.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const c = audioCtx();
      analyser = c.createAnalyser();
      analyser.fftSize = 16384;                       // ~1/3 second of sound each look
      c.createMediaStreamSource(stream).connect(analyser);
      buf = new Float32Array(analyser.fftSize);
      listener.reset();
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 16);
      $('mic').textContent = 'Listening';
      $('mic').disabled = true;
      try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}  // keep a phone screen on
      if (!run) startRun(S.mode);
    } catch (e) {
      warn(e.message === 'nomic' || !window.isSecureContext
        ? 'This browser won\'t give the page the microphone here. Open it from a web address that starts with https://, or open the file directly in Chrome or Edge on your computer.'
        : 'The microphone was blocked. Allow it for this page (the icon at the left of the address bar), then press Start listening again.');
    }
  }
  function warn(t) { $('warn').textContent = t; $('warn').classList.toggle('show', !!t); }

  // Runs every 16 ms: feed the latest sound to the listener, update the meters.
  function tick() {
    analyser.getFloatTimeDomainData(buf);
    const r = listener.process(buf, ctx.sampleRate, ctx.currentTime);
    $('level').style.width = Math.min(100, r.level * 600) + '%';
    if (r.pitch) {
      $('needle').style.left = (50 + r.pitch.cents) + '%';
      if (!lastHeardAt || ctx.currentTime - lastHeardAt > 0.25) $('heardNote').textContent = r.pitch.name;
    }
    if (r.event) onNote(r.event);
    if (run && run.kind !== 'follow') timeline();
  }
  let lastHeardAt = 0;

  // ---- The follower ----
  const matches = (ev, n) => P.matches(ev, n.midi, S.oct);

  const log = [];          // recent notes heard, for testing
  function onNote(ev) {
    lastHeardAt = ctx.currentTime;
    log.push({ heard: ev.name, t: +ev.time.toFixed(3), want: notes[cur] ? P.noteName(notes[cur].midi) : '', ratio: notes[cur] ? +(ev.grew[notes[cur].midi] / ev.grew[ev.midi]).toFixed(2) : 0 });
    if (log.length > 400) log.shift();
    $('heardNote').textContent = ev.name;
    if (!run || run.kind === 'listen' || ctx.currentTime < (run.quietUntil || 0)) return;

    if (run.kind === 'follow') {
      const n = notes[cur];
      if (!n) return;
      if (matches(ev, n)) {
        n.state = 'hit';
        $('n' + n.k).className = 'nt hit';
        say('ok', 'Yes');
        if (!run.startedAt) run.startedAt = ctx.currentTime;
        if (cur + 1 >= notes.length) { setCur(notes.length); finish(); }
        else setCur(cur + 1);
      } else if (notes[cur + 1] && (ev.midi === notes[cur + 1].midi || (S.oct && (ev.midi - notes[cur + 1].midi) % 12 === 0))) {
        // You played the note AFTER this one: maybe a skipped note, or a pick
        // I didn't catch. Mark this one missed and carry on, rather than
        // getting stuck out of step with you.
        n.state = 'miss';
        $('n' + n.k).className = 'nt miss';
        notes[cur + 1].state = 'hit';
        $('n' + notes[cur + 1].k).className = 'nt hit';
        say('ok', 'Skipped one; carrying on');
        if (cur + 2 >= notes.length) { setCur(notes.length); finish(); }
        else setCur(cur + 2);
      } else {
        wrongCount++;
        const el = $('n' + n.k);
        el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong');
        say('bad', `That was ${ev.name}. Looking for ${P.noteName(n.midi)}.`);
      }
      return;
    }

    if (run.kind === 'tempo') {
      // When was it played, relative to the beat grid? Subtract the mic delay.
      const t = ev.time - S.lat / 1000;
      const sd = slotDur(), early = Math.min(0.15, sd * 0.5), late = Math.min(0.2, sd * 0.6);
      for (let k = run.judged; k < notes.length; k++) {
        const n = notes[k], due = run.start + n.at * sd;
        if (due - early > t) break;                  // later notes: too early for them
        if (n.state || t > due + late) continue;     // already done, or its window passed
        if (matches(ev, n)) {
          n.state = 'hit'; n.off = t - due;
          $('n' + n.k).className = 'nt hit';
          say('ok', Math.abs(n.off) < 0.04 ? 'On the beat' : n.off < 0 ? `${Math.round(-n.off * 1000)} ms early` : `${Math.round(n.off * 1000)} ms late`);
          return;
        }
      }
      run.stray++;
      say('bad', `Heard ${ev.name}`);
    }
  }
  function say(kind, text) {
    $('heard').className = 'heard ' + kind;
    $('msg').textContent = text;
  }

  // For "Play in time" and "Hear it": move the highlight with the clock, and
  // mark notes whose window has passed as missed.
  function timeline() {
    const now = ctx.currentTime, sd = slotDur();
    if (now < run.start) {
      const beat = Math.floor((now - run.t0) / (sd * tune.slotsPerBeat)) + 1;
      $('nowLabel').textContent = `Count-in: ${beat} of ${tune.beatsPerBar}`;
      return;
    }
    $('nowLabel').textContent = run.kind === 'listen' ? 'Listening to the tune' : 'Play this now';
    const late = Math.min(0.2, sd * 0.6);
    if (run.kind === 'tempo') {
      while (run.judged < notes.length && now - S.lat / 1000 > run.start + notes[run.judged].at * sd + late) {
        const n = notes[run.judged];
        if (!n.state) { n.state = 'miss'; $('n' + n.k).className = 'nt miss'; }
        run.judged++;
      }
    }
    let k = cur;
    while (k + 1 < notes.length && run.start + notes[k + 1].at * sd <= now) k++;
    if (k !== cur) setCur(k);
    if (now > run.start + totalSlots * sd + late + 0.05) finish();
  }

  // ---- Starting, stopping and scoring a run ----
  function resetNotes(from = 0) {
    notes.forEach(n => { if (n.k >= from) { n.state = ''; delete n.off; } });
  }
  function startRun(kind, from = 0) {
    stopRun();
    hideResult();
    resetNotes(from);
    wrongCount = 0;
    run = { kind, judged: from, stray: 0 };
    if (kind === 'follow') {
      $('nowLabel').textContent = 'Play this next';
      refreshNotes(); setCur(from);
      return;
    }
    const c = audioCtx(), sd = slotDur(), beat = sd * tune.slotsPerBeat;
    run.t0 = c.currentTime + 0.15;
    run.start = run.t0 + beat * tune.beatsPerBar;     // one bar of count-in
    run.bus = c.createGain(); run.bus.connect(c.destination);
    if (kind === 'tempo' && S.click) {
      const beats = tune.beatsPerBar + Math.ceil(totalSlots / tune.slotsPerBeat);
      for (let i = 0; i < beats; i++) click(run.t0 + i * beat, i % tune.beatsPerBar === 0);
    }
    if (kind === 'listen') {
      for (let i = 0; i < tune.beatsPerBar; i++) click(run.t0 + i * beat, i === 0);
      notes.forEach(n => pluck(n.midi, run.start + n.at * sd, n.len * sd));
    }
    run.quietUntil = kind === 'listen' ? Infinity : 0;
    cur = -1; refreshNotes(); setCur(0);
    if (!timer) timer = setInterval(() => run && timeline(), 16);   // "Hear it" works without the mic
  }
  function stopRun() {
    if (run && run.bus) { try { run.bus.disconnect(); } catch (e) {} }
    run = null;
  }
  function click(time, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 3600 : 3100;   // pitched far above guitar notes so the mic can't mistake it for one
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    o.connect(g); g.connect(run.bus); o.start(time); o.stop(time + 0.05);
  }
  // A simple plucked-string sound: two oscillators with a fast fade.
  function pluck(midi, time, len) {
    const f = P.midiToFreq(midi), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.35, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.25, len) + 0.4);
    [[1, 'triangle', 1], [2, 'sine', 0.3]].forEach(([h, type, amp]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = f * h; og.gain.value = amp;
      o.connect(og); og.connect(g); o.start(time); o.stop(time + Math.max(0.25, len) + 0.5);
    });
    g.connect(run.bus);
  }

  function finish() {
    if (!run) return;
    const kind = run.kind, r = run;
    run = null;
    if (r.bus) setTimeout(() => { try { r.bus.disconnect(); } catch (e) {} }, 600);
    refreshNotes();
    let html = '';
    if (kind === 'follow') {
      const secs = r.startedAt ? Math.round(ctx.currentTime - r.startedAt) : 0;
      const skipped = notes.filter(n => n.state === 'miss').length;
      html = `<h2>Played all ${bars.length} bars</h2><p>${wrongCount ? `${wrongCount} wrong note${wrongCount > 1 ? 's' : ''} along the way` : 'No wrong notes'}` +
        `${skipped ? `, ${skipped} skipped (in red)` : ''}, in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}.</p>` +
        `<p class="small">When it feels easy, switch to "Play in time" at a slow tempo.</p>`;
    } else if (kind === 'tempo') {
      const hits = notes.filter(n => n.state === 'hit'), total = notes.length;
      const pct = Math.round(hits.length / total * 100);
      const avg = hits.length ? hits.reduce((a, n) => a + n.off, 0) / hits.length : 0;
      const key = `${tune.id}|${S.part}|${bpm()}`;
      const clean = hits.length === total;
      S.streak[key] = clean ? (S.streak[key] || 0) + 1 : 0; save();
      const st = S.streak[key];
      html = `<h2>${hits.length} of ${total} notes in time (${pct}%) at ${bpm()} bpm</h2>` +
        `<p>On average you were ${Math.abs(Math.round(avg * 1000))} ms ${avg < 0 ? 'early' : 'late'}.${r.stray ? ` ${r.stray} extra or wrong notes.` : ''}</p>` +
        `<p>Clean runs in a row at this tempo: <b>${st}</b>. ${st >= 3 ? 'That\'s three: time to go up 5 bpm.' : 'Three clean runs in a row, then raise it 5 bpm.'}</p>` +
        (st >= 3 ? `<button type="button" class="go" id="up5">Try ${bpm() + 5} bpm</button>` : '');
    } else {
      html = '<p>That\'s how it goes. Now press Start listening and try it.</p>';
    }
    $('result').innerHTML = html;
    $('result').classList.add('show');
    const up = $('up5');
    if (up) up.onclick = () => { setBpm(bpm() + 5); startRun('tempo'); };
    if (S.loop && kind !== 'listen' && analyser) setTimeout(() => { if (!run) startRun(kind); }, 1500);
    else if (kind === 'listen' && analyser) setTimeout(() => { if (!run) startRun(S.mode); }, 800);
  }
  function hideResult() { $('result').classList.remove('show'); }

  // ---- Controls ----
  function setBpm(v) {
    S.bpm[tune.id] = Math.max(30, Math.min(200, Math.round(v) || tune.bpm));
    $('bpm').value = S.bpm[tune.id]; save();
  }
  function setMode(m) {
    S.mode = m; save();
    $('mFollow').setAttribute('aria-pressed', m === 'follow');
    $('mTempo').setAttribute('aria-pressed', m === 'tempo');
    if (analyser) startRun(m); else { stopRun(); build(); }
  }
  function fillParts() {
    $('part').innerHTML = (T.TUNES[S.tune] || T.TUNES[0]).practice.map((p, i) => `<option value="${i}">${p.label}</option>`).join('');
    $('part').value = S.part;
  }
  $('tune').innerHTML = T.TUNES.map((t, i) => `<option value="${i}">${t.name}</option>`).join('');
  $('tune').value = S.tune;
  $('tune').onchange = e => { S.tune = +e.target.value; S.part = 0; save(); fillParts(); stopRun(); build(); if (analyser) startRun(S.mode); };
  $('part').onchange = e => { S.part = +e.target.value; save(); stopRun(); build(); if (analyser) startRun(S.mode); };
  $('mic').onclick = startMic;
  $('mFollow').onclick = () => setMode('follow');
  $('mTempo').onclick = () => setMode('tempo');
  $('slower').onclick = () => setBpm(bpm() - 5);
  $('faster').onclick = () => setBpm(bpm() + 5);
  $('bpm').onchange = e => setBpm(+e.target.value);
  $('listen').onclick = () => startRun('listen');
  $('restart').onclick = () => { if (analyser) startRun(S.mode); else { stopRun(); build(); } };
  $('loop').checked = S.loop; $('loop').onchange = e => { S.loop = e.target.checked; save(); };
  $('tab').addEventListener('click', e => {
    const b = e.target.closest('.nt'); if (!b) return;
    if (S.mode === 'follow' && analyser) startRun('follow', +b.dataset.k);
  });
  const sens = $('sens'), lat = $('lat');
  sens.value = S.sens; listener.onsetRatio = S.sens;
  sens.oninput = () => { S.sens = +sens.value; listener.onsetRatio = S.sens; save(); };
  lat.value = S.lat; $('latV').textContent = S.lat;
  lat.oninput = () => { S.lat = +lat.value; $('latV').textContent = S.lat; save(); };
  $('oct').checked = S.oct; $('oct').onchange = e => { S.oct = e.target.checked; save(); };
  $('click').checked = S.click; $('click').onchange = e => { S.click = e.target.checked; save(); };
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && analyser) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
  });

  $('mFollow').setAttribute('aria-pressed', S.mode === 'follow');
  $('mTempo').setAttribute('aria-pressed', S.mode === 'tempo');
  fillParts();
  build();

  // Hook for automated tests only.
  window.__follower = { get cur() { return cur; }, get notes() { return notes; }, get run() { return run; }, log };
}
