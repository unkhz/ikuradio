// The guide: a part's melody slowed to its skeleton, for the Music to follow.
//
// The Music listens to the shape of the pitches and grows its bed after
// them. A sung line moves too fast for it: eighth notes come and go, and
// the Music chases each one and loses the line. So the lead also hums a
// guide, for the Music alone: the note sounding on every second beat, held
// until the next, the same notes merged into one, the breaths between lines
// held through. The tune is still there, slowly, like a bass player's
// reading of a melody.

import type { Note, Phrase } from './fit.js'
import { degreeToMidi, harmonyModeOf, type Key } from './scale.js'
import {
  applyModulationPivot,
  chordPitchClasses,
  chromaticCounterpoint,
  chromaticSteps,
  colorizeSpecs,
  diatonicToChromaticSpecs,
  mod12,
  nearestScaleDegree,
  shiftChords,
  tonicizedSteps,
} from './chromatic.js'
import {
  applyDeparture,
  applyVoicing,
  defaultVoicingFor,
  patternChangePoints,
  patternSpecs,
  type PatternId,
  type SectionRole,
} from './patterns.js'
import { coupledGumbel, coupledUniform, forkWrongness, seedOf } from './wrongness.js'

/** How often the guide moves, at most, in beats. */
export const guideStep = 2

/**
 * A phrase slowed to its skeleton, lasting `beats` beats: the degree
 * sounding at every `step` beats, held, the rest bridged by holding the last
 * note through it. The same degree twice in a row is one note.
 */
export function slowPhrase(phrase: Phrase, beats: number, step = guideStep): Note[] {
  const length = phrase.notes.reduce((sum, [, b]) => sum + b, 0) + phrase.rest
  // the phrase as it is written, stretched or squeezed to the line's own time
  const scale = length > 0 ? beats / length : 1
  const sounding = (t: number) => {
    let at = 0
    let last = phrase.notes[0]?.[0] ?? 0
    for (const [degree, b] of phrase.notes) {
      if (t < at + b * scale) return degree
      at += b * scale
      last = degree
    }
    return last
  }
  const slow: [number, number][] = []
  for (let t = 0; t < beats - 1e-9; t += step) {
    const held = Math.min(step, beats - t)
    const degree = sounding(t)
    const before = slow.at(-1)
    if (before && before[0] === degree) before[1] += held
    else slow.push([degree, held])
  }
  return slow
}

/**
 * The guide for a section of lines, each line's phrase slowed and laid end
 * to end, each lasting as many beats as its line does. Notes that meet at a
 * line's edge on the same degree are joined.
 */
export function slowSection(lines: { phrase: Phrase; beats: number }[], step = guideStep): Note[] {
  const notes: [number, number][] = []
  for (const { phrase, beats } of lines) {
    for (const [degree, b] of slowPhrase(phrase, beats, step)) {
      const before = notes.at(-1)
      if (before && before[0] === degree) before[1] += b
      else notes.push([degree, b])
    }
  }
  return notes
}

// ---------------------------------------------------------------------------
// The two-voice guide.
//
// The guide comes first now. Before any melody, each section is given a
// harmony of its own, out of its words: where the words lean, the chord
// changes; where a line ends, or a comma falls, it breathes. It leaves
// home, travels, with its furthest point late in the section, and comes back
// with a cadence: half, on the fifth degree, into whatever follows, or
// whole, the fifth then home, at the end of a chorus or an iteration. The
// path is sampled among good ones, by the section's own wrongness, so the
// same iteration always has the same harmony, and last iteration's guide
// pulls gently, so the harmony drifts instead of jumping.
//
// It is sung by two voices: a low one that moves like a bass, roots and
// inversions, and a slow high one above it. Between them, the old rules of
// counterpoint: thirds, sixths and tenths on the changes, fifths and
// octaves at the start and the cadences, contrary motion before parallel,
// never fifths or octaves in parallel, and at the end a closing in by step.
// Every chord is written down as it is meant, root, bass, upper voice,
// length and function, so nothing after it has to guess the harmony from a
// sound.


/** One sung syllable of a section, as the bar fit placed it: when, how long, how it leans, and what follows it. */
export type TimedSyllable = {
  /** Its onset, in beats from the start of the section. */
  at: number
  /** How long it is sung, in beats. */
  beats: number
  /** 0 none, 1 main, 2 lesser. */
  stress: number
  /** Whether it begins a word. */
  begins: boolean
  /** Whether a comma, or a stop, follows it: a lighter phrase point. */
  comma: boolean
  /** Whether the line ends after it: a cadence point. */
  lineEnd: boolean
  /** In the number line, whether it begins a number's scale word, "thousand", "million": a harmonic step. */
  group?: boolean
}

/** How far a chord stands from home: home itself, away from it, or in the tension that wants to return. */
export type ChordFunction = 'home' | 'away' | 'tension'

/** Triad quality when a chord steps outside the 7-note mode (chromatic, tonicized, or modulated). */
export type ChordQuality = 'major' | 'minor' | 'diminished' | 'augmented'

/** Optional jazz/blues chord extension added when harmonic `color` rises above 0. */
export type ChordExtension = '7' | 'maj7' | 'min7' | 'm7b5' | '6' | '9' | 'maj9' | 'min9'

/** Which semitone idiom a chromatic progression favors. */
export type ChromaticFlavor = 'approach' | 'descent' | 'climb' | 'roam'

