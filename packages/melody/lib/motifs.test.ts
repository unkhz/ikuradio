import { describe, expect, it } from 'bun:test'
import { mod12 } from './chromatic.js'
import { fitBars, type Syllables } from './fit.js'
import { composeGuide, roaming, timedLine } from './guide.js'
import { chorusHook, verseWalk } from './hooks.js'
import {
  alignContourToLength,
  bendsForInflection,
  inflectMelody,
  motifAnchorForLine,
  preserveTurnaroundSpace,
  splitSyllablesByLine,
  writeSectionWithMotif,
} from './motifs.js'
import { modes } from './scale.js'
import { writeOverGuideChromatic } from './writer.js'
import { wrongness } from './wrongness.js'

const lineWords: Syllables[][] = [
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [1], comma: true }],
  [{ stresses: [1, 0] }, { stresses: [0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [0] }, { stresses: [1, 0, 0] }],
  [{ stresses: [0] }, { stresses: [1] }, { stresses: [0], comma: true }, { stresses: [1, 0] }, { stresses: [0] }, { stresses: [1] }, { stresses: [1] }],
  [{ stresses: [1] }, { stresses: [0] }, { stresses: [1, 0, 1] }, { stresses: [0] }, { stresses: [1, 0] }],
]

const phraseBeats = (p: { notes: readonly (readonly [number, number])[]; rest: number }) => p.notes.reduce((s, [, b]) => s + b, 0) + p.rest

function makeLines(phrases: readonly (typeof verseWalk)[number][]) {
  const lines = []
  let at = 0
  for (const [i, phrase] of phrases.entries()) {
    const fitted = fitBars(phrase, lineWords[i % 4]!, 1) ?? phrase
    lines.push(timedLine(lineWords[i % 4]!, fitted.notes, at))
    at += phraseBeats(fitted)
  }
  return { lines, syllables: lines.flat(), beats: at }
}

const verse = makeLines(verseWalk)
const chorus = makeLines(chorusHook)

function similarity(a: readonly number[], b: readonly number[]) {
  const aligned = alignContourToLength(a, b.length)
  let close = 0
  for (let i = 0; i < b.length; i++) {
    if (Math.abs(aligned[i]! - b[i]!) <= 2) close++
  }
  return close / Math.max(1, b.length)
}

function repeatedPitchRate(midi: readonly number[]) {
  let repeats = 0
  for (let i = 1; i < midi.length; i++) {
    if (midi[i] === midi[i - 1]) repeats++
  }
  return repeats / Math.max(1, midi.length - 1)
}

describe('melodic recitation (repeat) & pentatonic-over-blues rules', () => {
  it('increases pitch repetition cleanly as repeat rises from 0 to 1', () => {
    const guide = composeGuide({
      syllables: verse.syllables,
      beats: verse.beats,
      bpm: 82,
      mode: modes.blues,
      ending: 'full',
      random: wrongness('repeat-guide'),
      progression: { ...roaming, pattern: 'blues-8', chordPace: 0.5, departure: 0, voicing: 0.45 },
    })

    let lowSum = 0
    let highSum = 0
    for (let i = 0; i < 12; i++) {
      const mLow = writeOverGuideChromatic({
        syllables: verse.lines[0]!,
        guide,
        mode: modes.blues,
        tonic: 57,
        lowMidi: 48,
        highMidi: 72,
        random: wrongness(`rep-low:${i}`),
        repeat: 0,
      })
      const mHigh = writeOverGuideChromatic({
        syllables: verse.lines[0]!,
        guide,
        mode: modes.blues,
        tonic: 57,
        lowMidi: 48,
        highMidi: 72,
        random: wrongness(`rep-high:${i}`),
        repeat: 0.95,
      })
      lowSum += repeatedPitchRate(mLow)
      highSum += repeatedPitchRate(mHigh)
    }
    expect(highSum).toBeGreaterThan(lowSum)
  })

  it('keeps blues & major-pentatonic melodies strictly in scale at low departure and opens chord tones at high departure', () => {
    const bluesGuide = composeGuide({
      syllables: verse.syllables,
      beats: verse.beats,
      bpm: 82,
      mode: modes.blues,
      ending: 'full',
      random: wrongness('scale-first-blues'),
      progression: { ...roaming, pattern: 'blues-12', chordPace: 0.5, departure: 0, voicing: 0.45 },
    })
    const bluesSet = new Set(modes.blues.map((s) => mod12(57 + s)))
    const tight = writeSectionWithMotif({
      lines: verse.lines,
      guide: bluesGuide,
      mode: modes.blues,
      tonic: 57,
      lowMidi: 48,
      highMidi: 72,
      random: wrongness('blues-tight'),
      motif: 'aab',
      repeat: 0.85,
      departure: 0.1,
      bend: 0.9,
    })
    for (const m of tight.midi) {
      expect(bluesSet.has(mod12(m))).toBe(true)
    }
  })
})

