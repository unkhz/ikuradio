#!/usr/bin/env bun
/**
 * Renders deterministic MP3 reference samples into `plans/samples/` using Chimera WASM + ffmpeg.
 *
 * Includes:
 *   - 00-before-current-blues.mp3 & 06-before-current-chorale.mp3: rendered live from the
 *     CURRENT melody/harmony engine for honest A/B comparison.
 *   - 01..05, 07..08: target musical archetypes (Kind Hearted Woman 12-bar blues with microbends,
 *     Hämä-hämä-häkki children's shuttle, 4-chord modern pop, Dorian 2-chord modal vamp,
 *     pattern-breaking jazz ii-V-I, Phrygian-dominant altered minor, whole-tone chromatic descent).
 *
 * Usage:
 *   bun packages/melody/scripts/render-plan-samples.ts
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  chordBassMidi,
  chordUpperMidi,
  chordsHeard,
  composeGuide,
  degreeToMidi,
  firstTune,
  fitToCount,
  harmonizeChoir,
  keyFor,
  modes,
  roaming,
  shapePhrases,
  spacing,
  swingScore,
  timedLine,
  traditional,
  vocalRange,
  writeOverGuide,
  writeOverGuideChromatic,
  wrongness,
  type GuideChord,
  type ModeName,
  type Score,
  type TimedSyllable,
} from '../index.js'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const SAMPLES_DIR = join(ROOT, 'plans', 'samples')
const THROAT_WASM = join(ROOT, 'packages', 'ui', 'public', 'throat', 'chimera.wasm')
const THROAT_JS = join(ROOT, 'packages', 'ui', 'public', 'throat.js')

const SAMPLE_RATE = 44100

type BendKind = 'scoop-3' | 'cry-b5' | 'fall-b7' | 'slide-up'

type SampleNote = {
  /** MIDI pitch (0 = rest). */
  midi: number
  /** Duration in beats. */
  beats: number
  /** Optional microtonal blues/expressive bend performed via Chimera melisma knots. */
  bend?: BendKind
}

type VoiceSpec = {
  singer: 'male' | 'female' | 'child'
  vowelIpa: string
  notes: SampleNote[]
  gain: number
  pan: number // -1 left .. +1 right
  vibrato?: number
  breathiness?: number
  roughness?: number
  tension?: number
  glide?: number
}

type SampleDef = {
  file: string
  title: string
  kind: 'before' | 'target'
  mode: string
  pattern: string
  motif: string
  bpm: number
  chordsSummary: string
  radar: string
  notes: string
  build: () => { bpm: number; voices: VoiceSpec[] }
}

/** Builds explicit IPA Chimera syllables + fractional MIDI melisma knots for microbends. */
function buildChimeraScore(bpm: number, voice: VoiceSpec) {
  const beatSec = 60 / bpm
  const outNotes: [number, number][] = []
  const outSyllables: Array<Record<string, unknown>> = []

  const makeSyl = (melisma: boolean, phraseEnd: boolean) => ({
    text: melisma ? '~' : 'a',
    onset: [],
    nucleus: { ipa: voice.vowelIpa, stress: melisma ? 0 : 1 },
    coda: [],
    melisma,
    wordEnd: !melisma,
    phraseEnd,
  })

  for (let idx = 0; idx < voice.notes.length; idx++) {
    const n = voice.notes[idx]!
    const nextIsRest = idx === voice.notes.length - 1 || voice.notes[idx + 1]!.midi <= 0
    if (n.midi <= 0) {
      outNotes.push([0, Number(n.beats.toFixed(4))])
      continue
    }

    const totalSec = n.beats * beatSec
    if (n.bend && totalSec >= 0.22) {
      let knots: [number, number][]
      if (n.bend === 'scoop-3') {
        // Delta/Chicago blues neutral third: starts on b3, scoops +48 cents toward major 3rd, gentle warm settle
        knots = [
          [0.0, n.midi - 0.08],
          [0.25, n.midi + 0.15],
          [0.62, n.midi + 0.48],
          [0.85, n.midi + 0.42],
          [1.0, n.midi + 0.3],
        ]
      } else if (n.bend === 'cry-b5') {
        // Sharp cry attacking +22 cents above b5 and sliding down toward 4
        knots = [
          [0.0, n.midi + 0.24],
          [0.3, n.midi + 0.05],
          [0.72, n.midi - 0.45],
          [1.0, n.midi - 0.85],
        ]
      } else if (n.bend === 'fall-b7') {
        // Held b7 with expressive trailing drop-off (-45 cents)
        knots = [
          [0.0, n.midi - 0.15],
          [0.22, n.midi + 0.04],
          [0.68, n.midi],
          [1.0, n.midi - 0.48],
        ]
      } else {
        // slide-up: expressive vocal scoop from -65 cents into pitch center
        knots = [
          [0.0, n.midi - 0.65],
          [0.35, n.midi - 0.12],
          [0.7, n.midi + 0.02],
          [1.0, n.midi],
        ]
      }
      const steps = Math.max(3, Math.min(7, Math.round(totalSec / 0.1)))
      const stepBeats = n.beats / steps
      const interp = (u: number) => {
        for (let k = 0; k < knots.length - 1; k++) {
          const [ua, ma] = knots[k]!
          const [ub, mb] = knots[k + 1]!
          if (u >= ua && u <= ub) return ma + ((u - ua) / Math.max(1e-6, ub - ua)) * (mb - ma)
        }
        return knots.at(-1)![1]
      }
      let used = 0
      for (let s = 0; s < steps; s++) {
        const dur = s === steps - 1 ? Math.max(0.01, n.beats - used) : Number(stepBeats.toFixed(4))
        used += dur
        const uMid = (s + 0.5) / steps
        outNotes.push([Number(interp(uMid).toFixed(3)), Number(dur.toFixed(4))])
        outSyllables.push(makeSyl(s > 0, nextIsRest && s === steps - 1))
      }
    } else {
      outNotes.push([Number(n.midi.toFixed(3)), Number(n.beats.toFixed(4))])
      outSyllables.push(makeSyl(false, nextIsRest))
    }
  }

  return {
    bpm,
    lyrics: '',
    notes: outNotes,
    syllables: outSyllables,
    t0: 0.12,
    vibrato: voice.vibrato ?? 22,
    breathiness: voice.breathiness ?? 0.14,
    roughness: voice.roughness ?? 0.06,
    tension: voice.tension ?? 0.56,
    glide: voice.glide ?? 0.028,
    drift: 2.2,
  }
}

/** Helper to turn concise `[midi, beats, bend?]` tuples into `SampleNote[]`. */
const seq = (items: ReadonlyArray<readonly [number, number] | readonly [number, number, BendKind]>): SampleNote[] =>
  items.map(([midi, beats, bend]) => ({ midi, beats, ...(bend ? { bend } : {}) }))

