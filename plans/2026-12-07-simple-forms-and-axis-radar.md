---
date: 2026-12-07
state: done
owner: scientist
id: 23
kind: plan
slug: simple-forms-and-axis-radar
---
# Simple Forms, Real Modes, and the Axis Radar

The song was born with sixteenth-century rules: seven-note modes, two-voice counterpoint, word-driven chord changes, and through-composed stepwise melodies. Those rules give a rich, serious sound, and then we bolted ten continuous axes on top (`clarity`, `grounding`, `color`, `lift`, `tension`, `bounce`, `leap`, `blue`, `swing`, `push`) without a unified plan for the space they carve out — and with separate `verse-*` and `chorus-*` Tides drifting out of phase on stylistic axes.

The result exposed two structural problems:

1. **Simplicity is missing from the radar.** The sixteenth-century engine cannot produce a dead-simple blues like Muddy Waters' *Kind Hearted Woman Blues*, a traditional children's song like *Hämä-hämä-häkki*, or a clean modern four-chord pop song. Putting chorale and blues/jazz on the same `color` axis only produces busier harmony — even our diatonic paths are extreme by jazz standards.
2. **A Song must stay one song unless a hybrid switch is explicitly asked for.** Giving `verse` and `chorus` independent out-of-phase style Tides (`swing`, `color`, `blue`) makes a Song sound like two unrelated songs spliced together. Traditional music has one band and one musical world, with the **Arrangement** providing the story arc (*tarinan kaari*). Electronic and hybrid music (such as an ambient verse dropping into a syncopated jungle/breakbeat chorus) *does* want drastic switches between parts — so drastic switches should be **explicit opt-in overrides**, never accidental Tide drift.

This plan establishes a clean **Song-wide musical identity + Arrangement story arc + explicit opt-in override** model, retrofits a unified **Axis Radar**, promotes pentatonic, hexatonic, altered minor, and chromatic scales to first-class **modes**, introduces **cyclic chord templates and harmonic pace**, adds **melodic motif repetition and intentional blue-note microbends**, and includes **11 reproducible `.mp3` reference samples** right in git so every direction can be judged by ear.

---

## Why the current engine cannot be simple

Five structural assumptions currently block simple music across `packages/melody`:

1. **Chords chase syllable stress instead of holding on a bar grid (`guide.ts:changePoints`).** Every stressed syllable, comma, and line start bids for a chord change, capped at `<= 8` beats. An 8-bar verse gets 8–14 chords. Meanwhile `moveCost` penalizes holding the same chord (`+2.5`) and `chordPath` forces a rising tension arc to 75% of the section.
2. **`color` conflates blues simplicity with jazz complexity (`guide.ts`, `chromatic.ts`).** Raising `color` simultaneously enables blues `I7`/`IV7`/`V→IV→I` *and* jazz `iii→vi→ii→V→I`, `maj9`/`min9`, `m7b5`, and tritone subs. Blues is *simpler* than a chorale; jazz is *more complex*. One slider cannot go in both directions.
3. **Every line is through-composed and anti-repetitive (`writer.ts`).** Each section is solved as a fresh Viterbi path with no line-to-line motif reuse (`AAB` blues call-and-response or `AABB` nursery rhyme). Repeating a pitch is penalized (`sameAgain`, `motion[0]`), and the full 7-note diatonic scale leaks hymn/jazz passing tones into what should be a 5-note riff.
4. **Modes are locked to `% 7` diatonic arrays (`scale.ts`).** Pentatonic, blues/hexatonic, whole-tone, altered minors, and chromatic cannot be chosen as the Song's mode; forcing them through `% 7` triad math breaks both harmony and legacy tunes.
5. **Blue notes are quantized to 12-TET piano keys (`writer.ts`, `choir.js`).** A flat third (`b3`) sung stiffly over a major `I7` sounds wrong until the singer bends it upward (+35–60¢) toward the neutral third or cries off `b5 → 4`.

---

## Clean Ownership: Song Identity vs. Story Arc (*tarinan kaari*) vs. Explicit Overrides

We do **not** invent a second form/arc system alongside Arrangements. Each layer owns one clear responsibility:

1. **Part definitions (`packages/parts/<id>/part.ts`) — style-agnostic mechanics only.**
   A `verse`, `chorus`, `pre-chorus`, `bridge`, `refrain`, `outro`, `interlude`, or `flow` defines only its structural mechanics (words vs. wordless, line count, base rhythm). Parts never hardcode blues, pop, or chorale.
2. **Song identity (default for the whole Song) — one coherent band & musical world.**
   A Song chooses **one** `mode`, **one** harmonic `pattern` (`drone`, `shuttle`, `folk`, `blues-8`, `blues-12`, `pop-4`, `jazz`, `chromatic`, `free`), **one** micro-`motif` feel (`aab`, `aabb`, `abab`, `riff`, `free`), and **Song-wide style Tides** (`chordPace`, `departure`, `voicing`, `grounding`, `repeat`, `swing`, `push`, `bend`). Every section of a traditional Song inherits this same world — never jumping genres between verse and chorus.
   *(Bridges and pre-choruses stay inside the same Song world while taking their natural dramatic role: pre-chorus builds to an open `V` cadence; bridge takes a brief idiomatic turnaround/lift like `IV–V` or `IV7–V7` before resolving home.)*
3. **Arrangement (*tarinan kaari*) — the macro story arc & dynamics.**
   Existing Arrangements (`the-song`, `the-ascent`, `the-nocturne`, `the-clockwork`, `the-long-breath`, `the-triptych`, `the-cypher`, and all 5 Joulu Arrangements) already own the story arc through region order, `wordiness`, `ceiling`, `travel`, `tempo` turns, and track dynamics (`solo → duet → choir`, reverb, drums). Dynamic arc Tides (`ceiling`, `wordiness`, choir `lift`) remain per-role (`verse` vs. `chorus`) because quiet intimate verse → lifted full chorus is how traditional songs breathe.
4. **Explicit opt-in region overrides (for electronic / hybrid music).**
   Normally every region in an Arrangement follows the Song's identity. When an Arrangement (or an explicit Contrast Perspective like `progression-chromatic-bridges`) *wants* a drastic stylistic switch — e.g. an ambient `dorian` `drone` verse dropping into a syncopated `shuttle` jungle/breakbeat chorus — it sets an **explicit override** on that region's `instance.parameters` (any subset of `mode`, `pattern`, `motif`, `chordPace`, `departure`, `voicing`, `grounding`, `repeat`, `bounce`, `swing`, `push`, `bend`). Traditional songs never drift into accidental genre switches; hybrid electronic arrangements can drop as hard as they want.

