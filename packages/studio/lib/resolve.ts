// Four-role instance resolution for a Studio performance:
//
// 1. Song        — owns the overall mood, mode, tempo, and Tide-weighted base parameters.
// 2. Arrangement — owns the variation of a focused subset of parameters across part
//                  instances (explicitly in `arrangement.json` + story-arc shaping
//                  across verses, choruses, and endings so verses evolve gently,
//                  choruses lift across hearings, and chorus-vs-verse contrast is
//                  always stronger than within-type steps, with anti-cheese
//                  complementary `pattern` & `motif` palettes).
// 3. Part        — receives ONLY its own `ResolvedInstance` and turns those assigned
//                  parameters into music according to its purpose (never looking back
//                  into global Song settings).
// 4. Facets      — provide override capability for Perspectives so unexpected drastic
//                  changes (chromatic/tonicized/homecoming harmony, choir-in-the-verses,
//                  voice tones, humanness, language) take effect cleanly on top.

import {
  applyPatternPocket,
  chooseMotif,
  choosePattern,
  modes,
  motifWeightsFromRecords,
  patternWeightsFromRecords,
  modePatternWeights,
  type ModeName,
  type MotifId,
  type PatternId,
  type Progression,
} from 'melody'
import type { ParameterMap, Part as PartDef, WordMode } from 'parts'
import type { Melody, Settings, VoiceTone } from 'perspectives'
import type { Choir } from 'vocals'
import type { Iteration } from './compose.js'

type Harmony = Settings['harmony']

/** Input region handed to `perform()` from the Arrangement's timeline. */
export type PerformedPart = {
  /** Optional instance name from the Arrangement (`verse-1`, `chorus`, `final-chorus`, …). */
  name?: string
  type: string
  content: string
  index: number
  /** Word mode of the part (`written`, `spoken`, `none`, `silent`). Defaults from `type` when omitted. */
  words?: WordMode
  /** Part module instance when available, for custom phrases and durations. */
  part?: PartDef
  parameters?: ParameterMap
  /** Per-block voice overrides (`singers`, `breath`, `humanness`). */
  voice?: Readonly<Record<string, number | string>>
  ending?: 'full' | 'half'
  /** The region's resolved tempo: beats a minute, or null for free time. */
  tempo?: number | null
  /** Fixed duration in seconds, for a free-time region. */
  seconds?: number
}

/**
 * Self-contained musical specification directly assigned to one Part instance.
 * Every performer (`sing`, `bridge`, `flowLine`, `speakLine`, wordless/silent)
 * reads ONLY from its `ResolvedInstance` — never from global Song settings.
 */
