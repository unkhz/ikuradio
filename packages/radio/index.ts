// The Radio: a long life, spent keeping time.
//
// It never touches a Recording. It watches the Archive for Songs the Studio
// has finished, announces each one with the moment it will begin, and tells
// anyone who asks what is playing, what comes next, where to fetch them, and
// what time it is. Receivers do the rest.
//
//   bun run radio
//
//   GET /tactus     the time, and the Songs playing and coming, with links to their Sessions,
//                   and the versions: the Radio's release, and the Archive's (or ?f=<slug> for a Frequency)
//   GET /frequencies  eligible synchronized Frequencies (>= 7 Songs) for this Show
//   GET /f/<slug>   the Receiver, tuned to the synchronized Frequency <slug>
//   GET /songs      Songs that have aired, newest first, for looking back
//   GET /songs/page every Song received, the one on now first, a slice at a time,
//                   searched across all Song metadata (?q=<text>)
//   GET /songs/after?song=<n>  what follows Song n for someone hearing Songs again: the next aired, or live
//   GET /pulse      whether the song is alive (200) or not (503)
//   GET /           the Receiver, for a browser
//   GET /s/<n>/<slug>  the Receiver, tuned to Song n from its beginning: its only address
//   GET /sitemap.xml  the address of every Song received that has its intro, and nothing else

import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { normalize } from 'node:path'
// The Receiver's page, built by packages/ui/build.ts before the Radio is: each
// file named by a hash of what it holds, every one imported as a file, so the
// executable that is compiled carries them. Run `bun run receiver` first.
// @ts-ignore: written by the Receiver's build, and not there until it has run
import { files as pageFiles, named as pageNames, release, shows as pageShows } from '../ui/dist/receiver.js'
import { getEnv } from 'tools'
import {
  activeShow,
  archiveUrlForShow,
  calendarClock,
  nextRevealAt,
  parseCalendarDay,
  parseRevealDate,
  resolveShow,
  revealedDoors,
  revealTimeOf,
  type Show,
  type ShowCalendar,
} from 'shows'
import { addressAsked } from './lib/address.js'
import { archiveAddress, isSynthesized, linkOf, paths, publicArchive, sessionVersion, slugOf, type ArchiveIndex, type DjDeclaration, type Session } from 'archive'
import { endOf, rememberedOf, Tactus, type Airing } from './lib/tactus.js'
import { afterInReveal, aheadSongIds, isLiveSongRevealed, liveLastRevealAt, liveRevealedCeiling, liveRevealOf, mergeAheadIntoPage } from './lib/reveal.js'
import { parseSearchQuery, SongCache, type Search, type SearchField } from './lib/cache.js'
import { postgresConfigFromEnv, PostgresSongStore } from './lib/postgres.js'
import type { SongStore } from './lib/store.js'
import { favouriteSongs, inTurn } from './lib/favourites.js'
import critic from '../../critic/scientist.json' with { type: 'json' }
import { Introduced, sitemapOf } from './lib/sitemap.js'
import { aboutOf, cardOf, excerptOf, frequencyExcerptOf, headlineOf, playlistExcerptOf, speak, speakFrequency, speakPlaylist, type Card, type PlaylistEntry } from './lib/speaks.js'
import { decodePlaylist, playlistAsked, playlistJsonAsked } from './lib/playlist.js'
import { frequencyAsked, FrequencyDeck, MIN_FREQUENCY_SONGS, suggestFrequency, type FrequencyInfo } from './lib/frequencies.js'

const env = getEnv()
const { SERVER_PORT, CACHE_PATH } = env
const pgConfig = postgresConfigFromEnv(env)

const memory = 'memory/tactus.jsonl'

