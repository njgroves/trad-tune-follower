// band.js: a small session band, synthesised live in the browser.
//
// Nothing here is a recording: every sound is built from oscillators (pure
// tones) and noise, shaped by "envelopes" (how fast a sound swells and fades).
// The Web Audio clock lets us book every sound in advance at an exact time,
// so the band stays locked to the highway.
//
// Tracks, each with its own volume (a "gain" node):
//   drum    a bodhrán: a deep thump on the beat, lighter taps between
//   chords  a soft pad (like an accordion held under the tune) plus bass notes
//   melody  a fiddle-ish lead that plays the tune
//   crowd   a kitchen-party murmur that swells with your streak
//   click   the metronome
//
// Why it won't fool the microphone (on laptop speakers):
//   The note detector only wakes up on a sharp "pick" sound. The drum is all
//   low thump with soft edges, and the pad and bass fade in gently, so none of
//   them look like a pick. The crowd is a steady hiss. The clicks are pitched
//   far above any guitar note. The fiddle is the only one that could be
//   mistaken for you, so game.js handles it (see "melody" there).
(function (root) {
  'use strict';
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

  // "E7" -> root E, notes E G# B D. "Em" -> E G B. Returns semitones above C.
  function chordTones(name) {
    const m = /^([A-G][#b]?)(m(?!aj))?(7)?/.exec(name) || [0, 'C'];
    const root = PC[m[1]];
    const tones = [0, m[2] ? 3 : 4, 7];
    if (m[3]) tones.push(10);
    return { root, tones: tones.map(t => (root + t) % 12) };
  }
  // Place a pitch class in a given MIDI range (e.g. 48..59 = the octave below middle C).
  const inRange = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;

  function create(ctx, out, mix) {
    const master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(out);
    const tracks = {};
    for (const k of ['drum', 'chords', 'melody', 'crowd', 'click']) {
      const g = ctx.createGain();
      g.gain.value = mix[k] ?? 0.7;
      g.connect(master);
      tracks[k] = g;
    }
    const setVolume = (k, v) => tracks[k].gain.setTargetAtTime(v, ctx.currentTime, 0.05);

    // A short buffer of random noise, reused by the drum and the crowd.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

    // Envelope helper: silence -> peak in `att` seconds -> fade over `dec` seconds.
    function env(g, t, peak, att, dec) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    }

    // ---- Bodhrán: a tone that drops in pitch (that's what makes a "thump"),
    // plus a breath of low noise for the skin. Strong = the main beat.
    function drum(t, strength) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const top = strength > 0.7 ? 110 : 140;
      o.frequency.setValueAtTime(top, t);
      o.frequency.exponentialRampToValueAtTime(top * 0.5, t + 0.12);
      env(g, t, 0.9 * strength, 0.006, 0.22);
      o.connect(g); g.connect(tracks.drum);
      o.start(t); o.stop(t + 0.3);
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = noise; f.type = 'lowpass'; f.frequency.value = 350;
      env(ng, t, 0.25 * strength, 0.008, 0.08);
      n.connect(f); f.connect(ng); ng.connect(tracks.drum);
      n.start(t, Math.random()); n.stop(t + 0.12);
    }

    // ---- Chord pad: each chord note on two slightly detuned triangle waves
    // (the detune makes it shimmer like reeds), softened by a low-pass filter
    // and faded in over a quarter second so it never sounds like a pick.
    // (Triangle rather than sawtooth: fewer high harmonics, so it's "dull"
    // enough that the pick detector ignores it.)
    function pad(chord, t0, t1) {
      const { tones } = chordTones(chord);
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 1100; f.Q.value = 0.3;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.12, t0 + 0.3);
      g.gain.setValueAtTime(0.12, Math.max(t0 + 0.3, t1 - 0.05));
      g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.35);
      f.connect(g); g.connect(tracks.chords);
      tones.forEach(pc => {
        for (const det of [-7, 7]) {
          const o = ctx.createOscillator();
          o.type = 'triangle'; o.frequency.value = mtof(inRange(pc, 50)); o.detune.value = det;
          o.connect(f); o.start(t0); o.stop(t1 + 0.4);
        }
      });
    }
    // ---- Bass: the chord's root (or fifth) on the strong beats, round and soft.
    function bass(midi, t, dur) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'triangle'; o.frequency.value = mtof(midi);
      f.type = 'lowpass'; f.frequency.value = 400;
      env(g, t, 0.45, 0.03, Math.max(0.2, dur));
      o.connect(f); f.connect(g); g.connect(tracks.chords);
      o.start(t); o.stop(t + dur + 0.4);
    }

    // ---- Lead "fiddle": two sawtooth waves through a filter, a bowed swell
    // rather than a pluck, and vibrato (a gentle wobble in pitch) that comes
    // in after a moment, like a player leaning into a long note.
    function lead(midi, t, dur) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 2600; f.Q.value = 1.2;
      const len = Math.max(0.12, dur * 0.95);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
      g.gain.setValueAtTime(0.16, t + len - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.06);
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(len > 0.3 ? 12 : 0, t + Math.min(0.25, len));
      lfo.connect(depth);
      for (const det of [-4, 4]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = mtof(midi + 12); o.detune.value = det;  // fiddles play an octave above guitar
        depth.connect(o.detune);
        o.connect(f); o.start(t); o.stop(t + len + 0.1);
      }
      lfo.start(t); lfo.stop(t + len + 0.1);
      f.connect(g); g.connect(tracks.melody);
    }

    // ---- Crowd: looping noise shaped to sound like a room full of chatter,
    // with a slow wobble. Its level follows how well you're doing.
    const crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.0001;
    crowdGain.connect(tracks.crowd);
    let crowdSrc = null, mood = 0.3;
    function crowdStart(t) {
      crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = noise; crowdSrc.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.6;
      const wob = ctx.createOscillator(), wg = ctx.createGain(), base = ctx.createGain();
      wob.frequency.value = 0.35; wg.gain.value = 0.25; base.gain.value = 0.6;
      wob.connect(wg); wg.connect(base.gain);
      crowdSrc.connect(bp); bp.connect(base); base.connect(crowdGain);
      crowdSrc.start(t); wob.start(t);
      crowdGain.gain.setTargetAtTime(mood, t, 0.8);
    }
    function crowdMood(level) { mood = level; crowdGain.gain.setTargetAtTime(level, ctx.currentTime, 0.4); }
    function crowdDip() {
      const now = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setTargetAtTime(mood * 0.25, now, 0.08);
      crowdGain.gain.setTargetAtTime(mood, now + 1.2, 0.5);
    }
    // A cheer: a brighter burst of noise that swells up and dies away.
    function cheer(big = 1) {
      const t = ctx.currentTime, n = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noise; n.loop = true;
      hp.type = 'bandpass'; hp.frequency.value = 1400; hp.Q.value = 0.5;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5 * big, t + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35 + 1.6 * big);
      n.connect(hp); hp.connect(g); g.connect(tracks.crowd);
      n.start(t, Math.random()); n.stop(t + 2.2 * big);
    }

    // ---- Metronome tick: very high and very short (see top of file).
    function click(t, accent) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = accent ? 3600 : 3100;
      env(g, t, accent ? 0.35 : 0.2, 0.002, 0.03);
      o.connect(g); g.connect(tracks.click); o.start(t); o.stop(t + 0.05);
    }

    // ---- Book the whole backing for a run in one go.
    // plan: { begin (seconds), sd (seconds per slot), slotsPerBeat, beatsPerBar,
    //         bars: [{ slots, chords: [[slot, name], ...] }] }
    function schedule(plan) {
      const { begin, sd, slotsPerBeat, beatsPerBar } = plan;
      const beat = sd * slotsPerBeat;
      crowdStart(Math.max(ctx.currentTime, begin - beat * beatsPerBar - 1));
      // Count-in: one bar of clicks and drum.
      for (let i = beatsPerBar; i >= 1; i--) drum(begin - i * beat, 0.5);
      // Work out each chord's start and end time, carrying a chord over until the next one.
      const spans = [];
      let slot = 0, current = null;
      plan.bars.forEach(b => {
        b.chords.forEach(([s, name]) => {
          const t = begin + (slot + s) * sd;
          if (current) current.t1 = t;
          current = { name, t0: t, t1: null };
          spans.push(current);
        });
        slot += b.slots;
      });
      const end = begin + slot * sd;
      if (current) current.t1 = end;
      spans.forEach(sp => pad(sp.name, sp.t0, sp.t1));
      // Bass: chord root on beat 1, fifth on the other beats ("boom ... boom").
      for (let b = 0; b * beat < slot * sd - 0.001; b++) {
        const t = begin + b * beat;
        const sp = spans.find(s => t >= s.t0 - 0.001 && t < s.t1 - 0.001);
        if (!sp) continue;
        const { root } = chordTones(sp.name);
        const midi = inRange(b % beatsPerBar === 0 ? root : (root + 7) % 12, 36);
        bass(midi, t, beat * 0.9);
      }
      // Bodhrán pattern: for a reel or polka (2 slots per beat) "DUM-ta",
      // for a jig (3 slots per beat) "DUM-ta-ta". Bar's first beat is strongest.
      for (let s = 0; s < slot; s++) {
        const t = begin + s * sd, inBeat = s % slotsPerBeat, beatNo = Math.floor(s / slotsPerBeat) % beatsPerBar;
        drum(t, inBeat === 0 ? (beatNo === 0 ? 1 : 0.8) : 0.35);
      }
      // Final hit to end on.
      drum(end, 1); bass(inRange(chordTones(spans.length ? spans[spans.length - 1].name : 'A').root, 36), end, 1.2);
      if (spans.length) pad(spans[spans.length - 1].name, end, end + 1.2);
      return end;
    }

    function stop() {
      try { if (crowdSrc) crowdSrc.stop(); } catch (e) {}
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      setTimeout(() => { try { master.disconnect(); } catch (e) {} }, 300);
    }

    return { schedule, lead, click, crowdMood, crowdDip, cheer, setVolume, stop, tracks };
  }

  const api = { create, chordTones };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradBand = api;
})(typeof window !== 'undefined' ? window : globalThis);
