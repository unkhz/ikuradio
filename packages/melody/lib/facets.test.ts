import { describe, expect, it } from 'bun:test'
import {
  RHYTHM_PROFILES,
  composeGuide,
  degreeToMidi,
  firstTune,
  fitBars,
  fitToCount,
  growOnReciting,
  harmonizeChoir,
  keyFor,
  modes,
  placementOf,
  profileForBounce,
  roaming,
  setLine,
  shapePhrase,
  shapePhrases,
  spacing,
  standing,
  traditional,
  writeOverGuide,
  writeOverGuideChromatic,
  wrongness,
  type Harmony,
  type TimedSyllable,
} from '../index.js'

const isSixteenth = (beats: number) => beats >= 0.25 - 1e-9 && Math.abs(Math.round(beats * 4) - beats * 4) < 1e-6

const sampleTimed = (lines = 4, beatsPerLine = 8): TimedSyllable[] => {
  const out: TimedSyllable[] = []
  for (let l = 0; l < lines; l++) {
    const start = l * beatsPerLine
    const count = 8
    for (let i = 0; i < count; i++) {
      out.push({
        at: start + i * 0.75,
        beats: i === count - 1 ? 2 : 0.75,
        stress: i % 2 === 0 ? 1 : 0,
        begins: i % 2 === 0,
        comma: i === 3,
        lineEnd: i === count - 1,
      })
    }
  }
  return out
}

describe('rhythmic phrase parameterization (bounce & 7 profiles)', () => {
  it('provides 7 distinct rhythmic profiles spanning bounce 0..1', () => {
    expect(RHYTHM_PROFILES).toHaveLength(7)
    const names = RHYTHM_PROFILES.map((p) => p.name)
    expect(new Set(names).size).toBe(7)
    expect(profileForBounce(0).name).toBe('hymn')
    expect(profileForBounce(0.67).name).toBe('march')
    expect(profileForBounce(1).name).toBe('fanfare')
  })

  it('returns the original phrase untouched at bounce <= 0', () => {
    for (const phrase of [...firstTune.verse, ...firstTune.chorus]) {
      expect(shapePhrase(phrase, 0)).toBe(phrase)
      expect(shapePhrase(phrase, -0.5)).toBe(phrase)
    }
    expect(shapePhrases(firstTune.verse, 0)).toEqual([...firstTune.verse])
  })

  it('keeps every shaped phrase on the 16th-note grid, exact 4-beat bars, same note count, and compatible with fitBars/growOnReciting', () => {
    const sampleWords = [
      { stresses: [1, 0] },
      { stresses: [1, 0] },
      { stresses: [1, 0], comma: true },
      { stresses: [1, 0] },
    ]
    const longWords = Array.from({ length: 14 }, () => ({ stresses: [1, 0] }))

    for (const bounce of [0, 0.17, 0.34, 0.5, 0.67, 0.84, 1.0]) {
      for (const phrases of [firstTune.verse, firstTune.chorus]) {
        const shaped = shapePhrases(phrases, bounce)
        expect(shaped).toHaveLength(phrases.length)
        for (const [i, phrase] of shaped.entries()) {
          const orig = phrases[i]!
          expect(phrase.notes).toHaveLength(orig.notes.length)
          expect(phrase.reciting).toBe(orig.reciting)
          expect(isSixteenth(phrase.rest)).toBe(true)
          let total = phrase.rest
          for (const [, beats] of phrase.notes) {
            expect(isSixteenth(beats)).toBe(true)
            total += beats
          }
          expect(Math.abs(total % 4)).toBeLessThan(1e-6)
          expect(total).toBeGreaterThanOrEqual(4)

          // Compatible with bar fitting at both 80 bpm (k=1) and 118 bpm (k=2)
          const fitSlow = fitToCount(phrase, sampleWords, spacing(80, 6))
          expect(fitSlow).toBeDefined()
          const fitFast = fitBars(phrase, sampleWords, spacing(118, 6))
          expect(fitFast).toBeDefined()
          if (phrase.reciting !== undefined) {
            expect(growOnReciting(phrase, longWords, spacing(118, 6))).toBeDefined()
          }
        }
      }
    }
  })

  it('tightens cadence holds and closing sighs as bounce rises from hymn to march/fanfare', () => {
    const hymn = shapePhrases(firstTune.chorus, 0)
    const stride = shapePhrases(firstTune.chorus, 0.5)
    const march = shapePhrases(firstTune.chorus, 0.67)
    const fanfare = shapePhrases(firstTune.chorus, 1.0)

    const avgRest = (ps: typeof hymn) => ps.reduce((s, p) => s + p.rest, 0) / ps.length
    const avgHold = (ps: typeof hymn) => ps.reduce((s, p) => s + p.notes.at(-1)![1], 0) / ps.length

    expect(avgRest(march)).toBeLessThan(avgRest(stride))
    expect(avgRest(stride)).toBeLessThan(avgRest(hymn))
    expect(avgHold(fanfare)).toBeLessThanOrEqual(avgHold(march))
    expect(avgHold(march)).toBeLessThan(avgHold(hymn))
  })

  it('preserves intentionally stretched multi-bar phrases (such as Outro 4-bar and 6-bar lines)', () => {
    const outroPhrases = firstTune.chorus.slice(-3).map((p) => ({
      ...p,
      notes: p.notes.map(([d, b]) => [d, b * 2] as const),
      rest: p.rest * 2,
    }))
    const totalBeats = (p: { notes: readonly (readonly [number, number])[]; rest: number }) => p.notes.reduce((s, [, b]) => s + b, 0) + p.rest
    for (const bounce of [0.35, 0.67, 1.0]) {
      const shaped = shapePhrases(outroPhrases, bounce)
      for (let i = 0; i < outroPhrases.length; i++) {
        expect(totalBeats(shaped[i]!)).toBe(totalBeats(outroPhrases[i]!))
      }
    }
  })
})

