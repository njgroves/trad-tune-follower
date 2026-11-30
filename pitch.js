// pitch.js: works out which note the guitar is playing.
//
// Three pieces live here:
//   1. detectPitch(): the "tuner". Given a short slice of sound, find its
//      frequency with the YIN method. Great for one clean note at a time.
//   2. noteScores(): the "what's new?" check. When you pick a note, other
//      strings are usually still ringing, and a plain tuner gets confused by
//      the mix. So we compare the sound just BEFORE the pick with the sound
//      just AFTER it, keep only what got louder, and ask which note's
//      harmonics best explain that new sound.
//   3. NoteListener: watches the microphone stream, spots each pick (an
//      "onset"), and turns it into a "you just played X" event.
//
// It works in the browser (as window.TradPitch) and in Node (for the tests).
(function (root) {
  'use strict';

  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // MIDI numbers give every note a whole number: A4 (440 Hz) is 69, and each
  // fret (a semitone) adds 1. Twelve semitones up doubles the frequency.
  const freqToMidi = f => 69 + 12 * Math.log2(f / 440);
  const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);
  const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  // Loudness of a slice: root-mean-square of the samples (0 = silence).
  function rms(buf, from = 0, to = buf.length) {
    let s = 0;
    for (let i = from; i < to; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / Math.max(1, to - from));
  }

  // ---------------------------------------------------------------------------
  // 1. YIN pitch detection (de Cheveigné and Kawahara, 2002), in plain terms:
  // A plucked string repeats the same wave shape over and over. If we slide a
  // copy of the sound along itself, it lines up best when shifted by exactly
  // one repeat (one "period"). So we try every shift (the "lag") and measure
  // how different the sound is from its shifted copy. The first lag where the
  // difference drops close to zero is the period, and frequency = 1 / period.
  function detectPitch(buf, sampleRate, minFreq = 70, maxFreq = 1100, threshold = 0.15) {
    const maxLag = Math.min(Math.floor(sampleRate / minFreq), Math.floor(buf.length / 2));
    const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    const W = buf.length - maxLag - 1;        // how many samples we compare
    const d = new Float32Array(maxLag + 2);
    // Step 1: difference between the sound and itself shifted by each lag.
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + lag]; s += x * x; }
      d[lag] = s;
    }
    // Step 2: divide by the running average, giving a 0-to-1 score where low
    // means "lines up well". This stops tiny lags from looking falsely good.
    const c = new Float32Array(maxLag + 2);
    c[0] = 1;
    let running = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      running += d[lag];
      c[lag] = running > 0 ? d[lag] * lag / running : 1;
    }
    // Step 3: take the FIRST lag that dips under the threshold, then slide to
    // the bottom of that dip. (The first one, not the deepest, because the
    // wave also lines up at 2, 3, 4 periods, which would read an octave low.)
    let tau = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (c[lag] < threshold) {
        while (lag + 1 <= maxLag && c[lag + 1] < c[lag]) lag++;
        tau = lag;
        break;
      }
    }
    if (tau < 0) return null;                 // no clear note (noise, a strum, silence)
    // Step 4: the true period usually falls between two samples, so fit a
    // parabola through the three points around the dip to pin it down.
    const a = c[tau - 1], b = c[tau], e = c[tau + 1];
    const den = a + e - 2 * b;
    const better = den !== 0 ? tau + (a - e) / (2 * den) : tau;
    return { freq: sampleRate / better, clarity: 1 - b };
  }

  // ---------------------------------------------------------------------------
  // 2. "What's new?" check.
  // A note isn't one frequency: a string at 110 Hz also sounds 220, 330,
  // 440 Hz and so on (its harmonics). magnitude() measures how much of one
  // exact frequency is in a stretch of sound (the Goertzel algorithm, a cheap
  // way to compute one bar of a spectrum). We measure each candidate note's
  // first 6 harmonics before and after the pick. A note scores by how much
  // its harmonics GREW, so strings that were already ringing score nothing.
  const hannCache = {};
  function hann(N) {
    if (!hannCache[N]) {
      const w = new Float32Array(N);
      for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
      hannCache[N] = w;
    }
    return hannCache[N];
  }
  function magnitude(buf, start, N, freq, sampleRate) {
    const w = hann(N), k = 2 * Math.cos(2 * Math.PI * freq / sampleRate);
    let s1 = 0, s2 = 0;
    for (let i = 0; i < N; i++) { const s0 = buf[start + i] * w[i] + k * s1 - s2; s2 = s1; s1 = s0; }
    return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) / N;
  }
  // Works out which note best explains the sound that a pick added.
  // For each frequency we measure how much it GREW from before the pick to
  // after it, plus a smaller share ("presence") of how loud it is afterwards.
  // Presence matters when you pick the same note twice, since then little is
  // new except brightness. Returns { midi, scores } where scores[m] says how
  // well note m fits.
  function bestNote(buf, preStart, postStart, N, sampleRate, opts = {}) {
    const lo = opts.lo ?? 40, hi = opts.hi ?? 88, presence = opts.presence ?? 0.6;
    const subRatio = opts.subRatio ?? 0.35;
    const memo = new Map(), memoG = new Map();
    // Measure one frequency, checking a quarter-semitone either side too, so
    // a slightly out-of-tune guitar still scores.
    const measure = f => {
      const key = Math.round(f * 4);
      if (memo.has(key)) return memo.get(key);
      let best = 0, bestG = 0;
      for (const c of [-0.25, 0, 0.25]) {
        const fc = f * Math.pow(2, c / 12);
        if (fc > sampleRate / 2.2) continue;
        const after = magnitude(buf, postStart, N, fc, sampleRate);
        const before = magnitude(buf, preStart, N, fc, sampleRate);
        best = Math.max(best, Math.max(0, after - before) + presence * after);
        bestG = Math.max(bestG, after - before);
      }
      memo.set(key, best);
      memoG.set(key, bestG);
      return best;
    };
    // Score every candidate note by adding up its first 6 harmonics.
    // grew[m] counts only growth: it is used to judge "was it this note?",
    // because a string that is merely still ringing should never count.
    const scores = [], grew = [];
    let best = lo;
    for (let m = lo; m <= hi; m++) {
      const f = midiToFreq(m);
      let s = 0, g = 0;
      for (let h = 1; h <= 6; h++) { s += measure(f * h); g += Math.max(0, memoG.get(Math.round(f * h * 4))); }
      scores[m] = s; grew[m] = g;
      if (s > scores[best]) best = m;
    }
    // Octave check. A note's harmonics include the harmonics of the note an
    // octave up (every second one), so "an octave too high" is the classic
    // mistake. If the winner is F, try F/2, F/3 and F/4: if there's real
    // sound at THEIR extra harmonics (the ones F doesn't have), the lower
    // note is the true one.
    const F = midiToFreq(best);
    const shared = (measure(F) + measure(2 * F) + measure(3 * F)) / 3;
    for (const k of [4, 3, 2]) {
      const m = Math.round(freqToMidi(F / k));
      if (m < lo) continue;
      const g = midiToFreq(m);
      const extra = [1, 2, 3, 4, 5].filter(j => j % k).map(j => measure(g * j));
      const mean = extra.reduce((a, b) => a + b, 0) / extra.length;
      if (mean >= subRatio * shared) { best = m; break; }
    }
    return { midi: best, scores, grew };
  }

  // ---------------------------------------------------------------------------
  // 3. NoteListener. Feed it the latest stretch of microphone sound every
  // ~16 ms with process(buf, sampleRate, time). It:
  //   - splits the sound into tiny 5 ms blocks and watches the "edge" energy
  //     (how fast the signal changes, which spikes when a pick hits a string);
  //   - when a block is much sharper than the ones just before it, that's an
  //     onset (a pick);
  //   - 70 ms later, once there's enough sound after the pick, it runs the
  //     "what's new?" check and reports the winning note.
  class NoteListener {
    constructor(opts = {}) {
      this.gate = opts.gate ?? 0.004;        // quieter than this counts as silence
      this.onsetRatio = opts.onsetRatio ?? 1.6; // edge jump that means "new pick"
      this.win = opts.win ?? 3072;           // samples compared before and after
      this.minBrightness = opts.minBrightness ?? 0.1; // see "bright" below
      this.block = 256;
      this.noteOpts = opts.noteOpts || {};
      this.reset();
    }
    reset() {
      this.hist = [];            // recent block energies
      this.lastAbs = null;       // absolute sample index of the last buffer end
      this.lastOnsetAbs = -1e9;
      this.pending = [];         // picks waiting for enough sound to analyse
    }
    process(buf, sampleRate, time) {
      const endAbs = Math.round(time * sampleRate);   // sample number at buf's end
      const toIdx = abs => buf.length - (endAbs - abs);
      const level = rms(buf, buf.length - 2048, buf.length);
      let event = null;

      // (a) Onset detection on any new blocks since last time.
      const B = this.block;
      let from = this.lastAbs === null ? endAbs - 2048 : this.lastAbs;
      from = Math.ceil(from / B) * B;
      for (let b = from; b + B <= endAbs; b += B) {
        const i0 = toIdx(b);
        if (i0 < 1) continue;
        let e = 0, en = 0;
        for (let i = i0; i < i0 + B; i++) { const dx = buf[i] - buf[i - 1]; e += dx * dx; en += buf[i] * buf[i]; }
        e = Math.sqrt(e / B); en = Math.sqrt(en / B);
        const prev = this.hist.slice(-10, -2);              // ~10–50 ms earlier
        const base = prev.length ? prev.reduce((a, x) => a + x, 0) / prev.length : 0;
        this.hist.push(e);
        if (this.hist.length > 40) this.hist.shift();
        // A pick is BRIGHT: lots of fast wiggle (edge energy) for its loudness.
        // Drums, bass and soft pads are mostly slow, low waves, so this check
        // stops a backing band from looking like a pick.
        const bright = en > 0 ? e / en : 0;
        const isOnset = en > this.gate && e > this.onsetRatio * base + 1e-4 && bright > this.minBrightness &&
                        b - this.lastOnsetAbs > 0.07 * sampleRate;
        if (isOnset) { this.lastOnsetAbs = b; this.pending.push(b); }
      }
      this.lastAbs = endAbs;

      // (b) Analyse picks that now have enough sound after them.
      const gapPre = Math.round(0.005 * sampleRate), gapPost = Math.round(0.008 * sampleRate);
      while (this.pending.length && this.pending[0] + gapPost + this.win <= endAbs) {
        const on = this.pending.shift();
        const pre = toIdx(on - gapPre - this.win), post = toIdx(on + gapPost);
        if (pre < 0) continue;                            // buffer too short; skip
        const { midi, scores, grew } = bestNote(buf, pre, post, this.win, sampleRate, this.noteOpts);
        if (scores[midi] < 1e-4) continue;                 // nothing really new: a knock, not a note
        event = { midi, name: noteName(midi), time: on / sampleRate, scores, grew };
      }

      // (c) Tuner reading for the display.
      let pitch = null;
      if (level > this.gate) {
        const p = detectPitch(buf.subarray(buf.length - 2048), sampleRate);
        if (p) {
          const mf = freqToMidi(p.freq), midi = Math.round(mf);
          pitch = { freq: p.freq, midi, cents: Math.round((mf - midi) * 100), name: noteName(midi) };
        }
      }
      return { level, pitch, event };
    }
  }

  // Did this pick play the note we were waiting for? Yes if it won outright,
  // or (optionally) won an octave off, or came a close second (at least 80%
  // of the winner, on either growth alone or growth plus loudness). With
  // strings ringing, a close second is usually the right note, and saying
  // "wrong" when you played it right is the more annoying mistake.
  function matches(event, expected, forgiveOctave = true, ratio = 0.8) {
    if (event.midi === expected) return true;
    if (forgiveOctave && Math.abs(event.midi - expected) === 12) return true;  // one octave off, either way
    return (event.grew[expected] || 0) >= ratio * event.grew[event.midi] ||
           (event.scores[expected] || 0) >= ratio * event.scores[event.midi];
  }

  const api = { detectPitch, bestNote, matches, NoteListener, rms, freqToMidi, midiToFreq, noteName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradPitch = api;
})(typeof window !== 'undefined' ? window : globalThis);
