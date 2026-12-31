// The composer writes one iteration at a time, always from the one before.
//
// A Song is a run of iterations in the same Mood. When a new Song begins,
// the Mood drifts: one description lets go, and the song chooses the one
// that arrives, from the last words it sang. A new choir is gathered to sing
// it, and the verses of the tune take one small step. Within a Song, the
// tune's Variations take turns. Everything else the composer needs, it reads
// from the last page of the diary.
//
// A Song lasts as long as its Arrangement says: its turns and one, two for the Song as it always was. The wrongness that
// once made some Songs longer than others now chooses its Perspectives: a
// few ways the Song is heard differently from the usual, drawn when it
// begins, before its weather drifts, and kept in the diary with it. Their
// Settings are what the Studio's hooks follow for the whole Song.

import { chooseMusicianism, firstMood, hear, nextMood, type Mood, type Musicianism } from 'mood'
import type { ShowWorld } from 'shows'
import { fieldsOf, iterationsOf, partsById, tempoOf, type Arrangement, type Part } from 'parts'
import { firstFinnishLyrics, firstLyrics, firstSpanishLyrics, forgotten, longWear, versesOf, wordinessWords, wordyCount, wornDeep, writeLyrics, type ExtraPartAsk, type Fitting, type Lyrics, type Memories, type RefrainMode } from 'song'
import { countSyllables, firstChoir, gather, type Choir } from 'vocals'
import {
  evolve,
  firstTune,
  fitToCount,
  keyFor,
  mostSyllables,
  placementOf,
  shapePhrases,
  sidesOf,
  spacing,
  unfamiliarVerse,
  variations,
  vocalRange,
  wrongness,
  type Tune,
} from 'melody'
import { stressedLine } from './stressed.js'
import { defaults, perspectivesFor, type Chosen, type Settings } from 'perspectives'
import { applyTides, positionOf, readTides, type TideReading } from 'tides'
import type { Diary, Page, SongPlace } from './diary.js'
import { applyQueuedMood, applyQueuedSettings, type QueuedSongSpec } from './queue.js'

export type Iteration = {
  iteration: bigint
  mood: Mood
  /** The voices singing this Song, the lead first. */
  choir: Choir
  /** The Song's tune, as it is passed on to the next Song. */
  tune: Tune
  /** Which of the Song's Variations this iteration sings, from 0. */
  variation: number
  /** The tune this iteration sings: the Song's tune, or one of its Variations. */
  sung: Tune
  /** True for the first iteration of a Song, when the Mood has just changed. */
  beginsSong: boolean
  /** Which Song this is, where it began, and how long it lasts. */
  song: SongPlace
  lyrics: Lyrics
  /** The Perspectives the Song is heard from. */
  perspectives: Chosen[]
  /** What the Studio's hooks follow for this iteration: the defaults, moved by the Tides, as the Song's Perspectives turned them. */
  settings: Settings
  /** Where each Tide stood for this iteration. */
  tides?: TideReading[]
  /** How many syllables a second its voices may sing at most. */
  rate: number
}

/** The Arrangement a new Song takes, and how many iterations it makes: its turns and one. */
export type Take = { id: string; iterations: number }

/** The Arrangement a Song is made as when its page does not say: the Song as it always was. */
export const songAsItAlwaysWas = 'the-song'

/** What a Song that begins takes: one fixed Take, or a chooser asked for the new Song's number. */
export type TakeSource = Take | ((song: bigint) => Take)

export type ComposerOptions = {
  /** What a Song that begins now is made as: the Arrangement it takes, and so how many iterations it lasts. */
  take: TakeSource
  /** Looks up an Arrangement by id so per-region parameters and tempi can shape lyric fitting. */
  arrangementOf?: (id: string) => Promise<Arrangement> | Arrangement
  /**
   * For a rehearsal: the Perspectives every Song is heard from, by name,
   * drafts too, instead of drawing them.
   */
  heardFrom?: readonly string[]
  /** How many descriptions a Mood blends. */
  moodCount: number
  /** How many voices a choir gathers. */
  choirSize: number
  /** How many Variations of the tune take turns within a Song. */
  variationCount: number
  /** How many syllables a second a voice may sing at most, for every Song that begins from now on. */
  rate: number
  /** What the mind remembers at this sitting, its own and heard, to tell its story from in the verses. */
  memories?: Memories
  /** Optional manual production-queue overrides applied when a new Song begins. */
  queued?: QueuedSongSpec
  /** Optional themed Show world (seasonal firstMood, bands, instruments, weather, default perspectives). */
  world?: ShowWorld
  /** True for temporary/themed Shows so prompts never invoke the "song that never ends" concept (defaults to `Boolean(world)`). */
  temporary?: boolean
  /** Additional mood descriptions to avoid repeating (e.g. later doors when replacing an unrevealed Song in-place). */
  avoidMoods?: readonly string[]
}

