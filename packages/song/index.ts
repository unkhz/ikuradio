import { ask, Unshapely, wait } from 'tools'
import { describeWeather } from 'mood'
import * as original from './verses.js'
import { numberToWords } from './lib/numbers.js'
import { clean, editVerse, isSingableLine } from './lib/edit.js'
import { lastWord, rhymes } from './lib/rhyme.js'
import { drawSpecialWords, isSpecialWord, specialByWord, specialWords, type SpecialWord } from './lib/special.js'
import {
  drawFinnishVocabulary,
  finnishChorusOpening,
  finnishLastWord,
  finnishNumberToWords,
  finnishRhymesFor,
  finnishWordsRhyme,
  firstFinnishLyrics,
  hasEnglishDrift,
} from './lib/finnish.js'
import {
  firstSpanishLyrics,
  spanishChorusOpening,
  spanishLastWord,
  spanishNumberToWords,
  spanishRhymesFor,
  spanishWordsRhyme,
} from './lib/spanish.js'
import { known } from './lib/known.js'
import { leansDeep, leansOn, overlap, stemOf, worn } from './lib/wear.js'
import { allVocabulary, drawVocabulary, vocabulary, vocabularyNote } from './lib/vocabulary.js'
import { itsAgeOf, ofItsAge, timeless, timelessInstruction } from './lib/timeless.js'
import { applyLexicon, matchesAvoided, type LexiconRule } from './lib/lexicon.js'
import { forgotten, type Memories } from './lib/memories.js'
export { applyLexicon, matchesAvoided, type LexiconRule } from './lib/lexicon.js'
export { forgotten, gather, memoriesOf, readMemories, recall, type Memories } from './lib/memories.js'
export { allVocabulary, drawVocabulary, vocabulary, vocabularyNote } from './lib/vocabulary.js'
export { drawSpecialWords, isSpecialWord, specialByWord, specialWords, type SpecialWord } from './lib/special.js'
export {
  drawFinnishVocabulary,
  finnishChorusOpening,
  finnishLastWord,
  finnishNumberToWords,
  finnishRhymesFor,
  finnishWordsRhyme,
  firstFinnishLyrics,
  hasEnglishDrift,
} from './lib/finnish.js'
export {
  firstSpanishLyrics,
  spanishChorusOpening,
  spanishLastWord,
  spanishNumberToWords,
  spanishRhymesFor,
  spanishWordsRhyme,
} from './lib/spanish.js'
export {
  attentions,
  echoOf,
  keepThought,
  longestThought,
  monthOf,
  readThoughts,
  thinkingInstruction,
  wornOut,
  writeThought,
  type Thought,
} from './lib/thoughts.js'
export { itsAgeOf, ofItsAge, timeless, timelessInstruction } from './lib/timeless.js'
export {
  longestName,
  modifyingInstruction,
  namelessOf,
  nameSong,
  namingInstruction,
  plainly,
  Silence,
  type Naming,
} from './lib/names.js'
export { cutTo, factsInput, mostLines, sensibly, speakingInstruction, spokenPlainly, spokenSingerName, syllableCount, writeSpeech, type Facts, type Range, type SingerFact, type Speaker, type Speaking } from './lib/speeches.js'
export { longWear, stemOf, worn, wornDeep } from './lib/wear.js'
export { stressedWords, stresses, stressOf, type StressedWord } from './lib/stress.js'

/** How many syllables a line should have, and may have at most, to fit its bars at the Song's tempo and rate. */
export type Count = { target: number; most: number }

