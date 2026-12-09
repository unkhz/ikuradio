import { describe, expect, it } from 'bun:test'
import { roaming } from 'melody'
import { readArrangements, readParts, readTracks, refuseArrangement, type Arrangement } from '../index.js'
import { ensureDistinctHearingKeys, resolvePartArc } from './arc.js'

const defaultBase = () => ({
  melody: { ceiling: 3, span: 1, travel: 2, bounce: 0.35, leap: 0.35 },
  progression: { ...roaming },
  harmony: { lift: 0.25, tension: 0.15 },
  wordiness: 0.5,
})

describe('shared 4-role story-arc resolver (parts/lib/arc.ts)', () => {
  it('layers per-instance choir lift and tension cleanly and validates them in refuseArrangement', async () => {
    const records = await readParts()
    const tracks = await readTracks()
    const draft: Arrangement = {
      id: 'arc-test',
      title: 'Arc Test',
      instances: [
        { name: 'verse-1', part: 'verse', parameters: { bounce: 0.1, lift: 0.1, tension: 0.1, pattern: 'drone' } },
        { name: 'chorus', part: 'chorus', parameters: { bounce: 0.85, lift: 0.9, tension: 0.45, pattern: 'pop-4', motif: 'abab' } },
      ],
    }
    expect(refuseArrangement(draft, records, tracks)).toBeUndefined()

    const resolved = resolvePartArc({
      song: '12',
      moodMode: 'ionian',
      instances: [
        { name: 'verse-1', type: 'verse', words: 'written', parameters: draft.instances[0]!.parameters },
        { name: 'chorus', type: 'chorus', words: 'written', parameters: draft.instances[1]!.parameters },
      ],
      baseFor: defaultBase,
      autoArc: true,
    })
    expect(resolved[0]!.harmony.lift).toBe(0.1)
    expect(resolved[0]!.harmony.tension).toBe(0.1)
    expect(resolved[1]!.harmony.lift).toBe(0.9)
    expect(resolved[1]!.harmony.tension).toBe(0.45)
  })

  it('respects curated patterns and does not inject surprise rolled patterns onto unpinned refrains', () => {
    const resolved = resolvePartArc({
      song: '7',
      moodMode: 'ionian',
      instances: [
        { name: 'verse-1', type: 'verse', words: 'written', parameters: { pattern: 'drone' } },
        { name: 'chorus', type: 'chorus', words: 'written', parameters: { pattern: 'pop-4' } },
        { name: 'coda', type: 'refrain', words: 'written', parameters: { bounce: 0.2 } },
      ],
      baseFor: defaultBase,
      autoArc: true,
    })
    expect(resolved[0]!.progression.pattern).toBe('drone')
    expect(resolved[1]!.progression.pattern).toBe('pop-4')
    expect(resolved[2]!.progression.pattern).toBe('free')
  })

  it('splits shared block keys only when two hearings diverge in parameters or block settings', async () => {
    const records = await readParts()
    const tracks = await readTracks()
    const theSong = (await readArrangements(records, undefined, tracks)).find((a) => a.arrangement.id === 'the-song')!.arrangement

    // Unedited the-song keeps its original shared keys intact
    const untouched = ensureDistinctHearingKeys(theSong)
    expect(untouched).toBe(theSong)

    // Diverging chorus hearing 2 (instance index 6) automatically gets distinct keys on hearing 2
    const edited = structuredClone(theSong)
    edited.instances[6]!.parameters = { bounce: 0.85, pattern: 'pop-4' }
    const fixed = ensureDistinctHearingKeys(edited)
    const chorusVoices = fixed.blocks!.filter((b) => b.track === 'voice' && b.from.region === 'chorus')
    expect(chorusVoices[0]!.key).toBe('voice:chorus')
    expect(chorusVoices[1]!.key).toBe('voice:chorus:h2')
    expect(refuseArrangement(fixed, records, tracks)).toBeUndefined()
  })
})
