// Whole-Song Edit Workbench backend (Phase 6): composes an entire Song across any Arrangement's
// sections using the live melody, guide, motif, and choir pipeline — zero LLM calls and zero MusicGen.
// Honors Song-wide musical parameters, Arrangement tempo maps, cycle turns, built-in instance parameters,
// vocal ensemble sizes (solo / duet / choir), and interactive per-section overrides.

import {
  firstTune,
  modes,
  motifIds,
  patternIds,
  roaming,
  scaleFamilies,
  type ModeName,
  type MotifId,
  type PatternId,
  type SectionRole,
} from 'melody'
import { chooseMusicianism, musicianisms, type Musicianism } from 'mood'
import {
  ensureDistinctHearingKeys,
  partArcParamSpecs,
  readArrangements,
  readTracks,
  refuseArrangement,
  resolvePartArc,
  type Arrangement,
  type ParameterMap,
  type Part,
  type PartRecord,
  type TrackRecord,
} from 'parts'
import { defaults, readPerspectives, resolve } from 'perspectives'
import { applyTides, positionOf, readTides } from 'tides'
import { layoutOf } from './layout.js'
import { buildSectionSample, buildWordlessSample, radarPresets, songsArrangement } from './making.js'
import { blockParametersOf, timelineOf } from './timeline.js'
import { whereOf } from './where.js'

export type SingersMode = 'solo' | 'duet' | 'choir' | 'none'

export type SongParams = {
  mode: ModeName
  pattern: PatternId
  motif: MotifId
  musicianism: Musicianism
  chordPace: number
  departure: number
  voicing: number
  grounding: number
  repeat: number
  leap: number
  bounce: number
  swing: number
  push: number
  lift: number
  tension: number
  bend: number
  wordiness: number
  ceiling: number
}

export type SectionOverride = Partial<SongParams> & {
  ending?: 'half' | 'full'
  singers?: SingersMode
  tempo?: number
}

const DEFAULT_SONG_PARAMS: SongParams = {
  mode: 'blues',
  pattern: 'blues-8',
  motif: 'aab',
  musicianism: 'band',
  chordPace: 0.25,
  departure: 0.1,
  voicing: 0.45,
  grounding: 0.9,
  repeat: 0.85,
  leap: 0.3,
  bounce: 0.2,
  swing: 0.75,
  push: 0.4,
  lift: 0.3,
  tension: 0.35,
  bend: 0.9,
  wordiness: 0.5,
  ceiling: 2,
}

const clamp = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

const isMode = (value: unknown): value is ModeName => typeof value === 'string' && value in modes
const isPattern = (value: unknown): value is PatternId => typeof value === 'string' && (patternIds as readonly string[]).includes(value)
const isMotif = (value: unknown): value is MotifId => typeof value === 'string' && (motifIds as readonly string[]).includes(value)
const isMusicianism = (value: unknown): value is Musicianism =>
  typeof value === 'string' && (musicianisms as readonly string[]).includes(value)
const isEnding = (value: unknown): value is 'half' | 'full' => value === 'half' || value === 'full'
const isSingers = (value: unknown): value is SingersMode =>
  value === 'solo' || value === 'duet' || value === 'choir' || value === 'none'

