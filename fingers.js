// fingers.js: which fretting-hand finger plays each note, and which fingers
// to leave planted.
//
// Two simple rules guitar teachers use for this kind of melody:
//
// 1. "One finger per fret." In first position your index (1) plays fret 1,
//    middle (2) fret 2, ring (3) fret 3 and pinky (4) fret 4. If the tune
//    goes higher, the whole hand slides up so the four fingers cover four
//    frets in a row (the "position"), and it comes back down when it can.
//
// 2. "Leave it down until you need it." Once a finger presses a note, keep it
//    there while you play other strings, as long as nothing forces it up. It
//    has to come up when:
//      - that same finger is needed somewhere else,
//      - you play the same string open or lower down (a held finger higher up
//        the string would change the note), or
//      - the hand shifts position.
//    If you come back to the very same note before then, the finger never
//    needed to move. That's a planted finger, an "anchor", and it's what this
//    file looks for. Morrison's Jig is full of them: finger 2 sits on the D
//    string while the open B and high e strings ring around it.
(function (root) {
  // Work out fingers and anchors for a list of notes in playing order.
  // Each note needs .si (string index, 0 = high e ... 5 = low E) and .fret.
  // Adds to each note:
  //   finger: 0 for an open string, otherwise 1-4
  //   holds:  anchors that should stay down while this note is played
  // Returns the list of anchors: {si, fret, finger, from, to, notes:[indexes]}
  // where from/to are the first and last note of the anchor.
  function plan(notes) {
    let pos = 1;                       // fret under the index finger
    const held = {};                   // finger -> {si, fret, idx: [note indexes]}
    const anchors = [];
    const release = f => {
      const h = held[f];
      // Only worth showing if other notes come in between (a plain repeat of
      // the same note doesn't need a reminder to stay put).
      if (h && h.idx[h.idx.length - 1] - h.idx[0] >= h.idx.length) anchors.push({ si: h.si, fret: h.fret, finger: +f, from: h.idx[0], to: h.idx[h.idx.length - 1], notes: h.idx });
      delete held[f];
    };
    const releaseAll = () => Object.keys(held).forEach(release);

    notes.forEach((n, i) => {
      if (n.fret === 0) {
        // An open string: any finger held on this string has to come up.
        Object.keys(held).forEach(f => { if (held[f].si === n.si) release(f); });
        n.finger = 0;
        return;
      }
      // Choose the hand position.
      let p = pos;
      if (n.fret <= 3) p = 1;                          // low frets: back to first position
      else if (n.fret < p) p = n.fret <= 4 ? 1 : n.fret;
      else if (n.fret > p + 3) p = n.fret - 3;         // reach up: pinky on this fret
      if (p !== pos) { releaseAll(); pos = p; }
      const f = n.fret - pos + 1;
      n.finger = f;

      const h = held[f];
      if (h && h.si === n.si && h.fret === n.fret) { h.idx.push(i); return; }   // same note again: it stayed down
      if (h) release(f);                                // this finger is needed somewhere new
      // Fingers higher up this same string would change the note: lift them.
      Object.keys(held).forEach(g => { if (held[g].si === n.si && held[g].fret > n.fret) release(g); });
      held[f] = { si: n.si, fret: n.fret, idx: [i] };
    });
    releaseAll();

    notes.forEach(n => { n.holds = []; });
    anchors.forEach(a => {
      for (let i = a.from; i <= a.to; i++) notes[i].holds.push(a);
    });
    return anchors;
  }

  const api = { plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TradFingers = api;
})(typeof window !== 'undefined' ? window : globalThis);
