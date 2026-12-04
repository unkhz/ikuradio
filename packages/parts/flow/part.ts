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
    'Write crisp, fast-paced rhythmic spoken-word couplets meant to ride a beat — tight internal and end rhymes, vivid concrete imagery, natural punchy speech phrasing, mixing brisk dense lines with occasional short sharp hits.'
  readonly parameters = Type.Object({
    lines: Type.Integer({ minimum: 2, maximum: 12, default: 6, description: 'How many rhythmic spoken-word lines to deliver' }),
    wordiness: wordiness(),
    pace: Type.Number({ minimum: 0.65, maximum: 1.4, default: 1.0, description: 'Rhythmic speech speed multiplier (1 is brisk head-nod flow)' }),
    hype: Type.Number({ minimum: 0, maximum: 1, default: 0.55, description: 'How often a deeper hype voice punches the final 1–2 rhyming words (modulated by per-Song variance)' }),
    ...melody(),
  })

  measure({ line, tempo, parameters }: LineContext): LineMeasure {
    const { wordiness: w = 0.75, pace = 1.0 } = this.given(parameters)
    // Two-bar spoken pocket (8 beats): fast speech holds ~8–18 syllables cleanly
    const tempoScale = Math.max(0.78, Math.min(1.18, 88 / Math.max(60, tempo)))
    const scale = pace * tempoScale
    // Vary target gently across couplets so lines breathe rather than marching identically
    const breathDip = line % 4 === 3 ? 0.82 : 1.0
    const target = Math.max(5, Math.min(18, Math.round((6 + w * 9) * scale * breathDip)))
    const most = Math.max(target + 3, Math.min(22, Math.round((9 + w * 11) * scale)))
    return { target, most, grows: false }
  }

  phrases(tune: Tune): Phrase[] {
    return tune.verse
  }
}

export default new Flow()