/** A chord of the guide, as it is meant: degrees are scale steps of the key, the voices' in a shared frame. */
export type GuideChord = {
  /** Its onset and length, in beats from the start of the section. */
  at: number
  beats: number
  /** The scale degree its triad is built on, 0 to 6 (nearest scale degree when chromatic). */
  root: number
  /** The lower voice's degree, in the frame. */
  bass: number
  /** The upper voice's first degree, in the frame. */
  upper: number
  function: ChordFunction
  /** Chromatic root in semitones above the Song's tonic (0..11), when chromatic/tonicized/modulated. */
  semitone?: number
  /** Triad quality for chromatic/tonicized/modulated chords. */
  quality?: ChordQuality
  /** Optional jazz/blues extension (`7`, `maj7`, `min7`, `m7b5`, `6`, `9`, `maj9`, `min9`). */
  extension?: ChordExtension
  /** Lower voice offset in semitones from `frameTonic` (57), when chromatic/tonicized/modulated. */
  bassSemitone?: number
  /** Upper voice offset in semitones from `frameTonic` (57), when chromatic/tonicized/modulated. */
  upperSemitone?: number
  /** Optional leading-tone/approach/7th pitch offset (semitones from `frameTonic`) exposed in the guide. */
  leadSemitone?: number
  /** Active tonal center in semitones above Song tonic (`0` = home, `1..11` = tonicized/modulated center). */
  center?: number
}

/** A section's two-voice guide. */
export type TwoVoiceGuide = {
  beats: number
  chords: GuideChord[]
  /** The lower voice, a note a chord: [degree, beats]. */
  lower: [number, number][]
  /** The upper voice, one or two notes a chord: [degree, beats]. */
  upper: [number, number][]
  /** Which chord is the furthest from home: the arc's turning point. */
  furthest: number
}

/** How a section ends: on the fifth degree, open, into what follows, or home, through the fifth. */
export type Ending = 'half' | 'full'

/** The costs a guide is composed by, in one place, so a tweak is one number. */
export const guideCosts = {
  /** What each chord change costs, against what the words' leaning gains: only the strongest leaning buys one. */
  change: 2.5,
  /** How much a change gains: on a stressed syllable, more on beats 1 and 3; on a long note; on a word starting on 1 or 3; on a phrase point. */
  stressed: 2,
  strongBeat: 1,
  longNote: 1.5,
  wordOnBeat: 1,
  lineStart: 3,
  afterComma: 2,
  numberGroup: 3,
  barLine: 0.3,
  /** How sharply the path of chords keeps to the arc, and how adventurous its sampling is. */
  arc: 0.6,
  temperature: 0.7,
  /** How much matching last iteration's chord at the same place gains. */
  guidePull: 0.4,
  /** What a diminished or augmented chord costs where the path is free: passed through now and then, never a resting place. */
  unstable: 1.5,
}

/** The lowest and highest chord in beats and seconds: at least one beat and 0.6 s, at most two bars and 6 s. */
export function chordLengths(bpm: number): { least: number; most: number } {
  const half = (x: number) => Math.round(x * 2) / 2
  const least = Math.max(1, Math.ceil(((0.6 * bpm) / 60) * 2) / 2)
  const most = Math.max(least, Math.min(8, Math.floor(((6 * bpm) / 60) * 2) / 2))
  return { least: half(least), most: half(most) }
}

/** How far each chord of the mode stands from home: the tonic's family, the subdominant's, the dominant's. */
const distance = [0, 1.2, 0.7, 1, 2, 0.5, 2] as const
const functionOf = (root: number): ChordFunction => (distance[root]! >= 2 ? 'tension' : distance[root]! >= 1 ? 'away' : 'home')

/**
 * Where the chords change: the start, and then the places the words lean
 * on most, each chord between `least` and `most` beats long.
 */
export function changePoints(syllables: readonly TimedSyllable[], beats: number, bpm: number): number[] {
  const { least, most } = chordLengths(bpm)
  if (beats < least * 2) return [0]
  const grid = Math.round(beats * 2)
  const gain = new Array<number>(grid + 1).fill(0)
  for (let p = 0; p <= grid; p++) if ((p / 2) % 4 === 0) gain[p] = guideCosts.barLine
  for (const [i, s] of syllables.entries()) {
    const p = Math.round(s.at * 2)
    if (p <= 0 || p >= grid) continue
    const onStrong = (p / 2) % 4 === 0 || (p / 2) % 4 === 2
    let g = 0
    if (s.stress === 1) g += guideCosts.stressed + (onStrong ? guideCosts.strongBeat : 0)
    if (s.beats >= 1) g += guideCosts.longNote
    if (s.begins && onStrong) g += guideCosts.wordOnBeat
    const before = syllables[i - 1]
    if (before?.lineEnd) g += guideCosts.lineStart
    else if (before?.comma) g += guideCosts.afterComma
    if (s.group) g += guideCosts.numberGroup
    gain[p] = Math.max(gain[p]!, g)
  }
  // the best placement of changes: best[p] the most gained with a change at p
  const [lo, hi] = [Math.round(least * 2), Math.round(most * 2)]
  const best = new Array<{ value: number; from: number }>(grid + 1).fill({ value: -Infinity, from: -1 })
  best[0] = { value: 0, from: -1 }
  // the last chord, the cadence's arrival, is under the last sung syllable, never only in the rest
  // after it; it is held through that rest however long it is, as it is held through the tail
  const lastSung = syllables.length ? Math.round(syllables.at(-1)!.at * 2) : grid
  for (let p = lo; p <= grid; p++) {
    if (p !== grid && (grid - p < lo || p > lastSung)) continue
    const [first, last] = p === grid ? [Math.min(p - hi, lastSung - lo), Math.min(p - lo, lastSung)] : [p - hi, p - lo]
    for (let q = Math.max(0, first); q <= last; q++) {
      if (best[q]!.value === -Infinity) continue
      const value = best[q]!.value + (p === grid ? 0 : gain[p]! - guideCosts.change)
      if (value > best[p]!.value) best[p] = { value, from: q }
    }
  }
  if (best[grid]!.value === -Infinity) return [0]
  const points: number[] = []
  for (let p = best[grid]!.from; p > 0; p = best[p]!.from) points.unshift(p / 2)
  return [0, ...points]
}

