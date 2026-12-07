// melody-motif-hook: see perspective.md
import { pick, turning } from '../lib/facets.js'

const motifs = ['aab', 'aabb', 'abab', 'riff'] as const

export default turning('melody', (setting, { random }) => {
  const motif = pick(motifs, random)
  const apply = (m: typeof setting.verse) => ({
    ...m,
    motif,
    repeat: Math.max(m.repeat ?? 0, 0.8),
  })
  return {
    setting: {
      verse: apply(setting.verse),
      chorus: apply(setting.chorus),
      bridge: apply(setting.bridge),
    },
    variant: motif,
  }
})
