// Cyclic chord patterns, bar-grid harmonic pace (`chordPace`), independent
// pattern-breaking (`departure`), and chord density (`voicing`).
//
// Legacy guides place chords wherever the words lean and walk a Markov chain
// through all seven degrees. Simple music — Delta blues, children's songs,
// folk shuffles, modal vamps, modern four-chord pop — holds chords on a steady
// bar grid and cycles a tight 1-, 2-, 3-, or 4-chord template. Breaking that
// cycle (`departure`) and thickening the chords (`voicing`) are independent
// axes: blues has low departure and medium voicing (I7–IV7–V7), nursery songs
// have zero departure and zero voicing (bare I–V triads), and jazz pushes both
// high (ii7–V7–Imaj7 with tritone subs and 9ths).

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  chromaticSteps,
  extensionSeventh,
  homeQuality,
  mod12,
  type ChromaticSpec,
} from './chromatic.js'
import {
  changePoints,
  type ChordExtension,
  type ChordFunction,
  type ChordQuality,
  type ChromaticFlavor,
  type Ending,
  type TimedSyllable,
} from './guide.js'
import { modeHomeQuality, scaleOf, type ModeName } from './scale.js'
import { wrongness } from './wrongness.js'

/** Discrete cyclic harmonic pattern for a Song (or an explicit region override). */
export type PatternId =
  | 'free'
  | 'drone'
  | 'shuttle'
  | 'folk'
  | 'blues-8'
  | 'blues-12'
  | 'pop-4'
  | 'jazz'
  | 'chromatic'
  | 'andalusian'
  | 'canon'
  | 'ostinato'

/** Ordered list of all supported cyclic pattern ids. */
export const patternIds: readonly PatternId[] = [
  'free',
  'drone',
  'shuttle',
  'folk',
  'blues-8',
  'blues-12',
  'pop-4',
  'jazz',
  'chromatic',
  'andalusian',
  'canon',
  'ostinato',
]

/** Fallback autonomous per-Song weights matching the active `pattern.md` records (0..10 scale). */
export const defaultPatternWeights: Readonly<Record<PatternId, number>> = {
  free: 10,
  'pop-4': 4,
  folk: 3,
  shuttle: 3,
  andalusian: 3,
  ostinato: 3,
  drone: 2,
  jazz: 2,
  canon: 2,
  'blues-8': 1,
  'blues-12': 1,
  chromatic: 1,
}

export type CompositionRecordState = 'draft' | 'active' | 'retired'

/** A harmonic Pattern as its arkku record (`pattern.md`) says it is. */
export type PatternRecord = {
  pattern: PatternId
  slug: string
  title: string
  text: string
  state: CompositionRecordState
  weight: number
  dir: string
}

/** Where the Pattern records live: a folder each beside this package's code. */
export const patternsHome = fileURLToPath(new URL('../patterns/', import.meta.url))

function parseSimpleRecord(text: string, dir: string, what: string) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error(`${dir}: ${what} record begins with frontmatter`)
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
    throw new Error(`${dir}: unknown ${what} state "${fields.state}"`)
  }
  const body = text.slice(match[0].length)
  const title = /^# (.+)$/m.exec(body)?.[1]?.trim() ?? fields.slug ?? ''
  const words = body.replace(/^# .+$/m, '').trim()
  return { slug: fields.slug ?? '', title, text: words, state, weight }
}

/** Every Pattern record in `home`, ordered by slug. */
export function readPatterns(home = patternsHome): PatternRecord[] {
  const found: PatternRecord[] = []
  if (!existsSync(home)) return found
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    const dir = join(home, entry.name)
    const file = join(dir, 'pattern.md')
    if (!entry.isDirectory() || !existsSync(file)) continue
    const parsed = parseSimpleRecord(readFileSync(file, 'utf8'), dir, 'a Pattern')
    if (parsed.slug !== entry.name) throw new Error(`${dir}: a Pattern's slug must match its folder "${entry.name}"`)
    if (!(patternIds as readonly string[]).includes(entry.name)) {
      if (parsed.state === 'active') throw new Error(`${dir}: unknown active Pattern "${entry.name}"`)
      continue
    }
    found.push({ ...parsed, pattern: entry.name as PatternId, dir })
  }
  return found.sort((a, b) => a.slug.localeCompare(b.slug))
}

/** Active draw weights read from `patterns/<slug>/pattern.md` (falling back to defaults if absent). */
export function patternWeightsFromRecords(home = patternsHome): Record<PatternId, number> {
  const records = readPatterns(home)
  if (records.length === 0) return { ...defaultPatternWeights }
  const out = Object.fromEntries(patternIds.map((id) => [id, 0])) as Record<PatternId, number>
  for (const r of records) {
    if (r.state === 'active') out[r.pattern] = r.weight
  }
  return out
}

/**
 * Mode-aware weight multipliers so cyclic patterns land naturally on compatible scales
 * (e.g. blues cycles on blues/mixolydian/dorian, drone/shuttle on modal/hijaz/hirajoshi,
 * and free/drone/chromatic on symmetric whole-tone/octatonic/chromatic scales).
 */
