// accordion.js: turns a tune into buttons on a one-row, 10-button accordion.
//
// How a one-row box works: every button plays one note when you PUSH the
// bellows in and a different note when you PULL them out. All ten buttons
// together give the major scale of ONE key (a C box plays only the white
// notes of a piano), so every tune has to be moved ("transposed") into the
// box's key before it can be played.
//
// This file does three jobs:
//   1. LAYOUT: the standard 10-button layout, as distances in semitones from
//      button 3 push (the box's home note).
//   2. fitTune(): picks the transposition and octave that put the tune on the
//      box, then gives every note a button number and a bellows direction.
//   3. transposeChord(): moves chord names (D, Em, A7...) by the same amount,
//      so the backing band and the chord labels match.
//
// It works in the browser (as window.TradAccordion) and in Node (for tests).
(function (root) {
  'use strict';

  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // Button 1 is nearest your chin. [push, pull], in semitones from button 3
  // push. On a C box: 1 = E/G, 2 = G/B, 3 = C/D, 4 = E/F, 5 = G/A, 6 = C/B,
  // 7 = E/D, 8 = G/F, 9 = C/A, 10 = E/B.
  const LAYOUT = [[-8, -5], [-5, -1], [0, 2], [4, 5], [7, 9], [12, 11], [16, 14], [19, 17], [24, 21], [28, 23]];

  // The boxes this app knows. `home` is the MIDI number of button 3 push
  // (MIDI 60 = middle C). Real boxes vary by an octave between makers, which
  // is why the game accepts the right note in any octave on the accordion.
  const BOXES = {
    C: { name: 'C', tonic: 0, home: 60 },
    D: { name: 'D', tonic: 2, home: 62 },
    G: { name: 'G', tonic: 7, home: 55 },
    A: { name: 'A', tonic: 9, home: 57 }
  };

  // Every note the box can play: { midi, button (1-10), dir ('push'|'pull') }.
  function buttonsFor(box) {
    const out = [];
    LAYOUT.forEach(([push, pull], i) => {
      out.push({ midi: box.home + push, button: i + 1, dir: 'push' });
      out.push({ midi: box.home + pull, button: i + 1, dir: 'pull' });
    });
    return out;
  }

  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const pcOf = m => ((m % 12) + 12) % 12;

  // "key of A", "key of E dorian", "K:Ador" -> the tonic of the MAJOR scale
  // that has the same notes (E dorian uses D major's notes), or null.
  function declaredMajorTonic(tune) {
    const text = `${tune.meta || ''}`;
    const m = /key of ([A-G])([#b♯♭]?)\s*(m(?:inor)?\b|min\b|dor(?:ian)?|mix(?:olydian)?|aeo(?:lian)?)?/i.exec(text);
    if (!m) return null;
    let t = LETTER[m[1].toUpperCase()] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0);
    const mode = (m[3] || '').toLowerCase();
    if (mode.startsWith('m') && !mode.startsWith('mix')) t += 3;     // minor: relative major is 3 up
    else if (mode.startsWith('aeo')) t += 3;
    else if (mode.startsWith('dor')) t -= 2;                         // dorian: major is a tone down
    else if (mode.startsWith('mix')) t += 5;                         // mixolydian: major is a 4th up
    return pcOf(t);
  }

  // Shift (in semitones, -6..+5) that moves the tune onto the box's scale.
  // Every shift that keeps all notes inside the scale is valid; we prefer the
  // tune's own written key, then the smallest move. If nothing fits (the tune
  // has sharps or flats a one-row box doesn't have), we take the shift with
  // the fewest unplayable notes, and those notes are marked `missing`.
  function chooseShift(midis, box, tune) {
    const scale = new Set(MAJOR.map(x => (x + box.tonic) % 12));
    const declared = tune ? declaredMajorTonic(tune) : null;
    let best = null;
    for (let s = -6; s <= 5; s++) {
      const bad = midis.filter(m => !scale.has(pcOf(m + s))).length;
      const prefer = declared !== null && pcOf(declared + s) === box.tonic ? 0 : 1;
      const cand = { s, bad, prefer, size: Math.abs(s) };
      if (!best || cand.bad < best.bad || (cand.bad === best.bad && (cand.prefer < best.prefer ||
          (cand.prefer === best.prefer && cand.size < best.size)))) best = cand;
    }
    return best;
  }

  // Main entry. notes: [{ midi }] in playing order (any octave, e.g. guitar
  // pitches). Returns { shift, octave, missing, notes: [{ midi, button, dir,
  // moved }] } where `moved` means that note was put an octave away from the
  // rest because the box doesn't have it in the right octave (a one-row box
  // has no low A, low D or low C below button 3).
  function fitTune(notes, boxName = 'C', tune = null) {
    const box = BOXES[boxName] || BOXES.C;
    const keys = buttonsFor(box);
    const byMidi = new Map();
    keys.forEach(k => { if (!byMidi.has(k.midi)) byMidi.set(k.midi, []); byMidi.get(k.midi).push(k); });
    const midis = notes.map(n => n.midi);
    const { s, bad } = chooseShift(midis, box, tune);

    // Try whole-octave moves and keep the one that puts the most notes on a
    // real button; on a tie, keep the tune nearest the middle (buttons 4-6).
    const centre = box.home + 7;
    let octave = 0, bestScore = -1, bestDist = 1e9;
    for (let o = -3; o <= 3; o++) {
      const shifted = midis.map(m => m + s + 12 * o);
      const hits = shifted.filter(m => byMidi.has(m)).length;
      const mean = shifted.reduce((a, b) => a + b, 0) / (shifted.length || 1);
      const dist = Math.abs(mean - centre);
      if (hits > bestScore || (hits === bestScore && dist < bestDist)) { octave = o; bestScore = hits; bestDist = dist; }
    }

    let prevDir = 'push';
    const out = midis.map(m0 => {
      const want = m0 + s + 12 * octave;
      let midi = want, moved = false;
      if (!byMidi.has(midi)) {
        // Not on the box at this octave: try one octave up, then down.
        if (byMidi.has(want + 12)) { midi = want + 12; moved = true; }
        else if (byMidi.has(want - 12)) { midi = want - 12; moved = true; }
        else if (byMidi.has(want + 24)) { midi = want + 24; moved = true; }
        else if (byMidi.has(want - 24)) { midi = want - 24; moved = true; }
        else return { midi: want, button: null, dir: null, moved: false, missing: true };
      }
      const opts = byMidi.get(midi);
      // Some notes are on two buttons (on a C box, G is 1 pull and 2 push).
      // Keep the bellows going the same way when we can: fewer turnarounds.
      const pick = opts.find(o => o.dir === prevDir) || opts[0];
      prevDir = pick.dir;
      return { midi, button: pick.button, dir: pick.dir, moved, missing: false };
    });
    return { shift: s, octave, missing: bad, box, notes: out };
  }

  // ---- Left hand: the bass buttons ----
  // Your box's four left-hand buttons, checked with a tuner. Buttons count
  // from the top (1) down. `kind` is 'chord' (several notes at once) or 'bass'
  // (one low note). `push` / `pull` are the chord or note name each way.
  // Edit here if a different box is laid out differently.
  const BASS = {
    C: [
      { button: 1, kind: 'chord', push: 'C', pull: 'G' },
      { button: 2, kind: 'bass',  push: 'C', pull: 'G' },
      { button: 3, kind: 'chord', push: 'F', pull: 'F' },
      { button: 4, kind: 'bass',  push: 'F', pull: 'F' }
    ]
  };

  // Plan the left hand for a tune: "oom-pah", a bass note on each beat and a
  // chord on the off-beat (the last eighth of the beat). The bellows can only
  // go one way at a time, so each beat uses the direction the melody is going
  // then, and picks the bass/chord pair whose chord matches the written chord
  // in that direction. When none matches (say an A minor chord), it falls back
  // to the home pair; `swap` marks those.
  //   melody: [{ at (slot), dir }] in order; bars: [{ startSlot, slots, chords: [[slot, name]] }]
  //   Returns [{ at, button, kind, dir, chord, swap }].
  function planBass(melody, bars, slotsPerBeat, boxName = 'C') {
    const layout = BASS[boxName] || BASS.C;
    const rootOf = nm => { const m = /^([A-G])([#b]?)/.exec(nm || ''); return m ? pcOf(LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)) : null; };
    const out = [];
    let chord = null, k = 0;
    bars.forEach(bar => {
      for (let b = 0; b * slotsPerBeat < bar.slots; b++) {
        const beatSlot = b * slotsPerBeat;
        (bar.chords || []).forEach(([sl, nm]) => { if (sl <= beatSlot) chord = nm; });
        const at = bar.startSlot + beatSlot;
        while (k + 1 < melody.length && melody[k + 1].at <= at) k++;
        const dir = melody.length ? (melody[k].dir || 'push') : 'push';
        const want = rootOf(chord);
        const pairs = [...new Set(layout.map(x => x.push + '/' + x.pull))].map(key => layout.filter(x => x.push + '/' + x.pull === key));
        let pair = pairs.find(p => rootOf(p[0][dir]) === want);
        const swap = !pair;
        if (!pair) pair = pairs[0];
        const bass = pair.find(x => x.kind === 'bass'), ch = pair.find(x => x.kind === 'chord');
        if (bass) out.push({ at, button: bass.button, kind: 'bass', dir, chord: bass[dir], swap });
        if (ch) out.push({ at: at + slotsPerBeat - 1, button: ch.button, kind: 'chord', dir, chord: ch[dir], swap });
      }
    });
    return out;
  }

  // Move a chord name like "F#m", "A7" or "Bb" by `semis`, spelled the way
  // the target key would spell it (flats for F and Bb boxes, else sharps).
  function transposeChord(name, semis, useFlats = false) {
    const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(name || '');
    if (!m) return name;
    const pc = pcOf(LETTER[m[1]] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0) + semis);
    return (useFlats ? FLAT : SHARP)[pc] + m[3];
  }

  const api = { LAYOUT, BOXES, BASS, buttonsFor, fitTune, planBass, transposeChord, declaredMajorTonic, chooseShift };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradAccordion = api;
})(typeof window !== 'undefined' ? window : globalThis);
