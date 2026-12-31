// Line-level melodic motif forms (`aab`, `aabb`, `abab`, `riff`), call-and-response
// turnaround breathing space, and expressive blue-note inflection tagging (`scoop-3`,
// `cry-b5`, `fall-b7`, `slide-home`).
//
// Legacy sections write every line independently as a fresh Viterbi path. Simple
// music — Delta blues (AAB), nursery rhymes (AABB), modern pop hooks (ABAB), and
// modal vamps (riff) — states a memorable melodic cell and repeats or varies it
// across lines while adapting smoothly to the chords underneath.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Phrase } from './fit.js'
import { mod12 } from './chromatic.js'
import type { GuideChord, TimedSyllable, TwoVoiceGuide } from './guide.js'
import type { CompositionRecordState, PatternId } from './patterns.js'
import { wrongness } from './wrongness.js'
import { writeOverGuideChromatic } from './writer.js'

/** Line-to-line melodic motif structure inside a section. */
export type MotifId = 'free' | 'aab' | 'aabb' | 'abab' | 'riff' | 'abac' | 'staircase' | 'call-response'

/** Ordered list of all supported melodic motif forms. */
export const motifIds: readonly MotifId[] = [
  'free',
  'aab',
  'aabb',
  'abab',
  'riff',
  'abac',
  'staircase',
  'call-response',
]

/** A melodic Motif as its arkku record (`motif.md`) says it is. */
export type MotifRecord = {
  motif: MotifId
  slug: string
  title: string
  text: string
  state: CompositionRecordState
  weight: number
  dir: string
}

/** Where the Motif records live: a folder each beside this package's code. */
export const motifsHome = fileURLToPath(new URL('../motifs/', import.meta.url))

/** Fallback autonomous per-Song weights matching the active `motif.md` records (0..10 scale). */
export const defaultMotifWeights: Readonly<Record<MotifId, number>> = {
  free: 10,
  abab: 4,
  aab: 3,
  aabb: 3,
  abac: 3,
  'call-response': 3,
  riff: 2,
  staircase: 2,
}

function parseMotifRecord(text: string, dir: string) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error(`${dir}: a Motif record begins with frontmatter`)
  const fields = Object.fromEntries(
    match[1]!.split('\n').flatMap((line) => {
      const at = line.indexOf(':')
      return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()]] : []
    }),
  )
  const rawWeight = fields.weight
  let weight = 1
  if (rawWeight !== undefined) {
    const n = Number(rawWeight)
    if (rawWeight.trim() === '' || !Number.isInteger(n) || n < 0 || n > 10) {
      throw new Error(`${dir}: weight must be an integer from 0 to 10, got "${rawWeight}"`)
    }
    weight = n
  }
  const state = fields.state as CompositionRecordState
  if (state !== 'draft' && state !== 'active' && state !== 'retired') {
    throw new Error(`${dir}: unknown Motif state "${fields.state}"`)
  }
  const body = text.slice(match[0].length)
  const title = /^# (.+)$/m.exec(body)?.[1]?.trim() ?? fields.slug ?? ''
  const words = body.replace(/^# .+$/m, '').trim()
  return { slug: fields.slug ?? '', title, text: words, state, weight }
}

/** Every Motif record in `home`, ordered by slug. */
export function readMotifs(home = motifsHome): MotifRecord[] {
  const found: MotifRecord[] = []
  if (!existsSync(home)) return found
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    const dir = join(home, entry.name)
    const file = join(dir, 'motif.md')
    if (!entry.isDirectory() || !existsSync(file)) continue
    const parsed = parseMotifRecord(readFileSync(file, 'utf8'), dir)
    if (parsed.slug !== entry.name) throw new Error(`${dir}: a Motif's slug must match its folder "${entry.name}"`)
    if (!(motifIds as readonly string[]).includes(entry.name)) {
      if (parsed.state === 'active') throw new Error(`${dir}: unknown active Motif "${entry.name}"`)
      continue
    }
    found.push({ ...parsed, motif: entry.name as MotifId, dir })
  }
  return found.sort((a, b) => a.slug.localeCompare(b.slug))
}

