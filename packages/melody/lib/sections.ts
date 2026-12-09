// Shared section-writing and line-realization pipeline used identically by both
// Studio (`packages/studio`) and Composer (`packages/composer`).
//
// The words are fitted to their bars first (rhythm only, with `breatheSparse`
// breathing room); `writeSections` composes each section's two-voice guide from
// that rhythm and writes the lead melody over it; `realizeLine` applies the
// written pitches, melodic melismas on sustained vowels, eighth-note swing, and
// choir harmonization in the exact same order for production Songs and Composer
// auditioning alike.

import { chordPitchClasses, isChromaticGuide } from './chromatic.js'
import type { Syllables } from './fit.js'
import { chordsHeard, composeGuide, type Progression, type TimedSyllable, type TwoVoiceGuide } from './guide.js'
import { harmonizeChoir, type ChordSource, type Harmony } from './harmony.js'
import { decorateMelismas } from './melisma.js'
import { inflectMelody, motifAnchorForLine, type MotifId, type NoteInflection } from './motifs.js'
import type { SectionRole } from './patterns.js'
import { nearestDegree, vocalRange } from './reach.js'
import { swingScore } from './rhythm.js'
import { degreeToMidi, modes, type Key, type ModeName } from './scale.js'
import { standing, writeOverGuide, writeOverGuideChromatic } from './writer.js'
import { wrongness } from './wrongness.js'
import { keyFor, type PhonemeSyllable, type Score, type Singer } from '../index.js'

/** Progression configuration carried on written sections (Studio may attach `unfound` metadata). */
export type SectionProgression = Progression & { unfound?: string }

/** Per-section melodic shaping parameters shared by Studio and Composer. */
export type SectionMelody = {
  ceiling: number
  span: number
  travel: number
  bounce?: number
  leap?: number
  blue?: number
  swing?: number
  push?: number
  motif?: MotifId
  repeat?: number
  bend?: number
}

/** A line written over its section's guide. */
export type Written<P extends SectionProgression = SectionProgression> = {
  /** The section's name, e.g. `verse:1`: where in the iteration the guide was composed. */
  section: string
  /** Effective mode if overridden on this region. */
  mode?: ModeName
  guide: TwoVoiceGuide
  /** The lead's pitches, one a syllable, in degrees of the Song's key (nearest degree when chromatic). */
  degrees: number[]
  /** Exact chromatic MIDI pitches when written over a chromatic, tonicized, or modulated guide. */
  midi?: number[]
  /** Expressive blue-note microbend tags parallel to sounding syllables, when `bend > 0`. */
  inflections?: (NoteInflection | null)[]
  /** Expressive bend intensity (`0..1`) scaling `inflections`. */
  bend?: number
  /** How far into its section the line begins, in beats at the Song's tempo: where its chords are found in the guide. */
  offset: number
  /** How many of its standing syllables there were, and how many stood on a tone of the guide's chord. */
  standing: number
  onChord: number
  /** The most syllables in a row it sang on one pitch. */
  run: number
  /** What its section's chords were chosen by. */
  progression?: P
}

/** A line fitted to its bars, before it has pitches of its own: the lead's score, and its words' stresses. */
export type Fitted = { score: Score; words?: readonly Syllables[] }

/** The degrees a lead may be written in: the compass a section keeps, within what the body reaches. */
export function compass(key: Key, body: Singer): [number, number] {
  const [lowest, highest] = vocalRange[body]
  if (key.mode.length === 7) {
    const inRange = Array.from({ length: 15 }, (_, k) => k - 5).filter((d) => {
      const midi = degreeToMidi(d, key)
      return midi >= lowest && midi <= highest
    })
    return [inRange[0] ?? -5, inRange.at(-1) ?? 9]
  }
  const loBound = Math.max(lowest, key.tonic - 9)
  const hiBound = Math.min(highest, key.tonic + 15)
  const loDeg = -Math.ceil((10 * key.mode.length) / 12)
  const hiDeg = Math.ceil((16 * key.mode.length) / 12)
  const inRange = Array.from({ length: hiDeg - loDeg + 1 }, (_, k) => loDeg + k).filter((d) => {
    const midi = degreeToMidi(d, key)
    return midi >= loBound && midi <= hiBound
  })
  return [inRange[0] ?? loDeg, inRange.at(-1) ?? hiDeg]
}