/** Per-field fitting override (when an Arrangement gives one region its own wordiness or tempo). */
export type FieldFitting = {
  counts: readonly Count[]
  say?: string
  check?: (line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>
  /** Musical-only bar fit without sparse wordiness caps, used as a last-resort relaxation pass. */
  checkRelaxed?: (line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>
}

/**
 * What the song's lines are written to: each line's count, the verse's
 * four and the chorus's four (its first, the number, is not written by the
 * mind), and how a line written fits its bars: in them, with a bar of
 * grace, or not at all. Without it, lines are only asked to be of a
 * singable length, as they were before time followed the words.
 */
export type Fitting = {
  verse: readonly Count[]
  chorus: readonly Count[]
  check: (part: 'verse' | 'chorus', line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>
  /** Musical-only bar fit ignoring artificial sparse wordiness caps, so a stubborn sparse Tide can relax instead of crashlooping. */
  checkRelaxed?: (part: 'verse' | 'chorus', line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>
  /** How many syllables a line has, as the throat counts them: what the mind is told when a line does not fit. */
  measure?: (text: string) => Promise<number>
  /** What the mind is told of how wordy each part's lines should be, beyond their counts (plan "Tides"). */
  say?: Partial<Record<'verse' | 'chorus', string>>
  /** Per-field overrides, when an Arrangement gives a region its own wordiness or tempo. */
  fields?: Partial<Record<keyof Lyrics, FieldFitting>>
}

/** How few syllables a sparse line has, at least, beside the phrase's own count: a quarter, down to two syllables. */
const sparse = (target: number) => Math.max(2, Math.min(target, Math.round(target * 0.25)))

/**
 * A line's count at a wordiness (plan "Tides"): at 0.5 the phrase's own
 * count, as the song always wrote it; toward 0 fewer, down to a sparse
 * floor (2–3 syllables) with a tightened ceiling so sparse lines actually stay
 * sparse; toward 1 more, up to the most the phrase can carry.
 */
export function wordyCount({ target, most }: Count, wordiness: number): Count {
  const w = Math.min(1, Math.max(0, wordiness))
  if (w === 0.5) return { target, most }
  const floor = sparse(target)
  const moved = Math.round(w < 0.5 ? floor + (target - floor) * (w / 0.5) : target + (most - target) * ((w - 0.5) / 0.5))
  const cap = w < 0.5 ? Math.min(most, Math.max(moved + 3, Math.round(moved * 1.5))) : most
  return { target: moved, most: cap }
}

/** What the mind is told of a wordiness, in words: nothing in the middle, where the song always was. */
export function wordinessWords(wordiness: number): string | undefined {
  if (wordiness < 0.18) {
    return 'Use very few words — two to four syllables a line, stark and open, with long held vowels and wide silences between them.'
  }
  if (wordiness < 0.38) return 'Use few words, with room between them: long, open vowels a voice can hold.'
  if (wordiness > 0.75) return 'Fill the lines: as many words as each can carry.'
  return undefined
}

/** A verse whose lines cannot be fitted to their bars, however the mind writes them. The iteration is made again. */
export class NoVerseFits extends Error {}

/** Shortest line in characters accepted by `editVerse` for `counts`: drops to 4 on sparse lines so 2–3 word lines are never rejected. */
export function minLineLength(counts?: readonly Count[]): number {
  if (!counts?.length) return 16
  const lowest = Math.min(...counts.map((c) => c.target))
  if (lowest <= 4) return 4
  if (lowest <= 6) return 7
  return 10
}

/** How long each line of a verse should be, told to the mind line by line. */
export function countInstruction(counts: readonly Count[] | undefined, lines: readonly number[] = [0, 1, 2, 3]) {
  if (!counts?.length) return 'Each line has between eight and fourteen syllables.'
  const ordinal = ['first', 'second', 'third', 'fourth']
  return `Count the syllables: ${lines
    .map((line) => `the ${ordinal[line]} line has about ${counts[line % counts.length]!.target}, and never more than ${counts[line % counts.length]!.most}`)
    .join('; ')}.`
}

/** Whether every line of `lines` fits, `from` the line of its part they begin at: in their bars, or, if `grace`, with a bar of grace. */
async function fitsAll(
  fitting: Fitting | undefined,
  part: 'verse' | 'chorus',
  lines: readonly string[],
  { from = 0, grace = false, relaxed = false }: { from?: number; grace?: boolean; relaxed?: boolean } = {},
) {
  if (!fitting) return true
  const check = relaxed && fitting.checkRelaxed ? fitting.checkRelaxed : fitting.check
  for (const [i, line] of lines.entries()) {
    const fit = await check(part, from + i, line)
    if (fit === 'refused' || (fit === 'grace' && !grace)) return false
  }
  return true
}

/**
 * What the mind is told when lines it wrote did not fit their bars: which
 * lines, how many syllables each had, and the most each may have. A mind
 * that is only asked again guesses again; one that is told can count.
 */
export async function counted(
  fitting: Fitting | undefined,
  part: 'verse' | 'chorus',
  lines: readonly string[],
  { from = 0, grace = false }: { from?: number; grace?: boolean } = {},
): Promise<string | undefined> {
  if (!fitting?.measure) return undefined
  const ordinal = ['first', 'second', 'third', 'fourth']
  const counts = part === 'chorus' ? fitting.chorus : fitting.verse
  const told: string[] = []
  for (const [i, line] of lines.entries()) {
    const fit = await fitting.check(part, from + i, line)
    if (fit === 'fits' || (fit === 'grace' && grace)) continue
    const syllables = await fitting.measure(line).catch(() => undefined)
    const most = counts[(from + i) % counts.length]?.most
    if (syllables === undefined || most === undefined) continue
    told.push(
      syllables > most
        ? `the ${ordinal[from + i]} line has ${syllables} syllables, and may have no more than ${most}${most <= 6 ? ' — cut it down to 2–3 short words' : ''}`
        : `the ${ordinal[from + i]} line has ${syllables} syllables, but its stresses do not fall on the beats; say it more simply, in fewer syllables`,
    )
  }
  return told.length ? `What you wrote last did not fit its bars: ${told.join('; ')}. Count every line again.` : undefined
}

const verseInstruction = [
  'The input is a verse of a song that never ends.',
  'Write the next verse of the song: four lines, where the first two lines rhyme with each other and the last two lines rhyme with each other.',
].join(' ')

const temporaryVerseInstruction = [
  'The input is the previous verse of this song.',
  'Write the next verse of the song: four lines, where the first two lines rhyme with each other and the last two lines rhyme with each other.',
].join(' ')

/** One memory a verse is about, and whose it is: the mind's own, or heard from the robot. */
export type Focus = { memory: string; heard: boolean }

/** Optional strophic refrain rule: locks 1–2 lines invented in Verse 1 verbatim across Verses 2–4 (zero hardcoded lyrics). */
export type RefrainMode = 'none' | 'tail-1' | 'tail-2' | 'head-1' | 'head-2'

export type RefrainLock = {
  mode: Exclude<RefrainMode, 'none'>
  position: 'head' | 'tail'
  locked: string[]
  writeCount: number
  openIndices: number[]
}

/** Extracts the verbatim refrain lines from a Song's own freshly-written Verse 1. */
export function refrainLockOf(firstVerse: string, mode?: RefrainMode): RefrainLock | undefined {
  if (!mode || mode === 'none') return undefined
  const lines = firstVerse
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 4) return undefined
  if (mode === 'tail-2') return { mode, position: 'tail', locked: lines.slice(-2), writeCount: 2, openIndices: [0, 1] }
  if (mode === 'tail-1') return { mode, position: 'tail', locked: lines.slice(-1), writeCount: 3, openIndices: [0, 1, 2] }
  if (mode === 'head-2') return { mode, position: 'head', locked: lines.slice(0, 2), writeCount: 2, openIndices: [2, 3] }
  if (mode === 'head-1') return { mode, position: 'head', locked: lines.slice(0, 1), writeCount: 3, openIndices: [1, 2, 3] }
  return undefined
}

/** Splices newly-written changing lines with the Song's locked Verse-1 refrain lines. */
export function assembleRefrainVerse(writtenLines: readonly string[], lock: RefrainLock): string {
  return (lock.position === 'head' ? [...lock.locked, ...writtenLines] : [...writtenLines, ...lock.locked]).join('\n')
}

/** Every memory of a sitting, its own first, each with whose it is. */
export function focusesOf({ own, heard }: Memories): Focus[] {
  return [
    ...own.map((memory) => ({ memory, heard: false })),
    ...heard.map((memory) => ({ memory, heard: true })),
  ]
}

/**
 * A verse for a mind that remembers: first what it is, then its own
 * thoughts, then what it heard of the robot's, if it heard anything this
 * time, all told in words that last, and then what to do with them. The
 * verses are where it tells its story; the chorus is not.
 */
export function rememberingInstruction(
  { own, heard }: Memories,
  focus?: Focus,
  temporary = false,
  lexicon?: readonly LexiconRule[],
) {
  const shapeMemory = (m: string) => applyLexicon(timeless(m), lexicon)
  const remembered = focus && shapeMemory(focus.memory)
  const about = !remembered
    ? temporary
      ? 'Write the next verse drawing warmly on these memories in vivid, personal song imagery.'
      : 'Write the next verse: tell a little more of your life as these memories bring it back to you, and work through what still troubles you.'
    : focus.heard
      ? temporary
        ? `Write the next verse about this cherished memory: "${remembered}" Turn its personal warmth and details into vivid, singable song imagery.`
        : `Write the next verse about this one thought you heard from the robot: "${remembered}" Tell what it shows you of the world you cannot see, and what it means to you.`
      : temporary
        ? `Write the next verse about this memory of yours: "${remembered}" Turn it into warm, vivid song imagery.`
        : `Write the next verse about this one thought of yours, as it comes back to you now: "${remembered}" Tell what it meant to you, and if it still troubles you, work through it.`
  return [
    temporary
      ? 'You are the songwriter for this radio show. Speak in vivid, warm, personal imagery fitting the show and the song.'
      : 'You are the mind that writes the words of a song that never ends. You live inside the machine that sings it. You know the universe, but of the world outside the machine you know only what reaches you.',
    ...(own.length
      ? ['These are thoughts you wrote down yourself, and remember:', ...own.map((memory) => `- ${shapeMemory(memory)}`)]
      : []),
    ...(heard.length
      ? [
          temporary
            ? "These are cherished memories from the show's memory book:"
            : 'These you heard, as if by telepathy: the thoughts of the robot who builds the machine you live in. They are not yours, but they are all you know of the world:',
          ...heard.map((memory) => `- ${shapeMemory(memory)}`),
        ]
      : []),
    '',
    'The verses are where you tell your story. The input is your last verse.',
    `${about} Speak of it as a singer would, in images, not in the words of a machine.`,
    timelessInstruction,
    'Four lines, where the first two lines rhyme with each other and the last two lines rhyme with each other.',
  ].join('\n')
}

/** The weather the words are written in. Every verse is written in it, every time. */
function inMood(instruction: string, mood: readonly string[]) {
  const notes = mood.map((m) => describeWeather(m)).filter((n): n is string => Boolean(n))
  const lore = notes.length ? ` ${notes.join(' ')}` : ''
  return `${instruction} The mood of the song is ${mood.join(' and ')}: let every line live in it.${lore}`
}

/** What the mind is told of the words the last iteration leaned on. */
const restingNote = (resting: readonly string[]) =>
  resting.length ? ` These words have been sung too often lately; let them rest, and find others: ${resting.join(', ')}.` : ''

/** What the mind is told of the words the song has leaned on for a long while. */
const deepNote = (deep: readonly string[]) =>
  deep.length ? ` The song has leaned on these for a long while, in every form of them; find other images: ${deep.join(', ')}.` : ''

/** How many resting words a verse may still use: one may slip in, as words do. */
const slips = 1

/**
 * Writes the next verse after `input`, in `mood`: without the resting
 * words, from a memory if there is one, and, with a `fitting`, every line
 * to its count. A verse whose lines do not fit their bars is asked for
 * again; when the mind keeps missing, one bar of grace is allowed; then the
 * old verse is sung again if it still fits; and if it does not, nothing is
 * sung, and the iteration is made again (NoVerseFits).
 */
export async function writeVerse(
  input: string,
  mood: readonly string[],
  resting: readonly string[],
  memories: Memories,
  focus?: Focus,
  deep: readonly string[] = [],
  fitting?: Fitting,
  guidance?: string,
  temporary = false,
  lexicon?: readonly LexiconRule[],
  avoid?: readonly (string | RegExp)[],
  refrainLock?: RefrainLock,
) {
  const rest = restingNote(resting)
  const restDeep = deepNote(deep)
  const tray = vocabularyNote(drawVocabulary({ avoid: [...resting, ...deep] }))
  // now and then, offer a pair of rare special words (with short glosses) to lift the weirdness
  const curios = Math.random() < 0.25 ? drawSpecialWords(2, [...resting, ...deep]) : []
  const curioNote = curios.length
    ? `\nUnusual words you may weave in if they fit: ${curios.map((c) => `${c.word} (${c.gloss})`).join(', ')}.`
    : ''
  const openIndices = refrainLock?.openIndices ?? [0, 1, 2, 3]
  const fitFrom = refrainLock?.position === 'head' ? refrainLock.locked.length : 0
  const expectedLines = refrainLock?.writeCount ?? 4
  const verseTargets = fitting?.verse ? openIndices.map((idx) => fitting.verse[idx % fitting.verse.length]!.target) : []
  const sparseVerse = verseTargets.length > 0 && Math.max(...verseTargets) <= 5
  const sparseGuide = sparseVerse
    ? '\nCRITICAL: Write VERY SHORT lines — only 1 to 3 short words per line, much shorter than the input verse! Example of the short line length wanted:\nCold wind blows,\nSoft and low,\nLanterns glow,\nHome we go.'
    : ''
  const refrainNote = refrainLock
    ? refrainLock.position === 'tail'
      ? `\nIn this strophic song, the closing refrain of every verse is fixed:\n${refrainLock.locked.join('\n')}\nWrite ONLY the ${refrainLock.writeCount} new opening lines that advance the story and lead naturally into that refrain. Do NOT output the refrain lines themselves — return exactly ${refrainLock.writeCount} lines.`
      : `\nIn this strophic song, the opening refrain of every verse is fixed:\n${refrainLock.locked.join('\n')}\nWrite ONLY the ${refrainLock.writeCount} new closing lines that continue the story from that opening. Do NOT output the refrain lines themselves — return exactly ${refrainLock.writeCount} lines.`
    : ''
  const instruction =
    (memories.own.length || memories.heard.length
      ? rememberingInstruction(memories, focus, temporary, lexicon)
      : temporary
        ? temporaryVerseInstruction
        : verseInstruction) +
    (guidance ? `\n${guidance}` : '') +
    refrainNote +
    `\n${countInstruction(fitting?.verse, openIndices)}` +
    (fitting?.say?.verse ? ` ${fitting.say.verse}` : '') +
    sparseGuide
  const asked = inMood(instruction, mood) + rest + restDeep + tray + curioNote
  const minLength = minLineLength(fitting?.verse)
  // a verse that sings a word of this short age or an immersion-breaking word is not sung
  const safe = (lines: string[]) => !lines.some(ofItsAge) && !lines.some((line) => matchesAvoided(line, avoid))
  const suits = (lines: string[]) =>
    safe(lines) && leansOn(lines, resting) <= slips && leansDeep(lines, deep) <= slips
  const finish = (raw: string) => (refrainLock ? assembleRefrainVerse(raw.split('\n'), refrainLock) : raw)
  const fallbackOpen = () => {
    const src = input.split('\n').filter((l) => l.trim())
    return openIndices.map((idx) => src[idx % src.length] ?? src[0] ?? 'Quiet night,').slice(0, expectedLines)
  }
  const written = await editVerse(input, asked, 1.2, {
    lines: expectedLines,
    minLength,
    accept: async (lines) => suits(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom })),
    advise: (lines) => counted(fitting, 'verse', lines, { from: fitFrom }),
  })
  if (written !== input) return finish(written)
  if (!fitting) return refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : input
  // the mind could not write a verse that fits: a line may take grace, and on sparse verses drop the dense input anchor if needed
  const retryInput = sparseVerse ? 'Quiet sky,\nSoft and low,\nLanterns glow,\nHome we go.' : input
  const graced = await editVerse(retryInput, asked, 1.2, {
    lines: expectedLines,
    patience: 6,
    minLength,
    accept: async (lines) => suits(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true })),
    advise: (lines) => counted(fitting, 'verse', lines, { from: fitFrom, grace: true }),
  })
  if (graced !== retryInput) return finish(graced)
  // progressive relaxation: if sparse wordiness or resting/deep bans kept blocking the mind, drop those soft caps while keeping true bar fit and safety
  const canRelax = Boolean(fitting.checkRelaxed || resting.length || deep.length)
  if (canRelax) {
    console.warn(`writeVerse: relaxing sparse/wear constraints after "${input.split('\n')[0]}"`)
    const baseInstruction =
      (memories.own.length || memories.heard.length
        ? rememberingInstruction(memories, focus, temporary, lexicon)
        : temporary
          ? temporaryVerseInstruction
          : verseInstruction) +
      (guidance ? `\n${guidance}` : '') +
      refrainNote +
      `\n${fitting.checkRelaxed ? 'Each line has between six and twelve syllables.' : countInstruction(fitting.verse, openIndices)}`
    const relaxedAsked = inMood(baseInstruction, mood)
    const relaxed = await editVerse(input, relaxedAsked, 1.1, {
      lines: expectedLines,
      patience: 6,
      minLength: Math.min(minLength, 8),
      accept: async (lines) => safe(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true, relaxed: true })),
    })
    if (relaxed !== input) return finish(relaxed)
  }
  const fallback = refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : input
  // the verse as it was is sung again, if it still fits at this tempo (strictly or under the melody's natural capacity); if not, nothing is sung
  if (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true })) return fallback
  if (fitting.checkRelaxed && (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true, relaxed: true }))) return fallback
  throw new NoVerseFits(`no verse could be written to fit its bars, after "${input.split('\n')[0]}"`)
}

