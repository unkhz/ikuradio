// Rebuildable local SQLite cache for Studio, Intro, Rewind, and Heart (plan
// "Rebuildable Indexes & Scaling Radio and Studio", Phase 3).
//
// The Archive (object storage) remains the sole durable source of truth. This
// cache keeps a lightweight local index of known Sessions, worn slugs, intro
// presence, and already-shelved closed diary books so steady-state runs make
// zero `ListObjectsV2` scans, zero redundant `names.json` downloads, and zero
// closed-diary `HEAD` loops. Deleting the file triggers a clean re-hydration.

import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { paths, type ArchiveStore } from 'archive'

export const studioCacheSchemaVersion = 1

/** Padded Song number so numbers of any length sort numerically as text. */
const sortable = (song: string) => `${String(song.length).padStart(4, '0')}:${song}`

export type CacheArchiveSource = Pick<ArchiveStore, 'kept' | 'names' | 'index'>

export type ReconcileResult = 'hydrated' | 'rehydrated' | 'merged' | 'fresh'

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

async function headEtag(baseUrl: string, path: string, doFetch: FetchLike): Promise<string | undefined> {
  try {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
    const res = await doFetch(new URL(path, base), {
      method: 'HEAD',
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return undefined
    return res.headers.get('etag') ?? undefined
  } catch {
    return undefined
  }
}

export class StudioCache {
  readonly db: Database

  constructor(file = ':memory:') {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new Database(file, { create: true, strict: true })
    this.db.exec('pragma journal_mode = wal;')
    this.prepare()
  }

  private prepare() {
    const { user_version: kept } = this.db.query('pragma user_version').get() as { user_version: number }
    if (kept === studioCacheSchemaVersion) return
    this.db.transaction(() => {
      this.db.exec(`
        drop table if exists meta;
        drop table if exists songs;
        drop table if exists shelved_books;
        create table meta (
          key   text primary key,
          value text not null
        );
        create table songs (
          song        text primary key,
          sortable    text not null,
          slug        text,
          has_session integer not null,
          has_intro   integer not null
        );
        create index songs_intro on songs (has_session, has_intro, sortable desc);
        create index songs_slug on songs (slug) where slug is not null;
        create table shelved_books (
          book text primary key
        );
        pragma user_version = ${studioCacheSchemaVersion};
      `)
    })()
  }

  private getMeta(key: string): string | undefined {
    const row = this.db.query('select value from meta where key = ?').get(key) as { value: string } | null
    return row?.value
  }

  private setMeta(key: string, value: string | undefined) {
    if (value === undefined) {
      this.db.query('delete from meta where key = ?').run(key)
    } else {
      this.db
        .query('insert into meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value')
        .run(key, value)
    }
  }

  /** Whether this cache has been hydrated from the Archive at least once. */
  isHydrated(): boolean {
    return this.getMeta('hydrated_at') !== undefined
  }

  /**
   * Full one-time hydration from the Archive: lists `sessions/` and `diary/books/`
   * once, reads `names.json` once, captures current `index.json`/`version.json`
   * ETags, and populates all local tables in one transaction.
   */
  async hydrateFromArchive(
    store: CacheArchiveSource,
    { archiveUrl, fetch: doFetch = fetch }: { archiveUrl?: string; fetch?: FetchLike } = {},
  ): Promise<{ songs: number; intros: number; books: number }> {
    const [sessionKeys, wornNames, diaryKeys, indexEtag, versionEtag] = await Promise.all([
      store.kept('sessions/'),
      store.names().catch(() => ({}) as Record<string, string>),
      store.kept(paths.diaryShelf).catch(() => [] as string[]),
      archiveUrl ? headEtag(archiveUrl, paths.index, doFetch) : Promise.resolve(undefined),
      archiveUrl ? headEtag(archiveUrl, paths.version, doFetch) : Promise.resolve(undefined),
    ])

    const sessions = new Set<string>()
    const intros = new Set<string>()
    for (const key of sessionKeys) {
      const mSession = /^sessions\/(\d+)\.json$/.exec(key)
      if (mSession?.[1]) sessions.add(mSession[1])
      const mIntro = /^sessions\/intro-(\d+)\.json$/.exec(key)
      if (mIntro?.[1]) intros.add(mIntro[1])
    }

    const slugBySong = new Map<string, string>()
    for (const [slug, song] of Object.entries(wornNames)) slugBySong.set(song, slug)

    const allSongs = new Set<string>([...sessions, ...intros])
    const books = diaryKeys.map((k) => basename(k)).filter(Boolean)

    this.db.transaction(() => {
      this.db.exec('delete from songs; delete from shelved_books;')
      const insertSong = this.db.query(
        'insert into songs (song, sortable, slug, has_session, has_intro) values (?, ?, ?, ?, ?)',
      )
      for (const song of allSongs) {
        insertSong.run(song, sortable(song), slugBySong.get(song) ?? null, sessions.has(song) ? 1 : 0, intros.has(song) ? 1 : 0)
      }
      const insertBook = this.db.query('insert or ignore into shelved_books (book) values (?)')
      for (const book of books) insertBook.run(book)
      this.setMeta('hydrated_at', String(Date.now()))
      this.setMeta('index_etag', indexEtag)
      this.setMeta('version_etag', versionEtag)
    })()

    return { songs: sessions.size, intros: intros.size, books: books.length }
  }

  /**
   * Ensures the local cache is up to date with the Archive using cheap `HEAD` ETag
   * checks when `archiveUrl` is available:
   * - Never hydrated → full hydration (`'hydrated'`).
   * - `version.json` ETag changed (external rewind/rewrite) → full re-hydration (`'rehydrated'`).
   * - `index.json` ETag changed (external publish) → incremental merge of `index.json` + `names.json` (`'merged'`).
   * - Both ETags match → zero list calls, zero manifest downloads (`'fresh'`).
   */
  async reconcile(
    store: CacheArchiveSource,
    { archiveUrl, fetch: doFetch = fetch }: { archiveUrl?: string; fetch?: FetchLike } = {},
  ): Promise<ReconcileResult> {
    if (!this.isHydrated()) {
      await this.hydrateFromArchive(store, { archiveUrl, fetch: doFetch })
      return 'hydrated'
    }
    if (!archiveUrl) return 'fresh'

    const [versionEtag, indexEtag] = await Promise.all([
      headEtag(archiveUrl, paths.version, doFetch),
      headEtag(archiveUrl, paths.index, doFetch),
    ])

    const savedVersion = this.getMeta('version_etag')
    if (versionEtag !== undefined && versionEtag !== savedVersion) {
      await this.hydrateFromArchive(store, { archiveUrl, fetch: doFetch })
      return 'rehydrated'
    }

    const savedIndex = this.getMeta('index_etag')
    if (indexEtag !== undefined && indexEtag !== savedIndex) {
      const [{ songs }, wornNames] = await Promise.all([
        store.index(),
        store.names().catch(() => ({}) as Record<string, string>),
      ])
      const slugBySong = new Map<string, string>()
      for (const [slug, song] of Object.entries(wornNames)) slugBySong.set(song, slug)
      const upsert = this.db.query(`
        insert into songs (song, sortable, slug, has_session, has_intro)
        values (?, ?, ?, 1, 0)
        on conflict(song) do update set
          has_session = 1,
          slug = coalesce(excluded.slug, songs.slug)
      `)
      this.db.transaction(() => {
        for (const song of songs) upsert.run(song, sortable(song), slugBySong.get(song) ?? null)
        this.setMeta('index_etag', indexEtag)
        if (versionEtag !== undefined) this.setMeta('version_etag', versionEtag)
      })()
      return 'merged'
    }

    return 'fresh'
  }

  /** Refreshes stored `index.json` and `version.json` ETags right after a local write so the next run stays `'fresh'`. */
  async refreshEtags(archiveUrl?: string, doFetch: FetchLike = fetch): Promise<void> {
    if (!archiveUrl) return
    const [indexEtag, versionEtag] = await Promise.all([
      headEtag(archiveUrl, paths.index, doFetch),
      headEtag(archiveUrl, paths.version, doFetch),
    ])
    this.db.transaction(() => {
      if (indexEtag !== undefined) this.setMeta('index_etag', indexEtag)
      if (versionEtag !== undefined) this.setMeta('version_etag', versionEtag)
    })()
  }

  /** Songs that have aired (`<= playing`) and have no intro recorded yet, newest first. Zero network calls. */
  unintroduced(playing: string): string[] {
    const rows = this.db
      .query(
        'select song from songs where has_session = 1 and has_intro = 0 and sortable <= ? order by sortable desc',
      )
      .all(sortable(playing)) as { song: string }[]
    return rows.map(({ song }) => song)
  }

  /** Taken `{ [slug]: song }` map equivalent to `names.json`. Zero network calls. */
  takenNames(): Record<string, string> {
    const rows = this.db.query('select song, slug from songs where slug is not null').all() as {
      song: string
      slug: string
    }[]
    const out: Record<string, string> = {}
    for (const { song, slug } of rows) out[slug] = song
    return out
  }

  /** All Songs with a Session in ascending numeric order. Zero network calls. */
  songsList(): string[] {
    return (
      this.db.query('select song from songs where has_session = 1 order by sortable asc').all() as { song: string }[]
    ).map(({ song }) => song)
  }

  /** Newest Song number with a Session, if any. */
  newestSong(): string | undefined {
    const row = this.db
      .query('select song from songs where has_session = 1 order by sortable desc limit 1')
      .get() as { song: string } | null
    return row?.song
  }

  /** Records a newly published or replaced Session locally (preserving `has_intro` if untouched). */
  recordSession(song: string, slug?: string) {
    this.db.transaction(() => {
      if (slug) {
        // Ensure no other stale row keeps an outdated duplicate slug for the same Song
        this.db.query('update songs set slug = null where song = ? and slug != ?').run(song, slug)
      }
      this.db
        .query(`
          insert into songs (song, sortable, slug, has_session, has_intro)
          values (?, ?, ?, 1, 0)
          on conflict(song) do update set
            has_session = 1,
            slug = coalesce(excluded.slug, songs.slug)
        `)
        .run(song, sortable(song), slug ?? null)
    })()
  }

  /** Marks a Song as having its intro (either newly generated or embedded in a legacy Session). */
  recordIntro(song: string) {
    this.db
      .query(`
        insert into songs (song, sortable, slug, has_session, has_intro)
        values (?, ?, null, 1, 1)
        on conflict(song) do update set has_intro = 1
      `)
      .run(song, sortable(song))
  }

  /** Removes rewound Songs from the local cache. */
  removeSongs(songs: readonly string[]) {
    if (!songs.length) return
    const del = this.db.query('delete from songs where song = ?')
    this.db.transaction(() => {
      for (const song of songs) del.run(song)
    })()
  }

  /** Set of closed diary book filenames already confirmed shelved in the Archive. */
  shelvedBooks(): Set<string> {
    return new Set(
      (this.db.query('select book from shelved_books').all() as { book: string }[]).map(({ book }) => book),
    )
  }

  /** Records a closed diary book filename as already shelved in the Archive. */
  markBookShelved(book: string) {
    this.db.query('insert or ignore into shelved_books (book) values (?)').run(book)
  }

  close() {
    this.db.close()
  }
}
