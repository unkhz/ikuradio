import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = readFileSync(fileURLToPath(new URL('./public/index.js', import.meta.url)), 'utf8')
const match = src.match(/function foreverBackoffMs\([\s\S]*?\n\}/)
if (!match) throw new Error('foreverBackoffMs not found in packages/ui/public/index.js')
const foreverBackoffMs = new Function(`${match[0]}; return foreverBackoffMs`)() as (opts?: {
  attempt?: number
  waitingSong?: string
  revealed?: string
  random?: () => number
}) => number

describe('foreverBackoffMs', () => {
  const mid = () => 0.5 // exact 1.0x multiplier (no jitter offset)

  it('backs off exponentially from 15s up to 1h for moderate gaps and 6h for distant milestones', () => {
    expect(foreverBackoffMs({ attempt: 0, waitingSong: '6859', revealed: '6800', random: mid })).toBe(15_000)
    expect(foreverBackoffMs({ attempt: 1, waitingSong: '6859', revealed: '6800', random: mid })).toBe(30_000)
    expect(foreverBackoffMs({ attempt: 2, waitingSong: '6859', revealed: '6800', random: mid })).toBe(60_000)
    expect(foreverBackoffMs({ attempt: 8, waitingSong: '6859', revealed: '6800', random: mid })).toBe(60 * 60_000)

    // Distant milestone (e.g. Song 10,000 or 10^18): backs off all the way to 6 hours
    expect(foreverBackoffMs({ attempt: 12, waitingSong: '10000', revealed: '6788', random: mid })).toBe(6 * 60 * 60_000)
    expect(foreverBackoffMs({ attempt: 15, waitingSong: '1000000000000000000', revealed: '6788', random: mid })).toBe(
      6 * 60 * 60_000,
    )
  })

  it('tightens back to 30s max when within 2 Songs and wakes immediately once revealed >= waitingSong', () => {
    expect(foreverBackoffMs({ attempt: 10, waitingSong: '6859', revealed: '6857', random: mid })).toBe(30_000)
    expect(foreverBackoffMs({ attempt: 10, waitingSong: '6859', revealed: '6859', random: mid })).toBe(1000)
    expect(foreverBackoffMs({ attempt: 10, waitingSong: '6859', revealed: '6860', random: mid })).toBe(1000)
  })

  it('applies ±20% jitter to prevent synchronized thundering herds', () => {
    const low = foreverBackoffMs({ attempt: 2, waitingSong: '10000', revealed: '6788', random: () => 0 })
    const high = foreverBackoffMs({ attempt: 2, waitingSong: '10000', revealed: '6788', random: () => 1 })
    expect(low).toBe(48_000)
    expect(high).toBe(72_000)
  })
})
