// The sitemap (plan "Song names"): every Song's address, and nothing else, but only once the Song
// has its intro. A search quotes a Song by what Rezzy says of it (see `excerptOf` in speaks.ts),
// and a Song is not put before a crawler until it has those words. An intro is made after its Song
// has aired, so a new Song comes to the sitemap a little after it has been heard, and the Songs the
// Archive held before intros were made come to it as theirs are made.

import type { DjDeclaration } from 'archive'
import { escaped } from './speaks.js'
import type { IntroCheck } from './store.js'

/** Whether a declaration says words: what a Song's excerpt is made of. */
export const saysWords = (declaration: DjDeclaration | undefined): boolean => !!declaration?.parts?.intro?.speech?.text?.trim()

/** Outcome of probing a Song's DJ intro: found declaration, confirmed missing (404/403), or transient unknown error. */
export type IntroProbe = { found: DjDeclaration } | 'missing' | 'unknown' | DjDeclaration | undefined

export type LearnOptions = {
  /** Max concurrent fetches (default 8). */
  few?: number
  /** Current epoch ms (default Date.now()). */
  now?: number
  /** Optional map of Song number -> airing timestamp (ms) used to distinguish recent vs old Songs. */
  beginsBySong?: ReadonlyMap<string, number>
  /** Songs aired within this window are re-checked frequently (default 48 hours). */
  recentWindowMs?: number
  /** Minimum interval between re-checks of recent missing-intro Songs (default 9 minutes). */
  recentRetryMs?: number
  /** Minimum interval between re-checks of older missing-intro Songs (default 24 hours). */
  oldRetryMs?: number
  /** Bypass backoff (e.g. after Archive version bump). */
  force?: boolean
  /** Called periodically with newly probed outcomes so callers can persist them in batches. */
  onBatch?: (checks: IntroCheck[]) => Promise<void> | void
  /** Flush size for `onBatch` (default 50). */
  batchSize?: number
}

const DEFAULT_RECENT_WINDOW_MS = 48 * 60 * 60_000
const DEFAULT_RECENT_RETRY_MS = 9 * 60_000
const DEFAULT_OLD_RETRY_MS = 24 * 60 * 60_000

/**
 * The Songs known to have their intro, plus backoff timestamps for Songs previously confirmed missing.
 * Hydrated from `SongStore` on startup so restarts do not re-probe thousands of Songs.
 */
export class Introduced {
  private readonly done = new Set<string>()
  private readonly missingCheckedAt = new Map<string, number>()

  has(song: string): boolean {
    return this.done.has(song)
  }

  get size(): number {
    return this.done.size
  }

  /** Number of Songs with persisted intro state (either present or confirmed missing). */
  get tracked(): number {
    return this.done.size + this.missingCheckedAt.size
  }

  /** Hydrates in-memory state from persisted `SongStore.introStates()`. */
  seed(states: ReadonlyMap<string, IntroCheck>) {
    for (const check of states.values()) {
      if (check.hasIntro) {
        this.done.add(check.song)
        this.missingCheckedAt.delete(check.song)
      } else if (!this.done.has(check.song)) {
        const prev = this.missingCheckedAt.get(check.song)
        if (prev === undefined || check.checkedAt > prev) this.missingCheckedAt.set(check.song, check.checkedAt)
      }
    }
  }

  /** Clears backoff timestamps for missing intros (e.g. after a rewrite/version bump) without forgetting known intros. */
  resetBackoff() {
    this.missingCheckedAt.clear()
  }

  /** Whether a Song without a known intro is due for a probe right now given its airing age and backoff policy. */
  isDue(
    song: string,
    {
      now = Date.now(),
      beginsBySong,
      recentWindowMs = DEFAULT_RECENT_WINDOW_MS,
      recentRetryMs = DEFAULT_RECENT_RETRY_MS,
      oldRetryMs = DEFAULT_OLD_RETRY_MS,
      force = false,
    }: Pick<LearnOptions, 'now' | 'beginsBySong' | 'recentWindowMs' | 'recentRetryMs' | 'oldRetryMs' | 'force'> = {},
  ): boolean {
    if (this.done.has(song)) return false
    if (force) return true
    const last = this.missingCheckedAt.get(song)
    if (last === undefined) return true
    const begins = beginsBySong?.get(song)
    const isRecent = begins !== undefined && now - begins <= recentWindowMs
    const interval = isRecent ? recentRetryMs : oldRetryMs
    return now - last >= interval
  }

  /**
   * Asks, `few` at a time, about every Song of `songs` not yet known to have its intro (and due
   * under backoff when options are given), keeping those with words and recording missing-intro
   * check timestamps. Returns how many new intros it learned of.
   */
  async learn(
    songs: Iterable<string>,
    declaration: (song: string) => Promise<IntroProbe>,
    fewOrOpts: number | LearnOptions = 8,
  ): Promise<number> {
    const opts: LearnOptions = typeof fewOrOpts === 'number' ? { few: fewOrOpts } : fewOrOpts
    const few = opts.few ?? 8
    const now = opts.now ?? Date.now()
    const useBackoff = typeof fewOrOpts !== 'number'
    const batchSize = opts.batchSize ?? 50
    const asking = [...new Set(songs)].filter((song) =>
      useBackoff ? this.isDue(song, { ...opts, now }) : !this.done.has(song),
    )
    let learned = 0
    const pending: IntroCheck[] = []
    const flush = async () => {
      if (!pending.length || !opts.onBatch) return
      const batch = pending.splice(0, pending.length)
      await opts.onBatch(batch)
    }

    const work = async () => {
      for (let song = asking.shift(); song !== undefined; song = asking.shift()) {
        let probe: IntroProbe
        try {
          probe = await declaration(song)
        } catch {
          probe = 'unknown'
        }
        if (probe === 'unknown') continue
        const found = probe === 'missing' || probe === undefined ? undefined : 'found' in probe ? probe.found : probe
        if (saysWords(found)) {
          this.done.add(song)
          this.missingCheckedAt.delete(song)
          learned++
          pending.push({ song, hasIntro: true, checkedAt: now })
        } else if (probe === 'missing' || probe === undefined || found !== undefined) {
          this.missingCheckedAt.set(song, now)
          pending.push({ song, hasIntro: false, checkedAt: now })
        }
        if (pending.length >= batchSize) await flush()
      }
    }
    await Promise.all(Array.from({ length: Math.min(few, asking.length) }, work))
    await flush()
    return learned
  }
}

const sortable = (song: string) => `${String(song.length).padStart(4, '0')}:${song}`

/**
 * The sitemap: the address of each of `songs` that has its intro and is named, newest first.
 * `slugs` is each Song's slug, by its number.
 */
export function sitemapOf(origin: string, songs: Iterable<string>, introduced: { has(song: string): boolean }, slugs: ReadonlyMap<string, string>): string {
  const urls = [...new Set(songs)]
    .filter((song) => introduced.has(song) && slugs.has(song))
    .sort((a, b) => (sortable(a) < sortable(b) ? 1 : -1))
    .map((song) => `  <url>\n    <loc>${escaped(`${origin}/s/${song}/${encodeURIComponent(slugs.get(song)!)}`)}</loc>\n  </url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}
