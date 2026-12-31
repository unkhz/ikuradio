import { describe, expect, it } from 'bun:test'
import { partsById, readArrangements, readParts, readTracks, type Arrangement } from 'parts'
import { jouluWorld } from 'shows'
import { askedOf } from './asking.js'
import { chosen, chooser, drawFrom, iterationsOfArrangement, poolOf, takeOf, unmet, type Weighted } from './arrangement.js'

const records = await readParts()
const tracks = await readTracks()
const found = await readArrangements(records, undefined, tracks)
const arrangementOf = (id: string) => found.find(({ arrangement }) => arrangement.id === id)!.arrangement
const theSong = arrangementOf('the-song')

/** The Song as it always was, walked `passes` times, with a turn before each pass after the first. */
const walked = (passes: number): Arrangement => {
  const names = theSong.instances.slice(0, 10)
  return {
    id: 'walked',
    title: 'Walked',
    instances: Array.from({ length: passes }, () => names).flat(),
    turns: Array.from({ length: passes - 1 }, (_, k) => ({ region: 'verse-1', hearing: k + 2, edge: 'start' as const })),
  }
}

describe('how long an Arrangement makes a Song', () => {
  it('is its turns and one: two for the Song as it always was, one for none, three for two', () => {
    expect(iterationsOfArrangement(theSong)).toBe(2)
    expect(iterationsOfArrangement(walked(1))).toBe(1)
    expect(iterationsOfArrangement(walked(3))).toBe(3)
  })
})

describe('what the Studio cannot yet make', () => {
  it('is nothing for the Song as it always was, and for it walked another number of times', () => {
    expect(unmet(theSong, theSong)).toBeUndefined()
    expect(unmet(walked(1), theSong)).toBeUndefined()
    expect(unmet(walked(3), theSong)).toBeUndefined()
  })

  it('allows new region names, new active parts, consecutive bridges, and drone/pulse tracks while refusing unknown parts, unsupported tracks, or a key placed under two tempi', () => {
    const activeParts = new Set(records.filter(({ state }) => state === 'active').map(({ part }) => part.id))
    const turns = arrangementOf('tempo-turns')
    expect(unmet(turns, theSong, activeParts)).toBeUndefined()
    expect(unmet({ ...walked(2), tempo: [{ bpm: 96 }] }, theSong, activeParts)).toBeUndefined()
    expect(unmet({ ...walked(2), blocks: [{ track: 'bed', key: 'k', from: { edge: 'start' }, to: { edge: 'end' }, fadeIn: 2 }] }, theSong, activeParts)).toBeUndefined()
    // new region names, active parts (pre-chorus, spoken, interlude, refrain, silence, outro), consecutive bridges, and drone/pulse/drums tracks are now supported
    const expanded = walked(1)
    expanded.instances.splice(1, 0, { name: 'pre-1', part: 'pre-chorus' }, { name: 'spoke-1', part: 'spoken' }, { name: 'gap', part: 'silence' }, { name: 'finale', part: 'outro' }, { name: 'coda', part: 'refrain' })
    expanded.tracks = ['voice', 'bed', 'guide', 'drone', 'pulse', 'drums']
    expect(unmet(expanded, theSong, activeParts)).toBeUndefined()
    const twoBridges = walked(1)
    twoBridges.instances.splice(2, 0, { name: 'bridge-2', part: 'bridge' })
    expect(unmet(twoBridges, theSong, activeParts)).toBeUndefined()
    // one key placed under two different tempi (even mood vs a number) is still refused on tempo-bound tracks
    const mixedTempo = {
      ...turns,
      blocks: turns.blocks!.map((block) => (block.key === 'voice:chorus:96' ? { ...block, key: 'voice:chorus' } : block)),
    }
    expect(unmet(mixedTempo, theSong, activeParts)).toContain('placed under two tempi')
    // unknown part or unsupported track is refused plainly
    const odd = walked(2)
    odd.instances = odd.instances.map((one, i) => (i === 0 ? { ...one, part: 'unknown-part' } : one))
    expect(unmet(odd, theSong, activeParts)).toContain('not among the active parts')
    expect(unmet({ ...walked(1), tracks: ['brass'] }, theSong, activeParts)).toContain('cannot make yet')
    // the Mood's own tempo is the Song's one tempo
    expect(unmet({ ...walked(2), tempo: [{ bpm: 'mood' }] }, theSong, activeParts)).toBeUndefined()
  })

  it('makes regions in another order than the Song as it always was lays one: the Studio makes the Song from the timeline', () => {
    const other = walked(2)
    const [a, b] = [other.instances[0]!, other.instances[1]!]
    other.instances[0] = b
    other.instances[1] = a
    expect(unmet(other, theSong)).toBeUndefined()
  })
})