```
Song Identity (Mode + Pattern + Motif + Song-wide style Tides)
  → Role Dynamic Arc (per-role Tides: ceiling, wordiness, choir lift; bridge/pre-chorus role cadence)
  → Explicit Opt-in Override (optional Arrangement instance.parameters or Contrast Perspective)
```

---

## The Axis Radar

### Layer 1 — Song-Wide Discrete Identity (Overridable Explicitly Per Region)

| Dimension | Default Scope | Values | Musical role |
|---|---|---|---|
| **`mode`** | Song-wide (optional region override) | 19 scales across 5, 6, 7, 8, and 12 notes (see *Modes & Scales*) | Melodic pitch vocabulary and natural harmonic backing |
| **`pattern`** | Song-wide (optional region override) | `drone`, `shuttle`, `folk`, `blues-8`, `blues-12`, `pop-4`, `jazz`, `chromatic`, `free` | Cyclic chord pattern inside each section (or `free` through-composed counterpoint) |
| **`motif`** | Song-wide (optional region override) | `free`, `aab`, `aabb`, `abab`, `riff` | Line-to-line melodic repetition inside a 4-line section |

### Layer 2 — The 8-Spoke Axis Radar (and Audit of Existing Axes)

Every continuous axis currently in `packages/tides`, `packages/perspectives/lib/facets.ts`, and `packages/composer` is mapped cleanly here. Note that harmonic pace is named **`chordPace`** so it never collides with `the-cypher`'s `flow` `pace` (rap speech rate).

| Radar Spoke | Setting(s) & Tide Scope | `0.0` (Simple / Restrained) | `1.0` (Complex / Expressive) | Status vs. Today |
|---|---|---|---|---|
| **1. Harmonic Pace** | `progression.chordPace` *(Song-wide Tide)* | Static 2–4 bar holds on a bar grid | Rapid half-bar or word-stress-driven changes | **New.** Replaces forced word-stress `changePoints` when `< 0.85`. |
| **2. Harmonic Departure** | `progression.departure` *(Song-wide Tide)* | Strictly obeys the chosen `pattern` (3 chords stay 3 chords) | Jazz/classical pattern-breaking: secondary dominants, `ii–V`, quick-fours, tritone subs, reharmonizations | **Split out of `color` + subsumes `clarity`.** (`clarity` remains supported as a backwards-compatible alias when `pattern === 'free'`.) |
| **3. Chord Voicing** | `progression.voicing` + `grounding` *(Song-wide Tides)* | Bare root-position triads (`grounding = 1`) or plain chorale triads (`grounding = 0`) | Dominant 7ths (`0.4–0.5` for blues `I7/IV7/V7`) up to `maj9` / `min9` / `m7b5` shells (`1.0`) | **Split out of `color`.** Unifies `verse-grounding`/`chorus-grounding` into Song-wide default. |
| **4. Melodic Repeat** | `melody.repeat` *(Song-wide Tide)* | Through-composed classical lines; anti-repetition active (`sameAgain` penalized) | Blues recitation & nursery hooks; repeated pitches welcome, tight `AAB`/`AABB`/`riff` fidelity | **New.** Unlocks blues hollers, children's songs, and catchy pop hooks. |
| **5. Melodic Leap** | `melody.leap` *(Song-wide Tide)* | Stepwise legato motion | Wide triad leaps, octave jumps, bold hooks | **Consolidated** from `verse-leap`/`chorus-leap` (per-region override still available). |
| **6. Groove** | `melody.bounce`, `swing`, `push` *(Song-wide Tides)* | Straight, square, hymn-like phrasing | Bouncy dotted/fanfare rhythm, triplet swing (`67/33`), and `&`-of-2 / `&`-of-4 anticipations | **Consolidated** to Song-wide by default so verse & chorus share one pocket (explicit drop override available). |
| **7. Choir** | `harmony.lift`, `harmony.tension` *(Dynamic arc / Song-wide)* | Voices below lead in consonant 3rds/5ths/6ths | Lifted voices above lead with 7th/9th color shells | **Existing** (`harmony-lift`, `harmony-tension`). |
| **8. Expressive Bend** | `melody.blue` / `bend` *(Song-wide Tide)* | Pure 12-TET pitches, zero intentional microbends | Authentic blue-note rubs + Chimera microtonal scoops (`+35–60¢` on `b3`), `b5` cries, and phrase fall-offs | **Consolidated & refined** from `verse-blue`/`chorus-blue`. Pentatonic pitch selection moves to `mode`; `bend` drives rubs + microbends. |

*(Dynamic-arc Tides — `verse-ceiling` / `chorus-ceiling`, `verse-wordiness` / `chorus-wordiness`, `span`, `travel` — stay per-role so quiet verse → soaring chorus works automatically across every Arrangement.)*

### Genre Coordinates on the Radar

| Archetype | `mode` | `pattern` | `motif` | `chordPace` | `departure` | `voicing` | `grounding` | `repeat` | `swing` / `push` | `bend` |
|---|---|---|---|---|---|---|---|---|---|---|
| **Muddy Waters (*Kind Hearted Woman*)** | `blues` | `blues-12` | `aab` | `0.20` | `0.10` | `0.45` | `0.90` | `0.85` | `0.75` / `0.40` | `0.90` |
| **Children's Song (*Hämä-hämä-häkki*)** | `major-pentatonic` | `shuttle` (`I–V`) | `aabb` | `0.35` | `0.00` | `0.00` | `0.95` | `0.90` | `0.00` / `0.00` | `0.00` |
| **Modern Pop Hook** | `ionian` / `aeolian` | `pop-4` | `abab` | `0.50` | `0.10` | `0.15` | `0.85` | `0.75` | `0.00` / `0.45` | `0.15` |
| **Hypnotic Modal Vamp / Folk** | `dorian` / `phrygian` | `drone` / `shuttle` | `riff` | `0.15` | `0.05` | `0.05` | `0.95` | `0.80` | `0.15` / `0.20` | `0.30` |
| **Jazz Breaking the Cycle** | `melodic` / `dorian` | `jazz` | `free` | `0.75` | `0.85` | `0.90` | `0.45` | `0.15` | `0.80` / `0.70` | `0.45` |
| **16th-c. Chorale / Classical** | `aeolian` / `harmonic` | `free` | `free` | `0.95` | `0.50` | `0.00` | `0.00` | `0.00` | `0.00` / `0.00` | `0.00` |
| **Altered Minor / Desert** | `phrygian-dominant` | `shuttle` (`I–bII`) | `aab` | `0.30` | `0.15` | `0.10` | `0.80` | `0.65` | `0.10` / `0.20` | `0.35` |
| **Whole-Tone / Chromatic** | `whole-tone` / `chromatic` | `chromatic` | `free` | `0.55` | `0.80` | `0.50` | `0.35` | `0.20` | `0.00` / `0.25` | `0.20` |
| **Hybrid Ambient → Electro Drop** | `dorian` *(Song)* | `drone` → **`shuttle`** *(chorus override)* | `free` → **`riff`** | `0.10` → **`0.55`** | `0.05` | `0.25` | `0.90` | `0.75` | `0.00` → **`push 0.70`** | `0.10` |