/** Helper to swing pairs of 0.5-beat eighth notes into triplet 67/33 feel (`[0.67, 0.33]`). */
function swingPairs(notes: SampleNote[], amount = 0.75): SampleNote[] {
  const out: SampleNote[] = []
  let beat = 0
  const shift = 0.17 * amount
  for (let i = 0; i < notes.length; i++) {
    const a = notes[i]!
    const b = notes[i + 1]
    const onBeat = Math.abs(beat - Math.round(beat)) < 1e-4
    if (onBeat && Math.abs(a.beats - 0.5) < 1e-4 && b && Math.abs(b.beats - 0.5) < 1e-4) {
      out.push({ ...a, beats: 0.5 + shift })
      out.push({ ...b, beats: 0.5 - shift })
      beat += 1
      i++
    } else {
      out.push({ ...a })
      beat += a.beats
    }
  }
  return out
}

/** Builds a bar-locked 3-voice chord accompaniment (`bass`, `h1`, `h2`) from `[bassMidi, h1Midi, h2Midi, beats]` chords. */
function chordAccompaniment(
  chords: ReadonlyArray<readonly [number, number, number, number]>,
  opts: { breath?: number; vibrato?: number; h1Gain?: number; h2Gain?: number; bassGain?: number } = {},
): VoiceSpec[] {
  const br = opts.breath ?? 0.12
  const mk = (idx: 0 | 1 | 2): SampleNote[] => {
    const out: SampleNote[] = []
    for (const ch of chords) {
      const dur = ch[3]
      if (br > 0 && dur > br + 0.4) {
        out.push({ midi: ch[idx], beats: dur - br })
        out.push({ midi: 0, beats: br })
      } else {
        out.push({ midi: ch[idx], beats: dur })
      }
    }
    return out
  }
  return [
    {
      singer: 'male',
      vowelIpa: 'u',
      notes: mk(0),
      gain: opts.bassGain ?? 0.46,
      pan: 0,
      vibrato: opts.vibrato ?? 12,
      breathiness: 0.16,
      tension: 0.5,
      glide: 0.032,
    },
    {
      singer: 'female',
      vowelIpa: 'o',
      notes: mk(1),
      gain: opts.h1Gain ?? 0.36,
      pan: -0.4,
      vibrato: opts.vibrato ?? 16,
      breathiness: 0.18,
      tension: 0.5,
      glide: 0.032,
    },
    {
      singer: 'male',
      vowelIpa: 'o',
      notes: mk(2),
      gain: opts.h2Gain ?? 0.34,
      pan: 0.4,
      vibrato: opts.vibrato ?? 16,
      breathiness: 0.18,
      tension: 0.5,
      glide: 0.032,
    },
  ]
}

/** Renders a real section using the CURRENT unmodified melody/harmony engine (for before/after comparison). */
function buildFromCurrentEngine({
  modeName,
  bpm,
  seed,
  clarity,
  grounding,
  color,
  lift,
  tension,
  bounce,
  leap,
  blue,
  swing,
  push,
}: {
  modeName: ModeName
  bpm: number
  seed: string
  clarity: number
  grounding: number
  color: number
  lift: number
  tension: number
  bounce: number
  leap: number
  blue: number
  swing: number
  push: number
}): { bpm: number; voices: VoiceSpec[] } {
  const mode = modes[modeName]
  const basePhrases = shapePhrases(firstTune.verse, bounce, push)
  const sampleWords = [
    [{ stresses: [0] }, { stresses: [1, 0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0], comma: true }],
    [{ stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [1], comma: true }],
    [{ stresses: [0] }, { stresses: [1, 0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0], comma: true }],
    [{ stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [1], comma: true }],
  ]
  const k = spacing(bpm, 6)
  const fitted = basePhrases.map((p, i) => fitToCount(p, sampleWords[i % sampleWords.length]!, k, push)?.phrase ?? p)
  let offset = 0
  const syllables: TimedSyllable[] = []
  const lineStarts: number[] = []
  const lineLengths: number[] = []
  for (let i = 0; i < fitted.length; i++) {
    const f = fitted[i]!
    const lineWords = sampleWords[i % sampleWords.length]!
    const timed = timedLine(lineWords, f.notes, offset)
    syllables.push(...timed)
    lineStarts.push(offset)
    const len = f.notes.reduce((s, [, b]) => s + b, 0) + f.rest
    lineLengths.push(len)
    offset += len
  }
  const totalBeats = offset
  const guide = composeGuide({
    syllables,
    beats: totalBeats,
    bpm,
    mode,
    ending: 'full',
    random: wrongness(`guide:${seed}`),
    progression: { ...roaming, clarity, grounding, color },
  })
  const leadKey = keyFor('female', modeName)
  const [lowMidi, highMidi] = vocalRange.female
  const useChromatic = color > 0 || blue > 0 || leap > 0 || push > 0
  let leadMidis: number[]
  if (useChromatic) {
    leadMidis = writeOverGuideChromatic({
      syllables,
      guide,
      mode,
      tonic: leadKey.tonic,
      lowMidi,
      highMidi,
      random: wrongness(`lead:${seed}`),
      closes: true,
      leap,
      blue,
      push,
    })
  } else {
    const degrees = writeOverGuide({
      syllables,
      guide,
      low: -3,
      high: 9,
      random: wrongness(`lead:${seed}`),
      semitones: (a, b) => Math.abs(degreeToMidi(a, leadKey) - degreeToMidi(b, leadKey)),
      closes: true,
    })
    leadMidis = degrees.map((d) => degreeToMidi(d, leadKey))
  }

  // Reconstruct full lead Score and harmonize two choir voices identically to Composer /beds/
  const leadRaw: [number, number][] = []
  let sylIdx = 0
  for (let i = 0; i < fitted.length; i++) {
    const f = fitted[i]!
    for (const [, beats] of f.notes) {
      leadRaw.push([leadMidis[sylIdx++] ?? leadKey.tonic, beats])
    }
    if (f.rest > 0) leadRaw.push([0, f.rest])
  }
  let leadScore: Score = { bpm, notes: leadRaw, lyrics: '' }
  if (swing > 0) leadScore = swingScore(leadScore, swing, ((bpm / 60) / 6) * 1.15)
  const harmony = { ...traditional, lift, tension }
  const chords = chordsHeard(guide, mode, { offset: 0, bpm, lineBpm: bpm })
  const frame = { tonic: 57, mode }
  const harmonized = harmonizeChoir({
    lead: leadScore,
    leadKey,
    frame,
    keyOf: (body) => keyFor(body, modeName),
    voices: [
      { body: 'female', harmony: -2 },
      { body: 'male', harmony: -4 },
    ],
    harmony,
    random: () => 0.5,
    chords,
  })
  const h1Notes: SampleNote[] = (harmonized[0]?.notes ?? leadScore.notes).map(([midi, beats]) => ({ midi, beats }))
  const h2Notes: SampleNote[] = (harmonized[1]?.notes ?? leadScore.notes).map(([midi, beats]) => ({ midi, beats }))

  // Guide bass + upper pad
  const bassNotes: SampleNote[] = guide.chords.map((c: GuideChord) => ({
    midi: chordBassMidi(c, mode, 45),
    beats: c.beats,
  }))
  const upperNotes: SampleNote[] = guide.chords.map((c: GuideChord) => ({
    midi: chordUpperMidi(c, mode, 57),
    beats: c.beats,
  }))

  return {
    bpm,
    voices: [
      {
        singer: 'female',
        vowelIpa: 'ɑ',
        notes: leadScore.notes.map(([midi, beats]) => ({ midi, beats })),
        gain: 0.7,
        pan: 0,
        vibrato: 22,
        tension: 0.6,
      },
      {
        singer: 'female',
        vowelIpa: 'o',
        notes: h1Notes,
        gain: 0.36,
        pan: -0.4,
        vibrato: 16,
      },
      {
        singer: 'male',
        vowelIpa: 'o',
        notes: h2Notes,
        gain: 0.34,
        pan: 0.4,
        vibrato: 16,
      },
      {
        singer: 'male',
        vowelIpa: 'u',
        notes: bassNotes,
        gain: 0.44,
        pan: -0.15,
        vibrato: 10,
      },
      {
        singer: 'female',
        vowelIpa: 'u',
        notes: upperNotes,
        gain: 0.24,
        pan: 0.15,
        vibrato: 12,
      },
    ],
  }
}