const clamp01 = (x: number | undefined) => Math.max(0, Math.min(1, Number.isFinite(x) ? x! : 0))

/** What moving from one chord's root to the next costs: by a fourth or fifth, by step, to its relative, or staying. */
function moveCost(a: number, b: number, clarity = 0, color = 0, mode?: readonly number[]): number {
  const d = (((b - a) % 7) + 7) % 7
  let cost = d === 3 || d === 4 ? 0.3 : d === 1 || d === 6 ? 0.6 : d === 2 || d === 5 ? 0.7 : 2.5
  if (a === 4 && b === 0) cost -= 0.2
  if (a === 6) cost += b === 0 ? -0.2 : 1.5
  if (clarity > 0) {
    // At higher harmonic clarity, allow bright tonic pedals (I -> I) and primary holds (IV -> IV, V -> V)
    if (a === 0 && b === 0) cost -= 2.25 * clarity
    else if (a === b && (a === 3 || a === 4)) cost -= 1.7 * clarity
    // Slightly reward direct primary-triad moves (I <-> IV, I <-> V, IV -> V)
    if (a !== b && (a === 0 || a === 3 || a === 4) && (b === 0 || b === 3 || b === 4)) {
      cost -= 0.2 * clarity
    }
  }
  if (color > 0) {
    // Jazz circle-of-fifths motion (iii -> vi -> ii -> V -> I) and blues retrogressions (V -> IV -> I)
    if (a === 1 && b === 4) cost -= 0.9 * color
    if (a === 5 && b === 1) cost -= 0.45 * color
    if (a === 2 && b === 5) cost -= 0.35 * color
    if (a === 4 && b === 3) cost -= 0.5 * color
    if (a === 3 && b === 0) cost -= 0.45 * color
    if (a === 0 && b === 3) cost -= 0.25 * color
    // Unstable diminished/half-diminished chords (e.g. Aeolian iiø7) should resolve down a fifth (iiø7 -> V) or up to tonic, not hang into bVI/bVII
    if (mode && !stable(a, mode) && d !== 3 && !(a === 6 && b === 0)) {
      cost += 1.8 * color
    }
  }
  return cost
}

/**
 * Whether the triad on a degree of the mode is major or minor: a third of
 * three or four semitones and a perfect fifth. The diminished and augmented
 * triads are not; a mode has them in different places, dorian on its sixth,
 * mixolydian on its third, aeolian on its second.
 */
export function stable(root: number, mode: readonly number[]): boolean {
  const h = harmonyModeOf(mode)
  const r = ((root % 7) + 7) % 7
  const above = (steps: number) => (((h[(r + steps) % 7]! - h[r]!) % 12) + 12) % 12
  return (above(2) === 3 || above(2) === 4) && above(4) === 7
}

/**
 * Which chords a section's guide takes (plan "Progressions, roaming and
 * coming home"): sampled along the arc, roaming, as `temperature` allows and
 * pulled by last iteration's chords as much as `pull`; or a known
 * progression's roots, in degrees of whatever mode the Song is in, laid over
 * the words' change points by place. A known progression without its roots
 * names where they are to be found, `scientist` for a critic's favourites.
 */
export type Progression = {
  style: 'roaming' | 'known' | 'chromatic' | 'tonicize'
  known?: { from: string; roots?: number[] }
  /** For `chromatic`: which semitone idiom to favor (`approach`, `descent`, `climb`, `roam`). */
  chromatic?: ChromaticFlavor
  /** For `tonicize`: target secondary tonal center in semitones above Song tonic (1..11). */
  target?: number
  /** Whole-section key modulation in semitones (e.g. +1 half-step lift, +2 whole-step, +3 relative, +4 mediant, +5 subdominant, -2 drop). */
  shift?: number
  temperature: number
  pull: number
  /** 0..1 primary-triad harmonic clarity (0 = rich secondary wandering ii/iii/vi, 1 = bright I-IV-V + tonic pedals). */
  clarity?: number
  /** 0..1 accompaniment voicing directness (0 = 16th-c. chorale counterpoint, 1 = grounded root-position block triads). */
  grounding?: number
  /** 0..1 blues/jazz harmonic color (0 = triads, 0.5 = 7ths & ii-V-I, 1 = dom7 I7/IV7, 9ths, tritone-sub & blues turnarounds). */
  color?: number
  /** Cyclic chord pattern (`free` = through-composed, or `drone`/`shuttle`/`folk`/`blues-8`/`blues-12`/`pop-4`/`jazz`/`chromatic`). */
  pattern?: PatternId
  /** 0..1 harmonic change pace (0 = 2–4 bar holds on bar grid, 0.5 = 1 bar, 0.75 = half-bar, 0.85+ = word-stress driven). */
  chordPace?: number
  /** 0..1 pattern-breaking freedom (0 = strictly obey pattern, 1 = secondary dominants, quick-fours, borrowing, tritone subs). */
  departure?: number
  /** 0..1 chord voicing density (0 = bare triads, 0.45 = blues dominant 7ths, 0.7 = jazz 7ths, 0.9 = 9ths & color shells). */
  voicing?: number
}

