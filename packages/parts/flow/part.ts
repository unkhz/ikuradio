import { Type } from 'typebox'
import type { Phrase, Tune } from 'melody'
import { Part, type LineContext, type LineMeasure } from '../lib/part.js'
import { melody, wordiness } from '../lib/ranges.js'

/**
 * The flow: fast-paced, beat-locked rhythmic spoken word (poetic rap / cadence),
 * delivered with crisp consonants, zero vibrato, natural non-rising speech
 * declination, and optional call-and-response rhyme punches over a bass-beat pocket.
 */
class Flow extends Part {
  readonly id = 'flow'
  readonly words = 'written'
  readonly ending = 'half'
  readonly lines = 6
  readonly instruction =
    'Write free-flowing rhythmic spoken-word lines meant to ride continuously across a beat — alternate short punchy bursts (3–6 words) with longer tumbling lines, weave internal and slant rhymes, enjamb across line breaks instead of rigid identical couplets, and drop surprising pauses mid-thought.'
  readonly parameters = Type.Object({
    lines: Type.Integer({ minimum: 2, maximum: 12, default: 6, description: 'How many rhythmic spoken-word lines to deliver' }),
    wordiness: wordiness(),
    pace: Type.Number({ minimum: 0.65, maximum: 1.4, default: 1.0, description: 'Rhythmic speech speed multiplier (1 is brisk head-nod flow)' }),
    hype: Type.Number({ minimum: 0, maximum: 1, default: 0.55, description: 'How often a deeper hype voice punches the final 1–2 rhyming words (modulated by per-Song variance)' }),
    ...melody(),
  })

  measure({ line, tempo, parameters }: LineContext): LineMeasure {
    const { wordiness: w = 0.75, pace = 1.0 } = this.given(parameters)
    // Free-flowing continuous pocket: deliberately alternate short punchy lines with longer cascading runs
    const tempoScale = Math.max(0.78, Math.min(1.18, 88 / Math.max(60, tempo)))
    const scale = pace * tempoScale
    const shapeWave = [1.05, 0.62, 1.18, 0.85, 0.55, 1.12][line % 6]!
    const target = Math.max(4, Math.min(19, Math.round((5 + w * 9.5) * scale * shapeWave)))
    const most = Math.max(target + 4, Math.min(24, Math.round((8 + w * 12) * scale)))
    return { target, most, grows: false }
  }

  phrases(tune: Tune): Phrase[] {
    return tune.verse
  }
}

export default new Flow()
