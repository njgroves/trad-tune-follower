// synth.js: makes fake guitar audio for testing, using the Karplus-Strong
// method (a burst of noise fed round a short delay loop sounds like a plucked
// string). Each string rings on until it is picked again, like a real guitar.
const OPEN = { e: 64, B: 59, G: 55, D: 50, A: 45, E: 40 };

function renderTune(notes, sr, opts = {}) {
  // notes: [{midi, string, time, }] time in seconds
  const end = notes[notes.length - 1].time + 1.0;
  const out = new Float32Array(Math.ceil(end * sr) + sr);
  const voices = {};
  let seed = opts.seed || 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const decay = opts.decay ?? 0.996;
  const noise = opts.noise ?? 0.002;
  const evs = notes.slice().sort((a, b) => a.time - b.time);
  let ei = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    while (ei < evs.length && evs[ei].time <= t) {
      const n = evs[ei++];
      const f = 440 * Math.pow(2, (n.midi - 69) / 12);
      const N = Math.round(sr / f);
      const buf = new Float32Array(N);
      const amp = n.amp ?? (0.3 + 0.15 * Math.abs(rand()));
      for (let k = 0; k < N; k++) buf[k] = rand() * amp;
      // A pick doesn't excite every harmonic equally: high ones are weaker.
      // Smoothing the starting noise a few times makes it duller, like a real
      // plectrum on a steel string (each pass is a gentle low-pass filter).
      for (let pass = 0; pass < (opts.smooth ?? 3); pass++) {
        const c = buf.slice();
        for (let k = 0; k < N; k++) buf[k] = 0.25 * c[(k + N - 1) % N] + 0.5 * c[k] + 0.25 * c[(k + 1) % N];
      }
      // Restore loudness lost to smoothing.
      let e = 0; for (let k = 0; k < N; k++) e += buf[k] * buf[k];
      const g = amp / Math.sqrt(e / N + 1e-12) / 1.7;
      for (let k = 0; k < N; k++) buf[k] *= g;
      voices[n.string || 'x' + n.midi] = { buf, p: 0, N };
    }
    let s = 0;
    for (const key in voices) {
      const v = voices[key];
      const a = v.buf[v.p], b = v.buf[(v.p + 1) % v.N];
      const y = decay * 0.5 * (a + b);
      v.buf[v.p] = y;
      v.p = (v.p + 1) % v.N;
      s += a;
    }
    out[i] = s + rand() * noise;
  }
  return out;
}

module.exports = { renderTune, OPEN };
