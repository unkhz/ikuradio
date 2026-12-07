// song-leap: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'melody', setting: 'leap' },
  age: [6, 11],
  attack: 0.3,
  hold: 0.15,
  decay: 0.3,
  min: 0,
  max: 0.85,
  noise: 0.2,
  grain: 1,
})