/** Whole-Song workbench presets: the 8 Axis Radar archetypes + 2 multi-section Song showcases. */
export function workbenchPresets(arrangements: readonly { id: string; declaration: Arrangement }[]) {
  const ascent = arrangements.find((a) => a.id === 'the-ascent')?.declaration
  // Pick the arrangement's climax full-ending written section dynamically (no part names hardcoded)
  const dropTarget =
    ascent?.instances.find((inst) => inst.ending === 'full')?.name ??
    arrangements[0]?.declaration.instances.find((inst) => inst.ending === 'full')?.name

  const songShowcases = [
    {
      id: 'song-arc-blues',
      title: 'Whole Song · Blues Arc',
      note: 'Coherent blues band across the entire Arrangement: steady I7–IV7–V7 cycle, AAB vocal calls, and natural section pacing with zero style breaks.',
      arrangement: arrangements.some((a) => a.id === songsArrangement) ? songsArrangement : arrangements[0]?.id,
      cycle: 'first' as const,
      tempo: 78,
      mode: 'blues' as ModeName,
      pattern: 'blues-8' as PatternId,
      motif: 'aab' as MotifId,
      chordPace: 0.25,
      departure: 0.1,
      voicing: 0.45,
      grounding: 0.9,
      repeat: 0.85,
      leap: 0.3,
      bounce: 0.2,
      swing: 0.75,
      push: 0.4,
      lift: 0.35,
      tension: 0.35,
      bend: 0.9,
      wordiness: 0.5,
      ceiling: 2,
      overrides: {} as Record<string, SectionOverride>,
    },
    {
      id: 'hybrid-ambient-drop',
      title: 'Whole Song · Ambient → Drop',
      note: 'Hybrid electronic contrast: serene Dorian drone opening that explicitly overrides its climax section into a choppy, syncopated shuttle drop.',
      arrangement: ascent ? 'the-ascent' : arrangements[0]?.id,
      cycle: 'first' as const,
      tempo: 104,
      mode: 'dorian' as ModeName,
      pattern: 'drone' as PatternId,
      motif: 'free' as MotifId,
      chordPace: 0.1,
      departure: 0.05,
      voicing: 0.1,
      grounding: 0.85,
      repeat: 0.25,
      leap: 0.2,
      bounce: 0.1,
      swing: 0,
      push: 0.1,
      lift: 0.2,
      tension: 0.15,
      bend: 0.1,
      wordiness: 0.35,
      ceiling: 3,
      overrides: dropTarget
        ? {
            [dropTarget]: {
              pattern: 'shuttle' as PatternId,
              motif: 'riff' as MotifId,
              chordPace: 0.55,
              departure: 0.15,
              voicing: 0.3,
              repeat: 0.8,
              bounce: 0.85,
              push: 0.7,
              lift: 0.82,
              tension: 0.35,
              singers: 'choir' as SingersMode,
            },
          }
        : {},
    },
  ]

  const archetypes = radarPresets.map((p) => ({
    ...p,
    wordiness: 0.5,
    ceiling: 2,
    overrides: {} as Record<string, SectionOverride>,
  }))

  return [...songShowcases, ...archetypes]
}

/** Bootstrap payload for the unified Edit Song Workbench (`/edit.json`). */
export async function editBootstrapAnswer({
  records,
  arrangementsDir,
  tracksDir,
  tempo,
}: {
  records: readonly PartRecord[]
  arrangementsDir: string
  tracksDir?: string
  tempo: number
}) {
  const tracks = await readTracks(tracksDir)
  const loaded = (await readArrangements(records, arrangementsDir, tracks)).filter((a) => a.state === 'active')
  const parts = new Map(records.map(({ part }) => [part.id, part]))

  const arrangements = loaded.map(({ arrangement, title, text }) => {
    const layout = layoutOf(arrangement, parts, firstTune, tempo)
    const firstTempo = arrangement.tempo?.[0]?.bpm
    return {
      id: arrangement.id,
      title,
      text,
      instances: layout.instances.length,
      turns: arrangement.turns?.length ?? 0,
      defaultTempo: typeof firstTempo === 'number' ? firstTempo : null,
      seconds: Math.round(layout.seconds * 10) / 10,
      tracks: arrangement.tracks ?? [],
      declaration: arrangement,
    }
  })

  const activeTracks = tracks
    .filter(({ state }) => state === 'active')
    .map(({ track, title }) => ({
      id: track.id,
      title,
      heard: track.heard,
      makes: track.makes ?? null,
      parameters: blockParametersOf(track),
    }))

  const perspectives = readPerspectives()
    .filter((p) => p.state === 'active')
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      facet: p.facet,
      ...(p.part ? { part: p.part } : {}),
    }))

  const activeTides = (await readTides()).filter((t) => t.state === 'active')

  return {
    tempo,
    defaultArrangement: loaded.some((a) => a.arrangement.id === songsArrangement) ? songsArrangement : (loaded[0]?.arrangement.id ?? ''),
    arrangements,
    tracks: activeTracks,
    partParamSpecs: partArcParamSpecs,
    parts: records
      .filter(({ state }) => state === 'active')
      .map(({ part, title }) => ({ id: part.id, title, words: part.words, ending: part.ending })),
    modes: Object.keys(modes),
    scaleFamilies,
    patterns: [...patternIds],
    motifs: [...motifIds],
    musicianisms: [...musicianisms],
    presets: workbenchPresets(loaded.map(({ arrangement }) => ({ id: arrangement.id, declaration: arrangement }))),
    perspectives,
    tidesCount: activeTides.length,
    defaults: DEFAULT_SONG_PARAMS,
  }
}

