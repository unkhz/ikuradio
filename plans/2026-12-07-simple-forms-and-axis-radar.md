---
date: 2026-12-07
state: draft
owner: scientist
id: 23
kind: plan
slug: simple-forms-and-axis-radar
---
# Simple Forms, Real Modes, and the Axis Radar

The song was born with sixteenth-century rules: seven-note modes, two-voice counterpoint, word-driven chord changes, and through-composed stepwise melodies. Those rules give a rich, serious sound, and then we bolted ten continuous axes on top (`clarity`, `grounding`, `color`, `lift`, `tension`, `bounce`, `leap`, `blue`, `swing`, `push`) without a unified plan for the space they carve out.

The result exposed a deep blind spot: **simplicity is missing from the radar**. The sixteenth-century engine cannot produce a dead-simple blues like Muddy Waters' *Kind Hearted Woman Blues*, a traditional children's song like *Hämä-hämä-häkki*, or a clean modern four-chord pop song. Putting chorale and blues/jazz on the same `color` axis only produces busier harmony — even our diatonic paths are extreme by jazz standards. In *Kind Hearted Woman*, the chords hold a single dead-simple cycle (`I7 — IV7 — V7`), the melody repeats the same call across bars, and the richness lives in the singer's microbends, blue notes, and pocket — not in twelve chord changes per verse.

This plan retrofits a clear **Axis Radar** over the existing axes, separates **structural simplicity** from **ornament and departure**, promotes pentatonic, hexatonic, altered minor, and chromatic scales to first-class **modes**, introduces **per-part cyclic chord templates and harmonic pace**, adds **melodic motif repetition and intentional blue-note microbends**, and commits **reproducible `.mp3` reference samples** in git so every step can be judged by ear.

---

## Why the current engine cannot be simple

Five structural assumptions currently block simple music across `packages/melody`:

1. **Chords chase syllable stress instead of holding on a bar grid (`guide.ts:changePoints`).** Every stressed syllable, comma, and line start bids for a chord change, capped at `<= 8` beats. An 8-bar verse gets 8–14 chords. Meanwhile `moveCost` penalizes holding the same chord (`+2.5`) and `chordPath` forces a rising tension arc to 75% of the section.
2. **`color` conflates blues simplicity with jazz complexity (`guide.ts`, `chromatic.ts`).** Raising `color` simultaneously enables blues `I7`/`IV7`/`V→IV→I` *and* jazz `iii→vi→ii→V→I`, `maj9`/`min9`, `m7b5`, and tritone subs. Blues is *simpler* than a chorale; jazz is *more complex*. One slider cannot go in both directions.
3. **Every line is through-composed and anti-repetitive (`writer.ts`).** Each section is solved as a fresh Viterbi path with no line-to-line motif reuse (`AAB` blues call-and-response or `AABB` nursery rhyme). Repeating a pitch is penalized (`sameAgain`, `motion[0]`), and the full 7-note diatonic scale leaks hymn/jazz passing tones into what should be a 5-note riff.
4. **Modes are locked to `% 7` diatonic arrays (`scale.ts`).** Pentatonic, blues/hexatonic, whole-tone, altered minors, and chromatic cannot be chosen as the Song's mode; forcing them through `% 7` triad math breaks both harmony and legacy tunes.
5. **Blue notes are quantized to 12-TET piano keys (`writer.ts`, `choir.js`).** A flat third (`b3`) sung stiffly over a major `I7` sounds wrong until the singer bends it upward (+35–60¢) toward the neutral third or cries off `b5 → 4`.

---

## The Axis Radar

Rather than accumulating ad-hoc sliders, the song's musical space is split cleanly into two layers:

1. **Discrete musical identity (the skeleton):** the **Mode / Scale**, the **Chord Pattern** per part, and the **Motif Form** per part.
2. **The continuous Axis Radar (`0..1`):** orthogonal axes controlling how simply or adventurously that skeleton is played, voiced, phrased, and inflected.

### Layer 1 — Discrete Musical Identity

