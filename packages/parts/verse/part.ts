import { Type } from 'typebox'
import { shapePhrase, type Phrase, type Tune } from 'melody'
import { wordyMeasure } from '../lib/counting.js'
import { Part, type LineContext, type LineMeasure } from '../lib/part.js'
import { melody, wordiness } from '../lib/ranges.js'

/** The verse: written words, from a memory; sung to the tune's verse phrases; ends open on the fifth. */
class Verse extends Part {
  readonly id = 'verse'
  readonly words = 'written'
  readonly ending = 'half'
  readonly parameters = Type.Object({
    wordiness: wordiness(),
    strophe: Type.Integer({
      minimum: 0,
      maximum: 1,
      default: 0,
      description: '1 shares the first strophic verse melody and harmony across subsequent verses, adapting rhythm to each verse’s lyrics',
    }),
    refrain: Type.Union(
      [Type.Literal('none'), Type.Literal('tail-1'), Type.Literal('tail-2'), Type.Literal('head-1'), Type.Literal('head-2')],
      {
        default: 'none',
        description: 'Locks 1–2 lines invented in Verse 1 verbatim across subsequent verses as an internal carol refrain',
      },
    ),
    ...melody(),
  })

  measure({ line, tune, tempo, rate, parameters }: LineContext): LineMeasure {
    const given = this.given(parameters)
    const phrase = shapePhrase(tune.verse[line % tune.verse.length]!, given.bounce ?? 0, line, given.push ?? 0)
    return wordyMeasure(phrase, tempo, rate, given.wordiness!)
  }

  phrases(tune: Tune): Phrase[] {
    return tune.verse
  }
}

export default new Verse()
