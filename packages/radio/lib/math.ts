// Eternal mathematical playlists (`/m/<slug>`).
//
// Every sequence is defined purely in arbitrary-precision `BigInt` via `nextAfter(after)`,
// never materializing full lists up to the archive ceiling. Even a trillion years from now
// (N ≈ 10^18, and well beyond into nonillions), advancing or paginating any sequence takes
// sub-millisecond time and O(page) memory.

export type MathSlug =
  | 'log10'
  | 'log2'
  | 'factorial'
  | 'fibonacci'
  | 'repdigit'
  | 'cube'
  | 'square'
  | 'palindrome'
  | 'prime'

export type MathSequence = {
  readonly slug: MathSlug
  readonly name: string
  readonly formula: string
  readonly description: string
  /** Smallest sequence member strictly greater than `after` (use `0n` for the first member). */
  nextAfter(after: bigint): bigint
}

/** Exact integer square root `floor(sqrt(n))` for `n >= 0n`. */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('isqrt requires non-negative BigInt')
  if (n < 2n) return n
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1)
  while (true) {
    const y = (x + n / x) >> 1n
    if (y >= x) return x
    x = y
  }
}

/** Exact integer cube root `floor(cbrt(n))` for `n >= 0n`. */
export function icbrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('icbrt requires non-negative BigInt')
  if (n < 2n) return n
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 3))
  while (true) {
    const y = (2n * x + n / (x * x)) / 3n
    if (y >= x) break
    x = y
  }
  while ((x + 1n) ** 3n <= n) x++
  while (x ** 3n > n) x--
  return x
}

/** Deterministic 12-base Miller–Rabin witnesses (proven exact for all n < 3.317 × 10^24). */
const MR_DETERMINISTIC_BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n] as const
const MR_EXTRA_BASES = [41n, 43n, 47n, 53n, 59n, 61n, 67n, 71n] as const
const MR_DETERMINISTIC_BOUND = 3_317_044_064_679_887_385_961_981n

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n
  let b = base % mod
  let e = exp
  while (e > 0n) {
    if ((e & 1n) === 1n) result = (result * b) % mod
    b = (b * b) % mod
    e >>= 1n
  }
  return result
}

/**
 * Primality test for arbitrary `BigInt`s:
 * - 100% deterministic for every integer below 3.317 × 10^24 (far past a trillion years of Songs).
 * - 20-base Miller–Rabin beyond that (false-positive probability < 4^-20).
 */
export function isPrime(n: bigint): boolean {
  if (n < 2n) return false
  for (const p of MR_DETERMINISTIC_BASES) {
    if (n === p) return true
    if (n % p === 0n) return false
  }
  if (n < 41n * 41n) return true

  let d = n - 1n
  let s = 0
  while ((d & 1n) === 0n) {
    d >>= 1n
    s++
  }

  const bases = n < MR_DETERMINISTIC_BOUND ? MR_DETERMINISTIC_BASES : [...MR_DETERMINISTIC_BASES, ...MR_EXTRA_BASES]
  for (const a of bases) {
    if (a >= n) continue
    let x = modPow(a, d, n)
    if (x === 1n || x === n - 1n) continue
    let witness = true
    for (let r = 1; r < s; r++) {
      x = (x * x) % n
      if (x === n - 1n) {
        witness = false
        break
      }
    }
    if (witness) return false
  }
  return true
}

function nextPowerOf10(after: bigint): bigint {
  if (after < 1n) return 1n
  return 10n ** BigInt(after.toString().length)
}

function nextPowerOf2(after: bigint): bigint {
  if (after < 1n) return 1n
  return 1n << BigInt(after.toString(2).length)
}

function nextFactorial(after: bigint): bigint {
  if (after < 1n) return 1n
  let k = 1n
  let f = 1n
  while (f <= after) {
    k++
    f *= k
  }
  return f
}

function nextFibonacci(after: bigint): bigint {
  if (after < 1n) return 1n
  let a = 1n
  let b = 2n
  while (a <= after) {
    const next = a + b
    a = b
    b = next
  }
  return a
}