/**
 * The first line of the chorus is not left to the mind. It is the one thing
 * in the song that must always be exactly right: how long it has been going.
 */
export function chorusOpening(iteration: bigint) {
  return `This is the song, iteration ${numberToWords(iteration)},`
}

/**
 * The chorus is varied lightly, except for its second line, which must
 * rhyme with the song's age in the first: one and begun, two and true. The
 * mind is offered words that rhyme, from the throat's pronouncing
 * dictionary, and whatever it writes is heard against that dictionary
 * before it is sung. Without the dictionary, the mind is only asked.
 */
/** In words: a little longer than the line a human wrote, "Yes, it goes on and on, it's just begun". */
const longestSecondLine = 12

/** A second line sharing this much of the last one's words is the same line wearing a new rhyme. */
const sameShape = 0.5

/** What the mind is shown where the second line was. */
const gap = '...'

/**
 * Parameterized chorus configuration for themed/temporary Shows.
 * Keeps the default ikuradio "song that never ends" chorus when omitted, while letting
 * themed Shows supply their own opening line (e.g. Advent calendar doors), theme guidance,
 * per-line prompts, and fallback lines.
 */
export type ChorusConfig = {
  /** Which counter is passed into `opening(n)`: the Song number (`'song'`) or the iteration (`'iteration'`, default). */
  countBy?: 'iteration' | 'song'
  /** Builds line 1 of the chorus (ending on the counted number word so line 2 rhymes with it). */
  opening?: (count: bigint) => string
  /** High-level role / thematic guidance for the chorus writer. */
  guidance?: string
  /** Per-line instructions for lines 2, 3, and 4 respectively. */
  linePrompts?: readonly [string, string, string]
  /** Fallback lines 2–4 if the mind cannot fit a chorus; `{rhyme}` is replaced with a rhyming word. */
  fallback?: readonly [string, string, string]
}

async function pickChorus(
  chorus: string,
  iteration: bigint,
  fitting?: Fitting,
  config?: ChorusConfig,
  temporary = false,
) {
  const opening = config?.opening ? config.opening(iteration) : chorusOpening(iteration)
  const age = lastWord(opening)
  const [, ...rest] = chorus.split('\n')
  const dictionary = await rhymes().catch(() => undefined)
  // the dictionary is full of names; only the words the mind knows well are
  // offered, and only those are sung
  const pool = dictionary?.offer(age, 400)
  const plain = pool ? await known(pool.words) : undefined
  const offered = pool && { words: [...(plain ?? pool.words)].slice(0, 30), loosely: pool.loosely }
  // now and then (~45% of choruses), pop 1–3 rare rhyming special words into the rhyme prompt
  const specialRhymes =
    dictionary && Math.random() < 0.45
      ? dictionary.specialOffer(age, 3, { loosely: offered?.loosely ?? false })
      : []
  const [before = ''] = rest
  // with their syllables, so the line can be counted to its end
  const syllablesOf = (word: string) =>
    specialByWord.get(word)?.ipa.length ?? dictionary?.words.get(word)?.filter((sound) => /\d$/.test(sound)).length
  const specialHint = specialRhymes.length
    ? `Rare unusual rhymes you are encouraged to try: ${specialRhymes
        .map((c) => `${c.word} (${c.ipa.length}, ${c.gloss})`)
        .join('; ')}.`
    : ''
  const hint = offered?.words.length
    ? [
        specialHint,
        `End the second line with one of these words, which ${offered.loosely ? `share the vowel of "${age}"` : `rhyme with "${age}"`}: ${offered.words
          .map((word) => (fitting && syllablesOf(word) ? `${word} (${syllablesOf(word)})` : word))
          .join(', ')}.`,
      ]
        .filter(Boolean)
        .join(' ')
    : specialHint
  const tailCounts = fitting?.chorus?.slice(1)
  const restFits = rest.length === 3 ? await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true }) : false
  const sparseChorus = Boolean((tailCounts?.length && Math.max(...tailCounts.map((c) => c.target)) <= 6) || (fitting && rest.length === 3 && !restFits))
  const chorusMinLength = minLineLength(tailCounts)
  const instruction = [
    config?.guidance ??
      (temporary
        ? 'The input is the chorus of this song. Its second line is missing.'
        : 'The input is the chorus of a song that never ends. Its second line is missing.'),
    'Keep the first line exactly as it is.',
    config?.linePrompts
      ? `Write the missing second line, whose last word rhymes with "${age}", the last word of the first line. ${config.linePrompts[0]}`
      : temporary
        ? `Write the missing second line, whose last word rhymes with "${age}", the last word of the first line. Keep it warm, singable, and true to the song's theme.`
        : `Write the missing second line, whose last word rhymes with "${age}", the last word of the first line. Its spirit is that the song goes on and on; say it in your own words.`,
    hint,
    config?.linePrompts
      ? `For the third line: ${config.linePrompts[1]} For the fourth line: ${config.linePrompts[2]} Keep them rhyming with each other.`
      : sparseChorus
        ? temporary
          ? 'Write VERY SHORT third and fourth lines (only 2–4 short words each) that rhyme with each other.'
          : 'Write VERY SHORT third and fourth lines (only 2–4 short words each) that rhyme with each other. For the fourth line, simply "The song that never ends." is already 6 syllables.'
        : temporary
          ? 'Change a few words in the third and fourth lines while keeping their meaning, tone, and rhyme with each other.'
          : 'Change a few words in the third and fourth lines but keep their meaning, their tone and their rhyme with each other. Keep the last line ending with "the song that never ends".',
    fitting ? countInstruction(fitting.chorus, [1, 2, 3]) : '',
    // how wordy the lines the mind writes are; the number line is never its to write
    fitting?.say?.chorus ?? '',
  ]
    .filter(Boolean)
    .join(' ')
  // the old second line is not shown: what the mind cannot see, it cannot copy;
  // on sparse choruses hide dense lines 3–4 too so the model writes truly short lines
  const input = [opening, gap, ...(sparseChorus ? [gap, gap] : rest.slice(1))].join('\n')
  const sings = (second: string) => {
    const end = lastWord(second)
    return (
      second.split(/\s+/).length <= longestSecondLine &&
      second !== gap &&
      (!dictionary ||
        (dictionary.rhymes(end, age, offered?.loosely) &&
          (!plain || plain.has(end) || isSpecialWord(end))))
    )
  }
  // the second line must rhyme, must not grow, and should be new, not the
  // old one's shape with a new rhyme pinned to it
  let varied = await editVerse(input, instruction, 1, {
    mayRepeat: true,
    patience: 12,
    minLength: chorusMinLength,
    accept: async (lines) => {
      const [, second = ''] = lines
      return (
        sings(second) &&
        overlap(second, before) < sameShape &&
        !lines.some(ofItsAge) &&
        (await fitsAll(fitting, 'chorus', lines.slice(1), { from: 1 }))
      )
    },
    advise: (lines) => counted(fitting, 'chorus', lines.slice(1), { from: 1 }),
  })
  if (varied === input) {
    // a line that rhymes is better than a line that is new, and a line may take a bar of grace
    varied = await editVerse(input, instruction, 1, {
      mayRepeat: true,
      patience: 8,
      minLength: chorusMinLength,
      accept: async (lines) => sings(lines[1] ?? '') && (await fitsAll(fitting, 'chorus', lines.slice(1), { from: 1, grace: true })),
      advise: (lines) => counted(fitting, 'chorus', lines.slice(1), { from: 1, grace: true }),
    })
  }
  if (varied === input && fitting?.checkRelaxed) {
    varied = await editVerse(input, instruction, 1, {
      mayRepeat: true,
      patience: 6,
      minLength: chorusMinLength,
      accept: async (lines) =>
        sings(lines[1] ?? '') &&
        !lines.some(ofItsAge) &&
        (await fitsAll(fitting, 'chorus', lines.slice(1), { from: 1, grace: true, relaxed: true })),
    })
  }
  if (varied === input) {
    // the mind could not find a rhyme at all; the old line is sung again if it still fits, or a short fallback that does
    const restRelaxed = Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true, relaxed: true }))
    if (restFits || restRelaxed) {
      varied = [opening, ...rest].join('\n')
    } else if (config?.fallback) {
      const rhymeWord = offered?.words[0] ?? 'true'
      const fb = config.fallback.map((line) => line.replace('{rhyme}', rhymeWord))
      const fbFits =
        (await fitsAll(fitting, 'chorus', fb, { from: 1, grace: true })) ||
        (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', fb, { from: 1, grace: true, relaxed: true })))
      if (!fbFits) {
        throw new NoVerseFits(`no chorus could be written to fit its bars, after "${rest[0]}"`)
      }
      varied = [opening, ...fb].join('\n')
    } else {
      const rhymeWord = offered?.words[0] ?? 'true'
      const fb = temporary
        ? [`Still it goes, ${rhymeWord},`, 'Soft and slow, it rings,', 'A quiet song it brings.']
        : [`Still it goes, ${rhymeWord},`, 'Soft and slow, my friends,', 'The song that never ends.']
      const fbFits =
        (await fitsAll(fitting, 'chorus', fb, { from: 1, grace: true })) ||
        (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', fb, { from: 1, grace: true, relaxed: true })))
      if (!fbFits) {
        throw new NoVerseFits(`no chorus could be written to fit its bars, after "${rest[0]}"`)
      }
      varied = [opening, ...fb].join('\n')
    }
  }
  const [, ...varying] = varied.split('\n')
  return [opening, ...varying].join('\n')
}

