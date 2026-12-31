// choir-cathedral: see perspective.md
import { pick, turning } from '../lib/facets.js'

export default turning('choir', (setting, { random }) => {
  const size = pick([5, 6] as const, random)
  return {
    setting: { ...setting, size },
    variant: `${size} voices`,
  }
})
