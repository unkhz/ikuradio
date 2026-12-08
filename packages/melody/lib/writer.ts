// The melody writer: a verse the song has never sung.
//
// Heard from a Perspective that wants it unfamiliar, a Song sings its verse
// to a melody written for it alone, and forgets it again: the tune it
// remembers, and passes on, is the one it had. The new melody keeps the
// verse's rhythm, every bar line and every note's length, so the words fall
// as they always do. Only its pitches are new.
//
// It is written the way a plain tune is written, and it shares its rules
// with the harmonizer: the key and the mode, the voice's range, the cost of
// motion. Its four lines are a question and an answer, twice: the first
// rises and stops open, on the fifth or the second; the second answers,
// coming down; the third asks again, higher, to the highest note of the
// verse; the fourth comes home, to the tonic, so the chorus arrives as it
// always has. It moves mostly by step. Where it leaps, it turns back. Each
// line ends on a cadence, approached by step. Written by the Song's own
// wrongness, the same Song always writes the same verse.

import type { Phrase } from './fit.js'
import type { TimedSyllable, TwoVoiceGuide } from './guide.js'
import { chordBassMidi, chordPitchClasses, chordUpperMidi, mod12 } from './chromatic.js'
import { degreeToMidi, harmonyModeOf, modeHomeQuality, scaleOf, type Key } from './scale.js'
import { coupledGumbel, seedOf } from './wrongness.js'

/** What a line of the verse is asked to do: where it begins, how high it climbs, where it may end. */
type Shape = { start?: readonly number[]; peak: readonly number[]; ends: readonly number[] }

/** A question, an answer, the question again at its highest, and home. */
const question: Shape = { start: [0, 2], peak: [3, 4], ends: [4, 1] }
const answer: Shape = { peak: [2, 3], ends: [0, 2] }
const higher: Shape = { peak: [5, 6, 7], ends: [4] }
const home: Shape = { peak: [2, 3, 4], ends: [0] }

/** How a move costs, by how far it goes in scale steps: a step is the cheapest, a repeat a little dull, a leap dear. */
const motion = (steps: number) => [0.7, 0, 0.3, 1, 1.6, 2.4][steps] ?? 3 + steps

const pick = <T>(choices: readonly T[], random: () => number) => choices[Math.floor(random() * choices.length)]!

/**
 * One line, its pitches written anew: `notes` its own lengths, `was` the
 * degrees it had, which it would rather not sing again, `from` the note the
 * line before ended on, `shape` what the line is asked to do, `low` and
 * `high` the degrees it may use, `key` how its steps sound.
 */
function writeLine({
  was,
  from,
  shape,
  low,
  high,
  key,
  random,
}: {
  was: readonly number[]
  from: number | undefined
  shape: Shape
  low: number
  high: number
  key: Key
  random: () => number
}): number[] {
  const count = was.length
  const start = shape.start ? pick(shape.start, random) : (from ?? 0)
  const peak = Math.min(high, pick(shape.peak, random))
  const end = pick(shape.ends, random)
  const summit = Math.max(1, Math.min(count - 2, Math.round((count - 1) * (0.45 + 0.25 * random()))))
  // the line's contour: up to its peak, and down to its end
  const aim = Array.from({ length: count }, (_, i) =>
    i <= summit ? start + ((peak - start) * i) / summit : peak + ((end - peak) * (i - summit)) / Math.max(1, count - 1 - summit),
  )
  const degrees = Array.from({ length: high - low + 1 }, (_, k) => low + k)
  const choices = (i: number) => (i === count - 1 ? [end] : degrees)
  const node = (i: number, d: number) =>
    0.5 * Math.abs(d - aim[i]!) +
    (i === summit ? 1.5 * Math.abs(d - peak) : 0) +
    (d === was[i] ? 0.6 : 0) +
    (i === count - 2 && Math.abs(d - end) > 2 ? 3 : 0)
  const semitones = (a: number, b: number) => Math.abs(degreeToMidi(a, key) - degreeToMidi(b, key))
  const move = (a: number | undefined, b: number, c: number) => {
    let cost = motion(Math.abs(c - b))
    if (semitones(b, c) === 6) cost += 3
    // a line that only rocks between two neighbours goes nowhere
    if (a !== undefined && c === a && Math.abs(b - a) <= 1) cost += 0.8
    if (a !== undefined && Math.abs(b - a) >= 3) {
      // after a leap, turn back
      cost += Math.sign(c - b) === Math.sign(b - a) ? 2.5 : Math.abs(c - b) <= 2 ? -0.3 : 0
    }
    return cost
  }
  // the cheapest line, remembering the last two notes, so a leap knows to turn back
  type State = { cost: number; path: number[] }
  let states = new Map<string, State>()
  for (const d of choices(0)) {
    const enter = from === undefined ? 0 : 0.5 * motion(Math.abs(d - from))
    states.set(`${d}`, { cost: node(0, d) + enter + random() * 0.3, path: [d] })
  }
  for (let i = 1; i < count; i++) {
    const next = new Map<string, State>()
    for (const { cost, path } of states.values()) {
      const [a, b] = [path.at(-2), path.at(-1)!]
      for (const c of choices(i)) {
        const total = cost + move(a, b, c) + node(i, c) + random() * 0.3
        const key = `${b},${c}`
        if (!next.has(key) || next.get(key)!.cost > total) next.set(key, { cost: total, path: [...path, c] })
      }
    }
    states = next
  }
  return [...states.values()].reduce((best, s) => (s.cost < best.cost ? s : best)).path
}

/**
 * The verse written anew, for one Song: every line to its own rhythm and
 * rest, with new pitches, for a lead singing in `key` within `range` (the
 * notes its body can sing). The verse it was written from is not changed.
 */