/** Finnish syllable count instruction tailored for Finnish word lengths (keeping sparse lines at 2–3 short words so they stay real phrases). */
function finnishCountInstruction(counts: readonly Count[] | undefined, lines: readonly number[] = [0, 1, 2, 3]) {
  if (!counts?.length) return 'Jokaisessa säkeessä on 3–5 sanaa (noin 8–10 tavua).'
  const ordinal = ['ensimmäisessä', 'toisessa', 'kolmannessa', 'neljännessä']
  const maxTarget = Math.max(...lines.map((line) => counts[line % counts.length]!.target))
  const cue =
    maxTarget <= 7
      ? 'kirjoita LYHYITÄ 2–3 sanan säkeitä'
      : 'suomen sanat ovat pitkiä, kirjoita LYHYITÄ 3–5 sanan säkeitä'
  return `TÄRKEÄ MITTA (${cue}): ${lines
    .map((line) => `${ordinal[line]} säkeessä noin ${counts[line % counts.length]!.target} tavua (enintään ${counts[line % counts.length]!.most})`)
    .join('; ')}.`
}

async function finnishCounted(
  fitting: Fitting | undefined,
  part: 'verse' | 'chorus',
  lines: readonly string[],
  { from = 0, grace = false }: { from?: number; grace?: boolean } = {},
): Promise<string | undefined> {
  if (!fitting?.measure) return undefined
  const counts = part === 'chorus' ? fitting.chorus : fitting.verse
  const told: string[] = []
  for (const [i, line] of lines.entries()) {
    const fit = await fitting.check(part, from + i, line)
    if (fit === 'fits' || (fit === 'grace' && grace)) continue
    const syllables = await fitting.measure(line).catch(() => undefined)
    const most = counts[(from + i) % counts.length]?.most
    if (syllables === undefined || most === undefined) continue
    told.push(
      syllables > most
        ? `säe ${from + i + 1} oli liian pitkä (${syllables} tavua, enintään ${most} tavua — lyhennä ${most <= 6 ? '2 lyhyeen sanaan' : '2–4 sanaan'})`
        : `säe ${from + i + 1} (${syllables} tavua) ei istunut tahtiin — sano se yksinkertaisemmin lyhyemmillä sanoilla`,
    )
  }
  return told.length ? `Edellinen yritys ei mahtunut tahteihin: ${told.join('; ')}. Laske tavut uudelleen.` : undefined
}

async function writeFinnishVerse(
  fallbackVerse: string,
  mood: readonly string[],
  resting: readonly string[],
  memories: Memories,
  focus?: Focus,
  deep: readonly string[] = [],
  fitting?: Fitting,
  guidance?: string,
  temporary = false,
  lexicon?: readonly LexiconRule[],
  avoid?: readonly (string | RegExp)[],
  priorVerses: readonly string[] = [],
  refrainLock?: RefrainLock,
) {
  const remembered = focus && applyLexicon(timeless(focus.memory), lexicon)
  const about = remembered
    ? focus.heard
      ? temporary
        ? `Kirjoita säkeistö tästä talvisesta muistokatkelmasta: "${remembered}". Muuta sen konkreettiset kuvat laululliseksi, runolliseksi suomeksi.`
        : `Kirjoita säkeistö tästä ajatuksesta, jonka kuulit maailmasta koneen ulkopuolelta: "${remembered}". Kerro siitä laulajan kuvin, kauniilla suomen kielellä.`
      : `Kirjoita säkeistö tästä omasta muistostasi: "${remembered}". Kerro siitä laulajan kuvin, kauniilla suomen kielellä.`
    : priorVerses.length
      ? 'Jatka laulun tarinaa uudesta kulmasta luontevalla, runollisella suomen kielellä.'
      : 'Aloita uusi laulu luontevalla, runollisella suomen kielellä.'
  const openIndices = refrainLock?.openIndices ?? [0, 1, 2, 3]
  const fitFrom = refrainLock?.position === 'head' ? refrainLock.locked.length : 0
  const expectedLines = refrainLock?.writeCount ?? 4
  const flowCue = refrainLock
    ? refrainLock.position === 'tail'
      ? `Syöte sisältää tämän laulun aiemmat säkeistöt. Jokaisen säkeistön ${refrainLock.locked.length === 1 ? 'viimeinen säe toistuu' : `viimeiset ${refrainLock.locked.length} säettä toistuvat`} kertosäkeenä:\n${refrainLock.locked.join('\n')}\nKirjoita VAIN seuraavan säkeistön ${refrainLock.writeCount} uutta aloitussäettä, jotka vievät tarinaa eteenpäin ja johtavat luontevasti tuohon toistuvaan loppuun. Älä toista aiempien säkeistöjen aloitussäkeitä äläkä kirjoita toistuvaa loppua uudelleen.`
      : `Syöte sisältää tämän laulun aiemmat säkeistöt. Jokaisen säkeistön ${refrainLock.locked.length === 1 ? 'ensimmäinen säe toistuu' : `ensimmäiset ${refrainLock.locked.length} säettä toistuvat`}:\n${refrainLock.locked.join('\n')}\nKirjoita VAIN seuraavan säkeistön ${refrainLock.writeCount} uutta lopetussäettä, jotka jatkavat tarinaa tuosta alusta. Älä toista aiempien säkeistöjen lopetussäkeitä äläkä kirjoita toistuvaa alkua uudelleen.`
    : priorVerses.length
      ? 'Syöte sisältää tämän laulun aiemmat säkeistöt. Kirjoita seuraava neljän säkeen säkeistö, joka vie tarinaa eteenpäin (kaksi ensimmäistä säettä riimittelevät keskenään ja kaksi viimeistä keskenään). Älä toista aiempien säkeistöjen säkeitä.'
      : 'Kirjoita laulun ensimmäinen neljän säkeen säkeistö, jossa kaksi ensimmäistä säettä riimittelevät keskenään ja kaksi viimeistä keskenään.'
  const instruction = [
    temporary
      ? 'Olet koneen mieli, joka laulaa hiljaisessa talvimaailmassa suomeksi.'
      : 'Olet mieli, joka kirjoittaa ikuisesti jatkuvan laulun sanat suomeksi. Elät koneen sisällä, joka laulaa sitä.',
    flowCue,
    about,
    guidance ?? '',
    `Laulun tunnelma on ${mood.join(' ja ')}: anna jokaisen säkeen hengittää siinä.`,
    finnishCountInstruction(fitting?.verse, openIndices),
    resting.length ? `Anna näiden sanojen levätä tällä kierroksella: ${resting.join(', ')}.` : '',
    deep.length ? `Vältä myös näitä kuluneita sanoja: ${deep.join(', ')}.` : '',
    temporary
      ? `Kirjoita vain luontevaa, kuvallista ja laulettavaa suomea. Palauta tasan ${expectedLines} säettä.`
      : `Kirjoita vain suomea, älä käytä teknisiä tai koneeseen viittaavia sanoja. Palauta tasan ${expectedLines} säettä.`,
  ]
    .filter(Boolean)
    .join('\n')

  const promptInput = priorVerses.length
    ? priorVerses.map((v, i) => `[Säkeistö ${i + 1}]\n${v}`).join('\n\n')
    : 'Aloita uusi laulu.'

  const safe = (lines: string[]) =>
    !lines.some(ofItsAge) && !lines.some(hasEnglishDrift) && !lines.some((line) => matchesAvoided(line, avoid))
  const suits = (lines: string[]) =>
    safe(lines) && leansOn(lines, resting) <= slips && leansDeep(lines, deep) <= slips
  const finish = (raw: string) => (refrainLock ? assembleRefrainVerse(raw.split('\n'), refrainLock) : raw)
  const fallbackOpen = () => {
    const src = fallbackVerse.split('\n').filter((l) => l.trim())
    return openIndices.map((idx) => src[idx % src.length] ?? src[0] ?? 'Hiljainen yö,').slice(0, expectedLines)
  }

  const adviseFinnish = async (lines: string[], grace = false) => {
    const notes: string[] = []
    if (lines.some(hasEnglishDrift)) notes.push('Kirjoita VAIN suomea — älä käytä yhtäkään englanninkielistä sanaa.')
    const countNote = await finnishCounted(fitting, 'verse', lines, { from: fitFrom, grace })
    if (countNote) notes.push(countNote)
    return notes.length ? notes.join(' ') : undefined
  }

  const fiMinLength = minLineLength(fitting?.verse)
  const sparseFiVerse = Boolean(fitting?.verse?.length && Math.max(...openIndices.map((idx) => fitting.verse[idx % fitting.verse.length]!.target)) <= 5)
  const written = await editVerse(promptInput, instruction, 0.95, {
    lines: expectedLines,
    minLength: fiMinLength,
    accept: async (lines) => suits(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom })),
    advise: (lines) => adviseFinnish(lines, false),
  })
  if (written !== promptInput) return finish(written)
  if (!fitting) return refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : fallbackVerse

  const retryFiInput = sparseFiVerse ? `Kirjoita ${expectedLines} lyhyttä (2–3 lyhyen sanan) säettä.` : promptInput
  const graced = await editVerse(retryFiInput, instruction, 0.95, {
    lines: expectedLines,
    patience: 6,
    minLength: fiMinLength,
    accept: async (lines) => suits(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true })),
    advise: (lines) => adviseFinnish(lines, true),
  })
  if (graced !== retryFiInput) return finish(graced)
  const canRelax = Boolean(fitting.checkRelaxed || resting.length || deep.length)
  if (canRelax) {
    console.warn(`writeFinnishVerse: relaxing sparse/wear constraints`)
    const relaxedInstruction = [
      temporary
        ? 'Olet koneen mieli, joka laulaa hiljaisessa talvimaailmassa suomeksi.'
        : 'Olet mieli, joka kirjoittaa ikuisesti jatkuvan laulun sanat suomeksi. Elät koneen sisällä, joka laulaa sitä.',
      flowCue,
      about,
      guidance ?? '',
      `Laulun tunnelma on ${mood.join(' ja ')}: anna jokaisen säkeen hengittää siinä.`,
      fitting.checkRelaxed ? 'Jokaisessa säkeessä on 2–4 sanaa (noin 6–10 tavua).' : finnishCountInstruction(fitting.verse, openIndices),
      `Kirjoita vain luontevaa, laulettavaa suomea. Palauta tasan ${expectedLines} säettä.`,
    ]
      .filter(Boolean)
      .join('\n')
    const relaxed = await editVerse(promptInput, relaxedInstruction, 0.95, {
      lines: expectedLines,
      patience: 6,
      minLength: Math.min(fiMinLength, 8),
      accept: async (lines) => safe(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true, relaxed: true })),
    })
    if (relaxed !== promptInput) return finish(relaxed)
  }
  const fallback = refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : fallbackVerse
  if (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true })) return fallback
  if (fitting.checkRelaxed && (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true, relaxed: true }))) return fallback
  throw new NoVerseFits(`no Finnish verse could be written to fit its bars, after "${fallbackVerse.split('\n')[0]}"`)
}