---

## Modes & Scales (`packages/melody/lib/scale.ts`)

Pentatonic, hexatonic/blues, altered minor, octatonic, and chromatic become **first-class modes**.

### Why a naive array resize would break music
Stacking every second scale step (`mode[r], mode[r+2], mode[r+4]`) only produces triads on 7-note scales. On minor pentatonic `[0, 3, 5, 7, 10]` it yields quartal stacks (`A–D–G`), and on chromatic `[0..11]` it yields clusters (`A–B–C#`). Musically, a blues or pentatonic singer sings a 5- or 6-note scale *over* chords whose tones step outside that scale (`D7` contains `F#`, `E7` contains `G#` and `B`, and *Hämä-hämä-häkki*'s `V` chord contains the leading tone).

### Clean representation (`ScaleDef`)
Keep `modes` backwards-compatible for every existing 7-note consumer, diary entry, and `firstTune` phrase, while introducing `scales: Record<ModeName, ScaleDef>`:

```ts
export type ScaleFamily = 'diatonic' | 'altered-minor' | 'pentatonic' | 'hexatonic' | 'symmetric'

export type ScaleDef = {
  /** True melodic pitch classes (0..11), sorted ascending from 0. */
  pitches: readonly number[]
  /** 7-note diatonic parent used only by legacy degree-indexed paths (`firstTune`, `evolve`, `degreeToMidi`). */
  harmonyParent: readonly [number, number, number, number, number, number, number]
  /** Natural tonic triad/chord character. */
  homeQuality: 'major' | 'minor' | 'dominant' | 'augmented'
  family: ScaleFamily
  /** Natural default pattern when a Song does not pin one explicitly. */
  defaultPattern: PatternId
}
```

### The 19 Modes

- **Diatonic (7-note, existing — unchanged):**
  - `ionian` `[0, 2, 4, 5, 7, 9, 11]`
  - `dorian` `[0, 2, 3, 5, 7, 9, 10]`
  - `phrygian` `[0, 1, 3, 5, 7, 8, 10]`
  - `lydian` `[0, 2, 4, 6, 7, 9, 11]`
  - `mixolydian` `[0, 2, 4, 5, 7, 9, 10]`
  - `aeolian` `[0, 2, 3, 5, 7, 8, 10]`
- **Altered Minor & Color (7-note):**
  - `harmonic` `[0, 2, 3, 5, 7, 8, 11]` *(existing)*
  - `melodic` `[0, 2, 3, 5, 7, 9, 11]` *(jazz / ascending melodic minor)*
  - `phrygian-dominant` `[0, 1, 4, 5, 7, 8, 10]` *(5th mode of harmonic minor: flamenco, klezmer, desert)*
  - `hungarian-minor` `[0, 2, 3, 6, 7, 8, 11]` *(double-augmented minor)*
  - `lydian-dominant` `[0, 2, 4, 6, 7, 9, 10]` *(acoustic scale: bright jazz dominant)*
- **Pentatonic (5-note):**
  - `major-pentatonic` `[0, 2, 4, 7, 9]` *(parent `ionian`, default `folk`)*
  - `minor-pentatonic` `[0, 3, 5, 7, 10]` *(parent `aeolian`, default `blues-8`)*
  - `hirajoshi` `[0, 2, 3, 7, 8]` *(parent `aeolian`, default `drone`)*
- **Hexatonic (6-note):**
  - `blues` `[0, 3, 5, 6, 7, 10]` *(parent `mixolydian`, `homeQuality: 'dominant'`, default `blues-12`)*
  - `major-blues` `[0, 2, 3, 4, 7, 9]` *(parent `ionian`, default `blues-8`)*
  - `whole-tone` `[0, 2, 4, 6, 8, 10]` *(parent `lydian`, `homeQuality: 'augmented'`, default `chromatic`)*
- **Symmetric / 12-tone (8- & 12-note):**
  - `octatonic` `[0, 2, 3, 5, 6, 8, 9, 11]` *(diminished whole-half)*
  - `chromatic` `[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]` *(parent `aeolian`, default `chromatic`)*

Whenever `scale.pitches.length !== 7` (or a cyclic `pattern` is active), `composeGuide` routes through the semitone `ChromaticSpec[]` engine, and `writeOverGuideChromatic` + `harmonizeChoir` filter melodic pitches directly against `scale.pitches` in semitones. Existing 7-note fixtures (`fixtures/chord-paths.json`, `twovoice.test.ts`, `writermelody.test.ts`) stay bit-for-bit identical.

---

## Cyclic Chord Patterns & Harmonic Pace (`packages/melody/lib/patterns.ts` + `guide.ts`)

### 1. Bar-grid `chordPace`
When `pattern !== 'free'` or `chordPace < 0.85`, chord change points lock to a steady bar grid instead of syllable stress:

| `chordPace` range | Slot duration (in 4/4; scaled in 3/4) | Feel |
|---|---|---|
| `0.00 – 0.20` | 2–4 bars per chord | Drone, slow Delta blues, ambient vamp |
| `0.20 – 0.45` | 2 bars per chord | Slow blues, traditional folk, lullaby |
| `0.45 – 0.70` | 1 bar per chord | 8/12-bar blues, children's songs, modern pop |
| `0.70 – 0.85` | Half-bar (2 beats) per chord | Brisk jazz, ragtime, classical cadences |
| `0.85 – 1.00` | Word-driven (`changePoints`) | 16th-century chorale & free counterpoint |

### 2. Cyclic Templates (`PatternId`)
Templates emit `ChromaticSpec[]` directly in semitones + qualities/extensions so they work identically with 5-, 6-, 7-, 8-, and 12-note modes, with a subtle role-aware bridge/pre-chorus turnaround variant inside the *same* Song world:

- **`drone`**: static tonic pedal (`I` / `i` / `I7`), with optional brief neighbour breath on bridges or if `departure > 0.3`.
- **`shuttle`**: 2-chord oscillation (`I — V` or `I — IV` in major; `i — bVII`, `i — iv`, or `i — bII` in Phrygian/Phrygian-dominant; brief `IV — V` lift on bridge). Covers *Hämä-hämä-häkki*, nursery rhymes, modal rock, and punk.
- **`folk`**: 3-chord diatonic cycle (`I — IV — I — V` / `I — IV — V — I`; `i — iv — i — V` / `i — bVII — bVI — V` in minor).
- **`blues-8`**: 8-bar blues (`I7 — I7 — IV7 — IV7 — I7 — V7 — IV7 — I7`, or minor `i7 — iv7 — bVI7 — V7`). Maps 1:1 onto 4-line / 8-bar verses and choruses.
- **`blues-12`**: 12-bar blues (`I7×4 — IV7×2 — I7×2 — V7 — IV7 — I7 — V7/I7`), scaled cleanly across the bar grid.
- **`pop-4`**: 4-chord cyclic loops (`I — V — vi — IV`, `vi — IV — I — V`, `I — vi — IV — V`; minor `i — bVI — bIII — bVII`; bridge lifts via `IV — V` or `vi — IV`).
- **`jazz`**: functional jazz cycles (`ii7 — V7 — Imaj7 — VI7`, `iii7 — VI7 — ii7 — V7`, minor `iiø7 — V7 — im7 — i6`).
- **`chromatic`**: semitone-driven `chromaticSteps()` (`approach`, `descent`, `climb`, `roam`).
- **`free`**: existing Markov `chordPath()` through-composed counterpoint.

### 3. Pattern-Breaking (`departure: 0..1`) & Voicing (`voicing: 0..1`)
- **`departure = 0`**: plays the template verbatim — zero surprise detours.
- **`departure > 0.25`**: selectively breaks the cycle in idiomatic ways: quick-four on bar 2 of blues, turnaround substitutions (`I7 → VI7 → ii7 → V7`), secondary dominants (`V/vi`, `V/ii`), tritone subs (`bII7 → I`), modal borrowing (`iv` in major), and half-bar passing splits at high `departure`.
- **`voicing`**: controls chord density independently of pattern-breaking (`0` = bare triads/fifths; `0.45` = blues dominant 7ths on `I7/IV7/V7`; `0.7+` = `maj7`/`min7`/`m7b5`; `0.85+` = 9ths and rootless shells).

---

## Melodic Simplicity, Pentatonic Core & Motif Forms (`packages/melody/lib/writer.ts` + `motifs.ts`)

1. **Scale-first singing on pentatonic & blues modes:** When `scale.family` is `'pentatonic'` or `'hexatonic'` (`blues`, `major-blues`, `minor-pentatonic`, `major-pentatonic`), the lead sings **strictly inside `scale.pitches`** across `I7`, `IV7`, and `V7` rather than chasing out-of-scale chord tones (`F#` on `IV7`, `G#/B` on `V7`) unless `departure` is raised.
2. **Declamatory repetition (`repeat: 0..1`):** Scales down `writerCosts.sameAgain` (`1.2 * (1 - repeat)`) and `motion[0]` (`0.3 * (1 - repeat)`) and raises `runLimit` up to `6`, allowing blues hollers and nursery rhymes to repeat a pitch confidently across syllables.
3. **Line-level motif forms (`motif`):** Splits `syllables` at `lineEnd` boundaries (`L0..L3`) and solves motifs in order, pulling repeated lines toward the primary motif's pitch contour (`anchorMidi`, strength scaled by `repeat * (1 - 0.6 * departure)`):
   - **`aab`**: `L0` states the call over `I7`; `L1` repeats `L0`'s riff over `IV7` (with light tail variation); `L2–L3` answer and descend over `V7 → IV7 → I7`.
   - **`aabb`**: `L0 ≈ L1` (exact or step-transposed sequence, like *Hämä-hämä-häkki*), `L2 ≈ L3` coming home.
   - **`abab`**: alternating pop hook (`L0 ≈ L2`, `L1 ≈ L3`).
   - **`riff`**: 1–2 bar melodic cell looped across the section with small cadence adjustments.
4. **Call-and-response turnaround space:** In `blues-8` / `blues-12` or `aab`, phrase shaping preserves 2–4 beats of breathing space at line ends so the band/guitar answers the vocal call.

---

## Intentional Blue-Note Microbends (`melody` → `vocals` → `choir.js` / Chimera)

`writer.ts` tags expressive pitch targets directly on score notes with an optional, backwards-compatible `inflection` field:

| Tag | Trigger condition | Chimera / `choir.js` performance (scaled by `bend`) |
|---|---|---|
| `scoop-3` | `b3` sung over a major or dominant chord (`I`, `I7`, `IV`, `IV7`) | Starts on `b3` and bends smoothly upward **+35 to +60 cents** toward the major 3rd (the neutral blue third) |
| `cry-b5` | `b5` resolving down to `4` or up to `5` | Slight sharp attack (+15–25¢) sliding into the target pitch |
| `fall-b7` | `b7` held on a breath / line ending | Expressive trailing micro-fall (-30 to -50¢) on release |
| `slide-home` | Leading approach into tonic on final cadence | Gentle upward pitch scoop into the tonic |

In Composer `/beds/`, the **Pure pitch** toggle overrides all microbends to `0¢` for clinical inspection, while normal playback lets you audition real blues bends immediately.

---

## Reference Audio Samples in Git (`plans/samples/*.mp3`)

Unit tests check intervals and chord counts, but musical simplicity and whole-song coherence must be judged **by ear before the engine is rewritten**. Eleven deterministic `.mp3` clips (~20–49s each, 128 kbps stereo, ~4.8 MB total) live right beside this plan in [`plans/samples/`](./samples/README.md), generated by [`packages/melody/scripts/render-plan-samples.ts`](../packages/melody/scripts/render-plan-samples.ts) using Chimera WASM + `ffmpeg`:

- **`00` and `06`** are rendered live from the **current unmodified engine** — showing the exact blues problem we are fixing (`00`) and the 16th-century chorale beauty we are preserving (`06`).
- **`01`–`05` and `07`–`08`** are **single-section target clips** across the radar (blues, children's shuttle, modern pop, Dorian vamp, jazz, Phrygian-dominant, whole-tone).
- **`09` and `10`** are **multi-section mini-song target clips** demonstrating the two halves of the ownership model:
  - **`09-target-song-arc-blues.mp3`**: a traditional Song staying **one cohesive blues world** across solo Verse → lifted choir Chorus → turnaround.
  - **`10-target-hybrid-ambient-drop.mp3`**: an electronic/hybrid Arrangement using an **explicit chorus override** to drop from a serene ambient `dorian` `drone` verse into a choppy syncopated `shuttle` chorus.

| Sample file | Kind | Archetype | Configuration | What to listen for |
|---|---|---|---|---|
| [`00-before-current-blues.mp3`](./samples/00-before-current-blues.mp3) | **Before** | Current engine pushed toward blues | `mixolydian`, legacy `roaming`, `color=0.85`, `blue=0.85`, `swing=0.75` | Baseline A/B: too many chord changes, jazzy detours, no AAB motif, quantized 12-TET blue notes |
| [`01-target-kind-hearted-blues.mp3`](./samples/01-target-kind-hearted-blues.mp3) | **Target** | *Kind Hearted Woman* 12-bar blues | `blues`, `blues-12`, `aab`, `chordPace=0.20`, `voicing=0.45`, `departure=0.10`, `repeat=0.85`, `bend=0.90` | Steady 3-chord `A7–D7–E7` cycle, repeating AAB call over `I7` & `IV7`, neutral-third scoops (+48¢) & `b5` cries |
| [`02-target-childrens-shuttle.mp3`](./samples/02-target-childrens-shuttle.mp3) | **Target** | *Hämä-hämä-häkki* nursery song | `major-pentatonic`, `shuttle`, `aabb`, `chordPace=0.35`, `voicing=0`, `departure=0`, `repeat=0.90` | Clean `C–G` triads, bright catchy repeating motif, repeated pitches, zero clutter |
| [`03-target-modern-pop-4.mp3`](./samples/03-target-modern-pop-4.mp3) | **Target** | Modern 4-chord pop chorus | `ionian`, `pop-4`, `abab`, `chordPace=0.50`, `voicing=0.15`, `repeat=0.75`, `push=0.45` | Locked 1-bar `I–V–vi–IV` groove, singable repeated hook with `&`-of-4 anticipations |
| [`04-target-modal-vamp.mp3`](./samples/04-target-modal-vamp.mp3) | **Target** | Hypnotic folk / modal vamp | `dorian`, `shuttle`, `riff`, `chordPace=0.15`, `voicing=0.05`, `repeat=0.80` | Held 2-bar `Am–D` shuttle with repeating vocal cell & bright Dorian `F#` |
| [`05-target-jazz-ii-v-i.mp3`](./samples/05-target-jazz-ii-v-i.mp3) | **Target** | Jazz breaking a cycle | `melodic`, `jazz`, `free`, `chordPace=0.75`, `departure=0.85`, `voicing=0.90`, `swing=0.80`, `push=0.70` | Half-bar changes, 7th/9th shells, `Bb7` tritone sub, swung guide-tone phrasing |
| [`06-before-current-chorale.mp3`](./samples/06-before-current-chorale.mp3) | **Anchor** | 16th-c. counterpoint | `aeolian`, `free`, `free`, all sliders `0.00` | Confirms existing chorale voice-leading stays intact |
| [`07-target-phrygian-dominant.mp3`](./samples/07-target-phrygian-dominant.mp3) | **Target** | Altered minor desert shuttle | `phrygian-dominant`, `shuttle`, `aab`, `chordPace=0.30`, `departure=0.15` | Native `Bb↔C#` augmented-second flavor over slow `A–Bb` shuttle |
| [`08-target-whole-tone-chromatic.mp3`](./samples/08-target-whole-tone-chromatic.mp3) | **Target** | Whole-tone + chromatic descent | `whole-tone`, `chromatic`, `free`, `chordPace=0.55`, `departure=0.80` | Dreamlike symmetrical melody floating over smooth chromatic bass descent |
| [`09-target-song-arc-blues.mp3`](./samples/09-target-song-arc-blues.mp3) | **Target (Song Arc)** | Coherent Blues (`Verse → Chorus → Tag`) | Song-wide `blues` / `blues-8` / `aab`; Arrangement shifts solo low verse → lifted choir chorus | Proves one Song stays one cohesive band while the Arrangement builds the *tarinan kaari* |
| [`10-target-hybrid-ambient-drop.mp3`](./samples/10-target-hybrid-ambient-drop.mp3) | **Target (Override)** | Ambient Verse → Syncopated Electro Drop | Song: `dorian` `drone` (`chordPace=0.10`) → Chorus explicit override: `shuttle` (`chordPace=0.55`, `bounce=0.85`, `push=0.70`) | Proves explicit Arrangement overrides enable drastic electronic/hybrid switches without breaking traditional songs |

See [`plans/samples/README.md`](./samples/README.md) for full chord charts, radar coordinates, and the single-command reproduction script.

---

## What moves across packages

- **`packages/melody`**:
  - `lib/scale.ts`: `ScaleDef` & `scales` (19 modes across 5 families), backwards-compatible `modes` export.
  - `lib/patterns.ts` *(new)*: bar-grid `chordPace` change-point generator, cyclic chord templates (`PatternId`), role-aware bridge/pre-chorus turnarounds, `departure` pattern-breaking, and `voicing` separation.
  - `lib/motifs.ts` *(new)*: line splitting and `aab`/`aabb`/`abab`/`riff` motif anchoring.
  - `lib/guide.ts`, `lib/chromatic.ts`, `lib/writer.ts`, `lib/harmony.ts`, `lib/bridge.ts`: wire `scales`, `patterns`, `motifs`, `repeat`, and blue-note `inflection` tags while keeping all legacy fixtures bit-for-bit green.
  - `scripts/render-plan-samples.ts`: renders all `plans/samples/*.mp3` clips via Chimera WASM + `ffmpeg`.
- **`packages/vocals` & `packages/ui/public/choir.js`**: perform note `inflection` microbends (`scoop-3`, `cry-b5`, `fall-b7`, `slide-home`) scaled by `bend`.
- **`packages/perspectives`, `packages/tides`, `packages/parts`**:
  - Extend `Progression` (`pattern`, `chordPace`, `departure`, `voicing`) and `Melody` (`motif`, `repeat`, `bend`) in `perspectives/lib/facets.ts`, defaulted **Song-wide** so verse & chorus share one musical world unless explicitly overridden.
  - Consolidate style Tides (`chordPace`, `departure`, `voicing`, `grounding`, `repeat`, `leap`, `bounce`, `swing`, `push`, `bend`) to move the **Song** coherently, while keeping dynamic-arc Tides (`ceiling`, `wordiness`, choir `lift`) per-role.
  - Add structural Perspectives (`arkku record create perspective ...` for blues, pop loop, drone, folk shuttle, jazz changes, and explicit contrast overrides).
  - Support **explicit opt-in overrides** (`mode`, `pattern`, `motif`, `chordPace`, `departure`, `voicing`, `repeat`, `bend`, `swing`, `push`, `bounce`) in Arrangement JSON `instance.parameters` for electronic/hybrid arrangements — leaving all 13 existing Arrangements untouched and working out of the box.
- **`packages/mood`**: update `lib/character.ts` with concise musical descriptions for the expanded modes so the Mood mind chooses pentatonic, blues, altered minor, and symmetrical scales naturally.
- **`packages/composer`**: upgrade `/beds/` (`lib/making.ts`, `concepts/beds/edit.js`, `view.js`, `composer.css`) with grouped mode families, `pattern` & `motif` pickers, cleaned-up sliders, live **8-spoke SVG Axis Radar**, and the archetype presets.
- **`packages/studio`**: forward Song-wide identity + optional region overrides through `perform.ts` and `guide.ts`.

---

## Order of work

1. **Phase 0 — Plan & target samples (done in this draft):** Commit this plan together with the 11 reference `.mp3` clips in `plans/samples/` (`00` & `06` live from today's engine; `01`–`05` & `07`–`08` single-section targets; `09` & `10` whole-song arc & hybrid-override targets).
2. **Phase 1 — Modes & Scales (done):** Rewrite `packages/melody/lib/scale.ts` with all 19 modes (`pitches` + `harmonyParent`) and update `writer.ts` / `harmony.ts` / `chromatic.ts` to sing from `scale.pitches`. Verify every existing test passes untouched + add per-family scale tests.
3. **Phase 2 — Cyclic Patterns & Harmonic Pace (done):** Build `packages/melody/lib/patterns.ts` (bar-grid `chordPace`, cyclic templates, role-aware bridge/pre-chorus turnarounds, `departure` pattern-breaking, `voicing` split from `color`) and integrate into `composeGuide`. Verify exact bar-locked chord cycles and zero regression on `fixtures/chord-paths.json`.
4. **Phase 3 — Melodic Motifs, Recitation & Microbends (done):** Build `packages/melody/lib/motifs.ts` (`aab`, `aabb`, `abab`, `riff`), `repeat` freedom, pentatonic-over-blues chord rules, and `inflection` microbend performance in Chimera/`choir.js`.
5. **Phase 4 — Song-Wide Tides, Explicit Region Overrides, & Axis Radar UI (done):** Consolidate style Tides to Song-wide, wire optional explicit overrides in Arrangement JSON & Contrast Perspectives, update `mood`, `radio` display labels, and `studio`, and upgrade Composer `/beds/` with the live 8-spoke SVG Axis Radar and archetype presets.
6. **Phase 5 — Engine Verification Against Target Samples (done):** Switch `packages/melody/scripts/render-plan-samples.ts` to render all archetypes (including the coherent blues song arc and ambient→electro drop override) through the **live refactored engine**, compare by ear against the target clips, verify `bun run check` + E2E + CI green, and sync to `xitra`.

---

## What was done

### Phase 0 — Plan & Target Samples
- Established the **Song-wide identity + Arrangement *tarinan kaari* + explicit opt-in region override** architecture and 8-spoke Axis Radar in this plan (`plan:simple-forms-and-axis-radar`).
- Added `packages/melody/scripts/render-plan-samples.ts` and committed 11 deterministic Chimera WASM reference `.mp3` clips in `plans/samples/` (`00` & `06` live from the pre-refactor engine; `01`–`05` & `07`–`08` single-section archetype targets; `09` & `10` multi-section Song-arc and hybrid-override targets).

### Phase 1 — Modes & Scales
- **19-mode scale registry (`packages/melody/lib/scale.ts`, `index.ts`):** Expanded from 7 modes to **19 modes** across 5 families (`diatonic`, `altered-minor`, `pentatonic`, `hexatonic`, `symmetric` — corrected the plan count from 18 to 19). Added `ScaleDef`, `scales`, `scaleFamilies`, `scaleOf`, `isSevenNoteMode`, `harmonyModeOf`, and `modeHomeQuality`, keeping `modes` fully backwards-compatible (`modes[name] === scales[name].pitches`).
- **Harmonic parent & semitone routing (`chromatic.ts`, `guide.ts`, `harmony.ts`, `composer/lib/making.ts`):** Routed all legacy `% 7` triad/degree calculations through `harmonyModeOf(mode)` so 7-note modes remain bit-for-bit identical while 5-, 6-, 8-, and 12-note modes automatically emit exact semitone `GuideChord`s (giving `blues` native dominant-7th primary chords and `whole-tone` augmented harmony even at `color = 0`) and semitone choir voicings.
- **Scale-first singing & tessitura fixes (`writer.ts`, `studio/lib/written.ts`, `composer/lib/making.ts`):**
  - Replaced `mode[2] === 3` with `modeHomeQuality(mode) === 'minor'` (preventing a bug on `minor-pentatonic`, whose index 2 is `5`).
  - Added strict scale-first pitch filtering for `pentatonic` and `hexatonic` modes in `writeOverGuideChromatic` so `IV7`/`V7` chord tones cannot leak out-of-scale pitches into pentatonic or blues vocals, and allowed closing cadences to land cleanly on the tonic.
  - Caught and fixed hardcoded `-5..9` degree compasses in `written.ts:compass()` and `making.ts:leadCompass()` that would have shrunk 12-note `chromatic` vocal range to 14 semitones; non-7-note modes now map cleanly to `[tonic - 9, tonic + 15]` clamped to `vocalRange`.
- **Mood & Radio integration (`mood/lib/character.ts`, `radio/index.ts`):** Added musician-friendly `modeDescriptions` for all 12 new modes, and widened Radio's `?mode=` query filter regex to `/^[a-z][a-z-]{0,39}$/` so hyphenated modes like `major-pentatonic` and `phrygian-dominant` are searchable.
- **Verification & plan notes:** Added `packages/melody/lib/scale.test.ts` testing guides, melodies, choirs, and bridges across all 19 modes, and verified `bun run lint` + 427 tests passing across `melody`, `composer`, `mood`, `radio`, `perspectives`, `tides`, and `studio`. Noted that altered-minor modes (`hungarian-minor`, `phrygian-dominant`) carry 3–4 unstable triads out of 7 in free roaming mode — reinforcing the value of Phase 2's cyclic `shuttle` and `drone` patterns.

### Phase 2 — Cyclic Patterns & Harmonic Pace
- **New cyclic pattern & pace engine (`packages/melody/lib/patterns.ts`):**
  - Implemented `PatternId` (`free`, `drone`, `shuttle`, `folk`, `blues-8`, `blues-12`, `pop-4`, `jazz`, `chromatic`), `slotBeatsForPace()`, and `patternChangePoints()` so `chordPace < 0.85` (or any cyclic pattern) locks chord changes to a clean bar grid (2–4 bars, 2 bars, 1 bar, or half-bar, folding trailing slivers cleanly) while `chordPace >= 0.85` delegates back to word-stress `changePoints()`.
  - Implemented `patternSpecs()` emitting exact semitone `ChromaticSpec[]` tailored to every mode family (e.g. Dorian `i — IV`, Phrygian/Phrygian-dominant `I — bII`, major-pentatonic `I — V`, blues `I7 — IV7 — V7`, pop 4-chord loops, jazz `ii–V–I`), with proportional form mapping (`mapFormToCount`) so 8-bar and 12-bar blues forms preserve their `I → IV → I → V → IV → I` shape on any section length.
  - Added role-aware `SectionRole` (`main`, `bridge`, `pre-chorus`) so bridges and pre-choruses take idiomatic turnaround lifts (e.g. blues `IV7 → V7`, shuttle `IV — V`) inside the same Song world.
  - Decoupled `departure` (`applyDeparture`: quick-four, blues `ii–V`, secondary dominants, modal borrowing, tritone subs; verbatim cycle at `<= 0.15`) from `voicing` (`applyVoicing`: bare triads at `<= 0.12`, blues dominant 7ths around `0.45`, jazz 7ths at `0.55–0.80`, 9ths/6ths above `0.80`).
- **Guide integration (`packages/melody/lib/guide.ts`, `index.ts`):** Extended `Progression` with optional `pattern`, `chordPace`, `departure`, `voicing` and `composeGuide()` with optional `role`. Preserved the legacy codepath untouched whenever the new fields are omitted so `fixtures/chord-paths.json` and all legacy tests stay bit-for-bit identical.
- **Verification & Phase 3 note:** Added `packages/melody/lib/patterns.test.ts` and verified `bun run lint` + 172 melody tests (0 failures). Noted ahead of Phase 3 that `studio/lib/written.ts` writes lines incrementally with per-line deduplication, so `motifs.ts` should expose both a per-line anchor helper (`motifAnchorForLine`) and a section-level wrapper.

### Phase 3 — Melodic Motifs, Recitation & Microbends
- **Recitation freedom (`packages/melody/lib/writer.ts`):** Added optional `repeat` (`0..1`) to both `writeOverGuide` and `writeOverGuideChromatic`, scaling down `sameAgain` and repeat motion penalties and raising `runLimit` up to `6` syllables in a row. Added `departure` awareness on pentatonic/hexatonic modes so vocals stay strictly inside their true pitch set below `departure = 0.65` and open up to chord tones above.
- **Line-level motifs & inflection tagging (`packages/melody/lib/motifs.ts`, `index.ts`):**
  - Implemented `MotifId` (`free`, `aab`, `aabb`, `abab`, `riff`), `splitSyllablesByLine()`, `alignContourToLength()`, per-line `motifAnchorForLine()` (for incremental use in `studio/lib/written.ts`), section-level `writeSectionWithMotif()`, and `preserveTurnaroundSpace()` for blues call-and-response breathing room.
  - Added backwards-compatible `NoteInflection` (`scoop-3`, `cry-b5`, `fall-b7`, `slide-home`), `PitchBend`, `Score.inflections`, `Score.bend`, `PhonemeSyllable.pitch`, `inflectMelody()`, and `bendsForInflection()`.
- **Chimera & browser microbend performance (`packages/vocals`, `packages/ui/public/choir.js`, `packages/composer/concepts/beds/audio.js`):**
  - Used Chimera's native `Syllable.pitch` bend descriptors + fractional neutral-third pitch targets so bends work seamlessly on full lyrics without altering syllable counts.
  - Added `applyInflections()` in `packages/vocals/lib/humanize.ts` (wired into `chimera.ts:record()` while stripping non-Chimera keys from CLI JSON), performed `take.inflections` ahead of random singer scoops in `choir.js` (plus updated `MODAL_BLUES` with the new scales), and wired `/beds/audio.js` to perform lead microbends while overriding them to 0¢ when **Pure pitch** is toggled on.
- **Verification:** Added `packages/melody/lib/motifs.test.ts`, `applyInflections` coverage in `packages/vocals/lib/humanize.test.ts`, and `choir.js` inflection coverage in `packages/ui/choir.test.ts`; verified `bun run lint` + 305 tests across `melody`, `vocals`, and `ui` (0 failures).

### Phase 4 — Song-Wide Tides, Explicit Region Overrides, Studio/Radio Wiring & Axis Radar UI
- **Facets & Song-wide Tides consolidation (`packages/perspectives`, `packages/tides`):**
  - Extended `Melody` with `motif`, `repeat`, `bend` and `defaults().progression` with `pattern: 'free'`, `chordPace: 0.95`, `departure: 0`, `voicing: 0` (tightening `guide.ts:hasNewControls` so defaults keep pure 16th-c. counterpoint untouched).
  - Updated `packages/tides/lib/tides.ts` and `record.ts` so Song-wide Tides (`part` omitted on `melody` / `progression`) move `verse`, `chorus`, and `bridge` in lockstep as one coherent band while detecting active clashes against any part-scoped Tide on the same `(facet, setting)`.
  - Retired the 16 duplicated per-part style Tides via `arkku meta set` (preserving Arkku record history) and created/activated 10 Song-wide style Tides (`song-chord-pace`, `song-departure`, `song-voicing`, `song-grounding`, `song-repeat`, `song-leap`, `song-bounce`, `song-swing`, `song-push`, `song-bend`), keeping dynamic-arc Tides (`verse-ceiling`, `chorus-ceiling`, `verse-wordiness`, `chorus-wordiness`, `harmony-lift`, `harmony-tension`) active.
  - Created and activated 6 Song-wide structural Perspectives via `arkku record create perspective` (`progression-blues-cycle`, `progression-pop-loop`, `progression-modal-drone`, `progression-folk-shuttle`, `progression-jazz-changes`, `melody-motif-hook`).
- **Explicit region overrides & Radio labels (`packages/parts`, `packages/studio`, `packages/radio`):**
  - Widened `Instance.parameters` (`ParameterMap = Readonly<Record<string, number | string>>`) and added optional `mode`, `pattern`, `motif`, `chordPace`, `departure`, `voicing`, `repeat`, `bend` overrides to `packages/parts/lib/ranges.ts`.
  - Wired per-region `mode`, `role` (`bridge`/`pre-chorus`), `pattern`, `motif`, `repeat`, `departure`, `voicing`, `bend`, and `inflections` through `studio/lib/written.ts` and `studio/lib/perform.ts` (`melodyFor`, `progressionFor`, `choirOf`, `sungMidi`) without altering any of the 13 existing Arrangements.
  - Added human-readable display names for all 12 new modes in `packages/radio/lib/cache.ts`.
- **Composer `/beds/` Axis Radar UI (`packages/composer`):**
  - Upgraded `making.ts`, `benches.ts`, `concepts/beds/shared.js`, `edit.js`, and `composer.css` with a 5-family `<optgroup>` Mode dropdown (19 modes), `Pattern` (9) & `Motif` (5) pickers, 8 archetype presets, Axis Radar sliders, and a live 8-spoke SVG Axis Radar (`Pace`, `Departure`, `Voicing`, `Repeat`, `Leap`, `Groove`, `Choir`, `Bend`) that morphs instantaneously on slider drag.
- **Verification:** Verified `bun run lint` + 558 tests passing across `tides`, `perspectives`, `parts`, `composer`, `melody`, `mood`, `radio`, and `studio` (0 failures). Visually verified `/beds/?mode=edit` in a live browser (which caught and let us fix a `svg`→`svgElement` typo and horizontal label clipping on `Choir`/`Departure`/`Voicing` before finalizing).

### Phase 5 — Live-Engine Sample Verification & Rollout
- **Live-engine sample rendering (`packages/melody/scripts/render-plan-samples.ts`, `plans/samples/`):** Replaced the handwritten target prototypes (`01`–`05`, `07`–`10`) with live renders from the refactored engine (`scales`, `composeGuide`, `patternSpecs`, `writeSectionWithMotif`, `inflectMelody`, `bendsForInflection`, `swingScore`, `harmonizeChoir`) while keeping `00-before-current-blues.mp3` and `06-before-current-chorale.mp3` as our A/B baseline and 16th-century preservation anchor:
  - `01-target-kind-hearted-blues.mp3`: 9 chords (`I7 – I7 – I7 – IV7 – I7 – I7 – V7 – I7 – I7`), 5 blue bends (vs. `00` baseline's 12 jazzy chords `I9–V7–IVmaj9–I6–vi7`).
  - `02-target-childrens-shuttle.mp3`: 4 bare triads (`I – V – I – I`), strict 5-note `major-pentatonic`, 0 bends.
  - `03-target-modern-pop-4.mp3`: 8 locked 1-bar pop chords (`vi – IV – I – V7 – vi – IV – I – I`), `abab` hook.
  - `04-target-modal-vamp.mp3`: 5 Dorian chords (`i – IV – i – IV – IV`), repeating `riff`.
  - `05-target-jazz-ii-v-i.mp3`: 18 brisk half-bar melodic-minor jazz chords (`iiø7 – V7 – i9 – … – bII7 – i9` tritone sub).
  - `07-target-phrygian-dominant.mp3`: 5 Hijaz shuttle chords (`I – bII – I – bII – bII`).
  - `08-target-whole-tone-chromatic.mp3`: 9 chromatic chords under strict 6-note `whole-tone` lead.
  - `09-target-song-arc-blues.mp3`: cohesive multi-section blues Song (solo low Verse `I7–IV7–V7` → lifted choir Chorus `I7–IV7–V7`, 17 blue bends total).
  - `10-target-hybrid-ambient-drop.mp3`: multi-section hybrid override (2-chord `dorian` `drone` Verse → 8-chord syncopated `shuttle` drop Chorus).
- **Final verification & deployment:** Verified `bun run lint` across all 19 packages, pushed all phases to `origin/main`, confirmed CI green, marked `plan:simple-forms-and-axis-radar` `state: done`, and synced to `xitra`.

### Phase 6 — Unified Edit Mode (Whole-Song Composer Workbench)
- **Whole-Song backend (`packages/composer/lib/workbench.ts`, `making.ts`, `benches.ts`, `serve.ts`, `concepts.ts`):**
  - Added `GET /edit/`, `GET /edit.json`, `POST /bench/compose`, and `POST /bench/shaping` to compose entire Songs across any active Arrangement's sections using the live melody, cyclic pattern, motif, microbend, and choir pipeline — with zero LLM calls and zero MusicGen.
  - Upgraded `buildSectionSample()` and `buildWordlessSample()` with backwards-compatible `ceiling`, deterministic `wordiness` pools, `singers` (`solo` / `duet` / `choir` / `none`), and `sectionRole`, honoring Arrangement tempo maps (including free-time stretches), cycle turns (`1st cycle` vs `Full song`), silent pauses, spoken guide-only beds, per-section explicit overrides, and section material deduplication across repeated names.
- **Whole-Song Choir + Sine streaming engine (`packages/composer/public/audio.js`):**
  - Built `songPlayer.playSong()` defaulting to the **Lead + Choir + Pure Sine Guide** combo with live microbends enabled, instant pure-sine guide scheduling across all sections, bounded 14s lookahead Chimera Web Worker streaming, per-section tempo changes, live channel mute/unmute, and synchronized whole-song + per-section playheads.
- **Single unified Edit UI (`packages/composer/public/edit.html`, `edit.js`, `mode.js`, `composer.css`):**
  - Updated the top-right **Edit** toggle across Composer to open the single unified `/edit/` Song Workbench (keeping Learn's 10-concept map intact and linking raw record file editors for Arrangements, Perspectives, and Tides in the header).
  - Features Whole-Song & Axis Radar presets (including **Whole Song · Blues Arc** and **Whole Song · Ambient → Drop**), a real **Tides @ Song # / Perspective** loader, an interactive proportional **Whole-Song Timeline**, a **Whole Song vs. Section Override** scope switcher with dual-polygon **8-spoke SVG Axis Radar** (coral override over dashed teal Song baseline), focused section chord strip & multi-voice MIDI piano roll, and a collapsible Full-Song chord sheet.
- **Verification:** Added `packages/composer/lib/workbench.test.ts` (126 Composer tests passing, 0 guardrail violations), verified `bun run lint` across all 19 packages, live-browser verified `/edit/` (catching and fixing `[hidden]` CSS display leakage and clamping long arrangement descriptions), confirmed CI green, and synced to `xitra`.
