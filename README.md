# Trad tune follower

A practice page that listens to your guitar through the microphone and follows
along in the tab. The next note lights up orange, turns green when you play it,
and the page tells you what it heard when you miss.

## Using it

- **Easiest:** download `trad-tune-follower.html` and double-click it. It opens in
  Chrome or Edge, and they ask for the microphone the first time.
- **On a phone:** the page has to be served from an `https://` address, because
  phones only give the microphone to secure pages. GitHub Pages does this for free.

Modes:

- **Follow me** waits for you. Take it as slowly as you like.
- **Play in time** counts you in with a metronome and moves at the tempo. You
  get a score, your average timing, and a count of clean runs in a row. After
  three clean runs it offers +5 bpm, the same rule as your practice plan.
- **Hear it** plays the selected part so you know how it should sound.
- Pick a **part** (A, B, or a 4-bar phrase) from the menu, and tick **Loop** to repeat it.
- Tap any note in the tab to start from there.

Tips: tune up first (the "What I hear" panel works as a tuner). Put the phone or
laptop within a metre of the soundhole. If soft notes get missed, move
**Pick sensitivity** left in Settings.

## Kitchen Party (the game)

Download `kitchen-party-game.html` and double-click it, or use the link at the
top of practice mode. Pick a level, or press **Space** to start the next one
you haven't beaten.

- The six strings are lanes, with the high e on top, just like the tab. Fret
  numbers slide in from the right. Play each one as it crosses the brass line.
- **Perfect** (within 70 ms) is worth 100 and **Good** is worth 50. Every 10
  notes in a row raise the multiplier, up to ×4. A miss resets it.
- Grades: S is 95% accuracy or more, A is 85%, B is 70%, C is 50%.
- A B or better unlocks the next level. Each tune's Session level unlocks the next tune. There are
  27 tunes, easiest first, and The Mason's Apron is the final boss:
  - **Polkas:** The Kettle's On, John Ryan's, Egan's, Maggie in the Woods, Britches Full of Stitches.
    Mussels in the Corner is always open (week 1 of the practice plan) and leads on to the Ballydesmond
    Polka and Denis Murphy's Slide.
  - **Jigs:** The Irish Washerwoman, Merrily Kiss the Quaker, Haste to the Wedding, Out on the Ocean,
    The Blarney Pilgrim, The Swallowtail, the Kesh, Morrison's.
  - **Hornpipes:** Harvest Home, The Boys of Bluehill.
  - **Reels:** Soldier's Joy, St. Anne's, The Silver Spear, Miss McLeod's, The Merry Blacksmith,
    Drowsy Maggie, The Maid Behind the Bar, Cooley's, then **The Mason's Apron**. The Apron has two
    short B part drills, each played four times, before you take on the whole tune.
- **The Kettle's On** is an original polka written for this app. It's the easiest tune in the game:
  all first position, frets 0 to 4 on four strings.
- One run a day keeps your daily streak going.
- Keys: **Space** starts or plays again, **R** restarts, **Enter** goes to the next level, **Esc** goes back to levels.

### The backing band

Every run has a synthesised session band. Each track has a volume slider under the highway:

- **Bodhrán:** a deep thump on each beat with lighter taps between them ("DUM-ta" for reels, "DUM-ta-ta" for jigs).
- **Chords:** a soft accordion-like pad and bass notes that follow the chord names written above the tab.
- **Fiddle:** plays the tune, but only when you earn it. With "each note you hit", it answers every note
  you hit. With "along with you" (headphones only), it plays on the beat and drops out after a miss until you hit again.
- **Crowd:** a kitchen-party murmur that gets louder as your multiplier rises, cheers every 10 notes in
  a row, and dips when you miss.
- **Click:** the metronome. It's off by default, because the bodhrán keeps time.

**Why the laptop mic doesn't mistake the band for you.** The detector only wakes up on a sharp, bright
"pick" sound, and the band is built to never make one:
- The drum and bass are low, round waves.
- The pad fades in slowly and uses dull triangle waves.
- The crowd is a steady hiss.

The fiddle is the only bright sound, so the game writes down exactly when it played each fiddle note and
ignores anything the mic picks up within 80 ms of it. Tested with the band mixed into fake guitar audio:
- The band alone, even loud: **0** fake hits in either tune.
- With guitar on top at a sensible band volume: 97–99% of notes still caught.

If the band is louder at the mic than your guitar, notes start getting missed, so keep it at moderate volume.

## How the code is laid out