/** Active draw weights read from `motifs/<slug>/motif.md` (falling back to defaults if absent). */
export function motifWeightsFromRecords(home = motifsHome): Record<MotifId, number> {
  const records = readMotifs(home)
  if (records.length === 0) return { ...defaultMotifWeights }
  const out = Object.fromEntries(motifIds.map((id) => [id, 0])) as Record<MotifId, number>
  for (const r of records) {
    if (r.state === 'active') out[r.motif] = r.weight
  }
  return out
}

/**
 * Deterministically draws a Song's melodic motif form by weight from active `motif.md` records,
 * with light pattern affinity (e.g. AAB on blues cycles, riff on drones/shuttles, ABAB/AABB on pop/folk).
 */
export function chooseMotif(
  song: string | number | bigint,
  {
    pattern,
    weights,
    random = wrongness(`motif:${song}`),
  }: {
    pattern?: PatternId
    weights?: Partial<Record<MotifId, number>>
    random?: () => number
  } = {},
): MotifId {
  const resolved = weights ?? motifWeightsFromRecords()
  const effective = Object.fromEntries(motifIds.map((id) => [id, Math.max(0, resolved[id] ?? 0)])) as Record<MotifId, number>
  if (pattern === 'blues-8' || pattern === 'blues-12') {
    effective.aab = Math.round(effective.aab * 2.2 * 100) / 100
    effective['call-response'] = Math.round(effective['call-response'] * 1.5 * 100) / 100
  } else if (pattern === 'drone' || pattern === 'shuttle' || pattern === 'ostinato') {
    effective.riff = Math.round(effective.riff * 1.8 * 100) / 100
    effective['call-response'] = Math.round(effective['call-response'] * 1.4 * 100) / 100
  } else if (pattern === 'andalusian' || pattern === 'canon') {
    effective.staircase = Math.round(effective.staircase * 2.1 * 100) / 100
    effective.abac = Math.round(effective.abac * 1.5 * 100) / 100
  } else if (pattern === 'pop-4' || pattern === 'folk') {
    effective.abab = Math.round(effective.abab * 1.4 * 100) / 100
    effective.aabb = Math.round(effective.aabb * 1.3 * 100) / 100
    effective.abac = Math.round(effective.abac * 1.4 * 100) / 100
  }
  const weighted = motifIds
    .map((motif) => ({ motif, weight: effective[motif] ?? 0 }))
    .filter(({ weight }) => Number.isFinite(weight) && weight > 0)
  if (weighted.length === 0) return 'free'
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let left = random() * total
  return weighted.find((item) => (left -= item.weight) < 0)?.motif ?? weighted.at(-1)!.motif
}

/** Expressive microtonal pitch inflection tag carried on a sung note. */
export type NoteInflection = 'scoop-3' | 'cry-b5' | 'fall-b7' | 'slide-home'

/** Chimera per-syllable expressive pitch bend descriptor. */
export type PitchBend = {
  at: 'start' | 'middle' | 'end'
  len: number
  max: number
  st: number
}

const clamp01 = (x: number | undefined, fallback = 0) =>
  Math.max(0, Math.min(1, Number.isFinite(x) ? x! : fallback))

const round2 = (x: number) => Math.round(x * 100) / 100
const round3 = (x: number) => Math.round(x * 1000) / 1000

/**
 * Splits a flat section syllable stream into individual lines at `lineEnd`
 * boundaries (or returns a single line if none are marked).
 */
export function splitSyllablesByLine(syllables: readonly TimedSyllable[]): TimedSyllable[][] {
  if (!syllables.length) return []
  const lines: TimedSyllable[][] = []
  let current: TimedSyllable[] = []
  for (const s of syllables) {
    current.push(s)
    if (s.lineEnd) {
      lines.push(current)
      current = []
    }
  }
  if (current.length) lines.push(current)
  return lines
}

/**
 * Aligns a previously written line's MIDI contour (`sourceMidi`) onto a target
 * line of `targetCount` syllables, preserving opening, summit, and ending shape
 * with optional chromatic transposition (`transposeSemi`).
 */