/** How a section's chords are chosen unless a Perspective says otherwise: roaming, as the guide always has. */
export const roaming: Progression = { style: 'roaming', temperature: guideCosts.temperature, pull: guideCosts.guidePull }

/** Where among `length` things the `i`th of `count` places falls, by its relative position. */
const byPlace = (i: number, count: number, length: number) => Math.round((i / Math.max(1, count - 1)) * (length - 1))

/**
 * A known progression's roots over `count` change points, by relative
 * place: a long progression is thinned, a short one held longer. Where the
 * section is `fixed` (its departure, its cadence), the progression gives way.
 */
export function laidByPlace(count: number, roots: readonly number[], fixed: ReadonlyMap<number, number> = new Map()): number[] {
  return Array.from({ length: count }, (_, i) => fixed.get(i) ?? roots[byPlace(i, count, roots.length)]!)
}

/**
 * The roots of `count` chords: the first `departure`, the last the cadence,
 * and those between sampled along the arc, rising to their furthest point
 * late in the section. `previous` is last iteration's roots, a gentle pull.
 * Given the `mode`, a diminished or augmented chord is passed through only
 * now and then. Given a known `progression` with its roots, those fill
 * the places between the departure and the cadence instead.
 */
export function chordPath(
  count: number,
  ending: Ending,
  random: () => number,
  {
    departure = 0,
    previous,
    mode,
    progression = roaming,
  }: { departure?: number; previous?: readonly number[]; mode?: readonly number[]; progression?: Progression } = {},
): number[] {
  if (count <= 0) return []
  if (count === 1) return [ending === 'full' ? 0 : departure]
  const fixed = new Map<number, number>([[0, departure]])
  if (ending === 'full') {
    fixed.set(count - 1, 0)
    fixed.set(count - 2, 4)
  } else fixed.set(count - 1, 4)
  if (count === 2 && ending === 'full') fixed.delete(0)
  const known = progression.style === 'known' ? progression.known?.roots : undefined
  if (known?.length) return laidByPlace(count, known, fixed)
  const clarity = clamp01(progression.clarity)
  const color = clamp01(progression.color)
  // Draw cadence roll unconditionally when color > 0 so crossing 0.45 never shifts downstream draws
  // (while keeping color === 0 bit-for-bit identical to fixtures/chord-paths.json).
  const cadRoll = color > 0 ? random() : 1
  if (color >= 0.45 && ending === 'full' && count >= 4) {
    // At higher harmonic color, open cadences to blues V -> IV -> I turnarounds or jazz ii -> V -> I
    const bluesShare = 0.35 * color * (0.5 + 0.7 * clarity)
    if (cadRoll < bluesShare) {
      fixed.set(count - 3, 4)
      fixed.set(count - 2, 3)
    } else if (cadRoll < bluesShare + 0.45 * color && (!mode || stable(1, mode) || color >= 0.6)) {
      fixed.set(count - 3, 1)
    }
  }
  const secondaryPenalty = (root: number) => {
    if (clarity <= 0) return 0
    if (root === 2) return 2.6 * clarity
    if (root === 1) return 2.1 * clarity * (1 - 0.55 * color)
    if (root === 6) return 2.2 * clarity
    if (root === 5) return 1.2 * clarity
    return 0
  }
  const arcWeight = guideCosts.arc * (1 - 0.65 * clarity)
  const target = (i: number) => {
    const x = count === 1 ? 0 : i / (count - 1)
    return x <= 0.75 ? (1.6 * x) / 0.75 : 1.6
  }
  const pull = (i: number, root: number) => {
    if (!previous?.length) return 0
    return previous[byPlace(i, count, previous.length)] === root ? -progression.pull : 0
  }
  const node = (i: number, root: number) =>
    fixed.has(i)
      ? fixed.get(i) === root
        ? 0
        : Infinity
      : arcWeight * Math.abs(distance[root]! - target(i)) +
        secondaryPenalty(root) +
        pull(i, root) +
        (mode && !stable(root, mode) ? guideCosts.unstable : 0)
  const weight = (cost: number) => (Number.isFinite(cost) ? Math.exp(-cost / progression.temperature) : 0)
  // forward: how well each root can be reached at each chord
  const forward: number[][] = []
  for (let i = 0; i < count; i++) {
    forward.push(
      Array.from({ length: 7 }, (_, r) => {
        const here = weight(node(i, r))
        if (i === 0) return here
        let sum = 0
        for (let q = 0; q < 7; q++) sum += forward[i - 1]![q]! * weight(moveCost(q, r, clarity, color, mode))
        return sum * here
      }),
    )
  }
  // backward: sample the path from the end (exact-distribution Gumbel-Max when seeded via wrongness)
  const baseSeed = seedOf(random)
  const pick = (step: number, weights: number[]) => {
    if (baseSeed !== undefined) {
      let bestR = -1
      let bestScore = -Infinity
      for (let r = 0; r < weights.length; r++) {
        const w = weights[r]!
        if (w <= 0) continue
        const score = Math.log(w) + coupledGumbel(baseSeed, step, r)
        if (score > bestScore) {
          bestScore = score
          bestR = r
        }
      }
      if (bestR >= 0) return bestR
    }
    const total = weights.reduce((a, b) => a + b, 0)
    let left = random() * total
    for (const [r, w] of weights.entries()) if ((left -= w) <= 0 && w > 0) return r
    return weights.findLastIndex((w) => w > 0)
  }
  const roots = new Array<number>(count)
  roots[count - 1] = pick(count - 1, forward[count - 1]!)
  for (let i = count - 2; i >= 0; i--) roots[i] = pick(i, forward[i]!.map((f, q) => f * weight(moveCost(q, roots[i + 1]!, clarity, color, mode))))
  return roots
}