export function modePatternWeights(
  mode?: ModeName,
  base: Partial<Record<PatternId, number>> = defaultPatternWeights,
): Record<PatternId, number> {
  const out = Object.fromEntries(patternIds.map((id) => [id, Math.max(0, base[id] ?? 0)])) as Record<PatternId, number>
  if (!mode) return out
  const scale = (id: PatternId, factor: number) => {
    out[id] = Math.round(out[id] * factor * 100) / 100
  }
  switch (mode) {
    case 'blues':
    case 'major-blues':
      scale('blues-8', 3)
      scale('blues-12', 3)
      scale('shuttle', 1.4)
      scale('chromatic', 0)
      scale('canon', 0)
      break
    case 'mixolydian':
    case 'dorian':
      scale('blues-8', 1.5)
      scale('blues-12', 1.5)
      scale('shuttle', 1.4)
      scale('drone', 1.4)
      scale('jazz', 1.5)
      scale('ostinato', 1.6)
      scale('andalusian', 1.3)
      scale('canon', 1.2)
      break
    case 'aeolian':
    case 'harmonic':
      scale('andalusian', 2.2)
      scale('canon', 1.5)
      scale('ostinato', 1.4)
      break
    case 'ionian':
    case 'major-pentatonic':
    case 'lydian':
      scale('pop-4', 1.4)
      scale('folk', 1.4)
      scale('canon', 1.9)
      scale('ostinato', 1.2)
      scale('andalusian', 0.4)
      scale('chromatic', 0)
      break
    case 'melodic':
    case 'lydian-dominant':
      scale('jazz', 2.4)
      scale('ostinato', 1.3)
      break
    case 'phrygian':
    case 'phrygian-dominant':
    case 'hungarian-minor':
    case 'hirajoshi':
      scale('drone', 2.4)
      scale('shuttle', 1.5)
      scale('andalusian', 2.6)
      scale('ostinato', 1.8)
      scale('blues-8', 0)
      scale('blues-12', 0)
      scale('jazz', 0)
      scale('canon', 0.3)
      break
    case 'whole-tone':
    case 'octatonic':
    case 'chromatic':
      scale('pop-4', 0)
      scale('folk', 0)
      scale('blues-8', 0)
      scale('blues-12', 0)
      scale('jazz', 0)
      scale('andalusian', 0)
      scale('canon', 0)
      scale('drone', 1.8)
      scale('ostinato', 1.6)
      scale('chromatic', 6)
      break
    default:
      break
  }
  return out
}

/** Deterministically draws a Song's harmonic pattern by weight from active `pattern.md` records and optional mode. */
export function choosePattern(
  song: string | number | bigint,
  {
    mode,
    weights,
    random = wrongness(`pattern:${song}`),
  }: {
    mode?: ModeName
    weights?: Partial<Record<PatternId, number>>
    random?: () => number
  } = {},
): PatternId {
  const effective = modePatternWeights(mode, weights ?? patternWeightsFromRecords())
  const weighted = patternIds
    .map((pattern) => ({ pattern, weight: effective[pattern] ?? 0 }))
    .filter(({ weight }) => Number.isFinite(weight) && weight > 0)
  if (weighted.length === 0) return 'free'
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let left = random() * total
  return weighted.find((item) => (left -= item.weight) < 0)?.pattern ?? weighted.at(-1)!.pattern
}

/**
 * Nudges a part's progression parameters into a chosen cyclic pattern's natural pocket
 * without clobbering Tide nuance (ensuring `chordPace` stays on the bar grid rather than 0.95 word-stress).
 */
export function applyPatternPocket<
  P extends { pattern?: PatternId; chordPace?: number; departure?: number; voicing?: number; grounding?: number },
>(prog: P, pattern: PatternId): P {
  if (pattern === 'free') return prog
  const paceCap = Math.min(0.8, defaultChordPaceFor(pattern) + 0.12)
  const next: P = {
    ...prog,
    pattern,
    chordPace: Math.min(prog.chordPace ?? defaultChordPaceFor(pattern), paceCap),
  }
  if (pattern === 'drone' || pattern === 'ostinato') {
    next.departure = Math.min(prog.departure ?? 0.05, pattern === 'ostinato' ? 0.2 : 0.15)
    next.grounding = Math.max(prog.grounding ?? 0, 0.85)
  } else if (pattern === 'shuttle' || pattern === 'folk' || pattern === 'andalusian') {
    next.departure = Math.min(prog.departure ?? 0.1, 0.25)
    next.grounding = Math.max(prog.grounding ?? 0, 0.8)
  } else if (pattern === 'blues-8' || pattern === 'blues-12') {
    next.departure = Math.min(prog.departure ?? 0.1, 0.25)
    next.voicing = Math.max(prog.voicing ?? 0, 0.45)
    next.grounding = Math.max(prog.grounding ?? 0, 0.85)
  } else if (pattern === 'pop-4' || pattern === 'canon') {
    next.departure = Math.min(prog.departure ?? 0.1, 0.25)
    next.grounding = Math.max(prog.grounding ?? 0, 0.78)
  } else if (pattern === 'jazz') {
    next.departure = Math.max(prog.departure ?? 0, 0.55)
    next.voicing = Math.max(prog.voicing ?? 0, 0.75)
  }
  return next
}