describe('harmonic clarity & grounding parameters (progression.clarity, progression.grounding)', () => {
  it('smoothly increases Ionian primary-triad (I/IV/V) share as clarity rises from 0 to 0.5 to 1', () => {
    const syllables = sampleTimed(4, 8)
    const shareAt = (clarity: number) => {
      let primary = 0
      let total = 0
      let pedals = 0
      for (let t = 0; t < 24; t++) {
        const guide = composeGuide({
          syllables,
          beats: 32,
          bpm: 108,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`clarity-test:${t}`),
          progression: { ...roaming, clarity },
        })
        for (let i = 0; i < guide.chords.length; i++) {
          const r = ((guide.chords[i]!.root % 7) + 7) % 7
          total++
          if (r === 0 || r === 3 || r === 4) primary++
          if (i > 0 && r === 0 && ((guide.chords[i - 1]!.root % 7) + 7) % 7 === 0) pedals++
        }
      }
      return { ratio: primary / total, pedals }
    }

    const low = shareAt(0)
    const mid = shareAt(0.5)
    const high = shareAt(1)
    expect(mid.ratio).toBeGreaterThan(low.ratio + 0.1)
    expect(high.ratio).toBeGreaterThan(mid.ratio)
    expect(high.ratio).toBeGreaterThanOrEqual(0.85)
    expect(high.pedals).toBeGreaterThan(low.pedals)
  })

  it('grounds bass in root position and turns off legato upper passing fills as grounding rises', () => {
    const syllables = sampleTimed(4, 8)
    const measureAt = (grounding: number) => {
      let rootBass = 0
      let totalChords = 0
      let extraUpperNotes = 0
      for (let t = 0; t < 20; t++) {
        const guide = composeGuide({
          syllables,
          beats: 32,
          bpm: 80,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`grounding-test:${t}`),
          progression: { ...roaming, clarity: 0, grounding },
        })
        extraUpperNotes += Math.max(0, guide.upper.length - guide.chords.length)
        for (const c of guide.chords) {
          totalChords++
          let at = 0
          for (const [deg, b] of guide.lower) {
            if (at <= c.at + 1e-6 && at + b > c.at + 1e-6) {
              if (((deg % 7) + 7) % 7 === ((c.root % 7) + 7) % 7) rootBass++
              break
            }
            at += b
          }
        }
      }
      return { rootRatio: rootBass / totalChords, extraUpperNotes }
    }

    const chorale = measureAt(0)
    const grounded = measureAt(0.9)
    expect(grounded.rootRatio).toBeGreaterThan(chorale.rootRatio + 0.1)
    expect(grounded.rootRatio).toBeGreaterThanOrEqual(0.95)
    expect(chorale.extraUpperNotes).toBeGreaterThan(0)
    expect(grounded.extraUpperNotes).toBe(0)

    // NaN inputs safely clamp to 0 without corrupting chords or counterpoint
    const safeGuide = composeGuide({
      syllables,
      beats: 32,
      bpm: 80,
      mode: modes.ionian,
      ending: 'full',
      random: wrongness('nan-safe'),
      progression: { ...roaming, clarity: Number.NaN, grounding: Number.NaN },
    })
    expect(safeGuide.chords.every((c) => c.root >= 0 && c.root < 7)).toBe(true)
  })
})

