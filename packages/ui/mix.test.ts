import { describe, expect, it } from 'bun:test'
import { bedEnvelope, DEFAULT_BED_FADE_OUT, levelOf, measureVoice, MIN_FADE_OUT, songTailSeconds, voiceEnvelope, voiceMix } from './public/mix.js'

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
  it('hears 2–3.3 kHz shout/ringy tones as louder and ringier than equal-amplitude 500 Hz warm tones', () => {
    const warm = measureVoice(tone(500, 0.25, 1.0), SR)
    const shout = measureVoice(tone(2200, 0.25, 1.0), SR)
    const ringy = measureVoice(tone(3300, 0.25, 1.0), SR)

    expect(shout.earDb).toBeGreaterThan(warm.earDb + 5)
    expect(ringy.earDb).toBeGreaterThan(warm.earDb + 5)
    expect(shout.ringDb).toBeGreaterThan(warm.ringDb + 10)
    expect(ringy.ringDb).toBeGreaterThan(warm.ringDb + 10)
    expect(Math.abs(warm.rawDb - ringy.rawDb)).toBeLessThan(0.5)
  })

  it('ignores trailing rests so short phrases are not artificially boosted', () => {
    const continuous = measureVoice(tone(600, 0.2, 2.0, 0), SR)
    const withLongRest = measureVoice(tone(600, 0.2, 1.0, 3.0), SR)

    expect(Math.abs(continuous.earDb - withLongRest.earDb)).toBeLessThan(0.5)
  })

  it('preserves quiet-vs-loud dynamics while preventing loud or ringy singers from overpowering the bed', () => {
    const softVerse = voiceMix({ rawDb: -18, earDb: -17.5, peakDb: -4.3, ringDb: -12.0 })
    const normalChorus = voiceMix({ rawDb: -10.5, earDb: -8.5, peakDb: -2.5, ringDb: -8.0 })
    const piercingBelt = voiceMix({ rawDb: -11.2, earDb: -6.0, peakDb: -2.5, ringDb: 2.1 })

    const softOut = -17.5 + softVerse.gainDb
    const normalOut = -8.5 + normalChorus.gainDb
    const piercingOut = -6.0 + piercingBelt.gainDb

    // Soft verse stays genuinely intimate (2–4.5 dB quieter than normal chorus)
    expect(normalOut - softOut).toBeGreaterThan(2.0)
    expect(normalOut - softOut).toBeLessThan(4.5)

    // Piercing belt is held close to normal chorus (at most ~1 dB temporary dynamic lift)
    expect(piercingOut - normalOut).toBeGreaterThanOrEqual(0)
    expect(piercingOut - normalOut).toBeLessThan(1.0)

    // Normal/piercing voices stay close to -17.3 dB bed earDb (never towering +4–6 dB above it)
    expect(piercingOut).toBeLessThan(-14.5)
  })

  it('scales backing harmonies beneath lead strictly via gain without EQ', () => {
    const lead = voiceMix({ rawDb: -9.5, earDb: -7.5, peakDb: -2.5, ringDb: -3.5 }, { gain: 0.75 })
    const harmony = voiceMix({ rawDb: -9.5, earDb: -7.5, peakDb: -2.5, ringDb: -3.5 }, { gain: 0.413 })

    expect(harmony.mult).toBeLessThan(lead.mult)
    expect('ringCutDb' in lead).toBe(false)
  })

  it('sits music beds closer under the choir (-18.5 LUFS instead of -22 LUFS)', () => {
    const bedGain = levelOf({ kind: 'bed', gain: 0.45, loudness: { lufs: -12, peak: -1 } })
    const bedDb = 20 * Math.log10(bedGain)
    expect(bedDb).toBeCloseTo(-6.5, 1) // -12 -> -18.5 LUFS
  })

  it('fades beds cleanly to 0 before buffer end even when buffer is shorter than seconds or has no explicit fade', () => {
    // Normal bed with explicit 5s tail
    const normal = bedEnvelope({ when: 10, bufferDuration: 30.1, seconds: 25.1, fade: 5, now: 10 })!
    expect(normal.fades).toBeCloseTo(35.1, 3)
    expect(normal.ends).toBeCloseTo(40.1, 3)
    expect(normal.fade).toBeCloseTo(5.0, 3)

    // Truncated bed where file ends BEFORE recording.seconds (previously snapped at full gain!)
    const truncated = bedEnvelope({ when: 10, bufferDuration: 25.0, seconds: 25.116, fade: 5, now: 10 })!
    expect(truncated.ends).toBeCloseTo(35.0, 3)
    expect(truncated.fades).toBeLessThan(truncated.ends - MIN_FADE_OUT)
    expect(truncated.fade).toBeCloseTo(DEFAULT_BED_FADE_OUT, 2)

    // Bed with no explicit fade gets a lush 2.0s release
    const plain = bedEnvelope({ when: 0, bufferDuration: 24, seconds: 24, fade: 0, now: 0 })!
    expect(plain.ends).toBeCloseTo(24, 3)
    expect(plain.fades).toBeCloseTo(24 - DEFAULT_BED_FADE_OUT, 3)
  })

  it('adds a >= 100ms end-of-buffer de-click fade to voices and speech', () => {
    const env = voiceEnvelope({ when: 5, bufferDuration: 4.0, fadeIn: 0, now: 5 })!
    expect(env.ends).toBeCloseTo(9.0, 3)
    expect(env.ends - env.fades).toBeGreaterThanOrEqual(0.1)
    expect(env.stopAt).toBeGreaterThan(env.ends)
  })

  it('computes natural Song outro tail duration including bed fade-outs and reverb decay', () => {
    const withTail = songTailSeconds({
      seconds: 181.7,
      recordings: [
        { at: 156.6, seconds: 25.1, fade: 5.0, mix: { reverb: 0.4 } },
      ],
    })
    expect(withTail).toBeGreaterThanOrEqual(6.0)
    expect(withTail).toBeLessThanOrEqual(10.0)

    const dryNoTail = songTailSeconds({
      seconds: 180,
      recordings: [{ at: 150, seconds: 30 }],
    })
    expect(dryNoTail).toBeGreaterThanOrEqual(0.4)
  })
})