/** Dramatic role of a section inside a Song so bridges & pre-choruses lift within the same musical world. */
export type SectionRole = 'main' | 'bridge' | 'pre-chorus'

const clamp01 = (x: number | undefined, fallback = 0) =>
  Math.max(0, Math.min(1, Number.isFinite(x) ? x! : fallback))

/** Natural default `chordPace` when a pattern is active without an explicit `chordPace` value. */
export function defaultChordPaceFor(pattern: PatternId): number {
  switch (pattern) {
    case 'drone':
      return 0.1
    case 'ostinato':
      return 0.32
    case 'shuttle':
      return 0.35
    case 'folk':
      return 0.45
    case 'andalusian':
      return 0.48
    case 'blues-8':
    case 'blues-12':
    case 'pop-4':
    case 'canon':
      return 0.5
    case 'chromatic':
      return 0.55
    case 'jazz':
      return 0.72
    case 'free':
    default:
      return 0.95
  }
}

/** Natural default `voicing` when a pattern is active without an explicit `voicing` value. */
export function defaultVoicingFor(pattern: PatternId, mode: readonly number[]): number {
  if (pattern === 'blues-8' || pattern === 'blues-12' || modeHomeQuality(mode) === 'dominant') return 0.45
  if (pattern === 'jazz') return 0.75
  return 0
}

/**
 * Slot length in beats for a given `chordPace` (`0..1`), or `undefined` when
 * `chordPace >= 0.85` (meaning word-stress-driven `changePoints`).
 *
 * - `0.00 – 0.20`: 2–4 bars per chord (drone, slow Delta blues, ambient vamp)
 * - `0.20 – 0.45`: 2 bars per chord (slow blues, folk, lullaby)
 * - `0.45 – 0.70`: 1 bar per chord (8/12-bar blues, children's songs, pop)
 * - `0.70 – 0.85`: half-bar (2 beats) per chord (brisk jazz, cadences)
 * - `0.85 – 1.00`: word-driven (`changePoints`)
 */
export function slotBeatsForPace(
  chordPace: number,
  {
    pattern = 'free',
    beats,
    beatsPerBar = 4,
  }: { pattern?: PatternId; beats: number; beatsPerBar?: number },
): number | undefined {
  const p = clamp01(chordPace, 0.95)
  if (p >= 0.85) return undefined
  if (p < 0.2) {
    // Allow 4-bar holds on drones or long (>= 8-bar) sections; 2-bar holds on shorter ones
    if (pattern === 'drone' || (p < 0.12 && beats >= beatsPerBar * 8)) return beatsPerBar * 4
    return beatsPerBar * 2
  }
  if (p < 0.45) return beatsPerBar * 2
  if (p < 0.7) return beatsPerBar
  return Math.max(1, beatsPerBar / 2)
}

/**
 * Computes chord change points for a section: locks onto a steady bar grid
 * whenever `pattern !== 'free'` or `chordPace < 0.85`, and delegates directly
 * to legacy word-stress `changePoints()` otherwise.
 */
export function patternChangePoints({
  syllables,
  beats,
  bpm,
  pattern = 'free',
  chordPace,
  beatsPerBar = 4,
}: {
  syllables: readonly TimedSyllable[]
  beats: number
  bpm: number
  pattern?: PatternId
  chordPace?: number
  beatsPerBar?: number
}): number[] {
  const effectivePace = chordPace !== undefined ? clamp01(chordPace) : defaultChordPaceFor(pattern)
  if (pattern === 'free' && (chordPace === undefined || effectivePace >= 0.85)) {
    return changePoints(syllables, beats, bpm)
  }
  const slot = slotBeatsForPace(effectivePace, { pattern, beats, beatsPerBar })
  if (slot === undefined) return changePoints(syllables, beats, bpm)
  if (beats <= slot * 1.25) return [0]

  const points: number[] = [0]
  for (let t = slot; t < beats - 1e-6; t += slot) {
    // Avoid creating a tiny stub chord at the end of a section; fold slivers into the previous chord
    if (beats - t < slot * 0.45) break
    points.push(Math.round(t * 4) / 4)
  }
  return points
}

type TemplateStep = {
  /** Semitone root offset from Song tonic (0..11). */
  semitone: number
  quality: ChordQuality
  function: ChordFunction
  grounded?: boolean
  /** Optional default extension (e.g. blues `7` or jazz `maj7`/`min7`/`m7b5`) before `applyVoicing`. */
  extension?: ChordExtension
  leadClass?: number
}

