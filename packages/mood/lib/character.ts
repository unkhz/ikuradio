// A Mood is only words. The mind listens to the words and tells the tune
// what it hears: a mode, and a tempo.
//
// The tempo is not allowed to leap. Whatever the mind hears, the song moves
// at most a few beats per minute from where it was, the way a walker changes
// pace, not the way a radio changes station.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { modes, wrongness, type Breath, type Character, type ModeName, type Singer } from 'melody'
import { ask, Unshapely } from 'tools'
import { samplePalette, type MoodWorld } from './palette.js'
import { describeWeather } from './weather.js'

/** How a Song's Mood is translated into the sound prompt fed to MusicGen. */
export const musicianisms = ['band', 'imaginarium', 'concrete', 'direct', 'soloist', 'chamber'] as const
export type Musicianism = (typeof musicianisms)[number]

export type MusicianismState = 'draft' | 'active' | 'retired'

/** A Musicianism strategy as its arkku record (`musicianism.md`) says it is. */
export type MusicianismRecord = {
  strategy: Musicianism
  slug: string
  title: string
  text: string
  state: MusicianismState
  weight: number
  dir: string
}

/** Where the Musicianism strategy records live: a folder each beside this package's code. */
export const musicianismsHome = fileURLToPath(new URL('../musicianisms/', import.meta.url))

/** Fallback per-Song weights matching the active `musicianism.md` records (0..10 scale). */
export const defaultMusicianismWeights: Readonly<Record<Musicianism, number>> = {
  band: 9,
  imaginarium: 6,
  chamber: 4,
  direct: 3,
  soloist: 3,
  concrete: 2,
}

function parseMusicianismRecord(text: string, dir: string): Omit<MusicianismRecord, 'strategy' | 'dir'> {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error(`${dir}: a Musicianism record begins with frontmatter`)
  const fields = Object.fromEntries(
    match[1]!.split('\n').flatMap((line) => {
      const at = line.indexOf(':')
      return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()]] : []
    }),
  )
  const rawWeight = fields.weight
  let weight = 1
  if (rawWeight !== undefined) {
    const n = Number(rawWeight)
    if (rawWeight.trim() === '' || !Number.isInteger(n) || n < 0 || n > 10) {
      throw new Error(`${dir}: weight must be an integer from 0 to 10, got "${rawWeight}"`)
    }
    weight = n
  }
  const state = fields.state as MusicianismState
  if (state !== 'draft' && state !== 'active' && state !== 'retired') {
    throw new Error(`${dir}: unknown Musicianism state "${fields.state}"`)
  }
  const body = text.slice(match[0].length)
  const title = /^# (.+)$/m.exec(body)?.[1]?.trim() ?? fields.slug ?? ''
  const words = body.replace(/^# .+$/m, '').trim()
  return { slug: fields.slug ?? '', title, text: words, state, weight }
}

/** Every Musicianism strategy record in `home`, ordered by slug. */
export function readMusicianisms(home = musicianismsHome): MusicianismRecord[] {
  const found: MusicianismRecord[] = []
  if (!existsSync(home)) return found
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    const dir = join(home, entry.name)
    const file = join(dir, 'musicianism.md')
    if (!entry.isDirectory() || !existsSync(file)) continue
    const parsed = parseMusicianismRecord(readFileSync(file, 'utf8'), dir)
    if (parsed.slug !== entry.name) throw new Error(`${dir}: a Musicianism's slug must match its folder "${entry.name}"`)
    if (!(musicianisms as readonly string[]).includes(entry.name)) {
      if (parsed.state === 'active') throw new Error(`${dir}: unknown active Musicianism strategy "${entry.name}"`)
      continue
    }
    found.push({ ...parsed, strategy: entry.name as Musicianism, dir })
  }
  return found.sort((a, b) => a.slug.localeCompare(b.slug))
}

/** Active draw weights read from `musicianisms/<slug>/musicianism.md` (falling back to defaults if absent). */
export function musicianismWeightsFromRecords(home = musicianismsHome): Record<Musicianism, number> {
  const records = readMusicianisms(home)
  if (records.length === 0) return { ...defaultMusicianismWeights }
  const out: Record<Musicianism, number> = {
    band: 0,
    imaginarium: 0,
    concrete: 0,
    direct: 0,
    soloist: 0,
    chamber: 0,
  }
  for (const r of records) {
    if (r.state === 'active') out[r.strategy] = r.weight
  }
  return out
}

