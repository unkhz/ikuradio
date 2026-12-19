// Dual-backend contract tests for `SongStore` (SQLite always; PostgreSQL whenever `TEST_DATABASE_URL` is set)
// plus pure unit tests for PostgreSQL GIN tsvector/tsquery compilation.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import type { Session } from 'archive'
import { cachedFrom, SongCache } from './cache.js'
import { postgresConfigFromEnv, PostgresSongStore } from './postgres.js'
import { foldDiacritics, pgSearchDocPartsOf, pgSearchQueryOf, type SongStore } from './store.js'

const minute = 60_000
const t0 = Date.parse('2026-12-10T00:00:00Z')

const mkSession = (overrides: Partial<Session> = {}): Session =>
  ({
    mode: 'dorian',
    tempo: 96,
    mood: ['mist'],
    choir: 'a woman',
    sound: 'piano',
    perspectives: [],
    ...overrides,
  }) as unknown as Session

describe('PostgreSQL GIN search compiler (pure)', () => {
  it('resolves PostgreSQL connection config from DATABASE_URL or standard libpq PG* env vars', () => {
    expect(postgresConfigFromEnv({})).toBeUndefined()
    expect(postgresConfigFromEnv({ DATABASE_URL: 'postgres://u:p@h:5432/db' })).toBe('postgres://u:p@h:5432/db')
    expect(
      postgresConfigFromEnv({
        PGHOST: 'ikuradio-pg',
        PGPORT: 5432,
        PGDATABASE: 'ikuradio',
        PGUSER: 'radio',
        PGPASSWORD: 'p@ss/word#1?%',
        PGSSLMODE: 'require',
      }),
    ).toEqual({
      hostname: 'ikuradio-pg',
      port: 5432,
      database: 'ikuradio',
      username: 'radio',
      password: 'p@ss/word#1?%',
      tls: 'require',
    })
  })

  it('folds Finnish diacritics cleanly for ASCII and Unicode equivalence', () => {
    expect(foldDiacritics('Tähtien Talo · Hämärä Jää')).toBe('tahtien talo · hamara jaa')
  })

  it('compiles plain words, phrases, key:value aliases, comma OR lists, and exact Song numbers into safe tsquery', () => {
    expect(pgSearchQueryOf('whisp winter')).toEqual({ tsquery: 'whisp:* & winter:*' })
    expect(pgSearchQueryOf('"long breath" dorian')).toEqual({ tsquery: '(long <-> breath) & dorian:*' })
    expect(pgSearchQueryOf('2,014')).toEqual({ tsquery: '2014:*', exactSong: '2014' })
    expect(pgSearchQueryOf('heard:finnish choir:tessa music:concrete')).toEqual({
      tsquery: 'f_heard_finnish:* & f_choir_tessa:* & f_music_concrete:*',
    })
    expect(pgSearchQueryOf('music:concrete,imaginarium')).toEqual({
      tsquery: '(f_music_concrete:* | f_music_imaginarium:*)',
    })
    expect(pgSearchQueryOf('heard:"chorus coming home",finnish arr:"long breath"')).toEqual({
      tsquery: '((f_heard_chorus <-> f_heard_coming <-> f_heard_home) | f_heard_finnish:*) & (f_arrangement_long <-> f_arrangement_breath)',
    })
    expect(pgSearchQueryOf('song:2014')).toEqual({ tsquery: 'f_song_2014:*', exactSong: '2014' })
    expect(pgSearchQueryOf('Tähti')).toEqual({ tsquery: 'tahti:*' })
    expect(pgSearchQueryOf('  "" --- ???  ')).toBeUndefined()
  })

  it('builds weighted buckets and field-tagged lexemes for a single GIN tsvector', () => {
    const cached = cachedFrom(
      mkSession({
        name: 'Tähtien Talo',
        lang: 'fi',
        mode: 'aeolian',
        musicianism: 'concrete',
        arrangement: 'tiptap-joululaulu',
        arrangementTitle: 'Tiptap Joululaulu',
        mood: ['heavy snow'],
        sound: 'kantele',
        choir: 'solo lead',
        singers: [{ id: 'tessa', name: 'Tessa', body: 'female', harmony: 0 }],
        perspectives: [{ slug: 'lang-finnish', title: 'Finnish song', facet: 'lang' }],
      }),
      { song: '11', begins: t0, seconds: 195 },
    )
    const parts = pgSearchDocPartsOf(cached)
    expect(parts.weightA).toContain('tahtien talo')
    expect(parts.weightB).toContain('heavy snow')
    expect(parts.weightC).toContain('kantele')
    expect(parts.weightC).toContain('tessa')
    expect(parts.weightD).toContain('concrete')
    expect(parts.weightD).toContain('finnish')
    expect(parts.tagged).toContain('f_choir_tessa')
    expect(parts.tagged).toContain('f_music_concrete')
    expect(parts.tagged).toContain('f_music_kantele')
    expect(parts.tagged).toContain('f_heard_finnish')
    expect(parts.tagged).toContain('f_arrangement_tiptap')
  })
})