function nextRepdigit(after: bigint): bigint {
  if (after < 1n) return 1n
  const s = after.toString()
  const len = s.length
  const digit = Number(s[0]!)
  const same = BigInt(String(digit).repeat(len))
  if (same > after) return same
  if (digit < 9) return BigInt(String(digit + 1).repeat(len))
  return BigInt('1'.repeat(len + 1))
}

function nextCube(after: bigint): bigint {
  if (after < 1n) return 1n
  const r = icbrt(after)
  return (r + 1n) ** 3n
}

function nextSquare(after: bigint): bigint {
  if (after < 1n) return 1n
  const r = isqrt(after)
  return (r + 1n) ** 2n
}

function nextPalindrome(after: bigint): bigint {
  if (after < 1n) return 1n
  const target = after + 1n
  const s = target.toString()
  const len = s.length
  const halfLen = (len + 1) >> 1
  const odd = (len & 1) === 1
  const mirror = (left: string) => left + (odd ? left.slice(0, -1) : left).split('').reverse().join('')
  const left = s.slice(0, halfLen)
  const candidate = BigInt(mirror(left))
  if (candidate >= target) return candidate
  const nextLeft = (BigInt(left) + 1n).toString()
  if (nextLeft.length > halfLen) return 10n ** BigInt(len) + 1n
  return BigInt(mirror(nextLeft))
}

function nextPrime(after: bigint): bigint {
  if (after < 2n) return 2n
  if (after < 3n) return 3n
  if (after < 5n) return 5n
  let n = after + 1n
  const rem = n % 6n
  if (rem === 0n) n += 1n
  else if (rem === 2n) n += 3n
  else if (rem === 3n) n += 2n
  else if (rem === 4n) n += 1n
  let step = n % 6n === 5n ? 2n : 4n
  while (!isPrime(n)) {
    n += step
    step = 6n - step
  }
  return n
}

export const mathSequences: readonly MathSequence[] = [
  {
    slug: 'log10',
    name: 'Powers of 10',
    formula: '10ⁿ',
    description:
      'Every Song whose number is a power of ten (1, 10, 100, 1000, …) — a decade-scale time-lapse of the eternal song.',
    nextAfter: nextPowerOf10,
  },
  {
    slug: 'log2',
    name: 'Powers of 2',
    formula: '2ⁿ',
    description:
      'Every Song whose number is a power of two (1, 2, 4, 8, 16, …) — a logarithmic time-lapse of the song doubling in age.',
    nextAfter: nextPowerOf2,
  },
  {
    slug: 'factorial',
    name: 'Factorials',
    formula: 'n!',
    description:
      'Every Song whose number is a factorial (1, 2, 6, 24, 120, 720, 5040, …) — rare combinatorial milestones across cosmic time.',
    nextAfter: nextFactorial,
  },
  {
    slug: 'fibonacci',
    name: 'Fibonacci',
    formula: 'Fₙ',
    description:
      'Every Song on the Fibonacci sequence (1, 2, 3, 5, 8, 13, 21, …) — a golden-ratio journey through the archive.',
    nextAfter: nextFibonacci,
  },
  {
    slug: 'repdigit',
    name: 'Repdigits',
    formula: 'd…d',
    description:
      'Every Song numbered with a single repeated digit (1…9, 11, 22, …, 111, …, 1111, …) — symmetrical landmarks of the broadcast.',
    nextAfter: nextRepdigit,
  },
  {
    slug: 'cube',
    name: 'Cubes',
    formula: 'n³',
    description:
      'Every Song whose number is a perfect cube (1, 8, 27, 64, 125, …) — growing steadily forever as new cubes air.',
    nextAfter: nextCube,
  },
  {
    slug: 'square',
    name: 'Squares',
    formula: 'n²',
    description:
      'Every Song whose number is a perfect square (1, 4, 9, 16, 25, …) — unfolding chronologically from Song 1.',
    nextAfter: nextSquare,
  },
  {
    slug: 'palindrome',
    name: 'Palindromes',
    formula: '⇄',
    description:
      'Every Song whose number reads the same forwards and backwards (1…9, 11, 22, …, 101, …, 1001, …).',
    nextAfter: nextPalindrome,
  },
  {
    slug: 'prime',
    name: 'Primes',
    formula: 'pₙ',
    description:
      'Every Song on a prime number (2, 3, 5, 7, 11, 13, …) — an infinite, indivisible stream through the archive.',
    nextAfter: nextPrime,
  },
] as const

