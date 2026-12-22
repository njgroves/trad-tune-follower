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
  // Fast radix-2 Cooley-Tukey FFT with cached bit-reversal and twiddle tables.
  // Used by both YIN pitch detection (O(N log N) cross-correlation) and
  // bestNote() (single packed complex FFT for pre/post spectra).
  const fftPlans = {};
  function getFFTPlan(M) {
    if (fftPlans[M]) return fftPlans[M];
    const bits = Math.round(Math.log2(M));
    const rev = new Uint32Array(M);
    for (let i = 0; i < M; i++) {
      let x = i, r = 0;
      for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; }
      rev[i] = r;
    }
    const cos = new Float64Array(M >> 1), sin = new Float64Array(M >> 1);
    for (let i = 0; i < (M >> 1); i++) {
      const ang = -2 * Math.PI * i / M;
      cos[i] = Math.cos(ang);
      sin[i] = Math.sin(ang);
    }
    const plan = {
      M, rev, cos, sin,
      re: new Float64Array(M),
      im: new Float64Array(M),
      re2: new Float64Array(M),
      im2: new Float64Array(M),
      magPre: new Float64Array((M >> 1) + 2),
      magPost: new Float64Array((M >> 1) + 2)
    };
    fftPlans[M] = plan;
    return plan;
  }

  function fft(re, im, plan, inverse = false) {
    const { M, rev, cos, sin } = plan;
    for (let i = 0; i < M; i++) {
      const j = rev[i];
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    const sign = inverse ? -1 : 1;
    for (let len = 2; len <= M; len <<= 1) {
      const half = len >> 1;
      const step = M / len;
      for (let i = 0; i < M; i += len) {
        for (let j = 0, tw = 0; j < half; j++, tw += step) {
          const wr = cos[tw], wi = sign * sin[tw];
          const k = i + j, l = k + half;
          const tr = wr * re[l] - wi * im[l];
          const ti = wr * im[l] + wi * re[l];
          re[l] = re[k] - tr;
          im[l] = im[k] - ti;
          re[k] += tr;
          im[k] += ti;
        }
      }
    }
    if (inverse) {
      const inv = 1 / M;
      for (let i = 0; i < M; i++) { re[i] *= inv; im[i] *= inv; }
    }
  }

  // ---------------------------------------------------------------------------
  // 1. YIN pitch detection (de Cheveigné and Kawahara, 2002), accelerated via
  // FFT cross-correlation + prefix sums (exact equivalent of the direct sum,
  // ~10x faster on typical 2048-sample tuner windows).
  function detectPitch(buf, sampleRate, minFreq = 70, maxFreq = 1100, threshold = 0.15) {
    const maxLag = Math.min(Math.floor(sampleRate / minFreq), Math.floor(buf.length / 2));
    const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    const W = buf.length - maxLag - 1;        // how many samples we compare
    if (W < 2 || maxLag <= minLag) return null;

    // Step 1: exact squared difference d[lag] = E0 + E(lag) - 2 * corr(lag).
    let M = 1;
    while (M < buf.length + W) M <<= 1;
    const plan = getFFTPlan(M);
    const { re, im, re2, im2 } = plan;
    re.fill(0); im.fill(0);
    // Pack a = buf[0..W-1] in re and b = buf[0..buf.length-1] in im.
    const prefix = new Float64Array(buf.length + 1);
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      if (i < W) re[i] = v;
      im[i] = v;
      prefix[i + 1] = prefix[i] + v * v;
    }
    fft(re, im, plan, false);
    // Unpack A[k] and B[k], store conj(A[k]) * B[k] into (re2, im2).
    const half = M >> 1;
    for (let k = 0; k <= half; k++) {
      const mk = k === 0 ? 0 : M - k;
      const r1 = re[k], i1 = im[k], r2 = re[mk], i2 = im[mk];
      const ar = 0.5 * (r1 + r2), ai = 0.5 * (i1 - i2);
      const br = 0.5 * (i1 + i2), bi = 0.5 * (r2 - r1);
      // conj(A) * B = (ar - i*ai)(br + i*bi)
      const cr = ar * br + ai * bi;
      const ci = ar * bi - ai * br;
      re2[k] = cr; im2[k] = ci;
      if (k > 0 && k < half) { re2[mk] = cr; im2[mk] = -ci; }
    }
    fft(re2, im2, plan, true);

    const d = new Float32Array(maxLag + 2);
    const e0 = prefix[W];
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      const eLag = prefix[lag + W] - prefix[lag];
      d[lag] = Math.max(0, e0 + eLag - 2 * re2[lag]);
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
  // 440 Hz and so on (its harmonics). We compute the zero-padded Hann-windowed
  // spectrum before and after the pick in a single packed complex FFT, then
  // sample each candidate note's first 6 harmonics via quadratic interpolation.
  // A note scores by how much its harmonics GREW, so strings that were already
  // ringing score almost nothing.
  const hannCache = {};
  function hann(N) {
    if (!hannCache[N]) {
      const w = new Float32Array(N);
      for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
      hannCache[N] = w;
    }
    return hannCache[N];
  }
  // Works out which note best explains the sound that a pick added.
  // For each frequency we measure how much it GREW from before the pick to
  // after it, plus a smaller share ("presence") of how loud it is afterwards.
  // Presence matters when you pick the same note twice, since then little is
  // new except brightness. Returns { midi, scores, grew } where scores[m] says
  // how well note m fits.
  function bestNote(buf, preStart, postStart, N, sampleRate, opts = {}) {
    const lo = opts.lo ?? 40, hi = opts.hi ?? 88, presence = opts.presence ?? 0.6;
    const subRatio = opts.subRatio ?? 0.25;
    const w = hann(N);

    // Zero-pad to >= 4*N (16384 for N=3072 -> ~2.9 Hz bin spacing at 48 kHz)
    // so quadratic interpolation matches exact Goertzel magnitude closely.
    let M = 1;
    while (M < N * 4) M <<= 1;
    const plan = getFFTPlan(M);
    const { re, im, magPre, magPost } = plan;
    re.fill(0); im.fill(0);
    for (let i = 0; i < N; i++) {
      const wi = w[i];
      re[i] = buf[preStart + i] * wi;
      im[i] = buf[postStart + i] * wi;
    }
    fft(re, im, plan, false);

    // Unpack magnitudes for pre (real) and post (imag) up to the highest needed bin.
    const maxFreq = Math.min(sampleRate / 2.2, midiToFreq(hi) * 6.2);
    const kMax = Math.min(M >> 1, Math.ceil(maxFreq * M / sampleRate) + 2);
    const scale = 0.5 / N;
    for (let k = 0; k <= kMax; k++) {
      const mk = k === 0 ? 0 : M - k;
      const r1 = re[k], i1 = im[k], r2 = re[mk], i2 = im[mk];
      const xr = r1 + r2, xi = i1 - i2;
      const yr = i1 + i2, yi = r2 - r1;
      magPre[k] = Math.sqrt(xr * xr + xi * xi) * scale;
      magPost[k] = Math.sqrt(yr * yr + yi * yi) * scale;
    }
    const binScale = M / sampleRate;
    const sampleMag = (arr, fc) => {
      const bin = fc * binScale;
      const k = Math.round(bin);
      if (k <= 0) return arr[0];
      if (k >= kMax) return arr[kMax];
      const t = bin - k;
      const y0 = arr[k - 1], y1 = arr[k], y2 = arr[k + 1];
      const v = y1 + 0.5 * t * (y2 - y0) + 0.5 * t * t * (y2 - 2 * y1 + y0);
      return v > 0 ? v : 0;
    };

    const memo = new Map(), memoG = new Map();
    // Measure one frequency, checking a quarter-semitone either side too, so
    // a slightly out-of-tune guitar still scores.
    const DETUNE = [Math.pow(2, -0.25 / 12), 1, Math.pow(2, 0.25 / 12)];
    const measure = f => {
      const key = Math.round(f * 4);
      if (memo.has(key)) return memo.get(key);
      let best = 0, bestG = 0;
      for (let di = 0; di < 3; di++) {
        const fc = f * DETUNE[di];
        if (fc > sampleRate / 2.2) continue;
        const after = sampleMag(magPost, fc);
        const before = sampleMag(magPre, fc);
        const diff = after - before;
        const val = (diff > 0 ? diff : 0) + presence * after;
        if (val > best) best = val;
        if (diff > bestG) bestG = diff;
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
      this.needPitch = opts.needPitch ?? true; // set false when tuner display isn't shown
      // Accordion (and other held-note instruments): a note can change with no
      // "pick" at all, when one button is let go as the next is pressed. With
      // pitchOnsets on, a change in the steady pitch also counts as a new note.
      this.pitchOnsets = opts.pitchOnsets ?? false;
      this.block = 256;
      this.noteOpts = opts.noteOpts || {};
      this.reset();
    }
    reset() {
      this.hist = [];            // recent block edge energies
      this.bHist = [];           // recent block brightness values (e / en)
      this.lastAbs = null;       // absolute sample index of the last buffer end
      this.lastOnsetAbs = -1e9;
      this.pending = [];         // picks waiting for enough sound to analyse
      this.held = null;          // pitchOnsets: the note currently being held
      this.lHist = [];           // pitchOnsets: recent block loudness, for re-presses
      this.sure = new Set();     // pitchOnsets: onsets that are certainly new notes
      this.heldAt = new Map();   // pitchOnsets: the note being held at each pick-style onset
      this.lastEv = null;        // pitchOnsets: the last note reported
      this.cand = null;          // pitchOnsets: a new pitch waiting to be confirmed
    }
    process(buf, sampleRate, time) {
      const endAbs = Math.round(time * sampleRate);   // sample number at buf's end
      const toIdx = abs => buf.length - (endAbs - abs);
      const level = rms(buf, buf.length - 2048, buf.length);
      const events = [];

      // (a) Onset detection on any new blocks since last time.
      const B = this.block;
      let from = this.lastAbs === null ? endAbs - 2048 : this.lastAbs;
      // Guard against huge jumps (e.g. backgrounded tab) or clock resets.
      if (from > endAbs) { this.reset(); from = endAbs - 2048; }
      from = Math.max(from, endAbs - buf.length + 1);
      from = Math.ceil(from / B) * B;
      for (let b = from; b + B <= endAbs; b += B) {
        const i0 = toIdx(b);
        if (i0 < 1) continue;
        let e = 0, en = 0;
        for (let i = i0; i < i0 + B; i++) { const dx = buf[i] - buf[i - 1]; e += dx * dx; en += buf[i] * buf[i]; }
        e = Math.sqrt(e / B); en = Math.sqrt(en / B);
        const prev = this.hist.slice(-10, -2);             // ~10–50 ms earlier
        const base = prev.length ? prev.reduce((a, x) => a + x, 0) / prev.length : 0;
        const prevB = this.bHist.slice(-6, -2);
        const baseB = prevB.length ? prevB.reduce((a, x) => a + x, 0) / prevB.length : 0;
        // A pick is BRIGHT: lots of fast wiggle (edge energy) for its loudness.
        // Drums, bass and soft pads are mostly slow, low waves, so this check
        // stops a backing band from looking like a pick.
        const bright = en > 0 ? e / en : 0;
        this.hist.push(e);
        this.bHist.push(bright);
        if (this.hist.length > 40) { this.hist.shift(); this.bHist.shift(); }
        // Trigger on a sharp edge-energy jump, OR on rapid notes where a recent
        // loud tail blunts the raw jump slightly while spectral brightness spikes.
        const sharpJump = e > this.onsetRatio * base + 1e-4;
        const brightJump = e > this.onsetRatio * 0.8 * base + 1e-4 && baseB > 0 && bright > 1.45 * baseB;
        const isOnset = en > this.gate && (sharpJump || brightJump) && bright > this.minBrightness &&
                        b - this.lastOnsetAbs > 0.07 * sampleRate;
        // Held-note instruments repeat a note by letting go and pressing again:
        // a short dip in loudness, then the sound comes back with no sharp edge.
        let reAttack = false, recentDip = false;
        if (this.pitchOnsets) {
          this.lHist = this.lHist || [];
          this.lHist.push(en);
          if (this.lHist.length > 24) this.lHist.shift();
          const n = this.lHist.length;
          if (n >= 16) {
            const before = Math.max(...this.lHist.slice(0, n - 8));   // the note before (~40-125 ms ago)
            const dip = Math.min(...this.lHist.slice(n - 8, n - 1));   // the last ~40 ms
            recentDip = before > this.gate && dip < 0.15 * before;
            reAttack = recentDip && en > 0.6 * before && en > 4 * dip;
          }
        }
        if (!isOnset && reAttack && en > this.gate && b - this.lastOnsetAbs > 0.07 * sampleRate) {
          // Report the moment the sound came back: the first block above the dip.
          this.lastOnsetAbs = b; this.pending.push(b);
          this.sure.add(b);
        } else if (isOnset) {
          this.lastOnsetAbs = b; this.pending.push(b);
          if (this.pitchOnsets && recentDip) this.sure.add(b);
          else if (this.pitchOnsets && this.held !== null) this.heldAt.set(b, this.held);
        }
      }
      this.lastAbs = endAbs;

      // (a2) Pitch-change onsets, for held-note instruments (see pitchOnsets).
      // Every call, read the steady pitch of the last 2048 samples. When a NEW
      // pitch shows up in three readings in a row, the note changed. The change
      // happened about half a window before the first of those readings, so
      // that's the onset time we report. Needing three readings stops a
      // momentary octave slip by the tuner from counting as a new note.
      if (this.pitchOnsets) {
        const p = level > this.gate ? detectPitch(buf.subarray(buf.length - 2048), sampleRate, this.pitchMinFreq ?? 70) : null;
        const m = p ? Math.round(freqToMidi(p.freq)) : null;
        if (m === null) { if (level <= this.gate) this.held = null; this.cand = null; }
        else if (m === this.held) this.cand = null;
        else if (this.cand && this.cand.midi === m) {
          if (++this.cand.n === 3) {
            const on = this.cand.abs;
            this.held = m;
            // If a pick-style onset already caught this note, the duplicate is
            // dropped when the two are analysed (see "same note twice" below).
            this.pending.push(on); this.sure.add(on); this.pending.sort((x, y) => x - y);
          }
        } else this.cand = { midi: m, n: 1, abs: endAbs - (this.pitchLag ?? 1024) };
      }

      // (b) Analyse picks that now have enough sound after them.
      const gapPre = Math.round(0.005 * sampleRate), gapPost = Math.round(0.008 * sampleRate);
      while (this.pending.length && this.pending[0] + gapPost + this.win <= endAbs) {
        const on = this.pending.shift();
        const sure = this.sure.delete(on), heldThen = this.heldAt.get(on);
        this.heldAt.delete(on);
        const pre = toIdx(on - gapPre - this.win), post = toIdx(on + gapPost);
        if (pre < 0) continue;                            // buffer too short; skip
        const { midi, scores, grew } = bestNote(buf, pre, post, this.win, sampleRate, this.noteOpts);
        if (scores[midi] < 1e-4) continue;                 // nothing really new: a knock, not a note
        // pitchOnsets: a "pick" that turns out to be the note already being held,
        // with no break in the sound, is just the reeds' natural wobble.
        if (this.pitchOnsets && !sure && heldThen !== undefined && midi === heldThen) continue;
        // pitchOnsets: same note twice within 0.1 s is one note found two ways.
        if (this.pitchOnsets && this.lastEv && on - this.lastEv.abs < 0.1 * sampleRate && this.lastEv.midi === midi) continue;
        this.lastEv = { abs: on, midi };
        events.push({ midi, name: noteName(midi), time: on / sampleRate, scores, grew });
      }

      // (c) Tuner reading for the display (skipped when needPitch is false).
      let pitch = null;
      if (this.needPitch && level > this.gate) {
        const p = detectPitch(buf.subarray(buf.length - 2048), sampleRate);
        if (p) {
          const mf = freqToMidi(p.freq), midi = Math.round(mf);
          pitch = { freq: p.freq, midi, cents: Math.round((mf - midi) * 100), name: noteName(midi) };
        }
      }
      return { level, pitch, event: events.length ? events[events.length - 1] : null, events };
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
    return (event.grew[event.midi] > 0 && (event.grew[expected] || 0) >= ratio * event.grew[event.midi]) ||
           (event.scores[event.midi] > 0 && (event.scores[expected] || 0) >= ratio * event.scores[event.midi]);
  }

  const api = { detectPitch, bestNote, matches, NoteListener, rms, freqToMidi, midiToFreq, noteName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradPitch = api;
})(typeof window !== 'undefined' ? window : globalThis);
