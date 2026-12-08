// A bridge is music of its own, four bars that carry the song from one part
// into the next, and its work is to introduce what comes. It is not a slide
// from one note to another: two parts often end and begin on the same note,
// and a slide between them is only that note, held.
//
// So a bridge is built the way a player would build it:
//
// - a farewell: the cadence the part before ended on, said once more, in
//   that part's key;
// - a foreshadowing: the head of the part to come, its first few notes,
//   heard somewhere it never is, a fifth above or a fourth below where it
//   will begin, so the ear knows the shape before it knows the place;
// - the same head again, closer to home, half the way back;
// - a lead-in: a short climb or fall to the step just beside the coming
//   part's first note, held there, leaning, so the part that comes resolves
//   it.
//
// That is a bridge that foreshadows. There is a second kind, older, that
// walks: the last line of the part before, slowed, as an echo, and then a
// long walk, a note every second beat, through the coming key, all the way
// to the coming part's first note. When the two parts lie far apart, the
// walk is a fine thing to hear, a long climb to the chorus; when they lie on
// the same note, it has nowhere to go and is only a note held, so a bridge
// walks only where there is a distance to cover. Songs take turns: an odd
// Song walks wherever it can, an even Song foreshadows.
//
// Everything else is decided by the tune itself: the same two parts of the
// same tune always meet through the same bridge, and as the verses walk
// from Song to Song, their bridges change with them.

import { degreeToMidi, type Key } from './scale.js'
import { composeGuide, guideStep, roaming, slowPhrase, type Ending, type Progression, type TimedSyllable, type TwoVoiceGuide } from './guide.js'
import type { Note, Phrase } from './fit.js'
import { writeOverGuideChromatic } from './writer.js'
import { swingNotes } from './rhythm.js'
import { forkWrongness } from './wrongness.js'

export type BridgeForm = 'foreshadow' | 'walk'

/** Notes in MIDI, each with its length in beats. */
export type Pitches = [number, number][]

/** A phrase's notes with repeats of a degree joined: its shape, without its words. */
function contour(phrase: Phrase): Note[] {
  const notes: [number, number][] = []
  for (const [degree, beats] of phrase.notes) {
    const before = notes.at(-1)
    if (before && before[0] === degree) before[1] += beats
    else notes.push([degree, beats])
  }
  return notes
}

/** How far apart, in steps of the scale, a walk must have to go before a bridge walks it. */
export const walkingDistance = 3

/**
 * How the bridge of Song `song` from the part ending with `from` to the part
 * beginning with `to` is made: by walking, in an odd Song when the two lie
 * far enough apart, and otherwise by foreshadowing.
 */
export function bridgeForm(song: string | bigint | undefined, from: Phrase, to: Phrase): BridgeForm {
  if (song === undefined || BigInt(song) % 2n === 0n) return 'foreshadow'
  const leaving = from.notes.at(-1)?.[0] ?? 0
  const arrival = to.notes[0]?.[0] ?? 0
  return Math.abs(arrival - leaving) >= walkingDistance ? 'walk' : 'foreshadow'
}

/** The tones of a key, low to high, across the voice's reach. */
function tonesOf(key: Key): number[] {
  const tones: number[] = []
  for (let degree = -14; degree <= 21; degree++) tones.push(degreeToMidi(degree, key))
  return tones
}

/** The place in `tones` closest to `midi`. */
const nearest = (tones: number[], midi: number) =>
  tones.reduce((best, tone, i) => (Math.abs(tone - midi) < Math.abs(tones[best]! - midi) ? i : best), 0)

/**
 * The walking bridge: the first half an echo of the ending, slowed, in its
 * key; the second a walk through the coming key, a note every `step` beats,
 * arriving on the coming part's first note.
 */
function walk(from: Phrase, fromKey: Key, to: Phrase, toKey: Key, beats: number, harmony: number, step: number): Pitches {
  const half = beats / 2
  const echo: Pitches = slowPhrase(from, half, step).map(([degree, b]) => [degreeToMidi(degree + harmony, fromKey), b])
  const arrival = degreeToMidi((to.notes[0]?.[0] ?? 0) + harmony, toKey)
  const tones = tonesOf(toKey)
  const start = nearest(tones, echo.at(-1)?.[0] ?? arrival)
  const end = nearest(tones, arrival)
  const steps = Math.max(1, Math.round((beats - half) / step))
  const walked: Pitches = Array.from({ length: steps }, (_, k) => [
    tones[Math.round(start + ((end - start) * (k + 1)) / steps)]!,
    (beats - half) / steps,
  ])
  return [...echo, ...walked]
}