| Dimension | Scope | Values | Musical role |
|---|---|---|---|
| **`mode`** | Song (or part override) | 5-, 6-, 7-, 8-, and 12-note scales (see *Modes & Scales* below) | Melodic pitch vocabulary and natural harmonic backing |
| **`pattern`** | Per part (`verse`, `chorus`, `bridge`, …) | `drone`, `shuttle`, `folk`, `blues-8`, `blues-12`, `pop-4`, `jazz`, `chromatic`, `free` | Underlying cyclic chord form (or `free` through-composed counterpoint) |
| **`motif`** | Per part | `free`, `aab`, `aabb`, `abab`, `riff` | Structural melodic repetition across lines within a section |

### Layer 2 — The 8-Spoke Axis Radar (and audit of existing axes)

Every existing continuous axis added in `packages/tides`, `packages/perspectives/lib/facets.ts`, and `packages/composer` is accounted for here:

| Radar Spoke | Underlying Setting(s) | `0.0` (Simple / Restrained) | `1.0` (Complex / Expressive) | Status vs. Today |
|---|---|---|---|---|
| **1. Harmonic Pace** | `progression.*.pace` | Static 2–4 bar holds on a bar grid | Rapid half-bar or word-stress-driven changes | **New.** Replaces forced word-stress `changePoints` when `< 0.85`. |
| **2. Harmonic Departure** | `progression.*.departure` | Strictly obeys the chosen `pattern` (3 chords stay 3 chords) | Jazz/classical pattern-breaking: secondary dominants, `ii–V`, quick-fours, tritone subs, reharmonizations | **Split out of `color` + subsumes `clarity`.** (`clarity` remains supported as an alias/bridge when `pattern === 'free'`.) |
| **3. Chord Voicing** | `progression.*.voicing` (with `grounding`) | Bare root-position triads / power fifths (`grounding = 1`) or plain chorale triads (`grounding = 0`) | Dominant 7ths (`0.4–0.5` for blues `I7/IV7/V7`) up to `maj9` / `min9` / `m7b5` shells (`1.0`) | **Split out of `color`.** `grounding` stays as bass/inversion directness (`0` contrapuntal inversions → `1` rooted groove bass). |
| **4. Melodic Simplicity / Repeat** | `melody.*.repeat` | Through-composed classical lines; anti-repetition active (`sameAgain` penalized) | Blues recitation & nursery hooks; repeated pitches welcome, tight `AAB`/`AABB`/`riff` fidelity | **New.** Unlocks blues hollers, children's songs, and catchy pop verses. |
| **5. Melodic Leap** | `melody.*.leap` | Stepwise legato motion | Wide triad leaps, octave jumps, bold hooks | **Existing** (`verse-leap`, `chorus-leap`). |
| **6. Groove** | `melody.*.bounce`, `swing`, `push` | Straight, square, hymn-like phrasing | Bouncy dotted/fanfare rhythm, triplet swing (`67/33`), and `&`-of-2 / `&`-of-4 anticipations | **Existing** (`*-bounce`, `*-swing`, `*-push`). Granular sliders stay in `/beds/`; summarized cleanly on the radar. |
| **7. Choir** | `harmony.lift`, `harmony.tension` | Voices below lead in consonant 3rds/5ths/6ths | Lifted voices above lead with 7th/9th color shells | **Existing** (`harmony-lift`, `harmony-tension`). |
| **8. Expressive Bend** | `melody.*.blue` (extended with `bend`) | Pure 12-TET pitches, zero intentional microbends | Authentic blue-note rubs + Chimera microtonal scoops (`+35–60¢` on `b3`), `b5` cries, and phrase fall-offs | **Refined existing** (`verse-blue`, `chorus-blue`). Pentatonic pitch selection moves to `mode`; `blue`/`bend` drives rubs + microbends. |

*(Existing tessitura and lyric Tides — `melody.*.ceiling`, `span`, `travel`, and `lyrics.*.wordiness` — remain untouched and orthogonal to the harmonic/idiomatic radar.)*

### Genre Coordinates on the Radar

