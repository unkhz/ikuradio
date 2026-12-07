// Browser-side vocal loudness analysis & mix engine for the Receiver.
//
// Singing voices are synthesized live in the browser via Chimera WASM (after
// live choir performance adjustments in `choir.js`), so mixing happens 100%
// here from the actual rendered PCM — never from stale pre-performance files.
//
// Design goals:
// - Measure perceived ear loudness (high-passed + 3.2 kHz ear-canal weighted
//   active voiced RMS) so ringy high-epilarynx/bright voices are heard as loud
//   as the human ear hears them, and rests/short phrases never distort level.
// - Preserve musical dynamics between quiet/intimate verses and big choruses
//   via an asymmetric soft-knee curve: loud/ringy takes are held close to the
//   bed (allowing only a modest temporary swell), while soft/intimate lines
//   receive gentle support so they stay audible without shouting.
// - Measure 3.3 kHz ring excess relative to 550 Hz vocal body so warm/neutral
//   singers pass completely uncolored while genuinely piercing voices get a
//   smooth, surgical presence trim.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const round1 = (x) => Math.round(x * 10) / 10
const round3 = (x) => Math.round(x * 1000) / 1000

/** Browser Receiver loudness targets for beds, synths, spoken lines, and legacy pre-take audio. */
export const voiceLoudness = -16.5
export const bedsUnder = 2.5
export const mostRaised = 12
export const ceiling = -1

/**
 * Computes playback gain for music beds, procedural synths, spoken lines, and
 * legacy pre-take recordings that carry EBU R128 `{ lufs, peak }`.
 * Music beds sit at -19.0 LUFS (`voiceLoudness - bedsUnder`) so the band
 * supports the choir warmly instead of hiding 6 LU underneath it.
 */
export function levelOf({ kind, gain, loudness }) {
  if (!loudness) return gain ?? 1
  const scaledTrack = kind === 'drone' || kind === 'pulse' || kind === 'drums' || kind === 'bass'
  if (scaledTrack && gain !== undefined && gain <= 0) return 0
  const wanted =
    kind === 'voice' || kind === 'spoken'
      ? voiceLoudness + 20 * Math.log10(Math.max(1e-4, gain ?? 1))
      : scaledTrack
        ? voiceLoudness - bedsUnder + 20 * Math.log10(Math.max(1e-4, gain ?? 1))
        : voiceLoudness - bedsUnder
  const raise = Math.min(mostRaised, wanted - loudness.lufs, ceiling - loudness.peak)
  return round3(10 ** (raise / 20))
}

