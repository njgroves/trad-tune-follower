// test.js: run with `node test/test.js`. Checks the pitch detector on every
// note of the guitar's first 12 frets, then "plays" each tune through the
// NoteListener and checks it hears every note in the right order.
const P = require('../pitch.js');
const T = require('../tunes.js');
const { renderTune } = require('./synth.js');

const SR = 48000, WIN = 16384, HOP = 768;   // ~16 ms between slices, like the app
let failures = 0;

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
    const L = new P.NoteListener({ noteOpts: { hi: top + 12 } });
    const heard = [];
    const padded = new Float32Array(WIN + audio.length); padded.set(audio, WIN);
    for (let i = 0; i + WIN < padded.length; i += HOP) {
      const r = L.process(padded.subarray(i, i + WIN), SR, i / SR);
      if (r.event) heard.push(r.event);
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
      `${exp.length - bad.length} judged right` + (bad.length ? ` (missed: ${bad.map(k => P.noteName(exp[k]) + ' heard as ' + P.noteName(heard[k].midi)).join(', ')})` : '') +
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
  const L = new P.NoteListener();
  const heard = [];
  for (let i = 0; i + WIN < padded.length; i += HOP) {
    const r = L.process(padded.subarray(i, i + WIN), SR, i / SR);
    if (r.event) heard.push(r.event);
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