export function unfamiliarVerse(
  verse: readonly Phrase[],
  { key, range: [lowest, highest], random }: { key: Key; range: readonly [number, number]; random: () => number },
): Phrase[] {
  // the degrees the voice can sing, within the compass a verse keeps
  const inRange = Array.from({ length: 15 }, (_, k) => k - 5).filter((d) => {
    const midi = degreeToMidi(d, key)
    return midi >= lowest && midi <= highest
  })
  const low = inRange[0] ?? -5
  const high = inRange.at(-1) ?? 9
  const shapes = verse.map((_, k) => (k === verse.length - 1 ? home : [question, answer, higher][k % 3]!))
  // the third line's summit is the verse's highest note; the others stay beneath it
  const summit = Math.min(high, pick(higher.peak, random))
  let from: number | undefined
  return verse.map((phrase, k) => {
    const shape = shapes[k] === higher ? { ...higher, peak: [summit] } : shapes[k]!
    const written = writeLine({
      was: phrase.notes.map(([degree]) => degree),
      from,
      shape,
      low,
      high: shapes[k] === higher ? high : Math.min(high, summit - 1),
      key,
      random,
    })
    from = written.at(-1)
    return { ...phrase, notes: phrase.notes.map(([, beats], i) => [written[i]!, beats] as const) }
  })
}

// The writer over the guide: every line, every iteration (plans "A melody
// for every iteration" and "The two-voice guide").
//
// The words' rhythm is already laid in their bars; the guide has already
// said where the harmony goes. What is left is to choose a pitch for every
// syllable, and the writer reads the rhythm to do it. A stressed syllable
// on a strong beat, or a long one, is where the melody stands: on a tone of
// the guide's chord, best on the upper voice's note or a third or a sixth
// from it, and only there may it leap. The quick light syllables between
// move by step, passing from one standing point to the next. A comma or the
// line's end is a breath, and the melody settles there, on the chord's root
// or its third; at the end of a section, on the guide's own cadence note.
// The highest note goes to the line's weightiest word. After a leap the
// line turns back, and more than three syllables on one pitch grow duller
// with every one. Against the guide's lower voice it moves as a second
// voice must: no fifths or octaves in parallel across a change of chord.
//
// Among the lines that keep these rules it does not take the cheapest, but
// samples, the cheaper the likelier, as a singer who knows the rules does
// not sing the same line twice. `sprinkle` is how far it roams: at 0 it
// always takes the cheapest. Last iteration's line, given, pulls gently on
// its contour, so a line drifts instead of jumping.


/** What the writer weighs, in one place, so a tweak is one number. */
export const writerCosts = {
  /** A standing point off the chord. */
  standingOff: 3,
  /** A standing point on the chord, but neither on the upper voice's note nor a third or sixth from it. */
  standingLoose: 0.6,
  /** A quick syllable off the chord: a passing or neighbour note, cheap when it is reached and left by step. */
  passing: 0.4,
  /** A note off the chord reached or left by a leap. */
  unprepared: 1.5,
  /** A breath on the chord's fifth rather than its root or third. */
  breathFifth: 1.2,
  /** A breath off the chord. */
  breathOff: 4,
  /** A section's last syllable on anything but the guide's cadence note. */
  cadence: 9,
  /** Motion by scale steps: a repeat, a step, a third, a fourth, a fifth, a sixth, an octave. */
  motion: [0.3, 0, 0.7, 1.3, 1.9, 2.6, 3] as readonly number[],
  /** A tritone leap. */
  tritone: 3,
  /** A leap of a fourth or more onto a quick light syllable, rather than a standing point. */
  leapLight: 1,
  /** Going on the same way after a leap of a fourth or more. */
  afterLeap: 2.5,
  /** Turning back by step after a leap: a gain. */
  turnBack: -0.3,
  /** Every syllable past the third in a row on one pitch. */
  sameAgain: 1.2,
  /** A fifth or an octave against the lower voice, after one, across a change of chord. */
  parallel: 4,
  /** How far below its ceiling the line's weightiest word stands, per step. */
  summit: 0.5,
  /** How far a note rises past two steps above the ceiling, per step: the ceiling is a ceiling. */
  overCeiling: 1,
  /** How many lines are drawn, when the melody is asked to keep narrow, to choose the narrower among. */
  spanDraws: 8,
  /** How far from the middle of its compass a note lies, per step. */
  middle: 0.08,
  /** Going against the contour last iteration's line took, scaled by the guide setting. */
  contour: 0.5,
  /** How sharply the sampling prefers the cheaper line, at a sprinkle of one. */
  temperature: 0.8,
}

/** Where the melody stands: a stressed syllable on a strong beat, or a long one. */
export const standing = (s: TimedSyllable) => (s.stress === 1 && s.at % 2 === 0) || s.beats >= 1
const breath = (s: TimedSyllable) => s.comma || s.lineEnd

/** The guide's chord, and the upper voice's note, sounding at a moment. */
function guideAt(guide: TwoVoiceGuide, at: number) {
  const chord = guide.chords.findLast((c) => c.at <= at + 1e-9) ?? guide.chords[0]!
  let t = 0
  let upper = chord.upper
  for (const [degree, beats] of guide.upper) {
    if (t > at + 1e-9) break
    upper = degree
    t += beats
  }
  return { chord, upper }
}

const cls = (d: number) => ((d % 7) + 7) % 7

/**
 * The pitches of one sung line over its section's guide, in degrees of the
 * guide's frame, one a syllable. `syllables` are the line's own, timed from
 * the section's start; `low` and `high` the degrees the voice may use;
 * `from` the degree the line before ended on; `closes` whether the section
 * ends with this line; `previous` the degrees the line had last iteration.
 * `semitones` tells how far apart two degrees sound, for the tritone and the
 * perfect intervals against the lower voice.
 */