export function alignContourToLength(
  sourceMidi: readonly number[],
  targetCount: number,
  transposeSemi = 0,
): number[] {
  if (targetCount <= 0 || sourceMidi.length === 0) return []
  if (targetCount === sourceMidi.length) {
    return transposeSemi === 0 ? [...sourceMidi] : sourceMidi.map((m) => m + transposeSemi)
  }
  if (targetCount === 1) return [sourceMidi[0]! + transposeSemi]
  return Array.from({ length: targetCount }, (_, i) => {
    const idx = Math.min(
      sourceMidi.length - 1,
      Math.round((i / (targetCount - 1)) * (sourceMidi.length - 1)),
    )
    return sourceMidi[idx]! + transposeSemi
  })
}

/**
 * Tiles a short melodic cell (first half of `sourceMidi`, 3–6 notes) across
 * `targetCount` syllables for hypnotic `'riff'` motifs.
 */
function tileRiffCell(sourceMidi: readonly number[], targetCount: number): number[] {
  if (targetCount <= 0 || sourceMidi.length === 0) return []
  const cellLen = Math.max(2, Math.min(sourceMidi.length, Math.min(6, Math.ceil(sourceMidi.length / 2))))
  const cell = sourceMidi.slice(0, cellLen)
  return Array.from({ length: targetCount }, (_, i) => cell[i % cell.length]!)
}

/**
 * Resolves the motif anchor (`anchorMidi`, `anchorWeight`) for line `lineIndex`
 * inside a section, given the already-written lines (`writtenLines`). Works both
 * in batch (`writeSectionWithMotif`) and incrementally inside `studio/lib/written.ts`.
 *
 * - `free`: no motif anchoring (`anchorWeight = 0`).
 * - `aab`: Line 1 echoes Line 0's call (blues A-A over I7 → IV7); Lines 2–3 answer freely.
 * - `aabb`: Line 1 echoes Line 0 (`A`), Line 3 echoes Line 2 (`B`, nursery rhyme / folk couplet).
 * - `abab`: Line 2 echoes Line 0 (`A`), Line 3 echoes Line 1 (`B`, modern pop chorus hook).
 * - `abac`: Line 2 echoes Line 0 (`A`, question), while Line 1 (`B`) and Line 3 (`C`, resolution) contrast freely.
 * - `staircase`: Melodic sequence climbing/stepping across lines (+2, +4, +2 semitones from Line 0).
 * - `call-response`: High call on even lines (`0`, `2`), answered lower (-4 semitones) on odd lines (`1`, `3`).
 * - `riff`: Lines 1, 2, 3… loop Line 0's short melodic cell.
 */