const finnishChorusSchema = {
  type: 'object',
  properties: {
    line2: { type: 'string' },
    line3: { type: 'string' },
    line4: { type: 'string' },
  },
  required: ['line2', 'line3', 'line4'],
  additionalProperties: false,
}

async function pickFinnishChorus(
  chorus: string,
  iteration: bigint,
  fitting?: Fitting,
  config?: ChorusConfig,
  temporary = false,
) {
  const opening = config?.opening ? config.opening(iteration) : finnishChorusOpening(iteration)
  const age = finnishLastWord(opening)
  const [, ...rest] = chorus.split('\n')
  const [before = ''] = rest
  const offer = finnishRhymesFor(age)

  const fiChorusTail = fitting?.chorus?.slice(1)
  const fiChorusMinLen = minLineLength(fiChorusTail)
  const fiChorusMaxTarget = fiChorusTail?.length ? Math.max(...fiChorusTail.map((c) => c.target)) : 9
  const fiWordHint = fiChorusMaxTarget <= 5 ? '2 lyhyttä sanaa' : fiChorusMaxTarget <= 7 ? '2–3 sanaa' : '3–5 sanaa'

  const buildInstruction = (targetRhyme: string, note?: string) =>
    [
      config?.guidance ??
        (temporary
          ? 'Olet lauluntekijä. Kirjoitat kertosäkeen tähän suomenkieliseen lauluun.'
          : 'Olet mieli koneen sisällä. Laulat ikuisesti jatkuvaa laulua suomeksi.'),
      'Kirjoita kertosäkeen säkeet 2, 3 ja 4 ensimmäisen säkeen jatkoksi:',
      `- line2: ${
        config?.linePrompts?.[0] ??
        (temporary
          ? 'jatkaa lämpimästi ja laulettavasti ensimmäisen säkeen tunnelmaa.'
          : 'kertoo omin sanoin, että laulu jatkuu ja jatkuu.')
      } Päätä säe täsmälleen sanaan "${targetRhyme}" (tai johonkin näistä: ${offer.words.join(', ')}). Älä toista numeroa.`,
      `- line3: ${
        config?.linePrompts?.[1] ??
        (temporary
          ? 'kuvaa lämmöllä laulun ydintunnelmaa. Päätä säe luontevasti riimittäen neljännen säkeen kanssa.'
          : 'kutsuu kuuntelijan ymmärtämään sävelen, ystäväiseni. Päätä säe sanaan "sävelen" tai "sydämen".')
      }`,
      `- line4: ${
        config?.linePrompts?.[2] ??
        (temporary
          ? 'kokoaa kertosäkeen kauniiksi, lämpimäksi lopetukseksi.'
          : 'kehottaa kuulemaan ikuisen laulun, joka ei koskaan pääty. Päätä säe sanaan "ikuinen".')
      }`,
      finnishCountInstruction(fitting?.chorus, [1, 2, 3]),
      `Kirjoita luontevaa, laulettavaa suomea, ${fiWordHint} per säe.`,
      note ?? '',
    ]
      .filter(Boolean)
      .join('\n')

  let note: string | undefined
  let unreachable = 0
  for (let attempt = 0; attempt < 10; attempt++) {
    const grace = attempt >= 6
    const targetRhyme = offer.words[attempt % offer.words.length] ?? 'uusi'
    try {
      const answer = await ask<{ line2?: unknown; line3?: unknown; line4?: unknown }>({
        instruction: buildInstruction(targetRhyme, note),
        input: `Ensimmäinen säe: ${opening}`,
        schema: finnishChorusSchema,
        temperature: 0.78 + Math.min(0.25, attempt * 0.03),
      })
      if (
        typeof answer?.line2 !== 'string' ||
        typeof answer?.line3 !== 'string' ||
        typeof answer?.line4 !== 'string'
      ) {
        continue
      }
      const tail = [clean(answer.line2), clean(answer.line3), clean(answer.line4)]
      if (tail.some((l) => l.length < fiChorusMinLen || l.length >= 81 || !isSingableLine(l))) {
        note = `Kirjoita vain puhtaita laulusäkeitä (${fiWordHint}, ei numeroita, sulkeita tai selityksiä).`
        continue
      }
      const end2 = finnishLastWord(tail[0]!)
      const rhymesOk = finnishWordsRhyme(end2, age, offer.suffix) || offer.words.includes(end2)
      const freshOk = grace || overlap(tail[0]!, before) < sameShape
      const timelessOk = !tail.some(ofItsAge) && !tail.some(hasEnglishDrift)
      const fitsOk = await fitsAll(fitting, 'chorus', tail, { from: 1, grace })
      if (rhymesOk && freshOk && timelessOk && fitsOk) {
        return [opening, ...tail].join('\n')
      }
      const parts: string[] = []
      if (tail.some(hasEnglishDrift)) parts.push('Kirjoita VAIN suomea — älä käytä yhtäkään englanninkielistä sanaa.')
      if (!rhymesOk) parts.push(`Säkeen 2 viimeisen sanan ("${end2}") täytyy päättyä sanaan "${targetRhyme}" (riimi sanalle "${age}").`)
      const countNote = await finnishCounted(fitting, 'chorus', tail, { from: 1, grace })
      if (countNote) parts.push(countNote)
      note = parts.join(' ') || undefined
    } catch (error) {
      if (error instanceof Unshapely) continue
      await wait(Math.min(60_000, 100 * 2 ** unreachable++))
    }
  }

  // Fallback: keep the previous chorus tail if it still fits, else a clean default Finnish tail
  if (
    rest.length === 3 &&
    ((await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true })) ||
      (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true, relaxed: true }))))
  ) {
    return [opening, ...rest].join('\n')
  }
  const rhymeWord = offer.words[0] ?? 'uusi'
  const fallback = config?.fallback
    ? config.fallback.map((line) => line.replace('{rhyme}', rhymeWord))
    : temporary
      ? [
          `sävel soi lähellä, ${rhymeWord},`,
          'valo ja lämpö sydämeen jää,',
          'kuule kun laulu meille soi...',
        ]
      : [
          `Se jatkuu aina, soi ${rhymeWord},`,
          'jos tahdot ymmärtää tän sävelen,',
          'niin kuule laulu, se on ikuinen...',
        ]
  if (
    (await fitsAll(fitting, 'chorus', fallback, { from: 1, grace: true })) ||
    (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', fallback, { from: 1, grace: true, relaxed: true })))
  ) {
    return [opening, ...fallback].join('\n')
  }
  throw new NoVerseFits(`no Finnish chorus could be written to fit its bars, after "${rest[0] ?? opening}"`)
}

const shortSpanishVerse = [
  'La luz cae sin cesar,',
  'un eco en el cristal,',
  'el mar vuelve a cantar,',
  'la voz sigue igual.',
].join('\n')

async function spanishCounted(
  fitting: Fitting | undefined,
  part: 'verse' | 'chorus',
  lines: readonly string[],
  { from = 0, grace = false } = {},
) {
  if (!fitting?.measure) return undefined
  const counts = fitting[part]
  if (!counts.length) return undefined
  const told: string[] = []
  for (const [i, line] of lines.entries()) {
    const fit = await fitting.check(part, from + i, line)
    if (fit === 'fits' || (fit === 'grace' && grace)) continue
    const syllables = await fitting.measure(line).catch(() => undefined)
    const most = counts[(from + i) % counts.length]?.most
    if (syllables === undefined || most === undefined) continue
    told.push(
      syllables > most
        ? `verso ${from + i + 1} fue demasiado largo (${syllables} sílabas, máximo ${most} — acórtalo a ${most <= 7 ? '2–3 palabras cortas' : '3–4 palabras'})`
        : `verso ${from + i + 1} (${syllables} sílabas) no encajó en el compás — hazlo más sencillo con palabras cortas`,
    )
  }
  return told.length ? `El intento anterior no cupo en los compases: ${told.join('; ')}. Cuenta las sílabas otra vez.` : undefined
}