/** Evaluates real Tides at Song #N plus any chosen active Perspectives into Song Workbench parameters. */
export async function shapingAtAnswer(input: Record<string, unknown>) {
  const songNumber = Math.max(1, Math.floor(clamp(input.songNumber, 1, 1, 1_000_000)))
  const slugs = Array.isArray(input.perspectives) ? input.perspectives.filter((s): s is string => typeof s === 'string') : []
  const allTides = await readTides()
  const base = defaults(3)
  const tideStep = applyTides(base, allTides, positionOf(BigInt(songNumber), 0, 1))
  const allPerspectives = readPerspectives().filter((p) => p.state === 'active')
  const picked = slugs.length ? allPerspectives.filter((p) => slugs.includes(p.slug)) : []
  const resolved = picked.length ? await resolve(picked, `composer:song:${songNumber}`, 3, tideStep.settings) : { settings: tideStep.settings, perspectives: [] }
  const s = resolved.settings
  const prog = Object.values(s.progression)[0] ?? {}
  const mel = Object.values(s.melody)[0] ?? {}
  const lyr = Object.values(s.lyrics)[0] ?? {}
  // Pattern and motif belong to Part instances / Arrangements, not the Song base.
  const basePattern: PatternId = isPattern(prog.pattern) ? prog.pattern : 'free'
  const baseMotif: MotifId = isMotif(mel.motif) ? mel.motif : 'free'

  return {
    songNumber,
    perspectives: resolved.perspectives.map((p) => ({ slug: p.slug, variant: p.variant })),
    readings: tideStep.readings.map((r) => ({ slug: r.slug, setting: r.setting, value: r.value, phase: r.phase })),
    song: {
      pattern: basePattern,
      motif: baseMotif,
      musicianism: chooseMusicianism(songNumber),
      chordPace: clamp(prog.chordPace, 0.95, 0, 1),
      departure: clamp(prog.departure, 0, 0, 1),
      voicing: clamp(prog.voicing ?? prog.color, 0, 0, 1),
      grounding: clamp(prog.grounding, 0, 0, 1),
      repeat: clamp(mel.repeat, 0, 0, 1),
      leap: clamp(mel.leap, 0, 0, 1),
      bounce: clamp(mel.bounce, 0, 0, 1),
      swing: clamp(mel.swing, 0, 0, 1),
      push: clamp(mel.push, 0, 0, 1),
      lift: clamp(s.harmony.lift, 0, 0, 1),
      tension: clamp(s.harmony.tension, 0, 0, 1),
      bend: clamp(mel.bend ?? mel.blue, 0, 0, 1),
      wordiness: clamp(lyr.wordiness, 0.5, 0, 1),
      ceiling: clamp(mel.ceiling, 2, 0, 6),
    },
  }
}

function normalizeSongParams(raw: Record<string, unknown> | undefined): SongParams {
  const src = raw ?? {}
  return {
    mode: isMode(src.mode) ? src.mode : DEFAULT_SONG_PARAMS.mode,
    pattern: isPattern(src.pattern) ? src.pattern : DEFAULT_SONG_PARAMS.pattern,
    motif: isMotif(src.motif) ? src.motif : DEFAULT_SONG_PARAMS.motif,
    musicianism: isMusicianism(src.musicianism) ? src.musicianism : DEFAULT_SONG_PARAMS.musicianism,
    chordPace: clamp(src.chordPace, DEFAULT_SONG_PARAMS.chordPace, 0, 1),
    departure: clamp(src.departure, DEFAULT_SONG_PARAMS.departure, 0, 1),
    voicing: clamp(src.voicing ?? src.color, DEFAULT_SONG_PARAMS.voicing, 0, 1),
    grounding: clamp(src.grounding, DEFAULT_SONG_PARAMS.grounding, 0, 1),
    repeat: clamp(src.repeat, DEFAULT_SONG_PARAMS.repeat, 0, 1),
    leap: clamp(src.leap, DEFAULT_SONG_PARAMS.leap, 0, 1),
    bounce: clamp(src.bounce, DEFAULT_SONG_PARAMS.bounce, 0, 1),
    swing: clamp(src.swing, DEFAULT_SONG_PARAMS.swing, 0, 1),
    push: clamp(src.push, DEFAULT_SONG_PARAMS.push, 0, 1),
    lift: clamp(src.lift, DEFAULT_SONG_PARAMS.lift, 0, 1),
    tension: clamp(src.tension, DEFAULT_SONG_PARAMS.tension, 0, 1),
    bend: clamp(src.bend ?? src.blue, DEFAULT_SONG_PARAMS.bend, 0, 1),
    wordiness: clamp(src.wordiness, DEFAULT_SONG_PARAMS.wordiness, 0, 1),
    ceiling: clamp(src.ceiling, DEFAULT_SONG_PARAMS.ceiling, 0, 6),
  }
}

