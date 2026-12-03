import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Extract the exact `createClock` function from packages/ui/public/index.js so tests
// exercise the real production browser code without adding an extra HTTP request.
const src = readFileSync(fileURLToPath(new URL('./public/index.js', import.meta.url)), 'utf8')
const match = src.match(/function createClock\([\s\S]*?\n\}/)
if (!match) throw new Error('createClock not found in packages/ui/public/index.js')
const createClock = new Function('here', `${match[0]}; return createClock`)() as (opts?: {
  maxCleanRtt?: number
  maxSampleAge?: number
  staleRtt?: number
}) => {
  now: (at?: number) => number
  offset: () => number
  targetOffset: () => number
  best: () => { rtt: number; offset: number; at: number } | undefined
  record: (sent: number, got: number, serverNow: number, playing?: boolean) => number
  sync: (playing?: boolean) => number
}

describe('continuity-first Tactus clock', () => {
  it('locks onto clean low-RTT samples and ignores slow asymmetric network stalls', () => {
    const clock = createClock()
    // Clean 60ms RTT poll: true offset = +500ms
    clock.record(1000, 1060, 1530, false)
    expect(clock.offset()).toBe(500)

    // 20 consecutive slow Cloudflare stalls (4s–18s asymmetric RTTs) must NEVER evict the 60ms lock
    for (let i = 0; i < 20; i++) {
      const sent = 10_000 + i * 5000
      const got = sent + 4000 + i * 700
      // Asymmetric delay skews naive midpoint offset by +3000ms
      clock.record(sent, got, sent + 500 + 50, true)
      expect(clock.offset()).toBe(500)
      expect(clock.best()!.rtt).toBe(60)
    }
  })

  it('never jumps offset mid-song even when a cleaner sample arrives, then snaps cleanly between songs', () => {
    const clock = createClock()
    // Page opened during an outage: initial poll takes 4000ms with +1200ms skewed offset
    clock.record(1000, 5000, 4200, false)
    expect(clock.offset()).toBe(1200)

    // Song begins playing; a clean 80ms poll arrives showing true offset is +500ms
    clock.record(10_000, 10_080, 10_540, true)
    expect(clock.targetOffset()).toBe(500)
    // Active offset stays frozen at 1200ms while the song is playing so vocals never jump off-beat
    expect(clock.offset()).toBe(1200)
    expect(clock.sync(true)).toBe(1200)

    // Song ends: between songs, sync() snaps cleanly to the true 500ms offset
    expect(clock.sync(false)).toBe(500)
    expect(clock.offset()).toBe(500)
  })

  it('refreshes a stale sample after 10+ minutes when a fast poll arrives, applied only between songs', () => {
    const clock = createClock({ maxSampleAge: 600_000, staleRtt: 500 })
    clock.record(1000, 1040, 1520, false)
    expect(clock.offset()).toBe(500)

    // 11 minutes later, a fast 120ms poll sees 15ms oscillator drift while a song is playing
    const t = 1000 + 660_000
    clock.record(t, t + 120, t + 60 + 515, true)
    expect(clock.targetOffset()).toBe(515)
    expect(clock.offset()).toBe(500)
    expect(clock.sync(false)).toBe(515)
  })
})
