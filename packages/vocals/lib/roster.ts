// Typed bridge to the shared ikuradio choir roster (`packages/ui/public/roster.js`).
//
// Studio uses this module when casting choir members for a new Song: each
// voice gets a distinct robot singer (weighted by mood affinity while keeping
// wide variety), and their baseline physical throat is anchored in their
// `voice` profile. Live performance variation (groove, intonation, undertone/
// overtone leaning, scoops, bends, melismas, dynamics) happens later in the
// browser Receiver (`packages/ui/public/choir.js`), never baked in Studio.

import type { BodyMix, Breath, Singer } from 'melody'
import type { Throat } from './humanize.js'
// @ts-expect-error — shared browser ES module in packages/ui/public/roster.js
import * as rawRoster from '../../ui/public/roster.js'

export type MelismaStyle =
  | 'blue_bend'
  | 'blue_cry'
  | 'blue_fall'
  | 'blue_climb'
  | 'blue_dip'
  | 'warm_swell'
  | 'operatic_bloom'
  | 'straight_pure'

/** Fixed physical vocal-tract anatomy & baseline timbre for one robot singer. */
export type SingerVoice = {
  bodyMix: BodyMix
  pressure: number
  tension: number
  breathiness: number
  brightness: number
  epilarynx: number
  roughness: number
  ventricular?: number
  vibrato: number
  vibratoRate: number
  glide: number
  drift: number
}

/** Personalized live-performance traits (groove, intonation, color, mannerisms). */
export type SingerStyle = {
  /** Habitual pitch center offset in cents (-10..+10; negative = earthy/flat, positive = bright/high). */
  tuningBias: number
  /** Per-note intonation scatter in cents (0.8..8.5). */
  pitchScatter: number
  /** Directional tendency on wide leaps (-1 = undershoots, +1 = overshoots). */
  leapBias: number
  /** Spectral & bend leaning (-1 = dark/undertone/downward, +1 = bright/overtone/ringing). */
  overtoneBias: number
  /** Habitual groove placement in seconds (negative = ahead/pushing, positive = laid-back/behind). */
  pocketSec: number
  /** Timing looseness around the singer's pocket (0.2..1.8). */
  timingJitter: number
  /** Phrase-end lengthening / rubato appetite (0.1..1.8). */
  rubato: number
  /** Internal pairwise syllable lean / swing feel (0.15..1.8). */
  lean: number
  /** Probability scale for attack scoops (`at: 'start'`, 0.05..0.95). */
  scoopRate: number
  /** Depth multiplier for attack scoops (0.2..1.7). */
  scoopDepth: number
  /** Tendency to drop into notes from above on downward moves (0..0.7). */
  scoopFromAbove: number
  /** Probability scale for phrase-end fall-offs / sighs (`at: 'end'`, 0.05..0.95). */
  falloffRate: number
  /** Depth multiplier for fall-offs (0.2..1.7). */
  falloffDepth: number
  /** Tendency for upward turns / anticipations before ascending notes (0..0.8). */
  upwardTurnRate: number
  /** Probability scale for mid-vowel dips (`at: 'middle'`, 0.02..0.85). */
  midDipRate: number
  /** Probability scale for continuous microtonal melismas on long held vowels (0.04..0.92). */
  melismaRate: number
  /** Preferred microtonal melisma contour archetype. */
  melismaStyle: MelismaStyle
  /** Inherent blues/soul microtonal inflection appetite (0.04..0.98). */
  bluesiness: number
  /** Dynamic/volume breathing amplitude across phrases (0.04..0.22). */
  dynamicSwing: number
  /** Vocal effort/timbre spontaneity across phrases (0.25..1.5). */
  effortSwing: number
  /** Vibrato depth spontaneity across takes (0.08..0.42). */
  vibratoSwing: number
  /** Overall performance-to-performance variance (0.35..1.45). */
  liveVariance: number
}

export type SingerProfile = {
  id: string
  name: string
  body: Singer
  /** Which Show roster this singer belongs to (`'main'` when omitted, `'joulu'` for ikuradio · joulu). */
  roster?: string
  isDefault?: boolean
  archetype: string
  backstory: string
  affinities: readonly string[]
  voice: SingerVoice
  style: SingerStyle
}

export const ROSTER: readonly SingerProfile[] = rawRoster.ROSTER
export const DEFAULT_SINGERS: Readonly<Record<Singer, SingerProfile>> = rawRoster.DEFAULT_SINGERS
export const NAMED_SINGERS: readonly SingerProfile[] = rawRoster.NAMED_SINGERS

export const namedSingersFor = (roster = 'main'): readonly SingerProfile[] => rawRoster.namedSingersFor(roster)
export const singerById = (id?: string): SingerProfile | undefined => rawRoster.singerById(id)
export const defaultSingerFor = (body: Singer): SingerProfile => rawRoster.defaultSingerFor(body)
export const resolveSinger = (entry?: { id?: string; body?: Singer }): SingerProfile =>
  rawRoster.resolveSinger(entry)

/** All named (non-default) choir members of a given vocal kind for a Show roster (`'main'` by default). */
export const singersOfKind = (body: Singer, roster = 'main'): readonly SingerProfile[] =>
  namedSingersFor(roster).filter((s) => s.body === body)

