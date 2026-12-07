// song-chord-pace: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'progression', setting: 'chordPace' },
  age: [6, 11],
  attack: 0.3,
  hold: 0.2,
  decay: 0.25,
  min: 0.2,
  max: 0.95,
  noise: 0.2,
  grain: 1,
})