const bySlug = new Map<string, MathSequence>(mathSequences.map((seq) => [seq.slug, seq]))

const aliases = new Map<string, MathSlug>([
  ['log10', 'log10'],
  ['powers of 10', 'log10'],
  ['powers of ten', 'log10'],
  ['log2', 'log2'],
  ['powers of 2', 'log2'],
  ['powers of two', 'log2'],
  ['factorial', 'factorial'],
  ['factorials', 'factorial'],
  ['fibonacci', 'fibonacci'],
  ['fib', 'fibonacci'],
  ['repdigit', 'repdigit'],
  ['repdigits', 'repdigit'],
  ['cube', 'cube'],
  ['cubes', 'cube'],
  ['square', 'square'],
  ['squares', 'square'],
  ['palindrome', 'palindrome'],
  ['palindromes', 'palindrome'],
  ['prime', 'prime'],
  ['primes', 'prime'],
])

/** Looks up an eternal mathematical playlist by its exact slug. */
export function mathSequenceOf(slug: string): MathSequence | undefined {
  return bySlug.get(slug)
}

/** Suggests an eternal mathematical playlist when a search query names one directly. */
export function suggestMathPlaylist(query: string): MathSequence | undefined {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!normalized) return undefined
  const slug = aliases.get(normalized)
  return slug ? bySlug.get(slug) : undefined
}

/** Matches `/m/<slug>` page paths and returns the sequence definition, or `undefined`. */
export function mathAsked(pathname: string): MathSequence | undefined {
  const match = /^\/m\/([a-z0-9]{1,32})$/.exec(pathname)
  return match ? bySlug.get(match[1]!) : undefined
}

/** Matches `/m/<slug>.json` API paths and returns the sequence definition, or `undefined`. */
export function mathJsonAsked(pathname: string): MathSequence | undefined {
  const match = /^\/m\/([a-z0-9]{1,32})\.json$/.exec(pathname)
  return match ? bySlug.get(match[1]!) : undefined
}

/** Parses an optional `after` query cursor (`0` or a positive decimal integer up to 400 digits). */
export function parseMathCursor(raw: string | null): bigint | undefined {
  if (raw === null || raw === '') return 0n
  const trimmed = raw.trim()
  if (!/^(?:0|[1-9]\d{0,399})$/.test(trimmed)) return undefined
  return BigInt(trimmed)
}

/**
 * Generates one lazy page of matching Song IDs strictly greater than `after` and at most `ceiling`.
 * Never materializes past `limit + 1` elements, so complexity is independent of `ceiling`.
 */
export function mathPage(
  seq: MathSequence,
  { after = 0n, ceiling, limit = 24 }: { after?: bigint; ceiling: bigint; limit?: number },
): { ids: bigint[]; nextAfter?: bigint; hasMore: boolean } {
  const capped = Math.max(1, Math.min(64, Math.floor(limit)))
  const ids: bigint[] = []
  let cursor = after < 0n ? 0n : after
  while (ids.length < capped) {
    const next = seq.nextAfter(cursor)
    if (next > ceiling) return { ids, ...(ids.length ? { nextAfter: ids.at(-1) } : {}), hasMore: false }
    ids.push(next)
    cursor = next
  }
  const peek = seq.nextAfter(cursor)
  return {
    ids,
    nextAfter: ids.at(-1),
    hasMore: peek <= ceiling,
  }
}
