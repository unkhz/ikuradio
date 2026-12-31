// The Songs received, kept where they can be searched (plan "Searching the
// Songs received"). The Archive is the truth about what a Song is, and the
// Tactus about when it aired; this is only what the list and its search
// need of them: a Song's weather, its mode and tempo, its band and choir,
// and the ways it was heard. It is a SQLite file on a volume that lives and
// dies with the Radio's pod, filled again from the Archive and the Tactus
// every time the Radio wakes, and the song never waits for it. A change of
// its shape is not migrated: the tables are dropped and filled again.

import { Database } from 'bun:sqlite'
import { slugOf, type Session } from 'archive'
import { arrangementName, motifOf, musicianismOf, patternOf } from './speaks.js'
import { endOf, type Airing } from './tactus.js'
import type { IntroCheck, PageResult, SongStore, SongSummary } from './store.js'
import { frequenciesOf, MIN_FREQUENCY_SONGS, type FrequencyCandidate, type FrequencyInfo, type FrequencyTag } from './frequencies.js'

/** The shape of the tables; when it changes, they are dropped and filled again. */
export const schemaVersion = 7

/** A Song as the list shows it and the search finds it. */
export type CachedSong = {
  song: string
  /** When it first aired, in milliseconds since the epoch. */
  begins: number
  /** How long it lasted, as aired. */
  seconds: number
  mode: string
  tempo: number
  mood: string[]
  /** The Arrangement slug (`the-song` for older Songs before Arrangements were recorded). */
  arrangement: string
  /** The Arrangement's human title (`The Song as it always was`, `The Long Breath`, …). */
  arrangementTitle: string
  /** The name the mind gave it, punctuation and all. */
  name?: string
  /** The slug its name makes: the words of the Song's only link. */
  slug?: string
  sound?: string
  choir?: string
  /** What the mind thought of the Song, if kept. */
  thought?: string
  /** Non-default Tracks active in the Song (`drone`, `pulse`, …), if any. */
  tracks?: string[]
  /** Distinct part types and tempo cues (`free time`, extra tempi), for metadata search. */
  meta?: string
  perspectives: { slug: string; title: string; variant?: string }[]
  /** Causal Frequency tags derived from structured Session properties and Mood inputs (never name/thought/lyrics). */
  frequencies?: FrequencyTag[]
}

/** What the search asks for: a free-text metadata query `q`. */
export type Search = { q?: string }

/** Optional visibility scope: when `maxSong` is set, only Songs `1..maxSong` are visible (`live: true` keeps `on` status for live Shows). */
export type CacheScope = { maxSong?: bigint; live?: boolean }

/**
 * Column relevance weights for SQLite FTS5 `bm25(songs_fts, ...)` across Song metadata
 * (ordered to match `songs_fts` columns: song, name, mood, sound, arrangement, mode,
 * perspectives, choir, meta, thought). Lyrics are deliberately excluded.
 */
export const ftsWeights = [20, 12, 8, 7, 6, 5, 4.5, 3.5, 3, 2] as const

/** Canonical search fields addressable via `key:value` syntax in free-text search. */
export type SearchField =
  | 'song'
  | 'name'
  | 'mood'
  | 'music'
  | 'arrangement'
  | 'mode'
  | 'heard'
  | 'choir'
  | 'meta'
  | 'thought'

/** Maps both official domain terms and friendly aliases to canonical search fields. */
export const searchFieldAliases: Record<string, SearchField> = {
  song: 'song',
  num: 'song',
  number: 'song',
  name: 'name',
  title: 'name',
  mood: 'mood',
  weather: 'mood',
  music: 'music',
  musicianism: 'music',
  sound: 'music',
  band: 'music',
  arrangement: 'arrangement',
  arr: 'arrangement',
  form: 'arrangement',
  mode: 'mode',
  scale: 'mode',
  heard: 'heard',
  perspective: 'heard',
  perspectives: 'heard',
  choir: 'choir',
  singer: 'choir',
  singers: 'choir',
  voice: 'choir',
  voices: 'choir',
  meta: 'meta',
  pattern: 'meta',
  motif: 'meta',
  track: 'meta',
  tracks: 'meta',
  tempo: 'meta',
  bpm: 'meta',
  lang: 'meta',
  language: 'meta',
  thought: 'thought',
  thoughts: 'thought',
}

