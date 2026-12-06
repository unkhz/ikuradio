// verse-bounce: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'melody', part: 'verse', setting: 'bounce' },
  age: [5, 8],
  attack: 0.35,
  hold: 0.15,
  decay: 0.3,
  min: 0,
  max: 0.8,
  noise: 0.2,
  grain: 0.5,
})
