// Studio adapter over the shared 4-role Story-Arc Resolver (`parts/lib/arc.ts`).
//
// Combines Song base (`mood`, `settings`), Arrangement story-arc resolution
// (`resolvePartArc`), and Studio-specific Facets (choir ensemble / `choir.verses`,
// `voice` tones, `humanness`, `bridge-singers`, `bridge-voice`, `language`) into
// a self-contained `ResolvedInstance` per region so Part performers never reach
// back into global Song settings.

import type { ModeName, Progression } from 'melody'
import {
  chooseSectionMotifs,
  chooseSectionPatterns,
  endingFor,
  melodyFor,
  progressionFor,
  resolvePartArc,
  type ParameterMap,
  type Part as PartDef,
  type WordMode,
} from 'parts'
import type { Melody, Settings, VoiceTone } from 'perspectives'
import type { Choir } from 'vocals'
import type { Iteration } from './compose.js'

export { chooseSectionMotifs, chooseSectionPatterns, endingFor, melodyFor, progressionFor }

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
  lang: 'en' | 'fi' | 'es'
  /** True when the `part-whisper` Perspective redirects this written part to aspirated whispered delivery instead of singing. */
  whisper?: boolean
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
    strophe?: boolean
  }
  /** Canonical cache key encoding this instance's resolved musical parameters. */
  scope: string
}

const round2 = (x: number) => Math.round(x * 100) / 100
const round3 = (x: number) => Math.round(x * 1000) / 1000

const numParam = (parameters: ParameterMap | undefined, key: string): number | undefined => {
  const v = parameters?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** Word mode fallback when a PerformedPart does not carry an explicit `words` or `part` object. */
export const wordModeOf = (p: PerformedPart): WordMode =>
  p.parameters?.delivery === 'spoken'
    ? 'spoken'
    : p.words ??
      p.part?.words ??
      (p.type === 'bridge' || p.type === 'interlude' ? 'none' : p.type === 'silence' ? 'silent' : p.type === 'spoken' ? 'spoken' : 'written')

/** Encodes a resolved instance's musical parameters into a compact deterministic scope key. */
function resolvedScope(inst: {
  mode: ModeName
  bpm: number
  tempo: number | null
  ending: 'full' | 'half'
  melody: Melody
  progression: Progression
  harmony: Harmony
  singersCount: number
  breath?: string
  humanness: number
  whisper?: boolean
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
  if (inst.harmony.lift !== undefined) tags.push(`lft=${round2(inst.harmony.lift)}`)
  if (inst.harmony.tension !== undefined) tags.push(`tns=${round2(inst.harmony.tension)}`)
  tags.push(`sg=${inst.singersCount}`)
  if (inst.breath) tags.push(`br=${inst.breath}`)
  tags.push(`hum=${round3(inst.humanness)}`)
  if (inst.whisper) tags.push('wsp=1')
  return `@${tags.join(',')}`
}

/**
 * Resolves every region of an iteration into a self-contained `ResolvedInstance`
 * using the shared 4-role engine from `parts/lib/arc.ts` plus Studio choir/voice Facets.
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
    humming: settings['bridge-beds'].silent ? 0 : settings['bridge-singers'].humming,
    choir: settings['bridge-beds'].silent ? false : settings['bridge-singers'].choir,
    ...(settings['bridge-voice'].syllables ? { scat: settings['bridge-voice'].syllables } : {}),
  }

  const arcResolved = resolvePartArc({
    song: song.number,
    moodMode,
    instances: parts.map((p) => ({
      name: p.name,
      type: p.type,
      words: wordModeOf(p),
      parameters: p.parameters,
      ending: p.ending,
    })),
    baseFor: (part) => {
      const bucket = part === 'chorus' || part === 'bridge' ? part : 'verse'
      return {
        melody: settings.melody[bucket],
        progression: settings.progression[bucket],
        harmony: settings.harmony,
      }
    },
    autoArc: true,
  })

  return parts.map((p, s): ResolvedInstance => {
    const words = wordModeOf(p)
    const arc = arcResolved[s]!
    const isFinal = p.name === 'final-chorus' || (p.type === 'verse' && s === parts.length - 1 && p.ending === 'full')
    const isVerse = p.type === 'verse' && !isFinal
    const isChorusFamily = p.type === 'chorus' || p.type === 'refrain' || p.type === 'outro'
    const isBridge = p.type === 'bridge'

    const tempo: number | null = p.tempo !== undefined ? p.tempo : moodBpm
    const bpm = typeof tempo === 'number' ? tempo : moodBpm

    // Role 4: Choir & voice Facets / block overrides
    const pickSingers = p.voice?.singers
    let singers: Choir
    if (isBridge) {
      singers = bridgeSettings.choir ? choir : choir.slice(0, 1)
    } else if (settings.choir.verses && isVerse) {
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
    const whisper = Boolean(settings.voice?.whisperPart && settings.voice.whisperPart === p.type && words === 'written')

    const extras = {
      ...(numParam(p.parameters, 'bars') !== undefined ? { bars: numParam(p.parameters, 'bars') } : {}),
      ...(numParam(p.parameters, 'rate') !== undefined ? { rate: numParam(p.parameters, 'rate') } : {}),
      ...(numParam(p.parameters, 'pace') !== undefined ? { pace: numParam(p.parameters, 'pace') } : {}),
      ...(numParam(p.parameters, 'hype') !== undefined ? { hype: numParam(p.parameters, 'hype') } : {}),
      ...(numParam(p.parameters, 'seconds') !== undefined ? { seconds: numParam(p.parameters, 'seconds') } : {}),
      ...(numParam(p.parameters, 'strophe') === 1 ? { strophe: true } : {}),
    }

    const scope = resolvedScope({
      mode: arc.mode,
      bpm,
      tempo,
      ending: arc.ending,
      melody: arc.melody,
      progression: arc.progression,
      harmony: arc.harmony,
      singersCount: singers.length,
      breath,
      humanness,
      whisper,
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
      mode: arc.mode,
      tempo,
      bpm,
      ...(p.seconds !== undefined ? { seconds: p.seconds } : {}),
      ending: arc.ending,
      melody: arc.melody,
      progression: arc.progression,
      harmony: arc.harmony,
      singers,
      humanness,
      ...(breath ? { breath } : {}),
      ...(voiceTone ? { voiceTone } : {}),
      ...(whisper ? { whisper } : {}),
      lang,
      bridge: bridgeSettings,
      extras,
      scope,
    }
  })
}