const makeSpec = (step: TemplateStep): ChromaticSpec => ({
  semitone: mod12(step.semitone),
  quality: step.quality,
  ...(step.extension ? { extension: step.extension } : {}),
  center: 0,
  function: step.function,
  ...(step.leadClass !== undefined ? { leadClass: mod12(step.leadClass) } : {}),
  ...(step.grounded ? { grounded: true } : {}),
})

/** Proportional sampling of a 12-slot or 8-slot form onto any bar count `count`. */
function mapFormToCount(form: readonly TemplateStep[], count: number): ChromaticSpec[] {
  if (count <= 0) return []
  if (count === 1) return [makeSpec(form[0]!)]
  if (count === form.length) return form.map(makeSpec)
  if (count > form.length) {
    return Array.from({ length: count }, (_, i) => makeSpec(form[i % form.length]!))
  }
  // Compress proportionally while preserving opening (0) and final turnaround/cadence (last)
  return Array.from({ length: count }, (_, i) => {
    const idx = Math.min(form.length - 1, Math.round((i / (count - 1)) * (form.length - 1)))
    return makeSpec(form[idx]!)
  })
}

/**
 * Generates a cyclic chord progression (`ChromaticSpec[]`) for `pattern` over
 * `count` slots, respecting `mode` character (major, minor, dominant/blues,
 * Dorian, Phrygian/Phrygian-dominant, whole-tone), `ending`, and `role`
 * (`bridge` / `pre-chorus` stay inside the same Song world with a natural lift).
 */
