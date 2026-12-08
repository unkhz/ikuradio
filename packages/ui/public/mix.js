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
export const bedsUnder = 2.0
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
  // Broad ISO 226 presence weighting spanning 1.2–5.0 kHz (catches both 2 kHz shout & 3.3 kHz ring)
  const earPk = biquadCoeffs('peaking', 2500, 0.55, 7.5, sr)
  const bodyBp = biquadCoeffs('bandpass', 500, 0.7, 0, sr)
  const ringBp = biquadCoeffs('bandpass', 2800, 0.85, 0, sr)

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
 * Calibrated directly against real music beds measured through `measureVoice`:
 * - Music beds at -18.5 LUFS (`voiceLoudness - bedsUnder`) consistently measure
 *   `earDb ≈ -17.3 dB` across ambient and pop genres.
 * - Nominal full-voice Chimera takes measure `earDb ≈ -8.5 dB` under the broad
 *   2.5 kHz presence weighting.
 * - Targeting `-15.7 dB` ear-active seats a normal lead ~+1.5 dB cleanly on the
 *   bed while keeping loud/ringy voices from overpowering it and letting soft
 *   lines stay 2–3.5 dB more intimate.
 */
export const NOMINAL_EAR_DB = -8.5
export const TARGET_EAR_DB = -15.7
export const RING_THRESHOLD_DB = -6.5

/**
 * Computes browser playback gain for one rendered vocal take (zero EQ — tonal
 * warmth is controlled at the Chimera source via `safeThroat()`), preserving
 * quiet-vs-loud musical dynamics while preventing any singer from overpowering
 * the music.
 */
export function voiceMix(metrics, { gain = 1, liveScale = 1 } = {}) {
  if (!metrics || !Number.isFinite(metrics.earDb) || metrics.earDb <= -58) {
    const fallback = clamp((gain ?? 1) * (liveScale ?? 1) * 0.5, 0, 1.5)
    return { mult: round3(fallback), gainDb: round1(20 * Math.log10(Math.max(1e-4, fallback))) }
  }

  const baseDb = TARGET_EAR_DB - NOMINAL_EAR_DB // -7.2 dB
  const excess = metrics.earDb - NOMINAL_EAR_DB
  // Asymmetric soft-knee leveling:
  // - Hotter takes are tamed 90% back toward target so a singer can swell
  //   by ~0.4–1.0 dB dynamically without ever jumping out on top of the band.
  // - Softer/intimate lines get 60% gentle support (capped at +7.5 dB) so quiet
  //   verses stay audibly intimate (~2.5–3.5 dB softer) without disappearing.
  const levelDb = excess >= 0
    ? baseDb - 0.9 * excess
    : baseDb + Math.min(7.5, -0.6 * excess)

  const roleDb = 20 * Math.log10(Math.max(0.05, gain ?? 1))
  // Keep live phrase breathing subtle and musical (never pushing a hot singer too far up)
  const liveDb = clamp(20 * Math.log10(Math.max(0.5, liveScale ?? 1)), -1.4, 0.9)
  // Keep individual voice peaks under -3.0 dBFS so stacked choir + bed stays clean
  const maxForPeak = -3.0 - (Number.isFinite(metrics.peakDb) ? metrics.peakDb : -2.5)
  const totalDb = Math.min(maxForPeak, levelDb + roleDb + liveDb)

  return {
    mult: round3(10 ** (totalDb / 20)),
    gainDb: round1(totalDb),
  }
}

/** Minimum end-of-buffer fade-out (seconds) so no sound is ever cut mid-wave. */
export const MIN_FADE_OUT = 0.12

/** Default smooth fade-out (seconds) for music beds and synths without an explicit tail. */
export const DEFAULT_BED_FADE_OUT = 2.0

/**
 * Computes a guaranteed snap-free fade-in / fade-out schedule for a bed or synth
 * buffer (`bed`, `drone`, `pulse`, `drums`, `bass`).
 *
 * Always guarantees `fades < ends <= when + bufferDuration` with at least
 * `minFade` (clamped for very short buffers) before the buffer finishes — even
 * when `bufferDuration` is shorter than `recording.seconds + recording.fade`.
 */