const SAMPLES: SampleDef[] = [
  {
    file: '00-before-current-blues.mp3',
    title: 'Before: Current Engine Pushed Toward Blues',
    kind: 'before',
    mode: 'mixolydian (legacy)',
    pattern: 'roaming (word-driven)',
    motif: 'free (through-composed)',
    bpm: 84,
    chordsSummary: 'Word-driven roaming Markov chords with color=0.85 (busy jazzy detours)',
    radar: 'chordPace=1.0, color=0.85, blue=0.85, swing=0.75, push=0.40, grounding=0.80',
    notes: 'Baseline from the current unmodified engine: too many chord changes, jazzy excursions, no AAB motif, and quantized 12-TET blue notes.',
    build: () =>
      buildFromCurrentEngine({
        modeName: 'mixolydian',
        bpm: 84,
        seed: 'plan-before-blues',
        clarity: 0.55,
        grounding: 0.8,
        color: 0.85,
        lift: 0.3,
        tension: 0.5,
        bounce: 0.35,
        leap: 0.35,
        blue: 0.85,
        swing: 0.75,
        push: 0.4,
      }),
  },

  {
    file: '01-target-kind-hearted-blues.mp3',
    title: 'Target: Kind Hearted Woman 12-Bar Blues',
    kind: 'target',
    mode: 'blues [0,3,5,6,7,10]',
    pattern: 'blues-12 (I7–IV7–V7)',
    motif: 'aab',
    bpm: 84,
    chordsSummary: 'A7 (4 bars) | D7 (2 bars) | A7 (2 bars) | E7 (1) | D7 (1) | A7 (1) | E7 (1) | A7 (1)',
    radar: 'chordPace=0.20, departure=0.10, voicing=0.45, grounding=0.90, repeat=0.85, swing=0.75, bend=0.90',
    notes: 'Dead-simple 12-bar A7–D7–E7 cycle, repeating AAB blues-scale vocal call across I7 and IV7, real Chimera microtonal neutral-3rd scoops (+48¢ on C over A7), falling b5 cries (Eb→D), and turnaround breathing space.',
    build: () => {
      // Key of A (A2=45, A3=57, C4=60, D4=62, Eb4=63, E4=64, G4=67)
      // 12-bar blues + final tonic bar = 13 bars = 52 beats
      const chords: [number, number, number, number][] = [
        // Bars 1-4: A7 (bass A2=45, h1 G3=55 (b7), h2 C#4=61 (3))
        [45, 55, 61, 8],
        [45, 55, 61, 8],
        // Bars 5-6: D7 (bass D3=50, h1 C4=60 (b7), h2 F#3=54 (3))
        [50, 60, 54, 8],
        // Bars 7-8: A7
        [45, 55, 61, 8],
        // Bar 9: E7 (bass E2=40, h1 D4=62 (b7), h2 G#3=56 (3))
        [40, 62, 56, 4],
        // Bar 10: D7
        [50, 60, 54, 4],
        // Bar 11: A7
        [45, 55, 61, 4],
        // Bar 12: E7 turnaround
        [40, 62, 56, 4],
        // Bar 13: A7 resolution
        [45, 55, 61, 4],
      ]
      // AAB blues vocal line (52 beats total, swung 67/33):
      // Call A (bars 1-4 = 16 beats): blues holler on E4/G4, neutral-3rd scoop on C4, cry on Eb4->D4, settle on A3, then 5.5 beats space
      const callA = seq([
        [0, 1],
        [64, 0.5], [64, 0.5], [67, 1, 'fall-b7'], [64, 0.5], [64, 0.5],
        [63, 1, 'cry-b5'], [62, 0.5], [60, 1.5, 'scoop-3'], [57, 2.5, 'slide-up'],
        [0, 6.5],
      ])
      // Call A' (bars 5-8 = 16 beats): SAME motif sung over D7 -> A7! (A blues straight over IV7)
      const callA2 = seq([
        [0, 1],
        [64, 0.5], [64, 0.5], [67, 1, 'fall-b7'], [64, 0.5], [64, 0.5],
        [63, 1, 'cry-b5'], [62, 0.5], [60, 1.5, 'scoop-3'], [57, 2.5],
        [0, 6.5],
      ])
      // Answer B (bars 9-13 = 20 beats): high blues cry over E7 -> D7 -> A7 -> turnaround -> home
      const answerB = seq([
        [0, 0.5],
        [67, 1, 'fall-b7'], [67, 0.5], [64, 0.5], [63, 1, 'cry-b5'], [62, 0.5],
        [62, 0.5], [60, 1.5, 'scoop-3'], [60, 0.5], [57, 1.5],
        [60, 1, 'scoop-3'], [57, 3, 'slide-up'],
        [0, 4],
        [57, 3.5], [0, 0.5],
      ])
      const leadNotes = swingPairs([...callA, ...callA2, ...answerB], 0.75)
      return {
        bpm: 84,
        voices: [
          {
            singer: 'male',
            vowelIpa: 'ɑ',
            notes: leadNotes,
            gain: 0.78,
            pan: 0,
            vibrato: 26,
            roughness: 0.16,
            breathiness: 0.15,
            tension: 0.64,
            glide: 0.036,
          },
          ...chordAccompaniment(chords, { breath: 0.18, vibrato: 12, bassGain: 0.44, h1Gain: 0.3, h2Gain: 0.28 }),
        ],
      }
    },
  },

  {
    file: '02-target-childrens-shuttle.mp3',
    title: 'Target: Children’s Song (Hämä-hämä-häkki Shuttle)',
    kind: 'target',
    mode: 'major-pentatonic [0,2,4,7,9]',
    pattern: 'shuttle (I–V)',
    motif: 'aabb',
    bpm: 108,
    chordsSummary: 'C | C | G | C | C | C | G | C (pure root-position triads)',
    radar: 'chordPace=0.35, departure=0.00, voicing=0.00, grounding=0.95, repeat=0.90, swing=0.00, bend=0.00',
    notes: 'Dead-simple I–V shuttle, repeated-pitch recitation, bright major-pentatonic AABB nursery motif, zero jazz extensions.',
    build: () => {
      // Key of C (C3=48, C4=60, D4=62, E4=64, G4=67, A4=69) — 8 bars = 32 beats
      const chords: [number, number, number, number][] = [
        [48, 64, 55, 8], // C (2 bars)
        [43, 62, 59, 4], // G (1 bar)
        [48, 64, 55, 4], // C (1 bar)
        [48, 64, 55, 8], // C (2 bars)
        [43, 62, 59, 4], // G (1 bar)
        [48, 64, 55, 4], // C (1 bar)
      ]
      // AABB playful nursery melody with repeated notes:
      const leadNotes = seq([
        // Line 1 (A): bars 1-2 (8 beats)
        [60, 0.5], [60, 0.5], [64, 0.5], [64, 0.5], [67, 1], [67, 1],
        [69, 0.5], [69, 0.5], [67, 1], [64, 1], [0, 1],
        // Line 2 (A'): bars 3-4 (8 beats) — cadence over G -> C
        [62, 0.5], [62, 0.5], [67, 0.5], [67, 0.5], [64, 1], [62, 1],
        [60, 2], [60, 1], [0, 1],
        // Line 3 (B): bars 5-6 (8 beats) — bright climb
        [67, 0.5], [67, 0.5], [69, 0.5], [69, 0.5], [67, 1], [64, 1],
        [67, 0.5], [67, 0.5], [69, 0.5], [69, 0.5], [67, 1], [0, 1],
        // Line 4 (B'): bars 7-8 (8 beats) — cheerful home cadence
        [62, 0.5], [62, 0.5], [64, 0.5], [67, 0.5], [64, 1], [62, 1],
        [60, 3], [0, 1],
      ])
      return {
        bpm: 108,
        voices: [
          {
            singer: 'child',
            vowelIpa: 'ɑ',
            notes: leadNotes,
            gain: 0.72,
            pan: 0,
            vibrato: 8,
            roughness: 0.02,
            breathiness: 0.1,
            tension: 0.52,
            glide: 0.018,
          },
          ...chordAccompaniment(chords, { breath: 0.1, vibrato: 10, bassGain: 0.42, h1Gain: 0.34, h2Gain: 0.32 }),
        ],
      }
    },
  },

  {
    file: '03-target-modern-pop-4.mp3',
    title: 'Target: Modern 4-Chord Pop Chorus',
    kind: 'target',
    mode: 'ionian [0,2,4,5,7,9,11]',
    pattern: 'pop-4 (I–V–vi–IV)',
    motif: 'abab',
    bpm: 112,
    chordsSummary: 'A | E | F#m | D | A | E | F#m | D → A (steady 1-bar loop)',
    radar: 'chordPace=0.50, departure=0.10, voicing=0.15, grounding=0.85, repeat=0.75, push=0.45, lift=0.75',
    notes: 'Steady 1-bar I–V–vi–IV loop with catchy ABAB hook, &-of-4 syncopated anticipations, and lifted triad choir.',
    build: () => {
      // Key of A major (A2=45, E2=40, F#2=42, D3=50; A4=69, B4=71, C#5=73, E4=64, F#4=66, G#4=68)
      const chords: [number, number, number, number][] = [
        [45, 64, 61, 4], // A
        [40, 64, 59, 4], // E
        [42, 66, 61, 4], // F#m
        [50, 66, 62, 4], // D
        [45, 64, 61, 4], // A
        [40, 64, 59, 4], // E
        [42, 66, 61, 4], // F#m
        [50, 66, 62, 4], // D
        [45, 64, 61, 4], // A resolve
      ]
      // ABAB pop hook with &-of-4 anticipation into bar 2 & bar 6:
      const phraseA = seq([
        [69, 1], [69, 0.5], [71, 0.5], [73, 1.5], [71, 0.5], // anticipates E
        [71, 1.5], [69, 0.5], [68, 1], [64, 1],
      ])
      const phraseB = seq([
        [66, 1], [66, 0.5], [69, 0.5], [71, 1.5], [69, 0.5], // anticipates D
        [69, 1.5], [66, 0.5], [64, 1.5], [0, 0.5],
      ])
      const phraseBEnd = seq([
        [66, 1], [69, 0.5], [71, 0.5], [73, 1.5], [71, 0.5],
        [71, 1], [69, 1], [66, 1.5], [69, 0.5],
        [69, 3.5], [0, 0.5],
      ])
      return {
        bpm: 112,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: [...phraseA, ...phraseB, ...phraseA, ...phraseBEnd],
            gain: 0.72,
            pan: 0,
            vibrato: 20,
            tension: 0.58,
            glide: 0.022,
          },
          ...chordAccompaniment(chords, { breath: 0.1, vibrato: 14, bassGain: 0.44, h1Gain: 0.36, h2Gain: 0.34 }),
        ],
      }
    },
  },

  {
    file: '04-target-modal-vamp.mp3',
    title: 'Target: Hypnotic Modal 2-Chord Vamp (Dorian)',
    kind: 'target',
    mode: 'dorian [0,2,3,5,7,9,10]',
    pattern: 'shuttle (i–IV)',
    motif: 'riff',
    bpm: 92,
    chordsSummary: 'Am (2 bars) | D (2 bars) | Am (2 bars) | D (1) | Am (1)',
    radar: 'chordPace=0.15, departure=0.05, voicing=0.05, grounding=0.95, repeat=0.80, bend=0.30',
    notes: 'Slow 2-bar Dorian i–IV shuttle with a hypnotic repeating pentatonic/Dorian riff (highlighting the bright natural 6th F# over D).',
    build: () => {
      // Key of A Dorian (A2=45, D3=50; A3=57, C4=60, D4=62, E4=64, F#4=66, G4=67) — 8 bars = 32 beats
      const chords: [number, number, number, number][] = [
        [45, 60, 64, 8], // Am (2 bars)
        [50, 66, 62, 8], // D (2 bars — bright Dorian IV!)
        [45, 60, 64, 8], // Am (2 bars)
        [50, 66, 62, 4], // D (1 bar)
        [45, 60, 64, 4], // Am (1 bar)
      ]
      const riff1 = seq([
        [57, 1, 'slide-up'], [60, 1], [62, 0.5], [64, 1.5], [62, 0.5], [60, 0.5], [57, 2], [0, 1],
      ])
      const riff2 = seq([
        [62, 1], [66, 1.5], [64, 0.5], [62, 1], [60, 1, 'scoop-3'], [62, 2], [0, 1],
      ])
      const riff3 = seq([
        [57, 1], [60, 1], [62, 0.5], [64, 1.5], [67, 1, 'fall-b7'], [64, 0.5], [62, 0.5], [60, 1], [0, 1],
      ])
      const riffEnd = seq([
        [66, 1.5], [64, 0.5], [62, 1], [60, 1], [57, 3.5], [0, 0.5],
      ])
      return {
        bpm: 92,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: [...riff1, ...riff2, ...riff3, ...riffEnd],
            gain: 0.72,
            pan: 0,
            vibrato: 22,
            breathiness: 0.2,
            glide: 0.032,
          },
          ...chordAccompaniment(chords, { breath: 0.14, vibrato: 14, bassGain: 0.48, h1Gain: 0.34, h2Gain: 0.32 }),
        ],
      }
    },
  },

  {
    file: '05-target-jazz-ii-v-i.mp3',
    title: 'Target: Jazz Breaking the Cycle (ii–V–I + Tritone Sub)',
    kind: 'target',
    mode: 'melodic / dorian',
    pattern: 'jazz (ii7–V7–Imaj7 + bII7)',
    motif: 'free',
    bpm: 116,
    chordsSummary: 'Bm7 | E7 | Amaj7 | F#7 | Bm7 | Bb7 (tritone sub) | Amaj9 | E7alt → Amaj9',
    radar: 'chordPace=0.75, departure=0.85, voicing=0.90, grounding=0.45, repeat=0.15, swing=0.80, push=0.70, tension=0.85',
    notes: 'Brisk half-bar jazz changes with 3rd+7th/9th choir shells, tritone substitution (Bb7→Amaj9), and swung guide-tone melody.',
    build: () => {
      // Key of A (9 bars = 36 beats)
      const chords: [number, number, number, number][] = [
        [47, 62, 57, 4], // Bm7 (B2, D4, A3)
        [40, 62, 56, 4], // E7 (E2, D4, G#3)
        [45, 61, 56, 4], // Amaj7 (A2, C#4, G#3)
        [42, 64, 58, 4], // F#7 (F#2, E4, A#3)
        [47, 62, 57, 4], // Bm7
        [46, 62, 56, 4], // Bb7 tritone sub! (Bb2, D4, Ab3)
        [45, 61, 59, 4], // Amaj9 (A2, C#4, B3)
        [40, 62, 58, 4], // E7#11 / alt (E2, D4, Bb3)
        [45, 61, 59, 4], // Amaj9 home
      ]
      const rawLead = seq([
        [0, 0.5], [66, 0.5], [69, 0.5], [71, 0.5], [69, 1], [66, 0.5], [62, 0.5],
        [68, 1], [64, 0.5], [62, 0.5], [61, 1.5], [0, 0.5],
        [64, 0.5], [68, 0.5], [71, 1], [69, 0.5], [66, 0.5], [64, 1],
        [67, 0.5], [66, 0.5], [64, 0.5], [61, 0.5], [58, 1], [61, 1],
        [62, 0.5], [66, 0.5], [69, 1], [71, 0.5], [69, 0.5], [66, 1],
        [65, 1, 'fall-b7'], [62, 0.5], [60, 0.5], [62, 1], [68, 1],
        [71, 1.5], [69, 0.5], [68, 1], [64, 1],
        [67, 0.5], [65, 0.5], [64, 0.5], [62, 0.5], [61, 1], [68, 1],
        [69, 3.5], [0, 0.5],
      ])
      return {
        bpm: 116,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: swingPairs(rawLead, 0.8),
            gain: 0.72,
            pan: 0,
            vibrato: 20,
            breathiness: 0.16,
            tension: 0.56,
            glide: 0.025,
          },
          ...chordAccompaniment(chords, { breath: 0.12, vibrato: 15, bassGain: 0.44, h1Gain: 0.36, h2Gain: 0.34 }),
        ],
      }
    },
  },

  {
    file: '06-before-current-chorale.mp3',
    title: 'Anchor: Current 16th-c. Chorale Counterpoint',
    kind: 'before',
    mode: 'aeolian [0,2,3,5,7,8,10]',
    pattern: 'free (word-driven counterpoint)',
    motif: 'free',
    bpm: 84,
    chordsSummary: 'Word-driven diatonic chorale counterpoint (all sliders at 0.00)',
    radar: 'chordPace=1.00, departure=0.50, voicing=0.00, grounding=0.00, repeat=0.00, bend=0.00',
    notes: 'Rendered live from the current engine at all-zero sliders: our classical/chorale anchor that we must preserve untouched.',
    build: () =>
      buildFromCurrentEngine({
        modeName: 'aeolian',
        bpm: 84,
        seed: 'plan-anchor-chorale',
        clarity: 0,
        grounding: 0,
        color: 0,
        lift: 0,
        tension: 0,
        bounce: 0,
        leap: 0,
        blue: 0,
        swing: 0,
        push: 0,
      }),
  },

  {
    file: '07-target-phrygian-dominant.mp3',
    title: 'Target: Altered Minor (Phrygian Dominant Desert Shuttle)',
    kind: 'target',
    mode: 'phrygian-dominant [0,1,4,5,7,8,10]',
    pattern: 'shuttle (I–bII)',
    motif: 'aab',
    bpm: 96,
    chordsSummary: 'A (2 bars) | Bb (2 bars) | A (1) | Gm (1) | Bb (1) | A (1)',
    radar: 'chordPace=0.30, departure=0.15, voicing=0.10, grounding=0.80, repeat=0.65, bend=0.35',
    notes: 'First-class 7-note altered minor mode (A Bb C# D E F G): native Bb↔C# augmented second over a dark I–bII shuttle.',
    build: () => {
      // Key of A Phrygian Dominant: A=57/69, Bb=58/70, C#=61, D=62, E=64, F=65, G=67 — 8 bars = 32 beats
      const chords: [number, number, number, number][] = [
        [45, 61, 64, 8], // A major (2 bars)
        [46, 62, 65, 8], // Bb major (2 bars)
        [45, 61, 64, 4], // A
        [43, 62, 58, 4], // Gm
        [46, 62, 65, 4], // Bb
        [45, 61, 64, 4], // A
      ]
      const callA = seq([
        [57, 1], [58, 1], [61, 1.5, 'slide-up'], [62, 0.5], [61, 1], [58, 1], [57, 1.5], [0, 0.5],
      ])
      const callA2 = seq([
        [58, 1], [62, 1], [65, 1.5], [64, 0.5], [62, 1], [61, 1], [58, 1.5], [0, 0.5],
      ])
      const answerB = seq([
        [64, 1], [65, 0.5], [64, 0.5], [62, 1], [61, 1],
        [62, 1], [61, 0.5], [58, 0.5], [62, 1], [58, 1],
        [61, 1.5, 'slide-up'], [58, 1.5], [57, 1],
        [57, 3.5], [0, 0.5],
      ])
      return {
        bpm: 96,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: [...callA, ...callA2, ...answerB],
            gain: 0.74,
            pan: 0,
            vibrato: 24,
            tension: 0.62,
            glide: 0.032,
          },
          ...chordAccompaniment(chords, { breath: 0.14, vibrato: 14, bassGain: 0.48, h1Gain: 0.34, h2Gain: 0.32 }),
        ],
      }
    },
  },

  {
    file: '08-target-whole-tone-chromatic.mp3',
    title: 'Target: Whole-Tone Melody over Chromatic Bass Descent',
    kind: 'target',
    mode: 'whole-tone [0,2,4,6,8,10]',
    pattern: 'chromatic (descent)',
    motif: 'free',
    bpm: 86,
    chordsSummary: 'Aaug (A) → G#aug (G#) → G7#5 (G) → F#aug (F#) → Faug (F) → E7#5 (E) → Eb7 (Eb) → Aaug (A)',
    radar: 'chordPace=0.55, departure=0.80, voicing=0.50, grounding=0.35, repeat=0.20, bend=0.20',
    notes: '6-note symmetrical whole-tone melody floating without diatonic gravity over a smooth chromatic lament bass.',
    build: () => {
      // Key of A whole-tone: A=57/69, B=59/71, C#=61, D#=63, F=65, G=67 — 8 bars = 32 beats
      const chords: [number, number, number, number][] = [
        [45, 61, 65, 4], // Aaug (bass A2)
        [44, 60, 64, 4], // G#aug (bass G#2)
        [43, 59, 63, 4], // Gaug (bass G2)
        [42, 61, 65, 4], // F#7b5 color (bass F#2)
        [41, 61, 65, 4], // Faug (bass F2)
        [40, 63, 59, 4], // Emaj7#5 / E whole-tone (bass E2)
        [39, 63, 61, 4], // Eb7 (bass Eb2)
        [45, 61, 65, 4], // Aaug home (bass A2)
      ]
      const leadNotes = seq([
        [69, 1.5], [67, 1], [65, 1.5],
        [63, 1.5], [65, 1], [67, 1.5],
        [71, 1.5], [69, 1], [67, 1.5],
        [65, 1.5], [63, 1], [61, 1.5],
        [65, 1.5], [63, 1], [61, 1.5],
        [59, 1.5], [61, 1], [63, 1.5],
        [65, 1], [67, 1], [63, 1.5], [61, 0.5],
        [69, 3.5], [0, 0.5],
      ])
      return {
        bpm: 86,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: leadNotes,
            gain: 0.72,
            pan: 0,
            vibrato: 20,
            breathiness: 0.22,
            glide: 0.036,
          },
          ...chordAccompaniment(chords, { breath: 0.14, vibrato: 14, bassGain: 0.46, h1Gain: 0.34, h2Gain: 0.32 }),
        ],
      }
    },
  },

  {
    file: '09-target-song-arc-blues.mp3',
    title: 'Target Song Arc: Coherent Blues (Solo Verse → Lifted Choir Chorus → Turnaround)',
    kind: 'target',
    mode: 'blues [0,3,5,6,7,10]',
    pattern: 'blues-8 Song-wide (no region style overrides)',
    motif: 'aab (Song-wide)',
    bpm: 88,
    chordsSummary: 'Verse (8 bars, solo): A7–A7–D7–D7–A7–E7–D7–A7 → Chorus (8 bars, choir joins + higher register, SAME A7–D7–E7 world!) → Tag: E7–A7',
    radar: 'Song-wide: chordPace=0.25, departure=0.10, voicing=0.45, repeat=0.85, swing=0.75, bend=0.90 | Arrangement arc: verse ceiling=4 solo → chorus ceiling=1 choir',
    notes: 'Demonstrates a cohesive traditional Song: one blues world throughout, while the Arrangement creates the story arc (intimate solo verse → lifted choir chorus → turnaround home).',
    build: () => {
      // 8-bar Verse (32 beats) + 8-bar Chorus (32 beats) + 2-bar Tag (8 beats) = 72 beats (~49s @ 88 bpm)
      // Verse: bass holds A7–D7–E7 softly; choir RESTS so verse feels intimate and solo!
      // Chorus: SAME A7–D7–E7 groove, backing choir enters warmly answering the lead, lead climbs up an octave/fifth!
      const bassChords: [number, number][] = [
        // Verse (32 beats): A7(8) D7(8) A7(4) E7(4) D7(4) A7(4)
        [45, 7.8], [0, 0.2], [50, 7.8], [0, 0.2],
        [45, 3.8], [0, 0.2], [40, 3.8], [0, 0.2], [50, 3.8], [0, 0.2], [45, 3.8], [0, 0.2],
        // Chorus (32 beats): SAME blues cycle!
        [45, 7.8], [0, 0.2], [50, 7.8], [0, 0.2],
        [45, 3.8], [0, 0.2], [40, 3.8], [0, 0.2], [50, 3.8], [0, 0.2], [45, 3.8], [0, 0.2],
        // Tag (8 beats): E7 -> A7 home
        [40, 3.8], [0, 0.2], [45, 3.8], [0, 0.2],
      ]
      // Choir H1 (female) & H2 (male): silent during solo Verse (32 beats), then warm blues 7th shells on Chorus + Tag!
      const h1Chords: [number, number][] = [
        [0, 32],
        [61, 7.8], [0, 0.2], [60, 7.8], [0, 0.2],
        [61, 3.8], [0, 0.2], [62, 3.8], [0, 0.2], [60, 3.8], [0, 0.2], [61, 3.8], [0, 0.2],
        [62, 3.8], [0, 0.2], [61, 3.8], [0, 0.2],
      ]
      const h2Chords: [number, number][] = [
        [0, 32],
        [55, 7.8], [0, 0.2], [54, 7.8], [0, 0.2],
        [55, 3.8], [0, 0.2], [56, 3.8], [0, 0.2], [54, 3.8], [0, 0.2], [55, 3.8], [0, 0.2],
        [56, 3.8], [0, 0.2], [55, 3.8], [0, 0.2],
      ]
      // Verse lead (32 beats): intimate lower register (A3=57 .. E4=64)
      const verseLead = seq([
        // Call A over A7 (8 beats)
        [0, 0.5], [60, 0.5], [60, 0.5], [62, 0.5], [60, 1, 'scoop-3'], [57, 2, 'slide-up'], [0, 3],
        // Call A' over D7 (8 beats) — same motif!
        [0, 0.5], [60, 0.5], [60, 0.5], [62, 0.5], [60, 1, 'scoop-3'], [57, 2], [0, 3],
        // Answer B over A7 -> E7 -> D7 -> A7 (16 beats)
        [0, 0.5], [64, 1], [63, 1, 'cry-b5'], [62, 0.5], [60, 1, 'scoop-3'],
        [64, 1], [63, 1, 'cry-b5'], [62, 1], [60, 1, 'scoop-3'],
        [62, 1], [60, 1, 'scoop-3'], [57, 2, 'slide-up'],
        [0, 4],
      ])
      // Chorus lead (32 beats + 8 beat tag = 40 beats): SAME blues feel & AAB call, lifted up to G4/A4!
      const chorusLead = seq([
        // Lifted Call A over A7 (8 beats)
        [0, 0.5], [64, 0.5], [67, 1, 'fall-b7'], [67, 0.5], [64, 0.5], [63, 1, 'cry-b5'], [62, 0.5], [60, 1.5, 'scoop-3'], [0, 2],
        // Lifted Call A' over D7 (8 beats)
        [0, 0.5], [64, 0.5], [67, 1, 'fall-b7'], [69, 0.5], [67, 0.5], [63, 1, 'cry-b5'], [62, 0.5], [60, 1.5, 'scoop-3'], [0, 2],
        // Lifted Answer B over A7 -> E7 -> D7 -> A7 (16 beats)
        [0, 0.5], [69, 1], [67, 1, 'fall-b7'], [64, 0.5], [63, 1, 'cry-b5'],
        [67, 1, 'fall-b7'], [64, 0.5], [63, 1, 'cry-b5'], [62, 0.5], [60, 1, 'scoop-3'],
        [62, 0.5], [60, 1.5, 'scoop-3'], [57, 2],
        [0, 4],
        // Tag over E7 -> A7 (8 beats)
        [64, 1], [63, 1, 'cry-b5'], [60, 1.5, 'scoop-3'], [57, 0.5],
        [57, 3.5], [0, 0.5],
      ])
      return {
        bpm: 88,
        voices: [
          {
            singer: 'male',
            vowelIpa: 'ɑ',
            notes: swingPairs([...verseLead, ...chorusLead], 0.75),
            gain: 0.78,
            pan: 0,
            vibrato: 25,
            roughness: 0.16,
            breathiness: 0.14,
            tension: 0.64,
            glide: 0.036,
          },
          {
            singer: 'male',
            vowelIpa: 'u',
            notes: seq(bassChords),
            gain: 0.44,
            pan: 0,
            vibrato: 10,
            breathiness: 0.16,
            tension: 0.5,
          },
          {
            singer: 'female',
            vowelIpa: 'o',
            notes: seq(h1Chords),
            gain: 0.34,
            pan: -0.42,
            vibrato: 16,
            breathiness: 0.18,
          },
          {
            singer: 'male',
            vowelIpa: 'o',
            notes: seq(h2Chords),
            gain: 0.32,
            pan: 0.42,
            vibrato: 16,
            breathiness: 0.18,
          },
        ],
      }
    },
  },

  {
    file: '10-target-hybrid-ambient-drop.mp3',
    title: 'Target Explicit Override: Ambient Verse → Syncopated Electro Drop Chorus',
    kind: 'target',
    mode: 'dorian [0,2,3,5,7,9,10]',
    pattern: 'Song: drone (Am) | Chorus explicit override: shuttle (Am–G–F–G) + syncopated groove',
    motif: 'Song: free/sparse | Chorus override: riff',
    bpm: 128,
    chordsSummary: 'Ambient Verse (8 bars): static Am9 drone (chordPace=0.10) → Drop Chorus (8 bars, explicit Arrangement override): punchy 1-bar Am | G | D | Am rhythmic chops (chordPace=0.55, bounce=0.85, push=0.70)',
    radar: 'Song default: chordPace=0.10, bounce=0.05, push=0.00 | Chorus override: pattern=shuttle, chordPace=0.55, bounce=0.85, push=0.70, lift=0.80',
    notes: 'Demonstrates explicit opt-in region overrides for electronic/hybrid music: a serene static ambient drone drops intentionally into a high-energy syncopated pulse without ever leaking into traditional songs.',
    build: () => {
      // 128 bpm: 8-bar ambient verse (32 beats) + 1-bar breath/riser (4 beats) + 8-bar syncopated drop (32 beats) = 68 beats (~32s)
      // Ambient verse: long uninterrupted Am9 drone pads, airy slow lead
      // Drop chorus (explicit override): rhythmic choppy staccato bass & choir chords (pushing &-of-2 & &-of-4!) + punchy lifted hook!
      const ambientBass: [number, number][] = [
        [45, 16], [45, 16], // 8 bars static A2 drone
        [45, 3.5], [0, 0.5], // 1 bar breath before drop
      ]
      // Choppy breakbeat/electro bass rhythm per bar (4 beats = 1.5 + 0.5 + 1.0 + 0.5 + 0.5 rest/push)
      const chopBar = (midi: number): [number, number][] => [
        [midi, 0.75], [0, 0.25], [midi, 0.5], [midi, 0.75], [0, 0.25], [midi, 0.5], [midi, 0.75], [0, 0.25],
      ]
      const dropBass: [number, number][] = [
        ...chopBar(45), // Am
        ...chopBar(43), // G
        ...chopBar(50), // D (Dorian IV)
        ...chopBar(45), // Am
        ...chopBar(45), // Am
        ...chopBar(43), // G
        ...chopBar(50), // D
        [45, 3.5], [0, 0.5], // resolve
      ]
      const h1Notes: [number, number][] = [
        // Ambient verse: ethereal high E4 & B4 (Am9) held smoothly
        [64, 16], [64, 16], [67, 3.5], [0, 0.5],
        // Drop chorus: rhythmic pushed choir stabs
        ...chopBar(60), ...chopBar(59), ...chopBar(66), ...chopBar(60),
        ...chopBar(64), ...chopBar(62), ...chopBar(66), [64, 3.5], [0, 0.5],
      ]
      const h2Notes: [number, number][] = [
        // Ambient verse: soft C4 held
        [60, 16], [59, 16], [60, 3.5], [0, 0.5],
        // Drop chorus: syncopated inner shell
        ...chopBar(57), ...chopBar(55), ...chopBar(62), ...chopBar(57),
        ...chopBar(60), ...chopBar(59), ...chopBar(62), [57, 3.5], [0, 0.5],
      ]
      // Ambient lead (36 beats): sparse, floating long vowels over static drone
      const ambientLead = seq([
        [0, 2], [64, 4, 'slide-up'], [62, 2], [60, 4], [0, 4],
        [67, 4], [64, 4], [62, 4], [0, 4],
        [64, 3.5], [0, 0.5],
      ])
      // Drop lead (32 beats): high-energy syncopated Dorian riff with &-of-2 & &-of-4 pushes!
      const dropRiff = seq([
        [69, 0.75], [69, 0.75], [72, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [69, 0.5], // bar 1 (Am) pushes into bar 2
        [67, 0.75], [67, 0.75], [71, 0.5], [69, 0.5], [67, 0.5], [64, 0.5], [66, 0.5], // bar 2 (G) pushes into D!
        [66, 0.75], [69, 0.75], [71, 0.5], [69, 0.5], [66, 0.5], [64, 0.5], [62, 0.5], // bar 3 (Dorian D!)
        [64, 1], [67, 0.75], [69, 0.75], [67, 0.5], [64, 0.5], [0, 0.5], // bar 4 (Am)
      ])
      const dropRiffEnd = seq([
        [69, 0.75], [69, 0.75], [72, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [69, 0.5],
        [67, 0.75], [67, 0.75], [71, 0.5], [69, 0.5], [67, 0.5], [64, 0.5], [66, 0.5],
        [66, 0.75], [69, 0.75], [71, 0.5], [72, 0.5], [71, 0.5], [69, 0.5], [67, 0.5],
        [69, 3.5], [0, 0.5],
      ])
      return {
        bpm: 128,
        voices: [
          {
            singer: 'female',
            vowelIpa: 'ɑ',
            notes: [...ambientLead, ...dropRiff, ...dropRiffEnd],
            gain: 0.74,
            pan: 0,
            vibrato: 18,
            breathiness: 0.16,
            tension: 0.58,
            glide: 0.02,
          },
          {
            singer: 'male',
            vowelIpa: 'u',
            notes: seq([...ambientBass, ...dropBass]),
            gain: 0.48,
            pan: 0,
            vibrato: 8,
            breathiness: 0.14,
            tension: 0.54,
            glide: 0.016,
          },
          {
            singer: 'female',
            vowelIpa: 'o',
            notes: seq(h1Notes),
            gain: 0.34,
            pan: -0.45,
            vibrato: 12,
            breathiness: 0.2,
            glide: 0.018,
          },
          {
            singer: 'male',
            vowelIpa: 'o',
            notes: seq(h2Notes),
            gain: 0.32,
            pan: 0.45,
            vibrato: 12,
            breathiness: 0.2,
            glide: 0.018,
          },
        ],
      }
    },
  },
]

function mixToStereoInt16(rendered: { pcm: Float32Array; gain: number; pan: number }[]): Buffer {
  const maxLen = rendered.reduce((m, r) => Math.max(m, r.pcm.length), 0)
  const left = new Float32Array(maxLen)
  const right = new Float32Array(maxLen)

  for (const { pcm, gain, pan } of rendered) {
    // Equal-power stereo pan
    const angle = ((pan + 1) * Math.PI) / 4
    const gL = gain * Math.cos(angle)
    const gR = gain * Math.sin(angle)
    for (let i = 0; i < pcm.length; i++) {
      const s = pcm[i]!
      left[i]! += s * gL
      right[i]! += s * gR
    }
  }

  // Gentle 80ms fade-in & 200ms fade-out
  const fadeIn = Math.min(maxLen, Math.round(0.08 * SAMPLE_RATE))
  const fadeOut = Math.min(maxLen, Math.round(0.2 * SAMPLE_RATE))
  for (let i = 0; i < fadeIn; i++) {
    const f = i / fadeIn
    left[i]! *= f
    right[i]! *= f
  }
  for (let i = 0; i < fadeOut; i++) {
    const idx = maxLen - 1 - i
    const f = i / fadeOut
    left[idx]! *= f
    right[idx]! *= f
  }

  // Peak normalize with soft tanh limiter to -1 dBFS (~0.89)
  let peak = 0
  for (let i = 0; i < maxLen; i++) {
    const a = Math.max(Math.abs(left[i]!), Math.abs(right[i]!))
    if (a > peak) peak = a
  }
  const norm = peak > 1e-6 ? 0.9 / peak : 1
  const out = Buffer.allocUnsafe(maxLen * 4) // 2 channels * int16
  for (let i = 0; i < maxLen; i++) {
    const l = Math.tanh(left[i]! * norm * 1.05) * 0.92
    const r = Math.tanh(right[i]! * norm * 1.05) * 0.92
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(l * 32767))), i * 4)
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(r * 32767))), i * 4 + 2)
  }
  return out
}