/** The frame the two voices are heard in: the key's tonic where a woman or child sings it. */
const frameTonic = 57
/** Where each voice may go, in degrees of the frame: the lower about an octave below the upper. */
const lowerWindow = [-7, 0] as const
const upperWindow = [0, 7] as const

const consonant = new Set([3, 4, 8, 9])
const perfect = new Set([0, 7])
const classOf = (degree: number) => ((degree % 7) + 7) % 7
const inChord = (degree: number, root: number) => [0, 2, 4].includes(classOf(degree - root))

/**
 * The two voices over a path of chords, by the rules of counterpoint, the
 * cheapest under a little of `random`'s noise: one lower note a chord, a
 * root or an inversion; one upper note a chord, a chord tone; consonant on
 * every change; contrary motion before similar; no parallel fifths or
 * octaves; and the cadence closing in by step.
 */
export function counterpoint(
  roots: readonly number[],
  ending: Ending,
  mode: readonly number[],
  random: () => number,
  grounding = 0,
): { bass: number[]; upper: number[] } {
  const g = clamp01(grounding)
  const baseSeed = seedOf(random)
  const key: Key = { tonic: frameTonic, mode }
  const midi = (d: number) => degreeToMidi(d, key)
  const last = roots.length - 1
  type Pair = { bass: number; upper: number; cost: number }
  const pairs = (i: number): Pair[] => {
    const root = roots[i]!
    const found: Pair[] = []
    for (let bass = lowerWindow[0]; bass <= lowerWindow[1]; bass++) {
      if (!inChord(bass, root)) continue
      const inversion = classOf(bass - root)
      for (let upper = upperWindow[0]; upper <= upperWindow[1]; upper++) {
        if (!inChord(upper, root)) continue
        const apart = midi(upper) - midi(bass)
        if (apart < 3) continue
        const folded = apart % 12
        const edge = i === 0 || i === last
        let cost = consonant.has(folded) ? 0 : perfect.has(folded) ? (edge ? 0.2 : 0.8) : Infinity
        if (!Number.isFinite(cost)) continue
        // Grounding locks bass firmly to root position instead of wandering chorale inversions
        cost += inversion === 0 ? 0 : inversion === 2 ? 0.6 + 3.0 * g : 1.2 + 3.0 * g
        // Bright open upper voicings when grounded
        if (g > 0 && upper >= 2) cost -= 0.35 * g
        if (apart > 24) cost += 1
        // the cadence: the last chord in root position, and home in the upper voice at a full close
        if (i === last && inversion !== 0) cost += 5
        if (i === last && ending === 'full' && classOf(upper) !== 0) cost += 5
        if (ending === 'full' && i === last - 1 && inversion !== 0) cost += 2
        const jitter = baseSeed !== undefined ? coupledUniform(baseSeed, i, `${bass},${upper}`) : random()
        found.push({ bass, upper, cost: cost + jitter * 0.05 })
      }
    }
    return found
  }
  const motion = (from: number, to: number, costs: readonly number[]) => costs[Math.abs(to - from)] ?? costs.at(-1)! + Math.abs(to - from)
  const upperCosts = [0.3 * (1 - g), 0, 0.5 * (1 - 0.8 * g), 1.2 * (1 - 0.65 * g), 2.5 * (1 - 0.5 * g)]
  const step = (a: Pair, b: Pair, i: number) => {
    const bassMove = b.bass - a.bass
    const upperMove = b.upper - a.upper
    let cost = motion(a.bass, b.bass, [0.4 * (1 - 0.7 * g), 0.3, 0.6, 0.2, 0.2, 1.5]) + motion(a.upper, b.upper, upperCosts)
    if (bassMove && upperMove) cost += (Math.sign(bassMove) === Math.sign(upperMove) ? 0.3 : -0.3) * (1 - g)
    const was = (midi(a.upper) - midi(a.bass)) % 12
    const is = (midi(b.upper) - midi(b.bass)) % 12
    if (perfect.has(was) && was === is && bassMove && upperMove) cost += 10
    // into a perfect interval by similar motion, the upper voice leaping: a hidden fifth or octave
    if (perfect.has(is) && bassMove && upperMove && Math.sign(bassMove) === Math.sign(upperMove) && Math.abs(upperMove) > 1) cost += 1 * (1 - 0.6 * g)
    // the close: chorale closes by step (2->1 / 7->1); grounded voicing may leap cleanly into home
    if (i === last && Math.abs(upperMove) !== 1) cost += (ending === 'full' ? 5 : 1) * (1 - 0.75 * g)
    return cost
  }
  const columns = roots.map((_, i) => pairs(i))
  const best: { cost: number; from: number }[][] = [columns[0]!.map(({ cost }) => ({ cost, from: -1 }))]
  for (let i = 1; i < columns.length; i++) {
    best.push(
      columns[i]!.map((pair) => {
        let cheapest = { cost: Infinity, from: 0 }
        for (const [k, before] of columns[i - 1]!.entries()) {
          const cost = best[i - 1]![k]!.cost + step(before, pair, i)
          if (cost < cheapest.cost) cheapest = { cost, from: k }
        }
        return { cost: cheapest.cost + pair.cost, from: cheapest.from }
      }),
    )
  }
  const chosen: Pair[] = []
  let at = best.at(-1)!.reduce((b, x, k, all) => (x.cost < all[b]!.cost ? k : b), 0)
  for (let i = columns.length - 1; i >= 0; i--) {
    chosen.unshift(columns[i]![at]!)
    at = best[i]![at]!.from
  }
  return { bass: chosen.map(({ bass }) => bass), upper: chosen.map(({ upper }) => upper) }
}

