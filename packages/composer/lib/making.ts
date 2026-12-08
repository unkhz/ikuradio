// What a Song makes, as the pages of the Tune, the Lyrics, the Score, the Beds and the Song say it (plan "Evolution of
// Song", step 7): illustrated from the first tune and sample words, each read from the package that owns it. The words
// are a sample, and their syllables are counted by a rough rule (a vowel, and the letters round it), since the throat
// that counts them as a person would does not run here.

import {
  RHYTHM_PROFILES,
  bluePitchClasses,
  breatheSparse,
  bridgeBeats,
  chordBassMidi,
  chordUpperMidi,
  chorusHook,
  chordsHeard,
  compass,
  composeBridge,
  degreeToMidi,
  evolve,
  firstTune,
  fitPhrase,
  fitToCount,
  growOnReciting,
  harmonizeChoir,
  harmonyModeOf,
  inflectMelody,
  isChromaticGuide,
  journey,
  keyFor,
  modes,
  motifIds,
  parameterizeBridge,
  patternIds,
  placementOf,
  profileForBounce,
  realizeLine,
  roaming,
  scaleFamilies,
  shapePhrases,
  shortestBeats,
  spacing,
  traditional,
  variations,
  vocalRange,
  writeSections,
  wrongness,
  type BridgeChordHint,
  type GuideChord,
  type ModeName,
  type MotifId,
  type NoteInflection,
  type PatternId,
  type PhonemeSyllable,
  type Phrase,
  type Progression,
  type Score,
  type SectionMelody,
  type SectionRole,
  type Singer,
  type Tune,
} from 'melody'
import { arrange, chorusOpening, firstLyrics, stresses, type Lyrics } from 'song'
import { fieldsOf, readArrangements, readTracks, type Part, type PartRecord } from 'parts'
import { layoutOf } from './layout.js'
import { timelineOf } from './timeline.js'

type Syllables = { stresses: number[]; comma?: boolean }
/** A word of a line: its syllables' stress, and whether the dictionary knew it (else they were counted by a rough rule). */
export type Word = { text: string; stresses: number[]; comma: boolean; rough: boolean }