/**
 * Where an iteration stands among the Songs, from the page before it. A Song goes on as it began: its Arrangement and its length are the page's, kept until it
 * ends, whatever the Studio is asked to take now. A new Song takes `take`: the Arrangement chosen, and its turns and one for its length. Pages written before
 * Songs had their own lengths are read as they were then: every Song `take.iterations` long, counted from the very first iteration, made as the Song as it always was.
 */
export function placeOf(
  iteration: bigint,
  last: Page | undefined,
  take: TakeSource,
): { beginsSong: boolean; number: bigint; began: bigint; lasts: number; arrangement: string } {
  const resolveTake = (number: bigint) => (typeof take === 'function' ? take(number) : take)
  const begins = (number: bigint) => {
    const picked = resolveTake(number)
    return { beginsSong: true, number, began: iteration, lasts: Math.max(1, picked.iterations), arrangement: picked.id }
  }
  // the song counts from one: its first Song is Song 1
  if (!last) return begins(1n)
  const before: SongPlace =
    last.song ??
    (() => {
      const length = BigInt(Math.max(1, resolveTake(1n).iterations))
      return {
        number: `${BigInt(last.iteration) / length}`,
        began: `${BigInt(last.iteration) - (BigInt(last.iteration) % length)}`,
        lasts: Number(length),
      }
    })()
  const began = BigInt(before.began)
  if (iteration - began < BigInt(before.lasts)) {
    return { beginsSong: false, number: BigInt(before.number), began, lasts: before.lasts, arrangement: before.arrangement ?? songAsItAlwaysWas }
  }
  return begins(BigInt(before.number) + 1n)
}

/** Per-field wordiness, tempo, bounce, and push overrides read from an Arrangement's regions in one pass. */
export type FieldHearing = { tempo?: number; bounce?: number; push?: number }
export type FieldOverride = { wordiness?: number; tempo?: number; bounce?: number; push?: number; hearings?: FieldHearing[] }

const classicFields = new Set<string>(['firstVerse', 'secondVerse', 'thirdVerse', 'chorus', 'finalChorus'])

/**
 * Combines the Song's wordiness Tide with an Arrangement region's relative
 * `wordiness` bias (centered at 0.5). Preserves an Arrangement's internal arc
 * (e.g. a sparser opening verse rising into a denser pre-chorus) while letting
 * every Arrangement breathe across Songs with the Tide instead of pinning all
 * Songs to the same middle density.
 */
export function blendWordiness(tide: number, regional?: number): number {
  if (regional === undefined) return tide
  return Math.min(1, Math.max(0, tide + (regional - 0.5) * 0.8))
}

const numOf = (v: number | string | undefined): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

/**
 * Builds `ExtraPartAsk` entries for any written or spoken region in `pass` whose
 * root field is not one of the five classic `Lyrics` fields.
 */
