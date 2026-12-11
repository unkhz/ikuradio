// The cache is tested as the Radio keeps it, in SQLite, a new one in memory
// for every test.
import { beforeEach, describe, expect, it } from 'bun:test'
import type { Session } from 'archive'
import { cachedFrom, ftsQueryOf, modeName, schemaVersion, SongCache } from './cache.js'

const minute = 60_000
const t0 = Date.parse('2026-11-14T00:00:00Z')

/** A Session as far as the cache reads one. */
const session = (mode: string, perspectives: { slug: string; title: string; variant?: string }[] = []) =>
  ({ mode, tempo: 80, mood: ['rain', 'gears'], sound: 'oud', choir: 'a woman, with a child', perspectives }) as unknown as Session
const home = { slug: 'progression-chorus-homecoming', title: 'A chorus coming home' }
const lone = { slug: 'choir-lone', title: 'A lone singer' }
/** Six Songs: two dorian coming home, one dorian plain, one aeolian alone and coming home, two aeolian plain. */
const sessions: Record<string, Session> = {
  '1': session('aeolian'),
  '2': session('dorian', [home]),
  '3': session('dorian'),
  '4': session('aeolian', [lone, home]),
  '5': session('dorian', [home]),
  '6': session('aeolian'),
}
const airings = Object.keys(sessions).map((song, i) => ({ song, begins: t0 + i * 8 * minute, seconds: 480 }))
const now = t0 + 5 * 8 * minute + minute

describe('modeName', () => {
  it('names a mode as music does, and one it does not know as written', () => {
    expect(modeName('dorian')).toBe('Dorian')
    expect(modeName('harmonic')).toBe('Harmonic minor')
    expect(modeName('hypodorian')).toBe('Hypodorian')
  })
})

describe('cachedFrom', () => {
  it('keeps the metadata of a Song and its airing, and the ways it was heard', () => {
    expect(cachedFrom(session('dorian', [{ ...home, variant: 'x' }]), airings[0]!)).toMatchObject({
      song: '1',
      begins: t0,
      seconds: 480,
      mode: 'dorian',
      tempo: 80,
      mood: ['rain', 'gears'],
      arrangement: 'the-song',
      arrangementTitle: 'The Song as it always was',
      sound: 'oud',
      choir: 'a woman, with a child',
      meta: 'en english band 80 bpm',
      perspectives: [{ ...home, variant: 'x' }],
    })
  })

  it('keeps the name a Song was given, and the slug its name makes, or keeps neither', () => {
    const named = { ...session('lydian'), name: "Death-machine, the Song's 2nd birth?" } as unknown as Session
    expect(cachedFrom(named, airings[0]!)).toMatchObject({ name: "Death-machine, the Song's 2nd birth?", slug: 'death-machine-the-songs-2nd-birth' })
    expect(cachedFrom(session('lydian'), airings[0]!)).not.toHaveProperty('name')
    expect(cachedFrom(session('lydian'), airings[0]!)).not.toHaveProperty('slug')
  })
})

describe('a cache that cannot be kept', () => {
  it('fails at once, so the Radio can answer from the Tactus instead', () => {
    expect(() => new SongCache('/nowhere-at-all/songs.sqlite')).toThrow()
  })
})

