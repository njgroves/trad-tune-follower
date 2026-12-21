// accordion-test.js: run with `node test/accordion-test.js`. Puts every tune
// on a C box (accordion.js), "plays" it with fake accordion audio, and checks
// the listener (with pitchOnsets on, as the game uses for the accordion)
// hears each note once, judged the way the game judges it.
const P = require('../pitch.js');
const T = require('../tunes.js');
const A = require('../accordion.js');
const { renderAccordion } = require('./accordion-synth.js');

const SR = 48000, WIN = 16384, HOP = 768;
let failures = 0;

// 1. Layout sanity: a C box plays the C major scale on 3↑ 3↓ 4↑ 4↓ 5↑ 5↓ 6↓ 6↑.
{
  const scale = [60, 62, 64, 65, 67, 69, 71, 72].map(midi => ({ midi }));
  const f = A.fitTune(scale, 'C');
  const got = f.notes.map(n => n.button + (n.dir === 'push' ? '↑' : '↓')).join(' ');
  const want = '3↑ 3↓ 4↑ 4↓ 5↑ 5↓ 6↓ 6↑';
  console.log(`C scale: ${got} ${got === want ? 'OK' : 'FAIL (want ' + want + ')'}`);
  if (got !== want) failures++;
  const keyOf = id => A.fitTune([], 'C', T.TUNES.find(t => t.id === id));
  if (A.transposeChord('F#m', -2) !== 'Em' || A.transposeChord('A7', 3) !== 'C7') { console.log('transposeChord FAIL'); failures++; }
}

// 2. Every tune fits a C box with no unplayable notes.
function sequence(tune) {
  const seq = [];
  for (const [, a, b] of tune.practice[0].play) for (let i = a; i <= b; i++) seq.push(tune.bars[i]);
  return seq;
}
for (const tune of T.TUNES) {
  const raw = [];
  for (const bar of sequence(tune)) raw.push(...bar.notes);
  const fit = A.fitTune(raw, 'C', tune);
  if (fit.missing) { console.log(`${tune.name}: ${fit.missing} notes not on a C box FAIL`); failures++; }
}

// 3. Listening, at a few tempos.
const tempos = process.argv.includes('--quick') ? [90] : [60, 90, 120];
let total = 0, totalBad = 0;
for (const tune of T.TUNES) {
  for (const bpm of tempos) {
    const slotDur = 60 / bpm / tune.slotsPerBeat;
    const raw = [], times = [];
    let barStart = 0.3;
    for (const bar of sequence(tune)) {
      for (const n of bar.notes) { raw.push(n); times.push(barStart + n.slot * slotDur); }
      barStart += bar.slots * slotDur;
    }
    const fit = A.fitTune(raw, 'C', tune);
    const notes = fit.notes.map((n, k) => ({ midi: n.midi, dir: n.dir, time: times[k] }));
    const audio = renderAccordion(notes, SR, { seed: bpm, detune: +(process.env.DETUNE || 12) });
    const L = new P.NoteListener({ pitchOnsets: true, needPitch: false });
    L.noteOpts = { lo: 48, hi: 96 };
    const heard = [];
    const padded = new Float32Array(WIN + audio.length); padded.set(audio, WIN);
    for (let i = 0; i + WIN < padded.length; i += HOP) {
      const r = L.process(padded.subarray(i, i + WIN), SR, i / SR);
      heard.push(...r.events);
    }
    // Match the way the game does: each expected note takes the first heard
    // event inside its timing window that matches (any octave).
    let used = new Set(), bad = 0, lagSum = 0, lagN = 0, extra = 0;
    notes.forEach(n => {
      const k = heard.findIndex((e, j) => !used.has(j) && e.time >= n.time - 0.1 && e.time <= n.time + 0.12 && P.matches(e, n.midi, true));
      if (k < 0) bad++; else { used.add(k); lagSum += heard[k].time - n.time; lagN++; }
    });
    extra = heard.length - used.size;
    const ok = bad <= notes.length * 0.03 && extra <= notes.length * 0.05;
    total += notes.length; totalBad += bad;
    console.log(`${tune.name} @ ${bpm}: ${notes.length} notes, ${notes.length - bad} judged right, ${extra} extra events, ` +
      `timing ${Math.round(lagSum / (lagN || 1) * 1000)} ms ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) failures++;
  }
}
console.log(`Overall: ${total - totalBad} of ${total} notes judged right`);
console.log(failures ? `${failures} problem(s)` : 'All accordion tests passed');
process.exit(failures ? 1 : 0);