/** The pieces of a word, a vowel and the letters round it: a rough count of its syllables, for a word the dictionary does not know. */
export function piecesOf(word: string): string[] {
  const letters = word.replace(/[^a-z']/gi, '')
  const pieces = letters.match(/[^aeiouy']*[aeiouy]+(?:'?s$|[^aeiouy]+$)?/gi)
  // a silent final e does not make a syllable of its own
  if (pieces && pieces.length > 1 && /^[^aeiouy]*e$/i.test(pieces.at(-1)!)) pieces.pop()
  return pieces?.length ? pieces : [letters]
}

/** The rough stress of a word: its first syllable is main when it has more than one; a short word is light, a long one main. */
const roughStresses = (text: string): number[] => {
  const count = piecesOf(text).length
  return Array.from({ length: count }, (_, i) => (count === 1 ? (text.length > 3 ? 1 : 0) : i === 0 ? 1 : 0))
}

/**
 * Words as the bar fit sees them, with their syllables counted from the pronouncing dictionary the song already uses
 * (the throat's, read by `stresses` in the song package), and by a rough rule only for a word it does not know, or when
 * the throat has not been built here: those are marked `rough`.
 */
export async function wordsOf(line: string): Promise<Word[]> {
  // hyphens let words apart, as the throat sings them
  const raws = line.replace(/[-–—]+/g, ' ').split(/\s+/).filter(Boolean)
  return Promise.all(
    raws.map(async (raw) => {
      const text = raw.replace(/[,.;:!?]+$/, '')
      const [heard] = await stresses(text).catch(() => [])
      return { text, stresses: heard?.stresses ?? roughStresses(text), comma: /[,;:.!?]$/.test(raw), rough: !heard?.stresses }
    }),
  )
}

const forFit = (words: readonly Word[]): Syllables[] => words.map(({ stresses, comma }) => ({ stresses, ...(comma ? { comma } : {}) }))

/** How many syllables a line has. */
export const syllablesOf = (words: readonly Word[]) => words.reduce((sum, word) => sum + word.stresses.length, 0)

/** How long a phrase is, its rest included, in beats. */
export const lengthOf = (phrase: Phrase) => phrase.notes.reduce((sum, [, beats]) => sum + beats, 0) + phrase.rest

/** A phrase as a page draws it. */
export type Drawn = { notes: [number, number][]; rest: number; reciting?: number }
const drawn = (phrase: Phrase, reciting?: number): Drawn => ({ notes: phrase.notes.map(([degree, beats]): [number, number] => [degree, beats]), rest: phrase.rest, ...(reciting !== undefined ? { reciting } : {}) })

// ---- the Tune

/** How many Songs the tune is evolved for, to show its phrases moving step by step. */
const evolved = 6

/** What changed between two phrases: one flag to each note. */
const changed = (a: Phrase, b: Phrase) => a.notes.map(([degree, beats], i) => degree !== b.notes[i]?.[0] || beats !== b.notes[i]?.[1])

/**
 * The tune, by its own names: each of its keys (`Object.keys(firstTune)`) with its phrases as drawn, the reciting note ringed;
 * which of them evolve from Song to Song and which stay; the evolving ones a step at a time; and a Song's Variations.
 */
export function tuneAnswer({ songs = evolved }: { songs?: number } = {}) {
  const names = Object.keys(firstTune) as (keyof Tune)[]
  const steps: Tune[] = [firstTune]
  for (let i = 1; i <= songs; i++) steps.push(evolve(steps[i - 1]!, `composer:${i}`))
  const made = variations(firstTune, 4, 'composer', { ornaments: 1, steps: 1 })
  const moves = (tunes: readonly Tune[], key: keyof Tune) => tunes.some((tune) => JSON.stringify(tune[key]) !== JSON.stringify(firstTune[key]))
  // the reciting note is the melody's, kept by the hook the tune was born with
  const hooks: Partial<Record<keyof Tune, readonly Phrase[]>> = { chorus: chorusHook }
  const recitingOf = (key: keyof Tune, i: number) => (hooks[key]?.[i] as { reciting?: number } | undefined)?.reciting
  const phrasesOf = (tune: Tune, key: keyof Tune, from?: Tune) =>
    tune[key].map((phrase, i) => ({ ...drawn(phrase, recitingOf(key, i)), changed: from ? changed(from[key][i]!, phrase) : phrase.notes.map(() => false) }))
  const hookKey = names.find((key) => hooks[key] !== undefined)
  const profiles = RHYTHM_PROFILES.map((profile, idx) => {
    const bounce = RHYTHM_PROFILES.length > 1 ? idx / (RHYTHM_PROFILES.length - 1) : 0
    const base = hookKey ? firstTune[hookKey] : firstTune[names[0]!]
    const shaped = shapePhrases(base, bounce)
    return {
      name: profile.name,
      bounce: Math.round(bounce * 100) / 100,
      innerHold: profile.innerHold,
      finalHold: profile.finalHold,
      innerRest: profile.innerRest,
      finalRest: profile.finalRest,
      phrases: shaped.map((phrase, i) => drawn(phrase, hookKey ? recitingOf(hookKey, i) : undefined)),
    }
  })
  return {
    names,
    born: Object.fromEntries(names.map((key) => [key, phrasesOf(firstTune, key)])),
    evolves: names.filter((key) => moves(steps, key)),
    stays: names.filter((key) => !moves(steps, key)),
    evolution: steps.map((tune, step) => ({ step, tunes: Object.fromEntries(names.map((key) => [key, phrasesOf(tune, key, step ? steps[step - 1] : undefined)])) })),
    variations: made.map((tune, variation) => ({ variation, tunes: Object.fromEntries(names.map((key) => [key, phrasesOf(tune, key, firstTune)])) })),
    varies: names.filter((key) => moves(made, key)),
    profiles,
  }
}

// ---- the Lyrics

/** The Arrangement the pages of what a Song makes are drawn from: the Song as it always was, which `arrange()` in the song package lays out. */
export const songsArrangement = 'the-song'

/** That Arrangement, if it is there and active. */
async function theSong(records: readonly PartRecord[], arrangementsDir: string, id: string = songsArrangement) {
  return (await readArrangements(records, arrangementsDir)).find(({ arrangement, state }) => arrangement.id === id && state === 'active')
}

/** The Lyrics field each instance sings, by name: the parts package's, which the Studio asks too. */
export { fieldsOf }

const sampleWordiness = [0.2, 0.5, 0.9]
const written = (part: Part) => part.words === 'written'

/** The part whose first line is not the mind's to write but the Song's age (found by asking each part for its fixed line), if one is. */
export function ageIn(records: readonly PartRecord[]): string | undefined {
  return records.find(({ part }) => part.fixedLine?.(0, { iteration: 1n, last: false }) !== undefined)?.part.id
}

/** The five fields of Lyrics, the instances of the Arrangement each fills, each line's count at a tempo, and the Song's age growing. */
export async function lyricsAnswer(records: readonly PartRecord[], arrangementsDir: string, tempo: number, rate = 6) {
  const fields = Object.keys(firstLyrics) as (keyof Lyrics)[]
  const first = await theSong(records, arrangementsDir)
  const fieldOf = first ? fieldsOf(first.arrangement.instances) : []
  const fills = first ? first.arrangement.instances.map(({ name, part }, i) => ({ instance: name, part, field: fieldOf[i] })) : []
  const lines = records.filter(({ part }) => written(part)).map(({ part }) => {
    const count = part.phrases(firstTune, { iteration: 1n, last: false }).length || 4
    return {
      part: part.id,
      lines: Array.from({ length: count }, (_, line) => ({
        line,
        counts: sampleWordiness.map((wordiness) => ({ wordiness, ...part.measure({ line, tune: firstTune, tempo, rate, parameters: { wordiness } }) })),
      })),
    }
  })
  return { fields, arrangement: first?.arrangement.id, fills, tempo, rate, lines, ageIn: ageIn(records), age: await Promise.all([1, 12, 2548].map((iteration) => ageOf(BigInt(iteration), tempo, rate))) }
}

/** The Song's age as the first line of its refrain: its words, and how many bars it grows past its phrase on the reciting note. */
export async function ageOf(iteration: bigint, tempo: number, rate: number) {
  const text = chorusOpening(iteration)
  const words = await wordsOf(text)
  const phrase = { ...firstTune.chorus[0]!, reciting: chorusHook[0]!.reciting }
  const fitted = growOnReciting(phrase, forFit(words), spacing(tempo, rate))
  return {
    iteration: Number(iteration),
    text,
    syllables: syllablesOf(words),
    rough: words.some((word) => word.rough),
    grown: fitted ? Math.round((lengthOf(fitted) - lengthOf(firstTune.chorus[0]!)) / 4) : undefined,
  }
}

// ---- the Score

/** Sample words, a line to each phrase of a verse: the words of a Song the radio sang. */
export const sampleVerse = ["In the crystal memory of a winter's night,", 'I sang of a snowflake in defiance, bright.', 'It did not melt, as others swiftly did,', 'Eternity in fragile form, my bid.']

/** How the page sets a word under its notes: pixels to a beat, to a letter, between two, and to a row. The server places the words by it, so none can be set over another. */
export const captionScale = { beat: 56, glyph: 6.8, gap: 5, row: 13 } as const

export type Caption = { text: string; at: number; row: number; rough: boolean }

/**
 * The words under the notes of a line, a word under the note its first syllable stands on and a dash (the mark a hymnal
 * uses) under each note that carries the rest of it; a caption goes on the first row where it does not touch the one before.
 */
export function captionsOf(words: readonly Word[], notes: readonly (readonly [number, number])[]): Caption[] {
  const { beat, glyph, gap } = captionScale
  const syllables = words.flatMap((word) => word.stresses.map((_, i) => ({ text: i === 0 ? word.text : '–', rough: word.rough })))
  const ends: number[] = []
  let at = 0
  const captions: Caption[] = []
  for (const [n, [, beats]] of notes.entries()) {
    const syllable = syllables[n]
    if (syllable) {
      const x = at * beat
      let row = ends.findIndex((end) => end <= x)
      if (row < 0) row = ends.length
      ends[row] = x + syllable.text.length * glyph + gap
      captions.push({ ...syllable, at, row })
    }
    at += beats
  }
  return captions
}

/** A line fitted to its phrase: its words, the notes they stand on, the words set under them, and whether it fitted, grew, or did not. */
export async function fittedLine(phrase: Phrase, line: string, tempo: number, rate: number, push = 0) {
  const words = await wordsOf(line)
  const k = spacing(tempo, rate)
  const fit = fitToCount(phrase, forFit(words), k, push)
  return {
    words,
    syllables: syllablesOf(words),
    phrase: drawn(phrase, (phrase as { reciting?: number }).reciting),
    fitted: fit ? drawn(fit.phrase) : undefined,
    captions: fit ? captionsOf(words, fit.phrase.notes) : [],
    grown: fit?.grown ?? 0,
    fits: Boolean(fit),
  }
}

/** The grid a voice sings on, and a verse's four sample lines and the age line, as the Score sets them. */
export async function scoreAnswer(records: readonly PartRecord[], tempo: number, rate: number) {
  const k = spacing(tempo, rate)
  return {
    tempo,
    rate,
    k,
    scale: captionScale,
    ageIn: ageIn(records),
    // a syllable no sooner than k sixteenths after the one before
    lines: await Promise.all(sampleVerse.map((line, i) => fittedLine(firstTune.verse[i]!, line, tempo, rate))),
    // the first line of the refrain, as the Song's age, which grows when the words outgrow the phrase
    age: await Promise.all([1, 12, 2548].map((iteration) => ageLine(iteration, k))),
  }
}

/** The Song's age as the first line of its refrain, fitted to its phrase on the reciting note: where it is set, and how many bars it grows. */
export async function ageLine(iteration: number, k: number) {
  const opening = chorusOpening(BigInt(iteration))
  const words = await wordsOf(opening)
  const phrase = { ...firstTune.chorus[0]!, reciting: chorusHook[0]!.reciting }
  const grown = growOnReciting(phrase, forFit(words), k)
  return {
    iteration,
    text: opening,
    words,
    phrase: drawn(phrase, chorusHook[0]!.reciting),
    fitted: grown ? drawn(grown) : undefined,
    captions: grown ? captionsOf(words, grown.notes) : [],
    grownBars: grown ? Math.round((lengthOf(grown) - lengthOf(firstTune.chorus[0]!)) / 4) : undefined,
  }
}

// ---- the Beds

/** The kind of a bed for an instance: a part with words keeps its name; one with none is told the parts either side of it. */
export const kindOf = (part: Part, before?: string, after?: string) => (part.words === 'none' ? `${part.id}:${before ?? 'start'}>${after ?? 'end'}` : part.id)

/** Sample full-cadence lines for audible harmony/melody comparison examples in the Composer. */
export const sampleRefrain = [
  'Ring out the bells across the winter snow,',
  'Silver and gold where the lanterns glow,',
  'Step through the cold on a bright refrain,',
  'Singing the morning home again.',
]

/** Curated parameter presets spanning solemn chorale, bright carol, smoky blues, and late-night jazz (using core parameters only). */
export const harmonyPresets = [
  {
    id: 'solemn-chorale',
    title: 'Solemn chorale',
    note: 'Classic baseline: wandering ii/iii/vi chords, inverted bass, low choir, hymn rests, stepwise lead.',
    mode: 'ionian' as ModeName,
    tempo: 80,
    ending: 'full' as const,
    clarity: 0,
    grounding: 0,
    color: 0,
    lift: 0,
    tension: 0,
    bounce: 0,
    leap: 0,
    blue: 0,
    swing: 0,
    push: 0,
  },
  {
    id: 'warm-folk',
    title: 'Warm folk lilt',
    note: 'Middle ground: balanced primary triads, anchored bass, alternating choir, gentle trochee lift.',
    mode: 'ionian' as ModeName,
    tempo: 98,
    ending: 'full' as const,
    clarity: 0.55,
    grounding: 0.5,
    color: 0,
    lift: 0.5,
    tension: 0,
    bounce: 0.34,
    leap: 0.4,
    blue: 0,
    swing: 0,
    push: 0,
  },
  {
    id: 'bright-carol',
    title: 'Bright carol (Tonttumarssi)',
    note: 'Upbeat major carol from core parameters alone: I/IV/V clarity, root bass, lifted choir, march bounce, hook leaps.',
    mode: 'ionian' as ModeName,
    tempo: 118,
    ending: 'full' as const,
    clarity: 0.92,
    grounding: 0.9,
    color: 0,
    lift: 0.85,
    tension: 0,
    bounce: 0.67,
    leap: 0.82,
    blue: 0,
    swing: 0,
    push: 0,
  },
  {
    id: 'dark-hymn',
    title: 'Dark modal hymn',
    note: 'Candlelit Aeolian minor: rich secondary chords, contrapuntal bass, choir below lead, gentle lilt.',
    mode: 'aeolian' as ModeName,
    tempo: 82,
    ending: 'half' as const,
    clarity: 0.2,
    grounding: 0.15,
    color: 0,
    lift: 0,
    tension: 0,
    bounce: 0.17,
    leap: 0.15,
    blue: 0,
    swing: 0,
    push: 0,
  },
  {
    id: 'smoky-blues',
    title: 'Smoky blues',
    note: 'Dominant I7/IV7/V7 color, b3/b5/b7 blue inflections, triplet swing, pushed off-beat phrasing, gritty choir shells.',
    mode: 'mixolydian' as ModeName,
    tempo: 88,
    ending: 'full' as const,
    clarity: 0.72,
    grounding: 0.75,
    color: 0.92,
    lift: 0.25,
    tension: 0.65,
    bounce: 0.17,
    leap: 0.35,
    blue: 0.9,
    swing: 0.85,
    push: 0.75,
  },
  {
    id: 'late-jazz',
    title: 'Late-night jazz',
    note: 'Extended 7th/9th ii–V–I & tritone-sub color, close choir guide-tone shells, pushed syncopation, warm jazz swing.',
    mode: 'dorian' as ModeName,
    tempo: 102,
    ending: 'full' as const,
    clarity: 0.18,
    grounding: 0.35,
    color: 0.88,
    lift: 0.55,
    tension: 0.92,
    bounce: 0.34,
    leap: 0.45,
    blue: 0.55,
    swing: 0.78,
    push: 0.85,
  },
] as const

/** Axis Radar archetype presets spanning blues, nursery shuttle, modern pop, modal vamp, jazz, chorale, altered minor, and whole-tone. */
export const radarPresets = [
  {
    id: 'kind-hearted-blues',
    title: 'Kind Hearted Blues',
    note: '12-bar blues cycle in 6-note blues scale, AAB call-and-response, dominant I7/IV7/V7, neutral-third scoops & b5 cries.',
    mode: 'blues' as ModeName,
    pattern: 'blues-12' as PatternId,
    motif: 'aab' as MotifId,
    tempo: 78,
    ending: 'full' as const,
    chordPace: 0.25,
    departure: 0.1,
    voicing: 0.45,
    grounding: 0.9,
    repeat: 0.85,
    leap: 0.3,
    bounce: 0.2,
    swing: 0.75,
    push: 0.4,
    lift: 0.25,
    tension: 0.35,
    bend: 0.9,
  },
  {
    id: 'childrens-shuttle',
    title: "Children's shuttle",
    note: 'Dead-simple 5-note major pentatonic over bare I–V triads, AABB catchy nursery couplets, zero clutter.',
    mode: 'major-pentatonic' as ModeName,
    pattern: 'shuttle' as PatternId,
    motif: 'aabb' as MotifId,
    tempo: 104,
    ending: 'full' as const,
    chordPace: 0.35,
    departure: 0,
    voicing: 0,
    grounding: 0.95,
    repeat: 0.9,
    leap: 0.45,
    bounce: 0.5,
    swing: 0,
    push: 0,
    lift: 0.8,
    tension: 0,
    bend: 0,
  },
  {
    id: 'modern-pop-4',
    title: 'Modern pop 4-chord',
    note: 'Locked 1-bar I–V–vi–IV loop with ABAB repeating hook, lifted choir, and &–of–4 syncopated push.',
    mode: 'ionian' as ModeName,
    pattern: 'pop-4' as PatternId,
    motif: 'abab' as MotifId,
    tempo: 112,
    ending: 'full' as const,
    chordPace: 0.5,
    departure: 0.1,
    voicing: 0.15,
    grounding: 0.85,
    repeat: 0.75,
    leap: 0.6,
    bounce: 0.5,
    swing: 0,
    push: 0.45,
    lift: 0.55,
    tension: 0.1,
    bend: 0.15,
  },
  {
    id: 'dorian-vamp',
    title: 'Hypnotic Dorian vamp',
    note: 'Held 2-bar i–IV Dorian shuttle with repeating riff cell and warm modal sway.',
    mode: 'dorian' as ModeName,
    pattern: 'shuttle' as PatternId,
    motif: 'riff' as MotifId,
    tempo: 88,
    ending: 'half' as const,
    chordPace: 0.15,
    departure: 0.05,
    voicing: 0.05,
    grounding: 0.95,
    repeat: 0.8,
    leap: 0.25,
    bounce: 0.25,
    swing: 0.15,
    push: 0.2,
    lift: 0.3,
    tension: 0.15,
    bend: 0.3,
  },
  {
    id: 'jazz-cycle',
    title: 'Jazz breaking the cycle',
    note: 'Melodic minor half-bar ii–V–I changes with tritone subs, 9th shells, triplet swing, and pushed phrasing.',
    mode: 'melodic' as ModeName,
    pattern: 'jazz' as PatternId,
    motif: 'free' as MotifId,
    tempo: 102,
    ending: 'full' as const,
    chordPace: 0.75,
    departure: 0.85,
    voicing: 0.9,
    grounding: 0.45,
    repeat: 0.15,
    leap: 0.45,
    bounce: 0.34,
    swing: 0.8,
    push: 0.7,
    lift: 0.55,
    tension: 0.85,
    bend: 0.45,
  },
  {
    id: 'chorale-anchor',
    title: '16th-c. Chorale',
    note: 'Word-driven Aeolian counterpoint: inverted triads, low choir, zero microbends, through-composed stepwise lines.',
    mode: 'aeolian' as ModeName,
    pattern: 'free' as PatternId,
    motif: 'free' as MotifId,
    tempo: 76,
    ending: 'full' as const,
    chordPace: 0.95,
    departure: 0,
    voicing: 0,
    grounding: 0,
    repeat: 0,
    leap: 0,
    bounce: 0,
    swing: 0,
    push: 0,
    lift: 0,
    tension: 0,
    bend: 0,
  },
  {
    id: 'desert-hijaz',
    title: 'Desert Phrygian shuttle',
    note: 'Phrygian-dominant I–bII shuttle highlighting the dramatic augmented-second interval with AAB vocal phrasing.',
    mode: 'phrygian-dominant' as ModeName,
    pattern: 'shuttle' as PatternId,
    motif: 'aab' as MotifId,
    tempo: 84,
    ending: 'half' as const,
    chordPace: 0.3,
    departure: 0.15,
    voicing: 0.1,
    grounding: 0.8,
    repeat: 0.65,
    leap: 0.35,
    bounce: 0.25,
    swing: 0.1,
    push: 0.2,
    lift: 0.4,
    tension: 0.25,
    bend: 0.35,
  },
  {
    id: 'whole-tone-noir',
    title: 'Whole-tone chromatic',
    note: 'Symmetric whole-tone scale floating over smooth chromatic root motion and modern choir color.',
    mode: 'whole-tone' as ModeName,
    pattern: 'chromatic' as PatternId,
    motif: 'free' as MotifId,
    tempo: 86,
    ending: 'full' as const,
    chordPace: 0.55,
    departure: 0.8,
    voicing: 0.5,
    grounding: 0.35,
    repeat: 0.2,
    leap: 0.3,
    bounce: 0.15,
    swing: 0,
    push: 0.25,
    lift: 0.5,
    tension: 0.65,
    bend: 0.2,
  },
] as const

export type ChoirSampleOptions = {
  mode?: ModeName
  ending?: 'half' | 'full'
  pattern?: PatternId
  motif?: MotifId
  chordPace?: number
  departure?: number
  voicing?: number
  clarity?: number
  grounding?: number
  color?: number
  lift?: number
  tension?: number
  bounce?: number
  leap?: number
  repeat?: number
  blue?: number
  bend?: number
  swing?: number
  push?: number
  seed?: number
  /** Optional vocal ceiling in scale steps below compass top (0 = full height, 6 = low). */
  ceiling?: number
  /** Optional span cost per step from lowest to highest note (0 = free). */
  span?: number
  /** Optional travel cost per step of all intervals (0 = free). */
  travel?: number
  /** Optional lyric density (0 = sparse, 0.5 = medium, 1 = dense) using deterministic sample pools. */
  wordiness?: number
  /** Vocal ensemble size for this section: solo (lead only), duet (2 voices), choir (3 voices), or none (guide only). */
  singers?: 'solo' | 'duet' | 'choir' | 'none'
  /** Optional harmonic section role passed to cyclic pattern templates. */
  sectionRole?: SectionRole
}

const sampleSparse = [
  'Quiet silver night,',
  'Falling snow is bright.',
  'Cold and still we stay,',
  'Till the break of day.',
]

const sampleWordy = [
  'In the shimmering crystalline memory of a midnight winter sky,',
  'Every solitary silver lantern softly glows and drifts on by,',
  'Through the quiet evergreen valleys where the frozen rivers wind,',
  'We are singing out a timeless melody that lingers in the mind.',
]

function sampleLinesFor(ending: 'half' | 'full', wordiness?: number): readonly string[] {
  if (wordiness !== undefined) {
    if (wordiness < 0.34) return sampleSparse
    if (wordiness > 0.68) return sampleWordy
  }
  return ending === 'full' ? sampleRefrain : sampleVerse
}

const romanUpper = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const
const romanLower = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'] as const
const chromaticUpper = ['I', 'bII', 'II', 'bIII', 'III', 'IV', 'bV', 'V', 'bVI', 'VI', 'bVII', 'VII'] as const
const chromaticLower = ['i', 'bii', 'ii', 'biii', 'iii', 'iv', 'bv', 'v', 'bvi', 'vi', 'bvii', 'vii'] as const

function extensionSuffix(ext: GuideChord['extension']): string {
  if (!ext) return ''
  if (ext === 'm7b5') return 'ø7'
  if (ext === 'min7') return '7'
  if (ext === 'min9') return '9'
  return ext
}

function chordLabel(chord: GuideChord, mode: readonly number[]): { roman: string; quality: 'major' | 'minor' | 'dim' | 'aug' } {
  const ext = chord.extension
  if (chord.semitone !== undefined) {
    const s = ((chord.semitone % 12) + 12) % 12
    const q = chord.quality ?? 'minor'
    const suffix = extensionSuffix(ext)
    if (ext === 'm7b5') return { roman: `${chromaticLower[s]!}ø7`, quality: 'dim' }
    if (q === 'major') return { roman: `${chromaticUpper[s]!}${suffix}`, quality: 'major' }
    if (q === 'minor') return { roman: `${chromaticLower[s]!}${suffix}`, quality: 'minor' }
    if (q === 'diminished') return { roman: `${chromaticLower[s]!}°${suffix}`, quality: 'dim' }
    return { roman: `${chromaticUpper[s]!}+${suffix}`, quality: 'aug' }
  }
  const h = harmonyModeOf(mode)
  const r = ((chord.root % 7) + 7) % 7
  const above = (steps: number) => (((h[(r + steps) % 7]! - h[r]!) % 12) + 12) % 12
  const third = above(2)
  const fifth = above(4)
  const suffix = extensionSuffix(ext)
  if (ext === 'm7b5') return { roman: `${romanLower[r]!}ø7`, quality: 'dim' }
  if (third === 4 && fifth === 7) return { roman: `${romanUpper[r]!}${suffix}`, quality: 'major' }
  if (third === 3 && fifth === 7) return { roman: `${romanLower[r]!}${suffix}`, quality: 'minor' }
  if (third === 3 && fifth === 6) return { roman: `${romanLower[r]!}°${suffix}`, quality: 'dim' }
  return { roman: `${romanUpper[r]!}+${suffix}`, quality: 'aug' }
}

/** Builds neutral wordless IPA vowel syllables matching a fitted line's stresses so `decorateMelismas` runs identically to Studio. */
function wordlessSyllablesFor(score: Score, words: readonly Word[]): PhonemeSyllable[] {
  const marks = words.flatMap((word) =>
    word.stresses.map((stress, i) => ({
      stress,
      wordEnd: i === word.stresses.length - 1,
      comma: i === word.stresses.length - 1 && word.comma,
    })),
  )
  const soundingIndices: number[] = []
  for (let i = 0; i < score.notes.length; i++) {
    if (score.notes[i]![0] > 0) soundingIndices.push(i)
  }
  return soundingIndices.map((ni, si) => {
    const meta = marks[si] ?? { stress: 0, wordEnd: true, comma: false }
    const nextNote = score.notes[ni + 1]
    const phraseEnd = si === soundingIndices.length - 1 || Boolean(meta.comma) || !nextNote || nextNote[0] <= 0
    return {
      text: 'aa',
      onset: [],
      nucleus: { ipa: 'ɑ', stress: meta.stress },
      coda: [],
      wordEnd: meta.wordEnd,
      phraseEnd,
    }
  })
}

/**
 * Runs the exact shared Studio melody & choir pipeline (`shapePhrases` -> `fitToCount` ->
 * `breatheSparse` -> `writeSections` -> `realizeLine`: `sungMidi`/`sungAs` -> `decorateMelismas` ->
 * `swingScore` -> `harmonizeChoir`) for a section. Smooth in-place parameter comparisons come
 * directly from `melody`'s core coupled Gumbel-Max sampling and stage-isolated PRNGs rather than
 * any Composer-only anchor hack.
 */
export async function buildSectionSample({
  partId,
  phrases,
  tempo,
  mode = 'aeolian',
  ending = 'half',
  pattern,
  motif,
  chordPace,
  departure,
  voicing,
  clarity = 0,
  grounding = 0,
  color = 0,
  lift = 0,
  tension = 0,
  bounce = 0,
  leap = 0,
  repeat = 0,
  blue = 0,
  bend,
  swing = 0,
  push = 0,
  seed = 0,
  ceiling,
  span = 0,
  travel = 0,
  wordiness,
  singers = 'choir',
  sectionRole,
}: {
  partId: string
  phrases: readonly Phrase[]
  tempo: number
} & ChoirSampleOptions) {
  const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0))
  const cl = clamp01(clarity)
  const gr = clamp01(grounding)
  const col = clamp01(color)
  const li = clamp01(lift)
  const ten = clamp01(tension)
  const bo = clamp01(bounce)
  const lp = clamp01(leap)
  const rep = clamp01(repeat)
  const bl = clamp01(blue)
  const bnd = bend !== undefined ? clamp01(bend) : bl
  const effBlue = Math.max(bl, bnd)
  const sw = clamp01(swing)
  const psh = clamp01(push)
  const activePattern: PatternId = pattern ?? 'free'
  const activeMotif: MotifId = motif ?? 'free'
  const effectiveCeiling = ceiling !== undefined && Number.isFinite(ceiling) ? Math.max(0, Math.min(6, ceiling)) : 2
  const effSpan = Number.isFinite(span) ? Math.max(0, span) : 0
  const effTravel = Number.isFinite(travel) ? Math.max(0, travel) : 0
  const rate = 6

  const sampleLines = sampleLinesFor(ending, wordiness)
  const shaped = bo > 0 || psh > 0 ? shapePhrases(phrases, bo, psh) : phrases
  const leadKey = keyFor('female', mode)
  const frame = keyFor('female', mode)
  const lineEntries: {
    key: string
    index: number
    offset: number
    beats: number
    words: Word[]
    fitWords: Syllables[]
    score: Score
  }[] = []
  let at = 0
  const lineCount = wordiness !== undefined ? shaped.length : Math.min(sampleLines.length, shaped.length)
  for (let i = 0; i < lineCount; i++) {
    const phrase = shaped[i]
    const line = sampleLines[i % sampleLines.length]!
    if (!phrase) break
    const fitted = await fittedLine(phrase, line, tempo, rate, psh)
    const fallback = !fitted.fitted ? fitPhrase(phrase, fitted.syllables, shortestBeats(tempo, rate)) : undefined
    const rawNotes = fitted.fitted?.notes ?? fallback?.notes.map(([d, b]): [number, number] => [d, b]) ?? phrase.notes.map(([d, b]): [number, number] => [d, b])
    const rest = fitted.fitted?.rest ?? fallback?.rest ?? phrase.rest
    const scoreNotes: [number, number][] = rawNotes.map(([d, b]): [number, number] => [degreeToMidi(d, leadKey), b])
    if (rest > 0) scoreNotes.push([0, rest])
    const fitWords = forFit(fitted.words)
    const breathed = breatheSparse({ bpm: tempo, lyrics: line, notes: scoreNotes }, fitWords)
    const lineBeats = breathed.notes.reduce((s, [, b]) => s + b, 0)
    lineEntries.push({
      key: `${partId}:${i}:${line}`,
      index: i,
      offset: at,
      beats: lineBeats,
      words: fitted.words,
      fitWords,
      score: breathed,
    })
    at += lineBeats
  }
  const totalSyllables = lineEntries.reduce((sum, l) => sum + l.score.notes.filter(([m]) => m > 0).length, 0)
  if (!totalSyllables) return undefined

  const progression: Progression = {
    ...roaming,
    clarity: cl,
    grounding: gr,
    color: col,
    ...(activePattern !== 'free' ? { pattern: activePattern } : {}),
    ...(chordPace !== undefined ? { chordPace: clamp01(chordPace) } : {}),
    ...(departure !== undefined ? { departure: clamp01(departure) } : {}),
    ...(voicing !== undefined ? { voicing: clamp01(voicing) } : {}),
  }
  const melody: SectionMelody = {
    ceiling: effectiveCeiling,
    span: effSpan,
    travel: effTravel,
    bounce: bo,
    leap: lp,
    repeat: rep,
    blue: bl,
    bend: bnd,
    swing: sw,
    push: psh,
    motif: activeMotif,
  }
  const iteration = BigInt(Math.max(1, seed + 1))
  const writtenMap = writeSections({
    sections: [
      {
        name: partId,
        ending,
        ...(sectionRole ? { role: sectionRole } : {}),
        progression,
        melody,
        lines: lineEntries.map((entry) => ({
          key: entry.key,
          index: entry.index,
          fitted: { score: entry.score, words: entry.fitWords },
        })),
      },
    ],
    iteration,
    mode,
    bpm: tempo,
    lead: { key: leadKey, body: 'female' },
    sprinkle: 1,
    pull: 1,
  })
  const firstWritten = writtenMap.get(lineEntries[0]!.key)
  if (!firstWritten) return undefined
  const guide = firstWritten.guide

  const placement = placementOf({ placement: 'below', lift: li })
  const harmony = { ...traditional, lift: li, tension: ten }
  const fullChoirBodies: { name: string; body: Singer; harmony: number }[] =
    placement === 'above'
      ? [
          { name: 'Harmony 1 (child)', body: 'child', harmony: 2 },
          { name: 'Harmony 2 (female)', body: 'female', harmony: 4 },
        ]
      : [
          { name: 'Harmony 1 (child)', body: 'child', harmony: -2 },
          { name: 'Harmony 2 (male)', body: 'male', harmony: -4 },
        ]
  const choirBodies =
    singers === 'none' || singers === 'solo'
      ? []
      : singers === 'duet'
        ? fullChoirBodies.slice(0, 1)
        : fullChoirBodies

  const leadNotes: [number, number][] = []
  const harmNotes: [number, number][][] = choirBodies.map(() => [])
  const choirLines: {
    offset: number
    beats: number
    tracks: [number, number][][]
    inflections?: (NoteInflection | null)[]
    melisma?: boolean[]
  }[] = []
  const modePitchSet = new Set(modes[mode].map((s) => (((leadKey.tonic + s) % 12) + 12) % 12))
  // Count genuine blue-note inflections outside the active mode's scale (b5 in Aeolian/Dorian; b3/b5/b7 in Ionian)
  const blueSet = new Set(bluePitchClasses(leadKey.tonic).filter((pc) => !modePitchSet.has(pc)))
  let repeatMoves = 0
  let triadLeapMoves = 0
  let totalMoves = 0
  let blueCount = 0
  let soundingLead = 0
  let tensionIntervals = 0
  let totalHarmIntervals = 0
  let pushedTies = 0
  let totalStraightNotes = 0

  for (const entry of lineEntries) {
    let cursor = 0
    for (const [m, beats] of entry.score.notes) {
      if (m > 0) {
        totalStraightNotes++
        if (Math.abs((cursor % 1) - 0.5) < 1e-6 && beats >= 1.0 - 1e-6) pushedTies++
      }
      cursor += beats
    }

    const written = writtenMap.get(entry.key)
    const baseSyls = wordlessSyllablesFor(entry.score, entry.words)
    const { lead: lineScore, scores } = realizeLine({
      tuned: entry.score,
      written,
      mode,
      sectionBpm: tempo,
      leadBody: 'female',
      harmonyVoices: choirBodies,
      harmony,
      harmonyRandom: wrongness(`harmony:${iteration}:${entry.key}`),
      swing: sw,
      rate,
      melisma: {
        syllables: baseSyls,
        appetite: 0.28 * 0.9,
        style: effBlue > 0.35 ? 'blue_climb' : 'warm_swell',
        random: wrongness(`melisma:${iteration}:${entry.key}`),
      },
    })
    const harmonized = scores.slice(1)

    const linePitches = lineScore.notes.filter(([m]) => m > 0).map(([m]) => m)
    for (let j = 1; j < linePitches.length; j++) {
      totalMoves++
      const diff = Math.abs(linePitches[j]! - linePitches[j - 1]!)
      if (diff === 0) repeatMoves++
      if (diff >= 3 && diff <= 7) triadLeapMoves++
    }
    for (const m of linePitches) {
      soundingLead++
      if (blueSet.has(((Math.round(m) % 12) + 12) % 12)) blueCount++
    }

    const alignedInflections = lineScore.inflections?.some(Boolean) ? lineScore.inflections : undefined
    const alignedMelisma: boolean[] | undefined = lineScore.syllables?.some((s) => s.melisma)
      ? (() => {
          let si = 0
          return lineScore.notes.map(([m]) => (m > 0 ? Boolean(lineScore.syllables![si++]?.melisma) : false))
        })()
      : undefined

    leadNotes.push(...lineScore.notes)
    const lineHarmTracks: [number, number][][] = []
    harmonized.forEach((score, v) => {
      for (let nIdx = 0; nIdx < score.notes.length; nIdx++) {
        const [hm] = score.notes[nIdx]!
        const [lm] = lineScore.notes[nIdx] ?? [0]
        if (hm > 0 && lm > 0) {
          totalHarmIntervals++
          const apart = Math.abs(hm - lm) % 12
          if (apart === 2 || apart === 6 || apart === 10 || apart === 11) tensionIntervals++
        }
      }
      const mapped = score.notes.map(([m, b]): [number, number] => [m, b])
      lineHarmTracks.push(mapped)
      harmNotes[v]!.push(...mapped)
    })
    choirLines.push({
      offset: entry.offset,
      beats: entry.beats,
      tracks: [lineScore.notes.map(([m, b]): [number, number] => [m, b]), ...lineHarmTracks],
      ...(alignedInflections ? { inflections: alignedInflections } : {}),
      ...(alignedMelisma ? { melisma: alignedMelisma } : {}),
    })
  }

  const annotatedChords = guide.chords.map((chord) => ({
    ...chord,
    ...chordLabel(chord, modes[mode]),
  }))
  const primaryCount = annotatedChords.filter((c) => {
    const r = ((c.root % 7) + 7) % 7
    return r === 0 || r === 3 || r === 4
  }).length
  const minorCount = annotatedChords.filter((c) => c.quality === 'minor').length
  const extendedCount = annotatedChords.filter((c) => Boolean(c.extension)).length
  let rootBass = 0
  for (const c of guide.chords) {
    if (c.semitone !== undefined && c.bassSemitone !== undefined) {
      if ((((c.bassSemitone - c.semitone) % 12) + 12) % 12 === 0) rootBass++
      continue
    }
    let cursor = 0
    for (const [deg, b] of guide.lower) {
      if (cursor <= c.at + 1e-6 && cursor + b > c.at + 1e-6) {
        if (((deg % 7) + 7) % 7 === ((c.root % 7) + 7) % 7) rootBass++
        break
      }
      cursor += b
    }
  }
  const avgMidi = (ns: readonly [number, number][]) => {
    const sounding = ns.filter(([m]) => m > 0)
    return sounding.length ? sounding.reduce((s, [m]) => s + m, 0) / sounding.length : 0
  }
  const leadAvg = avgMidi(leadNotes)
  const aboveLead = harmNotes.filter((ns) => avgMidi(ns) > leadAvg).length
  const usedPhrases = shaped.slice(0, lineEntries.length)
  const avgHold = usedPhrases.reduce((s, p) => s + p.notes.at(-1)![1], 0) / Math.max(1, usedPhrases.length)
  const avgRest = usedPhrases.reduce((s, p) => s + p.rest, 0) / Math.max(1, usedPhrases.length)
  const swingPct = Math.round((0.5 + sw / 6) * 100)

  const guideLowerMidi: [number, number][] = isChromaticGuide(guide)
    ? guide.chords.map((c): [number, number] => [chordBassMidi(c, modes[mode], frame.tonic), c.beats])
    : guide.lower.map(([d, b]): [number, number] => [degreeToMidi(d, frame), b])
  const guideUpperMidi: [number, number][] = isChromaticGuide(guide)
    ? guide.chords.map((c): [number, number] => [chordUpperMidi(c, modes[mode], frame.tonic), c.beats])
    : guide.upper.map(([d, b]): [number, number] => [degreeToMidi(d, frame), b])

  const bendCount = choirLines.reduce((sum, l) => sum + (l.inflections?.filter(Boolean).length ?? 0), 0)

  return {
    guide: {
      beats: guide.beats,
      chords: annotatedChords,
      furthest: guide.furthest,
      lower: guide.lower,
      upper: guide.upper,
      syllables: totalSyllables,
    },
    choir: {
      tempo,
      mode,
      part: partId,
      ending,
      pattern: activePattern,
      motif: activeMotif,
      bend: bnd,
      profile: profileForBounce(bo).name,
      placement,
      params: {
        pattern: activePattern,
        motif: activeMotif,
        chordPace: chordPace !== undefined ? clamp01(chordPace) : undefined,
        departure: departure !== undefined ? clamp01(departure) : undefined,
        voicing: voicing !== undefined ? clamp01(voicing) : undefined,
        clarity: cl,
        grounding: gr,
        color: col,
        lift: li,
        tension: ten,
        bounce: bo,
        leap: lp,
        repeat: rep,
        blue: bl,
        bend: bnd,
        swing: sw,
        push: psh,
        seed,
      },
      voices: [
        { name: 'Lead (female)', body: 'female' as Singer, role: 'lead' as const, notes: leadNotes },
        ...choirBodies.map((voice, v) => ({
          name: voice.name,
          body: voice.body,
          role: 'harmony' as const,
          notes: harmNotes[v]!,
        })),
      ],
      lines: choirLines,
      guideVoices: {
        lower: guideLowerMidi,
        upper: guideUpperMidi,
      },
      metrics: {
        primaryPct: Math.round((100 * primaryCount) / Math.max(1, annotatedChords.length)),
        minorPct: Math.round((100 * minorCount) / Math.max(1, annotatedChords.length)),
        extendedPct: Math.round((100 * extendedCount) / Math.max(1, annotatedChords.length)),
        rootBassPct: Math.round((100 * rootBass) / Math.max(1, annotatedChords.length)),
        passingFills: Math.max(0, guide.upper.length - guide.chords.length),
        repeatPct: Math.round((100 * repeatMoves) / Math.max(1, totalMoves)),
        triadLeapPct: Math.round((100 * triadLeapMoves) / Math.max(1, totalMoves)),
        bluePct: Math.round((100 * blueCount) / Math.max(1, soundingLead)),
        bendCount,
        tensionPct: Math.round((100 * tensionIntervals) / Math.max(1, totalHarmIntervals)),
        pushPct: Math.round((100 * pushedTies) / Math.max(1, totalStraightNotes)),
        swingRatio: `${swingPct}/${100 - swingPct}`,
        aboveLead,
        avgHold: Math.round(avgHold * 100) / 100,
        avgRest: Math.round(avgRest * 100) / 100,
        seconds: Math.round(((guide.beats * 60) / tempo) * 10) / 10,
      },
    },
  }
}