describe('the cache', () => {
  let db: SongCache

  beforeEach(async () => {
    db = new SongCache()
    await db.prepare()
  })

  it('fills from the Tactus and the Sessions, once each, and tries a missing Session again later', async () => {
    const reads: string[] = []
    const read = async (song: string) => (reads.push(song), song === '3' ? undefined : sessions[song])
    expect(await db.fill([...airings, airings[1]!], read)).toBe(5)
    expect(await db.fill(airings, read)).toBe(0)
    expect(reads.filter((s) => s === '2')).toHaveLength(1)
    expect(reads.filter((s) => s === '3')).toHaveLength(2)
    expect([...(await db.held())].sort()).toEqual(['1', '2', '4', '5', '6'])
  })

  it('finds the names of the Songs it kept without one, once the Archive has named them, and leaves the rest alone', async () => {
    const read = async (song: string) => sessions[song]
    await db.fill(airings, read)
    expect((await db.page({}, 0, 10, now)).songs.every((s) => s.name === undefined)).toBe(true)
    expect(await db.renamed(new Set<string>(), read)).toBe(0)
    const reads: string[] = []
    const again = async (song: string) => (reads.push(song), song === '2' ? ({ ...sessions[song]!, name: "A chorus coming home, the Song's 2nd birth" } as unknown as Session) : sessions[song])
    expect(await db.renamed(new Set(['2', '3']), again)).toBe(1)
    expect(reads.sort()).toEqual(['2', '3'])
    const page = await db.page({ q: 'dorian' }, 0, 10, now)
    expect(page.songs.find((s) => s.song === '2')).toMatchObject({ name: "A chorus coming home, the Song's 2nd birth", slug: 'a-chorus-coming-home-the-songs-2nd-birth' })
    expect(page.songs.find((s) => s.song === '3')).not.toHaveProperty('name')
  })

  it('updates rewritten Songs whose slug changed in names.json and refreshes FTS5 + seconds on Archive version bump', async () => {
    const oldSession = { ...session('aeolian'), name: 'Talven Laulu', seconds: 171, mood: ['old frost'] } as unknown as Session
    const newSession = { ...session('ionian'), name: 'Lumivalkea', seconds: 124, mood: ['bright carol'] } as unknown as Session
    await db.fill([{ song: '7', begins: t0, seconds: 171 }], async () => oldSession)

    // Before rewrite: old slug and old FTS5 term match
    expect((await db.page({}, 0, 10, now)).songs[0]).toMatchObject({ song: '7', name: 'Talven Laulu', slug: 'talven-laulu', seconds: 171 })
    expect((await db.page({ q: 'Talven' }, 0, 10, now)).total).toBe(1)

    // After rewrite: names.json maps new slug "lumivalkea" -> "7"
    expect(await db.renamed({ lumivalkea: '7' }, async () => newSession)).toBe(1)
    expect((await db.page({}, 0, 10, now)).songs[0]).toMatchObject({ song: '7', name: 'Lumivalkea', slug: 'lumivalkea', seconds: 124 })
    expect((await db.page({ q: 'Lumivalkea' }, 0, 10, now)).total).toBe(1)
    expect((await db.page({ q: 'Talven' }, 0, 10, now)).total).toBe(0)

    // Same-name rewrite refreshed via archiveVersion + refresh()
    const revised = { ...newSession, tempo: 122, mood: ['sparkling bells'] } as unknown as Session
    expect(await db.archiveVersion()).toBeUndefined()
    expect(await db.refresh(['7'], async () => revised)).toBe(1)
    await db.setArchiveVersion('2026-12-06T20:40:28Z-abc123')
    expect(await db.archiveVersion()).toBe('2026-12-06T20:40:28Z-abc123')
    expect((await db.page({ q: 'sparkling' }, 0, 10, now)).total).toBe(1)

    // Pruning rewound Songs removes both the row and its FTS5 entry
    expect(await db.prune(new Set())).toBe(1)
    expect((await db.held()).size).toBe(0)
    expect((await db.page({ q: 'sparkling' }, 0, 10, now)).total).toBe(0)
  })

  it('pages the Songs received newest first, the one on now marked, nothing before its time', async () => {
    await db.fill(airings, async (song) => sessions[song])
    const page = await db.page({}, 0, 3, now)
    expect(page.total).toBe(6)
    expect(page.songs.map((s) => s.song)).toEqual(['6', '5', '4'])
    expect(page.songs.map((s) => s.on)).toEqual([true, false, false])
    expect(page.songs[0]!.mood).toEqual(['rain', 'gears'])
    expect(page.songs[0]!.begins).toBe(airings[5]!.begins)
    expect((await db.page({}, 0, 10, t0 + 9 * minute)).total).toBe(2)
  })

  it('finds by mode, perspective title, plainly, and combined text terms via FTS5 without separate dropdown indexes', async () => {
    await db.fill(airings, async (song) => sessions[song])
    const found = async (q: string) => (await db.page({ q }, 0, 10, now)).songs.map((s) => s.song).sort()
    expect(await found('dorian')).toEqual(['2', '3', '5'])
    expect(await found('"chorus coming home"')).toEqual(['2', '4', '5'])
    expect(await found('plainly')).toEqual(['1', '3', '6'])
    expect(await found('aeolian homecoming')).toEqual(['4'])
    expect(await found('lone singer')).toEqual(['4'])
    expect(await found('aeolian nobody')).toEqual([])
  })

  it('drops and makes its tables again when their shape changes, and keeps them when it has not', async () => {
    await db.fill(airings, async (song) => sessions[song])
    await db.prepare()
    expect((await db.held()).size).toBe(6)
    db.db.exec('pragma user_version = 0')
    await db.prepare()
    expect((await db.held()).size).toBe(0)
    expect(db.db.query('pragma user_version').get()).toEqual({ user_version: schemaVersion })
  })

  it('keeps a Song with a number past any integer, and orders Songs of one moment as numbers', async () => {
    const huge = '123456789012345678901234567890'
    await db.add(cachedFrom(session('lydian'), { song: huge, begins: now - 1000, seconds: 300 }))
    await db.add(cachedFrom(session('lydian'), { song: '99', begins: now - 1000, seconds: 300 }))
    expect((await db.page({ q: 'lydian' }, 0, 2, now)).songs.map((s) => s.song)).toEqual([huge, '99'])
  })

  it('keeps a Song by the name it was given, and the list shows it with the slug its name makes', async () => {
    const named = { mode: 'lydian', tempo: 80, mood: ['snow'], choir: 'a man', name: 'A long, slow thaw' } as unknown as Session
    await db.add(cachedFrom(named, { song: '77', begins: now - 400_000, seconds: 300 }))
    const found = (await db.page({ q: 'lydian' }, 0, 10, now)).songs.find((s) => s.song === '77')
    expect(found).toEqual({ song: '77', begins: now - 400_000, seconds: 300, on: false, mood: ['snow'], name: 'A long, slow thaw', slug: 'a-long-slow-thaw' })
    // a Song that was renamed wears the new slug, and sheds the old
    await db.add(cachedFrom({ ...named, name: 'The thaw, long and slow' } as unknown as Session, { song: '77', begins: now - 400_000, seconds: 300 }))
    const again = (await db.page({ q: 'lydian' }, 0, 10, now)).songs.find((s) => s.song === '77')
    expect(again).toMatchObject({ name: 'The thaw, long and slow', slug: 'the-thaw-long-and-slow' })
  })

  it('keeps itself in a file, and finds its tables there again', async () => {
    const file = `/tmp/radio-cache-test-${process.pid}.sqlite`
    const kept = new SongCache(file)
    await kept.prepare()
    await kept.fill(airings, async (song) => sessions[song])
    await kept.close()
    const again = new SongCache(file)
    await again.prepare()
    expect((await again.held()).size).toBe(6)
    await again.close()
    for (const end of ['', '-wal', '-shm']) await Bun.file(`${file}${end}`).delete().catch(() => {})
  })

  it('caps visible songs and search results strictly to maxSong in calendar mode (never marking any song live)', async () => {
    await db.fill(airings, async (song) => sessions[song])
    // 0 revealed doors → empty page
    const none = await db.page({}, 0, 10, t0 - minute, { maxSong: 0n })
    expect(none.total).toBe(0)
    expect(none.songs).toEqual([])

    // 3 revealed doors → only songs 1..3 visible even if begins is in the future, none marked `on: true`
    const three = await db.page({}, 0, 10, t0 - minute, { maxSong: 3n })
    expect(three.total).toBe(3)
    expect(three.songs.map((s) => s.song)).toEqual(['3', '2', '1'])
    expect(three.songs.every((s) => s.on === false)).toBe(true)
    // Song 4 (lone singer) is past maxSong=3 and must not appear in search results
    expect((await db.page({ q: 'lone' }, 0, 10, t0 - minute, { maxSong: 3n })).total).toBe(0)
  })
})