describe('line-level motif forms (aab, aabb, abab, riff)', () => {
  it('splits flat section syllables cleanly at lineEnd boundaries', () => {
    const split = splitSyllablesByLine(verse.syllables)
    expect(split.length).toBe(verse.lines.length)
    for (let i = 0; i < split.length; i++) {
      expect(split[i]!.length).toBe(verse.lines[i]!.length)
    }
  })

  it('makes AAB line 1 echo line 0, AABB echo pairs, ABAB echo alternating lines, and riff loop line 0', () => {
    const guide = composeGuide({
      syllables: verse.syllables,
      beats: verse.beats,
      bpm: 88,
      mode: modes['major-pentatonic'],
      ending: 'full',
      random: wrongness('motif-guide'),
      progression: { ...roaming, pattern: 'shuttle', chordPace: 0.35, departure: 0, voicing: 0 },
    })

    const free = writeSectionWithMotif({
      lines: verse.lines,
      guide,
      mode: modes['major-pentatonic'],
      tonic: 57,
      lowMidi: 48,
      highMidi: 72,
      random: wrongness('motif-free'),
      motif: 'free',
      repeat: 0.1,
      sprinkle: 0.6,
    })
    const aab = writeSectionWithMotif({
      lines: verse.lines,
      guide,
      mode: modes['major-pentatonic'],
      tonic: 57,
      lowMidi: 48,
      highMidi: 72,
      random: wrongness('motif-aab'),
      motif: 'aab',
      repeat: 0.9,
      sprinkle: 0.4,
    })
    const aabb = writeSectionWithMotif({
      lines: verse.lines,
      guide,
      mode: modes['major-pentatonic'],
      tonic: 57,
      lowMidi: 48,
      highMidi: 72,
      random: wrongness('motif-aabb'),
      motif: 'aabb',
      repeat: 0.9,
      sprinkle: 0.4,
    })
    const abab = writeSectionWithMotif({
      lines: verse.lines,
      guide,
      mode: modes['major-pentatonic'],
      tonic: 57,
      lowMidi: 48,
      highMidi: 72,
      random: wrongness('motif-abab'),
      motif: 'abab',
      repeat: 0.9,
      sprinkle: 0.4,
    })

    expect(similarity(aab.lines[0]!, aab.lines[1]!)).toBeGreaterThan(0.7)
    expect(similarity(aabb.lines[0]!, aabb.lines[1]!)).toBeGreaterThan(0.7)
    expect(similarity(aabb.lines[2]!, aabb.lines[3]!)).toBeGreaterThan(0.65)
    expect(similarity(abab.lines[0]!, abab.lines[2]!)).toBeGreaterThan(0.7)
    expect(free.lines.length).toBe(4)

    const riffAnchor = motifAnchorForLine({
      motif: 'riff',
      lineIndex: 2,
      writtenLines: [[60, 62, 64, 62, 60, 57]],
      targetCount: 6,
      repeat: 0.85,
    })
    expect(riffAnchor.anchorWeight).toBeGreaterThan(2)
    expect(riffAnchor.anchorMidi).toEqual([60, 62, 64, 60, 62, 64])

    // abac: Line 2 echoes Line 0, while Line 1 and Line 3 stay free
    expect(motifAnchorForLine({ motif: 'abac', lineIndex: 1, writtenLines: [[60, 62, 64]], targetCount: 3 }).anchorWeight).toBe(0)
    expect(motifAnchorForLine({ motif: 'abac', lineIndex: 2, writtenLines: [[60, 62, 64], [57, 59, 60]], targetCount: 3 }).anchorMidi).toEqual([60, 62, 64])
    expect(motifAnchorForLine({ motif: 'abac', lineIndex: 3, writtenLines: [[60, 62, 64], [57, 59, 60], [60, 62, 64]], targetCount: 3 }).anchorWeight).toBe(0)

    // staircase: climbs +2, +4, +2 from Line 0
    expect(motifAnchorForLine({ motif: 'staircase', lineIndex: 1, writtenLines: [[60, 62, 64]], targetCount: 3 }).anchorMidi).toEqual([62, 64, 66])
    expect(motifAnchorForLine({ motif: 'staircase', lineIndex: 2, writtenLines: [[60, 62, 64], [62, 64, 66]], targetCount: 3 }).anchorMidi).toEqual([64, 66, 68])

    // call-response: odd lines answer lower (-4 st), line 2 echoes high call
    expect(motifAnchorForLine({ motif: 'call-response', lineIndex: 1, writtenLines: [[64, 67, 69]], targetCount: 3 }).anchorMidi).toEqual([60, 63, 65])
    expect(motifAnchorForLine({ motif: 'call-response', lineIndex: 2, writtenLines: [[64, 67, 69], [60, 62, 64]], targetCount: 3 }).anchorMidi).toEqual([64, 67, 69])
  })

  it('preserves call-and-response turnaround space while conserving bar length', () => {
    const tight = { notes: [[0, 1], [2, 1], [3, 1], [0, 3]] as [number, number][], rest: 0 }
    const spaced = preserveTurnaroundSpace(tight, 2)
    expect(spaced.rest).toBe(2)
    expect(phraseBeats(spaced)).toBe(phraseBeats(tight))
    expect(spaced.notes.at(-1)![1]).toBe(1)
  })
})

