// PostgreSQL backend for the Radio's rebuildable index store (`SongStore`).
// Uses Bun's built-in async PostgreSQL client (`Bun.SQL`) with zero extra
// dependencies. Every table is scoped by `show` so one database can serve any
// number of Shows, and all ~20 Song metadata properties (including `key:value`
// filters, comma-separated OR lists, and quoted phrases) are indexed in one
// GIN `tsvector` column (`search_doc`).

import { SQL } from 'bun'
import type { Session } from 'archive'
import { cachedFrom, type CachedSong, type CacheScope, type Search } from './cache.js'
import { endOf, type Airing } from './tactus.js'
import {
  pgSearchDocPartsOf,
  pgSearchQueryOf,
  sortableSong,
  type IntroCheck,
  type PageResult,
  type SongStore,
  type SongSummary,
} from './store.js'
import { MIN_FREQUENCY_SONGS, type FrequencyCandidate, type FrequencyInfo } from './frequencies.js'

/** Incompatible schema bump clears only this Show's `radio_songs` rows and rebuilds them. */
export const pgSchemaVersion = '3'

export type PostgresSslMode = 'disable' | 'allow' | 'prefer' | 'require' | 'verify-ca' | 'verify-full'

export type PostgresConnection =
  | string
  | {
      hostname: string
      port?: number
      database: string
      username: string
      password?: string
      tls?: PostgresSslMode
    }

/** Resolves a PostgreSQL connection from `DATABASE_URL` or standard libpq `PGHOST` env vars. */
export function postgresConfigFromEnv(env: {
  DATABASE_URL?: string
  PGHOST?: string
  PGPORT?: number
  PGDATABASE?: string
  PGUSER?: string
  PGPASSWORD?: string
  PGSSLMODE?: PostgresSslMode
}): PostgresConnection | undefined {
  if (env.DATABASE_URL) return env.DATABASE_URL
  if (!env.PGHOST) return undefined
  return {
    hostname: env.PGHOST,
    port: env.PGPORT ?? 5432,
    database: env.PGDATABASE ?? 'ikuradio',
    username: env.PGUSER ?? 'postgres',
    ...(env.PGPASSWORD !== undefined ? { password: env.PGPASSWORD } : {}),
    tls: env.PGSSLMODE ?? 'prefer',
  }
}

const upsertSongSql = `
  insert into radio_songs (show, song, sortable, begins, seconds, mood, name, slug, search_doc)
  values (
    $1, $2, $3, $4, $5, $6::jsonb, $7, $8,
    setweight(to_tsvector('simple', $9), 'A') ||
    setweight(to_tsvector('simple', $10), 'B') ||
    setweight(to_tsvector('simple', $11), 'C') ||
    setweight(to_tsvector('simple', $12), 'D') ||
    setweight(to_tsvector('simple', $13), 'D')
  )
  on conflict (show, song) do update set
    sortable   = excluded.sortable,
    begins     = excluded.begins,
    seconds    = excluded.seconds,
    mood       = excluded.mood,
    name       = excluded.name,
    slug       = excluded.slug,
    search_doc = excluded.search_doc
`

const upsertIntroSql = `
  insert into radio_song_intros (show, song, has_intro, checked_at)
  values ($1, $2, $3, $4)
  on conflict (show, song) do update set
    has_intro  = excluded.has_intro,
    checked_at = excluded.checked_at
`

const insertFreqSql = `
  insert into radio_song_frequencies (show, song, slug, name)
  values ($1, $2, $3, $4)
  on conflict (show, song, slug) do update set
    name = excluded.name
`

function songParams(show: string, song: CachedSong): (string | number | null)[] {
  const { weightA, weightB, weightC, weightD, tagged } = pgSearchDocPartsOf(song)
  return [
    show,
    song.song,
    sortableSong(song.song),
    song.begins,
    song.seconds,
    JSON.stringify(song.mood),
    song.name ?? null,
    song.slug ?? null,
    weightA,
    weightB,
    weightC,
    weightD,
    tagged,
  ]
}