export function extraPartsFor(
  arrangement: Arrangement,
  pass: number,
  sung: Tune,
  moodTempo: number,
  rate: number,
  parts: ReadonlyMap<string, Part>,
  lyrics: Settings['lyrics'] = defaults(1).lyrics,
  lang: 'en' | 'fi' | 'es' = 'en',
  melody: Settings['melody'] = defaults(1).melody,
): ExtraPartAsk[] {
  const passOf = iterationsOf(arrangement.instances, arrangement.turns)
  const fields = fieldsOf(arrangement.instances, undefined, parts)
  const tempi = tempoOf(arrangement.instances, arrangement.tempo)
  const seen = new Set<string>()
  const asks: ExtraPartAsk[] = []
  for (const [i, instance] of arrangement.instances.entries()) {
    if (passOf[i] !== pass) continue
    const field = fields[i]
    if (!field || classicFields.has(field) || seen.has(field)) continue
    const part = parts.get(instance.part)
    if (!part || (part.words !== 'written' && part.words !== 'spoken')) continue
    seen.add(field)
    const lines = Math.max(1, Math.round(numOf(instance.parameters?.lines) ?? part.lines ?? (part.words === 'spoken' ? 2 : 4)))
    if (part.words === 'spoken') {
      asks.push({
        name: field,
        part: part.id,
        lines,
        spoken: true,
        ...(part.instruction ? { instruction: part.instruction } : {}),
      })
      continue
    }
    const raw = tempi[i]
    const bpm = typeof raw === 'number' ? raw : moodTempo
    const wordiness = blendWordiness(lyrics.verse.wordiness, numOf(instance.parameters?.wordiness))
    const effectiveBounce = numOf(instance.parameters?.bounce) ?? melody.verse.bounce ?? 0
    const effectivePush = numOf(instance.parameters?.push) ?? melody.verse.push ?? 0
    const basePhrases = part.phrases(sung, { iteration: 1n, last: false })
    const phrases = (effectiveBounce > 0 || effectivePush > 0) && basePhrases.length ? shapePhrases(basePhrases, effectiveBounce, effectivePush) : basePhrases
    const k = spacing(bpm, rate)
    const counts = Array.from({ length: lines }, (_, line) => {
      const m = part.measure({ line, tune: sung, tempo: bpm, rate, parameters: { ...(instance.parameters ?? {}), wordiness, bounce: effectiveBounce, push: effectivePush } })
      return { target: m.target, most: m.most }
    })
    const note = wordinessWords(wordiness)
    const measureLine = (text: string) => countSyllables(text, lang)
    const fallbackPhrases = effectiveBounce > 0 || effectivePush > 0 ? shapePhrases(sung.verse, effectiveBounce, effectivePush) : sung.verse
    const check = async (line: number, text: string): Promise<'fits' | 'grace' | 'refused'> => {
      const syllables = await measureLine(text).catch(() => 0)
      if (syllables < 1) return 'refused'
      const cap = counts[line % counts.length]?.most
      if (part.id === 'flow') {
        // Fast rhythmic spoken word rides its own 68–145 ms/syl speech grid rather than singing bars
        const hardMax = cap !== undefined ? cap + 3 : 24
        if (syllables > hardMax) return 'refused'
        return cap !== undefined && syllables > cap ? 'grace' : 'fits'
      }
      const phrase = phrases[line % phrases.length] ?? fallbackPhrases[line % fallbackPhrases.length]!
      if (cap !== undefined && syllables > cap + 2) return 'refused'
      const words = await stressedLine(text, syllables, { lang })
      if (!words) {
        if (syllables > mostSyllables(phrase, k)) return 'refused'
        return cap !== undefined && syllables > cap ? 'grace' : 'fits'
      }
      const fit = fitToCount(phrase, words, k, effectivePush)
      if (!fit) return 'refused'
      if (fit.grown) return 'grace'
      return cap !== undefined && syllables > cap ? 'grace' : 'fits'
    }
    asks.push({
      name: field,
      part: part.id,
      lines,
      ...(part.instruction ? { instruction: part.instruction } : {}),
      counts,
      check,
      measure: measureLine,
      ...(note ? { say: note } : {}),
    })
  }
  return asks
}

/** Extracts the strophic verse refrain mode (`tail-1`, `tail-2`, `head-1`, `head-2`) declared on an Arrangement's pass, if any. */
export function refrainOf(arrangement: Arrangement, pass: number): RefrainMode | undefined {
  const passOf = iterationsOf(arrangement.instances, arrangement.turns)
  for (const [i, instance] of arrangement.instances.entries()) {
    if (passOf[i] !== pass) continue
    const r = instance.parameters?.refrain
    if (r === 'tail-1' || r === 'tail-2' || r === 'head-1' || r === 'head-2') return r
  }
  return undefined
}

/** Whether the Arrangement's pass delivers its chorus as spoken word rather than sung bars. */
export function hasSpokenChorus(arrangement: Arrangement, pass: number): boolean {
  const passOf = iterationsOf(arrangement.instances, arrangement.turns)
  return arrangement.instances.some((inst, i) => passOf[i] === pass && inst.part === 'chorus' && inst.parameters?.delivery === 'spoken')
}

/**
 * Extracts per-field overrides from an Arrangement for a single pass: the first explicit `wordiness` on an instance mapping to that Lyrics field, the fastest
 * numeric tempo, the highest bounce/push, and every hearing's `(tempo, bounce, push)` tuple so fitted words fit every hearing of the field.
 */