export function patternSpecs({
  pattern,
  count,
  ending,
  mode,
  departure = 0,
  voicing,
  role = 'main',
  chromaticFlavor = 'approach',
  random,
}: {
  pattern: Exclude<PatternId, 'free'>
  count: number
  ending: Ending
  mode: readonly number[]
  departure?: number
  voicing?: number
  role?: SectionRole
  chromaticFlavor?: ChromaticFlavor
  random: () => number
}): ChromaticSpec[] {
  if (count <= 0) return []
  const dep = clamp01(departure, 0)
  const v = voicing !== undefined ? clamp01(voicing) : defaultVoicingFor(pattern, mode)
  const hq = modeHomeQuality(mode)
  const isMinor = homeQuality(mode) === 'minor'
  const isAug = hq === 'augmented'
  const isDomHome = hq === 'dominant'
  const hasFlat2 = mode.includes(1)
  const hasNatural6 = mode.includes(9)
  const hasFlat7 = mode.includes(10)
  const homeQ: ChordQuality = isAug ? 'augmented' : isMinor ? 'minor' : 'major'
  const tonic: TemplateStep = { semitone: 0, quality: homeQ, function: 'home', grounded: true }
  const subdom: TemplateStep = { semitone: 5, quality: isAug ? 'augmented' : isMinor ? 'minor' : 'major', function: 'away' }
  const dom: TemplateStep = { semitone: 7, quality: isAug ? 'augmented' : 'major', function: 'tension', grounded: true }
  const minorDom: TemplateStep = { semitone: 7, quality: isMinor && !mode.includes(11) ? 'minor' : 'major', function: 'tension' }

  if (pattern === 'chromatic') {
    const specs = chromaticSteps(count, ending, mode, random, chromaticFlavor)
    return applyVoicing(specs, { mode, voicing: v, pattern, random })
  }

  let specs: ChromaticSpec[]

  if (pattern === 'drone') {
    const neighbour: TemplateStep = hasFlat2
      ? { semitone: 1, quality: 'major', function: 'away' }
      : isMinor
        ? { semitone: 10, quality: 'major', function: 'away' }
        : hasFlat7
          ? { semitone: 10, quality: 'major', function: 'away' }
          : { semitone: 5, quality: homeQ, function: 'away' }
    specs = Array.from({ length: count }, (_, i) => {
      if ((role === 'bridge' || role === 'pre-chorus') && count >= 2 && i >= count - 2) {
        return makeSpec(i === count - 1 && role === 'pre-chorus' ? dom : neighbour)
      }
      if (dep > 0.35 && count >= 4 && i === Math.floor(count * 0.65)) {
        return makeSpec(neighbour)
      }
      return makeSpec(tonic)
    })
  } else if (pattern === 'shuttle') {
    // 2-chord oscillation tailored naturally to the mode
    let away: TemplateStep
    if (hasFlat2) {
      // Phrygian / Phrygian-dominant iconic I <-> bII shuttle
      away = { semitone: 1, quality: 'major', function: 'away' }
    } else if (isMinor && hasNatural6) {
      // Dorian iconic i <-> IV shuttle (Am <-> D)
      away = { semitone: 5, quality: 'major', function: 'away' }
    } else if (isMinor) {
      // Aeolian / minor-pentatonic / hirajoshi: i <-> bVII or i <-> iv
      away = random() < 0.55 ? { semitone: 10, quality: 'major', function: 'away' } : subdom
    } else if (hasFlat7 && !isDomHome) {
      // Mixolydian: I <-> bVII or I <-> IV
      away = random() < 0.55 ? { semitone: 10, quality: 'major', function: 'away' } : subdom
    } else {
      // Major / Major-pentatonic (e.g. Hämä-hämä-häkki): I <-> V
      away = dom
    }

    if (role === 'bridge' || role === 'pre-chorus') {
      const bridgeLoop: TemplateStep[] = isMinor
        ? [{ semitone: 8, quality: 'major', function: 'away' }, dom]
        : [subdom, dom]
      specs = Array.from({ length: count }, (_, i) => {
        if (ending === 'full' && i === count - 1) return makeSpec(tonic)
        return makeSpec(bridgeLoop[i % bridgeLoop.length]!)
      })
    } else {
      specs = Array.from({ length: count }, (_, i) => {
        if (i === 0) return makeSpec(tonic)
        if (ending === 'full' && i === count - 1) return makeSpec(tonic)
        if (ending === 'half' && i === count - 1) return makeSpec(away)
        return makeSpec(i % 2 === 0 ? tonic : away)
      })
    }
  } else if (pattern === 'folk') {
    const cycle: TemplateStep[] = hasFlat2
      ? [tonic, subdom, { semitone: 1, quality: 'major', function: 'tension' }, tonic]
      : isMinor
        ? random() < 0.5
          ? [tonic, subdom, tonic, dom]
          : [tonic, { semitone: 10, quality: 'major', function: 'away' }, { semitone: 8, quality: 'major', function: 'away' }, dom]
        : [tonic, subdom, tonic, dom]
    specs = Array.from({ length: count }, (_, i) => {
      if (role === 'pre-chorus' && i === count - 1) return makeSpec(dom)
      if (role === 'bridge' && count >= 4 && i === count - 2) return makeSpec(subdom)
      if (role === 'bridge' && i === count - 1) return makeSpec(ending === 'full' ? tonic : dom)
      if (ending === 'full' && i === count - 1) return makeSpec(tonic)
      if (ending === 'full' && count >= 3 && i === count - 2) return makeSpec(dom)
      if (ending === 'half' && i === count - 1) return makeSpec(dom)
      return makeSpec(cycle[i % cycle.length]!)
    })
  } else if (pattern === 'blues-8') {
    const bI: TemplateStep = { semitone: 0, quality: isMinor ? 'minor' : 'major', function: 'home', grounded: true }
    const bIV: TemplateStep = { semitone: 5, quality: isMinor ? 'minor' : 'major', function: 'away', grounded: true }
    const bV: TemplateStep = { semitone: 7, quality: 'major', function: 'tension', grounded: true }
    const bVI: TemplateStep = { semitone: 8, quality: 'major', function: 'away', grounded: true }
    const form: TemplateStep[] =
      role === 'bridge' || role === 'pre-chorus'
        ? [bIV, bIV, bI, bI, bIV, bIV, bV, ending === 'full' ? bI : bV]
        : isMinor
          ? [bI, bI, bIV, bIV, bI, bVI, bV, ending === 'full' ? bI : bV]
          : [bI, bI, bIV, bIV, bI, bV, bIV, ending === 'full' ? bI : bV]
    specs = mapFormToCount(form, count)
  } else if (pattern === 'blues-12') {
    const bI: TemplateStep = { semitone: 0, quality: isMinor ? 'minor' : 'major', function: 'home', grounded: true }
    const bIV: TemplateStep = { semitone: 5, quality: isMinor ? 'minor' : 'major', function: 'away', grounded: true }
    const bV: TemplateStep = { semitone: 7, quality: 'major', function: 'tension', grounded: true }
    const bVI: TemplateStep = { semitone: 8, quality: 'major', function: 'away', grounded: true }
    const form: TemplateStep[] =
      role === 'bridge' || role === 'pre-chorus'
        ? [bIV, bIV, bI, bI, bIV, bIV, bV, ending === 'full' ? bI : bV]
        : isMinor
          ? [bI, bI, bI, bI, bIV, bIV, bI, bI, bVI, bV, bI, ending === 'full' ? bI : bV]
          : [bI, bI, bI, bI, bIV, bIV, bI, bI, bV, bIV, bI, ending === 'full' ? bI : bV]
    specs = mapFormToCount(form, count)
  } else if (pattern === 'pop-4') {
    const majorLoops: readonly TemplateStep[][] = [
      [tonic, dom, { semitone: 9, quality: 'minor', function: 'away' }, subdom], // I - V - vi - IV
      [tonic, { semitone: 9, quality: 'minor', function: 'away' }, subdom, dom], // I - vi - IV - V
      [{ semitone: 9, quality: 'minor', function: 'away' }, subdom, tonic, dom], // vi - IV - I - V
    ]
    const minorLoops: readonly TemplateStep[][] = [
      [tonic, { semitone: 8, quality: 'major', function: 'away' }, { semitone: 3, quality: 'major', function: 'away' }, { semitone: 10, quality: 'major', function: 'away' }], // i - bVI - bIII - bVII
      [tonic, { semitone: 10, quality: 'major', function: 'away' }, { semitone: 8, quality: 'major', function: 'away' }, dom], // i - bVII - bVI - V
      [tonic, subdom, { semitone: 8, quality: 'major', function: 'away' }, minorDom], // i - iv - bVI - v/V
    ]
    const bridgeLoop: TemplateStep[] = isMinor
      ? [{ semitone: 8, quality: 'major', function: 'away' }, { semitone: 10, quality: 'major', function: 'away' }, subdom, dom]
      : [subdom, dom, { semitone: 9, quality: 'minor', function: 'away' }, dom]
    const pool = isMinor ? minorLoops : majorLoops
    const chosen = role === 'bridge' || role === 'pre-chorus' ? bridgeLoop : pool[Math.floor(random() * pool.length)]!
    specs = Array.from({ length: count }, (_, i) => {
      if (ending === 'full' && i === count - 1) return makeSpec(tonic)
      if (role === 'pre-chorus' && i === count - 1) return makeSpec(dom)
      return makeSpec(chosen[i % chosen.length]!)
    })
  } else if (pattern === 'andalusian') {
    // Iconic descending tetrachord lament: i - bVII - bVI - V (or Phrygian bII turn in bridge)
    const bVII: TemplateStep = { semitone: 10, quality: 'major', function: 'away', grounded: true }
    const bVI: TemplateStep = { semitone: 8, quality: 'major', function: 'away', grounded: true }
    const phrygII: TemplateStep = { semitone: 1, quality: 'major', function: 'tension', grounded: true }
    const cycle: TemplateStep[] = hasFlat2
      ? [tonic, bVII, bVI, phrygII]
      : [tonic, bVII, bVI, dom]
    const bridgeCycle: TemplateStep[] = [subdom, bVI, bVII, dom]
    const chosen = role === 'bridge' || role === 'pre-chorus' ? bridgeCycle : cycle
    specs = Array.from({ length: count }, (_, i) => {
      if (ending === 'full' && i === count - 1) return makeSpec(tonic)
      if (ending === 'half' && i === count - 1) return makeSpec(dom)
      if (role === 'pre-chorus' && i === count - 1) return makeSpec(dom)
      return makeSpec(chosen[i % chosen.length]!)
    })
  } else if (pattern === 'canon') {
    // Pachelbel / Baroque contrapuntal 8-step cycle
    const majorCanon: TemplateStep[] = [
      tonic,
      dom,
      { semitone: 9, quality: 'minor', function: 'away', grounded: true },
      { semitone: 4, quality: 'minor', function: 'away', grounded: true },
      subdom,
      tonic,
      subdom,
      dom,
    ]
    const minorCanon: TemplateStep[] = [
      tonic,
      { semitone: 10, quality: 'major', function: 'away', grounded: true },
      { semitone: 8, quality: 'major', function: 'away', grounded: true },
      { semitone: 3, quality: 'major', function: 'away', grounded: true },
      subdom,
      tonic,
      subdom,
      dom,
    ]
    const bridgeCanon: TemplateStep[] = isMinor
      ? [subdom, dom, { semitone: 8, quality: 'major', function: 'away' }, { semitone: 3, quality: 'major', function: 'away' }, subdom, tonic, { semitone: 2, quality: 'diminished', function: 'away' }, dom]
      : [subdom, dom, { semitone: 9, quality: 'minor', function: 'away' }, { semitone: 4, quality: 'minor', function: 'away' }, subdom, tonic, { semitone: 2, quality: 'minor', function: 'away' }, dom]
    const form = role === 'bridge' || role === 'pre-chorus' ? bridgeCanon : isMinor ? minorCanon : majorCanon
    specs = mapFormToCount(form, count)
    if (ending === 'full' && specs.length > 0) specs[specs.length - 1] = makeSpec(tonic)
    else if ((ending === 'half' || role === 'pre-chorus') && specs.length > 0) specs[specs.length - 1] = makeSpec(dom)
  } else if (pattern === 'ostinato') {
    // Hypnotic 2-bar rhythmic pedal with shifting upper color (grounded bass anchor returning every other step)
    const colorA: TemplateStep = hasFlat2
      ? { semitone: 1, quality: 'major', function: 'away' }
      : isMinor && hasNatural6
        ? { semitone: 5, quality: 'major', function: 'away' }
        : isMinor
          ? { semitone: 8, quality: 'major', function: 'away' }
          : { semitone: 5, quality: homeQ, function: 'away' }
    const colorB: TemplateStep = isAug
      ? { semitone: 2, quality: 'augmented', function: 'away' }
      : isMinor
        ? { semitone: 10, quality: 'major', function: 'away' }
        : hasFlat7
          ? { semitone: 10, quality: 'major', function: 'away' }
          : { semitone: 9, quality: 'minor', function: 'away' }
    const cycle: TemplateStep[] = [tonic, colorA, tonic, colorB]
    const bridgeCycle: TemplateStep[] = [colorA, tonic, colorB, dom]
    const chosen = role === 'bridge' || role === 'pre-chorus' ? bridgeCycle : cycle
    specs = Array.from({ length: count }, (_, i) => {
      if (ending === 'full' && i === count - 1) return makeSpec(tonic)
      if ((ending === 'half' || role === 'pre-chorus') && i === count - 1) return makeSpec(dom)
      return makeSpec(chosen[i % chosen.length]!)
    })
  } else {
    // 'jazz': functional ii-V-I / turnaround cycles
    const majorJazz: TemplateStep[] = [
      { semitone: 2, quality: 'minor', function: 'away' },
      { semitone: 7, quality: 'major', function: 'tension', grounded: true },
      tonic,
      { semitone: 9, quality: 'major', function: 'tension' }, // VI7 turnaround into ii
    ]
    const minorJazz: TemplateStep[] = [
      { semitone: 2, quality: 'diminished', function: 'away' }, // iiø7
      { semitone: 7, quality: 'major', function: 'tension', grounded: true },
      tonic,
      { semitone: 5, quality: 'minor', function: 'away' },
    ]
    const bridgeJazz: TemplateStep[] = [
      { semitone: 5, quality: isMinor ? 'minor' : 'major', function: 'away' },
      { semitone: 10, quality: 'major', function: 'tension' }, // backdoor bVII7
      { semitone: 2, quality: isMinor ? 'diminished' : 'minor', function: 'away' },
      { semitone: 7, quality: 'major', function: 'tension', grounded: true },
    ]
    const cycle = role === 'bridge' || role === 'pre-chorus' ? bridgeJazz : isMinor ? minorJazz : majorJazz
    specs = Array.from({ length: count }, (_, i) => {
      if (i === 0 && role === 'main' && count >= 4 && random() < 0.35) return makeSpec(tonic)
      if (ending === 'full' && i === count - 1) return makeSpec(tonic)
      if (ending === 'full' && count >= 3 && i === count - 2) return makeSpec(dom)
      if (ending === 'half' && i === count - 1) return makeSpec(dom)
      return makeSpec(cycle[i % cycle.length]!)
    })
  }

  // Apply pattern-breaking substitutions (`departure`), then chord density (`voicing`) independently!
  specs = applyDeparture(specs, { pattern, mode, departure: dep, ending, random })
  specs = applyVoicing(specs, { mode, voicing: v, pattern, random })
  return specs
}

