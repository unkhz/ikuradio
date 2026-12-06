// chorus-clarity: see tide.md
import { tide } from '../lib/tides.js'

export default tide({
  moves: { facet: 'progression', part: 'chorus', setting: 'clarity' },
  age: [4, 7],
  attack: 0.35,
  hold: 0.2,
  decay: 0.25,
  min: 0.1,
  max: 0.95,
  noise: 0.18,
  grain: 1,
})