/** What the Radio remembers: every live Song it has ever announced, plus recent encores. Compacts pruned encores on boot. */
async function remember(): Promise<Airing[]> {
  try {
    const parsed = (await readFile(memory, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Airing)
    const kept = rememberedOf(parsed)
    if (parsed.length - kept.length >= 50) {
      const tmp = `${memory}.${process.pid}.tmp`
      await writeFile(tmp, `${kept.map((a) => JSON.stringify(a)).join('\n')}\n`)
      await rename(tmp, memory)
    }
    return kept
  } catch {
    return []
  }
}

const tactus = new Tactus(await remember())

const defaultShow = activeShow()
const calendarDay = parseCalendarDay(process.env.CALENDAR_DAY)
const calendarNow = calendarClock(process.env.CALENDAR_START)

/** Where the Radio reads the Archive from, and where it sends Receivers to fetch. */
const reading = archiveUrlForShow(archiveAddress(), defaultShow)
const sending = archiveUrlForShow(publicArchive(), defaultShow)

/** Published calendar doors indexed from the Archive (`song` -> reveal-time `Airing`). */
const calendarCatalog = new Map<string, Airing>()

const calendarAll = (): Airing[] =>
  [...calendarCatalog.values()].sort((a, b) => (BigInt(a.song) < BigInt(b.song) ? -1 : BigInt(a.song) > BigInt(b.song) ? 1 : 0))

/** Resolves the effective calendar timestamp for a request, honoring `?reveal=YYYY-MM-DD` (or `MM-DD`). */
function calendarTimeFor(url: URL, calendar: ShowCalendar): { now: number; preview: boolean; overrideDay?: number } {
  const revealedAt = parseRevealDate(url.searchParams.get('reveal'), calendar)
  if (revealedAt !== undefined) return { now: revealedAt, preview: true }
  return { now: calendarNow(), preview: false, overrideDay: calendarDay }
}

function calendarRevealed(calendar: ShowCalendar, nowMs = calendarNow(), overrideDay: number | undefined = calendarDay): Airing[] {
  const limit = BigInt(revealedDoors(calendar, nowMs, overrideDay))
  if (limit <= 0n) return []
  return calendarAll().filter((a) => BigInt(a.song) <= limit)
}

/** Lightweight cache of prepared-ahead Archive Sessions for live `?reveal=<songId>` previews (never exposed publicly). */
const aheadCatalog = new Map<string, { airing: Airing; session: Session }>()

async function preparedAhead(maxSong: bigint, liveCeiling: bigint, nowMs: number): Promise<{ airing: Airing; session: Session }[]> {
  if (maxSong <= liveCeiling) return []
  for (const song of aheadCatalog.keys()) {
    if (BigInt(song) <= liveCeiling) aheadCatalog.delete(song)
  }
  const index = await read<ArchiveIndex>(paths.index)
  const ids = aheadSongIds(index?.songs ?? [], liveCeiling, maxSong)
  const out: { airing: Airing; session: Session }[] = []
  for (const song of ids) {
    let entry = aheadCatalog.get(song)
    if (!entry) {
      const session = await read<Session>(paths.session(song))
      if (!session || session.version !== sessionVersion) continue
      entry = { airing: { song, begins: nowMs, seconds: session.seconds }, session }
      aheadCatalog.set(song, entry)
      rememberSummary(song, {
        mood: session.mood,
        ...(session.name ? { name: session.name, slug: slugOf(session.name) } : {}),
      })
    }
    out.push(entry)
  }
  return out
}

function fieldTextOf(session: Session, field: SearchField): string {
  switch (field) {
    case 'song':
      return session.song
    case 'name':
      return session.name ?? ''
    case 'mood':
      return (session.mood ?? []).join(' ')
    case 'music':
      return [session.sound ?? '', session.musicianism ?? '', session.pattern ?? '', session.motif ?? '', ...(session.tracks ?? [])].join(' ')
    case 'arrangement':
      return [session.arrangement ?? '', session.arrangementTitle ?? ''].join(' ')
    case 'mode':
      return session.mode ?? ''
    case 'heard':
      return session.perspectives?.length
        ? session.perspectives.flatMap((p) => [p.title, p.variant ?? '', p.slug]).join(' ')
        : 'plainly'
    case 'choir':
      return [session.choir ?? '', ...(session.singers ?? []).flatMap((s) => [s.name ?? '', s.id ?? ''])].join(' ')
    case 'meta':
      return [
        session.lang === 'fi' ? 'fi finnish' : (session.lang ?? 'en english'),
        session.musicianism ?? '',
        session.pattern ?? '',
        session.motif ?? '',
        `${Math.round(session.tempo)} bpm`,
        ...(session.tracks ?? []),
      ].join(' ')
    case 'thought':
      return session.thought ?? ''
  }
}

function matchesPreparedSearch(session: Session, search: Search): boolean {
  const parsed = parseSearchQuery(search.q)
  if (!parsed) return true
  const allFields: SearchField[] = ['song', 'name', 'mood', 'music', 'arrangement', 'mode', 'heard', 'choir', 'meta', 'thought']
  const fullText = allFields.map((f) => fieldTextOf(session, f)).join(' ').toLowerCase()
  for (const clause of parsed.clauses) {
    const hay = clause.field ? fieldTextOf(session, clause.field).toLowerCase() : fullText
    if (!clause.values.some(({ text }) => hay.includes(text.toLowerCase()))) return false
  }
  return true
}

function isPreviewRequest(url: URL, show: Show): boolean {
  if (show.calendar) return parseRevealDate(url.searchParams.get('reveal'), show.calendar) !== undefined
  return liveRevealOf(tactus.history, Date.now(), url.searchParams.get('reveal')).preview
}

function isSongRevealed(
  show: Show,
  song: string,
  url?: URL,
  nowMs = show.calendar ? calendarNow() : Date.now(),
  overrideDay: number | undefined = calendarDay,
): boolean {
  if (!/^[1-9]\d{0,399}$/.test(song)) return false
  if (show.calendar) {
    return BigInt(song) <= BigInt(revealedDoors(show.calendar, nowMs, overrideDay))
  }
  const live = liveRevealOf(tactus.history, nowMs, url?.searchParams.get('reveal'))
  return isLiveSongRevealed(song, live.ceiling)
}

/** Appends `?v=<archiveVersion>` to mutable Session JSON URLs so rewritten/rewound Songs bypass PoP & browser caches. */
function sessionUrl(path: string, base: string): string {
  const url = new URL(path, base)
  if (archiveVersion && path.startsWith('sessions/')) url.searchParams.set('v', archiveVersion)
  return url.href
}

/** Last seen HTTP ETag and cached body for conditional manifest reads (`If-None-Match` → 304). */
const manifestEtags = new Map<string, { etag: string; value: unknown }>()

async function readConditional<T>(path: string): Promise<{ status: 'ok'; value: T; etag?: string } | { status: 'not-modified'; value: T; etag: string } | { status: 'missing' }> {
  const cachedEntry = manifestEtags.get(path)
  try {
    const response = await fetch(sessionUrl(path, reading), {
      ...(cachedEntry ? { headers: { 'If-None-Match': cachedEntry.etag } } : {}),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 304 && cachedEntry) {
      return { status: 'not-modified', value: cachedEntry.value as T, etag: cachedEntry.etag }
    }
    if (!response.ok) return { status: 'missing' }
    const value = (await response.json()) as T
    const etag = response.headers.get('etag') ?? undefined
    if (etag) manifestEtags.set(path, { etag, value })
    return { status: 'ok', value, ...(etag ? { etag } : {}) }
  } catch {
    return { status: 'missing' }
  }
}

async function read<T>(path: string): Promise<T | undefined> {
  try {
    const response = await fetch(sessionUrl(path, reading), {
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok ? ((await response.json()) as T) : undefined
  } catch {
    return undefined
  }
}

/**
 * A Session by its number: found, certainly not there (the Archive says 404), or not known for now,
 * because the Archive did not answer in time or well. A Song that is there is never said to be
 * missing for the Archive's stumble.
 */
async function sessionOf(song: string): Promise<{ found: Session } | 'missing' | 'unknown'> {
  try {
    const response = await fetch(sessionUrl(paths.session(song), reading), { signal: AbortSignal.timeout(10_000) })
    if (response.ok) return { found: (await response.json()) as Session }
    return response.status === 404 || response.status === 403 ? 'missing' : 'unknown'
  } catch {
    return 'unknown'
  }
}

/** Probes a Song's DJ intro declaration, distinguishing confirmed 404/403 missing from transient errors. */
async function djOf(song: string): Promise<{ found: DjDeclaration } | 'missing' | 'unknown'> {
  try {
    const response = await fetch(sessionUrl(paths.dj('rezzy', song), reading), { signal: AbortSignal.timeout(10_000) })
    if (response.ok) return { found: (await response.json()) as DjDeclaration }
    return response.status === 404 || response.status === 403 ? 'missing' : 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * A Session, if the Archive still holds the Recordings it names: a Song it
 * can still play. Voices sung from takes are never in the Archive's
 * recordings, so only a Recording kept as sound is looked for.
 */
async function playable(song: string): Promise<Session | undefined> {
  const session = await read<Session>(paths.session(song))
  if (!session || session.version !== sessionVersion) return undefined
  const first = session.recordings.find((recording) => !isSynthesized(recording))
  if (!first) return session
  try {
    const response = await fetch(new URL(paths.recording(first.id), reading), {
      method: 'HEAD',
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok ? session : undefined
  } catch {
    return undefined
  }
}

/**
 * Which Song to announce next: the first after the last one aired, if the
 * Archive can play it. The Archive keeps everything, but a few early Songs
 * lost their voices before it did; a Radio that comes to one of those takes
 * up the oldest of the later Songs that can still be heard.
 */
async function nextPlayable(songs: readonly string[]) {
  const later = tactus.candidates(songs)
  const [first] = later
  if (first === undefined) return undefined
  const ready = await playable(first)
  if (ready) return { song: first, session: ready }
  let found: { song: string; session: Session } | undefined
  for (const song of [...later].reverse()) {
    const session = await playable(song)
    if (!session) break
    found = { song, session }
  }
  return found
}

/**
 * The next encore: the favourite after the last one aired, if the Archive
 * can play it; a favourite it cannot is passed over for the next, and with
 * none the gap stays.
 */
async function nextFavourite() {
  for (const song of inTurn(favouriteSongs(critic), tactus.encores.at(-1)?.song)) {
    const session = await playable(song)
    if (session) return { song, session }
  }
  return undefined
}

/**
 * Looks in the Archive for the next Song, and announces it when it is there.
 * When no new Song can be played, and the song is about to fall silent, an
 * encore is announced instead: a new Song that comes while one is aired
 * begins after it has ended.
 */
async function listen() {
  if (tactus.next) return
  const indexRes = await readConditional<ArchiveIndex>(paths.index)
  const index = indexRes.status === 'missing' ? undefined : indexRes.value
  const found = index && (await nextPlayable(index.songs))
  const encore = !found && tactus.hungry ? await nextFavourite() : undefined
  const chosen = found ?? encore
  if (!chosen) return
  const { song, session } = chosen
  const airing = encore ? tactus.announce(song, session.seconds, { setup: 'favourites' }) : tactus.announce(song, session.seconds)
  if (!airing) return
  void keepCache()
  await mkdir('memory', { recursive: true })
  await appendFile(memory, `${JSON.stringify(airing)}\n`)
  const late = Math.max(0, airing.begins - Date.now()) / 1000
  console.log(
    `${encore ? 'Encore: Song' : 'Song'} ${song} announced: ${(session.seconds / 60).toFixed(1)} minutes, begins in ${late.toFixed(0)}s`,
  )
}

/** Bounded LRU of Song summaries (mood + name/slug) for fallback paging and `/songs/after`. */
const summaries = new Map<string, { mood: string[]; name?: string; slug?: string }>()
const keptSummaries = 500
function rememberSummary(song: string, entry: { mood: string[]; name?: string; slug?: string }) {
  summaries.delete(song)
  summaries.set(song, entry)
  if (summaries.size > keptSummaries) {
    const oldest = summaries.keys().next().value
    if (oldest !== undefined) summaries.delete(oldest)
  }
}
/**
 * What a Song's page tells of it, by its number, for the Songs whose pages
 * were last asked for. Cleared on Archive version bumps or Song refreshes so
 * rewritten Songs never serve stale titles or covers.
 */
const cards = new Map<string, { card: Card; introAsked: number }>()
const keptCards = 500
async function summary(song: string) {
  const existing = summaries.get(song)
  if (existing) {
    summaries.delete(song)
    summaries.set(song, existing)
    return existing
  }
  const session = await read<Session>(paths.session(song))
  if (session) {
    const entry = {
      mood: session.mood,
      ...(session.name ? { name: session.name, slug: slugOf(session.name) } : {}),
    }
    rememberSummary(song, entry)
    return entry
  }
  return undefined
}

/**
 * Indexes all published doors (`1..calendar.doors`) from the Archive for a calendar
 * Show. No live broadcast or encores are scheduled; public visibility is enforced
 * strictly per-request by Finland midnight (`Europe/Helsinki`) or `CALENDAR_DAY`.
 */
async function syncCalendar() {
  const calendar = defaultShow.calendar
  if (!calendar) return
  const indexRes = await readConditional<ArchiveIndex>(paths.index)
  if (indexRes.status === 'missing') return
  if (indexRes.status === 'not-modified' && calendarCatalog.size > 0) return
  const index = indexRes.value
  if (!index?.songs) return
  const listed = new Set(index.songs)
  let removed = 0
  for (const song of [...calendarCatalog.keys()]) {
    if (!listed.has(song)) {
      calendarCatalog.delete(song)
      summaries.delete(song)
      cards.delete(song)
      removed++
    }
  }
  let added = 0
  for (const song of index.songs) {
    if (!/^[1-9]\d{0,399}$/.test(song)) continue
    const n = Number(song)
    if (!Number.isInteger(n) || n < 1 || n > calendar.doors) continue
    if (calendarCatalog.has(song)) continue
    const session = await read<Session>(paths.session(song))
    if (!session || session.version !== sessionVersion) continue
    calendarCatalog.set(song, {
      song,
      begins: revealTimeOf(calendar, n),
      seconds: session.seconds,
    })
    rememberSummary(song, {
      mood: session.mood,
      ...(session.name ? { name: session.name, slug: slugOf(session.name) } : {}),
    })
    added++
  }
  if (added || removed) {
    if (removed) console.log(`Calendar pruned ${removed} removed Song${removed === 1 ? '' : 's'} (${calendarCatalog.size} of ${calendar.doors} ready in Archive)`)
    if (added) console.log(`Calendar indexed ${added} more Song${added === 1 ? '' : 's'} (${calendarCatalog.size} of ${calendar.doors} ready in Archive)`)
    void keepCache()
  }
}

// The rebuildable index store of the Songs received, for searching them and remembering
// intro status across restarts. Uses PostgreSQL when `DATABASE_URL` is configured, else
// SQLite at `CACHE_PATH`. The song never waits for it: while away, `/songs/page` falls back
// to the Tactus without search.
const cache: SongStore | undefined = (() => {
  try {
    if (pgConfig) return new PostgresSongStore(pgConfig, defaultShow.id)
    return new SongCache(CACHE_PATH)
  } catch (error) {
    console.warn(`the cache of the Songs received cannot be kept: ${(error as Error).message}`)
    return undefined
  }
})()
const cacheKind = pgConfig ? `PostgreSQL (${defaultShow.id})` : `SQLite (${CACHE_PATH})`
/** Whether the cache answered last time it was asked. */
let cached = false
let keeping = false
let introsHydrated = false
/** Tracks last synced source length and `names.json` ETag so idle ticks skip full DB scans. */
let lastSyncedCount = -1
let lastSyncedNamesEtag: string | undefined
async function ensureCacheReady(): Promise<boolean> {
  if (!cache) return false
  if (!cached) {
    await cache.prepare()
    cached = true
    lastSyncedCount = -1
    lastSyncedNamesEtag = undefined
    console.log(`the cache of the Songs received is there (${cacheKind})`)
  }
  if (!introsHydrated) {
    const states = await cache.introStates()
    if (states.size > 0) {
      introduced.seed(states)
      learnedOnce = true
      console.log(`the cache remembered intro status for ${states.size} Songs (${introduced.size} for the sitemap)`)
    }
    introsHydrated = true
  }
  return true
}

/** Readies the cache if it was away, and fills in every Song announced that it does not hold. */
/** Lazy synchronized Tactus deck for Frequencies (`/tactus?f=<slug>`). */
const frequencyDeck = new FrequencyDeck()
/** Short-lived in-memory cache of eligible Frequencies (refreshed on cache writes or every 60s). */
let cachedFrequencies: { key: string; at: number; items: FrequencyInfo[] } | undefined

async function eligibleFrequencies(now: number, scope?: { maxSong?: bigint; live?: boolean }): Promise<FrequencyInfo[]> {
  if (!cache || !cached) return []
  const key = scope?.maxSong !== undefined ? `max:${scope.maxSong}` : 'live'
  if (cachedFrequencies && cachedFrequencies.key === key && now - cachedFrequencies.at < 60_000) {
    return cachedFrequencies.items
  }
  const items = await cache.frequencies(now, scope, MIN_FREQUENCY_SONGS)
  cachedFrequencies = { key, at: now, items }
  return items
}

async function keepCache(force = false) {
  if (!cache || keeping) return
  keeping = true
  try {
    await ensureCacheReady()
    const readFresh = async (song: string) => {
      const found = await read<Session>(paths.session(song))
      if (found) {
        cards.delete(song)
        rememberSummary(song, {
          mood: found.mood,
          ...(found.name ? { name: found.name, slug: slugOf(found.name) } : {}),
        })
        if (defaultShow.calendar && calendarCatalog.has(song)) {
          calendarCatalog.set(song, { ...calendarCatalog.get(song)!, seconds: found.seconds })
        }
      }
      return found
    }
    const source = defaultShow.calendar ? calendarAll() : tactus.history
    if (defaultShow.calendar && (force || source.length !== lastSyncedCount)) {
      const pruned = await cache.prune(new Set(source.map((a) => a.song)))
      if (pruned) console.log(`the cache pruned ${pruned} rewound Song${pruned === 1 ? '' : 's'}`)
    }
    if (force || source.length !== lastSyncedCount) {
      const added = await cache.fill(source, readFresh)
      if (added) {
        cachedFrequencies = undefined
        console.log(`the cache keeps ${added} more Songs`)
      }
      lastSyncedCount = source.length
    }
    // Detect newly named Songs AND rewritten Songs whose slug changed in names.json (skipped when ETag matches last sync)
    const namesRes = await readConditional<Record<string, string>>(paths.names)
    if (namesRes.status !== 'missing' && (force || !namesRes.etag || namesRes.etag !== lastSyncedNamesEtag)) {
      const found = await cache.renamed(namesRes.value, readFresh)
      if (found) console.log(`the cache updated names for ${found} Songs`)
      lastSyncedNamesEtag = namesRes.etag
    }
    // When the Archive's version stamp changes (a Song was rewritten), refresh affected rows in the index store
    if (archiveVersion && archiveVersion !== (await cache.archiveVersion())) {
      const heldCount = (await cache.held()).size
      const targets = archiveVersionSong
        ? [archiveVersionSong]
        : heldCount <= 200
          ? undefined
          : await cache.newest(24)
      const refreshed = await cache.refresh(targets, readFresh)
      await cache.setArchiveVersion(archiveVersion)
      cachedFrequencies = undefined
      if (refreshed) console.log(`the cache refreshed ${refreshed} Songs for Archive version ${archiveVersion}`)
    }
  } catch (error) {
    if (cached) console.warn(`the cache of the Songs received is away: ${(error as Error).message}`)
    cached = false
  } finally {
    keeping = false
  }
}

/**
 * The Songs known to have their intro, for the sitemap. Persisted in `SongStore` so restarts
 * perform zero redundant probes and older intro-less Songs back off to daily re-checks.
 */
const introduced = new Introduced()
/** Whether the Songs have been asked about once (or hydrated from persistent store), so the sitemap is ready. */
let learnedOnce = false
let learning: Promise<void> | undefined
function learnIntros() {
  learning ??= (async () => {
    try {
      const now = Date.now()
      const aired = defaultShow.calendar
        ? calendarAll()
        : tactus.history.filter((a) => a.mode !== 'encore' && a.begins <= now)
      const beginsBySong = new Map<string, number>()
      for (const a of aired) if (!beginsBySong.has(a.song)) beginsBySong.set(a.song, a.begins)
      const learned = await introduced.learn(
        aired.map((a) => a.song),
        djOf,
        {
          now,
          beginsBySong,
          onBatch: async (checks) => {
            if (cache && cached) {
              await cache.recordIntroChecks(checks).catch(() => {})
            }
          },
        },
      )
      if (learned) {
        sitemapCache = undefined
        console.log(`${learned} more Songs have their intro: ${introduced.size} for the sitemap`)
      }
      learnedOnce = true
    } finally {
      learning = undefined
    }
  })()
  return learning
}

/**
 * The Archive's version, as it was last read: nothing, until it has been, or
 * if the Archive keeps none. Told in the Tactus beside the Radio's release, so
 * a Receiver knows when what it holds of either is old.
 */
let archiveVersion: string | null = null
let archiveVersionSong: string | undefined
async function readVersion() {
  const res = await readConditional<{ version?: string; song?: string }>(paths.version)
  if (res.status !== 'ok') return
  const stamp = res.value
  if (!stamp?.version) return
  const changed = archiveVersion !== null && stamp.version !== archiveVersion
  archiveVersion = stamp.version
  archiveVersionSong = stamp.song
  if (changed) {
    cards.clear()
    summaries.clear()
    aheadCatalog.clear()
    manifestEtags.delete(paths.index)
    manifestEtags.delete(paths.names)
    sitemapCache = undefined
    cachedFrequencies = undefined
    frequencyDeck.reset()
    introduced.resetBackoff()
    if (defaultShow.calendar) {
      calendarCatalog.clear()
      await syncCalendar()
    }
    void keepCache(true)
  }
}

await readVersion()
await (defaultShow.calendar ? syncCalendar() : listen())
if (defaultShow.calendar) {
  setInterval(syncCalendar, 15_000)
} else {
  setInterval(listen, 2000)
}
setInterval(readVersion, 15_000)
// Prepare the index store and hydrate persisted intro state (~ms) before starting background fill & intro checks.
await ensureCacheReady().catch((error: Error) => {
  console.warn(`the cache of the Songs received is away: ${error.message}`)
  cached = false
})
void keepCache()
const firstIntros = learnIntros()
setInterval(() => void learnIntros(), 10 * 60_000)
setInterval(() => void keepCache(), 60_000)


/** What a search asks for: a free-text query `q`, if given. */
const searchOf = (url: URL): Search => {
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 160)
  return q ? { q } : {}
}


const told = (airing: Airing | undefined, archive: string) =>
  airing && {
    song: airing.song,
    session: sessionUrl(paths.session(airing.song), archive),
    archive,
    begins: airing.begins,
    seconds: airing.seconds,
    // the mode the Tactus declares for it, and in an encore what chose it
    mode: airing.mode ?? 'live',
    ...(airing.setup ? { setup: airing.setup } : {}),
  }

/** Cached rendered `/sitemap.xml` body keyed by origin, intro count, names ETag, and revealed ceiling. */
let sitemapCache: { key: string; xml: string } | undefined

const open = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET',
  'Cache-Control': 'no-store',
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: open })

// The Receiver's page is carried inside the Radio: from its files here, and
// inside the executable when the Radio is compiled into one. `pageFiles` is
// the built page by the names it is served by; `pageNames` is what each file
// is called by hand, and what it is served by now.
type PageFile = { file: string; type: string; immutable: boolean }
type PageBundle = { files: Record<string, PageFile>; named: Record<string, string> }

const files = pageFiles as Record<string, PageFile>
const names = pageNames as Record<string, string>
const bundles = (pageShows as Record<string, PageBundle> | undefined) ?? { main: { files, named: names } }
const releaseOf = release as string

const bundleFor = (show: Show): PageBundle => bundles[show.ui ?? 'main'] ?? bundles.main ?? { files, named: names }

// Pre-read each Show's index.html template once at startup
const pageTexts = new Map<string, string>()
for (const [id, bundle] of Object.entries(bundles)) {
  const indexEntry = bundle.files[bundle.named['index.html']!]
  if (indexEntry) pageTexts.set(id, await Bun.file(indexEntry.file).text())
}
const pageTextFor = (show: Show) => pageTexts.get(show.ui ?? 'main') ?? pageTexts.get('main')!

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** A Song with no intro made is asked again after this long, in milliseconds: its intro is made after it has aired. */
const introAskedAgainAfter = 10 * 60_000
/** What Rezzy says to introduce a Song, if an intro has been made. */
const introOf = async (song: string) => (await read<DjDeclaration>(paths.dj('rezzy', song)))?.parts.intro?.speech.text
async function cardFor(song: string, freshSession?: Session): Promise<Card | undefined> {
  const kept = cards.get(song)
  const stale = Boolean(kept && freshSession && (kept.card.name !== freshSession.name || kept.card.seconds !== freshSession.seconds))
  if (kept && !stale) {
    if (!kept.card.intro && Date.now() - kept.introAsked > introAskedAgainAfter) {
      const intro = await introOf(song)
      kept.introAsked = Date.now()
      if (intro?.trim()) kept.card = { ...kept.card, intro: intro.trim() }
    }
    // the newest asked is the last let go
    cards.delete(song)
    cards.set(song, kept)
    return kept.card
  }
  const [session, intro] = await Promise.all([freshSession ? Promise.resolve(freshSession) : read<Session>(paths.session(song)), introOf(song)])
  if (!session) return undefined
  const card = cardOf(session, intro)
  cards.delete(song)
  cards.set(song, { card, introAsked: Date.now() })
  if (cards.size > keptCards) cards.delete(cards.keys().next().value!)
  return card
}

async function page(request: Request, url: URL, show: Show, song?: bigint, freshSession?: Session) {
  // behind Cloudflare and Traefik the Radio is reached over https, whatever it sees
  const scheme = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1)
  const origin = `${scheme}://${request.headers.get('host') ?? url.host}`
  const bundle = bundleFor(show)
  const site = show.site
  let title = site
  let description = show.tagline
  // only a Song that has aired (or been revealed on a calendar Show) is told about: nothing from the future
  let card: Card | undefined
  if (song !== undefined) {
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    card = isSongRevealed(show, `${song}`, url, cal?.now, cal?.overrideDay) ? await cardFor(`${song}`, freshSession) : undefined
    title = card ? headlineOf(card, site) : `${show.calendar?.doorLabel ?? 'Song'} ${song.toLocaleString('en')} · ${site}`
    // and excerpted by its intro, the words Rezzy says of it, when an intro has been made
    if (card) description = excerptOf(card)
  }
  const cardImage = `${origin}/${bundle.named['card.png'] ?? names['card.png']}`
  const ogLocale = show.lang === 'fi' ? 'fi_FI' : 'en_US'
  const meta = [
    `<title>${escaped(title)}</title>`,
    `<meta name="description" content="${escaped(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${ogLocale}" />`,
    `<meta property="og:site_name" content="${escaped(site)}" />`,
    `<meta property="og:title" content="${escaped(title)}" />`,
    `<meta property="og:description" content="${escaped(description)}" />`,
    // one address for a page, whatever ?promo= or ?intro= a capture put after it
    `<link rel="canonical" href="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:url" content="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:image" content="${escaped(cardImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escaped(show.tagline)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escaped(title)}" />`,
    `<meta name="twitter:description" content="${escaped(description)}" />`,
    `<meta name="twitter:image" content="${escaped(cardImage)}" />`,
    `<meta name="twitter:image:alt" content="${escaped(show.tagline)}" />`,
  ].join('\n    ')
  const told = speak(
    aboutOf(pageTextFor(show).replace(/<!--meta-->[\s\S]*<!--\/meta-->/, () => meta), description),
    card,
    origin + url.pathname,
    show.calendar?.doorLabel ?? 'Song',
    { site: show.site, lang: show.lang },
  )
  const headers: Record<string, string> = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }
  if (isPreviewRequest(url, show)) {
    headers['X-Robots-Tag'] = 'noindex, nofollow'
  }
  return new Response(told, { headers })
}

/** Resolves a base36 playlist slug into aired/revealed Songs, or 'missing' / 'unknown'. Nothing from the future is ever exposed. */
async function resolvePlaylist(
  slug: string,
  show: Show,
  url: URL,
  nowMs?: number,
  overrideDay?: number,
): Promise<{ entries: PlaylistEntry[] } | 'missing' | 'unknown'> {
  const ids = decodePlaylist(slug)
  if (!ids) return 'missing'
  for (const song of ids) {
    if (!isSongRevealed(show, song, url, nowMs, overrideDay)) return 'missing'
  }
  const unique = [...new Set(ids)]
  const loaded = new Map<string, Card>()
  const missing: string[] = []
  for (const song of unique) {
    const kept = cards.get(song)?.card
    if (kept) loaded.set(song, kept)
    else missing.push(song)
  }
  if (missing.length) {
    const fetched = await Promise.all(missing.map(async (song) => [song, await sessionOf(song)] as const))
    for (const [song, got] of fetched) {
      if (got === 'unknown') return 'unknown'
      if (got === 'missing') return 'missing'
      loaded.set(song, cardOf(got.found))
    }
  }
  const entries: PlaylistEntry[] = ids.map((song) => {
    const card = loaded.get(song)!
    return {
      song,
      ...(card.name ? { name: card.name, slug: slugOf(card.name) } : {}),
      arrangement: card.arrangement,
      seconds: card.seconds,
    }
  })
  return { entries }
}

async function playlistPage(request: Request, url: URL, show: Show, entries: readonly PlaylistEntry[]) {
  const scheme = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1)
  const origin = `${scheme}://${request.headers.get('host') ?? url.host}`
  const bundle = bundleFor(show)
  const site = show.site
  const count = `${entries.length} Song${entries.length === 1 ? '' : 's'}`
  const title = `Playlist · ${count} · ${site}`
  const description = playlistExcerptOf(entries)
  const cardImage = `${origin}/${bundle.named['card.png'] ?? names['card.png']}`
  const ogLocale = show.lang === 'fi' ? 'fi_FI' : 'en_US'
  const meta = [
    `<title>${escaped(title)}</title>`,
    `<meta name="description" content="${escaped(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${ogLocale}" />`,
    `<meta property="og:site_name" content="${escaped(site)}" />`,
    `<meta property="og:title" content="${escaped(title)}" />`,
    `<meta property="og:description" content="${escaped(description)}" />`,
    `<link rel="canonical" href="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:url" content="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:image" content="${escaped(cardImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escaped(show.tagline)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escaped(title)}" />`,
    `<meta name="twitter:description" content="${escaped(description)}" />`,
    `<meta name="twitter:image" content="${escaped(cardImage)}" />`,
    `<meta name="twitter:image:alt" content="${escaped(show.tagline)}" />`,
  ].join('\n    ')
  const told = speakPlaylist(
    aboutOf(pageTextFor(show).replace(/<!--meta-->[\s\S]*<!--\/meta-->/, () => meta), description),
    entries,
    origin + url.pathname,
    show.site,
  )
  const headers: Record<string, string> = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }
  if (isPreviewRequest(url, show)) {
    headers['X-Robots-Tag'] = 'noindex, nofollow'
  }
  return new Response(told, { headers })
}

async function frequencyPage(request: Request, url: URL, show: Show, freq: FrequencyInfo) {
  const scheme = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1)
  const origin = `${scheme}://${request.headers.get('host') ?? url.host}`
  const bundle = bundleFor(show)
  const site = show.site
  const title = `${freq.name} · ${site}`
  const description = frequencyExcerptOf(freq, site)
  const cardImage = `${origin}/${bundle.named['card.png'] ?? names['card.png']}`
  const ogLocale = show.lang === 'fi' ? 'fi_FI' : 'en_US'
  const meta = [
    `<title>${escaped(title)}</title>`,
    `<meta name="description" content="${escaped(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${ogLocale}" />`,
    `<meta property="og:site_name" content="${escaped(site)}" />`,
    `<meta property="og:title" content="${escaped(title)}" />`,
    `<meta property="og:description" content="${escaped(description)}" />`,
    `<link rel="canonical" href="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:url" content="${escaped(origin + url.pathname)}" />`,
    `<meta property="og:image" content="${escaped(cardImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escaped(show.tagline)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escaped(title)}" />`,
    `<meta name="twitter:description" content="${escaped(description)}" />`,
    `<meta name="twitter:image" content="${escaped(cardImage)}" />`,
    `<meta name="twitter:image:alt" content="${escaped(show.tagline)}" />`,
  ].join('\n    ')
  const told = speakFrequency(
    aboutOf(pageTextFor(show).replace(/<!--meta-->[\s\S]*<!--\/meta-->/, () => meta), description),
    freq,
    origin + url.pathname,
    show.site,
  )
  const headers: Record<string, string> = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }
  if (isPreviewRequest(url, show)) {
    headers['X-Robots-Tag'] = 'noindex, nofollow'
  }
  return new Response(told, { headers })
}

