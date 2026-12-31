// Choosing a Song's Perspectives. When a Song begins, a few are drawn from
// the active ones, by weight, never two on the same Facet, from the
// wrongness of the Song's number: the same Song always gets the same ones.
// Then each Turns its Facet, and what comes out (the Settings) is what the
// Studio's hooks follow for the whole Song.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { wrongness } from 'melody'
import { defaults, facets, parts, type Actions, type Facet, type Part, type Settings } from './facets.js'

/** Where the Perspectives live: a folder each, beside this package's own code. */
export const perspectivesHome = fileURLToPath(new URL('../', import.meta.url))

/** A Perspective as its record says it is. */
export type PerspectiveRecord = {
  slug: string
  title: string
  facet: Facet
  weight: number
  state: 'draft' | 'active' | 'retired'
  /** For a Facet kept per part: the one part it turns. Two on one Facet may be heard together only on different parts. */
  part?: Part
  /** Its folder, where actions.ts and prompts.json are. */
  dir: string
}

/** A Perspective a Song was heard from: what it turned, and the variant chosen, if any. */
export type Chosen = { slug: string; title: string; facet: Facet; variant?: string }

/** Reads a record's stored fields from its frontmatter, and its title from its heading. */
export function parseRecord(text: string, dir: string): PerspectiveRecord {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error(`${dir}: a Perspective record begins with frontmatter`)
  const fields = Object.fromEntries(
    match[1].split('\n').flatMap((line) => {
      const at = line.indexOf(':')
      return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^"(.*)"$/, '$1')]] : []
    }),
  )
  const title = /^# (.+)$/m.exec(text.slice(match[0].length))?.[1].trim() ?? fields.slug
  const facet = fields.facet as Facet
  if (!facets.includes(facet)) throw new Error(`${dir}: no such Facet: ${fields.facet}`)
  const weight = Number(fields.weight)
  if (!Number.isInteger(weight) || weight < 1 || weight > 10) throw new Error(`${dir}: weight is 1 to 10`)
  const part = fields.part as Part | undefined
  if (part !== undefined && !parts.includes(part)) throw new Error(`${dir}: no such part: ${fields.part}`)
  return { slug: fields.slug, title, facet, weight, state: fields.state as PerspectiveRecord['state'], ...(part ? { part } : {}), dir }
}

/** Whether two Perspectives would turn the same thing: one Facet, and not two different parts of it. */
export const clash = (a: PerspectiveRecord, b: PerspectiveRecord) => a.facet === b.facet && (!a.part || !b.part || a.part === b.part)

/** Every Perspective there is, in the order of their names. */
export function readPerspectives(home = perspectivesHome): PerspectiveRecord[] {
  return readdirSync(home, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(home, entry.name, 'perspective.md')))
    .map((entry) => parseRecord(readFileSync(join(home, entry.name, 'perspective.md'), 'utf8'), join(home, entry.name)))
    .sort((a, b) => a.slug.localeCompare(b.slug))
}

/**
 * Draws `count` active Perspectives for a Song, by weight and without
 * putting two on one Facet. Fewer are drawn if fewer Facets are left.
 */
/**
 * How often a Song is heard from no Perspective, from one, or from two: it
 * is mostly heard plainly, as itself. A way of hearing that comes every
 * time is no longer a different way, only the usual one.
 */
export const perspectiveOdds = [0.6, 0.35, 0.05] as const

/**
 * How many Perspectives a Song is heard from, by `perspectiveOdds`, from a
 * wrongness of its own, so that which ones are drawn is not disturbed by it.
 */
export function howMany(song: string): number {
  let left = wrongness(`perspectives:count:${song}`)()
  for (const [count, odds] of perspectiveOdds.entries()) if ((left -= odds) < 0) return count
  return perspectiveOdds.length - 1
}

