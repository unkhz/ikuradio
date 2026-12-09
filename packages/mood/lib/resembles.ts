// Whether two weather descriptions are the same weather in different words.

/** Small words that carry no weather of their own (English & Finnish). */
const small = new Set([
  'a',
  'an',
  'the',
  'of',
  'in',
  'on',
  'at',
  'with',
  'and',
  'to',
  'by',
  'for',
  'from',
  'ja',
  'tai',
  'kun',
  'kuin',
  'on',
  'se',
  'alla',
  'yllä',
  'yli',
  'läpi',
  'keskellä',
  'varrella',
  'takaa',
  'päällä',
  'sisällä',
  'äärellä',
])

/** The words that make a description what it is, with English plurals let go. */
function essence(description: string): string[] {
  return [
    ...new Set(
      description
        .toLowerCase()
        .split(/[^\p{L}\p{N}']+/u)
        .filter((word) => word && !small.has(word))
        .map((word) => word.replace(/'s$/, '').replace(/(?<=\w{3})s$/, '')),
    ),
  ]
}

/** Whether two content words are the same word or Finnish inflections sharing a substantial stem. */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length >= 6 && b.length >= 6) {
    const min = Math.min(a.length, b.length)
    const stem = Math.min(min, Math.max(5, Math.floor(min * 0.72)))
    if (a.slice(0, stem) === b.slice(0, stem)) return true
  }
  return false
}

/**
 * Whether two descriptions are the same weather in different words: when
 * most of what they are made of is shared, as in "whispers of a distant
 * shore" and "a whisper of distant shores", or "kaakeliuunin hiillos keskiyöllä"
 * and "kaakeliuunin hiillos aamuhämärässä".
 */
export function resembles(a: string, b: string): boolean {
  const x = essence(a)
  const y = essence(b)
  if (x.length === 0 || y.length === 0) return false
  const shared = x.filter((word) => y.some((other) => sameWord(word, other))).length
  const ratio = shared / Math.min(x.length, y.length)
  return ratio >= 0.75 || (shared >= 2 && ratio >= 0.65)
}
