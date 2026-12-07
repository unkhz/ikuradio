import { describe, expect, it } from 'bun:test'
import { defaults, facets } from './facets.js'
import {
  clash,
  describePerspectives,
  draw,
  howMany,
  perspectiveOdds,
  perspectivesFor,
  readPerspectives,
  resolve,
  type PerspectiveRecord,
} from './choose.js'

const all = readPerspectives()
/** Every Perspective as if it were active: what the Studio could draw once they have all been heard. */
const heard = all.map((r) => ({ ...r, state: 'active' as const }))

describe('the Perspectives', () => {
  it('are all records of a known Facet, with a weight', () => {
    expect(all.length).toBeGreaterThanOrEqual(13)
    for (const record of all) {
      expect(facets).toContain(record.facet)
      expect(record.weight).toBeGreaterThanOrEqual(1)
      expect(record.weight).toBeLessThanOrEqual(10)
      expect(record.title.length).toBeGreaterThan(0)
    }
  })

  it('each turn the Facet their record names, into a Setting of that Facet', async () => {
    for (const record of heard) {
      const { perspectives, settings } = await resolve([record], '7', 3)
      expect(perspectives).toEqual([
        expect.objectContaining({ slug: record.slug, facet: record.facet }),
      ])
      // only its own Facet moved
      const plain = defaults(3)
      for (const facet of facets) {
        if (facet !== record.facet) expect(settings[facet]).toEqual(plain[facet])
      }
      expect(settings[record.facet]).not.toEqual(plain[record.facet])
    }
  })

  it('turn moderately', async () => {
    for (const song of ['1', '2', '3', '40', '41']) {
      for (const record of heard) {
        const { settings } = await resolve([record], song, 3)
        expect(settings.development.ornaments).toBeLessThanOrEqual(3)
        expect(settings.development.steps).toBeLessThanOrEqual(2)
        expect(settings.choir.size).toBeGreaterThanOrEqual(1)
        expect(settings.choir.size).toBeLessThanOrEqual(4)
        expect(settings.humanness.scale).toBeGreaterThan(0)
        expect(settings.humanness.scale).toBeLessThanOrEqual(2)
        expect(settings['bridge-singers'].humming).toBeGreaterThanOrEqual(0)
        expect(settings['bridge-singers'].humming).toBeLessThanOrEqual(1)
      }
    }
  })

  it('choose a bridge bed variant from their prompts, the same for the same Song', async () => {
    const percussion = heard.find((r) => r.slug === 'bridge-beds-dramatic-percussion')!
    const one = await resolve([percussion], '12', 3)
    expect(one).toEqual(await resolve([percussion], '12', 3))
    expect(one.perspectives[0].variant).toBeTruthy()
    expect(one.settings['bridge-beds']).toEqual({
      instead: `${one.perspectives[0].variant}, percussion only, no melody`,
      // the Music still follows the guide hum: it is what keeps the drums in the Song's rhythm
      melody: true,
    })
    const variants = new Set(
      await Promise.all(['1', '2', '3', '4', '5', '6', '7', '8'].map(async (s) => (await resolve([percussion], s, 3)).perspectives[0].variant)),
    )
    expect(variants.size).toBeGreaterThan(1)
  })

  it('take the key away from a bridge in its guide, in a row of all twelve drawn for the Song', async () => {
    const atonal = heard.find((r) => r.slug === 'bridge-beds-atonal')!
    const one = await resolve([atonal], '12', 3)
    expect(one).toEqual(await resolve([atonal], '12', 3))
    const { row, melody, instead } = one.settings['bridge-beds']
    expect(melody).toBe(true)
    expect(instead).toBeUndefined()
    expect([...row!].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(one.perspectives[0].variant).toMatch(/^a row of twelve: [A-G]/)
    expect((await resolve([atonal], '13', 3)).settings['bridge-beds'].row).not.toEqual(row)
  })
})

describe('howMany', () => {
  it('hears most Songs plainly, some from one Perspective, few from two', () => {
    const counts = [0, 0, 0]
    for (let song = 1; song <= 4000; song++) counts[howMany(`${song}`)]!++
    expect(counts[0]! / 4000).toBeCloseTo(perspectiveOdds[0], 1)
    expect(counts[1]! / 4000).toBeCloseTo(perspectiveOdds[1], 1)
    expect(counts[2]! / 4000).toBeGreaterThan(0.02)
    expect(counts[2]! / 4000).toBeLessThan(0.08)
  })

  it('is the same for the same Song, and the Perspectives heard from it are as many', async () => {
    expect(howMany('160')).toBe(howMany('160'))
    const plain = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].find((song) => howMany(song) === 0)!
    expect((await perspectivesFor(plain, { choirSize: 3 })).perspectives).toEqual([])
    const one = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].find((song) => howMany(song) === 1)!
    expect((await perspectivesFor(one, { choirSize: 3 })).perspectives).toHaveLength(1)
  })

  it('does not count the Perspectives a rehearsal names', async () => {
    const plain = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].find((song) => howMany(song) === 0)!
    const named = await perspectivesFor(plain, { choirSize: 3, only: ['bridge-beds-atonal'] })
    expect(named.perspectives.map(({ slug }) => slug)).toEqual(['bridge-beds-atonal'])
  })
})

