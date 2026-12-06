// verse-color: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'progression', part: 'verse', setting: 'color' },
  age: [6, 10],
  attack: 0.3,
  hold: 0.2,
  decay: 0.3,
  min: 0,
  max: 0.85,
  noise: 0.2,
  grain: 1,
})
