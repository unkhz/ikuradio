// melody-delta-blues: see perspective.md
import { turning, type Melody } from '../lib/facets.js'

const bendPart = (m: Melody): Melody => ({
  ...m,
  blue: Math.max(m.blue ?? 0, 0.78),
  bend: Math.max(m.bend ?? 0, 0.88),
  swing: Math.max(m.swing ?? 0, 0.48),
  leap: Math.max(m.leap ?? 0, 0.32),
})

export default turning('melody', (setting) => ({
  setting: {
    verse: bendPart(setting.verse),
    chorus: bendPart(setting.chorus),
    bridge: bendPart(setting.bridge),
  },
}))
