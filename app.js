// app.js: the screen and the "following" logic.
//
// Flow: you press Start listening -> we open the microphone -> every 16 ms
// tick() hands the latest sound to the NoteListener (pitch.js) -> whenever it
// reports a new note, onNote() checks it against the tab and moves along.
{
  const P = window.TradPitch, T = window.TradTunes, B = window.TradBand, F = window.TradFingers;
  const A = window.TradAccordion;
  // Accordion mode: a one-row, 10-button box in C (accordion.js does the maths).
  const ACC_BOX = 'C';
  const ACC_COL = { push: '#e0605a', pull: '#4fa3d1' };
  const $ = id => document.getElementById(id);

  // ---- Settings, remembered in this browser (hardware settings synced with Kitchen Party) ----
  const KEY = 'trad-follower-v1';
  const shared = T.loadShared();
  const S = {
    tuneId: null, tune: 0, part: 0, mode: 'follow', bpm: {}, loop: false,
    accomp: 'band', picks: true, fingers: true, bassLane: true, streak: {},
    sens: shared.sens, lat: shared.lat, oct: shared.oct,
    tuning: shared.tuning, capo: shared.capo, swing: shared.swing,
    instrument: shared.instrument || 'guitar'
  };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    if (saved.click === false && saved.accomp === undefined) saved.accomp = 'off';
    else if (saved.click === true && saved.accomp === undefined) saved.accomp = 'click';
    Object.assign(S, saved);
    // Shared settings always win for cross-page hardware options.
    Object.assign(S, T.loadShared());
  } catch (e) {}
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    T.saveShared({ sens: S.sens, lat: S.lat, oct: S.oct, tuning: S.tuning, capo: S.capo, swing: S.swing, instrument: S.instrument });
  };
  const isAcc = () => S.instrument === 'accordion';
  // On the accordion, the right note in any octave counts (boxes differ by an octave).
  const octOK = () => S.oct || isAcc();

  function currentTuning() { return T.TUNINGS[S.tuning] || T.TUNINGS.standard; }
  function stringLabel(si) {
    const t = currentTuning();
    const names = {
      standard: ['high e string', 'B string', 'G string', 'D string', 'A string', 'low E string'],
      dropd:    ['high e string', 'B string', 'G string', 'D string', 'A string', 'low D string'],
      dadgad:   ['high d string', 'A string', 'G string', 'D string', 'A string', 'low D string']
    };
    return (names[t.id] || names.standard)[si] || `string ${si + 1}`;
  }

  // ---- Current tune, laid out as one long list of notes ----
  let tune, allBars = [], bars = [], notes = [], totalSlots = 0;
  let anchors = [];   // planted fingers, from fingers.js
  let accShift = 0;   // accordion mode: semitones the tune was moved to fit the box
  let barRange = null;     // optional [startBarNum, endBarNum] (1-based) for custom A-B looping
  let pendingRangeA = null;
  let cur = 0;             // index of the note we're waiting for
  let run = null;          // null, or {kind:'follow'|'tempo'|'listen', ...}
  let cal = null;          // active latency calibration session, if any
  let wrongCount = 0;

  const bpm = () => S.bpm[tune.id] || tune.bpm;
  const slotDur = () => 60 / bpm() / tune.slotsPerBeat;   // seconds per eighth-note slot
  const useSwing = () => !!(S.swing && tune.swing);
  const swung = (barBase, slot) => barBase + T.swingSlot(slot, tune.slotsPerBeat, useSwing());

  function resolveTuneIndex() {
    if (S.tuneId) {
      const idx = T.TUNES.findIndex(t => t.id === S.tuneId);
      if (idx >= 0) { S.tune = idx; return; }
    }
    if (!T.TUNES[S.tune]) S.tune = 0;
    S.tuneId = T.TUNES[S.tune].id;
  }

  function build() {
    resolveTuneIndex();
    tune = T.TUNES[S.tune] || T.TUNES[0];
    if (!tune.practice[S.part]) S.part = 0;
    const opt = tune.practice[S.part] || tune.practice[0];

    allBars = [];
    let prevFret = null;
    opt.play.forEach(([label, a, b]) => {
      for (let i = a; i <= b; i++) {
        const src = tune.bars[i];
        const dirs = T.pickDirections(src, tune.slotsPerBeat);
        const mappedNotes = src.notes.map((n, ni) => {
          const r = T.remapNote(n, S.tuning, prevFret);
          prevFret = r.fret;
          return Object.assign({}, r, { pick: dirs[ni] || '↓', soundingMidi: r.midi + (S.capo || 0) });
        });
        allBars.push({
          label: i === a ? label : '',
          num: allBars.length + 1,
          slots: src.slots,
          chords: (src.chords || []).map(c => c.slice()),
          notes: mappedNotes
        });
      }
    });

    // Which finger plays each note, and which fingers to leave planted (fingers.js).
    // Worked out over the whole part, so the advice is the same with or without an A-B loop.
    const flat = [];
    allBars.forEach((b, bi) => b.notes.forEach(n => { n.ab = bi; n.fi = flat.length; flat.push(n); }));
    anchors = F.plan(flat);
    anchors.forEach(a => { a.A = flat[a.from]; a.B = flat[a.to]; });

    // Accordion: move the tune into the box's key and give every note a button
    // and a bellows direction. Lane 0 is push and lane 1 is pull, and the
    // chord names move with the tune so the band and labels match the box.
    accShift = 0;
    if (isAcc()) {
      anchors = [];
      const fit = A.fitTune(flat, ACC_BOX, tune);
      accShift = fit.shift;
      flat.forEach((n, k) => {
        const f = fit.notes[k];
        Object.assign(n, { soundingMidi: f.midi, midi: f.midi, button: f.button || 1, dir: f.dir || 'push', si: (f.button || 1) - 1, moved: f.moved, holds: [] });
      });
      allBars.forEach(b => { b.chords = b.chords.map(([sl, nm]) => [sl, A.transposeChord(nm, accShift)]); });
      // Left-hand guide (same plan as the game): bass on each beat, chord on
      // the off-beat, following the melody's bellows direction. Lanes 10-13.
      let at0 = 0;
      const barsAt = allBars.map(b => { const o = { startSlot: at0, slots: b.slots, chords: b.chords, bar: b }; at0 += b.slots; b.bass = []; return o; });
      const melody = flat.map(n => ({ at: barsAt[n.ab].startSlot + n.slot, dir: n.dir }));
      A.planBass(melody, barsAt, tune.slotsPerBeat, ACC_BOX).forEach(p => {
        const ob = barsAt.find(x => p.at >= x.startSlot && p.at < x.startSlot + x.slots);
        if (ob) ob.bar.bass.push({ slot: p.at - ob.startSlot, si: 9 + p.button, dir: p.dir, chord: p.chord, swap: p.swap, kind: p.kind });
      });
    }

    // Clamp active A-B bar range if it's out of bounds.
    if (barRange) {
      const lo = Math.max(1, Math.min(allBars.length, barRange[0]));
      const hi = Math.max(lo, Math.min(allBars.length, barRange[1]));
      barRange = [lo, hi];
    }

    const activeSlice = barRange ? allBars.slice(barRange[0] - 1, barRange[1]) : allBars;
    bars = activeSlice;
    notes = [];
    totalSlots = 0;
    bars.forEach((bar, bi) => {
      bar.activeIdx = bi;
      bar.startSlot = totalSlots;
      bar.notes.forEach(n => {
        const inst = Object.assign({}, n, {
          k: notes.length,
          barIdx: bi,
          at: swung(totalSlots, n.slot),
          rawAt: totalSlots + n.slot,
          state: ''
        });
        notes.push(inst);
      });
      bar.instNotes = notes.slice(notes.length - bar.notes.length);
      totalSlots += bar.slots;
    });

    cur = 0; wrongCount = 0;
    // Only listen for notes up to an octave above this tune's highest sounding note.
    const maxMidi = notes.length ? Math.max(...notes.map(n => n.soundingMidi)) : 76;
    const minMidi = notes.length ? Math.min(...notes.map(n => n.soundingMidi)) : 40;
    listener.noteOpts = isAcc() ? { lo: 40, hi: 100 } : { lo: Math.max(36, minMidi - 2), hi: Math.min(96, maxMidi + 12) };
    listener.pitchOnsets = isAcc();
    const extraMeta = (isAcc() ? [
      `${ACC_BOX} accordion${accShift ? ` (moved ${accShift > 0 ? 'up' : 'down'} ${Math.abs(accShift)} semitone${Math.abs(accShift) === 1 ? '' : 's'} into ${ACC_BOX})` : ''}`,
      useSwing() ? 'Swing' : ''
    ] : [
      S.tuning !== 'standard' ? currentTuning().name : '',
      S.capo ? `Capo ${S.capo}` : '',
      useSwing() ? 'Swing' : ''
    ]).filter(Boolean).join(' · ');
    $('meta').textContent = extraMeta ? `${tune.meta} · ${extraMeta}` : tune.meta;
    const help = $('tabHelp');
    if (help) {
      help.dataset.guitar = help.dataset.guitar || help.textContent;
      help.textContent = isAcc()
        ? 'Tap any note to start from there (works in Follow me, Play in time, and Hear it). Click two bar numbers to practice an A–B loop. Each line is a button: 1 (nearest your chin) at the top, 10 at the bottom. Red → notes are push (bellows in), blue ← notes are pull (bellows out). Squares on L1–L4 are a guide for the left hand: L1 C/G chord, L2 C/G bass, L3 F chord, L4 F bass.'
        : help.dataset.guitar;
    }
    $('tip').textContent = isAcc()
      ? 'Red = push the bellows in, blue = pull them out. The number is the button, counting from 1 nearest your chin.'
      : tune.tip;
    $('fb').setAttribute('aria-label', isAcc() ? 'Accordion buttons showing the current and upcoming notes' : 'Fretboard showing the current and upcoming notes');
    $('bpm').value = bpm();
    showSpeed();
    renderSetupChips();
    updateRangeBar();
    renderTab();
    renderTunerGrid();
    showNow();
    hideResult();
  }

  function renderSetupChips() {
    const chips = isAcc() ? [`Accordion · ${ACC_BOX} box`, `Delay ${S.lat} ms`] : [
      currentTuning().name,
      S.capo ? `Capo ${S.capo}` : 'No capo',
      `Delay ${S.lat} ms`,
      useSwing() ? 'Hornpipe swing ON' : ''
    ].filter(Boolean);
    $('setupChips').innerHTML = chips.map(c => `<button type="button" class="setup-chip">${c}</button>`).join('');
  }

  function updateRangeBar() {
    if (barRange) {
      $('rangeText').textContent = `Practising bars ${barRange[0]}–${barRange[1]} of ${allBars.length}`;
      $('rangeBar').classList.add('show');
    } else if (pendingRangeA !== null) {
      $('rangeText').textContent = `Bar ${pendingRangeA} selected — click an ending bar number to set an A–B loop`;
      $('rangeBar').classList.add('show');
    } else {
      $('rangeBar').classList.remove('show');
    }
  }

  // ---- Drawing the tab: each bar is a box with 6 lines, chord names, and note pills ----
  function renderTab() {
    const acc = isAcc();
    $('tab').classList.toggle('hide-picks', !S.picks && !acc);
    $('tab').classList.toggle('acc', acc);
    // Accordion: one lane per button (1 at the top, as you hold the box), plus
    // the four left-hand lanes L1-L4 when the bass guide is on.
    const showBass = acc && S.bassLane;
    const nLanes = acc ? (showBass ? 14 : 10) : 6;
    const laneTop = si => si / (nLanes - 1) * 100;
    $('tab').classList.toggle('acc-bass', showBass);
    // Map active notes back by 1-based bar number for easy rendering of the whole part with muted out-of-range bars.
    const activeByNum = new Map(bars.map(b => [b.num, b]));
    $('tab').innerHTML = allBars.map((b, i) => {
      const act = activeByNum.get(b.num);
      const inRange = !barRange || !!act;
      const cls = `bar${i % 4 === 0 ? ' first' : ''}${barRange ? (inRange ? ' in-range' : ' out-range') : ''}`;
      const numSel = (pendingRangeA === b.num) || (barRange && (b.num === barRange[0] || b.num === barRange[1]));
      const chordsHtml = b.chords.length
        ? `<div class="chords">${b.chords.map(([s, name]) =>
            `<span class="ch" style="left:calc(14px + ${s / b.slots} * (100% - 28px))">${name}</span>`).join('')}</div>`
        : '';
      const notesList = act ? act.instNotes : b.notes;
      const notesHtml = notesList.map(n => {
        const idAttr = act ? ` id="n${n.k}" data-k="${n.k}"` : ' disabled';
        if (acc) {
          return `<button type="button" class="nt ${n.dir}"${idAttr} style="left:calc(14px + ${n.slot / b.slots} * (100% - 28px));top:${laneTop(n.si)}%" aria-label="Button ${n.button}, ${n.dir}">${n.dir === 'pull' ? '←' : '→'}</button>`;
        }
        const fg = S.fingers && n.finger ? `<span class="fg">${n.finger}</span>` : '';
        return `<button type="button" class="nt"${idAttr} style="left:calc(14px + ${n.slot / b.slots} * (100% - 28px));top:${n.si * 20}%" aria-label="${stringLabel(n.si)} fret ${n.fret}${n.finger ? ', finger ' + n.finger : ''}"><span class="pk">${n.pick}</span>${n.fret}${fg}</button>`;
      }).join('');
      return `<div class="${cls}">` +
        (b.label ? `<span class="lab">${b.label}</span>` : '') +
        chordsHtml +
        `<div class="lines">${Array.from({ length: nLanes }, (_, s) => `<i class="${acc && s >= 10 ? 'lh' : ''}" style="top:${laneTop(s)}%"></i>`).join('')}` +
        // Lane names at the start of each row: buttons 1-10, then L1-L4.
        (acc && i % 4 === 0 ? Array.from({ length: nLanes }, (_, s) => `<span class="ln" style="top:${laneTop(s)}%">${s < 10 ? s + 1 : 'L' + (s - 9)}</span>`).join('') : '') +
        (showBass ? (b.bass || []).map(x => `<span class="bs ${x.dir}${x.swap ? ' swap' : ''}" style="left:calc(14px + ${x.slot / b.slots} * (100% - 28px));top:${laneTop(x.si)}%" title="${x.kind === 'bass' ? 'Bass' : 'Chord'} ${x.chord}, ${x.dir}${x.swap ? ' (written chord not on the box this way)' : ''}">${x.chord}</span>`).join('') : '') +
        (S.fingers && !acc ? holdLines(i) : '') +
        notesHtml +
        `</div><button type="button" class="num${numSel ? ' sel' : ''}" data-bar="${b.num}" title="Click two bar numbers to loop a range">${b.num}</button></div>`;
    }).join('');
    refreshNotes();
  }

  // A planted finger is drawn as a thick orange band along its string, from the
  // first time you press that note to the last time you play it before the
  // finger has to move. A band can run across several bars.
  function holdLines(bi) {
    const x = n => n.slot / allBars[n.ab].slots;
    return anchors.map(a => {
      if (bi < a.A.ab || bi > a.B.ab) return '';
      const left = bi === a.A.ab ? `calc(14px + ${x(a.A)} * (100% - 28px))` : '0px';
      const right = bi === a.B.ab ? `calc(14px + ${1 - x(a.B)} * (100% - 28px))` : '0px';
      return `<span class="hold" style="top:${a.si * 20}%;left:${left};right:${right}" title="Keep finger ${a.finger} down"></span>`;
    }).join('');
  }

  function refreshNotes() {
    notes.forEach(n => {
      const el = $('n' + n.k);
      if (el) el.className = 'nt' + (n.dir ? ' ' + n.dir : '') + (n.state ? ' ' + n.state : '') + (n.k === cur ? ' cur' : '');
    });
  }
  // Auto-follow: the page scrolls to keep the current note in view. But as
  // soon as you scroll yourself (mouse wheel, touchpad, dragging the scroll
  // bar, or the arrow/Page keys), it stops following until you press
  // "Follow the tab" or start a new run.
  const follow = { on: true, auto: 0 };
  function setFollow(on) {
    follow.on = on;
    $('followBtn').classList.toggle('show', !on && !!run);
  }
  function userScrolled() {
    if (!run || !follow.on) return;
    setFollow(false);
    scrollTo(scrollX, scrollY);    // cancel any smooth scroll we had started
  }
  addEventListener('wheel', userScrolled, { passive: true });
  addEventListener('touchmove', userScrolled, { passive: true });
  addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) userScrolled();
  });
  addEventListener('mousedown', e => { if (e.clientX >= document.documentElement.clientWidth) userScrolled(); });   // the scroll bar

  function setCur(k) {
    const old = $('n' + cur); if (old) old.classList.remove('cur');
    cur = k;
    const el = $('n' + cur);
    if (el) el.classList.add('cur');     // the next note always glows, even before the mic is on
    if (el && run) {
      const r = el.getBoundingClientRect();
      const nowPanel = document.querySelector('.now').getBoundingClientRect();
      const topLimit = getComputedStyle(document.querySelector('.now')).position === 'sticky' ? nowPanel.bottom + 20 : 20;
      if (follow.on && (r.top < topLimit || r.bottom > innerHeight - 40)) {
        follow.auto = Date.now();          // remember this scroll is ours, not yours
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
    showNow();
  }

  // ---- "Play this next" panel with a 12-fret (auto-shifting if >12) fretboard diagram ----
  function showNow() {
    const n = notes[cur];
    if (!n) {
      $('nowWhere').textContent = 'Done';
      $('nowNote').textContent = '';
      $('nowPick').textContent = '';
      $('nowPick').style.display = 'none';
      $('fb').innerHTML = isAcc() ? buttonsSvg(null) : fretboard(null);
      $('nextup').textContent = '';
      return;
    }
    if (isAcc()) {
      $('nowWhere').textContent = `Button ${n.button}`;
      $('nowNote').textContent = P.noteName(n.soundingMidi).replace(/-?\d+$/, '');
      $('nowPick').textContent = n.dir === 'pull' ? '← Pull out' : '→ Push in';
      $('nowPick').style.display = '';
      $('nowPick').style.background = ACC_COL[n.dir];
      $('nowPick').style.color = '#fff';
      $('fb').innerHTML = buttonsSvg(n, notes.slice(cur + 1, cur + 3));
      if (!run && !analyser) $('nowLabel').textContent = 'Press Start listening, then play this';
      else if (run && run.kind === 'follow') $('nowLabel').textContent = 'Play this next';
      const after = notes.slice(cur + 1, cur + 4).map(m => `<b style="color:${ACC_COL[m.dir]}">${m.button} ${m.dir}</b>`).join(' · ');
      const turn = notes[cur + 1] && notes[cur + 1].dir !== n.dir ? `<span class="keep">Bellows turn around after this note.</span>` : '';
      $('nextup').innerHTML = (after ? `Then ${after}` : 'Last note') + turn;
      return;
    }
    $('nowPick').style.background = ''; $('nowPick').style.color = '';
    $('nowWhere').textContent = n.fret === 0 ? `${stringLabel(n.si)}, open` :
      `${stringLabel(n.si)}, fret ${n.fret}` + (S.fingers ? ` · finger ${n.finger}` : '');
    $('nowNote').textContent = S.capo ? `${P.noteName(n.soundingMidi)} (shape ${P.noteName(n.midi)})` : P.noteName(n.midi);
    $('nowPick').textContent = n.pick === '↑' ? '↑ Up' : '↓ Down';
    $('nowPick').style.display = S.picks ? '' : 'none';
    $('fb').innerHTML = fretboard(n, notes.slice(cur + 1, cur + 3));
    if (!run && !analyser) $('nowLabel').textContent = 'Press Start listening, then play this';
    else if (run && run.kind === 'follow') $('nowLabel').textContent = 'Play this next';
    const after = notes.slice(cur + 1, cur + 4).map(m => `<b>${m.string}${m.fret}</b>`).join(' · ');
    let keep = '';
    if (S.fingers) {
      // Planted fingers that matter right now: ones you'll come back to.
      keep = (n.holds || []).filter(a => a.to > n.fi).map(a => (a.si === n.si && a.fret === n.fret)
        ? `<span class="keep">Leave finger ${a.finger} down after this: you come back to it.</span>`
        : `<span class="keep">Keep finger ${a.finger} planted: ${stringLabel(a.si)}, fret ${a.fret}.</span>`).join('');
    }
    $('nextup').innerHTML = (after ? `Then ${after}` : 'Last note') + keep;
  }

  // The accordion's 10 treble buttons in a row, button 1 (nearest your chin)
  // on the left. Each button shows its push note over its pull note. The
  // button to play now is filled red (push) or blue (pull); the next two are
  // dashed rings in their bellows colour.
  function buttonsSvg(n, upcoming = []) {
    const box = A.BOXES[ACC_BOX];
    const X0 = 72, GAP = 56, CY = 66, R = 21;
    const nm = m => P.noteName(m).replace(/-?\d+$/, '');
    let s = `<rect x="8" y="8" width="624" height="140" rx="14" fill="#2a1712" stroke="rgba(229,184,92,.3)"/>`;
    s += `<text x="${X0 - 26}" y="${CY - 34}" font-size="11" font-weight="700" fill="#d8c6b2" opacity=".8">chin end</text>`;
    A.LAYOUT.forEach(([push, pull], i) => {
      const cx = X0 + 20 + GAP * i, b = i + 1;
      const isCur = n && n.button === b;
      const upIdx = upcoming.findIndex(u => u && u.button === b && !(isCur && u.dir === n.dir));
      s += `<circle cx="${cx}" cy="${CY}" r="${R}" fill="${isCur ? ACC_COL[n.dir] : '#f3e6cc'}" stroke="${isCur ? '#fff3d6' : '#8a6a52'}" stroke-width="${isCur ? 3 : 1.5}"/>`;
      if (upIdx >= 0 && !isCur) {
        const u = upcoming[upIdx];
        s += `<circle cx="${cx}" cy="${CY}" r="${R + 5}" fill="none" stroke="${ACC_COL[u.dir]}" stroke-width="3" stroke-dasharray="5 3" opacity="${upIdx === 0 ? 0.9 : 0.5}"/>`;
      }
      s += `<text x="${cx}" y="${CY + 6}" text-anchor="middle" font-size="17" font-weight="800" fill="${isCur ? '#fff' : '#2a1712'}">${b}</text>`;
      s += `<text x="${cx}" y="${CY + 42}" text-anchor="middle" font-size="12" font-weight="700" fill="${ACC_COL.push}">${nm(box.home + push)}</text>`;
      s += `<text x="${cx}" y="${CY + 55}" text-anchor="middle" font-size="12" font-weight="700" fill="${ACC_COL.pull}">${nm(box.home + pull)}</text>`;
    });
    s += `<text x="20" y="${CY + 42}" font-size="11" font-weight="800" fill="${ACC_COL.push}">push</text>`;
    s += `<text x="20" y="${CY + 55}" font-size="11" font-weight="800" fill="${ACC_COL.pull}">pull</text>`;
    if (n) s += `<text x="618" y="${CY - 34}" text-anchor="end" font-size="13" font-weight="800" fill="${ACC_COL[n.dir]}">${n.dir === 'pull' ? '← PULL' : '→ PUSH'}</text>`;
    return s;
  }

  function fretboard(n, upcoming = []) {
    const FRETS = 12;
    const startFret = n && n.fret > FRETS ? Math.min(n.fret - 9, 4) : 1;
    const endFret = startFret + FRETS - 1;
    const X0 = 46, FW = 48, Y0 = 18, SG = 22;
    const tun = currentTuning();
    let s = `<defs><linearGradient id="rw" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#452718"/><stop offset="100%" stop-color="#2a170e"/></linearGradient></defs>`;
    s += `<rect x="${X0}" y="${Y0 - 8}" width="${FW * FRETS}" height="${SG * 5 + 16}" rx="6" fill="url(#rw)" stroke="rgba(229,184,92,.28)" stroke-width="1"/>`;
    // Mother-of-pearl fret inlays (3, 5, 7, 9, 15 single dot; 12 double dot).
    for (let f = startFret; f <= endFret; f++) {
      const cx = X0 + FW * (f - startFret + 0.5);
      if ([3, 5, 7, 9, 15].includes(f)) {
        s += `<circle cx="${cx}" cy="${Y0 + SG * 2.5}" r="5.5" fill="#e6dbc7" opacity=".78"/>`;
      } else if (f === 12) {
        s += `<circle cx="${cx}" cy="${Y0 + SG * 1.5}" r="5" fill="#e6dbc7" opacity=".82"/>`;
        s += `<circle cx="${cx}" cy="${Y0 + SG * 3.5}" r="5" fill="#e6dbc7" opacity=".82"/>`;
      }
    }
    for (let i = 1; i <= FRETS; i++) {
      s += `<line x1="${X0 + FW * i}" x2="${X0 + FW * i}" y1="${Y0 - 8}" y2="${Y0 + SG * 5 + 8}" stroke="#cfd3d6" stroke-width="2.4" opacity=".85"/>`;
    }
    // Nut (ivory at fret 1, warm brass-gray if shifted past fret 1).
    s += `<rect x="${X0 - 6}" y="${Y0 - 8}" width="8" height="${SG * 5 + 16}" rx="2" fill="${startFret === 1 ? '#f2e8d4' : '#9c8a74'}"/>`;
    tun.labels.forEach((str, i) => {
      const y = Y0 + SG * i;
      s += `<line x1="${X0}" x2="${X0 + FW * FRETS}" y1="${y}" y2="${y}" stroke="#e9e4dc" stroke-width="${1 + i * 0.48}" opacity=".82"/>`;
      s += `<text x="${X0 - 16}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor">${str}</text>`;
    });
    for (let f = startFret; f <= endFret; f++) {
      if (f === startFret || [3, 5, 7, 9, 12, 15].includes(f)) {
        const cx = X0 + FW * (f - startFret + 0.5);
        s += `<text x="${cx}" y="${Y0 + SG * 5 + 26}" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" opacity=".68">${f}</text>`;
      }
    }
    // Draw faded look-ahead ghost rings for the next 2 upcoming notes (drawn behind current note).
    for (let ui = upcoming.length - 1; ui >= 0; ui--) {
      const u = upcoming[ui];
      if (!u || (n && u.si === n.si && u.fret === n.fret)) continue;
      if (u.fret > 0 && (u.fret < startFret || u.fret > endFret)) continue;
      const uy = Y0 + SG * u.si;
      const op = ui === 0 ? 0.62 : 0.36;
      if (u.fret === 0) {
        s += `<circle cx="${X0 - 31}" cy="${uy}" r="8" fill="none" stroke="#f2b45a" stroke-width="2.5" stroke-dasharray="3 2" opacity="${op}"/>`;
      } else {
        const ux = X0 + FW * (u.fret - startFret + 0.5);
        s += `<circle cx="${ux}" cy="${uy}" r="11" fill="rgba(242,180,90,.16)" stroke="#f2b45a" stroke-width="2" stroke-dasharray="3 2" opacity="${op}"/>`;
        s += `<text x="${ux}" y="${uy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#f7ede0" opacity="${op}">${u.fret}</text>`;
      }
    }
    // Fingers already planted: solid dark rings with the finger number.
    if (n && S.fingers) (n.holds || []).forEach(a => {
      if ((a.si === n.si && a.fret === n.fret) || a.fret < startFret || a.fret > endFret) return;
      const hx = X0 + FW * (a.fret - startFret + 0.5), hy = Y0 + SG * a.si;
      s += `<circle cx="${hx}" cy="${hy}" r="12" fill="#1a0f08" stroke="#eb7a1c" stroke-width="3"/><text x="${hx}" y="${hy + 5}" text-anchor="middle" font-size="13" font-weight="800" fill="#f7ede0">${a.finger}</text>`;
    });
    if (n) {
      const y = Y0 + SG * n.si;
      if (n.fret === 0) {
        s += `<circle cx="${X0 - 31}" cy="${y}" r="9.5" fill="none" stroke="#eb7a1c" stroke-width="4.2"/>`;
      } else {
        const slotIdx = Math.max(0, Math.min(FRETS - 1, n.fret - startFret));
        const x = X0 + FW * (slotIdx + 0.5);
        s += `<circle cx="${x}" cy="${y}" r="14" fill="#eb7a1c" stroke="#f7d88b" stroke-width="2"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#1a0f08">${S.fingers ? n.finger : n.fret}</text>`;
      }
    }
    return s;
  }

  // ---- 6-string Guitar Tuner panel (with clickable Karplus-Strong reference tones) ----
  function renderTunerGrid() {
    const tun = currentTuning();
    const capo = S.capo || 0;
    const order = [5, 4, 3, 2, 1, 0];
    $('tunerGrid').innerHTML = order.map(si => {
      const targetMidi = tun.open[si] + capo;
      return `<button type="button" class="tstr" id="tstr-${si}" data-midi="${targetMidi}" title="Click to hear ${P.noteName(targetMidi)} reference tone">` +
        `<b>${P.noteName(targetMidi)}</b><span>${6 - si}. ${tun.labels[si]}${capo ? ` (+${capo})` : ''}</span><span class="tone-cue">♪ hear</span></button>`;
    }).join('');
  }
  function updateTuner(pitch) {
    if (!pitch) return;
    const tun = currentTuning();
    const capo = S.capo || 0;
    let bestSi = -1, bestDiff = Infinity;
    for (let si = 0; si < 6; si++) {
      const target = tun.open[si] + capo;
      const diff = (P.freqToMidi(pitch.freq) - target) * 100; // cents from this string
      if (Math.abs(diff) < Math.abs(bestDiff)) { bestDiff = diff; bestSi = si; }
    }
    const inTune = Math.abs(pitch.cents) <= 6;
    $('needle').style.left = Math.max(2, Math.min(98, 50 + pitch.cents)) + '%';
    $('needle').classList.toggle('in', inTune);
    $('centsVal').textContent = inTune ? 'In tune' : `${pitch.cents > 0 ? '+' : ''}${pitch.cents} ¢`;
    $('centsVal').classList.toggle('in', inTune);

    for (let si = 0; si < 6; si++) {
      const el = $('tstr-' + si);
      if (!el) continue;
      const isNear = si === bestSi && Math.abs(bestDiff) < 120;
      const isTuned = isNear && Math.abs(bestDiff) <= 6;
      el.classList.toggle('near', isNear && !isTuned);
      el.classList.toggle('tuned', isTuned);
    }
    if (bestSi >= 0 && Math.abs(bestDiff) < 120) {
      const c = Math.round(bestDiff);
      const targetName = P.noteName(tun.open[bestSi] + capo);
      $('tunerStatus').textContent = Math.abs(c) <= 6
        ? `${targetName} — in tune!`
        : `${targetName} — ${Math.abs(c)} ¢ ${c < 0 ? 'flat (tighten)' : 'sharp (loosen)'}`;
      $('tunerFreq').textContent = `${pitch.freq.toFixed(1)} Hz`;
    }
  }

  // ---- Microphone and audio ----
  let ctx = null, analyser = null, micStream = null, micSource = null, buf = null, timer = null, wakeLock = null;
  const listener = new P.NoteListener();

  function audioCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  async function startMic() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const c = audioCtx();
      micStream = stream;
      analyser = c.createAnalyser();
      analyser.fftSize = 16384;                       // ~1/3 second of sound each look
      micSource = c.createMediaStreamSource(stream);
      micSource.connect(analyser);
      buf = new Float32Array(analyser.fftSize);
      listener.reset();
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 16);
      $('mic').textContent = 'Stop listening';
      $('mic').classList.add('active');
      warn('');
      try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
      if (!run && !cal) startRun(S.mode, cur);
      return true;
    } catch (e) {
      warn(e.message === 'nomic' || !window.isSecureContext
        ? 'This browser won\'t give the page the microphone here. Open it from a web address that starts with https://, or open the file directly in Chrome or Edge on your computer.'
        : 'The microphone was blocked. Allow it for this page (the icon at the left of the address bar), then press Start listening again.');
      return false;
    }
  }
  function stopMic() {
    stopCal();
    stopRun();
    if (timer) { clearInterval(timer); timer = null; }
    if (micSource) { try { micSource.disconnect(); } catch (e) {} micSource = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    analyser = null;
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
    $('mic').textContent = 'Start listening';
    $('mic').classList.remove('active');
    $('level').style.width = '0%';
    $('tunerStatus').textContent = 'Press Start listening and pluck a string.';
    $('tunerFreq').textContent = '';
    refreshNotes();
  }
  function warn(t) { $('warn').textContent = t; $('warn').classList.toggle('show', !!t); }

  // Runs every 16 ms: feed the latest sound to the listener, update meters & tuner.
  function tick() {
    if (analyser) {
      analyser.getFloatTimeDomainData(buf);
      const r = listener.process(buf, ctx.sampleRate, ctx.currentTime);
      $('level').style.width = Math.min(100, r.level * 600) + '%';
      if (r.pitch) {
        updateTuner(r.pitch);
        if (!lastHeardAt || ctx.currentTime - lastHeardAt > 0.25) $('heardNote').textContent = r.pitch.name;
      }
      for (const ev of r.events) {
        if (cal) onCalNote(ev);
        else onNote(ev);
      }
    }
    if (cal && ctx.currentTime > cal.endAt) finishCal();
    if (run && run.kind !== 'follow') timeline();
  }
  let lastHeardAt = 0;

  // ---- Auto Mic-Delay Calibration Wizard ----
  async function startCal() {
    if (cal) { stopCal(); return; }
    stopRun();
    if (!analyser) {
      const ok = await startMic();
      if (!ok) return;
      stopRun();
    }
    const c = audioCtx();
    const step = 0.75; // 80 bpm
    const t0 = c.currentTime + 0.35;
    const clicks = [];
    const bus = c.createGain();
    bus.connect(c.destination);
    for (let i = 0; i < 6; i++) {
      const t = t0 + i * step;
      clicks.push(t);
      clickTo(bus, t, i < 2);
    }
    cal = { clicks, step, bus, samples: [], endAt: t0 + 6 * step + 0.3 };
    $('calBtn').textContent = 'Cancel calibration';
    $('calBox').classList.add('show');
    $('calMsg').textContent = 'Listen to clicks 1–2, then pluck any open string right on clicks 3, 4, 5, and 6…';
  }
  function onCalNote(ev) {
    if (!cal) return;
    // Match against clicks 3..6 (indices 2..5).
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
    const c = cal;
    stopCal();
    if (c.samples.length < 2) {
      $('calBox').classList.add('show');
      $('calMsg').textContent = 'Heard fewer than 2 plucks. Move closer to the mic and try Calibrate delay again.';
      return;
    }
    const sorted = c.samples.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const ms = Math.max(0, Math.min(300, Math.round((med * 1000) / 10) * 10));
    S.lat = ms;
    lat.value = ms;
    $('latV').textContent = ms;
    save();
    $('calBox').classList.add('show');
    $('calMsg').textContent = `Measured ${Math.round(med * 1000)} ms across ${c.samples.length} plucks — set Mic delay correction to ${ms} ms.`;
  }
  function stopCal() {
    if (cal && cal.bus) { try { cal.bus.disconnect(); } catch (e) {} }
    cal = null;
    $('calBtn').textContent = 'Calibrate delay';
  }

  // ---- The follower ----
  const matches = (ev, n) => P.matches(ev, n.soundingMidi, octOK());

  const log = [];          // recent notes heard, for testing
  function onNote(ev) {
    lastHeardAt = ctx.currentTime;
    log.push({
      heard: ev.name,
      t: +ev.time.toFixed(3),
      want: notes[cur] ? P.noteName(notes[cur].soundingMidi) : '',
      ratio: notes[cur] && ev.grew[ev.midi] ? +(ev.grew[notes[cur].soundingMidi] / ev.grew[ev.midi]).toFixed(2) : 0
    });
    if (log.length > 400) log.shift();
    $('heardNote').textContent = ev.name;
    if (!run || run.kind === 'listen' || ctx.currentTime < (run.quietUntil || 0)) return;

    if (run.kind === 'follow') {
      const n = notes[cur];
      if (!n) return;
      if (matches(ev, n)) {
        n.state = 'hit';
        $('n' + n.k).className = 'nt hit' + (n.dir ? ' ' + n.dir : '');
        say('ok', 'Yes');
        if (!run.startedAt) run.startedAt = ctx.currentTime;
        if (cur + 1 >= notes.length) { setCur(notes.length); finish(); }
        else setCur(cur + 1);
      } else if (notes[cur + 1] && matches(ev, notes[cur + 1])) {
        // You played the note AFTER this one: mark this one missed and carry on.
        n.state = 'miss';
        $('n' + n.k).className = 'nt miss' + (n.dir ? ' ' + n.dir : '');
        notes[cur + 1].state = 'hit';
        $('n' + notes[cur + 1].k).className = 'nt hit' + (notes[cur + 1].dir ? ' ' + notes[cur + 1].dir : '');
        say('ok', 'Skipped one; carrying on');
        if (cur + 2 >= notes.length) { setCur(notes.length); finish(); }
        else setCur(cur + 2);
      } else {
        wrongCount++;
        const el = $('n' + n.k);
        el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong');
        say('bad', `That was ${ev.name}. Looking for ${P.noteName(n.soundingMidi)}.`);
      }
      return;
    }

    if (run.kind === 'tempo') {
      // When was it played, relative to the beat grid? Subtract the mic delay.
      const t = ev.time - S.lat / 1000;
      const sd = slotDur(), early = Math.min(0.15, sd * 0.5), late = Math.min(0.2, sd * 0.6);
      for (let k = run.judged; k < notes.length; k++) {
        const n = notes[k], due = run.start + (n.at - run.startSlot) * sd;
        if (due - early > t) break;                  // later notes: too early for them
        if (n.state || t > due + late) continue;     // already done, or its window passed
        if (matches(ev, n)) {
          n.state = 'hit'; n.off = t - due;
          $('n' + n.k).className = 'nt hit' + (n.dir ? ' ' + n.dir : '');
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
    if (run.paused) return;          // the clock is frozen; leave the "Paused" label up
    const now = ctx.currentTime, sd = slotDur();
    if (now < run.start) {
      const beat = Math.max(1, Math.floor((now - run.t0) / (sd * tune.slotsPerBeat)) + 1);
      $('nowLabel').textContent = `Count-in: ${Math.min(beat, tune.beatsPerBar)} of ${tune.beatsPerBar}`;
      return;
    }
    $('nowLabel').textContent = run.kind === 'listen' ? 'Listening to the tune' : 'Play this now';
    const late = Math.min(0.2, sd * 0.6);
    if (run.kind === 'tempo') {
      while (run.judged < notes.length && now - S.lat / 1000 > run.start + (notes[run.judged].at - run.startSlot) * sd + late) {
        const n = notes[run.judged];
        if (!n.state) { n.state = 'miss'; $('n' + n.k).className = 'nt miss' + (n.dir ? ' ' + n.dir : ''); }
        run.judged++;
      }
    }
    let k = Math.max(cur, run.from);
    while (k + 1 < notes.length && run.start + (notes[k + 1].at - run.startSlot) * sd <= now) k++;
    if (k !== cur) setCur(k);
    if (now > run.start + (totalSlots - run.startSlot) * sd + late + 0.05) finish();
  }

  // ---- Starting, stopping and scoring a run ----
  function resetNotes(from = 0) {
    notes.forEach(n => { if (n.k >= from) { n.state = ''; delete n.off; } else { n.state = ''; delete n.off; } });
  }
  function startRun(kind, from = 0) {
    stopCal();
    stopRun();
    hideResult();
    if (!notes.length) return;
    from = Math.max(0, Math.min(notes.length - 1, from));
    follow.auto = Date.now(); setFollow(true);
    resetNotes(from);
    wrongCount = 0;
    // In tempo/listen, snap `from` to the start of the tapped note's bar for a musical count-in.
    const startBarIdx = kind === 'follow' ? 0 : notes[from].barIdx;
    const startNoteIdx = kind === 'follow' ? from : (bars[startBarIdx].instNotes[0] ? bars[startBarIdx].instNotes[0].k : from);
    const startSlot = kind === 'follow' ? 0 : bars[startBarIdx].startSlot;

    run = { kind, from: startNoteIdx, judged: startNoteIdx, startSlot, stray: 0 };
    if (kind === 'follow') {
      $('nowLabel').textContent = 'Play this next';
      refreshNotes(); setCur(from);
      return;
    }
    const c = audioCtx(), sd = slotDur(), beat = sd * tune.slotsPerBeat;
    if (kind === 'listen' && B && B.warm) B.warm(c, notes.map(n => n.soundingMidi));
    run.t0 = c.currentTime + 0.2;
    run.start = run.t0 + beat * tune.beatsPerBar;     // one bar of count-in
    run.bus = c.createGain(); run.bus.connect(c.destination);

    if (kind === 'tempo') {
      if (S.accomp === 'band' && B) {
        run.band = B.create(c, run.bus, { drum: 0.75, chords: 0.5, melody: 0, crowd: 0, click: 0 });
        run.band.schedule({
          begin: run.start,
          sd,
          slotsPerBeat: tune.slotsPerBeat,
          beatsPerBar: tune.beatsPerBar,
          bars,
          swing: useSwing(),
          transpose: isAcc() ? 0 : (S.capo || 0),
          startSlot
        });
      } else if (S.accomp === 'click') {
        const beats = tune.beatsPerBar + Math.ceil((totalSlots - startSlot) / tune.slotsPerBeat);
        for (let i = 0; i < beats; i++) clickTo(run.bus, run.t0 + i * beat, i % tune.beatsPerBar === 0);
      }
    }
    if (kind === 'listen') {
      for (let i = 0; i < tune.beatsPerBar; i++) clickTo(run.bus, run.t0 + i * beat, i === 0);
      run.band = B ? B.create(c, run.bus, { drum: 0, chords: 0, melody: 0, crowd: 0, click: 0 }) : null;
      for (let k = startNoteIdx; k < notes.length; k++) {
        const n = notes[k];
        const nextAt = k + 1 < notes.length ? notes[k + 1].at : totalSlots;
        const dur = Math.max(0.22, (nextAt - n.at) * sd);
        const t = run.start + (n.at - startSlot) * sd;
        if (isAcc()) reed(n.soundingMidi, t, dur);
        else if (run.band && run.band.guitar) run.band.guitar(n.soundingMidi, t, dur, 0.72, n.si);
        else pluck(n.soundingMidi, t, dur);
      }
    }
    run.quietUntil = kind === 'listen' ? Infinity : 0;
    cur = -1; refreshNotes(); setCur(startNoteIdx);
    if (!timer) timer = setInterval(tick, 16);   // "Hear it" works without the mic
    showPause();
  }
  function stopRun() {
    if (run && run.paused && ctx) ctx.resume();
    $('followBtn').classList.remove('show');
    if (run && run.band) { try { run.band.stop(); } catch (e) {} }
    if (run && run.bus) { try { run.bus.disconnect(); } catch (e) {} }
    run = null;
    if (!analyser && timer) { clearInterval(timer); timer = null; }
  }
  function clickTo(bus, time, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 3600 : 3100;   // pitched far above guitar notes so the mic can't mistake it for one
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    o.connect(g); g.connect(bus); o.start(time); o.stop(time + 0.05);
  }
  // A simple accordion voice for "Hear it": two slightly out-of-tune reeds
  // (sawtooth waves a few cents apart, which gives the wobbly "wet" sound),
  // softened by a low-pass filter, with a quick swell in and out.
  function reed(midi, time, len) {
    const f = P.midiToFreq(midi), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, f * 6);
    const end = time + Math.max(0.12, len - 0.02);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.11, time + 0.025);
    g.gain.setValueAtTime(0.11, end - 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.03);
    [-6, 6].forEach(c => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c;
      o.connect(lp); o.start(time); o.stop(end + 0.05);
    });
    lp.connect(g); g.connect(run.bus);
  }

  // Realistic Karplus-Strong plucked acoustic guitar (delegated to band.js).
  function pluck(midi, time, len) {
    if (B && B.pluck) { B.pluck(ctx, run.bus, midi, time, len, 0.52); return; }
    const f = P.midiToFreq(midi), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.35, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.25, len) + 0.4);
    const o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = f;
    o.connect(g); g.connect(run.bus); o.start(time); o.stop(time + Math.max(0.25, len) + 0.5);
  }

  function finish() {
    if (!run) return;
    const kind = run.kind, r = run;
    run = null;
    if (r.band) setTimeout(() => { try { r.band.stop(); } catch (e) {} }, 600);
    if (r.bus) setTimeout(() => { try { r.bus.disconnect(); } catch (e) {} }, 900);
    if (!analyser && timer) { clearInterval(timer); timer = null; }
    refreshNotes();
    let html = '';
    let suggestedLat = null;
    if (kind === 'follow') {
      const secs = r.startedAt ? Math.round(ctx.currentTime - r.startedAt) : 0;
      const skipped = notes.filter(n => n.state === 'miss').length;
      html = `<h2>Played all ${bars.length} bars</h2><p>${wrongCount ? `${wrongCount} wrong note${wrongCount > 1 ? 's' : ''} along the way` : 'No wrong notes'}` +
        `${skipped ? `, ${skipped} skipped (in red)` : ''}, in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}.</p>` +
        `<p class="small">When it feels easy, switch to "Play in time" at a slow tempo.</p>`;
    } else if (kind === 'tempo') {
      const active = notes.slice(r.from);
      const hits = active.filter(n => n.state === 'hit'), total = active.length;
      const pct = total ? Math.round(hits.length / total * 100) : 0;
      const avg = hits.length ? hits.reduce((a, n) => a + n.off, 0) / hits.length : 0;
      const key = `${tune.id}|${S.part}|${barRange ? barRange.join('-') : 'all'}|${bpm()}`;
      const clean = hits.length === total && total > 0;
      S.streak[key] = clean ? (S.streak[key] || 0) + 1 : 0; save();
      const st = S.streak[key];
      if (hits.length >= Math.max(6, total * 0.6) && Math.abs(avg * 1000) >= 30) {
        suggestedLat = Math.max(0, Math.min(300, Math.round((S.lat + avg * 1000) / 10) * 10));
        if (suggestedLat === S.lat) suggestedLat = null;
      }
      html = `<h2>${hits.length} of ${total} notes in time (${pct}%) at ${bpm()} bpm</h2>` +
        `<p>On average you were ${Math.abs(Math.round(avg * 1000))} ms ${avg < 0 ? 'early' : 'late'}.${r.stray ? ` ${r.stray} extra or wrong notes.` : ''}</p>` +
        `<p>Clean runs in a row at this tempo: <b>${st}</b>. ${st >= 3 ? 'That\'s three: time to go up 5 bpm.' : 'Three clean runs in a row, then raise it 5 bpm.'}</p>` +
        `<div class="btns">` +
        (st >= 3 ? `<button type="button" class="go" id="up5">Try ${bpm() + 5} bpm</button>` : '') +
        (suggestedLat !== null ? `<button type="button" id="applyLat">Adjust mic delay to ${suggestedLat} ms</button>` : '') +
        `</div>`;
    } else {
      html = '<p>That\'s how it goes. Now press Start listening and try it.</p>';
    }
    $('result').innerHTML = html;
    $('result').classList.add('show');
    const up = $('up5');
    if (up) up.onclick = () => { setBpm(bpm() + 5); startRun('tempo'); };
    const ap = $('applyLat');
    if (ap && suggestedLat !== null) {
      ap.onclick = () => {
        S.lat = suggestedLat; lat.value = suggestedLat; $('latV').textContent = suggestedLat; save();
        ap.textContent = `Mic delay set to ${suggestedLat} ms`; ap.disabled = true;
      };
    }
    if (S.loop && kind !== 'listen' && analyser) setTimeout(() => { if (!run) startRun(kind); }, 1500);
    else if (kind === 'listen' && analyser) setTimeout(() => { if (!run) startRun(S.mode); }, 800);
  }
  function hideResult() { $('result').classList.remove('show'); }

  // ---- Controls ----
  function setBpm(v) {
    S.bpm[tune.id] = Math.max(10, Math.min(240, Math.round(v) || tune.bpm));
    $('bpm').value = S.bpm[tune.id]; showSpeed(); save();
  }
  // ---- Speed, pause and rewind ----
  // Speed is shown as a % of the tune's normal tempo (tune.bpm); the bpm box
  // and the slider always agree. Changing speed mid-run restarts from the
  // current bar so you don't lose your place.
  function showSpeed() {
    const pct = Math.round(bpm() / tune.bpm * 100);
    $('speed').value = Math.max(10, Math.min(150, pct));
    $('speedV').textContent = pct + '%';
  }
  // The first note of active bar `bi` (bars without notes are skipped).
  function barStartNote(bi) {
    bi = Math.max(0, Math.min(bars.length - 1, bi));
    for (let i = bi; i < bars.length; i++) if (bars[i].instNotes.length) return bars[i].instNotes[0].k;
    return 0;
  }
  function curBar() { const n = notes[Math.max(0, cur)]; return n ? n.barIdx : 0; }
  // Jump back (-1) or forward (+1) a bar and carry on from there. In "Hear it"
  // and "Play in time" you get one bar of count-in before it starts again.
  function jumpBar(d) {
    const kind = run ? run.kind : (analyser ? S.mode : 'listen');
    startRun(kind, barStartNote(curBar() + d));
  }
  // Pause works by freezing the audio clock (AudioContext.suspend()). Every
  // note, drum hit and the moving tab are timed from that clock, so they all
  // stop together and carry on exactly where they were when it resumes.
  async function togglePause() {
    if (!run) { startRun(analyser ? S.mode : 'listen', barStartNote(curBar())); return; }
    if (run.kind === 'follow') return;          // "Follow me" already waits for you
    if (!run.paused) { run.paused = true; await ctx.suspend(); }
    else { run.paused = false; await ctx.resume(); }
    showPause();
  }
  function showPause() {
    const p = run && run.paused;
    $('pauseBtn').textContent = p ? '▶ Resume' : '⏸ Pause';
    $('pauseBtn').setAttribute('aria-pressed', !!p);
    if (p) $('nowLabel').textContent = 'Paused (Space to carry on)';
  }

  function setMode(m) {
    S.mode = m; save();
    $('mFollow').setAttribute('aria-pressed', m === 'follow');
    $('mTempo').setAttribute('aria-pressed', m === 'tempo');
    if (analyser) startRun(m); else { stopRun(); build(); }
  }
  function fillTunes() {
    resolveTuneIndex();
    $('tune').innerHTML = T.TUNES.map((t, i) => `<option value="${i}">${t.name}${t.custom ? ' (custom)' : ''}</option>`).join('');
    $('tune').value = S.tune;
    renderCustomList();
  }
  function fillParts() {
    const t = T.TUNES[S.tune] || T.TUNES[0];
    if (!t.practice[S.part]) S.part = 0;
    $('part').innerHTML = t.practice.map((p, i) => `<option value="${i}">${p.label}</option>`).join('');
    $('part').value = S.part;
  }
  function renderCustomList() {
    const custom = T.TUNES.filter(t => t.custom);
    $('customList').innerHTML = custom.map(t =>
      `<span class="custom-pill">${t.name} <button type="button" class="mini" data-del-custom="${t.id}">Remove</button></span>`
    ).join('');
  }

  // Apply URL deep-link parameters (?tune=apron&part=2&bars=5-8) if present.
  function applyUrlParams() {
    try {
      const q = new URLSearchParams(window.location.search);
      const tid = q.get('tune') || T.linkedTuneId;
      if (tid) {
        const idx = T.TUNES.findIndex(t => t.id === tid);
        if (idx >= 0) { S.tune = idx; S.tuneId = tid; S.part = 0; }
      }
      const part = q.get('part');
      if (part !== null && !Number.isNaN(+part)) S.part = +part;
      const br = q.get('bars');
      if (br) {
        const m = /^(\d+)(?:-(\d+))?$/.exec(br.trim());
        if (m) {
          const a = +m[1], b = m[2] ? +m[2] : a;
          barRange = [Math.min(a, b), Math.max(a, b)];
        }
      }
      const bm = q.get('bpm');
      if (bm && +bm >= 30 && +bm <= 240 && S.tuneId) S.bpm[S.tuneId] = Math.round(+bm);
    } catch (e) {}
  }

  $('tune').onchange = e => {
    S.tune = +e.target.value; S.tuneId = T.TUNES[S.tune].id; S.part = 0;
    barRange = null; pendingRangeA = null;
    save(); fillParts(); stopRun(); build();
    if (analyser) startRun(S.mode);
  };
  $('part').onchange = e => {
    S.part = +e.target.value; barRange = null; pendingRangeA = null;
    save(); stopRun(); build();
    if (analyser) startRun(S.mode);
  };
  $('mic').onclick = () => { if (analyser) stopMic(); else startMic(); };
  $('mFollow').onclick = () => setMode('follow');
  $('mTempo').onclick = () => setMode('tempo');
  $('slower').onclick = () => setBpm(bpm() - 5);
  $('faster').onclick = () => setBpm(bpm() + 5);
  $('bpm').onchange = e => setBpm(+e.target.value);
  $('accomp').value = S.accomp;
  $('accomp').onchange = e => { S.accomp = e.target.value; save(); if (run && run.kind === 'tempo') startRun('tempo'); };
  $('listen').onclick = () => startRun('listen', cur);
  $('restart').onclick = () => { if (analyser) startRun(S.mode); else { stopRun(); build(); } };
  $('loop').checked = S.loop; $('loop').onchange = e => { S.loop = e.target.checked; save(); };
  $('clearRange').onclick = () => {
    barRange = null; pendingRangeA = null;
    stopRun(); build();
    if (analyser) startRun(S.mode);
  };

  // Click a note to start from there (any mode), or click bar numbers to set A-B loop range.
  $('tab').addEventListener('click', e => {
    const numBtn = e.target.closest('.num');
    if (numBtn) {
      const bn = +numBtn.dataset.bar;
      if (pendingRangeA === null) {
        pendingRangeA = bn;
        barRange = null;
        stopRun(); build();
        if (analyser) startRun(S.mode);
      } else {
        barRange = [Math.min(pendingRangeA, bn), Math.max(pendingRangeA, bn)];
        pendingRangeA = null;
        stopRun(); build();
        if (analyser) startRun(S.mode);
      }
      return;
    }
    const b = e.target.closest('.nt');
    if (!b || b.disabled) return;
    const k = +b.dataset.k;
    if (run && run.kind === 'listen') startRun('listen', k);
    else if (analyser) startRun(S.mode, k);
    else { setCur(k); }
  });

  // Clickable setup summary chips open Settings directly; clickable tuner cards pluck reference pitches.
  $('setupChips').addEventListener('click', () => {
    $('settingsDetails').open = true;
    $('settingsDetails').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('tunerGrid').addEventListener('click', e => {
    const card = e.target.closest('.tstr');
    if (!card) return;
    const midi = +card.dataset.midi;
    const c = audioCtx();
    if (B && B.pluck) B.pluck(c, c.destination, midi, c.currentTime + 0.01, 1.3, 0.7);
    $('tunerStatus').textContent = `Reference tone: ${P.noteName(midi)} (${P.midiToFreq(midi).toFixed(1)} Hz)`;
  });

  // Light / Dark theme toggle
  const THEME_KEY = 'trad-theme-v1';
  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
    else document.documentElement.removeAttribute('data-theme');
    const dark = theme === 'dark' || (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    $('themeBtn').textContent = dark ? '☀ Light' : '☾ Dark';
  }
  let curTheme = null;
  try { curTheme = localStorage.getItem(THEME_KEY); } catch (e) {}
  applyTheme(curTheme);
  $('themeBtn').onclick = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    curTheme = isDark ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, curTheme); } catch (e) {}
    applyTheme(curTheme);
  };

  $('sens').value = S.sens; listener.onsetRatio = S.sens;
  const sens = $('sens'), lat = $('lat'), capo = $('capo');
  sens.oninput = () => { S.sens = +sens.value; listener.onsetRatio = S.sens; save(); };
  lat.value = S.lat; $('latV').textContent = S.lat;
  lat.oninput = () => { S.lat = +lat.value; $('latV').textContent = S.lat; save(); renderSetupChips(); };
  $('calBtn').onclick = startCal;
  $('tuning').value = S.tuning;
  $('tuning').onchange = e => { S.tuning = e.target.value; save(); stopRun(); build(); if (analyser) startRun(S.mode); };
  $('instSel').value = isAcc() ? 'accordion' : 'guitar';
  $('instSel').onchange = e => { S.instrument = e.target.value; save(); stopRun(); build(); if (analyser) startRun(S.mode); };
  capo.value = S.capo || 0; $('capoV').textContent = S.capo || 0;
  capo.oninput = () => { S.capo = +capo.value; $('capoV').textContent = S.capo; save(); stopRun(); build(); if (analyser) startRun(S.mode); };
  $('oct').checked = S.oct; $('oct').onchange = e => { S.oct = e.target.checked; save(); };
  const speedEl = $('speed');
  speedEl.oninput = () => { $('speedV').textContent = speedEl.value + '%'; };
  speedEl.onchange = () => {
    setBpm(tune.bpm * speedEl.value / 100);
    if (run && run.kind !== 'follow') startRun(run.kind, barStartNote(curBar()));
  };
  $('pauseBtn').onclick = togglePause;
  // Mic check (miccheck.js): its own pop-up and mic connection. If it changes
  // Pick sensitivity, copy that to this page's listener and Settings slider.
  $('micCheck').onclick = () => window.TradMicCheck.show({
    onSens: v => { S.sens = v; listener.onsetRatio = v; const el = $('sens'); if (el) el.value = v; save(); }
  });
  $('backBar').onclick = () => jumpBar(-1);
  $('fwdBar').onclick = () => jumpBar(1);
  // Keyboard: Space = pause / carry on, Left / Right arrow = back / forward a bar.
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (e.key === ' ') { e.preventDefault(); togglePause(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); jumpBar(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); jumpBar(1); }
  });
  $('followBtn').onclick = () => {
    setFollow(true);
    follow.auto = Date.now();
    const el = $('n' + cur); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  $('fingers').checked = S.fingers;
  $('fingers').onchange = e => { S.fingers = e.target.checked; save(); renderTab(); showNow(); };
  $('bassLane').checked = S.bassLane !== false;
  $('bassLane').onchange = e => { S.bassLane = e.target.checked; save(); renderTab(); };
  $('picks').checked = S.picks; $('picks').onchange = e => { S.picks = e.target.checked; save(); $('tab').classList.toggle('hide-picks', !S.picks); showNow(); };
  $('swing').checked = S.swing; $('swing').onchange = e => { S.swing = e.target.checked; save(); stopRun(); build(); if (analyser) startRun(S.mode); };

  // Export / Import backup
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

  // Custom ABC import
  $('abcAdd').onclick = () => {
    const text = $('abcInput').value.trim();
    if (!text) { $('abcMsg').textContent = 'Paste some ABC notation first.'; return; }
    try {
      const added = T.addCustomABC(text, { name: $('abcTitle').value.trim() || undefined });
      S.tuneId = added.id;
      S.tune = T.TUNES.findIndex(t => t.id === added.id);
      S.part = 0; barRange = null; pendingRangeA = null;
      save(); fillTunes(); fillParts(); stopRun(); build();
      $('abcInput').value = ''; $('abcTitle').value = '';
      $('abcMsg').textContent = `Added "${added.name}" (${added.bars.length} bars).`;
      if (analyser) startRun(S.mode);
    } catch (err) {
      $('abcMsg').textContent = err.message || 'Could not read that ABC notation.';
    }
  };
  $('customList').addEventListener('click', e => {
    const btn = e.target.closest('[data-del-custom]');
    if (!btn) return;
    const id = btn.dataset.delCustom;
    T.removeCustomABC(id);
    if (S.tuneId === id) { S.tuneId = T.TUNES[0].id; S.tune = 0; S.part = 0; barRange = null; }
    save(); fillTunes(); fillParts(); stopRun(); build();
  });

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && analyser) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
  });

  applyUrlParams();
  $('mFollow').setAttribute('aria-pressed', S.mode === 'follow');
  $('mTempo').setAttribute('aria-pressed', S.mode === 'tempo');
  fillTunes();
  fillParts();
  build();

  // Hook for automated tests only.
  window.__follower = { get cur() { return cur; }, get notes() { return notes; }, get run() { return run; }, log };
}