| Archetype | `mode` | `pattern` | `motif` | `pace` | `departure` | `voicing` | `grounding` | `repeat` | `swing` / `push` | `bend` |
|---|---|---|---|---|---|---|---|---|---|---|
| **Muddy Waters (*Kind Hearted Woman*)** | `blues` | `blues-12` | `aab` | `0.20` | `0.10` | `0.45` | `0.90` | `0.85` | `0.75` / `0.40` | `0.90` |
| **Children's Song (*Hämä-hämä-häkki*)** | `major-pentatonic` | `shuttle` (`I–V`) | `aabb` | `0.35` | `0.00` | `0.00` | `0.95` | `0.90` | `0.00` / `0.00` | `0.00` |
| **Modern Pop Hook** | `ionian` / `aeolian` | `pop-4` | `abab` | `0.50` | `0.10` | `0.15` | `0.85` | `0.75` | `0.00` / `0.45` | `0.15` |
| **Hypnotic Modal Vamp / Folk** | `dorian` / `phrygian` | `drone` or `shuttle` | `riff` | `0.10` | `0.05` | `0.05` | `0.95` | `0.80` | `0.15` / `0.20` | `0.30` |
| **Jazz Breaking the Cycle** | `melodic` / `dorian` | `jazz` | `free` | `0.75` | `0.85` | `0.90` | `0.45` | `0.15` | `0.80` / `0.70` | `0.45` |
| **16th-c. Chorale / Classical** | `aeolian` / `harmonic` | `free` | `free` | `0.95` | `0.50` | `0.00` | `0.00` | `0.00` | `0.00` / `0.00` | `0.00` |
| **Altered Minor / Desert** | `phrygian-dominant` | `shuttle` (`I–bII`) | `aab` | `0.30` | `0.15` | `0.10` | `0.80` | `0.65` | `0.10` / `0.20` | `0.35` |
| **Whole-Tone / Chromatic** | `whole-tone` / `chromatic` | `chromatic` | `free` | `0.55` | `0.80` | `0.50` | `0.35` | `0.20` | `0.00` / `0.25` | `0.20` |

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
  /** Natural default pattern when a part does not pin one explicitly. */
  defaultPattern: PatternId
}
```

### The 18 Modes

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

### 1. Bar-grid `pace`
When `pattern !== 'free'` or `pace < 0.85`, chord change points lock to a steady bar grid instead of syllable stress:

| `pace` range | Slot duration (in 4/4; scaled in 3/4) | Feel |
|---|---|---|
| `0.00 – 0.20` | 2–4 bars per chord | Drone, slow Delta blues, ambient vamp |
| `0.20 – 0.45` | 2 bars per chord | Slow blues, traditional folk, lullaby |
| `0.45 – 0.70` | 1 bar per chord | 8/12-bar blues, children's songs, modern pop |
| `0.70 – 0.85` | Half-bar (2 beats) per chord | Brisk jazz, ragtime, classical cadences |
| `0.85 – 1.00` | Word-driven (`changePoints`) | 16th-century chorale & free counterpoint |

### 2. Per-Part Cyclic Templates (`PatternId`)
Templates emit `ChromaticSpec[]` directly in semitones + qualities/extensions so they work identically with 5-, 6-, 7-, 8-, and 12-note modes:

- **`drone`**: static tonic pedal (`I` / `i` / `I7`), with optional brief neighbour breath only if `departure > 0.3`.
- **`shuttle`**: 2-chord oscillation (`I — V` or `I — IV` in major; `i — bVII`, `i — iv`, or `i — bII` in Phrygian/Phrygian-dominant). Covers *Hämä-hämä-häkki*, nursery rhymes, modal rock, and punk.
- **`folk`**: 3-chord diatonic cycle (`I — IV — I — V` / `I — IV — V — I`; `i — iv — i — V` / `i — bVII — bVI — V` in minor).
- **`blues-8`**: 8-bar blues (`I7 — I7 — IV7 — IV7 — I7 — V7 — IV7 — I7`, or minor `i7 — iv7 — bVI7 — V7`). Maps 1:1 onto our 4-line / 8-bar verses.
- **`blues-12`**: 12-bar blues (`I7×4 — IV7×2 — I7×2 — V7 — IV7 — I7 — V7/I7`), compressed or stretched cleanly across the section's bar grid (and natively 12 bars when an Arrangement gives a blues verse 12 bars).
- **`pop-4`**: 4-chord cyclic loops (`I — V — vi — IV`, `vi — IV — I — V`, `I — vi — IV — V`; minor `i — bVI — bIII — bVII`).
- **`jazz`**: functional jazz cycles (`ii7 — V7 — Imaj7 — VI7`, `iii7 — VI7 — ii7 — V7`, minor `iiø7 — V7 — im7 — i6`).
- **`chromatic`**: semitone-driven `chromaticSteps()` (`approach`, `descent`, `climb`, `roam`).
- **`free`**: existing Markov `chordPath()` through-composed counterpoint.

### 3. Pattern-Breaking (`departure: 0..1`) & Voicing (`voicing: 0..1`)
- **`departure = 0`**: plays the template verbatim — zero surprise detours.
- **`departure > 0.25`**: selectively breaks the cycle in idiomatic ways: quick-four on bar 2 of blues, turnaround substitutions (`I7 → VI7 → ii7 → V7`), secondary dominants (`V/vi`, `V/ii`), tritone subs (`bII7 → I`), modal borrowing (`iv` in major), and half-bar passing splits at high `departure`.
- **`voicing`**: controls chord density independently of pattern-breaking (`0` = bare triads/fifths; `0.45` = blues dominant 7ths on `I7/IV7/V7`; `0.7+` = `maj7`/`min7`/`m7b5`; `0.85+` = 9ths and rootless shells).

---

## Melodic Simplicity, Pentatonic Core & Motif Forms (`packages/melody/lib/writer.ts` + `motifs.ts`)

1. **Scale-first singing on pentatonic & blues modes:** When `scale.family` is `'pentatonic'` or `'hexatonic'` (`blues`, `major-blues`, `minor-pentatonic`, `major-pentatonic`), the lead sings **strictly inside `scale.pitches`** across `I7`, `IV7`, and `V7` rather than chasing out-of-scale chord tones (`F#` on `IV7`, `G#/B` on `V7`) unless `departure` is raised. This single change makes blues sound like blues instead of a chorale over dominant chords.
2. **Declamatory repetition (`repeat: 0..1`):** Scales down `writerCosts.sameAgain` (`1.2 * (1 - repeat)`) and `motion[0]` (`0.3 * (1 - repeat)`) and raises `runLimit` up to `6`, allowing blues hollers and nursery rhymes to repeat a pitch confidently across syllables.
3. **Line-level motif forms (`motif`):** Splits `syllables` at `lineEnd` boundaries (`L0..L3`) and solves motifs in order, pulling repeated lines toward the primary motif's pitch contour (`anchorMidi`, strength scaled by `repeat * (1 - 0.6 * departure)`):
   - **`aab`**: `L0` states the call over `I7`; `L1` repeats `L0`'s riff over `IV7` (with light tail variation); `L2–L3` answer and descend over `V7 → IV7 → I7`.
   - **`aabb`**: `L0 ≈ L1` (exact or step-transposed sequence, like *Hämä-hämä-häkki*), `L2 ≈ L3` coming home.
   - **`abab`**: alternating verse/pop hook (`L0 ≈ L2`, `L1 ≈ L3`).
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

