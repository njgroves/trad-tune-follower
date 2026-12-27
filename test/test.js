// test.js: run with `node test/test.js`. Checks the pitch detector on every
// note of the guitar's first 12 frets, then "plays" each tune through the
// NoteListener and checks it hears every note in the right order.
const P = require('../pitch.js');
const A = require('../abc.js');
const T = require('../tunes.js');
const { renderTune } = require('./synth.js');

const SR = 48000, WIN = 16384, HOP = 768;   // ~16 ms between slices, like the app
let failures = 0;
function check(cond, msg) {
  if (!cond) { console.log('FAIL:', msg); failures++; }
}

// Tempo map: a jig section (0.25 s per slot) running into a reel section (0.2 s).
{
  const map = require('../band.js').tempoMap([{ slot: 0, sd: 0.25 }, { slot: 12, sd: 0.2 }]);
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  check(near(map.secAt(6), 1.5) && near(map.secAt(12), 3) && near(map.secAt(17), 4), 'tempoMap: slots to seconds across a tempo change');
  check([0, 5, 12, 20].every(s => near(map.slotAt(map.secAt(s)), s)), 'tempoMap: seconds back to slots');
  check(map.sectionAt(11.9).sd === 0.25 && map.sectionAt(12).sd === 0.2, 'tempoMap: section lookup at the join');
}

// 0. Unit tests for bug fixes and new features.
{
  // Zero-growth false match regression test
  const fakeEv = { midi: 60, scores: { 60: 1, 61: 0 }, grew: { 60: 0, 61: 0 } };
  check(!P.matches(fakeEv, 61, true), 'matches() must not accept arbitrary note when winner grew == 0');
  check(P.matches(fakeEv, 60, true), 'matches() accepts exact winner');
  check(P.matches(fakeEv, 72, true), 'matches() accepts octave when forgiveOctave=true');
  check(!P.matches(fakeEv, 72, false), 'matches() rejects octave when forgiveOctave=false');

  // ABC safety: no eval(), no infinite loop on unclosed quote, inline [K:G] works
  const safe = A.parseABC('M:4/4\nL:process.exit(1)\nK:D\n"unclosed quote A B C |');
  check(Array.isArray(safe.bars), 'malformed ABC parses safely without hanging or eval');
  const mod = A.parseABC('M:4/4\nL:1/8\nK:D\ncccccccc|[K:G]cccccccc|');
  check(mod.bars.length === 2 && mod.bars[0].notes[0].midi === 61 && mod.bars[1].notes[0].midi === 60,
    'inline [K:G] updates key signature');

  // Pickup preservation into short repeat bars (e.g. Washerwoman, Cooley's)
  const wash = T.TUNES.find(t => t.id === 'washerwoman');
  const washWholeNotes = wash.practice[0].play.reduce((a, [, s, e]) => {
    for (let i = s; i <= e; i++) a += wash.bars[i].notes.length;
    return a;
  }, 0);
  check(washWholeNotes === 188, `Washerwoman preserves repeat pickups (expected 188 notes, got ${washWholeNotes})`);

  // Hornpipe swing preserves beat boundaries and shifts offbeats
  check(T.swingSlot(0, 2, true) === 0 && T.swingSlot(2, 2, true) === 2, 'swingSlot preserves beat boundaries');
  check(T.swingSlot(1, 2, true) > 1.15 && T.swingSlot(1, 2, true) < 1.35, 'swingSlot swings offbeat 8th');
  check(T.swingSlot(1, 2, false) === 1, 'swingSlot straight when swing=false');

  // Alternate tuning remap & pick directions
  const d4 = T.remapNote({ midi: 62, string: 'B', si: 1, fret: 3 }, 'dadgad');
  check(d4.string === 'd' && d4.si === 0 && d4.fret === 0, 'DADGAD maps D4 to open top string');
  const jigDirs = T.pickDirections({ notes: [{ slot: 0 }, { slot: 1 }, { slot: 2 }] }, 3);
  check(jigDirs.join('') === '↓↑↓', `Jig pick directions expected ↓↑↓, got ${jigDirs.join('')}`);
  const reelDirs = T.pickDirections({ notes: [{ slot: 0 }, { slot: 1 }, { slot: 2 }, { slot: 3 }] }, 2);
  check(reelDirs.join('') === '↓↑↓↑', `Reel pick directions expected ↓↑↓↑, got ${reelDirs.join('')}`);

  // Multi-event delivery on coarse hops & needPitch: false
  const twoNotes = renderTune([{ midi: 55, string: 'G', time: 0.14 }, { midi: 62, string: 'B', time: 0.23 }], SR);
  const Lmulti = new P.NoteListener({ needPitch: false });
  const pad2 = new Float32Array(WIN + twoNotes.length); pad2.set(twoNotes, WIN);
  Lmulti.process(pad2.subarray(0, WIN), SR, 0);
  const rBatch = Lmulti.process(pad2.subarray(16384, 16384 + WIN), SR, 16384 / SR);
  check(rBatch.pitch === null, 'needPitch:false skips YIN');
  check(rBatch.events.length === 2, `Multi-event tick captured both notes in one call (got ${rBatch.events.length})`);

  // Backup export/import validation
  const snap = T.exportBackup();
  check(JSON.parse(snap).app === 'trad-tune-follower', 'exportBackup returns valid JSON wrapper');
  let threw = false;
  try { T.importBackup('{"invalid":true}'); } catch (e) { threw = true; }
  check(threw, 'importBackup rejects malformed backup payload');
  console.log('Unit tests (fixes & features): OK');
}

