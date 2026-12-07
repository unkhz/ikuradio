import { describe, expect, it } from 'bun:test'
import { levelOf, measureVoice, voiceMix } from './public/mix.js'

const SR = 48000

/** Generates a mono sine tone with optional leading/trailing silence. */
function tone(freq: number, amp: number, durSec: number, silenceAfterSec = 0) {
  const nActive = Math.round(durSec * SR)
  const nTotal = Math.round((durSec + silenceAfterSec) * SR)
  const buf = new Float32Array(nTotal)
  for (let i = 0; i < nActive; i++) {
    buf[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR)
  }
  return buf
}

describe('browser vocal mixer (mix.js)', () => {
  it('hears 3.3 kHz ringy tones as louder and ringier than equal-amplitude 550 Hz warm tones', () => {
    const warm = measureVoice(tone(550, 0.25, 1.0), SR)
    const ringy = measureVoice(tone(3300, 0.25, 1.0), SR)

    expect(ringy.earDb).toBeGreaterThan(warm.earDb + 5)
    expect(ringy.ringDb).toBeGreaterThan(warm.ringDb + 10)
    expect(Math.abs(warm.rawDb - ringy.rawDb)).toBeLessThan(0.5)
  })

  it('ignores trailing rests so short phrases are not artificially boosted', () => {
    const continuous = measureVoice(tone(600, 0.2, 2.0, 0), SR)
    const withLongRest = measureVoice(tone(600, 0.2, 1.0, 3.0), SR)

    expect(Math.abs(continuous.earDb - withLongRest.earDb)).toBeLessThan(0.5)
  })

  it('preserves quiet-vs-loud dynamics while preventing loud or ringy singers from overpowering the bed', () => {
    const softVerse = voiceMix({ rawDb: -17, earDb: -16.5, peakDb: -4.3, ringDb: -10.8 })
    const normalChorus = voiceMix({ rawDb: -10.5, earDb: -9.5, peakDb: -2.5, ringDb: -10.0 })
    const piercingBelt = voiceMix({ rawDb: -9.8, earDb: -6.5, peakDb: -2.5, ringDb: -3.1 })

    const softOut = -16.5 + softVerse.gainDb
    const normalOut = -9.5 + normalChorus.gainDb
    const piercingOut = -6.5 + piercingBelt.gainDb

    // Soft verse stays genuinely intimate (2–4 dB quieter than normal chorus)
    expect(normalOut - softOut).toBeGreaterThan(2.0)
    expect(normalOut - softOut).toBeLessThan(4.5)

    // Piercing belt is held close to normal chorus (at most ~1 dB temporary dynamic lift)
    expect(piercingOut - normalOut).toBeGreaterThanOrEqual(0)
    expect(piercingOut - normalOut).toBeLessThan(1.2)

    // Warm voices pass completely uncolored; piercing voices receive adaptive de-ringing
    expect(softVerse.ringCutDb).toBe(0)
    expect(normalChorus.ringCutDb).toBe(0)
    expect(piercingBelt.ringCutDb).toBeLessThan(-2.5)
  })

  it('tucks backing harmonies subtly behind lead and shifts ring frequency up for child bodies', () => {
    const lead = voiceMix({ rawDb: -9.5, earDb: -8.0, peakDb: -2.5, ringDb: -5.5 }, { gain: 0.75, voice: 0, body: 'female' })
    const harmony = voiceMix({ rawDb: -9.5, earDb: -8.0, peakDb: -2.5, ringDb: -5.5 }, { gain: 0.413, voice: 1, body: 'child' })

    expect(harmony.mult).toBeLessThan(lead.mult)
    expect(harmony.ringCutDb).toBeLessThan(lead.ringCutDb)
    expect(lead.ringFreq).toBe(3250)
    expect(harmony.ringFreq).toBe(3550)
  })

  it('sits music beds closer under the choir (-19.0 LUFS instead of -22 LUFS)', () => {
    const bedGain = levelOf({ kind: 'bed', gain: 0.45, loudness: { lufs: -12, peak: -1 } })
    const bedDb = 20 * Math.log10(bedGain)
    expect(bedDb).toBeCloseTo(-7.0, 1) // -12 -> -19.0 LUFS
  })
})
