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
  readonly parameters = Type.Object({ wordiness: wordiness(), ...melody() })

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
