// Live choir performance engine for the Receiver (browser Workers & CLI).
//
// Rather than replaying a frozen script identically every time, each playback
// instance plans a fresh live performance for the cast choir members: each
// robot singer brings their own distinct personality (`roster.js`) — groove &
// pocket feel, tuning center & scatter, undertone vs. overtone leaning, attack
// scoops, release fall-offs, upward turns, mid-vowel inflections, microtonal
// melisma style, and dynamic/effort spontaneity — blended gently with the
// Song's mood.
//
// Physical singer traits (`body` vocal-tract anatomy) and musical structure
// (bar lengths, lyrics, nominal melody) are never altered. Lead and harmony
// voices on the same line share a phrase-contour seed so scoops, sighs, and
// microtonal arcs move together musically instead of clashing.

import {
  DEFAULT_SINGERS,
  NAMED_SINGERS,
  ROSTER,
  defaultSingerFor,
  namedSingersFor,
  resolveSinger,
  singerById,
} from './roster.js'

export { DEFAULT_SINGERS, NAMED_SINGERS, ROSTER, defaultSingerFor, namedSingersFor, resolveSinger, singerById }

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const round2 = (x) => Math.round(x * 100) / 100
const round3 = (x) => Math.round(x * 1000) / 1000
const round4 = (x) => Math.round(x * 10000) / 10000

const softCap = (x, knee, max) => (x <= knee ? x : knee + (max - knee) * Math.tanh((x - knee) / (max - knee)))
const softFloor = (x, knee, min) => (x >= knee ? x : knee - (knee - min) * Math.tanh((knee - x) / (knee - min)))

/**
 * Acoustic safety boundaries calibrated to Chimera's actual physical source model
 * (`human_voice.rs`: `DEFAULT_SOURCE.brightness = 0.25`, `pressure = 7.2`,
 * `breathiness = 0.15`, and abrupt glottal closure kink above `tension = 0.60`).
 *
 * In Chimera, `closure_sharpness = 0.4 * tension + 1.375 * max(0, tension - 0.6)
 * + 0.8 * (brightness - 0.25)`. Keeping `brightness <= 0.35`, `tension <= 0.56`,
 * `pressure <= 8.5`, `breathiness >= 0.12`, and `epilarynx <= 0.26` holds
 * `closure_sharpness <= 0.30` (near Chimera's calibrated 0.22 natural singing
 * closure) so voices keep warm fundamental body without any Web Audio EQ.
 */
export function safeThroat(score) {
  if (!score) return score
  return {
    ...score,
    ...(score.pressure !== undefined ? { pressure: round2(softCap(Math.max(6.2, score.pressure), 7.8, 8.5)) } : {}),
    ...(score.tension !== undefined ? { tension: round3(softCap(Math.max(0.32, score.tension), 0.48, 0.56)) } : {}),
    ...(score.breathiness !== undefined ? { breathiness: round3(softFloor(Math.min(0.46, score.breathiness), 0.15, 0.12)) } : {}),
    ...(score.brightness !== undefined ? { brightness: round3(softCap(Math.max(0.02, score.brightness), 0.25, 0.35)) } : {}),
    ...(score.epilarynx !== undefined ? { epilarynx: round3(softCap(Math.max(0, score.epilarynx), 0.16, 0.26)) } : {}),
    ...(score.roughness !== undefined ? { roughness: round3(softCap(Math.max(0, score.roughness), 0.04, 0.08)) } : {}),
  }
}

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

/** Standard normal N(0, 1) via Box-Muller, clamped at ±2.8σ so pitch variation follows a natural bell curve. */
function gaussian(rand) {
  const u1 = Math.max(1e-7, rand())
  const u2 = rand()
  return clamp(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), -2.8, 2.8)
}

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
const DRIVING_RE = /\b(punk|garage|march|industrial|post-punk|synthpop|disco|electro|fast|urgent|anthem|riot|driving)\b/i
const BRIGHT_RE = /\b(bright|radiant|sun|golden|morning|celebration|joy|baroque|operatic|cathedral|bell|crystal|frost|choral|hymn)\b/i
const DARK_RE = /\b(dark|midnight|shadow|smoke|swamp|abyss|gloom|noir|dust|rust|gravel|melancholy|deep|hollow|sub)\b/i
const MODAL_BLUES = new Set([
  'dorian',
  'aeolian',
  'mixolydian',
  'phrygian',
  'harmonic',
  'melodic',
  'phrygian-dominant',
  'lydian-dominant',
  'minor-pentatonic',
  'blues',
  'major-blues',
])

/** Full shared toolkit of continuous microtonal melisma & blues-bend contours.
 * Singers choose their preferred contour(s) from this toolkit, and composition
 * `inflections` encourage specific contours from the exact same toolkit. */
export const MELISMA_STYLES = [
  'blue_bend',
  'blue_cry',
  'blue_fall',
  'blue_climb',
  'blue_dip',
  'warm_swell',
  'operatic_bloom',
  'straight_pure',
]

/** Maps a composition-side `inflection` tag to its encouraged contour in the shared melisma toolkit. */
export function melismaArchetypeForInflection(tag) {
  if (tag === 'scoop-3') return 'blue_bend'
  if (tag === 'cry-b5') return 'blue_cry'
  if (tag === 'fall-b7') return 'blue_fall'
  if (tag === 'slide-home') return 'blue_climb'
  return null
}

/** Subtle microtonal pitch-gesture fallback for short inflected notes (`0.16s <= durSec < 0.26s`)
 * where multi-knot melisma expansion doesn't have enough duration. */
function inflectionBends(tag, bend, durSec) {
  const b = clamp(Number.isFinite(bend) ? bend : 0, 0, 1)
  if (!tag || b <= 0.08 || durSec < 0.16) return { midiDelta: 0, pitch: [] }
  const scale = 0.35 + 0.65 * b
  if (tag === 'scoop-3') {
    const lift = round3(0.42 * scale)
    return { midiDelta: lift, pitch: [{ at: 'start', len: 0.45, max: 0.22, st: -round2(0.35 + 0.35 * b) }] }
  }
  if (tag === 'cry-b5') {
    return {
      midiDelta: round3(0.1 * scale),
      pitch: [{ at: 'end', len: 0.48, max: 0.2, st: -round2(0.38 + 0.42 * b) }],
    }
  }
  if (tag === 'fall-b7') {
    return { midiDelta: 0, pitch: [{ at: 'end', len: 0.48, max: 0.22, st: -round2(0.38 + 0.48 * b) }] }
  }
  if (tag === 'slide-home') {
    return { midiDelta: 0, pitch: [{ at: 'start', len: 0.42, max: 0.2, st: -round2(0.35 + 0.4 * b) }] }
  }
  return { midiDelta: 0, pitch: [] }
}