describe('choir lift parameter (harmony.lift & placementOf)', () => {
  const baseHarmony: Harmony = { ...traditional, lift: 0 }

  it('transitions placementOf from below -> alternating -> above as lift increases, while respecting explicit overrides', () => {
    expect(placementOf({ ...baseHarmony, lift: 0 })).toBe('below')
    expect(placementOf({ ...baseHarmony, lift: 0.5 })).toBe('alternating')
    expect(placementOf({ ...baseHarmony, lift: 0.85 })).toBe('above')
    // Explicit Perspective placement overrides are preserved
    expect(placementOf({ ...baseHarmony, placement: 'above', lift: 0 })).toBe('above')
    expect(placementOf({ ...baseHarmony, placement: 'alternating', lift: 0 })).toBe('alternating')
  })

  it('lifts choir voices above the lead as lift rises', () => {
    const leadKey = keyFor('female', 'ionian')
    const lead = setLine({
      part: 'chorus',
      line: 0,
      lyrics: 'One two three four five six seven eight',
      syllables: 8,
      singer: 'female',
      character: { mode: 'ionian', tempo: 110 },
      tune: firstTune,
      rate: 6,
    })
    const leadAvg =
      lead.notes.filter(([m]) => m > 0).reduce((s, [m]) => s + m, 0) / lead.notes.filter(([m]) => m > 0).length
    const voices = [
      { body: 'child' as const, harmony: -2 },
      { body: 'female' as const, harmony: -4 },
    ]

    const avgAbove = (lift: number) => {
      const scores = harmonizeChoir({
        lead,
        leadKey,
        frame: leadKey,
        keyOf: (b) => keyFor(b, 'ionian'),
        voices,
        harmony: { ...baseHarmony, lift },
        random: wrongness(`lift-choir:${lift}`),
      })
      return scores.filter((s) => {
        const ns = s.notes.filter(([m]) => m > 0)
        return ns.reduce((sum, [m]) => sum + m, 0) / ns.length > leadAvg
      }).length
    }

    expect(avgAbove(0)).toBe(0)
    expect(avgAbove(0.5)).toBe(1)
    expect(avgAbove(0.85)).toBe(2)
  })
})

describe('melodic hookiness & triadic leaps (melody.leap)', () => {
  it('increases repeated hook notes and chord-tone arpeggio leaps while keeping standing beats on-chord', () => {
    const syllables = sampleTimed(2, 8)
    const leadKey = keyFor('female', 'ionian')
    const semitones = (a: number, b: number) => Math.abs(degreeToMidi(a, leadKey) - degreeToMidi(b, leadKey))

    const measureLeap = (leap: number) => {
      let repeats = 0
      let triadicLeaps = 0
      let total = 0
      let standingAll = 0
      let standingOn = 0
      for (let t = 0; t < 20; t++) {
        const guide = composeGuide({
          syllables,
          beats: 16,
          bpm: 112,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`leap-guide:${t}`),
          progression: { ...roaming, clarity: 0.9, grounding: 0.9 },
        })
        const degs = writeOverGuide({
          syllables,
          guide,
          low: -4,
          high: 8,
          random: wrongness(`leap-mel:${t}`),
          semitones,
          closes: true,
          leap,
        })
        for (let i = 1; i < degs.length; i++) {
          total++
          const d = Math.abs(degs[i]! - degs[i - 1]!)
          if (d === 0) repeats++
          if (d >= 2 && d <= 4) triadicLeaps++
        }
        for (let i = 0; i < syllables.length; i++) {
          if (!standing(syllables[i]!)) continue
          standingAll++
          const c = guide.chords.findLast((ch) => ch.at <= syllables[i]!.at + 1e-9) ?? guide.chords[0]!
          const cls = (x: number) => ((x % 7) + 7) % 7
          if ([0, 2, 4].some((k) => cls(c.root + k) === cls(degs[i]!))) standingOn++
        }
      }
      return { hookShare: (repeats + triadicLeaps) / total, onChordRatio: standingOn / standingAll }
    }

    const stepwise = measureLeap(0)
    const hooky = measureLeap(0.85)
    expect(hooky.hookShare).toBeGreaterThan(stepwise.hookShare + 0.12)
    expect(hooky.onChordRatio).toBeGreaterThanOrEqual(0.95)

    // Chromatic writer also accepts `leap` cleanly and stays within MIDI compass
    const guide = composeGuide({
      syllables,
      beats: 16,
      bpm: 112,
      mode: modes.ionian,
      ending: 'full',
      random: wrongness('leap-chromatic'),
      progression: { ...roaming, style: 'chromatic', chromatic: 'approach', clarity: 0.8 },
    })
    const midi = writeOverGuideChromatic({
      syllables,
      guide,
      mode: modes.ionian,
      tonic: leadKey.tonic,
      lowMidi: 55,
      highMidi: 76,
      random: wrongness('leap-chromatic-mel'),
      closes: true,
      leap: 0.85,
    })
    expect(midi).toHaveLength(syllables.length)
    for (const m of midi) {
      expect(m).toBeGreaterThanOrEqual(55)
      expect(m).toBeLessThanOrEqual(76)
    }
  })
})