export function fieldOverrides(arrangement: Arrangement, pass: number, moodTempo: number): Partial<Record<keyof Lyrics, FieldOverride>> {
  const passOf = iterationsOf(arrangement.instances, arrangement.turns)
  const fields = fieldsOf(arrangement.instances)
  const tempi = tempoOf(arrangement.instances, arrangement.tempo)
  const found: Partial<Record<keyof Lyrics, FieldOverride>> = {}
  for (const [i, instance] of arrangement.instances.entries()) {
    if (passOf[i] !== pass) continue
    const rawField = fields[i]
    if (!rawField || !classicFields.has(rawField)) continue
    const field = rawField as keyof Lyrics
    const current = (found[field] ??= {})
    const w = numOf(instance.parameters?.wordiness)
    if (w !== undefined && current.wordiness === undefined) current.wordiness = w
    const b = numOf(instance.parameters?.bounce)
    if (b !== undefined && (current.bounce === undefined || b > current.bounce)) current.bounce = b
    const p = numOf(instance.parameters?.push)
    if (p !== undefined && (current.push === undefined || p > current.push)) current.push = p
    const raw = tempi[i]
    const bpm = raw === 'mood' ? moodTempo : raw
    if (typeof bpm === 'number' && (current.tempo === undefined || bpm > current.tempo)) current.tempo = bpm
    if (typeof bpm === 'number' || b !== undefined || p !== undefined) {
      const hearing: FieldHearing = {
        ...(typeof bpm === 'number' ? { tempo: bpm } : {}),
        ...(b !== undefined ? { bounce: b } : {}),
        ...(p !== undefined ? { push: p } : {}),
      }
      const list = (current.hearings ??= [])
      if (!list.some((h) => h.tempo === hearing.tempo && h.bounce === hearing.bounce && h.push === hearing.push)) {
        list.push(hearing)
      }
    }
  }
  // drop entries that neither override wordiness/bounce/push nor differ from moodTempo
  for (const field of Object.keys(found) as (keyof Lyrics)[]) {
    const entry = found[field]!
    if (entry.tempo === moodTempo) delete entry.tempo
    // Only keep per-hearing tuples when hearings differ in bounce or push (otherwise fastest `tempo` alone dominates)
    if (
      entry.hearings &&
      (entry.hearings.length <= 1 ||
        entry.hearings.every((h) => h.bounce === entry.hearings![0]!.bounce && h.push === entry.hearings![0]!.push))
    ) {
      delete entry.hearings
    }
    if (entry.wordiness === undefined && entry.tempo === undefined && entry.bounce === undefined && entry.push === undefined && !entry.hearings?.length) {
      delete found[field]
    }
  }
  return found
}

/**
 * What a line of the song is written to, at this tempo and rate: each
 * line's count, from the tune it will be sung to, and the check of how a
 * written line fits its bars, by its syllables and their stress as the
 * throat counts them.
 */
