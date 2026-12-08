import { describe, expect, it } from 'bun:test'
import { bridgeForm, journey, opening, parameterizeBridge } from './bridge.js'
import { degreeToMidi, modes } from './scale.js'
import { chorusHook, verseWalk } from './hooks.js'
import { roaming } from './guide.js'
import { wrongness } from './wrongness.js'
import { chordPitchClasses } from './chromatic.js'
import { bluePitchClasses } from './writer.js'

const key = { tonic: 57, mode: modes.aeolian }
const midi = (degree: number) => degreeToMidi(degree, key)
const total = (notes: [number, number][]) => notes.reduce((sum, [, b]) => sum + b, 0)
const longest = (notes: [number, number][]) => Math.max(...notes.map(([, b]) => b))

describe('journey', () => {
  const intoChorus = journey({ from: verseWalk.at(-1)!, fromKey: key, to: chorusHook[0], toKey: key, beats: 16 })
  const intoVerse = journey({ from: chorusHook.at(-1)!, fromKey: key, to: verseWalk[0], toKey: key, beats: 16 })

  it('lasts the whole bridge', () => {
    expect(total(intoChorus)).toBe(16)
    expect(total(intoVerse)).toBe(16)
  })

  it('is music, not a note held: it moves in every bar', () => {
    for (const notes of [intoChorus, intoVerse]) {
      expect(notes.length).toBeGreaterThanOrEqual(10)
      expect(longest(notes)).toBeLessThanOrEqual(4)
    }
  })

  it('moves even between parts that end and begin on the same note', () => {
    // the chorus ends on the tonic and the verse begins on it
    expect(new Set(intoVerse.map(([m]) => m)).size).toBeGreaterThanOrEqual(5)
  })

  it('begins with a farewell: the cadence the part before ended on', () => {
    expect(intoChorus.slice(0, 3).map(([m]) => m)).toEqual([-1, -2, 0].map(midi))
    expect(intoVerse.slice(0, 3).map(([m]) => m)).toEqual([1, 2, 0].map(midi))
  })

  it('foreshadows the head of the coming part somewhere it is not, then nearer', () => {
    // the chorus begins 4 5 4 3: heard a fourth below, then a step below
    expect(intoChorus.slice(3, 7).map(([m]) => m)).toEqual([1, 2, 1, 0].map(midi))
    expect(intoChorus.slice(7, 11).map(([m]) => m)).toEqual([3, 4, 3, 2].map(midi))
    // the verse begins 0 1 2 1: heard a fifth above, then a third above
    expect(intoVerse.slice(3, 7).map(([m]) => m)).toEqual([4, 5, 6, 5].map(midi))
    expect(intoVerse.slice(7, 11).map(([m]) => m)).toEqual([2, 3, 4, 3].map(midi))
  })

  it('ends leaning on the step beside the coming first note, for the part to resolve', () => {
    expect(intoChorus.at(-1)![0]).toBe(midi(3))
    expect(intoVerse.at(-1)![0]).toBe(midi(1))
    expect(intoChorus.at(-1)![1]).toBe(2)
  })

  it('leads into a new key when the part to come is in one', () => {
    const lydian = { tonic: 57, mode: modes.lydian }
    const into = journey({ from: verseWalk.at(-1)!, fromKey: key, to: chorusHook[0], toKey: lydian, beats: 16 })
    const tones = new Set(Array.from({ length: 36 }, (_, d) => degreeToMidi(d - 14, lydian)))
    expect(into.slice(3).every(([m]) => tones.has(m))).toBe(true)
  })

  it('keeps its shape when it is longer or shorter', () => {
    const long = journey({ from: verseWalk.at(-1)!, fromKey: key, to: chorusHook[0], toKey: key, beats: 24 })
    expect(total(long)).toBe(24)
    expect(long.map(([m]) => m)).toEqual(intoChorus.map(([m]) => m))
  })
})

describe('the walking bridge', () => {
  const from = verseWalk.at(-1)!
  const to = chorusHook[0]
  const notes = journey({ from, fromKey: key, to, toKey: key, beats: 16, form: 'walk' })

  it('lasts the whole bridge', () => {
    expect(total(notes)).toBe(16)
  })

  it('begins with the echo of where the part before ended', () => {
    expect(notes[0]![0]).toBe(midi(from.notes[0]![0]))
  })

  it('walks up, a step at a time, and arrives on the first note of the part to come', () => {
    const walked = notes.slice(-4).map(([m]) => m)
    expect(walked).toEqual([1, 2, 3, 4].map(midi))
  })
})

describe('which bridge a Song makes', () => {
  const verseEnd = verseWalk.at(-1)!
  const chorusEnd = chorusHook.at(-1)!

  it('walks in an odd Song, where the parts lie far apart', () => {
    expect(bridgeForm('1', verseEnd, chorusHook[0])).toBe('walk')
    expect(bridgeForm(19n, verseEnd, chorusHook[0])).toBe('walk')
  })

  it('foreshadows in an even Song', () => {
    expect(bridgeForm('2', verseEnd, chorusHook[0])).toBe('foreshadow')
  })

  it('never walks where there is nowhere to walk to', () => {
    expect(bridgeForm('1', chorusEnd, verseWalk[0])).toBe('foreshadow')
  })

  it('foreshadows when it does not know its Song', () => {
    expect(bridgeForm(undefined, verseEnd, chorusHook[0])).toBe('foreshadow')
  })
})

