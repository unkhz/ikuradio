// Shared contract and PostgreSQL full-text helpers for the Radio's rebuildable
// index store. Both SQLite (`SongCache`) and PostgreSQL (`PostgresSongStore`)
// implement `SongStore` identically: every database is a disposable index that
// can be dropped and rebuilt from the Archive and Tactus.

import type { Session } from 'archive'
import type { Airing } from './tactus.js'
import { modeName, parseSearchQuery, type CachedSong, type CacheScope, type Search, type SearchField } from './cache.js'
import type { FrequencyCandidate, FrequencyInfo } from './frequencies.js'

/** Persisted status of a Song's DJ intro check, for restart-safe sitemap tracking and backoff. */
export type IntroCheck = {
  song: string
  hasIntro: boolean
  checkedAt: number
}

/** One page of search/browse results returned by a `SongStore`. */
export type PageResult = {
  total: number
  offset: number
  songs: { song: string; begins: number; seconds: number; on: boolean; mood: string[]; name?: string; slug?: string }[]
}

/** Indexed summary for fast O(1) playlist and mathematical sequence resolution without Archive HTTP fetches. */
export type SongSummary = {
  song: string
  seconds: number
  name?: string
  slug?: string
}

/** Async contract implemented by both SQLite (`SongCache`) and PostgreSQL (`PostgresSongStore`). */
export interface SongStore {
  prepare(): Promise<void>
  held(): Promise<Set<string>>
  prune(keep: ReadonlySet<string>): Promise<number>
  add(song: CachedSong): Promise<void>
  addBatch(songs: readonly CachedSong[]): Promise<void>
  fill(airings: readonly Airing[], session: (song: string) => Promise<Session | undefined>, few?: number): Promise<number>
  archiveVersion(): Promise<string | undefined>
  setArchiveVersion(version: string): Promise<void>
  newest(limit: number): Promise<string[]>
  /** Looks up indexed Song summaries by exact Song IDs using the primary key index. */
  bySongs(songs: readonly string[]): Promise<Map<string, SongSummary>>
  renamed(
    worn: ReadonlySet<string> | Readonly<Record<string, string>>,
    session: (song: string) => Promise<Session | undefined>,
    few?: number,
  ): Promise<number>
  refresh(
    targetSongs: readonly string[] | undefined,
    session: (song: string) => Promise<Session | undefined>,
    few?: number,
  ): Promise<number>
  page(search: Search, offset: number, count: number, now?: number, scope?: CacheScope): Promise<PageResult>
  /** All previously recorded intro checks for this Show. */
  introStates(): Promise<Map<string, IntroCheck>>
  /** Persists a batch of intro check outcomes (upserted per Song). */
  recordIntroChecks(checks: readonly IntroCheck[]): Promise<void>
  /** Eligible Frequencies (`count >= minSongs`) visible at `now`/`scope`, sorted by Song count descending. */
  frequencies(now?: number, scope?: CacheScope, minSongs?: number): Promise<FrequencyInfo[]>
  /** Visible Songs belonging to Frequency `slug` (`{ song, seconds }`) for synchronized playback. */
  frequencySongs(slug: string, now?: number, scope?: CacheScope): Promise<FrequencyCandidate[]>
  close(): Promise<void>
}

/** A Song number padded so numbers of any length sort numerically as text. */
export const sortableSong = (song: string) => `${String(song.length).padStart(4, '0')}:${song}`

/** Folds diacritics and lowercases text so Finnish/Unicode words match ASCII queries cleanly. */
export function foldDiacritics(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
}

/** Extracts clean alphanumeric tokens (splitting on punctuation/hyphens) for PostgreSQL `simple` tsvector/tsquery. */
export function pgTokensOf(raw: string): string[] {
  return foldDiacritics(raw)
    .split(/[^a-z0-9]+/g)
    .filter(Boolean)
}

/** Emits field-tagged lexemes (`f_<field>_<token>`) in word order so both prefix and phrase `<->` queries work in one GIN index. */
function tagFieldTokens(field: SearchField, raw: string): string {
  return pgTokensOf(raw)
    .map((tok) => `f_${field}_${tok}`)
    .join(' ')
}

