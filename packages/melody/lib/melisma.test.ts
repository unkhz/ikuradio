import { describe, expect, it } from 'bun:test'
import {
  breatheSparse,
  decorateMelismas,
  harmonizeChoir,
  keyFor,
  setLine,
  traditional,
  vocalRange,
  wrongness,
  type PhonemeSyllable,
  type Score,
  type Syllables,
} from '../index.js'

const totalBeats = (score: Score) => score.notes.reduce((sum, [, b]) => sum + b, 0)
const sounding = (score: Score) => score.notes.filter(([m]) => m > 0)

const syl = (text: string, stress = 1, coda: string[] = [], wordEnd = true, phraseEnd = false): PhonemeSyllable => ({
  text,
  onset: [{ ipa: 's' }],
  nucleus: { ipa: 'eɪ', stress },
  coda: coda.map((ipa) => ({ ipa })),
  wordEnd,
  phraseEnd,
})

describe('breatheSparse', () => {
  it('carves clean breathing rests after long word endings in sparse phrases while conserving total beats', () => {
    const words: Syllables[] = [
      { stresses: [1], comma: true },
      { stresses: [1] },
    ]
    const fitted = setLine({
      part: 'verse',
      line: 0,
      lyrics: 'Stay, home.',
      syllables: 2,
      singer: 'female',
      rate: 6,
      words,
    })
    const breathed = breatheSparse(fitted, words)
    expect(totalBeats(breathed)).toBeCloseTo(totalBeats(fitted), 6)
    expect(sounding(breathed)).toHaveLength(2)
    // Internal rest carved between "Stay," and "home."
    const internalRests = breathed.notes.slice(0, -1).filter(([m]) => m === 0)
    expect(internalRests.length).toBe(1)
    expect(internalRests[0]![1]).toBeGreaterThanOrEqual(0.5)
    // Both sounding notes remain comfortably singable (>= 1 beat)
    for (const [, beats] of sounding(breathed)) expect(beats).toBeGreaterThanOrEqual(1)
  })

  it('never splits inside a multi-syllable word', () => {
    const score: Score = {
      bpm: 76,
      lyrics: 'forever',
      notes: [
        [60, 2.5],
        [62, 2.5],
        [64, 2.0],
        [0, 1.0],
      ],
    }
    const words: Syllables[] = [{ stresses: [0, 1, 0] }]
    const breathed = breatheSparse(score, words)
    expect(breathed.notes).toEqual(score.notes)
  })

  it('leaves dense lines without commas untouched', () => {
    const words: Syllables[] = Array.from({ length: 9 }, (_, i) => ({ stresses: [i % 2] }))
    const score: Score = {
      bpm: 80,
      lyrics: 'one two three four five six seven eight nine',
      notes: [
        [60, 0.75],
        [62, 0.75],
        [64, 0.75],
        [65, 0.75],
        [64, 0.75],
        [62, 0.75],
        [60, 0.75],
        [62, 0.75],
        [60, 1.0],
        [0, 1.0],
      ],
    }
    expect(breatheSparse(score, words)).toBe(score)
  })
})