describe('opening', () => {
  const intoVerse = opening({ to: verseWalk[0], toKey: key, beats: 16 })

  it('lasts four bars, and begins on the tonic held for the first of them', () => {
    expect(total(intoVerse)).toBe(16)
    expect(intoVerse[0]).toEqual([midi(0), 4])
  })

  it('has no farewell: after the held tone comes the head of the verse, away from home', () => {
    const head = verseWalk[0].notes.slice(0, 4).map(([d]) => d)
    expect(intoVerse.length).toBeGreaterThanOrEqual(8)
    expect(intoVerse.slice(1, 5).map(([m]) => m)).not.toEqual(head.map(midi))
  })

  it('ends leaning on a step beside the first note of the verse, not on it', () => {
    const arrival = verseWalk[0].notes[0]![0]
    expect(Math.abs(intoVerse.at(-1)![0] - midi(arrival))).toBeGreaterThan(0)
    expect(Math.abs(intoVerse.at(-1)![0] - midi(arrival))).toBeLessThanOrEqual(3)
  })
})

describe('parameterizeBridge', () => {
  it('leaves the base bridge untouched at all-zero parameters while composing a matching guide', () => {
    const base = journey({ from: verseWalk.at(-1)!, fromKey: key, to: chorusHook[0], toKey: key, beats: 16 })
    const res = parameterizeBridge({
      baseNotes: base,
      bpm: 96,
      mode: modes.aeolian,
      tonic: key.tonic,
      lowMidi: 55,
      highMidi: 76,
      random: wrongness('bridge:zero'),
    })
    expect(res.notes).toEqual(base)
    expect(total(res.notes)).toBeCloseTo(16, 4)
    expect(res.guide.beats).toBeCloseTo(16, 4)
  })

  it('transforms a hardcoded bridge into syncopated jazz/blues honoring mode, extensions, swing, and push', () => {
    for (const modeName of ['dorian', 'mixolydian'] as const) {
      const mode = modes[modeName]
      const mKey = { tonic: 57, mode }
      const base = journey({ from: verseWalk.at(-1)!, fromKey: mKey, to: chorusHook[0], toKey: mKey, beats: 16 })
      const res = parameterizeBridge({
        baseNotes: base,
        bpm: 96,
        mode,
        tonic: mKey.tonic,
        lowMidi: 55,
        highMidi: 76,
        progression: { ...roaming, color: 0.9, grounding: 0.5 },
        melody: { bounce: 0.35, leap: 0.4, blue: 0.7, swing: 0.85, push: 0.75 },
        random: wrongness(`bridge:jazz:${modeName}`),
      })
      expect(total(res.notes)).toBeCloseTo(16, 3)
      expect(res.guide.chords.some((c) => Boolean(c.extension))).toBe(true)
      // Syncopated push shifts entries onto off-beat '&' slots
      let at = 0
      let pushed = 0
      for (const [, b] of res.straightNotes) {
        if (Math.abs((at % 1) - 0.5) < 1e-6 && b >= 1.0 - 1e-6) pushed++
        at += b
      }
      expect(pushed).toBeGreaterThan(0)
      // Every pitch honors mode U active chord tones U blue notes
      const modeSet = new Set(mode.map((s) => (((mKey.tonic + s) % 12) + 12) % 12))
      const blues = new Set(bluePitchClasses(mKey.tonic))
      let cursor = 0
      for (const [m, b] of res.straightNotes) {
        if (m > 0) {
          const ch = res.guide.chords.findLast((c) => c.at <= cursor + 1e-6) ?? res.guide.chords[0]!
          const tones = chordPitchClasses(ch, mode, mKey.tonic)
          const pc = ((m % 12) + 12) % 12
          expect(modeSet.has(pc) || tones.includes(pc) || blues.has(pc)).toBe(true)
        }
        cursor += b
      }
    }
  })

  it('never subdivides bridge notes faster than the vocal pace floor at high bounce and brisk tempos', () => {
    const base = journey({ from: verseWalk.at(-1)!, fromKey: key, to: chorusHook[0], toKey: key, beats: 16 })
    for (const bpm of [94, 128, 175]) {
      const rate = 6
      const minSwingBeats = ((bpm / 60) / rate) * 1.02
      const res = parameterizeBridge({
        baseNotes: base,
        bpm,
        mode: key.mode,
        tonic: key.tonic,
        lowMidi: 55,
        highMidi: 76,
        progression: { ...roaming, clarity: 0.5 },
        melody: { bounce: 0.95, push: 0.85, swing: 0.8 },
        random: wrongness(`bridge:pace:${bpm}`),
        minSwingBeats,
      })
      expect(total(res.notes)).toBeCloseTo(16, 3)
      for (const [m, b] of res.notes) {
        if (m > 0) expect((b * 60) / bpm).toBeGreaterThanOrEqual(1 / rate - 1e-6)
      }
    }
  })
})