/**
 * Builds a playable, parameterized harmony/melody/choir preview for a wordless or spoken part
 * using Studio's exact `parameterizeBridge` + `harmonizeChoir` pipeline (no Composer-only anchor distortion).
 */
export function buildWordlessSample({
  partId,
  beats,
  tempo,
  mode = 'aeolian',
  ending = 'half',
  pattern,
  motif,
  chordPace,
  departure,
  voicing,
  clarity = 0,
  grounding = 0,
  color = 0,
  lift = 0,
  tension = 0,
  bounce = 0,
  leap = 0,
  repeat = 0,
  blue = 0,
  bend,
  swing = 0,
  push = 0,
  seed = 0,
  singers = 'choir',
  ceiling,
  fromNotes,
  toNotes,
  fromChord,
  toChord,
  sectionIndex = 0,
  songSeed,
}: {
  partId: string
  beats: number
  tempo: number
  /** Optional adjacent outgoing/incoming melody notes & chords so bridges bind their real neighbors. */
  fromNotes?: readonly [number, number][]
  toNotes?: readonly [number, number][]
  fromChord?: BridgeChordHint
  toChord?: BridgeChordHint
  sectionIndex?: number
  songSeed?: number
} & ChoirSampleOptions) {
  const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0))
  const cl = clamp01(clarity)
  const gr = clamp01(grounding)
  const col = clamp01(color)
  const li = clamp01(lift)
  const ten = clamp01(tension)
  const bo = clamp01(bounce)
  const lp = clamp01(leap)
  const rep = clamp01(repeat)
  const bl = clamp01(blue)
  const bnd = bend !== undefined ? clamp01(bend) : bl
  const sw = clamp01(swing)
  const psh = clamp01(push)
  const activePattern: PatternId = pattern ?? 'free'
  const activeMotif: MotifId = motif ?? 'free'

  const leadKey = keyFor('female', mode)
  const frame = keyFor('female', mode)
  const [low, high] = compass(leadKey, 'female')
  const lowMidi = Math.max(vocalRange.female[0], degreeToMidi(low, leadKey))
  const highMidi = Math.min(vocalRange.female[1], degreeToMidi(high, leadKey))

  const iteration = BigInt(Math.max(1, seed + 1))
  const composed = composeBridge({
    beats,
    bpm: tempo,
    mode: modes[mode],
    tonic: leadKey.tonic,
    lowMidi,
    highMidi,
    song: songSeed ?? seed,
    section: sectionIndex,
    fromNotes,
    toNotes,
    fromChord,
    toChord,
    ending,
    progression: {
      ...roaming,
      clarity: cl,
      grounding: gr,
      color: col,
      ...(activePattern !== 'free' ? { pattern: activePattern } : {}),
      ...(chordPace !== undefined ? { chordPace: clamp01(chordPace) } : {}),
      ...(departure !== undefined ? { departure: clamp01(departure) } : {}),
      ...(voicing !== undefined ? { voicing: clamp01(voicing) } : {}),
    },
    melody: {
      bounce: bo,
      leap: lp,
      repeat: rep,
      blue: Math.max(bl, bnd),
      bend: bnd,
      swing: sw,
      push: psh,
      ...(ceiling !== undefined ? { ceiling } : {}),
    },
    random: wrongness(`wordless:${iteration}:${partId}:${sectionIndex}`),
    minSwingBeats: ((tempo / 60) / 6) * 1.02,
  })

  const guide = composed.guide
  const leadNotes = composed.notes
  const straightNotes = composed.straightNotes
  const placement = placementOf({ placement: 'below', lift: li })
  const harmony = { ...traditional, lift: li, tension: ten }
  const fullChoirBodies: { name: string; body: Singer; harmony: number }[] =
    placement === 'above'
      ? [
          { name: 'Harmony 1 (child)', body: 'child', harmony: 2 },
          { name: 'Harmony 2 (female)', body: 'female', harmony: 4 },
        ]
      : [
          { name: 'Harmony 1 (child)', body: 'child', harmony: -2 },
          { name: 'Harmony 2 (male)', body: 'male', harmony: -4 },
        ]
  const choirBodies =
    singers === 'none' || singers === 'solo'
      ? []
      : singers === 'duet'
        ? fullChoirBodies.slice(0, 1)
        : fullChoirBodies

  const leadScore: Score = { bpm: tempo, notes: leadNotes, lyrics: '' }
  const chords = chordsHeard(guide, modes[mode], { offset: 0, bpm: tempo, lineBpm: tempo })
  const harmonized = choirBodies.length
    ? harmonizeChoir({
        lead: leadScore,
        leadKey,
        frame,
        keyOf: (body) => keyFor(body, mode),
        voices: choirBodies,
        harmony,
        random: wrongness(`harmony:${iteration}:wordless:${partId}`),
        chords,
      })
    : []
  const harmNotes = harmonized.map((score) => score.notes.map(([m, b]): [number, number] => [m, b]))
  const emptyLead: [number, number][] = singers === 'none' ? [[0, guide.beats]] : leadNotes

  const modePitchSet = new Set(modes[mode].map((s) => (((leadKey.tonic + s) % 12) + 12) % 12))
  const blueSet = new Set(bluePitchClasses(leadKey.tonic).filter((pc) => !modePitchSet.has(pc)))
  let repeatMoves = 0
  let triadLeapMoves = 0
  let totalMoves = 0
  let blueCount = 0
  let soundingLead = 0
  let tensionIntervals = 0
  let totalHarmIntervals = 0
  let pushedTies = 0
  let totalStraightNotes = 0
  let cursor = 0
  for (const [m, b] of straightNotes) {
    if (m > 0) {
      totalStraightNotes++
      if (Math.abs((cursor % 1) - 0.5) < 1e-6 && b >= 1.0 - 1e-6) pushedTies++
    }
    cursor += b
  }
  const soundingPitches = leadNotes.filter(([m]) => m > 0).map(([m]) => m)
  for (let j = 0; j < soundingPitches.length; j++) {
    soundingLead++
    if (blueSet.has(((soundingPitches[j]! % 12) + 12) % 12)) blueCount++
    if (j > 0) {
      totalMoves++
      const diff = Math.abs(soundingPitches[j]! - soundingPitches[j - 1]!)
      if (diff === 0) repeatMoves++
      if (diff >= 3 && diff <= 7) triadLeapMoves++
    }
  }
  for (const h of harmNotes) {
    for (let i = 0; i < h.length; i++) {
      const hm = h[i]![0]
      const lm = leadNotes[i]?.[0] ?? 0
      if (hm > 0 && lm > 0) {
        totalHarmIntervals++
        const apart = Math.abs(hm - lm) % 12
        if (apart === 2 || apart === 6 || apart === 10 || apart === 11) tensionIntervals++
      }
    }
  }

  const annotatedChords = guide.chords.map((chord) => ({
    ...chord,
    ...chordLabel(chord, modes[mode]),
  }))
  const primaryCount = annotatedChords.filter((c) => {
    const r = ((c.root % 7) + 7) % 7
    return r === 0 || r === 3 || r === 4
  }).length
  const minorCount = annotatedChords.filter((c) => c.quality === 'minor').length
  const extendedCount = annotatedChords.filter((c) => Boolean(c.extension)).length
  let rootBass = 0
  for (const c of guide.chords) {
    if (c.semitone !== undefined && c.bassSemitone !== undefined) {
      if ((((c.bassSemitone - c.semitone) % 12) + 12) % 12 === 0) rootBass++
      continue
    }
    let pos = 0
    for (const [deg, b] of guide.lower) {
      if (pos <= c.at + 1e-6 && pos + b > c.at + 1e-6) {
        if (((deg % 7) + 7) % 7 === ((c.root % 7) + 7) % 7) rootBass++
        break
      }
      pos += b
    }
  }
  const avgMidi = (ns: readonly [number, number][]) => {
    const sounding = ns.filter(([m]) => m > 0)
    return sounding.length ? sounding.reduce((s, [m]) => s + m, 0) / sounding.length : 0
  }
  const leadAvg = avgMidi(leadNotes)
  const aboveLead = harmNotes.filter((ns) => avgMidi(ns) > leadAvg).length
  const swingPct = Math.round((0.5 + sw / 6) * 100)
  const guideLowerMidi: [number, number][] = isChromaticGuide(guide)
    ? guide.chords.map((c): [number, number] => [chordBassMidi(c, modes[mode], frame.tonic), c.beats])
    : guide.lower.map(([d, b]): [number, number] => [degreeToMidi(d, frame), b])
  const guideUpperMidi: [number, number][] = isChromaticGuide(guide)
    ? guide.chords.map((c): [number, number] => [chordUpperMidi(c, modes[mode], frame.tonic), c.beats])
    : guide.upper.map(([d, b]): [number, number] => [degreeToMidi(d, frame), b])

  const wordlessInflections: (NoteInflection | null)[] | undefined =
    bnd > 0.08 && singers !== 'none'
      ? (() => {
          const soundingMidi: number[] = []
          const soundingTimed: { at: number; beats: number; stress: number; begins: boolean; comma: boolean; lineEnd: boolean }[] = []
          let pos = 0
          for (let idx = 0; idx < leadNotes.length; idx++) {
            const [m, b] = leadNotes[idx]!
            if (m > 0) {
              const isLast = idx === leadNotes.length - 1 || leadNotes.slice(idx + 1).every(([nm]) => nm <= 0)
              soundingMidi.push(m)
              soundingTimed.push({ at: pos, beats: b, stress: pos % 2 < 0.25 ? 1 : 0, begins: true, comma: false, lineEnd: isLast })
            }
            pos += b
          }
          const tagged = inflectMelody({ midi: soundingMidi, syllables: soundingTimed, guide, tonic: leadKey.tonic, bend: bnd })
          let ti = 0
          const aligned = leadNotes.map(([m]) => (m > 0 ? (tagged[ti++] ?? null) : null))
          return aligned.some(Boolean) ? aligned : undefined
        })()
      : undefined
  const wordlessBendCount = wordlessInflections?.filter(Boolean).length ?? 0

  return {
    guide: {
      beats: guide.beats,
      chords: annotatedChords,
      furthest: guide.furthest,
      lower: guide.lower,
      upper: guide.upper,
      syllables: soundingLead,
    },
    choir: {
      tempo,
      mode,
      part: partId,
      ending,
      pattern: activePattern,
      motif: activeMotif,
      bend: bnd,
      profile: profileForBounce(bo).name,
      placement,
      params: {
        pattern: activePattern,
        motif: activeMotif,
        chordPace: chordPace !== undefined ? clamp01(chordPace) : undefined,
        departure: departure !== undefined ? clamp01(departure) : undefined,
        voicing: voicing !== undefined ? clamp01(voicing) : undefined,
        clarity: cl,
        grounding: gr,
        color: col,
        lift: li,
        tension: ten,
        bounce: bo,
        leap: lp,
        repeat: rep,
        blue: bl,
        bend: bnd,
        swing: sw,
        push: psh,
        seed,
      },
      voices: singers === 'none'
        ? []
        : [
            { name: 'Lead (female)', body: 'female' as Singer, role: 'lead' as const, notes: emptyLead },
            ...choirBodies.map((voice, v) => ({
              name: voice.name,
              body: voice.body,
              role: 'harmony' as const,
              notes: harmNotes[v]!,
            })),
          ],
      lines: singers === 'none'
        ? [{ offset: 0, beats: guide.beats, tracks: [] as [number, number][][] }]
        : [{ offset: 0, beats: guide.beats, tracks: [emptyLead, ...harmNotes], ...(wordlessInflections ? { inflections: wordlessInflections } : {}) }],
      guideVoices: {
        lower: guideLowerMidi,
        upper: guideUpperMidi,
      },
      metrics: {
        primaryPct: Math.round((100 * primaryCount) / Math.max(1, annotatedChords.length)),
        minorPct: Math.round((100 * minorCount) / Math.max(1, annotatedChords.length)),
        extendedPct: Math.round((100 * extendedCount) / Math.max(1, annotatedChords.length)),
        rootBassPct: Math.round((100 * rootBass) / Math.max(1, annotatedChords.length)),
        passingFills: Math.max(0, guide.upper.length - guide.chords.length),
        repeatPct: Math.round((100 * repeatMoves) / Math.max(1, totalMoves)),
        triadLeapPct: Math.round((100 * triadLeapMoves) / Math.max(1, totalMoves)),
        bluePct: Math.round((100 * blueCount) / Math.max(1, soundingLead)),
        bendCount: wordlessBendCount,
        tensionPct: Math.round((100 * tensionIntervals) / Math.max(1, totalHarmIntervals)),
        pushPct: Math.round((100 * pushedTies) / Math.max(1, totalStraightNotes)),
        swingRatio: `${swingPct}/${100 - swingPct}`,
        aboveLead,
        avgHold: Math.round((leadNotes.at(-1)?.[1] ?? 0) * 100) / 100,
        avgRest: 0,
        seconds: Math.round(((guide.beats * 60) / tempo) * 10) / 10,
      },
    },
  }
}

