// chorus-grounding: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'progression', part: 'chorus', setting: 'grounding' },
  age: [5, 8],
  attack: 0.3,
  hold: 0.2,
  decay: 0.3,
  min: 0.05,
  max: 0.9,
  noise: 0.18,
  grain: 1,
})
