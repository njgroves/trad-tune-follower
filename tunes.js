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
      beatsPerBar: 2, slotsPerBeat: 2, bpm: 90,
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
      beatsPerBar: 2, slotsPerBeat: 2, bpm: 85,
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
      beatsPerBar: 2, slotsPerBeat: 3, bpm: 80,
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
    },
    {
      id: 'silver', name: 'The Silver Spear', meta: 'Irish reel · key of D · 4/4',
      beatsPerBar: 4, slotsPerBeat: 2, bpm: 120,
      tip: 'Count "1 and 2 and 3 and 4 and", strict down-up picking. The B part climbs to frets 5 and 7 on the high e: let your hand slide up, then back.',
      practice: [
        { label: "Whole tune (AABB)", play: [["A", 0, 7], ["A again", 0, 7], ["B", 8, 15], ["B again", 8, 15]] },
        { label: "A part", play: [["A", 0, 7]] },
        { label: "B part", play: [["B", 8, 15]] },
        { label: "A part, bars 1–4", play: [["A", 0, 3]] },
        { label: "A part, bars 5–8", play: [["A", 4, 7]] },
        { label: "B part, bars 1–4", play: [["B", 8, 11]] },
        { label: "B part, bars 5–8", play: [["B", 12, 15]] }
      ],
      tab: `
   D                        G           A
e|------------------------|----2--0----------------|
B|-------------0----------|-3--------3--0--2--3--0-|
G|----2--2--------2-----2-|------------------------|
D|-4-----------------4----|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   D                        G           A
e|------------------------|----2--0----------------|
B|-------------0----------|-3--------3--0----------|
G|----2--2--------2-----2-|-------------------2--0-|
D|-4-----------------4----|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   D                        G           A
e|------------------------|----2--0-----------0--2-|
B|-------------0----------|-3--------3--0--3-------|
G|----2--2--------2-----2-|------------------------|
D|-4-----------------4----|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   G           D            G           A
e|-3--------0--2--------0-|----2--0----------------||
B|------------------------|-3--------3--0----------||
G|------------------------|-------------------2----||
D|------------------------|------------------------||
A|------------------------|------------------------||
E|------------------------|------------------------||

   D                        G           A
e|-2-----5--2--7--2--5--2-|-3--2--0--------------0-|
B|------------------------|----------3--0--2--3----|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   D                        G           A
e|-2-----5--2--7--2--5--2-|-3--2--0----------------|
B|------------------------|----------3--0----------|
G|------------------------|-------------------2----|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   D                        G           A
e|-2-----5--2--7--2--5--2-|-3--2--0-----------0--2-|
B|------------------------|----------3--0--3-------|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

   G           D            G           A
e|-3--------0--2--------0-|----2--0----------------||
B|------------------------|-3--------3--0----------||
G|------------------------|-------------------2----||
D|------------------------|------------------------||
A|------------------------|------------------------||
E|------------------------|------------------------||`
    },
    {
      id: 'drowsy', name: 'Drowsy Maggie', meta: 'Irish reel · E dorian · 4/4',
      beatsPerBar: 4, slotsPerBeat: 2, bpm: 120,
      tip: 'Strict down-up picking. The A part rocks between the open D string and the B string, so keep the pick small and close to the strings.',
      practice: [
        { label: "Whole tune (AABB)", play: [["A", 0, 3], ["A again", 0, 2], ["2nd ending", 4, 4], ["B", 5, 8], ["B again", 5, 6], ["2nd ending", 9, 10]] },
        { label: "A part", play: [["A", 0, 3]] },
        { label: "B part", play: [["B", 5, 8]] },
        { label: "A part, bars 1–2", play: [["A", 0, 1]] },
        { label: "B part, bars 1–2", play: [["B", 5, 6]] },
        { label: "B part, 2nd ending", play: [["2nd ending", 9, 10]] }
      ],
      tab: `
   Em                       Em          D
e|------------------------|------------------------|
B|-------0-----3-----0----|-------0----------------|
G|------------------------|-------------2----------|
D|-2--------2-----2-----2-|-2--------2-----4--0--4-|
A|------------------------|------------------------|
E|------------------------|------------------------|

   Em                       1. D
e|------------------------|------------------------||
B|-------0-----3-----0----|-0-----0--2--3----------||
G|------------------------|----2-----------2-------||
D|-2--------2-----2-----2-|-------------------4--0-||
A|------------------------|------------------------||
E|------------------------|------------------------||

   2. D                      D
e|------------------------||-------2-----------0----|
B|-0-----0--2--3----------||-3--------3--2--3-----2-|
G|----2-----------2-----2-||------------------------|
D|-------------------4----||------------------------|
A|------------------------||------------------------|
E|------------------------||------------------------|

                            1. D
e|----0--2--3--5--2--3--0-|-------2-----------0----|
B|-3----------------------|-3--------3--2--------2-|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

                             2. D
e|------------------------||-5--2--3--0--2-----0----|
B|-0-----0--2--3----------||----------------3-----2-|
G|----2-----------2-----2-||------------------------|
D|-------------------4----||------------------------|
A|------------------------||------------------------|
E|------------------------||------------------------|

e|------------------------||
B|-0-----0--2--3----------||
G|----2-----------2-------||
D|-------------------4--0-||
A|------------------------||
E|------------------------||`
    },
    {
      // Standard two-part setting (folktunefinder #643, from the Henrik Norbeck collection), one octave down for guitar, rolls played as plain notes.
      id: 'apron', name: "The Mason's Apron", meta: 'Irish reel · key of A · 4/4 · the final boss',
      beatsPerBar: 4, slotsPerBeat: 2, bpm: 120,
      tip: 'The B part is the challenge: fast string crossings between the B and high e strings (frets 2 and 0, then 3, 2 and 4). Keep strict down-up picking and drill it slowly first.',
      practice: [
        { label: "Whole tune (AABB)", play: [["A", 0, 7], ["A again", 0, 6], ["2nd ending", 8, 8], ["B", 9, 16], ["B again", 9, 15], ["2nd ending", 17, 17]] },
        { label: "A part", play: [["A", 0, 7]] },
        { label: "B part", play: [["B", 9, 16]] },
        { label: "B drill: bars 1–2 (C# rocking)", play: [["B drill", 9, 10]] },
        { label: "B drill: bars 3–4 (D shape)", play: [["B drill", 11, 12]] },
        { label: "B part, bars 1–4", play: [["B", 9, 12]] },
        { label: "B part, bars 5–8", play: [["B", 13, 16]] },
        { label: "A part, bars 1–4", play: [["A", 0, 3]] },
        { label: "A part, bars 5–8", play: [["A", 4, 7]] }
      ],
      tab: `
    A                        A           E
e|-5----------------------|------------------------|
B|-------------2--0-------|----------0--2-----0--2-|
G|----2--2-----------2----|-------2--------2-------|
D|----------------------4-|-2--4-------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    D                        E
e|------------------------|----------0--2--0--2--4-|
B|-3--0--0-----0--2--0----|-0--2--3----------------|
G|----------------------2-|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    A                        A           E
e|-5----------------------|------------------------|
B|-------------2--0-------|----------0--2-----0--2-|
G|----2--2-----------2----|-------2--------2-------|
D|----------------------4-|-2--4-------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    D                        E           A
e|----------0--2--4--5--2-|-0-----------------0--4-|
B|-3--2--3----------------|----2--0--2-------------|
G|------------------------|-------------2----------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    E           A            A
e|-0----------------------|-------0-----2-----0----|
B|----2--0--2-----------0-|-2--------2-----2-----2-|
G|-------------2-----2----|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    A                        D
e|-------0-----2-----0----|-------2-----4-----2----|
B|-2--------2-----2-----2-|-3--------3-----3-----3-|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    D                        A
e|-------2-----4--2--0----|-------0-----2-----0----|
B|-3--------3-----------3-|-2--------2-----2-----2-|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    A                        D
e|-------0-----2--0-------|----------0--2--4--5--2-|
B|-2--------2--------3--2-|-3--2--3----------------|
G|------------------------|------------------------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|

    E           A            E           A
e|-0----------------------|-0----------------------|
B|----2--0--2-----------0-|----2--0--2-------------|
G|-------------2-----2----|-------------2----------|
D|------------------------|------------------------|
A|------------------------|------------------------|
E|------------------------|------------------------|`
    }
  ];


  // ---- Tunes written in ABC notation (see abc.js). Sources: The Session /
  // folktunefinder.com transcriptions of the standard settings.
  const ABC_TUNES = [
    // ---- Christmas songs (public domain). Melodies as commonly printed, in G
    // so they sit in first position on guitar; accordion mode moves them to C.
    {
      id: 'jinglebells', name: 'Jingle Bells', meta: 'Christmas song · chorus · key of G · 4/4', bpm: 80,
      tip: 'The chorus everyone knows. Mostly long, even notes: a good one for steady bellows.',
      abc: `M:4/4
L:1/8
K:G
|:"G"B2 B2 B4|B2 B2 B4|B2 d2 G3 A|B8|"C"c2 c2 c3 c|"G"c2 B2 B2 BB|"A7"B2 A2 A2 B2|"D"A4 d4|
"G"B2 B2 B4|B2 B2 B4|B2 d2 G3 A|B8|"C"c2 c2 c2 c2|"G"c2 B2 B2 BB|"D"d2 d2 c2 A2|"G"G8:|`
    },
    {
      id: 'silentnight', name: 'Silent Night', meta: 'Christmas carol · key of G · 3/4', bpm: 60,
      tip: 'Slow and gentle, three beats to a bar. Let each long note ring for its full length.',
      abc: `M:3/4
L:1/8
K:G
"G"D3 E D2|B,6|D3 E D2|B,6|"D"A4 A2|F6|"G"G4 G2|D6|
"C"E4 E2|"G"G3 F E2|D3 E D2|B,6|"C"E4 E2|"G"G3 F E2|D3 E D2|B,6|
"D"A4 A2|c3 A F2|"G"G6|B6|G3 D B,2|"D"D3 C A,2|"G"G,6-|G,6|]`
    },
    {
      id: 'wewish', name: 'We Wish You a Merry Christmas', meta: 'Christmas carol · key of G · 3/4', bpm: 80,
      tip: 'Bouncy, three beats to a bar. The verse climbs one step each line: G, then A, then B.',
      abc: `M:3/4
L:1/8
K:G
z4 D2|"G"G2 GA GF|"C"E2 E2 E2|"A"A2 AB AG|"D"F2 D2 D2|"B7"B2 Bc BA|"Em"G2 E2 DD|"C"E2 "D"A2 F2|"G"G4 D2|
"G"G2 G2 G2|"D"F4 F2|G2 F2 E2|D4 A2|"G"B2 A2 G2|d2 D2 DD|"C"E2 "D"A2 F2|"G"G6|]`
    },
    {
      id: 'johnryans', name: "John Ryan's Polka", meta: 'Irish polka · key of D · 2/4', bpm: 90,
      tip: 'A sliding-door classic. Mostly B and high e strings; the quick pairs of notes are sixteenths, so pick down-up lightly.',
      abc: `M:2/4
L:1/8
K:D
dd B/c/d/B/|AF AF|dd B/c/d/B/|AF ED|dd B/c/d/B/|AF Ad/e/|fd ec|1d2 d2:|2d2 d>e|
|:fd de/f/|gf ed/e/|fd Ad|fd/f/ a>g|fd de/f/|gf ed/e/|fd ec|1d2 d>e:|2d2 d2|]`
    },
    {
      id: 'egans', name: "Egan's Polka", meta: 'Irish polka · key of D · 2/4', bpm: 90,
      tip: 'Also called the Kerry Polka. Simple shapes on the B and e strings with a long note to land on each phrase.',
      abc: `M:2/4
L:1/16
K:D
|:f2A2 B2A2|f2A2 B2A2|d4 e3f|e2d2 B2A2|f2A2 B2A2|f2A2 B2A2|d4 e3f|e2d2 d4:|
|:f2a2 f2e2|e2d2 B2A2|d4 e3f|e2d2 B2A2|f2a2 f2e2|e2d2 B2A2|d4 e3f|e2d2 d4:|`
    },
    {
      id: 'maggie', name: 'Maggie in the Woods', meta: 'Irish polka · key of G · 2/4', bpm: 90,
      tip: 'Bouncy and singable. Watch the little runs of four quick notes; keep the down-up picking going through them.',
      abc: `M:2/4
L:1/16
K:G
BA|G2D2 G2A2|B2e2 efge|d2B2 BAGA|B2A2 AcBA|G2D2 G2A2|B2e2 efge|d2B2 A2BA|G4 G2:|
d2|g3f e2d2|e2f2 g3e|d2B2 BAGA|B2A2 A3d|g3f e2d2|e2f2 g3e|d2B2 A2B2|G4 G2:|`
    },
    {
      id: 'britches', name: 'Britches Full of Stitches', meta: 'Irish polka · key of A · 2/4', bpm: 90,
      tip: 'The ">" in the ABC means a dotted rhythm: long-short, like a skip. Lean on the first note of each pair.',
      abc: `M:2/4
L:1/8
K:A
A>B cA|BA cA|A>B cA|BA FE|A>B cA|BA ce|A>B AF|FE E2:|
|:e>f ec|BA Bc|e>f ec|BA F2|e>f ec|BA Bc|A>B AF|FE E2:|`
    },
    {
      id: 'ballydesmond', name: 'Ballydesmond Polka', meta: 'Irish polka · A dorian · 2/4', bpm: 90,
      tip: 'A minor-sounding polka. The B part climbs to the 5th fret on the high e; slide your hand up for it.',
      abc: `M:2/4
L:1/16
K:Ador
"Am"E2A2 A3B|c2d2 e2g2|"G"G4 G3A|G2E2 E2D2|"Am"E2A2 A3B|c2d2 e2g2|"G"g2e2 d2B2|"Am"B2A2 A4:|
|:"Am"a3g a2b2|a2g2 e2f2|"G"g3f g2a2|g2e2 e2d2|"Am"e2a2 a3b|a2g2 e2f2|"G"g2e2 d2B2|"Am"B2A2 A4:|`
    },
    {
      id: 'denismurphy', name: "Denis Murphy's Slide", meta: 'Irish slide · key of D · 12/8', bpm: 80,
      tip: 'A slide is a fast jig with four beats to the bar: "long-short, long-short". Pick down-up-down on each group of three.',
      abc: `M:12/8
L:1/8
K:D
B|A2D FED F2A A2f|g2e f2d e2d Bcd|A2D FED F2A A2f|a2f efe d3 d2:|
A|d2e f3 gfe f3|gfe f2d e2d B2c|d2e f3 gfe f2g|a2f efe d3 d2:|`
    },
    {
      id: 'washerwoman', name: 'The Irish Washerwoman', meta: 'Irish jig · key of G · 6/8', bpm: 80,
      tip: 'Probably the best-known jig in the world. Lots of "B-G-G D-G-G": keep the down-up-down picking even.',
      abc: `M:6/8
L:1/8
K:G
d/c/|"G"BGG DGG|BGB dcB|"D"cAA EAA|cAc edc|"G"BGG DGG|BGB dcB|"D"cBc Adc|"G"BGG G2:|
|:d|"G"gfg GBd|gfg bag|"D"fdd Add|fdf agf|"C"egg "G"dgg|"C"cgg "G"Bgg|"D"cBc Adc|"G"BGG G2:|`
    },
    {
      id: 'quaker', name: 'Merrily Kiss the Quaker', meta: 'Irish jig · key of G · 6/8 · three parts', bpm: 80,
      tip: 'Three short parts, each with a first and second ending. The third part climbs to the high G on the high e string (3rd fret).',
      abc: `M:6/8
L:1/8
K:G
GAB D2B|c2A BGE|GAB DEG|A3 AGE|GAB D2B|c2A BGE|GAB D2E|1 G3 G2D:|2 G3 G2A||
|:BGG AGG|BGG AGE|GAB DEG|A3 AGA|BGG AGG|BGG AGE|GAB D2E|1 G3 G2A:|2 G3 GBd||
|:g3 aga|bge dBd|g3 gab|a3 agf|g2g faf|ege dBA|GAB D2E|1 G3 GBd:|2 G3 G2D||`
    },
    {
      id: 'haste', name: 'Haste to the Wedding', meta: 'Irish jig · key of D · 6/8', bpm: 80,
      tip: 'A wedding favourite. The B part bounces on the high A (5th fret, high e string), so keep your hand ready up there.',
      abc: `M:6/8
L:1/8
K:D
A|"D"AFA Agf|"G"ede "D"fdB|AFA AFD|"A"EFE E2A|"D"AFA Agf|"G"ede "D"fdB|A2g "A"faf|"D"ded d2:|
|:a|"D"afa afa|"G"bgb bgb|"D"afa agf|"A"gfg efg|"D"a3 f3|"G"ede "D"fdB|A2g "A"faf|"D"ded d2:|`
    },
    {
      id: 'ocean', name: 'Out on the Ocean', meta: 'Irish jig · key of G · 6/8', bpm: 80,
      tip: 'A flowing session jig (O\'Neill\'s setting, no. 68). The B part sits around E and D on the B and high e strings; let the notes run together.',
      abc: `M:6/8
L:1/8
K:G
e|dcB BAG|BdB A2B|GED G2A|BAB GED|dcB BAG|BdB A2B|GED G2A|BGG G2:|
|:d|efe edB|efe fdB|ded dBd|gfe dBA|GFG AGA|BcB B2A|GED G2A|BGG G2:|`
    },
    {
      id: 'blarney', name: 'The Blarney Pilgrim', meta: 'Irish jig · key of G · 6/8 · three parts', bpm: 80,
      tip: 'Three parts (O\'Neill\'s setting, no. 291). The low D on the open D string is home; the third part jumps between it and the higher strings.',
      abc: `M:6/8
L:1/8
K:G
|:DED DEG|A2G ABc|BAG AGE|GEA GED|DED DEG|A2G ABc|BAG AGE|GED D3:|
|:ded dBG|AGA BGE|ded dBG|AGA G3|g2e dBG|AGA BGE|B2G AGE|GAG G3:|
|:A2D B2D|A2D ABc|BAG AGE|GEA GED|A2D B2D|A2D ABc|BAG AGE|GED D3:|`
    },
    {
      id: 'swallowtail', name: 'The Swallowtail Jig', meta: 'Irish jig · E dorian · 6/8', bpm: 80,
      tip: 'A minor-sounding jig built on the open low E. Strong and driving; the B part climbs to E on the high e string.',
      abc: `M:6/8
L:1/8
K:Edor
E/F/|"Em"GEE BEE|GEE BAG|"D"FDD ADD|dcd AGF|"Em"GEE BEE|GEE B2c|"D"dcd AGF|"Em"GEE E2:|
|:B|"Em"Bcd e2f|e2f edB|Bcd e2f|edB "D"d2B|"Em"Bcd e2f|e2f edB|"D"dcd AGF|"Em"GEE E2:|`
    },
    {
      id: 'morrisons', name: "Morrison's Jig", meta: 'Irish jig · E dorian · 6/8', bpm: 80,
      // A part from the standard published setting (Breathnach, Ceol Rince na hÉireann 1, no. 50),
      // with each roll on E ("~E3") written out as E–F–E so every note can be followed.
      tip: 'Hugely popular at sessions. The A part drives on the E–B pulse (E-F-E is the roll players put on the first E); the long 16-bar B part rings on the open high e.',
      abc: `M:6/8
L:1/8
K:Edor
|:"Em"EFE BEB|"Em"EBE "D"AFD|"Em"EFE BEB|"D"dcB AFD|"Em"EFE BEB|"Em"EBE "D"AFD|"G"GBG "D"FGA|"D"dAG FED:|
"Em"Bee fee|aee "D"fed|"Em"Bee fee|"D"fag fed|"Em"Bee fee|bee "D"fed|"A"edc "D"d2A|"G"BAG "D"FGA|
"Em"Bee fee|aee "D"fed|"Em"Bee fee|"D"faf def|"G"g2g gfe|"D"def "G"g2d|"A"edc "D"d2A|"G"BAG "Em"E3|]`
    },
    {
      id: 'harvest', name: 'Harvest Home', meta: 'Irish hornpipe · key of D · 4/4', bpm: 110, swing: true,
      tip: 'A hornpipe: like a reel but slower and bouncier. Lots of jumping back to the open A string between melody notes, which makes a nice "drone" sound.',
      abc: `M:C|
L:1/8
K:D
|:AF|"D"DAFA DAFA|defe dcBA|"A"eAfA gAfA|(3efe (3dcB AGFE|"D"DAFA DAFA|defe dcBA|"A"eAfA gece|"D"d2f2 d2:|
|:cd|"A"eA(3AAA fA(3AAA|gA(3AAA fA(3AAA|eAfA gAfA|(3efe (3dcB (3ABA (3GFE|"D"DAFA DAFA|defe dcBA|"A"eAfA gece|"D"d2f2 d2:|`
    },
    {
      id: 'bluehill', name: 'The Boys of Bluehill', meta: 'Irish hornpipe · key of D · 4/4', bpm: 110, swing: true,
      tip: 'One of the first hornpipes everyone learns. Watch the quick triplet "B-c-d" in bar 2; pick it down-up-down.',
      abc: `M:C|
L:1/8
K:D
|:dB|"D"BAFA DAFA|"G"BA(3Bcd "A7"e2de|"D"fagf "A7"egfe|"D"dfed "G"BcdB|"D"BAFA DAFA|"G"BA(3Bcd "A7"e2de|"D"fagf "A7"egfe|"D"d2f2 d2:|
|:fg|"D"afdf a2gf|"Em"efga "A7"b2ag|"D"fagf "A7"egfe|"D"dfed "G"BcdB|"D"BAFA DAFA|"G"BA(3Bcd "A7"e2de|"D"fagf "A7"egfe|"D"d2f2 d2:|`
    },
    {
      id: 'soldiers', name: "Soldier's Joy", meta: 'Reel · key of D · 4/4', bpm: 120,
      tip: 'One of the oldest tunes around, played everywhere from Newfoundland kitchens to Appalachian square dances. The A part rocks between A, F# and D.',
      abc: `M:C|
L:1/8
K:D
FG|"D"AFDF AFDF|A2d2 d2cB|AFDF AFDF|"A"G2E2 E2FG|"D"AFDF AFDF|A2d2 d2(3efg|fafd "A"egec|"D"d2d2 d2:|
|:de|"D"f2fd fagf|"A"e2ec egfe|"D"f2fd fagf|"A"edcB A2de|"D"fdfd fagf|"A"ecec egfe|"D"fafd "A"egec|"D"d2d2 d2:|`
    },
    {
      id: 'stannes', name: "St. Anne's Reel", meta: 'Reel · key of D · 4/4', bpm: 120,
      tip: 'A French-Canadian favourite played all over Atlantic Canada. Smooth runs; the B part reaches up to B (7th fret on the high e).',
      abc: `M:C|
L:1/8
K:D
|:de|"D"f2fg fedB|A2F2 DFAF|"G"B2G2 DGBG|"A7"ABAG F2A2|"D"f2fg fedB|A2F2 DFAF|"G"BGBd "A7"cAce|"D"d2f2 d2:|
|:ag|"D"f2fe defg|"G"a2g2 g2gf|"A7"efed cdeg|"D"b2a2 "A7"a2ag|"D"f2fe defg|"G"a2g2 "Em"g2gf|"A7"efed cdeg|"D"f2d2 d2:|`
    },
    {
      id: 'mcleods', name: "Miss McLeod's Reel", meta: 'Reel · key of G · 4/4', bpm: 120,
      tip: 'A Scottish tune that every Irish and Newfoundland session knows. The B part jumps up to high G; watch the quick climb to high C (8th fret, high e) in its 4th bar.',
      abc: `M:C|
L:1/8
K:G
BA|:"G"G2BG DGBG|B2BA BcBA|G2BG DGBG|"D"A2AG "Am"AcBA|"G"G2BG DGBG|B2BA B2d2|"Em"e3f edef|"G"gedB "Am"AcBA:|
|:"G"G2gf "Em"edeg|"G"B2BA BcBA|G2gf "Em"edeg|"D"a2ag "Am"ac'ba|"G"g2gf "Em"edeg|"G"BcBA B2d2|"Em"edcB "C"cdef|"G"gedB "G"A2G2:|`
    },
    {
      id: 'blacksmith', name: 'The Merry Blacksmith', meta: 'Irish reel · key of D · 4/4', bpm: 120,
      tip: 'Also called The Boys of the Lake. The A part rolls around the open A and D strings; the B part starts with a jump up to high C# (9th fret, high e).',
      abc: `M:C|
L:1/8
K:D
A|:d2dA BAFA|AFdA BAFA|ABde f2ed|Beed Beef|d3A BAFA|AFdA BAFA|ABde f2ec|dBAF D4:|
|:ac'ag fafe|d3A BAFA|ABde f2ed|Beed Beef|ac'ag fafe|d3A BAFA|ABde f2ec|dBAF D4:|`
    },
    {
      id: 'maid', name: 'The Maid Behind the Bar', meta: 'Irish reel · key of D · 4/4', bpm: 120,
      tip: 'A big session reel (Aly Bain\'s setting). The B part opens on a long high A and then races; practise the B part halves first.',
      abc: `M:C|
L:1/8
K:D
DE||FAAB AFED|FAAB A2de|fBBA Bcde|f2gf edBA|FAAB AFED|FAAB ABde|fBBA BcdB|[1 AFEF D2DE:|[2 AFEF D2z2||
|:a3g fdde|fdad fddf|efga beef|gebe geeg|faaf bfaf|defd efde|fBBA BcdB|AFEF D4:|`
    },
    {
      id: 'cooleys', name: "Cooley's Reel", meta: 'Irish reel · E minor · 4/4', bpm: 120,
      tip: 'Maybe the most played reel in the world, named after the accordion player Joe Cooley. The last step before the Apron: driving low E-string notes against the open B string.',
      abc: `M:C|
L:1/8
K:Em
F|EBBA B2EB|B2AB dBAG|(3FED AD BDAD|FDFA dAFD|EBBA B2EB|B2AB defg|afef dBAF|DEFD E2:|
|:gf|eBB2 egfg|eBB2 gedB|A2FA DAFA|BAFA defg|eBB2 egfg|eBB2 defg|afef dBAF|DEFD E2:|`
    }
  ];

  // Read each tab, then make every bar fit the time signature: apply any
  // hand-written rhythm, and otherwise squeeze or stretch odd-width bars.
  const ABC = typeof module !== 'undefined' && module.exports ? require('./abc.js') : root.TradABC;
  TUNES.forEach(t => {
    if (t.abc) return;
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

  // ABC tunes: abc.js reads the notes, endings and repeats, and fills in chords.
  ABC_TUNES.forEach(def => TUNES.push(ABC.tuneFromABC(def)));
  // Easiest first in menus.
  const LADDER = ['jinglebells', 'wewish', 'silentnight', 'kettle', 'johnryans', 'egans', 'maggie', 'britches', 'mussels', 'ballydesmond', 'denismurphy', 'washerwoman', 'quaker', 'haste', 'ocean', 'blarney', 'swallowtail', 'kesh', 'morrisons', 'harvest', 'bluehill', 'soldiers', 'stannes', 'silver', 'mcleods', 'blacksmith', 'drowsy', 'maid', 'cooleys', 'apron'];
  TUNES.sort((a, b) => (LADDER.indexOf(a.id) + 1 || 99) - (LADDER.indexOf(b.id) + 1 || 99));

  // ---- Shared helpers for Practice mode and Kitchen Party ----
  const TUNINGS = ABC.TUNINGS;

  // Apply hornpipe swing (~62%/38% bounce on 2-slot beats) while preserving beat lines.
  function swingSlot(slot, slotsPerBeat, swing) {
    if (!swing || slotsPerBeat !== 2) return slot;
    const beat = Math.floor(slot / 2);
    const f = slot - beat * 2;                    // 0..2 within the beat
    const ratio = 1.24;                           // 1.0 = straight, 1.24 = classic bouncy hornpipe
    const warped = f <= 1 ? f * ratio : ratio + (f - 1) * (2 - ratio);
    return beat * 2 + warped;
  }

  // Compute trad flatpicking directions ('↓' / '↑') for all notes in one bar.
  function pickDirections(bar, slotsPerBeat) {
    return bar.notes.map((n, idx) => {
      if (slotsPerBeat === 3) {
        const beatPos = ((n.slot % 3) + 3) % 3;
        return Math.abs(beatPos - 1) < 0.25 ? '↑' : '↓';
      }
      const beatIdx = Math.floor(n.slot / 2);
      const hasSixteenth = bar.notes.some(m => Math.floor(m.slot / 2) === beatIdx && Math.abs((m.slot % 1) - 0.5) < 0.15);
      if (hasSixteenth) {
        const sub = Math.round((n.slot - beatIdx * 2) * 2);
        return sub % 2 === 0 ? '↓' : '↑';
      }
      const inBeat = n.slot - beatIdx * 2;
      if (Math.abs(inBeat - Math.round(inBeat)) > 0.15) {
        // Triplet inside a 4/4 bar: alternate down-up-down across the group.
        return idx % 2 === 0 ? '↓' : '↑';
      }
      return Math.round(inBeat) % 2 === 0 ? '↓' : '↑';
    });
  }

  // Remap a note's string/fret for an alternate tuning (Standard keeps original tab fingerings).
  function remapNote(note, tuningId = 'standard', prevFret = null) {
    if (!tuningId || tuningId === 'standard') return note;
    const placed = ABC.place(note.midi, tuningId, prevFret);
    return Object.assign({}, note, { string: placed.string, si: placed.si, fret: placed.fret, midi: placed.midi });
  }

  // Shared hardware/musical settings synced between Practice mode and Kitchen Party.
  const SHARED_KEY = 'trad-shared-v1';
  const SHARED_DEFAULTS = { sens: 1.6, lat: 60, oct: true, tuning: 'standard', capo: 0, swing: true };
  function loadShared() {
    const out = Object.assign({}, SHARED_DEFAULTS);
    if (typeof localStorage === 'undefined') return out;
    try {
      const s = JSON.parse(localStorage.getItem(SHARED_KEY));
      if (s) return Object.assign(out, s);
      // One-time migration from legacy per-page keys.
      const f = JSON.parse(localStorage.getItem('trad-follower-v1')) || {};
      const g = JSON.parse(localStorage.getItem('trad-game-v1')) || {};
      for (const k of ['sens', 'lat', 'oct']) {
        if (g[k] !== undefined) out[k] = g[k];
        else if (f[k] !== undefined) out[k] = f[k];
      }
    } catch (e) {}
    return out;
  }
  function saveShared(patch) {
    if (typeof localStorage === 'undefined') return;
    try {
      const cur = loadShared();
      Object.assign(cur, patch);
      localStorage.setItem(SHARED_KEY, JSON.stringify(cur));
    } catch (e) {}
  }

  // ---- Custom ABC tunes saved in localStorage ----
  const CUSTOM_KEY = 'trad-custom-abc-v1';
  function loadCustomDefs() {
    if (typeof localStorage === 'undefined') return [];
    try { const arr = JSON.parse(localStorage.getItem(CUSTOM_KEY)); return Array.isArray(arr) ? arr : []; }
    catch (e) { return []; }
  }
  function saveCustomDefs(defs) {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(defs)); } catch (e) {}
  }
  function addCustomABC(abcText, opts = {}) {
    const p = ABC.parseABC(abcText);
    const title = (opts.name || p.meta.T || 'Custom Tune').trim();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tune';
    const id = opts.id || `custom-${slug}-${Date.now().toString(36).slice(-4)}`;
    const def = { id, name: title, abc: abcText.trim(), custom: true };
    // Use the tune's own Q: tempo line (e.g. "Q:1/4=70") if it has one.
    const q = /^Q:\s*(?:[^=\n]*=)?\s*(\d+)/m.exec(abcText);
    if (opts.bpm) def.bpm = +opts.bpm;
    else if (q && +q[1] >= 30 && +q[1] <= 240) def.bpm = +q[1];
    const tune = ABC.tuneFromABC(def);
    const existing = TUNES.findIndex(t => t.id === id);
    if (existing >= 0) TUNES[existing] = tune;
    else TUNES.push(tune);
    const defs = loadCustomDefs().filter(d => d.id !== id);
    defs.push(def);
    saveCustomDefs(defs);
    return tune;
  }
  function removeCustomABC(id) {
    const idx = TUNES.findIndex(t => t.id === id && t.custom);
    if (idx >= 0) TUNES.splice(idx, 1);
    saveCustomDefs(loadCustomDefs().filter(d => d.id !== id));
  }
  loadCustomDefs().forEach(def => {
    try { TUNES.push(ABC.tuneFromABC(Object.assign({ custom: true }, def))); } catch (e) {}
  });

  // ---- One-tap tune links: page.html#addtune=<base64url ABC> ----
  // The part of a link after "#" never leaves the browser, so the tune
  // travels only inside the link itself. We save it as a custom tune here
  // (same id each time, so tapping the link twice doesn't make a copy),
  // then tidy the address bar. `linkedTuneId` tells the page what arrived.
  let linkedTuneId = null;
  try {
    const m = /[#&]addtune=([A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (m) {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const abcText = new TextDecoder().decode(bytes);
      const title = (ABC.parseABC(abcText).meta.T || 'Linked tune').trim();
      const id = 'custom-link-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      addCustomABC(abcText, { id });
      linkedTuneId = id;
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) { console.warn('Could not read tune link', e); }
  // If a tune link is opened while the page is already showing, reload so it is read.
  try { addEventListener('hashchange', () => { if (/addtune=/.test(location.hash)) location.reload(); }); } catch (e) {}

  // ---- Export / Import progress, settings & custom ABC tunes ----
  const BACKUP_KEYS = [SHARED_KEY, 'trad-follower-v1', 'trad-game-v1', CUSTOM_KEY];
  function exportBackup() {
    const data = {};
    if (typeof localStorage !== 'undefined') {
      BACKUP_KEYS.forEach(k => {
        const raw = localStorage.getItem(k);
        if (raw !== null) {
          try { data[k] = JSON.parse(raw); } catch (e) {}
        }
      });
    }
    return JSON.stringify({ app: 'trad-tune-follower', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
  }
  function importBackup(jsonText) {
    const parsed = JSON.parse(String(jsonText || ''));
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      throw new Error('Not a valid Trad Tune Follower backup file.');
    }
    let count = 0;
    if (typeof localStorage !== 'undefined') {
      BACKUP_KEYS.forEach(k => {
        if (parsed.data[k] !== undefined) {
          localStorage.setItem(k, JSON.stringify(parsed.data[k]));
          count++;
        }
      });
    }
    return count;
  }

  const api = { TUNES, linkedTuneId, parseTab, OPEN, TUNINGS, swingSlot, pickDirections, remapNote, loadShared, saveShared, addCustomABC, removeCustomABC, exportBackup, importBackup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradTunes = api;
})(typeof window !== 'undefined' ? window : globalThis);