/** What a bar's note outside the chord costs, a beat of it; what one on the root gains; how far from home costs; what holding the chord through a bar costs; how much more the note on the bar's first beat counts. */
const hearing = { outside: 3, root: 0.15, away: 0.3, stay: 0.2, downbeat: 2 }

/**
 * The chords an old one-voice guide implies: its notes, in MIDI and beats,
 * heard in `mode` on A, a bar at a time, each bar's triad the one that
 * covers its notes best, the note on the bar's first beat most, by the
 * guide's own costs of moving from chord to chord. A root a bar, in order,
 * a chord held through two bars named twice, so that laid by place over
 * new words it keeps its length. The same notes always give the same
 * roots, so nothing need be kept.
 */
export function harmonizeHum(notes: readonly (readonly [number, number])[], mode: readonly number[]): number[] {
  const h = harmonyModeOf(mode)
  const degreeOf = (midi: number) => h.indexOf(((((midi - 57) % 12) + 12) % 12) as never)
  // each bar's notes, by how long each degree sounds in it
  const bars: number[][] = []
  let at = 0
  for (const [midi, beats] of notes) {
    const d = midi > 0 ? degreeOf(Math.round(midi)) : -1
    let left = beats
    while (left > 1e-9) {
      const bar = Math.floor(at / 4 + 1e-9)
      const take = Math.min(left, (bar + 1) * 4 - at)
      bars[bar] ??= new Array(7).fill(0)
      if (d >= 0) bars[bar]![d]! += take * (Math.abs(at - bar * 4) < 1e-9 ? hearing.downbeat : 1)
      at += take
      left -= take
    }
  }
  const heard = bars.filter((bar) => bar.some((b) => b > 0))
  if (!heard.length) return []
  const node = (bar: number[], root: number) =>
    bar.reduce((sum, b, d) => sum + b * (inChord(d, root) ? (d === root ? -hearing.root : 0) : hearing.outside), 0) +
    hearing.away * distance[root]! +
    (stable(root, mode) ? 0 : guideCosts.unstable)
  const move = (a: number, b: number) => (a === b ? hearing.stay : moveCost(a, b))
  const best: { cost: number; from: number }[][] = [Array.from({ length: 7 }, (_, r) => ({ cost: node(heard[0]!, r), from: -1 }))]
  for (let i = 1; i < heard.length; i++) {
    best.push(
      Array.from({ length: 7 }, (_, r) => {
        let cheapest = { cost: Infinity, from: 0 }
        for (let q = 0; q < 7; q++) {
          const cost = best[i - 1]![q]!.cost + move(q, r)
          if (cost < cheapest.cost) cheapest = { cost, from: q }
        }
        return { cost: cheapest.cost + node(heard[i]!, r), from: cheapest.from }
      }),
    )
  }
  const roots: number[] = []
  let r = best.at(-1)!.reduce((b, x, k, all) => (x.cost < all[b]!.cost ? k : b), 0)
  for (let i = heard.length - 1; i >= 0; i--) {
    roots.unshift(r)
    r = best[i]![r]!.from
  }
  return roots
}

/**
 * The two-voice guide for a section: `syllables` its words as they are
 * timed, `beats` its length, `bpm` its tempo, `mode` its scale, `ending`
 * how it closes. `departure` is the chord it begins on, home unless it
 * follows a section that ended elsewhere; `previous` last iteration's guide
 * for the same section, a gentle pull. The same `random` gives the same
 * guide.
 */
