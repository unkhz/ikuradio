import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { liveReached, nextTask, nextWork, queuedCount, waitingAfter } from './beat.js'

describe('waitingAfter', () => {
  it('counts the Songs after the one the Radio has reached', () => {
    expect(waitingAfter(['10', '11', '12', '13'], '11')).toBe(2)
  })

  it('counts from the last Song that aired, while the Radio holds its breath', () => {
    // the Archive keeps the words of many Songs for looking back; they are not waiting
    const kept = Array.from({ length: 500 }, (_, i) => `${i}`)
    expect(waitingAfter(kept, '499')).toBe(0)
  })

  it('counts everything when the Radio has never played', () => {
    expect(waitingAfter(['3', '4'], null)).toBe(2)
  })
})

describe('liveReached', () => {
  it('is the next Song if it is live, else the one playing', () => {
    expect(liveReached({ playing: { song: '5' }, next: { song: '6' } })).toBe('6')
    expect(liveReached({ playing: { song: '5' }, next: null })).toBe('5')
  })

  it('is never an encore\'s number, which says nothing of how far the live show has come', () => {
    expect(liveReached({ playing: { song: '300', mode: 'encore' }, next: null })).toBeUndefined()
    expect(liveReached({ playing: { song: '300', mode: 'encore' }, next: { song: '1182' } })).toBe('1182')
    expect(liveReached({ playing: { song: '5' }, next: { song: '300', mode: 'encore' } })).toBe('5')
  })
})

describe('nextWork', () => {
  const base = { ahead: 2, every: 12 * 60_000, restUntil: 0, now: 1_000_000_000 }
  const long = base.now - 60 * 60_000
  const lately = base.now - 60_000

  it('spends the slack on intros when enough Songs wait', () => {
    expect(nextWork({ ...base, waiting: 2, since: lately })).toBe('intros')
  })

  it('lets be, while intros are rested and enough Songs wait', () => {
    expect(nextWork({ ...base, waiting: 2, since: lately, restUntil: base.now + 1000 })).toBe('rest')
  })

  it('calls a Studio when too few Songs wait and intros were made lately', () => {
    expect(nextWork({ ...base, waiting: 1, since: lately })).toBe('studio')
    expect(nextWork({ ...base, waiting: 0, since: long })).toBe('studio')
  })

  it('makes intros before the next Studio when a Song waits and none have been made for a while', () => {
    expect(nextWork({ ...base, waiting: 1, since: long })).toBe('intros')
  })

  it('calls a Studio rather than make intros that are rested', () => {
    expect(nextWork({ ...base, waiting: 1, since: long, restUntil: base.now + 1000 })).toBe('studio')
  })
})

describe('nextTask (multi-show queue scheduling)', () => {
  const base = { ahead: 2, every: 12 * 60_000, restUntil: 0, now: 1_000_000_000 }
  const lately = base.now - 60_000

  it('protects main first at waiting=0, then strictly alternates main and queued shows', () => {
    // waiting=0, no prior turn -> main goes first
    expect(nextTask({ ...base, waiting: 0, since: lately, queuedShows: ['joulu'] })).toEqual({
      kind: 'studio',
      show: 'main',
      reason: 'buffer',
    })
    // after main ran, joulu gets the alternating turn even if waiting is still 0
    expect(nextTask({ ...base, waiting: 0, since: lately, queuedShows: ['joulu'], lastStudioShow: 'main' })).toEqual({
      kind: 'studio',
      show: 'joulu',
      reason: 'queue',
    })
    // after joulu ran, main gets the next turn while waiting < ahead
    expect(nextTask({ ...base, waiting: 1, since: lately, queuedShows: ['joulu'], lastStudioShow: 'joulu' })).toEqual({
      kind: 'studio',
      show: 'main',
      reason: 'buffer',
    })
  })

  it('serves a queued show immediately when main already has buffer or is full (ahead of intros)', () => {
    expect(nextTask({ ...base, waiting: 1, since: lately, queuedShows: ['joulu'] })).toEqual({
      kind: 'studio',
      show: 'joulu',
      reason: 'queue',
    })
    expect(nextTask({ ...base, waiting: 2, since: lately, queuedShows: ['joulu'], lastStudioShow: 'joulu' })).toEqual({
      kind: 'studio',
      show: 'joulu',
      reason: 'queue',
    })
  })

  it('rotates fairly across multiple queued shows and falls back when main is resting', () => {
    expect(nextTask({ ...base, waiting: 2, since: lately, queuedShows: ['joulu', 'night'], lastStudioShow: 'joulu' })).toEqual({
      kind: 'studio',
      show: 'night',
      reason: 'queue',
    })
    expect(nextTask({ ...base, waiting: 0, since: lately, queuedShows: ['joulu'], mainResting: true })).toEqual({
      kind: 'studio',
      show: 'joulu',
      reason: 'queue',
    })
  })

  it('gives a manually queued main Song one extra slot above ahead so it builds promptly', () => {
    expect(nextTask({ ...base, waiting: 2, since: lately, mainQueued: true })).toEqual({
      kind: 'studio',
      show: 'main',
      reason: 'queue',
    })
    // still capped at ahead + 1 so main never runs away
    expect(nextTask({ ...base, waiting: 3, since: lately, mainQueued: true })).toEqual({
      kind: 'intros',
      owed: false,
    })
  })
})

describe('queuedCount', () => {
  it('counts valid JSONL entries and ignores missing files or blank/torn lines', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ikuradio-heart-q-'))
    try {
      expect(await queuedCount(join(dir, 'missing.jsonl'))).toBe(0)
      const file = join(dir, 'queue.jsonl')
      writeFileSync(file, `{"id":"a1"}\n\n{torn\n{"id":"b2","tempo":100}\n`)
      expect(await queuedCount(file)).toBe(2)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