export function writeOverGuide({
  syllables,
  guide,
  low,
  high,
  random,
  semitones,
  from,
  closes = false,
  previous,
  sprinkle = 1,
  pull = 1,
  ceiling = 2,
  span = 0,
  travel = 0,
  leap = 0,
  repeat = 0,
  pitchKey,
}: {
  syllables: readonly TimedSyllable[]
  guide: TwoVoiceGuide
  low: number
  high: number
  random: () => number
  semitones: (a: number, b: number) => number
  from?: number
  closes?: boolean
  previous?: readonly number[]
  sprinkle?: number
  pull?: number
  /** How many scale steps below the top of the compass the weightiest word is pulled to (plan "Tides"): 2 as the song always sang. */
  ceiling?: number
  /** What each step from the line's lowest note to its highest costs: 0, as always, leaves it free. */
  span?: number
  /** What each step of all the line's intervals costs: 0, as always, leaves it free to wander. */
  travel?: number
  /** 0..1 melodic hookiness & triad arpeggiation (0 = stepwise legato, 1 = repeated hook notes + bright triad leaps). */
  leap?: number
  /** 0..1 melodic recitation & pitch repetition freedom (0 = anti-repetitive classical, 1 = blues hollers & nursery hooks). */
  repeat?: number
  /** Optional mapper from scale degree to MIDI pitch so coupled Gumbel keys match `writeOverGuideChromatic` seamlessly. */
  pitchKey?: (degree: number) => number
}): number[] {
  const n = syllables.length
  if (n === 0) return []
  const c = writerCosts
  const lp = Math.max(0, Math.min(1, Number.isFinite(leap) ? leap : 0))
  const rep = Math.max(0, Math.min(1, Number.isFinite(repeat) ? repeat : 0))
  const runLimit = Math.max(lp >= 0.6 ? 4 : 3, Math.round(3 + 3 * rep))
  const sameAgainCost = Math.max(0.45, c.sameAgain * (1 - 0.65 * rep))
  const degrees = Array.from({ length: high - low + 1 }, (_, k) => low + k)
  // the whole line's register follows the ceiling: the middle every note leans to moves with it,
  // half a step for each step the ceiling moves from where the song always had it
  const usualCeiling = 2
  const middle = (low + high) / 2 + (usualCeiling - ceiling) / 2
  // and above the usual ceiling, the weightiest word is pulled up the harder, a summit's worth more each step
  const summitPull = c.summit * (1 + Math.max(0, usualCeiling - ceiling))
  const at = syllables.map((s) => guideAt(guide, s.at))
  const finalUpper = guide.upper.at(-1)![0]
  // the weightiest word: the longest stressed syllable, the later where two are as long
  const summit = syllables.reduce((best, s, i) => (s.stress === 1 && (best < 0 || s.beats >= syllables[best]!.beats) ? i : best), -1)
  const chordTone = (i: number, d: number) => [0, 2, 4].includes(cls(d - at[i]!.chord.root))
  const node = (i: number, d: number) => {
    const s = syllables[i]!
    const { chord, upper } = at[i]!
    const tone = chordTone(i, d)
    let cost = c.middle * Math.abs(d - middle)
    if (standing(s)) {
      if (!tone) cost += c.standingOff
      else if (![0, 2, 5].includes(Math.abs(d - upper) % 7)) cost += c.standingLoose
    } else if (!tone) cost += c.passing
    if (breath(s)) {
      const step = cls(d - chord.root)
      cost += step === 4 ? c.breathFifth * (1 - 0.8 * lp) : step === 0 || step === 2 ? 0 : c.breathOff
    }
    if (closes && i === n - 1 && cls(d) !== cls(finalUpper)) cost += c.cadence
    if (i === summit) cost += summitPull * Math.max(0, high - ceiling - d)
    // two steps above the ceiling the line may rise, as it always could; past that, it pays
    cost += c.overCeiling * Math.max(0, d - (high - ceiling + 2))
    return cost
  }
  const move = (i: number, a: number | undefined, b: number, d: number) => {
    const steps = Math.abs(d - b)
    let cost = (c.motion[steps] ?? 3 + steps) + travel * steps
    if (steps === 0 && rep > 0) {
      cost -= c.motion[0]! * rep + (rep >= 0.5 ? 0.15 * rep : 0)
    }
    if (lp > 0) {
      // At higher `leap`, reward punchy repeated hook notes (e.g. 3-3-3) and consonant chord-tone arpeggios (3-5-1)
      if (steps === 0) {
        cost -= 0.42 * lp
      } else if (steps >= 2 && steps <= 4 && chordTone(i - 1, b) && chordTone(i, d)) {
        const arpRelief = [0, 0, 0.65, 1.05, 1.45][steps]!
        cost -= arpRelief * lp
      }
    }
    if (semitones(b, d) % 12 === 6) cost += c.tritone
    if (steps >= 3 && !standing(syllables[i]!)) cost += c.leapLight * (1 - 0.6 * lp)
    // a note off the chord is reached and left by step
    if (steps > 1 && (!chordTone(i - 1, b) || !chordTone(i, d))) cost += c.unprepared
    if (a !== undefined && Math.abs(b - a) >= 3) {
      const arpeggio = lp > 0 && chordTone(i - 1, b) && chordTone(i, d)
      const sameDirPenalty = arpeggio ? c.afterLeap * (1 - 0.75 * lp) : c.afterLeap
      cost += Math.sign(d - b) === Math.sign(b - a) ? sameDirPenalty : steps === 1 ? c.turnBack : 0
    }
    // across a change of chord, no fifths or octaves in parallel with the lower voice
    if (at[i]!.chord !== at[i - 1]!.chord && d !== b) {
      const perfect = (x: number, bass: number) => [0, 7].includes(semitones(bass, x) % 12)
      if (perfect(b, at[i - 1]!.chord.bass) && perfect(d, at[i]!.chord.bass)) cost += c.parallel
    }
    if (previous && previous[i] !== undefined && previous[i - 1] !== undefined) {
      if (Math.sign(d - b) !== Math.sign(previous[i]! - previous[i - 1]!)) cost += c.contour * pull
    }
    return cost
  }
  // states: the last two degrees and how many syllables in a row have sung the last one
  type State = { a: number | undefined; b: number; run: number }
  const keyOf = (s: State) => `${s.a},${s.b},${s.run}`
  const temperature = c.temperature * sprinkle
  // forward, in costs: a soft minimum when sampling, the minimum when not
  const combine = (x: number, y: number) =>
    temperature <= 0 ? Math.min(x, y) : Math.min(x, y) - temperature * Math.log1p(Math.exp(-Math.abs(x - y) / temperature))
  const layers: Map<string, { state: State; cost: number; from: Map<string, number> }>[] = []
  const first = new Map<string, { state: State; cost: number; from: Map<string, number> }>()
  for (const d of degrees) {
    const enter = from === undefined ? 0 : 0.5 * (c.motion[Math.abs(d - from)] ?? 3)
    const state = { a: undefined, b: d, run: 1 }
    first.set(keyOf(state), { state, cost: node(0, d) + enter, from: new Map() })
  }
  layers.push(first)
  for (let i = 1; i < n; i++) {
    const next = new Map<string, { state: State; cost: number; from: Map<string, number> }>()
    for (const [k, { state, cost }] of layers[i - 1]!) {
      for (const d of degrees) {
        const run = d === state.b ? Math.min(state.run + 1, Math.max(6, runLimit + 2)) : 1
        const step = move(i, state.a, state.b, d) + node(i, d) + (run > runLimit ? sameAgainCost * (run - runLimit) : 0)
        const to = { a: state.b, b: d, run }
        const tk = keyOf(to)
        const total = cost + step
        const there = next.get(tk)
        if (there) {
          there.cost = combine(there.cost, total)
          there.from.set(k, total)
        } else next.set(tk, { state: to, cost: total, from: new Map([[k, total]]) })
      }
    }
    layers.push(next)
  }
  // backward: the cheapest, or a sample, the cheaper the likelier (exact-distribution Gumbel-Max when seeded via wrongness)
  const baseSeed = seedOf(random)
  const gumbelKeyOf = (stateKey: string) => {
    if (!pitchKey) return stateKey
    const parts = stateKey.split(',')
    const a = parts[0] === 'undefined' ? 'undefined' : String(pitchKey(Number(parts[0])))
    const b = String(pitchKey(Number(parts[1])))
    return `${a},${b},${parts[2]}`
  }
  const choose = (drawSeed: string | undefined, step: number, options: [string, number][]) => {
    if (temperature <= 0) return options.reduce((x, y) => (y[1] < x[1] ? y : x))[0]
    if (drawSeed !== undefined) {
      let bestKey = options[0]![0]
      let bestScore = Infinity
      for (const [key, cost] of options) {
        const score = cost - temperature * coupledGumbel(drawSeed, step, gumbelKeyOf(key))
        if (score < bestScore) {
          bestScore = score
          bestKey = key
        }
      }
      return bestKey
    }
    const least = Math.min(...options.map(([, v]) => v))
    const weights = options.map(([, v]) => Math.exp(-(v - least) / temperature))
    let left = random() * weights.reduce((x, y) => x + y, 0)
    for (const [j, w] of weights.entries()) if ((left -= w) <= 0) return options[j]![0]
    return options.at(-1)![0]
  }
  const draw = (drawIndex = 0) => {
    const drawSeed = baseSeed !== undefined ? (drawIndex === 0 ? baseSeed : `${baseSeed}:span:${drawIndex}`) : undefined
    let k = choose(drawSeed, n, [...layers[n - 1]!].map(([key, { cost }]) => [key, cost]))
    const path: number[] = []
    for (let i = n - 1; i >= 0; i--) {
      const here = layers[i]!.get(k)!
      path.unshift(here.state.b)
      if (i > 0) k = choose(drawSeed, i - 1, [...here.from])
    }
    return path
  }
  // a line asked to keep narrow: several are drawn, and the narrower is the likelier
  if (span <= 0 || temperature <= 0) return draw(0)
  const drawn = Array.from({ length: c.spanDraws }, (_, idx) => draw(idx))
  const width = (path: number[]) => Math.max(...path) - Math.min(...path)
  if (baseSeed !== undefined) {
    let bestIdx = 0
    let bestScore = Infinity
    for (let j = 0; j < drawn.length; j++) {
      const score = span * width(drawn[j]!) - temperature * coupledGumbel(baseSeed, 'span-pick', j)
      if (score < bestScore) {
        bestScore = score
        bestIdx = j
      }
    }
    return drawn[bestIdx]!
  }
  const narrowest = Math.min(...drawn.map(width))
  const weights = drawn.map((path) => Math.exp(-(span * (width(path) - narrowest)) / temperature))
  let left = random() * weights.reduce((x, y) => x + y, 0)
  for (const [j, w] of weights.entries()) if ((left -= w) <= 0) return drawn[j]!
  return drawn.at(-1)!
}