// 1. Single notes, E2 (low E open) up to E5 (high e, 12th fret).
let wrong = [];
for (let m = 40; m <= 76; m++) {
  const audio = renderTune([{ midi: m, time: 0.05 }], SR);
  const votes = {};
  for (let i = Math.round(0.15 * SR); i + 2048 < 0.9 * SR; i += HOP) {
    const p = P.detectPitch(audio.subarray(i, i + 2048), SR);
    const k = p ? Math.round(P.freqToMidi(p.freq)) : 'none';
    votes[k] = (votes[k] || 0) + 1;
  }
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const ok = (votes[m] || 0) / total;
  if (ok < 0.95) wrong.push(`${P.noteName(m)}: ${(ok * 100).toFixed(0)}% ${JSON.stringify(votes)}`);
}
console.log(`Single notes: ${37 - wrong.length}/37 detected correctly in >95% of slices`);
wrong.forEach(w => console.log('  ', w));
failures += wrong.length;

// 2. Whole tunes, at a few tempos, with strings ringing over each other.
function sequence(tune, opt) {
  const seq = [];
  for (const [, a, b] of opt.play) for (let i = a; i <= b; i++) seq.push(tune.bars[i]);
  return seq;
}
for (const tune of T.TUNES) {
  for (const bpm of [60, 90, 120]) {
    const slotDur = 60 / bpm / tune.slotsPerBeat;
    const bars = sequence(tune, tune.practice[0]);
    const notes = [];
    let barStart = 0.3;
    for (const bar of bars) {
      for (const n of bar.notes) notes.push({ midi: n.midi, string: n.string, time: barStart + n.slot * slotDur });
      barStart += bar.slots * slotDur;
    }
    const audio = renderTune(notes, SR, { seed: bpm });
    // Like the app: only consider notes up to an octave above the tune's highest note.
    const top = Math.max(...notes.map(n => n.midi));
    const L = new P.NoteListener({ needPitch: false, noteOpts: { hi: top + 12 } });
    const heard = [];
    const padded = new Float32Array(WIN + audio.length); padded.set(audio, WIN);
    for (let i = 0; i + WIN < padded.length; i += HOP) {
      const r = L.process(padded.subarray(i, i + WIN), SR, i / SR);
      for (const ev of r.events) heard.push(ev);
    }
    // Compare what was heard with what was played, note by note.
    const exp = notes.map(n => n.midi);
    // Judge it the way the app does (P.matches).
    const got = heard.map((e, k) => exp[k] !== undefined && P.matches(e, exp[k]) ? exp[k] : e.midi);
    const strict = heard.filter((e, k) => e.midi === exp[k]).length;
    // Every pick must be heard exactly once (same count), and at least 98%
    // of them judged as the right note. (On fake audio a few are borderline;
    // in the app you'd simply pick that note again.)
    const bad = exp.map((m, k) => m !== got[k] ? k : -1).filter(k => k >= 0);
    const lag = heard.slice(0, exp.length).map((e, k) => e.time - notes[k].time);
    const avgLag = lag.reduce((a, b) => a + b, 0) / (lag.length || 1);
    const ok = got.length === exp.length && bad.length <= exp.length * 0.02;
    console.log(`${tune.name} @ ${bpm} bpm: played ${exp.length}, heard ${got.length}, ${strict} outright winners, ` +
      `${exp.length - bad.length} judged right` + (bad.length ? ` (missed: ${bad.map(k => P.noteName(exp[k]) + ' heard as ' + (heard[k] ? P.noteName(heard[k].midi) : 'none')).join(', ')})` : '') +
      `, timing error ${Math.round(avgLag * 1000)} ms ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) failures++;
  }
}

// 3. Wrong notes: replace every 7th note with one 1 or 2 frets off, and
// check the app would NOT accept it as the note in the tab.
{
  const tune = T.TUNES[0], bpm = 80, slotDur = 60 / bpm / tune.slotsPerBeat;
  const notes = [];
  let barStart = 0.3, k = 0;
  for (const bar of sequence(tune, tune.practice[0])) {
    for (const n of bar.notes) {
      const wrongBy = k % 7 === 3 ? (k % 2 ? 1 : 2) : 0;
      notes.push({ midi: n.midi + wrongBy, tab: n.midi, string: n.string, time: barStart + n.slot * slotDur, wrong: !!wrongBy });
      k++;
    }
    barStart += bar.slots * slotDur;
  }
  const audio = renderTune(notes, SR, { seed: 7 });
  const padded = new Float32Array(WIN + audio.length); padded.set(audio, WIN);
  const L = new P.NoteListener({ needPitch: false });
  const heard = [];
  for (let i = 0; i + WIN < padded.length; i += HOP) {
    const r = L.process(padded.subarray(i, i + WIN), SR, i / SR);
    for (const ev of r.events) heard.push(ev);
  }
  const wrongs = notes.filter(n => n.wrong).length;
  let caught = 0, falseAlarms = 0;
  heard.forEach((e, i) => {
    const n = notes[i]; if (!n) return;
    const ok = P.matches(e, n.tab);
    if (n.wrong && !ok) caught++;
    if (!n.wrong && !ok) falseAlarms++;
  });
  console.log(`Wrong notes: caught ${caught} of ${wrongs}; right notes wrongly rejected: ${falseAlarms}`);
  if (caught < wrongs * 0.9 || falseAlarms > 2) failures++;
}

console.log(failures ? `${failures} problem(s)` : 'All tests passed');
process.exit(failures ? 1 : 0);