export class PostgresSongStore implements SongStore {
  readonly sql: SQL
  readonly show: string

  constructor(connection: PostgresConnection, show = 'main') {
    this.sql = typeof connection === 'string' ? new SQL(connection) : new SQL({ adapter: 'postgres', ...connection })
    this.show = show
  }

  async prepare(): Promise<void> {
    await this.sql.unsafe(`
      create table if not exists radio_cache_meta (
        show  text not null,
        key   text not null,
        value text not null,
        primary key (show, key)
      );
      create table if not exists radio_songs (
        show       text not null,
        song       text not null,
        sortable   text not null,
        begins     bigint not null,
        seconds    double precision not null,
        mood       jsonb not null,
        name       text,
        slug       text,
        search_doc tsvector not null,
        primary key (show, song)
      );
      create index if not exists radio_songs_begins on radio_songs (show, begins desc, sortable desc);
      create index if not exists radio_songs_sortable on radio_songs (show, sortable);
      create index if not exists radio_songs_search on radio_songs using gin (search_doc);
      create table if not exists radio_song_intros (
        show       text not null,
        song       text not null,
        has_intro  boolean not null,
        checked_at bigint not null,
        primary key (show, song)
      );
      create table if not exists radio_song_frequencies (
        show text not null,
        song text not null,
        slug text not null,
        name text not null,
        primary key (show, song, slug),
        foreign key (show, song) references radio_songs (show, song) on delete cascade
      );
      create index if not exists radio_song_frequencies_slug on radio_song_frequencies (show, slug, song);
    `)
    const rows = (await this.sql.unsafe(
      "select value from radio_cache_meta where show = $1 and key = 'schema_version'",
      [this.show],
    )) as { value: string }[]
    const kept = rows[0]?.value
    if (kept !== pgSchemaVersion) {
      await this.sql.begin(async (tx) => {
        if (kept !== undefined) {
          await tx.unsafe('delete from radio_songs where show = $1', [this.show])
          await tx.unsafe("delete from radio_cache_meta where show = $1 and key = 'archive_version'", [this.show])
        }
        await tx.unsafe(
          `insert into radio_cache_meta (show, key, value) values ($1, 'schema_version', $2)
           on conflict (show, key) do update set value = excluded.value`,
          [this.show, pgSchemaVersion],
        )
      })
    }
  }

  async held(): Promise<Set<string>> {
    const rows = (await this.sql.unsafe('select song from radio_songs where show = $1', [this.show])) as { song: string }[]
    return new Set(rows.map(({ song }) => song))
  }

  async prune(keep: ReadonlySet<string>): Promise<number> {
    const rows = (await this.sql.unsafe('select song from radio_songs where show = $1', [this.show])) as { song: string }[]
    const drop = rows.map(({ song }) => song).filter((song) => !keep.has(song))
    if (!drop.length) return 0
    await this.sql.begin(async (tx) => {
      for (const song of drop) {
        await tx.unsafe('delete from radio_songs where show = $1 and song = $2', [this.show, song])
        await tx.unsafe('delete from radio_song_intros where show = $1 and song = $2', [this.show, song])
      }
    })
    return drop.length
  }

  async add(song: CachedSong): Promise<void> {
    await this.addBatch([song])
  }

  async addBatch(songs: readonly CachedSong[]): Promise<void> {
    if (!songs.length) return
    await this.sql.begin(async (tx) => {
      for (const song of songs) {
        await tx.unsafe(upsertSongSql, songParams(this.show, song))
        await tx.unsafe('delete from radio_song_frequencies where show = $1 and song = $2', [this.show, song.song])
        for (const f of song.frequencies ?? []) {
          await tx.unsafe(insertFreqSql, [this.show, song.song, f.slug, f.name])
        }
      }
    })
  }

