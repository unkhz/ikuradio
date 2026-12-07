#!/usr/bin/env bun
/**
 * Renders deterministic MP3 reference & live-engine verification samples into `plans/samples/`
 * using Chimera WASM + ffmpeg.
 *
 * Includes:
 *   - 00-before-current-blues.mp3: legacy pre-refactor roaming engine pushed toward blues (A/B baseline).
 *   - 06-before-current-chorale.mp3: 16th-c. counterpoint anchor (confirming zero regression).
 *   - 01..05, 07..08: single-section archetypes generated 100% through the LIVE refactored engine
 *     (19 modes, cyclic patterns, bar-grid chordPace, decoupled departure/voicing, line motifs,
 *     recitation repeat, and expressive blue-note microbends).
 *   - 09-target-song-arc-blues.mp3: multi-section traditional Song arc (solo Verse -> lifted choir Chorus -> tag)
 *     generated live under ONE coherent Song-wide blues identity.
 *   - 10-target-hybrid-ambient-drop.mp3: multi-section hybrid electronic Song generated live with an
 *     explicit chorus override (ambient Dorian drone verse -> syncopated shuttle drop chorus).
 *
 * Usage:
 *   bun packages/melody/scripts/render-plan-samples.ts
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  bendsForInflection,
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
  preserveTurnaroundSpace,
  roaming,
  shapePhrases,
  spacing,
  swingScore,
  timedLine,
  traditional,
  vocalRange,
  writeOverGuide,
  writeOverGuideChromatic,
  writeSectionWithMotif,
  wrongness,
  type GuideChord,
  type ModeName,
  type MotifId,
  type NoteInflection,
  type PatternId,
  type PitchBend,
  type Score,
  type SectionRole,
  type Singer,
  type TimedSyllable,
} from '../index.js'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const SAMPLES_DIR = join(ROOT, 'plans', 'samples')
const THROAT_WASM = join(ROOT, 'packages', 'ui', 'public', 'throat', 'chimera.wasm')
const THROAT_JS = join(ROOT, 'packages', 'ui', 'public', 'throat.js')

const SAMPLE_RATE = 44100

type SampleNote = {
  midi: number
  beats: number
  inflection?: NoteInflection | null
}

type VoiceSpec = {
  singer: Singer
  vowelIpa: string
  notes: SampleNote[]
  gain: number
  pan: number
  bend?: number
  vibrato?: number
  breathiness?: number
  roughness?: number
  tension?: number
  glide?: number
}

type BuiltSample = {
  bpm: number
  voices: VoiceSpec[]
  summary: string
}

type SampleDef = {
  file: string
  title: string
  kind: 'before' | 'live'
  mode: string
  pattern: string
  motif: string
  bpm: number
  radar: string
  notes: string
  build: () => BuiltSample
}

const SAMPLE_WORDS = [
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }],
  [{ stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }],
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0], comma: true }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }],
  [{ stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1, 0] }],
]

const CHROMATIC_UPPER = ['I', 'bII', 'II', 'bIII', 'III', 'IV', 'bV', 'V', 'bVI', 'VI', 'bVII', 'VII'] as const
const CHROMATIC_LOWER = ['i', 'bii', 'ii', 'biii', 'iii', 'iv', 'bv', 'v', 'bvi', 'vi', 'bvii', 'vii'] as const
const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const

function labelChord(c: GuideChord): string {
  const ext = c.extension ? (c.extension === 'm7b5' ? 'ø7' : c.extension === 'min7' ? '7' : c.extension === 'min9' ? '9' : c.extension) : ''
  if (c.semitone !== undefined) {
    const s = ((c.semitone % 12) + 12) % 12
    const q = c.quality ?? 'minor'
    if (c.extension === 'm7b5') return `${CHROMATIC_LOWER[s]!}ø7`
    if (q === 'major') return `${CHROMATIC_UPPER[s]!}${ext}`
    if (q === 'minor') return `${CHROMATIC_LOWER[s]!}${ext}`
    if (q === 'diminished') return `${CHROMATIC_LOWER[s]!}°${ext}`
    return `${CHROMATIC_UPPER[s]!}+${ext}`
  }
  const r = ((c.root % 7) + 7) % 7
  return `${ROMAN_UPPER[r]!}${ext}`
}

/** Builds explicit Chimera IPA syllables with native `Syllable.pitch` bends from `inflection` + `bend`. */
function buildChimeraScore(bpm: number, voice: VoiceSpec) {
  const beatSec = 60 / bpm
  const bendAmt = voice.bend ?? 0
  const outNotes: [number, number][] = []
  const outSyllables: Array<{
    text: string
    onset: never[]
    nucleus: { ipa: string; stress: number }
    coda: never[]
    melisma: boolean
    wordEnd: boolean
    phraseEnd: boolean
    pitch?: PitchBend[]
  }> = []

  for (let i = 0; i < voice.notes.length; i++) {
    const n = voice.notes[i]!
    const nextIsRest = i === voice.notes.length - 1 || voice.notes[i + 1]!.midi <= 0
    if (n.midi <= 0) {
      outNotes.push([0, Number(n.beats.toFixed(4))])
      continue
    }
    const inf = bendsForInflection(n.inflection, bendAmt, n.beats * beatSec)
    outNotes.push([Number((n.midi + inf.midiDelta).toFixed(3)), Number(n.beats.toFixed(4))])
    outSyllables.push({
      text: 'a',
      onset: [],
      nucleus: { ipa: voice.vowelIpa, stress: 1 },
      coda: [],
      melisma: false,
      wordEnd: true,
      phraseEnd: nextIsRest,
      ...(inf.pitch.length ? { pitch: inf.pitch } : {}),
    })
  }

  return {
    bpm,
    lyrics: '',
    notes: outNotes,
    syllables: outSyllables,
    t0: 0.12,
    vibrato: voice.vibrato ?? 20,
    breathiness: voice.breathiness ?? 0.14,
    roughness: voice.roughness ?? 0.05,
    tension: voice.tension ?? 0.55,
    glide: voice.glide ?? 0.025,
    drift: 2.0,
  }
}