/** The kinds of bed an Arrangement asks for, the guide a section makes, and an audible choir sample over that guide. */
export async function bedsAnswer(
  records: readonly PartRecord[],
  arrangementsDir: string,
  tempo: number,
  partId?: string,
  options?: ChoirSampleOptions & { includeExamples?: boolean },
) {
  const parts = new Map(records.map(({ part }) => [part.id, part]))
  const activeParts = records
    .filter(({ state }) => state === 'active')
    .map(({ part }) => ({ id: part.id, words: part.words, ending: part.ending }))
  const first = await theSong(records, arrangementsDir)
  const layout = first ? layoutOf(first.arrangement, parts, firstTune, tempo) : undefined
  const kinds = layout?.instances.map((instance) => ({ instance: instance.name, part: instance.part, kind: kindOf(parts.get(instance.part)!, instance.before, instance.after), beats: instance.beats, seconds: instance.seconds })) ?? []
  const asked = partId === undefined ? undefined : records.find(({ part }) => part.id === partId)?.part
  const defaultWritten = records.find(({ part }) => part.words === 'written' && part.ending === 'half')?.part ?? records.find(({ part }) => part.words === 'written')?.part
  const fullWritten = records.find(({ part }) => part.words === 'written' && part.ending === 'full')?.part ?? defaultWritten
  const activePart = asked ?? defaultWritten
  const phrases: readonly Phrase[] = asked ? asked.phrases(firstTune, { iteration: 1n, last: false }) : firstTune.verse
  const sharedOpts = {
    mode: options?.mode ?? 'aeolian',
    ending: options?.ending ?? (partId === undefined ? 'half' : asked?.ending ?? 'half'),
    ...(options?.pattern !== undefined ? { pattern: options.pattern } : {}),
    ...(options?.motif !== undefined ? { motif: options.motif } : {}),
    ...(options?.chordPace !== undefined ? { chordPace: options.chordPace } : {}),
    ...(options?.departure !== undefined ? { departure: options.departure } : {}),
    ...(options?.voicing !== undefined ? { voicing: options.voicing } : {}),
    clarity: options?.clarity ?? 0,
    grounding: options?.grounding ?? 0,
    color: options?.color ?? 0,
    lift: options?.lift ?? 0,
    tension: options?.tension ?? 0,
    bounce: options?.bounce ?? 0,
    leap: options?.leap ?? 0,
    repeat: options?.repeat ?? 0,
    blue: options?.blue ?? 0,
    ...(options?.bend !== undefined ? { bend: options.bend } : {}),
    swing: options?.swing ?? 0,
    push: options?.push ?? 0,
    seed: options?.seed ?? 0,
  }
  const wordlessBeatsOf = (part: Part) => {
    if (part.beats && part.beats > 0) return part.beats
    const secs = part.durationSeconds?.(tempo, {})
    if (secs && secs > 0) {
      const bars = Math.max(4, Math.min(8, Math.round((secs * tempo) / 240)))
      return bars * 4
    }
    return bridgeBeats
  }
  const built = phrases.length
    ? await buildSectionSample({
        partId: activePart?.id ?? 'part',
        phrases,
        tempo,
        ...sharedOpts,
      })
    : activePart && activePart.words !== 'silent'
      ? buildWordlessSample({
          partId: activePart.id,
          beats: wordlessBeatsOf(activePart),
          tempo,
          ...sharedOpts,
        })
      : undefined

  const presetsWithPart = harmonyPresets.map((preset) => ({
    ...preset,
    part: (preset.ending === 'full' ? fullWritten : defaultWritten)?.id ?? activePart?.id ?? '',
  }))

  const examples =
    options?.includeExamples === false
      ? undefined
      : await Promise.all(
          presetsWithPart.map(async (preset) => {
            const presetPart = preset.ending === 'full' ? fullWritten : defaultWritten
            const presetPhrases = presetPart ? presetPart.phrases(firstTune, { iteration: 1n, last: false }) : firstTune.verse
            const sample = await buildSectionSample({
              partId: preset.part,
              phrases: presetPhrases,
              tempo: preset.tempo,
              mode: preset.mode,
              ending: preset.ending,
              clarity: preset.clarity,
              grounding: preset.grounding,
              color: preset.color,
              lift: preset.lift,
              tension: preset.tension,
              bounce: preset.bounce,
              leap: preset.leap,
              blue: preset.blue,
              swing: preset.swing,
              push: preset.push,
              seed: 1,
            })
            return {
              ...preset,
              guide: sample?.guide,
              choir: sample?.choir,
            }
          }),
        )

  const radarPresetsWithPart = radarPresets.map((preset) => ({
    ...preset,
    part: (preset.ending === 'full' ? fullWritten : defaultWritten)?.id ?? activePart?.id ?? '',
  }))

  return {
    tempo,
    kinds,
    parts: activeParts,
    bridgeBeats,
    modes: Object.keys(modes),
    scaleFamilies,
    patterns: [...patternIds],
    motifs: [...motifIds],
    presets: radarPresetsWithPart,
    guide: built?.guide,
    choir: built?.choir,
    ...(examples ? { examples } : {}),
  }
}

