// harmony-tension: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'harmony', setting: 'tension' },
  age: [6, 10],
  attack: 0.35,
  hold: 0.2,
  decay: 0.25,
  min: 0,
  max: 0.8,
  noise: 0.2,
  grain: 1,
})