/** Renders a legacy pre-refactor section (for 00 baseline & 06 chorale anchor). */
function buildLegacySection({
  modeName,
  bpm,
  seed,
  clarity = 0,
  grounding = 0,
  color = 0,
  lift = 0,
  tension = 0,
  bounce = 0,
  leap = 0,
  blue = 0,
  swing = 0,
  push = 0,
}: {
  modeName: ModeName
  bpm: number
  seed: string
  clarity?: number
  grounding?: number
  color?: number
  lift?: number
  tension?: number
  bounce?: number
  leap?: number
  blue?: number
  swing?: number
  push?: number
}): BuiltSample {
  const mode = modes[modeName]
  const leadKey = keyFor('female', modeName)
  const frame = keyFor('female', modeName)
  const basePhrases = shapePhrases(firstTune.verse, bounce, push)
  const k = spacing(bpm, 6)

  const lines: { offset: number; notes: [number, number][]; rest: number; timed: TimedSyllable[] }[] = []
  let at = 0
  for (let i = 0; i < 4; i++) {
    const phrase = basePhrases[i % basePhrases.length]!
    const words = SAMPLE_WORDS[i % SAMPLE_WORDS.length]!
    const fitted = fitToCount(phrase, words, k, push)?.phrase ?? phrase
    const notes = fitted.notes.map(([d, b]): [number, number] => [d, b])
    const timed = timedLine(words, notes, at)
    const beats = notes.reduce((s, [, b]) => s + b, 0) + fitted.rest
    lines.push({ offset: at, notes, rest: fitted.rest, timed })
    at += beats
  }

  const guide = composeGuide({
    syllables: lines.flatMap((l) => l.timed),
    beats: at,
    bpm,
    mode,
    ending: 'full',
    random: wrongness(`sample:legacy:guide:${seed}`),
    progression: { ...roaming, clarity, grounding, color },
  })

  const [lowMidi, highMidi] = [Math.max(vocalRange.female[0], 50), Math.min(vocalRange.female[1], 72)]
  const chromatic = color > 0 || blue > 0
  const leadNotes: SampleNote[] = []
  const h1Notes: SampleNote[] = []
  const h2Notes: SampleNote[] = []
  let fromDeg: number | undefined
  let fromMidi: number | undefined

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    let midi: number[]
    if (chromatic) {
      midi = writeOverGuideChromatic({
        syllables: line.timed,
        guide,
        mode,
        tonic: leadKey.tonic,
        lowMidi,
        highMidi,
        random: wrongness(`sample:legacy:mel:${seed}:${i}`),
        fromMidi,
        closes: i === lines.length - 1,
        leap,
        blue,
        push,
      })
      fromMidi = midi.at(-1)
    } else {
      const degs = writeOverGuide({
        syllables: line.timed,
        guide,
        low: -3,
        high: 9,
        random: wrongness(`sample:legacy:mel:${seed}:${i}`),
        semitones: (a, b) => Math.abs(degreeToMidi(a, leadKey) - degreeToMidi(b, leadKey)),
        from: fromDeg,
        closes: i === lines.length - 1,
        leap,
      })
      fromDeg = degs.at(-1)
      midi = degs.map((d) => degreeToMidi(d, leadKey))
    }

    const lineScoreNotes: [number, number][] = line.notes.map(([, b], idx) => [midi[idx] ?? leadKey.tonic, b])
    if (line.rest > 0) lineScoreNotes.push([0, line.rest])
    let lineScore: Score = { bpm, lyrics: '', notes: lineScoreNotes }
    if (swing > 0) lineScore = swingScore(lineScore, swing, ((bpm / 60) / 6) * 1.15)
    const chords = chordsHeard(guide, mode, { offset: line.offset, bpm, lineBpm: bpm })
    const choir = harmonizeChoir({
      lead: lineScore,
      leadKey,
      frame,
      keyOf: (body) => keyFor(body, modeName),
      voices: [
        { body: 'female', harmony: -2 },
        { body: 'male', harmony: -4 },
      ],
      harmony: { ...traditional, lift, tension },
      random: wrongness(`sample:legacy:choir:${seed}:${i}`),
      chords,
    })
    for (const [m, b] of lineScore.notes) leadNotes.push({ midi: m, beats: b })
    for (const [m, b] of choir[0]!.notes) h1Notes.push({ midi: m, beats: b })
    for (const [m, b] of choir[1]!.notes) h2Notes.push({ midi: m, beats: b })
  }

  const bassNotes: SampleNote[] = guide.chords.map((c) => ({ midi: chordBassMidi(c, mode, 45), beats: c.beats }))
  return {
    bpm,
    summary: `${guide.chords.length} chords: ${guide.chords.map(labelChord).join(' – ')}`,
    voices: [
      { singer: 'female', vowelIpa: 'ɑ', notes: leadNotes, gain: 0.72, pan: 0, vibrato: 20 },
      { singer: 'female', vowelIpa: 'o', notes: h1Notes, gain: 0.36, pan: -0.4, vibrato: 16 },
      { singer: 'male', vowelIpa: 'o', notes: h2Notes, gain: 0.34, pan: 0.4, vibrato: 16 },
      { singer: 'male', vowelIpa: 'u', notes: bassNotes, gain: 0.44, pan: 0, vibrato: 10 },
    ],
  }
}