/** Infers tasteful live-performance mood coloring from Session metadata. */
export function songStyleOf(session) {
  const perspectives = session?.perspectives ?? []
  const slugs = new Set(perspectives.map((p) => p.slug ?? p.title ?? '').map((s) => String(s).toLowerCase()))
  let intensity = 1.0
  if (slugs.has('humanness-glassy') || [...slugs].some((s) => s.includes('glassy'))) intensity = 0.45
  else if (slugs.has('humanness-loose') || [...slugs].some((s) => s.includes('loose'))) intensity = 1.4

  const text = `${(session?.mood ?? []).join(' ')} ${session?.sound ?? ''}`
  const isFinnish = (session?.recordings ?? []).some((r) => r.take?.lang === 'fi')
  const mode = String(session?.mode ?? '').toLowerCase()
  const tempo = Number(session?.tempo) || 86

  let bluesiness = MODAL_BLUES.has(mode) ? 0.52 : 0.28
  if (BLUESY_RE.test(text)) bluesiness = Math.min(1.0, bluesiness + 0.35)
  if (GENTLE_RE.test(text) || isFinnish) {
    bluesiness = Math.min(bluesiness, 0.32)
    intensity *= 0.85
  }

  let moodPocket = 0
  if (BLUESY_RE.test(text) || tempo < 78) moodPocket += 0.008
  if (DRIVING_RE.test(text) || tempo > 112) moodPocket -= 0.007
  if (GENTLE_RE.test(text)) moodPocket += 0.003

  let moodOvertone = mode === 'ionian' || mode === 'lydian' ? 0.14 : mode === 'phrygian' || mode === 'aeolian' ? -0.14 : 0
  if (BRIGHT_RE.test(text)) moodOvertone += 0.22
  if (DARK_RE.test(text) || BLUESY_RE.test(text)) moodOvertone -= 0.2

  return {
    intensity: round3(clamp(intensity, 0.35, 1.5)),
    bluesiness: round3(clamp(bluesiness, 0.15, 1.0)),
    moodPocket: round4(clamp(moodPocket, -0.012, 0.014)),
    moodOvertone: round3(clamp(moodOvertone, -0.45, 0.45)),
    isFinnish,
  }
}

/**
 * Blends a singer's own personality (~75–85%) with the Song's mood (~15–25%).
 * Preserves drastic, recognizable character differences between singers while
 * still letting the Song's weather color how they sing today.
 */
export function effectiveStyleFor(profile, songStyle) {
  const s = profile.style
  const moodScale = clamp(0.72 + 0.28 * songStyle.intensity, 0.48, 1.28)
  const bluesiness = clamp(s.bluesiness * 0.78 + songStyle.bluesiness * 0.22, 0.02, 1.0)
  const overtoneBias = clamp(s.overtoneBias * 0.84 + songStyle.moodOvertone * 0.22, -1, 1)
  const pocketSec = clamp(s.pocketSec * 0.86 + songStyle.moodPocket * 0.32, -0.028, 0.052)

  // Undertone singers slightly favor scoops from below & fall-offs; overtone singers
  // slightly favor clean entries, upward turns, and upper-harmonic ring.
  const undertonePull = Math.max(0, -overtoneBias)
  const overtonePull = Math.max(0, overtoneBias)

  return {
    moodScale: round3(moodScale),
    tuningBias: round2(s.tuningBias),
    pitchScatter: round2(clamp(s.pitchScatter * (0.85 + 0.15 * songStyle.intensity), 0.4, 7.5)),
    leapBias: round3(clamp(s.leapBias, -1, 1)),
    overtoneBias: round3(overtoneBias),
    pocketSec: round4(pocketSec),
    timingJitter: round3(clamp(s.timingJitter * (0.82 + 0.18 * songStyle.intensity), 0.15, 1.9)),
    rubato: round3(clamp(s.rubato * moodScale, 0.08, 1.9)),
    lean: round3(clamp(s.lean * moodScale, 0.1, 1.9)),
    scoopRate: round3(clamp(s.scoopRate * (0.85 + 0.15 * moodScale) + undertonePull * 0.06, 0.03, 0.96)),
    scoopDepth: round3(clamp(s.scoopDepth * (0.88 + 0.12 * moodScale), 0.18, 1.85)),
    scoopFromAbove: round3(clamp(s.scoopFromAbove + overtonePull * 0.08, 0, 0.8)),
    falloffRate: round3(clamp(s.falloffRate * (0.85 + 0.15 * moodScale) + undertonePull * 0.06, 0.03, 0.96)),
    falloffDepth: round3(clamp(s.falloffDepth * (0.88 + 0.12 * moodScale), 0.18, 1.85)),
    upwardTurnRate: round3(clamp(s.upwardTurnRate + overtonePull * 0.1, 0, 0.88)),
    midDipRate: round3(clamp(s.midDipRate * (0.85 + 0.15 * moodScale), 0.02, 0.88)),
    melismaRate: round3(clamp(s.melismaRate * (0.82 + 0.18 * moodScale), 0.03, 0.94)),
    melismaStyle: s.melismaStyle ?? 'warm_swell',
    bluesiness: round3(bluesiness),
    dynamicSwing: round3(clamp(s.dynamicSwing * moodScale, 0.03, 0.26)),
    effortSwing: round3(clamp(s.effortSwing * moodScale, 0.2, 1.65)),
    vibratoSwing: round3(clamp(s.vibratoSwing * moodScale, 0.06, 0.48)),
    liveVariance: round3(clamp(s.liveVariance * (0.8 + 0.2 * songStyle.intensity), 0.25, 1.6)),
  }
}