describe('draw', () => {
  it('draws only active Perspectives', () => {
    const drafts = all.map((r) => ({ ...r, state: 'draft' as const }))
    expect(draw(drafts, '1', 2)).toEqual([])
  })

  it('never puts two Perspectives on one Facet, or one part of it, and draws as many as asked', () => {
    const turned = (r: PerspectiveRecord) => (r.part ? `${r.facet}:${r.part}` : r.facet)
    for (let song = 1; song <= 200; song++) {
      const drawn = draw(heard, `${song}`, 3)
      expect(drawn).toHaveLength(3)
      expect(new Set(drawn.map(turned)).size).toBe(3)
      for (const [i, r] of drawn.entries()) for (const d of drawn.slice(0, i)) expect(clash(d, r)).toBe(false)
    }
    // with every Facet (or Song-wide progression) taken, no non-clashing Perspective remains to be drawn
    const full = draw(heard, '1', 30)
    expect(full.length).toBeGreaterThanOrEqual(new Set(heard.map((r) => r.facet)).size)
    for (const [i, r] of full.entries()) for (const d of full.slice(0, i)) expect(clash(d, r)).toBe(false)
    for (const r of heard) expect(full.some((d) => clash(d, r))).toBe(true)
  })

  it('is the same for the same Song', () => {
    expect(draw(heard, '42', 2)).toEqual(draw(heard, '42', 2))
  })

  it('draws the heavy more often than the light', () => {
    const counts = new Map<string, number>()
    for (let song = 1; song <= 3000; song++) {
      for (const r of draw(heard, `${song}`, 1)) counts.set(r.slug, (counts.get(r.slug) ?? 0) + 1)
    }
    const weightOf = (slug: string) => heard.find((r) => r.slug === slug)!.weight
    const heavy = heard.filter((r) => r.weight >= 6).map((r) => counts.get(r.slug) ?? 0)
    const light = heard.filter((r) => r.weight <= 2).map((r) => counts.get(r.slug) ?? 0)
    expect(Math.min(...heavy)).toBeGreaterThan(Math.max(...light))
    expect(weightOf('drift-big-turn')).toBeLessThan(weightOf('bridge-singers-often'))
  })

  it('draws nothing when no Perspective is asked for', () => {
    expect(draw(heard, '1', 0)).toEqual([])
  })
})

describe('describePerspectives', () => {
  it('says how a Song is heard', async () => {
    const records = heard.filter((r: PerspectiveRecord) => ['choir-lone', 'bridge-beds-atonal'].includes(r.slug))
    const { perspectives } = await resolve(records, '3', 3)
    expect(describePerspectives(perspectives)).toMatch(/^Atonal bridges: .+, A lone singer$|^A lone singer, Atonal bridges: .+$/)
    expect(describePerspectives([])).toBe('plainly')
  })
})

describe('the progression Perspectives', () => {
  it('may be heard together on different parts, never two on one part or alongside a Song-wide progression', async () => {
    const { perspectivesFor, readPerspectives, clash } = await import('./choose.js')
    const records = readPerspectives().filter((r) => r.facet === 'progression')
    const perPart = records.filter((r) => r.part)
    const songWide = records.filter((r) => !r.part)
    expect(perPart.length).toBeGreaterThanOrEqual(5)
    expect(songWide.length).toBeGreaterThanOrEqual(5)
    const both = await perspectivesFor('5', { choirSize: 3, only: ['progression-chorus-homecoming', 'progression-walking-verses'] })
    expect(both.settings.progression.chorus.style).toBe('known')
    expect(both.settings.progression.verse.known?.roots?.length).toBeGreaterThan(2)
    expect(both.settings.progression.bridge.style).toBe('roaming')
    await expect(perspectivesFor('5', { choirSize: 3, only: ['progression-chorus-homecoming', 'progression-settled-chorus'] })).rejects.toThrow()
    await expect(perspectivesFor('5', { choirSize: 3, only: ['progression-blues-cycle', 'progression-walking-verses'] })).rejects.toThrow()
    const chorus = perPart.filter((r) => r.part === 'chorus')
    expect(clash(chorus[0]!, chorus[1]!)).toBe(true)
    expect(clash(songWide[0]!, chorus[0]!)).toBe(true)
  })

  it('turns only its own part when part-scoped, and all three parts coherently when Song-wide', async () => {
    const { perspectivesFor, readPerspectives } = await import('./choose.js')
    const { defaults } = await import('./facets.js')
    for (const record of readPerspectives().filter((r) => r.facet === 'progression')) {
      const { settings } = await perspectivesFor('9', { choirSize: 3, only: [record.slug] })
      if (record.part) {
        for (const part of ['verse', 'chorus', 'bridge'] as const) {
          if (part !== record.part) expect(settings.progression[part]).toEqual(defaults(3).progression[part])
        }
        expect(settings.progression[record.part]).not.toEqual(defaults(3).progression[record.part])
      } else {
        for (const part of ['verse', 'chorus', 'bridge'] as const) {
          expect(settings.progression[part]).not.toEqual(defaults(3).progression[part])
        }
        expect(settings.progression.verse.pattern).toBe(settings.progression.chorus.pattern)
        expect(settings.progression.chorus.pattern).toBe(settings.progression.bridge.pattern)
      }
    }
  })
})
