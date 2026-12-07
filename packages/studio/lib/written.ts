// Written over the guide (plan "The two-voice guide", step 4): the order a
// song is made in turns over. The words are fitted to their bars first,
// rhythm only; the guide is composed from that rhythm, section by section,
// its chords where the words lean; and only then does the lead get its
// pitches, written over the guide by the writer, every line, every
// iteration anew. The tune the Song remembers gives the words their bars and
// the bridge its journey. The melody is not remembered: it is written again
// from the chords each time, and last iteration's line only pulls at its
// contour, so it drifts instead of jumping.

import type { UsedProgression } from './progression.js'
import {
  chordPitchClasses,
  composeGuide,
  degreeToMidi,
  inflectMelody,
  isChromaticGuide,
  keyFor,
  modes,
  motifAnchorForLine,
  nearestDegree,
  standing,
  vocalRange,
  wrongness,
  writeOverGuide,
  writeOverGuideChromatic,
  type Key,
  type ModeName,
  type MotifId,
  type NoteInflection,
  type Score,
  type SectionRole,
  type Singer,
  type Syllables,
  type TimedSyllable,
  type TwoVoiceGuide,
} from 'melody'

/** A line written over its section's guide. */
export type Written = {
  /** The section's name, `verse:1`: where in the iteration the guide was composed. */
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
  progression?: UsedProgression
}

/** A line fitted to its bars, before it has pitches of its own: the lead's score, and its words' stresses. */
export type Fitted = { score: Score; words?: readonly Syllables[] }

/** The degrees a lead may be written in: the compass a verse keeps, within what the body reaches. */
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
export function timedLine({ score, words }: Fitted, offset: number, bpm: number): TimedSyllable[] {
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
export type Unwritten = {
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
  progression?: UsedProgression
  /** If the following section modulates to another key shift (semitones), pivot into it at the end of this section. */
  nextShift?: number
  /** How high, bouncy, hooky, blue, swung, pushed, repetitive, and bent its melody is. */
  melody?: {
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
export function writeSections({
  sections,
  iteration,
  mode,
  bpm,
  lead,
  before = new Map(),
  sprinkle,
  pull,
}: {
  sections: readonly Unwritten[]
  iteration: bigint
  mode: keyof typeof modes
  bpm: number
  /** The lead's key and body: what the writer's degrees sound as. */
  lead: { key: Key; body: Singer }
  /** What was written an iteration ago, by section name and line index, `verse:1:2`. */
  before?: ReadonlyMap<string, Written>
  sprinkle: number
  pull: number
}): Map<string, Written> {
  const [low, high] = compass(lead.key, lead.body)
  const lowMidi = Math.max(vocalRange[lead.body][0], degreeToMidi(low, lead.key))
  const highMidi = Math.min(vocalRange[lead.body][1], degreeToMidi(high, lead.key))
  const semitones = (a: number, b: number) => Math.abs(degreeToMidi(a, lead.key) - degreeToMidi(b, lead.key))
  const written = new Map<string, Written>()
  const shared = new Map<string, TwoVoiceGuide>()
  for (const { name, ending, mode: regionMode, role, bpm: ownBpm, lines, progression, nextShift, melody } of sections) {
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
      timed.push(timedLine(fitted, beats, sectionBpm))
      beats += beatsOf(fitted, sectionBpm)
    }
    const same = `${activeMode}|${sectionRole}|${sectionBpm}|${ending}|${JSON.stringify(progression ?? null)}|${nextShift ?? 'none'}|${lines.map(({ key }) => key).join('|')}`
    const guide =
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
        const motifAnchor =
          activeMotif !== 'free'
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