/**
 * Builds the 4 weighted plain text buckets (`A` title/number > `B` mood > `C` band/arrangement/mode/perspectives/choir > `D` meta/thought)
 * plus the field-tagged lexeme string (`f_<field>_<tok>`) stored in a single PostgreSQL `tsvector` GIN column.
 */
export function pgSearchDocPartsOf(song: CachedSong): {
  weightA: string
  weightB: string
  weightC: string
  weightD: string
  tagged: string
} {
  const moodText = song.mood.join(' ')
  const soundText = song.sound ?? ''
  const arrangementText = `${song.arrangementTitle} ${song.arrangement}`
  const modeText = song.mode ? `${song.mode} ${modeName(song.mode)}` : ''
  const perspectiveText = song.perspectives.length
    ? song.perspectives.map(({ title, variant, slug }) => [title, variant, slug].filter(Boolean).join(' ')).join(' ')
    : 'plainly'
  const choirText = song.choir ?? ''
  const metaText = song.meta ?? `${song.tempo} bpm`
  const thoughtText = song.thought ?? ''

  const weightA = pgTokensOf(`${song.song} ${song.name ?? ''}`).join(' ')
  const weightB = pgTokensOf(moodText).join(' ')
  const weightC = pgTokensOf(`${soundText} ${arrangementText} ${modeText} ${perspectiveText} ${choirText}`).join(' ')
  const weightD = pgTokensOf(`${metaText} ${thoughtText}`).join(' ')

  const tagged = [
    tagFieldTokens('song', song.song),
    tagFieldTokens('name', song.name ?? ''),
    tagFieldTokens('mood', moodText),
    // `music:` matches both band description (`sound`) and musicianism/pattern/motif/tracks (`meta`)
    tagFieldTokens('music', `${soundText} ${metaText}`),
    tagFieldTokens('arrangement', arrangementText),
    tagFieldTokens('mode', modeText),
    tagFieldTokens('heard', perspectiveText),
    tagFieldTokens('choir', choirText),
    tagFieldTokens('meta', metaText),
    tagFieldTokens('thought', thoughtText),
  ]
    .filter(Boolean)
    .join(' ')

  return { weightA, weightB, weightC, weightD, tagged }
}

/**
 * Compiles a free-text query (including `key:value`, comma-separated OR lists, and quoted phrases)
 * into a safe PostgreSQL `to_tsquery('simple', $1)` string targeting the single GIN `search_doc` column.
 */
export function pgSearchQueryOf(raw?: string): { tsquery: string; exactSong?: string } | undefined {
  const parsed = parseSearchQuery(raw)
  if (!parsed) return undefined

  const formatTokens = (tokens: string[], phrase: boolean, field?: SearchField): string | undefined => {
    if (!tokens.length) return undefined
    const prefix = field ? `f_${field}_` : ''
    if (tokens.length === 1) {
      const tok = tokens[0]!
      const lex = `${prefix}${tok}`
      return !phrase && tok.length >= 2 ? `${lex}:*` : lex
    }
    const parts = tokens.map((tok, idx) => {
      const lex = `${prefix}${tok}`
      return !phrase && idx === tokens.length - 1 && tok.length >= 2 ? `${lex}:*` : lex
    })
    return `(${parts.join(' <-> ')})`
  }

  const clauseExprs: string[] = []
  for (const clause of parsed.clauses) {
    const altExprs: string[] = []
    for (const val of clause.values) {
      const expr = formatTokens(pgTokensOf(val.text), val.phrase, clause.field)
      if (expr) altExprs.push(expr)
    }
    if (!altExprs.length) continue
    clauseExprs.push(altExprs.length === 1 ? altExprs[0]! : `(${altExprs.join(' | ')})`)
  }
  if (!clauseExprs.length) return undefined
  return {
    tsquery: clauseExprs.join(' & '),
    ...(parsed.exactSong ? { exactSong: parsed.exactSong } : {}),
  }
}
