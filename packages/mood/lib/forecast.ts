// The song chooses its own weather.
//
// When a new Song begins, one description of the Mood lets go and another
// must arrive. The mind is shown what is leaving, what stays, the weather
// the song has had lately, and the last words it sang, and is asked for one
// new thing to be about, or to sound like. The weather shapes the words, and
// now the words shape the weather.
//
// The mind is small and sometimes says something that cannot be weather: a
// sentence, a list, a word the song has only just let go of. Then the song
// draws from the weather it was given, as before. It never goes without.

import { ask } from 'tools'
import { sampleSparks, type MoodWorld } from './palette.js'
import { resembles } from './resembles.js'

export { resembles }

const schema = {
  type: 'object',
  properties: {
    description: { type: 'string', maxLength: 60 },
  },
  required: ['description'],
}

const instructionFor = (themed: boolean, lang: 'en' | 'fi' = 'en') =>
  lang === 'fi'
    ? `Olet suomenkielisen teemaradion tunnelmanluoja. Laulun tunnelma on kahden lyhyen suomenkielisen kuvauksen yhdistelmä: musiikkityyli, paikka, valo, esine, luonnonilmiö tai talvinen hetki.

Yksi kuvaus väistyy. Tarjoa tasan yksi uusi suomenkielinen kuvaus sen tilalle. Ole konkreettinen ja kuvallinen — vältä kuluneita kliseitä.

Vastaa kahdesta kuuteen sanaan PELKKÄÄ SUOMEA, pienillä kirjaimilla, ilman lopetusvälimerkkiä. Älä käytä englanninkielisiä sanoja äläkä toista pysyviä, väistyviä tai viimeaikaisia kuvauksia.`
    : `${themed ? 'You are the atmosphere curator of a themed radio show.' : 'You are the weather of a song that never ends.'} Its mood is a blend of a few short descriptions: a sound or style of music, a place, a thing, a feeling, a moment in time.

One description is leaving the mood. Offer exactly one new description to take its place. It can be a musical style, a vivid physical place, an object, a natural phenomenon, or a sharp feeling. Be concrete and varied — avoid generic poetic fillers.

Answer with two to six words, lowercase, with no punctuation at the end. Do not repeat any description you are shown as staying, leaving, or recent.`

const englishWeatherWords = /\b(?:the|and|in|on|of|with|under|over|frosty|snowy|winter|christmas|candle|gleaming|whisper|glimmer|mist|forest|moon|starlight|fireplace|bells|warm|cold|ice|icicles|snowflake|mistletoe|nordic|brass|chorale)\b/i

export type ForecastOptions = {
  /** The descriptions that stay in the Mood. */
  staying: readonly string[]
  /** The description that is leaving. */
  leaving: readonly string[]
  /** Descriptions the song has had recently, which should not return yet. */
  remembered: readonly string[]
  /** The last words the song sang. */
  words: string
  /** Optional themed Show world overriding sparks and weather prompt guidance. */
  world?: MoodWorld
}

/** Whether something the mind said can be weather: a few plain words, nothing the song has just had. */
export function isWeather(
  description: string,
  avoid: readonly string[],
): boolean {
  const plain = description.trim().toLowerCase()
  const words = plain.split(/\s+/)
  return (
    words.length >= 1 &&
    words.length <= 7 &&
    plain.length <= 60 &&
    /^[\p{L}\p{N}' -]+$/u.test(plain) &&
    !avoid.some((a) => a.trim().toLowerCase() === plain || resembles(a, plain))
  )
}

/** Asks the mind for the next weather. Returns nothing if it could not offer any. */
export async function forecast({
  staying,
  leaving,
  remembered,
  words,
  world,
}: ForecastOptions): Promise<string | undefined> {
  const avoid = [...staying, ...leaving, ...remembered]
  const sparks = sampleSparks(avoid, Math.random, { world })
  const lang = world?.weatherLang ?? 'en'
  const base = instructionFor(Boolean(world), lang)
  const activeInstruction = world?.weatherGuidance ? `${base}\n\n${world.weatherGuidance}` : base
  const input =
    lang === 'fi'
      ? [
          `Pysyvä tunnelma: ${staying.join(' + ') || '(ei mitään)'}`,
          `Väistyvä: ${leaving.join(' + ')}`,
          `Viimeaikaiset tunnelmat, joita ei toisteta: ${remembered.join(', ') || '(ei mitään)'}`,
          `Mahdollisia suomenkielisiä kipinöitä (valitse, muunna tai keksi täysin uusi suomeksi): ${sparks.join(', ')}`,
          `Edellisen laulun viimeiset säkeet:\n${words}`,
        ].join('\n')
      : [
          `The mood that stays: ${staying.join(' + ') || '(nothing)'}`,
          `Leaving: ${leaving.join(' + ')}`,
          `Recent weather, not to return yet: ${remembered.join(', ') || '(none)'}`,
          `Possible directions to spark a turn (pick one, adapt one, or invent something wholly fresh): ${sparks.join(', ')}`,
          `The last words the song sang:\n${words}`,
        ].join('\n')
  try {
    const answer = await ask<{ description?: string }>({
      instruction: activeInstruction,
      input,
      schema,
      temperature: 1.0,
    })
    const description = answer?.description?.trim().toLowerCase()
    if (!description) return undefined
    if (lang === 'fi' && englishWeatherWords.test(description)) return undefined
    return isWeather(description, avoid) ? description : undefined
  } catch (error) {
    console.warn(`the mind offered no weather: ${error}`)
    return undefined
  }
}