/**
 * A line's timed syllables, from its fitted score: each sounding note a
 * syllable, at `offset` beats into its section, counted at `bpm`. Words
 * whose stress is unknown, or a hum, stand only where they are long.
 */
export function timedScoreLine({ score, words }: Fitted, offset: number, bpm: number): TimedSyllable[] {
  const marks = words?.flatMap((word) =>
    word.stresses.map((stress, i) => ({ stress, begins: i === 0, comma: i === word.stresses.length - 1 && Boolean(word.comma) })),
  )
  const own: TimedSyllable[] = []
  let at = offset
  for (const [midi, beats] of score.notes) {
    const b = (beats * bpm) / score.bpm
    if (midi > 0) own.push({ at, beats: b, ...(marks?.[own.length] ?? { stress: 0, begins: true, comma: false }), lineEnd: false })
    at += b
  }
  if (own.length) own[own.length - 1]!.lineEnd = true
  return own
}

/** How long a fitted line lasts, in beats at `bpm`. */
const beatsOf = ({ score }: Fitted, bpm: number) => score.notes.reduce((sum, [, b]) => sum + (b * bpm) / score.bpm, 0)

/** The longest run of one pitch in a row. */
export function longestRun(degrees: readonly number[]) {
  let run = 0
  let longest = 0
  for (const [i, d] of degrees.entries()) {
    run = i > 0 && d === degrees[i - 1] ? run + 1 : 1
    longest = Math.max(longest, run)
  }
  return longest
}

const cls = (d: number) => ((d % 7) + 7) % 7

/** How many standing syllables there are, and how many stand on a tone of the chord sounding under them. */
export function standingOnChord(
  syllables: readonly TimedSyllable[],
  degrees: readonly number[],
  guide: TwoVoiceGuide,
  chromatic?: { midi: readonly number[]; mode: readonly number[]; tonic: number },
) {
  let all = 0
  let on = 0
  for (const [i, s] of syllables.entries()) {
    if (!standing(s)) continue
    all++
    const chord = guide.chords.findLast((c) => c.at <= s.at + 1e-9) ?? guide.chords[0]!
    if (chromatic) {
      const tones = chordPitchClasses(chord, chromatic.mode, chromatic.tonic)
      const pc = ((chromatic.midi[i]! % 12) + 12) % 12
      if (tones.includes(pc)) on++
    } else if ([0, 2, 4].some((k) => cls(chord.root + k) === cls(degrees[i]!))) {
      on++
    }
  }
  return { standing: all, onChord: on }
}

/** A section to be written: its name, how it ends, and its lines, each by its key, fitted. */
export type Unwritten<P extends SectionProgression = SectionProgression> = {
  name: string
  ending: 'half' | 'full'
  /** Optional explicit per-region mode override (for hybrid/electronic Arrangements). */
  mode?: ModeName
  /** Optional dramatic role (`main`, `bridge`, `pre-chorus`) for idiomatic pattern turnarounds. */
  role?: SectionRole
  /** The section's own tempo in beats a minute, when it differs from the Song's. */
  bpm?: number
  lines: { key: string; index: number; fitted: Fitted }[]
  /** Which chords its guide takes: roaming, unless its part's progression says otherwise. */
  progression?: P
  /** If the following section modulates to another key shift (semitones), pivot into it at the end of this section. */
  nextShift?: number
  /** How high, bouncy, hooky, blue, swung, pushed, repetitive, and bent its melody is. */
  melody?: SectionMelody
  /** Optional strophe group key: the first section with this key composes the tune and guide; later sections with the same key share that exact harmony and melody contour, adapting rhythm to their own lyrics. */
  strophe?: string
}

/** Resamples a MIDI pitch contour to a new syllable count so strophic verses sing the same recognizable tune across varied lyric lengths. */
function resampleContour(source: readonly number[], targetLen: number): number[] {
  if (targetLen <= 0 || source.length === 0) return []
  if (source.length === targetLen) return [...source]
  if (targetLen === 1) return [source[0]!]
  const last = source.length - 1
  return Array.from({ length: targetLen }, (_, j) => source[Math.round((j * last) / (targetLen - 1))]!)
}

