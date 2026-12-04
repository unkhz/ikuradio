import { Type } from 'typebox'
import { blockParameters } from '../../lib/ranges.js'
import { Track } from '../../lib/track.js'

/**
 * The bass: a warm, chord-following rhythmic sub & analog bassline Track locked
 * to the Song's tempo map and guide chords (silent in free time). Carried as
 * declarative parameters in the Session and rendered identically in Studio and
 * browser Receivers without storing audio in the Archive.
 */
class Bass extends Track {
  readonly id = 'bass'
  readonly heard = true
  readonly makes = { by: 'a chord-following bassline', from: 'the tempo map and guide chords' }
  readonly parameters = Type.Object({
    ...blockParameters({ gain: 2, fade: 15 }),
    style: Type.Union([Type.Literal('boombap'), Type.Literal('sub'), Type.Literal('walking')], {
      default: 'boombap',
      description: 'Bassline character: pocket-locked boom-bap, deep spacious 808 sub, or jazzy walking line',
    }),
    intensity: Type.Number({
      minimum: 0,
      maximum: 1,
      default: 0.65,
      description: 'Starting rhythmic density and drive at the beginning of the Block',
    }),
    build: Type.Number({
      minimum: 0,
      maximum: 1,
      default: 0.65,
      description: 'Target rhythmic drive by the end of the Block',
    }),
    warmth: Type.Number({
      minimum: 0,
      maximum: 1,
      default: 0.5,
      description: 'From pure round sub (0) to warm articulated analog grit (1)',
    }),
    swing: Type.Number({ minimum: 0, maximum: 0.4, default: 0.12, description: 'Pocket swing on off-beat 16ths/8ths' }),
  })
}

export default new Bass()