// ---- the Song

/** What a Song is made of once it is a Session, and where each part of it comes from: the parts in order, with their kinds, their words, their timing. */
export async function songAnswer(records: readonly PartRecord[], arrangementsDir: string, tempo: number, arrangementId: string = songsArrangement) {
  const parts = new Map(records.map(({ part }) => [part.id, part]))
  const first = await theSong(records, arrangementsDir, arrangementId)
  // each name's own words are those the Song as it always was gives it
  const reference = (await theSong(records, arrangementsDir))?.arrangement.instances
  const fieldOf = first ? fieldsOf(first.arrangement.instances, reference) : []
  const layout = first ? layoutOf(first.arrangement, parts, firstTune, tempo) : undefined
  // where the timeline puts each part, which is where the tempo map and free time say, and not only the tune's beats at one tempo
  const timeline = first && layout ? timelineOf(first.arrangement, layout, await readTracks(), tempo) : undefined
  const resolved = timeline && !('refusal' in timeline) ? timeline : undefined
  return {
    arrangement: first?.arrangement.id,
    tempo,
    parts: (layout?.instances ?? []).map((instance, i) => ({
      index: instance.index,
      instance: instance.name,
      part: instance.part,
      kind: kindOf(parts.get(instance.part)!, instance.before, instance.after),
      words: fieldOf[i],
      sings: parts.get(instance.part)!.words,
      start: resolved?.regions[i]?.startSeconds ?? instance.startSeconds,
      seconds: resolved?.regions[i]?.seconds ?? instance.seconds,
      tempo: resolved?.regions[i] ? resolved.regions[i]!.tempo : tempo,
      ending: instance.ending,
    })),
    seconds: resolved?.seconds ?? layout?.seconds ?? 0,
    // the sounds the Session would name: one recording to a key of the timeline, and the Track it is on
    recordings: resolved ? recordingsOf(resolved) : [],
    // the fields of a Session, said once here so that a page can show them; a test holds them against the Archive's own type
    session: sessionFields,
  }
}