/**
 * Every line of an iteration's sections written over its section's guide:
 * the guide composed from the section's fitted rhythm, seeded by its place
 * in the Song and pulled toward the guide the same section had an iteration
 * ago, and each line's pitches by the writer, seeded by the line's place
 * and words, so a line sung twice in an iteration is sung the same. Two
 * sections with the same lines and the same ending share one guide. A line
 * already written, in an earlier section, keeps what it was written.
 */
export function writeSections<P extends SectionProgression = SectionProgression>({
  sections,
  iteration,
  mode,
  bpm,
  lead,
  before = new Map(),
  sprinkle,
  pull,
}: {
  sections: readonly Unwritten<P>[]
  iteration: bigint
  mode: ModeName
  bpm: number
  /** The lead's key and body: what the writer's degrees sound as. */
  lead: { key: Key; body: Singer }
  /** What was written an iteration ago, by section name and line index, `verse:1:2`. */
  before?: ReadonlyMap<string, Written<P>>
  sprinkle: number
  pull: number
}): Map<string, Written<P>> {
  const [low, high] = compass(lead.key, lead.body)
  const lowMidi = Math.max(vocalRange[lead.body][0], degreeToMidi(low, lead.key))
  const highMidi = Math.min(vocalRange[lead.body][1], degreeToMidi(high, lead.key))
  const semitones = (a: number, b: number) => Math.abs(degreeToMidi(a, lead.key) - degreeToMidi(b, lead.key))
  const written = new Map<string, Written<P>>()
  const shared = new Map<string, TwoVoiceGuide>()
  const strophes = new Map<string, { guide: TwoVoiceGuide; lines: number[][] }>()
  for (const { name, ending, mode: regionMode, role, bpm: ownBpm, lines, progression, nextShift, melody, strophe } of sections) {
    const activeMode: ModeName = regionMode ?? mode
    const sectionLeadKey = regionMode ? keyFor(lead.body, regionMode) : lead.key
    const [sectionLow, sectionHigh] = regionMode ? compass(sectionLeadKey, lead.body) : [low, high]
    const sectionLowMidi = Math.max(vocalRange[lead.body][0], degreeToMidi(sectionLow, sectionLeadKey))
    const sectionHighMidi = Math.min(vocalRange[lead.body][1], degreeToMidi(sectionHigh, sectionLeadKey))
    const sectionSemitones = regionMode
      ? (a: number, b: number) => Math.abs(degreeToMidi(a, sectionLeadKey) - degreeToMidi(b, sectionLeadKey))
      : semitones
    const sectionRole: SectionRole =
      role ?? (name.startsWith('pre-chorus') ? 'pre-chorus' : name.startsWith('bridge') ? 'bridge' : 'main')
    const sectionBpm = ownBpm ?? bpm
    const timed: TimedSyllable[][] = []
    const offsets: number[] = []
    let beats = 0
    for (const { fitted } of lines) {
      offsets.push(beats)
      timed.push(timedScoreLine(fitted, beats, sectionBpm))
      beats += beatsOf(fitted, sectionBpm)
    }
    const stropheLeader = strophe ? strophes.get(strophe) : undefined
    const same = `${activeMode}|${sectionRole}|${sectionBpm}|${ending}|${JSON.stringify(progression ?? null)}|${nextShift ?? 'none'}|${lines.map(({ key }) => key).join('|')}`
    const guide =
      stropheLeader?.guide ??
      shared.get(same) ??
      composeGuide({
        syllables: timed.flat(),
        beats,
        bpm: sectionBpm,
        mode: modes[activeMode],
        ending,
        role: sectionRole,
        random: wrongness(`guide:${iteration}:${name}`),
        previous: [...before.values()].find((w) => w.section === name)?.guide,
        progression,
        ...(nextShift !== undefined ? { nextShift } : {}),
      })
    shared.set(same, guide)
    const effectiveBend = Math.max(melody?.bend ?? 0, melody?.blue ?? 0)
    const activeMotif: MotifId = melody?.motif ?? 'free'
    const chromatic =
      Boolean(stropheLeader) ||
      isChromaticGuide(guide) ||
      effectiveBend > 0 ||
      activeMotif !== 'free' ||
      modes[activeMode].length !== 7
    let from: number | undefined
    let fromMidi: number | undefined
    const sectionWrittenMidi: number[][] = []
    for (const [i, { key, index }] of lines.entries()) {
      const already = written.get(key)
      if (already || !timed[i]!.length) {
        if (already) {
          from = already.degrees.at(-1) ?? from
          const alreadyMidi = already.midi ?? already.degrees.map((d) => degreeToMidi(d, sectionLeadKey))
          fromMidi = alreadyMidi.at(-1) ?? fromMidi
          sectionWrittenMidi.push(alreadyMidi)
        } else {
          sectionWrittenMidi.push([])
        }
        continue
      }
      if (chromatic) {
        const prev = before.get(`${name}:${index}`)
        const previousMidi = prev?.midi ?? prev?.degrees.map((d) => degreeToMidi(d, sectionLeadKey))
        const stropheSource = stropheLeader?.lines[i]
        const motifAnchor =
          stropheSource?.length
            ? { anchorMidi: resampleContour(stropheSource, timed[i]!.length), anchorWeight: 0.96 }
            : activeMotif !== 'free'
              ? motifAnchorForLine({
                  motif: activeMotif,
                  lineIndex: i,
                  writtenLines: sectionWrittenMidi,
                  targetCount: timed[i]!.length,
                  repeat: melody?.repeat ?? 0.75,
                  departure: progression?.departure ?? 0,
                })
              : { anchorWeight: 0 }
        const midi = writeOverGuideChromatic({
          syllables: timed[i]!,
          guide,
          mode: modes[activeMode],
          tonic: sectionLeadKey.tonic,
          lowMidi: sectionLowMidi,
          highMidi: sectionHighMidi,
          random: wrongness(`melody:${iteration}:${key}`),
          fromMidi,
          closes: i === lines.length - 1,
          previousMidi,
          ...(motifAnchor.anchorMidi ? { anchorMidi: motifAnchor.anchorMidi, anchorWeight: motifAnchor.anchorWeight } : {}),
          sprinkle,
          pull,
          ...melody,
          blue: effectiveBend,
          departure: progression?.departure ?? 0,
        })
        const inflections =
          effectiveBend > 0.08
            ? inflectMelody({ midi, syllables: timed[i]!, guide, tonic: sectionLeadKey.tonic, bend: effectiveBend })
            : undefined
        const degrees = midi.map((m) => nearestDegree(m, sectionLeadKey))
        sectionWrittenMidi.push(midi)
        written.set(key, {
          section: name,
          ...(regionMode ? { mode: regionMode } : {}),
          guide,
          degrees,
          midi,
          ...(inflections?.some(Boolean) ? { inflections, bend: effectiveBend } : {}),
          offset: offsets[i]!,
          ...standingOnChord(timed[i]!, degrees, guide, { midi, mode: modes[activeMode], tonic: sectionLeadKey.tonic }),
          run: longestRun(midi),
          ...(progression ? { progression } : {}),
        })
        from = degrees.at(-1)
        fromMidi = midi.at(-1)
      } else {
        const degrees = writeOverGuide({
          syllables: timed[i]!,
          guide,
          low: sectionLow,
          high: sectionHigh,
          random: wrongness(`melody:${iteration}:${key}`),
          semitones: sectionSemitones,
          pitchKey: (d) => degreeToMidi(d, sectionLeadKey),
          from,
          closes: i === lines.length - 1,
          previous: before.get(`${name}:${index}`)?.degrees,
          sprinkle,
          pull,
          ...melody,
        })
        sectionWrittenMidi.push(degrees.map((d) => degreeToMidi(d, sectionLeadKey)))
        written.set(key, {
          section: name,
          ...(regionMode ? { mode: regionMode } : {}),
          guide,
          degrees,
          offset: offsets[i]!,
          ...standingOnChord(timed[i]!, degrees, guide),
          run: longestRun(degrees),
          ...(progression ? { progression } : {}),
        })
        from = degrees.at(-1)
        fromMidi = from !== undefined ? degreeToMidi(from, sectionLeadKey) : undefined
      }
    }
    if (strophe && !stropheLeader && sectionWrittenMidi.length > 0) {
      strophes.set(strophe, { guide, lines: sectionWrittenMidi })
    }
  }
  return written
}

