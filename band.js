// band.js: a small session band + dreadnought Karplus-Strong acoustic guitar,
// synthesised live in the browser with shared filter chains and a lightweight
// 0.6-second Web Audio lookahead scheduler (keeps active node count tiny even
// on long multi-tune Session Sets while maintaining sample-accurate timing).
(function (root) {
  'use strict';
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

  function chordTones(name) {
    const m = /^([A-G][#b]?)(m(?!aj))?(7)?/.exec(name) || [0, 'C'];
    const root = PC[m[1]];
    const tones = [0, m[2] ? 3 : 4, 7];
    if (m[3]) tones.push(10);
    return { root, tones: tones.map(t => (root + t) % 12) };
  }
  const inRange = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;

  // ---- Offline biquad filter (RBJ Audio EQ Cookbook) for baking dreadnought
  // guitar body resonances directly into each cached string buffer.
  function applyBiquad(samples, sr, type, freq, Q, gainDb = 0) {
    const w0 = 2 * Math.PI * freq / sr;
    const cosw = Math.cos(w0), sinw = Math.sin(w0);
    const alpha = sinw / (2 * Q);
    const A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'peaking') {
      b0 = 1 + alpha * A; b1 = -2 * cosw; b2 = 1 - alpha * A;
      a0 = 1 + alpha / A; a1 = -2 * cosw; a2 = 1 - alpha / A;
    } else if (type === 'lowpass') {
      b0 = (1 - cosw) / 2; b1 = 1 - cosw; b2 = (1 - cosw) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else if (type === 'highpass') {
      b0 = (1 + cosw) / 2; b1 = -(1 + cosw); b2 = (1 + cosw) / 2;
      a0 = 1 + alpha; a1 = -2 * cosw; a2 = 1 - alpha;
    } else return;
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const x0 = samples[i];
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      samples[i] = y0;
    }
  }

  // ---- Extended Karplus-Strong acoustic dreadnought guitar synthesis (cached per pitch).
  const pluckCache = new WeakMap();
  function getPluckBuffer(ctx, midi) {
    let map = pluckCache.get(ctx);
    if (!map) { map = new Map(); pluckCache.set(ctx, map); }
    if (map.has(midi)) return map.get(midi);

    const sr = ctx.sampleRate;
    const len = Math.round(sr * 1.6);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const freq = mtof(midi);
    const isWound = midi < 56;

    let seed = (midi * 2654435761 + 17) >>> 0 || 1;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };

    const modes = [
      { detune: 1.0,    decay: midi < 52 ? 0.9978 : midi < 64 ? 0.9968 : 0.9956, blend: 0.48, gain: 0.72 },
      { detune: 1.0005, decay: midi < 52 ? 0.9986 : midi < 64 ? 0.9978 : 0.9968, blend: 0.38, gain: 0.34 }
    ];
    for (const mode of modes) {
      const f = freq * mode.detune;
      const exactP = sr / f - mode.blend;
      const N = Math.max(4, Math.floor(exactP));
      const frac = exactP - N;
      const ring = new Float32Array(N + 2);

      const lpCoef = isWound ? 0.62 : 0.48;
      let lp = 0;
      for (let k = 0; k < N; k++) { lp = lp * lpCoef + rand() * (1 - lpCoef); ring[k] = lp; }
      const pickPos = Math.max(1, Math.round(N * 0.19));
      const tmp = ring.slice();
      for (let k = 0; k < N; k++) ring[k] = tmp[k] - 0.55 * tmp[(k + pickPos) % N];
      let mean = 0; for (let k = 0; k < N; k++) mean += ring[k]; mean /= N;
      let e = 0; for (let k = 0; k < N; k++) { ring[k] -= mean; e += ring[k] * ring[k]; }
      const norm = 0.72 / Math.sqrt(e / N + 1e-12);
      for (let k = 0; k < N; k++) ring[k] *= norm;

      let p = 0;
      const b1 = mode.blend, b0 = 1 - b1;
      for (let i = 0; i < len; i++) {
        const p1 = (p + 1) % N;
        const p2 = (p + 2) % N;
        const s0 = ring[p], s1 = ring[p1], s2 = ring[p2];
        const x0 = s0 + frac * (s1 - s0);
        const x1 = s1 + frac * (s2 - s1);
        ring[p] = mode.decay * (b0 * x0 + b1 * x1);
        out[i] += x0 * mode.gain;
        p = p1;
      }
    }

    // Subtle plectrum click + woody top-plate knock.
    const thumpN = Math.min(len, Math.round(sr * 0.018));
    for (let i = 0; i < thumpN; i++) {
      const t = i / sr;
      out[i] += Math.sin(2 * Math.PI * 108 * t) * Math.exp(-t * 170) * 0.09 + rand() * Math.exp(-t * 950) * 0.055;
    }

    // Baked dreadnought acoustic guitar body EQ.
    applyBiquad(out, sr, 'highpass', 72, 0.707);
    applyBiquad(out, sr, 'peaking', 102, 3.6, 5.5);
    applyBiquad(out, sr, 'peaking', 208, 3.0, 4.2);
    applyBiquad(out, sr, 'peaking', 640, 1.3, -3.8);
    applyBiquad(out, sr, 'peaking', 2600, 1.4, 2.2);
    applyBiquad(out, sr, 'lowpass', isWound ? 4600 : 5400, 0.75);

    let peak = 0;
    for (let i = 0; i < len; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; }
    const scale = peak > 0.92 ? 0.92 / peak : 1;
    const ramp = Math.max(1, Math.round(sr * 0.0012));
    for (let i = 0; i < len; i++) out[i] = out[i] * scale * (i < ramp ? i / ramp : 1);

    map.set(midi, buf);
    return buf;
  }

  function pluck(ctx, dest, midi, time, dur = 0.35, gainVal = 0.62) {
    const src = ctx.createBufferSource();
    src.buffer = getPluckBuffer(ctx, midi);
    const g = ctx.createGain();
    const hold = Math.max(0.22, Math.min(dur, 1.15));
    const stopAt = Math.max(time + hold + 0.06, Math.min(time + hold + 0.65, time + 1.55));
    g.gain.setValueAtTime(gainVal, time);
    g.gain.setValueAtTime(gainVal, time + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, stopAt);
    src.connect(g); g.connect(dest);
    src.start(time);
    src.stop(stopAt + 0.04);
    return { src, gain: g, gainVal, startTime: time, holdEnd: time + hold, stopAt };
  }

  // ---- Subtle wooden-parlour room reverb impulse (cached per AudioContext).
  const irCache = new WeakMap();
  function getRoomIR(ctx) {
    if (irCache.has(ctx)) return irCache.get(ctx);
    const sr = ctx.sampleRate;
    const len = Math.round(sr * 0.5);
    const ir = ctx.createBuffer(2, len, sr);
    let seed = 1337;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 3.2);
        lp = lp * 0.72 + rand() * 0.28;
        d[i] = lp * env * 0.62;
      }
    }
    irCache.set(ctx, ir);
    return ir;
  }

  function warm(ctx, midis = []) {
    try { getRoomIR(ctx); } catch (e) {}
    const seen = new Set();
    for (const m of midis) {
      if (seen.has(m)) continue;
      seen.add(m);
      getPluckBuffer(ctx, m);
    }
  }

  function create(ctx, out, mix) {
    const master = ctx.createGain();
    master.gain.value = 0.82;
    master.connect(out);

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.2;
    try {
      const conv = ctx.createConvolver();
      conv.buffer = getRoomIR(ctx);
      reverbSend.connect(conv);
      conv.connect(master);
    } catch (e) {}

    const tracks = {};
    for (const k of ['drum', 'chords', 'melody', 'crowd', 'click']) {
      const g = ctx.createGain();
      g.gain.value = mix[k] ?? 0.7;
      g.connect(master);
      if (k === 'melody' || k === 'chords') g.connect(reverbSend);
      tracks[k] = g;
    }
    const setVolume = (k, v) => tracks[k].gain.setTargetAtTime(v, ctx.currentTime, 0.05);

    // ---- Shared track filter chains (ONLY 8 BiquadFilters total for the whole band,
    // instead of spawning thousands of per-note filters that overload the audio thread!).
    const drumNoiseLP = ctx.createBiquadFilter();
    drumNoiseLP.type = 'lowpass'; drumNoiseLP.frequency.value = 340;
    drumNoiseLP.connect(tracks.drum);

    const padLP = ctx.createBiquadFilter();
    padLP.type = 'lowpass'; padLP.frequency.value = 980; padLP.Q.value = 0.4;
    padLP.connect(tracks.chords);

    const bassLP = ctx.createBiquadFilter();
    bassLP.type = 'lowpass'; bassLP.frequency.value = 380;
    bassLP.connect(tracks.chords);

    const fiddleBody = ctx.createBiquadFilter();
    fiddleBody.type = 'peaking'; fiddleBody.frequency.value = 480; fiddleBody.Q.value = 1.5; fiddleBody.gain.value = 4.5;
    const fiddleBridge = ctx.createBiquadFilter();
    fiddleBridge.type = 'peaking'; fiddleBridge.frequency.value = 2300; fiddleBridge.Q.value = 1.8; fiddleBridge.gain.value = 3;
    const fiddleLP = ctx.createBiquadFilter();
    fiddleLP.type = 'lowpass'; fiddleLP.frequency.value = 3100; fiddleLP.Q.value = 0.7;
    fiddleBody.connect(fiddleBridge); fiddleBridge.connect(fiddleLP); fiddleLP.connect(tracks.melody);

    const bowBP = ctx.createBiquadFilter();
    bowBP.type = 'bandpass'; bowBP.frequency.value = 1800; bowBP.Q.value = 1.4;
    bowBP.connect(fiddleBody);

    const crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.18;
    crowdGain.connect(tracks.crowd);
    const footLP = ctx.createBiquadFilter();
    footLP.type = 'lowpass'; footLP.frequency.value = 220;
    footLP.connect(crowdGain);

    // Reused white noise buffer.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

    function env(g, t, peak, att, dec) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    }

    // ---- Bodhrán
    function drum(t, strength, sd = 0.25) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const top = strength > 0.7 ? 112 : 145;
      const dec = strength > 0.7 ? Math.min(0.2, Math.max(0.09, sd * 0.95)) : Math.min(0.11, Math.max(0.05, sd * 0.45));
      o.frequency.setValueAtTime(top, t);
      o.frequency.exponentialRampToValueAtTime(top * 0.5, t + Math.min(0.1, dec));
      env(g, t, 0.9 * strength, 0.005, dec);
      o.connect(g); g.connect(tracks.drum);
      o.start(t); o.stop(t + dec + 0.06);
      const n = ctx.createBufferSource(), ng = ctx.createGain();
      n.buffer = noise;
      const nDec = Math.min(0.07, dec * 0.55);
      env(ng, t, 0.24 * strength, 0.006, nDec);
      n.connect(ng); ng.connect(drumNoiseLP);
      n.start(t, Math.random()); n.stop(t + nDec + 0.04);
    }

    // ---- Chord pad
    function pad(chord, t0, t1, transpose = 0) {
      const { tones } = chordTones(chord);
      const g = ctx.createGain();
      const att = Math.min(0.28, Math.max(0.05, (t1 - t0) * 0.35));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + att);
      g.gain.setValueAtTime(0.11, Math.max(t0 + att, t1 - 0.05));
      g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.35);
      g.connect(padLP);
      tones.forEach(pc => {
        const tpc = (pc + transpose + 120) % 12;
        for (const det of [-6, 6]) {
          const o = ctx.createOscillator();
          o.type = 'triangle'; o.frequency.value = mtof(inRange(tpc, 50)); o.detune.value = det;
          o.connect(g); o.start(t0); o.stop(t1 + 0.4);
        }
      });
    }

    // ---- Bass
    function bass(midi, t, dur) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = mtof(midi);
      env(g, t, 0.46, 0.025, Math.max(0.2, dur));
      o.connect(g); g.connect(bassLP);
      o.start(t); o.stop(t + dur + 0.35);
    }

    // ---- Formant fiddle lead (routes through shared violin-body filter chain)
    function lead(midi, t, dur) {
      const g = ctx.createGain();
      const len = Math.max(0.1, dur * 0.92);
      const att = Math.min(0.016, len * 0.2);
      const holdEnd = Math.max(t + att + 0.005, t + len - 0.024);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.15, t + att);
      g.gain.setValueAtTime(0.15, holdEnd);
      g.gain.exponentialRampToValueAtTime(0.0001, holdEnd + 0.055);
      g.connect(fiddleBody);

      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 5.4;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(len > 0.26 ? 11 : 0, t + Math.min(0.2, len));
      lfo.connect(depth);

      [['sawtooth', -3, 0.44], ['triangle', 4, 0.72]].forEach(([type, det, amp]) => {
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = type; o.frequency.value = mtof(midi + 12); o.detune.value = det;
        og.gain.value = amp;
        depth.connect(o.detune);
        o.connect(og); og.connect(g);
        o.start(t); o.stop(holdEnd + 0.07);
      });
      const bow = ctx.createBufferSource(), bg = ctx.createGain();
      bow.buffer = noise;
      env(bg, t, 0.022, 0.005, 0.022);
      bow.connect(bg); bg.connect(bowBP);
      bow.start(t, Math.random()); bow.stop(t + 0.04);

      lfo.start(t); lfo.stop(holdEnd + 0.07);
    }

    // ---- Acoustic guitar pluck with smooth, spike-free per-string damping
    const activeStrings = [null, null, null, null, null, null];
    const guitarBus = ctx.createGain();
    guitarBus.gain.value = 1;
    guitarBus.connect(master);
    guitarBus.connect(reverbSend);
    function guitar(midi, t, dur, gainVal = 0.72, si = null) {
      if (si !== null && si >= 0 && si < 6 && activeStrings[si]) {
        const prev = activeStrings[si];
        if (t > prev.startTime + 0.005 && t < prev.stopAt) {
          const curGain = t <= prev.holdEnd
            ? prev.gainVal
            : prev.gainVal * Math.pow(0.0001 / prev.gainVal, (t - prev.holdEnd) / Math.max(0.001, prev.stopAt - prev.holdEnd));
          try {
            prev.gain.gain.cancelScheduledValues(t);
            prev.gain.gain.setValueAtTime(Math.max(0.0001, curGain), t);
            prev.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
          } catch (e) {}
        }
      }
      const voice = pluck(ctx, guitarBus, midi, t, dur, gainVal);
      if (si !== null && si >= 0 && si < 6) activeStrings[si] = voice;
    }

    // ---- Kitchen-floor foot-taps + milestone cheers
    function footTap(t, accent) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(accent ? 88 : 74, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.06);
      env(g, t, accent ? 0.55 : 0.32, 0.008, 0.075);
      o.connect(g); g.connect(crowdGain);
      o.start(t); o.stop(t + 0.11);
      const n = ctx.createBufferSource(), ng = ctx.createGain();
      n.buffer = noise;
      env(ng, t, accent ? 0.22 : 0.12, 0.006, 0.045);
      n.connect(ng); ng.connect(footLP);
      n.start(t, Math.random()); n.stop(t + 0.07);
    }
    function crowdMood(level) {
      const tapLevel = level <= 0.43 ? 0.18 : Math.min(0.95, 0.35 + (level - 0.42) * 1.4);
      crowdGain.gain.setTargetAtTime(tapLevel, ctx.currentTime, 0.25);
    }
    function crowdDip() {
      const now = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setTargetAtTime(0.05, now, 0.06);
      crowdGain.gain.setTargetAtTime(0.18, now + 0.8, 0.35);
    }
    function cheer(big = 1) {
      const now = ctx.currentTime;
      [0, 0.08, 0.17].forEach((delay, idx) => {
        const t = now + delay;
        const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        n.buffer = noise; n.loop = true;
        bp.type = 'bandpass'; bp.frequency.value = 700 + idx * 320; bp.Q.value = 1.1;
        const peak = (0.22 - idx * 0.03) * Math.min(1.5, big);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22 + 0.9 * Math.min(1.4, big));
        n.connect(bp); bp.connect(g); g.connect(tracks.crowd);
        n.start(t, Math.random()); n.stop(t + 1.3 * Math.min(1.4, big));
      });
    }

    // ---- Metronome tick
    function click(t, accent) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = accent ? 3600 : 3100;
      env(g, t, accent ? 0.35 : 0.2, 0.002, 0.03);
      o.connect(g); g.connect(tracks.click); o.start(t); o.stop(t + 0.05);
    }

    // ---- Lightweight 0.6 s lookahead scheduler (Chris Wilson two-clock pattern):
    // builds tiny JS event arrays upfront (<1 ms) and dispatches Web Audio nodes
    // only 0.6 s ahead on a 50 ms interval, so active node count stays ~15–25
    // regardless of tune/medley length while keeping sample-accurate 0 ms timing!
    let schedTimer = null;
    let stopped = false;

    // Most plans have one speed throughout. A set that mixes rhythms passes
    // `sections` instead: one entry per tune, each with its own beat pattern.
    function schedule(plan) {
      if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
      const { begin } = plan;
      const sections = plan.sections || [{ slot: 0, sd: plan.sd, slotsPerBeat: plan.slotsPerBeat, beatsPerBar: plan.beatsPerBar, swing: !!plan.swing }];
      const map = tempoMap(sections);
      const transpose = plan.transpose || 0;
      const startSlot = plan.startSlot || 0;
      const first = map.sectionAt(startSlot);      // the count-in uses this section's beat
      const countInBeats = plan.countInBeats ?? first.beatsPerBar;
      const firstBeatLen = first.sd * first.slotsPerBeat;
      const startSec = map.secAt(startSlot);
      const timeAt = s => begin + map.secAt(s) - startSec;

      const drumEvs = [];
      const bassEvs = [];
      const footEvs = [];
      const padEvs = [];
      const clickEvs = [];
      const demoEvs = [];

      for (let i = countInBeats; i >= 1; i--) drumEvs.push({ t: begin - i * firstBeatLen, str: 0.55, sd: first.sd });

      const spans = [];
      let slot = 0, current = null;
      plan.bars.forEach(b => {
        (b.chords || []).forEach(([s, name]) => {
          const t = timeAt(slot + s);
          if (current) current.t1 = t;
          current = { name, t0: t, t1: null };
          spans.push(current);
        });
        slot += b.slots;
      });
      const end = timeAt(slot);
      if (current) current.t1 = end;
      spans.forEach(sp => {
        if (sp.t1 <= begin + 0.001) return;
        padEvs.push({ t: Math.max(begin, sp.t0), t1: sp.t1, name: sp.name });
      });

      if (plan.withClicks) {
        for (let i = countInBeats; i >= 1; i--) {
          const bIdx = Math.round((startSlot - first.slot) / first.slotsPerBeat) - i;
          clickEvs.push({ t: begin - i * firstBeatLen, accent: ((bIdx % first.beatsPerBar) + first.beatsPerBar) % first.beatsPerBar === 0 });
        }
      }

      // Bass, foot-taps, bodhrán and clicks, one section at a time. Beats are
      // counted from the start of the section, so every tune starts on a "1".
      sections.forEach((sec, k) => {
        const { sd, slotsPerBeat, beatsPerBar, swing } = sec;
        const secEnd = k + 1 < sections.length ? sections[k + 1].slot : slot;
        const from = Math.max(0, startSlot - sec.slot), len = secEnd - sec.slot;
        const beat = sd * slotsPerBeat;
        const fastCutTime = beatsPerBar === 4 && slotsPerBeat === 2 && beat < 0.48;

        for (let b = Math.ceil(from / slotsPerBeat - 0.001); b * slotsPerBeat < len - 0.001; b++) {
          const beatInBar = b % beatsPerBar;
          const t = timeAt(sec.slot + b * slotsPerBeat);
          if (plan.withClicks) clickEvs.push({ t, accent: beatInBar === 0 });
          if (fastCutTime && beatInBar % 2 === 1) continue;
          const sp = spans.find(s => t >= s.t0 - 0.001 && t < s.t1 - 0.001);
          if (sp) {
            const { root } = chordTones(sp.name);
            const pc = (((beatInBar === 0 ? root : (root + 7) % 12) + transpose + 120) % 12);
            bassEvs.push({ t, midi: inRange(pc, 36), dur: fastCutTime ? beat * 1.8 : beat * 0.9 });
          }
          footEvs.push({ t, accent: beatInBar === 0 });
        }

        for (let s = Math.ceil(from - 0.001); s < len; s++) {
          const inBeat = s % slotsPerBeat;
          const beatNo = Math.floor(s / slotsPerBeat) % beatsPerBar;
          const swungS = (swing && slotsPerBeat === 2 && inBeat === 1) ? s + 0.24 : s;
          const t = timeAt(sec.slot + swungS);
          if (t < begin - 0.001) continue;
          const str = fastCutTime
            ? (inBeat === 0 ? (beatNo === 0 ? 1 : beatNo === 2 ? 0.85 : 0.42) : 0.22)
            : (inBeat === 0 ? (beatNo === 0 ? 1 : 0.8) : 0.35);
          drumEvs.push({ t, str, sd });
        }
      });
      if (plan.withClicks) clickEvs.push({ t: end, accent: true });

      // Optional demo guitar + fiddle notes (booked on the exact same lookahead pump).
      if (plan.demoNotes && plan.demoNotes.length) {
        for (const n of plan.demoNotes) {
          if (n.due >= begin - 0.005) demoEvs.push({ t: n.due, midi: n.midi, len: n.len, si: n.si });
        }
      }

      // Final cadence hit.
      const lastRoot = ((chordTones(spans.length ? spans[spans.length - 1].name : 'A').root) + transpose + 120) % 12;
      drumEvs.push({ t: end, str: 1, sd: Math.max(sections[sections.length - 1].sd, 0.25) });
      footEvs.push({ t: end, accent: true });
      bassEvs.push({ t: end, midi: inRange(lastRoot, 36), dur: 1.2 });
      if (spans.length) padEvs.push({ t: end, t1: end + 1.2, name: spans[spans.length - 1].name });

      let di = 0, bi = 0, fi = 0, pi = 0, ci = 0, mi = 0;
      const LOOK = 0.65;
      function pump() {
        if (stopped) return;
        const now = ctx.currentTime;
        const horizon = now + LOOK;
        const minT = now - 0.02;
        while (di < drumEvs.length && drumEvs[di].t <= horizon) {
          const e = drumEvs[di++];
          if (e.t >= minT) drum(Math.max(now + 0.002, e.t), e.str, e.sd);
        }
        while (bi < bassEvs.length && bassEvs[bi].t <= horizon) {
          const e = bassEvs[bi++];
          if (e.t >= minT) bass(e.midi, Math.max(now + 0.002, e.t), e.dur);
        }
        while (fi < footEvs.length && footEvs[fi].t <= horizon) {
          const e = footEvs[fi++];
          if (e.t >= minT) footTap(Math.max(now + 0.002, e.t), e.accent);
        }
        while (pi < padEvs.length && padEvs[pi].t <= horizon) {
          const e = padEvs[pi++];
          if (e.t1 > now + 0.01) pad(e.name, Math.max(now + 0.002, e.t), e.t1, transpose);
        }
        while (ci < clickEvs.length && clickEvs[ci].t <= horizon) {
          const e = clickEvs[ci++];
          if (e.t >= minT) click(Math.max(now + 0.002, e.t), e.accent);
        }
        while (mi < demoEvs.length && demoEvs[mi].t <= horizon) {
          const e = demoEvs[mi++];
          if (e.t >= minT) {
            const t = Math.max(now + 0.002, e.t);
            guitar(e.midi, t, e.len, 0.72, e.si);
            lead(e.midi, t, e.len);
          }
        }
        if (di >= drumEvs.length && bi >= bassEvs.length && fi >= footEvs.length &&
            pi >= padEvs.length && ci >= clickEvs.length && mi >= demoEvs.length) {
          clearInterval(schedTimer); schedTimer = null;
        }
      }
      pump();
      schedTimer = setInterval(pump, 50);
      return end;
    }

    function stop() {
      stopped = true;
      if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
      setTimeout(() => { try { master.disconnect(); } catch (e) {} }, 260);
    }

    return { schedule, lead, guitar, click, crowdMood, crowdDip, cheer, setVolume, stop, tracks };
  }

  // tempoMap: converts between "slots" (positions in the music) and seconds
  // when the speed changes along the way, as in a jig followed by a reel.
  // Each section says which slot it starts on and how long one slot lasts (sd).
  function tempoMap(sections) {
    const starts = [0];                    // seconds at which each section begins
    for (let k = 1; k < sections.length; k++) {
      starts.push(starts[k - 1] + (sections[k].slot - sections[k - 1].slot) * sections[k - 1].sd);
    }
    // The last section that has begun at x, looking in `list`.
    const indexAt = (list, x) => { let k = list.length - 1; while (k > 0 && x < list[k] - 1e-9) k--; return k; };
    const slots = sections.map(s => s.slot);
    return {
      sectionAt: slot => sections[indexAt(slots, slot)],
      secAt: slot => { const k = indexAt(slots, slot); return starts[k] + (slot - slots[k]) * sections[k].sd; },
      slotAt: sec => { const k = indexAt(starts, sec); return slots[k] + (sec - starts[k]) / sections[k].sd; }
    };
  }

  const api = { create, tempoMap, chordTones, pluck, warm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradBand = api;
})(typeof window !== 'undefined' ? window : globalThis);
