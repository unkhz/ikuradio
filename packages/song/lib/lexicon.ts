// Show-scoped vocabulary translation and immersion filtering — modeled after
// `timeless.ts` (which keeps modern hardware/SWE terms out of main ikuradio).
//
// A themed Show can supply:
//   - `lexicon`: ordered `[pattern, replacement]` mappings applied to memories
//     before the mind reads them (e.g. mapping human holiday clichés into a
//     robot-world winter vocabulary).
//   - `avoid`: patterns or word stems that break the Show's immersion; lines or
//     mind thoughts matching any of them are refused and regenerated.

export type LexiconRule = readonly [RegExp, string]

/** Applies a Show's vocabulary mapping to a memory or text before the mind reads it. */
export function applyLexicon(text: string, rules?: readonly LexiconRule[]): string {
  if (!rules?.length) return text
  let out = text
  for (const [pattern, replacement] of rules) {
    out = out.replace(pattern, replacement)
  }
  return out
}

/** Returns the first immersion-breaking match in `text`, or null if the text stays in-world. */
export function matchesAvoided(text: string, avoid?: readonly (string | RegExp)[]): string | null {
  if (!avoid?.length) return null
  const lower = text.toLowerCase()
  for (const rule of avoid) {
    if (typeof rule === 'string') {
      if (lower.includes(rule.toLowerCase())) return rule
    } else {
      const m = text.match(rule)
      if (m) return m[0]
    }
  }
  return null
}
