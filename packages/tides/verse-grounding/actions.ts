// verse-grounding: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'progression', part: 'verse', setting: 'grounding' },
  age: [6, 9],
  attack: 0.3,
  hold: 0.15,
  decay: 0.35,
  min: 0,
  max: 0.85,
  noise: 0.2,
  grain: 1,
})