export function motifAnchorForLine({
  motif,
  lineIndex,
  writtenLines,
  targetCount,
  repeat = 0.75,
  departure = 0,
}: {
  motif: MotifId
  lineIndex: number
  writtenLines: readonly (readonly number[])[]
  targetCount: number
  repeat?: number
  departure?: number
}): { anchorMidi?: number[]; anchorWeight: number } {
  if (motif === 'free' || lineIndex <= 0 || targetCount <= 0 || writtenLines.length === 0) {
    return { anchorWeight: 0 }
  }
  const rep = clamp01(repeat, 0.75)
  const dep = clamp01(departure, 0)
  // Stronger repeat tightens motif fidelity; higher departure loosens it for jazz/variation
  const baseWeight = (1.35 + 2.6 * rep) * (1 - 0.55 * dep)
  if (baseWeight <= 0.1) return { anchorWeight: 0 }

  const slot = lineIndex % 4
  const blockStart = lineIndex - slot
  const lineAt = (idx: number) => writtenLines[idx] ?? writtenLines[idx % writtenLines.length]

  if (motif === 'aab') {
    // Repeat A on line 1 (or any 4n+1); lines 2 & 3 are B (free answer descending home)
    if (slot === 1) {
      const src = lineAt(blockStart)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight }
    }
    return { anchorWeight: 0 }
  }

  if (motif === 'aabb') {
    if (slot === 1) {
      const src = lineAt(blockStart)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight * 1.1 }
    }
    if (slot === 3) {
      const src = lineAt(blockStart + 2)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight * 1.05 }
    }
    return { anchorWeight: 0 }
  }

  if (motif === 'abab') {
    if (slot === 2) {
      const src = lineAt(blockStart)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight * 1.1 }
    }
    if (slot === 3) {
      const src = lineAt(blockStart + 1)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight }
    }
    return { anchorWeight: 0 }
  }

  if (motif === 'abac') {
    // Question-answer-question-resolution: Line 2 echoes Line 0 (A); Lines 1 (B) & 3 (C) contrast freely
    if (slot === 2) {
      const src = lineAt(blockStart)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight * 1.15 }
    }
    return { anchorWeight: 0 }
  }

  if (motif === 'staircase') {
    // Sequential climb/step per line: slot 1 (+2 st), slot 2 (+4 st), slot 3 (+2 st settling toward home)
    const src = lineAt(blockStart)
    if (!src?.length) return { anchorWeight: 0 }
    const shift = slot === 1 ? 2 : slot === 2 ? 4 : slot === 3 ? 2 : 0
    return { anchorMidi: alignContourToLength(src, targetCount, shift), anchorWeight: baseWeight * 1.05 }
  }

  if (motif === 'call-response') {
    // High statement on even lines (0, 2), lower answering echo (-4 st) on odd lines (1, 3)
    if (slot === 2) {
      const src = lineAt(blockStart)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount), anchorWeight: baseWeight * 1.05 }
    }
    if (slot === 1 || slot === 3) {
      const src = lineAt(lineIndex - 1)
      if (!src?.length) return { anchorWeight: 0 }
      return { anchorMidi: alignContourToLength(src, targetCount, -4), anchorWeight: baseWeight * 0.9 }
    }
    return { anchorWeight: 0 }
  }

  // 'riff': tile Line 0's short melodic cell across every subsequent line
  const src = writtenLines[0]
  if (!src?.length) return { anchorWeight: 0 }
  return { anchorMidi: tileRiffCell(src, targetCount), anchorWeight: baseWeight * 1.15 }
}

/**
 * Tags expressive blue-note microbend targets directly onto a written MIDI melody
 * (`'scoop-3'`, `'cry-b5'`, `'fall-b7'`, `'slide-home'`) when `bend > 0.08`.
 * Returns an array parallel to `midi` / `syllables` (`null` for straight notes).
 */
