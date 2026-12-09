// Shared 4-role Story-Arc & Part-Instance Parameter Resolver (`parts/lib/arc.ts`).
//
// Single source of truth consumed by BOTH Studio (`studio/lib/resolve.ts`) and
// Composer (`composer/lib/workbench.ts`) so what you sculpt and audition in
// Composer matches what Studio produces:
//
// 1. Song        — base mood, mode, tempo, and Tide-weighted musical parameters.
// 2. Arrangement — focused variation across Part instances (`instances[].parameters`
//                  and Track `blocks[]`) + optional automatic story-arc shaping
//                  on unauthored axes (gentle verse/chorus evolution, stronger
//                  chorus-vs-verse contrast, anti-cheese pattern/motif palettes).
// 3. Part        — receives ONLY its own directly resolved parameters.
// 4. Facets      — Perspective overrides (e.g. chromatic/tonicized/known harmony)
//                  take precedence on top for unexpected drastic changes.

import {
  applyPatternPocket,
  chooseMotif,
  choosePattern,
  modePatternWeights,
  modes,
  motifIds,
  motifWeightsFromRecords,
  patternIds,
  patternWeightsFromRecords,
  type ModeName,
  type MotifId,
  type PatternId,
  type Progression,
} from 'melody'
import type { Arrangement, Instance } from './arrangement.js'
import type { ParameterMap, WordMode } from './part.js'

/** Melodic parameters assigned to one Part instance. */
export type ArcMelody = {
  ceiling: number
  span: number
  travel: number
  bounce?: number
  leap?: number
  blue?: number
  swing?: number
  push?: number
  repeat?: number
  bend?: number
  motif?: MotifId
}

/** Choir harmony parameters assigned to one Part instance. */
export type ArcHarmony = {
  lift?: number
  tension?: number
}

/** Input descriptor for one Part instance in an Arrangement pass. */
export type ArcInstanceInput = {
  name?: string
  type: string
  words: WordMode
  parameters?: ParameterMap
  ending?: 'full' | 'half'
}

/** Resolved musical parameters directly assigned to one Part instance. */
export type ResolvedPartArc<H extends ArcHarmony = ArcHarmony> = {
  mode: ModeName
  ending: 'full' | 'half'
  melody: ArcMelody
  progression: Progression
  harmony: H
  wordiness?: number
  /** Keys explicitly authored on this Arrangement instance (`instance.parameters`). */
  explicitKeys: string[]
}

/** Declarative metadata for Part parameters editable in an Arrangement story arc. */
export type PartArcParamSpec = {
  key: string
  label: string
  group: 'form' | 'harmony' | 'melody' | 'choir'
  kind: 'number' | 'enum'
  min?: number
  max?: number
  step?: number
  options?: readonly string[]
  lo?: string
  hi?: string
  /** Whether a lower numeric value represents higher musical energy/height (e.g. `ceiling`: 0 = highest). */
  inverted?: boolean
}