/** A score given the writer's pitches, one a sounding note, in the lead's key; unchanged if they do not match its notes. */
export function sungAs(score: Score, degrees: readonly number[], key: Key): Score {
  if (score.notes.filter(([midi]) => midi > 0).length !== degrees.length) return score
  let k = 0
  return { ...score, notes: score.notes.map(([midi, beats]): [number, number] => [midi > 0 ? degreeToMidi(degrees[k++]!, key) : midi, beats]) }
}

/** A score given exact chromatic MIDI pitches (and optional expressive inflections), one a sounding note; unchanged if they do not match its notes. */
export function sungMidi(
  score: Score,
  pitches: readonly number[],
  inflections?: readonly (NoteInflection | null)[],
  bend?: number,
): Score {
  if (score.notes.filter(([midi]) => midi > 0).length !== pitches.length) return score
  let k = 0
  const alignedInflections: (NoteInflection | null)[] | undefined = inflections?.length ? [] : undefined
  const notes = score.notes.map(([midi, beats]): [number, number] => {
    if (midi > 0) {
      const idx = k++
      if (alignedInflections) alignedInflections.push(inflections![idx] ?? null)
      return [pitches[idx]!, beats]
    }
    if (alignedInflections) alignedInflections.push(null)
    return [midi, beats]
  })
  return {
    ...score,
    notes,
    ...(alignedInflections?.some(Boolean) && (bend ?? 0) > 0.08 ? { inflections: alignedInflections, bend } : {}),
  }
}