export function inflectMelody({
  midi,
  syllables,
  guide,
  tonic,
  bend = 0,
}: {
  midi: readonly number[]
  syllables: readonly TimedSyllable[]
  guide: TwoVoiceGuide
  tonic: number
  bend?: number
}): (NoteInflection | null)[] {
  const n = Math.min(midi.length, syllables.length)
  const b = clamp01(bend, 0)
  if (n === 0 || b <= 0.08 || !guide.chords.length) {
    return new Array<NoteInflection | null>(midi.length).fill(null)
  }

  const chordAt = (at: number): GuideChord =>
    guide.chords.findLast((c) => c.at <= at + 1e-9) ?? guide.chords[0]!

  const out: (NoteInflection | null)[] = new Array<NoteInflection | null>(midi.length).fill(null)

  for (let i = 0; i < n; i++) {
    const m = midi[i]!
    const s = syllables[i]!
    if (m <= 0) continue
    const chord = chordAt(s.at)
    const center = chord.center ?? 0
    const rel = mod12(Math.round(m) - (tonic + center))
    const nextMidi = i + 1 < n ? midi[i + 1] : undefined
    const prevMidi = i > 0 ? midi[i - 1] : undefined
    const nextRel = nextMidi && nextMidi > 0 ? mod12(Math.round(nextMidi) - (tonic + center)) : undefined
    const isBreath = s.comma || s.lineEnd || s.beats >= 1.25
    const isMajorOrDomChord =
      chord.quality === 'major' || chord.extension === '7' || chord.extension === '9'

    // 1. scoop-3: b3 sung over a major/dominant chord (or minor blues at bend >= 0.45) -> unmistakable upward scoop into neutral third
    if (rel === 3 && (isMajorOrDomChord || b >= 0.45) && s.beats >= 0.35) {
      out[i] = 'scoop-3'
      continue
    }

    // 2. cry-b5: b5 resolving down to 4 or up to 5 (or held) -> sharp cry sliding down
    if (rel === 6 && (nextRel === 5 || nextRel === 7 || s.beats >= 0.35)) {
      out[i] = 'cry-b5'
      continue
    }

    // 3. fall-b7: b7 held on a breath / line ending -> trailing vocal fall-off
    if (rel === 10 && isBreath && s.beats >= 0.6) {
      out[i] = 'fall-b7'
      continue
    }

    // 4. slide-home: cadential tonic approached from below -> warm upward vocal scoop home
    if (
      rel === 0 &&
      (s.lineEnd || i === n - 1) &&
      s.beats >= 0.6 &&
      prevMidi !== undefined &&
      prevMidi > 0 &&
      m - prevMidi >= 1 &&
      m - prevMidi <= 4
    ) {
      out[i] = 'slide-home'
      continue
    }

    // 5. At high bend (>= 0.6), gently invite a soulful release fall-off on truly sustained phrase endings
    // (without spamming glide scoops on every phrase entry or upward leap)
    if (b >= 0.6 && (s.lineEnd || i === n - 1) && s.beats >= 1.25) {
      out[i] = 'fall-b7'
    }
  }

  return out
}

/**
 * Converts a `NoteInflection` tag + continuous `bend` (`0..1`) into subtle microtonal
 * fallback Chimera pitch parameters for contexts where multi-knot melisma expansion
 * (the primary slow blues-bend path in `choir.js`) does not run (e.g. short notes < 0.26s).
 *
 * When `bend <= 0.08` or `durSec < 0.16`, returns `{ midiDelta: 0, pitch: [] }`.
 */
export function bendsForInflection(
  inflection: NoteInflection | null | undefined,
  bend: number,
  durSec = 0.5,
): { midiDelta: number; pitch: PitchBend[] } {
  const b = clamp01(bend, 0)
  if (!inflection || b <= 0.08 || durSec < 0.16) {
    return { midiDelta: 0, pitch: [] }
  }
  const scale = 0.35 + 0.65 * b

  if (inflection === 'scoop-3') {
    // Neutral blue third: subtle +35..+45c lift with microtonal scoop up from b3 (-35..-70c)
    const lift = round3(0.42 * scale)
    return {
      midiDelta: lift,
      pitch: [{ at: 'start', len: 0.45, max: 0.22, st: -round2(0.35 + 0.35 * b) }],
    }
  }

  if (inflection === 'cry-b5') {
    // Expressive blues cry on b5: light sharp entry bending down into target (-40..-80c)
    return {
      midiDelta: round3(0.1 * scale),
      pitch:
        durSec >= 0.3
          ? [
              { at: 'start', len: 0.28, max: 0.14, st: round2(0.18 + 0.2 * b) },
              { at: 'end', len: 0.46, max: 0.26, st: -round2(0.38 + 0.42 * b) },
            ]
          : [{ at: 'end', len: 0.48, max: 0.2, st: -round2(0.35 + 0.4 * b) }],
    }
  }

  if (inflection === 'fall-b7') {
    // Held note with subtle microtonal release fall-off (-38..-86c)
    return {
      midiDelta: 0,
      pitch: [{ at: 'end', len: 0.48, max: 0.28, st: -round2(0.38 + 0.48 * b) }],
    }
  }

  // 'slide-home': gentle microtonal scoop into cadential tonic (-35..-75c)
  return {
    midiDelta: 0,
    pitch: [{ at: 'start', len: 0.42, max: 0.24, st: -round2(0.35 + 0.4 * b) }],
  }
}