  async fill(airings: readonly Airing[], session: (song: string) => Promise<Session | undefined>, few = 4): Promise<number> {
    const held = await this.held()
    const first = new Map<string, Airing>()
    for (const airing of airings) if (!held.has(airing.song) && !first.has(airing.song)) first.set(airing.song, airing)
    const missing = [...first.values()].reverse()
    let added = 0
    const batchSize = Math.max(few * 4, 20)
    const pending: CachedSong[] = []
    for (let i = 0; i < missing.length; i += few) {
      const fetched = await Promise.all(
        missing.slice(i, i + few).map(async (airing) => {
          const found = await session(airing.song).catch(() => undefined)
          return found ? cachedFrom(found, airing) : undefined
        }),
      )
      for (const item of fetched) if (item) pending.push(item)
      if (pending.length >= batchSize) {
        await this.addBatch(pending)
        added += pending.length
        pending.length = 0
      }
    }
    if (pending.length) {
      await this.addBatch(pending)
      added += pending.length
    }
    return added
  }

  async archiveVersion(): Promise<string | undefined> {
    const rows = (await this.sql.unsafe(
      "select value from radio_cache_meta where show = $1 and key = 'archive_version'",
      [this.show],
    )) as { value: string }[]
    return rows[0]?.value
  }

  async setArchiveVersion(version: string): Promise<void> {
    await this.sql.unsafe(
      `insert into radio_cache_meta (show, key, value) values ($1, 'archive_version', $2)
       on conflict (show, key) do update set value = excluded.value`,
      [this.show, version],
    )
  }

  async newest(limit: number): Promise<string[]> {
    const rows = (await this.sql.unsafe(
      'select song from radio_songs where show = $1 order by begins desc, sortable desc limit $2',
      [this.show, limit],
    )) as { song: string }[]
    return rows.map(({ song }) => song)
  }

  async renamed(
    worn: ReadonlySet<string> | Readonly<Record<string, string>>,
    session: (song: string) => Promise<Session | undefined>,
    few = 4,
  ): Promise<number> {
    let stale: { song: string; begins: number; seconds: number }[]
    if (worn instanceof Set) {
      const rows = (await this.sql.unsafe(
        'select song, begins, seconds from radio_songs where show = $1 and name is null',
        [this.show],
      )) as { song: string; begins: string | number; seconds: number }[]
      stale = rows
        .map((r) => ({ song: r.song, begins: Number(r.begins), seconds: Number(r.seconds) }))
        .filter(({ song }) => worn.has(song))
    } else {
      const slugBySong = new Map<string, string>()
      for (const [slug, song] of Object.entries(worn)) slugBySong.set(song, slug)
      const rows = (await this.sql.unsafe(
        'select song, begins, seconds, name, slug from radio_songs where show = $1',
        [this.show],
      )) as { song: string; begins: string | number; seconds: number; name: string | null; slug: string | null }[]
      stale = rows
        .filter(({ song, name, slug }) => {
          const expected = slugBySong.get(song)
          return expected !== undefined && (name === null || slug !== expected)
        })
        .map((r) => ({ song: r.song, begins: Number(r.begins), seconds: Number(r.seconds) }))
    }
    let updated = 0
    const pending: CachedSong[] = []
    for (let i = 0; i < stale.length; i += few) {
      const fetched = await Promise.all(
        stale.slice(i, i + few).map(async (held) => {
          const found = await session(held.song).catch(() => undefined)
          return found?.name ? cachedFrom(found, { song: held.song, begins: held.begins, seconds: found.seconds ?? held.seconds }) : undefined
        }),
      )
      for (const item of fetched) if (item) pending.push(item)
      if (pending.length >= 20) {
        await this.addBatch(pending)
        updated += pending.length
        pending.length = 0
      }
    }
    if (pending.length) {
      await this.addBatch(pending)
      updated += pending.length
    }
    return updated
  }

