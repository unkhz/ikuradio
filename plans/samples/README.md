# Live-Engine Samples — Simple Forms, Real Modes, and the Axis Radar

Deterministic Chimera vocal-harmony MP3 clips rendered directly from the **live refactored engine** (`scales`, `patterns`, `motifs`, `repeat`, `inflectMelody`, and Chimera microbends) alongside the pre-refactor `00` blues baseline and `06` 16th-century chorale preservation anchor.

Regenerate all clips locally:

```sh
bun packages/melody/scripts/render-plan-samples.ts
```

## Clips

| File | Archetype | Mode | Pattern / Motif | Tempo | What to Listen For |
|---|---|---|---|---|---|
| [`00-before-current-blues.mp3`](./00-before-current-blues.mp3) | **BEFORE — Current engine pushed toward blues** | `mixolydian` | `free (legacy roaming)` / `free` | 84 bpm (28.6s) | Pre-refactor A/B baseline: word-driven chord sprawl, jazzy detours, no AAB motif, 12-TET quantized blue notes. |
| [`01-target-kind-hearted-blues.mp3`](./01-target-kind-hearted-blues.mp3) | **LIVE — Kind Hearted Woman 12-bar blues** | `blues` | `blues-12` / `aab` | 78 bpm (30.7s) | Live refactored engine: 6-note blues scale, bar-locked I7–IV7–V7 cycle, AAB call-and-response, real neutral-third scoops & b5 cries. |
| [`02-target-childrens-shuttle.mp3`](./02-target-childrens-shuttle.mp3) | **LIVE — Children’s shuttle (Hämä-hämä-häkki)** | `major-pentatonic` | `shuttle` / `aabb` | 104 bpm (20.7s) | Live refactored engine: strict 5-note major-pentatonic vocals over bare I–V triads, AABB catchy couplets, zero clutter. |
| [`03-target-modern-pop-4.mp3`](./03-target-modern-pop-4.mp3) | **LIVE — Modern 4-chord pop chorus** | `ionian` | `pop-4` / `abab` | 112 bpm (19.2s) | Live refactored engine: locked 1-bar I–V–vi–IV loop, ABAB repeating vocal hook, pushed syncopation, lifted choir. |
| [`04-target-modal-vamp.mp3`](./04-target-modal-vamp.mp3) | **LIVE — Hypnotic Dorian folk vamp** | `dorian` | `shuttle` / `riff` | 88 bpm (27.3s) | Live refactored engine: held 2-bar i–IV Dorian shuttle with repeating vocal riff cell and bright Dorian sixth. |
| [`05-target-jazz-ii-v-i.mp3`](./05-target-jazz-ii-v-i.mp3) | **LIVE — Jazz breaking a cycle** | `melodic` | `jazz` / `free` | 102 bpm (23.6s) | Live refactored engine: melodic minor half-bar ii–V–I changes, 7th/9th shells, tritone sub, swung pushed jazz phrasing. |
| [`06-before-current-chorale.mp3`](./06-before-current-chorale.mp3) | **ANCHOR — 16th-century chorale counterpoint** | `aeolian` | `free` / `free` | 76 bpm (31.5s) | Preservation anchor: confirms 16th-century voice-leading and counterpoint stay completely intact. |
| [`07-target-phrygian-dominant.mp3`](./07-target-phrygian-dominant.mp3) | **LIVE — Phrygian-dominant desert shuttle** | `phrygian-dominant` | `shuttle` / `aab` | 84 bpm (28.6s) | Live refactored engine: native Hijaz augmented-second flavor over slow I–bII shuttle with AAB phrasing. |
| [`08-target-whole-tone-chromatic.mp3`](./08-target-whole-tone-chromatic.mp3) | **LIVE — Whole-tone over chromatic progression** | `whole-tone` | `chromatic` / `free` | 86 bpm (27.9s) | Live refactored engine: strict 6-note whole-tone vocal melody floating over smooth chromatic root motion. |
| [`09-target-song-arc-blues.mp3`](./09-target-song-arc-blues.mp3) | **LIVE (Song Arc) — Coherent Blues Verse → Chorus** | `blues` | `blues-8 (Song-wide)` / `aab` | 80 bpm (59.3s) | Live refactored engine: proves one Song stays one cohesive blues band across solo Verse → full lifted Chorus. |
| [`10-target-hybrid-ambient-drop.mp3`](./10-target-hybrid-ambient-drop.mp3) | **LIVE (Override) — Ambient Drone Verse → Electro Drop Chorus** | `dorian` | `drone → shuttle (override)` / `free → riff` | 118 bpm (38.2s) | Live refactored engine: proves explicit Arrangement overrides enable drastic ambient→syncopated drop switches without breaking traditional songs. |

## Live Engine Chord Charts & Radar Coordinates