/**
 * Preserves call-and-response turnaround breathing space at the end of a phrase
 * (e.g. for `blues-8`, `blues-12`, or `aab` vocals so the band answers the call)
 * without altering total bar length.
 */
export function preserveTurnaroundSpace(phrase: Phrase, minRestBeats = 2): Phrase {
  if (phrase.rest >= minRestBeats || phrase.notes.length === 0) return phrase
  const needed = minRestBeats - phrase.rest
  const notes = phrase.notes.map(([deg, b]): [number, number] => [deg, b])
  const last = notes.at(-1)!
  // Only borrow from the final sustained note if it keeps at least 0.5 beat to sing cleanly
  const spare = Math.max(0, last[1] - 0.5)
  const take = Math.min(needed, spare)
  if (take <= 1e-6) return phrase
  last[1] = Math.round((last[1] - take) * 4) / 4
  const actualTaken = phrase.notes.at(-1)![1] - last[1]
  return {
    ...phrase,
    notes,
    rest: Math.round((phrase.rest + actualTaken) * 4) / 4,
  }
}

/**
 * Writes an entire multi-line section over a `TwoVoiceGuide` honoring `motif`
 * (`free`, `aab`, `aabb`, `abab`, `riff`), `repeat` recitation freedom,
 * `departure`, and expressive blue-note `inflections` (`bend`).
 */
export function writeSectionWithMotif({
  syllables,
  lines: explicitLines,
  guide,
  mode,
  tonic,
  lowMidi,
  highMidi,
  random,
  closes = true,
  motif = 'free',
  repeat = 0,
  departure = 0,
  sprinkle = 1,
  pull = 1,
  ceiling = 2,
  span = 0,
  travel = 0,
  leap = 0,
  blue = 0,
  bend,
  push = 0,
}: {
  syllables?: readonly TimedSyllable[]
  lines?: readonly (readonly TimedSyllable[])[]
  guide: TwoVoiceGuide
  mode: readonly number[]
  tonic: number
  lowMidi: number
  highMidi: number
  random: () => number
  closes?: boolean
  motif?: MotifId
  repeat?: number
  departure?: number
  sprinkle?: number
  pull?: number
  ceiling?: number
  span?: number
  travel?: number
  leap?: number
  blue?: number
  /** Expressive blue-note bend intensity (0..1); defaults to `blue` when omitted. */
  bend?: number
  push?: number
}): {
  lines: number[][]
  midi: number[]
  inflections: (NoteInflection | null)[]
} {
  const lineGroups = explicitLines
    ? explicitLines.map((l) => [...l])
    : splitSyllablesByLine(syllables ?? [])
  const writtenLines: number[][] = []
  let fromMidi: number | undefined
  const effectiveBend = bend !== undefined ? clamp01(bend) : clamp01(blue)

  for (let i = 0; i < lineGroups.length; i++) {
    const line = lineGroups[i]!
    if (line.length === 0) {
      writtenLines.push([])
      continue
    }
    const { anchorMidi, anchorWeight } = motifAnchorForLine({
      motif,
      lineIndex: i,
      writtenLines,
      targetCount: line.length,
      repeat,
      departure,
    })
    const lineMidi = writeOverGuideChromatic({
      syllables: line,
      guide,
      mode,
      tonic,
      lowMidi,
      highMidi,
      random,
      fromMidi,
      closes: closes && i === lineGroups.length - 1,
      ...(anchorMidi ? { anchorMidi, anchorWeight } : {}),
      sprinkle,
      pull,
      ceiling,
      span,
      travel,
      leap,
      blue: Math.max(clamp01(blue), effectiveBend),
      push,
      repeat,
      departure,
    })
    writtenLines.push(lineMidi)
    fromMidi = lineMidi.at(-1) ?? fromMidi
  }

  const flatSyllables = lineGroups.flat()
  const flatMidi = writtenLines.flat()
  const inflections = inflectMelody({
    midi: flatMidi,
    syllables: flatSyllables,
    guide,
    tonic,
    bend: effectiveBend,
  })
  return { lines: writtenLines, midi: flatMidi, inflections }
}
