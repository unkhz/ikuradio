// A performance: every line of an iteration set to its tune, in the mode
// and tempo of the Mood, sung by the choir, and laid out in time.
//
// The lead sings every line. The rest of the choir joins in the chorus.
// Every voice sings its own take, a little wrong in its own way, and the
// takes are blended into one recording per line.
//
// With two voices (`twoVoices`), every line is fitted to its bars first,
// and the lead's pitches are written over its section's guide before
// anyone sings (./written.ts).

import { getEnv } from 'tools'
import {
  breatheSparse,
  bridgeBeats,
  buildHypeScore,
  chordsHeard,
  composeBridge,
  degreeToMidi,
  flowVariantOf,
  harmonizeChoir,
  hasMelismaCandidate,
  keyFor,
  modes,
  nearestDegree,
  NoRoom,
  realizeLine,
  scoreFlowLine,
  scoreSeconds,
  setLine,
  shapePhrases,
  vocalRange,
  wrongness,
  type ChordSource,
  type GuideChord,
  type ModeName,
  type MotifId,
  type PatternId,
  type Phrase,
  type Progression,
  type Score,
  type Syllables,
  type TwoVoiceGuide,
} from 'melody'
import { blend, composeScat, countSyllables, fullness, hasSpecialWord, humanize, isIpaScatToken, keepsPace, quickest, record, resolveAllSyllables, resolveLineSyllables, resolveSinger, speakInto, takeFile, throatScore, type SpeechSpec, type Take, type Throat } from 'vocals'
import type { WordMode } from 'parts'
import { usualVoice, type VoiceTone } from 'perspectives'
import type { Iteration } from './compose.js'
import { stressedLine } from './stressed.js'
import { twoVoices } from './guide.js'
import { sungAs, sungMidi, writeSections, type Fitted, type Unwritten, type Written } from './written.js'
import { progressionOf } from './progression.js'
import {
  endingFor,
  melodyFor,
  progressionFor,
  resolveInstances,
  type PerformedPart,
  type ResolvedInstance,
} from './resolve.js'

export { endingFor, melodyFor, progressionFor, type PerformedPart, type ResolvedInstance }

export type SungLine = {
  part: string
  /** The region index within the iteration, so consecutive wordless sections never merge in `sections()`. */
  region?: number
  /** Word mode of the region (`written`, `spoken`, `none`, `silent`). */
  words?: WordMode
  /** Which line of its part, from 0. */
  index: number
  lyrics: string
  /**
   * The whole choir's line as one recording, for the Music to listen to and
   * the rehearsal to mix. Empty if no voice could sing the line.
   */
  file: string
  /**
   * Each singer's own take of the line, as the throat sang it, its
   * recording, and how loud it is: what a Receiver sings, placing each
   * singer where it likes in its mix. The recording stays in the Studio.
   */
  voices: { file: string; voice: number; gain: number; take: Take }[]
  /** For a spoken line: the Chimera speech request synthesized locally by every Receiver. */
  speech?: SpeechSpec
  /** Every recording made for this line: each voice's take, and their blend. */
  recordings: string[]
  /** How long the line lasts, rest included. */
  seconds: number
  /** When the lead voice begins, after its breath, from the start of the line. */
  enters: number
  /** How long the lead voice sings, without the rest. */
  voiced: number
  /** When the line begins, in seconds from the start of the iteration. */
  at: number
  /**
   * A bridge's hum that is recorded but not heard: the Music listens to it,
   * the listeners do not.
   */
  unheard?: boolean
  /** How many whole bars the line grew past its phrase's own: the number's chant, or a bar of grace. */
  grown?: number
  /** The shortest time between two of its lead's syllables, in seconds: the price of time, as it was paid. */
  quickest?: number
  /** For a line written over its section's guide: the guide, and what the lead was written. */
  written?: Written
  /** Effective musical mode of this part instance when it differs from the Song's base mode. */
  mode?: ModeName
  /** Effective cyclic harmonic pattern assigned to this part instance (omitted when `free`). */
  pattern?: PatternId
  /** Effective melodic motif assigned to this part instance (omitted when `free`). */
  motif?: MotifId
  /** Resolved progression assigned to this part instance (used by two-voice guide synthesis on wordless regions). */
  resolvedProgression?: Progression
}

/** How often a bridge is hummed aloud, rather than only played, unless a Perspective says otherwise. */
export const humming = 0.5

/** How loud a bridge's hum is, beside a sung line. */
const humGain = 0.7

/** A hum, one "ooh" for each note: what a singer sings when there are no words. */
export const hum = (notes: number) =>
  Array.from({ length: notes }, () => 'ooh').join(' ')

/**
 * Scat: a percussive syllable a note, drawn from `syllables` by `random`,
 * never the same one twice in a row, the way a singer with no words still
 * keeps the rhythm going.
 */
export function scat(syllables: readonly string[], random: () => number) {
  return (notes: number) => {
    const sung: string[] = []
    for (let i = 0; i < notes; i++) {
      const choices = syllables.length > 1 ? syllables.filter((s) => s !== sung.at(-1)) : syllables
      sung.push(choices[Math.floor(random() * choices.length)]!)
    }
    return sung.join(' ')
  }
}