/** RBJ Audio EQ Cookbook biquad coefficients normalized by a0: `[b0, b1, b2, a1, a2]`. */
function biquadCoeffs(type, fc, Q, gainDb, sr) {
  const w0 = (2 * Math.PI * fc) / sr
  const cos = Math.cos(w0)
  const sin = Math.sin(w0)
  const alpha = sin / (2 * Q)
  const A = 10 ** (gainDb / 40)
  let b0, b1, b2, a0, a1, a2
  if (type === 'highpass') {
    b0 = (1 + cos) / 2
    b1 = -(1 + cos)
    b2 = (1 + cos) / 2
    a0 = 1 + alpha
    a1 = -2 * cos
    a2 = 1 - alpha
  } else if (type === 'bandpass') {
    b0 = alpha
    b1 = 0
    b2 = -alpha
    a0 = 1 + alpha
    a1 = -2 * cos
    a2 = 1 - alpha
  } else {
    // peaking EQ
    b0 = 1 + alpha * A
    b1 = -2 * cos
    b2 = 1 - alpha * A
    a0 = 1 + alpha / A
    a1 = -2 * cos
    a2 = 1 - alpha / A
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}

/**
 * Single-pass, zero-buffer-copy acoustic measurement of a rendered vocal take.
 * Runs in ~0.5–1 ms inside `throat-worker.js` right after Chimera synthesis.
 *
 * Returns:
 * - `rawDb`: 75th-percentile active-frame broadband RMS (dBFS)
 * - `earDb`: 75th-percentile active-frame ear-weighted RMS (HP 150 Hz + 3.2 kHz +8 dB presence)
 * - `peakDb`: sample peak (dBFS)
 * - `ringDb`: 3.3 kHz ring band minus 550 Hz body band (dB); warm ~ -10, neutral ~ -8.8, piercing ~ -3
 */
export function measureVoice(samples, sampleRate = 48000) {
  const n = samples?.length ?? 0
  if (!n) return { rawDb: -60, earDb: -60, peakDb: -60, ringDb: -12 }

  const sr = Number.isFinite(sampleRate) && sampleRate > 8000 ? sampleRate : 48000
  const hp = biquadCoeffs('highpass', 150, 0.707, 0, sr)
  const earPk = biquadCoeffs('peaking', 3200, 0.8, 8.0, sr)
  const bodyBp = biquadCoeffs('bandpass', 550, 0.7, 0, sr)
  const ringBp = biquadCoeffs('bandpass', 3300, 1.1, 0, sr)

  const hop = Math.max(1, Math.round(sr * 0.05)) // 50 ms sub-blocks; 2 adjacent = 100 ms window
  const blocks = Math.floor(n / hop)

  let peak = 0
  if (blocks < 2) {
    let sum = 0
    for (let i = 0; i < n; i++) {
      const x = samples[i]
      const ax = x < 0 ? -x : x
      if (ax > peak) peak = ax
      sum += x * x
    }
    const db = round1(10 * Math.log10(Math.max(1e-12, sum / n)))
    return {
      rawDb: db,
      earDb: db,
      peakDb: round1(20 * Math.log10(Math.max(1e-6, peak))),
      ringDb: -10,
    }
  }

  const rawE = new Float64Array(blocks)
  const earE = new Float64Array(blocks)
  const bodyE = new Float64Array(blocks)
  const ringE = new Float64Array(blocks)

  let hx1 = 0, hx2 = 0, hy1 = 0, hy2 = 0
  let px1 = 0, px2 = 0, py1 = 0, py2 = 0
  let bx1 = 0, bx2 = 0, by1 = 0, by2 = 0
  let rx1 = 0, rx2 = 0, ry1 = 0, ry2 = 0

  for (let b = 0; b < blocks; b++) {
    const start = b * hop
    const end = start + hop
    let sRaw = 0
    let sEar = 0
    let sBody = 0
    let sRing = 0
    for (let i = start; i < end; i++) {
      const x = samples[i]
      const ax = x < 0 ? -x : x
      if (ax > peak) peak = ax
      sRaw += x * x

      const hy = hp[0] * x + hp[1] * hx1 + hp[2] * hx2 - hp[3] * hy1 - hp[4] * hy2
      hx2 = hx1; hx1 = x; hy2 = hy1; hy1 = hy

      const py = earPk[0] * hy + earPk[1] * px1 + earPk[2] * px2 - earPk[3] * py1 - earPk[4] * py2
      px2 = px1; px1 = hy; py2 = py1; py1 = py
      sEar += py * py

      const by = bodyBp[0] * x + bodyBp[1] * bx1 + bodyBp[2] * bx2 - bodyBp[3] * by1 - bodyBp[4] * by2
      bx2 = bx1; bx1 = x; by2 = by1; by1 = by
      sBody += by * by

      const ry = ringBp[0] * x + ringBp[1] * rx1 + ringBp[2] * rx2 - ringBp[3] * ry1 - ringBp[4] * ry2
      rx2 = rx1; rx1 = x; ry2 = ry1; ry1 = ry
      sRing += ry * ry
    }
    rawE[b] = sRaw
    earE[b] = sEar
    bodyE[b] = sBody
    ringE[b] = sRing
  }

  const win = hop * 2
  const pct75 = (arr, gate) => {
    const g2 = gate * gate
    const vals = []
    for (let b = 0; b + 1 < blocks; b++) {
      const ms = (arr[b] + arr[b + 1]) / win
      if (ms > g2) vals.push(10 * Math.log10(ms))
    }
    if (!vals.length) return -60
    vals.sort((a, b) => a - b)
    return vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.75))]
  }

  const rawDb = pct75(rawE, 0.004)
  const earDb = pct75(earE, 0.004)
  const bodyDb = pct75(bodyE, 0.001)
  const ringBandDb = pct75(ringE, 0.001)
  const peakDb = 20 * Math.log10(Math.max(1e-6, peak))

  return {
    rawDb: round1(rawDb),
    earDb: round1(earDb),
    peakDb: round1(peakDb),
    ringDb: round1(ringBandDb - bodyDb),
  }
}