export const partArcParamSpecs: readonly PartArcParamSpec[] = [
  { key: 'pattern', label: 'Pattern', group: 'form', kind: 'enum', options: patternIds },
  { key: 'motif', label: 'Motif', group: 'form', kind: 'enum', options: motifIds },
  { key: 'mode', label: 'Mode', group: 'form', kind: 'enum', options: Object.keys(modes) },
  { key: 'chordPace', label: 'Harmonic pace', group: 'harmony', kind: 'number', min: 0, max: 1, step: 0.05, lo: '2–4 bar holds', hi: 'word-stress' },
  { key: 'departure', label: 'Departure', group: 'harmony', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'strict cycle', hi: 'detours & subs' },
  { key: 'voicing', label: 'Voicing', group: 'harmony', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'bare triads', hi: '7ths & 9ths' },
  { key: 'grounding', label: 'Grounding', group: 'harmony', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'inversions', hi: 'root bass' },
  { key: 'clarity', label: 'Clarity', group: 'harmony', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'wandering', hi: 'I–IV–V' },
  { key: 'bounce', label: 'Bounce', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.02, lo: 'hymn (0)', hi: 'fanfare (1)' },
  { key: 'leap', label: 'Leap', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'stepwise', hi: 'triad leaps' },
  { key: 'repeat', label: 'Repeat', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'through-composed', hi: 'hooks' },
  { key: 'swing', label: 'Swing', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'straight', hi: 'triplet' },
  { key: 'push', label: 'Push', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'downbeats', hi: 'syncopated' },
  { key: 'bend', label: 'Bend', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: '12-TET', hi: 'blues bend' },
  { key: 'ceiling', label: 'Vocal height', group: 'melody', kind: 'number', min: 0, max: 6, step: 1, lo: 'top (0)', hi: 'low (6)', inverted: true },
  { key: 'wordiness', label: 'Wordiness', group: 'melody', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'sparse', hi: 'dense' },
  { key: 'lift', label: 'Choir lift', group: 'choir', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'below lead', hi: 'above lead' },
  { key: 'tension', label: 'Choir tension', group: 'choir', kind: 'number', min: 0, max: 1, step: 0.05, lo: 'triadic', hi: '7ths & shells' },
]

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const clamp01 = (x: number) => clamp(x, 0, 1)
const round2 = (x: number) => Math.round(x * 100) / 100