/** Applies a per-block `breath` preset (`soft`, `pressed`, or `plain`) on top of a singer's own throat. */
export function throatForBreath(base: Throat | undefined, breath?: string): Throat | undefined {
  if (!breath || breath === 'plain') return base
  if (breath === 'soft') {
    return {
      pressure: base?.pressure ?? 9,
      ...base,
      breathiness: Math.round(Math.min(0.95, (base?.breathiness ?? 0.25) + 0.2) * 1000) / 1000,
      tension: Math.round(Math.max(0.05, (base?.tension ?? 0.45) - 0.15) * 1000) / 1000,
    }
  }
  if (breath === 'pressed') {
    return {
      ...base,
      breathiness: Math.round(Math.max(0.12, (base?.breathiness ?? 0.2) - 0.06) * 1000) / 1000,
      tension: Math.round(Math.min(0.56, (base?.tension ?? 0.46) + 0.08) * 1000) / 1000,
      pressure: Math.round(Math.min(8.5, (base?.pressure ?? 7.8) + 0.6) * 1000) / 1000,
    }
  }
  return base
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const round3 = (n: number) => Math.round(n * 1000) / 1000
const screen = (base: number, lift: number) => clamp(base + lift * (1 - base), 0, 1)

/**
 * Blends a `voice` Facet `VoiceTone` (moved by Tides and/or extreme singer
 * Perspectives) onto a singer's individual `Throat`. At `usualVoice` defaults
 * every singer keeps their own `throatOf` personality untouched.
 */
export function applyVoiceTone(base: Throat | undefined, tone: VoiceTone | undefined): Throat | undefined {
  if (!tone) return base
  const isNeutral =
    tone.ring === usualVoice.ring &&
    tone.roughness === usualVoice.roughness &&
    tone.fry === usualVoice.fry &&
    tone.growl === usualVoice.growl &&
    tone.brightness === usualVoice.brightness &&
    tone.breathiness === usualVoice.breathiness &&
    tone.vibratoRate === usualVoice.vibratoRate &&
    tone.glide === usualVoice.glide
  if (isNeutral) return base

  const epilarynx = round3(Math.min(0.26, screen(base?.epilarynx ?? 0, tone.ring)))
  const roughness = round3(Math.min(0.08, screen(base?.roughness ?? 0, tone.roughness)))
  const fry = round3(screen(base?.fry ?? 0, tone.fry))
  const ventricular = round3(screen(base?.ventricular ?? 0, tone.growl))
  const brightness = round3(clamp((base?.brightness ?? 0.25) + (tone.brightness - usualVoice.brightness) * 0.5, 0.04, 0.35))
  const breathiness = round3(clamp((base?.breathiness ?? 0.15) + (tone.breathiness - usualVoice.breathiness), 0.12, 0.85))
  const vibratoRate = round3(clamp((base?.vibratoRate ?? 6) + (tone.vibratoRate - usualVoice.vibratoRate), 3.5, 8))
  const glide = round3(clamp((base?.glide ?? 0.025) + (tone.glide - usualVoice.glide), 0.005, 0.15))

  return {
    ...base,
    pressure: round3(Math.min(8.5, base?.pressure ?? 7.6)),
    tension: round3(Math.min(0.56, base?.tension ?? 0.52)),
    breathiness,
    brightness,
    vibratoRate,
    glide,
    ...(epilarynx > 0 ? { epilarynx } : {}),
    ...(roughness > 0 ? { roughness } : {}),
    ...(fry > 0 ? { fry } : {}),
    ...(ventricular > 0 ? { ventricular } : {}),
  }
}

/** Where a line stands in the song and what it says. The same line in the same place is sung the same. */
export const lineKey = (part: string, index: number, lyrics: string, scope = '') =>
  `${part}${scope}:${index}:${lyrics}`

/**
 * Every line of an iteration, sung. `before` is the iteration before it, as
 * it was sung: with two voices, each line's melody is pulled toward the one
 * it had there, and each section's guide toward its guide.
 */
export async function perform(
  { iteration, mood, choir, sung: tune, song, settings, perspectives, rate }: Iteration,
  before: readonly SungLine[],
  /** The regions of the iteration, in order, with the words each sings: what the timeline asks (./asking.ts). */
  parts: readonly PerformedPart[],
  /** Only render local `.m4a` voice recordings when explicitly requested (e.g. `rehearse.ts`). Live Songs are 100% sung & mixed in the browser. */
  options: { record?: boolean } = {},
): Promise<SungLine[]> {
  const renderAudio = Boolean(options.record)
  // Resolve every Part instance once up front (Song base → Arrangement story arc → Facets/Perspectives).
  // Below this line, every Part performer reads ONLY from its own `ResolvedInstance`.
  const instances = resolveInstances({ mood, choir, song, settings, perspectives }, parts)

  const instanceTags = (inst: ResolvedInstance) => ({
    ...(inst.mode !== mood.character.mode ? { mode: inst.mode } : {}),
    ...(inst.progression.pattern && inst.progression.pattern !== 'free' ? { pattern: inst.progression.pattern } : {}),
    ...(inst.melody.motif && inst.melody.motif !== 'free' ? { motif: inst.melody.motif } : {}),
  })

  /**
   * Every singer's score for a line, from the lead's: the lead as it is, the
   * others beside it by the harmonizer, the same for the same line.
   */
  const choirOf = (
    lead: Score,
    inst: ResolvedInstance,
    named: string,
    chords?: ChordSource,
  ): Score[] => {
    const [first, ...others] = inst.singers
    if (!first || others.length === 0) return [lead]
    return [
      lead,
      ...harmonizeChoir({
        lead,
        leadKey: keyFor(first.body, inst.mode),
        frame: keyFor('female', inst.mode),
        keyOf: (body) => keyFor(body, inst.mode),
        voices: others,
        harmony: inst.harmony,
        random: wrongness(`harmony:${song.number}:${named}`),
        chords,
      }),
    ]
  }

  /** How many whole bars a line grew past its phrase, if any. */
  const grownOf = (part: string, index: number, score: Score, explicit?: readonly Phrase[]) => {
    const phrases = explicit?.length ? explicit : part === 'chorus' ? tune.chorus : tune.verse
    const phrase = phrases[index % phrases.length]!
    const beats = (notes: readonly (readonly [number, number])[]) => notes.reduce((sum, [, b]) => sum + b, 0)
    const grown = Math.round((beats(score.notes) - beats(phrase.notes) - phrase.rest) / 4)
    return grown > 0 ? { grown } : {}
  }

  const takes = new Map<string, Promise<Omit<SungLine, 'at'>>>()
  const order: Promise<Omit<SungLine, 'at'>>[] = []

  /** How many notes a line's tune has, before any words bend it. */
  const notesOf = (part: string, index: number, explicit?: readonly Phrase[]) => {
    const phrases = explicit?.length ? explicit : part === 'chorus' ? tune.chorus : tune.verse
    return phrases[index % phrases.length]!.notes.length
  }

  const phrasesFor = (inst: ResolvedInstance): readonly Phrase[] | undefined => {
    const custom = inst.part
      ? inst.part.phrases(tune, { iteration, last: inst.region === instances.length - 1, ending: inst.ending })
      : []
    const base = custom.length ? custom : undefined
    const effectiveBounce = inst.melody.bounce ?? 0
    const effectivePush = inst.melody.push ?? 0
    if (effectiveBounce > 0 || effectivePush > 0) {
      const source = base ?? (inst.type === 'chorus' ? tune.chorus : tune.verse)
      return shapePhrases(source, effectiveBounce, effectivePush)
    }
    return base
  }

  type BridgeNeighbor = {
    fromNotes?: [number, number][]
    toNotes?: [number, number][]
    fromChord?: GuideChord
    toChord?: GuideChord
    nextShift?: number
  }

  /**
   * A composed hummed bridge: binds the actual outgoing part (`fromNotes`, `fromChord`)
   * to the actual incoming part (`toNotes`, `toChord`), using ONLY the bridge's own
   * assigned `ResolvedInstance` parameters.
   */
  const bridge = async (
    inst: ResolvedInstance,
    neighbor: BridgeNeighbor,
  ): Promise<Omit<SungLine, 'at'>> => {
    const section = inst.index
    const hummers = inst.singers
    const [lead] = hummers
    const bridgeBpm = inst.bpm
    const scatSyllables = inst.bridge.scat
    const useIpaScat = Boolean(scatSyllables?.length && scatSyllables.every(isIpaScatToken))
    const sound = scatSyllables?.length && !useIpaScat ? scat(scatSyllables, wrongness(`scat:${song.number}:${section}`)) : hum

    const bridgeProg = await progressionOf(inst.progression, {
      part: 'bridge',
      place: section,
      song: song.number,
    })
    const bridgeMode = inst.mode
    const leadKey = keyFor(lead!.body, bridgeMode)
    const [lowMidi, highMidi] = vocalRange[lead!.body]
    const minSwingBeats = rate ? ((bridgeBpm / 60) / rate) * 1.02 : 0
    const requestedBars = inst.extras.bars
    const targetBeats = requestedBars !== undefined && requestedBars >= 1 ? Math.round(requestedBars * 4) : bridgeBeats
    const previousGuide = before.find((l) => l.written?.section === `bridge:${section}`)?.written?.guide

    const composed = composeBridge({
      beats: targetBeats,
      bpm: bridgeBpm,
      mode: modes[bridgeMode],
      tonic: leadKey.tonic,
      lowMidi,
      highMidi,
      song: song.number,
      section,
      fromNotes: neighbor.fromNotes,
      toNotes: neighbor.toNotes,
      fromChord: neighbor.fromChord,
      toChord: neighbor.toChord,
      nextShift: neighbor.nextShift,
      ending: 'half',
      progression: bridgeProg,
      previousGuide,
      melody: inst.melody,
      random: wrongness(`bridge:compose:${iteration}:${section}`),
      minSwingBeats,
    })
    const bridgeGuide = composed.guide
    const soundingCount = composed.notes.filter(([m]) => m > 0).length
    let led: Score = {
      bpm: bridgeBpm,
      lyrics: sound(soundingCount),
      notes: composed.notes,
      ...(composed.inflections ? { inflections: composed.inflections } : {}),
    }
    const bridgeChords: ChordSource = chordsHeard(bridgeGuide, modes[bridgeMode], { offset: 0, bpm: bridgeBpm, lineBpm: bridgeBpm })

    // a bridge in free time lasts its own seconds: scale its notes to span them smoothly
    if (inst.tempo === null && inst.seconds !== undefined && inst.seconds > 0) {
      const current = scoreSeconds(led)
      if (current > 0) {
        const scale = inst.seconds / current
        led = { ...led, notes: led.notes.map(([pitch, beats]) => [pitch, beats * scale] as [number, number]) }
      }
    }
    // lively IPA scat: phrased to the bridge's actual melody and rhythm, sung directly by Chimera
    if (useIpaScat && scatSyllables) {
      const scatted = composeScat(scatSyllables, led.notes, wrongness(`scat:${song.number}:${section}`))
      led = { ...led, lyrics: scatted.lyrics, syllables: scatted.syllables }
    }
    const scores = choirOf(led, inst, `bridge:${section}`, bridgeChords)
    const hums = hummers.map((voice, v) => {
      const score = scores[v]!
      const take = {
        // the lead's take is named as it always was
        ...humanize(score, v === 0 ? `${iteration}:bridge:${section}` : `${iteration}:bridge:${section}:${v}`, inst.humanness, rate),
        ...voice.throat,
      }
      // a hum that would come too quickly is never sung: the iteration fails, and is made again
      keepsPace(take, rate, `the bridge ${section} of iteration ${iteration}, voice ${v}`)
      return { voice, v, score, take }
    })
    const { score, take } = hums[0]!
    const seconds = scoreSeconds(score)
    const [lastPitch, lastBeats] = score.notes.at(-1) ?? [0, 0]
    const rest = lastPitch === 0 ? lastBeats : 0
    const heard = wrongness(`hum:${iteration}:${section}`)() < inst.bridge.humming
    let file = ''
    const voices: SungLine['voices'] = []
    const recordings: string[] = []
    // a choir humming is fuller than one voice, but not louder than a throat can bear
    const total = hums.reduce((sum, { voice }) => sum + voice.gain * humGain, 0)
    const headroom = Math.min(1, fullness / Math.max(total, humGain))
    for (const { voice, v, take } of hums) {
      const gain = Math.round(voice.gain * humGain * (v === 0 ? 1 : headroom) * 1000) / 1000
      if (renderAudio) {
        try {
          const dry = await record(take, voice.body)
          recordings.push(dry)
          voices.push({ file: dry, voice: v, gain, take: throatScore(take) })
        } catch (error) {
          console.warn(`a ${voice.body} voice could not hum the bridge: ${error}`)
        }
      } else {
        voices.push({ file: takeFile(take, voice.body), voice: v, gain, take: throatScore(take) })
      }
    }
    if (renderAudio && voices.length > 0) {
      try {
        file = await blend(voices.map(({ file, gain }) => ({ file, gain })))
        recordings.push(file)
      } catch (error) {
        console.warn(`the bridge could not be hummed: ${error}`)
      }
    }
    const bridgeWritten: Written = {
      section: `bridge:${section}`,
      guide: bridgeGuide,
      degrees: led.notes.filter(([m]) => m > 0).map(([m]) => nearestDegree(m, leadKey)),
      midi: led.notes.filter(([m]) => m > 0).map(([m]) => m),
      offset: 0,
      standing: 0,
      onChord: 0,
      run: 1,
      progression: bridgeProg,
      ...(bridgeMode !== mood.character.mode ? { mode: bridgeMode } : {}),
    }
    return {
      part: 'bridge',
      region: inst.region,
      words: 'none',
      index: section,
      lyrics: '',
      file,
      voices,
      recordings: [...new Set(recordings)],
      seconds,
      enters: take.t0,
      voiced: heard ? seconds - (rest * 60) / score.bpm : 0,
      ...(heard ? {} : { unheard: true }),
      written: bridgeWritten,
      ...instanceTags(inst),
    }
  }

  /** A line fitted to its bars: the lead's score, to its tune, and the words' stresses. */
  const fit = async (
    inst: ResolvedInstance,
    index: number,
    line: string,
    explicit?: readonly Phrase[],
  ): Promise<Fitted & { hummed: boolean }> => {
    const part = inst.type
    const bpm = inst.bpm
    const push = inst.melody.push ?? 0
    // a line with nothing a throat can sing is hummed: one "ooh" for every note of its tune
    let syllables = await countSyllables(line, inst.lang).catch(() => 0)
    let words = line
    let hummed = false
    if (syllables < 1) {
      syllables = notesOf(part, index, explicit)
      words = hum(syllables)
      hummed = true
    }
    // the words with their stress, for fitting them bar by bar
    const stressed: Syllables[] | undefined = hummed
      ? undefined
      : await stressedLine(line, syllables, { lang: inst.lang })
    const explicitSyllables =
      !hummed && inst.lang === 'en' && hasSpecialWord(words)
        ? await resolveLineSyllables(words).catch(() => undefined)
        : undefined
    const baseLineOpts = {
      part,
      line: index,
      lyrics: words,
      syllables,
      singer: inst.singers[0]!.body,
      character: { ...mood.character, mode: inst.mode, tempo: bpm },
      tune,
      rate,
      words: stressed,
    }
    let score: Score
    try {
      score = setLine({
        ...baseLineOpts,
        ...(explicit ? { phrases: explicit } : {}),
        ...(push > 0 ? { push } : {}),
      })
    } catch (error) {
      if (error instanceof NoRoom && (explicit || push > 0)) {
        // If rhythmic bounce/push shaping squeezed a line past fitToCount, back off shaping on this line while keeping tempo & rate intact
        const unshaped = inst.part
          ? inst.part.phrases(tune, { iteration, last: inst.region === instances.length - 1, ending: inst.ending })
          : []
        console.warn(`perform: relaxing bounce/push shaping on ${part} line ${index + 1} (${bpm} bpm) to fit "${words}"`)
        score = setLine({
          ...baseLineOpts,
          ...(unshaped.length ? { phrases: unshaped } : {}),
        })
      } else {
        throw error
      }
    }
    // sparse lines get breathing room after long word endings and commas before melody/chords are written
    if (!hummed && stressed) score = breatheSparse(score, stressed)
    if (explicitSyllables && explicitSyllables.length === score.notes.filter(([m]) => m > 0).length) {
      score = { ...score, syllables: explicitSyllables }
    }
    return { score, words: stressed, hummed }
  }

  const sing = async (
    inst: ResolvedInstance,
    index: number,
    line: string,
    fitted: Promise<Fitted & { hummed: boolean }>,
    written?: Written,
    key = lineKey(inst.type, index, line, inst.scope),
    explicit?: readonly Phrase[],
  ): Promise<Omit<SungLine, 'at'>> => {
    const { score: tuned, hummed } = await fitted
    const voices = inst.singers
    const sectionMode: ModeName = written?.mode ?? inst.mode
    const leadKey = keyFor(voices[0]!.body, sectionMode)
    const preLed = written
      ? written.midi
        ? sungMidi(tuned, written.midi, written.inflections, written.bend)
        : sungAs(tuned, written.degrees, leadKey)
      : tuned
    let melismaOpt:
      | {
          syllables: NonNullable<Score['syllables']>
          appetite: number
          style?: string
          random: () => number
        }
      | undefined
    if (!hummed && hasMelismaCandidate(preLed)) {
      const leadProfile = resolveSinger(voices[0])
      const baseSyls = preLed.syllables ?? (await resolveAllSyllables(line, inst.lang).catch(() => undefined))
      if (baseSyls && baseSyls.length === preLed.notes.filter(([m]) => m > 0).length) {
        melismaOpt = {
          syllables: baseSyls,
          appetite: leadProfile.style.melismaRate * 0.9,
          style: leadProfile.style.melismaStyle,
          random: wrongness(`melisma:${iteration}:${key}`),
        }
      }
    }
    const { scores } = realizeLine({
      tuned,
      written,
      mode: inst.mode,
      sectionBpm: inst.bpm,
      leadBody: voices[0]!.body,
      harmonyVoices: voices.slice(1),
      harmony: inst.harmony,
      harmonyRandom: wrongness(`harmony:${song.number}:${key}`),
      swing: inst.melody.swing ?? 0,
      rate,
      melisma: melismaOpt,
    })
    const effectiveBlue = Math.max(inst.melody.blue ?? 0, inst.melody.bend ?? 0)
    const takes = voices.map((singer, v) => {
      const score = scores[v]!
      const roleTone = v === 0 ? inst.voiceTone?.lead : inst.voiceTone?.harmony
      const humanized = humanize(score, `${iteration}:${key}:${v}`, inst.humanness, rate)
      const vibrato = roleTone && roleTone.vibratoDepth !== 1
        ? Math.round(clamp(humanized.vibrato * roleTone.vibratoDepth, 0, 110) * 100) / 100
        : humanized.vibrato
      const shapedThroat = applyVoiceTone(throatForBreath(singer.throat, inst.breath), roleTone)
      const blueThroat =
        v === 0 && effectiveBlue > 0
          ? {
              pressure: shapedThroat?.pressure ?? 9,
              tension: shapedThroat?.tension ?? 0.55,
              breathiness: shapedThroat?.breathiness ?? 0.15,
              ...shapedThroat,
              glide: round3(clamp((shapedThroat?.glide ?? 0.025) + 0.028 * effectiveBlue, 0.005, 0.12)),
            }
          : shapedThroat
      const take = {
        ...humanized,
        vibrato,
        // each singer breathes through a throat of their own, optionally shaped by block `breath`, `voice` Tides, and blue glide
        ...blueThroat,
      }
      // a line that would come too quickly is never sung: the iteration fails, and is made again
      keepsPace(take, rate, `"${line}" in iteration ${iteration}, voice ${v}`)
      const fastest = quickest(take)
      // non-English takes pass `lang` directly to Chimera's built-in language front end
      const sungTake = inst.lang !== 'en' && !hummed ? { ...take, lang: inst.lang } : take
      return { voice: singer, score, take: sungTake, fastest }
    })

    const sung = renderAudio
      ? (
          await Promise.all(
            takes.map(async ({ voice: singer, take }, v) => {
              try {
                return {
                  file: await record(take, singer.body),
                  gain: singer.gain,
                  voice: v,
                  take: throatScore(take),
                }
              } catch (error) {
                // a throat that cannot sing this line falls silent for it; the others go on
                console.warn(
                  `a ${singer.body} voice could not sing "${line}": ${error}`,
                )
                return undefined
              }
            }),
          )
        ).filter((s) => s !== undefined)
      : takes.map(({ voice: singer, take }, v) => ({
          file: takeFile(take, singer.body),
          gain: singer.gain,
          voice: v,
          take: throatScore(take),
        }))

    if (hummed) console.warn(`hummed a line with no words to sing: "${line}"`)

    // the line keeps its place in time even if nobody could sing it
    const { score, take, fastest } = takes[0]!
    const [lastPitch, lastBeats] = score.notes.at(-1) ?? [0, 0]
    const rest = lastPitch === 0 ? (lastBeats * 60) / score.bpm : 0
    const file = renderAudio && sung.length > 0 ? await blend(sung).catch(() => '') : ''
    const recordings = renderAudio
      ? [...new Set([...sung.map((s) => s.file), file])].filter(Boolean)
      : []
    // a whole choir is fuller than one voice, but not louder than a throat can bear
    const total = sung.reduce((sum, { gain }) => sum + gain, 0)
    const headroom = Math.min(1, fullness / Math.max(total, 1))
    const own = sung.map((s) => ({ ...s, gain: Math.round(s.gain * headroom * 1000) / 1000 }))
    return {
      part: inst.type,
      region: inst.region,
      words: 'written',
      index,
      lyrics: line,
      file,
      voices: own,
      recordings,
      seconds: scoreSeconds(score),
      enters: take.t0,
      voiced: scoreSeconds(score) - rest,
      ...grownOf(inst.type, index, score, explicit),
      quickest: Math.round(fastest * 1000) / 1000,
      ...(written ? { written } : {}),
      ...instanceTags(inst),
    }
  }

  /**
   * Whispers one written line through Chimera's speaking throat with heavy
   * aspiration (`part-whisper` Perspective) instead of singing it, while keeping
   * the section's harmonic guide (`written`) and bar duration intact so beds align.
   */
  const whisperLine = async (
    inst: ResolvedInstance,
    index: number,
    line: string,
    fitted: Promise<Fitted & { hummed: boolean }>,
    written?: Written,
  ): Promise<Omit<SungLine, 'at'>> => {
    const { score } = await fitted
    const [lead] = inst.singers
    const speech: SpeechSpec = {
      text: line,
      body: lead!.body,
      ...(inst.lang !== 'en' ? { lang: inst.lang } : {}),
      rate: 0.84,
      breathiness: 0.92,
      tension: 0.16,
      pressure: 6.2,
      brightness: 0.22,
      vibratoRate: 4.5,
    }
    const said = await speakInto(speech)
    const barSeconds = scoreSeconds(score)
    const seconds = Math.max(said.seconds + 0.35, barSeconds)
    return {
      part: inst.type,
      region: inst.region,
      words: 'spoken',
      index,
      lyrics: line,
      file: said.file,
      voices: [],
      speech,
      recordings: [said.file],
      seconds,
      enters: 0.06,
      voiced: said.seconds,
      ...(written ? { written } : {}),
      ...instanceTags(inst),
    }
  }

  /** Speaks one line through Chimera's speaking throat, returning exact audio duration and speech spec for Receivers. */
  const speakLine = async (
    inst: ResolvedInstance,
    index: number,
    line: string,
  ): Promise<Omit<SungLine, 'at'>> => {
    const [lead] = inst.singers
    const throat = throatForBreath(lead!.throat, inst.breath)
    const speech: SpeechSpec = {
      text: line,
      body: lead!.body,
      ...(inst.lang !== 'en' ? { lang: inst.lang } : {}),
      rate: inst.extras.rate ?? 0.92,
      ...(throat?.pressure !== undefined ? { pressure: throat.pressure } : {}),
      ...(throat?.tension !== undefined ? { tension: throat.tension } : {}),
      ...(throat?.breathiness !== undefined ? { breathiness: throat.breathiness } : {}),
    }
    const said = await speakInto(speech)
    const pause = 0.35
    return {
      part: inst.type,
      region: inst.region,
      words: 'spoken',
      index,
      lyrics: line,
      file: said.file,
      voices: [],
      speech,
      recordings: [said.file],
      seconds: said.seconds + pause,
      enters: 0.05,
      voiced: said.seconds,
    }
  }

  const songFlowVariant = flowVariantOf(`${song.number}:${mood.character.mode}`)

  /**
   * Performs one fast-paced rhythmic spoken-word (`flow`) line using ONLY its
   * assigned `ResolvedInstance` parameters.
   */
  const flowLine = async (
    inst: ResolvedInstance,
    index: number,
    line: string,
    lineCount: number,
    preResolvedSyls?: Awaited<ReturnType<typeof resolveAllSyllables>>,
    sectionBeat = 0,
    isLastLine = index >= lineCount - 1,
    preScored?: ReturnType<typeof scoreFlowLine>,
  ): Promise<Omit<SungLine, 'at'>> => {
    const baseSyls = preResolvedSyls ?? (await resolveAllSyllables(line, inst.lang).catch(() => undefined))
    if (!baseSyls?.length) {
      return speakLine(inst, index, line)
    }

    const voices = inst.singers
    const lead = voices[0]!
    const leadKey = keyFor(lead.body, inst.mode)
    const sectionSeed = `${song.number}:${iteration}:${inst.type}:${inst.region}`
    const scored =
      preScored ??
      scoreFlowLine({
        lyrics: line,
        syllables: baseSyls,
        bpm: inst.bpm,
        body: lead.body,
        tonic: leadKey.tonic,
        lang: inst.lang,
        pace: inst.extras.pace ?? 1.0,
        lineIndex: index,
        lineCount,
        sectionBeat,
        isLastLine,
        seed: sectionSeed,
        variant: songFlowVariant,
      })

    const leadThroat = applyVoiceTone(throatForBreath(lead.throat, inst.breath), inst.voiceTone?.lead)
    const leadTake: Take = {
      ...scored.lead,
      ...(leadThroat ?? {}),
      t0: 0.05,
      vibrato: 0,
      drift: 0.4,
      glide: 0.016,
      fry: 0,
    }
    // Fast speech runs 68–145 ms/syl (up to ~14.7 syl/s); guard against degenerate collapses
    keepsPace(leadTake, 16, `"${line}" (flow) in iteration ${iteration}`)

    const candidateTakes: { voice: (typeof choir)[number]; voiceIndex: number; take: Take; gain: number }[] = [
      { voice: lead, voiceIndex: 0, take: leadTake, gain: lead.gain },
    ]

    // Optional Hype / Call-and-Response voice punching ONLY the final 1–2 rhyme words
    const hypeParam = inst.extras.hype ?? 0.55
    const effectiveHype = Math.min(1, hypeParam * songFlowVariant.hypeDensity * 1.45)
    if (voices.length > 1 && effectiveHype > 0.02) {
      const hypeRand = wrongness(`flow-hype-pick:${sectionSeed}:${index}`)
      const isCoupletEnd = index % 2 === 1 || index === lineCount - 1
      const triggerChance = isCoupletEnd ? Math.min(0.95, effectiveHype * 1.35) : effectiveHype * 0.45
      if (hypeRand() < triggerChance) {
        // Pick the deepest secondary singer in `voices` for punchy low-register contrast
        const bodyRank = (b: string) => (b === 'male' ? 0 : b === 'female' ? 1 : 2)
        const secondary = voices
          .slice(1)
          .map((singer) => ({ singer, choirIdx: choir.indexOf(singer) }))
          .sort((a, b) => bodyRank(a.singer.body) - bodyRank(b.singer.body))[0]
        if (secondary) {
          const hypeScore = buildHypeScore({
            scored,
            syllables: baseSyls,
            lyrics: line,
            bpm: inst.bpm,
            hypeBody: secondary.singer.body,
            leadBody: lead.body,
            tonic: leadKey.tonic,
            lang: inst.lang,
            seed: `${sectionSeed}:${index}`,
          })
          if (hypeScore) {
            const baseHypeThroat = applyVoiceTone(
              throatForBreath(secondary.singer.throat, inst.breath ?? 'pressed'),
              inst.voiceTone?.harmony,
            )
            const hypeTake: Take = {
              ...hypeScore,
              ...(baseHypeThroat ?? {}),
              t0: 0.05,
              vibrato: 0,
              drift: 0.4,
              glide: 0.015,
              pressure: Math.min(13.5, (baseHypeThroat?.pressure ?? 9.5) + 0.6),
              tension: Math.min(0.82, (baseHypeThroat?.tension ?? 0.58) + 0.04),
              fry: 0,
            }
            keepsPace(hypeTake, 17, `"${line}" (flow hype) in iteration ${iteration}`)
            candidateTakes.push({
              voice: secondary.singer,
              voiceIndex: secondary.choirIdx >= 0 ? secondary.choirIdx : 1,
              take: hypeTake,
              gain: Math.round(lead.gain * 0.78 * 1000) / 1000,
            })
          }
        }
      }
    }

    const sung = renderAudio
      ? (
          await Promise.all(
            candidateTakes.map(async ({ voice: singer, voiceIndex, take, gain }) => {
              try {
                return {
                  file: await record(take, singer.body),
                  gain,
                  voice: voiceIndex,
                  take: throatScore(take),
                }
              } catch (error) {
                console.warn(`a ${singer.body} voice could not speak flow "${line}": ${error}`)
                return undefined
              }
            }),
          )
        ).filter((s) => s !== undefined)
      : candidateTakes.map(({ voice: singer, voiceIndex, take, gain }) => ({
          file: takeFile(take, singer.body),
          gain,
          voice: voiceIndex,
          take: throatScore(take),
        }))

    const [lastPitch, lastBeats] = scored.lead.notes.at(-1) ?? [0, 0]
    const rest = lastPitch === 0 ? (lastBeats * 60) / scored.lead.bpm : 0
    const file = renderAudio && sung.length > 0 ? await blend(sung).catch(() => '') : ''
    const recordings = renderAudio ? [...new Set([...sung.map((s) => s.file), file])].filter(Boolean) : []
    const fastest = quickest(leadTake)
    return {
      part: inst.type,
      region: inst.region,
      words: 'written',
      index,
      lyrics: line,
      file,
      voices: sung,
      recordings,
      seconds: scoreSeconds(scored.lead),
      enters: leadTake.t0,
      voiced: Math.max(0.2, scoreSeconds(scored.lead) - rest),
      quickest: Math.round(fastest * 1000) / 1000,
      ...instanceTags(inst),
    }
  }

  /** Every line fitted to its bars first, by its key: the same line in the same place is fitted once. */
  const fits = new Map<string, Promise<Fitted & { hummed: boolean }>>()
  const linesOf = (content: string) =>
    content
      .split('\n')
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.trim())

  for (const inst of instances) {
    if (inst.words !== 'written' || inst.type === 'flow') continue
    const explicit = phrasesFor(inst)
    for (const { line, index } of linesOf(inst.content)) {
      const key = lineKey(inst.type, index, line, inst.scope)
      if (fits.has(key)) continue
      const fitting = fit(inst, index, line, explicit)
      // a line that cannot be fitted fails the iteration when it is sung, not before
      fitting.catch(() => {})
      fits.set(key, fitting)
    }
  }
  // with two voices, the lead's melody is written over each section's guide before anyone sings
  let written = new Map<string, Written>()
  const regionLineKeys = new Map<number, { keys: string[]; mode: ModeName; shift: number }>()
  if (twoVoices) {
    const counted = new Map<string, number>()
    const unwritten: Unwritten[] = []
    for (const inst of instances) {
      const n = counted.get(inst.type) ?? 0
      counted.set(inst.type, n + 1)
      if (inst.words !== 'written' || inst.type === 'flow') continue
      const nextMusical = instances.slice(inst.region + 1).find((p) => p.words !== 'silent' && p.words !== 'spoken')
      const nextShift = nextMusical ? (nextMusical.progression.shift ?? 0) : undefined
      const regionKeys = linesOf(inst.content).map(({ line, index }) => lineKey(inst.type, index, line, inst.scope))
      regionLineKeys.set(inst.region, { keys: regionKeys, mode: inst.mode, shift: inst.progression.shift ?? 0 })
      unwritten.push({
        name: `${inst.type}:${n}`,
        ending: inst.ending,
        ...(inst.mode !== mood.character.mode ? { mode: inst.mode } : {}),
        ...(inst.type === 'pre-chorus' ? { role: 'pre-chorus' as const } : inst.type === 'bridge' ? { role: 'bridge' as const } : {}),
        ...(inst.bpm !== mood.character.tempo ? { bpm: inst.bpm } : {}),
        progression: await progressionOf(inst.progression, { part: inst.type, place: n, song: song.number }),
        ...(inst.ending === 'half' && nextShift !== undefined && nextShift !== (inst.progression.shift ?? 0) ? { nextShift } : {}),
        melody: inst.melody,
        ...(inst.extras.strophe ? { strophe: inst.type } : {}),
        lines: await Promise.all(
          linesOf(inst.content).map(async ({ line, index }) => {
            const key = lineKey(inst.type, index, line, inst.scope)
            return { key, index, fitted: await fits.get(key)! }
          }),
        ),
      })
    }
    const { MELODY_SPRINKLE, MELODY_GUIDE } = getEnv()
    const [lead] = choir
    written = writeSections({
      sections: unwritten,
      iteration,
      mode: mood.character.mode,
      bpm: mood.character.tempo,
      lead: { key: keyFor(lead!.body, mood.character.mode), body: lead!.body },
      before: new Map(before.flatMap((line) => (line.written ? [[`${line.written.section}:${line.index}`, line.written] as const] : []))),
      sprinkle: MELODY_SPRINKLE,
      pull: MELODY_GUIDE,
    })
  }

  /** Extracts the actual composed melody notes and boundary chords of a written region for adjacent bridge binding. */
  const regionWrittenEdge = (regionIdx: number) => {
    const info = regionLineKeys.get(regionIdx)
    if (!info || info.keys.length === 0) return undefined
    const [lead] = choir
    const key = keyFor(lead!.body, info.mode)
    const notesOf = (w: Written | undefined): [number, number][] | undefined => {
      if (!w) return undefined
      const midis = w.midi?.length ? w.midi : w.degrees.map((d) => degreeToMidi(d, key))
      return midis.length ? midis.map((m): [number, number] => [m, 1]) : undefined
    }
    const firstW = written.get(info.keys[0]!)
    const lastW = written.get(info.keys.at(-1)!)
    return {
      firstNotes: notesOf(firstW),
      lastNotes: notesOf(lastW),
      firstChord: firstW?.guide.chords[0],
      lastChord: lastW?.guide.chords.at(-1),
      shift: info.shift,
    }
  }

  for (const inst of instances) {
    const s = inst.region
    if (inst.words === 'silent') {
      const dur =
        inst.seconds ??
        inst.part?.durationSeconds?.(inst.tempo ?? inst.bpm, inst.extras.seconds !== undefined ? { seconds: inst.extras.seconds } : {}) ??
        inst.extras.seconds ??
        4
      order.push(
        Promise.resolve({
          part: inst.type,
          region: s,
          words: 'silent',
          index: 0,
          lyrics: '',
          file: '',
          voices: [],
          recordings: [],
          seconds: dur,
          enters: 0,
          voiced: 0,
          unheard: true,
        }),
      )
      continue
    }
    if (inst.words === 'spoken') {
      const spokenLines = linesOf(inst.content)
      if (spokenLines.length === 0) {
        order.push(
          Promise.resolve({
            part: inst.type,
            region: s,
            words: 'spoken',
            index: 0,
            lyrics: '',
            file: '',
            voices: [],
            recordings: [],
            seconds: inst.seconds ?? 2,
            enters: 0,
            voiced: 0,
            unheard: true,
          }),
        )
        continue
      }
      for (const { line, index } of spokenLines) {
        order.push(speakLine(inst, index, line))
      }
      continue
    }
    if (inst.type === 'bridge') {
      let prevEdge: ReturnType<typeof regionWrittenEdge>
      for (let p = s - 1; p >= 0; p--) {
        prevEdge = regionWrittenEdge(p)
        if (prevEdge) break
      }
      let nextEdge: ReturnType<typeof regionWrittenEdge>
      for (let n = s + 1; n < instances.length; n++) {
        nextEdge = regionWrittenEdge(n)
        if (nextEdge) break
      }
      const neighbor: BridgeNeighbor = {
        fromNotes: prevEdge?.lastNotes,
        toNotes: nextEdge?.firstNotes,
        fromChord: prevEdge?.lastChord,
        toChord: nextEdge?.firstChord,
        ...(nextEdge?.shift !== undefined ? { nextShift: nextEdge.shift } : {}),
      }
      const key = lineKey('bridge', s, '')
      if (!takes.has(key)) takes.set(key, bridge(inst, neighbor))
      order.push(takes.get(key)!)
      continue
    }
    if (inst.words === 'none') {
      // wordless musical section (e.g. `interlude`): fixed bars or free-time seconds; guide & bed carry the sound
      const dur =
        inst.seconds ??
        inst.part?.durationSeconds?.(inst.tempo ?? inst.bpm, inst.extras.bars !== undefined ? { bars: inst.extras.bars } : {}) ??
        ((inst.extras.bars ?? 8) * 4 * 60) / inst.bpm
      order.push(
        Promise.resolve({
          part: inst.type,
          region: s,
          words: 'none',
          index: 0,
          lyrics: '',
          file: '',
          voices: [],
          recordings: [],
          seconds: dur,
          enters: 0,
          voiced: 0,
          unheard: true,
          resolvedProgression: inst.progression,
          ...instanceTags(inst),
        }),
      )
      continue
    }
    const explicit = phrasesFor(inst)
    const writtenLines = linesOf(inst.content)
    if (writtenLines.length === 0) {
      // keep 1-to-1 alignment with regions when an extra written part has no lines yet (e.g. iteration 1)
      order.push(
        Promise.resolve({
          part: inst.type,
          region: s,
          words: 'written',
          index: 0,
          lyrics: '',
          file: '',
          voices: [],
          recordings: [],
          seconds: inst.seconds ?? 2,
          enters: 0,
          voiced: 0,
          unheard: true,
          ...instanceTags(inst),
        }),
      )
      continue
    }
    if (inst.type === 'flow') {
      // Score the entire `flow` section sequentially with a rolling `sectionBeat` cursor so
      // lines enjamb continuously across barlines and only the final line snaps to a bar boundary.
      const resolvedAll = await Promise.all(writtenLines.map(({ line }) => resolveAllSyllables(line, inst.lang).catch(() => undefined)))
      const lead = inst.singers[0]!
      const leadKey = keyFor(lead.body, inst.mode)
      const sectionSeed = `${song.number}:${iteration}:${inst.type}:${s}`
      let sectionBeat = 0
      for (let i = 0; i < writtenLines.length; i++) {
        const { line, index } = writtenLines[i]!
        const baseSyls = resolvedAll[i]
        const isLastLine = i === writtenLines.length - 1
        const preScored = baseSyls?.length
          ? scoreFlowLine({
              lyrics: line,
              syllables: baseSyls,
              bpm: inst.bpm,
              body: lead.body,
              tonic: leadKey.tonic,
              lang: inst.lang,
              pace: inst.extras.pace ?? 1.0,
              lineIndex: index,
              lineCount: writtenLines.length,
              sectionBeat,
              isLastLine,
              seed: sectionSeed,
              variant: songFlowVariant,
            })
          : undefined
        if (preScored) sectionBeat += preScored.beats
        const key = lineKey(inst.type, index, line, `${inst.scope}@r${s}@b${Math.round(sectionBeat * 4)}`)
        if (!takes.has(key)) {
          takes.set(key, flowLine(inst, index, line, writtenLines.length, baseSyls, sectionBeat - (preScored?.beats ?? 0), isLastLine, preScored))
        }
        order.push(takes.get(key)!.then((sungLine) => ({ ...sungLine, region: s })))
      }
      continue
    }
    for (const { line, index } of writtenLines) {
      const key = lineKey(inst.type, index, line, inst.scope)
      if (!takes.has(key)) {
        takes.set(
          key,
          inst.whisper
            ? whisperLine(inst, index, line, fits.get(key)!, written.get(key))
            : sing(inst, index, line, fits.get(key)!, written.get(key), key, explicit),
        )
      }
      order.push(takes.get(key)!.then((sungLine) => ({ ...sungLine, region: s })))
    }
  }

  let at = 0
  return (await Promise.all(order)).map((line) => {
    const placed = { ...line, at }
    at += line.seconds
    return placed
  })
}
