// harmony-lift: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'harmony', setting: 'lift' },
  age: [5, 9],
  attack: 0.35,
  hold: 0.2,
  decay: 0.25,
  min: 0,
  max: 0.85,
  noise: 0.2,
  grain: 1,
})
