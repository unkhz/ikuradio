// progression-modal-drone: see perspective.md
import { turning } from '../lib/facets.js'

export default turning('progression', (setting) => {
  const apply = (p: typeof setting.verse) => ({
    ...p,
    pattern: 'drone' as const,
    chordPace: 0.12,
    departure: Math.min(p.departure ?? 0.05, 0.1),
    voicing: Math.min(p.voicing ?? 0.05, 0.15),
    grounding: Math.max(p.grounding ?? 0, 0.95),
  })
  return {
    setting: {
      verse: apply(setting.verse),
      chorus: apply(setting.chorus),
      bridge: apply(setting.bridge),
    },
    variant: 'drone',
  }
})
