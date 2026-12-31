// bridge-silence: see perspective.md
import { turning } from '../lib/facets.js'

export default turning('bridge-beds', (setting) => ({
  setting: { ...setting, melody: false, silent: true },
}))
