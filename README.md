# Trad tune follower

A browser-based traditional guitar practice coach and rhythm game that listens to your acoustic guitar through the microphone (no cable required). Everything runs locally in your browser — no audio ever leaves your device.

## Using it

- **Easiest (desktop):** run `python build.py` and double-click `trad-tune-follower.html` or `kitchen-party-game.html` in Chrome or Edge.
- **On a phone:** serve over `https://` (e.g. GitHub Pages), because mobile browsers only allow microphone access on secure origins.

### Practice mode (`index.html` / `trad-tune-follower.html`)

- **Follow me** waits for you note by note on a 12-fret (auto-shifting up to fret 15) fretboard diagram. The next note lights up orange, turns green when played, and tells you what it heard when you miss.
- **Play in time** counts you in with either the **Backing band** (bodhrán, chords, bass), a **Metronome**, or **Silent**, scores your accuracy and timing offset, tracks consecutive clean runs, and offers `+5 bpm` after three clean runs.
- **Hear it** plays the tune using a synthesized Karplus-Strong acoustic guitar.
- **Start / Stop listening** toggles the microphone cleanly at any time.
- **Tap any note** in the tab to start from there (works in Follow me, Play in time, and Hear it).
- **🎤 Mic check** (practice page and game menu): pluck each open string; each lights green when heard, every pick is named with where it probably is on the neck, and it tells you if the mic is blocked, silent, or hearing sound without clear picks. Pick sensitivity can be adjusted right there.
- **Speed slider** (10%–150% of the tune's normal tempo; the bpm box goes down to 10 bpm). Changing it mid-run restarts from the current bar.
- **Pause** (Space) freezes the audio clock, so the tune, the band and the moving tab all stop and carry on together. **⏮ Bar / Bar ⏭** (Left / Right arrow) jump back or forward a bar, with one bar of count-in.
- **Custom A–B bar loops**: click any two bar numbers to drill just that range, and tick **Loop** to repeat it.
- **Pick directions (`↓` / `↑`) & chords**: displayed cleanly above the tab and next-note panel (toggleable in Settings).
- **6-string Guitar Tuner**: built-in chromatic & per-string tuner that adapts to your selected tuning and capo.
- **Alternate tunings, Capo & Swing**: switch between Standard (`EADGBE`), Drop D (`DADGBE`), and `DADGAD`, set a Capo (`0–7` frets, transposing detector and backing band), and toggle authentic hornpipe swing for *Harvest Home* and *The Boys of Bluehill*.
- **Auto mic-delay calibration**: 6-click calibration wizard in Settings plus one-click post-run timing suggestions, synced automatically with Kitchen Party.
- **Custom ABC import**: paste any ABC tune (e.g. from thesession.org) to add it to both Practice mode and Kitchen Party, plus **Export / Import backup** (JSON) for your progress, settings, and custom tunes.

## Kitchen Party (the game: `game.html` / `kitchen-party-game.html`)

A Guitar Hero / Rocksmith-style sideways scrolling tab highway for real acoustic guitar.

- Six colour-coded strings (`e B G D A E`, adapting to Drop D / DADGAD) run left-to-right like tab. Open strings (`0`) render as crisp hollow rings, fretted notes as solid pills, and high-position shifts (`fret 5+`) carry a bright outer halo.
- Pluck each note as it crosses the glowing brass hit line. Hit strings physically vibrate with golden spark bursts, and streaks at `×3`/`×4` light up the highway.
- **Hear it** on every tune and Session Set plays the whole thing at a steady speed, with no microphone. Rounds and Speed apply.
- **Watch demo** lets you preview how the highway plays and sounds (including a **"Click any level to watch demo"** toggle) without needing a microphone.
- **Free play (unlock all)** is on by default, so every tune and level is open. **Rounds (`Auto 2×–3×` / `1×` / `2×` / `3×`)** and a **Speed slider (10%–200%)** let you pick tune length and pace. During a level, **Slower / Faster** (or the `[` and `]` keys) change the speed by 10% and restart the level.
- **Session Sets (Medleys)**: 4 seamless multi-tune medleys (~2.5–3.5 minutes each, played back-to-back without stopping): *Kitchen Polka Set*, *Classic Jig Set* (*Washerwoman → Kesh → Morrison's*), *Swung Hornpipe Set*, and the *Grand Reel Boss Set* (*Silver Spear → Cooley's → The Mason's Apron*).
- **Build your own set**: at the top of the level screen, pick any tunes in any order, then **Play it** (with the mic) or **Hear it** (demo). Tunes of the same kind share one tempo; mixing kinds (say, a jig into a reel) changes the tempo and beat at the join. Rounds and Speed apply here too, and your last set is remembered.
- **Pause / Resume (`P`)** stops the band cleanly and resumes with a 1-bar count-in.
- **Post-run miss heatmap & Practice drill link**: shows bar-by-bar accuracy and links directly to Practice mode pre-loaded on the exact bars you missed.
- **Scoring & grades**: **Perfect** (≤ 70 ms) = 100 pts, **Good** = 50 pts; every 10 notes in a row raises the multiplier up to `×4`. Grades: `S` ≥ 95%, `A` ≥ 85%, `B` ≥ 70% (unlocks next level), `C` ≥ 50%, `D` < 50%.
- **30 tunes** (27 trad tunes plus 3 Christmas songs) up to real Irish session speeds, culminating in **The Mason's Apron — Final boss (195 bpm)**:
  - **Christmas (slow warm-ups, 45–110 bpm):** Jingle Bells (chorus), We Wish You a Merry Christmas, Silent Night.
  - **Polkas (up to 125 bpm):** The Kettle's On, John Ryan's, Egan's, Maggie in the Woods, Britches Full of Stitches, Mussels in the Corner, Ballydesmond Polka.
  - **Slide & Jigs (up to 112–115 bpm):** Denis Murphy's Slide, The Irish Washerwoman, Merrily Kiss the Quaker, Haste to the Wedding, Out on the Ocean, The Blarney Pilgrim, The Swallowtail, The Kesh, Morrison's.
  - **Swung Hornpipes (up to 148 bpm):** Harvest Home, The Boys of Bluehill.
  - **Reels (up to 175–195 bpm):** Soldier's Joy, St. Anne's, The Silver Spear, Miss McLeod's, The Merry Blacksmith, Drowsy Maggie, The Maid Behind the Bar, Cooley's, and **The Mason's Apron** (with two dedicated B-part drills before the full tune).
- Keys: **Space** starts or replays, **P** pauses/resumes, **R** restarts, **Enter** goes to the next level, **Esc** returns to levels (and releases the microphone).

### Accordion mode (one-row, 10-button box in C)

Pick **Instrument → Accordion (C box)** on the game's level screen. Every tune is moved into C (a one-row box only has the notes of its own key), and the highway has **one lane per button**, like the guitar's string lanes:

- Button 1 (nearest your chin) is the top lane and button 10 the bottom, the way the box sits when you hold it.
- **Red notes with → mean PUSH** the bellows in. **Blue notes with ← mean PULL** them out.
- Chord labels and the backing band move into C too, so they match your box.
- **Bass lane** (on by default, tick box on the level screen): four extra lanes, L1–L4, under the buttons for the left hand (L1 C/G chord, L2 C/G bass, L3 F chord, L4 F bass; push/pull). Squares show an "oom-pah": the bass button on each beat and the chord button on the off-beat, in the bellows direction the melody is going. A dashed outline means the written chord isn't on the box that way, so the home chord stands in. The layout lives in `BASS` in `accordion.js`. These lanes are a guide and aren't scored: in tests, playing bass along with the melody lowered how many melody notes the mic caught.
- The right note in any octave counts, because boxes differ by an octave between makers.
- The listener also hears a note **change** with no attack (letting go of one button as you press the next), and a **re-press** of the same button. That's the `pitchOnsets` option in `pitch.js`, which is only turned on in accordion mode.

**Practice mode** has the same switch (Instrument, top right; the two pages share the setting). In accordion mode the tab has one line per button, like the game (1 at the top, 10 at the bottom), with red → notes for push and blue ← for pull, plus the left-hand guide lanes L1–L4 (Settings: "show the left-hand bass lanes"). The fretboard is replaced by a picture of your 10 buttons with the push and pull note under each one: the button to play now is filled in its bellows colour, and the next two have dashed rings. "Play this next" says when the bellows turn around. Hear it plays a simple two-reed accordion sound in C, and Follow me and Play in time use the accordion listener.

`accordion.js` holds the button layout (button 3 push is the home note; the C scale is 3↑ 3↓ 4↑ 4↓ 5↑ 5↓ 6↓ 6↑) and `fitTune()`, which picks the transposition and octave, then the button and bellows direction for each note. When a note is on two buttons (G is 1 pull and 2 push on a C box), it keeps the bellows going the same way as the note before.

### The backing band (`band.js`)

All audio is synthesized live with Web Audio through a subtle wooden-room impulse reverb — zero audio files:

- **Bodhrán:** tempo-scaled skin thump (tight cut-time 2-feel on fast reels, `"DUM-ta-ta"` on jigs, swung offbeats on hornpipes).
- **Chords:** warm low-passed accordion pad and root/fifth bass following the chord changes (transposed automatically for capo).
- **Fiddle:** violin-body formant-filtered lead with subtle bow breath and vibrato that answers each hit (or plays along on headphones).
- **Foot / Crowd:** rhythmic wooden floorboard foot-taps on the beat that build with your multiplier, plus celebratory cheers on 10-note milestones and level clears.
- **Acoustic Guitar (Demo & Hear it):** fractional-delay Karplus-Strong plucked-string synthesis cached per pitch.
- **Speaker-safe mic tracking:** the band avoids sharp high-frequency pick transients, and Kitchen Party's fiddle echo filter matches pitch class and echo arrival window so speaker bleed is ignored without dropping fast 16th-note runs.

## How the code is laid out

| File | What it does |
|---|---|
| `pitch.js` | Fast FFT-accelerated DSP: O(N log N) FFT-YIN tuner (`detectPitch`, ~0.5 ms), single packed zero-padded FFT differential harmonic matcher (`bestNote`, ~0.7 ms), and multi-event `NoteListener` with brightness-jump onset detection. |
| `abc.js` | Safe ABC notation parser (no `eval`), repeat/ending & pickup-note folding, inline `[K:...]` key changes, auto-harmonizer, and alternate-tuning fret placement (`Standard`, `Drop D`, `DADGAD`). |
| `tunes.js` | Built-in tab and ABC tunes, hornpipe swing helper, flatpicking direction generator, shared settings sync, custom ABC storage, and JSON backup/restore. |
| `miccheck.js` | The Mic check pop-up, shared by both pages: its own mic connection and NoteListener, a level bar, the six open strings that light up when heard, and hints when nothing is heard. |
| `fingers.js` | Fretting-hand fingers. Uses "one finger per fret" to pick a finger (1–4) for each note, then finds planted fingers: notes you come back to before that finger is needed anywhere else, so it can stay down. Practice mode shows them as small orange numbers and orange bands on the tab (Settings: "Show fingers"). |
| `band.js` | Web Audio session band, Karplus-Strong acoustic guitar synth, formant fiddle, wooden room reverb, and floorboard foot-taps. |
| `app.js` + `index.html` | Practice mode UI, 12-fret fretboard, tab with chords/pick arrows, A–B bar loops, 6-string tuner, latency calibration, and ABC importer. |
| `game.js` + `game.html` | Kitchen Party rhythm highway, vibrating strings & spark particles, Watch Demo mode, Pause/Resume, Free Play, speed control, miss heatmaps, and Practice deep-links. |
| `accordion.js` | One-row accordion layout, `fitTune()` (transpose a tune onto the box and give each note a button and push/pull), and chord-name transposing. |
| `build.py` | Bundles each page into standalone UTF-8 single-file HTML (`trad-tune-follower.html` and `kitchen-party-game.html`). |
| `test/` | `node test/test.js` runs unit tests, 37 single-note checks, all 30 tunes × 3 tempos (90 runs) via Karplus-Strong synthetic guitar (`test/synth.js`), and wrong-note rejection tests. |

## Updating the live site

The script tags in `index.html` and `game.html` end in `?v=DATE`. Change that value in both files whenever you change any `.js` file, so browsers fetch the new code instead of a cached copy.

## Verification

Run the automated test suite and rebuild the single-file bundles:

```bash
node test/test.js
node test/accordion-test.js     # add --quick for one tempo only
python build.py
```

Accordion test (synthetic two-reed accordion audio from `test/accordion-synth.js`, with legato note changes, re-pressed repeats and bellows turnarounds): all 27 tunes fit a C box with no missing notes, and **14,826 of 14,832** notes are judged right at 60, 90 and 120 bpm (**4,944 of 4,944** at 90 bpm with very "wet" 30-cent reed tuning).

Latest test results (synthetic Karplus-Strong guitar audio):
- Unit tests (zero-growth matching, multi-event batching, `needPitch: false`, ABC safety/key changes/pickups, hornpipe swing, DADGAD remapping, pick directions, backup export/import): **all passed**.
- Single notes (`E2` to `E5`, 12 frets): **37/37** detected correctly in >95% of slices.
- Full tune runs across all 27 tunes at 60, 90, and 120 bpm (81 runs total, including preserved repeat pickups): **81/81 passed** (every pick detected once, 98–100% judged right; *The Mason's Apron* also verified at 190–210 bpm with 231/232 judged right).
- Wrong-note rejection: **16/16** caught, **0** false alarms.