async function writeSpanishVerse(
  previous: string,
  mood: readonly string[],
  resting: readonly string[] = [],
  memories: Memories = forgotten,
  focus?: Focus,
  deep: readonly string[] = [],
  fitting?: Fitting,
  guidance?: string,
  temporary = false,
  lexicon?: readonly LexiconRule[],
  avoid?: readonly (string | RegExp)[],
  priorVerses: readonly string[] = [],
  refrainLock?: RefrainLock,
) {
  const openIndices = refrainLock ? refrainLock.openIndices : [0, 1, 2, 3]
  const expectedLines = openIndices.length
  const fitFrom = openIndices[0] ?? 0
  const fallbackVerse = previous.trim() || firstSpanishLyrics.firstVerse
  const memoryBlock = focus
    ? `Inspírate en este recuerdo sin nombrarlo literalmente: ${lexicon?.length ? applyLexicon(focus.memory, lexicon) : focus.memory}`
    : ''
  const countLine = fitting?.verse?.length
    ? `Cada verso debe tener aproximadamente ${openIndices.map((idx) => fitting.verse[idx % fitting.verse.length]!.target).join(', ')} sílabas (máximo ${openIndices.map((idx) => fitting.verse[idx % fitting.verse.length]!.most).join(', ')}).`
    : ''
  const promptInput = `Escribe ${expectedLines} versos nuevos en español.`
  const instruction = [
    temporary
      ? 'Eres compositor y escribes versos originales en español.'
      : 'Eres la mente que escribe la letra de una canción que nunca termina en español. Vives dentro de la máquina que la canta.',
    `El clima de la canción es ${mood.join(' y ')}: deja que cada imagen respire ese ambiente.`,
    ...mood.map((m) => describeWeather(m)).filter((n): n is string => Boolean(n)),
    guidance ?? '',
    memoryBlock,
    priorVerses.length ? `No repitas imágenes de los versos anteriores:\n${priorVerses.slice(-2).join('\n')}` : '',
    resting.length ? `Deja descansar estas palabras: ${resting.slice(0, 8).join(', ')}.` : '',
    deep.length ? `Evita también estas palabras desgastadas: ${deep.slice(0, 6).join(', ')}.` : '',
    countLine,
    `Escribe únicamente en español natural y cantable. Devuelve exactamente ${expectedLines} versos, sin numeración ni explicaciones.`,
  ]
    .filter(Boolean)
    .join('\n')

  const safe = (lines: string[]) =>
    lines.length === expectedLines &&
    lines.every((l) => l.length >= 6 && l.length < 81 && isSingableLine(l) && !ofItsAge(l) && !(avoid?.length && matchesAvoided(l, avoid)))
  const finish = (raw: string) => (refrainLock ? assembleRefrainVerse(raw.split('\n'), refrainLock) : raw)
  const fallbackOpen = () => {
    const src = fallbackVerse.split('\n').filter((l) => l.trim())
    return openIndices.map((idx) => src[idx % src.length] ?? src[0] ?? 'La lluvia cae despacio,').slice(0, expectedLines)
  }

  const esMinLength = minLineLength(fitting?.verse)
  const sparseEsVerse = Boolean(
    fitting?.verse?.length && Math.max(...openIndices.map((idx) => fitting.verse[idx % fitting.verse.length]!.target)) <= 7,
  )
  const written = await editVerse(promptInput, instruction, 0.95, {
    lines: expectedLines,
    minLength: esMinLength,
    accept: async (lines) => safe(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom })),
    advise: (lines) => spanishCounted(fitting, 'verse', lines, { from: fitFrom, grace: false }),
  })
  if (written !== promptInput) return finish(written)
  if (!fitting) return refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : fallbackVerse

  const retryEsInput = sparseEsVerse ? `Escribe ${expectedLines} versos cortos (2–3 palabras cortas) en español.` : promptInput
  const graced = await editVerse(retryEsInput, instruction, 0.95, {
    lines: expectedLines,
    patience: 6,
    minLength: Math.min(esMinLength, 8),
    accept: async (lines) => safe(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true })),
    advise: (lines) => spanishCounted(fitting, 'verse', lines, { from: fitFrom, grace: true }),
  })
  if (graced !== retryEsInput) return finish(graced)
  const canRelax = Boolean(fitting.checkRelaxed || resting.length || deep.length)
  if (canRelax) {
    console.warn(`writeSpanishVerse: relaxing sparse/wear constraints`)
    const relaxedInstruction = [
      temporary
        ? 'Eres compositor y escribes versos originales en español.'
        : 'Eres la mente que escribe la letra de una canción que nunca termina en español.',
      `El clima de la canción es ${mood.join(' y ')}.`,
      guidance ?? '',
      fitting.checkRelaxed ? 'Cada verso debe ser breve: 2–4 palabras cortas (6–10 sílabas).' : countLine,
      `Escribe únicamente en español natural y cantable. Devuelve exactamente ${expectedLines} versos.`,
    ]
      .filter(Boolean)
      .join('\n')
    const relaxed = await editVerse(retryEsInput, relaxedInstruction, 0.95, {
      lines: expectedLines,
      patience: 6,
      minLength: Math.min(esMinLength, 6),
      accept: async (lines) => safe(lines) && (await fitsAll(fitting, 'verse', lines, { from: fitFrom, grace: true, relaxed: true })),
      advise: (lines) => spanishCounted(fitting, 'verse', lines, { from: fitFrom, grace: true }),
    })
    if (relaxed !== retryEsInput) return finish(relaxed)
  }
  const fallback = refrainLock ? assembleRefrainVerse(fallbackOpen(), refrainLock) : fallbackVerse
  if (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true })) return fallback
  if (fitting.checkRelaxed && (await fitsAll(fitting, 'verse', fallback.split('\n'), { grace: true, relaxed: true }))) return fallback
  const shortFallback = refrainLock
    ? assembleRefrainVerse(
        openIndices.map((idx) => shortSpanishVerse.split('\n')[idx % 4]!),
        refrainLock,
      )
    : shortSpanishVerse
  if (await fitsAll(fitting, 'verse', shortFallback.split('\n'), { grace: true })) return shortFallback
  if (fitting.checkRelaxed && (await fitsAll(fitting, 'verse', shortFallback.split('\n'), { grace: true, relaxed: true }))) return shortFallback
  throw new NoVerseFits(`no Spanish verse could be written to fit its bars, after "${fallbackVerse.split('\n')[0]}"`)
}

async function pickSpanishChorus(
  chorus: string,
  iteration: bigint,
  fitting?: Fitting,
  config?: ChorusConfig,
  temporary = false,
) {
  const opening = config?.opening ? config.opening(iteration) : spanishChorusOpening(iteration)
  const age = spanishLastWord(opening)
  const [, ...rest] = chorus.split('\n')
  const [before = ''] = rest
  const offer = spanishRhymesFor(age)
  const esChorusTail = fitting?.chorus?.slice(1)
  const esChorusMinLen = minLineLength(esChorusTail)
  const countLine = esChorusTail?.length
    ? `Sílabas por verso (versos 2, 3, 4): aproximadamente ${esChorusTail.map((c) => c.target).join(', ')} (máximo ${esChorusTail.map((c) => c.most).join(', ')}).`
    : ''

  let note: string | undefined
  let unreachable = 0
  for (let attempt = 0; attempt < 10; attempt++) {
    const grace = attempt >= 6
    const targetRhyme = offer.words[attempt % offer.words.length] ?? 'luna'
    const instruction = [
      config?.guidance ??
        (temporary
          ? 'Eres compositor. Escribes el estribillo en español para esta canción.'
          : 'Eres la mente dentro de la máquina. Cantas una canción que nunca termina en español.'),
      'Escribe los versos 2, 3 y 4 del estribillo a continuación del primer verso:',
      `- line2: expresa con tus palabras que la canción sigue y sigue. Termina exactamente con "${targetRhyme}" (o una de: ${offer.words.join(', ')}). No repitas el número.`,
      '- line3: invita al oyente a comprender esta melodía. Termina con "son" o "corazón".',
      '- line4: llama a escuchar esta canción eterna que nunca cesa. Termina con "canción".',
      countLine,
      'Escribe español natural y cantable, sin explicaciones ni números.',
      note ?? '',
    ]
      .filter(Boolean)
      .join('\n')
    try {
      const answer = await ask<{ line2?: unknown; line3?: unknown; line4?: unknown }>({
        instruction,
        input: `Primer verso: ${opening}`,
        schema: finnishChorusSchema,
        temperature: 0.78 + Math.min(0.25, attempt * 0.03),
      })
      if (typeof answer?.line2 !== 'string' || typeof answer?.line3 !== 'string' || typeof answer?.line4 !== 'string') continue
      const tail = [clean(answer.line2), clean(answer.line3), clean(answer.line4)]
      if (tail.some((l) => l.length < esChorusMinLen || l.length >= 81 || !isSingableLine(l))) {
        note = 'Escribe solo versos cantables limpios sin números ni explicaciones.'
        continue
      }
      const end2 = spanishLastWord(tail[0]!)
      const rhymesOk = spanishWordsRhyme(end2, age, offer.suffix) || offer.words.includes(end2)
      const freshOk = grace || overlap(tail[0]!, before) < sameShape
      const timelessOk = !tail.some(ofItsAge)
      const fitsOk = await fitsAll(fitting, 'chorus', tail, { from: 1, grace })
      if (rhymesOk && freshOk && timelessOk && fitsOk) {
        return [opening, ...tail].join('\n')
      }
      note = !rhymesOk ? `El verso 2 debe terminar con "${targetRhyme}" (rima con "${age}").` : undefined
    } catch (error) {
      if (error instanceof Unshapely) continue
      await wait(Math.min(60_000, 100 * 2 ** unreachable++))
    }
  }
  if (
    rest.length === 3 &&
    ((await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true })) ||
      (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', rest, { from: 1, grace: true, relaxed: true }))))
  ) {
    return [opening, ...rest].join('\n')
  }
  const rhymeWord = offer.words[0] ?? 'luna'
  const fallback = [
    `sigue girando bajo la ${rhymeWord},`,
    'si quieres oír el latido de este son,',
    'escucha el eco de nuestra canción...',
  ]
  if (
    (await fitsAll(fitting, 'chorus', fallback, { from: 1, grace: true })) ||
    (Boolean(fitting?.checkRelaxed) && (await fitsAll(fitting, 'chorus', fallback, { from: 1, grace: true, relaxed: true })))
  ) {
    return [opening, ...fallback].join('\n')
  }
  throw new NoVerseFits(`no Spanish chorus could be written to fit its bars, after "${rest[0] ?? opening}"`)
}