/**
 * Selectively breaks a cyclic pattern in musically idiomatic ways as
 * `departure` rises from `0` (strictly obey template) to `1` (jazz/classical
 * reharmonization: quick-four, secondary dominants, modal borrowing, tritone subs).
 */
export function applyDeparture(
  specs: readonly ChromaticSpec[],
  {
    pattern,
    mode,
    departure,
    ending,
    random,
  }: {
    pattern: PatternId
    mode: readonly number[]
    departure: number
    ending: Ending
    random: () => number
  },
): ChromaticSpec[] {
  const dep = clamp01(departure, 0)
  if (dep <= 0.15 || specs.length < 3) return specs.map((s) => ({ ...s }))
  const out = specs.map((s) => ({ ...s }))
  const isMinor = homeQuality(mode) === 'minor'

  // Pre-draw deterministic rolls so sweeping `departure` behaves smoothly
  const quickFourRoll = random()
  const secDomRoll = random()
  const borrowRoll = random()
  const tritoneRoll = random()
  const turnaroundRoll = random()

  // 1. Quick-four on bar 2 of blues-12 (`I -> IV -> I -> I`)
  if (pattern === 'blues-12' && out.length >= 6 && dep >= 0.25 && quickFourRoll < dep * 0.9) {
    if (out[0]!.semitone === 0 && out[1]!.semitone === 0 && out[2]!.semitone === 0) {
      out[1] = {
        ...out[1]!,
        semitone: 5,
        quality: isMinor ? 'minor' : 'major',
        function: 'away',
      }
    }
  }

  // 2. Blues turnaround (`ii -> V` replacing `V -> IV` at bars 9-10)
  if ((pattern === 'blues-12' || pattern === 'blues-8') && out.length >= 6 && dep >= 0.5 && turnaroundRoll < (dep - 0.35) * 1.1) {
    const idxV = out.length - 4
    const idxIV = out.length - 3
    if (out[idxV]?.semitone === 7 && out[idxIV]?.semitone === 5) {
      out[idxV] = { ...out[idxV]!, semitone: 2, quality: isMinor ? 'diminished' : 'minor', function: 'away' }
      out[idxIV] = { ...out[idxIV]!, semitone: 7, quality: 'major', function: 'tension', grounded: true }
    }
  }

  // 3. Secondary dominant approaching an interior non-tonic target (`V/target`)
  if (dep >= 0.45 && out.length >= 4 && secDomRoll < (dep - 0.3) * 1.1) {
    for (let i = 1; i < out.length - 2; i++) {
      const target = out[i + 1]!
      if (target.semitone !== 0 && out[i]!.semitone !== mod12(target.semitone + 7)) {
        const secRoot = mod12(target.semitone + 7)
        out[i] = {
          ...out[i]!,
          semitone: secRoot,
          quality: 'major',
          function: 'tension',
          leadClass: mod12(target.semitone - 1),
        }
        break
      }
    }
  }

  // 4. Modal borrowing (minor `iv` in major, or backdoor `bVII` before home)
  if (dep >= 0.55 && out.length >= 4 && !isMinor && borrowRoll < (dep - 0.4) * 0.9) {
    const idx = out.findIndex((s, i) => i > 0 && i < out.length - 1 && s.semitone === 5 && s.quality === 'major')
    if (idx >= 0) {
      out[idx] = { ...out[idx]!, quality: 'minor' }
    }
  }

  // 5. Tritone substitution (`bII -> I`) or backdoor (`bVII -> I`) on penultimate dominant cadence
  if (dep >= 0.65 && ending === 'full' && out.length >= 3 && tritoneRoll < (dep - 0.5) * 1.4) {
    const pen = out[out.length - 2]!
    const last = out[out.length - 1]!
    if (mod12(pen.semitone - last.center) === 7) {
      const subSemi = mod12(last.center + 1)
      out[out.length - 2] = {
        ...pen,
        semitone: subSemi,
        quality: 'major',
        function: 'tension',
        grounded: true,
        leadClass: mod12(subSemi + 10),
      }
    }
  }

  return out
}