/**
 * Deterministically draws a Song's musicianism strategy by weight from the Song number,
 * reading active `musicianism.md` record weights by default (mirroring Arrangements).
 */
export function chooseMusicianism(
  song: string | number | bigint,
  weights?: Partial<Record<Musicianism, number>>,
  random = wrongness(`musicianism:${song}`),
): Musicianism {
  const resolved = weights ?? musicianismWeightsFromRecords()
  const weighted = musicianisms
    .map((strategy) => ({ strategy, weight: resolved[strategy] ?? 0 }))
    .filter(({ weight }) => Number.isFinite(weight) && weight > 0)
  if (weighted.length === 0) return 'band'
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let left = random() * total
  return weighted.find((item) => (left -= item.weight) < 0)?.strategy ?? weighted.at(-1)!.strategy
}

/** The slowest and the fastest tempo a Mood may have, in beats per minute. */
export const slowest = 56
export const fastest = 132
/** How far the tempo may move between two Songs, in beats per minute. */
export const stride = 16

const modeDescriptions: Record<ModeName, string> = {
  ionian: 'ionian: major, plain daylight, joyful and bright',
  dorian: 'dorian: minor with a raised sixth, hopeful sorrow, folk and jazz',
  phrygian: 'phrygian: minor with a lowered second, dark, ancient, Spanish',
  lydian: 'lydian: major with a raised fourth, floating, dreamlike',
  mixolydian: 'mixolydian: major with a lowered seventh, rock, funk, open roads',
  aeolian: 'aeolian: natural minor, thoughtful, nostalgic, sad and steady',
  harmonic: 'harmonic: harmonic minor, longing, the old world, the desert',
  melodic: 'melodic: jazz minor with raised sixth and seventh, sleek, nocturnal, sophisticated',
  'phrygian-dominant': 'phrygian-dominant: hijaz / flamenco scale with major third and flat second, desert heat, dramatic',
  'hungarian-minor': 'hungarian-minor: double harmonic minor with raised fourth, brooding, gothic, Eastern European',
  'lydian-dominant': 'lydian-dominant: major with raised fourth and flat seventh, bright fusion, playful, quirky',
  'major-pentatonic': 'major-pentatonic: five open major notes, folk, nursery, gospel warmth, simple and sunny',
  'minor-pentatonic': 'minor-pentatonic: five stark minor notes, rock, folk ballad, raw and direct',
  hirajoshi: 'hirajoshi: Japanese five-note minor scale with half-step drops, spare, nocturnal, koto-like',
  blues: 'blues: six-note blues scale with flat third, flat fifth and flat seventh, gritty, soulful, bending',
  'major-blues': 'major-blues: sunny major pentatonic with a blue flat third, country, swing, warm shuffle',
  'whole-tone': 'whole-tone: six symmetric whole steps, floating, impressionist, suspended without gravity',
  octatonic: 'octatonic: eight-note diminished scale, tense, cinematic, noir mystery',
  chromatic: 'chromatic: all twelve semitones open, restless, avant-garde, angular',
}

function schemaFor(allowedModes: readonly ModeName[], needSound: boolean) {
  return {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: [...allowedModes] },
      tempo: { type: 'integer', minimum: slowest, maximum: fastest },
      ...(needSound
        ? {
            // room enough that the mind is never cut off mid-word; the band is trimmed after
            sound: { type: 'string', minLength: 8, maxLength: 240 },
          }
        : {}),
      lead: { type: 'string', enum: ['female', 'male', 'child'] },
      breath: { type: 'string', enum: ['soft', 'plain', 'pressed'] },
    },
    required: needSound ? ['mode', 'tempo', 'sound', 'lead', 'breath'] : ['mode', 'tempo', 'lead', 'breath'],
  }
}

