// progression-folk-shuttle: see perspective.md
import { pick, turning } from '../lib/facets.js'

const patterns = ['shuttle', 'folk'] as const

export default turning('progression', (setting, { random }) => {
  const pattern = pick(patterns, random)
  const apply = (p: typeof setting.verse) => ({
    ...p,
    pattern,
    chordPace: pattern === 'shuttle' ? 0.35 : 0.45,
    departure: 0,
    voicing: 0,
    grounding: Math.max(p.grounding ?? 0, 0.95),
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