Unit tests check intervals and chord counts, but musical simplicity must be judged **by ear before the engine is rewritten**. Nine deterministic `.mp3` clips (~20–41s each, 128 kbps stereo, ~3.5 MB total) live right beside this plan in [`plans/samples/`](./samples/README.md), generated by [`packages/melody/scripts/render-plan-samples.ts`](../packages/melody/scripts/render-plan-samples.ts) using Chimera WASM + `ffmpeg`:

- **`00` and `06`** are rendered live from the **current unmodified engine** — showing the exact blues problem we are fixing (`00`) and the 16th-century chorale beauty we are preserving (`06`).
- **`01`–`05` and `07`–`08`** are **target reference clips** demonstrating the exact harmonic pace, cyclic chord templates, motif repetition, first-class modes, and Chimera microbends the new engine must be able to generate on its own.

| Sample file | Kind | Archetype | Configuration | What to listen for |
|---|---|---|---|---|
| [`00-before-current-blues.mp3`](./samples/00-before-current-blues.mp3) | **Before** (current engine) | Current engine pushed toward blues | `mixolydian`, legacy `roaming`, `color=0.85`, `blue=0.85`, `swing=0.75` | Baseline A/B: too many chord changes, jazzy detours, no AAB motif, quantized 12-TET blue notes |
| [`01-target-kind-hearted-blues.mp3`](./samples/01-target-kind-hearted-blues.mp3) | **Target** | *Kind Hearted Woman* 12-bar blues | `blues`, `blues-12`, `aab`, `pace=0.20`, `voicing=0.45`, `departure=0.10`, `repeat=0.85`, `bend=0.90` | Steady 3-chord `A7–D7–E7` cycle, repeating AAB call over `I7` & `IV7`, real neutral-third scoops (+48¢) & `b5` cries, turnaround space |
| [`02-target-childrens-shuttle.mp3`](./samples/02-target-childrens-shuttle.mp3) | **Target** | *Hämä-hämä-häkki* nursery song | `major-pentatonic`, `shuttle`, `aabb`, `pace=0.35`, `voicing=0`, `departure=0`, `repeat=0.90` | Clean `C–G` triads, bright catchy repeating motif, repeated pitches, zero clutter |
| [`03-target-modern-pop-4.mp3`](./samples/03-target-modern-pop-4.mp3) | **Target** | Modern 4-chord pop chorus | `ionian`, `pop-4`, `abab`, `pace=0.50`, `voicing=0.15`, `repeat=0.75`, `push=0.45` | Locked 1-bar `I–V–vi–IV` groove, singable repeated hook with `&`-of-4 anticipations |
| [`04-target-modal-vamp.mp3`](./samples/04-target-modal-vamp.mp3) | **Target** | Hypnotic folk / modal vamp | `dorian`, `shuttle`, `riff`, `pace=0.15`, `voicing=0.05`, `repeat=0.80` | Held 2-bar `Am–D` shuttle with repeating vocal cell & bright Dorian `F#` |
| [`05-target-jazz-ii-v-i.mp3`](./samples/05-target-jazz-ii-v-i.mp3) | **Target** | Jazz breaking a cycle | `melodic`, `jazz`, `free`, `pace=0.75`, `departure=0.85`, `voicing=0.90`, `swing=0.80`, `push=0.70` | Half-bar changes, 7th/9th shells, `Bb7` tritone sub, swung guide-tone phrasing |
| [`06-before-current-chorale.mp3`](./samples/06-before-current-chorale.mp3) | **Anchor** (current engine) | 16th-c. counterpoint | `aeolian`, `free`, `free`, all sliders `0.00` | Confirms existing chorale voice-leading stays intact |
| [`07-target-phrygian-dominant.mp3`](./samples/07-target-phrygian-dominant.mp3) | **Target** | Altered minor desert shuttle | `phrygian-dominant`, `shuttle`, `aab`, `pace=0.30`, `departure=0.15` | Native `Bb↔C#` augmented-second flavor over slow `A–Bb` shuttle |
| [`08-target-whole-tone-chromatic.mp3`](./samples/08-target-whole-tone-chromatic.mp3) | **Target** | Whole-tone + chromatic descent | `whole-tone`, `chromatic`, `free`, `pace=0.55`, `departure=0.80` | Dreamlike symmetrical melody floating over smooth chromatic bass descent |