/** Lengths in beats, in the given proportions, in halves of a beat, filling `bar` exactly. */
function inTime(lengths: number[], bar: number): number[] {
  const total = lengths.reduce((sum, b) => sum + b, 0)
  const even = lengths.map(() => bar / lengths.length)
  if (total <= 0) return even
  const shaped = lengths.slice(0, -1).map((b) => Math.max(0.5, Math.round((b * bar) / total / 0.5) * 0.5))
  const last = bar - shaped.reduce((sum, b) => sum + b, 0)
  return last >= 0.5 ? [...shaped, last] : even
}

// where a voice is comfortable humming, in degrees around its tonic
const lowest = -5
const highest = 9

/** Degrees moved by octaves until all of them lie where a voice can hum them. */
function within(degrees: number[]): number[] {
  let moved = degrees
  while (Math.max(...moved) > highest && Math.min(...moved) - 7 >= lowest) moved = moved.map((d) => d - 7)
  while (Math.min(...moved) < lowest && Math.max(...moved) + 7 <= highest) moved = moved.map((d) => d + 7)
  return moved
}

/**
 * The notes of a bridge of `beats` beats from a part whose last line is
 * `from`, in `fromKey`, to a part whose first line is `to`, in `toKey`.
 * Foreshadowing: a farewell, the coming head heard twice, and a lead-in
 * leaning on the coming part's first note. Walking: an echo, and the long
 * walk to that note. The same note twice in a row is one.
 */
export function journey({
  from,
  fromKey,
  to,
  toKey,
  beats,
  harmony = 0,
  form = 'foreshadow',
  step = guideStep,
}: {
  from: Phrase
  fromKey: Key
  to: Phrase
  toKey: Key
  beats: number
  harmony?: number
  form?: BridgeForm
  step?: number
}): Pitches {
  return joined(
    form === 'walk' ? walk(from, fromKey, to, toKey, beats, harmony, step) : foreshadow(from, fromKey, to, toKey, beats, harmony),
  )
}

function joined(phrased: Pitches): Pitches {
  const notes: Pitches = []
  for (const [midi, b] of phrased) {
    const before = notes.at(-1)
    if (before && before[0] === midi) before[1] += b
    else notes.push([midi, b])
  }
  return notes
}

function foreshadow(from: Phrase, fromKey: Key, to: Phrase, toKey: Key, beats: number, harmony: number): Pitches {
  const bar = beats / 4
  const leaving = contour(from)
  const coming = contour(to)
  const arrival = coming[0]?.[0] ?? 0

  // the farewell: the last three notes the part before ended on
  const cadence = leaving.slice(-3).map(([degree]) => degree)
  const farewell = cadence.length > 0 ? cadence : [0]
  const farewellTimes = inTime(farewell.length === 3 ? [1, 1, 2] : farewell.map(() => 1), bar)

  // the head of the coming part, its first four notes, in their own rhythm
  const head = coming.slice(0, 4)
  const headTimes = inTime(
    head.map(([, b]) => b),
    bar,
  )
  // a head that begins high is foreshadowed a fourth below, one that begins
  // low a fifth above: always somewhere it is not
  const away = arrival >= 3 ? -3 : 4
  const nearer = Math.round(away / 2)
  const first = within(head.map(([degree]) => degree + away))
  const second = within(head.map(([degree]) => degree + nearer))

  // the lead-in comes from the side the second head left off on, and stops
  // a step short of the arrival, leaning into it
  const side = (second.at(-1) ?? arrival) < arrival ? -1 : 1
  const leadIn = [arrival + 4 * side, arrival + 2 * side, arrival + side]
  const leadInTimes = inTime([1, 1, 2], bar)

  const out = (degree: number, key: Key) => degreeToMidi(degree + harmony, key)
  return [
    ...farewell.map((degree, i): [number, number] => [out(degree, fromKey), farewellTimes[i]!]),
    ...first.map((degree, i): [number, number] => [out(degree, toKey), headTimes[i]!]),
    ...second.map((degree, i): [number, number] => [out(degree, toKey), headTimes[i]!]),
    ...leadIn.map((degree, i): [number, number] => [out(degree, toKey), leadInTimes[i]!]),
  ]
}

/**
 * The notes of an intro of `beats` beats (four bars) into the first verse,
 * whose first line is `to`, in `toKey` (plan "Intro with Rezzy"). A bridge
 * connects two parts; an intro connects nothing to one. So it has no farewell:
 * the first bar is a single tone, the tonic, held, as a room is before
 * anyone is in it. Then the head of the verse is heard twice, as a bridge
 * foreshadows it, far from home and then nearer, and the last bar leans on
 * the step beside the verse's first note, which the verse resolves.
 */