function runSongStoreContract(name: string, createStore: () => Promise<SongStore>) {
  describe(`SongStore contract (${name})`, () => {
    let store: SongStore

    beforeEach(async () => {
      store = await createStore()
      await store.prepare()
    })

    afterEach(async () => {
      await store.close()
    })

    it('supports batched writes, key:value aliases, comma OR lists, quotes, diacritics, and relevance ranking', async () => {
      await store.addBatch([
        cachedFrom(
          mkSession({
            name: 'Tähtien Talo',
            lang: 'fi',
            mode: 'aeolian',
            musicianism: 'concrete',
            arrangement: 'tiptap-joululaulu',
            arrangementTitle: 'Tiptap Joululaulu',
            mood: ['heavy snow', 'frost'],
            sound: 'kantele',
            choir: 'solo lead',
            singers: [{ id: 'tessa', name: 'Tessa', body: 'female', harmony: 0 }],
            perspectives: [{ slug: 'lang-finnish', title: 'Finnish song', facet: 'lang' }],
            thought: 'quiet bells',
          }),
          { song: '11', begins: t0 + 1 * minute, seconds: 195 },
        ),
        cachedFrom(
          mkSession({
            name: 'Storm Over Glass',
            mode: 'dorian',
            musicianism: 'imaginarium',
            arrangement: 'the-long-breath',
            arrangementTitle: 'The Long Breath',
            mood: ['calm sea'],
            sound: 'cello',
            choir: 'Leo',
            singers: [{ id: 'leo', name: 'Leo', body: 'male', harmony: 0 }],
            perspectives: [{ slug: 'progression-chorus-homecoming', title: 'A chorus coming home', facet: 'progression' }],
            thought: 'horizon',
          }),
          { song: '101', begins: t0 + 2 * minute, seconds: 240 },
        ),
        cachedFrom(
          mkSession({
            name: 'Quiet Harbor',
            mode: 'lydian',
            musicianism: 'band',
            mood: ['gathering storm'],
            sound: 'cello',
            choir: 'Mira',
            perspectives: [],
            thought: 'quiet',
          }),
          { song: '102', begins: t0 + 3 * minute, seconds: 240 },
        ),
        cachedFrom(
          mkSession({
            name: 'Quiet Harbor Two',
            mode: 'ionian',
            mood: ['calm sea'],
            sound: 'storm drums',
            thought: 'quiet',
          }),
          { song: '103', begins: t0 + 4 * minute, seconds: 240 },
        ),
        cachedFrom(
          mkSession({
            name: 'Quiet Harbor Three',
            mode: 'ionian',
            mood: ['calm sea'],
            sound: 'cello',
            thought: 'storm in my circuits',
          }),
          { song: '104', begins: t0 + 5 * minute, seconds: 240 },
        ),
      ])

      const end = t0 + 20 * minute
      expect((await store.held()).size).toBe(5)
      expect(await store.newest(2)).toEqual(['104', '103'])

      // Diacritic folding (`tahti` matches `Tähtien`)
      expect((await store.page({ q: 'tahti' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['11'])
      // Key:value with aliases, quotes, and comma OR lists
      expect((await store.page({ q: 'heard:finnish choir:tessa music:concrete' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['11'])
      expect((await store.page({ q: 'music:concrete,imaginarium' }, 0, 10, end)).songs.map((s) => s.song).sort()).toEqual(['101', '11'])
      expect((await store.page({ q: 'heard:"chorus coming home",finnish' }, 0, 10, end)).songs.map((s) => s.song).sort()).toEqual(['101', '11'])
      expect((await store.page({ q: 'arr:"long breath"' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['101'])
      expect((await store.page({ q: 'weather:snow' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['11'])
      expect((await store.page({ q: 'choir:snow' }, 0, 10, end)).total).toBe(0)

      // Relevance ranking: title (101) > weather (102) > band (103) > thought (104)
      expect((await store.page({ q: 'storm' }, 0, 10, end)).songs.map((s) => s.song)).toEqual(['101', '102', '103', '104'])

      // Calendar maxSong scoping
      const capped = await store.page({}, 0, 10, t0, { maxSong: 11n })
      expect(capped.total).toBe(1)
      expect(capped.songs[0]!.song).toBe('11')
      expect(capped.songs[0]!.on).toBe(false)

      // Archive version + intro state persistence + pruning
      expect(await store.archiveVersion()).toBeUndefined()
      await store.setArchiveVersion('v-test-1')
      expect(await store.archiveVersion()).toBe('v-test-1')

      await store.recordIntroChecks([
        { song: '11', hasIntro: true, checkedAt: end },
        { song: '101', hasIntro: false, checkedAt: end - 1000 },
      ])
      const states = await store.introStates()
      expect(states.get('11')).toEqual({ song: '11', hasIntro: true, checkedAt: end })
      expect(states.get('101')).toEqual({ song: '101', hasIntro: false, checkedAt: end - 1000 })

      expect(await store.prune(new Set(['101', '102', '103', '104']))).toBe(1)
      expect((await store.held()).has('11')).toBe(false)
      expect((await store.introStates()).has('11')).toBe(false)
    })

    it('derives Frequencies automatically, enforces minSongs = 7, and respects visibility scope', async () => {
      const batch = Array.from({ length: 8 }, (_, i) =>
        cachedFrom(
          mkSession({
            name: `Song ${i + 1}`,
            mode: i < 7 ? 'dorian' : 'lydian',
            musicianism: i < 7 ? 'concrete' : 'band',
            singers: i < 7 ? [{ id: 'tessa', name: 'Tessa', body: 'female', harmony: 0 }] : [],
            perspectives:
              i < 7
                ? [{ slug: 'harmony-parallel', title: i === 6 ? 'Parallel Harmony' : 'Parallel harmony old', facet: 'harmony' }]
                : [],
          }),
          { song: String(i + 1), begins: t0 + (i + 1) * minute, seconds: 180 + i },
        ),
      )
      await store.addBatch(batch)
      const end = t0 + 20 * minute

      // 7 songs share tessa, concrete, harmony-parallel (uses newest title!), while composition modes (dorian, lydian) do not become Frequencies
      const freqs = await store.frequencies(end)
      const bySlug = new Map(freqs.map((f) => [f.slug, f]))
      expect(bySlug.get('tessa')).toEqual({ slug: 'tessa', name: 'Tessa', count: 7 })
      expect(bySlug.get('concrete')).toEqual({ slug: 'concrete', name: 'Musique Concrète', count: 7 })
      expect(bySlug.get('harmony-parallel')).toEqual({ slug: 'harmony-parallel', name: 'Parallel Harmony', count: 7 })
      expect(bySlug.has('dorian')).toBe(false)
      expect(bySlug.has('lydian')).toBe(false)

      const tessaSongs = await store.frequencySongs('tessa', end)
      expect(tessaSongs.map((s) => s.song)).toEqual(['1', '2', '3', '4', '5', '6', '7'])

      // Calendar maxSong = 6 hides Song 7, dropping tessa below 7 -> no longer eligible!
      const cappedFreqs = await store.frequencies(t0, { maxSong: 6n })
      expect(cappedFreqs.some((f) => f.slug === 'tessa')).toBe(false)
      expect((await store.frequencySongs('tessa', t0, { maxSong: 6n })).length).toBe(6)

      // Primary-key batch lookup (`bySongs`) for O(1) playlist & math sequence resolution
      const found = await store.bySongs(['1', '4', '999', '1'])
      expect(found.size).toBe(2)
      expect(found.get('1')).toEqual({ song: '1', seconds: 180, name: 'Song 1', slug: 'song-1' })
      expect(found.get('4')).toEqual({ song: '4', seconds: 183, name: 'Song 4', slug: 'song-4' })
      expect(await store.bySongs([])).toEqual(new Map())
    })
  })
}

runSongStoreContract('SQLite', async () => new SongCache(':memory:'))

const testPgUrl = process.env.TEST_DATABASE_URL
if (testPgUrl) {
  let seq = 0
  runSongStoreContract('PostgreSQL', async () => new PostgresSongStore(testPgUrl, `test_show_${process.pid}_${++seq}`))

  describe('PostgresSongStore multi-show isolation', () => {
    it('isolates songs, archive versions, and intro checks cleanly by show', async () => {
      const a = new PostgresSongStore(testPgUrl, `iso_a_${process.pid}`)
      const b = new PostgresSongStore(testPgUrl, `iso_b_${process.pid}`)
      try {
        await a.prepare()
        await b.prepare()
        await a.add(cachedFrom(mkSession({ name: 'Alpha Song' }), { song: '1', begins: t0, seconds: 120 }))
        await b.add(cachedFrom(mkSession({ name: 'Beta Song' }), { song: '1', begins: t0, seconds: 120 }))
        await a.setArchiveVersion('ver-a')
        await b.setArchiveVersion('ver-b')
        await a.recordIntroChecks([{ song: '1', hasIntro: true, checkedAt: t0 }])

        expect((await a.page({ q: 'Alpha' }, 0, 10, t0 + minute)).total).toBe(1)
        expect((await b.page({ q: 'Alpha' }, 0, 10, t0 + minute)).total).toBe(0)
        expect(await a.archiveVersion()).toBe('ver-a')
        expect(await b.archiveVersion()).toBe('ver-b')
        expect((await a.introStates()).get('1')?.hasIntro).toBe(true)
        expect((await b.introStates()).size).toBe(0)
      } finally {
        await a.prune(new Set())
        await b.prune(new Set())
        await a.close()
        await b.close()
      }
    })
  })
}
