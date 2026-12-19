import { describe, expect, it } from 'bun:test'
import {
  icbrt,
  isPrime,
  isqrt,
  mathAsked,
  mathJsonAsked,
  mathPage,
  mathSequenceOf,
  mathSequences,
  parseMathCursor,
  suggestMathPlaylist,
} from './math.js'

describe('math sequences', () => {
  const take = (slug: string, count: number, after = 0n): bigint[] => {
    const seq = mathSequenceOf(slug)!
    const out: bigint[] = []
    let cursor = after
    for (let i = 0; i < count; i++) {
      cursor = seq.nextAfter(cursor)
      out.push(cursor)
    }
    return out
  }

  it('produces exact initial terms for all 9 sequences', () => {
    expect(take('log10', 6)).toEqual([1n, 10n, 100n, 1000n, 10000n, 100000n])
    expect(take('log2', 8)).toEqual([1n, 2n, 4n, 8n, 16n, 32n, 64n, 128n])
    expect(take('factorial', 8)).toEqual([1n, 2n, 6n, 24n, 120n, 720n, 5040n, 40320n])
    expect(take('fibonacci', 10)).toEqual([1n, 2n, 3n, 5n, 8n, 13n, 21n, 34n, 55n, 89n])
    expect(take('repdigit', 14)).toEqual([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n, 11n, 22n, 33n, 44n, 55n])
    expect(take('repdigit', 4, 88n)).toEqual([99n, 111n, 222n, 333n])
    expect(take('cube', 6)).toEqual([1n, 8n, 27n, 64n, 125n, 216n])
    expect(take('square', 7)).toEqual([1n, 4n, 9n, 16n, 25n, 36n, 49n])
    expect(take('palindrome', 14)).toEqual([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n, 11n, 22n, 33n, 44n, 55n])
    expect(take('palindrome', 5, 98n)).toEqual([99n, 101n, 111n, 121n, 131n])
    expect(take('palindrome', 4, 998n)).toEqual([999n, 1001n, 1111n, 1221n])
    expect(take('palindrome', 3, 1991n)).toEqual([2002n, 2112n, 2222n])
    expect(take('prime', 12)).toEqual([2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n])
  })

  it('computes exact integer roots and Miller-Rabin primality including Carmichael/pseudoprime traps', () => {
    expect(isqrt(0n)).toBe(0n)
    expect(isqrt(15n)).toBe(3n)
    expect(isqrt(16n)).toBe(4n)
    expect(isqrt(10n ** 18n)).toBe(10n ** 9n)
    expect(isqrt(10n ** 18n - 1n)).toBe(10n ** 9n - 1n)

    expect(icbrt(0n)).toBe(0n)
    expect(icbrt(26n)).toBe(2n)
    expect(icbrt(27n)).toBe(3n)
    expect(icbrt(10n ** 18n)).toBe(10n ** 6n)
    expect(icbrt(10n ** 18n - 1n)).toBe(10n ** 6n - 1n)

    // Classic Carmichael numbers and strong pseudoprimes must be rejected
    for (const composite of [1n, 4n, 9n, 561n, 1105n, 1729n, 2465n, 2821n, 341550071728321n]) {
      expect(isPrime(composite)).toBe(false)
    }
    // Known large primes (including > 10^18 and > 10^30)
    expect(isPrime(1_000_000_000_000_000_003n)).toBe(true)
    expect(isPrime(10n ** 30n + 57n)).toBe(true)
    expect(isPrime(10n ** 30n + 59n)).toBe(false)
  })

  it('advances every sequence instantaneously at trillion-year (10^18) and nonillion (10^30) scales', () => {
    const trillionYr = 10n ** 18n
    const started = performance.now()
    for (const seq of mathSequences) {
      const next = seq.nextAfter(trillionYr)
      expect(next > trillionYr).toBe(true)
      const second = seq.nextAfter(next)
      expect(second > next).toBe(true)
    }
    expect(mathSequenceOf('log10')!.nextAfter(trillionYr)).toBe(10n ** 19n)
    expect(mathSequenceOf('log2')!.nextAfter(trillionYr)).toBe(1n << 60n)
    expect(mathSequenceOf('square')!.nextAfter(trillionYr)).toBe((10n ** 9n + 1n) ** 2n)
    expect(mathSequenceOf('cube')!.nextAfter(trillionYr)).toBe((10n ** 6n + 1n) ** 3n)
    expect(mathSequenceOf('repdigit')!.nextAfter(trillionYr)).toBe(1_111_111_111_111_111_111n)
    expect(mathSequenceOf('palindrome')!.nextAfter(trillionYr)).toBe(1_000_000_000_000_000_001n)
    expect(mathSequenceOf('prime')!.nextAfter(trillionYr)).toBe(1_000_000_000_000_000_003n)
    // Even at 10^30 (nonillions) every sequence stays fast
    for (const seq of mathSequences) {
      expect(seq.nextAfter(10n ** 30n) > 10n ** 30n).toBe(true)
    }
    expect(performance.now() - started).toBeLessThan(200)
  })

  it('paginates lazily with exact hasMore and cursor continuation without scanning past limit', () => {
    const prime = mathSequenceOf('prime')!
    const p1 = mathPage(prime, { after: 0n, ceiling: 100n, limit: 5 })
    expect(p1).toEqual({ ids: [2n, 3n, 5n, 7n, 11n], nextAfter: 11n, hasMore: true })
    const p2 = mathPage(prime, { after: p1.nextAfter, ceiling: 19n, limit: 5 })
    expect(p2).toEqual({ ids: [13n, 17n, 19n], nextAfter: 19n, hasMore: false })

    // Exact boundary: when the last item on the page is the last item <= ceiling, hasMore is false
    const log10 = mathSequenceOf('log10')!
    expect(mathPage(log10, { after: 0n, ceiling: 1000n, limit: 4 })).toEqual({
      ids: [1n, 10n, 100n, 1000n],
      nextAfter: 1000n,
      hasMore: false,
    })
    expect(mathPage(log10, { after: 0n, ceiling: 10000n, limit: 4 })).toEqual({
      ids: [1n, 10n, 100n, 1000n],
      nextAfter: 1000n,
      hasMore: true,
    })
    // Empty when ceiling is below first element (e.g. prime with ceiling = 1)
    expect(mathPage(prime, { after: 0n, ceiling: 1n, limit: 10 })).toEqual({ ids: [], hasMore: false })
  })

  it('matches only known /m/<slug> and /m/<slug>.json paths and validates cursors strictly', () => {
    expect(mathAsked('/m/log10')?.slug).toBe('log10')
    expect(mathAsked('/m/prime')?.slug).toBe('prime')
    expect(mathAsked('/m/fibonacci')?.slug).toBe('fibonacci')
    expect(mathAsked('/m/unknown')).toBeUndefined()
    expect(mathAsked('/m/log10/extra')).toBeUndefined()
    expect(mathAsked('/p/log10')).toBeUndefined()

    expect(mathJsonAsked('/m/log2.json')?.slug).toBe('log2')
    expect(mathJsonAsked('/m/unknown.json')).toBeUndefined()

    expect(parseMathCursor(null)).toBe(0n)
    expect(parseMathCursor('')).toBe(0n)
    expect(parseMathCursor('0')).toBe(0n)
    expect(parseMathCursor('6777')).toBe(6777n)
    expect(parseMathCursor('1000000000000000000')).toBe(10n ** 18n)
    expect(parseMathCursor('-5')).toBeUndefined()
    expect(parseMathCursor('01')).toBeUndefined()
    expect(parseMathCursor('abc')).toBeUndefined()

    expect(suggestMathPlaylist('primes')?.slug).toBe('prime')
    expect(suggestMathPlaylist('Powers of 2')?.slug).toBe('log2')
    expect(suggestMathPlaylist('fibonacci')?.slug).toBe('fibonacci')
    expect(suggestMathPlaylist('desert blues')).toBeUndefined()
  })
})
