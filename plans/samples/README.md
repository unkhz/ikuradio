# Reference Samples — Simple Forms, Real Modes, and the Axis Radar

Deterministic Chimera vocal-harmony MP3 clips committed alongside [`plans/2026-12-07-simple-forms-and-axis-radar.md`](../2026-12-07-simple-forms-and-axis-radar.md) so the musical targets can be judged **by ear** before and during implementation.

Regenerate all clips locally:

```sh
bun packages/melody/scripts/render-plan-samples.ts
```

## Clips

| File | Archetype | Mode | Pattern / Motif | Tempo | What to Listen For |
|---|---|---|---|---|---|
| [`00-before-current-blues.mp3`](./00-before-current-blues.mp3) | **Before: Current Engine Pushed Toward Blues** | `mixolydian (legacy)` | `roaming (word-driven)` / `free (through-composed)` | 84 bpm (25.4s) | Baseline from the current unmodified engine: too many chord changes, jazzy excursions, no AAB motif, and quantized 12-TET blue notes. |
| [`01-target-kind-hearted-blues.mp3`](./01-target-kind-hearted-blues.mp3) | **Target: Kind Hearted Woman 12-Bar Blues** | `blues [0,3,5,6,7,10]` | `blues-12 (I7–IV7–V7)` / `aab` | 84 bpm (40.9s) | Dead-simple 12-bar A7–D7–E7 cycle, repeating AAB blues-scale vocal call across I7 and IV7, real Chimera microtonal neutral-3rd scoops (+48¢ on C over A7), falling b5 cries (Eb→D), and turnaround breathing space. |
| [`02-target-childrens-shuttle.mp3`](./02-target-childrens-shuttle.mp3) | **Target: Children’s Song (Hämä-hämä-häkki Shuttle)** | `major-pentatonic [0,2,4,7,9]` | `shuttle (I–V)` / `aabb` | 108 bpm (19.9s) | Dead-simple I–V shuttle, repeated-pitch recitation, bright major-pentatonic AABB nursery motif, zero jazz extensions. |
| [`03-target-modern-pop-4.mp3`](./03-target-modern-pop-4.mp3) | **Target: Modern 4-Chord Pop Chorus** | `ionian [0,2,4,5,7,9,11]` | `pop-4 (I–V–vi–IV)` / `abab` | 112 bpm (21.5s) | Steady 1-bar I–V–vi–IV loop with catchy ABAB hook, &-of-4 syncopated anticipations, and lifted triad choir. |
| [`04-target-modal-vamp.mp3`](./04-target-modal-vamp.mp3) | **Target: Hypnotic Modal 2-Chord Vamp (Dorian)** | `dorian [0,2,3,5,7,9,10]` | `shuttle (i–IV)` / `riff` | 92 bpm (23.2s) | Slow 2-bar Dorian i–IV shuttle with a hypnotic repeating pentatonic/Dorian riff (highlighting the bright natural 6th F# over D). |
| [`05-target-jazz-ii-v-i.mp3`](./05-target-jazz-ii-v-i.mp3) | **Target: Jazz Breaking the Cycle (ii–V–I + Tritone Sub)** | `melodic / dorian` | `jazz (ii7–V7–Imaj7 + bII7)` / `free` | 116 bpm (20.8s) | Brisk half-bar jazz changes with 3rd+7th/9th choir shells, tritone substitution (Bb7→Amaj9), and swung guide-tone melody. |
| [`06-before-current-chorale.mp3`](./06-before-current-chorale.mp3) | **Anchor: Current 16th-c. Chorale Counterpoint** | `aeolian [0,2,3,5,7,8,10]` | `free (word-driven counterpoint)` / `free` | 84 bpm (28.6s) | Rendered live from the current engine at all-zero sliders: our classical/chorale anchor that we must preserve untouched. |
| [`07-target-phrygian-dominant.mp3`](./07-target-phrygian-dominant.mp3) | **Target: Altered Minor (Phrygian Dominant Desert Shuttle)** | `phrygian-dominant [0,1,4,5,7,8,10]` | `shuttle (I–bII)` / `aab` | 96 bpm (22.2s) | First-class 7-note altered minor mode (A Bb C# D E F G): native Bb↔C# augmented second over a dark I–bII shuttle. |
| [`08-target-whole-tone-chromatic.mp3`](./08-target-whole-tone-chromatic.mp3) | **Target: Whole-Tone Melody over Chromatic Bass Descent** | `whole-tone [0,2,4,6,8,10]` | `chromatic (descent)` / `free` | 86 bpm (24.8s) | 6-note symmetrical whole-tone melody floating without diatonic gravity over a smooth chromatic lament bass. |
| [`09-target-song-arc-blues.mp3`](./09-target-song-arc-blues.mp3) | **Target Song Arc: Coherent Blues (Solo Verse → Lifted Choir Chorus → Turnaround)** | `blues [0,3,5,6,7,10]` | `blues-8 Song-wide (no region style overrides)` / `aab (Song-wide)` | 88 bpm (53.8s) | Demonstrates a cohesive traditional Song: one blues world throughout, while the Arrangement creates the story arc (intimate solo verse → lifted choir chorus → turnaround home). |
| [`10-target-hybrid-ambient-drop.mp3`](./10-target-hybrid-ambient-drop.mp3) | **Target Explicit Override: Ambient Verse → Syncopated Electro Drop Chorus** | `dorian [0,2,3,5,7,9,10]` | `Song: drone (Am) | Chorus explicit override: shuttle (Am–G–F–G) + syncopated groove` / `Song: free/sparse | Chorus override: riff` | 128 bpm (35.0s) | Demonstrates explicit opt-in region overrides for electronic/hybrid music: a serene static ambient drone drops intentionally into a high-energy syncopated pulse without ever leaking into traditional songs. |

## Chord Charts & Radar Coordinates

### Before: Current Engine Pushed Toward Blues (`00-before-current-blues.mp3`)
- **Chords:** Word-driven roaming Markov chords with color=0.85 (busy jazzy detours)
- **Radar:** `chordPace=1.0, color=0.85, blue=0.85, swing=0.75, push=0.40, grounding=0.80`

### Target: Kind Hearted Woman 12-Bar Blues (`01-target-kind-hearted-blues.mp3`)
- **Chords:** A7 (4 bars) | D7 (2 bars) | A7 (2 bars) | E7 (1) | D7 (1) | A7 (1) | E7 (1) | A7 (1)
- **Radar:** `chordPace=0.20, departure=0.10, voicing=0.45, grounding=0.90, repeat=0.85, swing=0.75, bend=0.90`

### Target: Children’s Song (Hämä-hämä-häkki Shuttle) (`02-target-childrens-shuttle.mp3`)
- **Chords:** C | C | G | C | C | C | G | C (pure root-position triads)
- **Radar:** `chordPace=0.35, departure=0.00, voicing=0.00, grounding=0.95, repeat=0.90, swing=0.00, bend=0.00`

### Target: Modern 4-Chord Pop Chorus (`03-target-modern-pop-4.mp3`)
- **Chords:** A | E | F#m | D | A | E | F#m | D → A (steady 1-bar loop)
- **Radar:** `chordPace=0.50, departure=0.10, voicing=0.15, grounding=0.85, repeat=0.75, push=0.45, lift=0.75`

### Target: Hypnotic Modal 2-Chord Vamp (Dorian) (`04-target-modal-vamp.mp3`)
- **Chords:** Am (2 bars) | D (2 bars) | Am (2 bars) | D (1) | Am (1)
- **Radar:** `chordPace=0.15, departure=0.05, voicing=0.05, grounding=0.95, repeat=0.80, bend=0.30`

### Target: Jazz Breaking the Cycle (ii–V–I + Tritone Sub) (`05-target-jazz-ii-v-i.mp3`)
- **Chords:** Bm7 | E7 | Amaj7 | F#7 | Bm7 | Bb7 (tritone sub) | Amaj9 | E7alt → Amaj9
- **Radar:** `chordPace=0.75, departure=0.85, voicing=0.90, grounding=0.45, repeat=0.15, swing=0.80, push=0.70, tension=0.85`

### Anchor: Current 16th-c. Chorale Counterpoint (`06-before-current-chorale.mp3`)
- **Chords:** Word-driven diatonic chorale counterpoint (all sliders at 0.00)
- **Radar:** `chordPace=1.00, departure=0.50, voicing=0.00, grounding=0.00, repeat=0.00, bend=0.00`

### Target: Altered Minor (Phrygian Dominant Desert Shuttle) (`07-target-phrygian-dominant.mp3`)
- **Chords:** A (2 bars) | Bb (2 bars) | A (1) | Gm (1) | Bb (1) | A (1)
- **Radar:** `chordPace=0.30, departure=0.15, voicing=0.10, grounding=0.80, repeat=0.65, bend=0.35`

### Target: Whole-Tone Melody over Chromatic Bass Descent (`08-target-whole-tone-chromatic.mp3`)
- **Chords:** Aaug (A) → G#aug (G#) → G7#5 (G) → F#aug (F#) → Faug (F) → E7#5 (E) → Eb7 (Eb) → Aaug (A)
- **Radar:** `chordPace=0.55, departure=0.80, voicing=0.50, grounding=0.35, repeat=0.20, bend=0.20`

### Target Song Arc: Coherent Blues (Solo Verse → Lifted Choir Chorus → Turnaround) (`09-target-song-arc-blues.mp3`)
- **Chords:** Verse (8 bars, solo): A7–A7–D7–D7–A7–E7–D7–A7 → Chorus (8 bars, choir joins + higher register, SAME A7–D7–E7 world!) → Tag: E7–A7
- **Radar:** `Song-wide: chordPace=0.25, departure=0.10, voicing=0.45, repeat=0.85, swing=0.75, bend=0.90 | Arrangement arc: verse ceiling=4 solo → chorus ceiling=1 choir`

### Target Explicit Override: Ambient Verse → Syncopated Electro Drop Chorus (`10-target-hybrid-ambient-drop.mp3`)
- **Chords:** Ambient Verse (8 bars): static Am9 drone (chordPace=0.10) → Drop Chorus (8 bars, explicit Arrangement override): punchy 1-bar Am | G | D | Am rhythmic chops (chordPace=0.55, bounce=0.85, push=0.70)
- **Radar:** `Song default: chordPace=0.10, bounce=0.05, push=0.00 | Chorus override: pattern=shuttle, chordPace=0.55, bounce=0.85, push=0.70, lift=0.80`
