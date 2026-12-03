import { describe, expect, it } from 'bun:test'
import {
  expandMicrotonalMelisma,
  performTake,
  planChoirPerformance,
  songStyleOf,
  takeOccurrenceKey,
} from './public/choir.js'

const sampleSyllables = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    text: `syl${i}`,
    onset: [{ ipa: 'l', stress: 0 }],
    nucleus: { ipa: i === count - 1 ? 'aɪ' : 'ɑ', stress: i % 2 === 0 ? 1 : 0 },
    coda: i === count - 1 ? [{ ipa: 'v', stress: 0 }] : [],
    wordEnd: true,
    phraseEnd: i === count - 1,
  }))

const sampleTake = {
  bpm: 84,
  lyrics: 'holding on to the twilight glow',
  notes: [
    [60.03, 0.5],
    [64.02, 0.5],
    [67.01, 0.75],
    [65.98, 0.5],
    [64.02, 0.5],
    [60.01, 2.0],
    [0, 1.0],
  ],
  t0: 0.28,
  vibrato: 28,
  vibratoRate: 5.8,
  pressure: 9.0,
  tension: 0.55,
  breathiness: 0.15,
  brightness: 0.55,
  glide: 0.025,
  drift: 3.5,
  body: { female: 0.82, child: 0.12 },
}

const sampleSession = {
  mode: 'dorian',
  mood: ['midnight blues', 'warm vinyl'],
  sound: 'muted trumpet and electric piano',
  singers: [{ body: 'female' }, { body: 'male' }],
  perspectives: [],
  recordings: [
    { id: 'chorus-lead', at: 10.0, voice: 0, take: sampleTake },
    { id: 'chorus-harm', at: 10.0, voice: 1, take: { ...sampleTake, body: { female: 0.1, child: 0.05 } } },
    // Second chorus reuses the same recording.id at a later timestamp
    { id: 'chorus-lead', at: 64.0, voice: 0, take: sampleTake },
    { id: 'chorus-harm', at: 64.0, voice: 1, take: { ...sampleTake, body: { female: 0.1, child: 0.05 } } },
  ],
}