/** The recordings a Session would name for an Arrangement: one to a key of its timeline, on its Track, made once and placed as many times as the Blocks of that key are. */
function recordingsOf(timeline: Exclude<ReturnType<typeof timelineOf>, { refusal: string }>) {
  const found = new Map<string, { track: string; key: string; from: number; seconds: number; placed: number }>()
  for (const block of timeline.blocks) {
    const had = found.get(`${block.track}\u0000${block.key}`)
    if (had) had.placed++
    else found.set(`${block.track}\u0000${block.key}`, { track: block.track, key: block.key, from: block.startSeconds, seconds: block.seconds, placed: 1 })
  }
  return [...found.values()]
}

/** What a Session records, a field at a time: the Archive's own type is the truth, and a test holds this to it. */
export const sessionFields = [
  { name: 'version', says: 'the Session\'s shape; the Radio plays only its own version' },
  { name: 'song', says: "the Song's number" },
  { name: 'arrangement', says: 'the Arrangement it was made as' },
  { name: 'name', says: "the name the mind gave it, whose slug is its address" },
  { name: 'mood', says: "the weather it is sung in" },
  { name: 'mode', says: 'the mode of its tune' },
  { name: 'tempo', says: 'beats a minute' },
  { name: 'sound', says: "how the band under the voice sounds" },
  { name: 'choir', says: 'who sings it' },
  { name: 'thought', says: 'what the mind thought of it, afterwards' },
  { name: 'iterations', says: 'its iterations, each with its parts: their kinds, their lines and the time they are typed' },
  { name: 'recordings', says: 'the takes it names, and the beds, kept in the Archive' },
  { name: 'guides', says: 'the hummed guides the beds were grown from' },
  { name: 'seconds', says: 'how long it lasts' },
] as const
