// progression-blues-cycle: see perspective.md
import { pick, turning } from '../lib/facets.js'

const forms = ['blues-12', 'blues-8'] as const

export default turning('progression', (setting, { random }) => {
  const pattern = pick(forms, random)
  const apply = (p: typeof setting.verse) => ({
    ...p,
    pattern,
    chordPace: pattern === 'blues-12' ? 0.45 : 0.5,
    departure: Math.min(p.departure ?? 0.1, 0.2),
    voicing: Math.max(p.voicing ?? 0, 0.45),
    grounding: Math.max(p.grounding ?? 0, 0.9),
  })
  return {
    setting: {
      verse: apply(setting.verse),
      chorus: apply(setting.chorus),
      bridge: apply(setting.bridge),
    },
    variant: pattern,
  }
})