/** Whether a line has any sustained vowel long enough to invite melodic melismas (`>= 1.25` beats and `>= 0.72s`). */
export const hasMelismaCandidate = (score: Score): boolean =>
  score.notes.some(([m, b]) => m > 0 && b >= 1.25 && (b * 60) / score.bpm >= 0.72)

/**
 * Shared post-`writeSections` musical realization for a single sung line:
 * 1. Applies written pitches (`sungMidi` / `sungAs`)
 * 2. Resolves heard guide chords (`chordsHeard`)
 * 3. Decorates long sustained vowels with multi-note melodic melismas (`decorateMelismas`)
 * 4. Applies continuous eighth-note swing (`swingScore` with Studio's `1.02` pace guard)
 * 5. Harmonizes any accompanying choir voices (`harmonizeChoir`)
 */
export function realizeLine({
  tuned,
  written,
  mode,
  sectionBpm,
  leadBody,
  harmonyVoices,
  harmony,
  harmonyRandom,
  swing = 0,
  rate = 6,
  melisma,
}: {
  tuned: Score
  written?: Written
  mode: ModeName
  sectionBpm: number
  leadBody: Singer
  harmonyVoices: readonly { body: Singer; harmony: number }[]
  harmony: Harmony
  harmonyRandom: () => number
  swing?: number
  rate?: number
  melisma?: {
    syllables: readonly PhonemeSyllable[]
    appetite: number
    style?: string
    random: () => number
  }
}): { lead: Score; scores: Score[]; chords?: ChordSource } {
  const sectionMode: ModeName = written?.mode ?? mode
  const leadKey = keyFor(leadBody, sectionMode)
  let led = written
    ? written.midi
      ? sungMidi(tuned, written.midi, written.inflections, written.bend)
      : sungAs(tuned, written.degrees, leadKey)
    : tuned
  const chords = written
    ? chordsHeard(written.guide, modes[sectionMode], { offset: written.offset, bpm: sectionBpm, lineBpm: led.bpm })
    : undefined

  if (melisma && hasMelismaCandidate(led) && melisma.syllables.length === led.notes.filter(([m]) => m > 0).length) {
    led = decorateMelismas({
      score: led,
      syllables: melisma.syllables,
      key: leadKey,
      chords,
      rate,
      appetite: melisma.appetite,
      style: melisma.style,
      range: vocalRange[leadBody],
      random: melisma.random,
    })
  }

  if (swing > 0) {
    const minSwingBeats = rate > 0 ? ((led.bpm / 60) / rate) * 1.02 : 0
    led = swingScore(led, swing, minSwingBeats)
  }

  const scores = harmonyVoices.length
    ? [
        led,
        ...harmonizeChoir({
          lead: led,
          leadKey,
          frame: keyFor('female', sectionMode),
          keyOf: (body) => keyFor(body, sectionMode),
          voices: harmonyVoices,
          harmony,
          random: harmonyRandom,
          chords,
        }),
      ]
    : [led]

  return { lead: led, scores, chords }
}