export type ResolvedInstance = {
  region: number
  name?: string
  type: string
  part?: PartDef
  words: WordMode
  content: string
  index: number
  mode: ModeName
  tempo: number | null
  bpm: number
  seconds?: number
  ending: 'full' | 'half'
  melody: Melody
  progression: Progression
  harmony: Harmony
  singers: Choir
  humanness: number
  breath?: string
  voiceTone?: { lead?: VoiceTone; harmony?: VoiceTone }
  lang: 'en' | 'fi'
  bridge: {
    humming: number
    choir: boolean
    scat?: readonly string[]
  }
  extras: {
    bars?: number
    rate?: number
    pace?: number
    hype?: number
    seconds?: number
  }
  /** Canonical cache key encoding this instance's resolved musical parameters. */
  scope: string
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const clamp01 = (x: number) => clamp(x, 0, 1)
const round2 = (x: number) => Math.round(x * 100) / 100
const round3 = (x: number) => Math.round(x * 1000) / 1000

const numParam = (parameters: ParameterMap | undefined, key: string): number | undefined => {
  const v = parameters?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

const strParam = (parameters: ParameterMap | undefined, key: string): string | undefined => {
  const v = parameters?.[key]
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** Word mode fallback when a PerformedPart does not carry an explicit `words` or `part` object. */
export const wordModeOf = (p: PerformedPart): WordMode =>
  p.words ??
  p.part?.words ??
  (p.type === 'bridge' || p.type === 'interlude' ? 'none' : p.type === 'silence' ? 'silent' : p.type === 'spoken' ? 'spoken' : 'written')

/** How a section ends: the Arrangement's explicit ending if set, else full for a chorus/refrain/outro or the last section, else half. */
export const endingFor = (part: string, index: number, total: number, explicit?: 'full' | 'half'): 'full' | 'half' =>
  explicit ?? (part === 'chorus' || part === 'refrain' || part === 'outro' || index === total - 1 ? 'full' : 'half')

/** Layers explicit melody parameters from an Arrangement instance over a base `Melody`. */
export function melodyFor(base: Melody, parameters?: ParameterMap): Melody {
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
    // Never repeat the same cyclic pattern across both verse and chorus
    verseWeights[chorus] = 0
    // If chorus is already a strong cyclic hook, keep pop-4 completely off the verses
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
    // Avoid repeating the exact same structured hook across both verse and chorus
    verseWeights[chorus] = 0
  }
  const verse = chooseMotif(`${song}:verse`, { pattern: patterns.verse, weights: verseWeights })
  return { verse, chorus }
}

/** Applies `applyPatternPocket` without overriding fields explicitly pinned by the Arrangement. */
function pocketUnpinned(prog: Progression, pattern: PatternId, explicit: ReadonlySet<string>): Progression {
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

/** Encodes a resolved instance's musical parameters into a compact deterministic scope key. */
function resolvedScope(inst: {
  mode: ModeName
  bpm: number
  tempo: number | null
  ending: 'full' | 'half'
  melody: Melody
  progression: Progression
  singersCount: number
  breath?: string
  humanness: number
  moodMode: ModeName
  moodBpm: number
}): string {
  const tags: string[] = []
  if (inst.tempo === null) tags.push('bpm=free')
  else if (inst.bpm !== inst.moodBpm) tags.push(`bpm=${inst.bpm}`)
  if (inst.mode !== inst.moodMode) tags.push(`mode=${inst.mode}`)
  tags.push(`end=${inst.ending}`)
  if (inst.progression.pattern && inst.progression.pattern !== 'free') tags.push(`pat=${inst.progression.pattern}`)
  if (inst.melody.motif && inst.melody.motif !== 'free') tags.push(`mot=${inst.melody.motif}`)
  tags.push(`ceil=${round2(inst.melody.ceiling)}`)
  if (inst.melody.span !== undefined) tags.push(`span=${round2(inst.melody.span)}`)
  if (inst.melody.travel !== undefined) tags.push(`trv=${round2(inst.melody.travel)}`)
  if (inst.melody.bounce !== undefined) tags.push(`bnc=${round2(inst.melody.bounce)}`)
  if (inst.melody.leap !== undefined) tags.push(`lp=${round2(inst.melody.leap)}`)
  if (inst.melody.swing !== undefined) tags.push(`sw=${round2(inst.melody.swing)}`)
  if (inst.melody.push !== undefined) tags.push(`psh=${round2(inst.melody.push)}`)
  if (inst.melody.repeat !== undefined) tags.push(`rep=${round2(inst.melody.repeat)}`)
  if (inst.melody.bend !== undefined) tags.push(`bnd=${round2(inst.melody.bend)}`)
  if (inst.melody.blue !== undefined) tags.push(`blu=${round2(inst.melody.blue)}`)
  if (inst.progression.clarity !== undefined) tags.push(`clr=${round2(inst.progression.clarity)}`)
  if (inst.progression.chordPace !== undefined) tags.push(`cp=${round2(inst.progression.chordPace)}`)
  if (inst.progression.departure !== undefined) tags.push(`dep=${round2(inst.progression.departure)}`)
  if (inst.progression.voicing !== undefined) tags.push(`vc=${round2(inst.progression.voicing)}`)
  if (inst.progression.grounding !== undefined) tags.push(`gr=${round2(inst.progression.grounding)}`)
  if (inst.progression.color !== undefined) tags.push(`col=${round2(inst.progression.color)}`)
  tags.push(`sg=${inst.singersCount}`)
  if (inst.breath) tags.push(`br=${inst.breath}`)
  tags.push(`hum=${round3(inst.humanness)}`)
  return `@${tags.join(',')}`
}

/**
 * Resolves every region of an iteration into a self-contained `ResolvedInstance`
 * following the 4-role model: Song base → Arrangement story arc & explicit parameters →
 * Facet / Perspective overrides → isolated Part parameters.
 */
export function resolveInstances(
  {
    mood,
    choir,
    song,
    settings,
  }: Pick<Iteration, 'mood' | 'choir' | 'song' | 'settings' | 'perspectives'>,
  parts: readonly PerformedPart[],
): ResolvedInstance[] {
  const moodMode = mood.character.mode
  const moodBpm = mood.character.tempo
  const lang = settings.language?.code ?? 'en'
  const baseHumanness = settings.humanness.scale
  const bridgeSettings = {
    humming: settings['bridge-singers'].humming,
    choir: settings['bridge-singers'].choir,
    ...(settings['bridge-voice'].syllables ? { scat: settings['bridge-voice'].syllables } : {}),
  }

  // Classify regions for story-arc indexing (verse progression, chorus hearings, final resolution)
  const isFinalChorusOf = (p: PerformedPart, idx: number) =>
    p.name === 'final-chorus' || (p.type === 'verse' && idx === parts.length - 1 && p.ending === 'full')
  const isVerseFamilyOf = (p: PerformedPart, idx: number) => p.type === 'verse' && !isFinalChorusOf(p, idx)

  const versePositions: number[] = []
  const chorusPositions: number[] = []
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!
    if (isVerseFamilyOf(p, i)) versePositions.push(i)
    if (p.type === 'chorus') chorusPositions.push(i)
  }

  // Roll complementary verse & chorus pattern/motif palettes once per Song (used only for unpinned instances)
  const rolledPatterns = chooseSectionPatterns(song.number, moodMode)
  const rolledMotifs = chooseSectionMotifs(song.number, rolledPatterns)

  return parts.map((p, s): ResolvedInstance => {
    const words = wordModeOf(p)
    const explicit = new Set(Object.keys(p.parameters ?? {}))
    const isFinal = isFinalChorusOf(p, s)
    const isVerse = isVerseFamilyOf(p, s)
    const isChorus = p.type === 'chorus'
    const isChorusFamily = isChorus || p.type === 'refrain' || p.type === 'outro'
    const isBridge = p.type === 'bridge'
    const bucket: 'verse' | 'chorus' | 'bridge' = isChorusFamily ? 'chorus' : isBridge ? 'bridge' : 'verse'

    // Role 1: Song base (mode, tempo, Tide-weighted melody / progression / harmony)
    const explicitMode = strParam(p.parameters, 'mode') as ModeName | undefined
    const mode: ModeName = explicitMode && explicitMode in modes ? explicitMode : moodMode
    const tempo: number | null = p.tempo !== undefined ? p.tempo : moodBpm
    const bpm = typeof tempo === 'number' ? tempo : moodBpm
    const ending = endingFor(p.type, s, parts.length, p.ending)

    // Base from Song (Tides) + any Facet/Perspective turns already baked into `settings`
    const songMelody = settings.melody[bucket]
    const songProgression = settings.progression[bucket]
    const harmony: Harmony = { ...settings.harmony }

    // Role 2a: Explicit Arrangement instance parameters
    let melody = melodyFor(songMelody, p.parameters)
    let progression = progressionFor(songProgression, p.parameters)

    // Role 2b: Arrangement story-arc shaping (`tarinan kaari`) on unpinned continuous axes
    // Verses evolve gently across instances; choruses lift gently across hearings;
    // chorus-vs-verse contrast is always more drastic than within-type steps.
    const isSungWritten = words === 'written' && p.type !== 'flow'
    if (isSungWritten) {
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
          const verseBaseCeiling = settings.melody.verse.ceiling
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
        // Settle halfway back between chorus energy and verse calm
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

    // Role 2c + Role 4: Resolve `pattern` per Part instance
    // If a Facet/Perspective forced a drastic non-roaming progression (`chromatic`, `tonicize`, `known`),
    // Role 4 (Facets) wins so the Perspective's harmonic rewrite is never shadowed by a cyclic loop.
    const perspectiveForcedProgression = songProgression.style !== 'roaming'
    let resolvedPattern: PatternId
    if (perspectiveForcedProgression) {
      resolvedPattern = 'free'
    } else if (explicit.has('pattern') && progression.pattern) {
      resolvedPattern = progression.pattern
    } else if (songProgression.pattern && songProgression.pattern !== 'free') {
      // Explicit manual queued Song override
      resolvedPattern = songProgression.pattern
    } else if (isChorus || p.type === 'refrain') {
      resolvedPattern = rolledPatterns.chorus
    } else if (isVerse) {
      resolvedPattern = rolledPatterns.verse
    } else if (isFinal) {
      resolvedPattern = rolledPatterns.verse === 'drone' ? 'folk' : rolledPatterns.verse
    } else {
      // Bridge, pre-chorus, outro, interlude, spoken, silence stay free unless explicitly pinned
      resolvedPattern = 'free'
    }
    progression = pocketUnpinned(progression, resolvedPattern, explicit)

    // Role 2d: Resolve `motif` per Part instance (sung written sections only)
    let resolvedMotif: MotifId = 'free'
    if (isSungWritten) {
      if (explicit.has('motif') && melody.motif) {
        resolvedMotif = melody.motif
      } else if (songMelody.motif && songMelody.motif !== 'free') {
        resolvedMotif = songMelody.motif
      } else if (isChorus || p.type === 'refrain') {
        resolvedMotif = rolledMotifs.chorus
      } else if (isVerse) {
        resolvedMotif = rolledMotifs.verse
      } else if (isFinal) {
        resolvedMotif = rolledMotifs.verse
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

    // Role 4: Choir & voice Facets / block overrides
    const pickSingers = p.voice?.singers
    let singers: Choir
    if (isBridge) {
      singers = bridgeSettings.choir ? choir : choir.slice(0, 1)
    } else if (settings.choir.verses && isVerse) {
      // `choir-in-the-verses` Perspective overrides verse soloing
      singers = choir
    } else if (pickSingers === 'solo') {
      singers = choir.slice(0, 1)
    } else if (pickSingers === 'duet') {
      singers = choir.slice(0, Math.min(2, choir.length))
    } else if (pickSingers === 'choir') {
      singers = choir
    } else {
      singers = isChorusFamily || settings.choir.verses ? choir : choir.slice(0, 1)
    }

    const humanness =
      typeof p.voice?.humanness === 'number' ? baseHumanness * p.voice.humanness : baseHumanness
    const breath = typeof p.voice?.breath === 'string' ? p.voice.breath : undefined
    const voiceTone = settings.voice

    const extras = {
      ...(numParam(p.parameters, 'bars') !== undefined ? { bars: numParam(p.parameters, 'bars') } : {}),
      ...(numParam(p.parameters, 'rate') !== undefined ? { rate: numParam(p.parameters, 'rate') } : {}),
      ...(numParam(p.parameters, 'pace') !== undefined ? { pace: numParam(p.parameters, 'pace') } : {}),
      ...(numParam(p.parameters, 'hype') !== undefined ? { hype: numParam(p.parameters, 'hype') } : {}),
      ...(numParam(p.parameters, 'seconds') !== undefined ? { seconds: numParam(p.parameters, 'seconds') } : {}),
    }

    const scope = resolvedScope({
      mode,
      bpm,
      tempo,
      ending,
      melody,
      progression,
      singersCount: singers.length,
      breath,
      humanness,
      moodMode,
      moodBpm,
    })

    return {
      region: s,
      ...(p.name ? { name: p.name } : {}),
      type: p.type,
      ...(p.part ? { part: p.part } : {}),
      words,
      content: p.content,
      index: p.index,
      mode,
      tempo,
      bpm,
      ...(p.seconds !== undefined ? { seconds: p.seconds } : {}),
      ending,
      melody,
      progression,
      harmony,
      singers,
      humanness,
      ...(breath ? { breath } : {}),
      ...(voiceTone ? { voiceTone } : {}),
      lang,
      bridge: bridgeSettings,
      extras,
      scope,
    }
  })
}