export function draw(records: readonly PerspectiveRecord[], song: string, count: number): PerspectiveRecord[] {
  const random = wrongness(`perspectives:${song}`)
  const drawn: PerspectiveRecord[] = []
  for (let k = 0; k < count; k++) {
    const open = records.filter(
      (r) => r.state === 'active' && !drawn.some((d) => clash(d, r)),
    )
    if (open.length === 0) break
    let left = random() * open.reduce((sum, r) => sum + r.weight, 0)
    const chosen = open.find((r) => (left -= r.weight) < 0) ?? open.at(-1)!
    drawn.push(chosen)
  }
  return drawn
}

async function actionsOf(record: PerspectiveRecord): Promise<Actions> {
  const actions = (await import(join(record.dir, 'actions.ts'))).default as Actions
  if (actions?.facet !== record.facet) {
    throw new Error(`${record.slug}: its actions turn ${actions?.facet}, its record says ${record.facet}`)
  }
  return actions
}

function promptsOf(record: PerspectiveRecord): string[] {
  const file = join(record.dir, 'prompts.json')
  if (!existsSync(file)) return []
  const prompts = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(prompts) || !prompts.every((p) => typeof p === 'string')) {
    throw new Error(`${record.slug}: prompts.json is a list of words for a model`)
  }
  return prompts
}

/** Lets each drawn Perspective turn its Facet, from the defaults, or from `base` (where the Tides have moved them). */
export async function resolve(
  drawn: readonly PerspectiveRecord[],
  song: string,
  choirSize: number,
  base?: Settings,
): Promise<{ perspectives: Chosen[]; settings: Settings }> {
  const settings = base ? structuredClone(base) : defaults(choirSize)
  const perspectives: Chosen[] = []
  for (const record of drawn) {
    const { facet, turn } = await actionsOf(record)
    const turned = turn(settings[facet] as never, {
      random: wrongness(`perspective:${record.slug}:${song}`),
      prompts: promptsOf(record),
    })
    ;(settings as Record<Facet, unknown>)[facet] = turned.setting
    perspectives.push({
      slug: record.slug,
      title: record.title,
      facet,
      ...(turned.variant ? { variant: turned.variant } : {}),
    })
  }
  return { perspectives, settings }
}

/**
 * A Song's Perspectives and the Settings they make, from its number. `only`
 * names the Perspectives to hear it from instead of drawing them, drafts
 * too: how a rehearsal hears a Perspective before it is made active.
 */
export async function perspectivesFor(
  song: string,
  {
    count = howMany(song),
    minCount = 0,
    choirSize,
    only,
    always,
    exclude,
    home = perspectivesHome,
    base,
  }: {
    count?: number
    /** Floor on how many additional non-clashing Perspectives to draw (e.g. from an Arrangement's `minPerspectives`). */
    minCount?: number
    choirSize: number
    only?: readonly string[]
    /** Perspectives always active on this Song before drawing additional non-clashing ones. */
    always?: readonly string[]
    /** Perspectives excluded from random drawing (e.g. dissonant/atonal for an easy themed Show). */
    exclude?: readonly string[]
    home?: string
    base?: Settings
  },
) {
  const records = readPerspectives(home)
  const findNamed = (slugs: readonly string[]) => {
    const named = slugs.map((slug) => {
      const record = records.find((r) => r.slug === slug)
      if (!record) throw new Error(`there is no Perspective ${slug}`)
      return record
    })
    if (named.some((r, i) => named.slice(0, i).some((d) => clash(d, r)))) {
      throw new Error('a Song is heard from only one Perspective on each Facet, or each part of one')
    }
    return named
  }
  if (only) return resolve(findNamed(only), song, choirSize, base)
  const required = always?.length ? findNamed(always) : []
  const excluded = new Set(exclude ?? [])
  const pool = records.filter(
    (r) => !excluded.has(r.slug) && !required.some((req) => req.slug === r.slug || clash(req, r)),
  )
  const target = Math.max(count, Math.max(0, minCount - required.length))
  return resolve([...required, ...draw(pool, song, target)], song, choirSize, base)
}

/** How a Song's Perspectives read, for anyone watching, after the word "heard". */
export function describePerspectives(perspectives: readonly Chosen[]): string {
  return perspectives.length === 0
    ? 'plainly'
    : perspectives.map(({ title, variant }) => (variant ? `${title}: ${variant}` : title)).join(', ')
}