describe('live choir performance (choir.js)', () => {
  it('plans distinct performances for different seeds and across repeated chorus occurrences', () => {
    const runA = planChoirPerformance(sampleSession, 'seed-alpha')
    const runB = planChoirPerformance(sampleSession, 'seed-beta')
    const runA2 = planChoirPerformance(sampleSession, 'seed-alpha')

    const c1Lead = takeOccurrenceKey(sampleSession.recordings[0]!)
    const c1Harm = takeOccurrenceKey(sampleSession.recordings[1]!)
    const c2Lead = takeOccurrenceKey(sampleSession.recordings[2]!)

    expect(runA.size).toBe(4)
    expect(runA.get(c1Lead)).toEqual(runA2.get(c1Lead))
    expect(runA.get(c1Lead)).not.toEqual(runB.get(c1Lead))
    // Chorus 1 and Chorus 2 of the same playthrough get fresh plans
    expect(runA.get(c1Lead)).not.toEqual(runA.get(c2Lead))
    // Simultaneous lead and harmony share phraseSeed for coordinated bends & melismas
    expect(runA.get(c1Lead)!.phraseSeed).toBe(runA.get(c1Harm)!.phraseSeed)
    // Empty map when live mode is disabled
    expect(planChoirPerformance(sampleSession, 'seed-alpha', { live: false }).size).toBe(0)
  })

  it('preserves physical body, total bar beats, and never introduces fry while varying performance traits', () => {
    const syls = sampleSyllables(6)
    const plansA = planChoirPerformance(sampleSession, 'play-1')
    const plansB = planChoirPerformance(sampleSession, 'play-2')
    const key = takeOccurrenceKey(sampleSession.recordings[0]!)

    const outA = performTake(sampleTake, plansA.get(key)!, syls)
    const outB = performTake(sampleTake, plansB.get(key)!, syls)

    const sumBeats = (notes: [number, number][]) => notes.reduce((s, [, b]) => s + b, 0)
    expect(sumBeats(outA.notes)).toBeCloseTo(sumBeats(sampleTake.notes as [number, number][]), 3)
    expect(sumBeats(outB.notes)).toBeCloseTo(sumBeats(sampleTake.notes as [number, number][]), 3)

    // Physical vocal-tract anatomy is untouched and fry is never added
    expect(outA.body).toEqual(sampleTake.body)
    expect(outB.body).toEqual(sampleTake.body)
    expect(outA.fry).toBeUndefined()

    // Two playthroughs produce distinct performance choices
    expect(outA.notes).not.toEqual(outB.notes)
    expect(outA.pressure).not.toBe(outB.pressure)

    // Matching syllable count to sounding notes after any melisma expansion
    const soundingA = outA.notes.filter(([m]: [number, number]) => m > 0).length
    expect(outA.syllables).toHaveLength(soundingA)
  })

  it('produces pitch bends and microtonal melismas across live takes', () => {
    const syls = sampleSyllables(6)
    let bendCount = 0
    let melismaCount = 0
    for (let i = 0; i < 20; i++) {
      const plans = planChoirPerformance(sampleSession, `sweep-${i}`)
      const key = takeOccurrenceKey(sampleSession.recordings[0]!)
      const performed = performTake(sampleTake, plans.get(key)!, syls)
      if (performed.syllables?.some((s: { pitch?: unknown[] }) => (s.pitch?.length ?? 0) > 0)) bendCount++
      if (performed.syllables?.some((s: { melisma?: boolean }) => s.melisma)) melismaCount++
      expect(performed.syllables).toHaveLength(performed.notes.filter(([m]: [number, number]) => m > 0).length)
    }
    expect(bendCount).toBeGreaterThan(5)
    expect(melismaCount).toBeGreaterThan(2)
  })

  it('conserves exact beat duration and reserves a coda/diphthong tail in expandMicrotonalMelisma', () => {
    const baseSyl = sampleSyllables(6)[5]!
    const expanded = expandMicrotonalMelisma(baseSyl, 2.0, 84, [
      [0, 59.65],
      [0.35, 59.82],
      [0.7, 59.95],
      [1, 59.55],
    ])
    expect(expanded.notes.length).toBeGreaterThanOrEqual(4)
    expect(expanded.syllables.length).toBe(expanded.notes.length)
    expect(expanded.syllables[0]!.melisma).toBeUndefined()
    expect(expanded.syllables.slice(1).every((s: { melisma?: boolean }) => s.melisma === true)).toBe(true)
    expect(expanded.syllables.at(-1)!.phraseEnd).toBe(true)
    const total = expanded.notes.reduce((sum: number, [, b]: [number, number]) => sum + b, 0)
    expect(total).toBeCloseTo(2.0, 3)
  })

  it('scales expressiveness by perspectives, mood, and Finnish/gentle character', () => {
    const glassy = songStyleOf({ mode: 'ionian', perspectives: [{ slug: 'humanness-glassy' }], mood: ['clear glass'], recordings: [] })
    const looseBlues = songStyleOf({ mode: 'dorian', perspectives: [{ slug: 'humanness-loose' }], mood: ['delta blues'], recordings: [] })
    const jouluFi = songStyleOf({
      mode: 'aeolian',
      perspectives: [],
      mood: ['lumihiutaleen kuiskaus', 'kynttilänvalo'],
      recordings: [{ take: { lang: 'fi' } }],
    })
    expect(glassy.intensity).toBeLessThan(jouluFi.intensity)
    expect(jouluFi.bluesiness).toBeLessThan(looseBlues.bluesiness)
    expect(looseBlues.intensity).toBeGreaterThan(1.2)
  })
})
