// tunes.js: the tunes, written as ordinary guitar tab, plus a small reader
// that turns tab text into a list of notes the app can follow.
//
// The tabs are copied from your Guitar Comeback Plan. To add a tune, paste
// its tab into a new entry below and list the order its bars are played in.
(function (root) {
  'use strict';

  // Open-string notes as MIDI numbers (E2 = 40). Fret n adds n semitones.
  const OPEN = { e: 64, B: 59, G: 55, D: 50, A: 45, E: 40 };
  const ORDER = ['e', 'B', 'G', 'D', 'A', 'E'];   // top line of tab first

  // How the reader works: a "system" is six lines starting e| B| G| D| A| E|.
  // Bar lines (|) sit in the same columns on every line, so we find them on
  // the top line and cut all six lines at those columns. Inside a bar, every
  // 3 characters is one eighth-note "slot", so a note's column tells us when
  // it is played, and the gap to the next note tells us how long it lasts.
  function parseTab(text) {
    const lines = text.split('\n');
    const bars = [];
    for (let i = 0; i < lines.length; i++) {
      if (!/^e\|/.test(lines[i])) continue;
      const chordLine = i > 0 && lines[i - 1].trim() && !/^[eBGDAE]\|/.test(lines[i - 1]) ? lines[i - 1] : '';
      const sys = lines.slice(i, i + 6).map(l => l.slice(2)); // drop "e|" etc.
      i += 5;
      const first = bars.length;
      // Find bar lines on the top line.
      const cuts = [];
      for (let c = 0; c < sys[0].length; c++) if (sys[0][c] === '|') cuts.push(c);
      let start = 0;
      const spans = [];
      for (const cut of cuts) {
        if (cut > start) { bars.push(readBar(sys, start, cut)); spans.push([start, cut]); }
        start = cut + 1;                    // "||" just gives an empty bar we skip
      }
      // Chord names written above the tab: each name sits over the note it
      // starts on, so its column tells us which bar and slot it belongs to.
      let endingAt = null;
      for (const m of chordLine.matchAll(/\S+/g)) {
        // "1." and "2." mark endings, not chords; the chord after one starts where the mark does.
        if (/^\d\.$/.test(m[0])) { endingAt = m.index; continue; }
        const x = (endingAt ?? m.index) - 2;
        endingAt = null;
        const k = spans.findIndex(([a, b]) => x < b);
        if (k < 0) continue;
        const [a] = spans[k];
        bars[first + k].chords.push([Math.max(0, Math.round((x - a - 1) / 3)), m[0]]);
      }
    }
    return bars;
  }

  function readBar(sys, from, to) {
    const width = to - from;
    const slots = Math.round(width / 3);
    const notes = [];
    sys.forEach((line, si) => {
      for (let c = from; c < to; c++) {
        if (!/\d/.test(line[c] || '')) continue;
        let txt = line[c];
        while (/\d/.test(line[c + 1] || '') && c + 1 < to) txt += line[++c]; // two-digit frets
        const col = c - txt.length + 1 - from;
        const str = ORDER[si];
        notes.push({ string: str, si, fret: +txt, midi: OPEN[str] + +txt, slot: Math.round((col - 1) / 3) });
      }
    });
    notes.sort((a, b) => a.slot - b.slot);
    notes.forEach((n, k) => { n.len = (k + 1 < notes.length ? notes[k + 1].slot : slots) - n.slot; });
    return { slots, notes, chords: [] };
  }

  // Each tune: its tab, its time signature, and practice options. A practice
  // option is a list of [label, firstBar, lastBar] chunks played in order
  // (bars counted from 0 across the whole tab, left to right, top to bottom).
  const TUNES = [
    {
      // An original tune, written for this app (not a traditional one).
      id: 'kettle', name: "The Kettle's On", meta: 'Original polka · key of D · 2/4 · easiest',
      beatsPerBar: 2, slotsPerBeat: 2, bpm: 70,
      tip: 'A bouncy polka in D. All first position, frets 0 to 4, and only four strings. Alternate down-up picking.',
      practice: [
        { label: 'Whole tune (AABB)', play: [['A', 0, 7], ['A again', 0, 7], ['B', 8, 15], ['B again', 8, 15]] },
        { label: 'A part', play: [['A', 0, 7]] },
        { label: 'B part', play: [['B', 8, 15]] },
        { label: 'A part, bars 1–4', play: [['A', 0, 3]] },
        { label: 'A part, bars 5–8', play: [['A', 4, 7]] },
        { label: 'B part, bars 1–4', play: [['B', 8, 11]] },
        { label: 'B part, bars 5–8', play: [['B', 12, 15]] }
      ],
      tab: `
    D            A            G            D
e|-------2----|-0----------|------------|------------|
B|----3-----3-|----2-------|-0--3--2--0-|------------|
G|-2----------|-------2----|------------|-2-----2----|
D|------------|------------|------------|----4-------|
A|------------|------------|------------|------------|
E|------------|------------|------------|------------|

    D            A            D     A      D
e|-------2----|-0--2--3--0-|-2-----0----|------------|
B|----3-----3-|------------|----3-----2-|-3-----3----|
G|-2----------|------------|------------|------------|
D|------------|------------|------------|------------|
A|------------|------------|------------|------------|
E|------------|------------|------------|------------|

    D            D            G            A
e|-2--3--2--0-|----0--2----|-3--2--0----|----0-------|
B|------------|-3----------|----------3-|-2----------|
G|------------|------------|------------|-------2----|
D|------------|------------|------------|------------|
A|------------|------------|------------|------------|
E|------------|------------|------------|------------|

    D            D            A            D
e|-2--3--2--0-|----0--2----|-0----------|------------|
B|------------|-3--------3-|----2-----2-|-3-----3----|
G|------------|------------|-------2----|------------|
D|------------|------------|------------|------------|
A|------------|------------|------------|------------|
E|------------|------------|------------|------------|`
    },
    {
      id: 'mussels', name: 'Mussels in the Corner', meta: 'Newfoundland tune · key of A · 2/4',
      beatsPerBar: 2, slotsPerBeat: 2, bpm: 60,
      // Tab can't show sixteenth notes neatly, so these bars end with two
      // quick notes (from the ABC setting: "e2c2 B2AB"). Slot positions:
      rhythm: { 2: [0, 1, 2, 3, 3.5], 6: [0, 1, 2, 3, 3.5], 10: [0, 1, 2, 3, 3.5], 14: [0, 1, 2, 3, 3.5], 18: [0, 1, 2, 3, 3.5] },
      tip: 'Count "1 and 2 and", two notes per beat. Alternate down-up picking.',
      practice: [
        { label: 'Whole tune (AABB)', play: [['A', 0, 7], ['A again', 0, 7], ['B', 8, 15], ['B, 2nd ending', 8, 11], ['', 16, 19]] },
        { label: 'A part', play: [['A', 0, 7]] },
        { label: 'B part (1st time)', play: [['B', 8, 15]] },
        { label: 'A part, bars 1–4', play: [['A', 0, 3]] },
        { label: 'A part, bars 5–8', play: [['A', 4, 7]] },
        { label: 'B part, bars 1–4', play: [['B', 8, 11]] },
        { label: 'B part, bars 5–8', play: [['B', 12, 15]] }
      ],
      tab: `
   A                  D      A               E7
e|------------|----0--2----|-0-------------|------------|
B|----------0-|-2----------|----2--0-----0-|-2--0--0----|
G|-2-----2----|------------|----------2----|------------|
D|----2-------|------------|---------------|------------|
A|------------|------------|---------------|------------|
E|------------|------------|---------------|------------|

   A                  D      A     E7        A
e|------------|----0--2----|-0-------------|------------||
B|----------0-|-2----------|----2--0--2--0-|------------||
G|-2-----2----|------------|---------------|-2-----2----||
D|----2-------|------------|---------------|------------||
A|------------|------------|---------------|------------||
E|------------|------------|---------------|------------||

   A                  D      A               E7
e|-5--4--2--0-|----0--2----|-0-------------|------------|
B|------------|-2----------|----2--0-----0-|-2--0--0----|
G|------------|------------|----------2----|------------|
D|------------|------------|---------------|------------|
A|------------|------------|---------------|------------|
E|------------|------------|---------------|------------|

   1. A               D      A     E7        A
e|-5--4--2--0-|----0--2----|-0-------------|------------||
B|------------|-2----------|----2--0--2--0-|------------||
G|------------|------------|---------------|-2-----2----||
D|------------|------------|---------------|------------||
A|------------|------------|---------------|------------||
E|------------|------------|---------------|------------||

   2. A               D      A     E7        A
e|------------|----0--2----|-0-------------|------------||
B|----------0-|-2----------|----2--0--2--0-|------------||
G|-2-----2----|------------|---------------|-2-----2----||
D|----2-------|------------|---------------|------------||
A|------------|------------|---------------|------------||
E|------------|------------|---------------|------------||`
    },
    {
      id: 'kesh', name: 'The Kesh Jig', meta: 'Irish jig · key of G · 6/8',
      beatsPerBar: 2, slotsPerBeat: 3, bpm: 50,
      tip: 'Two beats per bar, three notes per beat. Pick down-up-down on each group of three. The tempo counts dotted quarter notes.',
      practice: [
        { label: 'Whole tune (AABB)', play: [['A', 0, 7], ['A again', 0, 6], ['2nd ending', 8, 8], ['B', 9, 16], ['B again', 9, 16]] },
        { label: 'A part', play: [['A', 0, 7]] },
        { label: 'B part', play: [['B', 9, 16]] },
        { label: 'A part, bars 1–4', play: [['A', 0, 3]] },
        { label: 'A part, bars 5–8', play: [['A', 4, 7]] },
        { label: 'B part, bars 1–4', play: [['B', 9, 12]] },
        { label: 'B part, bars 5–8', play: [['B', 13, 16]] }
      ],
      tab: `
   G                  D                  G                  D
e|------------------|------------------|-0--------3-------|-0----------------|
B|----------------0-|----0--------0--3-|----3--3-----3--3-|----3--0--3--0----|
G|-0--2--0--0--2----|-2-----2--2-------|------------------|----------------2-|
D|------------------|------------------|------------------|------------------|
A|------------------|------------------|------------------|------------------|
E|------------------|------------------|------------------|------------------|

   G                  D                  G                  1. D     G
e|------------------|------------------|-0--------3-------|------------------||
B|----------------0-|----0--------0--3-|----3--3-----3--0-|------------------||
G|-0--2--0--0--2----|-2-----2--2-------|------------------|-2--0-----0-------||
D|------------------|------------------|------------------|-------4--------0-||
A|------------------|------------------|------------------|------------------||
E|------------------|------------------|------------------|------------------||

   2. D     G          G                  C        G         G
e|------------------||------------------|-0--3--0----------|------------------|
B|------------------||-0-----3--3--0--3-|----------3--0----|-0-----3--3--0----|
G|-2--0-----0-----2-||------------------|----------------0-|----------------0-|
D|-------4----------||------------------|------------------|------------------|
A|------------------||------------------|------------------|------------------|
E|------------------||------------------|------------------|------------------|

   D                  G                  C        G         G        D
e|------------------|------------------|-0--3--0----------|-3--2--3--5--3--5-|
B|----0-------------|-0-----3--3--0--3-|----------3--0----|------------------|
G|-2-----2--2--0--2-|------------------|----------------0-|------------------|
D|------------------|------------------|------------------|------------------|
A|------------------|------------------|------------------|------------------|
E|------------------|------------------|------------------|------------------|

   G
e|-7--3--2--3-------||
B|------------------||
G|------------------||
D|------------------||
A|------------------||
E|------------------||`
    }
  ];

  // Read each tab, then make every bar fit the time signature: apply any
  // hand-written rhythm, and otherwise squeeze or stretch odd-width bars.
  TUNES.forEach(t => {
    const want = t.beatsPerBar * t.slotsPerBeat;
    t.bars = parseTab(t.tab);
    t.bars.forEach((b, i) => {
      const fix = t.rhythm && t.rhythm[i];
      if (fix) b.notes.forEach((n, k) => { n.slot = fix[k]; });
      else if (b.slots !== want) b.notes.forEach(n => { n.slot = n.slot * want / b.slots; });
      b.chords.forEach(c => { c[0] = Math.min(want - 1, Math.round(c[0] * want / b.slots)); });
      b.slots = want;
      b.notes.forEach((n, k) => { n.len = (k + 1 < b.notes.length ? b.notes[k + 1].slot : want) - n.slot; });
    });
  });

  const api = { TUNES, parseTab, OPEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradTunes = api;
})(typeof window !== 'undefined' ? window : globalThis);
