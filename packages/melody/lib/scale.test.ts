import { describe, expect, it } from 'bun:test'
import { parameterizeBridge } from './bridge.js'
import { chordBassMidi, chordUpperMidi, inTurnsPitches, isChromaticGuide, mod12 } from './chromatic.js'
import { fitBars, type Syllables } from './fit.js'
import { chordsHeard, composeGuide, timedLine } from './guide.js'
import { harmonizeChoir, traditional } from './harmony.js'
import { chorusHook, verseWalk } from './hooks.js'
import {
  degreeToMidi,
  harmonyModeOf,
  isSevenNoteMode,
  modeHomeQuality,
  modes,
  scaleFamilies,
  scaleOf,
  scales,
  type ModeName,
} from './scale.js'
import { writeOverGuideChromatic } from './writer.js'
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
const allModes = Object.keys(scales) as ModeName[]

describe('scales & 19-mode registry', () => {
  it('registers all 19 modes across 5 families with sorted unique pitch classes starting at 0', () => {
    expect(allModes.length).toBe(19)
    const familyModes = scaleFamilies.flatMap((f) => f.modes)
    expect(new Set(familyModes).size).toBe(19)
    expect([...familyModes].sort()).toEqual([...allModes].sort())

    for (const name of allModes) {
      const def = scales[name]
      expect(modes[name]).toBe(def.pitches)
      expect(def.pitches[0]).toBe(0)
      expect(def.harmonyParent.length).toBe(7)
      expect(def.harmonyParent[0]).toBe(0)
      for (let i = 1; i < def.pitches.length; i++) {
        expect(def.pitches[i]!).toBeGreaterThan(def.pitches[i - 1]!)
        expect(def.pitches[i]!).toBeLessThan(12)
      }
      expect(scaleOf(name)).toBe(def)
      expect(scaleOf(def.pitches)).toBe(def)
      expect(scaleOf([...def.pitches])).toBe(def)
      expect(harmonyModeOf(name)).toBe(def.harmonyParent)
      expect(harmonyModeOf(def.pitches).length).toBe(7)
      expect(isSevenNoteMode(def.pitches)).toBe(def.pitches.length === 7)
    }
  })

  it('computes degreeToMidi across 5-, 6-, 7-, 8-, and 12-note modes cleanly', () => {
    expect(degreeToMidi(0, { tonic: 57, mode: modes['major-pentatonic'] })).toBe(57)
    expect(degreeToMidi(5, { tonic: 57, mode: modes['major-pentatonic'] })).toBe(69)
    expect(degreeToMidi(-1, { tonic: 57, mode: modes['major-pentatonic'] })).toBe(54)

    expect(degreeToMidi(6, { tonic: 57, mode: modes.blues })).toBe(69)
    expect(degreeToMidi(3, { tonic: 57, mode: modes.blues })).toBe(63) // b5

    expect(degreeToMidi(6, { tonic: 57, mode: modes['whole-tone'] })).toBe(69)
    expect(degreeToMidi(8, { tonic: 57, mode: modes.octatonic })).toBe(69)
    expect(degreeToMidi(12, { tonic: 57, mode: modes.chromatic })).toBe(69)
  })

  it('reports accurate home qualities including minor-pentatonic, blues, and whole-tone', () => {
    expect(modeHomeQuality('ionian')).toBe('major')
    expect(modeHomeQuality('aeolian')).toBe('minor')
    expect(modeHomeQuality('minor-pentatonic')).toBe('minor')
    expect(modeHomeQuality(modes['minor-pentatonic'])).toBe('minor')
    expect(modeHomeQuality('major-pentatonic')).toBe('major')
    expect(modeHomeQuality('blues')).toBe('dominant')
    expect(modeHomeQuality('lydian-dominant')).toBe('dominant')
    expect(modeHomeQuality('whole-tone')).toBe('augmented')
    expect(modeHomeQuality('phrygian-dominant')).toBe('major')
  })

  it('composes valid guides, melodies, choirs, and bridges for every single mode', () => {
    for (const name of allModes) {
      const mode = modes[name]
      const guide = composeGuide({
        ...chorus,
        bpm: 84,
        mode,
        ending: 'full',
        random: wrongness(`scale-test:guide:${name}`),
      })
      expect(guide.chords.length).toBeGreaterThanOrEqual(2)
      if (!isSevenNoteMode(mode)) {
        expect(isChromaticGuide(guide)).toBe(true)
      }
      for (const chord of guide.chords) {
        const bass = chordBassMidi(chord, mode, 57)
        const upper = chordUpperMidi(chord, mode, 57)
        expect(Number.isFinite(bass)).toBe(true)
        expect(Number.isFinite(upper)).toBe(true)
        expect(upper).toBeGreaterThan(bass)
      }

      const turns = inTurnsPitches(guide, { tonic: 57, mode }, 84)
      expect(turns.lower.length).toBeGreaterThan(0)
      expect(turns.upper.length).toBeGreaterThan(0)

      const midi = writeOverGuideChromatic({
        syllables: chorus.syllables,
        guide,
        mode,
        tonic: 57,
        lowMidi: 48,
        highMidi: 72,
        random: wrongness(`scale-test:melody:${name}`),
        closes: true,
      })
      expect(midi.length).toBe(chorus.syllables.length)
      for (const m of midi) {
        expect(m).toBeGreaterThanOrEqual(48)
        expect(m).toBeLessThanOrEqual(72)
      }

      const leadScore = {
        bpm: 84,
        lyrics: 'test',
        notes: midi.map((m, i): [number, number] => [m, chorus.syllables[i]!.beats]),
      }
      const chords = chordsHeard(guide, mode, { offset: 0, bpm: 84, lineBpm: 84 })
      const choir = harmonizeChoir({
        lead: leadScore,
        leadKey: { tonic: 57, mode },
        frame: { tonic: 57, mode },
        keyOf: (body) => ({ tonic: body === 'male' ? 45 : 57, mode }),
        voices: [
          { body: 'female', harmony: -2 },
          { body: 'male', harmony: -4 },
        ],
        harmony: traditional,
        chords,
        random: wrongness(`scale-test:choir:${name}`),
      })
      expect(choir.length).toBe(2)
      for (const voice of choir) {
        expect(voice.notes.length).toBe(leadScore.notes.length)
        for (const [m] of voice.notes) {
          expect(Number.isFinite(m)).toBe(true)
        }
      }

      const bridge = parameterizeBridge({
        baseNotes: [
          [degreeToMidi(0, { tonic: 57, mode }), 4],
          [degreeToMidi(2, { tonic: 57, mode }), 4],
          [degreeToMidi(1, { tonic: 57, mode }), 4],
          [degreeToMidi(0, { tonic: 57, mode }), 4],
        ],
        bpm: 84,
        mode,
        tonic: 57,
        lowMidi: 48,
        highMidi: 72,
        random: wrongness(`scale-test:bridge:${name}`),
      })
      expect(bridge.notes.length).toBeGreaterThan(0)
    }
  })

  it('keeps pentatonic and hexatonic vocal melodies strictly inside their true pitch classes (when blue = 0)', () => {
    const strictModes: ModeName[] = ['major-pentatonic', 'minor-pentatonic', 'hirajoshi', 'blues', 'major-blues', 'whole-tone']
    for (const name of strictModes) {
      const mode = modes[name]
      const allowed = new Set(mode.map((s) => mod12(57 + s)))
      const guide = composeGuide({
        ...verse,
        bpm: 80,
        mode,
        ending: 'half',
        random: wrongness(`strict:${name}`),
      })
      const midi = writeOverGuideChromatic({
        syllables: verse.syllables,
        guide,
        mode,
        tonic: 57,
        lowMidi: 48,
        highMidi: 72,
        random: wrongness(`strict-melody:${name}`),
        blue: 0,
      })
      for (const m of midi) {
        expect(allowed.has(mod12(m))).toBe(true)
      }
    }
  })

  it('gives blues mode dominant 7th primary chords even at color = 0', () => {
    const guide = composeGuide({
      ...chorus,
      bpm: 78,
      mode: modes.blues,
      ending: 'full',
      random: wrongness('blues-dom7-check'),
    })
    const homeChords = guide.chords.filter((c) => c.semitone === 0)
    expect(homeChords.length).toBeGreaterThan(0)
    for (const c of homeChords) {
      expect(c.quality).toBe('major')
      expect(c.extension).toBe('7')
    }
  })
})
