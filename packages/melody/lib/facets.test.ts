import { describe, expect, it } from 'bun:test'
import {
  RHYTHM_PROFILES,
  bluePitchClasses,
  chordPitchClasses,
  chordsHeard,
  composeGuide,
  degreeToMidi,
  firstTune,
  fitBars,
  fitToCount,
  growOnReciting,
  harmonizeChoir,
  inTurnsPitches,
  keyFor,
  modes,
  placementOf,
  profileForBounce,
  pushedStrength,
  roaming,
  setLine,
  shapePhrase,
  shapePhrases,
  spacing,
  standing,
  swingNotes,
  swingScore,
  traditional,
  warpBeat,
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
      for (let t = 0; t < 30; t++) {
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
      for (let t = 0; t < 30; t++) {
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

describe('blues/jazz harmonic color (progression.color)', () => {
  it('adds 7th/9th extensions, dominant I7/IV7 blues color, and exposes 7ths in MusicGen guide turns', () => {
    const syllables = sampleTimed(4, 8)
    const measureColor = (color: number, clarity = 0.5) => {
      let extended = 0
      let domOnIorIV = 0
      let leadExposed = 0
      let total = 0
      for (let t = 0; t < 25; t++) {
        const guide = composeGuide({
          syllables,
          beats: 32,
          bpm: 100,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`color-test:${color}:${clarity}:${t}`),
          progression: { ...roaming, clarity, color },
        })
        for (const ch of guide.chords) {
          total++
          if (ch.extension) extended++
          if ((ch.semitone === 0 || ch.semitone === 5) && (ch.extension === '7' || ch.extension === '9')) domOnIorIV++
          if (ch.leadSemitone !== undefined) leadExposed++
          const pcs = chordPitchClasses(ch, modes.ionian, 57)
          if (ch.extension) expect(pcs.length).toBeGreaterThanOrEqual(4)
        }
        // Verify inTurnsPitches conserves total beats cleanly with 3-step bass -> 3rd -> 7th articulation
        const turns = inTurnsPitches(guide, { tonic: 57, mode: modes.ionian }, 100)
        const lowerSum = turns.lower.reduce((s, [, b]) => s + b, 0)
        const upperSum = turns.upper.reduce((s, [, b]) => s + b, 0)
        expect(Math.abs(lowerSum - 32)).toBeLessThan(1e-6)
        expect(Math.abs(upperSum - 32)).toBeLessThan(1e-6)
      }
      return {
        extShare: extended / total,
        domIorIVShare: domOnIorIV / total,
        leadShare: leadExposed / total,
      }
    }

    const triadic = measureColor(0)
    const jazzy = measureColor(0.5, 0.2)
    const bluesy = measureColor(0.95, 0.85)

    expect(triadic.extShare).toBe(0)
    expect(jazzy.extShare).toBeGreaterThan(0.5)
    expect(bluesy.extShare).toBeGreaterThan(0.8)
    expect(bluesy.domIorIVShare).toBeGreaterThan(0.25)
    expect(bluesy.leadShare).toBeGreaterThan(0.7)
  })
})

describe('choir tension & guide-tone shells (harmony.tension)', () => {
  it('opens choir voicings to chord-tone 7ths, 9ths, and 3rd+b7 tritone shells as tension rises', () => {
    const syllables = sampleTimed(2, 8)
    const leadKey = keyFor('female', 'ionian')
    const voices = [
      { body: 'female' as const, harmony: -2 },
      { body: 'male' as const, harmony: -4 },
    ]
    const measureTension = (tension: number) => {
      let colorIntervals = 0
      let total = 0
      for (let t = 0; t < 15; t++) {
        const guide = composeGuide({
          syllables,
          beats: 16,
          bpm: 96,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`tension-guide:${t}`),
          progression: { ...roaming, color: 0.9, clarity: 0.5 },
        })
        const midi = writeOverGuideChromatic({
          syllables,
          guide,
          mode: modes.ionian,
          tonic: leadKey.tonic,
          lowMidi: 57,
          highMidi: 76,
          random: wrongness(`tension-lead:${t}`),
          closes: true,
        })
        const lead = {
          bpm: 96,
          lyrics: 'test',
          notes: midi.map((m): [number, number] => [m, 1]),
        }
        const chords = chordsHeard(guide, modes.ionian, { offset: 0, bpm: 96, lineBpm: 96 })
        const scores = harmonizeChoir({
          lead,
          leadKey,
          frame: leadKey,
          keyOf: (b) => keyFor(b, 'ionian'),
          voices,
          harmony: { ...traditional, tension },
          random: wrongness(`tension-choir:${tension}:${t}`),
          chords,
        })
        for (const s of scores) {
          for (let i = 0; i < s.notes.length; i++) {
            const [m] = s.notes[i]!
            const [lm] = lead.notes[i]!
            if (m <= 0 || lm <= 0) continue
            total++
            const apart = Math.abs(m - lm) % 12
            if (apart === 2 || apart === 6 || apart === 10 || apart === 11) colorIntervals++
          }
        }
      }
      return colorIntervals / total
    }

    const triadic = measureTension(0)
    const jazzy = measureTension(0.95)
    expect(triadic).toBe(0)
    expect(jazzy).toBeGreaterThan(0.18)
  })
})

describe('blue-note melodic inflection (melody.blue)', () => {
  it('increases b3, b5, and b7 blue-note usage over major/blues guides while staying within compass', () => {
    const syllables = sampleTimed(2, 8)
    const leadKey = keyFor('female', 'ionian')
    const blues = new Set(bluePitchClasses(leadKey.tonic))

    const measureBlue = (blue: number) => {
      let blueNotes = 0
      let total = 0
      for (let t = 0; t < 30; t++) {
        const guide = composeGuide({
          syllables,
          beats: 16,
          bpm: 96,
          mode: modes.ionian,
          ending: 'full',
          random: wrongness(`blue-guide:${t}`),
          progression: { ...roaming, color: 0.85, clarity: 0.7 },
        })
        const midi = writeOverGuideChromatic({
          syllables,
          guide,
          mode: modes.ionian,
          tonic: leadKey.tonic,
          lowMidi: 57,
          highMidi: 76,
          random: wrongness(`blue-mel:${t}`),
          closes: true,
          blue,
        })
        for (const m of midi) {
          expect(m).toBeGreaterThanOrEqual(57)
          expect(m).toBeLessThanOrEqual(76)
          total++
          if (blues.has(((m % 12) + 12) % 12)) blueNotes++
        }
      }
      return blueNotes / total
    }

    const straight = measureBlue(0)
    const bluesy = measureBlue(0.95)
    expect(bluesy).toBeGreaterThan(straight + 0.1)
  })
})

describe('continuous swing warping (melody.swing)', () => {
  it('warps off-beat eighths from 50/50 to 67/33 while keeping barlines exact and respecting pace floor', () => {
    expect(warpBeat(0, 1)).toBe(0)
    expect(warpBeat(1, 1)).toBe(1)
    expect(warpBeat(0.5, 0)).toBeCloseTo(0.5, 6)
    expect(warpBeat(0.5, 0.5)).toBeCloseTo(0.5833, 3)
    expect(warpBeat(0.5, 1)).toBeCloseTo(2 / 3, 4)

    const straight: [number, number][] = [
      [60, 0.5],
      [62, 0.5],
      [64, 0.5],
      [65, 0.5],
      [67, 1.0],
      [0, 1.0],
    ]
    const swung = swingNotes(straight, 1)
    expect(swung[0]![1]).toBeCloseTo(0.6667, 3)
    expect(swung[1]![1]).toBeCloseTo(0.3333, 3)
    expect(swung[4]![1]).toBeCloseTo(1.0, 4)
    expect(swung.reduce((s, [, b]) => s + b, 0)).toBeCloseTo(4.0, 4)

    // Pace safety: if minBeats = 0.45, upbeat eighth never shrinks below 0.45
    const safe = swingScore({ bpm: 120, lyrics: 'a b c d e', notes: straight }, 1, 0.45)
    for (const [m, b] of safe.notes) {
      if (m > 0) expect(b).toBeGreaterThanOrEqual(0.45 - 1e-4)
    }
    expect(safe.notes.reduce((s, [, b]) => s + b, 0)).toBeCloseTo(4.0, 4)

    // Regression (Song 4535 @ 88 bpm, rate=6): a 0.25-beat sixteenth that is already < minBeats (0.2811)
    // must never be shrunk below its original length (which dropped it from 170ms to 165ms and tripped keepsPace).
    const sixteenths: [number, number][] = [
      [60, 0.5],
      [62, 0.25],
      [64, 0.25],
      [65, 1.0],
    ]
    const hardFloor = (88 / 60) / 6 // 0.24444 beats = 166.67 ms
    const swung16 = swingScore({ bpm: 88, lyrics: 'a b c d', notes: sixteenths }, 0.8, hardFloor * 1.15)
    for (const [m, b] of swung16.notes) {
      if (m > 0) expect(b).toBeGreaterThanOrEqual(hardFloor)
    }
  })
})

describe('syncopated anticipation (melody.push)', () => {
  it('increases off-beat syncopated entries while preserving note counts, bar alignment, and word fitting', () => {
    expect(pushedStrength(14, 1)).toBeGreaterThan(pushedStrength(0, 1))
    expect(pushedStrength(6, 1)).toBeGreaterThan(pushedStrength(8, 1))

    const syncopatedTieShare = (phrases: typeof firstTune.verse) => {
      let ties = 0
      let total = 0
      for (const p of phrases) {
        let at = 0
        for (const [, b] of p.notes) {
          total++
          if (Math.abs((at % 1) - 0.5) < 1e-6 && b >= 1.0 - 1e-6) ties++
          at += b
        }
      }
      return ties / total
    }

    const baseVerse = firstTune.verse
    const pushedVerse = shapePhrases(baseVerse, 0, 0.9)
    expect(pushedVerse).toHaveLength(baseVerse.length)
    for (let i = 0; i < baseVerse.length; i++) {
      expect(pushedVerse[i]!.notes).toHaveLength(baseVerse[i]!.notes.length)
      const total = pushedVerse[i]!.notes.reduce((s, [, b]) => s + b, 0) + pushedVerse[i]!.rest
      expect(total % 4).toBe(0)
      for (const [, b] of pushedVerse[i]!.notes) expect(isSixteenth(b)).toBe(true)
    }
    // Straight beat-aligned phrases (chorus & trochee verse) gain clear local syncopated ties under high push
    const baseChorus = firstTune.chorus
    const pushedChorus = shapePhrases(baseChorus, 0, 0.9)
    expect(syncopatedTieShare(pushedChorus)).toBeGreaterThan(syncopatedTieShare(baseChorus) + 0.1)
    const trocheeBase = shapePhrases(baseVerse, 0.35, 0)
    const trocheePushed = shapePhrases(baseVerse, 0.35, 0.9)
    expect(syncopatedTieShare(trocheePushed)).toBeGreaterThan(syncopatedTieShare(trocheeBase) + 0.15)

    // Also test fitBars with push placing stressed syllables onto anticipation slots cleanly
    const words = [
      { stresses: [0, 1] },
      { stresses: [0, 1] },
      { stresses: [0, 1] },
      { stresses: [0, 1] },
    ]
    const straightFit = fitBars(baseVerse[0]!, words, 1, 0)!
    const pushedFit = fitBars(pushedVerse[0]!, words, 1, 0.9)!
    expect(straightFit).toBeDefined()
    expect(pushedFit).toBeDefined()
    expect(pushedFit.notes).toHaveLength(8)

    // Crucial timing invariant: syncopated push must be strictly local and NEVER shift
    // subsequent syllables after an anticipation `+0.5` beats late (never steal from cadence/rest).
    const onsetsOf = (p: (typeof firstTune.verse)[number]) => {
      const out: number[] = []
      let at = 0
      for (const [, b] of p.notes) {
        out.push(Math.round(at * 100) / 100)
        at += b
      }
      return out
    }
    for (const push of [0.22, 0.5, 0.9]) {
      const shaped = shapePhrases(baseVerse, 0.5, push)
      const straight = shapePhrases(baseVerse, 0.5, 0)
      for (let i = 0; i < straight.length; i++) {
        expect(shaped[i]!.rest).toBe(straight[i]!.rest)
        const baseOnsets = onsetsOf(straight[i]!)
        const pushOnsets = onsetsOf(shaped[i]!)
        // Every note onset stays local: never shifted >= 1 beat late, and the bulk of the line stays locked to the grid
        const lateShifts = pushOnsets.map((t, k) => Math.round((t - baseOnsets[k]!) * 100) / 100).filter((d) => d > 1e-6)
        expect(Math.max(0, ...lateShifts)).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(lateShifts.length).toBeLessThanOrEqual(2)
      }
    }
  })
})

describe('harmony integrity across baseline, color, and blue settings', () => {
  it('avoids inter-voice tritones/semitone clashes at baseline (0) and stray out-of-key pitches when color or blue rises', () => {
    const syllables = sampleTimed(2, 8)
    const voices: { body: 'child' | 'male'; harmony: number }[] = [
      { body: 'child', harmony: -2 },
      { body: 'male', harmony: -4 },
    ]
    for (const modeName of ['aeolian', 'ionian', 'mixolydian'] as const) {
      const mode = modes[modeName]
      const leadKey = keyFor('female', modeName)
      const modeSet = new Set(mode.map((s) => (((leadKey.tonic + s) % 12) + 12) % 12))
      for (const { color, blue } of [
        { color: 0, blue: 0 },
        { color: 0.65, blue: 0 },
        { color: 0, blue: 0.65 },
      ]) {
        for (let seed = 0; seed < 4; seed++) {
          const guide = composeGuide({
            syllables,
            beats: 16,
            bpm: 88,
            mode,
            ending: 'half',
            random: wrongness(`integrity:g:${modeName}:${color}:${blue}:${seed}`),
            progression: { ...roaming, color },
          })
          // Mixolydian tonic must never be given a clashing maj7/maj9 extension
          if (modeName === 'mixolydian') {
            for (const ch of guide.chords) {
              if (ch.semitone === 0) expect(['maj7', 'maj9']).not.toContain(ch.extension)
            }
          }
          const midi =
            color > 0 || blue > 0
              ? writeOverGuideChromatic({
                  syllables,
                  guide,
                  mode,
                  tonic: leadKey.tonic,
                  lowMidi: 57,
                  highMidi: 76,
                  random: wrongness(`integrity:m:${modeName}:${color}:${blue}:${seed}`),
                  blue,
                })
              : writeOverGuide({
                  syllables,
                  guide,
                  low: 0,
                  high: 11,
                  random: wrongness(`integrity:m:${modeName}:${color}:${blue}:${seed}`),
                  semitones: (a, b) => Math.abs(degreeToMidi(a, leadKey) - degreeToMidi(b, leadKey)),
                }).map((d) => degreeToMidi(d, leadKey))
          const leadNotes: [number, number][] = []
          let cursor = 0
          for (let i = 0; i < midi.length; i++) {
            const gap = syllables[i]!.at - cursor
            if (gap > 1e-6) leadNotes.push([0, gap])
            leadNotes.push([midi[i]!, syllables[i]!.beats])
            cursor = syllables[i]!.at + syllables[i]!.beats
          }
          const lead = { bpm: 88, lyrics: 'test', notes: leadNotes }
          const chords = chordsHeard(guide, mode, { offset: 0, bpm: 88, lineBpm: 88 })
          const scores = harmonizeChoir({
            lead,
            leadKey,
            frame: leadKey,
            keyOf: (b) => keyFor(b, modeName),
            voices,
            harmony: traditional,
            random: wrongness(`integrity:h:${modeName}:${color}:${blue}:${seed}`),
            chords,
          })
          const h1 = scores[0]!.notes
          const h2 = scores[1]!.notes
          let beatAt = 0
          for (let i = 0; i < leadNotes.length; i++) {
            const [lm, dur] = leadNotes[i]!
            const m1 = h1[i]![0]
            const m2 = h2[i]![0]
            if (lm > 0) {
              const ctones = chords(beatAt)
              const inHarm = (m: number) => modeSet.has(((m % 12) + 12) % 12) || Boolean(ctones?.includes(((m % 12) + 12) % 12))
              // With blue=0, lead must stay strictly in (active mode U active chord tones)
              if (blue === 0) expect(inHarm(lm)).toBe(true)
              // Choir voices must ALWAYS stay strictly in (active mode U active chord tones)
              expect(inHarm(m1)).toBe(true)
              expect(inHarm(m2)).toBe(true)
              // At tension=0, zero raw semitones, major-7th clashes, or tritones between ANY voice pair (including H1 vs H2!)
              for (const [a, b] of [
                [lm, m1],
                [lm, m2],
                [m1, m2],
              ] as const) {
                const diff = Math.abs(a - b)
                const iv = diff % 12
                expect(diff).not.toBe(1)
                expect([1, 6, 11]).not.toContain(iv)
              }
            }
            beatAt += dur
          }
        }
      }
    }
  })
})
