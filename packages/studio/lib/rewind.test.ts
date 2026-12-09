import { describe, expect, it } from 'bun:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ArchiveStore } from 'archive'
import { jouluShow, mainShow } from 'shows'
import { guardUnrevealed, rewindSongs } from './rewind.js'

describe('guardUnrevealed', () => {
  it('blocks already-revealed Advent doors unless force is set', () => {
    // 2026-12-09 18:00 Helsinki (UTC+2 -> 16:00Z): doors 1..9 are revealed, 10..24 are unrevealed
    const dec9 = Date.parse('2026-12-09T16:00:00Z')
    expect(guardUnrevealed(jouluShow, ['12', '10', '11'], { nowMs: dec9 })).toEqual(['10', '11', '12'])
    expect(() => guardUnrevealed(jouluShow, ['9', '10'], { nowMs: dec9 })).toThrow(/already-revealed joulu door 9/)
    expect(guardUnrevealed(jouluShow, ['9', '10'], { nowMs: dec9, force: true })).toEqual(['9', '10'])
  })

  it('blocks already-aired live Songs unless force is set', () => {
    expect(guardUnrevealed(mainShow, ['5015', '5016'], { airedCeiling: 5012n })).toEqual(['5015', '5016'])
    expect(() => guardUnrevealed(mainShow, ['5012', '5013'], { airedCeiling: 5012n })).toThrow(/already-aired main Song 5012/)
    expect(guardUnrevealed(mainShow, ['5012'], { airedCeiling: 5012n, force: true })).toEqual(['5012'])
  })
})

describe('rewindSongs', () => {
  it('rewinds Archive, trims diary & thoughts, syncs backups, and purges Cloudflare URLs when configured', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ikuradio-rewind-'))
    try {
      mkdirSync(join(dir, 'thoughts'), { recursive: true })
      writeFileSync(
        join(dir, 'diary.jsonl'),
        [
          JSON.stringify({ iteration: '9', song: { number: '9' } }),
          JSON.stringify({ iteration: '10', song: { number: '10' } }),
          JSON.stringify({ iteration: '11', song: { number: '11' } }),
        ].join('\n') + '\n',
      )
      writeFileSync(
        join(dir, 'thoughts', '2026-12.jsonl'),
        [
          JSON.stringify({ song: '9', thought: 'keep me' }),
          JSON.stringify({ song: '10', thought: 'drop 10' }),
          JSON.stringify({ song: '11', thought: 'drop 11' }),
        ].join('\n') + '\n',
      )

      const calls: string[] = []
      const store = {
        rewind: async (songs: readonly string[]) => {
          calls.push(`rewind:${songs.join(',')}`)
          return { removed: [...songs], version: '2026-12-09T18:00:00Z-test' }
        },
        putDiary: async () => {
          calls.push('putDiary')
          return 0
        },
        putThoughts: async (file: string) => {
          calls.push(`putThoughts:${file.split('/').at(-1)}`)
        },
      } as unknown as ArchiveStore

      const purgedBodies: string[] = []
      const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
        purgedBodies.push(String(init?.body ?? ''))
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      }) as unknown as typeof fetch

      const dec9 = Date.parse('2026-12-09T16:00:00Z')
      const result = await rewindSongs({
        show: jouluShow,
        songs: ['11', '10'],
        store,
        memoryDir: dir,
        nowMs: dec9,
        publicArchiveUrl: 'https://archive.ikurad.io/shows/joulu/',
        cloudflare: { token: 'tok', zoneId: 'zone', fetch: fakeFetch },
      })

      expect(result.songs).toEqual(['10', '11'])
      expect(result.archiveVersion).toBe('2026-12-09T18:00:00Z-test')
      expect(result.diaryRemoved).toBe(2)
      expect(result.thoughtsRemoved).toBe(2)
      expect(result.purgedUrls).toEqual([
        'https://archive.ikurad.io/shows/joulu/sessions/10.json',
        'https://archive.ikurad.io/shows/joulu/sessions/intro-10.json',
        'https://archive.ikurad.io/shows/joulu/sessions/11.json',
        'https://archive.ikurad.io/shows/joulu/sessions/intro-11.json',
      ])
      expect(calls).toEqual(['rewind:10,11', 'putDiary', 'putThoughts:2026-12.jsonl'])
      expect(readFileSync(join(dir, 'diary.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)
      expect(readFileSync(join(dir, 'thoughts', '2026-12.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)
      expect(purgedBodies).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