type LiveSectionConfig = {
  modeName: ModeName
  pattern: PatternId
  motif: MotifId
  bpm: number
  seed: string
  ending?: 'full' | 'half'
  role?: SectionRole
  chordPace: number
  departure: number
  voicing: number
  grounding: number
  repeat: number
  leap?: number
  bounce?: number
  swing?: number
  push?: number
  lift?: number
  tension?: number
  bend?: number
  ceiling?: number
  leadSinger?: Singer
  solo?: boolean
  turnaroundRest?: number
}

/** Renders one section 100% through the LIVE refactored melody + pattern + motif + microbend engine! */
function buildLiveSection(cfg: LiveSectionConfig): BuiltSample {
  const {
    modeName,
    pattern,
    motif,
    bpm,
    seed,
    ending = 'full',
    role = 'main',
    chordPace,
    departure,
    voicing,
    grounding,
    repeat,
    leap = 0.3,
    bounce = 0.25,
    swing = 0,
    push = 0,
    lift = 0.3,
    tension = 0.15,
    bend = 0,
    ceiling = 2,
    leadSinger = 'female',
    solo = false,
    turnaroundRest = 0,
  } = cfg
  const mode = modes[modeName]
  const leadKey = keyFor(leadSinger, modeName)
  const frame = keyFor('female', modeName)
  const rawPhrases = shapePhrases(firstTune.verse, bounce, push)
  const basePhrases = turnaroundRest > 0 ? rawPhrases.map((p) => preserveTurnaroundSpace(p, turnaroundRest)) : rawPhrases
  const k = spacing(bpm, 6)

  const lines: { offset: number; notes: [number, number][]; rest: number; timed: TimedSyllable[] }[] = []
  let at = 0
  for (let i = 0; i < 4; i++) {
    const phrase = basePhrases[i % basePhrases.length]!
    const words = SAMPLE_WORDS[i % SAMPLE_WORDS.length]!
    const fitted = fitToCount(phrase, words, k, push)?.phrase ?? phrase
    const notes = fitted.notes.map(([d, b]): [number, number] => [d, b])
    const timed = timedLine(words, notes, at)
    const beats = notes.reduce((s, [, b]) => s + b, 0) + fitted.rest
    lines.push({ offset: at, notes, rest: fitted.rest, timed })
    at += beats
  }

  const guide = composeGuide({
    syllables: lines.flatMap((l) => l.timed),
    beats: at,
    bpm,
    mode,
    ending,
    role,
    random: wrongness(`live:guide:${seed}`),
    progression: {
      ...roaming,
      pattern,
      chordPace,
      departure,
      voicing,
      grounding,
    },
  })

  const [vLo, vHi] = vocalRange[leadSinger]
  const lowMidi = Math.max(vLo, leadKey.tonic - 5)
  const highMidi = Math.min(vHi, leadKey.tonic + 14)

  const written = writeSectionWithMotif({
    lines: lines.map((l) => l.timed),
    guide,
    mode,
    tonic: leadKey.tonic,
    lowMidi,
    highMidi,
    random: wrongness(`live:mel:${seed}`),
    closes: ending === 'full',
    motif,
    repeat,
    departure,
    ceiling,
    leap,
    blue: bend,
    bend,
    push,
    sprinkle: 0.45,
  })

  const leadNotes: SampleNote[] = []
  const h1Notes: SampleNote[] = []
  const h2Notes: SampleNote[] = []
  let infOffset = 0
  let bendCount = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const lineMidi = written.lines[i]!
    const lineInfs = written.inflections.slice(infOffset, infOffset + lineMidi.length)
    infOffset += lineMidi.length
    bendCount += lineInfs.filter(Boolean).length

    const lineScoreNotes: [number, number][] = line.notes.map(([, b], idx) => [lineMidi[idx] ?? leadKey.tonic, b])
    if (line.rest > 0) lineScoreNotes.push([0, line.rest])
    let lineScore: Score = { bpm, lyrics: '', notes: lineScoreNotes }
    if (swing > 0) lineScore = swingScore(lineScore, swing, ((bpm / 60) / 6) * 1.15)
    let sIdx = 0
    for (const [m, b] of lineScore.notes) {
      leadNotes.push({ midi: m, beats: b, inflection: m > 0 ? (lineInfs[sIdx++] ?? null) : null })
    }

    if (solo) {
      const totalLineBeats = lineScore.notes.reduce((s, [, b]) => s + b, 0)
      h1Notes.push({ midi: 0, beats: totalLineBeats })
      h2Notes.push({ midi: 0, beats: totalLineBeats })
    } else {
      const chords = chordsHeard(guide, mode, { offset: line.offset, bpm, lineBpm: bpm })
      const choir = harmonizeChoir({
        lead: lineScore,
        leadKey,
        frame,
        keyOf: (body) => keyFor(body, modeName),
        voices: [
          { body: 'female', harmony: lift >= 0.72 ? 2 : -2 },
          { body: 'male', harmony: -4 },
        ],
        harmony: { ...traditional, lift, tension },
        random: wrongness(`live:choir:${seed}:${i}`),
        chords,
      })
      for (const [m, b] of choir[0]!.notes) h1Notes.push({ midi: m, beats: b })
      for (const [m, b] of choir[1]!.notes) h2Notes.push({ midi: m, beats: b })
    }
  }

  const bassNotes: SampleNote[] = guide.chords.map((c) => ({ midi: chordBassMidi(c, mode, 45), beats: c.beats }))
  const guideUpperNotes: SampleNote[] = guide.chords.map((c) => ({ midi: chordUpperMidi(c, mode, 57), beats: c.beats }))

  return {
    bpm,
    summary: `${guide.chords.length} chords (${guide.chords.map(labelChord).join(' – ')}), ${bendCount} blue bends`,
    voices: [
      {
        singer: leadSinger,
        vowelIpa: 'ɑ',
        notes: leadNotes,
        gain: 0.76,
        pan: 0,
        bend,
        vibrato: bend > 0.5 ? 24 : 18,
        roughness: bend > 0.5 ? 0.1 : 0.04,
        glide: 0.022 + 0.02 * bend,
      },
      { singer: 'female', vowelIpa: 'o', notes: h1Notes, gain: 0.35, pan: -0.42, vibrato: 16, breathiness: 0.18 },
      { singer: 'male', vowelIpa: 'o', notes: h2Notes, gain: 0.33, pan: 0.42, vibrato: 16, breathiness: 0.18 },
      { singer: 'male', vowelIpa: 'u', notes: bassNotes, gain: 0.46, pan: 0, vibrato: 10, breathiness: 0.15 },
      { singer: 'female', vowelIpa: 'u', notes: guideUpperNotes, gain: solo ? 0.24 : 0.14, pan: -0.18, vibrato: 8, breathiness: 0.2 },
    ],
  }
}