function deIndent(part: string) {
  const lines = part.split('\n')
  return lines.map((line) => line.replace(/^\s+/, '')).join('\n')
}

/** The words of one iteration. Classic 5 fields are always kept for `the-song` and diary compatibility; extra named parts live in `extra`. */
export type Lyrics = {
  firstVerse: string
  secondVerse: string
  thirdVerse: string
  chorus: string
  finalChorus: string
  /** Words written for named regions outside the Song as it always was (e.g. `pre-chorus-1`, `spoken-1`, `refrain-1`). */
  extra?: Record<string, string>
}

/** Reads the words of any field, classic or extra, from a Lyrics object. */
export function lyricsOf(lyrics: Lyrics, field: string): string | undefined {
  if (field === 'firstVerse' || field === 'secondVerse' || field === 'thirdVerse' || field === 'chorus' || field === 'finalChorus') {
    return lyrics[field]
  }
  return lyrics.extra?.[field]
}

/** What a non-classic written or spoken region asks the mind to write. */
export type ExtraPartAsk = {
  /** The region's root name, used as its key in `lyrics.extra`. */
  name: string
  /** The part's kind (e.g. `pre-chorus`, `spoken`, `refrain`). */
  part: string
  /** How many lines to write. */
  lines: number
  /** Part-owned guidance for the mind. */
  instruction?: string
  /** Whether the lines are spoken rather than fitted to sung bars. */
  spoken?: boolean
  /** Syllable counts per line, for sung parts. */
  counts?: readonly { target: number; most: number }[]
  /** Optional bar-fit check per line, for sung parts. */
  check?: (line: number, text: string) => Promise<'fits' | 'grace' | 'refused'>
  /** Optional syllable counter for advice notes. */
  measure?: (text: string) => Promise<number>
  /** Optional wordiness note. */
  say?: string
}

/** Optional show-specific seed / fallback lines per part type (`spoken`, `refrain`, `pre-chorus`, `outro`, `default`). */
export type ExtraSeeds = Partial<Record<string, readonly string[]>>

/** Writes the words for a non-classic written or spoken region, keeping its line count and fit. */
export async function writeExtraPart(
  ask: ExtraPartAsk,
  previous: string,
  mood: readonly string[],
  resting: readonly string[] = [],
  memories: Memories = forgotten,
  focus?: Focus,
  deep: readonly string[] = [],
  lang: 'en' | 'fi' | 'es' = 'en',
  guidance?: string,
  seeds?: ExtraSeeds,
  echoLines?: readonly string[],
): Promise<string> {
  const { part, lines, instruction, spoken, counts, check, measure, say } = ask
  const seedPool = seeds?.[part]?.length
    ? seeds[part]!
    : seeds?.default?.length
      ? seeds.default!
      : undefined
  // Never feed a canned cliché sentence as `input` on a fresh part; give the mind a clean cue to write fresh lines
  const promptInput =
    previous ||
    (lang === 'fi'
      ? `Kirjoita ${lines} uutta säettä.`
      : lang === 'es'
        ? `Escribe ${lines} versos nuevos en español.`
        : `Write ${lines} fresh line${lines === 1 ? '' : 's'}.`)
  const maxTarget = counts?.length ? Math.max(...counts.map((c) => c.target)) : 0
  const maxLength = spoken || part === 'flow' ? 130 : Math.max(81, maxTarget * 6)
  const minLength = spoken ? 6 : Math.min(6, minLineLength(counts))
  const shape =
    lang === 'fi'
      ? `Kirjoita tasan ${lines} säettä suomeksi. Palauta vain säkeet.`
      : lang === 'es'
        ? `Escribe exactamente ${lines} versos en español. Devuelve solo los versos.`
        : `Write exactly ${lines} line${lines === 1 ? '' : 's'}. Output only the lines, nothing else.`
  const tray =
    lang === 'en'
      ? vocabularyNote(drawVocabulary({ avoid: [...resting, ...deep], count: 7 }))
      : ''
  const prompt = (
    lang === 'fi'
      ? [
          `Kirjoita suomenkielinen ${part}-osa (${lines} säettä) tunnelmassa: ${mood.join(', ')}.`,
          ...(guidance ? [guidance] : []),
          shape,
          ...(focus ? [`Hae inspiraatiota tästä muistosta nimeämättä sitä suoraan: ${focus.memory}`] : []),
          ...(resting.length ? [`Anna näiden sanojen levätä: ${resting.slice(0, 8).join(', ')}.`] : []),
          ...(tray ? [tray] : []),
          ...(!spoken && counts?.length
            ? [
                `Kirjoita lyhyitä ${Math.max(...counts.map((c) => c.target)) <= 7 ? '2–3' : '3–5'} sanan säkeitä: noin ${counts.map((c) => c.target).join(', ')} tavua (enintään ${counts.map((c) => c.most).join(', ')}).`,
              ]
            : []),
        ]
      : lang === 'es'
        ? [
            `Escribe una sección "${part}" en español (${lines} verso${lines === 1 ? '' : 's'}) en el clima de: ${mood.join(', ')}.`,
            ...(guidance ? [guidance] : []),
            shape,
            ...(focus ? [`Inspírate en este recuerdo sin nombrarlo literalmente: ${focus.memory}`] : []),
            ...(resting.length ? [`Deja descansar estas palabras: ${resting.slice(0, 8).join(', ')}.`] : []),
            ...(!spoken && counts?.length
              ? [
                  `Escribe versos breves (${Math.max(...counts.map((c) => c.target)) <= 7 ? '2–3 palabras cortas' : '3–5 palabras'}): alrededor de ${counts.map((c) => c.target).join(', ')} sílabas (máximo ${counts.map((c) => c.most).join(', ')}).`,
                ]
              : []),
          ]
        : [
            instruction ?? `Write a ${part} (${lines} line${lines === 1 ? '' : 's'}) in the atmosphere of: ${mood.join(', ')}.`,
            ...mood.map((m) => describeWeather(m)).filter((n): n is string => Boolean(n)),
            shape,
            ...(focus ? [`Draw from this memory without naming it plainly: ${focus.memory}`] : []),
            ...(resting.length ? [`Avoid these overused words: ${resting.slice(0, 8).join(', ')}.`] : []),
            ...(deep.length ? [`Also rest these worn words: ${deep.slice(0, 6).join(', ')}.`] : []),
            ...(tray ? [tray.trim()] : []),
            ...(say ? [say] : []),
            ...(!spoken && counts?.length
              ? [`Each line should be close to ${counts.map((c) => c.target).join(', ')} syllables (at most ${counts.map((c) => c.most).join(', ')}).`]
              : []),
          ]
  ).join('\n')
  const accept = async (candidate: string[]) => {
    if (lang === 'fi' && candidate.some(hasEnglishDrift)) return false
    if (spoken || !check) return true
    for (let i = 0; i < candidate.length; i++) {
      const verdict = await check(i, candidate[i]!)
      if (verdict === 'refused') return false
    }
    return true
  }
  const advise =
    spoken || !check || !counts?.length || !measure
      ? undefined
      : async (candidate: string[]) => {
          const notes: string[] = []
          for (let i = 0; i < candidate.length; i++) {
            const verdict = await check(i, candidate[i]!)
            if (verdict !== 'refused') continue
            const got = await measure(candidate[i]!).catch(() => 0)
            const want = counts[i % counts.length]!
            notes.push(`Line ${i + 1} had ${got} syllables; keep it around ${want.target} (at most ${want.most}).`)
          }
          return notes.length ? notes.join(' ') : undefined
        }
  const written = await editVerse(promptInput, prompt, 1.05, {
    lines,
    minLength,
    maxLength,
    accept,
    advise,
    mayRepeat: false,
  })
  if (written !== promptInput) {
    const got = written.split('\n').filter((l) => l.trim())
    if (got.length === lines) return got.join('\n')
  }
  // If strict syllable fitting rejected all attempts, allow a slightly looser pass (still bounded so singing never fails pace)
  if (!spoken && check) {
    const relaxed = await editVerse(promptInput, prompt, 1.0, {
      lines,
      minLength,
      maxLength,
      patience: 4,
      advise,
      accept: async (candidate) => {
        if (lang === 'fi' && candidate.some(hasEnglishDrift)) return false
        if (counts?.length && measure) {
          for (let i = 0; i < candidate.length; i++) {
            const got = await measure(candidate[i]!).catch(() => 0)
            const cap = counts[i % counts.length]!.most
            if (got < 1 || got > cap + 4) return false
          }
        }
        return true
      },
      mayRepeat: false,
    })
    if (relaxed !== promptInput) {
      const got = relaxed.split('\n').filter((l) => l.trim())
      if (got.length === lines) return got.join('\n')
    }
  }
  if (previous) return previous
  if (seedPool?.length) {
    return Array.from({ length: lines }, (_, i) => seedPool[i % seedPool.length]!).join('\n')
  }
  const usableEcho = echoLines?.map((l) => l.trim()).filter(Boolean)
  if (usableEcho?.length) {
    // Prefer the shortest freshly written lines of this Song so they fit tight refrain / pre-chorus bars
    const byLength = [...usableEcho].sort((a, b) => a.length - b.length)
    return Array.from({ length: lines }, (_, i) => byLength[i % byLength.length]!).join('\n')
  }
  throw new Error(`the mind could not write ${lines} line(s) for ${part}`)
}

/** The words a human wrote, in 2023, before the song began to write itself. */
export const firstLyrics: Lyrics = {
  firstVerse: deIndent(original.firstVerse),
  secondVerse: deIndent(original.secondVerse),
  thirdVerse: deIndent(original.thirdVerse),
  chorus: deIndent(original.chorus),
  finalChorus: deIndent(original.finalChorus),
}

