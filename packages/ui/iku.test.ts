import { describe, expect, it } from 'bun:test'
import { formatRackReadouts, normToValue, valueToNorm } from './public/iku.js'

describe('iku knob effect rack (iku.js)', () => {
  it('formats live rack readouts cleanly at factory defaults and bypassed states', () => {
    const defaults = {
      voiceOn: true,
      voiceDb: 0,
      bandDb: 0,
      glueOn: true,
      glueDrive: 0.45,
      echoOn: true,
      echoMix: 0.2,
      echoShapeOn: true,
      echoWarmth: 0.55,
      limiterOn: true,
      limiterCeiling: -6,
    }
    const r = formatRackReadouts(defaults)
    expect(r.voice).toBe('0.0 dB · band 0.0 dB')
    expect(r.glue).toBe('-17 dB · 3.5:1')
    expect(r.echo).toBe('0.5s · 20%')
    expect(r.echoShape).toBe('lp 2.2k · -5.0 dB')
    expect(r.limiter).toBe('-6 dB · 12:1')

    const bypassed = formatRackReadouts({ ...defaults, voiceOn: false, glueOn: false, echoOn: false, limiterOn: false })
    expect(bypassed.voice).toContain('muted')
    expect(bypassed.glue).toBe('bypass')
    expect(bypassed.echo).toBe('bypass')
    expect(bypassed.echoShape).toBe('idle')
    expect(bypassed.limiter).toBe('bypass')
  })

  it('maps rotary knob values cleanly between normalized [0..1] and stepped parameter ranges', () => {
    expect(normToValue(0, -12, 6, 0.5)).toBe(-12)
    expect(normToValue(1, -12, 6, 0.5)).toBe(6)
    expect(normToValue(0.5, -12, 6, 0.5)).toBe(-3)
    expect(valueToNorm(-3, -12, 6)).toBeCloseTo(0.5, 4)
    expect(normToValue(1.5, 0, 1, 0.05)).toBe(1)
    expect(normToValue(-0.5, 0, 1, 0.05)).toBe(0)
  })
})