/**
 * Controls chord density (`voicing: 0..1`) independently of pattern-breaking:
 * - `0.00 – 0.12`: pure bare triads (strips extensions)
 * - `0.15 – 0.55`: blues dominant 7ths (`I7/IV7/V7`) and dominant `V7`
 * - `0.55 – 0.80`: full jazz 7ths (`maj7`, `min7`, `7`, `m7b5`)
 * - `0.80 – 1.00`: lush 9ths (`9`, `maj9`, `min9`) and `6` color voicings
 */
export function applyVoicing(
  specs: readonly ChromaticSpec[],
  {
    mode,
    voicing,
    pattern = 'free',
    random,
  }: {
    mode: readonly number[]
    voicing: number
    pattern?: PatternId
    random: () => number
  },
): ChromaticSpec[] {
  const v = clamp01(voicing, 0)
  const out = specs.map((s) => ({ ...s }))
  if (v <= 0.12) {
    // Explicitly strip extensions so voicing = 0 ALWAYS means bare triads
    return out.map((s) => {
      const copy = { ...s }
      delete copy.extension
      return copy
    })
  }

  const hq = modeHomeQuality(mode)
  const isBluesy =
    pattern === 'blues-8' ||
    pattern === 'blues-12' ||
    hq === 'dominant' ||
    scaleOf(mode)?.family === 'hexatonic' ||
    (mode.includes(4) && mode.includes(10))

  const rolls = out.map(() => [random(), random()] as const)

  for (let i = 0; i < out.length; i++) {
    const spec = out[i]!
    const [r0, r1] = rolls[i]!
    const rel = mod12(spec.semitone - spec.center)
    let quality = spec.quality
    let extension = spec.extension

    if (quality === 'augmented') {
      // Whole-tone / augmented triads stay clean without clashing 7ths unless very high voicing
      out[i] = spec
      continue
    }

    if (quality === 'diminished') {
      if (v >= 0.35) extension = 'm7b5'
    } else if (rel === 7 || rel === 1 || spec.function === 'tension') {
      // Dominant V / bII / secondary dominants get 7th first, then 9th at high voicing
      if (rel === 7 && quality === 'minor' && v >= 0.4) quality = 'major'
      if (quality === 'major') {
        extension = v >= 0.82 && r0 < 0.55 ? '9' : '7'
      } else {
        extension = v >= 0.82 && r0 < 0.4 ? 'min9' : 'min7'
      }
    } else if (isBluesy && (rel === 0 || rel === 5 || rel === 8 || rel === 10)) {
      // Blues dominant I7 / IV7 (or minor blues i7 / iv7 / bVI7) cleanly at v >= 0.25
      if (v >= 0.25) {
        if (quality === 'major') {
          extension = v >= 0.85 && r0 < 0.45 ? '9' : '7'
        } else if (quality === 'minor') {
          extension = v >= 0.85 && r0 < 0.45 ? 'min9' : 'min7'
        }
      }
    } else if (v >= 0.52) {
      // Non-blues tonic / subdominant / mediants bloom into maj7/min7 at v >= 0.52, and 9ths at v >= 0.82
      if (quality === 'major') {
        if (rel === 10) extension = '7'
        else extension = v >= 0.82 && r0 < 0.45 ? 'maj9' : r1 > 0.82 ? '6' : 'maj7'
      } else if (quality === 'minor') {
        extension = v >= 0.82 && r0 < 0.45 ? 'min9' : r1 > 0.85 ? '6' : 'min7'
      }
    }

    const sev = extensionSeventh(extension)
    const leadClass = spec.leadClass ?? (sev !== undefined && v >= 0.25 ? mod12(spec.semitone + sev) : undefined)
    out[i] = {
      ...spec,
      quality,
      ...(extension ? { extension } : {}),
      ...(leadClass !== undefined ? { leadClass } : {}),
    }
  }
  return out
}