export function opening({
  to,
  toKey,
  beats,
  harmony = 0,
}: {
  to: Phrase
  toKey: Key
  beats: number
  harmony?: number
}): Pitches {
  const bar = beats / 4
  const coming = contour(to)
  const arrival = coming[0]?.[0] ?? 0
  const head = coming.slice(0, 4)
  const headTimes = inTime(
    head.map(([, b]) => b),
    bar,
  )
  const away = arrival >= 3 ? -3 : 4
  const first = within(head.map(([degree]) => degree + away))
  const second = within(head.map(([degree]) => degree + Math.round(away / 2)))
  const side = (second.at(-1) ?? arrival) < arrival ? -1 : 1
  const leadIn = [arrival + 4 * side, arrival + 2 * side, arrival + side]
  const leadInTimes = inTime([1, 1, 2], bar)
  const out = (degree: number) => degreeToMidi(degree + harmony, toKey)
  return joined([
    [out(0), bar],
    ...first.map((degree, i): [number, number] => [out(degree), headTimes[i]!]),
    ...second.map((degree, i): [number, number] => [out(degree), headTimes[i]!]),
    ...leadIn.map((degree, i): [number, number] => [out(degree), leadInTimes[i]!]),
  ])
}

const clamp01 = (x: number | undefined) => Math.max(0, Math.min(1, Number.isFinite(x) ? x! : 0))

/**
 * Reshapes a wordless bridge/interlude melody's rhythm for `bounce` (subdividing long
 * holds into crisp rhythmic cells) and `push` (syncopating strong-beat arrivals onto
 * the preceding `&` of 2 / `&` of 4), conserving exact total beats.
 */
function shapeBridgeRhythm(baseNotes: readonly [number, number][], bounce: number, push: number, minBeats = 0): [number, number][] {
  const bo = clamp01(bounce)
  const psh = clamp01(push)
  const floor = Math.max(0, Number.isFinite(minBeats) ? minBeats : 0)
  if (bo <= 0.05 && psh <= 0.05) return baseNotes.map(([m, b]): [number, number] => [m, b])

  // 1. Subdivide long holds when bounce or push is active so swing & syncopation have eighths to grip,
  // never creating a subdivision faster than the Song's vocal pace floor (`minBeats`).
  const sub: [number, number][] = []
  for (let i = 0; i < baseNotes.length; i++) {
    const [midi, beats] = baseNotes[i]!
    const isLast = i === baseNotes.length - 1
    if (midi <= 0 || isLast) {
      sub.push([midi, beats])
      continue
    }
    if (bo >= 0.65 && beats >= 2 - 1e-6 && beats - 1 >= floor - 1e-6) {
      if (bo >= 0.85 && 0.25 >= floor - 1e-6) {
        // Crisp march/gallop subdivision: dotted-eighth + sixteenth + remainder (safe up to ~90 bpm at 6 syl/s)
        sub.push([midi, 0.75], [midi, 0.25], [midi, beats - 1])
      } else if (0.5 >= floor - 1e-6) {
        sub.push([midi, 0.5], [midi, 0.5], [midi, beats - 1])
      } else if (1 >= floor - 1e-6) {
        sub.push([midi, 1], [midi, beats - 1])
      } else {
        sub.push([midi, beats])
      }
    } else if ((bo >= 0.25 || psh >= 0.45) && beats >= 2 - 1e-6 && 1 >= floor - 1e-6 && beats - 1 >= floor - 1e-6) {
      // Split 2+ beat holds into lively 1-beat or 0.5+1.5 cells
      sub.push([midi, 1], [midi, beats - 1])
    } else if (bo >= 0.5 && beats >= 1.5 - 1e-6 && 0.5 >= floor - 1e-6 && beats - 0.5 >= floor - 1e-6) {
      sub.push([midi, 0.5], [midi, beats - 0.5])
    } else {
      sub.push([midi, beats])
    }
  }

  // 2. Syncopated push: anticipate strong-beat entries (on beat 0 or 2 of a bar) by an eighth (0.5 beat)
  if (psh >= 0.2 && sub.length >= 2) {
    const minAfterBorrow = Math.max(0.5, floor)
    let at = sub[0]![1]
    for (let i = 1; i < sub.length; i++) {
      const prev = sub[i - 1]!
      const cur = sub[i]!
      const barPos = ((at % 4) + 4) % 4
      const isBarline = Math.abs(barPos) < 1e-6 || Math.abs(barPos - 4) < 1e-6
      const isHalfBar = Math.abs(barPos - 2) < 1e-6
      const eligible = isBarline || (psh >= 0.45 && isHalfBar)
      const didPush = eligible && prev[0] > 0 && cur[0] > 0 && prev[1] - 0.5 >= minAfterBorrow - 1e-6
      if (didPush) {
        // Borrow 0.5 beat from preceding note so the incoming note lands on the '&' and ties across the beat!
        prev[1] -= 0.5
        cur[1] += 0.5
      }
      at += cur[1] - (didPush ? 0.5 : 0)
    }
  }
  return sub
}