/** Concatenates multiple live-engine sections (e.g. Verse -> Chorus) into one multi-section mini-song! */
function concatSections(sections: BuiltSample[]): BuiltSample {
  const bpm = sections[0]!.bpm
  const voiceCount = sections[0]!.voices.length
  const voices: VoiceSpec[] = Array.from({ length: voiceCount }, (_, v) => {
    const first = sections[0]!.voices[v]!
    return {
      ...first,
      notes: sections.flatMap((sec) => sec.voices[v]!.notes),
      bend: Math.max(...sections.map((sec) => sec.voices[v]!.bend ?? 0)),
    }
  })
  return {
    bpm,
    voices,
    summary: sections.map((s, i) => `S${i + 1}: ${s.summary}`).join(' | '),
  }
}

const SAMPLES: SampleDef[] = [
  {
    file: '00-before-current-blues.mp3',
    title: 'BEFORE — Current engine pushed toward blues',
    kind: 'before',
    mode: 'mixolydian',
    pattern: 'free (legacy roaming)',
    motif: 'free',
    bpm: 84,
    radar: 'legacy roaming · color=0.85 · blue=0.85 · swing=0.75 · push=0.55',
    notes: 'Pre-refactor A/B baseline: word-driven chord sprawl, jazzy detours, no AAB motif, 12-TET quantized blue notes.',
    build: () =>
      buildLegacySection({
        modeName: 'mixolydian',
        bpm: 84,
        seed: 'before-blues-1',
        clarity: 0.72,
        grounding: 0.75,
        color: 0.85,
        lift: 0.2,
        tension: 0.55,
        bounce: 0.2,
        leap: 0.35,
        blue: 0.85,
        swing: 0.75,
        push: 0.55,
      }),
  },
  {
    file: '01-target-kind-hearted-blues.mp3',
    title: 'LIVE — Kind Hearted Woman 12-bar blues',
    kind: 'live',
    mode: 'blues',
    pattern: 'blues-12',
    motif: 'aab',
    bpm: 78,
    radar: 'chordPace=0.50 · departure=0.05 · voicing=0.45 · grounding=0.90 · repeat=0.85 · swing=0.75 · push=0.40 · bend=0.90',
    notes: 'Live refactored engine: 6-note blues scale, bar-locked I7–IV7–V7 cycle, AAB call-and-response, real neutral-third scoops & b5 cries.',
    build: () =>
      buildLiveSection({
        modeName: 'blues',
        pattern: 'blues-12',
        motif: 'aab',
        bpm: 78,
        seed: 'live-blues-1',
        chordPace: 0.5,
        departure: 0.05,
        voicing: 0.45,
        grounding: 0.9,
        repeat: 0.85,
        leap: 0.25,
        bounce: 0.2,
        swing: 0.75,
        push: 0.4,
        lift: 0.25,
        tension: 0.35,
        bend: 0.9,
        leadSinger: 'male',
        turnaroundRest: 2,
      }),
  },
  {
    file: '02-target-childrens-shuttle.mp3',
    title: 'LIVE — Children’s shuttle (Hämä-hämä-häkki)',
    kind: 'live',
    mode: 'major-pentatonic',
    pattern: 'shuttle',
    motif: 'aabb',
    bpm: 104,
    radar: 'chordPace=0.35 · departure=0.00 · voicing=0.00 · grounding=0.95 · repeat=0.90 · leap=0.45 · bounce=0.50 · bend=0.00',
    notes: 'Live refactored engine: strict 5-note major-pentatonic vocals over bare I–V triads, AABB catchy couplets, zero clutter.',
    build: () =>
      buildLiveSection({
        modeName: 'major-pentatonic',
        pattern: 'shuttle',
        motif: 'aabb',
        bpm: 104,
        seed: 'live-childrens-1',
        chordPace: 0.35,
        departure: 0,
        voicing: 0,
        grounding: 0.95,
        repeat: 0.9,
        leap: 0.45,
        bounce: 0.5,
        lift: 0.8,
        tension: 0,
        bend: 0,
        leadSinger: 'child',
      }),
  },
  {
    file: '03-target-modern-pop-4.mp3',
    title: 'LIVE — Modern 4-chord pop chorus',
    kind: 'live',
    mode: 'ionian',
    pattern: 'pop-4',
    motif: 'abab',
    bpm: 112,
    radar: 'chordPace=0.50 · departure=0.10 · voicing=0.15 · grounding=0.85 · repeat=0.75 · leap=0.60 · push=0.45 · bend=0.15',
    notes: 'Live refactored engine: locked 1-bar I–V–vi–IV loop, ABAB repeating vocal hook, pushed syncopation, lifted choir.',
    build: () =>
      buildLiveSection({
        modeName: 'ionian',
        pattern: 'pop-4',
        motif: 'abab',
        bpm: 112,
        seed: 'live-pop-1',
        chordPace: 0.5,
        departure: 0.1,
        voicing: 0.15,
        grounding: 0.85,
        repeat: 0.75,
        leap: 0.6,
        bounce: 0.5,
        push: 0.45,
        lift: 0.6,
        tension: 0.1,
        bend: 0.15,
      }),
  },
  {
    file: '04-target-modal-vamp.mp3',
    title: 'LIVE — Hypnotic Dorian folk vamp',
    kind: 'live',
    mode: 'dorian',
    pattern: 'shuttle',
    motif: 'riff',
    bpm: 88,
    radar: 'chordPace=0.25 · departure=0.05 · voicing=0.05 · grounding=0.95 · repeat=0.80 · swing=0.15 · push=0.20 · bend=0.30',
    notes: 'Live refactored engine: held 2-bar i–IV Dorian shuttle with repeating vocal riff cell and bright Dorian sixth.',
    build: () =>
      buildLiveSection({
        modeName: 'dorian',
        pattern: 'shuttle',
        motif: 'riff',
        bpm: 88,
        seed: 'live-dorian-1',
        ending: 'half',
        chordPace: 0.25,
        departure: 0.05,
        voicing: 0.05,
        grounding: 0.95,
        repeat: 0.8,
        leap: 0.25,
        bounce: 0.25,
        swing: 0.15,
        push: 0.2,
        lift: 0.3,
        tension: 0.15,
        bend: 0.3,
      }),
  },
  {
    file: '05-target-jazz-ii-v-i.mp3',
    title: 'LIVE — Jazz breaking a cycle',
    kind: 'live',
    mode: 'melodic',
    pattern: 'jazz',
    motif: 'free',
    bpm: 102,
    radar: 'chordPace=0.75 · departure=0.85 · voicing=0.90 · grounding=0.45 · repeat=0.15 · swing=0.80 · push=0.70 · bend=0.45',
    notes: 'Live refactored engine: melodic minor half-bar ii–V–I changes, 7th/9th shells, tritone sub, swung pushed jazz phrasing.',
    build: () =>
      buildLiveSection({
        modeName: 'melodic',
        pattern: 'jazz',
        motif: 'free',
        bpm: 102,
        seed: 'live-jazz-1',
        chordPace: 0.75,
        departure: 0.85,
        voicing: 0.9,
        grounding: 0.45,
        repeat: 0.15,
        leap: 0.45,
        bounce: 0.34,
        swing: 0.8,
        push: 0.7,
        lift: 0.55,
        tension: 0.85,
        bend: 0.45,
      }),
  },
  {
    file: '06-before-current-chorale.mp3',
    title: 'ANCHOR — 16th-century chorale counterpoint',
    kind: 'before',
    mode: 'aeolian',
    pattern: 'free',
    motif: 'free',
    bpm: 76,
    radar: 'chordPace=0.95 · all axes 0.00 (legacy counterpoint preserved)',
    notes: 'Preservation anchor: confirms 16th-century voice-leading and counterpoint stay completely intact.',
    build: () =>
      buildLegacySection({
        modeName: 'aeolian',
        bpm: 76,
        seed: 'anchor-chorale-1',
      }),
  },
  {
    file: '07-target-phrygian-dominant.mp3',
    title: 'LIVE — Phrygian-dominant desert shuttle',
    kind: 'live',
    mode: 'phrygian-dominant',
    pattern: 'shuttle',
    motif: 'aab',
    bpm: 84,
    radar: 'chordPace=0.30 · departure=0.10 · voicing=0.10 · grounding=0.80 · repeat=0.65 · bend=0.35',
    notes: 'Live refactored engine: native Hijaz augmented-second flavor over slow I–bII shuttle with AAB phrasing.',
    build: () =>
      buildLiveSection({
        modeName: 'phrygian-dominant',
        pattern: 'shuttle',
        motif: 'aab',
        bpm: 84,
        seed: 'live-hijaz-1',
        ending: 'half',
        chordPace: 0.3,
        departure: 0.1,
        voicing: 0.1,
        grounding: 0.8,
        repeat: 0.65,
        leap: 0.35,
        bounce: 0.25,
        swing: 0.1,
        push: 0.2,
        lift: 0.4,
        tension: 0.25,
        bend: 0.35,
      }),
  },
  {
    file: '08-target-whole-tone-chromatic.mp3',
    title: 'LIVE — Whole-tone over chromatic progression',
    kind: 'live',
    mode: 'whole-tone',
    pattern: 'chromatic',
    motif: 'free',
    bpm: 86,
    radar: 'chordPace=0.55 · departure=0.80 · voicing=0.50 · grounding=0.35 · repeat=0.20 · push=0.25 · bend=0.20',
    notes: 'Live refactored engine: strict 6-note whole-tone vocal melody floating over smooth chromatic root motion.',
    build: () =>
      buildLiveSection({
        modeName: 'whole-tone',
        pattern: 'chromatic',
        motif: 'free',
        bpm: 86,
        seed: 'live-whole-tone-1',
        chordPace: 0.55,
        departure: 0.8,
        voicing: 0.5,
        grounding: 0.35,
        repeat: 0.2,
        leap: 0.3,
        bounce: 0.15,
        push: 0.25,
        lift: 0.5,
        tension: 0.65,
        bend: 0.2,
      }),
  },
  {
    file: '09-target-song-arc-blues.mp3',
    title: 'LIVE (Song Arc) — Coherent Blues Verse → Chorus',
    kind: 'live',
    mode: 'blues',
    pattern: 'blues-8 (Song-wide)',
    motif: 'aab',
    bpm: 80,
    radar: 'Song-wide blues/blues-8/aab; Arrangement shifts solo low verse (ceiling=5) → lifted choir chorus (ceiling=1, lift=0.72)',
    notes: 'Live refactored engine: proves one Song stays one cohesive blues band across solo Verse → full lifted Chorus.',
    build: () =>
      concatSections([
        buildLiveSection({
          modeName: 'blues',
          pattern: 'blues-8',
          motif: 'aab',
          bpm: 80,
          seed: 'live-arc-blues-verse',
          ending: 'half',
          chordPace: 0.5,
          departure: 0.05,
          voicing: 0.45,
          grounding: 0.9,
          repeat: 0.85,
          swing: 0.72,
          push: 0.35,
          bend: 0.88,
          ceiling: 5,
          solo: true,
          turnaroundRest: 2,
        }),
        buildLiveSection({
          modeName: 'blues',
          pattern: 'blues-8',
          motif: 'aab',
          bpm: 80,
          seed: 'live-arc-blues-chorus',
          ending: 'full',
          chordPace: 0.5,
          departure: 0.1,
          voicing: 0.45,
          grounding: 0.9,
          repeat: 0.85,
          swing: 0.72,
          push: 0.4,
          lift: 0.72,
          tension: 0.45,
          bend: 0.9,
          ceiling: 1,
          solo: false,
          turnaroundRest: 2,
        }),
      ]),
  },
  {
    file: '10-target-hybrid-ambient-drop.mp3',
    title: 'LIVE (Override) — Ambient Drone Verse → Electro Drop Chorus',
    kind: 'live',
    mode: 'dorian',
    pattern: 'drone → shuttle (override)',
    motif: 'free → riff',
    bpm: 118,
    radar: 'Song: dorian drone (chordPace=0.10, bounce=0) → Chorus explicit override: shuttle (chordPace=0.50, bounce=0.85, push=0.70, riff)',
    notes: 'Live refactored engine: proves explicit Arrangement overrides enable drastic ambient→syncopated drop switches without breaking traditional songs.',
    build: () =>
      concatSections([
        buildLiveSection({
          modeName: 'dorian',
          pattern: 'drone',
          motif: 'free',
          bpm: 118,
          seed: 'live-hybrid-verse',
          ending: 'half',
          chordPace: 0.1,
          departure: 0,
          voicing: 0.25,
          grounding: 0.95,
          repeat: 0.3,
          leap: 0.15,
          bounce: 0,
          swing: 0,
          push: 0,
          lift: 0.2,
          tension: 0.3,
          bend: 0.1,
          ceiling: 5,
          solo: true,
        }),
        buildLiveSection({
          modeName: 'dorian',
          pattern: 'shuttle',
          motif: 'riff',
          bpm: 118,
          seed: 'live-hybrid-drop',
          ending: 'full',
          chordPace: 0.5,
          departure: 0.1,
          voicing: 0.25,
          grounding: 0.95,
          repeat: 0.85,
          leap: 0.65,
          bounce: 0.85,
          swing: 0,
          push: 0.7,
          lift: 0.78,
          tension: 0.35,
          bend: 0.15,
          ceiling: 1,
          solo: false,
        }),
      ]),
  },
]