See [`plans/samples/README.md`](./samples/README.md) for full chord charts, radar coordinates, and the single-command reproduction script. Once Phases 1–4 are implemented, we will verify the live engine reproduces every one of these archetypes directly from the Composer `/beds/` presets without hand-coded notes.

---

## What moves across packages

- **`packages/melody`**:
  - `lib/scale.ts`: `ScaleDef` & `scales` (18 modes across 5 families), backwards-compatible `modes` export.
  - `lib/patterns.ts` *(new)*: bar-grid `pace` change-point generator, cyclic chord templates (`PatternId`), `departure` pattern-breaking, and `voicing` separation.
  - `lib/motifs.ts` *(new)*: line splitting and `aab`/`aabb`/`abab`/`riff` motif anchoring.
  - `lib/guide.ts`, `lib/chromatic.ts`, `lib/writer.ts`, `lib/harmony.ts`, `lib/bridge.ts`: wire `scales`, `patterns`, `motifs`, `repeat`, and blue-note `inflection` tags while keeping all legacy fixtures bit-for-bit green.
  - `scripts/render-samples.ts` *(new)*: renders all `plans/samples/*.mp3` clips via Chimera + `ffmpeg`.
- **`packages/vocals` & `packages/ui/public/choir.js`**: perform note `inflection` microbends (`scoop-3`, `cry-b5`, `fall-b7`, `slide-home`) scaled by `bend`.
- **`packages/perspectives`, `packages/tides`, `packages/parts`**:
  - Extend `Progression` (`pattern`, `pace`, `departure`, `voicing`) and `Melody` (`motif`, `repeat`, `bend`) in `perspectives/lib/facets.ts`.
  - Add new Arkku Tide records (`arkku record create tide ...` for `pace`, `departure`, `repeat`) and structural Perspectives (`arkku record create perspective ...` for blues, pop loop, drone, folk shuttle, jazz changes).
  - Allow per-instance `pattern`, `pace`, `motif`, `departure`, `voicing`, `repeat` overrides in Arrangement JSON.