Bun.serve({
  port: SERVER_PORT,
  hostname: '0.0.0.0',
  fetch: (request) => answer(request),
})

/** The Radio's answer to a request. */
async function answer(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const show = resolveShow(request, url, defaultShow)
  const archive = sending

  if (url.pathname === '/frequencies') {
    if (!cache || !cached) return json({ frequencies: [] })
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const now = cal ? cal.now : Date.now()
    const live = !show.calendar ? liveRevealOf(tactus.history, now, url.searchParams.get('reveal')) : undefined
    const scope = show.calendar
      ? { maxSong: BigInt(revealedDoors(show.calendar, now, cal!.overrideDay)) }
      : live?.preview && live.ceiling <= live.liveCeiling
        ? { maxSong: live.ceiling, live: true }
        : undefined
    return json({ frequencies: await eligibleFrequencies(now, scope) })
  }

  if (url.pathname === '/tactus') {
    const askedFreq = url.searchParams.get('f')?.trim()
    if (askedFreq) {
      const slug = frequencyAsked(`/f/${askedFreq}`)
      if (!slug) return json({ error: 'frequency not found' }, 404)
      if (!cache || !cached) return json({ error: 'the cache is away' }, 503)
      const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
      const now = Date.now()
      const visNow = cal ? cal.now : now
      const live = !show.calendar ? liveRevealOf(tactus.history, visNow, url.searchParams.get('reveal')) : undefined
      const scope = show.calendar
        ? { maxSong: BigInt(revealedDoors(show.calendar, visNow, cal!.overrideDay)) }
        : live?.preview && live.ceiling <= live.liveCeiling
          ? { maxSong: live.ceiling, live: true }
          : undefined
      const freqs = await eligibleFrequencies(visNow, scope)
      const freq = freqs.find((f) => f.slug === slug)
      if (!freq) return json({ error: 'frequency not found' }, 404)
      const candidates = await cache.frequencySongs(slug, visNow, scope)
      const { playing, next } = frequencyDeck.tick(slug, candidates, now)
      return json({
        now,
        show: show.id,
        archive,
        release: releaseOf,
        archiveVersion,
        frequency: { slug: freq.slug, name: freq.name, count: candidates.length },
        playing: told(playing, archive) ?? null,
        next: told(next, archive) ?? null,
      })
    }
    if (show.calendar) {
      const { now: calendarAt, preview, overrideDay } = calendarTimeFor(url, show.calendar)
      const revealed = revealedDoors(show.calendar, calendarAt, overrideDay)
      const available = calendarRevealed(show.calendar, calendarAt, overrideDay)
      const todayAiring = available.at(-1)
      const firstAiring = available[0]
      const nextReveal = overrideDay === undefined ? nextRevealAt(show.calendar, calendarAt) : null
      const describeDoor = async (a: Airing | undefined) => {
        if (!a) return null
        const held = await summary(a.song)
        return {
          song: a.song,
          session: sessionUrl(paths.session(a.song), archive),
          archive,
          seconds: a.seconds,
          ...(held?.name ? { name: held.name, slug: held.slug } : {}),
        }
      }
      return json({
        // Always return the real ticking clock for Receiver Tactus sync (never a frozen ?reveal= date)
        now: calendarNow(),
        show: show.id,
        mode: 'calendar',
        archive,
        release: releaseOf,
        archiveVersion,
        revealed,
        totalDoors: show.calendar.doors,
        doorLabel: show.calendar.doorLabel ?? 'Day',
        lastRevealAt: todayAiring?.begins ?? null,
        nextRevealAt: nextReveal,
        // Generic Receiver scheduled state refresh: wake up right when the next door opens (disabled while ?reveal= pinned)
        refreshAt: preview ? null : nextReveal,
        today: await describeDoor(todayAiring),
        first: await describeDoor(firstAiring),
        playing: null,
        next: null,
      })
    }
    const now = Date.now()
    const live = liveRevealOf(tactus.history, now, url.searchParams.get('reveal'))
    return json({
      now,
      show: show.id,
      archive,
      // the versions a Receiver compares with what it holds
      release: releaseOf,
      archiveVersion,
      revealed: String(live.ceiling),
      lastRevealAt: liveLastRevealAt(tactus.history, now),
      nextRevealAt: tactus.next?.begins ?? (tactus.playing ? endOf(tactus.playing) : null),
      playing: told(tactus.playing, archive) ?? null,
      next: told(tactus.next, archive) ?? null,
    })
  }

  if (url.pathname === '/songs') {
    // Songs that have aired (or been revealed on a calendar Show / live ?reveal=<songId>), newest first: nothing before its time
    const before = url.searchParams.get('before')
    const count = Math.min(30, Math.max(1, Number(url.searchParams.get('count')) || 12))
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const now = cal ? cal.now : Date.now()
    let source: Airing[]
    if (show.calendar) {
      source = calendarRevealed(show.calendar, now, cal!.overrideDay)
    } else {
      const live = liveRevealOf(tactus.history, now, url.searchParams.get('reveal'))
      if (live.preview) {
        const ahead = (await preparedAhead(live.ceiling, live.liveCeiling, now)).map((e) => e.airing)
        const seen = new Set<string>()
        const combined: Airing[] = []
        for (const a of tactus.history) {
          if (a.begins <= now && BigInt(a.song) <= live.ceiling && !seen.has(a.song)) {
            seen.add(a.song)
            combined.push(a)
          }
        }
        for (const a of ahead) {
          if (!seen.has(a.song)) {
            seen.add(a.song)
            combined.push(a)
          }
        }
        combined.sort((a, b) => (BigInt(a.song) < BigInt(b.song) ? -1 : BigInt(a.song) > BigInt(b.song) ? 1 : 0))
        source = combined
      } else {
        source = tactus.history.filter((a) => endOf(a) <= now)
      }
    }
    const aired = source
      .filter((a) => !before || !/^\d{1,400}$/.test(before) || BigInt(a.song) < BigInt(before))
      .slice(-count)
      .reverse()
    return json(aired.map((a) => told(a, archive)))
  }

  if (url.pathname === '/songs/after') {
    const song = url.searchParams.get('song') ?? ''
    if (!/^\d{1,400}$/.test(song)) return json({ error: 'a Song is asked for by its number' }, 400)
    if (show.calendar) {
      const { now, overrideDay } = calendarTimeFor(url, show.calendar)
      const available = calendarRevealed(show.calendar, now, overrideDay)
      const next = available.find((a) => BigInt(a.song) > BigInt(song))
      if (!next) return json({ done: true })
      const held = await summary(next.song)
      if (!held?.slug) return json({ done: true })
      return json({ song: next.song, name: held.name, slug: held.slug })
    }
    const now = Date.now()
    const live = liveRevealOf(tactus.history, now, url.searchParams.get('reveal'))
    const next = live.preview
      ? afterInReveal(
          song,
          tactus.history,
          (await preparedAhead(live.ceiling, live.liveCeiling, now)).map((e) => e.airing.song),
          live.ceiling,
          now,
        )
      : tactus.after(song)
    // a Song is asked for by its number, and answered with its link: without
    // a name it cannot be, and it is not aired then
    if ('song' in next) {
      const held = await summary(next.song)
      if (!held?.slug) return json({ live: true })
      return json({ ...next, name: held.name, slug: held.slug })
    }
    return json(next)
  }

  if (url.pathname === '/songs/page') {
    // every Song received (or time-revealed on a calendar Show, or unlocked via ?reveal=<songId>) so far,
    // newest first, found in the cache by what was asked; without it, from memory, all of them
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const now = cal ? cal.now : Date.now()
    const search = searchOf(url)
    const requested = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0))
    const count = Math.min(50, Math.max(1, Math.floor(Number(url.searchParams.get('count')) || 12)))
    const live = !show.calendar ? liveRevealOf(tactus.history, now, url.searchParams.get('reveal')) : undefined
    const aheadRows =
      live?.preview && live.ceiling > live.liveCeiling
        ? (await preparedAhead(live.ceiling, live.liveCeiling, now))
            .filter(({ session }) => matchesPreparedSearch(session, search))
            .reverse()
            .map(({ airing, session }) => ({
              song: airing.song,
              begins: airing.begins,
              seconds: airing.seconds,
              on: false,
              mood: session.mood ?? [],
              ...(session.name ? { name: session.name, slug: slugOf(session.name) } : {}),
            }))
        : []
    const scope = show.calendar
      ? { maxSong: BigInt(revealedDoors(show.calendar, now, cal!.overrideDay)) }
      : live?.preview && live.ceiling <= live.liveCeiling
        ? { maxSong: live.ceiling, live: true }
        : undefined
    if (cache && cached) {
      try {
        const frequency = search.q ? suggestFrequency(search.q, await eligibleFrequencies(now, scope)) : undefined
        if (!aheadRows.length) {
          return json({
            ...(await cache.page(search, requested, count, now, scope)),
            searched: true,
            ...(frequency ? { frequency } : {}),
          })
        }
        const probe = await cache.page(search, 0, 0, now, scope)
        const merged = mergeAheadIntoPage(aheadRows, probe.total, requested, count)
        const tail = merged.baseCount > 0 ? (await cache.page(search, merged.baseOffset, merged.baseCount, now, scope)).songs : []
        return json({
          total: merged.total,
          offset: merged.offset,
          songs: [...merged.aheadSlice, ...tail],
          searched: true,
          ...(frequency ? { frequency } : {}),
        })
      } catch (error) {
        console.warn(`the cache of the Songs received is away: ${(error as Error).message}`)
        cached = false
      }
    }
    const received = show.calendar
      ? [...calendarRevealed(show.calendar, now, cal!.overrideDay)].reverse()
      : tactus.history
          .filter((a) => a.begins <= now && (!live?.preview || BigInt(a.song) <= live.ceiling))
          .reverse()
    if (aheadRows.length) {
      const merged = mergeAheadIntoPage(aheadRows, received.length, requested, count)
      const tail = await Promise.all(
        received.slice(merged.baseOffset, merged.baseOffset + merged.baseCount).map(async (a) => ({
          song: a.song,
          begins: a.begins,
          seconds: a.seconds,
          on: endOf(a) > now,
          ...(await summary(a.song)),
        })),
      )
      return json({ total: merged.total, offset: merged.offset, songs: [...merged.aheadSlice, ...tail] })
    }
    const total = received.length
    const offset = Math.min(total, requested)
    const songs = await Promise.all(
      received.slice(offset, offset + count).map(async (a) => ({
        song: a.song,
        begins: a.begins,
        seconds: a.seconds,
        on: show.calendar ? false : endOf(a) > now,
        ...(await summary(a.song)),
      })),
    )
    return json({ total, offset, songs })
  }

  if (url.pathname === '/pulse') {
    if (show.calendar) {
      const { now, overrideDay } = calendarTimeFor(url, show.calendar)
      const revealed = revealedDoors(show.calendar, now, overrideDay)
      const available = calendarRevealed(show.calendar, now, overrideDay)
      return json({
        alive: true,
        mode: 'calendar',
        now: calendarNow(),
        lastRevealAt: available.at(-1)?.begins ?? null,
        nextRevealAt: overrideDay === undefined ? nextRevealAt(show.calendar, now) : null,
        release: releaseOf,
        revealed,
        available: available.length,
        totalDoors: show.calendar.doors,
      })
    }
    const now = Date.now()
    const pulse = tactus.pulse()
    const playing = tactus.playing
    const next = tactus.next
    return json(
      {
        ...pulse,
        now,
        lastRevealAt: liveLastRevealAt(tactus.history, now),
        nextRevealAt: next?.begins ?? (playing ? endOf(playing) : null),
        revealed: String(liveRevealedCeiling(tactus.history, now)),
        release: releaseOf,
        song: playing ? playing.song : undefined,
        beganAgo: playing ? Math.round((now - playing.begins) / 1000) : undefined,
        lasts: playing ? Math.round(playing.seconds) : undefined,
      },
      pulse.alive ? 200 : 503,
    )
  }

  if (url.pathname === '/sitemap.xml') {
    // every Song's address, and nothing else: the Songs received that have their intro, which is
    // every Song a search may quote by Rezzy's words, and no Song by its number alone. The first
    // time it is asked for, it waits a little for the Songs to have been asked about
    await Promise.race([firstIntros, new Promise((resolve) => setTimeout(resolve, 20_000))])
    // a Radio that has only just begun has not yet asked: an empty list now would be taken (and kept) for the whole list, so it says 'later'
    if (!learnedOnce) return new Response(null, { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } })
    const namesRes = await readConditional<Record<string, string>>(paths.names)
    const names = namesRes.status === 'missing' ? {} : namesRes.value
    const namesTag = namesRes.status === 'missing' ? '' : (namesRes.etag ?? String(Object.keys(names).length))
    const origin = `${request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1)}://${request.headers.get('host') ?? url.host}`
    const received = show.calendar
      ? calendarRevealed(show.calendar, calendarNow()).map((a) => a.song)
      : tactus.history.filter((a) => a.mode !== 'encore' && a.begins <= Date.now()).map((a) => a.song)
    const cacheKey = `${origin}|${introduced.size}|${namesTag}|${received.length}|${received.at(-1) ?? ''}`
    if (!sitemapCache || sitemapCache.key !== cacheKey) {
      const slugs = new Map<string, string>()
      for (const [slug, song] of Object.entries(names)) slugs.set(song, slug)
      sitemapCache = { key: cacheKey, xml: sitemapOf(origin, received, introduced, slugs) }
    }
    return new Response(sitemapCache.xml, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    })
  }
  // everyone may look; where the Songs are listed is said, so that a crawler need not guess it
  if (url.pathname === '/robots.txt') {
    const scheme = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1)
    return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${scheme}://${request.headers.get('host') ?? url.host}/sitemap.xml\n`, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'max-age=3600' },
    })
  }
  if (url.pathname === '/' || url.pathname === '/index.html') return page(request, url, show)
  const askedFreqSlug = frequencyAsked(url.pathname)
  if (askedFreqSlug) {
    if (!cache || !cached) return new Response(null, { status: 503, headers: { 'retry-after': '5' } })
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const now = cal ? cal.now : Date.now()
    const live = !show.calendar ? liveRevealOf(tactus.history, now, url.searchParams.get('reveal')) : undefined
    const scope = show.calendar
      ? { maxSong: BigInt(revealedDoors(show.calendar, now, cal!.overrideDay)) }
      : live?.preview && live.ceiling <= live.liveCeiling
        ? { maxSong: live.ceiling, live: true }
        : undefined
    const freq = (await eligibleFrequencies(now, scope)).find((f) => f.slug === askedFreqSlug)
    if (!freq) return new Response(null, { status: 404 })
    return frequencyPage(request, url, show, freq)
  }
  const askedPlaylistJson = playlistJsonAsked(url.pathname)
  if (askedPlaylistJson) {
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const got = await resolvePlaylist(askedPlaylistJson, show, url, cal?.now, cal?.overrideDay)
    if (got === 'unknown') return json({ error: 'the Archive did not answer' }, 503)
    if (got === 'missing') return json({ error: 'playlist not found' }, 404)
    return json({
      slug: askedPlaylistJson,
      archive,
      songs: got.entries.map((entry) => ({
        ...entry,
        session: sessionUrl(paths.session(entry.song), archive),
      })),
    })
  }
  const askedPlaylist = playlistAsked(url.pathname)
  if (askedPlaylist) {
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    const got = await resolvePlaylist(askedPlaylist, show, url, cal?.now, cal?.overrideDay)
    if (got === 'unknown') return new Response(null, { status: 503, headers: { 'retry-after': '5' } })
    if (got === 'missing') return new Response(null, { status: 404 })
    return playlistPage(request, url, show, got.entries)
  }
  // A Song's only address: its number, and the slug its name makes. A wrong
  // slug or an unrevealed future Song is not found, like any path that is not
  // the link: the Radio says nothing of a Song it does not link yet.
  const asked = addressAsked(url.pathname)
  if (asked) {
    const cal = show.calendar ? calendarTimeFor(url, show.calendar) : undefined
    if (!isSongRevealed(show, asked.song, url, cal?.now, cal?.overrideDay)) return new Response(null, { status: 404 })
    const got = asked.song !== '0' ? await sessionOf(asked.song) : 'missing'
    // the Archive did not answer: the Song may well be there, so say "later", not "never"
    if (got === 'unknown') return new Response(null, { status: 503, headers: { 'retry-after': '5' } })
    const session = got === 'missing' ? undefined : got.found
    if (session?.name && linkOf(session)?.slug === asked.slug) return page(request, url, show, BigInt(asked.song), session)
    return new Response(null, { status: 404 })
  }

  const name = normalize(url.pathname).slice(1)
  const showBundle = bundleFor(show)
  const findPart = (b: PageBundle): { part: PageFile; byHash: boolean } | undefined => {
    if (Object.hasOwn(b.files, name)) return { part: b.files[name]!, byHash: true }
    if (Object.hasOwn(b.named, name)) return { part: b.files[b.named[name]!]!, byHash: false }
    return undefined
  }
  const found =
    findPart(showBundle) ??
    Object.values(bundles)
      .map((b) => (Object.hasOwn(b.files, name) ? { part: b.files[name]!, byHash: true } : undefined))
      .find(Boolean)
  if (found) {
    const { part, byHash } = found
    const cache = part.immutable && byHash ? 'public, max-age=31536000, immutable' : 'no-cache'
    return new Response(Bun.file(part.file), {
      headers: { 'Content-Type': part.type, 'Cache-Control': cache },
    })
  }
  return new Response(null, { status: 404 })
}

const calendarBanner = defaultShow.calendar
  ? calendarDay !== undefined
    ? ` [calendar override: day ${calendarDay}/${defaultShow.calendar.doors}]`
    : process.env.CALENDAR_START
      ? ` [calendar clock from ${process.env.CALENDAR_START}: ${revealedDoors(defaultShow.calendar, calendarNow())}/${defaultShow.calendar.doors} revealed]`
      : ` [calendar: ${defaultShow.calendar.timeZone} midnight, ${revealedDoors(defaultShow.calendar, calendarNow())}/${defaultShow.calendar.doors} revealed]`
  : ''
console.log(`The Radio (${defaultShow.site}${calendarBanner}) is on, on port ${SERVER_PORT}, reading the Archive at ${reading}`)

function rest(signal: string) {
  console.log(`The Radio rests (${signal}). The Tactus is remembered.`)
  process.exit(0)
}
process.on('SIGTERM', () => rest('SIGTERM'))
process.on('SIGINT', () => rest('SIGINT'))
