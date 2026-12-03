// Live choir performance engine for the Receiver (browser Workers & CLI).
//
// Rather than replaying a frozen script identically every time, each playback
// instance plans a fresh live performance for the choir: subtle tuning drift
// and leap imperfections, microtonal pitch bends (scoops, mid-vowel dips,
// fall-offs), continuous microtonal melisma arcs on long sustained vowels,
// behind-the-beat pocket & phrase rubato, per-singer onset stagger, and
// performance-only vocal effort/dynamic variations.
//
// Physical singer traits (`body` vocal-tract anatomy) and musical structure
// (bar lengths, lyrics, nominal melody) are never altered. Lead and harmony
// voices on the same line share a phrase-contour seed so scoops, sighs, and
// microtonal arcs move together musically instead of clashing.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const round2 = (x) => Math.round(x * 100) / 100
const round3 = (x) => Math.round(x * 1000) / 1000
const round4 = (x) => Math.round(x * 10000) / 10000

/** Fast deterministic PRNG (FNV-1a hash → xorshift32). */
export function prng(seed) {
  let h = 2166136261
  const text = String(seed)
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  let s = h >>> 0 || 0x9e3779b9
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

const between = (rand, lo, hi) => lo + (hi - lo) * rand()

/** Fresh per-playback performance seed (different in every tab / replay). */
export function freshSeed() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const words = new Uint32Array(2)
    crypto.getRandomValues(words)
    return `${words[0].toString(36)}-${words[1].toString(36)}`
  }
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`
}

/** Unique key for one sung vocal occurrence so repeated chorus lines are performed fresh. */
export function takeOccurrenceKey(recording) {
  return `${recording.id}@${Math.round((recording.at ?? 0) * 1000)}`
}

const BLUESY_RE = /\b(blues|soul|jazz|gospel|folk|americana|country|funk|grunge|rock|indie|ballad|torch|lounge|noir|r&b|rnb|motown|swamp|delta|desert)\b/i
const GENTLE_RE = /\b(ambient|lullaby|choral|hymn|sacred|carol|winter|snow|joulu|jouluyö|lumihiutale|kynttilä|hiljai|ethereal|minimal|drone)\b/i
const MODAL_BLUES = new Set(['dorian', 'aeolian', 'mixolydian', 'phrygian', 'harmonic'])

/** Infers tasteful live-performance intensity and microtonal bluesiness from Session metadata. */
export function songStyleOf(session) {
  const perspectives = session?.perspectives ?? []
  const slugs = new Set(perspectives.map((p) => p.slug ?? p.title ?? '').map((s) => String(s).toLowerCase()))
  let intensity = 1.0
  if (slugs.has('humanness-glassy') || [...slugs].some((s) => s.includes('glassy'))) intensity = 0.45
  else if (slugs.has('humanness-loose') || [...slugs].some((s) => s.includes('loose'))) intensity = 1.4

  const text = `${(session?.mood ?? []).join(' ')} ${session?.sound ?? ''}`
  const isFinnish = (session?.recordings ?? []).some((r) => r.take?.lang === 'fi')
  const mode = String(session?.mode ?? '').toLowerCase()

  let bluesiness = MODAL_BLUES.has(mode) ? 0.52 : 0.28
  if (BLUESY_RE.test(text)) bluesiness = Math.min(1.0, bluesiness + 0.35)
  if (GENTLE_RE.test(text) || isFinnish) {
    bluesiness = Math.min(bluesiness, 0.32)
    intensity *= 0.82
  }
  return {
    intensity: round3(clamp(intensity, 0.35, 1.5)),
    bluesiness: round3(clamp(bluesiness, 0.15, 1.0)),
    isFinnish,
  }
}

/**
 * Pre-plans a live choir performance for an entire Session in the browser.
 * Coordinates lead and harmony singers on each line while giving every singer,
 * every phrase, and every repeated chorus occurrence fresh human variation.
 */
export function planChoirPerformance(session, seed = freshSeed(), { live = true } = {}) {
  const plans = new Map()
  if (!live || !session?.recordings?.length) return plans

  const style = songStyleOf(session)
  const { intensity, bluesiness } = style
  const choirRand = prng(`choir:${seed}`)

  // Per-singer performance temperament for this playthrough (never touches physical `body`)
  const singerCount = Math.max(1, session.singers?.length ?? 3)
  const singers = Array.from({ length: singerCount }, (_, v) => {
    const isLead = v === 0
    return {
      // slight tuning personality for this performance (-3.5..+3.5c)
      tuningBias: between(choirRand, -3.5, 3.5) * intensity * (isLead ? 1 : 0.8),
      // natural pocket feel: lead sits near the beat, harmonies subtly behind
      pocketBias: (isLead ? between(choirRand, -0.006, 0.016) : between(choirRand, 0.004, 0.022)) * intensity,
      gainBias: between(choirRand, -0.05, 0.05) * Math.min(1.2, intensity),
      pressureBias: between(choirRand, -0.35, 0.35) * intensity,
      tensionBias: between(choirRand, -0.02, 0.02) * intensity,
      breathBias: between(choirRand, -0.02, 0.02) * intensity,
      brightBias: between(choirRand, -0.035, 0.035) * intensity,
      vibratoBias: between(choirRand, 0.88, 1.14),
      vibratoRateBias: between(choirRand, -0.22, 0.22) * intensity,
      glideBias: between(choirRand, 0.88, 1.16),
    }
  })

  // Group simultaneous voices singing the same line (within 150ms of each other)
  const linePlans = new Map()
  const lineKeyOf = (at) => Math.round((at ?? 0) * 6) // ~167ms buckets keep simultaneous voices grouped

  for (const recording of session.recordings) {
    if (!recording.take) continue
    const key = takeOccurrenceKey(recording)
    const voice = recording.voice ?? 0
    const isLead = voice === 0
    const lk = lineKeyOf(recording.at)

    let lp = linePlans.get(lk)
    if (!lp) {
      const lr = prng(`line:${seed}:${lk}`)
      lp = {
        phraseSeed: `${seed}:phrase:${lk}`,
        // subtle laid-back / pushing phrase pocket (-10ms..+28ms)
        phraseLagSec: between(lr, -0.01, 0.028) * intensity,
        // subtle musical dynamic breathing across lines (±1.0 dB)
        phraseGain: between(lr, 0.9, 1.11),
        // shared subtle effort lift (e.g., leaning into a chorus line)
        effortLift: between(lr, -1, 1) * intensity,
      }
      linePlans.set(lk, lp)
    }

    const singer = singers[voice] ?? singers[0]
    const sr = prng(`take:${seed}:${key}:v${voice}`)

    const timingOffsetSec = round4(
      clamp(
        lp.phraseLagSec +
          singer.pocketBias +
          between(sr, -0.009, 0.014) * intensity +
          (isLead ? 0 : between(sr, 0.002, 0.012) * intensity),
        -0.018,
        0.045,
      ),
    )

    const gainScale = round3(
      clamp(lp.phraseGain * (1 + singer.gainBias + between(sr, -0.07, 0.07) * Math.min(1.25, intensity)), 0.82, 1.18),
    )

    const centerCents = round2(
      (singer.tuningBias + between(sr, -4.0, 4.0) * intensity) * (isLead ? 1 : 0.82),
    )

    plans.set(key, {
      seed: `${seed}:take:${key}:v${voice}`,
      phraseSeed: lp.phraseSeed,
      voice,
      intensity,
      bluesiness,
      centerCents,
      timingOffsetSec,
      gainScale,
      effort: {
        pressureDelta: round2(singer.pressureBias + lp.effortLift * 0.28 + between(sr, -0.35, 0.35) * intensity),
        tensionDelta: round3(singer.tensionBias + lp.effortLift * 0.018 + between(sr, -0.022, 0.022) * intensity),
        breathinessDelta: round3(singer.breathBias - lp.effortLift * 0.015 + between(sr, -0.02, 0.02) * intensity),
        brightnessDelta: round3(singer.brightBias + lp.effortLift * 0.028 + between(sr, -0.032, 0.032) * intensity),
        vibratoScale: round3(clamp(singer.vibratoBias * between(sr, 0.84, 1.18), 0.65, 1.4)),
        vibratoRateDelta: round2(singer.vibratoRateBias + between(sr, -0.22, 0.22) * intensity),
        glideScale: round3(clamp(singer.glideBias * between(sr, 0.84, 1.22), 0.7, 1.45)),
        driftScale: round3(clamp(between(sr, 0.8, 1.35) * (0.7 + 0.3 * intensity), 0.5, 1.8)),
      },
    })
  }

  return plans
}

/**
 * Expands a single sustained note + syllable into a continuous microtonal melisma
 * chain of fractional-MIDI knots (Chimera 60ms-ramps between adjacent melisma
 * vowels and defers diphthong off-glides and codas to the final knot).
 * Strictly preserves total beat duration.
 */
export function expandMicrotonalMelisma(baseSyl, totalBeats, bpm, knots, stepSec = 0.13, tailMinSec = 0.22) {
  const beatSec = 60 / bpm
  const totalSec = totalBeats * beatSec
  if (!knots || knots.length < 2 || totalSec < 0.45) {
    return { notes: [[round3(knots?.[0]?.[1] ?? 60), round4(totalBeats)]], syllables: [baseSyl] }
  }

  const hasTail = Boolean(baseSyl?.coda?.length) || String(baseSyl?.nucleus?.ipa ?? '').length > 1
  const tailSec = hasTail ? Math.min(tailMinSec, totalSec * 0.34) : Math.min(stepSec, totalSec * 0.3)
  const bodyEndSec = Math.max(0.1, totalSec - tailSec)

  const interpMidi = (u) => {
    if (u <= knots[0][0]) return knots[0][1]
    for (let k = 0; k < knots.length - 1; k++) {
      const [ua, ma] = knots[k]
      const [ub, mb] = knots[k + 1]
      if (u >= ua && u <= ub) {
        if (ub <= ua) return mb
        return ma + ((u - ua) / (ub - ua)) * (mb - ma)
      }
    }
    return knots[knots.length - 1][1]
  }

  const nBody = Math.max(2, Math.min(10, Math.round(bodyEndSec / stepSec)))
  const edges = []
  for (let i = 0; i <= nBody; i++) edges.push((bodyEndSec * i) / nBody)
  if (totalSec - bodyEndSec >= 0.06) edges.push(totalSec)
  else edges[edges.length - 1] = totalSec

  const notes = []
  const syllables = []
  let usedBeats = 0
  const lastIdx = edges.length - 2

  for (let i = 0; i <= lastIdx; i++) {
    const a = edges[i]
    const b = edges[i + 1]
    const durBeats = i === lastIdx ? Math.max(0.01, totalBeats - usedBeats) : round4((b - a) / beatSec)
    usedBeats += durBeats
    const uMid = (0.5 * (a + b)) / totalSec
    const midi = round3(interpMidi(uMid))

    let syl
    if (i === 0) {
      syl = { ...baseSyl, phraseEnd: false }
      delete syl.pitch
    } else {
      syl = {
        text: '~',
        onset: [],
        nucleus: { ...baseSyl.nucleus },
        coda: [],
        melisma: true,
        wordEnd: Boolean(baseSyl.wordEnd),
        phraseEnd: false,
        ...(baseSyl.offglideShare !== undefined ? { offglideShare: baseSyl.offglideShare } : {}),
      }
    }
    if (i === lastIdx) {
      syl.phraseEnd = Boolean(baseSyl.phraseEnd)
    }
    notes.push([midi, round4(durBeats)])
    syllables.push(syl)
  }

  return { notes, syllables }
}

/** Builds normalized `[u in 0..1, midi]` microtonal melisma knots for one held vowel. */
function melismaKnotsFor(baseMidi, archetype, depthScale, bluesiness, phraseRand, singerRand) {
  const jitter = () => between(singerRand, -0.03, 0.03)
  const s = depthScale
  if (archetype === 'blue_climb') {
    const low = -between(phraseRand, 0.24, 0.42) * s * (0.65 + 0.45 * bluesiness)
    const blueTarget = -between(phraseRand, 0.08, 0.2) * s * bluesiness
    const swell = between(phraseRand, 0.03, 0.09) * s
    const dip = blueTarget - between(phraseRand, 0.08, 0.16) * s
    const release = -between(phraseRand, 0.26, 0.48) * s
    return [
      [0.0, baseMidi + low + jitter()],
      [0.18, baseMidi + low * 0.72 + jitter()],
      [0.36, baseMidi + blueTarget + jitter()],
      [0.58, baseMidi + blueTarget + swell + jitter()],
      [0.76, baseMidi + dip + jitter()],
      [1.0, baseMidi + release + jitter()],
    ]
  }
  if (archetype === 'blue_dip') {
    const dip = -between(phraseRand, 0.18, 0.36) * s * (0.6 + 0.5 * bluesiness)
    const lift = -between(phraseRand, 0.02, 0.1) * s
    const release = -between(phraseRand, 0.22, 0.42) * s
    return [
      [0.0, baseMidi - 0.08 * s + jitter()],
      [0.28, baseMidi + dip + jitter()],
      [0.55, baseMidi + lift + jitter()],
      [0.78, baseMidi + lift - 0.06 * s + jitter()],
      [1.0, baseMidi + release + jitter()],
    ]
  }
  // warm_swell (works across every genre including Finnish carols)
  const entry = -between(phraseRand, 0.12, 0.24) * s
  const peak = between(phraseRand, 0.04, 0.11) * s
  const release = -between(phraseRand, 0.12, 0.26) * s
  return [
    [0.0, baseMidi + entry + jitter()],
    [0.24, baseMidi + jitter()],
    [0.56, baseMidi + peak + jitter()],
    [0.8, baseMidi - 0.04 * s + jitter()],
    [1.0, baseMidi + release + jitter()],
  ]
}

/**
 * Applies a pre-planned live performance to a single Chimera take.
 * Pure function: never mutates `take` or `syllables`.
 * When `syllables` matches the sounding note count, adds coordinated pitch bends
 * (scoops, mid-vowel dips, release fall-offs) and microtonal melisma trajectories;
 * otherwise applies tuning, timing/rubato, and vocal-effort variations safely.
 */
export function performTake(take, plan, syllables) {
  if (!take || !plan || !Array.isArray(take.notes) || take.notes.length === 0) return take

  const bpm = take.bpm || 80
  const beatSec = 60 / bpm
  const intensity = clamp(plan.intensity ?? 1, 0, 2)
  const bluesiness = clamp(plan.bluesiness ?? 0.4, 0, 1)
  const isLead = (plan.voice ?? 0) === 0
  const voiceBendScale = isLead ? 1.0 : 0.76

  const singerRand = prng(plan.seed ?? 'live')
  const phraseRand = prng(plan.phraseSeed ?? plan.seed ?? 'phrase')

  // 1. Clone notes and normalize legacy Studio-baked <=15c drift on non-melisma notes
  // so old archived Sessions don't double-drift when performed live.
  const baseNotes = take.notes.map(([midi, beats]) => [midi, beats])
  const soundingIndices = []
  for (let i = 0; i < baseNotes.length; i++) {
    if (baseNotes[i][0] > 0) soundingIndices.push(i)
  }
  const hasMatchingSyllables = Array.isArray(syllables) && syllables.length === soundingIndices.length
  const clonedSyls = hasMatchingSyllables
    ? syllables.map((s) => ({
        ...s,
        onset: (s.onset ?? []).map((c) => ({ ...c })),
        nucleus: s.nucleus ? { ...s.nucleus } : s.nucleus,
        coda: (s.coda ?? []).map((c) => ({ ...c })),
        ...(s.pitch?.length ? { pitch: s.pitch.map((b) => ({ ...b })) } : {}),
      }))
    : undefined

  // Map note index -> syllable index
  const sylIndexAt = new Map()
  soundingIndices.forEach((ni, si) => sylIndexAt.set(ni, si))

  // Clean nominal pitch + live micro-intonation (tuning mistakes & leap overshoot/undershoot)
  let prevNominal = null
  for (let k = 0; k < soundingIndices.length; k++) {
    const ni = soundingIndices[k]
    const rawMidi = baseNotes[ni][0]
    const syl = clonedSyls?.[k]
    const isMel = Boolean(syl?.melisma)
    const rounded = Math.round(rawMidi)
    const nominal = !isMel && Math.abs(rawMidi - rounded) <= 0.15 ? rounded : rawMidi

    const leap = prevNominal === null ? 0 : nominal - prevNominal
    const absLeap = Math.abs(leap)
    // Wide leaps naturally invite slightly larger human intonation misses
    const noteWobble = (absLeap >= 5 ? 6.0 : absLeap >= 3 ? 4.5 : 3.2) * intensity * (isLead ? 1 : 0.82)
    // Subtle directional bias on big leaps (slight undershoot or overshoot)
    const leapBias = absLeap >= 5 ? Math.sign(leap) * between(singerRand, -3.5, 2.5) * intensity : 0
    const cents = (plan.centerCents ?? 0) + between(singerRand, -noteWobble, noteWobble) + leapBias
    baseNotes[ni][0] = round3(nominal + cents / 100)
    prevNominal = nominal
  }

  // 2. Micro-timing: phrase-end rubato + correlated pairwise lean (conserving total beats!)
  const minSylBeats = 0.135 / beatSec
  // Identify contiguous phrases (runs of sounding notes separated by rests)
  let pStart = 0
  while (pStart < baseNotes.length) {
    while (pStart < baseNotes.length && baseNotes[pStart][0] <= 0) pStart++
    if (pStart >= baseNotes.length) break
    let pEnd = pStart
    while (pEnd < baseNotes.length && baseNotes[pEnd][0] > 0) pEnd++

    const phraseLen = pEnd - pStart
    // Phrase-end lengthening (rubato): borrow gently from earlier syllables so the cadence breathes
    if (phraseLen >= 3 && intensity > 0.1) {
      const lastIdx = pEnd - 1
      const rubatoWanted = between(singerRand, 0.02, 0.075) * intensity * Math.min(baseNotes[lastIdx][1], 1.5)
      let borrowed = 0
      for (let i = pStart; i < lastIdx && borrowed < rubatoWanted; i++) {
        const floor = Math.min(baseNotes[i][1], minSylBeats)
        const avail = Math.max(0, baseNotes[i][1] - floor)
        const takeAmt = Math.min(avail * 0.25, rubatoWanted - borrowed)
        if (takeAmt > 0.0005) {
          baseNotes[i][1] = round4(baseNotes[i][1] - takeAmt)
          borrowed += takeAmt
        }
      }
      if (borrowed > 0) {
        baseNotes[lastIdx][1] = round4(baseNotes[lastIdx][1] + borrowed)
      }
    }

    // Pairwise organic lean inside the phrase
    const leanMax = Math.min(0.18, 0.085 * intensity)
    let trend = 0
    for (let i = pStart; i + 1 < pEnd; i++) {
      const a = baseNotes[i][1]
      const b = baseNotes[i + 1][1]
      const shorter = Math.min(a, b)
      // Gently correlated drift rather than pure white noise
      trend = clamp(trend * 0.4 + between(singerRand, -leanMax, leanMax), -leanMax, leanMax)
      const wanted = trend * shorter
      const floorA = Math.min(a, minSylBeats)
      const floorB = Math.min(b, minSylBeats)
      const shift =
        wanted < 0
          ? Math.min(0, Math.max(wanted, floorA - a))
          : Math.max(0, Math.min(wanted, b - floorB))
      if (Math.abs(shift) > 0.0005) {
        baseNotes[i][1] = round4(a + shift)
        baseNotes[i + 1][1] = round4(b - shift)
      }
    }

    pStart = pEnd
  }

  // 3. Expressive pitch bends & microtonal melisma trajectories (when syllables match)
  let finalNotes = baseNotes
  let finalSyls = clonedSyls

  if (clonedSyls) {
    finalNotes = []
    finalSyls = []

    for (let i = 0; i < baseNotes.length; i++) {
      const [midi, beats] = baseNotes[i]
      if (midi <= 0) {
        finalNotes.push([midi, round4(beats)])
        continue
      }

      const si = sylIndexAt.get(i)
      const syl = clonedSyls[si]
      const durSec = beats * beatSec
      const isPhraseStart = i === 0 || baseNotes[i - 1][0] <= 0
      const nextIsRest = i + 1 >= baseNotes.length || baseNotes[i + 1][0] <= 0
      const restAfterSec = i + 1 < baseNotes.length && baseNotes[i + 1][0] <= 0 ? baseNotes[i + 1][1] * beatSec : 0
      if (nextIsRest && (i + 1 >= baseNotes.length || restAfterSec >= 0.25)) {
        syl.phraseEnd = true
      }

      const prevMidi = i > 0 && baseNotes[i - 1][0] > 0 ? baseNotes[i - 1][0] : null
      const nextMidi = i + 1 < baseNotes.length && baseNotes[i + 1][0] > 0 ? baseNotes[i + 1][0] : null
      const leapIn = prevMidi === null ? 0 : midi - prevMidi
      const nextIsMel = si + 1 < clonedSyls.length && Boolean(clonedSyls[si + 1].melisma)
      const inExistingMelisma = Boolean(syl.melisma) || nextIsMel
      const existingBends = Array.isArray(syl.pitch) && syl.pitch.length > 0

      // Always draw the same number of phraseRand values per sounding note so lead & harmonies stay locked in phase!
      const rMel = phraseRand()
      const rArch = phraseRand()
      const rStart = phraseRand()
      const rEnd = phraseRand()
      const rMid = phraseRand()
      const rStartSt = phraseRand()
      const rEndSt = phraseRand()

      // A. Continuous microtonal melisma on long sustained / cadential vowels (>= 0.90s)
      const melChance = clamp((0.28 + 0.3 * bluesiness) * Math.min(1.25, intensity), 0, 0.72)
      const canMelisma = !inExistingMelisma && !existingBends && durSec >= 0.9 && (syl.phraseEnd || durSec >= 1.15)
      if (canMelisma && rMel < melChance) {
        const archetype =
          bluesiness >= 0.45
            ? rArch < 0.45
              ? 'blue_climb'
              : rArch < 0.75
                ? 'blue_dip'
                : 'warm_swell'
            : rArch < 0.28 && bluesiness >= 0.3
              ? 'blue_dip'
              : 'warm_swell'
        const depthScale = clamp(intensity * voiceBendScale * between(singerRand, 0.85, 1.18), 0.35, 1.45)
        const melPhraseRand = prng(`${plan.phraseSeed ?? plan.seed}:mel:${si}`)
        const knots = melismaKnotsFor(midi, archetype, depthScale, bluesiness, melPhraseRand, singerRand)
        const expanded = expandMicrotonalMelisma(syl, beats, bpm, knots)
        finalNotes.push(...expanded.notes)
        finalSyls.push(...expanded.syllables)
        continue
      }

      // B. Expressive start / middle / end pitch bends (`Syllable.pitch`)
      const bends = existingBends ? [...syl.pitch] : []
      if (!inExistingMelisma && !existingBends && intensity > 0.1) {
        // Attack scoop (`at: 'start'`) on phrase entries & upward leaps
        const startChance =
          leapIn >= 3
            ? clamp((0.42 + 0.25 * bluesiness) * intensity, 0, 0.82)
            : isPhraseStart
              ? clamp((0.28 + 0.2 * bluesiness) * intensity, 0, 0.68)
              : leapIn <= -4
                ? clamp(0.22 * intensity, 0, 0.45)
                : 0
        if (durSec >= 0.2 && rStart < startChance) {
          const fromAbove = leapIn <= -4
          const mag = fromAbove
            ? 0.38 + 0.45 * rStartSt
            : (0.45 + (0.65 + 0.45 * bluesiness) * rStartSt) * Math.min(1.2, intensity)
          const st = round2((fromAbove ? mag : -mag) * voiceBendScale * between(singerRand, 0.82, 1.18))
          bends.push({
            at: 'start',
            len: round2(between(singerRand, 0.22, 0.34)),
            max: round3(between(singerRand, 0.065, 0.135)),
            st,
          })
        }

        // Release fall-off / sigh (`at: 'end'`) on phrase endings & held vowels
        const endChance =
          syl.phraseEnd && durSec >= 0.36
            ? clamp((0.36 + 0.24 * bluesiness) * intensity, 0, 0.78)
            : durSec >= 0.6
              ? clamp((0.22 + 0.18 * bluesiness) * intensity, 0, 0.58)
              : 0
        if (rEnd < endChance) {
          const upwardTurn = !nextIsRest && nextMidi !== null && nextMidi > midi && rEndSt > 0.72
          const mag = upwardTurn
            ? 0.45 + 0.4 * rEndSt
            : (0.42 + (0.65 + 0.45 * bluesiness) * rEndSt) * Math.min(1.2, intensity)
          const st = round2((upwardTurn ? mag : -mag) * voiceBendScale * between(singerRand, 0.82, 1.18))
          bends.push({
            at: 'end',
            len: round2(between(singerRand, 0.24, 0.38)),
            max: round3(between(singerRand, 0.1, 0.21)),
            st,
          })
        }

        // Subtle mid-vowel dip (`at: 'middle'`) on sustained non-melisma notes
        const midChance = durSec >= 0.78 ? clamp((0.18 + 0.22 * bluesiness) * intensity, 0, 0.5) : 0
        if (rMid < midChance) {
          const st = round2(-between(singerRand, 0.16, 0.34) * (0.6 + 0.5 * bluesiness) * voiceBendScale)
          bends.push({
            at: 'middle',
            len: round2(between(singerRand, 0.26, 0.36)),
            max: round3(between(singerRand, 0.11, 0.18)),
            st,
          })
        }
      }

      if (bends.length) syl.pitch = bends
      finalNotes.push([midi, round4(beats)])
      finalSyls.push(syl)
    }
  }

  // 4. Performance-only tonal effort variations (never altering `body` or introducing `fry`)
  const effort = plan.effort ?? {}
  const basePressure = take.pressure ?? 9.0
  const baseTension = take.tension ?? 0.55
  const baseBreath = take.breathiness ?? 0.15
  const baseBright = take.brightness ?? 0.55
  const baseVibrato = take.vibrato ?? 28
  const baseVibRate = take.vibratoRate ?? 5.8
  const baseGlide = take.glide ?? 0.025
  const baseDrift = take.drift ?? 3.5

  return {
    ...take,
    notes: finalNotes,
    ...(finalSyls ? { syllables: finalSyls } : {}),
    pressure: round2(clamp(basePressure + (effort.pressureDelta ?? 0), 6.5, 11.5)),
    tension: round3(clamp(baseTension + (effort.tensionDelta ?? 0), 0.35, 0.78)),
    breathiness: round3(clamp(baseBreath + (effort.breathinessDelta ?? 0), 0.04, 0.44)),
    brightness: round3(clamp(baseBright + (effort.brightnessDelta ?? 0), 0.18, 0.92)),
    vibrato: round2(clamp(baseVibrato * (effort.vibratoScale ?? 1), 6, 72)),
    vibratoRate: round2(clamp(baseVibRate + (effort.vibratoRateDelta ?? 0), 4.4, 7.2)),
    glide: round4(clamp(baseGlide * (effort.glideScale ?? 1), 0.012, 0.065)),
    drift: round2(clamp(baseDrift * (effort.driftScale ?? 1), 1.5, 9.0)),
    // Explicitly preserve physical vocal-tract anatomy untouched
    ...(take.body !== undefined ? { body: take.body } : {}),
  }
}
