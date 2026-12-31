import { describe, expect, it } from 'bun:test'
import { chordBassMidi, chordUpperMidi } from './chromatic.js'
import { fitBars, type Syllables } from './fit.js'
import { changePoints, composeGuide, roaming, timedLine } from './guide.js'
import { chorusHook, verseWalk } from './hooks.js'
import {
  applyPatternPocket,
  choosePattern,
  defaultPatternWeights,
  modePatternWeights,
  patternChangePoints,
  patternIds,
  patternSpecs,
  patternWeightsFromRecords,
  readPatterns,
  slotBeatsForPace,
  type PatternId,
} from './patterns.js'
import { chooseMotif, defaultMotifWeights, motifIds, motifWeightsFromRecords, readMotifs } from './motifs.js'
import { modes, type ModeName } from './scale.js'
import { wrongness } from './wrongness.js'

const lineWords: Syllables[][] = [
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [1], comma: true }],
  [{ stresses: [1, 0] }, { stresses: [0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0, 0] }],
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0], comma: true }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [1] }],
  [{ stresses: [1] }, { stresses: [0] }, { stresses: [1, 0, 1] }, { stresses: [0] }, { stresses: [1, 0] }],
]

const phraseBeats = (p: { notes: readonly (readonly [number, number])[]; rest: number }) => p.notes.reduce((s, [, b]) => s + b, 0) + p.rest

function makeSection(phrases: readonly (typeof verseWalk)[number][]) {
  const syllables = []
  let at = 0
  for (const [i, phrase] of phrases.entries()) {
    const fitted = fitBars(phrase, lineWords[i % 4]!, 1) ?? phrase
    syllables.push(...timedLine(lineWords[i % 4]!, fitted.notes, at))
    at += phraseBeats(fitted)
  }
  return { syllables, beats: at }
}

const verse = makeSection(verseWalk)
const chorus = makeSection(chorusHook)

describe('bar-grid chordPace & patternChangePoints', () => {
  it('maps chordPace bands to clean bar-aligned slots and falls back to word stress above 0.85', () => {
    expect(slotBeatsForPace(0.05, { pattern: 'drone', beats: 32 })).toBe(16)
    expect(slotBeatsForPace(0.10, { pattern: 'shuttle', beats: 32 })).toBe(16)
    expect(slotBeatsForPace(0.18, { pattern: 'blues-12', beats: 48 })).toBe(8)
    expect(slotBeatsForPace(0.35, { pattern: 'shuttle', beats: 32 })).toBe(8)
    expect(slotBeatsForPace(0.50, { pattern: 'pop-4', beats: 32 })).toBe(4)
    expect(slotBeatsForPace(0.75, { pattern: 'jazz', beats: 32 })).toBe(2)
    expect(slotBeatsForPace(0.90, { pattern: 'free', beats: 32 })).toBeUndefined()

    // Exact 1-bar slots over a 32-beat (8-bar) section
    expect(patternChangePoints({ syllables: verse.syllables, beats: 32, bpm: 84, pattern: 'pop-4', chordPace: 0.5 })).toEqual([
      0, 4, 8, 12, 16, 20, 24, 28,
    ])
    // Exact 2-bar slots over a 32-beat section
    expect(patternChangePoints({ syllables: verse.syllables, beats: 32, bpm: 84, pattern: 'shuttle', chordPace: 0.35 })).toEqual([
      0, 8, 16, 24,
    ])
    // Exact 12 1-bar slots over a 48-beat (12-bar) blues section
    expect(patternChangePoints({ syllables: [], beats: 48, bpm: 78, pattern: 'blues-12', chordPace: 0.5 })).toEqual([
      0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44,
    ])
    // Word-stress legacy delegation when pattern='free' and chordPace >= 0.85
    const legacy = changePoints(verse.syllables, verse.beats, 84)
    expect(patternChangePoints({ syllables: verse.syllables, beats: verse.beats, bpm: 84, pattern: 'free', chordPace: 0.95 })).toEqual(legacy)
  })
})

