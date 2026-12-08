// Small wrongness: the only kind of chance the song allows itself.
//
// It is not random. A name always gives the same wrongness, so anything made
// from it can be made again, exactly, from the name alone. Only a new name
// gives something new, and then only a little.

import { createHash } from 'node:crypto'

/** Tracks the seed name of every `wrongness(...)` PRNG so stages can fork independent streams and couple choices. */
const seeds = new WeakMap<() => number, string>()

/** A source of small wrongness: a number in [0, 1) that is always the same for the same name. */
export function wrongness(name: string): () => number {
  // mulberry32, seeded from the name
  let state = createHash('sha256').update(name).digest().readUInt32LE(0)
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  seeds.set(next, name)
  return next
}

/** The seed name of a `wrongness(...)` PRNG, or `undefined` for custom/mock generators. */
export const seedOf = (random: () => number): string | undefined => seeds.get(random)

/**
 * Derives an independent deterministic sub-stream from a `wrongness(...)` PRNG
 * so enabling or sweeping a parameter in one stage (e.g. voicing, grounding,
 * departure) never perturbs the PRNG stream of another stage.
 * Falls back to `random` directly for custom/mock generators.
 */
export function forkWrongness(random: () => number, tag: string): () => number {
  const base = seeds.get(random)
  return base !== undefined ? wrongness(`${base}:${tag}`) : random
}

/**
 * Fast deterministic 32-bit hash in the open interval (0, 1) keyed by
 * `(baseSeed, step, candidate)` so each candidate owns a fixed random draw
 * independent of option order or sibling cost changes.
 */
export function coupledUniform(baseSeed: string, step: number | string, candidate: number | string): number {
  let h = 2166136261 >>> 0
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619) >>> 0
    }
  }
  mix(baseSeed)
  h ^= 0xff
  h = Math.imul(h, 16777619) >>> 0
  mix(String(step))
  h ^= 0xfe
  h = Math.imul(h, 16777619) >>> 0
  mix(String(candidate))
  // Murmur3 fmix32 avalanche
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return (h + 0.5) / 4294967296
}

/**
 * Standard Gumbel(0, 1) draw `-ln(-ln(u))` keyed by `(baseSeed, step, candidate)`.
 * Used for exact-distribution Gumbel-Max Boltzmann sampling: picking
 * `argmin_k (cost_k - T * Gumbel_k)` (or `argmax_k (log(w_k) + Gumbel_k)`)
 * samples from the exact same categorical distribution as softmax while
 * preserving stability under smooth parameter edits (core base+edit coupling).
 */
export function coupledGumbel(baseSeed: string, step: number | string, candidate: number | string): number {
  const u = coupledUniform(baseSeed, step, candidate)
  return -Math.log(-Math.log(u))
}
