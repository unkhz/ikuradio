// progression-jazz-changes: see perspective.md
import { turning } from '../lib/facets.js'

export default turning('progression', (setting) => {
  const apply = (p: typeof setting.verse) => ({
    ...p,
    pattern: 'jazz' as const,
    chordPace: 0.72,
    departure: Math.max(p.departure ?? 0, 0.75),
    voicing: Math.max(p.voicing ?? 0, 0.85),
    grounding: 0.45,
  })
  return {
    setting: {
      verse: apply(setting.verse),
      chorus: apply(setting.chorus),
      bridge: apply(setting.bridge),
    },
    variant: 'jazz',
  }
})