describe('the Arrangement chosen, read as the Composer reads it', () => {
  it('is the Song as it always was, two iterations long, taken as that', async () => {
    const song = await chosen('the-song')
    expect(song.iterations).toBe(2)
    expect(takeOf(song)).toEqual({ id: 'the-song', iterations: 2 })
  })

  it('accepts tempo-turns (1 iteration) and refuses an unknown Arrangement plainly before anything is woken', async () => {
    await expect(chosen('nothing')).rejects.toThrow('the Arrangement "nothing" cannot be read')
    const turns = await chosen('tempo-turns')
    expect(turns.iterations).toBe(1)
    expect(takeOf(turns)).toEqual({ id: 'tempo-turns', iterations: 1 })
  })
})

describe('weighted deterministic Arrangement selection', () => {
  it('draws deterministically from a weighted pool (~33% for 2:1 weights), ignoring weight 0', () => {
    const alt = { ...walked(1), id: 'alt', title: 'Alt' }
    const never = { ...walked(3), id: 'never', title: 'Never' }
    const pool: Weighted[] = [
      { arrangement: theSong, title: 'The Song as it always was', iterations: 2, weight: 2 },
      { arrangement: alt, title: 'Alt', iterations: 1, weight: 1 },
      { arrangement: never, title: 'Never', iterations: 3, weight: 0 },
    ]
    let altCount = 0
    for (let s = 1; s <= 300; s++) {
      const a = drawFrom(pool, `${s}`)
      const b = drawFrom(pool, `${s}`)
      expect(a.arrangement.id).toBe(b.arrangement.id)
      expect(a.arrangement.id).not.toBe('never')
      if (a.arrangement.id === 'alt') altCount++
    }
    expect(altCount).toBeGreaterThan(75)
    expect(altCount).toBeLessThan(125)
  })

  it('refuses an empty or zero-weight pool', () => {
    expect(() => drawFrom([], '1')).toThrow('no active, makeable Arrangement')
    expect(() => drawFrom([{ arrangement: theSong, title: 'The Song as it always was', iterations: 2, weight: 0 }], '1')).toThrow('no active, makeable Arrangement')
  })

  it('poolOf keeps active, makeable, positive-weight Arrangements (including the-cypher, excluding tempo-turns at 0)', async () => {
    const pool = await poolOf()
    expect(pool.map(({ arrangement, weight }) => [arrangement.id, weight])).toEqual([
      ['the-ascent', 2],
      ['the-cabaret', 3],
      ['the-choral', 3],
      ['the-clockwork', 2],
      ['the-cypher', 2],
      ['the-duel', 3],
      ['the-hymnal', 3],
      ['the-long-breath', 4],
      ['the-monolith', 2],
      ['the-nocturne', 2],
      ['the-prism', 3],
      ['the-slow-cypher', 3],
      ['the-song', 8],
      ['the-spiral', 3],
      ['the-triptych', 2],
    ])
    for (const id of [
      'the-ascent',
      'the-cabaret',
      'the-choral',
      'the-clockwork',
      'the-cypher',
      'the-duel',
      'the-hymnal',
      'the-monolith',
      'the-nocturne',
      'the-prism',
      'the-slow-cypher',
      'the-spiral',
      'the-triptych',
    ]) {
      const one = await chosen(id)
      expect(one.iterations).toBe(1)
      expect(takeOf(one)).toEqual({ id, iterations: 1 })
    }
    const prism = await chosen('the-prism')
    expect(prism.arrangement.minPerspectives).toBe(3)
    expect(prism.arrangement.instances.map((i) => i.part)).toEqual(['verse', 'chorus', 'outro'])

    const pick = await chooser()
    const counts = new Map<string, number>()
    for (let s = 1n; s <= 1000n; s++) {
      const one = pick.take(s)
      expect(pick.take(s)).toEqual(one)
      counts.set(one.id, (counts.get(one.id) ?? 0) + 1)
      if (one.id === 'the-song') expect(one.iterations).toBe(2)
      else expect(one.iterations).toBe(1)
    }
    expect([...counts.keys()].sort()).toEqual([
      'the-ascent',
      'the-cabaret',
      'the-choral',
      'the-clockwork',
      'the-cypher',
      'the-duel',
      'the-hymnal',
      'the-long-breath',
      'the-monolith',
      'the-nocturne',
      'the-prism',
      'the-slow-cypher',
      'the-song',
      'the-spiral',
      'the-triptych',
    ])
    // 8/45 (~17.8%) the-song, 4/45 (~8.9%) the-long-breath, 3/45 (~6.7%) weight-3, 2/45 (~4.4%) weight-2
    expect(counts.get('the-song')!).toBeGreaterThan(130)
    expect(counts.get('the-song')!).toBeLessThan(235)
    expect(counts.get('the-long-breath')!).toBeGreaterThan(55)
    expect(counts.get('the-long-breath')!).toBeLessThan(130)
    for (const id of ['the-cabaret', 'the-choral', 'the-duel', 'the-hymnal', 'the-prism', 'the-slow-cypher', 'the-spiral']) {
      expect(counts.get(id)!).toBeGreaterThan(35)
      expect(counts.get(id)!).toBeLessThan(105)
    }
    for (const id of ['the-ascent', 'the-clockwork', 'the-cypher', 'the-monolith', 'the-nocturne', 'the-triptych']) {
      expect(counts.get(id)!).toBeGreaterThan(20)
      expect(counts.get(id)!).toBeLessThan(80)
    }
  })

  it('enforces maxIterations cap on both weighted draws and pinned arrangements', async () => {
    const single = await chooser(undefined, { maxIterations: 1 })
    for (let s = 1n; s <= 100n; s++) {
      const take = single.take(s)
      expect(take.iterations).toBe(1)
      expect(take.id).not.toBe('the-song')
    }
    await expect(chooser('the-song', { maxIterations: 1 })).rejects.toThrow('allows at most 1 per Song')
  })

  it('loads Joulu show-owned arrangements exclusively: 6 warm single-iteration Christmas carols with choruses and no drums', async () => {
    const dir = jouluWorld.arrangementsDir!
    const pool = await poolOf(dir)
    expect(pool.map(({ arrangement, weight }) => [arrangement.id, weight])).toEqual([
      ['joulukirkko', 2],
      ['joululaulu', 3],
      ['jouluyon-tarina', 1],
      ['kynttilavalssi', 2],
      ['tiptap-joululaulu', 2],
      ['tonttumarssi', 2],
    ])
    const partMap = await partsById()
    for (const entry of pool) {
      const { arrangement, iterations } = entry
      // 1 Song = 1 Iteration = 1 joulukalenterin luukku
      expect(iterations).toBe(1)
      // Every Joulu arrangement has an Advent calendar chorus
      expect(arrangement.instances.some((inst) => inst.part === 'chorus')).toBe(true)
      // Easy traditional listening: no tribal/trance drums, no pressed shouting, no dark sub-bass drones
      expect(arrangement.tracks ?? []).not.toContain('drums')
      for (const block of arrangement.blocks ?? []) {
        expect(block.track).not.toBe('drums')
        if (block.track === 'voice') expect(block.parameters?.breath).not.toBe('pressed')
        if (block.track === 'drone') expect(block.parameters?.octave).not.toBe(-1)
      }
      // Timeline resolves cleanly through Studio's asking pipeline
      const asking = askedOf(arrangement, tracks, undefined, 78, partMap)
      expect(asking.passes).toHaveLength(1)
      expect(asking.passes[0]!.beds.length).toBeGreaterThanOrEqual(5)
      expect(asking.passes[0]!.guides.length).toBeGreaterThanOrEqual(5)
    }

    // Chooser scoped to jouluWorld draws exclusively from the 6 Joulu arrangements
    const pick = await chooser(undefined, { home: dir, maxIterations: jouluWorld.maxIterationsPerSong })
    const drawn = new Set<string>()
    for (let s = 1n; s <= 100n; s++) {
      const take = pick.take(s)
      expect(take.iterations).toBe(1)
      drawn.add(take.id)
    }
    expect([...drawn].sort()).toEqual(['joulukirkko', 'joululaulu', 'jouluyon-tarina', 'kynttilavalssi', 'tiptap-joululaulu', 'tonttumarssi'])
    await expect(chooser('the-song', { home: dir })).rejects.toThrow('cannot be read')
  })
})