function encodeMp3(pcmStereo: Buffer, outPath: string) {
  const res = spawnSync(
    'ffmpeg',
    [
      '-loglevel', 'error',
      '-y',
      '-f', 's16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', '2',
      '-i', 'pipe:0',
      '-codec:a', 'libmp3lame',
      '-b:a', '128k',
      outPath,
    ],
    { input: pcmStereo },
  )
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed for ${outPath}: ${res.stderr?.toString()}`)
  }
}

async function main() {
  mkdirSync(SAMPLES_DIR, { recursive: true })
  const { openThroat } = await import(THROAT_JS)
  const throat = await openThroat(readFileSync(THROAT_WASM), '')

  const skipExisting = process.argv.includes('--skip-existing')
  const rows: string[] = []
  for (const sample of SAMPLES) {
    const outPath = join(SAMPLES_DIR, sample.file)
    if (skipExisting && existsSync(outPath)) {
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', outPath])
      const seconds = Number(probe.stdout?.toString().trim() || 0).toFixed(1)
      console.log(`↺ ${sample.file} (${seconds}s, kept existing)`)
      rows.push(
        `| [\`${sample.file}\`](./${sample.file}) | **${sample.title}** | \`${sample.mode}\` | \`${sample.pattern}\` / \`${sample.motif}\` | ${sample.bpm} bpm (${seconds}s) | ${sample.notes} |`,
      )
      continue
    }
    const t0 = performance.now()
    const { bpm, voices } = sample.build()
    const rendered = voices.map((v) => {
      const score = buildChimeraScore(bpm, v)
      const pcm: Float32Array = throat.sing(score, v.singer)
      return { pcm, gain: v.gain, pan: v.pan }
    })
    const stereo = mixToStereoInt16(rendered)
    encodeMp3(stereo, outPath)
    const seconds = (stereo.length / 4 / SAMPLE_RATE).toFixed(1)
    const elapsed = ((performance.now() - t0) / 1000).toFixed(1)
    console.log(`✓ ${sample.file} (${seconds}s, ${bpm} bpm) in ${elapsed}s`)
    rows.push(
      `| [\`${sample.file}\`](./${sample.file}) | **${sample.title}** | \`${sample.mode}\` | \`${sample.pattern}\` / \`${sample.motif}\` | ${sample.bpm} bpm (${seconds}s) | ${sample.notes} |`,
    )
  }

  const readme = [
    '# Reference Samples — Simple Forms, Real Modes, and the Axis Radar',
    '',
    'Deterministic Chimera vocal-harmony MP3 clips committed alongside [`plans/2026-12-07-simple-forms-and-axis-radar.md`](../2026-12-07-simple-forms-and-axis-radar.md) so the musical targets can be judged **by ear** before and during implementation.',
    '',
    'Regenerate all clips locally:',
    '',
    '```sh',
    'bun packages/melody/scripts/render-plan-samples.ts',
    '```',
    '',
    '## Clips',
    '',
    '| File | Archetype | Mode | Pattern / Motif | Tempo | What to Listen For |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
    '## Chord Charts & Radar Coordinates',
    '',
    ...SAMPLES.flatMap((s) => [
      `### ${s.title} (\`${s.file}\`)`,
      `- **Chords:** ${s.chordsSummary}`,
      `- **Radar:** \`${s.radar}\``,
      '',
    ]),
  ].join('\n')

  writeFileSync(join(SAMPLES_DIR, 'README.md'), readme)
  console.log(`\nWrote ${SAMPLES.length} MP3s + README.md into plans/samples/`)
}

await main()
