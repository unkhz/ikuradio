import { describe, expect, it } from 'bun:test'
import { afterInReveal, aheadSongIds, isLiveSongRevealed, liveLastRevealAt, liveRevealedCeiling, liveRevealOf, mergeAheadIntoPage } from './reveal.js'
import type { Airing } from './tactus.js'

describe('live n + 1 reveal rules', () => {
  const minute = 60_000
  const history: Airing[] = [
    { song: '3759', begins: 0, seconds: 300 },
    { song: '3760', begins: 5 * minute, seconds: 300 },
    // Queued next song (`n + 1`), scheduled to start when 3760 ends at minute 10
    { song: '3761', begins: 10 * minute, seconds: 300 },
  ]

  it('keeps n + 1 and further prepared songs hidden until song n ends and n + 1 begins', () => {
    // Mid-way through Song 3760 (minute 7): 3760 is revealed, 3761+ are still hidden
    const during = liveRevealOf(history, 7 * minute)
    expect(during).toEqual({ ceiling: 3760n, liveCeiling: 3760n, preview: false })
    expect(isLiveSongRevealed('3759', during.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3760', during.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3761', during.ceiling)).toBe(false)
    expect(isLiveSongRevealed('3762', during.ceiling)).toBe(false)

    // 1ms before Song 3760 ends: still hidden
    expect(liveRevealedCeiling(history, 10 * minute - 1)).toBe(3760n)

    // Exact moment Song 3760 ends and 3761 begins: 3761 (`n + 1`) is revealed, 3762 remains hidden
    const after = liveRevealOf(history, 10 * minute)
    expect(after).toEqual({ ceiling: 3761n, liveCeiling: 3761n, preview: false })
    expect(isLiveSongRevealed('3761', after.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3762', after.ceiling)).toBe(false)
  })

  it('returns ceiling 0 when no song has begun airing yet', () => {
    expect(liveRevealedCeiling([], 1000)).toBe(0n)
    expect(liveRevealedCeiling([{ song: '1', begins: 20_000, seconds: 300 }], 1000)).toBe(0n)
    expect(isLiveSongRevealed('1', 0n)).toBe(false)
  })

  it('computes liveLastRevealAt as the most recent begins <= nowMs', () => {
    expect(liveLastRevealAt([], 7 * minute)).toBeNull()
    expect(liveLastRevealAt(history, 7 * minute)).toBe(5 * minute)
    expect(liveLastRevealAt(history, 10 * minute - 1)).toBe(5 * minute)
    expect(liveLastRevealAt(history, 10 * minute)).toBe(10 * minute)
  })

  it('unlocks prepared-ahead songs up to ?reveal=<songId> while keeping higher songs hidden', () => {
    const preview = liveRevealOf(history, 7 * minute, '3763')
    expect(preview).toEqual({ ceiling: 3763n, liveCeiling: 3760n, preview: true, revealSong: 3763n })
    expect(isLiveSongRevealed('3760', preview.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3761', preview.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3763', preview.ceiling)).toBe(true)
    expect(isLiveSongRevealed('3764', preview.ceiling)).toBe(false)

    // Malformed ?reveal values (e.g. dates or garbage) fall back safely to live ceiling
    expect(liveRevealOf(history, 7 * minute, '2026-12-05')).toEqual({ ceiling: 3760n, liveCeiling: 3760n, preview: false })
  })

  it('selects prepared-ahead Archive song IDs strictly between liveCeiling and maxSong in ascending order', () => {
    const archive = ['3759', '3760', '3763', '3761', '3762', '3764', '3761', 'bad']
    expect(aheadSongIds(archive, 3760n, 3763n)).toEqual(['3761', '3762', '3763'])
    expect(aheadSongIds(archive, 3760n, 3760n)).toEqual([])
    expect(aheadSongIds(archive, 3760n, 3758n)).toEqual([])
  })

  it('paginates cleanly across prepended prepared-ahead songs and aired songs', () => {
    const ahead = ['3763', '3762', '3761']
    expect(mergeAheadIntoPage(ahead, 100, 0, 5)).toEqual({
      aheadSlice: ['3763', '3762', '3761'],
      baseOffset: 0,
      baseCount: 2,
      total: 103,
      offset: 0,
    })
    expect(mergeAheadIntoPage(ahead, 100, 2, 5)).toEqual({
      aheadSlice: ['3761'],
      baseOffset: 0,
      baseCount: 4,
      total: 103,
      offset: 2,
    })
    expect(mergeAheadIntoPage(ahead, 100, 5, 10)).toEqual({
      aheadSlice: [],
      baseOffset: 2,
      baseCount: 10,
      total: 103,
      offset: 5,
    })
    expect(mergeAheadIntoPage(ahead, 100, 0, 2)).toEqual({
      aheadSlice: ['3763', '3762'],
      baseOffset: 0,
      baseCount: 0,
      total: 103,
      offset: 0,
    })
  })

  it('steps through revealed and prepared-ahead songs in /songs/after when previewing', () => {
    const aheadAsc = ['3761', '3762', '3763']
    expect(afterInReveal('3759', history, aheadAsc, 3763n, 7 * minute)).toEqual({ song: '3760' })
    expect(afterInReveal('3760', history, aheadAsc, 3763n, 7 * minute)).toEqual({ song: '3761' })
    expect(afterInReveal('3762', history, aheadAsc, 3763n, 7 * minute)).toEqual({ song: '3763' })
    expect(afterInReveal('3763', history, aheadAsc, 3763n, 7 * minute)).toEqual({ live: true })
  })
})