function extractOverride(raw: Record<string, unknown> | undefined): SectionOverride {
  if (!raw || typeof raw !== 'object') return {}
  const out: SectionOverride = {}
  if (isMode(raw.mode)) out.mode = raw.mode
  if (isPattern(raw.pattern)) out.pattern = raw.pattern
  if (isMotif(raw.motif)) out.motif = raw.motif
  if (isEnding(raw.ending)) out.ending = raw.ending
  if (isSingers(raw.singers)) out.singers = raw.singers
  if (raw.tempo !== undefined) out.tempo = clamp(raw.tempo, 78, 20, 300)
  for (const key of ['chordPace', 'departure', 'voicing', 'grounding', 'repeat', 'leap', 'bounce', 'swing', 'push', 'lift', 'tension', 'bend', 'wordiness'] as const) {
    if (raw[key] !== undefined) out[key] = clamp(raw[key], 0, 0, 1)
  }
  if (raw.color !== undefined && out.voicing === undefined) out.voicing = clamp(raw.color, 0, 0, 1)
  if (raw.blue !== undefined && out.bend === undefined) out.bend = clamp(raw.blue, 0, 0, 1)
  if (raw.ceiling !== undefined) out.ceiling = clamp(raw.ceiling, 2, 0, 6)
  return out
}

function singersForInstance(arrangement: Arrangement, instanceName: string, hearing: number): SingersMode | undefined {
  for (const block of arrangement.blocks ?? []) {
    const raw = block.parameters?.singers
    if (!isSingers(raw)) continue
    const matchesSource = block.source?.includes(instanceName)
    const matchesRegion = block.from.region === instanceName && (block.from.hearing === undefined || block.from.hearing === hearing)
    if (matchesSource && matchesRegion) return raw
  }
  for (const block of arrangement.blocks ?? []) {
    const raw = block.parameters?.singers
    if (isSingers(raw) && block.source?.includes(instanceName)) return raw
  }
  return undefined
}

function sectionRoleFor(part: Part): SectionRole {
  if (part.id === 'pre-chorus') return 'pre-chorus'
  if (part.words === 'none') return part.id as SectionRole
  return 'main'
}

/**
 * Composes an entire Song across an Arrangement's sections (no LLM, no MusicGen), returning
 * per-section guides, multi-voice MIDI choir tracks, pure-sine guide tracks, and timing.
 */