/**
 * Pre-plans a live choir performance for an entire Session in the browser.
 * Resolves each voice to its cast robot singer (falling back to Prototype
 * Alpha/Beta/Gamma on pre-roster Sessions), coordinates lead and harmony
 * singers on each line, and gives every singer, phrase, and repeated chorus
 * occurrence fresh human variation faithful to their personality.
 */
export function planChoirPerformance(session, seed = freshSeed(), { live = true } = {}) {
  const plans = new Map()
  if (!live || !session?.recordings?.length) return plans

  const style = songStyleOf(session)
  const choirRand = prng(`choir:${seed}`)

  // Per-singer personality + playthrough temperament (never touches physical `body`)
  const singerCount = Math.max(1, session.singers?.length ?? 3)
  const singers = Array.from({ length: singerCount }, (_, v) => {
    const isLead = v === 0
    const entry = session.singers?.[v] ?? { body: v === 0 ? 'female' : v === 1 ? 'child' : 'male' }
    const profile = resolveSinger(entry)
    const eff = effectiveStyleFor(profile, style)
    const lv = eff.liveVariance
    const es = eff.effortSwing

    // Overtone vs. undertone spectral signature (performance-only tonal placement)
    const overtoneBright = eff.overtoneBias * 0.075
    const overtoneEpilarynx = eff.overtoneBias * 0.085
    const overtoneBreath = -eff.overtoneBias * 0.025

    return {
      profile,
      eff,
      // Singer's habitual pitch center + Gaussian day-to-day feel (most days near center, rare bigger drift)
      tuningDay:
        eff.tuningBias +
        gaussian(choirRand) * 0.55 * Math.min(1.4, eff.pitchScatter / 2.0) * lv * (isLead ? 1 : 0.65),
      // Singer's habitual groove pocket + gentle day-to-day feel
      pocketDay:
        eff.pocketSec +
        between(choirRand, -0.005, 0.005) * eff.timingJitter * lv +
        (isLead ? 0 : 0.004 * eff.timingJitter),
      gainDay: between(choirRand, -0.5, 0.5) * eff.dynamicSwing * lv,
      pressureBias: between(choirRand, -0.32, 0.32) * es * lv,
      tensionBias: between(choirRand, -0.02, 0.02) * es * lv,
      breathBias: overtoneBreath + between(choirRand, -0.018, 0.018) * es * lv,
      brightBias: overtoneBright + between(choirRand, -0.028, 0.028) * es * lv,
      epilarynxBias: overtoneEpilarynx + between(choirRand, -0.025, 0.025) * es * lv,
      vibratoBias: clamp(1 + between(choirRand, -0.55, 0.55) * eff.vibratoSwing * lv, 0.72, 1.32),
      vibratoRateBias: between(choirRand, -0.2, 0.2) * lv,
      glideBias: clamp(1 + between(choirRand, -0.14, 0.14) * lv, 0.78, 1.26),
    }
  })

  // Group simultaneous voices singing the same line (~167ms buckets)
  const linePlans = new Map()
  const lineKeyOf = (at) => Math.round((at ?? 0) * 6)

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
        // Shared musical push/pull for the ensemble on this phrase
        phraseLagSec: between(lr, -0.009, 0.02) * style.intensity,
        // Shared musical dynamic breathing across lines (-1..+1)
        phraseDynamic: between(lr, -1, 1),
        // Shared subtle effort lift (-1..+1, e.g., leaning into a chorus line)
        effortLift: between(lr, -1, 1),
      }
      linePlans.set(lk, lp)
    }

    const singer = singers[voice] ?? singers[0]
    const { profile, eff } = singer
    const lv = eff.liveVariance
    const es = eff.effortSwing
    const sr = prng(`take:${seed}:${key}:v${voice}`)

    const timingOffsetSec = round4(
      clamp(
        singer.pocketDay +
          lp.phraseLagSec * (0.3 + 0.55 * eff.timingJitter) +
          between(sr, -0.009, 0.011) * eff.timingJitter * lv +
          (isLead ? 0 : between(sr, 0.001, 0.008) * eff.timingJitter),
        -0.032,
        0.068,
      ),
    )

    const gainScale = round3(
      clamp(
        1 +
          singer.gainDay +
          (lp.phraseDynamic * 0.55 + between(sr, -0.75, 0.75) * lv) * eff.dynamicSwing,
        0.78,
        1.24,
      ),
    )

    const centerCents = round2(
      (singer.tuningDay + gaussian(sr) * 0.75 * lv * (eff.pitchScatter / 3.0)) * (isLead ? 1 : 0.72),
    )

    plans.set(key, {
      seed: `${seed}:take:${key}:v${voice}`,
      phraseSeed: lp.phraseSeed,
      voice,
      singerId: profile.id,
      singerName: profile.name,
      archetype: profile.archetype,
      intensity: eff.moodScale,
      bluesiness: eff.bluesiness,
      centerCents,
      pitchScatter: eff.pitchScatter,
      leapBias: eff.leapBias,
      overtoneBias: eff.overtoneBias,
      rubato: eff.rubato,
      lean: eff.lean,
      scoopRate: eff.scoopRate,
      scoopDepth: eff.scoopDepth,
      scoopFromAbove: eff.scoopFromAbove,
      falloffRate: eff.falloffRate,
      falloffDepth: eff.falloffDepth,
      upwardTurnRate: eff.upwardTurnRate,
      midDipRate: eff.midDipRate,
      melismaRate: eff.melismaRate,
      melismaStyle: eff.melismaStyle,
      liveVariance: lv,
      timingOffsetSec,
      gainScale,
      effort: {
        pressureDelta: round2(singer.pressureBias + (lp.effortLift * 0.25 + between(sr, -0.32, 0.32) * lv) * es),
        tensionDelta: round3(singer.tensionBias + (lp.effortLift * 0.016 + between(sr, -0.02, 0.02) * lv) * es),
        breathinessDelta: round3(singer.breathBias + (-lp.effortLift * 0.014 + between(sr, -0.018, 0.018) * lv) * es),
        brightnessDelta: round3(singer.brightBias + (lp.effortLift * 0.024 + between(sr, -0.028, 0.028) * lv) * es),
        epilarynxDelta: round3(singer.epilarynxBias + (lp.effortLift * 0.02 + between(sr, -0.02, 0.02) * lv) * es),
        vibratoScale: round3(
          clamp(singer.vibratoBias * (1 + between(sr, -0.7, 0.7) * eff.vibratoSwing * lv), 0.55, 1.55),
        ),
        vibratoRateDelta: round2(singer.vibratoRateBias + between(sr, -0.2, 0.2) * lv),
        glideScale: round3(clamp(singer.glideBias * (1 + between(sr, -0.16, 0.16) * lv), 0.65, 1.5)),
        driftScale: round3(clamp((0.58 + 0.24 * (eff.pitchScatter / 3.0)) * between(sr, 0.85, 1.18), 0.35, 1.45)),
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
export function expandMicrotonalMelisma(baseSyl, totalBeats, bpm, knots, stepSec = 0.12, tailMinSec = 0.18) {
  const beatSec = 60 / bpm
  const totalSec = totalBeats * beatSec
  if (!knots || knots.length < 2 || totalSec < 0.26) {
    return { notes: [[round3(knots?.[0]?.[1] ?? 60), round4(totalBeats)]], syllables: [baseSyl] }
  }

  const hasTail = Boolean(baseSyl?.coda?.length) || String(baseSyl?.nucleus?.ipa ?? '').length > 1
  const tailSec = hasTail ? Math.min(tailMinSec, totalSec * 0.3) : Math.min(stepSec, totalSec * 0.26)
  const bodyEndSec = Math.max(0.08, totalSec - tailSec)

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

  const nBody = Math.max(2, Math.min(12, Math.round(bodyEndSec / stepSec)))
  const edges = []
  for (let i = 0; i <= nBody; i++) edges.push((bodyEndSec * i) / nBody)
  if (totalSec - bodyEndSec >= 0.05) edges.push(totalSec)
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

/** Builds normalized `[u in 0..1, midi]` microtonal melisma knots for one held vowel.
 * Unifies singer-preferred contours (`straight_pure`, `operatic_bloom`, `warm_swell`,
 * `blue_climb`, `blue_dip`) and expressive blues bends (`blue_bend`, `blue_cry`, `blue_fall`)
 * in one shared toolkit. When `nextMidi` is known, blues bends can either hover underneath
 * the blue target and relax back down, or lean smoothly onward into the following note. */
export function melismaKnotsFor(
  baseMidi,
  archetype,
  depthScale,
  bluesiness,
  overtoneBias,
  phraseRand,
  singerRand,
  nextMidi = null,
) {
  const jitter = () => between(singerRand, -0.014, 0.014)
  const s = depthScale
  const biasShift = overtoneBias * 0.012
  const bluePull = 0.65 + 0.35 * clamp(bluesiness, 0, 1)

  if (archetype === 'blue_bend') {
    // Delta/Chicago blues slow microtonal bend: begins at or just below the blue pitch,
    // slowly creeps upward (+40..+68c) toward the neutral/major 3rd without overshooting it,
    // then either relaxes back down on held/descending notes or bends onward into an ascending note.
    const startOff = -between(phraseRand, 0.05, 0.14) * s
    const peak = clamp(between(phraseRand, 0.42, 0.64) * s * bluePull, 0.18, 0.78)
    const climbsIntoNext = nextMidi !== null && nextMidi > baseMidi + 0.5
    const dropsIntoNext = nextMidi !== null && nextMidi < baseMidi - 0.5
    const staysUnder = phraseRand() < 0.45
    const endMidi = climbsIntoNext
      ? baseMidi + Math.min(peak + 0.14, (nextMidi - baseMidi) * 0.55)
      : dropsIntoNext
        ? baseMidi + peak * 0.12 - between(phraseRand, 0.06, 0.18) * s
        : staysUnder
          ? baseMidi + peak * 0.78
          : baseMidi + peak * 0.28
    return [
      [0.0, baseMidi + startOff + jitter()],
      [0.24, baseMidi + peak * 0.32 + jitter()],
      [0.58, baseMidi + peak + jitter()],
      [0.8, baseMidi + peak * (climbsIntoNext ? 0.96 : 0.84) + jitter()],
      [1.0, endMidi + jitter()],
    ]
  }
  if (archetype === 'blue_cry') {
    // Expressive blues cry (b5 lament): leans slightly sharp on entry, then slowly melts
    // downward across the vowel toward the 4th (or leans upward when resolving up to 5).
    const risesToFifth = nextMidi !== null && nextMidi > baseMidi + 0.5 && nextMidi <= baseMidi + 2.2
    if (risesToFifth) {
      const lift = clamp(between(phraseRand, 0.32, 0.58) * s * bluePull, 0.15, 0.72)
      return [
        [0.0, baseMidi - 0.08 * s + jitter()],
        [0.28, baseMidi + lift * 0.25 + jitter()],
        [0.68, baseMidi + lift * 0.85 + jitter()],
        [1.0, baseMidi + lift + jitter()],
      ]
    }
    const cryPeak = clamp(between(phraseRand, 0.14, 0.28) * s * bluePull, 0.08, 0.35)
    const melt = clamp(between(phraseRand, 0.52, 0.86) * s * bluePull, 0.25, 0.96)
    return [
      [0.0, baseMidi + cryPeak + jitter()],
      [0.24, baseMidi + cryPeak * 0.35 + jitter()],
      [0.58, baseMidi - melt * 0.45 + jitter()],
      [0.82, baseMidi - melt * 0.8 + jitter()],
      [1.0, baseMidi - melt + jitter()],
    ]
  }
  if (archetype === 'blue_fall') {
    // Holds warm on pitch, then slowly bends downward on release (-42..-74c).
    const entry = -between(phraseRand, 0.08, 0.18) * s
    const swell = between(phraseRand, 0.02, 0.07) * s + biasShift
    const drop = clamp(between(phraseRand, 0.42, 0.74) * s * bluePull, 0.2, 0.88)
    return [
      [0.0, baseMidi + entry + jitter()],
      [0.2, baseMidi + swell + jitter()],
      [0.56, baseMidi + jitter()],
      [0.78, baseMidi - drop * 0.45 + jitter()],
      [1.0, baseMidi - drop + jitter()],
    ]
  }
  if (archetype === 'straight_pure') {
    // Glassy, crystalline choral sustain centered cleanly on pitch
    const shimmer = between(phraseRand, 0.01, 0.025) * s
    const settle = between(phraseRand, -0.012, 0.012) * s + biasShift * 0.35
    return [
      [0.0, baseMidi - shimmer * 0.4 + jitter() * 0.3],
      [0.35, baseMidi + biasShift * 0.25 + jitter() * 0.25],
      [0.7, baseMidi + shimmer * 0.6 + biasShift * 0.3 + jitter() * 0.25],
      [1.0, baseMidi + settle + jitter() * 0.3],
    ]
  }
  if (archetype === 'operatic_bloom') {
    // Sweeping bel-canto entry that settles squarely on true pitch with radiant ring
    const entry = -between(phraseRand, 0.08, 0.16) * s
    const crest = between(phraseRand, 0.015, 0.045) * s + Math.max(0, overtoneBias) * 0.012
    const hold = crest * 0.45
    const taper = between(phraseRand, -0.03, 0.015) * s
    return [
      [0.0, baseMidi + entry + jitter() * 0.5],
      [0.2, baseMidi + jitter() * 0.4],
      [0.52, baseMidi + crest + jitter() * 0.5],
      [0.78, baseMidi + hold + jitter() * 0.4],
      [1.0, baseMidi + taper + jitter() * 0.4],
    ]
  }
  if (archetype === 'blue_climb') {
    // Expressive slow upward scoop from below into pitch center, warm sustain, soft release sigh
    const low = -clamp(between(phraseRand, 0.32, 0.56) * s * bluePull, 0.15, 0.72)
    const blueTarget = bluesiness > 0.85 ? -between(phraseRand, 0.02, 0.07) * s : -between(phraseRand, 0.0, 0.02) * s
    const swell = between(phraseRand, 0.01, 0.04) * s + biasShift
    const release = -between(phraseRand, 0.16, 0.34) * s
    return [
      [0.0, baseMidi + low + jitter()],
      [0.22, baseMidi + low * 0.42 + jitter()],
      [0.44, baseMidi + blueTarget + jitter()],
      [0.7, baseMidi + blueTarget + swell + jitter()],
      [1.0, baseMidi + release + jitter()],
    ]
  }
  if (archetype === 'blue_dip') {
    // Expressive early dip that resolves back onto true pitch before a soft release sigh
    const dip = -between(phraseRand, 0.14, 0.28) * s * bluePull
    const lift = -between(phraseRand, 0.0, 0.03) * s + biasShift
    const release = -between(phraseRand, 0.14, 0.28) * s
    return [
      [0.0, baseMidi - 0.06 * s + jitter()],
      [0.26, baseMidi + dip + jitter()],
      [0.56, baseMidi + lift + jitter()],
      [0.8, baseMidi + lift - 0.02 * s + jitter()],
      [1.0, baseMidi + release + jitter()],
    ]
  }
  // warm_swell: gentle entry scoop, dead-on pitch center, warm sighing release
  const entry = -between(phraseRand, 0.1, 0.2) * s
  const peak = between(phraseRand, 0.01, 0.035) * s + biasShift
  const release = -between(phraseRand, 0.08, 0.18) * s
  return [
    [0.0, baseMidi + entry + jitter()],
    [0.22, baseMidi + jitter()],
    [0.56, baseMidi + peak + jitter()],
    [0.8, baseMidi - 0.015 * s + jitter()],
    [1.0, baseMidi + release + jitter()],
  ]
}

/** Picks a melisma archetype anchored in the singer's preferred style with natural variety across the shared toolkit. */
function chooseMelismaArchetype(preferred, bluesiness, rArch) {
  if (preferred === 'blue_bend' || preferred === 'blue_cry' || preferred === 'blue_fall') {
    if (rArch < 0.62) return preferred
    if (rArch < 0.78) return preferred === 'blue_bend' ? 'blue_climb' : 'blue_bend'
    if (rArch < 0.9) return preferred === 'blue_fall' ? 'blue_dip' : 'blue_fall'
    return 'blue_cry'
  }
  if (preferred && rArch < 0.7) return preferred
  if (preferred === 'straight_pure') return rArch < 0.9 ? 'straight_pure' : 'warm_swell'
  if (preferred === 'operatic_bloom') return rArch < 0.88 ? 'operatic_bloom' : 'warm_swell'
  if (bluesiness >= 0.68) {
    return rArch < 0.42 ? 'blue_bend' : rArch < 0.68 ? 'blue_climb' : rArch < 0.86 ? 'blue_fall' : 'blue_dip'
  }
  if (bluesiness >= 0.48) {
    return rArch < 0.55 ? 'blue_climb' : rArch < 0.78 ? 'blue_bend' : rArch < 0.92 ? 'blue_dip' : 'warm_swell'
  }
  return rArch < 0.85 ? 'warm_swell' : 'blue_dip'
}

/**
 * Applies a pre-planned live performance to a single Chimera take.
 * Pure function: never mutates `take` or `syllables`.
 * When `syllables` matches the sounding note count, adds coordinated pitch bends
 * (scoops, mid-vowel dips/swells, release fall-offs/turns) and microtonal
 * melisma trajectories shaped by the singer's personality; otherwise applies
 * tuning, timing/rubato, and vocal-effort variations safely.
 */
export function performTake(take, plan, syllables) {
  if (!take || !plan || !Array.isArray(take.notes) || take.notes.length === 0) return take

  // Fast rhythmic spoken-word (`flow`) takes stay crisp, bar-locked, and bend-free:
  // preserve exact fractional speech-declination MIDI pitches, tight syllable timing,
  // and zero vibrato while still giving each robot singer live vocal color & presence.
  if (take.delivery === 'flow') {
    const effort = plan.effort ?? {}
    const basePressure = take.pressure ?? 9.2
    const baseTension = take.tension ?? 0.56
    const baseBreath = take.breathiness ?? 0.12
    const baseBright = take.brightness ?? 0.58
    const baseEpilarynx = take.epilarynx ?? 0.18
    const baseGlide = take.glide ?? 0.016
    return safeThroat({
      ...take,
      notes: take.notes.map(([m, b]) => [m, b]),
      pressure: round2(clamp(basePressure + (effort.pressureDelta ?? 0) * 0.55, 7.0, 12.5)),
      tension: round3(clamp(baseTension + (effort.tensionDelta ?? 0) * 0.5, 0.36, 0.84)),
      breathiness: round3(clamp(baseBreath + (effort.breathinessDelta ?? 0) * 0.45, 0.03, 0.34)),
      brightness: round3(clamp(baseBright + (effort.brightnessDelta ?? 0) * 0.55, 0.25, 0.94)),
      epilarynx: round3(clamp(baseEpilarynx + (effort.epilarynxDelta ?? 0) * 0.55, 0.0, 0.55)),
      vibrato: 0,
      glide: round4(clamp(baseGlide, 0.011, 0.024)),
      drift: 0.4,
      ...(take.body !== undefined ? { body: take.body } : {}),
    })
  }

  const bpm = take.bpm || 80
  const beatSec = 60 / bpm
  const intensity = clamp(plan.intensity ?? 1, 0, 2)
  const bluesiness = clamp(plan.bluesiness ?? 0.4, 0, 1)
  const isLead = (plan.voice ?? 0) === 0
  const voiceBendScale = isLead ? 1.0 : 0.78

  // Singer personality parameters (with neutral fallbacks for minimal custom plans)
  const pitchScatter = clamp(plan.pitchScatter ?? 3.4 * intensity, 0.4, 10)
  const leapBias = clamp(plan.leapBias ?? 0, -1, 1)
  const overtoneBias = clamp(plan.overtoneBias ?? 0, -1, 1)
  const rubato = clamp(plan.rubato ?? 0.75 * intensity, 0, 2)
  const lean = clamp(plan.lean ?? 0.75 * intensity, 0, 2)
  const scoopRate = clamp(plan.scoopRate ?? (0.34 + 0.2 * bluesiness) * intensity, 0, 1)
  const scoopDepth = clamp(plan.scoopDepth ?? 0.9, 0.15, 2)
  const scoopFromAbove = clamp(plan.scoopFromAbove ?? 0.15, 0, 0.9)
  const falloffRate = clamp(plan.falloffRate ?? (0.34 + 0.2 * bluesiness) * intensity, 0, 1)
  const falloffDepth = clamp(plan.falloffDepth ?? 0.9, 0.15, 2)
  const upwardTurnRate = clamp(plan.upwardTurnRate ?? 0.22, 0, 0.95)
  const midDipRate = clamp(plan.midDipRate ?? (0.18 + 0.2 * bluesiness) * intensity, 0, 0.95)
  const melismaRate = clamp(plan.melismaRate ?? (0.28 + 0.3 * bluesiness) * intensity, 0, 0.95)
  const melismaStyle = plan.melismaStyle ?? (bluesiness >= 0.48 ? 'blue_climb' : 'warm_swell')
  const liveVariance = clamp(plan.liveVariance ?? 0.9, 0.2, 1.8)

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

  const sylIndexAt = new Map()
  soundingIndices.forEach((ni, si) => sylIndexAt.set(ni, si))

  // Clean nominal pitch + singer-personalized live micro-intonation.
  // Composition `inflections` are routed through the shared microtonal melisma toolkit in Step 3
  // when syllables exist (falling back to subtle short-note pitch bends only when dur < 0.26s or syllables are absent).
  const scoreInflections = Array.isArray(take.inflections) ? take.inflections : null
  const scoreBend = clamp(Number.isFinite(take.bend) ? take.bend : 0, 0, 1)
  const appliedInflectionPitch = new Map()
  const appliedInflectionTag = new Map()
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
    const leapMult = absLeap >= 5 ? 1.35 : absLeap >= 3 ? 1.15 : 1.0
    // Gaussian per-note intonation: most notes land comfortably near center; rare wide slips on big leaps
    const noteSigma = pitchScatter * 0.65 * leapMult * (isLead ? 1 : 0.72)
    const directionalLeap =
      absLeap >= 4
        ? Math.sign(leap) * (leapBias * 2.0 + gaussian(singerRand) * 0.6 * liveVariance) * (isLead ? 1 : 0.65)
        : 0
    const cents = (plan.centerCents ?? 0) + gaussian(singerRand) * noteSigma + directionalLeap
    let targetMidi = nominal + cents / 100
    if (scoreInflections && scoreBend > 0.08 && !isMel) {
      const tag = scoreInflections[ni]
      const durSec = baseNotes[ni][1] * beatSec
      if (tag) {
        if (clonedSyls && durSec >= 0.26 && melismaArchetypeForInflection(tag)) {
          // Handled as a slow continuous microtonal melisma curve in Step 3
          appliedInflectionTag.set(ni, tag)
        } else {
          const inf = inflectionBends(tag, scoreBend, durSec)
          targetMidi += inf.midiDelta * voiceBendScale
          if (inf.pitch.length) appliedInflectionPitch.set(ni, inf.pitch)
        }
      }
    }
    baseNotes[ni][0] = round3(targetMidi)
    prevNominal = nominal
  }

  // 2. Micro-timing: singer-personalized phrase-end rubato + pairwise groove lean (conserving total beats!)
  const minSylBeats = 0.135 / beatSec
  let pStart = 0
  while (pStart < baseNotes.length) {
    while (pStart < baseNotes.length && baseNotes[pStart][0] <= 0) pStart++
    if (pStart >= baseNotes.length) break
    let pEnd = pStart
    while (pEnd < baseNotes.length && baseNotes[pEnd][0] > 0) pEnd++

    const phraseLen = pEnd - pStart
    if (phraseLen >= 3 && rubato > 0.05) {
      const lastIdx = pEnd - 1
      const rubatoWanted =
        between(singerRand, 0.025, 0.085) * rubato * Math.min(baseNotes[lastIdx][1], 1.6)
      let borrowed = 0
      for (let i = pStart; i < lastIdx && borrowed < rubatoWanted; i++) {
        const floor = Math.min(baseNotes[i][1], minSylBeats)
        const avail = Math.max(0, baseNotes[i][1] - floor)
        const takeAmt = Math.min(avail * 0.28, rubatoWanted - borrowed)
        if (takeAmt > 0.0005) {
          baseNotes[i][1] = round4(baseNotes[i][1] - takeAmt)
          borrowed += takeAmt
        }
      }
      if (borrowed > 0) {
        baseNotes[lastIdx][1] = round4(baseNotes[lastIdx][1] + borrowed)
      }
    }

    const leanMax = Math.min(0.24, 0.095 * lean)
    let trend = 0
    for (let i = pStart; i + 1 < pEnd; i++) {
      const a = baseNotes[i][1]
      const b = baseNotes[i + 1][1]
      const shorter = Math.min(a, b)
      trend = clamp(trend * 0.42 + between(singerRand, -leanMax, leanMax), -leanMax, leanMax)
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
      const intentionalTag = appliedInflectionTag.get(i)
      const intentionalArchetype = intentionalTag ? melismaArchetypeForInflection(intentionalTag) : null
      const intentionalBends = appliedInflectionPitch.get(i)
      const existingBends = (Array.isArray(syl.pitch) && syl.pitch.length > 0) || Boolean(intentionalBends?.length)

      // Always draw the same number of phraseRand values per sounding note so lead & harmonies stay locked in phase!
      const rMel = phraseRand()
      const rArch = phraseRand()
      const rStart = phraseRand()
      const rEnd = phraseRand()
      const rMid = phraseRand()
      const rStartSt = phraseRand()
      const rEndSt = phraseRand()
      const rDir = phraseRand()

      // A1. Composition-encouraged slow microtonal blues bend routed through the shared melisma toolkit
      if (intentionalArchetype && !inExistingMelisma && !existingBends && durSec >= 0.26) {
        const bendBlues = clamp(Math.max(bluesiness, scoreBend), 0, 1)
        const depthScale = clamp(
          (0.5 + 0.65 * scoreBend) * (0.8 + 0.3 * bluesiness) * voiceBendScale * between(singerRand, 0.9, 1.12),
          0.35,
          1.45,
        )
        const melPhraseRand = prng(`${plan.phraseSeed ?? plan.seed}:mel:${si}`)
        const knots = melismaKnotsFor(
          midi,
          intentionalArchetype,
          depthScale,
          bendBlues,
          overtoneBias,
          melPhraseRand,
          singerRand,
          nextMidi,
        )
        const expanded = expandMicrotonalMelisma(syl, beats, bpm, knots, 0.085, 0.14)
        finalNotes.push(...expanded.notes)
        finalSyls.push(...expanded.syllables)
        continue
      }

      // A2. Singer-preferred continuous microtonal melisma on sustained / cadential vowels
      // (blues-bend singers like Bramwell-07 naturally reach into the same toolkit on >= 0.65s holds)
      const melChance = clamp(melismaRate, 0, 0.92)
      const isBluesPreferred =
        melismaStyle === 'blue_bend' || melismaStyle === 'blue_cry' || melismaStyle === 'blue_fall' || bluesiness >= 0.8
      const minMelSec = isBluesPreferred ? 0.65 : 0.85
      const canMelisma = !inExistingMelisma && !existingBends && durSec >= minMelSec && (syl.phraseEnd || durSec >= minMelSec + 0.22)
      if (canMelisma && rMel < melChance) {
        const archetype = chooseMelismaArchetype(melismaStyle, bluesiness, rArch)
        const depthScale = clamp(
          ((scoopDepth + falloffDepth) * 0.5) * voiceBendScale * between(singerRand, 0.86, 1.16),
          0.25,
          1.55,
        )
        const melPhraseRand = prng(`${plan.phraseSeed ?? plan.seed}:mel:${si}`)
        const knots = melismaKnotsFor(
          midi,
          archetype,
          depthScale,
          bluesiness,
          overtoneBias,
          melPhraseRand,
          singerRand,
          nextMidi,
        )
        const expanded = expandMicrotonalMelisma(syl, beats, bpm, knots)
        finalNotes.push(...expanded.notes)
        finalSyls.push(...expanded.syllables)
        continue
      }

      // B. Expressive start / middle / end pitch bends (`Syllable.pitch`)
      const bends = Array.isArray(syl.pitch) && syl.pitch.length > 0
        ? [...syl.pitch]
        : intentionalBends?.length
          ? intentionalBends.map((p) => ({ ...p, st: round2(p.st * voiceBendScale) }))
          : []
      if (!inExistingMelisma && !existingBends) {
        // Attack scoop (`at: 'start'`) on phrase entries, upward leaps, or downward drops
        const startContext =
          leapIn >= 3
            ? 1.25
            : isPhraseStart
              ? 0.95
              : leapIn <= -3
                ? 0.72
                : 0.22
        const startChance = clamp(scoopRate * startContext, 0, 0.92)
        if (durSec >= 0.2 && rStart < startChance) {
          const fromAbove =
            leapIn <= -4 || (leapIn <= 0 && rDir < scoopFromAbove * (1 + Math.max(0, overtoneBias) * 0.35))
          const undertoneBoost = fromAbove ? 1 : 1 + Math.max(0, -overtoneBias) * 0.22
          const mag = fromAbove
            ? (0.35 + 0.48 * rStartSt) * scoopDepth
            : (0.42 + (0.62 + 0.45 * bluesiness) * rStartSt) * scoopDepth * undertoneBoost
          const st = round2(
            clamp((fromAbove ? mag : -mag) * voiceBendScale * between(singerRand, 0.84, 1.16), -2.4, 2.0),
          )
          bends.push({
            at: 'start',
            len: round2(between(singerRand, 0.2, 0.36)),
            max: round3(between(singerRand, 0.06, 0.145)),
            st,
          })
        }

        // Release fall-off / upward turn (`at: 'end'`) on phrase endings & held vowels
        const endContext =
          syl.phraseEnd && durSec >= 0.34
            ? 1.2
            : durSec >= 0.58
              ? 0.75
              : !nextIsRest && nextMidi !== null && nextMidi > midi && durSec >= 0.32
                ? 0.55
                : 0
        const endChance = clamp(falloffRate * endContext, 0, 0.92)
        if (endChance > 0 && rEnd < endChance) {
          const ascendingNext = !nextIsRest && nextMidi !== null && nextMidi > midi
          const upwardTurn =
            (ascendingNext && rEndSt < upwardTurnRate * 1.15) ||
            (!syl.phraseEnd && overtoneBias > 0.25 && rEndSt < upwardTurnRate * 0.65)
          const undertoneBoost = upwardTurn ? 1 + Math.max(0, overtoneBias) * 0.18 : 1 + Math.max(0, -overtoneBias) * 0.22
          const mag = upwardTurn
            ? (0.38 + 0.45 * rEndSt) * falloffDepth * undertoneBoost
            : (0.4 + (0.62 + 0.45 * bluesiness) * rEndSt) * falloffDepth * undertoneBoost
          const st = round2(
            clamp((upwardTurn ? mag : -mag) * voiceBendScale * between(singerRand, 0.84, 1.16), -2.5, 2.0),
          )
          bends.push({
            at: 'end',
            len: round2(between(singerRand, 0.22, 0.4)),
            max: round3(between(singerRand, 0.095, 0.22)),
            st,
          })
        }

        // Mid-vowel inflection (`at: 'middle'`): subtle expressive sigh without pulling the held note off-key
        const midChance = durSec >= 0.72 ? clamp(midDipRate, 0, 0.85) : 0
        if (rMid < midChance) {
          const upwardSwell = overtoneBias > 0.35 && rDir < 0.45 + overtoneBias * 0.3
          const sign = upwardSwell ? 1 : -1
          const mag = between(singerRand, 0.08, 0.2) * (0.5 + 0.5 * bluesiness) * ((scoopDepth + falloffDepth) * 0.5)
          const st = round2(clamp(sign * mag * voiceBendScale, -0.42, 0.32))
          bends.push({
            at: 'middle',
            len: round2(between(singerRand, 0.18, 0.3)),
            max: round3(between(singerRand, 0.08, 0.15)),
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
  const baseEpilarynx = take.epilarynx ?? 0.16
  const baseVibrato = take.vibrato ?? 28
  const baseVibRate = take.vibratoRate ?? 5.8
  const baseGlide = take.glide ?? 0.025
  const baseDrift = take.drift ?? 3.5

  return safeThroat({
    ...take,
    notes: finalNotes,
    ...(finalSyls ? { syllables: finalSyls } : {}),
    pressure: round2(clamp(basePressure + (effort.pressureDelta ?? 0), 6.5, 11.5)),
    tension: round3(clamp(baseTension + (effort.tensionDelta ?? 0), 0.32, 0.8)),
    breathiness: round3(clamp(baseBreath + (effort.breathinessDelta ?? 0), 0.03, 0.46)),
    brightness: round3(clamp(baseBright + (effort.brightnessDelta ?? 0), 0.15, 0.94)),
    epilarynx: round3(clamp(baseEpilarynx + (effort.epilarynxDelta ?? 0), 0.0, 0.55)),
    vibrato: round2(clamp(baseVibrato * (effort.vibratoScale ?? 1), 6, 76)),
    vibratoRate: round2(clamp(baseVibRate + (effort.vibratoRateDelta ?? 0), 4.4, 7.2)),
    glide: round4(clamp(baseGlide * (effort.glideScale ?? 1), 0.011, 0.068)),
    drift: round2(clamp(baseDrift * (effort.driftScale ?? 1), 0.8, 5.5)),
    // Explicitly preserve physical vocal-tract anatomy untouched
    ...(take.body !== undefined ? { body: take.body } : {}),
  })
}

/**
 * Reconciles a syllable-to-note count mismatch on legacy archived takes (e.g., early
 * Spanish Songs recorded before `notes.rs` routed `Lang::Es` through `SpanishG2P`).
 * No-op whenever `syllables.length === sounding`. Preserves exact total beat duration:
 * - If more syllables than notes: splits the longest sounding note in half (same pitch)
 *   until counts match.
 * - If fewer syllables than notes: extends the syllable standing on the longest sounding
 *   note with a `"~"` melisma continuation syllable (moving coda & end flags to the tail).
 */
export function reconcileSyllableMismatch(take, syllables) {
  if (!take?.notes?.length || !Array.isArray(syllables) || !syllables.length) {
    return { take, syllables }
  }
  const soundingCount = take.notes.filter((n) => n[0] > 0).length
  if (soundingCount === 0 || soundingCount === syllables.length) {
    return { take, syllables }
  }

  const notes = take.notes.map((n) => [n[0], n[1]])
  const syls = syllables.map((s) => ({
    ...s,
    onset: Array.isArray(s.onset) ? [...s.onset] : [],
    coda: Array.isArray(s.coda) ? [...s.coda] : [],
  }))

  let curSounding = soundingCount
  let guard = 0
  while (syls.length > curSounding && guard++ < 64) {
    let bestIdx = -1
    let bestBeats = -1
    for (let i = 0; i < notes.length; i++) {
      if (notes[i][0] > 0 && notes[i][1] > bestBeats) {
        bestBeats = notes[i][1]
        bestIdx = i
      }
    }
    if (bestIdx < 0) break
    const [midi, dur] = notes[bestIdx]
    const firstHalf = round4(dur / 2)
    const secondHalf = round4(dur - firstHalf)
    notes.splice(bestIdx, 1, [midi, firstHalf], [midi, secondHalf])
    curSounding++
  }

  guard = 0
  while (syls.length < curSounding && guard++ < 64) {
    let bestSylIdx = -1
    let bestBeats = -1
    let sIdx = 0
    for (let i = 0; i < notes.length; i++) {
      if (notes[i][0] <= 0) continue
      if (sIdx < syls.length && notes[i][1] > bestBeats) {
        bestBeats = notes[i][1]
        bestSylIdx = sIdx
      }
      sIdx++
    }
    if (bestSylIdx < 0) bestSylIdx = syls.length - 1
    const base = syls[bestSylIdx]
    const cont = {
      text: '~',
      onset: [],
      nucleus: { ...base.nucleus },
      coda: base.coda,
      melisma: true,
      wordEnd: base.wordEnd,
      phraseEnd: base.phraseEnd,
      ...(base.offglideShare !== undefined ? { offglideShare: base.offglideShare } : {}),
    }
    base.coda = []
    base.wordEnd = false
    base.phraseEnd = false
    syls.splice(bestSylIdx + 1, 0, cont)
  }

  return {
    take: { ...take, notes, syllables: syls },
    syllables: syls,
  }
}