export function instructionFor(
  allowedModes: readonly ModeName[],
  bandGuidance?: string,
  musicianism: Musicianism = 'band',
) {
  const modeList = allowedModes.map((m) => `- ${modeDescriptions[m]}`).join('\n')
  const role = bandGuidance
    ? 'You are the musical director of a themed radio show.'
    : 'You are the ear of a song that never ends.'
  const soundClause =
    musicianism === 'direct'
      ? ''
      : musicianism === 'imaginarium'
        ? '\n\nTranslate the mood freely into a vivid, specific instrumental music description for a music generator, in English, in at most fourteen words. There are no limits on genre, era, synths, chips, acoustic instruments, foley, or production textures — honor every part of the mood faithfully and invent whatever sonic world it truly calls for. Do not mention singing, a voice, or words.'
        : musicianism === 'concrete'
          ? '\n\nTranslate the mood into musique concrète in English, in at most fourteen words: describe only physical materials, natural and mechanical soundscapes, foley, resonant objects, room acoustics, and tape textures (for example: crackling dry cedar, bowed sheet metal, wind through stone pipes, rain on glass, distant rumble, tape hiss). Do not name conventional musical instruments (no piano, guitar, strings, drums, synths, brass, or woodwinds) and do not mention singing, a voice, or words.'
          : musicianism === 'soloist'
            ? '\n\nDescribe a stark, intimate solo instrumental accompaniment in English, in at most twelve words: pick ONE single instrument only (for example: solo Finnish concert kantele, solo cathedral pipe organ, solo cello, solo prepared piano, solo musical saw, solo theremin, solo classical guitar, solo french horn, or solo marimba) with its playing touch and room acoustics. Name only that one instrument — no ensemble, no backing band, no drums, and do not mention singing, a voice, or words.'
            : musicianism === 'chamber'
              ? '\n\nDescribe an acoustic chamber ensemble of strictly two to four instruments in English, in at most fourteen words: name 2–4 acoustic instruments playing together in natural room acoustics (strings, woodwinds, brass, harp, kantele, piano, glockenspiel, or plucked acoustic instruments). Do not include synthesizers, drum machines, electronic effects, or heavy rock drums, and do not mention singing, a voice, or words.'
              : '\n\nDescribe the sound of the band that plays under the voice in that mood, in English, in at most twelve words, the way a musician would say it to the band: name specific instruments, style, and texture. Reach widely across acoustic, orchestral, world, jazz, folk, and electronic instruments — do not default to plain piano or violin unless the mood truly asks for them. Do not mention singing, a voice or words.'
  const base = `${role} You are given the mood of the song: a few words, blended. Decide how the song's melody should sound in that mood.

Choose a mode:
${modeList}

Choose a tempo in beats per minute, between ${slowest} and ${fastest}.${soundClause}

Choose who leads the singing in that mood: a female, a male or a child voice. And choose how the choir sings: soft (breathy, close, intimate), plain, or pressed (strong, clear, carrying far).`
  return bandGuidance && musicianism !== 'concrete' ? `${base}\n\n${bandGuidance}` : base
}

/** Direct musicianism: hands the raw Mood descriptions straight to MusicGen as an instrumental prompt. */
export function directSound(descriptions: readonly string[]): string {
  const clean = descriptions.map((d) => d.trim()).filter(Boolean)
  return clean.length ? `${clean.join(', ')}, instrumental` : 'instrumental'
}

/** Keeps a tempo within reach of the previous one, and within what a throat can sing. */
export function settle(tempo: number, previous: number): number {
  const reachable = Math.min(
    previous + stride,
    Math.max(previous - stride, tempo),
  )
  return Math.round(Math.min(fastest, Math.max(slowest, reachable)))
}

/** The words of a phrase that carry meaning, small ones left out. */
const meaningful = (text: string) =>
  (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w.length > 3)

/**
 * Whether a band is only the Mood's own words handed back. Asked how
 * "chamber music + gregorian chant" sounds, a mind will sometimes just say
 * "chamber music + gregorian chant".
 */
export function echoesMood(sound: string, descriptions: readonly string[], threshold = 0.6) {
  const ours = meaningful(sound)
  if (ours.length === 0) return true
  const theirs = new Set(descriptions.flatMap(meaningful))
  return ours.filter((w) => theirs.has(w)).length / ours.length >= threshold
}

/** The voice the mind heard, if it named one the song has. */
function voiceOf(
  lead: string | undefined,
  breath: string | undefined,
): Character['voice'] {
  const leads: Singer[] = ['female', 'male', 'child']
  const breaths: Breath[] = ['soft', 'plain', 'pressed']
  if (!leads.includes(lead as Singer) || !breaths.includes(breath as Breath)) return undefined
  return { lead: lead as Singer, breath: breath as Breath }
}

/** How many words of a band the Music is told. */
const bandWords = 14

/**
 * A band as the Music is told it: plain words only, no more than a musician
 * would say, ending on a whole word, not on "with" or "and" or a letter cut off.
 */