export function composeGuide({
  syllables,
  beats,
  bpm,
  mode,
  ending,
  random,
  departure = 0,
  previous,
  progression,
  nextShift,
  role = 'main',
}: {
  syllables: readonly TimedSyllable[]
  beats: number
  bpm: number
  mode: readonly number[]
  ending: Ending
  random: () => number
  departure?: number
  previous?: TwoVoiceGuide
  /** Which chords: roaming unless given. Where they change is always the words' unless a cyclic pattern or `chordPace < 0.85` locks to a bar grid. */
  progression?: Progression
  /** If the following section modulates to another key shift (semitones), pivot the final chord into it for MusicGen. */
  nextShift?: number
  /** Dramatic role of this section (`main`, `bridge`, `pre-chorus`) so bridges/pre-choruses lift inside the same Song world. */
  role?: SectionRole
}): TwoVoiceGuide {
  const pattern = progression?.pattern
  const hasNewControls =
    (pattern !== undefined && pattern !== 'free') ||
    (progression?.chordPace !== undefined && progression.chordPace < 0.85) ||
    (progression?.departure !== undefined && progression.departure > 0) ||
    (progression?.voicing !== undefined && progression.voicing > 0)
  const points = hasNewControls
    ? patternChangePoints({
        syllables,
        beats,
        bpm,
        pattern: pattern ?? 'free',
        chordPace: progression?.chordPace,
      })
    : changePoints(syllables, beats, bpm)
  const spans = points.map((at, i) => ({ at, beats: (points[i + 1] ?? beats) - at }))
  const shift = progression?.shift ? mod12(progression.shift) : 0
  const needsPivot = ending === 'half' && nextShift !== undefined && mod12(nextShift) !== shift
  const color = clamp01(progression?.color)
  const clarity = clamp01(progression?.clarity)
  const hMode = harmonyModeOf(mode)
  const isChromatic =
    hasNewControls ||
    progression?.style === 'chromatic' ||
    progression?.style === 'tonicize' ||
    shift !== 0 ||
    needsPivot ||
    color > 0 ||
    mode.length !== 7

  const grounding = clamp01(progression?.grounding)
  const chordsRandom = forkWrongness(random, 'chords')
  const departureRandom = forkWrongness(random, 'departure')
  const voicingRandom = forkWrongness(random, 'voicing')
  const pivotRandom = forkWrongness(random, 'pivot')
  const counterpointRandom = forkWrongness(random, 'counterpoint')
  if (isChromatic) {
    let specs
    let counterpointColor = color
    if (hasNewControls) {
      const effectivePattern: PatternId = pattern ?? 'free'
      const effectiveVoicing =
        progression?.voicing !== undefined
          ? clamp01(progression.voicing)
          : progression?.color !== undefined
            ? color
            : defaultVoicingFor(effectivePattern, mode)
      const effectiveDeparture =
        progression?.departure !== undefined
          ? clamp01(progression.departure)
          : progression?.clarity !== undefined
            ? 1 - clarity
            : color
      counterpointColor = effectiveVoicing
      if (effectivePattern !== 'free') {
        specs = patternSpecs({
          pattern: effectivePattern,
          count: spans.length,
          ending: needsPivot ? 'half' : ending,
          mode,
          departure: effectiveDeparture,
          voicing: effectiveVoicing,
          role,
          chromaticFlavor: progression?.chromatic ?? 'approach',
          random: chordsRandom,
        })
      } else {
        specs =
          progression?.style === 'chromatic'
            ? chromaticSteps(spans.length, ending, mode, chordsRandom, progression.chromatic ?? 'approach')
            : progression?.style === 'tonicize'
              ? tonicizedSteps(spans.length, ending, mode, chordsRandom, progression.target)
              : diatonicToChromaticSpecs(
                  chordPath(spans.length, ending, chordsRandom, {
                    departure,
                    previous: previous?.chords.map(({ root }) => root),
                    mode: hMode,
                    progression: {
                      ...(progression ?? roaming),
                      clarity: progression?.clarity ?? 1 - effectiveDeparture,
                      color: progression?.color ?? effectiveVoicing,
                    },
                  }),
                  mode,
                )
        specs = applyDeparture(specs, {
          pattern: 'free',
          mode,
          departure: effectiveDeparture,
          ending: needsPivot ? 'half' : ending,
          random: departureRandom,
        })
        specs = applyVoicing(specs, { mode, voicing: effectiveVoicing, pattern: 'free', random: voicingRandom })
      }
      if (shift !== 0) specs = shiftChords(specs, shift)
      if (needsPivot) specs = applyModulationPivot(specs, shift, nextShift!, pivotRandom)
    } else {
      specs =
        progression?.style === 'chromatic'
          ? chromaticSteps(spans.length, ending, mode, chordsRandom, progression.chromatic ?? 'approach')
          : progression?.style === 'tonicize'
            ? tonicizedSteps(spans.length, ending, mode, chordsRandom, progression.target)
            : diatonicToChromaticSpecs(
                chordPath(spans.length, ending, chordsRandom, { departure, previous: previous?.chords.map(({ root }) => root), mode: hMode, progression }),
                mode,
              )
      if (shift !== 0) specs = shiftChords(specs, shift)
      if (color > 0) specs = colorizeSpecs(specs, { mode, color, clarity, ending: needsPivot ? 'half' : ending, random: voicingRandom })
      if (needsPivot) specs = applyModulationPivot(specs, shift, nextShift!, pivotRandom)
    }
    const { bass, upper, lead } = chromaticCounterpoint(specs, needsPivot ? 'half' : ending, counterpointRandom, grounding, counterpointColor)
    const chords: GuideChord[] = spans.map((span, i) => {
      const spec = specs[i]!
      const root = nearestScaleDegree(spec.semitone, hMode)
      const bassDeg = Math.floor(bass[i]! / 12) * 7 + nearestScaleDegree(bass[i]!, hMode)
      const upperDeg = Math.floor(upper[i]! / 12) * 7 + nearestScaleDegree(upper[i]!, hMode)
      return {
        ...span,
        root,
        bass: bassDeg,
        upper: upperDeg,
        function: spec.function,
        semitone: spec.semitone,
        quality: spec.quality,
        ...(spec.extension ? { extension: spec.extension } : {}),
        bassSemitone: bass[i]!,
        upperSemitone: upper[i]!,
        ...(lead[i] !== undefined ? { leadSemitone: lead[i]! } : {}),
        ...(spec.center !== 0 ? { center: spec.center } : {}),
      }
    })
    const lower: [number, number][] = chords.map(({ bass: b, beats: length }) => [b, length])
    const upperNotes: [number, number][] = chords.map(({ upper: u, beats: length }) => [u, length])
    const foundFurthest = chords.findLastIndex((c, i) => i < chords.length - 1 && (c.function === 'tension' || (c.center ?? 0) !== 0))
    const furthest = foundFurthest >= 0 ? foundFurthest : chords.length - 1
    return { beats, chords, lower, upper: upperNotes, furthest }
  }

  const roots = chordPath(spans.length, ending, chordsRandom, { departure, previous: previous?.chords.map(({ root }) => root), mode, progression })
  const { bass, upper } = counterpoint(roots, ending, mode, counterpointRandom, grounding)
  const chords: GuideChord[] = spans.map((span, i) => ({
    ...span,
    root: roots[i]!,
    bass: bass[i]!,
    upper: upper[i]!,
    function: functionOf(roots[i]!),
  }))
  // the lower voice holds a note a chord; the upper fills a third between two chords with
  // the note between in chorale style (`grounding < 0.5`), or holds clean block chords when grounded
  const lower: [number, number][] = chords.map(({ bass: b, beats: length }) => [b, length])
  const upperNotes: [number, number][] = []
  for (const [i, chord] of chords.entries()) {
    const next = chords[i + 1]
    const halfSeconds = ((chord.beats / 2) * 60) / bpm
    if (grounding < 0.5 && next && Math.abs(next.upper - chord.upper) === 2 && halfSeconds >= 0.5) {
      upperNotes.push([chord.upper, chord.beats / 2], [(chord.upper + next.upper) / 2, chord.beats / 2])
    } else upperNotes.push([chord.upper, chord.beats])
  }
  const latter = chords.map((c, i) => ({ i, d: distance[c.root]! })).filter(({ i }) => i >= chords.length / 2 && i < chords.length - 1)
  const furthest = latter.length ? latter.reduce((a, b) => (b.d > a.d ? b : a)).i : chords.length - 1
  return { beats, chords, lower, upper: upperNotes, furthest }
}