function mixToStereoInt16(rendered: { pcm: Float32Array; gain: number; pan: number }[]): Buffer {
  const maxLen = rendered.reduce((m, r) => Math.max(m, r.pcm.length), 0)
  const left = new Float32Array(maxLen)
  const right = new Float32Array(maxLen)

  for (const { pcm, gain, pan } of rendered) {
    const angle = ((pan + 1) * Math.PI) / 4
    const gL = gain * Math.cos(angle)
    const gR = gain * Math.sin(angle)
    for (let i = 0; i < pcm.length; i++) {
      const s = pcm[i]!
      left[i]! += s * gL
      right[i]! += s * gR
    }
  }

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

  let peak = 0
  for (let i = 0; i < maxLen; i++) {
    const a = Math.max(Math.abs(left[i]!), Math.abs(right[i]!))
    if (a > peak) peak = a
  }
  const norm = peak > 1e-6 ? 0.9 / peak : 1
  const out = Buffer.allocUnsafe(maxLen * 4)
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
  const details: string[] = []
  for (const sample of SAMPLES) {
    const outPath = join(SAMPLES_DIR, sample.file)
    const t0 = performance.now()
    const built = sample.build()
    if (skipExisting && existsSync(outPath)) {
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', outPath])
      const seconds = Number(probe.stdout?.toString().trim() || 0).toFixed(1)
      console.log(`↺ ${sample.file} (${seconds}s, kept existing) — ${built.summary}`)
      rows.push(
        `| [\`${sample.file}\`](./${sample.file}) | **${sample.title}** | \`${sample.mode}\` | \`${sample.pattern}\` / \`${sample.motif}\` | ${sample.bpm} bpm (${seconds}s) | ${sample.notes} |`,
      )
      details.push(`### ${sample.title} (\`${sample.file}\`)\n- **Live engine output:** ${built.summary}\n- **Radar:** \`${sample.radar}\`\n`)
      continue
    }
    const rendered = built.voices.map((v) => {
      const score = buildChimeraScore(built.bpm, v)
      const pcm: Float32Array = throat.sing(score, v.singer)
      return { pcm, gain: v.gain, pan: v.pan }
    })
    const stereo = mixToStereoInt16(rendered)
    encodeMp3(stereo, outPath)
    const seconds = (stereo.length / 4 / SAMPLE_RATE).toFixed(1)
    const elapsed = ((performance.now() - t0) / 1000).toFixed(1)
    console.log(`✓ ${sample.file} (${seconds}s, ${built.bpm} bpm) in ${elapsed}s — ${built.summary}`)
    rows.push(
      `| [\`${sample.file}\`](./${sample.file}) | **${sample.title}** | \`${sample.mode}\` | \`${sample.pattern}\` / \`${sample.motif}\` | ${sample.bpm} bpm (${seconds}s) | ${sample.notes} |`,
    )
    details.push(`### ${sample.title} (\`${sample.file}\`)\n- **Live engine output:** ${built.summary}\n- **Radar:** \`${sample.radar}\`\n`)
  }

  const readme = [
    '# Live-Engine Samples — Simple Forms, Real Modes, and the Axis Radar',
    '',
    'Deterministic Chimera vocal-harmony MP3 clips rendered directly from the **live refactored engine** (`scales`, `patterns`, `motifs`, `repeat`, `inflectMelody`, and Chimera microbends) alongside the pre-refactor `00` blues baseline and `06` 16th-century chorale preservation anchor.',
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
    '## Live Engine Chord Charts & Radar Coordinates',
    '',
    ...details,
  ].join('\n')

  writeFileSync(join(SAMPLES_DIR, 'README.md'), readme)
  console.log(`\nWrote ${SAMPLES.length} live-engine MP3s + README.md into plans/samples/`)
}

await main()