export async function composeSongAnswer(
  input: Record<string, unknown>,
  {
    records,
    arrangementsDir,
    tracksDir,
    tempo: fallbackTempo,
  }: {
    records: readonly PartRecord[]
    arrangementsDir: string
    tracksDir?: string
    tempo: number
  },
) {
  const tracks: readonly TrackRecord[] = await readTracks(tracksDir)
  const loaded = (await readArrangements(records, arrangementsDir, tracks)).filter((a) => a.state === 'active')
  const wantedId = typeof input.arrangement === 'string' ? input.arrangement : songsArrangement
  const chosen = loaded.find((a) => a.arrangement.id === wantedId) ?? loaded.find((a) => a.arrangement.id === songsArrangement) ?? loaded[0]
  if (!chosen && !input.draft) return { refusal: 'no active Arrangement found' }

  let arrangement: Arrangement
  let arrangementTitle = chosen?.title ?? ''
  let arrangementText = chosen?.text ?? ''
  if (input.draft && typeof input.draft === 'object' && !Array.isArray(input.draft)) {
    const candidate = ensureDistinctHearingKeys(input.draft as Arrangement)
    const refusal = refuseArrangement(candidate, records, tracks)
    if (refusal) return { refusal, where: whereOf(refusal) ?? null }
    arrangement = candidate
    arrangementTitle = candidate.title || arrangementTitle || candidate.id
    const match = loaded.find((a) => a.arrangement.id === candidate.id)
    if (match) arrangementText = match.text
  } else {
    arrangement = chosen!.arrangement
  }

  const parts = new Map(records.map(({ part }) => [part.id, part]))
  const baseTempo = Math.round(clamp(input.tempo, fallbackTempo, 20, 300))
  const seed = Math.floor(clamp(input.seed, 1, 0, 10000))
  const cycle = input.cycle === 'all' ? 'all' : 'first'
  const autoArc = Boolean(input.autoArc)
  const songParams = normalizeSongParams((input.song as Record<string, unknown> | undefined) ?? input)

  const rawOverrides = (input.overrides && typeof input.overrides === 'object' ? input.overrides : {}) as Record<string, Record<string, unknown>>

  const layout = layoutOf(arrangement, parts, firstTune, baseTempo)
  const resolvedTimeline = timelineOf(arrangement, layout, tracks, baseTempo)
  const timeline = 'refusal' in resolvedTimeline ? undefined : resolvedTimeline

  // Determine how many sections to render: 1st cycle up to first turn, or all cycles
  const firstTurnSec = timeline?.turns[0]?.seconds
  const firstTurnIndex =
    firstTurnSec !== undefined && timeline
      ? timeline.regions.findIndex((r) => r.startSeconds >= firstTurnSec - 1e-4)
      : undefined
  const totalInstances = layout.instances.length
  const count = cycle === 'first' && firstTurnIndex !== undefined && firstTurnIndex > 0 ? firstTurnIndex : totalInstances

  // Map every Arrangement block to the region indices it spans (for Track-by-Track editing & evolution chart)
  const regionIndexOfAnchor = (regionName: string | undefined, hearing = 1, edge?: 'start' | 'end'): number => {
    if (!regionName) return edge === 'end' ? arrangement.instances.length - 1 : 0
    let seen = 0
    for (let idx = 0; idx < arrangement.instances.length; idx++) {
      if (arrangement.instances[idx]!.name === regionName) {
        seen++
        if (seen === hearing) return idx
      }
    }
    return -1
  }
  const blockSpans = (arrangement.blocks ?? []).map((block, blockIndex) => {
    const startIndex = regionIndexOfAnchor(block.from.region, block.from.hearing ?? 1, block.from.edge)
    const endIndex = regionIndexOfAnchor(block.to.region, block.to.hearing ?? 1, block.to.edge)
    return {
      blockIndex,
      track: block.track,
      key: block.key,
      startIndex,
      endIndex: endIndex >= startIndex ? endIndex : startIndex,
      gain: block.gain ?? 1,
      fadeIn: block.fadeIn ?? 0,
      fadeOut: block.fadeOut ?? 0,
      parameters: (block.parameters ?? {}) as Record<string, number | string>,
    }
  })

  // Resolve all Part instances through the shared 4-role `resolvePartArc()` engine from `parts`
  const userOverridesPerIndex: SectionOverride[] = []
  const mergedArcInputs = Array.from({ length: count }, (_, i) => {
    const inst = arrangement.instances[i]!
    const part = parts.get(inst.part)!
    const userByName = extractOverride(rawOverrides[inst.name])
    const userByIndex = extractOverride(rawOverrides[`#${i}`])
    const userOverride: SectionOverride = { ...userByName, ...userByIndex }
    userOverridesPerIndex.push(userOverride)
    const mergedParams: Record<string, number | string> = { ...(inst.parameters ?? {}) }
    for (const [k, v] of Object.entries(userOverride)) {
      if (k === 'ending' || k === 'singers' || k === 'tempo' || v === undefined) continue
      mergedParams[k] = v as number | string
    }
    return {
      name: inst.name,
      type: inst.part,
      words: part.words,
      parameters: mergedParams,
      ending: userOverride.ending ?? inst.ending,
    }
  })

  const arcResolved = resolvePartArc({
    song: String(seed),
    moodMode: songParams.mode,
    instances: mergedArcInputs,
    autoArc,
    baseFor: () => ({
      melody: {
        ceiling: songParams.ceiling,
        span: 1,
        travel: 2,
        bounce: songParams.bounce,
        leap: songParams.leap,
        blue: songParams.bend,
        swing: songParams.swing,
        push: songParams.push,
        repeat: songParams.repeat,
        bend: songParams.bend,
        motif: songParams.motif,
      },
      progression: {
        ...roaming,
        pattern: songParams.pattern,
        chordPace: songParams.chordPace,
        departure: songParams.departure,
        voicing: songParams.voicing,
        grounding: songParams.grounding,
        color: songParams.voicing,
      },
      harmony: {
        lift: songParams.lift,
        tension: songParams.tension,
      },
      wordiness: songParams.wordiness,
    }),
  })

  const hearings = new Map<string, number>()
  type BuiltSample = ReturnType<typeof buildWordlessSample>
  const sectionCache = new Map<string, Awaited<ReturnType<typeof buildSectionSample>> | BuiltSample>()
  const sections: {
    index: number
    name: string
    part: string
    words: Part['words']
    singers: SingersMode
    tempo: number
    freeTime: boolean
    startSeconds: number
    seconds: number
    startBeat: number
    beats: number
    ending: 'half' | 'full'
    arrangementOverrides: string[]
    userOverrides: string[]
    effective: SongParams
    guide: BuiltSample[keyof Pick<BuiltSample, 'choir'>] extends never ? never : BuiltSample extends { guide: infer G } ? G | null : never
    choir: BuiltSample['choir'] | null
  }[] = []

  let cursorSeconds = 0
  let cursorBeats = 0

  // Pass 1: resolve every section's config & build written sections first so bridges can bind their actual neighbors
  type PendingSection = {
    index: number
    name: string
    part: Part
    layBeats: number
    laySeconds: number
    regionSeconds?: number
    tempo: number
    freeTime: boolean
    ending: 'half' | 'full'
    singers: SingersMode
    arrangementOverrides: string[]
    userOverrides: string[]
    effective: SongParams
    phrases: ReturnType<Part['phrases']>
    role: SectionRole
    sectionSeed: number
    built?: BuiltSample
  }
  const pending: PendingSection[] = []

  for (let i = 0; i < count; i++) {
    const inst = arrangement.instances[i]!
    const lay = layout.instances[i]!
    const part = parts.get(inst.part)!
    const hearing = (hearings.get(inst.name) ?? 0) + 1
    hearings.set(inst.name, hearing)

    const region = timeline?.regions[i]
    const freeTime = region ? region.tempo === null : false
    const arrTempo = region?.tempo ?? baseTempo
    const arrSingers = singersForInstance(arrangement, inst.name, hearing)

    const arrOverride = extractOverride(inst.parameters as Record<string, unknown> | undefined)
    const userOverride = userOverridesPerIndex[i]!
    const arc = arcResolved[i]!

    const effective: SongParams = {
      mode: arc.mode,
      pattern: arc.progression.pattern ?? 'free',
      motif: arc.melody.motif ?? 'free',
      musicianism: songParams.musicianism,
      chordPace: arc.progression.chordPace ?? songParams.chordPace,
      departure: arc.progression.departure ?? songParams.departure,
      voicing: arc.progression.voicing ?? arc.progression.color ?? songParams.voicing,
      grounding: arc.progression.grounding ?? songParams.grounding,
      repeat: arc.melody.repeat ?? songParams.repeat,
      leap: arc.melody.leap ?? songParams.leap,
      bounce: arc.melody.bounce ?? songParams.bounce,
      swing: arc.melody.swing ?? songParams.swing,
      push: arc.melody.push ?? songParams.push,
      lift: arc.harmony.lift ?? songParams.lift,
      tension: arc.harmony.tension ?? songParams.tension,
      bend: arc.melody.bend ?? arc.melody.blue ?? songParams.bend,
      wordiness: arc.wordiness ?? songParams.wordiness,
      ceiling: arc.melody.ceiling,
    }
    const sectionTempo = Math.round(clamp(userOverride.tempo ?? arrTempo, baseTempo, 20, 300))
    const sectionEnding: 'half' | 'full' = userOverride.ending ?? inst.ending ?? part.ending
    const defaultSingers: SingersMode = part.words === 'silent' || part.words === 'spoken' ? 'none' : (arrSingers ?? 'choir')
    const sectionSingers: SingersMode = userOverride.singers ?? defaultSingers

    const rawPhrases = part.words === 'written' ? part.phrases(firstTune, { iteration: 1n, last: false }) : []
    const requestedLines = typeof inst.parameters?.lines === 'number' && inst.parameters.lines > 0 ? Math.floor(inst.parameters.lines) : undefined
    const phrases = requestedLines && rawPhrases.length ? rawPhrases.slice(0, requestedLines) : rawPhrases
    const role = sectionRoleFor(part)

    let nameHash = 0
    for (const ch of inst.name) nameHash = (nameHash * 31 + ch.charCodeAt(0)) & 0xfff
    const sectionSeed = (seed * 97 + nameHash) % 10000

    const item: PendingSection = {
      index: i,
      name: inst.name,
      part,
      layBeats: lay.beats,
      laySeconds: lay.seconds,
      regionSeconds: region?.seconds,
      tempo: sectionTempo,
      freeTime,
      ending: sectionEnding,
      singers: sectionSingers,
      arrangementOverrides: Object.keys(arrOverride),
      userOverrides: Object.keys(userOverride),
      effective,
      phrases,
      role,
      sectionSeed,
    }

    if (part.words !== 'silent' && phrases.length) {
      const cacheKey = JSON.stringify({
        name: inst.name,
        part: part.id,
        words: part.words,
        tempo: sectionTempo,
        ending: sectionEnding,
        singers: sectionSingers,
        beats: lay.beats,
        phraseCount: phrases.length,
        effective,
        seed: sectionSeed,
      })
      let built = sectionCache.get(cacheKey)
      if (!built) {
        built = await buildSectionSample({
          partId: part.id,
          phrases,
          tempo: sectionTempo,
          mode: effective.mode,
          ending: sectionEnding,
          pattern: effective.pattern,
          motif: effective.motif,
          chordPace: effective.chordPace,
          departure: effective.departure,
          voicing: effective.voicing,
          grounding: effective.grounding,
          color: effective.voicing,
          lift: effective.lift,
          tension: effective.tension,
          bounce: effective.bounce,
          leap: effective.leap,
          repeat: effective.repeat,
          blue: effective.bend,
          bend: effective.bend,
          swing: effective.swing,
          push: effective.push,
          ceiling: effective.ceiling,
          wordiness: effective.wordiness,
          singers: sectionSingers,
          sectionRole: role,
          seed: sectionSeed,
        })
        if (built) sectionCache.set(cacheKey, built)
      }
      item.built = built
    }
    pending.push(item)
  }

  // Pass 2: build wordless/bridge sections with real outgoing & incoming neighbor melody/chord context
  for (let i = 0; i < pending.length; i++) {
    const item = pending[i]!
    if (item.part.words === 'silent') {
      const secs = item.regionSeconds ?? item.laySeconds
      const beats = Math.max(0, Math.round(((secs * item.tempo) / 60) * 10) / 10)
      sections.push({
        index: item.index,
        name: item.name,
        part: item.part.id,
        words: item.part.words,
        singers: 'none',
        tempo: item.tempo,
        freeTime: item.freeTime,
        startSeconds: Math.round(cursorSeconds * 100) / 100,
        seconds: Math.round(secs * 100) / 100,
        startBeat: Math.round(cursorBeats * 100) / 100,
        beats,
        ending: item.ending,
        arrangementOverrides: item.arrangementOverrides,
        userOverrides: item.userOverrides,
        effective: item.effective,
        guide: null,
        choir: null,
      })
      cursorSeconds += secs
      cursorBeats += beats
      continue
    }

    let built = item.built
    if (!built) {
      let prevBuilt: BuiltSample | undefined
      for (let p = i - 1; p >= 0; p--) {
        if (pending[p]?.built) {
          prevBuilt = pending[p]!.built
          break
        }
      }
      let nextBuilt: BuiltSample | undefined
      for (let n = i + 1; n < pending.length; n++) {
        if (pending[n]?.built) {
          nextBuilt = pending[n]!.built
          break
        }
      }
      const prevLead = prevBuilt?.choir?.voices?.[0]?.notes
      const nextLead = nextBuilt?.choir?.voices?.[0]?.notes
      const fromNotes = prevLead?.slice(-6)
      const toNotes = nextLead?.slice(0, 6)
      const fromChord = prevBuilt?.guide?.chords?.at(-1)
      const toChord = nextBuilt?.guide?.chords?.[0]
      const wordlessBeats = item.layBeats > 0 ? item.layBeats : Math.max(8, Math.round(((item.regionSeconds ?? item.laySeconds) * item.tempo) / 60))
      const clampedBeats = Math.min(64, Math.max(4, Math.round(wordlessBeats)))
      const cacheKey = JSON.stringify({
        name: item.name,
        part: item.part.id,
        words: item.part.words,
        tempo: item.tempo,
        ending: item.ending,
        singers: item.singers,
        beats: clampedBeats,
        effective: item.effective,
        seed: item.sectionSeed,
        songSeed: seed,
        sectionIndex: i,
        fromNotes,
        toNotes,
        fromRoot: fromChord?.root,
        toRoot: toChord?.root,
      })
      built = sectionCache.get(cacheKey)
      if (!built) {
        built = buildWordlessSample({
          partId: item.part.id,
          beats: clampedBeats,
          tempo: item.tempo,
          mode: item.effective.mode,
          ending: item.ending,
          pattern: item.effective.pattern,
          motif: item.effective.motif,
          chordPace: item.effective.chordPace,
          departure: item.effective.departure,
          voicing: item.effective.voicing,
          grounding: item.effective.grounding,
          color: item.effective.voicing,
          lift: item.effective.lift,
          tension: item.effective.tension,
          bounce: item.effective.bounce,
          leap: item.effective.leap,
          repeat: item.effective.repeat,
          blue: item.effective.bend,
          bend: item.effective.bend,
          swing: item.effective.swing,
          push: item.effective.push,
          ceiling: item.effective.ceiling,
          wordiness: item.effective.wordiness,
          singers: item.singers,
          sectionRole: item.role,
          seed: item.sectionSeed,
          songSeed: seed,
          sectionIndex: i,
          fromNotes,
          toNotes,
          fromChord,
          toChord,
        })
        if (built) sectionCache.set(cacheKey, built)
      }
    }

    const sectionBeats = built?.guide.beats ?? item.layBeats
    const sectionSeconds = (sectionBeats * 60) / item.tempo

    sections.push({
      index: item.index,
      name: item.name,
      part: item.part.id,
      words: item.part.words,
      singers: item.singers,
      tempo: item.tempo,
      freeTime: item.freeTime,
      startSeconds: Math.round(cursorSeconds * 100) / 100,
      seconds: Math.round(sectionSeconds * 100) / 100,
      startBeat: Math.round(cursorBeats * 100) / 100,
      beats: sectionBeats,
      ending: item.ending,
      arrangementOverrides: item.arrangementOverrides,
      userOverrides: item.userOverrides,
      effective: item.effective,
      guide: built?.guide ?? null,
      choir: built?.choir ?? null,
    })
    cursorSeconds += sectionSeconds
    cursorBeats += sectionBeats
  }

  const totalChords = sections.reduce((sum, s) => sum + (s.guide?.chords.length ?? 0), 0)
  const modesUsed = [...new Set(sections.filter((s) => s.guide).map((s) => s.effective.mode))]
  const patternsUsed = [...new Set(sections.filter((s) => s.guide).map((s) => s.effective.pattern))]
  const overriddenSections = sections.filter((s) => s.userOverrides.length > 0).length

  return {
    arrangement: {
      id: arrangement.id,
      title: arrangementTitle,
      text: arrangementText,
      totalInstances,
      hasTurns: Boolean(firstTurnIndex && firstTurnIndex > 0 && firstTurnIndex < totalInstances),
      cycle,
      tracks: arrangement.tracks ?? [],
    },
    draft: arrangement,
    blockSpans: blockSpans.filter((b) => b.startIndex >= 0 && b.startIndex < count),
    autoArc,
    tempo: baseTempo,
    seed,
    song: songParams,
    totalBeats: Math.round(cursorBeats * 100) / 100,
    totalSeconds: Math.round(cursorSeconds * 100) / 100,
    sections,
    summary: {
      sectionCount: sections.length,
      totalChords,
      modesUsed,
      patternsUsed,
      overriddenSections,
      vocalSections: sections.filter((s) => s.words === 'written').length,
      wordlessSections: sections.filter((s) => s.words === 'none').length,
      silentSections: sections.filter((s) => s.words === 'silent' || s.words === 'spoken').length,
    },
  }
}