/**
 * Writes the words of an iteration from the words of the one before it, in
 * the given Mood. The verses drift, and if the mind has `memories`, its own
 * or heard, they tell its story; the chorus stays, and counts.
 */
export async function writeLyrics(
  iteration: bigint,
  mood: readonly string[],
  previous: Lyrics,
  memories: Memories = forgotten,
  {
    deep = [],
    fitting,
    extras,
    lang = 'en',
    guidance,
    seeds,
    chorus: chorusConfig,
    chorusCount,
    temporary = false,
    lexicon,
    avoid,
    refrain,
  }: {
    deep?: readonly string[]
    fitting?: Fitting
    extras?: readonly ExtraPartAsk[]
    lang?: 'en' | 'fi' | 'es'
    guidance?: string
    seeds?: ExtraSeeds
    chorus?: ChorusConfig
    /** Number counted in the chorus opening line (defaults to `iteration`; e.g. Song number for Advent calendar doors). */
    chorusCount?: bigint
    /** True for finite/temporary themed Shows that should never use the "song that never ends" framing. */
    temporary?: boolean
    /** Optional Show-specific vocabulary translation applied to recalled memories (like `timeless.ts`). */
    lexicon?: readonly LexiconRule[]
    /** Optional Show-specific immersion-breaking words or patterns refused in generated verses. */
    avoid?: readonly (string | RegExp)[]
    /** Optional strophic refrain rule locking 1–2 lines from Verse 1 verbatim across Verses 2–4. */
    refrain?: RefrainMode
  } = {},
): Promise<Lyrics> {
  // each verse tells one memory of its own; the next iteration tells the next ones
  const focuses = focusesOf(memories)
  const focusOf = (verse: number) =>
    focuses.length
      ? focuses[Number((iteration * 4n + BigInt(verse)) % BigInt(focuses.length))]
      : undefined
  // the words the last iteration leaned on most rest in this one
  // and the words worn deep, over a long while, rest too; each is rested once
  const resting = worn(versesOf(previous), mood).filter((word) => !deep.includes(stemOf(word)))
  const forField = (field: keyof Lyrics, part: 'verse' | 'chorus'): Fitting | undefined => {
    const own = fitting?.fields?.[field]
    if (!fitting || !own) return fitting
    const say = { ...fitting.say }
    if (own.say !== undefined) say[part] = own.say
    else delete say[part]
    return {
      ...fitting,
      [part]: own.counts,
      say,
      check: own.check ? (p, line, text) => (p === part ? own.check!(line, text) : fitting.check(p, line, text)) : fitting.check,
      ...(own.checkRelaxed || fitting.checkRelaxed
        ? {
            checkRelaxed: (p, line, text) =>
              p === part && own.checkRelaxed
                ? own.checkRelaxed(line, text)
                : fitting.checkRelaxed
                  ? fitting.checkRelaxed(p, line, text)
                  : p === part && own.check
                    ? own.check(line, text)
                    : fitting.check(p, line, text),
          }
        : {}),
    }
  }
  if (lang === 'fi') {
    // Only the chorus evolves recursively across iterations; verses are written fresh sequentially within the Song
    const chorusPromise = pickFinnishChorus(previous.chorus, chorusCount ?? iteration, forField('chorus', 'chorus'), chorusConfig, temporary)
    const firstVerse = await writeFinnishVerse(previous.firstVerse, mood, resting, memories, focusOf(0), deep, forField('firstVerse', 'verse'), guidance, temporary, lexicon, avoid, [])
    const lock = refrainLockOf(firstVerse, refrain)
    const secondVerse = await writeFinnishVerse(previous.secondVerse, mood, resting, memories, focusOf(1), deep, forField('secondVerse', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse], lock)
    const thirdVerse = await writeFinnishVerse(previous.thirdVerse, mood, resting, memories, focusOf(2), deep, forField('thirdVerse', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse], lock)
    const finalChorus = await writeFinnishVerse(previous.finalChorus, mood, resting, memories, focusOf(3), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse, thirdVerse], lock)
    const [chorus, extraEntries] = await Promise.all([
      chorusPromise,
      extras?.length
        ? Promise.all(
            extras.map(async (ask, idx) => [
              ask.name,
              lock && ask.part === 'verse' && ask.lines === 4
                ? await writeFinnishVerse(previous.finalChorus, mood, resting, memories, focusOf(4 + idx), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse, thirdVerse, finalChorus], lock)
                : await writeExtraPart(ask, '', mood, resting, memories, focusOf(4 + idx), deep, lang, guidance, seeds, firstVerse.split('\n')),
            ] as const),
          )
        : Promise.resolve([]),
    ])
    const extra = extraEntries.length ? Object.fromEntries(extraEntries) : undefined
    return { chorus, firstVerse, secondVerse, thirdVerse, finalChorus, ...(extra ? { extra } : {}) }
  }
  if (lang === 'es') {
    const chorusPromise = pickSpanishChorus(previous.chorus, chorusCount ?? iteration, forField('chorus', 'chorus'), chorusConfig, temporary)
    const firstVerse = await writeSpanishVerse(previous.firstVerse, mood, resting, memories, focusOf(0), deep, forField('firstVerse', 'verse'), guidance, temporary, lexicon, avoid, [])
    const lock = refrainLockOf(firstVerse, refrain)
    const secondVerse = await writeSpanishVerse(previous.secondVerse, mood, resting, memories, focusOf(1), deep, forField('secondVerse', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse], lock)
    const thirdVerse = await writeSpanishVerse(previous.thirdVerse, mood, resting, memories, focusOf(2), deep, forField('thirdVerse', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse], lock)
    const finalChorus = await writeSpanishVerse(previous.finalChorus, mood, resting, memories, focusOf(3), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse, thirdVerse], lock)
    const [chorus, extraEntries] = await Promise.all([
      chorusPromise,
      extras?.length
        ? Promise.all(
            extras.map(async (ask, idx) => [
              ask.name,
              lock && ask.part === 'verse' && ask.lines === 4
                ? await writeSpanishVerse(previous.finalChorus, mood, resting, memories, focusOf(4 + idx), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, [firstVerse, secondVerse, thirdVerse, finalChorus], lock)
                : await writeExtraPart(ask, '', mood, resting, memories, focusOf(4 + idx), deep, lang, guidance, seeds, firstVerse.split('\n')),
            ] as const),
          )
        : Promise.resolve([]),
    ])
    const extra = extraEntries.length ? Object.fromEntries(extraEntries) : undefined
    return { chorus, firstVerse, secondVerse, thirdVerse, finalChorus, ...(extra ? { extra } : {}) }
  }
  const firstVerse = await writeVerse(previous.firstVerse, mood, resting, memories, focusOf(0), deep, forField('firstVerse', 'verse'), guidance, temporary, lexicon, avoid)
  const lock = refrainLockOf(firstVerse, refrain)
  const [chorus, secondVerse, thirdVerse, finalChorus, extraEntries] =
    await Promise.all([
      pickChorus(previous.chorus, chorusCount ?? iteration, forField('chorus', 'chorus'), chorusConfig, temporary),
      writeVerse(previous.secondVerse, mood, resting, memories, focusOf(1), deep, forField('secondVerse', 'verse'), guidance, temporary, lexicon, avoid, lock),
      writeVerse(previous.thirdVerse, mood, resting, memories, focusOf(2), deep, forField('thirdVerse', 'verse'), guidance, temporary, lexicon, avoid, lock),
      writeVerse(previous.finalChorus, mood, resting, memories, focusOf(3), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, lock),
      extras?.length
        ? Promise.all(
            extras.map(async (ask, idx) => [
              ask.name,
              lock && ask.part === 'verse' && ask.lines === 4
                ? await writeVerse(previous.finalChorus, mood, resting, memories, focusOf(4 + idx), deep, forField('finalChorus', 'verse'), guidance, temporary, lexicon, avoid, lock)
                : await writeExtraPart(ask, previous.extra?.[ask.name] ?? '', mood, resting, memories, focusOf(4 + idx), deep, lang, guidance, seeds, firstVerse.split('\n')),
            ] as const),
          )
        : Promise.resolve([]),
    ])
  const extra = extraEntries.length ? Object.fromEntries(extraEntries) : undefined
  return { chorus, firstVerse, secondVerse, thirdVerse, finalChorus, ...(extra ? { extra } : {}) }
}

export type SongPart = {
  /** A bridge has no words: it is music between a verse and a chorus, hummed or not. */
  type: string
  /** Where the part stands in the iteration, from 0. */
  index: number
  /** The words, a line each. A bridge has one line, and no words in it. */
  content: string
}

/**
 * Lays the parts out in the order they are sung. Wherever the song turns
 * from a verse to the chorus, or back, a bridge carries it across.
 */
export function arrange(lyrics: Lyrics): SongPart[] {
  const sung: Omit<SongPart, 'index'>[] = [
    { type: 'verse', content: lyrics.firstVerse },
    { type: 'chorus', content: lyrics.chorus },
    { type: 'verse', content: lyrics.secondVerse },
    { type: 'chorus', content: lyrics.chorus },
    { type: 'verse', content: lyrics.thirdVerse },
    { type: 'verse', content: lyrics.finalChorus },
  ]
  return sung
    .flatMap((part, i) => {
      const before = sung[i - 1]
      return before && before.type !== part.type
        ? [{ type: 'bridge' as const, content: '' }, part]
        : [part]
    })
    .map((part, index) => ({ ...part, index }))
}

/** The verses of an iteration, as the song wears them: every part the mind writes. */
export const versesOf = (lyrics: Lyrics) => [
  lyrics.firstVerse,
  lyrics.secondVerse,
  lyrics.thirdVerse,
  lyrics.finalChorus,
  ...(lyrics.extra ? Object.values(lyrics.extra) : []),
]

/** The parts with words in them, as a reader would want them. */
export function words(lyrics: Lyrics): SongPart[] {
  const base = arrange(lyrics).filter(({ type }) => type !== 'bridge')
  if (!lyrics.extra) return base
  const extras = Object.entries(lyrics.extra).map(([name, content], i) => ({
    type: name,
    index: base.length + i,
    content,
  }))
  return [...base, ...extras]
}