/**
 * Applies the full 10-axis continuous parameterization (`clarity`, `grounding`, `color`,
 * `bounce`, `leap`, `blue`, `swing`, `push`) in-place to a hardcoded bridge or wordless
 * melody (`baseNotes`), honoring the Song's `mode` and keeping its recognizable melodic
 * shape via `anchorMidi`.
 *
 * At all-zero parameters, `baseNotes` pitches and rhythm stay completely untouched while
 * still composing a matching two-voice guide.
 */
export function parameterizeBridge({
  baseNotes,
  bpm,
  mode,
  tonic,
  lowMidi,
  highMidi,
  ending = 'half',
  progression = roaming,
  previousGuide,
  anchorWeight = 1.2,
  melody = {},
  random,
  minSwingBeats = 0,
}: {
  baseNotes: readonly [number, number][]
  bpm: number
  mode: readonly number[]
  tonic: number
  lowMidi: number
  highMidi: number
  ending?: Ending
  progression?: Progression
  previousGuide?: TwoVoiceGuide
  anchorWeight?: number
  melody?: { bounce?: number; leap?: number; blue?: number; repeat?: number; swing?: number; push?: number }
  random: () => number
  minSwingBeats?: number
}): { notes: [number, number][]; straightNotes: [number, number][]; guide: TwoVoiceGuide; timed: TimedSyllable[] } {
  const bo = clamp01(melody.bounce)
  const lp = clamp01(melody.leap)
  const bl = clamp01(melody.blue)
  const rep = clamp01(melody.repeat)
  const sw = clamp01(melody.swing)
  const psh = clamp01(melody.push)
  const cl = clamp01(progression.clarity)
  const col = clamp01(progression.color)

  const shaped = shapeBridgeRhythm(baseNotes, bo, psh, minSwingBeats)
  const totalBeats = shaped.reduce((sum, [, b]) => sum + b, 0)

  const timed: TimedSyllable[] = []
  const anchorMidi: number[] = []
  let cursor = 0
  for (let i = 0; i < shaped.length; i++) {
    const [midi, beats] = shaped[i]!
    if (midi > 0) {
      const barPos = ((cursor % 4) + 4) % 4
      const strong = Math.abs(barPos) < 1e-6 || Math.abs(barPos - 2) < 1e-6
      timed.push({
        at: cursor,
        beats,
        stress: strong || beats >= 1.5 ? 1 : 0,
        begins: true,
        comma: i > 0 && Math.abs(barPos) < 1e-6,
        lineEnd: false,
      })
      anchorMidi.push(midi)
    }
    cursor += beats
  }
  if (timed.length) timed[timed.length - 1]!.lineEnd = true

  const guide = composeGuide({
    syllables: timed,
    beats: totalBeats,
    bpm,
    mode,
    ending,
    previous: previousGuide,
    random: forkWrongness(random, 'guide'),
    progression,
  })

  const hasNewPattern = Boolean(
    (progression.pattern && progression.pattern !== 'free') ||
    (progression.departure ?? 0) > 0 ||
    (progression.voicing ?? 0) > 0,
  )
  const needsPitchRewrite =
    hasNewPattern || cl > 0 || col > 0 || lp > 0 || rep > 0 || bl > 0 || psh > 0 || bo > 0 || progression.style !== 'roaming' || (progression.shift ?? 0) !== 0

  let straightNotes: [number, number][]
  if (!needsPitchRewrite || timed.length === 0) {
    straightNotes = shaped.map(([m, b]): [number, number] => [m, b])
  } else {
    const rewritten = writeOverGuideChromatic({
      syllables: timed,
      guide,
      mode,
      tonic,
      lowMidi,
      highMidi,
      random: forkWrongness(random, 'melody'),
      closes: ending === 'full',
      anchorMidi,
      anchorWeight: hasNewPattern ? Math.min(anchorWeight, 0.45) : anchorWeight,
      sprinkle: hasNewPattern ? 0.8 : 0.45,
      leap: lp,
      repeat: rep,
      blue: bl,
      push: psh,
      departure: progression.departure ?? 0,
    })
    let sIdx = 0
    straightNotes = shaped.map(([m, b]): [number, number] => [m > 0 ? (rewritten[sIdx++] ?? m) : 0, b])
  }

  const notes = sw > 0 ? swingNotes(straightNotes, sw, minSwingBeats) : straightNotes.map(([m, b]): [number, number] => [m, b])
  return { notes, straightNotes, guide, timed }
}