/**
 * The timed syllables of one fitted line, from its words and the notes the
 * bar fit gave it (sung notes only, a syllable each), beginning `at` beats
 * into its section.
 */
export function timedLine(
  words: readonly { stresses: readonly number[]; comma?: boolean; group?: boolean }[],
  notes: readonly (readonly [number, number])[],
  at = 0,
): TimedSyllable[] {
  const flat = words.flatMap((word) =>
    word.stresses.map((stress, i) => ({
      stress,
      begins: i === 0,
      comma: i === word.stresses.length - 1 && Boolean(word.comma),
      group: i === 0 && Boolean(word.group),
    })),
  )
  // the fitted notes are sung notes only, a syllable each, in degrees; the rest is the phrase's own
  const timed: TimedSyllable[] = []
  let t = at
  for (const [s, [, beats]] of notes.entries()) {
    if (flat[s]) timed.push({ at: t, beats, ...flat[s]!, lineEnd: false })
    t += beats
  }
  if (timed.length) timed[timed.length - 1]!.lineEnd = true
  return timed
}

/**
 * A guide's chords as the choir's harmonizer hears them (its `ChordSource`):
 * the pitch classes of the triad sounding at a beat of one line, the line
 * beginning `offset` beats into its section, its beats counted at
 * `lineBpm` against the guide's `bpm`. The triad is in the Song's mode, on
 * A, where every voice sings.
 */
export function chordsHeard(
  guide: TwoVoiceGuide,
  mode: readonly number[],
  { offset, bpm, lineBpm }: { offset: number; bpm: number; lineBpm: number },
): (beat: number) => readonly number[] | undefined {
  const tones = guide.chords.map((chord) => chordPitchClasses(chord, mode, frameTonic))
  return (beat) => {
    const at = offset + (beat * bpm) / lineBpm
    const i = guide.chords.findLastIndex((c) => c.at <= at + 1e-9)
    return tones[Math.max(0, i)]
  }
}

/** A guide voice as it is hummed for the Music: [degree, beats], a degree of null being silence. */
export type Turn = [degree: number | null, beats: number]

/**
 * How the two voices of a guide are hummed for the Music: taking turns. The
 * lower voice opens each chord, for half of it and at least half a second,
 * and falls silent; the upper sings the rest of it. The Music hears one
 * voice at a time, as clearly as one voice can be heard, and so hears the
 * root of nearly every chord and its upper note after it (see "Why taking
 * turns" in studio/lib/guide.ts). A chord too short for both keeps only its
 * lower voice.
 */
export function inTurns(guide: TwoVoiceGuide, bpm: number): { lower: Turn[]; upper: Turn[] } {
  const half = (0.5 * bpm) / 60
  const lower: Turn[] = []
  const upper: Turn[] = []
  const push = (voice: Turn[], degree: number | null, beats: number) => {
    const last = voice.at(-1)
    if (last && last[0] === null && degree === null) last[1] += beats
    else voice.push([degree, beats])
  }
  for (const chord of guide.chords) {
    const lead = chord.beats >= 2 * half ? Math.min(chord.beats - half, Math.max(half, chord.beats / 2)) : chord.beats
    push(lower, chord.bass, lead)
    push(upper, null, lead)
    if (lead < chord.beats) {
      push(lower, null, chord.beats - lead)
      push(upper, chord.upper, chord.beats - lead)
    }
  }
  return { lower, upper }
}
