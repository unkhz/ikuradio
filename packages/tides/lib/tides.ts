// Tides (plan "Tides"): a sibling of the Perspectives. A Perspective turns a
// way of hearing on for one Song. A Tide moves one numeric setting of one
// Facet, in one part, slowly over many Songs, rising and falling by its
// envelope (./envelope.ts). Each lives in a folder of its own here: its
// arkku record (tide.md, its state) and its actions.ts, which says what it
// moves and how. The Settings a Song's hooks follow are the defaults, then
// every Tide's value at that moment, then the Song's Perspectives' Turns.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Settings } from 'perspectives'
import { readAt, wanderAt, type Envelope, type Phase } from './envelope.js'

/** The numeric settings a Tide may move, either Song-wide (`part` omitted) or on one part. */
export type Moves =
  | {
      facet: 'melody'
      part?: 'verse' | 'chorus' | 'bridge'
      setting: 'ceiling' | 'span' | 'travel' | 'bounce' | 'leap' | 'blue' | 'swing' | 'push' | 'repeat' | 'bend'
    }
  | {
      facet: 'progression'
      part?: 'verse' | 'chorus' | 'bridge'
      setting: 'clarity' | 'grounding' | 'color' | 'chordPace' | 'departure' | 'voicing'
    }
  | { facet: 'harmony'; part?: undefined; setting: 'lift' | 'tension' }
  | { facet: 'lyrics'; part: 'verse' | 'chorus'; setting: 'wordiness' }

/** What an actions.ts exports: what the Tide moves, and its envelope. */
export type Tide = Envelope & { moves: Moves }

/** What each setting a Tide may move can be: a ceiling never above the compass top, normalized axes within 0 and 1. */
export const validRange: Record<Moves['setting'], readonly [number, number]> = {
  ceiling: [0, 14],
  span: [0, 10],
  travel: [0, 10],
  bounce: [0, 1],
  leap: [0, 1],
  blue: [0, 1],
  swing: [0, 1],
  push: [0, 1],
  repeat: [0, 1],
  bend: [0, 1],
  clarity: [0, 1],
  grounding: [0, 1],
  color: [0, 1],
  chordPace: [0, 1],
  departure: [0, 1],
  voicing: [0, 1],
  lift: [0, 1],
  tension: [0, 1],
  wordiness: [0, 1],
}

/** Writes a Tide's actions, typed. */
export const tide = (definition: Tide): Tide => definition

/** A Tide as its record and actions say it is. */
export type TideRecord = Tide & { slug: string; title: string; state: 'draft' | 'active' | 'retired'; dir: string }

/** Where a Tide stood for a Song's iteration, as the Session keeps it. */
export type TideReading = {
  slug: string
  facet: Moves['facet']
  part?: 'verse' | 'chorus' | 'bridge'
  setting: Moves['setting']
  value: number
  phase: Phase
  through: number
  cycle: number
  age: number
}

/** Where the Tides live: a folder each, beside this package's own code. */
export const tidesHome = fileURLToPath(new URL('../', import.meta.url))

/** A record's state, slug and title, from its frontmatter and heading. */
function parseRecord(text: string, dir: string) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error(`${dir}: a Tide record begins with frontmatter`)
  const fields = Object.fromEntries(
    match[1]!.split('\n').flatMap((line) => {
      const at = line.indexOf(':')
      return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()]] : []
    }),
  )
  const title = /^# (.+)$/m.exec(text.slice(match[0].length))?.[1]?.trim() ?? fields.slug
  return { slug: fields.slug as string, title: title as string, state: fields.state as TideRecord['state'] }
}

/** Whether an envelope is one: a range of ages, shares that add up to no more than a cycle. */
export function checkEnvelope(slug: string, { age, attack, hold, decay, min, max }: Envelope) {
  if (!(age[0] >= 1 && age[1] >= age[0])) throw new Error(`${slug}: an age is a range of Songs, the shortest first`)
  if ([attack, hold, decay].some((share) => share < 0) || attack + hold + decay > 1 + 1e-9) {
    throw new Error(`${slug}: attack, hold and decay are shares of a cycle, adding up to at most 1`)
  }
  if (![min, max].every(Number.isFinite)) throw new Error(`${slug}: min and max are numbers`)
}

/** Whether a Tide's wandering is one: a share of its swing, and a grain of some length. */
export function checkNoise(slug: string, { noise = 0, grain = 1 }: Envelope) {
  if (!(noise >= 0 && noise <= 1)) throw new Error(`${slug}: noise is a share of the swing, from 0 to 1`)
  if (!(grain > 0)) throw new Error(`${slug}: grain is a length in Songs, more than 0`)
}

