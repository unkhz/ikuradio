// The benches (plan "Evolution of Song", step 15): for the concepts that are made by the mind and the band and not kept, a place to change what goes in and
// see what comes out. Nothing on a bench is saved, and nothing here is a rule of its own: each bench is the Learn page's own answer, asked for other
// inputs, so that at the sample values it is exactly that page's drawing. The server runs no MusicGen and asks no mind.

import { degreeToMidi, firstTune, keyFor, modes, motifIds, patternIds, pitchNames, profileForBounce, shapePhrase, shapePhrases, spacing, type ModeName, type MotifId, type PatternId } from 'melody'
import type { PartRecord } from 'parts'
import { ageLine, bedsAnswer, fittedLine, songAnswer, syllablesOf, tuneAnswer, wordsOf } from './making.js'
import { moodAnswer } from './shaping.js'
import { composeSongAnswer, shapingAtAnswer } from './workbench.js'

type Input = Record<string, unknown>
export type Bench = { refusal: string } | Record<string, unknown>

const number = (value: unknown, fallback: number, least: number, most: number) => {
  const asked = Number(value)
  return Number.isFinite(asked) ? Math.min(most, Math.max(least, asked)) : fallback
}

/** Every bench there is, by the concept it belongs to: what it is asked, and the answer the Learn page of that concept would draw for it. */
export const benches: Record<string, (input: Input, context: { records: readonly PartRecord[]; arrangementsDir: string; tracksDir?: string; tempo: number }) => Promise<Bench> | Bench> = {
  // the weather picked, and the mode and tempo heard in it: the tempo settles, since it may not leap
  mood: (input) => {
    const descriptions = Array.isArray(input.descriptions) ? input.descriptions.filter((one): one is string => typeof one === 'string').slice(0, 8) : undefined
    const mode = typeof input.mode === 'string' && input.mode in modes ? input.mode : undefined
    const tempo = input.tempo === undefined ? undefined : number(input.tempo, 76, 1, 400)
    const answer = moodAnswer({ ...(descriptions ? { descriptions } : {}), ...(mode ? { mode } : {}), ...(tempo !== undefined ? { tempo } : {}) })
    return { ...answer, bench: { asked: tempo ?? answer.born.tempo, settled: answer.born.tempo } }
  },

  // the tune evolved so many Songs, each phrase's notes named in the mode chosen (optionally shaped by bounce & push)
  tune: (input) => {
    const songs = Math.floor(number(input.songs, 6, 0, 40))
    const mode = (typeof input.mode === 'string' && input.mode in modes ? input.mode : 'aeolian') as ModeName
    const bounce = number(input.bounce, 0, 0, 1)
    const push = number(input.push, 0, 0, 1)
    const answer = tuneAnswer({ songs })
    const key = keyFor('female', mode)
    const last = answer.evolution.at(-1)!.tunes
    const shaped = Object.fromEntries(
      Object.entries(last).map(([part, phrases]) => [
        part,
        bounce > 0 || push > 0
          ? shapePhrases(phrases, bounce, push).map((p, i) => ({
              notes: p.notes.map(([d, b]): [number, number] => [d, b]),
              rest: p.rest,
              ...(p.reciting !== undefined ? { reciting: p.reciting } : {}),
              changed: phrases[i]!.changed,
            }))
          : phrases,
      ]),
    )
    const names = Object.fromEntries(Object.entries(shaped).map(([part, phrases]) => [part, phrases.map((phrase) => phrase.notes.map(([degree]) => pitchNames[degreeToMidi(degree, key) % 12]))]))
    const midi = Object.fromEntries(
      Object.entries(shaped).map(([part, phrases]) => [
        part,
        phrases.map((phrase) => ({
          notes: phrase.notes.map(([degree, beats]): [number, number] => [degreeToMidi(degree, key), beats]),
          rest: phrase.rest,
        })),
      ]),
    )
    return { ...answer, bench: { songs, mode, bounce, push, profile: profileForBounce(bounce).name, shaped, names, midi } }
  },

  // a line typed for a phrase of the tune, fitted as the Score would set it (optionally shaped by bounce & push); or the Song's age
  score: async (input, { tempo }) => {
    const rate = 6
    if (input.iteration !== undefined) return ageLine(Math.floor(number(input.iteration, 1, 1, 1e9)), spacing(tempo, rate))
    const index = Math.floor(number(input.index, 0, 0, firstTune.verse.length - 1))
    const bounce = number(input.bounce, 0, 0, 1)
    const push = number(input.push, 0, 0, 1)
    const base = firstTune.verse[index]!
    const phrase = bounce > 0 || push > 0 ? shapePhrase(base, bounce, index, push) : base
    return fittedLine(phrase, typeof input.text === 'string' ? input.text.slice(0, 400) : '', number(input.tempo, tempo, 20, 300), rate, push)
  },

  // a line typed for a part's line, against how many syllables the part would ask of it at a wordiness
  lyrics: async (input, { records, tempo }) => {
    const record = records.find(({ part }) => part.id === input.part && part.words === 'written')
    if (!record) return { refusal: `there is no part "${String(input.part)}" that has words` }
    const line = Math.floor(number(input.line, 0, 0, 3))
    const wordiness = number(input.wordiness, 0.5, 0, 1)
    const count = { wordiness, ...record.part.measure({ line, tune: firstTune, tempo: number(input.tempo, tempo, 20, 300), rate: 6, parameters: { wordiness } }) }
    const text = typeof input.text === 'string' ? input.text.slice(0, 400) : ''
    const words = text ? await wordsOf(text) : []
    return { count, typed: { text, syllables: syllablesOf(words), rough: words.some((word) => word.rough), words } }
  },

  // the guide & real 3-voice choir a part's lines would make across the Axis Radar & modes (no MusicGen)
  beds: (input, { records, arrangementsDir, tempo }) =>
    bedsAnswer(records, arrangementsDir, number(input.tempo, tempo, 20, 300), typeof input.part === 'string' ? input.part : undefined, {
      mode: (typeof input.mode === 'string' && input.mode in modes ? input.mode : 'aeolian') as ModeName,
      ending: input.ending === 'full' || input.ending === 'half' ? input.ending : undefined,
      pattern: typeof input.pattern === 'string' && (patternIds as readonly string[]).includes(input.pattern) ? (input.pattern as PatternId) : undefined,
      motif: typeof input.motif === 'string' && (motifIds as readonly string[]).includes(input.motif) ? (input.motif as MotifId) : undefined,
      ...(input.chordPace !== undefined ? { chordPace: number(input.chordPace, 0.95, 0, 1) } : {}),
      ...(input.departure !== undefined ? { departure: number(input.departure, 0, 0, 1) } : {}),
      ...(input.voicing !== undefined ? { voicing: number(input.voicing, 0, 0, 1) } : {}),
      clarity: number(input.clarity, 0, 0, 1),
      grounding: number(input.grounding, 0, 0, 1),
      color: number(input.color, 0, 0, 1),
      lift: number(input.lift, 0, 0, 1),
      tension: number(input.tension, 0, 0, 1),
      bounce: number(input.bounce, 0, 0, 1),
      leap: number(input.leap, 0, 0, 1),
      repeat: number(input.repeat, 0, 0, 1),
      blue: number(input.blue, 0, 0, 1),
      ...(input.bend !== undefined ? { bend: number(input.bend, 0, 0, 1) } : {}),
      swing: number(input.swing, 0, 0, 1),
      push: number(input.push, 0, 0, 1),
      seed: Math.floor(number(input.seed, 0, 0, 10000)),
      includeExamples: false,
    }),

  // an Arrangement laid out as the Session it would make
  song: (input, { records, arrangementsDir, tempo }) => songAnswer(records, arrangementsDir, number(input.tempo, tempo, 20, 300), typeof input.arrangement === 'string' ? input.arrangement : undefined),

  // whole-song audition across an Arrangement's sections with Song-wide style + per-section overrides (no LLM, no MusicGen)
  compose: (input, { records, arrangementsDir, tracksDir, tempo }) => composeSongAnswer(input, { records, arrangementsDir, tracksDir, tempo }),

  // evaluate real Tides at Song #N + optional active Perspectives into Song Workbench parameters
  shaping: (input) => shapingAtAnswer(input),
}