  async refresh(
    targetSongs: readonly string[] | undefined,
    session: (song: string) => Promise<Session | undefined>,
    few = 4,
  ): Promise<number> {
    const wanted = targetSongs ? new Set(targetSongs) : undefined
    const rows = (await this.sql.unsafe(
      'select song, begins, seconds from radio_songs where show = $1',
      [this.show],
    )) as { song: string; begins: string | number; seconds: number }[]
    const targets = rows
      .filter(({ song }) => !wanted || wanted.has(song))
      .map((r) => ({ song: r.song, begins: Number(r.begins), seconds: Number(r.seconds) }))
    let refreshed = 0
    const pending: CachedSong[] = []
    for (let i = 0; i < targets.length; i += few) {
      const fetched = await Promise.all(
        targets.slice(i, i + few).map(async (held) => {
          const found = await session(held.song).catch(() => undefined)
          return found ? cachedFrom(found, { song: held.song, begins: held.begins, seconds: found.seconds ?? held.seconds }) : undefined
        }),
      )
      for (const item of fetched) if (item) pending.push(item)
      if (pending.length >= 20) {
        await this.addBatch(pending)
        refreshed += pending.length
        pending.length = 0
      }
    }
    if (pending.length) {
      await this.addBatch(pending)
      refreshed += pending.length
    }
    return refreshed
  }

  async page(search: Search, offset: number, count: number, now = Date.now(), scope?: CacheScope): Promise<PageResult> {
    const params: (string | number)[] = [this.show]
    const where: string[] = ['show = $1']

    if (scope?.maxSong !== undefined) {
      if (scope.maxSong <= 0n) return { total: 0, offset, songs: [] }
      params.push(sortableSong(String(scope.maxSong)))
      where.push(`sortable <= $${params.length}`)
    } else {
      params.push(now)
      where.push(`begins <= $${params.length}`)
    }

    const pgQuery = pgSearchQueryOf(search.q)
    let tsParamIdx: number | undefined
    if (pgQuery) {
      params.push(pgQuery.tsquery)
      tsParamIdx = params.length
      where.push(`search_doc @@ to_tsquery('simple', $${tsParamIdx})`)
    }

    const whereSql = where.join(' and ')
    const countRows = (await this.sql.unsafe(`select count(*)::int as n from radio_songs where ${whereSql}`, params)) as {
      n: number
    }[]
    const total = Number(countRows[0]?.n ?? 0)
    if (total === 0 || count <= 0) return { total, offset, songs: [] }

    const rowParams = [...params]
    let orderSql = 'begins desc, sortable desc'
    if (pgQuery && tsParamIdx !== undefined) {
      const rankExpr = `ts_rank_cd('{0.1, 0.25, 0.5, 1.0}', search_doc, to_tsquery('simple', $${tsParamIdx}))`
      if (pgQuery.exactSong) {
        rowParams.push(pgQuery.exactSong)
        orderSql = `case when song = $${rowParams.length} then 0 else 1 end asc, ${rankExpr} desc, begins desc, sortable desc`
      } else {
        orderSql = `${rankExpr} desc, begins desc, sortable desc`
      }
    }
    rowParams.push(count)
    const limitIdx = rowParams.length
    rowParams.push(offset)
    const offsetIdx = rowParams.length

    const rows = (await this.sql.unsafe(
      `select song, begins, seconds, mood, name, slug from radio_songs where ${whereSql} order by ${orderSql} limit $${limitIdx} offset $${offsetIdx}`,
      rowParams,
    )) as {
      song: string
      begins: string | number
      seconds: number
      mood: string[] | string
      name: string | null
      slug: string | null
    }[]

    const markLive = scope?.live ?? scope?.maxSong === undefined
    return {
      total,
      offset,
      songs: rows.map((row) => {
        const airing = { song: row.song, begins: Number(row.begins), seconds: Number(row.seconds) }
        const mood = Array.isArray(row.mood) ? row.mood : (JSON.parse(row.mood) as string[])
        return {
          ...airing,
          on: markLive ? airing.begins <= now && endOf(airing) > now : false,
          mood,
          ...(row.slug ? { name: row.name ?? undefined, slug: row.slug } : {}),
        }
      }),
    }
  }

