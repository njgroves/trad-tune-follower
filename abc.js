// abc.js: reads tunes written in ABC notation (the plain-text music format
// used by The Session and most online trad collections) and turns them into
// the same bars-of-notes the rest of the app uses.
//
// ABC in 30 seconds:
//   X:1 / T:Title / M:6/8 (time signature) / L:1/8 (the basic note length) / K:G (key)
//   then the tune:  |:GAG GAB|ABA ABd|...:|
//   Letters are notes: C D E F G A B is the octave from middle C, c d e f g a b
//   the octave above; ' raises an octave, , lowers one. A number after a note
//   multiplies its length (A2 = twice as long), / halves it (A/ = half).
//   ^ is sharp, _ is flat, = is natural. "G" in quotes is a chord name.
//   |: and :| mark repeats; [1 and [2 mark first and second endings.
//
// Guitar music is written an octave above how it sounds, so the "A" on a
// fiddle tune becomes the A on the G string, 2nd fret.
(function (root) {
  'use strict';

  const OPEN = { e: 64, B: 59, G: 55, D: 50, A: 45, E: 40 };
  const ORDER = ['e', 'B', 'G', 'D', 'A', 'E'];
  const TUNINGS = {
    standard: { id: 'standard', name: 'Standard (EADGBE)', open: [64, 59, 55, 50, 45, 40], labels: ['e', 'B', 'G', 'D', 'A', 'E'] },
    dropd:    { id: 'dropd',    name: 'Drop D (DADGBE)',   open: [64, 59, 55, 50, 45, 38], labels: ['e', 'B', 'G', 'D', 'A', 'D'] },
    dadgad:   { id: 'dadgad',   name: 'DADGAD',            open: [62, 57, 55, 50, 45, 38], labels: ['d', 'A', 'G', 'D', 'A', 'D'] }
  };
  const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHARPS = 'FCGDAEB', FLATS = 'BEADGCF';
  const MODE = { '': 0, maj: 0, ion: 0, m: 9, min: 9, aeo: 9, dor: 2, phr: 4, lyd: 5, mix: 7, loc: 11 };
  const MAJOR_SHARPS = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
  const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

  function parseFrac(str) {
    if (!str) return NaN;
    const parts = String(str).trim().split('/');
    if (parts.length === 1) return Number(parts[0]);
    if (parts.length === 2) {
      const a = Number(parts[0]), b = Number(parts[1]);
      return b ? a / b : NaN;
    }
    return NaN;
  }

  // Key signature, e.g. "Edor" -> { F: +1 } (one sharp, like D major).
  function keySig(k) {
    const m = /^\s*([A-G])([#b]?)\s*([A-Za-z]*)/.exec(k || 'C') || [0, 'C', '', ''];
    const tonic = (LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
    const mode = MODE[m[3].toLowerCase().slice(0, 3)] ?? 0;
    const major = NAMES[(tonic - mode + 12) % 12];
    const n = MAJOR_SHARPS[major] ?? 0;
    const sig = {};
    if (n > 0) for (const L of SHARPS.slice(0, n)) sig[L] = 1;
    if (n < 0) for (const L of FLATS.slice(0, -n)) sig[L] = -1;
    return sig;
  }

  // Time signature -> how the game counts it.
  function meter(M) {
    const t = (M || '4/4').trim();
    if (t === 'C' || t === 'C|' || t === '4/4' || t === '2/2') return { beatsPerBar: 4, slotsPerBeat: 2, barLen: 1 };
    const [a, b] = t.split('/').map(Number);
    if (!a || !b) return { beatsPerBar: 4, slotsPerBeat: 2, barLen: 1 };
    if (b === 8 && a % 3 === 0) return { beatsPerBar: a / 3, slotsPerBeat: 3, barLen: a / 8 };   // 6/8 jig, 9/8 slip jig, 12/8 slide
    return { beatsPerBar: a * (4 / b) | 0 || a, slotsPerBeat: 2, barLen: a / b };              // 2/4 polka, 3/4 waltz
  }

  // Choose where to play a note: the lowest fret that reaches it (so open
  // strings and first position win, and higher notes slide up the top string).
  function place(midi, tuningId = 'standard', prevFret = null) {
    const tun = TUNINGS[tuningId] || TUNINGS.standard;
    const minOpen = Math.min(...tun.open);
    while (midi < minOpen) midi += 12;
    let best = null, bestCost = Infinity;
    tun.open.forEach((openMidi, si) => {
      const fret = midi - openMidi;
      if (fret >= 0 && fret <= 15) {
        const jumpPenalty = prevFret !== null && fret > 4 && prevFret >= 4 ? Math.abs(fret - prevFret) * 0.15 : 0;
        const cost = fret + jumpPenalty;
        if (cost < bestCost) {
          bestCost = cost;
          best = { string: tun.labels[si], si, fret, midi };
        }
      }
    });
    return best || { string: tun.labels[0], si: 0, fret: Math.max(0, midi - tun.open[0]), midi };
  }

  function parseABC(text) {
    const head = {};
    const body = [];
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(line => {
      line = line.replace(/%.*/, '');
      const h = /^([A-Za-z]):\s*(.*)$/.exec(line.trim());
      if (h && !/^\|/.test(line.trim())) head[h[1]] = h[2].trim();
      else if (line.trim()) body.push(line);
    });
    const met = meter(head.M);
    const parsedL = parseFrac(head.L);
    const L = Number.isFinite(parsedL) && parsedL > 0 ? parsedL : (met.barLen < 0.75 ? 1 / 16 : 1 / 8);
    const slotLen = 1 / 8;                                                // one slot = one eighth note
    const unit = L / slotLen;                                             // slots per ABC unit
    const want = met.beatsPerBar * met.slotsPerBeat;
    let sig = keySig(head.K);

    // Tidy away things we don't play: decorations, grace notes, rolls, slurs.
    let s = body.join(' ')
      .replace(/![^!\s|]*!/g, '').replace(/!/g, ' ').replace(/\+[^+]*\+/g, '').replace(/\{[^}]*\}/g, '')
      .replace(/[~HLMOPSTuv.()]/g, m => (m === '(' ? '(' : ''))
      .replace(/\((?!\d)/g, '').replace(/\)/g, '');

    const bars = [];               // { notes, chords, slots, startRepeat, endRepeat, ending }
    let cur = null, acc = {}, pendingChord = null, tuplet = 0, tupletLeft = 0, prevNote = null, broken = 0;
    const newBar = () => { cur = { notes: [], chords: [], t: 0, startRepeat: false, endRepeat: false, ending: 0 }; acc = {}; };
    newBar();
    const endBar = (opts = {}) => {
      const had = cur.notes.length || cur.t > 0;
      if (had) { cur.slots = cur.t; bars.push(cur); }
      const pending = { startRepeat: !!opts.start || (!had && cur.startRepeat), ending: opts.ending || (!had ? cur.ending : 0) };
      if (opts.end && bars.length) bars[bars.length - 1].endRepeat = true;
      newBar();
      cur.startRepeat = pending.startRepeat; cur.ending = pending.ending;
    };

    let i = 0;
    while (i < s.length) {
      const c = s[i];
      // Bar lines and repeats: |  ||  |]  |:  :|  ::  :|:  and endings |1 :|2 |[2
      const rest = s.slice(i);
      let m = /^::/.exec(rest);
      if (m) { endBar({ end: true, start: true }); i += 2; continue; }
      m = /^(:*)(\[\||\|+)(\]?)(:*)\s*(?:\[?([12])(?![0-9/]))?/.exec(rest);
      if (m) {
        endBar({ end: m[1].length > 0, start: m[4].length > 0, ending: m[5] ? +m[5] : 0 });
        i += m[0].length;
        continue;
      }
      // Inline field like [K:G], [M:6/8], etc.
      const inline = /^\[([A-Za-z]):([^\]]*)\]/.exec(rest);
      if (inline) {
        if (inline[1] === 'K') sig = keySig(inline[2]);
        i += inline[0].length;
        continue;
      }
      // An ending written after a space, e.g. "| [2 ABc".
      m = /^\[([12])/.exec(rest);
      if (m) { cur.ending = +m[1]; i += m[0].length; continue; }
      // Chord name in quotes.
      if (c === '"') {
        const j = s.indexOf('"', i + 1);
        if (j < 0) break;
        const name = s.slice(i + 1, j);
        if (/^[A-G]/.test(name)) pendingChord = name.replace(/[()]/g, '');
        i = j + 1; continue;
      }
      // Tuplets: (3abc = three notes in the time of two.
      m = /^\((\d)/.exec(rest);
      if (m) { tuplet = +m[1]; tupletLeft = tuplet; i += m[0].length; continue; }
      // Broken rhythm: A>B = dotted A, short B.
      if (c === '>' || c === '<') {
        if (prevNote) { const d = prevNote.len * 0.5; if (c === '>') { prevNote.len += d; cur.t += d; broken = -0.5; } else { prevNote.len -= d; cur.t -= d; broken = 0.5; } }
        i++; continue;
      }
      // Notes (and rests), possibly a bracketed chord [ceg] where we take the top note.
      m = /^(\[)((?:[\^=_]{0,2}[A-Ga-g][',]*\d*)+)(\])(\d*)(\/*)(\d*)(-?)/.exec(rest) ||
          /^()([\^=_]{0,2}[A-Ga-g][',]*|[zx])()(\d*)(\/*)(\d*)(-?)/.exec(rest);
      if (m) {
        // Length: A2 = 2 units, A/ = half, A3/2 = one and a half, A// = quarter.
        const num = m[4] ? +m[4] : 1;
        let len = m[5].length ? num / (m[6] ? +m[6] : Math.pow(2, m[5].length)) : num;
        len *= unit;
        if (broken) { len += len * broken; broken = 0; }
        if (tupletLeft > 0) { len *= (tuplet === 3 ? 2 : tuplet === 2 ? 3 : tuplet - 1) / tuplet; tupletLeft--; }
        const tok = m[2];
        if (tok !== 'z' && tok !== 'x') {
          const parts = tok.match(/[\^=_]{0,2}[A-Ga-g][',]*/g);   // [ceg] holds several; we play the top one
          const midis = parts.map(p => {
            const q = /([\^=_]{0,2})([A-Ga-g])([',]*)/.exec(p);
            const up = q[2].toUpperCase();
            let a;
            if (q[1]) { a = q[1] === '^' ? 1 : q[1] === '^^' ? 2 : q[1] === '_' ? -1 : q[1] === '__' ? -2 : 0; acc[up + q[3] + (q[2] === up ? '' : 'l')] = a; }
            else a = acc[up + q[3] + (q[2] === up ? '' : 'l')] ?? sig[up] ?? 0;
            let midi = 60 + LETTER[up] + a + (q[2] !== up ? 12 : 0);
            for (const ch of q[3]) midi += ch === "'" ? 12 : -12;
            return midi - 12;                                   // guitar sounds an octave below written
          });
          const top = Math.max(...midis);
          if (pendingChord) { cur.chords.push([cur.t, pendingChord]); pendingChord = null; }
          // A tie to the same note just lengthens the previous one.
          if (prevNote && prevNote.tie && prevNote.midi === top) { prevNote.len += len; prevNote.tie = !!m[7]; }
          else {
            const n = Object.assign(place(top, 'standard', prevNote ? prevNote.fret : null), { slot: cur.t, len, tie: !!m[7] });
            cur.notes.push(n); prevNote = n;
          }
        } else { if (pendingChord) { cur.chords.push([cur.t, pendingChord]); pendingChord = null; } prevNote = null; }
        cur.t += len;
        i += m[0].length;
        continue;
      }
      i++;
    }
    endBar();

    // Capture pickups (short first bar or short lead-in bars between parts) and
    // attach them to the section they lead into, so we can fold them into the
    // trailing space of the preceding short ending bar on repeats/transitions
    // while still starting every standalone part cleanly on beat one.
    const pickupForBar = new Map();
    for (let k = bars.length - 1; k >= 0; k--) {
      const b = bars[k];
      const isPickup = (k === 0 && b.slots < want - 0.01 && bars.length > 1) || (k > 0 && b.slots <= want / 2 + 0.01 && !b.endRepeat && !b.ending);
      if (isPickup && bars[k + 1]) {
        const target = bars[k + 1];
        if (b.startRepeat) target.startRepeat = true;
        if (b.notes.length) pickupForBar.set(target, { slots: b.slots, notes: b.notes.map(n => Object.assign({}, n)) });
        bars.splice(k, 1);
      }
    }
    // Remember each bar's written length before padding short ending bars to `want`.
    bars.forEach(b => { b.origSlots = b.slots; b.slots = want; b.notes.forEach(n => delete n.tie); });

    // Work out the order the bars are played in, following repeats and endings.
    // We also note "sections" (each repeated part) to make practice options.
    const order = [];
    const sections = [];
    let secStart = 0;
    for (let k = 0; k < bars.length; k++) {
      if (bars[k].startRepeat) secStart = k;
      if (bars[k].endRepeat) {
        // First time through: from section start to here, skipping 2nd endings.
        const first = [], second = [];
        for (let j = secStart; j <= k; j++) if (bars[j].ending !== 2) first.push(j);
        // Second time: skip 1st endings, then carry on into any 2nd ending.
        for (let j = secStart; j <= k; j++) if (!bars[j].ending) second.push(j);
        let j = k + 1;
        while (j < bars.length && bars[j].ending === 2) { second.push(j); j++; }
        order.push(...first, ...second);
        sections.push(first);
        k = j - 1;
        secStart = j;
      } else if (k === bars.length - 1 || (bars[k + 1] && bars[k + 1].startRepeat && secStart <= k)) {
        // A part with no repeat sign: played once.
        const once = [];
        for (let j = secStart; j <= k; j++) once.push(j);
        if (once.length) { order.push(...once); sections.push(once); }
        secStart = k + 1;
      }
    }

    // Fold captured pickups into the trailing space of short ending bars right
    // before each repeat or part transition (leaving the tune's final bar clean).
    const leadCache = new Map();
    for (let pos = 0; pos + 1 < order.length; pos++) {
      const prevIdx = order[pos], nextIdx = order[pos + 1];
      const pk = pickupForBar.get(bars[nextIdx]);
      if (!pk) continue;
      const prevBar = bars[prevIdx];
      if (prevBar.origSlots + pk.slots > want + 0.01) continue;
      const cacheKey = `${prevIdx}->${nextIdx}`;
      let variantIdx = leadCache.get(cacheKey);
      if (variantIdx === undefined) {
        const offset = want - pk.slots;
        const clonedNotes = prevBar.notes.map(n => Object.assign({}, n));
        if (clonedNotes.length) {
          const last = clonedNotes[clonedNotes.length - 1];
          last.len = Math.max(0.25, offset - last.slot);
        }
        pk.notes.forEach(n => {
          const pn = Object.assign({}, n, { slot: offset + n.slot });
          delete pn.tie;
          clonedNotes.push(pn);
        });
        const cloned = {
          notes: clonedNotes,
          chords: prevBar.chords.map(c => c.slice()),
          slots: want,
          origSlots: want,
          startRepeat: false,
          endRepeat: false,
          ending: prevBar.ending
        };
        variantIdx = bars.length;
        bars.push(cloned);
        leadCache.set(cacheKey, variantIdx);
      }
      order[pos] = variantIdx;
    }

    // Extend the final note of padded short ending bars so it sustains cleanly to the barline.
    bars.forEach(b => {
      if (b.notes.length) {
        const last = b.notes[b.notes.length - 1];
        if (last.slot + last.len < want - 0.01) last.len = want - last.slot;
      }
    });

    return { bars, order, sections, meta: head, ...met };
  }

  // Many tunes online come without chords, so we work some out: for each
  // half bar, try every chord that belongs to the key and pick the one whose
  // notes match the melody best (longer notes and notes on the beat count
  // more). Sticking with the previous chord gets a small bonus, so it doesn't
  // change chords restlessly, and the last bar always lands on the home chord.
  const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function harmonize(bars, K, slotsPerBeat, beatsPerBar) {
    const m = /^\s*([A-G])([#b]?)\s*([A-Za-z]*)/.exec(K || 'C') || [0, 'C', '', ''];
    const tonic = (LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
    const mode = MODE[m[3].toLowerCase().slice(0, 3)] ?? 0;
    const majorTonic = (tonic - mode + 12) % 12;
    const scale = [0, 2, 4, 5, 7, 9, 11].map(x => (majorTonic + x) % 12);
    const chords = [];
    for (let d = 0; d < 7; d++) {
      const r = scale[d], t = scale[(d + 2) % 7], f = scale[(d + 4) % 7];
      const third = (t - r + 12) % 12, fifth = (f - r + 12) % 12;
      if (fifth !== 7) continue;                                  // skip the diminished chord
      // Session players mostly use the home chord and the chords a 4th and 5th
      // above it (plus the one a tone below in modal tunes); others are rarer.
      const iv = (r - tonic + 12) % 12;
      const usual = [0, 5, 7, 10].includes(iv) || (mode === 9 && iv === 3);
      chords.push({ name: SHARP_NAMES[r] + (third === 3 ? 'm' : ''), pcs: [r, t, f], home: r === tonic, bias: usual ? 0.4 : -0.6 });
    }
    const span = Math.max(1, Math.floor(beatsPerBar / 2)) * slotsPerBeat;   // half a bar
    let prev = null;
    bars.forEach((bar, bi) => {
      for (let s0 = 0; s0 < bar.slots - 0.01; s0 += span) {
        const ns = bar.notes.filter(n => n.slot >= s0 - 0.01 && n.slot < s0 + span - 0.01);
        let best = null, bestScore = -1;
        for (const c of chords) {
          let sc = 0;
          for (const n of ns) {
            const w = Math.min(n.len, 3) * (Math.abs((n.slot % slotsPerBeat)) < 0.01 ? 1.6 : 1) * (Math.abs(n.slot - s0) < 0.01 ? 1.4 : 1);
            if (c.pcs.includes(n.midi % 12)) sc += w;
          }
          if (c === prev) sc += 0.6;
          if (c.home) sc += 0.3;
          sc += c.bias;
          if (bi === bars.length - 1 && c.home) sc += 100;
          if (sc > bestScore) { bestScore = sc; best = c; }
        }
        if (best !== prev || s0 === 0) bar.chords.push([s0, best.name]);
        prev = best;
      }
    });
  }

  // Turn a list of bar numbers into the [label, first, last] chunks the app uses.
  function chunks(list, label, breaks = new Set()) {
    const out = [];
    list.forEach((b, k) => {
      const last = out[out.length - 1];
      if (last && b === last[2] + 1 && !breaks.has(b)) last[2] = b;
      else out.push([k === 0 ? label : '', b, b]);
    });
    return out;
  }

  // Build a full tune entry from ABC: bars, chords and practice options.
  function tuneFromABC(def) {
    const p = parseABC(def.abc);
    const totalNotes = p.bars.reduce((a, b) => a + b.notes.length, 0);
    if (!p.bars.length || !totalNotes) throw new Error('No playable notes found in this ABC text.');
    if (!p.bars.some(b => b.chords.length)) harmonize(p.bars, p.meta.K, p.slotsPerBeat, p.beatsPerBar);
    const names = ['A', 'B', 'C', 'D'];
    // Whole tune, with each chunk labelled by its part ("A", "A again", ...).
    const whole = chunks(p.order, '', new Set(p.sections.map(sec => sec[0])));
    const seen = {};
    whole.forEach(ch => {
      const k = p.sections.findIndex(sec => sec.includes(ch[1]));
      const n = names[k] || '';
      if (k < 0) return;
      if (p.sections[k][0] === ch[1]) { ch[0] = seen[n] ? `${n} again` : n; seen[n] = true; }
    });
    const practice = [{ label: `Whole tune`, play: whole }];
    p.sections.forEach((sec, k) => {
      const n = names[k] || String(k + 1);
      practice.push({ label: `${n} part`, play: chunks(sec, n) });
    });
    p.sections.forEach((sec, k) => {
      const n = names[k] || String(k + 1);
      if (sec.length >= 8) {
        const h = Math.ceil(sec.length / 2);
        practice.push({ label: `${n} part, bars 1–${h}`, play: chunks(sec.slice(0, h), n) });
        practice.push({ label: `${n} part, bars ${h + 1}–${sec.length}`, play: chunks(sec.slice(h), n) });
      }
    });
    const rType = (p.meta.R || '').toLowerCase();
    const isHornpipe = rType.includes('hornpipe');
    const defaultBpm = p.slotsPerBeat === 3 ? 85 : (p.beatsPerBar === 2 ? 95 : isHornpipe ? 115 : 135);
    const fallbackMeta = [p.meta.R || 'Custom ABC', p.meta.K ? `key of ${p.meta.K}` : '', p.meta.M || '4/4'].filter(Boolean).join(' · ');
    return Object.assign({
      name: p.meta.T || 'Custom Tune',
      meta: fallbackMeta,
      bpm: defaultBpm,
      tip: 'Imported from ABC notation.',
      swing: isHornpipe,
      beatsPerBar: p.beatsPerBar,
      slotsPerBeat: p.slotsPerBeat,
      bars: p.bars,
      practice,
      fromABC: true
    }, def);
  }

  const api = { parseABC, tuneFromABC, harmonize, keySig, place, parseFrac, TUNINGS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradABC = api;
})(typeof window !== 'undefined' ? window : globalThis);