export function band(sound: string): string {
  const words = sound
    .replace(/[^\x20-\x7e]+/g, ' ')
    .replace(/["]+/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, bandWords)
  while (words.length && /^(with|and|or|of|in|an|the|by|to|interspersed|over|under|[a-z])$/i.test(words.at(-1)!.replace(/[,.;:]+$/, ''))) {
    words.pop()
  }
  return words.join(' ').replace(/[,.;:\s]+$/, '')
}

/** How many times the mind is asked to hear a Mood before the song keeps what it had. */
const tries = 3

/**
 * Asks the mind what a Mood sounds like. If the mind does not answer, or
 * answers with something that is not a mode, the song keeps the character it
 * had: the words change, the tune waits. A band that only repeats the Mood's
 * words is asked for again; if the mind cannot hear one, the Music hears the
 * Mood's own words instead.
 */
export async function hear(
  descriptions: readonly string[],
  previous: Character,
  world?: MoodWorld,
  { musicianism = 'band' }: { musicianism?: Musicianism } = {},
): Promise<Character> {
  let heard: Character | undefined
  const allowedModes: readonly ModeName[] =
    world?.modes?.length ? world.modes.filter((m): m is ModeName => m in modes) : (Object.keys(modes) as ModeName[])
  const activeModes = allowedModes.length ? allowedModes : (Object.keys(modes) as ModeName[])
  const needSound = musicianism !== 'direct'
  const activeInstruction = instructionFor(activeModes, world?.bandGuidance, musicianism)
  const activeSchema = schemaFor(activeModes, needSound)
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const moodNotes = descriptions
        .map((d) => describeWeather(d))
        .filter((note): note is string => Boolean(note))
      const notesBlock = moodNotes.length ? [`Mood notes:\n${moodNotes.map((n) => `- ${n}`).join('\n')}`] : []
      const input =
        musicianism === 'band' || musicianism === 'soloist' || musicianism === 'chamber'
          ? (() => {
              const palette = samplePalette(Math.random, { world })
              const acousticOnly =
                musicianism === 'chamber'
                  ? palette.instruments.filter((inst) => !/\b(synth|303|808|moog|juno|buchla|fm |drum machine|tape|vinyl|shortwave|fuzz|electric)\b/i.test(inst))
                  : palette.instruments
              return [
                `Mood: ${descriptions.join(' + ')}`,
                ...notesBlock,
                `Instruments at hand (use ${musicianism === 'soloist' ? 'one that fits, or pick another solo instrument' : musicianism === 'chamber' ? '2–4 acoustic ones that fit, or pick other acoustic chamber instruments' : 'any that fit, or pick others'}): ${(acousticOnly.length ? acousticOnly : palette.instruments).join(', ')}`,
                `Styles & textures at hand: ${[...palette.styles, ...palette.textures].join(', ')}`,
              ].join('\n')
            })()
          : [`Mood: ${descriptions.join(' + ')}`, ...notesBlock].join('\n')
      const answer = await ask<{
        mode?: string
        tempo?: number
        sound?: string
        lead?: string
        breath?: string
      }>({
        instruction: activeInstruction,
        input,
        schema: activeSchema,
        temperature: 0.75 + attempt * 0.18,
      })
      if (!answer?.mode || !activeModes.includes(answer.mode as ModeName)) continue
      const tempo = Number.isFinite(answer.tempo)
        ? settle(answer.tempo as number, previous.tempo)
        : previous.tempo
      const voice = voiceOf(answer.lead, answer.breath)
      heard = { mode: answer.mode as ModeName, tempo, ...(voice ? { voice } : {}) }
      if (musicianism === 'direct') {
        return { ...heard, sound: directSound(descriptions) }
      }
      const sound = typeof answer.sound === 'string' ? band(answer.sound) : ''
      const echoLimit =
        musicianism === 'imaginarium'
          ? 0.85
          : musicianism === 'concrete'
            ? 0.75
            : musicianism === 'soloist' || musicianism === 'chamber'
              ? 0.72
              : 0.6
      if (sound && !echoesMood(sound, descriptions, echoLimit)) return { ...heard, sound }
    } catch (error) {
      // an answer out of shape is asked for again; a mind out of reach is not
      if (error instanceof Unshapely) continue
      console.warn(`the mind did not hear the mood: ${error}`)
      return heard ?? previous
    }
  }
  return heard ?? previous
}
