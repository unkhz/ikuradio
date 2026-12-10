import { describe, expect, it } from 'bun:test'
import type { DjDeclaration } from 'archive'
import { Introduced, saysWords, sitemapOf } from './sitemap.js'

const said = (song: string, text = 'Listen.'): DjDeclaration => ({ dj: 'rezzy', song, parts: { intro: { at: 0.9, seconds: 5, speech: { text } } } })

describe('which Songs have their intro', () => {
  it('knows a Song by words said, and not by an empty declaration', () => {
    expect(saysWords(said('1'))).toBe(true)
    expect(saysWords(said('1', '  '))).toBe(false)
    expect(saysWords({ dj: 'rezzy', song: '1', parts: {} })).toBe(false)
    expect(saysWords(undefined)).toBe(false)
  })

  it('asks about the Songs it does not know, keeps those with words, and asks no more about those', async () => {
    const asked: string[] = []
    const has = new Set(['2', '4'])
    const introduced = new Introduced()
    const declaration = async (song: string) => {
      asked.push(song)
      return has.has(song) ? said(song) : undefined
    }
    expect(await introduced.learn(['1', '2', '3', '4', '2'], declaration)).toBe(2)
    expect(asked.sort()).toEqual(['1', '2', '3', '4'])
    expect([...'1234'].map((song) => introduced.has(song))).toEqual([false, true, false, true])
    asked.length = 0
    has.add('3')
    expect(await introduced.learn(['1', '2', '3', '4'], declaration)).toBe(1)
    expect(asked.sort()).toEqual(['1', '3'])
  })

  it('tries again next time a Song cannot be asked about', async () => {
    const introduced = new Introduced()
    await introduced.learn(['5'], async () => {
      throw new Error('the Archive is away')
    })
    expect(introduced.has('5')).toBe(false)
    expect(await introduced.learn(['5'], async () => said('5'))).toBe(1)
  })

  it('hydrates from persisted intro states with 0 restart probes and backs off old missing intros to 24h', async () => {
    const hour = 60 * 60_000
    const minute = 60_000
    const now = Date.parse('2026-12-10T12:00:00Z')
    const beginsBySong = new Map<string, number>([
      ['10', now - 10 * 24 * hour], // old song (>48h)
      ['11', now - 2 * hour], // recent song (<48h)
      ['12', now - 1 * hour], // new unprobed song
    ])
    const introduced = new Introduced()
    introduced.seed(
      new Map([
        ['1', { song: '1', hasIntro: true, checkedAt: now - 30 * 24 * hour }],
        ['10', { song: '10', hasIntro: false, checkedAt: now - 2 * hour }], // checked 2h ago → not due until 24h
        ['11', { song: '11', hasIntro: false, checkedAt: now - 15 * minute }], // checked 15m ago → due (>9m)
      ]),
    )
    expect(introduced.has('1')).toBe(true)
    expect(introduced.size).toBe(1)
    expect(introduced.tracked).toBe(3)

    const probed: string[] = []
    const persisted: { song: string; hasIntro: boolean; checkedAt: number }[] = []
    const learned = await introduced.learn(
      ['1', '10', '11', '12'],
      async (song) => {
        probed.push(song)
        if (song === '11') return { found: said('11') }
        if (song === '12') return 'missing'
        return 'unknown'
      },
      {
        now,
        beginsBySong,
        onBatch: (batch) => {
          persisted.push(...batch)
        },
      },
    )
    // Song 1 already known, Song 10 backed off (old + checked 2h ago), so ONLY 11 and 12 are probed!
    expect(probed.sort()).toEqual(['11', '12'])
    expect(learned).toBe(1)
    expect(introduced.has('11')).toBe(true)
    expect(introduced.has('12')).toBe(false)
    expect(persisted.sort((a, b) => a.song.localeCompare(b.song))).toEqual([
      { song: '11', hasIntro: true, checkedAt: now },
      { song: '12', hasIntro: false, checkedAt: now },
    ])

    // Transient 'unknown' error does NOT record backoff
    const probedAgain: string[] = []
    await introduced.learn(
      ['13'],
      async (song) => {
        probedAgain.push(song)
        return 'unknown'
      },
      { now, beginsBySong },
    )
    expect(probedAgain).toEqual(['13'])
    expect(introduced.isDue('13', { now, beginsBySong })).toBe(true)

    // 25 hours later, old Song 10 becomes due again
    expect(introduced.isDue('10', { now: now + 23 * hour, beginsBySong })).toBe(true)
    // resetBackoff() makes old songs due immediately while preserving known intros
    introduced.resetBackoff()
    expect(introduced.has('1')).toBe(true)
    expect(introduced.has('11')).toBe(true)
    expect(introduced.isDue('10', { now, beginsBySong })).toBe(true)
  })
})

describe('the sitemap', () => {
  const slugs = new Map([['10', 'ten'], ['9', 'nine & more'], ['100', 'hundred'], ['11', 'eleven']])

  it('lists the Songs that have their intro and a name, newest first, and nothing else', () => {
    const introduced = new Set(['9', '10', '100', '12'])
    const map = sitemapOf('https://ikurad.io', ['9', '10', '11', '100', '12'], { has: (s) => introduced.has(s) }, slugs)
    const locs = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, loc]) => loc)
    expect(locs).toEqual(['https://ikurad.io/s/100/hundred', 'https://ikurad.io/s/10/ten', 'https://ikurad.io/s/9/nine%20%26%20more'])
  })

  it('says the letters of a slug the way an address does', () => {
    const map = sitemapOf('https://ikurad.io', ['1324'], { has: () => true }, new Map([['1324', 'silicon-serenade²']]))
    expect(map).toContain('<loc>https://ikurad.io/s/1324/silicon-serenade%C2%B2</loc>')
  })

  it('is empty, and still a sitemap, while no Song has its intro', () => {
    const map = sitemapOf('https://ikurad.io', ['1'], { has: () => false }, slugs)
    expect(map).toContain('<urlset')
    expect(map).not.toContain('<loc>')
  })
})