const round2 = (n: number) => Math.round(n * 100) / 100
const round3 = (n: number) => Math.round(n * 1000) / 1000
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * Casts one named singer of kind `body` for a new Song from the requested Show
 * `roster` (`'main'` by default, or `'joulu'`).
 * Singers whose `affinities` match words in `mood` receive a moderate weight
 * bonus (~60% pull toward fitting personalities, ~40% open serendipity), while
 * excluding singers already cast in the same choir.
 */
export function pickSinger(
  body: Singer,
  random: () => number = Math.random,
  opts: { mood?: string; exclude?: ReadonlySet<string>; roster?: string } = {},
): SingerProfile {
  const pool = singersOfKind(body, opts.roster ?? 'main')
  const candidates = opts.exclude?.size ? pool.filter((s) => !opts.exclude!.has(s.id)) : pool
  const list = candidates.length ? candidates : pool
  if (!list.length) return defaultSingerFor(body)

  const moodText = (opts.mood ?? '').toLowerCase()
  const weights = list.map((singer) => {
    if (!moodText || !singer.affinities.length) return 1
    let hits = 0
    for (const kw of singer.affinities) {
      if (moodText.includes(kw.toLowerCase())) hits++
    }
    return 1 + Math.min(3, hits) * 1.4
  })

  const total = weights.reduce((sum, w) => sum + w, 0)
  let target = random() * total
  for (let i = 0; i < list.length; i++) {
    target -= weights[i]!
    if (target <= 0) return list[i]!
  }
  return list[list.length - 1]!
}

/**
 * Builds a Studio baseline `Throat` anchored on a singer's physical voice
 * profile, shaped gently by the Song's `breath` ('soft' | 'plain' | 'pressed')
 * and voice role ('lead' | 'harmony').
 *
 * Guarantees Chimera-safe ranges (never sets `fry`, keeps `brightness` in
 * `[0.15, 0.92]`, `vibratoRate` in `[4.8, 6.8]`, `soft` pressure `<= 8.4`,
 * `pressed` pressure `>= 9.6`).
 */
export function throatFromProfile(
  profile: SingerProfile,
  random: () => number = Math.random,
  breath?: Breath,
  opts: { role?: 'lead' | 'harmony'; morph?: number } = {},
): Throat {
  const v = profile.voice
  const isHarmony = opts.role === 'harmony'
  const jitter = (span: number) => (random() - 0.5) * 2 * span

  // Map singer's baseline pressure relative to [7.8..10.5] into 0..1 for breath scaling
  const rel = clamp((v.pressure - 7.8) / 2.7, 0, 1)
  let pressure: number
  let tensionDelta = 0
  let breathDelta = 0
  let epilarynxDelta = 0

  if (breath === 'soft') {
    pressure = clamp(7.35 + rel * 0.85 + jitter(0.15), 7.2, 8.38)
    tensionDelta = -0.04
    breathDelta = 0.04
    epilarynxDelta = -0.04
  } else if (breath === 'pressed') {
    pressure = clamp(9.72 + rel * 0.95 + jitter(0.15), 9.62, 10.85)
    tensionDelta = 0.04
    breathDelta = -0.04
    epilarynxDelta = 0.04
  } else {
    pressure = clamp(v.pressure + jitter(0.18), 7.3, 10.8)
  }

  // Optional extra vocal-tract morph when a Perspective asks for > 0.15 morph
  const extraMorph = clamp((opts.morph ?? 0.15) - 0.15, 0, 0.85)
  let body: BodyMix = {
    female: round2(clamp(v.bodyMix.female, 0, 1)),
    child: round2(clamp(v.bodyMix.child, 0, 1)),
  }
  if (extraMorph > 0.001) {
    const tf = random()
    const tc = random() * (1 - tf * 0.5)
    const k = extraMorph * (0.35 + 0.65 * random())
    body = {
      female: round2(clamp(body.female + (tf - body.female) * k, 0, 1)),
      child: round2(clamp(body.child + (tc - body.child) * k, 0, 1)),
    }
  }

  const brightness = round2(
    clamp(v.brightness + (isHarmony ? -0.04 : 0) + jitter(0.025), 0.15, 0.92),
  )
  const epilarynx = round2(
    clamp((v.epilarynx + epilarynxDelta + jitter(0.02)) * (isHarmony ? 0.78 : 1), 0, 0.5),
  )
  const tension = round2(clamp(v.tension + tensionDelta + jitter(0.02), 0.35, 0.75))
  const breathiness = round2(clamp(v.breathiness + breathDelta + jitter(0.015), 0.05, 0.42))
  const roughness = round2(clamp(v.roughness + jitter(0.01), 0, 0.28))
  const vibratoRate = round2(clamp(v.vibratoRate + jitter(0.12), 4.8, 6.8))
  const glide = round3(clamp(v.glide + jitter(0.003), 0.012, 0.06))
  const drift = round2(clamp(v.drift + jitter(0.25), 1.5, 7.5))

  return {
    pressure: round2(pressure),
    tension,
    breathiness,
    brightness,
    epilarynx,
    roughness,
    ...(v.ventricular ? { ventricular: round2(clamp(v.ventricular, 0, 0.25)) } : {}),
    vibratoRate,
    glide,
    drift,
    body,
  }
}
