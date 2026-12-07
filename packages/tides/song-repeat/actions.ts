// song-repeat: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'melody', setting: 'repeat' },
  age: [6, 12],
  attack: 0.3,
  hold: 0.2,
  decay: 0.25,
  min: 0,
  max: 0.85,
  noise: 0.2,
  grain: 1,
})