describe('free-text weighted metadata search (FTS5)', () => {
  let db: SongCache

  beforeEach(async () => {
    db = new SongCache()
    await db.prepare()
  })

  it('parses queries safely: prefixes, quoted phrases, formatted Song numbers, and malformed punctuation', () => {
    expect(ftsQueryOf('whisp winter')).toEqual({ match: '"whisp"* "winter"*' })
    expect(ftsQueryOf('"long breath" dorian')).toEqual({ match: '"long breath" "dorian"*' })
    expect(ftsQueryOf('2,014')).toEqual({ match: '"2014"*', exactSong: '2014' })
    expect(ftsQueryOf('oud & darbuka!!!')).toEqual({ match: '"oud"* "darbuka"*' })
    expect(ftsQueryOf('  "" --- ???  ')).toBeUndefined()
  })

  it('weights title > weather > band > arrangement > thought and ranks exact Song number first, without indexing lyrics', async () => {
    const rich = (overrides: Partial<Session> & { song: string; begins: number }) =>
      cachedFrom(
        {
          mode: 'dorian',
          tempo: 80,
          mood: ['foggy harbor'],
          choir: 'a woman',
          sound: 'piano',
          perspectives: [],
          ...overrides,
        } as unknown as Session,
        { song: overrides.song, begins: overrides.begins, seconds: 240 },
      )

    // 4 Songs all containing the word "storm" in different metadata fields (ordered oldest to newest so recency cannot accidentally win!)
    await db.add(rich({ song: '101', begins: t0 + 1 * minute, name: 'Storm Over Glass', mood: ['calm sea'], sound: 'cello', thought: 'quiet horizon' }))
    await db.add(rich({ song: '102', begins: t0 + 2 * minute, name: 'Quiet Harbor', mood: ['gathering storm', 'wet stone'], sound: 'cello', thought: 'quiet horizon' }))
    await db.add(rich({ song: '103', begins: t0 + 3 * minute, name: 'Quiet Harbor Two', mood: ['calm sea'], sound: 'storm drums and oud', thought: 'quiet horizon' }))
    await db.add(rich({ song: '104', begins: t0 + 4 * minute, name: 'Quiet Harbor Three', mood: ['calm sea'], sound: 'cello', thought: 'I wondered about the storm in my circuits.' }))
    // Song with "storm" ONLY in lyrics — must NOT match!
    await db.add(
      rich({
        song: '105',
        begins: t0 + 5 * minute,
        name: 'Sunny Meadow',
        mood: ['warm grass'],
        sound: 'harp',
        thought: 'a peaceful afternoon',
        iterations: [{ iteration: '1', at: 0, seconds: 60, variation: 0, of: { at: 1, of: 1 }, parts: [{ type: 'verse', at: 0, seconds: 60, lines: [{ text: 'The storm broke over every roof', at: 0, typing: [0] }] }] }],
      }),
    )
    // Song with The Long Breath, free time, drone, and number 2014 vs 20140
    await db.add(
      rich({
        song: '2014',
        begins: t0 + 6 * minute,
        arrangement: 'the-long-breath',
        arrangementTitle: 'The Long Breath',
        name: "Echoes of the Sea, Krautrock's Embrace",
        mood: ['salt spray'],
        sound: 'krautrock motorik synth',
        tracks: ['drone'],
        iterations: [{ iteration: '1', at: 0, seconds: 218, variation: 0, of: { at: 1, of: 1 }, parts: [{ type: 'bridge', at: 0, seconds: 12, tempo: null, lines: [] }] }],
      }),
    )
    await db.add(rich({ song: '20140', begins: t0 + 7 * minute, name: 'Later Signal', mood: ['salt spray'], sound: 'organ' }))

    const end = t0 + 20 * minute

    // Relevance order: title (101) > weather (102) > band (103) > thought (104), and lyrics-only (105) excluded!
    const byStorm = await db.page({ q: 'storm' }, 0, 10, end)
    expect(byStorm.total).toBe(4)
    expect(byStorm.songs.map((s) => s.song)).toEqual(['101', '102', '103', '104'])

    // Exact Song number ranks 2014 above 20140 even though 20140 is newer
    const byNum = await db.page({ q: '2,014' }, 0, 10, end)
    expect(byNum.songs.map((s) => s.song)).toEqual(['2014', '20140'])

    // Multi-field AND + prefix + porter stemming + arrangement + free time + tracks
    expect((await db.page({ q: '"long breath" kraut' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['2014'])
    expect((await db.page({ q: 'free time drone' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['2014'])
    expect((await db.page({ q: 'echo sea' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['2014'])
  })

  it('supports key:value filters with official + friendly aliases, comma-separated OR lists, quotes, and safe unknown-key fallback', async () => {
    expect(ftsQueryOf('heard:finnish choir:tessa music:concrete')).toEqual({
      match: 'perspectives : "finnish"* choir : "tessa"* {sound meta} : "concrete"*',
    })
    expect(ftsQueryOf('music:concrete,imaginarium')).toEqual({
      match: '({sound meta} : "concrete"* OR {sound meta} : "imaginarium"*)',
    })
    expect(ftsQueryOf('heard:"chorus coming home",finnish arr:"long breath"')).toEqual({
      match: '(perspectives : "chorus coming home" OR perspectives : "finnish"*) arrangement : "long breath"',
    })
    expect(ftsQueryOf('song:2014')).toEqual({ match: 'song : "2014"*', exactSong: '2014' })
    // Unknown prefixes like timestamps fall back cleanly without FTS5 syntax errors
    expect(ftsQueryOf('2:30 unknown:val')).toEqual({ match: '"2" "30"* "unknown"* "val"*' })
    expect(ftsQueryOf('mode: mode:,,,')).toBeUndefined()

    const mk = (overrides: Partial<Session> & { song: string; begins: number }) =>
      cachedFrom(
        {
          mode: 'dorian',
          tempo: 96,
          mood: ['mist'],
          choir: 'a woman',
          sound: 'piano',
          perspectives: [],
          ...overrides,
        } as unknown as Session,
        { song: overrides.song, begins: overrides.begins, seconds: 240 },
      )

    await db.add(
      mk({
        song: '1',
        begins: t0 + 1 * minute,
        name: 'Talvi',
        lang: 'fi',
        mode: 'aeolian',
        musicianism: 'concrete',
        arrangement: 'tiptap-joululaulu',
        arrangementTitle: 'Tiptap Joululaulu',
        mood: ['heavy snow', 'frost'],
        choir: 'solo lead',
        singers: [{ id: 'tessa', name: 'Tessa', body: 'female', harmony: 0 }],
        perspectives: [{ slug: 'lang-finnish', title: 'Finnish song', facet: 'lang' }],
      }),
    )
    await db.add(
      mk({
        song: '2',
        begins: t0 + 2 * minute,
        name: 'Clockwork Sea',
        mode: 'dorian',
        musicianism: 'imaginarium',
        arrangement: 'the-long-breath',
        arrangementTitle: 'The Long Breath',
        mood: ['salt wind'],
        choir: 'Leo',
        singers: [{ id: 'leo', name: 'Leo', body: 'male', harmony: 0 }],
        perspectives: [{ slug: 'progression-chorus-homecoming', title: 'A chorus coming home', facet: 'progression' }],
      }),
    )
    await db.add(
      mk({
        song: '3',
        begins: t0 + 3 * minute,
        name: 'Plain Drift',
        mode: 'lydian',
        musicianism: 'band',
        sound: 'warm organ',
        mood: ['amber dusk'],
        choir: 'Mira',
        singers: [{ id: 'mira', name: 'Mira', body: 'female', harmony: 0 }],
        perspectives: [],
      }),
    )

    const end = t0 + 20 * minute
    const hits = async (q: string) => (await db.page({ q }, 0, 10, end)).songs.map((s) => s.song).sort()

    // Official + friendly aliases
    expect(await hits('heard:finnish choir:tessa music:concrete')).toEqual(['1'])
    expect(await hits('perspective:finnish singer:tessa musicianism:concrete')).toEqual(['1'])
    expect(await hits('weather:snow')).toEqual(['1'])
    expect(await hits('mood:snow')).toEqual(['1'])
    expect(await hits('arr:"long breath"')).toEqual(['2'])
    expect(await hits('arrangement:"long breath"')).toEqual(['2'])
    expect(await hits('band:organ')).toEqual(['3'])
    expect(await hits('lang:fi')).toEqual(['1'])
    expect(await hits('heard:plainly')).toEqual(['3'])

    // Comma-separated OR lists (bare & quoted)
    expect(await hits('music:concrete,imaginarium')).toEqual(['1', '2'])
    expect(await hits('choir:tessa,mira')).toEqual(['1', '3'])
    expect(await hits('heard:"chorus coming home",finnish')).toEqual(['1', '2'])
    expect(await hits('mode:aeolian,lydian')).toEqual(['1', '3'])
    expect(await hits('title:Talvi,Drift')).toEqual(['1', '3'])
    // Column isolation: "snow" is in mood (song 1), not choir
    expect(await hits('choir:snow')).toEqual([])
  })
})