const numParam = (parameters: ParameterMap | undefined, key: string): number | undefined => {
  const v = parameters?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

const strParam = (parameters: ParameterMap | undefined, key: string): string | undefined => {
  const v = parameters?.[key]
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** How a section ends: the Arrangement's explicit ending if set, else full for a chorus/refrain/outro or the last section, else half. */
export const endingFor = (part: string, index: number, total: number, explicit?: 'full' | 'half'): 'full' | 'half' =>
  explicit ?? (part === 'chorus' || part === 'refrain' || part === 'outro' || index === total - 1 ? 'full' : 'half')

/** Layers explicit melody parameters from an Arrangement instance over a base `ArcMelody`. */
export function melodyFor<M extends ArcMelody>(base: M, parameters?: ParameterMap): M {
  if (!parameters) return base
  const bounce = numParam(parameters, 'bounce') ?? base.bounce
  const leap = numParam(parameters, 'leap') ?? base.leap
  const blue = numParam(parameters, 'blue') ?? base.blue
  const swing = numParam(parameters, 'swing') ?? base.swing
  const push = numParam(parameters, 'push') ?? base.push
  const repeat = numParam(parameters, 'repeat') ?? base.repeat
  const bend = numParam(parameters, 'bend') ?? base.bend
  const motif = (strParam(parameters, 'motif') as MotifId | undefined) ?? base.motif
  return {
    ...base,
    ceiling: numParam(parameters, 'ceiling') ?? base.ceiling,
    span: numParam(parameters, 'span') ?? base.span,
    travel: numParam(parameters, 'travel') ?? base.travel,
    ...(bounce !== undefined ? { bounce } : {}),
    ...(leap !== undefined ? { leap } : {}),
    ...(blue !== undefined ? { blue } : {}),
    ...(swing !== undefined ? { swing } : {}),
    ...(push !== undefined ? { push } : {}),
    ...(repeat !== undefined ? { repeat } : {}),
    ...(bend !== undefined ? { bend } : {}),
    ...(motif !== undefined ? { motif } : {}),
  }
}

/** Layers explicit harmonic overrides from an Arrangement instance over a base `Progression`. */
export function progressionFor(base: Progression, parameters?: ParameterMap): Progression {
  if (!parameters) return base
  const clarity = numParam(parameters, 'clarity')
  const grounding = numParam(parameters, 'grounding')
  const color = numParam(parameters, 'color')
  const chordPace = numParam(parameters, 'chordPace')
  const departure = numParam(parameters, 'departure')
  const voicing = numParam(parameters, 'voicing')
  const pattern = strParam(parameters, 'pattern') as PatternId | undefined
  if (
    clarity === undefined &&
    grounding === undefined &&
    color === undefined &&
    chordPace === undefined &&
    departure === undefined &&
    voicing === undefined &&
    pattern === undefined
  ) {
    return base
  }
  return {
    ...base,
    ...(clarity !== undefined ? { clarity } : {}),
    ...(grounding !== undefined ? { grounding } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(chordPace !== undefined ? { chordPace } : {}),
    ...(departure !== undefined ? { departure } : {}),
    ...(voicing !== undefined ? { voicing } : {}),
    ...(pattern !== undefined ? { pattern } : {}),
  }
}

/** Layers explicit choir harmony overrides (`lift`, `tension`) from an Arrangement instance over a base `ArcHarmony`. */
export function harmonyFor<H extends ArcHarmony>(base: H, parameters?: ParameterMap): H {
  if (!parameters) return base
  const lift = numParam(parameters, 'lift')
  const tension = numParam(parameters, 'tension')
  if (lift === undefined && tension === undefined) return base
  return {
    ...base,
    ...(lift !== undefined ? { lift } : {}),
    ...(tension !== undefined ? { tension } : {}),
  }
}

/**
 * Rolls complementary chorus and verse harmonic patterns from active `pattern.md` records.
 * Protects against "cheesefest on cheese island": a cyclic hook like `pop-4`, `blues-8`,
 * or `blues-12` never repeats identically across both verse and chorus.
 */
export function chooseSectionPatterns(song: string, mode: ModeName): { verse: PatternId; chorus: PatternId } {
  const chorus = choosePattern(`${song}:chorus`, { mode })
  const baseWeights = modePatternWeights(mode, patternWeightsFromRecords())
  const verseWeights: Record<PatternId, number> = { ...baseWeights }
  // Pop-4 strongly prefers choruses over storytelling verses
  verseWeights['pop-4'] = Math.round(verseWeights['pop-4'] * 0.2 * 100) / 100
  if (chorus !== 'free') {
    verseWeights[chorus] = 0
    verseWeights['pop-4'] = 0
  }
  const verse = choosePattern(`${song}:verse`, { mode, weights: verseWeights })
  return { verse, chorus }
}

/**
 * Rolls complementary chorus and verse melodic motifs from active `motif.md` records.
 * Choruses get stronger hook affinity (`abab`, `aabb`, `aab`), while verses lean toward
 * through-composed storytelling (`free`) or contrasting bar/riff shapes.
 */
export function chooseSectionMotifs(
  song: string,
  patterns: { verse: PatternId; chorus: PatternId },
): { verse: MotifId; chorus: MotifId } {
  const chorus = chooseMotif(`${song}:chorus`, { pattern: patterns.chorus })
  const base = motifWeightsFromRecords()
  const verseWeights: Record<MotifId, number> = {
    ...base,
    free: Math.round((base.free ?? 10) * 1.4 * 100) / 100,
    abab: Math.round((base.abab ?? 4) * 0.35 * 100) / 100,
  }
  if (chorus !== 'free') {
    verseWeights[chorus] = 0
  }
  const verse = chooseMotif(`${song}:verse`, { pattern: patterns.verse, weights: verseWeights })
  return { verse, chorus }
}

/** Applies `applyPatternPocket` without overriding fields explicitly pinned by the Arrangement. */
export function pocketUnpinned(prog: Progression, pattern: PatternId, explicit: ReadonlySet<string>): Progression {
  if (pattern === 'free') return { ...prog, pattern: 'free' }
  const pocketed = applyPatternPocket(prog, pattern)
  return {
    ...pocketed,
    ...(explicit.has('chordPace') ? { chordPace: prog.chordPace } : {}),
    ...(explicit.has('departure') ? { departure: prog.departure } : {}),
    ...(explicit.has('voicing') ? { voicing: prog.voicing } : {}),
    ...(explicit.has('grounding') ? { grounding: prog.grounding } : {}),
  }
}

/**
 * Resolves the 4-role musical parameters for every Part instance in order.
 * Shared by Studio (`studio/lib/resolve.ts`) and Composer (`composer/lib/workbench.ts`).
 */
export function resolvePartArc<H extends ArcHarmony>({
  song,
  moodMode,
  instances,
  baseFor,
  autoArc = true,
}: {
  song: string
  moodMode: ModeName
  instances: readonly ArcInstanceInput[]
  baseFor: (part: string) => {
    melody: ArcMelody
    progression: Progression
    harmony: H
    wordiness?: number
  }
  /** When true (default in Studio), applies gentle verse/chorus evolution & complementary pattern/motif rolls on unauthored axes. */
  autoArc?: boolean
}): ResolvedPartArc<H>[] {
  const isFinalChorusOf = (p: ArcInstanceInput, idx: number) =>
    p.name === 'final-chorus' || (p.type === 'verse' && idx === instances.length - 1 && p.ending === 'full')
  const isVerseFamilyOf = (p: ArcInstanceInput, idx: number) => p.type === 'verse' && !isFinalChorusOf(p, idx)

  const versePositions: number[] = []
  const chorusPositions: number[] = []
  for (let i = 0; i < instances.length; i++) {
    const p = instances[i]!
    if (isVerseFamilyOf(p, i)) versePositions.push(i)
    if (p.type === 'chorus') chorusPositions.push(i)
  }

  // Respect focused Arrangement curation: if the Arrangement explicitly authored `pattern`
  // or `motif` on any instance, do not inject surprise rolled patterns/motifs on unpinned parts.
  const arrangementCuratesPattern = instances.some((p) => p.parameters?.pattern !== undefined)
  const arrangementCuratesMotif = instances.some((p) => p.parameters?.motif !== undefined)

  const rolledPatterns = autoArc && !arrangementCuratesPattern ? chooseSectionPatterns(song, moodMode) : undefined
  const rolledMotifs =
    autoArc && !arrangementCuratesMotif
      ? chooseSectionMotifs(song, rolledPatterns ?? { verse: 'free', chorus: 'free' })
      : undefined

  const verseBaseCeiling = baseFor('verse').melody.ceiling

  return instances.map((p, s): ResolvedPartArc<H> => {
    const explicitKeys = Object.keys(p.parameters ?? {})
    const explicit = new Set(explicitKeys)
    const isFinal = isFinalChorusOf(p, s)
    const isVerse = isVerseFamilyOf(p, s)
    const isChorus = p.type === 'chorus'
    const isChorusFamily = isChorus || p.type === 'refrain' || p.type === 'outro'
    const isBridge = p.type === 'bridge'
    const bucket = isChorusFamily ? 'chorus' : isBridge ? 'bridge' : p.type

    const explicitMode = strParam(p.parameters, 'mode') as ModeName | undefined
    const mode: ModeName = explicitMode && explicitMode in modes ? explicitMode : moodMode
    const ending = endingFor(p.type, s, instances.length, p.ending)

    const songBase = baseFor(bucket)
    const songMelody = songBase.melody
    const songProgression = songBase.progression

    // Role 2a: Explicit Arrangement instance parameters layered over Song base
    let melody = melodyFor(songMelody, p.parameters)
    let progression = progressionFor(songProgression, p.parameters)
    const harmony = harmonyFor(songBase.harmony, p.parameters)
    const wordiness = numParam(p.parameters, 'wordiness') ?? songBase.wordiness

    // Role 2b: Optional automatic story-arc shaping on unpinned continuous axes
    const isSungWritten = p.words === 'written' && p.type !== 'flow'
    if (autoArc && isSungWritten) {
      const baseBounce = melody.bounce ?? 0.25
      const baseLeap = melody.leap ?? 0.25
      const baseClarity = progression.clarity ?? 0.5

      if (isVerse) {
        const vIdx = versePositions.indexOf(s)
        const vTotal = versePositions.length
        const vProg = vTotal > 1 ? vIdx / (vTotal - 1) : 0.5
        if (!explicit.has('ceiling')) {
          melody = { ...melody, ceiling: round2(clamp(melody.ceiling + (0.5 - vProg) * 1.0, 0, 6)) }
        }
        if (!explicit.has('bounce')) {
          melody = { ...melody, bounce: round2(clamp01(baseBounce - 0.08 + (vProg - 0.5) * 0.14)) }
        }
        if (!explicit.has('leap')) {
          melody = { ...melody, leap: round2(clamp01(baseLeap - 0.06 + (vProg - 0.5) * 0.12)) }
        }
      } else if (isChorus) {
        const cIdx = chorusPositions.indexOf(s)
        const cTotal = chorusPositions.length
        const cProg = cTotal > 1 ? cIdx / (cTotal - 1) : 0
        if (!explicit.has('ceiling')) {
          const targetCeil = Math.min(melody.ceiling, Math.max(0, verseBaseCeiling - 1.5)) - cProg * 0.5
          melody = { ...melody, ceiling: round2(clamp(targetCeil, 0, 6)) }
        }
        if (!explicit.has('bounce')) {
          melody = { ...melody, bounce: round2(clamp01(baseBounce + 0.14 + cProg * 0.08)) }
        }
        if (!explicit.has('leap')) {
          melody = { ...melody, leap: round2(clamp01(baseLeap + 0.12 + cProg * 0.08)) }
        }
        if (!explicit.has('clarity')) {
          progression = { ...progression, clarity: round2(clamp01(baseClarity + 0.12)) }
        }
      } else if (p.type === 'pre-chorus') {
        if (!explicit.has('bounce')) {
          melody = { ...melody, bounce: round2(clamp01(baseBounce + 0.06)) }
        }
        if (!explicit.has('leap')) {
          melody = { ...melody, leap: round2(clamp01(baseLeap + 0.05)) }
        }
      } else if (isFinal || p.type === 'outro') {
        if (!explicit.has('bounce')) {
          melody = { ...melody, bounce: round2(clamp01(baseBounce + 0.04)) }
        }
        if (!explicit.has('leap')) {
          melody = { ...melody, leap: round2(clamp01(baseLeap + 0.03)) }
        }
      } else if (p.type === 'refrain') {
        if (!explicit.has('bounce')) {
          melody = { ...melody, bounce: round2(clamp01(baseBounce + 0.1)) }
        }
        if (!explicit.has('leap')) {
          melody = { ...melody, leap: round2(clamp01(baseLeap + 0.08)) }
        }
      }
    }

    // Role 2c + Role 4: Resolve `pattern` per instance (Facets win when style !== 'roaming')
    const perspectiveForcedProgression = songProgression.style !== 'roaming'
    let resolvedPattern: PatternId
    if (perspectiveForcedProgression) {
      resolvedPattern = 'free'
    } else if (explicit.has('pattern') && progression.pattern) {
      resolvedPattern = progression.pattern
    } else if (songProgression.pattern && songProgression.pattern !== 'free') {
      resolvedPattern = songProgression.pattern
    } else if (rolledPatterns) {
      if (isChorus || p.type === 'refrain') resolvedPattern = rolledPatterns.chorus
      else if (isVerse) resolvedPattern = rolledPatterns.verse
      else if (isFinal) resolvedPattern = rolledPatterns.verse === 'drone' ? 'folk' : rolledPatterns.verse
      else resolvedPattern = 'free'
    } else {
      resolvedPattern = 'free'
    }
    progression = pocketUnpinned(progression, resolvedPattern, explicit)

    // Role 2d: Resolve `motif` per instance (sung written sections only)
    if (isSungWritten) {
      let resolvedMotif: MotifId
      if (explicit.has('motif') && melody.motif) {
        resolvedMotif = melody.motif
      } else if (songMelody.motif && songMelody.motif !== 'free') {
        resolvedMotif = songMelody.motif
      } else if (rolledMotifs) {
        if (isChorus || p.type === 'refrain') resolvedMotif = rolledMotifs.chorus
        else if (isVerse || isFinal) resolvedMotif = rolledMotifs.verse
        else resolvedMotif = 'free'
      } else {
        resolvedMotif = 'free'
      }
      melody = {
        ...melody,
        motif: resolvedMotif,
        ...(resolvedMotif !== 'free' && !explicit.has('repeat')
          ? { repeat: Math.max(melody.repeat ?? 0, 0.55) }
          : {}),
      }
    }

    return {
      mode,
      ending,
      melody,
      progression,
      harmony,
      ...(wordiness !== undefined ? { wordiness } : {}),
      explicitKeys,
    }
  })
}

const canonicalJson = (v: unknown) => {
  if (!v || typeof v !== 'object') return JSON.stringify(v ?? null)
  const keys = Object.keys(v as Record<string, unknown>).sort()
  return JSON.stringify(Object.fromEntries(keys.map((k) => [k, (v as Record<string, unknown>)[k]])))
}

const instanceSignature = (inst: Instance) =>
  `${inst.part}|${inst.ending ?? ''}|${inst.seconds ?? ''}|${canonicalJson(inst.parameters ?? {})}`

/**
 * Ensures that when two hearings of the same region name (e.g. `chorus` hearing 1 vs hearing 2)
 * diverge in either Part parameters or Track block parameters, their single-region blocks
 * receive distinct `key`s (`voice:chorus:h2`, `bed:chorus:h2`, `guide:chorus:h2`) so Studio's
 * timeline never silently replays hearing 1's takes/beds on hearing 2.
 * Leaves identical hearings' shared keys completely untouched.
 */
export function ensureDistinctHearingKeys(arrangement: Arrangement): Arrangement {
  if (!arrangement.blocks?.length) return arrangement

  // Track each hearing's Part signature by (name, hearing)
  const counts = new Map<string, number>()
  const firstSigByName = new Map<string, string>()
  const divergedHearings = new Set<string>()
  for (const inst of arrangement.instances) {
    const h = (counts.get(inst.name) ?? 0) + 1
    counts.set(inst.name, h)
    const sig = instanceSignature(inst)
    if (h === 1) firstSigByName.set(inst.name, sig)
    else if (sig !== firstSigByName.get(inst.name)) divergedHearings.add(`${inst.name}#${h}`)
  }

  // Also detect blocks sharing a key whose own gain/fade/parameters differ
  const firstBlockSigByKey = new Map<string, string>()
  const blockSig = (b: NonNullable<Arrangement['blocks']>[number]) =>
    `${b.gain ?? ''}|${b.fadeIn ?? ''}|${b.fadeOut ?? ''}|${canonicalJson(b.parameters ?? {})}`

  const existingKeys = new Set(arrangement.blocks.map((b) => b.key))
  let changed = false

  const blocks = arrangement.blocks.map((block) => {
    const hearing = block.from.hearing ?? 1
    const sameSingleRegion =
      block.from.region === block.to.region && (block.from.hearing ?? 1) === (block.to.hearing ?? 1)
    const sig = blockSig(block)
    const prevSig = firstBlockSigByKey.get(block.key)
    if (prevSig === undefined) {
      firstBlockSigByKey.set(block.key, sig)
      return block
    }
    const blockDiffers = sig !== prevSig
    const partDiffers = sameSingleRegion && divergedHearings.has(`${block.from.region}#${hearing}`)
    if (!blockDiffers && !partDiffers) return block

    let candidate = `${block.key}:h${hearing}`
    let suffix = 2
    while (existingKeys.has(candidate)) {
      candidate = `${block.key}:h${hearing}-${suffix++}`
    }
    existingKeys.add(candidate)
    changed = true
    return { ...block, key: candidate }
  })

  return changed ? { ...arrangement, blocks } : arrangement
}
