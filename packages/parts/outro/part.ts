import { Type } from 'typebox'
import { shapePhrase, type Phrase, type Tune } from 'melody'
import { wordyMeasure } from '../lib/counting.js'
import { Part, type LineContext, type LineMeasure } from '../lib/part.js'
import { melody, wordiness } from '../lib/ranges.js'

/**
 * The outro: a dramatic, slow-motion ending written by the mind (3 lines by
 * default, configurable 1–4). Stretches the final phrases of the chorus to
 * double-length sustain so the voice soars and settles home over vast open space.
 */
class Outro extends Part {
  readonly id = 'outro'
  readonly words = 'written'
  readonly ending = 'full'
  readonly lines = 3
  readonly instruction =
    'Write a dramatic, resonant ending — as if the whole song has climbed to a cliff edge and now releases into vast open space.'
  readonly parameters = Type.Object({
    lines: Type.Integer({ minimum: 1, maximum: 3, default: 3, description: 'How many slow, resonant lines the outro carries' }),
    wordiness: wordiness(),
    ...melody(),
  })

  measure({ line, tune, tempo, rate, parameters }: LineContext): LineMeasure {
    const given = this.given(parameters)
    // Measure syllable targets against the un-doubled base chorus phrases so the
    // stretched double-length outro keeps soaring slow-motion sustain instead of
    // packing 30–40 rapid syllables into the expanded bars at high wordiness.
    const base = tune.chorus.slice(-3)
    const phrase = shapePhrase(base[line % base.length]!, given.bounce ?? 0, line, given.push ?? 0)
    return wordyMeasure(phrase, tempo, rate, given.wordiness!)
  }

  phrases(tune: Tune): Phrase[] {
    return tune.chorus.slice(-3).map((phrase) => ({
      ...phrase,
      notes: phrase.notes.map(([degree, beats]): [number, number] => [degree, beats * 2]),
      rest: phrase.rest * 2,
    }))
  }
}

export default new Outro()
