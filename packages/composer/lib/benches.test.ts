import { describe, expect, it } from 'bun:test'
import { readParts } from 'parts'
import { sampleVerse } from './making.js'
import { composer } from './serve.js'

const answer = composer()
const ask = async (path: string, body?: unknown) => (await (await answer(new Request(`http://composer.test${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) }))).json()) as any
const without = ({ bench: _, ...rest }: any) => rest
const records = await readParts()
const written = records.filter(({ part }) => part.words === 'written').map(({ part }) => part.id)

describe('a bench at its sample values is the Learn page', () => {
  it('has the Mood the song was born in, whatever hand is not on the weather', async () => {
    const learn = await ask('/mood.json')
    expect(without(await ask('/bench/mood', {}))).toEqual(learn)
    expect(without(await ask('/bench/mood', { mode: 'aeolian', tempo: 76, descriptions: learn.first.descriptions }))).toEqual(learn)
  })

  it("has the tune evolved the Songs it is evolved for, and the same tune with the notes named", async () => {
    const learn = await ask('/tune.json')
    const bench = await ask('/bench/tune', { songs: 6 })
    expect(without(bench)).toEqual(learn)
    expect(bench.bench.mode).toBe('aeolian')
    const first = Object.keys(bench.bench.names)[0]!
    expect(bench.bench.names[first][0].every((name: string) => /^[A-G]#?$/.test(name))).toBe(true)
  })

  it('has each line of the Score as the Score sets it, and the age at each iteration', async () => {
    const learn = await ask('/score.json?tempo=72')
    for (const [i, line] of learn.lines.entries()) {
      expect(await ask('/bench/score?tempo=72', { index: i, text: sampleVerse[i] })).toEqual(line)
    }
    for (const age of learn.age) expect(await ask('/bench/score?tempo=72', { iteration: age.iteration })).toEqual(age)
  })

  it("has each part's lines counted at each wordiness as the Lyrics counts them", async () => {
    const learn = await ask('/lyrics.json?tempo=72')
    for (const part of learn.lines) {
      for (const line of part.lines) {
        for (const count of line.counts) expect((await ask('/bench/lyrics?tempo=72', { part: part.part, line: line.line, wordiness: count.wordiness })).count).toEqual(count)
      }
    }
  })

  it("has the guide of the verse's sample lines as the Beds draws it", async () => {
    const learn = await ask('/beds.json?tempo=72')
    const verseKind = learn.kinds.find((kind: { kind: string }) => written.includes(kind.kind))!
    // the part the page draws is the one whose first kind it lists with words: asked for by name, it is the same guide where its phrases are the verse's
    const benched = await ask('/bench/beds?tempo=72', { part: verseKind.part })
    expect(benched.kinds).toEqual(learn.kinds)
    expect(benched.guide.beats).toBeGreaterThan(0)
  })

  it('has the Song as it always was as a Session, and any other Arrangement the same way', async () => {
    const learn = await ask('/song.json?tempo=72')
    expect(await ask('/bench/song?tempo=72', { arrangement: 'the-song' })).toEqual(learn)
    const turns = await ask('/bench/song?tempo=72', { arrangement: 'tempo-turns' })
    expect(turns.arrangement).toBe('tempo-turns')
    expect(turns.parts).toHaveLength(7)
    expect(turns.seconds).toBeCloseTo(145.8, 0)
  })
})

describe('what a bench changes', () => {
  it('lets the tempo settle: it may not leap from where the song began', async () => {
    const fast = await ask('/bench/mood', { tempo: 130 })
    expect(fast.bench).toMatchObject({ asked: 130, settled: 92 })
    expect(fast.born.tempo).toBe(92)
    expect((await ask('/bench/mood', { mode: 'dorian' })).born.mode).toBe('dorian')
    expect((await ask('/bench/mood', { descriptions: ['rain', 'a train'] })).first.descriptions).toEqual(['rain', 'a train'])
  })

  it('steps the tune on, one Song at a time, with what moved marked', async () => {
    const three = await ask('/bench/tune', { songs: 3 })
    expect(three.evolution).toHaveLength(4)
    const moved = three.evolves.some((name: string) => three.evolution[3].tunes[name].some((phrase: any) => phrase.changed.some(Boolean)))
    expect(moved).toBe(true)
    expect((await ask('/bench/tune', { songs: 0, mode: 'dorian' })).bench.mode).toBe('dorian')
  })

  it("fits a typed line, and says when it does not fit; a wordier part asks more of a line", async () => {
    const fits = await ask('/bench/score?tempo=72', { index: 0, text: 'Hello' })
    expect(fits.syllables).toBe(2)
    const long = await ask('/bench/score?tempo=72', { index: 0, text: 'This is a line that is very much too long for the one phrase it is given to be sung to by anyone at all' })
    expect(long.fits).toBe(false)
    const sparse = await ask('/bench/lyrics?tempo=72', { part: written[0], line: 0, wordiness: 0.1, text: 'one two three four' })
    const wordy = await ask('/bench/lyrics?tempo=72', { part: written[0], line: 0, wordiness: 0.9, text: 'one two three four' })
    expect(sparse.typed.syllables).toBe(4)
    expect(wordy.count.target + wordy.count.most).toBeGreaterThanOrEqual(sparse.count.target + sparse.count.most)
    expect((await ask('/bench/lyrics', { part: 'nothing', line: 0 })).refusal).toContain('there is no part')
  })

  it('lets wordless parts be auditioned with all ten sliders, while silent parts stay empty', async () => {
    const learn = await ask('/beds.json?tempo=72')
    const activeIds = records.filter(({ state }) => state === 'active').map(({ part }) => part.id)
    expect(learn.parts.map((p: { id: string }) => p.id)).toEqual(activeIds)

    const hummed = records.find(({ part }) => part.words === 'none')!.part.id
    const plain = await ask('/bench/beds?tempo=88', { part: hummed, mode: 'dorian', seed: 1 })
    const jazzy = await ask('/bench/beds?tempo=88', { part: hummed, mode: 'dorian', color: 0.9, swing: 0.8, push: 0.75, blue: 0.5, tension: 0.75, seed: 1 })
    expect(plain.guide.beats).toBeGreaterThan(0)
    expect(plain.choir.voices).toHaveLength(3)
    expect(jazzy.choir.metrics.extendedPct).toBeGreaterThan(40)
    expect(jazzy.choir.metrics.pushPct).toBeGreaterThan(0)
    expect(jazzy.choir.metrics.swingRatio).not.toBe('50/50')

    const silent = records.find(({ part }) => part.words === 'silent')
    if (silent) expect((await ask('/bench/beds?tempo=72', { part: silent.part.id })).guide).toBeUndefined()
  })

  it("gives each name its own words by name, whatever the Arrangement lists or in what order", async () => {
    const song = await ask('/bench/song?tempo=72', { arrangement: 'the-song' })
    const turns = await ask('/bench/song?tempo=72', { arrangement: 'tempo-turns' })
    const wordsOf = (answered: any, name: string) => answered.parts.find((part: any) => part.instance === name).words
    for (const name of ['verse-1', 'chorus', 'verse-2']) expect(wordsOf(turns, name)).toBe(wordsOf(song, name))
    expect(wordsOf(turns, 'verse-2')).not.toBe(wordsOf(turns, 'chorus'))
    // a bridge is hummed in both
    expect(wordsOf(turns, 'bridge-2')).toBeUndefined()
  })

  it('names the recordings a Session would make: one to a key of the timeline, placed as many times as the key is', async () => {
    const song = await ask('/bench/song?tempo=72', { arrangement: 'the-song' })
    const chorus = song.recordings.find((one: any) => one.key === 'voice:chorus')
    expect(chorus.placed).toBe(2)
    expect(new Set(song.recordings.map((one: any) => `${one.track}:${one.key}`)).size).toBe(song.recordings.length)
    const turns = await ask('/bench/song?tempo=72', { arrangement: 'tempo-turns' })
    expect(turns.recordings.find((one: any) => one.key === 'voice:chorus')?.placed).toBe(1)
    expect(turns.recordings.find((one: any) => one.key === 'voice:chorus:96')?.placed).toBe(1)
    expect(turns.parts[3].tempo).toBeNull()
    expect(turns.parts[4].tempo).toBe(96)
  })

  it('answers only what is a bench, and only to a POST', async () => {
    expect((await answer(new Request('http://composer.test/bench/nothing', { method: 'POST', body: '{}' }))).status).toBe(404)
    expect((await answer(new Request('http://composer.test/bench/mood'))).status).toBe(405)
  })

  it('auditions real 3-voice choir progressions across all ten continuous harmony/melody parameters and curated examples', async () => {
    const learn = await ask('/beds.json?tempo=72')
    expect(learn.examples).toHaveLength(6)
    const solemn = learn.examples.find((e: any) => e.id === 'solemn-chorale')
    const carol = learn.examples.find((e: any) => e.id === 'bright-carol')
    const blues = learn.examples.find((e: any) => e.id === 'smoky-blues')
    const jazz = learn.examples.find((e: any) => e.id === 'late-jazz')
    expect(solemn.choir.voices).toHaveLength(3)
    expect(carol.choir.voices).toHaveLength(3)
    expect(blues.choir.voices).toHaveLength(3)
    expect(jazz.choir.voices).toHaveLength(3)
    expect(carol.choir.placement).toBe('above')
    expect(solemn.choir.placement).toBe('below')
    expect(carol.choir.profile).toBe('march')
    expect(carol.choir.metrics.primaryPct).toBeGreaterThanOrEqual(80)
    expect(carol.choir.metrics.rootBassPct).toBeGreaterThanOrEqual(90)
    expect(carol.choir.metrics.aboveLead).toBe(2)
    expect(solemn.choir.metrics.aboveLead).toBe(0)
    expect(carol.choir.metrics.avgRest).toBeLessThan(solemn.choir.metrics.avgRest)
    expect(blues.choir.metrics.extendedPct).toBeGreaterThan(50)
    expect(blues.choir.metrics.bluePct).toBeGreaterThan(0)
    expect(blues.choir.metrics.swingRatio).not.toBe('50/50')
    expect(jazz.choir.metrics.extendedPct).toBeGreaterThan(50)
    expect(jazz.choir.metrics.tensionPct).toBeGreaterThan(0)
    expect(jazz.choir.metrics.pushPct).toBeGreaterThan(0)

    // Aeolian at blue=0 must report 0% blue inflections (diatonic b3/b7 are scale notes, not blue inflections)
    const aeolianZero = await ask('/bench/beds', { part: written[0], mode: 'aeolian', tempo: 88, clarity: 0, grounding: 0, color: 0, lift: 0, tension: 0, bounce: 0, leap: 0, blue: 0, swing: 0, push: 0, seed: 1 })
    expect(aeolianZero.choir.metrics.bluePct).toBe(0)

    // Moving isolated sliders modifies the seeded song cleanly in-place via melody's core coupled Gumbel-Max sampler
    const baseRoots = aeolianZero.guide.chords.map((c: any) => c.root)
    const baseLead = aeolianZero.choir.voices[0].notes.map(([m]: [number, number]) => m)
    const colored = await ask('/bench/beds', { part: written[0], mode: 'aeolian', tempo: 88, color: 0.75, seed: 1 })
    const swung = await ask('/bench/beds', { part: written[0], mode: 'aeolian', tempo: 88, swing: 0.9, seed: 1 })
    const lifted = await ask('/bench/beds', { part: written[0], mode: 'aeolian', tempo: 88, lift: 0.95, seed: 1 })
    const rerolled = await ask('/bench/beds', { part: written[0], mode: 'aeolian', tempo: 88, seed: 2 })
    const coloredRoots = colored.guide.chords.map((c: any) => c.root)
    const sharedColorRoots = coloredRoots.filter((r: number, idx: number) => r === baseRoots[idx]).length
    expect(sharedColorRoots / baseRoots.length).toBeGreaterThanOrEqual(0.75)
    expect(colored.choir.metrics.extendedPct).toBeGreaterThan(50)
    expect(swung.guide.chords.map((c: any) => c.root)).toEqual(baseRoots)
    expect(swung.choir.voices[0].notes.map(([m]: [number, number]) => m)).toEqual(baseLead)
    expect(lifted.guide.chords.map((c: any) => c.root)).toEqual(baseRoots)
    expect(lifted.choir.voices[0].notes.map(([m]: [number, number]) => m)).toEqual(baseLead)
    expect(rerolled.guide.chords.map((c: any) => c.root)).not.toEqual(baseRoots)

    // Continuous slider sweeps on /bench/beds
    const low = await ask('/bench/beds', { part: written[0], mode: 'ionian', tempo: 84, clarity: 0, grounding: 0, color: 0, lift: 0, tension: 0, bounce: 0, leap: 0, blue: 0, swing: 0, push: 0, seed: 2 })
    const mid = await ask('/bench/beds', { part: written[0], mode: 'ionian', tempo: 100, clarity: 0.5, grounding: 0.5, color: 0.5, lift: 0.5, tension: 0.5, bounce: 0.5, leap: 0.5, blue: 0.5, swing: 0.5, push: 0.5, seed: 2 })
    const high = await ask('/bench/beds', { part: written[0], mode: 'ionian', tempo: 120, clarity: 0.95, grounding: 0.95, color: 0.95, lift: 0.9, tension: 0.95, bounce: 1.0, leap: 0.9, blue: 0.95, swing: 1.0, push: 0.95, seed: 2 })
    expect(low.choir.placement).toBe('below')
    expect(mid.choir.placement).toBe('alternating')
    expect(high.choir.placement).toBe('above')
    expect(low.choir.profile).toBe('hymn')
    expect(mid.choir.profile).toBe('stride')
    expect(high.choir.profile).toBe('fanfare')
    expect(low.choir.metrics.extendedPct).toBe(0)
    expect(high.choir.metrics.extendedPct).toBeGreaterThan(50)
    expect(low.choir.metrics.swingRatio).toBe('50/50')
    expect(high.choir.metrics.swingRatio).toBe('67/33')
    expect(high.choir.metrics.rootBassPct).toBeGreaterThanOrEqual(90)
    expect(high.choir.guideVoices.lower.length).toBeGreaterThan(0)
    expect(high.guide.chords.every((c: any) => typeof c.roman === 'string' && c.roman.length > 0)).toBe(true)

    // Tune & Score benches also accept bounce cleanly across the 7 rhythmic profiles
    const bouncyTune = await ask('/bench/tune', { songs: 0, mode: 'ionian', bounce: 0.67 })
    expect(bouncyTune.profiles).toHaveLength(7)
    expect(bouncyTune.bench.profile).toBe('march')
    expect(bouncyTune.bench.midi).toBeDefined()
    const bouncyScore = await ask('/bench/score?tempo=112', { index: 0, text: sampleVerse[0], bounce: 0.67 })
    expect(bouncyScore.fits).toBe(true)
    expect(bouncyScore.phrase.rest).toBeLessThan(2)
  })
})