const ftsColumnExpr: Record<SearchField, string> = {
  song: 'song',
  name: 'name',
  mood: 'mood',
  music: '{sound meta}',
  arrangement: 'arrangement',
  mode: 'mode',
  heard: 'perspectives',
  choir: 'choir',
  meta: 'meta',
  thought: 'thought',
}

/** One AND-ed clause of a parsed search query, with one or more comma-separated OR values. */
export type SearchClause = {
  field?: SearchField
  values: { text: string; phrase: boolean }[]
}

/** Structured search AST shared by FTS5, PostgreSQL GIN, and in-memory preview matching. */
export type ParsedSearch = {
  clauses: SearchClause[]
  exactSong?: string
}

const cleanPhrase = (raw: string) =>
  raw
    .replace(/[^\p{L}\p{N}\s'-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const cleanBareParts = (raw: string) =>
  raw
    .split(/[^\p{L}\p{N}'-]+/u)
    .map((part) => part.replace(/^['-]+|['-]+$/g, ''))
    .filter(Boolean)

/**
 * Parses a listener's free-text query into structured clauses supporting:
 * - Plain words and quoted phrases (`"long breath" dorian`)
 * - Inclusive `key:value` filters with official + friendly aliases (`heard:finnish`, `choir:tessa`, `music:concrete`, `arr:"long breath"`, `weather:snow`)
 * - Comma-separated OR lists within a key (`mode:dorian,aeolian`, `heard:"chorus coming home",finnish`)
 * - Formatted Song numbers (`2,014` → exactSong `2014`)
 * Unknown prefixes (like `2:30`) fall back safely to plain text and never throw.
 */
export function parseSearchQuery(raw?: string): ParsedSearch | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim().slice(0, 160)
  if (!trimmed) return undefined

  const clauses: SearchClause[] = []
  let i = 0
  const n = trimmed.length

  const readQuoted = (): string => {
    i++ // skip opening quote
    let out = ''
    while (i < n && trimmed[i] !== '"') out += trimmed[i++]
    if (i < n && trimmed[i] === '"') i++
    return cleanPhrase(out)
  }

  while (i < n && clauses.length < 12) {
    while (i < n && /\s/.test(trimmed[i]!)) i++
    if (i >= n) break

    if (trimmed[i] === '"') {
      const cleaned = readQuoted()
      if (cleaned) clauses.push({ values: [{ text: cleaned, phrase: true }] })
      continue
    }

    // Check for `key:` prefix matching a known official or friendly alias
    const rest = trimmed.slice(i)
    const keyMatch = rest.match(/^([a-zA-Z]+):/)
    const field = keyMatch ? searchFieldAliases[keyMatch[1]!.toLowerCase()] : undefined
    if (keyMatch && field) {
      i += keyMatch[0].length
      const values: { text: string; phrase: boolean }[] = []
      while (i < n && !/\s/.test(trimmed[i]!) && values.length < 12) {
        if (trimmed[i] === ',') {
          i++
          continue
        }
        if (trimmed[i] === '"') {
          const cleaned = readQuoted()
          if (cleaned) values.push({ text: cleaned, phrase: true })
        } else {
          let token = ''
          while (i < n && trimmed[i] !== ',' && !/\s/.test(trimmed[i]!)) token += trimmed[i++]
          if (field === 'song' && /^\d[\d]*$/.test(token)) {
            values.push({ text: token, phrase: false })
          } else {
            const parts = cleanBareParts(token)
            if (parts.length === 1) values.push({ text: parts[0]!, phrase: false })
            else if (parts.length > 1) values.push({ text: parts.join(' '), phrase: true })
          }
        }
        if (i < n && trimmed[i] === ',') i++
        else break
      }
      if (values.length > 0) clauses.push({ field, values })
      continue
    }

    // Plain bare token (or unknown `foo:bar` fallback)
    let bare = ''
    while (i < n && !/\s/.test(trimmed[i]!)) bare += trimmed[i++]
    if (/^\d[\d,]*$/.test(bare)) {
      const digits = bare.replace(/,/g, '')
      if (digits) clauses.push({ values: [{ text: digits, phrase: false }] })
      continue
    }
    for (const part of cleanBareParts(bare)) {
      if (clauses.length >= 12) break
      clauses.push({ values: [{ text: part, phrase: false }] })
    }
  }

  if (clauses.length === 0) return undefined
  const digitsOnly = trimmed.replace(/,/g, '')
  let exactSong = /^\d{1,400}$/.test(digitsOnly) ? digitsOnly : undefined
  if (
    !exactSong &&
    clauses.length === 1 &&
    clauses[0]!.field === 'song' &&
    clauses[0]!.values.length === 1 &&
    /^\d{1,400}$/.test(clauses[0]!.values[0]!.text)
  ) {
    exactSong = clauses[0]!.values[0]!.text
  }
  return { clauses, ...(exactSong ? { exactSong } : {}) }
}

/**
 * Turns a listener's free-text query into a safe SQLite FTS5 `MATCH` expression,
 * supporting `key:value` column filters, comma-separated OR lists, quoted phrases,
 * prefix matching, formatted Song numbers, and multi-term AND semantics.
 */
export function ftsQueryOf(raw?: string): { match: string; exactSong?: string } | undefined {
  const parsed = parseSearchQuery(raw)
  if (!parsed) return undefined
  const formatVal = ({ text, phrase }: { text: string; phrase: boolean }) =>
    phrase ? `"${text}"` : text.length >= 2 ? `"${text}"*` : `"${text}"`
  const parts = parsed.clauses.map(({ field, values }) => {
    if (!field) return formatVal(values[0]!)
    const col = ftsColumnExpr[field]
    const exprs = values.map((v) => `${col} : ${formatVal(v)}`)
    return exprs.length === 1 ? exprs[0]! : `(${exprs.join(' OR ')})`
  })
  return { match: parts.join(' '), ...(parsed.exactSong ? { exactSong: parsed.exactSong } : {}) }
}

/** How music names each mode. */
const modeNames: Record<string, string> = {
  ionian: 'Ionian',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  aeolian: 'Aeolian',
  locrian: 'Locrian',
  harmonic: 'Harmonic minor',
  melodic: 'Melodic minor',
  'phrygian-dominant': 'Phrygian dominant',
  'hungarian-minor': 'Hungarian minor',
  'lydian-dominant': 'Lydian dominant',
  'major-pentatonic': 'Major pentatonic',
  'minor-pentatonic': 'Minor pentatonic',
  hirajoshi: 'Hirajoshi',
  blues: 'Blues',
  'major-blues': 'Major blues',
  'whole-tone': 'Whole-tone',
  octatonic: 'Octatonic',
  chromatic: 'Chromatic',
}

/** A mode's name as music says it; one the song learns later is named as it is written, capitalized. */
export const modeName = (mode: string) => modeNames[mode] ?? mode.charAt(0).toUpperCase() + mode.slice(1)

/** Summarizes a Session's tempo variations, language, musicianism, per-part patterns/motifs, active tracks, and part kinds into searchable metadata words. */
function metaOf(session: Session): string {
  const tokens = new Set<string>()
  const lang = (session.lang ?? '').trim().toLowerCase()
  if (lang === 'fi') {
    tokens.add('fi')
    tokens.add('finnish')
  } else if (lang === 'es') {
    tokens.add('es')
    tokens.add('spanish')
  } else if (lang) {
    tokens.add(lang)
  } else {
    tokens.add('en')
    tokens.add('english')
  }
  tokens.add(musicianismOf(session.perspectives, session.musicianism).strategy)
  const allParts = (session.iterations ?? []).flatMap((it) => it.parts ?? [])
  const resolvedPattern = patternOf(session.perspectives, session.pattern, allParts).pattern
  const resolvedMotif = motifOf(session.perspectives, session.motif, allParts).motif
  if (resolvedPattern !== 'free' && !resolvedPattern.includes('→')) tokens.add(resolvedPattern)
  if (resolvedMotif !== 'free' && !resolvedMotif.includes('→')) tokens.add(resolvedMotif)
  const baseTempo = Math.round(session.tempo)
  if (Number.isFinite(baseTempo) && baseTempo > 0) tokens.add(`${baseTempo} bpm`)
  for (const track of session.tracks ?? []) tokens.add(track)
  for (const part of allParts) {
    tokens.add(part.type)
    if (part.tempo === null) tokens.add('free time')
    else if (typeof part.tempo === 'number' && Number.isFinite(part.tempo)) tokens.add(`${Math.round(part.tempo)} bpm`)
    if (part.mode) {
      tokens.add(part.mode)
      tokens.add(modeName(part.mode))
    }
    if (part.pattern && part.pattern !== 'free') tokens.add(part.pattern)
    if (part.motif && part.motif !== 'free') tokens.add(part.motif)
  }
  return [...tokens].join(' ')
}

/** Combines a Session's choir description with explicit singer names/ids so `choir:tessa` works reliably. */
function choirOf(session: Session): string | undefined {
  const parts: string[] = []
  if (session.choir) parts.push(session.choir)
  const seen = new Set(parts.map((p) => p.toLowerCase()))
  for (const s of session.singers ?? []) {
    for (const label of [s.name, s.id]) {
      const cleaned = label?.trim()
      if (!cleaned) continue
      const low = cleaned.toLowerCase()
      if (!seen.has(low) && !(session.choir?.toLowerCase().includes(low))) {
        seen.add(low)
        parts.push(cleaned)
      }
    }
  }
  return parts.length ? parts.join(' ') : undefined
}

/** A Song as the cache keeps it, from its Session and its airing. */
export function cachedFrom(session: Session, airing: Airing): CachedSong {
  const arrangement = session.arrangement ?? 'the-song'
  const arrangementTitle = arrangementName(session.arrangement, session.arrangementTitle)
  const meta = metaOf(session)
  const choir = choirOf(session)
  return {
    song: airing.song,
    begins: airing.begins,
    seconds: airing.seconds,
    mode: session.mode,
    tempo: Math.round(session.tempo),
    mood: session.mood ?? [],
    arrangement,
    arrangementTitle,
    ...(session.name ? { name: session.name, slug: slugOf(session.name) } : {}),
    ...(session.sound ? { sound: session.sound } : {}),
    ...(choir ? { choir } : {}),
    ...(session.thought ? { thought: session.thought } : {}),
    ...(session.tracks?.length ? { tracks: session.tracks } : {}),
    ...(meta ? { meta } : {}),
    perspectives: (session.perspectives ?? []).map(({ slug, title, variant }) => ({ slug, title, ...(variant ? { variant } : {}) })),
    frequencies: frequenciesOf(session),
  }
}

/** A Song number, padded so that numbers of any length sort as numbers do: by length, then by digits. */
const sortable = (song: string) => `${String(song.length).padStart(4, '0')}:${song}`

export class SongCache implements SongStore {
  readonly db: Database

  /** `file` is where the cache is kept; `:memory:` keeps it in memory only. */
  constructor(file = ':memory:') {
    this.db = new Database(file, { create: true, strict: true })
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on;')
  }

  /** Makes the tables, or, when their shape has changed, drops and makes them again. */
  async prepare() {
    const { user_version: kept } = this.db.query('pragma user_version').get() as { user_version: number }
    if (kept === schemaVersion) {
      this.db.exec(`
        create table if not exists cache_meta (key text primary key, value text not null);
        create table if not exists song_intros (song text primary key, has_intro integer not null, checked_at integer not null);
      `)
      return
    }
    this.db.transaction(() => {
      this.db.exec(`
        drop table if exists cache_meta;
        drop table if exists songs_fts;
        drop table if exists song_perspectives;
        drop table if exists song_frequencies;
        drop table if exists songs;
        create table cache_meta (
          key text primary key,
          value text not null
        );
        create table songs (
          song text primary key,
          sortable text not null,
          begins integer not null,
          seconds real not null,
          mood text not null,
          name text,
          slug text
        );
        create index songs_begins on songs (begins desc, sortable desc);
        create index songs_sortable on songs (sortable);
        create table song_frequencies (
          song text not null references songs (song) on delete cascade,
          slug text not null,
          name text not null,
          primary key (song, slug)
        );
        create index song_frequencies_slug on song_frequencies (slug, song);
        create virtual table songs_fts using fts5(
          song,
          name,
          mood,
          sound,
          arrangement,
          mode,
          perspectives,
          choir,
          meta,
          thought,
          tokenize='porter unicode61 remove_diacritics 2'
        );
        create table if not exists song_intros (
          song text primary key,
          has_intro integer not null,
          checked_at integer not null
        );
        pragma user_version = ${schemaVersion};
      `)
    })()
  }

  /** The Songs it holds. */
  async held(): Promise<Set<string>> {
    return new Set((this.db.query('select song from songs').all() as { song: string }[]).map(({ song }) => song))
  }

  /** Drops Songs that are no longer listed in the Archive (e.g. an unrevealed Song rewound to be remade). */
  async prune(keep: ReadonlySet<string>): Promise<number> {
    const rows = this.db.query('select rowid, song from songs').all() as { rowid: number; song: string }[]
    const drop = rows.filter(({ song }) => !keep.has(song))
    if (!drop.length) return 0
    this.db.transaction(() => {
      for (const { rowid, song } of drop) {
        this.db.query('delete from songs_fts where rowid = ?').run(rowid)
        this.db.query('delete from songs where song = ?').run(song)
        this.db.query('delete from song_intros where song = ?').run(song)
      }
    })()
    return drop.length
  }

  private upsertOne(song: CachedSong) {
    const existing = this.db.query('select rowid from songs where song = ?').get(song.song) as { rowid: number } | null
    if (existing) {
      this.db.query('delete from songs_fts where rowid = ?').run(existing.rowid)
      this.db.query('delete from songs where song = ?').run(song.song)
    }
    const inserted = this.db
      .query(
        `insert into songs (song, sortable, begins, seconds, mood, name, slug)
         values (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        song.song,
        sortable(song.song),
        song.begins,
        song.seconds,
        JSON.stringify(song.mood),
        song.name ?? null,
        song.slug ?? null,
      )
    const perspectiveText = song.perspectives.length
      ? song.perspectives.map(({ title, variant, slug }) => [title, variant, slug].filter(Boolean).join(' ')).join(' ')
      : 'plainly'
    const modeText = song.mode ? `${song.mode} ${modeName(song.mode)}` : ''
    const arrangementText = `${song.arrangementTitle} ${song.arrangement}`
    this.db
      .query(
        `insert into songs_fts (rowid, song, name, mood, sound, arrangement, mode, perspectives, choir, meta, thought)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        inserted.lastInsertRowid,
        song.song,
        song.name ?? '',
        song.mood.join(' '),
        song.sound ?? '',
        arrangementText,
        modeText,
        perspectiveText,
        song.choir ?? '',
        song.meta ?? `${song.tempo} bpm`,
        song.thought ?? '',
      )
    if (song.frequencies?.length) {
      const insertFreq = this.db.query('insert or ignore into song_frequencies (song, slug, name) values (?, ?, ?)')
      for (const f of song.frequencies) insertFreq.run(song.song, f.slug, f.name)
    }
  }

  /** Keeps a Song, or keeps it again as it is now. */
  async add(song: CachedSong) {
    this.db.transaction(() => this.upsertOne(song))()
  }

  /** Keeps a batch of Songs in a single SQLite transaction. */
  async addBatch(songs: readonly CachedSong[]) {
    if (!songs.length) return
    this.db.transaction(() => {
      for (const song of songs) this.upsertOne(song)
    })()
  }

  /**
   * Fills in every Song the Tactus has announced that the cache does not
   * hold, reading each one's Session, `few` at a time, and committing in batches.
   * A Song whose Session cannot be read now is tried again next time. Returns how many it added.
   */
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

  /** The Archive version stamp last synced into this cache DB, if any. */
  async archiveVersion(): Promise<string | undefined> {
    const row = this.db.query("select value from cache_meta where key = 'archive_version'").get() as { value: string } | null
    return row?.value
  }

  /** Records the Archive version stamp last synced into this cache DB. */
  async setArchiveVersion(version: string) {
    this.db
      .query("insert into cache_meta (key, value) values ('archive_version', ?) on conflict(key) do update set value = excluded.value")
      .run(version)
  }

  /** The newest `limit` Song numbers held in the cache. */
  async newest(limit: number): Promise<string[]> {
    return (
      this.db.query('select song from songs order by begins desc, sortable desc limit ?').all(limit) as { song: string }[]
    ).map(({ song }) => song)
  }

  /**
   * The Songs it holds without a name (or whose slug changed in `names.json` after a rewrite),
   * read again as they are now and replaced in the cache. `worn` may be a Set of named Song numbers
   * or the Archive's `{ [slug]: song }` map from `names.json`. Returns how many it updated.
   */
  async renamed(
    worn: ReadonlySet<string> | Readonly<Record<string, string>>,
    session: (song: string) => Promise<Session | undefined>,
    few = 4,
  ): Promise<number> {
    let stale: { song: string; begins: number; seconds: number }[]
    if (worn instanceof Set) {
      stale = (
        this.db.query('select song, begins, seconds from songs where name is null').all() as {
          song: string
          begins: number
          seconds: number
        }[]
      ).filter(({ song }) => worn.has(song))
    } else {
      const slugBySong = new Map<string, string>()
      for (const [slug, song] of Object.entries(worn)) slugBySong.set(song, slug)
      stale = (
        this.db.query('select song, begins, seconds, name, slug from songs').all() as {
          song: string
          begins: number
          seconds: number
          name: string | null
          slug: string | null
        }[]
      ).filter(({ song, name, slug }) => {
        const expected = slugBySong.get(song)
        return expected !== undefined && (name === null || slug !== expected)
      })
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

  /**
   * Refreshes already-cached Songs from the Archive (e.g. after `version.json` changes when a Song
   * is rewritten). Pass specific `songs` to refresh only those, or `undefined` to refresh all held.
   */
  async refresh(
    targetSongs: readonly string[] | undefined,
    session: (song: string) => Promise<Session | undefined>,
    few = 4,
  ): Promise<number> {
    const wanted = targetSongs ? new Set(targetSongs) : undefined
    const rows = (
      this.db.query('select song, begins, seconds from songs').all() as {
        song: string
        begins: number
        seconds: number
      }[]
    ).filter(({ song }) => !wanted || wanted.has(song))
    let refreshed = 0
    const pending: CachedSong[] = []
    for (let i = 0; i < rows.length; i += few) {
      const fetched = await Promise.all(
        rows.slice(i, i + few).map(async (held) => {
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

  /** All previously recorded intro checks for this cache DB. */
  async introStates(): Promise<Map<string, IntroCheck>> {
    const rows = this.db.query('select song, has_intro, checked_at from song_intros').all() as {
      song: string
      has_intro: number
      checked_at: number
    }[]
    const out = new Map<string, IntroCheck>()
    for (const r of rows) out.set(r.song, { song: r.song, hasIntro: r.has_intro === 1, checkedAt: r.checked_at })
    return out
  }

  /** Persists a batch of intro check outcomes in a single transaction. */
  async recordIntroChecks(checks: readonly IntroCheck[]): Promise<void> {
    if (!checks.length) return
    const stmt = this.db.query(
      'insert into song_intros (song, has_intro, checked_at) values (?, ?, ?) on conflict(song) do update set has_intro = excluded.has_intro, checked_at = excluded.checked_at',
    )
    this.db.transaction(() => {
      for (const c of checks) stmt.run(c.song, c.hasIntro ? 1 : 0, c.checkedAt)
    })()
  }

  /** Eligible Frequencies (`count >= minSongs`) visible at `now`/`scope`, using a single-pass aggregate for the newest title. */
  async frequencies(now = Date.now(), scope?: CacheScope, minSongs = MIN_FREQUENCY_SONGS): Promise<FrequencyInfo[]> {
    const vis = this.visible('s', now, scope)
    const rows = this.db
      .query(
        `select f.slug as slug,
                count(*) as n,
                substr(max(printf('%020d', s.begins) || '|' || f.name), 22) as name
         from song_frequencies f
         join songs s on s.song = f.song
         where ${vis.sql}
         group by f.slug
         having count(*) >= ?
         order by n desc, f.slug asc`,
      )
      .all(...vis.values, minSongs) as { slug: string; n: number; name: string }[]
    return rows.map((r) => ({ slug: r.slug, name: r.name, count: r.n }))
  }

  /** Looks up indexed Song summaries by exact Song IDs. */
  async bySongs(songs: readonly string[]): Promise<Map<string, SongSummary>> {
    const unique = [...new Set(songs)]
    const out = new Map<string, SongSummary>()
    if (!unique.length) return out
    const placeholders = unique.map(() => '?').join(', ')
    const rows = this.db
      .query(`select song, seconds, name, slug from songs where song in (${placeholders})`)
      .all(...unique) as { song: string; seconds: number; name: string | null; slug: string | null }[]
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

  /** Visible Songs belonging to Frequency `slug` (`{ song, seconds }`). */
  async frequencySongs(slug: string, now = Date.now(), scope?: CacheScope): Promise<FrequencyCandidate[]> {
    const vis = this.visible('s', now, scope)
    return this.db
      .query(
        `select s.song as song, s.seconds as seconds
         from song_frequencies f
         join songs s on s.song = f.song
         where f.slug = ? and ${vis.sql}
         order by s.sortable asc`,
      )
      .all(slug, ...vis.values) as FrequencyCandidate[]
  }

  /** Visibility predicate for `alias`: either calendar-capped (`maxSong`) or aired by `now`. */
  private visible(alias: string, now: number, scope?: CacheScope): { sql: string; values: (string | number)[] } {
    if (scope?.maxSong !== undefined) {
      if (scope.maxSong <= 0n) return { sql: '1 = 0', values: [] }
      return { sql: `${alias}.sortable <= ?`, values: [sortable(String(scope.maxSong))] }
    }
    return { sql: `${alias}.begins <= ?`, values: [now] }
  }

  /** The search, as a FROM+WHERE clause on `songs s` and its values: received by `now` (or within `scope`), matching `q` (if any). */
  private filter(
    { q }: Search,
    now: number,
    scope?: CacheScope,
  ): { from: string; where: string; values: (string | number)[]; fts?: { match: string; exactSong?: string } } {
    const fts = ftsQueryOf(q)
    const from = fts ? 'songs s join songs_fts on songs_fts.rowid = s.rowid' : 'songs s'
    const vis = this.visible('s', now, scope)
    const parts = [vis.sql]
    const values: (string | number)[] = [...vis.values]
    if (fts) parts.push('songs_fts match ?'), values.push(fts.match)
    return { from, where: parts.join(' and '), values, ...(fts ? { fts } : {}) }
  }

  private count(search: Search, now: number, scope?: CacheScope) {
    const { from, where, values } = this.filter(search, now, scope)
    return (this.db.query(`select count(*) as n from ${from} where ${where}`).get(...values) as { n: number }).n
  }

  /**
   * A page of the Songs received that the search finds, and how many it finds in all.
   * When a free-text query `q` is active, Songs are ranked by weighted BM25 relevance across
   * Song metadata (exact Song number first, then title, weather, band, arrangement, mode,
   * perspectives, choir, tempo/tracks/parts, thought), breaking ties newest-first.
   * Without `q`, Songs are ordered chronologically newest-first.
   */
  async page(
    search: Search,
    offset: number,
    count: number,
    now = Date.now(),
    scope?: CacheScope,
  ): Promise<PageResult> {
    const { from, where, values, fts } = this.filter(search, now, scope)
    const weightArgs = ftsWeights.join(', ')
    const order = fts
      ? fts.exactSong
        ? `case when s.song = ? then 0 else 1 end asc, bm25(songs_fts, ${weightArgs}) asc, s.begins desc, s.sortable desc`
        : `bm25(songs_fts, ${weightArgs}) asc, s.begins desc, s.sortable desc`
      : 's.begins desc, s.sortable desc'
    const orderValues = fts?.exactSong ? [fts.exactSong] : []
    const rows = this.db
      .query(`select s.song, s.begins, s.seconds, s.mood, s.name, s.slug from ${from} where ${where} order by ${order} limit ? offset ?`)
      .all(...values, ...orderValues, count, offset) as { song: string; begins: number; seconds: number; mood: string; name: string | null; slug: string | null }[]
    const markLive = scope?.live ?? scope?.maxSong === undefined
    return {
      total: this.count(search, now, scope),
      offset,
      songs: rows.map((row) => {
        const airing = { song: row.song, begins: row.begins, seconds: row.seconds }
        return {
          ...airing,
          on: markLive ? airing.begins <= now && endOf(airing) > now : false,
          mood: JSON.parse(row.mood) as string[],
          ...(row.slug ? { name: row.name ?? undefined, slug: row.slug } : {}),
        }
      }),
    }
  }

  async close() {
    this.db.close()
  }
}