describe('decorateMelismas', () => {
  const key = keyFor('female', 'aeolian')

  it('expands long held vowels into multi-note diatonic melismas while conserving beats and Chimera coda contract', () => {
    const base: Score = {
      bpm: 76,
      lyrics: 'Stay, home.',
      notes: [
        [60, 3.0],
        [0, 2.5],
        [57, 2.0],
        [0, 0.5],
      ],
    }
    const syllables: PhonemeSyllable[] = [
      syl('stay', 1, [], true, true),
      syl('home', 1, ['m'], true, true),
    ]
    const decorated = decorateMelismas({
      score: base,
      syllables,
      key,
      rate: 6,
      appetite: 0.75,
      style: 'operatic_bloom',
      range: vocalRange.female,
      random: wrongness('melisma-test:1'),
    })

    expect(totalBeats(decorated)).toBeCloseTo(totalBeats(base), 4)
    expect(decorated.syllables).toBeDefined()
    expect(decorated.syllables!.length).toBe(sounding(decorated).length)
    expect(sounding(decorated).length).toBeGreaterThan(2)

    // Verify Chimera sing.rs melisma contract: parent keeps onset+coda, continuations have melisma:true & empty onset/coda
    const melismaNotes = decorated.syllables!.filter((s) => s.melisma)
    expect(melismaNotes.length).toBeGreaterThanOrEqual(1)
    for (const m of melismaNotes) {
      expect(m.text).toBe('~')
      expect(m.onset).toEqual([])
      expect(m.coda).toEqual([])
    }
    // If "home" expanded, its parent syllable retains coda ['m'] and its last continuation carries phraseEnd: true
    const homeIdx = decorated.syllables!.findIndex((s) => s.text === 'home')
    expect(homeIdx).toBeGreaterThanOrEqual(0)
    expect(decorated.syllables![homeIdx]!.coda).toEqual([{ ipa: 'm' }])
    expect(decorated.syllables!.at(-1)!.phraseEnd).toBe(true)

    // Every note respects the vocal compass
    for (const [midi] of sounding(decorated)) {
      expect(midi).toBeGreaterThanOrEqual(vocalRange.female[0])
      expect(midi).toBeLessThanOrEqual(vocalRange.female[1])
    }
  })

  it('never creates a melisma sub-note faster than the Song rate ceiling, even at brisk tempos', () => {
    const rate = 6
    for (const bpm of [72, 108, 138, 160]) {
      const base: Score = {
        bpm,
        lyrics: 'hold the night',
        notes: [
          [60, 2.5],
          [62, 0.5],
          [57, 2.5],
          [0, 1.0],
        ],
      }
      const syllables = [syl('hold', 1, ['l', 'd']), syl('the', 0), syl('night', 1, ['t'], true, true)]
      const decorated = decorateMelismas({
        score: base,
        syllables,
        key,
        rate,
        appetite: 0.9,
        style: 'blue_climb',
        range: vocalRange.female,
        random: wrongness(`fast:${bpm}`),
      })
      const minAllowedBeats = (bpm / 60) / rate
      for (const [, beats] of sounding(decorated)) {
        expect(beats).toBeGreaterThanOrEqual(minAllowedBeats)
      }
      expect(totalBeats(decorated)).toBeCloseTo(totalBeats(base), 4)
    }
  })

  it('is deterministic, respects zero appetite, and harmonizes cleanly with harmonizeChoir', () => {
    const base: Score = {
      bpm: 78,
      lyrics: 'Stay, home.',
      notes: [
        [60, 3.0],
        [0, 2.0],
        [57, 2.0],
        [0, 1.0],
      ],
    }
    const syllables = [syl('stay', 1, [], true, true), syl('home', 1, ['m'], true, true)]

    expect(
      decorateMelismas({ score: base, syllables, key, rate: 6, appetite: 0, random: wrongness('zero') }),
    ).toBe(base)

    const a = decorateMelismas({
      score: base,
      syllables,
      key,
      rate: 6,
      appetite: 0.8,
      style: 'blue_climb',
      random: wrongness('same-seed'),
    })
    const b = decorateMelismas({
      score: base,
      syllables,
      key,
      rate: 6,
      appetite: 0.8,
      style: 'blue_climb',
      random: wrongness('same-seed'),
    })
    expect(a).toEqual(b)

    const choir = harmonizeChoir({
      lead: a,
      leadKey: key,
      frame: key,
      keyOf: (body) => keyFor(body, 'aeolian'),
      voices: [
        { body: 'male', harmony: -2 },
        { body: 'child', harmony: 2 },
      ],
      harmony: traditional,
      random: wrongness('melisma-choir'),
    })
    expect(choir).toHaveLength(2)
    for (const voiceScore of choir) {
      expect(totalBeats(voiceScore)).toBeCloseTo(totalBeats(base), 4)
      expect(voiceScore.syllables).toEqual(a.syllables)
      expect(sounding(voiceScore)).toHaveLength(sounding(a).length)
    }
  })
})