### BEFORE — Current engine pushed toward blues (`00-before-current-blues.mp3`)
- **Live engine output:** 12 chords: I9 – V7 – I7 – IVmaj9 – I6 – I9 – IV7 – V9 – IV7 – vi7 – V9 – I6
- **Radar:** `legacy roaming · color=0.85 · blue=0.85 · swing=0.75 · push=0.55`

### LIVE — Kind Hearted Woman 12-bar blues (`01-target-kind-hearted-blues.mp3`)
- **Live engine output:** 9 chords (I7 – I7 – I7 – IV7 – I7 – I7 – V7 – I7 – I7), 5 blue bends
- **Radar:** `chordPace=0.50 · departure=0.05 · voicing=0.45 · grounding=0.90 · repeat=0.85 · swing=0.75 · push=0.40 · bend=0.90`

### LIVE — Children’s shuttle (Hämä-hämä-häkki) (`02-target-childrens-shuttle.mp3`)
- **Live engine output:** 4 chords (I – V – I – I), 0 blue bends
- **Radar:** `chordPace=0.35 · departure=0.00 · voicing=0.00 · grounding=0.95 · repeat=0.90 · leap=0.45 · bounce=0.50 · bend=0.00`

### LIVE — Modern 4-chord pop chorus (`03-target-modern-pop-4.mp3`)
- **Live engine output:** 8 chords (vi – IV – I – V7 – vi – IV – I – I), 0 blue bends
- **Radar:** `chordPace=0.50 · departure=0.10 · voicing=0.15 · grounding=0.85 · repeat=0.75 · leap=0.60 · push=0.45 · bend=0.15`

### LIVE — Hypnotic Dorian folk vamp (`04-target-modal-vamp.mp3`)
- **Live engine output:** 5 chords (i – IV – i – IV – IV), 11 blue bends
- **Radar:** `chordPace=0.25 · departure=0.05 · voicing=0.05 · grounding=0.95 · repeat=0.80 · swing=0.15 · push=0.20 · bend=0.30`

### LIVE — Jazz breaking a cycle (`05-target-jazz-ii-v-i.mp3`)
- **Live engine output:** 18 chords (iiø7 – V7 – i9 – VI7 – iiø7 – V7 – i9 – iv7 – iiø7 – V9 – i7 – iv7 – iiø7 – V7 – i7 – iv9 – bII7 – i9), 2 blue bends
- **Radar:** `chordPace=0.75 · departure=0.85 · voicing=0.90 · grounding=0.45 · repeat=0.15 · swing=0.80 · push=0.70 · bend=0.45`

### ANCHOR — 16th-century chorale counterpoint (`06-before-current-chorale.mp3`)
- **Live engine output:** 9 chords: I – III – I – IV – VII – I – IV – V – I
- **Radar:** `chordPace=0.95 · all axes 0.00 (legacy counterpoint preserved)`

### LIVE — Phrygian-dominant desert shuttle (`07-target-phrygian-dominant.mp3`)
- **Live engine output:** 5 chords (I – bII – I – bII – bII), 2 blue bends
- **Radar:** `chordPace=0.30 · departure=0.10 · voicing=0.10 · grounding=0.80 · repeat=0.65 · bend=0.35`

### LIVE — Whole-tone over chromatic progression (`08-target-whole-tone-chromatic.mp3`)
- **Live engine output:** 9 chords (I7 – iiiø7 – IV7 – IV7 – bvø7 – bvø7 – V7 – bII7 – I7), 2 blue bends
- **Radar:** `chordPace=0.55 · departure=0.80 · voicing=0.50 · grounding=0.35 · repeat=0.20 · push=0.25 · bend=0.20`

### LIVE (Song Arc) — Coherent Blues Verse → Chorus (`09-target-song-arc-blues.mp3`)
- **Live engine output:** S1: 9 chords (I7 – I7 – IV7 – IV7 – I7 – V7 – IV7 – V7 – I7), 7 blue bends | S2: 9 chords (I7 – I7 – IV7 – IV7 – I7 – V7 – IV7 – I7 – I7), 10 blue bends
- **Radar:** `Song-wide blues/blues-8/aab; Arrangement shifts solo low verse (ceiling=5) → lifted choir chorus (ceiling=1, lift=0.72)`

### LIVE (Override) — Ambient Drone Verse → Electro Drop Chorus (`10-target-hybrid-ambient-drop.mp3`)
- **Live engine output:** S1: 2 chords (i – i), 1 blue bends | S2: 8 chords (i – IV – i – IV – i – IV – i – i), 1 blue bends
- **Radar:** `Song: dorian drone (chordPace=0.10, bounce=0) → Chorus explicit override: shuttle (chordPace=0.50, bounce=0.85, push=0.70, riff)`