- **`packages/mood`**: update `lib/character.ts` with concise musical descriptions for the expanded modes so the Mood mind chooses pentatonic, blues, altered minor, and symmetrical scales naturally.
- **`packages/composer`**: upgrade `/beds/` (`lib/making.ts`, `concepts/beds/edit.js`, `view.js`, `composer.css`) with grouped mode families, `pattern` & `motif` pickers, cleaned-up sliders, live **8-spoke SVG Axis Radar**, and the 7 archetype presets.
- **`packages/studio`**: forward `pattern`, `pace`, `motif`, `departure`, `voicing`, `repeat`, and `inflection` through `perform.ts` and `guide.ts`.

---

## Order of work

1. **Phase 0 — Plan & target samples (done in this draft):** Commit this plan together with the 9 reference `.mp3` clips in `plans/samples/` (`00` & `06` live from today's engine; `01`–`05` & `07`–`08` target archetypes) so every subsequent phase has a concrete audible target.
2. **Phase 1 — Modes & Scales:** Rewrite `packages/melody/lib/scale.ts` with all 18 modes (`pitches` + `harmonyParent`) and update `writer.ts` / `harmony.ts` / `chromatic.ts` to sing from `scale.pitches`. Verify every existing test passes untouched + add per-family scale tests.
3. **Phase 2 — Cyclic Patterns & Harmonic Pace:** Build `packages/melody/lib/patterns.ts` (bar-grid `pace`, cyclic templates, `departure` pattern-breaking, `voicing` split from `color`) and integrate into `composeGuide`. Verify exact bar-locked chord cycles and zero regression on `fixtures/chord-paths.json`.
4. **Phase 3 — Melodic Motifs, Recitation & Microbends:** Build `packages/melody/lib/motifs.ts` (`aab`, `aabb`, `abab`, `riff`), `repeat` freedom, pentatonic-over-blues chord rules, and `inflection` microbend performance in Chimera/`choir.js`.
5. **Phase 4 — Axis Radar UI & Studio Wiring:** Upgrade Composer `/beds/` with the live 8-spoke SVG Axis Radar, discrete skeleton controls, and archetype presets; create new Arkku Tide & Perspective records; wire `mood`, `parts`, and `studio`.
6. **Phase 5 — Engine Verification Against Target Samples:** Switch `packages/melody/scripts/render-plan-samples.ts` to render all 9 archetypes through the **live refactored engine** (`composeGuide` + `writeOverGuideChromatic` + `harmonizeChoir` + microbends), compare by ear against the target clips, verify `bun run check` + E2E + CI green, and sync to `xitra`.