/**
 * Calibrated reference points for Chimera vocal takes against -19.0 LUFS beds:
 * - Nominal full-voice Chimera render measures ~ -9.5 dB active ear-weighted RMS.
 * - Target in-mix lead active ear-weighted RMS is -13.5 dB (~ -17.0 LUFS integrated,
 *   sitting +1.5 to +2.0 LU cleanly on top of the -19.0 LUFS music bed).
 */
export const NOMINAL_EAR_DB = -9.5
export const TARGET_EAR_DB = -13.5
export const RING_THRESHOLD_DB = -8.0

/**
 * Computes browser playback gain and optional adaptive de-ringing EQ for one
 * rendered vocal take, preserving quiet-vs-loud musical dynamics while preventing
 * any singer from overpowering the music.
 */
export function voiceMix(metrics, { gain = 1, liveScale = 1, voice = 0, body = 'female' } = {}) {
  if (!metrics || !Number.isFinite(metrics.earDb) || metrics.earDb <= -58) {
    const fallback = clamp((gain ?? 1) * (liveScale ?? 1) * 0.65, 0, 2)
    return { mult: round3(fallback), gainDb: round1(20 * Math.log10(Math.max(1e-4, fallback))), ringCutDb: 0, ringFreq: 3250, ringQ: 1.35 }
  }

  const baseDb = TARGET_EAR_DB - NOMINAL_EAR_DB // -4.0 dB
  const excess = metrics.earDb - NOMINAL_EAR_DB
  // Asymmetric soft-knee leveling:
  // - Hotter/ringier takes are tamed 85% back toward target so a singer can swell
  //   by ~0.5–1.2 dB dynamically without ever jumping out on top of the band.
  // - Softer/intimate lines get 55% gentle support (capped at +6 dB) so quiet
  //   verses remain audibly intimate (~2–3 dB softer) while never disappearing.
  const levelDb = excess >= 0
    ? baseDb - 0.85 * excess
    : baseDb + Math.min(6.0, -0.55 * excess)

  const roleDb = 20 * Math.log10(Math.max(0.05, gain ?? 1))
  // Keep live phrase breathing subtle and musical
  const liveDb = clamp(20 * Math.log10(Math.max(0.5, liveScale ?? 1)), -1.6, 1.4)
  // Keep individual voice peaks under -2.5 dBFS so stacked choir + bed stays clean
  const maxForPeak = -2.5 - (Number.isFinite(metrics.peakDb) ? metrics.peakDb : -2.5)
  const totalDb = Math.min(maxForPeak, levelDb + roleDb + liveDb)

  // Adaptive de-ringing: warm/neutral voices (<= -8.0 dB) pass 100% untouched.
  // Bright/ringy singers get a smooth peaking cut proportional to measured 3.3 kHz excess.
  // Backing harmonies get a subtle -1.4 dB presence tuck so they sit silkily behind the lead.
  const ringOver = Math.max(0, (metrics.ringDb ?? -10) - RING_THRESHOLD_DB)
  let cutDb = -Math.min(4.5, ringOver * 0.7)
  if (voice > 0) cutDb = Math.max(-5.0, cutDb - 1.4)
  if (cutDb > -0.35) cutDb = 0

  return {
    mult: round3(10 ** (totalDb / 20)),
    gainDb: round1(totalDb),
    ringCutDb: round1(cutDb),
    ringFreq: body === 'child' ? 3550 : 3250,
    ringQ: 1.35,
  }
}
