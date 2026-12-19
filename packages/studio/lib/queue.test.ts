import { describe, expect, it } from 'bun:test'
import type { Arrangement } from 'parts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { firstMood } from 'mood'
import { defaults } from 'perspectives'
import { runQueueCli } from '../queue.js'
import {
  applyQueuedMood,
  applyQueuedSettings,
  describeQueued,
  refuseQueuedSpec,
  SongQueue,
  validateQueuedSong,
  type QueuedSongSpec,
} from './queue.js'

const tempQueue = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ikuradio-queue-'))
  return { dir, queue: new SongQueue(join(dir, 'queue.jsonl')) }
}

describe('manual production SongQueue', () => {
  it('validates ranges and rejects unknown fields or out-of-range values', async () => {
    expect(refuseQueuedSpec({})).toBeUndefined()
    expect(
      refuseQueuedSpec({
        arrangement: 'the-ascent',
        perspectives: [],
        mood: ['obsidian desert', 'distant drums'],
        mode: 'phrygian',
        tempo: 68,
        sound: 'slow cello and analog pads',
        choir: 3,
        lead: 'female',
        breath: 'soft',
        rate: 5.5,
        scene: 'starburst',
        note: 'test ascent',
      }),
    ).toBeUndefined()
    expect(refuseQueuedSpec({ scene: 'Bad Scene!' })).toContain('scene')

    const { dir, queue } = tempQueue()
    try {
      const pushed = await queue.push({ arrangement: 'the-ascent', scene: 'starburst' })
      expect(pushed.scene).toBe('starburst')
      expect(describeQueued(pushed)).toContain('scene=starburst')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    expect(refuseQueuedSpec({ unknownField: 1 })).toContain('unknown queued Song property')
    expect(refuseQueuedSpec({ id: 'injected', attempts: 9 })).toContain('unknown queued Song property')
    expect(refuseQueuedSpec({ mode: 'bebop' })).toContain('mode must be one of')
    expect(refuseQueuedSpec({ tempo: 10 })).toContain('between 20 and 300')
    expect(refuseQueuedSpec({ choir: 9 })).toContain('between 1 and 8')
    expect(refuseQueuedSpec({ singers: [] })).toContain('1 to 8')
    expect(refuseQueuedSpec({ lead: 'baritone' })).toContain('lead must be one of')
    expect(refuseQueuedSpec({ breath: 'shouted' })).toContain('breath must be one of')
    expect(refuseQueuedSpec({ rate: 25 })).toContain('between 2 and 12')
    expect(refuseQueuedSpec({ ceiling: 7 })).toContain('between 0 and 6')
    expect(refuseQueuedSpec({ wordiness: 1.5 })).toContain('wordiness must be a number between 0 and 1')
    expect(refuseQueuedSpec({ mood: [] })).toContain('1 to 5')

    const withDensity = applyQueuedSettings(defaults(3), { wordiness: 0.5, ceiling: 2 })
    expect(withDensity.lyrics.verse.wordiness).toBe(0.5)
    expect(withDensity.lyrics.chorus.wordiness).toBe(0.5)
    expect(withDensity.melody.verse.ceiling).toBe(2)
    expect(withDensity.melody.chorus.ceiling).toBe(2)
    expect(withDensity.melody.bridge.ceiling).toBe(2)

    // async registry checks against real active arrangements & perspectives (including duplicates and facet clashes)
    expect(await validateQueuedSong({ arrangement: 'the-ascent', perspectives: [] })).toBeUndefined()
    expect(await validateQueuedSong({ arrangement: 'tempo-turns' })).toBeUndefined()
    expect(await validateQueuedSong({ arrangement: 'nonexistent-arrangement' })).toContain('cannot be read')
    expect(await validateQueuedSong({ perspectives: ['no-such-perspective'] })).toContain('unknown perspective')
    expect(await validateQueuedSong({ perspectives: ['choir-full', 'choir-full'] })).toContain('duplicate perspective')
    expect(await validateQueuedSong({ perspectives: ['choir-full', 'choir-in-the-verses'] })).toContain('clash')
    expect(await validateQueuedSong({ singers: ['hila-05', 'vespera-04', 'orion-02', 'pip-01', 'alder-05', 'kaiku-08'] })).toBeUndefined()
    expect(await validateQueuedSong({ singers: ['no-such-singer'] })).toContain('unknown singer')
    expect(await validateQueuedSong({ singers: ['hila-05', 'hila-05'] })).toContain('duplicate singer')
  })

  it('persists FIFO entries, supports peek/markAttempt/consume/pop/clear, and ignores torn lines', async () => {
    const { dir, queue } = tempQueue()
    try {
      expect(await queue.list()).toEqual([])
      expect(await queue.peek()).toBeUndefined()

      const a = await queue.push({ arrangement: 'the-ascent', tempo: 70.4, note: 'first' })
      const b = await queue.push({ arrangement: 'the-long-breath', mode: 'dorian' })
      expect(a.tempo).toBe(70)
      expect((await queue.list()).map((e) => e.id)).toEqual([a.id, b.id])
      expect((await queue.peek())!.id).toBe(a.id)

      // markAttempt persists across re-reads without removing head
      expect(await queue.markAttempt(a.id)).toBe(1)
      expect(await queue.markAttempt(a.id)).toBe(2)
      expect((await queue.peek())!.attempts).toBe(2)

      // consume removes only the exact id
      expect(await queue.consume(a.id)).toBe(true)
      expect(await queue.consume(a.id)).toBe(false)
      expect((await queue.list()).map((e) => e.id)).toEqual([b.id])

      // pop & clear
      const popped = await queue.pop()
      expect(popped!.id).toBe(b.id)
      expect(await queue.list()).toEqual([])

      await queue.push({ arrangement: 'the-song' })
      await queue.push({ arrangement: 'the-ascent' })
      expect(await queue.clear()).toBe(2)
      expect(await queue.list()).toEqual([])

      // torn lines are ignored safely
      writeFileSync(queue.file, `{broken json\n${JSON.stringify(a)}\n`)
      expect((await queue.list()).map((e) => e.id)).toEqual([a.id])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('drops invalid or exhausted entries in nextReady so a bad request never stalls the radio', async () => {
    const { dir, queue } = tempQueue()
    try {
      const bad = await queue.push({ arrangement: 'missing-arrangement' })
      const exhausted = await queue.push({ arrangement: 'the-ascent', note: 'flaky' })
      await queue.markAttempt(exhausted.id)
      await queue.markAttempt(exhausted.id)
      await queue.markAttempt(exhausted.id)
      const good = await queue.push({ arrangement: 'the-ascent', tempo: 68, note: 'good' })

      const warnings: string[] = []
      const ready = await queue.nextReady({ warn: (m) => warnings.push(m) })
      expect(ready?.id).toBe(good.id)
      expect(warnings).toHaveLength(2)
      expect(warnings[0]).toContain(bad.id)
      expect(warnings[1]).toContain(exhausted.id)
      expect((await queue.list()).map((e) => e.id)).toEqual([good.id])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('layers mood, mode, tempo, sound, lead, and breath overrides cleanly onto a Mood', () => {
    const spec: QueuedSongSpec = {
      mood: ['volcanic dusk', 'cathedral organ'],
      mode: 'phrygian',
      tempo: 66,
      sound: 'deep organ and slow tribal drums',
      lead: 'male',
      breath: 'pressed',
    }
    const next = applyQueuedMood(firstMood, spec)
    expect(next.descriptions).toEqual(['volcanic dusk', 'cathedral organ'])
    expect(next.character).toEqual({
      mode: 'phrygian',
      tempo: 66,
      sound: 'deep organ and slow tribal drums',
      voice: { lead: 'male', breath: 'pressed' },
    })
    expect(describeQueued({ id: 'abc12345', queued: '2026-11-25T00:00:00Z', ...spec })).toContain('mode=phrygian')
    expect(describeQueued({ id: 'abc12345', queued: '2026-11-25T00:00:00Z', ...spec })).toContain('tempo=66bpm')
  })

  it('drives the queue CLI cleanly (add, list, remove by prefix, pop, clear, and refuses invalid flags)', async () => {
    const { dir, queue } = tempQueue()
    try {
      expect(await runQueueCli(['--file', queue.file, 'list'])).toBe(0)
      expect(
        await runQueueCli([
          '--file',
          queue.file,
          'add',
          '--arrangement',
          'the-ascent',
          '--tempo',
          '68',
          '--mode',
          'phrygian',
          '--musicianism',
          'imaginarium',
          '--mood',
          'obsidian night, distant embers',
          '--perspectives',
          'none',
          '--choir',
          '3',
          '--lead',
          'female',
          '--breath',
          'soft',
          '--note',
          'prod test',
          '--count',
          '2',
        ]),
      ).toBe(0)
      const added = await queue.list()
      expect(added).toHaveLength(2)
      expect(added[0]).toMatchObject({
        arrangement: 'the-ascent',
        tempo: 68,
        mode: 'phrygian',
        musicianism: 'imaginarium',
        mood: ['obsidian night', 'distant embers'],
        perspectives: [],
        choir: 3,
        lead: 'female',
        breath: 'soft',
        note: 'prod test',
      })
      // invalid arrangement or empty mood refused cleanly
      expect(await runQueueCli(['--file', queue.file, 'add', '--arrangement', 'does-not-exist'])).toBe(1)
      expect(await runQueueCli(['--file', queue.file, 'add', '--musicianism', 'invalid-strategy'])).toBe(1)
      expect(await runQueueCli(['--file', queue.file, 'add', '--mood', ''])).toBe(1)
      // remove first by 4-char prefix
      expect(await runQueueCli(['--file', queue.file, 'remove', added[0]!.id.slice(0, 4)])).toBe(0)
      expect((await queue.list()).map((e) => e.id)).toEqual([added[1]!.id])
      // clear remaining
      expect(await runQueueCli(['--file', queue.file, 'clear'])).toBe(0)
      expect(await queue.list()).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('validates and applies continuous harmony/choir/melody axis weights via queue CLI and applyQueuedSettings', async () => {
    expect(refuseQueuedSpec({ color: 0.9, tension: 0.85, blue: 0.8, swing: 0.75, push: 0.7 })).toBeUndefined()
    expect(refuseQueuedSpec({ blue: 1.5 })).toContain('blue must be a number between 0 and 1')
    expect(refuseQueuedSpec({ push: -0.1 })).toContain('push must be a number between 0 and 1')

    const base = defaults(3)
    const turned = applyQueuedSettings(base, {
      clarity: 0.2,
      grounding: 0.45,
      color: 0.9,
      lift: 0.5,
      tension: 0.88,
      bounce: 0.3,
      leap: 0.35,
      blue: 0.9,
      swing: 0.82,
      push: 0.7,
    })
    expect(turned.progression.verse).toMatchObject({ clarity: 0.2, grounding: 0.45, color: 0.9 })
    expect(turned.progression.chorus).toMatchObject({ clarity: 0.2, grounding: 0.45, color: 0.9 })
    expect(turned.harmony).toMatchObject({ lift: 0.5, tension: 0.88 })
    expect(turned.melody.verse).toMatchObject({ bounce: 0.3, leap: 0.35, blue: 0.9, swing: 0.82, push: 0.7 })
    expect(turned.melody.chorus).toMatchObject({ bounce: 0.3, leap: 0.35, blue: 0.9, swing: 0.82, push: 0.7 })
    expect(base.melody.verse.blue).toBe(0)

    const { dir, queue } = tempQueue()
    try {
      expect(
        await runQueueCli([
          '--show',
          'joulu',
          '--file',
          queue.file,
          'add',
          '--arrangement',
          'tonttumarssi',
          '--clarity',
          '0.92',
          '--color',
          '0',
          '--blue',
          '0.85',
          '--swing',
          '0.8',
          '--push',
          '0.7',
        ]),
      ).toBe(0)
      const [item] = await queue.list()
      expect(item).toMatchObject({ arrangement: 'tonttumarssi', clarity: 0.92, color: 0, blue: 0.85, swing: 0.8, push: 0.7 })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('validates and normalizes a custom arrangementDraft via validateQueuedSong and SongQueue', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ikuradio-queue-draft-'))
    try {
      const queue = new SongQueue(join(dir, 'queue.jsonl'))
      const validDraft: Arrangement = {
        id: 'joulu-custom',
        title: 'Joulu Custom',
        instances: [
          { name: 'verse-1', part: 'verse', parameters: { pattern: 'drone', bounce: 0.1 } },
          { name: 'chorus', part: 'chorus', parameters: { pattern: 'pop-4', motif: 'abab', bounce: 0.85 }, ending: 'full' as const },
        ],
      }
      expect(await validateQueuedSong({ arrangementDraft: validDraft, mode: 'dorian', tempo: 96 })).toBeUndefined()
      const badDraft = { ...validDraft, instances: [{ name: 'verse-1', part: 'verse', parameters: { bounce: 9 } }] }
      expect(await validateQueuedSong({ arrangementDraft: badDraft })).toContain('arrangementDraft invalid')

      const added = await queue.push({ arrangementDraft: validDraft, mode: 'dorian', tempo: 96 })
      const ready = await queue.nextReady()
      expect(ready?.id).toBe(added.id)
      expect(ready?.arrangementDraft?.id).toBe('joulu-custom')
      expect(describeQueued(ready!)).toContain('draft=joulu-custom(2p)')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