export function bedEnvelope({
  when,
  bufferDuration,
  seconds,
  fade,
  fadeIn = 0,
  now,
  defaultFade = DEFAULT_BED_FADE_OUT,
  minFade = MIN_FADE_OUT,
}) {
  const dur = Math.max(0, bufferDuration ?? 0)
  const bufEnd = when + dur
  if (dur <= 0 || bufEnd <= now) return null

  const safeMinFade = Math.min(minFade, dur * 0.45)
  const hasExplicit = typeof fade === 'number' && fade > 0 && seconds !== undefined
  const desiredFade = hasExplicit ? Math.max(fade, safeMinFade) : Math.min(defaultFade, dur * 0.45)
  const desiredFades = hasExplicit ? when + seconds : bufEnd - desiredFade
  const ends = Math.min(bufEnd, desiredFades + desiredFade)
  if (ends <= now) return null

  // If the decoded file ends sooner than `seconds + fade` (or even before `seconds`),
  // pull the fade-out start back so the buffer smoothly reaches 0 before ending.
  const maxUsableFade = Math.max(safeMinFade, Math.min(desiredFade, defaultFade, dur * 0.45))
  const fades =
    desiredFades <= ends - safeMinFade
      ? Math.max(when, desiredFades)
      : Math.max(when, ends - Math.min(maxUsableFade, ends - when))
  const effectiveFade = Math.max(1e-3, ends - fades)

  const reqFadeIn = fadeIn > 0 ? fadeIn : 0
  const risenAt = Math.min(when + reqFadeIn, fades)
  const hasFadeIn = reqFadeIn > 0 && fades > now && risenAt > now

  return {
    hasFadeIn,
    fadeIn: reqFadeIn,
    risenAt,
    fades,
    ends,
    fade: effectiveFade,
    stopAt: Math.max(now, ends) + 0.05,
  }
}

/**
 * Computes a guaranteed snap-free fade-in and end-of-buffer de-click fade-out
 * for a voice, spoken, or DJ buffer (`voice`, `spoken`, `said`).
 */
export function voiceEnvelope({ when, bufferDuration, fadeIn = 0, now, fadeOut = MIN_FADE_OUT }) {
  const dur = Math.max(0, bufferDuration ?? 0)
  const ends = when + dur
  if (dur <= 0 || ends <= now) return null

  const outDur = Math.min(fadeOut, dur * 0.25)
  const fades = Math.max(when, ends - outDur)
  const reqFadeIn = fadeIn > 0 ? fadeIn : 0
  const risenAt = Math.min(when + reqFadeIn, fades)
  const hasFadeIn = reqFadeIn > 0 && fades > now && risenAt > now

  return {
    hasFadeIn,
    fadeIn: reqFadeIn,
    risenAt,
    fades,
    ends,
    fade: Math.max(1e-3, ends - fades),
    stopAt: Math.max(now, ends) + 0.05,
  }
}

/**
 * How many seconds past `session.seconds` a Song's final bed/synth fade-outs
 * and reverb/echo tails ring out naturally before silence.
 */
export function songTailSeconds(session) {
  if (!session) return 0
  const base = Number.isFinite(session.seconds) ? session.seconds : 0
  let maxEnd = base
  let hasSpace = false
  for (const r of session.recordings ?? []) {
    if (!r) continue
    const end = (r.at ?? 0) + (r.seconds ?? 0) + (r.fade ?? 0)
    if (end > maxEnd) maxEnd = end
    if ((r.mix?.reverb ?? 0) > 0 || (r.mix?.echo ?? 0) > 0) hasSpace = true
  }
  const recordingTail = Math.max(0, maxEnd - base)
  const extraSpace = hasSpace ? 1.2 : 0.25
  const minTail = hasSpace ? 2.0 : 0.4
  return round3(clamp(Math.max(recordingTail + extraSpace, minTail), 0, 10))
}
