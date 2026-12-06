// chorus-swing: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'melody', part: 'chorus', setting: 'swing' },
  age: [7, 12],
  attack: 0.3,
  hold: 0.2,
  decay: 0.3,
  min: 0,
  max: 0.8,
  noise: 0.2,
  grain: 1,
})