describe('cyclic chord patterns & independent departure/voicing', () => {
  it('produces a pure 3-chord I7-IV7-V7 12-bar blues at departure = 0, voicing = 0.45', () => {
    const guide = composeGuide({
      syllables: [],
      beats: 48,
      bpm: 78,
      mode: modes.blues,
      ending: 'full',
      random: wrongness('blues-12-pure'),
      progression: {
        ...roaming,
        pattern: 'blues-12',
        chordPace: 0.5,
        departure: 0,
        voicing: 0.45,
        grounding: 0.9,
      },
    })
    expect(guide.chords.length).toBe(12)
    expect(guide.chords.map((c) => c.semitone)).toEqual([0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 0])
    for (const c of guide.chords) {
      expect(c.beats).toBe(4)
      expect(c.quality).toBe('major')
      expect(c.extension).toBe('7')
    }
  })

  it('produces bare I-V triads for children’s major-pentatonic shuttle at departure = 0, voicing = 0', () => {
    const guide = composeGuide({
      syllables: [],
      beats: 32,
      bpm: 104,
      mode: modes['major-pentatonic'],
      ending: 'full',
      random: wrongness('shuttle-childrens'),
      progression: {
        ...roaming,
        pattern: 'shuttle',
        chordPace: 0.35,
        departure: 0,
        voicing: 0,
        grounding: 0.95,
      },
    })
    expect(guide.chords.length).toBe(4)
    expect(guide.chords.map((c) => c.semitone)).toEqual([0, 7, 0, 0])
    for (const c of guide.chords) {
      expect(c.quality).toBe('major')
      expect(c.extension).toBeUndefined()
    }
  })

  it('adapts shuttle automatically to Dorian (i - IV) and Phrygian-dominant (I - bII)', () => {
    const dorian = composeGuide({
      syllables: [],
      beats: 32,
      bpm: 88,
      mode: modes.dorian,
      ending: 'half',
      random: wrongness('shuttle-dorian'),
      progression: { ...roaming, pattern: 'shuttle', chordPace: 0.35, departure: 0, voicing: 0 },
    })
    expect(dorian.chords.map((c) => [c.semitone, c.quality])).toEqual([
      [0, 'minor'],
      [5, 'major'],
      [0, 'minor'],
      [5, 'major'],
    ])

    const hijaz = composeGuide({
      syllables: [],
      beats: 32,
      bpm: 82,
      mode: modes['phrygian-dominant'],
      ending: 'half',
      random: wrongness('shuttle-hijaz'),
      progression: { ...roaming, pattern: 'shuttle', chordPace: 0.35, departure: 0, voicing: 0 },
    })
    expect(hijaz.chords.map((c) => [c.semitone, c.quality])).toEqual([
      [0, 'major'],
      [1, 'major'],
      [0, 'major'],
      [1, 'major'],
    ])
  })

  it('keeps drone static on tonic in main sections and breathes gently on bridges/pre-choruses', () => {
    const main = composeGuide({
      syllables: [],
      beats: 32,
      bpm: 76,
      mode: modes.dorian,
      ending: 'half',
      random: wrongness('drone-main'),
      progression: { ...roaming, pattern: 'drone', chordPace: 0.25, departure: 0, voicing: 0 },
    })
    expect(main.chords.every((c) => c.semitone === 0)).toBe(true)

    const bridge = composeGuide({
      syllables: [],
      beats: 16,
      bpm: 76,
      mode: modes.dorian,
      ending: 'half',
      role: 'pre-chorus',
      random: wrongness('drone-pre'),
      progression: { ...roaming, pattern: 'drone', chordPace: 0.5, departure: 0, voicing: 0 },
    })
    expect(bridge.chords.some((c) => c.semitone !== 0)).toBe(true)
    expect(bridge.chords.at(-1)!.semitone).toBe(7)
  })

  it('gives bridges/pre-choruses an idiomatic lift inside the same Song world', () => {
    const bluesBridge = composeGuide({
      syllables: [],
      beats: 32,
      bpm: 78,
      mode: modes.blues,
      ending: 'half',
      role: 'bridge',
      random: wrongness('blues-bridge'),
      progression: { ...roaming, pattern: 'blues-12', chordPace: 0.5, departure: 0, voicing: 0.45 },
    })
    // Blues bridge opens on IV7 and ends poised on V7
    expect(bluesBridge.chords[0]!.semitone).toBe(5)
    expect(bluesBridge.chords.at(-1)!.semitone).toBe(7)
  })

  it('breaks the cycle cleanly as departure rises and adds jazz 7ths/9ths as voicing rises', () => {
    let quickFours = 0
    let tritoneSubs = 0
    let ninths = 0
    for (let i = 0; i < 40; i++) {
      const blues = composeGuide({
        syllables: [],
        beats: 48,
        bpm: 84,
        mode: modes.blues,
        ending: 'full',
        random: wrongness(`dep-blues:${i}`),
        progression: { ...roaming, pattern: 'blues-12', chordPace: 0.5, departure: 0.9, voicing: 0.9 },
      })
      if (blues.chords[1]!.semitone === 5) quickFours++
      if (blues.chords.some((c) => c.extension === '9' || c.extension === 'min9' || c.extension === 'maj9')) ninths++

      const jazz = composeGuide({
        syllables: [],
        beats: 32,
        bpm: 108,
        mode: modes.melodic,
        ending: 'full',
        random: wrongness(`dep-jazz:${i}`),
        progression: { ...roaming, pattern: 'jazz', chordPace: 0.75, departure: 0.9, voicing: 0.9 },
      })
      if (jazz.chords.at(-2)!.semitone === 1) tritoneSubs++
    }
    expect(quickFours).toBeGreaterThan(10)
    expect(tritoneSubs).toBeGreaterThan(5)
    expect(ninths).toBeGreaterThan(10)
  })

  it('composes valid two-voice guides for every pattern across representative modes', () => {
    const testModes: ModeName[] = ['ionian', 'aeolian', 'dorian', 'blues', 'major-pentatonic', 'phrygian-dominant', 'melodic', 'whole-tone']
    for (const pattern of patternIds as readonly PatternId[]) {
      for (const m of testModes) {
        const mode = modes[m]
        const guide = composeGuide({
          ...chorus,
          bpm: 88,
          mode,
          ending: 'full',
          random: wrongness(`matrix:${pattern}:${m}`),
          progression: { ...roaming, pattern },
        })
        expect(guide.chords.length).toBeGreaterThanOrEqual(1)
        const totalBeats = guide.chords.reduce((s, c) => s + c.beats, 0)
        expect(totalBeats).toBeCloseTo(chorus.beats, 4)
        for (const c of guide.chords) {
          expect(chordUpperMidi(c, mode, 57)).toBeGreaterThan(chordBassMidi(c, mode, 57))
        }
      }
    }
  })

  it('keeps legacy composeGuide calls bit-for-bit identical when new fields are omitted', () => {
    const a = composeGuide({
      ...verse,
      bpm: 76,
      mode: modes.aeolian,
      ending: 'half',
      random: wrongness('legacy-compat'),
    })
    const b = composeGuide({
      ...verse,
      bpm: 76,
      mode: modes.aeolian,
      ending: 'half',
      random: wrongness('legacy-compat'),
      progression: roaming,
    })
    expect(a).toEqual(b)
    expect(a.chords.every((c) => c.semitone === undefined)).toBe(true)
  })

  it('reads all Pattern and Motif arkku records with valid weights and prose', () => {
    const patterns = readPatterns()
    expect(patterns.map((p) => p.slug)).toEqual([...patternIds].sort())
    for (const p of patterns) {
      expect(p.state).toBe('active')
      expect(p.weight).toBeGreaterThan(0)
      expect(p.weight).toBeLessThanOrEqual(10)
      expect(p.title.length).toBeGreaterThan(2)
      expect(p.text.length).toBeGreaterThan(20)
    }
    expect(patternWeightsFromRecords()).toEqual(defaultPatternWeights)

    const motifs = readMotifs()
    expect(motifs.map((m) => m.slug)).toEqual([...motifIds].sort())
    for (const m of motifs) {
      expect(m.state).toBe('active')
      expect(m.weight).toBeGreaterThan(0)
      expect(m.weight).toBeLessThanOrEqual(10)
      expect(m.title.length).toBeGreaterThan(2)
      expect(m.text.length).toBeGreaterThan(20)
    }
    expect(motifWeightsFromRecords()).toEqual(defaultMotifWeights)
  })

  it('deterministically chooses weighted Song-level patterns & motifs with mode/pattern affinity', () => {
    expect(choosePattern(4775, { mode: 'blues' })).toBe(choosePattern('4775', { mode: 'blues' }))
    expect(chooseMotif(4775, { pattern: 'blues-12' })).toBe(chooseMotif('4775', { pattern: 'blues-12' }))

    const counts: Record<string, number> = {}
    for (let song = 1; song <= 1000; song++) {
      const p = choosePattern(song)
      counts[p] = (counts[p] ?? 0) + 1
    }
    expect(counts.free).toBeGreaterThan(240)
    expect(counts['pop-4']).toBeGreaterThan(80)
    expect(counts.folk).toBeGreaterThan(55)
    expect(counts.shuttle).toBeGreaterThan(55)
    expect(counts.andalusian).toBeGreaterThan(55)
    expect(counts.ostinato).toBeGreaterThan(55)
    expect(counts.canon).toBeGreaterThan(30)
    expect(counts.drone).toBeGreaterThan(30)

    // Mode-aware weights avoid incompatible diatonic patterns on symmetric / Eastern modes
    const wt = modePatternWeights('whole-tone')
    expect(wt['pop-4']).toBe(0)
    expect(wt['blues-12']).toBe(0)
    expect(wt.andalusian).toBe(0)
    expect(wt.canon).toBe(0)
    expect(wt.drone).toBeGreaterThan(defaultPatternWeights.drone)
    expect(wt.ostinato).toBeGreaterThan(defaultPatternWeights.ostinato)
    const bluesW = modePatternWeights('blues')
    expect(bluesW['blues-12']).toBeGreaterThan(defaultPatternWeights['blues-12'] * 2)
    const phrygW = modePatternWeights('phrygian')
    expect(phrygW.andalusian).toBeGreaterThan(defaultPatternWeights.andalusian * 2)

    // Andalusian, canon, and ostinato generate their iconic root progressions cleanly
    const andalusian = patternSpecs({
      pattern: 'andalusian',
      count: 4,
      ending: 'half',
      mode: modes.aeolian,
      random: wrongness('pat-andalusian'),
    })
    expect(andalusian.map((s) => s.semitone)).toEqual([0, 10, 8, 7])
    const canon = patternSpecs({
      pattern: 'canon',
      count: 8,
      ending: 'half',
      mode: modes.ionian,
      random: wrongness('pat-canon'),
    })
    expect(canon.map((s) => s.semitone)).toEqual([0, 7, 9, 4, 5, 0, 5, 7])
    const ostinato = patternSpecs({
      pattern: 'ostinato',
      count: 4,
      ending: 'full',
      mode: modes.dorian,
      random: wrongness('pat-ostinato'),
    })
    expect(ostinato[0]!.semitone).toBe(0)
    expect(ostinato[2]!.semitone).toBe(0)
    expect(ostinato[3]!.semitone).toBe(0)

    // Pattern pocket keeps chordPace on the bar grid rather than 0.95 word-stress
    const pocketed = applyPatternPocket({ ...roaming, chordPace: 0.95, departure: 0.5, grounding: 0.2 }, 'pop-4')
    expect(pocketed.pattern).toBe('pop-4')
    expect(pocketed.chordPace).toBeLessThanOrEqual(0.62)
    expect(pocketed.grounding).toBeGreaterThanOrEqual(0.75)

    // Motifs balance free (~33%) and repeating hooks (~67%), with AAB affinity on blues patterns
    const motifCounts: Record<string, number> = {}
    const bluesMotifCounts: Record<string, number> = {}
    for (let song = 1; song <= 1000; song++) {
      const m = chooseMotif(song)
      motifCounts[m] = (motifCounts[m] ?? 0) + 1
      const bm = chooseMotif(song, { pattern: 'blues-12' })
      bluesMotifCounts[bm] = (bluesMotifCounts[bm] ?? 0) + 1
    }
    expect(motifCounts.free).toBeGreaterThan(280)
    expect(motifCounts.abab).toBeGreaterThan(95)
    expect(motifCounts.aab).toBeGreaterThan(65)
    expect(motifCounts.abac).toBeGreaterThan(65)
    expect(motifCounts['call-response']).toBeGreaterThan(65)
    expect(motifCounts.staircase).toBeGreaterThan(40)
    expect(bluesMotifCounts.aab!).toBeGreaterThan(motifCounts.aab! * 1.4)
  })
})