export function fittingFor(
  sung: Tune,
  tempo: number,
  rate: number,
  lyrics: Settings['lyrics'] = defaults(1).lyrics,
  overrides?: Partial<Record<keyof Lyrics, FieldOverride>>,
  lang: 'en' | 'fi' | 'es' = 'en',
  measure?: (text: string) => Promise<number>,
  melody: Settings['melody'] = defaults(1).melody,
): Fitting {
  const phrasesForPart = (part: 'verse' | 'chorus', bounce?: number, push?: number) => {
    const base = part === 'chorus' ? sung.chorus : sung.verse
    const effectiveBounce = bounce ?? melody[part].bounce ?? 0
    const effectivePush = push ?? melody[part].push ?? 0
    return effectiveBounce > 0 || effectivePush > 0 ? shapePhrases(base, effectiveBounce, effectivePush) : base
  }
  const measureLine = measure ?? ((text: string) => countSyllables(text, lang))
  const countsFor = (part: 'verse' | 'chorus', bpm: number, wordiness: number, bounce?: number, push?: number) => {
    const k = spacing(bpm, rate)
    const phrases = phrasesForPart(part, bounce, push)
    return phrases.map((phrase, line) => {
      const count = { target: phrase.notes.length, most: mostSyllables(phrase, k) }
      // the chorus's first line, the number, is never touched by wordiness
      return part === 'chorus' && line === 0 ? count : wordyCount(count, wordiness)
    })
  }
  const checkAt = (part: 'verse' | 'chorus', bpm: number, counts?: readonly { target: number; most: number }[], bounce?: number, push?: number) => {
    const k = spacing(bpm, rate)
    const effectivePush = push ?? melody[part].push ?? 0
    const phrases = phrasesForPart(part, bounce, effectivePush)
    return async (line: number, text: string): Promise<'fits' | 'grace' | 'refused'> => {
      const syllables = await measureLine(text).catch(() => 0)
      if (syllables < 1) return 'refused'
      const phrase = phrases[line % phrases.length]!
      const cap = counts?.[line % counts.length]?.most
      // strictly enforce sparse ceilings (> cap + 2 is refused, cap + 1..2 allowed only under grace)
      if (cap !== undefined && syllables > cap + 2) return 'refused'
      const words = await stressedLine(text, syllables, { lang })
      // a line whose stress cannot be read is counted only
      if (!words) {
        if (syllables > mostSyllables(phrase, k)) return 'refused'
        return cap !== undefined && syllables > cap ? 'grace' : 'fits'
      }
      const fit = fitToCount(phrase, words, k, effectivePush)
      if (!fit) return 'refused'
      if (fit.grown) return 'grace'
      return cap !== undefined && syllables > cap ? 'grace' : 'fits'
    }
  }
  const verseCounts = countsFor('verse', tempo, lyrics.verse.wordiness)
  const chorusCounts = countsFor('chorus', tempo, lyrics.chorus.wordiness)
  const checkVerse = checkAt('verse', tempo, verseCounts)
  const checkChorus = checkAt('chorus', tempo, chorusCounts)
  const checkVerseRelaxed = checkAt('verse', tempo, undefined)
  const checkChorusRelaxed = checkAt('chorus', tempo, undefined)
  // how wordy each part's lines are told to be: the chorus's first line, the number, is never touched
  const say = {
    ...(wordinessWords(lyrics.verse.wordiness) ? { verse: wordinessWords(lyrics.verse.wordiness) } : {}),
    ...(wordinessWords(lyrics.chorus.wordiness) ? { chorus: wordinessWords(lyrics.chorus.wordiness) } : {}),
  }
  const strictest = (checks: Array<(line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>>) => {
    if (checks.length === 1) return checks[0]!
    return async (line: number, text: string): Promise<'fits' | 'grace' | 'refused'> => {
      let verdict: 'fits' | 'grace' | 'refused' = 'fits'
      for (const fn of checks) {
        const one = await fn(line, text)
        if (one === 'refused') return 'refused'
        if (one === 'grace') verdict = 'grace'
      }
      return verdict
    }
  }
  const fields: NonNullable<Fitting['fields']> = {}
  if (overrides) {
    for (const [field, override] of Object.entries(overrides) as [keyof Lyrics, FieldOverride | undefined][]) {
      if (!override) continue
      const part: 'verse' | 'chorus' = field === 'chorus' ? 'chorus' : 'verse'
      const bpm = override.tempo ?? tempo
      const wordiness = blendWordiness(lyrics[part].wordiness, override.wordiness)
      const hearings: FieldHearing[] = override.hearings?.length
        ? override.hearings
        : [{ tempo: bpm, bounce: override.bounce, push: override.push }]
      const allCounts = hearings.map((h) => countsFor(part, h.tempo ?? bpm, wordiness, h.bounce ?? override.bounce, h.push ?? override.push))
      const counts = allCounts[0]!.map((c, idx) => ({
        target: Math.min(...allCounts.map((list) => list[idx]!.target)),
        most: Math.min(...allCounts.map((list) => list[idx]!.most)),
      }))
      const note = wordinessWords(wordiness)
      const needsCheck =
        bpm !== tempo ||
        override.wordiness !== undefined ||
        override.bounce !== undefined ||
        override.push !== undefined ||
        hearings.length > 1
      fields[field] = {
        counts,
        ...(note ? { say: note } : {}),
        ...(needsCheck
          ? {
              check: strictest(hearings.map((h) => checkAt(part, h.tempo ?? bpm, counts, h.bounce ?? override.bounce, h.push ?? override.push))),
              checkRelaxed: strictest(hearings.map((h) => checkAt(part, h.tempo ?? bpm, undefined, h.bounce ?? override.bounce, h.push ?? override.push))),
            }
          : {}),
      }
    }
  }
  return {
    verse: verseCounts,
    chorus: chorusCounts,
    ...(Object.keys(say).length ? { say } : {}),
    ...(Object.keys(fields).length ? { fields } : {}),
    check: (part, line, text) => (part === 'chorus' ? checkChorus(line, text) : checkVerse(line, text)),
    checkRelaxed: (part, line, text) => (part === 'chorus' ? checkChorusRelaxed(line, text) : checkVerseRelaxed(line, text)),
    measure: measureLine,
  }
}

export async function composer(
  diary: Diary,
  {
    take,
    arrangementOf,
    moodCount,
    choirSize,
    variationCount,
    rate: rateNow,
    heardFrom,
    memories = forgotten,
    queued,
    world,
    temporary = Boolean(world),
    avoidMoods,
  }: ComposerOptions,
) {
  let last: Page | undefined = await diary.lastPage()
  // the Tides and Parts, read once
  const [tides, parts] = await Promise.all([readTides(), partsById()])

  /** Where the song wakes up: the iteration after the last one it wrote down. */
  const wakesAt = last ? BigInt(last.iteration) + 1n : 1n

  /** The tune an iteration sings: its Variation, of the verse the Song plays, which may be written for it alone. */
  const tuneSung = (tune: Tune, choir: Choir, settings: Settings, mood: Mood, song: string, variation: number): Tune => {
    // in a Song heard that way, its verse is played to a melody written for it alone;
    // the tune it remembers, and passes on to the next Song, is the one it had
    const [lead] = choir
    const played: Tune = settings['verse-tune'].unfamiliar
      ? {
          ...tune,
          verse: unfamiliarVerse(tune.verse, {
            key: keyFor(lead!.body, mood.character.mode),
            range: vocalRange[lead!.body],
            random: wrongness(`unfamiliar:${song}`),
          }),
        }
      : tune
    return variations(played, variationCount, song, settings.development)[variation]!
  }

  async function compose(iteration: bigint): Promise<Iteration> {
    const place = placeOf(iteration, last, take)
    // which of the Song's Variations this iteration sings, and how fast its voices may sing
    const variation = Number(iteration - place.began) % Math.max(1, variationCount)
    const rate = place.beginsSong ? (queued?.rate ?? rateNow) : (last?.rate ?? rateNow)
    const { beginsSong } = place
    const song = `${place.number}`
    let mood: Mood
    let choir: Choir
    let tune: Tune
    let lyrics: Lyrics
    let perspectives: Chosen[] = []
    let musicianism: Musicianism = !last
      ? (queued?.musicianism ?? 'band')
      : beginsSong
        ? (queued?.musicianism ?? chooseMusicianism(song, world?.musicianism))
        : (last.song?.musicianism ?? 'band')
    // the defaults, moved by every Tide to where it stands at this iteration, its Song's place and how far through it
    const tided = applyTides(defaults(choirSize), tides, positionOf(song, Number(iteration - place.began), place.lasts), world?.tides)
    let settings = tided.settings
    if (!last) {
      // the very first iteration there has ever been (or the opening of a themed Show)
      const openingMood = world?.firstMood ?? firstMood
      mood = queued ? applyQueuedMood(openingMood, queued) : openingMood
      choir = [...(world?.firstChoir ?? firstChoir)].slice(0, queued?.choir ?? choirSize)
      tune = firstTune
      if (world) {
        const lang: 'en' | 'fi' = world.defaultLanguage ?? 'en'
        if (lang === 'fi') settings = { ...settings, language: { code: 'fi' } }
      }
      if (queued) settings = applyQueuedSettings(settings, queued)
      if (world) {
        const lang: 'en' | 'fi' = world.defaultLanguage ?? 'en'
        const seedLyrics = world.firstLyrics ?? (lang === 'fi' ? firstFinnishLyrics : firstLyrics)
        const arrangement = arrangementOf ? await arrangementOf(place.arrangement) : undefined
        const currentSung = tuneSung(tune, choir, settings, mood, song, variation)
        const overrides = arrangement ? fieldOverrides(arrangement, 0, mood.character.tempo) : undefined
        const extras = arrangement ? extraPartsFor(arrangement, 0, currentSung, mood.character.tempo, rate, parts, settings.lyrics, lang, settings.melody) : undefined
        const refrain = arrangement ? refrainOf(arrangement, 0) : undefined
        const spokenChorus = arrangement ? hasSpokenChorus(arrangement, 0) : false
        if (extras?.length || world.lyricGuidance || world.chorus || refrain) {
          const baseFitting = fittingFor(currentSung, mood.character.tempo, rate, settings.lyrics, overrides, lang, undefined, settings.melody)
          const fitting: Fitting = spokenChorus
            ? {
                ...baseFitting,
                check: (part, line, text) => (part === 'chorus' ? Promise.resolve('fits') : baseFitting.check(part, line, text)),
                fields: baseFitting.fields ? Object.fromEntries(Object.entries(baseFitting.fields).filter(([k]) => k !== 'chorus')) : undefined,
              }
            : baseFitting
          const chorusCount = world.chorus?.countBy === 'song' ? place.number : iteration
          lyrics = await writeLyrics(iteration, mood.descriptions, seedLyrics, memories, {
            fitting,
            ...(extras?.length ? { extras } : {}),
            lang,
            temporary,
            ...(world.lyricGuidance ? { guidance: world.lyricGuidance } : {}),
            ...(world.extraSeeds ? { seeds: world.extraSeeds } : {}),
            ...(world.chorus ? { chorus: world.chorus, chorusCount } : {}),
            ...(world.lexicon ? { lexicon: world.lexicon } : {}),
            ...(world.avoidWords ? { avoid: world.avoidWords } : {}),
            ...(refrain ? { refrain } : {}),
          })
        } else {
          lyrics = seedLyrics
        }
      } else {
        lyrics = firstLyrics
      }
    } else {
      // a new Song's Perspectives are drawn before anything else, since one may turn its weather
      const beginningArrangement = beginsSong && arrangementOf ? await arrangementOf(place.arrangement) : undefined
      if (beginsSong) {
        const pinnedOnly = queued?.perspectives ?? heardFrom ?? world?.perspectives?.only
        ;({ perspectives, settings } = await perspectivesFor(song, {
          choirSize,
          base: tided.settings,
          ...(beginningArrangement?.minPerspectives ? { minCount: beginningArrangement.minPerspectives } : {}),
          ...(pinnedOnly !== undefined
            ? { only: pinnedOnly }
            : world?.perspectives
              ? { always: world.perspectives.always, exclude: world.perspectives.exclude }
              : {}),
        }))
      } else {
        perspectives = last.perspectives ?? []
        // the Song's Perspectives turn again, on top of where the Tides stand now: the same Turns, a little further along
        settings = await perspectivesFor(song, { choirSize, base: tided.settings, only: perspectives.map(({ slug }) => slug) })
          .then((resolved) => resolved.settings)
          // a Perspective no longer there: the Song goes on as its first iteration was turned, the Tides moved along
          .catch(() => applyTides({ ...tided.settings, ...last!.settings }, tides, positionOf(song, Number(iteration - place.began), place.lasts), world?.tides).settings)
      }
      // the last words sung shape the weather of the next Song (or a queued Song may pin weather/character explicitly)
      const words = [last.lyrics.thirdVerse, last.lyrics.finalChorus].join('\n')
      if (beginsSong) {
        if (queued?.mood?.length) {
          const allCharacterPinned =
            queued.mode !== undefined &&
            queued.tempo !== undefined &&
            queued.sound !== undefined &&
            queued.lead !== undefined &&
            queued.breath !== undefined
          const character = allCharacterPinned
            ? last.mood.character
            : await hear(queued.mood, last.mood.character, world, { musicianism })
          mood = applyQueuedMood({ descriptions: [...queued.mood], character, remembered: last.mood.remembered }, queued)
        } else {
          // For finite themed Shows (e.g. a 24-door Advent calendar), let every new Song invent completely fresh moods
          // and pass every prior mood from the Show's diary so no earlier door's weather is recycled.
          const priorMoods =
            temporary || avoidMoods?.length
              ? [
                  ...new Set([
                    ...(temporary ? (await diary.recent({ count: 64, before: iteration })).flatMap((p) => p.mood.descriptions) : []),
                    ...(avoidMoods ?? []),
                  ]),
                ]
              : undefined
          const drifted = await nextMood(last.mood, moodCount, {
            words,
            letGo: temporary ? moodCount : settings.drift.letGo,
            world,
            musicianism,
            ...(priorMoods?.length ? { avoid: priorMoods } : {}),
          })
          mood = queued ? applyQueuedMood(drifted, queued) : drifted
        }
      } else {
        mood = last.mood
      }
      if (beginsSong && queued) settings = applyQueuedSettings(settings, queued)
      // pages written before there was a choir are sung by the first choir
      const remembered = last.choir ?? firstChoir.slice(0, choirSize)
      // the Mood names who leads and how the choir breathes, if the mind heard it
      const targetChoirSize = queued?.singers?.length ?? queued?.choir ?? settings.choir.size
      choir = beginsSong
        ? gather(targetChoirSize, Math.random, mood.character.voice, {
            high: sidesOf(placementOf(settings.harmony), targetChoirSize - 1).map((side) => side === 'above'),
            morph: settings.voice?.lead.morph,
            harmonyMorph: settings.voice?.harmony.morph,
            mood: `${mood.descriptions.join(' ')} ${mood.character.sound ?? ''} ${mood.character.mode}`,
            roster: world?.roster,
            singers: queued?.singers,
          })
        : remembered
      // pages written before the tune could change remember the tune it was born with
      const known = last.tune ?? firstTune
      tune = beginsSong ? evolve(known, song) : known
      // keep English, Finnish, and Spanish lyric lineages separate across diary transitions
      const lang: 'en' | 'fi' | 'es' = settings.language?.code ?? 'en'
      const pageLang = (page: Page): 'en' | 'fi' | 'es' => page.settings?.language?.code ?? 'en'
      const recentPages = await diary.recent({ count: longWear, before: iteration })
      const sameLangPages = recentPages.filter((page) => pageLang(page) === lang)
      const previousLyrics =
        pageLang(last) === lang
          ? last.lyrics
          : sameLangPages.reduce<Page | undefined>(
              (latest, page) => (!latest || BigInt(page.iteration) > BigInt(latest.iteration) ? page : latest),
              undefined,
            )?.lyrics ?? (lang === 'fi' ? firstFinnishLyrics : lang === 'es' ? firstSpanishLyrics : firstLyrics)
      // the words the song has leaned on for a day or so rest, until they are not worn so deep
      const deep = wornDeep(
        sameLangPages.map(({ lyrics }) => versesOf(lyrics)),
        mood.descriptions,
      )
      if (deep.length) console.log(`iteration ${iteration} lets rest the words worn deep: ${deep.join(', ')}`)
      // the words are written to the tune they will be sung to, each line to its count
      const arrangement = arrangementOf ? await arrangementOf(place.arrangement) : undefined
      const pass = Number(iteration - place.began)
      const currentSung = tuneSung(tune, choir, settings, mood, song, variation)
      const overrides = arrangement ? fieldOverrides(arrangement, pass, mood.character.tempo) : undefined
      const extras = arrangement ? extraPartsFor(arrangement, pass, currentSung, mood.character.tempo, rate, parts, settings.lyrics, lang, settings.melody) : undefined
      const refrain = arrangement ? refrainOf(arrangement, pass) : undefined
      const spokenChorus = arrangement ? hasSpokenChorus(arrangement, pass) : false
      const baseFitting = fittingFor(currentSung, mood.character.tempo, rate, settings.lyrics, overrides, lang, undefined, settings.melody)
      const fitting: Fitting = spokenChorus
        ? {
            ...baseFitting,
            check: (part, line, text) => (part === 'chorus' ? Promise.resolve('fits') : baseFitting.check(part, line, text)),
            fields: baseFitting.fields ? Object.fromEntries(Object.entries(baseFitting.fields).filter(([k]) => k !== 'chorus')) : undefined,
          }
        : baseFitting
      const chorusCount = world?.chorus?.countBy === 'song' ? place.number : iteration
      lyrics = await writeLyrics(iteration, mood.descriptions, previousLyrics, memories, {
        deep,
        fitting,
        ...(extras?.length ? { extras } : {}),
        lang,
        temporary,
        ...(world?.lyricGuidance ? { guidance: world.lyricGuidance } : {}),
        ...(world?.extraSeeds ? { seeds: world.extraSeeds } : {}),
        ...(world?.chorus ? { chorus: world.chorus, chorusCount } : {}),
        ...(world?.lexicon ? { lexicon: world.lexicon } : {}),
        ...(world?.avoidWords ? { avoid: world.avoidWords } : {}),
        ...(refrain ? { refrain } : {}),
      })
    }
    const where: SongPlace = {
      number: song,
      began: `${place.began}`,
      lasts: place.lasts,
      arrangement: place.arrangement,
      musicianism,
    }
    const sung = tuneSung(tune, choir, settings, mood, song, variation)
    last = {
      iteration: iteration.toString(),
      mood,
      choir,
      tune,
      song: where,
      perspectives,
      settings,
      rate,
      lyrics,
      written: new Date().toISOString(),
    }
    await diary.write(last)
    return {
      iteration,
      mood,
      choir,
      tune,
      variation,
      sung,
      beginsSong,
      song: where,
      lyrics,
      perspectives,
      settings,
      tides: tided.readings,
      rate,
    }
  }

  return { wakesAt, compose }
}