/** A Tide's value at a position: its envelope, wandering by its noise, within what its setting can be. */
export function valueAt(t: Tide & { slug: string }, position: number) {
  const reading = readAt(t.slug, t, position)
  const wander = (t.noise ?? 0) > 0 ? (t.noise ?? 0) * Math.abs(t.max - t.min) * wanderAt(t.slug, t.grain ?? 1, position) : 0
  const [lo, hi] = validRange[t.moves.setting]
  return { ...reading, envelope: reading.value, value: Math.min(hi, Math.max(lo, reading.value + wander)) }
}

/** Every Tide there is, in the order of their names; never two on one setting of one part. */
export async function readTides(home = tidesHome): Promise<TideRecord[]> {
  const found: TideRecord[] = []
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    const dir = join(home, entry.name)
    if (!entry.isDirectory() || !existsSync(join(dir, 'tide.md'))) continue
    const record = parseRecord(readFileSync(join(dir, 'tide.md'), 'utf8'), dir)
    const definition = (await import(join(dir, 'actions.ts'))).default as Tide
    checkEnvelope(record.slug, definition)
    checkNoise(record.slug, definition)
    found.push({ ...definition, ...record, dir })
  }
  found.sort((a, b) => a.slug.localeCompare(b.slug))
  const active = found.filter((t) => t.state === 'active')
  for (const [i, t] of active.entries()) {
    const twin = active.slice(0, i).find(
      (u) =>
        u.moves.facet === t.moves.facet &&
        u.moves.setting === t.moves.setting &&
        (!u.moves.part || !t.moves.part || u.moves.part === t.moves.part),
    )
    if (twin) throw new Error(`${t.slug} and ${twin.slug} both move ${t.moves.facet}.${t.moves.setting}${t.moves.part ? ` in the ${t.moves.part}` : ''}: one Tide a setting a part`)
  }
  return found
}

/**
 * Where a Song's iteration stands, in Songs: its Song's number, and how far
 * through the Song it is, so a Tide moves a little within a Song too and
 * never jumps at a Song's edge.
 */
export const positionOf = (song: string | bigint, iteration: number, iterations: number) =>
  Number(song) + Math.max(0, iteration) / Math.max(1, iterations)

/**
 * Per-Tide envelope override for a themed Show (e.g. keeping an "easy" holiday
 * broadcast in a comfortable vocal ceiling and calm wordiness without altering
 * main ikuradio's global Tide envelopes).
 */
export type TideOverride = {
  min?: number
  max?: number
  noise?: number
  /** Set `false` to hold this Tide off for the Show. */
  enabled?: boolean
}

/** Map of Tide slug → override, attachable to any themed ShowWorld. */
export type TideOverrides = Readonly<Record<string, TideOverride>>

/**
 * Reusable "easy listening" Tide bounds for calm, singable themed broadcasts:
 * melodies stay comfortably below the very top of the vocal compass and lines
 * stay unhurried and lyrical instead of peaking into dense rapid syllabification.
 */
export const easyTides: TideOverrides = {
  'chorus-ceiling': { min: 4, max: 2, noise: 0.1 },
  'verse-ceiling': { min: 6, max: 3, noise: 0.1 },
  'chorus-wordiness': { min: 0.14, max: 0.55, noise: 0.1 },
  'verse-wordiness': { min: 0.12, max: 0.5, noise: 0.1 },
}

/** The Settings with every active Tide's value at `position`, and where each Tide stood. */
export function applyTides(
  settings: Settings,
  tides: readonly TideRecord[],
  position: number,
  overrides?: TideOverrides,
): { settings: Settings; readings: TideReading[] } {
  const next = structuredClone(settings)
  const readings: TideReading[] = []
  for (const t of tides) {
    if (t.state !== 'active') continue
    const ov = overrides?.[t.slug]
    if (ov?.enabled === false) continue
    const effective = ov
      ? {
          ...t,
          min: ov.min ?? t.min,
          max: ov.max ?? t.max,
          noise: ov.noise ?? t.noise,
        }
      : t
    const { envelope: _, ...reading } = valueAt(effective, position)
    const { facet, part, setting } = t.moves
    const value = Math.round(reading.value * 1000) / 1000
    if (part) {
      ;((next[facet] as unknown as Record<string, Record<string, number>>)[part] ??= {})[setting] = value
    } else if (facet === 'melody' || facet === 'progression') {
      // Song-wide style Tide: moves verse, chorus, and bridge together as one coherent band!
      const target = next[facet] as unknown as Record<string, Record<string, number>>
      for (const p of ['verse', 'chorus', 'bridge'] as const) {
        ;(target[p] ??= {})[setting] = value
      }
    } else {
      ;(next[facet] as Record<string, unknown>)[setting] = value
    }
    readings.push({
      slug: t.slug,
      facet,
      ...(part ? { part } : {}),
      setting,
      ...reading,
      value,
      through: Math.round(reading.through * 1000) / 1000,
    })
  }
  return { settings: next, readings }
}
