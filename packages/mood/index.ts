import { firstCharacter, type Character } from 'melody'
import {
  chooseMusicianism,
  defaultMusicianismWeights,
  directSound,
  fastest,
  hear,
  instructionFor,
  musicianisms,
  musicianismsHome,
  musicianismWeightsFromRecords,
  readMusicianisms,
  settle,
  slowest,
  stride,
  type Musicianism,
  type MusicianismRecord,
  type MusicianismState,
} from './lib/character.js'
import {
  describeWeather,
  firstWeather,
  moodSceneEntries,
  moodScenes,
  musicalStyleEntries,
  musicalStyles,
  weather,
  weatherEntries,
  weatherPromos,
  type WeatherEntry,
} from './lib/weather.js'
import { cleanWeather, forecast, isWeather } from './lib/forecast.js'
import { allInstruments, instruments, samplePalette, sampleSparks, textures, type MoodWorld, type SampledPalette } from './lib/palette.js'

export {
  allInstruments,
  chooseMusicianism,
  cleanWeather,
  defaultMusicianismWeights,
  describeWeather,
  directSound,
  fastest,
  firstWeather,
  forecast,
  hear,
  instructionFor,
  instruments,
  isWeather,
  moodSceneEntries,
  moodScenes,
  musicalStyleEntries,
  musicalStyles,
  musicianisms,
  musicianismsHome,
  musicianismWeightsFromRecords,
  readMusicianisms,
  samplePalette,
  sampleSparks,
  settle,
  slowest,
  stride,
  textures,
  weather,
  weatherEntries,
  weatherPromos,
  type MoodWorld,
  type Musicianism,
  type MusicianismRecord,
  type MusicianismState,
  type SampledPalette,
  type WeatherEntry,
}

/**
 * The weather a Song grows in. Every Iteration of a Song shares one Mood.
 * The words are written in it, and the tune is sung in its mode and tempo.
 */
export type Mood = {
  /** A few descriptions, blended. The oldest comes first. */
  descriptions: string[]
  /** What the mind heard in them. */
  character: Character
  /**
   * Descriptions that have left lately, the oldest first. They do not return
   * until they have been forgotten. Missing in Moods older than this memory.
   */
  remembered?: string[]
}

/** How many departed descriptions the weather remembers. */
const memory = 12

/** The Mood the song was born in: eternity, chamber music, A minor, 76 beats per minute. */
export const firstMood: Mood = {
  descriptions: [...firstWeather],
  character: firstCharacter,
}

export type NextMoodOptions = {
  /** The last words the song sang, so that the words can shape the weather. */
  words?: string
  /** A number in [0, 1), like Math.random, for drawing from the list. */
  random?: () => number
  /**
   * Whether the mind is asked at all. Without it, the weather is drawn from
   * the list and the tune keeps the character it had.
   */
  mind?: boolean
  /**
   * How many descriptions let go: one, the oldest, as the weather usually
   * drifts, or more, for a bigger turn. Never fewer than one.
   */
  letGo?: number
  /** Optional themed Show world (seasonal scenes, bands, instruments, textures). */
  world?: MoodWorld
  /** How the Mood is translated into a sound prompt for MusicGen (`band`, `imaginarium`, `concrete`, or `direct`). */
  musicianism?: Musicianism
  /** Additional past descriptions to avoid repeating (e.g. every earlier door of a finite Show). */
  avoid?: readonly string[]
}

/**
 * The Mood of the next Song: the oldest description lets go, and a new one
 * arrives. The mind chooses it, from the Mood and the last words sung; if it
 * cannot, the new description is drawn from the list. Then the mind listens
 * to the new Mood and decides its mode and tempo.
 */
export async function nextMood(
  previous: Mood,
  count: number,
  { words = '', random = Math.random, mind = true, letGo = 1, world, musicianism = 'band', avoid: extraAvoid = [] }: NextMoodOptions = {},
): Promise<Mood> {
  const staying = previous.descriptions.slice(
    Math.max(0, previous.descriptions.length - count + Math.max(1, letGo)),
  )
  const leaving = previous.descriptions.filter((d) => !staying.includes(d))
  const remembered = [...(previous.remembered ?? []), ...leaving].slice(-memory)
  const allRemembered = [...new Set([...remembered, ...extraAvoid])]
  const descriptions = [...staying]
  const fallbackWeather = world
    ? [...(world.scenes ?? []), ...(world.weatherStyles ?? world.styles ?? [])]
    : weather
  const weatherPool = fallbackWeather.length > 0 ? fallbackWeather : weather

  while (descriptions.length < count) {
    const offered = mind
      ? await forecast({ staying: descriptions, leaving, remembered: allRemembered, words, world })
      : undefined
    if (offered && !descriptions.includes(offered)) {
      descriptions.push(offered)
      continue
    }
    const avoid = new Set([...descriptions, ...leaving, ...allRemembered])
    const fresh = weatherPool.filter((d) => !avoid.has(d) && isWeather(d, [...avoid]))
    const pool =
      fresh.length > 0
        ? fresh
        : weatherPool.filter((d) => !descriptions.includes(d))
    if (pool.length === 0) break
    descriptions.push(pool[Math.floor(random() * pool.length)])
  }

  const character = mind
    ? await hear(descriptions, previous.character, world, { musicianism })
    : musicianism === 'direct'
      ? { ...previous.character, sound: directSound(descriptions) }
      : previous.character
  return { descriptions, character, remembered }
}

/** How a Mood reads, for anyone watching. */
export function describe({ descriptions, character }: Mood) {
  const sound = character.sound ? `, ${character.sound}` : ''
  return `${descriptions.join(' + ')} (${character.mode}, ${character.tempo} bpm${sound})`
}