  async introStates(): Promise<Map<string, IntroCheck>> {
    const rows = (await this.sql.unsafe(
      'select song, has_intro, checked_at from radio_song_intros where show = $1',
      [this.show],
    )) as { song: string; has_intro: boolean; checked_at: string | number }[]
    const out = new Map<string, IntroCheck>()
    for (const r of rows) out.set(r.song, { song: r.song, hasIntro: Boolean(r.has_intro), checkedAt: Number(r.checked_at) })
    return out
  }

  async recordIntroChecks(checks: readonly IntroCheck[]): Promise<void> {
    if (!checks.length) return
    await this.sql.begin(async (tx) => {
      for (const c of checks) {
        await tx.unsafe(upsertIntroSql, [this.show, c.song, c.hasIntro, c.checkedAt])
      }
    })
  }

  async frequencies(now = Date.now(), scope?: CacheScope, minSongs = MIN_FREQUENCY_SONGS): Promise<FrequencyInfo[]> {
    const params: (string | number)[] = [this.show]
    let visSql: string
    if (scope?.maxSong !== undefined) {
      if (scope.maxSong <= 0n) return []
      params.push(sortableSong(String(scope.maxSong)))
      visSql = `s.sortable <= $${params.length}`
    } else {
      params.push(now)
      visSql = `s.begins <= $${params.length}`
    }
    params.push(minSongs)
    const minIdx = params.length
    const rows = (await this.sql.unsafe(
      `select f.slug as slug,
              count(*)::int as n,
              substr(max(lpad(s.begins::text, 20, '0') || '|' || f.name), 22) as name
       from radio_song_frequencies f
       join radio_songs s on s.show = f.show and s.song = f.song
       where f.show = $1 and ${visSql}
       group by f.slug
       having count(*) >= $${minIdx}
       order by n desc, f.slug asc`,
      params,
    )) as { slug: string; n: number; name: string }[]
    return rows.map((r) => ({ slug: r.slug, name: r.name, count: Number(r.n) }))
  }

  async bySongs(songs: readonly string[]): Promise<Map<string, SongSummary>> {
    const unique = [...new Set(songs)]
    const out = new Map<string, SongSummary>()
    if (!unique.length) return out
    const placeholders = unique.map((_, i) => `$${i + 2}`).join(', ')
    const rows = (await this.sql.unsafe(
      `select song, seconds, name, slug from radio_songs where show = $1 and song in (${placeholders})`,
      [this.show, ...unique],
    )) as { song: string; seconds: number; name: string | null; slug: string | null }[]
    for (const r of rows) {
      out.set(r.song, {
        song: r.song,
        seconds: Number(r.seconds),
        ...(r.name ? { name: r.name } : {}),
        ...(r.slug ? { slug: r.slug } : {}),
      })
    }
    return out
  }

  async frequencySongs(slug: string, now = Date.now(), scope?: CacheScope): Promise<FrequencyCandidate[]> {
    const params: (string | number)[] = [this.show, slug]
    let visSql: string
    if (scope?.maxSong !== undefined) {
      if (scope.maxSong <= 0n) return []
      params.push(sortableSong(String(scope.maxSong)))
      visSql = `s.sortable <= $${params.length}`
    } else {
      params.push(now)
      visSql = `s.begins <= $${params.length}`
    }
    const rows = (await this.sql.unsafe(
      `select s.song as song, s.seconds as seconds
       from radio_song_frequencies f
       join radio_songs s on s.show = f.show and s.song = f.song
       where f.show = $1 and f.slug = $2 and ${visSql}
       order by s.sortable asc`,
      params,
    )) as { song: string; seconds: number }[]
    return rows.map((r) => ({ song: r.song, seconds: Number(r.seconds) }))
  }

  async close(): Promise<void> {
    await this.sql.close()
  }
}
