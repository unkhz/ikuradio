// Clean, atomic process for replacing unrevealed Songs (e.g. Advent doors
// prepared ahead of their Finland-midnight reveal, or buffered live Songs
// before they have aired):
//
//   1. Guards against accidentally removing already-revealed or aired Songs
//      (unless `force: true` is passed explicitly).
//   2. Removes their Session + intro JSONs, index entries, and worn slugs from
//      the Archive, and stamps `version.json` so every Radio instance clears
//      its in-memory catalog, cards, summaries, and SQLite/FTS5 cache on its
//      next poll.
//   3. Trims matching Songs from the local `diary.jsonl` and `thoughts/*.jsonl`
//      and syncs both back to the Archive so homecoming can never restore them.
//   4. Optionally purges Cloudflare's edge cache for the removed Session URLs
//      when Cloudflare credentials are configured.

import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { paths, type ArchiveStore } from 'archive'
import { revealedDoors, type Show } from 'shows'
import { StudioCache } from './cache.js'
import { Diary } from './diary.js'

export type RewindOptions = {
  show: Show
  songs: readonly string[]
  store: ArchiveStore
  memoryDir: string
  /** Allow rewinding a Song that has already been revealed or aired (defaults to false). */
  force?: boolean
  /** Current clock in ms (defaults to Date.now()). */
  nowMs?: number
  /** Highest Song number already aired on a live Show (optional guard for non-calendar Shows). */
  airedCeiling?: bigint
  /** Optional public archive base URL (e.g. `https://archive.ikurad.io/shows/joulu/`) for Cloudflare cache purge. */
  publicArchiveUrl?: string
  /** Optional Cloudflare API credentials for immediate edge cache purge of replaced Session JSONs. */
  cloudflare?: { token: string; zoneId: string; fetch?: typeof fetch }
}

export type RewindResult = {
  songs: string[]
  removedSessions: string[]
  archiveVersion: string
  diaryRemoved: number
  thoughtsRemoved: number
  purgedUrls: string[]
}

/** Validates that every requested Song is a positive integer and (unless `force`) has not been revealed or aired yet. */
export function guardUnrevealed(
  show: Show,
  songs: readonly string[],
  { force = false, nowMs = Date.now(), airedCeiling }: { force?: boolean; nowMs?: number; airedCeiling?: bigint } = {},
): string[] {
  const normalized = [...new Set(songs.map((s) => s.trim()).filter(Boolean))]
  if (normalized.length === 0) throw new Error('rewind requires at least one Song number')
  for (const s of normalized) {
    if (!/^[1-9]\d*$/.test(s)) throw new Error(`invalid Song number: "${s}"`)
  }
  normalized.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0))
  if (force) return normalized

  if (show.calendar) {
    const revealed = BigInt(revealedDoors(show.calendar, nowMs))
    const blocked = normalized.filter((s) => BigInt(s) <= revealed)
    if (blocked.length) {
      throw new Error(
        `refusing to rewind already-revealed ${show.id} door${blocked.length === 1 ? '' : 's'} ${blocked.join(', ')} (revealed ceiling: ${revealed}); pass --force to override`,
      )
    }
  } else if (airedCeiling !== undefined) {
    const blocked = normalized.filter((s) => BigInt(s) <= airedCeiling)
    if (blocked.length) {
      throw new Error(
        `refusing to rewind already-aired ${show.id} Song${blocked.length === 1 ? '' : 's'} ${blocked.join(', ')} (aired ceiling: ${airedCeiling}); pass --force to override`,
      )
    }
  }
  return normalized
}

/** Filters JSONL lines in-place, returning how many lines were removed. */
async function filterJsonl(file: string, keep: (parsed: Record<string, unknown>) => boolean): Promise<number> {
  if (!existsSync(file)) return 0
  const raw = await readFile(file, 'utf8')
  const lines = raw.split('\n').filter((l) => l.trim().length > 0)
  const kept: string[] = []
  let removed = 0
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>
      if (keep(parsed)) kept.push(line)
      else removed++
    } catch {
      kept.push(line)
    }
  }
  if (removed > 0) {
    await writeFile(file, kept.length ? `${kept.join('\n')}\n` : '')
  }
  return removed
}

/** Atomically rewinds unrevealed Songs from Archive, local Studio diary/thoughts, Archive backups, and edge caches. */
export async function rewindSongs({
  show,
  songs,
  store,
  memoryDir,
  force = false,
  nowMs = Date.now(),
  airedCeiling,
  publicArchiveUrl,
  cloudflare,
}: RewindOptions): Promise<RewindResult> {
  if (!store.rewind) throw new Error('ArchiveStore does not support rewind()')
  const targets = guardUnrevealed(show, songs, { force, nowMs, airedCeiling })
  const drop = new Set(targets)

  // 1. Archive rewind: delete Session + intro JSONs, update index.json + names.json, bump version.json
  const { removed: removedSessions, version: archiveVersion } = await store.rewind(targets)

  // 1b. Keep local StudioCache consistent if present on this machine
  const cacheFile = join(memoryDir, 'cache.sqlite')
  if (existsSync(cacheFile)) {
    const localCache = new StudioCache(cacheFile)
    try {
      localCache.removeSongs(targets)
      await localCache.refreshEtags(publicArchiveUrl).catch(() => {})
    } finally {
      localCache.close()
    }
  }

  // 2. Local diary cleanup + backup sync to Archive
  const diaryFile = join(memoryDir, 'diary.jsonl')
  const diaryRemoved = await filterJsonl(diaryFile, (page) => {
    const num = (page.song as { number?: string } | undefined)?.number
    return !num || !drop.has(String(num))
  })
  if (diaryRemoved > 0 && existsSync(diaryFile)) {
    const diary = new Diary(diaryFile)
    const books = await diary.books()
    await store.putDiary({ writing: diaryFile, books: books.map(({ file }) => file) })
  }

  // 3. Local thoughts cleanup + backup sync to Archive
  const thoughtsDir = join(memoryDir, 'thoughts')
  let thoughtsRemoved = 0
  if (existsSync(thoughtsDir)) {
    const files = (await readdir(thoughtsDir)).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort()
    for (const file of files) {
      const full = join(thoughtsDir, file)
      const n = await filterJsonl(full, (entry) => !entry.song || !drop.has(String(entry.song)))
      if (n > 0) {
        thoughtsRemoved += n
        await store.putThoughts(full)
      }
    }
  }

  // 4. Optional Cloudflare edge cache purge for replaced Session JSONs
  const purgedUrls: string[] = []
  if (cloudflare?.token && cloudflare?.zoneId && publicArchiveUrl) {
    const base = publicArchiveUrl.endsWith('/') ? publicArchiveUrl : `${publicArchiveUrl}/`
    const urls = targets.flatMap((song) => [new URL(paths.session(song), base).href, new URL(paths.intro(song), base).href])
    const doFetch = cloudflare.fetch ?? fetch
    const res = await doFetch(`https://api.cloudflare.com/client/v4/zones/${cloudflare.zoneId}/purge_cache`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cloudflare.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: urls }),
      signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) purgedUrls.push(...urls)
    else console.warn(`Cloudflare cache purge returned ${res.status}: ${await res.text().catch(() => '')}`)
  }

  return {
    songs: targets,
    removedSessions,
    archiveVersion,
    diaryRemoved,
    thoughtsRemoved,
    purgedUrls,
  }
}
