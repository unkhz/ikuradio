// part-whisper: see perspective.md
import { pick, turning } from '../lib/facets.js'

export default turning('voice', (setting, { random }) => {
  const part = pick(['verse', 'chorus'] as const, random)
  return {
    setting: { ...setting, whisperPart: part },
    variant: part,
  }
})
