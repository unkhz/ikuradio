// Live `n + 1` reveal rules for non-calendar Shows (main ikuradio):
// Multiple Songs may be prepared ahead in the Archive, staying hidden until
// the preceding Song ends and `n + 1` begins airing (`begins <= now`).
// An explicit `?reveal=<songId>` preview parameter unlocks prepared Songs
// up to `<songId>` for inspection/capture without affecting public visibility,
// the SQLite cache, or the sitemap.

import { parseRevealSong } from 'shows'
import type { Airing } from './tactus.js'

const positiveSongId = /^[1-9]\d{0,399}$/

const order = (a: string, b: string) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0)

/**
 * Highest Song number that has already begun airing (`begins <= nowMs`) in
 * the live Tactus history, or `0n` if nothing has begun yet.
 * A queued `next` Song (`begins > nowMs`) is excluded until the current Song
 * ends and `n + 1` begins.
 */
export function liveRevealedCeiling(history: readonly Airing[], nowMs: number): bigint {
  let max = 0n
  for (const airing of history) {
    if (airing.begins > nowMs) continue
    if (!positiveSongId.test(airing.song)) continue
    const id = BigInt(airing.song)
    if (id > max) max = id
  }
  return max
}

export type LiveReveal = {
  /** Effective maximum visible Song ID for this request. */
  ceiling: bigint
  /** Real live ceiling (`n` currently airing/aired, advancing to `n + 1` when `n` ends). */
  liveCeiling: bigint
  /** True when an explicit `?reveal=<songId>` preview override is active. */
  preview: boolean
  /** Parsed `?reveal=<songId>` value when `preview` is true. */
  revealSong?: bigint
}

/** Resolves the effective live reveal state for a request, honoring `?reveal=<songId>`. */
export function liveRevealOf(history: readonly Airing[], nowMs: number, rawReveal?: string | null): LiveReveal {
  const liveCeiling = liveRevealedCeiling(history, nowMs)
  const revealSong = parseRevealSong(rawReveal)
  if (revealSong !== undefined) {
    return { ceiling: revealSong, liveCeiling, preview: true, revealSong }
  }
  return { ceiling: liveCeiling, liveCeiling, preview: false }
}

/**
 * Timestamp (UTC epoch ms) of the most recently revealed Song in `history`
 * (`begins <= nowMs`), or `null` if no Song has begun airing yet.
 */
export function liveLastRevealAt(history: readonly Airing[], nowMs: number): number | null {
  let latest: number | null = null
  for (const airing of history) {
    if (airing.begins > nowMs) continue
    if (!positiveSongId.test(airing.song)) continue
    if (latest === null || airing.begins > latest) latest = airing.begins
  }
  return latest
}

/** Whether `song` is visible under the effective live reveal `ceiling`. */
export function isLiveSongRevealed(song: string, ceiling: bigint): boolean {
  if (!positiveSongId.test(song)) return false
  return BigInt(song) <= ceiling
}

/**
 * Prepared-ahead Song IDs in the Archive that sit strictly above `liveCeiling`
 * and at or below `maxSong`, deduplicated and sorted ascending.
 */
export function aheadSongIds(archiveSongs: readonly string[], liveCeiling: bigint, maxSong: bigint): string[] {
  if (maxSong <= liveCeiling) return []
  const seen = new Set<string>()
  for (const song of archiveSongs) {
    if (!positiveSongId.test(song)) continue
    const id = BigInt(song)
    if (id > liveCeiling && id <= maxSong) seen.add(song)
  }
  return [...seen].sort(order)
}

/**
 * Computes pagination slices when prepending `aheadDesc` (newest-first prepared
 * Songs above `liveCeiling`) in front of `baseTotal` aired Songs.
 */
export function mergeAheadIntoPage<T>(
  aheadDesc: readonly T[],
  baseTotal: number,
  offset: number,
  count: number,
): { aheadSlice: T[]; baseOffset: number; baseCount: number; total: number; offset: number } {
  const total = aheadDesc.length + baseTotal
  const clampedOffset = Math.min(total, Math.max(0, offset))
  const aheadSlice = aheadDesc.slice(clampedOffset, clampedOffset + count)
  const baseOffset = Math.max(0, clampedOffset - aheadDesc.length)
  const baseCount = Math.max(0, count - aheadSlice.length)
  return { aheadSlice, baseOffset, baseCount, total, offset: clampedOffset }
}

/**
 * Next Song after `song` when previewing with `?reveal=<songId>`, stepping
 * through revealed live history and prepared-ahead Songs up to `ceiling`.
 */
export function afterInReveal(
  song: string,
  history: readonly Airing[],
  aheadAsc: readonly string[],
  ceiling: bigint,
  nowMs: number,
): { song: string } | { live: true } {
  if (!/^\d{1,400}$/.test(song)) return { live: true }
  const current = BigInt(song)
  const candidates = new Set<string>()
  for (const airing of history) {
    if (airing.begins > nowMs) continue
    if (!positiveSongId.test(airing.song)) continue
    if (BigInt(airing.song) <= ceiling) candidates.add(airing.song)
  }
  for (const id of aheadAsc) {
    if (positiveSongId.test(id) && BigInt(id) <= ceiling) candidates.add(id)
  }
  const next = [...candidates].sort(order).find((id) => BigInt(id) > current)
  return next ? { song: next } : { live: true }
}
