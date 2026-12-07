// progression-pop-loop: see perspective.md
import { turning } from '../lib/facets.js'

export default turning('progression', (setting) => {
  const apply = (p: typeof setting.verse) => ({
    ...p,
    pattern: 'pop-4' as const,
    chordPace: 0.5,
    departure: Math.min(p.departure ?? 0.1, 0.15),
    voicing: Math.min(p.voicing ?? 0.15, 0.2),
    grounding: Math.max(p.grounding ?? 0, 0.85),
  })
  return {
    setting: {
      verse: apply(setting.verse),
      chorus: apply(setting.chorus),
      bridge: apply(setting.bridge),
    },
    variant: 'pop-4',
  }
})
