// accordion-synth.js: fake one-row accordion audio for testing. Each note is
// two slightly detuned reeds (the "wet" kitchen-party sound) with a buzzy,
// harmonic-rich tone. Notes are held until the next one (legato, like
// pressing the next button as you let go of the last). Repeating the same
// note leaves a short gap, and a bellows turnaround makes a small dip.
function renderAccordion(notes, sr, opts = {}) {
  const end = notes[notes.length - 1].time + 0.6;
  const out = new Float32Array(Math.ceil(end * sr) + sr);
  let seed = opts.seed || 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const detune = opts.detune ?? 12;            // cents between the two reeds
  const H = 10;
  for (let k = 0; k < notes.length; k++) {
    const n = notes[k], next = notes[k + 1];
    const t0 = n.time;
    let t1 = next ? next.time : n.time + 0.5;
    if (next && next.midi === n.midi) t1 -= 0.035;            // re-press the same button
    const turn = next && next.dir && n.dir && next.dir !== n.dir;
    const f = 440 * Math.pow(2, (n.midi - 69) / 12);
    const f2 = f * Math.pow(2, detune / 1200);
    const amp = 0.12 * (0.85 + 0.15 * Math.abs(rand()));
    const i0 = Math.round(t0 * sr), i1 = Math.round(t1 * sr);
    const att = Math.round(0.012 * sr), rel = Math.round(0.006 * sr);
    const ph1 = Math.abs(rand()) * 6.28, ph2 = Math.abs(rand()) * 6.28;
    for (let i = i0; i < i1 + rel && i < out.length; i++) {
      const t = (i - i0) / sr;
      let env = i - i0 < att ? (i - i0) / att : 1;
      if (i >= i1) env *= 1 - (i - i1) / rel;
      if (turn && i > i1 - 0.02 * sr && i < i1) env *= 0.55;   // bellows turnaround dip
      let s = 0;
      for (let h = 1; h <= H; h++) {
        const a = 1 / h;
        s += a * (Math.sin(2 * Math.PI * f * h * t + ph1 * h) + Math.sin(2 * Math.PI * f2 * h * t + ph2 * h));
      }
      out[i] += amp * env * s * 0.5;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += rand() * 0.002;
  return out;
}
module.exports = { renderAccordion };