/** Blue-note pitch classes (b3, b5, b7) relative to `tonic` + tonal `center`. */
export function bluePitchClasses(tonic: number, center = 0): readonly [number, number, number] {
  const base = tonic + center
  return [mod12(base + 3), mod12(base + 6), mod12(base + 10)]
}

/**
 * Chromatic melody writer over a chromatic, extended, tonicized, modulated, or blue-inflected
 * TwoVoiceGuide: chooses exact MIDI pitches within `[lowMidi, highMidi]` so the lead sings true
 * chromatic/extended chord tones, blue notes (b3/b5/b7), half-step approaches, and key-modulated
 * lines without ever clashing against the Song's original 7-note scale.
 */
export function writeOverGuideChromatic({
  syllables,
  guide,
  mode,
  tonic,
  lowMidi,
  highMidi,
  random,
  fromMidi,
  closes = false,
  previousMidi,
  anchorMidi,
  anchorWeight = 0,
  sprinkle = 1,
  pull = 1,
  ceiling = 2,
  span = 0,
  travel = 0,
  leap = 0,
  blue = 0,
  push = 0,
  repeat = 0,
  departure = 0,
}: {
  syllables: readonly TimedSyllable[]
  guide: TwoVoiceGuide
  mode: readonly number[]
  tonic: number
  lowMidi: number
  highMidi: number
  random: () => number
  fromMidi?: number
  closes?: boolean
  previousMidi?: readonly number[]
  /** Optional baseline MIDI line to stay anchored to when modifying a seeded demo song in-place. */
  anchorMidi?: readonly number[]
  /** Strength of pull toward `anchorMidi` (0 = off). */
  anchorWeight?: number
  sprinkle?: number
  pull?: number
  ceiling?: number
  span?: number
  travel?: number
  leap?: number
  blue?: number
  push?: number
  /** 0..1 melodic recitation & pitch repetition freedom (0 = anti-repetitive classical, 1 = blues hollers & nursery hooks). */
  repeat?: number
  /** 0..1 harmonic departure (at >= 0.65 allows pentatonic/hexatonic vocals to chase out-of-scale jazz chord tones). */
  departure?: number
}): number[] {
  const n = syllables.length
  if (n === 0) return []
  const c = writerCosts
  const lp = Math.max(0, Math.min(1, Number.isFinite(leap) ? leap : 0))
  const bl = Math.max(0, Math.min(1, Number.isFinite(blue) ? blue : 0))
  const psh = Math.max(0, Math.min(1, Number.isFinite(push) ? push : 0))
  const rep = Math.max(0, Math.min(1, Number.isFinite(repeat) ? repeat : 0))
  const dep = Math.max(0, Math.min(1, Number.isFinite(departure) ? departure : 0))
  const runLimit = Math.max(lp >= 0.6 ? 4 : 3, Math.round(3 + 3 * rep))
  const sameAgainCost = Math.max(0.45, c.sameAgain * (1 - 0.65 * rep))
  const pitches = Array.from({ length: Math.max(1, highMidi - lowMidi + 1) }, (_, k) => lowMidi + k)
  // Convert ceiling from scale steps (~1.7 semitones each) into semitone headroom
  const ceilingSemi = Math.round(ceiling * 1.7)
  const usualCeilingSemi = Math.round(2 * 1.7)
  const middle = (lowMidi + highMidi) / 2 + (usualCeilingSemi - ceilingSemi) / 2
  const summitPull = (c.summit * 0.6) * (1 + Math.max(0, usualCeilingSemi - ceilingSemi) / 2)
  const at = syllables.map((s) => {
    const cur = guideAt(guide, s.at)
    // When syncopated push is active, a held/stressed note landing an eighth before a chord change
    // harmonically anticipates the incoming chord (classic jazz/blues barline push).
    if (psh >= 0.35 && (s.stress === 1 || s.beats >= 0.75)) {
      const nextChord = guide.chords.find((ch) => ch.at > s.at + 1e-9)
      if (nextChord && nextChord.at - s.at <= 0.5 + 1e-9) {
        return { chord: nextChord, upper: nextChord.upper }
      }
    }
    return cur
  })
  const chordTones = at.map(({ chord }) => chordPitchClasses(chord, mode, tonic))
  const finalChord = guide.chords.at(-1)!
  const finalUpperClass = mod12(chordUpperMidi(finalChord, mode, tonic))
  const finalTonicClass = mod12(tonic + (finalChord.center ?? 0))
  const summit = syllables.reduce((best, s, i) => (s.stress === 1 && (best < 0 || s.beats >= syllables[best]!.beats) ? i : best), -1)

  const hMode = harmonyModeOf(mode)
  const scaleDef = scaleOf(mode)
  const scaleFirst = (scaleDef?.family === 'pentatonic' || scaleDef?.family === 'hexatonic') && dep < 0.65
  const relClass = (i: number, m: number) => mod12(m - (tonic + (at[i]!.chord.center ?? 0)))
  const isMinorHome = modeHomeQuality(mode) === 'minor'
  // Chromatic blue notes outside the active mode: e.g. b5 in minor/minor-pentatonic; b3, b5, b7 in ionian/major-pentatonic; none in native blues scale.
  const isBlueRel = (rel: number) => rel === 3 || rel === 6 || rel === 10
  const isChromaticBlueRel = (rel: number) => isBlueRel(rel) && !mode.includes(rel)
  const isBluesCore = (rel: number) => rel === 0 || rel === 3 || rel === 5 || rel === 6 || rel === 7 || rel === 10
  const scaleTones = at.map(({ chord }) => {
    const base = tonic + (chord.center ?? 0)
    return new Set(mode.map((s) => mod12(base + s)))
  })
  // Whether pitch class `pc` is a musically valid blue-note inflection at syllable `i`
  const isValidBlueAt = (i: number, pc: number) => {
    if (bl <= 0) return false
    const s = syllables[i]!
    const { chord } = at[i]!
    const base = tonic + (chord.center ?? 0)
    const rel = mod12(pc - base)
    if (!isChromaticBlueRel(rel)) return false
    const tones = chordTones[i]!
    const chordRootRel = mod12((chord.semitone ?? hMode[cls(chord.root)]!) - (chord.center ?? 0))
    const isDim = chord.quality === 'diminished' || chord.extension === 'm7b5' || (!chord.quality && !isMinorHome && cls(chord.root) === 6) || (!chord.quality && isMinorHome && cls(chord.root) === 1)
    if (isDim) return false
    const stressedDownbeat = s.stress === 1 && s.at % 2 === 0
    const isPassing = i > 0 && !stressedDownbeat && !breath(s) && !(closes && i === n - 1)
    if (rel === 6) {
      // b5 (Eb in A):
      // - In minor (Aeolian/Dorian): idiomatic on i (b5), iv, bIII (b3 of C), bVI (b7 of F7!), and passing into v (D->Eb->E); avoid bVII (#5) & V7 (maj7)
      // - In major (Ionian/Mixolydian): idiomatic on I/I7, IV/IV7, vi (Dorian 6th), ii (II7), and passing on iii; avoid V/V7
      const fitsChord = isMinorHome
        ? chordRootRel === 0 || chordRootRel === 5 || chordRootRel === 3 || chordRootRel === 8 || (chordRootRel === 7 && chord.quality !== 'major')
        : chordRootRel === 0 || chordRootRel === 5 || chordRootRel === 9 || chordRootRel === 2 || chordRootRel === 4
      return isPassing && fitsChord
    }
    if (rel === 3) {
      // Major-mode b3 blues rub: stands freely on I/I7, IV/IV7, bVII (not over maj7); also passes cleanly on vi (b3->3) and V (b13->5)
      if (tones.includes(mod12(base + 11))) return false
      if (chordRootRel === 0 || chordRootRel === 5 || chordRootRel === 10) return true
      return isPassing && (chordRootRel === 9 || chordRootRel === 7)
    }
    if (rel === 10) {
      // Major-mode b7 blues inflection: stands freely on I/I7, IV/IV7, bVII (not over maj7); passes cleanly on ii and V7 (#9 blues rub!)
      if (tones.includes(mod12(base + 11))) return false
      if (chordRootRel === 0 || chordRootRel === 5 || chordRootRel === 10) return true
      return isPassing && (chordRootRel === 2 || chordRootRel === 7)
    }
    return false
  }
  // Hard-filter candidate pitches at every syllable so softmax sampling can NEVER hallucinate stray out-of-key pitches!
  // Pentatonic and hexatonic scales (e.g. major-pentatonic, blues, whole-tone) stay strictly inside their true pitch set
  // (plus valid blue inflections when `blue > 0`) rather than letting underlying IV7/V7 chords leak out-of-scale pitches.
  const allowedPitchesAt = at.map(({ chord }, i) => {
    const tones = chordTones[i]!
    const scale = scaleTones[i]!
    const pivotClass = !chord.extension && chord.leadSemitone !== undefined ? mod12(tonic + chord.leadSemitone) : undefined
    const filtered = pitches.filter((m) => {
      const pc = mod12(m)
      if (scaleFirst) return scale.has(pc) || isValidBlueAt(i, pc)
      return tones.includes(pc) || scale.has(pc) || pc === pivotClass || isValidBlueAt(i, pc)
    })
    return filtered.length ? filtered : pitches
  })

  const node = (i: number, m: number) => {
    const s = syllables[i]!
    const { chord } = at[i]!
    const tones = chordTones[i]!
    const pc = mod12(m)
    const idx = tones.indexOf(pc)
    const isTone = idx >= 0
    const inScale = scaleTones[i]!.has(pc)
    const rel = relClass(i, m)
    const isBlue = isBlueRel(rel)
    const isChromaticBlue = isChromaticBlueRel(rel)
    const blueFitsHere = isValidBlueAt(i, pc)
    const upperPc = mod12(chordUpperMidi(chord, mode, tonic))
    let cost = (c.middle * 0.6) * Math.abs(m - middle)
    if (standing(s)) {
      if (!isTone) {
        if (blueFitsHere && rel !== 6) {
          // Chromatic b3/b7 in major blues may stand expressively over I/I7/IV/IV7
          cost += c.standingOff * (1 - 0.85 * bl) - 0.35 * bl
        } else if (bl > 0 && isBlue && !isChromaticBlue) {
          // Diatonic b3/b7 in minor keys
          cost += c.standingOff * (1 - 0.55 * bl)
        } else if (blueFitsHere && rel === 6) {
          // b5 prefers passing beats over standing downbeats
          cost += c.standingOff * (1 - 0.35 * bl) + 0.8
        } else {
          cost += c.standingOff + (inScale ? 0 : 4)
        }
      } else {
        // Gently reward chord extensions (7ths/9ths) and blue chord tones (e.g. b7 on I7, b3 on IV7)
        if (idx >= 3) cost -= 0.35 * Math.max(bl, 0.25)
        if (bl > 0 && isBlue) cost -= 0.75 * bl
        const apart = mod12(m - upperPc)
        const allowed = chord.extension || bl > 0 ? [0, 2, 3, 4, 6, 8, 9, 10, 11] : [0, 3, 4, 8, 9]
        if (!allowed.includes(apart)) cost += c.standingLoose
      }
    } else if (!isTone) {
      if (blueFitsHere) {
        // Chromatic blue note (b5 in minor/major, b3/b7 in major) as a passing/inflection tone
        cost += c.passing * (1 - 0.85 * bl) - (rel === 6 ? 1.05 : 0.8) * bl
      } else if (inScale) {
        cost += c.passing - (bl > 0 && isBlue ? 0.25 * bl : 0)
      } else {
        cost += c.passing + 3.5
      }
    } else if (bl > 0 && isBlue) {
      cost -= 0.6 * bl
    }
    if (bl >= 0.35 && !isTone && inScale && !isBluesCore(rel) && rel !== 4) {
      cost += 0.45 * bl
    }
    if (breath(s)) {
      if (idx === 0 || idx === 1 || idx >= 3) cost += 0
      else if (idx === 2) cost += c.breathFifth * (1 - 0.8 * lp)
      else if (blueFitsHere && rel !== 6) cost += c.breathOff * (1 - 0.65 * bl)
      else if (bl > 0 && !isChromaticBlue && (rel === 3 || rel === 10)) cost += c.breathOff * (1 - 0.55 * bl)
      else cost += c.breathOff + (inScale ? 0 : 3.5)
    }
    if (closes && i === n - 1) {
      if (bl >= 0.45 || finalChord.extension || scaleFirst) {
        if (pc !== finalTonicClass && pc !== finalUpperClass) {
          cost += isTone ? c.cadence * 0.35 : c.cadence + (inScale ? 0 : 3)
        }
      } else if (pc !== finalUpperClass) {
        cost += c.cadence
      }
    }
    if (i === summit) cost += summitPull * Math.max(0, highMidi - ceilingSemi - m)
    cost += (c.overCeiling * 0.6) * Math.max(0, m - (highMidi - ceilingSemi + 3))
    if (anchorWeight > 0 && anchorMidi && anchorMidi[i] !== undefined) {
      const dist = Math.abs(m - anchorMidi[i]!)
      if (dist > 0) {
        // Keep the modified melody anchored to the seeded base demo song while still yielding smoothly
        // to blue inflections or chord-tone arpeggio leaps when those sliders rise.
        const relief = blueFitsHere ? 1 - 0.85 * bl : isTone && lp > 0 ? 1 - 0.55 * lp : 1
        cost += anchorWeight * relief * (0.4 + Math.min(5, dist) * 0.35)
      }
    }
    return cost
  }

  const semiMoveCost = (delta: number) => {
    const d = Math.abs(delta)
    if (d === 0) return 0.35 * (1 - rep)
    if (d === 1 || d === 2) return 0 // half-step and whole-step are equally natural melodic steps
    if (d === 3 || d === 4) return 0.65
    if (d === 5) return 1.2
    if (d === 6) return 2.8 * (1 - 0.6 * bl) // tritone opens carefully in blues/jazz
    if (d === 7) return 1.8
    return 2.4 + (d - 7) * 0.45
  }

  const isAdjacentScaleStep = (i: number, b: number, m: number) => {
    const d = Math.abs(m - b)
    if (d === 0) return false
    if (d <= 2) return true
    if (mode.length > 6 || d > 4) return false
    const scale = scaleTones[i]!
    if (!scale.has(mod12(b)) || !scale.has(mod12(m))) return false
    const lo = Math.min(b, m)
    const hi = Math.max(b, m)
    for (let x = lo + 1; x < hi; x++) {
      if (scale.has(mod12(x))) return false
    }
    return true
  }

  const move = (i: number, a: number | undefined, b: number, m: number, prevRun: number) => {
    const d = Math.abs(m - b)
    const adjacentStep = isAdjacentScaleStep(i, b, m)
    let cost = (adjacentStep ? 0 : semiMoveCost(d)) + travel * (d / 1.7)
    const prevChord = chordTones[i - 1]!.includes(mod12(b))
    const curChord = chordTones[i]!.includes(mod12(m))
    const bothChord = prevChord && curChord
    const prevRel = relClass(i - 1, b)
    const curRel = relClass(i, m)
    const prevChromBlue = isChromaticBlueRel(prevRel) && !prevChord
    const curChromBlue = isChromaticBlueRel(curRel) && !curChord
    const anyBlue = isBlueRel(prevRel) || isBlueRel(curRel)
    if (lp > 0) {
      if (d === 0 && prevRun <= 2) cost -= 0.42 * lp
      else if (bothChord && (d === 3 || d === 4)) cost -= 0.6 * lp
      else if (bothChord && d === 5) cost -= 1.0 * lp
      else if (bothChord && d === 7) cost -= 1.4 * lp
    }
    if (bl > 0) {
      // Classic blue-note resolutions into chord tones; discourage sitting/repeating or oscillating on chromatic b5
      if (prevChromBlue && curChromBlue) cost += 2.2
      if (a !== undefined && curChromBlue && isChromaticBlueRel(relClass(i - 2, a)) && m === a) cost += 1.4
      // b5 (Eb) belongs strictly in the classic blues cell (b3 / 4 / 5): penalize entering/exiting b5 from unrelated tones like b6
      if (prevRel === 6 && curRel !== 3 && curRel !== 5 && curRel !== 7) cost += 1.6
      if (curRel === 6 && prevRel !== 3 && prevRel !== 5 && prevRel !== 7) cost += 1.2
      if (prevRel === 3 && curRel === 4 && d <= 2 && curChord) cost -= 0.75 * bl
      else if (prevRel === 3 && curRel === 0 && d <= 4 && curChord) cost -= 0.55 * bl
      else if (prevRel === 6 && (curRel === 5 || curRel === 7) && d <= 2) cost -= 0.85 * bl
      else if (prevRel === 10 && (curRel === 0 || curRel === 7) && d <= 4 && curChord) cost -= 0.55 * bl
      else if (d === 1 && !prevChord && curChord && (scaleTones[i - 1]!.has(mod12(b)) || prevChromBlue)) cost -= 0.35 * bl
    }
    if (d >= 5 && !standing(syllables[i]!)) cost += c.leapLight * (1 - 0.6 * lp)
    if (d > 2 && !adjacentStep && !bothChord) cost += c.unprepared * (bl > 0 && anyBlue && !curChromBlue ? 1 - 0.5 * bl : 1)
    if (a !== undefined && Math.abs(b - a) >= 5) {
      const sameDirPenalty = lp > 0 && bothChord ? c.afterLeap * (1 - 0.75 * lp) : c.afterLeap
      cost += Math.sign(m - b) === Math.sign(b - a) ? sameDirPenalty : d <= 2 ? c.turnBack : 0
    }
    if (at[i]!.chord !== at[i - 1]!.chord && m !== b) {
      const prevBass = chordBassMidi(at[i - 1]!.chord, mode, tonic)
      const curBass = chordBassMidi(at[i]!.chord, mode, tonic)
      const isPerf = (x: number, bass: number) => [0, 7].includes(mod12(x - bass))
      if (isPerf(b, prevBass) && isPerf(m, curBass)) cost += c.parallel
    }
    if (previousMidi && previousMidi[i] !== undefined && previousMidi[i - 1] !== undefined) {
      if (Math.sign(m - b) !== Math.sign(previousMidi[i]! - previousMidi[i - 1]!)) cost += c.contour * pull
    }
    return cost
  }

  type State = { a: number | undefined; b: number; run: number }
  const keyOf = (s: State) => `${s.a},${s.b},${s.run}`
  const temperature = c.temperature * sprinkle
  const combine = (x: number, y: number) =>
    temperature <= 0 ? Math.min(x, y) : Math.min(x, y) - temperature * Math.log1p(Math.exp(-Math.abs(x - y) / temperature))
  const layers: Map<string, { state: State; cost: number; from: Map<string, number> }>[] = []
  const first = new Map<string, { state: State; cost: number; from: Map<string, number> }>()
  for (const m of allowedPitchesAt[0]!) {
    const enter = fromMidi === undefined ? 0 : 0.5 * semiMoveCost(m - fromMidi)
    const state = { a: undefined, b: m, run: 1 }
    first.set(keyOf(state), { state, cost: node(0, m) + enter, from: new Map() })
  }
  layers.push(first)
  for (let i = 1; i < n; i++) {
    const next = new Map<string, { state: State; cost: number; from: Map<string, number> }>()
    const layerPitches = allowedPitchesAt[i]!
    for (const [k, { state, cost }] of layers[i - 1]!) {
      for (const m of layerPitches) {
        if (Math.abs(m - state.b) > 12) continue // keep DP tight and vocal
        const run = m === state.b ? Math.min(state.run + 1, Math.max(6, runLimit + 2)) : 1
        const step = move(i, state.a, state.b, m, state.run) + node(i, m) + (run > runLimit ? sameAgainCost * (run - runLimit) : 0)
        const to = { a: state.b, b: m, run }
        const tk = keyOf(to)
        const total = cost + step
        const there = next.get(tk)
        if (there) {
          there.cost = combine(there.cost, total)
          there.from.set(k, total)
        } else next.set(tk, { state: to, cost: total, from: new Map([[k, total]]) })
      }
    }
    if (next.size === 0) {
      // Fallback if >12 semitone gap occurred between allowed sets
      for (const [k, { state, cost }] of layers[i - 1]!) {
        for (const m of layerPitches) {
          const run = m === state.b ? Math.min(state.run + 1, Math.max(6, runLimit + 2)) : 1
          const step = move(i, state.a, state.b, m, state.run) + node(i, m) + (run > runLimit ? sameAgainCost * (run - runLimit) : 0)
          const to = { a: state.b, b: m, run }
          const tk = keyOf(to)
          const total = cost + step
          const there = next.get(tk)
          if (there) {
            there.cost = combine(there.cost, total)
            there.from.set(k, total)
          } else next.set(tk, { state: to, cost: total, from: new Map([[k, total]]) })
        }
      }
    }
    layers.push(next)
  }
  const baseSeed = seedOf(random)
  const choose = (drawSeed: string | undefined, step: number, options: [string, number][]) => {
    if (temperature <= 0) return options.reduce((x, y) => (y[1] < x[1] ? y : x))[0]
    if (drawSeed !== undefined) {
      let bestKey = options[0]![0]
      let bestScore = Infinity
      for (const [key, cost] of options) {
        const score = cost - temperature * coupledGumbel(drawSeed, step, key)
        if (score < bestScore) {
          bestScore = score
          bestKey = key
        }
      }
      return bestKey
    }
    const least = Math.min(...options.map(([, v]) => v))
    const weights = options.map(([, v]) => Math.exp(-(v - least) / temperature))
    let left = random() * weights.reduce((x, y) => x + y, 0)
    for (const [j, w] of weights.entries()) if ((left -= w) <= 0) return options[j]![0]
    return options.at(-1)![0]
  }
  const draw = (drawIndex = 0) => {
    const drawSeed = baseSeed !== undefined ? (drawIndex === 0 ? baseSeed : `${baseSeed}:span:${drawIndex}`) : undefined
    let k = choose(drawSeed, n, [...layers[n - 1]!].map(([key, { cost }]) => [key, cost]))
    const path: number[] = []
    for (let i = n - 1; i >= 0; i--) {
      const here = layers[i]!.get(k)!
      path.unshift(here.state.b)
      if (i > 0) k = choose(drawSeed, i - 1, [...here.from])
    }
    return path
  }
  if (span <= 0 || temperature <= 0) return draw(0)
  const drawn = Array.from({ length: c.spanDraws }, (_, idx) => draw(idx))
  const width = (path: number[]) => (Math.max(...path) - Math.min(...path)) / 1.7
  if (baseSeed !== undefined) {
    let bestIdx = 0
    let bestScore = Infinity
    for (let j = 0; j < drawn.length; j++) {
      const score = span * width(drawn[j]!) - temperature * coupledGumbel(baseSeed, 'span-pick', j)
      if (score < bestScore) {
        bestScore = score
        bestIdx = j
      }
    }
    return drawn[bestIdx]!
  }
  const narrowest = Math.min(...drawn.map(width))
  const weights = drawn.map((path) => Math.exp(-(span * (width(path) - narrowest)) / temperature))
  let left = random() * weights.reduce((x, y) => x + y, 0)
  for (const [j, w] of weights.entries()) if ((left -= w) <= 0) return drawn[j]!
  return drawn.at(-1)!
}
