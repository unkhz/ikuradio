import { describe, expect, it } from 'bun:test'
import {
  expandMicrotonalMelisma,
  namedSingersFor,
  performTake,
  planChoirPerformance,
  reconcileSyllableMismatch,
  safeThroat,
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
  pressure: 7.6,
  tension: 0.5,
  breathiness: 0.15,
  brightness: 0.25,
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

  it('falls back to Prototype Alpha/Beta/Gamma on pre-roster Sessions without singer ids', () => {
    const plans = planChoirPerformance(sampleSession, 'proto-check')
    const leadPlan = plans.get(takeOccurrenceKey(sampleSession.recordings[0]!))!
    const harmPlan = plans.get(takeOccurrenceKey(sampleSession.recordings[1]!))!
    expect(leadPlan.singerId).toBe('proto-a')
    expect(leadPlan.singerName).toBe('Prototype Alpha')
    expect(harmPlan.singerId).toBe('proto-b')
    expect(harmPlan.singerName).toBe('Prototype Beta')
  })

  it('creates drastic, recognizable groove, overtone, and mannerism differences across contrasting singers', () => {
    const syls = sampleSyllables(6)
    const measureSinger = (singerId: string, body: 'female' | 'male' | 'child') => {
      const sess = {
        mode: 'dorian',
        mood: ['late evening'],
        tempo: 88,
        singers: [{ id: singerId, body }],
        perspectives: [],
        recordings: [{ id: 'line-1', at: 10.0, voice: 0, take: sampleTake }],
      }
      let timingSum = 0
      let brightSum = 0
      let epiSum = 0
      let bendSum = 0
      let melismaCount = 0
      const N = 24
      for (let i = 0; i < N; i++) {
        const plan = planChoirPerformance(sess, `cmp-${i}`).get(takeOccurrenceKey(sess.recordings[0]!))!
        const out = performTake(sampleTake, plan, syls)
        timingSum += plan.timingOffsetSec
        brightSum += out.brightness
        epiSum += out.epilarynx
        bendSum += (out.syllables ?? []).reduce((s: number, syl: { pitch?: unknown[] }) => s + (syl.pitch?.length ?? 0), 0)
        if ((out.syllables ?? []).some((syl: { melisma?: boolean }) => syl.melisma)) melismaCount++
      }
      return {
        avgTiming: timingSum / N,
        avgBright: brightSum / N,
        avgEpilarynx: epiSum / N,
        avgBends: bendSum / N,
        melismaCount,
      }
    }

    // Deep laid-back undertone delta blues vs. metronomic bright overtone classical vs. ahead-of-the-beat punk
    const bramwell = measureSinger('bramwell-07', 'male')
    const vespera = measureSinger('vespera-04', 'female')
    const kettler = measureSinger('kettler-04', 'male')

    // Groove / pocket: Kettler pushes ahead < Vespera near 0 < Bramwell laid back behind
    expect(kettler.avgTiming).toBeLessThan(vespera.avgTiming - 0.008)
    expect(bramwell.avgTiming).toBeGreaterThan(vespera.avgTiming + 0.015)

    // Overtone vs undertone color: Vespera is brighter with more singer's ring than dark Bramwell
    expect(vespera.avgBright).toBeGreaterThan(bramwell.avgBright + 0.06)
    expect(vespera.avgEpilarynx).toBeGreaterThan(bramwell.avgEpilarynx + 0.06)

    // Mannerisms: Bramwell uses far more pitch bends & melismas than pure choral Vespera
    expect(bramwell.avgBends).toBeGreaterThan(vespera.avgBends + 1.5)
    expect(bramwell.melismaCount).toBeGreaterThan(vespera.melismaCount)
  })

  it('follows a Gaussian bell curve of pitch ear (1 perfect, 8 ok, 1 bad ear per kind) and keeps typical singers cleanly in tune', () => {
    const main = namedSingersFor('main')
    for (const body of ['female', 'male', 'child'] as const) {
      const kind = main.filter((s: { body: string }) => s.body === body)
      expect(kind).toHaveLength(10)
      const perfect = kind.filter((s: { style: { pitchScatter: number } }) => s.style.pitchScatter <= 0.8)
      const middle = kind.filter((s: { style: { pitchScatter: number } }) => s.style.pitchScatter >= 1.2 && s.style.pitchScatter <= 3.0)
      const badEar = kind.filter((s: { style: { pitchScatter: number } }) => s.style.pitchScatter >= 4.0)
      expect(perfect).toHaveLength(1)
      expect(middle).toHaveLength(8)
      expect(badEar).toHaveLength(1)
    }
    expect(main.find((s: { id: string }) => s.id === 'bramwell-07')!.style.pitchScatter).toBeGreaterThanOrEqual(4.5)

    // Verify per-note sustained pitch center across 40 playthroughs
    const syls = sampleSyllables(6)
    const avgCentsErr = (singerId: string, body: 'female' | 'male' | 'child') => {
      const sess = {
        mode: 'ionian',
        mood: ['warm evening'],
        tempo: 84,
        singers: [{ id: singerId, body }],
        perspectives: [],
        recordings: [{ id: 'line-1', at: 10.0, voice: 0, take: sampleTake }],
      }
      let absSum = 0
      let signedSum = 0
      let count = 0
      for (let i = 0; i < 40; i++) {
        const plan = planChoirPerformance(sess, `tune-${i}`).get(takeOccurrenceKey(sess.recordings[0]!))!
        const out = performTake(sampleTake, plan, syls)
        // Measure non-melisma notes against their nominal integer MIDI pitch
        const sounding = out.notes.filter(([m]: [number, number]) => m > 0)
        for (let k = 0; k < sounding.length; k++) {
          const syl = out.syllables?.[k]
          const nextMel = out.syllables?.[k + 1]?.melisma
          if (syl?.melisma || nextMel) continue
          const m = sounding[k]![0]
          const err = (m - Math.round(m)) * 100
          absSum += Math.abs(err)
          signedSum += err
          count++
        }
      }
      return { meanAbs: absSum / count, meanSigned: signedSum / count }
    }

    const tink = avgCentsErr('tink-07', 'child')
    const aurelia = avgCentsErr('aurelia-12', 'female')
    const verbena = avgCentsErr('verbena-22', 'female')
    const bramwell = avgCentsErr('bramwell-07', 'male')

    // Rare near-perfect ear < typical bell-curve skilled singer < rare delta blues keeper
    expect(tink.meanAbs).toBeLessThan(1.0)
    expect(aurelia.meanAbs).toBeLessThan(2.5)
    expect(Math.abs(aurelia.meanSigned)).toBeLessThan(1.5)
    expect(verbena.meanAbs).toBeLessThan(3.0)
    expect(Math.abs(verbena.meanSigned)).toBeLessThan(2.0)
    expect(bramwell.meanAbs).toBeGreaterThan(verbena.meanAbs + 1.5)
    expect(bramwell.meanSigned).toBeLessThan(-2.5)
  })

  it('keeps fast rhythmic spoken-word (flow) takes crisp, bend-free, bar-locked, and zero-vibrato in live playback', () => {
    const flowTake = {
      bpm: 88,
      lyrics: 'Midnight signal cuts through wire.',
      delivery: 'flow',
      t0: 0.05,
      vibrato: 0,
      glide: 0.016,
      drift: 0.4,
      notes: [
        [0, 0.25],
        [49.8, 0.2],
        [49.1, 0.18],
        [48.5, 0.22],
        [47.9, 0.24],
        [0, 6.91],
      ],
    }
    const syls = sampleSyllables(4)
    const sess = {
      mode: 'aeolian',
      mood: ['swamp blues', 'dark'],
      tempo: 88,
      singers: [{ id: 'bramwell-07', body: 'male' }],
      perspectives: [],
      recordings: [{ id: 'flow-1', at: 12.0, voice: 0, take: flowTake }],
    }
    const plan = planChoirPerformance(sess, 'flow-live-1').get(takeOccurrenceKey(sess.recordings[0]!))!
    const performed = performTake(flowTake, plan, syls)

    expect(performed.vibrato).toBe(0)
    expect(performed.notes).toEqual(flowTake.notes)
    expect(performed.drift).toBe(0.4)
    expect(performed.glide).toBeLessThanOrEqual(0.024)
    expect((performed.syllables ?? []).some((s: { melisma?: boolean; pitch?: unknown[] }) => s.melisma || s.pitch?.length)).toBe(false)
  })

  it('performs intentional blue-note inflections via continuous slow microtonal melisma curves and lets blues singers use the same toolkit spontaneously', () => {
    const bluesTake = {
      ...sampleTake,
      notes: [
        [60, 1.0],
        [63, 0.75],
        [62, 0.75],
        [67, 1.5],
        [0, 1.0],
      ],
      inflections: ['scoop-3', 'cry-b5', null, 'fall-b7', null],
      bend: 0.9,
    }
    const syls = sampleSyllables(4)
    const sess = {
      mode: 'blues',
      mood: ['delta blues'],
      tempo: 80,
      singers: [{ id: 'vespera-04', body: 'female' }],
      perspectives: [],
      recordings: [{ id: 'blues-1', at: 4.0, voice: 0, take: bluesTake }],
    }
    const plan = planChoirPerformance(sess, 'blues-inflect-1').get(takeOccurrenceKey(sess.recordings[0]!))!
    const out = performTake(bluesTake, plan, syls)
    // Total duration stays strictly conserved
    const totalIn = bluesTake.notes.reduce((s, [, b]) => s + b, 0)
    const totalOut = out.notes.reduce((s, [, b]) => s + b, 0)
    expect(Math.abs(totalOut - totalIn)).toBeLessThan(0.02)

    // scoop-3 (note 0, 0.75s) expands into multi-knot continuous blue_bend knots (NOT a flat 40ms step glide)
    expect(out.notes.length).toBeGreaterThan(bluesTake.notes.length)
    expect(out.syllables?.[0]?.pitch).toBeUndefined()
    // Collect the first syllable's knot chain (before syllable 1's onset)
    const firstChain: number[] = [out.notes[0]![0]]
    for (let i = 1; i < out.syllables!.length && out.syllables![i]!.melisma; i++) {
      firstChain.push(out.notes[i]![0])
    }
    expect(firstChain.length).toBeGreaterThanOrEqual(3)
    // Starts near b3 (60) and bends smoothly upward toward neutral third (+35..+75c) without overshooting major 3rd (61)
    expect(firstChain[0]!).toBeLessThan(60.25)
    expect(Math.max(...firstChain)).toBeGreaterThan(60.25)
    expect(Math.max(...firstChain)).toBeLessThan(60.95)

    // Singer preference test: Bramwell-07 Rustline (delta blues crooner) uses blue_bend from the exact same toolkit
    // even when composition `bend = 0` and no `inflections` are present!
    const straightTake = {
      ...sampleTake,
      notes: [
        [52, 0.5],
        [55, 1.75],
        [0, 1.0],
      ],
    }
    const bramwellSess = {
      mode: 'aeolian',
      mood: ['midnight highway'],
      tempo: 78,
      singers: [{ id: 'bramwell-07', body: 'male' }],
      perspectives: [],
      recordings: [{ id: 'bram-1', at: 4.0, voice: 0, take: straightTake }],
    }
    let sawBramwellBend = false
    for (let s = 0; s < 12; s++) {
      const bPlan = planChoirPerformance(bramwellSess, `bram-seed-${s}`).get(takeOccurrenceKey(bramwellSess.recordings[0]!))!
      const bOut = performTake(straightTake, bPlan, sampleSyllables(2))
      if (bOut.notes.length > straightTake.notes.length) {
        const heldPitches = bOut.notes.filter(([m]) => m > 53.5).map(([m]) => m)
        if (heldPitches.length >= 3 && Math.max(...heldPitches) - Math.min(...heldPitches) > 0.25) {
          sawBramwellBend = true
          break
        }
      }
    }
    expect(sawBramwellBend).toBe(true)
  })

  it('keeps throat parameters inside Chimera-calibrated soft-knee safety bounds without flattening warm voices', () => {
    const warm = safeThroat({ pressure: 7.4, tension: 0.46, breathiness: 0.22, brightness: 0.2, epilarynx: 0.12, roughness: 0.02 })
    expect(warm).toEqual({ pressure: 7.4, tension: 0.46, breathiness: 0.22, brightness: 0.2, epilarynx: 0.12, roughness: 0.02 })

    const sharp = safeThroat({ pressure: 10.53, tension: 0.7, breathiness: 0.06, brightness: 0.79, epilarynx: 0.4, roughness: 0.15 })
    expect(sharp.pressure).toBeLessThanOrEqual(8.5)
    expect(sharp.tension).toBeLessThanOrEqual(0.56)
    expect(sharp.breathiness).toBeGreaterThanOrEqual(0.12)
    expect(sharp.brightness).toBeLessThanOrEqual(0.35)
    expect(sharp.epilarynx).toBeLessThanOrEqual(0.26)
    expect(sharp.roughness).toBeLessThanOrEqual(0.08)

    // Still preserves bright-vs-warm distinction
    expect(sharp.brightness).toBeGreaterThan(warm.brightness + 0.1)
    expect(sharp.epilarynx).toBeGreaterThan(warm.epilarynx + 0.08)
  })

  it('reconciles legacy archived syllable/note mismatches while conserving exact total beats', () => {
    const baseTake = {
      bpm: 84,
      lang: 'es',
      lyrics: 'Cruzan sombras',
      notes: [
        [60, 0.5],
        [62, 1.0],
        [64, 2.0],
        [0, 1.5],
      ],
    }
    // Exact match is a no-op
    const exact = reconcileSyllableMismatch(baseTake, sampleSyllables(3))
    expect(exact.take).toBe(baseTake)

    // More syllables than sounding notes (e.g., 5 vs 3): splits longest notes cleanly, preserving total beats
    const more = reconcileSyllableMismatch(baseTake, sampleSyllables(5))
    expect(more.take.notes.filter(([m]: [number, number]) => m > 0)).toHaveLength(5)
    expect(more.syllables).toHaveLength(5)
    const sumBeats = (ns: [number, number][]) => ns.reduce((a, [, b]) => a + b, 0)
    expect(sumBeats(more.take.notes)).toBeCloseTo(sumBeats(baseTake.notes as [number, number][]), 3)

    // Fewer syllables than sounding notes (e.g., 2 vs 3): inserts "~" melisma continuation on longest note
    const fewer = reconcileSyllableMismatch(baseTake, sampleSyllables(2))
    expect(fewer.take.notes.filter(([m]: [number, number]) => m > 0)).toHaveLength(3)
    expect(fewer.syllables).toHaveLength(3)
    expect(fewer.syllables.some((s: { text: string; melisma?: boolean }) => s.text === '~' && s.melisma)).toBe(true)
    expect(sumBeats(fewer.take.notes)).toBeCloseTo(sumBeats(baseTake.notes as [number, number][]), 3)
  })
})