| File | What it does |
|---|---|
| `pitch.js` | Hearing notes. `detectPitch` is the tuner (YIN method). `bestNote` works out which note a pick added, even with other strings ringing. `NoteListener` spots each pick and turns it into a "you played X" event. |
| `tunes.js` | The tunes as plain tab text (copied from your plan), plus `parseTab`, which reads tab into a list of notes with timings. |
| `app.js` | The screen and the following logic: drawing the tab and fretboard, the microphone, Follow me, Play in time, Hear it, and scoring. |
| `band.js` | The backing band: bodhrán, chord pad and bass, fiddle, crowd and metronome, all synthesised with Web Audio. |
| `game.js` + `game.html` | The game. Levels and unlocks, the highway (a canvas redrawn every frame), scoring, grades and the daily streak. |
| `index.html` | Layout and styles. It loads the three scripts. |
| `abc.js` | Reads ABC notation (the text format most trad tune sites use) and turns it into the same note list as tab, with fret positions, repeats, endings and chords. |
| `build.py` | Glues each page into a single file: `trad-tune-follower.html` and `kitchen-party-game.html`. |
| `test/` | `node test/test.js` checks the note detection on fake guitar audio. |

### How hearing a note works, in plain terms

1. **Spot the pick.** Every 16 ms the app looks at the last third of a second
   of sound. It splits that into 5 ms blocks and measures how jagged each
   block is. A pick hitting a string makes a sudden jagged burst. When a block
   is much more jagged than the blocks just before it, that's a new note.
2. **Find what's new.** Open strings keep ringing, which confuses an ordinary
   tuner. So the app measures the sound for 64 ms just before the pick and
   64 ms just after it, and looks at what got louder.
3. **Match a fingerprint.** A string playing A (220 Hz) also sounds 440, 660,
   880 Hz and so on. These are its harmonics. For every note on the guitar, the
   app adds up how much its first six harmonics grew. The best total wins.
4. **Octave check.** A note's harmonics include those of the note an octave
   higher, so "an octave too high" is the classic mistake. If the winner is F,
   the app checks F/2, F/3 and F/4 for sound at their extra harmonics, and
   picks the lower note if it finds some.
5. **Judge it.** It counts as right if the expected note won, won an octave
   off, or came a close second (80% of the winner). In Follow me, if you play
   the note *after* the expected one, the app marks the skipped note red and
   carries on, so it can't get stuck out of step with you.

## Adding a tune

**From ABC (easiest):** add an entry to `ABC_TUNES` in `tunes.js` with an `id` and the ABC text
(from thesession.org, say), then add the id to `LADDER`. `abc.js` turns the ABC into notes on the
guitar (lowest fret, an octave down like guitar tab), works out the repeats and endings, and builds
the practice parts. If the ABC has no chords, it picks simple ones (I, IV, V and friends) for the band.

**From tab:** add an entry to `TUNES` in `tunes.js`. Paste the tab (6 lines per system, 3
characters per eighth note), set the time signature with `beatsPerBar` and
`slotsPerBeat`, and list the play order as `[label, firstBar, lastBar]` chunks.
Bars are counted from 0. Then run `python3 build.py` to rebuild the single file.

## Test results (fake guitar audio)

- Every note from low E to the 12th fret on the high e is identified.
- Both tunes played in full at 60, 90 and 120 bpm, with strings left ringing:
  every pick heard exactly once, 887 of 888 judged right.
- The six batch-1 tunes (John Ryan's, Egan's, Maggie in the Woods, Britches, Ballydesmond,
  Denis Murphy's) at 60, 90 and 120 bpm: every pick heard once, 98–100% judged right
  (John Ryan's at 60 bpm was 143 of 146).
- The six batch-2 jigs at 60, 90 and 120 bpm: every pick heard once, 98–100% judged right
  (Merrily Kiss the Quaker at 120 bpm was 231 of 236; the slips are low open strings mistaken
  for one of their overtones).
- Batch 3 (Morrison's, Harvest Home, Boys of Bluehill, Soldier's Joy, St. Anne's) and batch 4
  (Miss McLeod's, Merry Blacksmith, Maid Behind the Bar, Cooley's): every pick heard once, 98–100%
  judged right at every tempo.
- 16 of 17 deliberate wrong notes (1 or 2 frets off) caught.
- End to end in Chrome with the fake guitar audio fed in as the microphone: Mussels in the Corner 116/116
  notes followed; Kesh Jig 179/180, with one note the app skipped and then carried on.

Real guitars, rooms and microphones differ from the fake audio, so expect to
adjust Pick sensitivity and Mic delay in Settings.