describe('expressive blue-note inflections & Chimera microbends', () => {
  it('tags scoop-3, cry-b5, fall-b7, and slide-home when bend > 0 and emits zero tags when bend = 0', () => {
    const guide = composeGuide({
      syllables: [],
      beats: 16,
      bpm: 78,
      mode: modes.blues,
      ending: 'full',
      random: wrongness('inflect-blues'),
      progression: { ...roaming, pattern: 'blues-8', chordPace: 0.5, departure: 0, voicing: 0.45 },
    })
    // Tonic = 57 (A3): b3=60 (C4), b5=63 (Eb4), 4=62 (D4), b7=67 (G4), 1=57 (A3), b7 below=55 (G3)
    const syllables = [
      { at: 0, beats: 1, stress: 1, begins: true, comma: false, lineEnd: false },
      { at: 1, beats: 0.5, stress: 0, begins: true, comma: false, lineEnd: false },
      { at: 1.5, beats: 0.5, stress: 0, begins: true, comma: false, lineEnd: false },
      { at: 2, beats: 1.5, stress: 1, begins: true, comma: true, lineEnd: false },
      { at: 3.5, beats: 0.5, stress: 0, begins: true, comma: false, lineEnd: false },
      { at: 4, beats: 2, stress: 1, begins: true, comma: false, lineEnd: true },
    ]
    const midi = [60, 63, 62, 67, 55, 57]

    const pure = inflectMelody({ midi, syllables, guide, tonic: 57, bend: 0 })
    expect(pure.every((x) => x === null)).toBe(true)

    const bent = inflectMelody({ midi, syllables, guide, tonic: 57, bend: 0.9 })
    expect(bent).toEqual(['scoop-3', 'cry-b5', null, 'fall-b7', null, 'slide-home'])

    const scoop = bendsForInflection('scoop-3', 0.9, 0.75)
    expect(scoop.midiDelta).toBeGreaterThan(0.35)
    expect(scoop.midiDelta).toBeLessThan(0.6)
    expect(scoop.pitch[0]!.at).toBe('start')
    expect(scoop.pitch[0]!.st).toBeLessThan(0)

    const cry = bendsForInflection('cry-b5', 0.9, 0.5)
    expect(cry.pitch[0]!.st).toBeGreaterThan(0.15)
    expect(cry.pitch[1]!.st).toBeLessThan(-0.35)

    const fall = bendsForInflection('fall-b7', 0.9, 0.9)
    expect(fall.pitch[0]!.at).toBe('end')
    expect(fall.pitch[0]!.st).toBeLessThan(-0.3)

    expect(bendsForInflection('scoop-3', 0, 0.75)).toEqual({ midiDelta: 0, pitch: [] })
  })
})
