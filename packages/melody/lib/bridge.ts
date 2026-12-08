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
import { composeGuide, guideStep, roaming, slowPhrase, type Ending, type GuideChord, type Progression, type TimedSyllable, type TwoVoiceGuide } from './guide.js'
import { chordPitchClasses, mod12 } from './chromatic.js'
import type { Note, Phrase } from './fit.js'
import { inflectMelody, type NoteInflection } from './motifs.js'
import { writeOverGuideChromatic } from './writer.js'
import { swingNotes } from './rhythm.js'
import { forkWrongness, wrongness } from './wrongness.js'

export type BridgeForm = 'foreshadow' | 'walk'

/** Song-level compositional archetypes for hummed bridges. */
export const bridgeStyles = ['echo-answer', 'foreshadow', 'arch', 'call-response', 'walk'] as const
export type BridgeStyle = (typeof bridgeStyles)[number]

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

/**
 * Picks a Song's bridge archetype deterministically from the Song number and the
 * pitch distance between outgoing and incoming parts. Wide register leaps gently
 * favor `walk` or `arch`; every Song still gets its own distinct voice.
 */
export function bridgeStyleFor(
  song: string | number | bigint | undefined,
  fromMidi?: number,
  toMidi?: number,
): BridgeStyle {
  const rand = wrongness(`bridge-style:${song ?? '0'}`)
  const gap = fromMidi !== undefined && toMidi !== undefined ? Math.abs(toMidi - fromMidi) : 0
  const weighted: [BridgeStyle, number][] = [
    ['echo-answer', 26],
    ['foreshadow', 22],
    ['arch', gap >= 5 ? 24 : 18],
    ['call-response', 22],
    ['walk', gap >= 5 ? 22 : 12],
  ]
  const total = weighted.reduce((s, [, w]) => s + w, 0)
  let left = rand() * total
  return weighted.find(([, w]) => (left -= w) < 0)?.[0] ?? 'echo-answer'
}

/** Folds a MIDI pitch by octaves only when it lies outside `[lowMidi, highMidi]`. */
function foldMidi(midi: number, lowMidi: number, highMidi: number, near?: number): number {
  if (midi >= lowMidi && midi <= highMidi) return midi
  let m = midi
  while (m < lowMidi) m += 12
  while (m > highMidi) m -= 12
  if (near !== undefined) {
    for (const shift of [-12, 12]) {
      const cand = m + shift
      if (cand >= lowMidi && cand <= highMidi && Math.abs(cand - near) < Math.abs(m - near)) {
        m = cand
      }
    }
  }
  return Math.max(lowMidi, Math.min(highMidi, m))
}

/** Nearest pitch inside `mode` (on `tonic`) to `targetMidi`, bounded to `[lowMidi, highMidi]`. */
function snapToMode(targetMidi: number, mode: readonly number[], tonic: number, lowMidi: number, highMidi: number): number {
  const pcs = new Set(mode.map((step) => mod12(tonic + step)))
  let best = Math.max(lowMidi, Math.min(highMidi, Math.round(targetMidi)))
  let bestDist = Infinity
  for (let m = lowMidi; m <= highMidi; m++) {
    if (!pcs.has(mod12(m))) continue
    const d = Math.abs(m - targetMidi)
    if (d < bestDist) {
      bestDist = d
      best = m
    }
  }
  return best
}

/** Extracts the sounding MIDI pitches of a note sequence (skipping rests and joining immediate repeats). */
function soundingContour(notes?: readonly [number, number][]): number[] {
  if (!notes?.length) return []
  const out: number[] = []
  for (const [m] of notes) {
    if (m <= 0) continue
    if (out.at(-1) !== m) out.push(Math.round(m))
  }
  return out
}

/**
 * Builds a living, breathing rhythmic skeleton for a hummed bridge of `totalBeats` beats
 * (with subtle phrasing rests between sub-phrases and before the incoming part enters),
 * conserving exact total beats and respecting `minBeats`.
 */
function buildBridgeRhythm(
  totalBeats: number,
  style: BridgeStyle,
  random: () => number,
  minBeats = 0,
): { beats: number; isRest: boolean; phraseEnd: boolean; barStart: boolean }[] {
  const safeTotal = Math.max(2, Math.round(totalBeats * 4) / 4)
  const floor = Math.max(0.5, Math.ceil(minBeats * 2) / 2)
  const bars = Math.max(1, Math.round(safeTotal / 4))

  // Per-bar rhythmic cells (in beats, summing to 4.0) varied per Song and archetype
  const cellsByStyle: Record<BridgeStyle, number[][]> = {
    'echo-answer': [
      [1, 1, 2],
      [1.5, 0.5, 2],
      [1, 0.5, 0.5, 2],
      [2, 1, 1],
    ],
    foreshadow: [
      [1, 1, 1, 1],
      [1.5, 0.5, 1, 1],
      [1, 1, 2],
      [2, 1, 1],
    ],
    arch: [
      [2, 1, 1],
      [1.5, 0.5, 2],
      [1, 2, 1],
      [2, 2],
    ],
    'call-response': [
      [1, 0.5, 0.5, 1.5, -0.5],
      [1, 1, 1.5, -0.5],
      [1.5, 0.5, 1, -1],
      [1, 1, 2],
    ],
    walk: [
      [1, 1, 1, 1],
      [2, 1, 1],
      [1, 1, 2],
      [1.5, 0.5, 1, 1],
    ],
  }

  const pickCell = (pool: number[][]) => {
    const valid = pool.filter((cell) => cell.every((d) => Math.abs(d) >= floor - 1e-6))
    const list = valid.length ? valid : [[2, 2]]
    return list[Math.floor(random() * list.length)]!
  }

  const slots: { beats: number; isRest: boolean; phraseEnd: boolean; barStart: boolean }[] = []
  let used = 0
  for (let b = 0; b < bars; b++) {
    const remaining = safeTotal - used
    if (remaining <= 1e-6) break
    const isLastBar = b === bars - 1
    const isMidBreak = bars >= 4 && b === Math.floor(bars / 2) - 1
    let cell: number[]
    if (remaining < 3.5) {
      cell = [remaining]
    } else if (isLastBar) {
      // Closing bar: clear preparation note + optional half-beat breathing lift right before the next part enters
      const breath = floor <= 0.5 && remaining >= 4 ? -0.5 : 0
      const leadHold = breath < 0 ? 1.5 : 2
      const openDur = remaining - leadHold - Math.abs(breath)
      cell =
        openDur >= 2 && floor <= 1
          ? [1, openDur - 1, leadHold, ...(breath < 0 ? [breath] : [])]
          : openDur >= floor
            ? [openDur, leadHold, ...(breath < 0 ? [breath] : [])]
            : [remaining]
    } else if (isMidBreak && style !== 'walk' && floor <= 0.5) {
      // Gentle half-beat mid-bridge breath between statement and answer
      const choice = random() < 0.5 ? [1, 1, 1.5, -0.5] : [1.5, 0.5, 1.5, -0.5]
      cell = choice.every((d) => Math.abs(d) >= floor - 1e-6) ? choice : [2, 2]
    } else {
      cell = pickCell(cellsByStyle[style])
    }

    // Normalize cell to exact bar budget (or remaining budget on the last bar)
    const target = isLastBar ? remaining : Math.min(4, remaining)
    const rawSum = cell.reduce((s, d) => s + Math.abs(d), 0)
    const scale = rawSum > 0 ? target / rawSum : 1
    let barUsed = 0
    for (let k = 0; k < cell.length; k++) {
      const signed = cell[k]!
      const isRest = signed < 0
      const dur =
        k === cell.length - 1
          ? Math.max(0.25, Math.round((target - barUsed) * 4) / 4)
          : Math.max(0.25, Math.round(Math.abs(signed) * scale * 4) / 4)
      if (dur <= 1e-6) continue
      barUsed += dur
      slots.push({
        beats: dur,
        isRest,
        phraseEnd: isLastBar && k === cell.length - 1,
        barStart: k === 0,
      })
    }
    used += barUsed
  }

  // Exact beat conservation fixup on the final slot
  const actual = slots.reduce((s, x) => s + x.beats, 0)
  const diff = Math.round((safeTotal - actual) * 4) / 4
  if (Math.abs(diff) > 1e-6 && slots.length > 0) {
    const last = slots.at(-1)!
    if (last.beats + diff >= 0.25) last.beats = Math.round((last.beats + diff) * 4) / 4
    else if (diff > 0) slots.push({ beats: diff, isRest: true, phraseEnd: true, barStart: false })
  }
  return slots
}

/** Minimal chord boundary hint passed from outgoing/incoming sections into `composeBridge`. */
export type BridgeChordHint = Pick<GuideChord, 'root' | 'function' | 'semitone'>

/**
 * Picks an idiomatic preparation chord degree (0..mode.length-1) that resolves
 * smoothly into the incoming section's opening chord (`toChord`).
 */
function preparationRootFor(toChord: BridgeChordHint | undefined, mode: readonly number[], currentRoot: number): number {
  const n = mode.length
  if (n < 5) return currentRoot
  const targetRoot = toChord ? ((toChord.root % n) + n) % n : 0
  // Standard fifth-above preparation (V -> I, II -> V, VI -> II, etc.): 4 scale steps above target in 7-note modes
  const fifthStep = n === 7 ? 4 : Math.max(1, Math.round(n * 0.57))
  const dom = (targetRoot + fifthStep) % n
  // Avoid repeating the target chord itself; prefer dominant-fifth preparation
  return dom !== targetRoot ? dom : (targetRoot + n - 1) % n
}

/**
 * Composes a genuine, Song-specific hummed bridge that binds the outgoing part
 * (`fromNotes`, `fromChord`) directly to the incoming part (`toNotes`, `toChord`).
 *
 * Unlike legacy `journey()` (which quoted fossilized `firstTune` degrees in two fixed
 * templates), `composeBridge()`:
 * - chooses a Song-specific archetype (`echo-answer`, `foreshadow`, `arch`, `call-response`, `walk`),
 * - composes a real two-voice `role: 'bridge'` guide whose harmony hands off from `fromChord`
 *   and prepares `toChord` (including key-shift pivots via `nextShift`),
 * - shapes a breathing rhythmic skeleton honoring `bounce`, `push`, `swing`, and `minSwingBeats`,
 * - composes a fresh melody over the guide chords with Viterbi voice-leading, anchored gently
 *   to the actual outgoing closing gesture and incoming opening pitch, and
 * - tags expressive blue-note inflections when `bend` / `blue` is active.
 */
export function composeBridge({
  beats = 16,
  bpm,
  mode,
  tonic,
  lowMidi,
  highMidi,
  song,
  section = 0,
  fromNotes,
  toNotes,
  fromChord,
  toChord,
  nextShift,
  ending = 'half',
  progression = roaming,
  previousGuide,
  melody = {},
  random,
  minSwingBeats = 0,
}: {
  beats?: number
  bpm: number
  mode: readonly number[]
  tonic: number
  lowMidi: number
  highMidi: number
  song?: string | number | bigint
  section?: number
  fromNotes?: readonly [number, number][]
  toNotes?: readonly [number, number][]
  fromChord?: BridgeChordHint
  toChord?: BridgeChordHint
  nextShift?: number
  ending?: Ending
  progression?: Progression
  previousGuide?: TwoVoiceGuide
  melody?: {
    bounce?: number
    leap?: number
    blue?: number
    bend?: number
    repeat?: number
    swing?: number
    push?: number
    ceiling?: number
  }
  random?: () => number
  minSwingBeats?: number
}): {
  style: BridgeStyle
  notes: [number, number][]
  straightNotes: [number, number][]
  guide: TwoVoiceGuide
  timed: TimedSyllable[]
  inflections?: (NoteInflection | null)[]
} {
  const rng = random ?? wrongness(`bridge:compose:${song ?? '0'}:${section}`)
  const bo = clamp01(melody.bounce)
  const lp = clamp01(melody.leap)
  const bl = clamp01(melody.blue)
  const bnd = melody.bend !== undefined ? clamp01(melody.bend) : bl
  const rep = clamp01(melody.repeat)
  const sw = clamp01(melody.swing)
  const psh = clamp01(melody.push)

  const midReg = Math.round((lowMidi + highMidi) / 2)
  const fromContour = soundingContour(fromNotes).map((m) => foldMidi(m, lowMidi, highMidi, midReg))
  const toContour = soundingContour(toNotes).map((m) => foldMidi(m, lowMidi, highMidi, midReg))
  const exitMidi = fromContour.at(-1) ?? snapToMode(tonic, mode, tonic, lowMidi, highMidi)
  const entryMidi = toContour[0] ?? snapToMode(tonic + (mode[2] ?? 4), mode, tonic, lowMidi, highMidi)

  const style = bridgeStyleFor(song, exitMidi, entryMidi)

  // 1. Build a Song-unique breathing rhythm skeleton, then apply bounce/push shaping while preserving rests
  const rawSlots = buildBridgeRhythm(beats, style, forkWrongness(rng, 'rhythm'), minSwingBeats)
  const rawNotes: [number, number][] = rawSlots.map((s) => [s.isRest ? 0 : exitMidi, s.beats])
  const shaped = shapeBridgeRhythm(rawNotes, bo, psh, minSwingBeats)
  const totalBeats = shaped.reduce((sum, [, b]) => sum + b, 0)

  const timed: TimedSyllable[] = []
  let cursor = 0
  for (let i = 0; i < shaped.length; i++) {
    const [m, b] = shaped[i]!
    if (m > 0) {
      const barPos = ((cursor % 4) + 4) % 4
      const strong = Math.abs(barPos) < 1e-6 || Math.abs(barPos - 2) < 1e-6
      const nextIsRest = i + 1 < shaped.length && shaped[i + 1]![0] <= 0
      timed.push({
        at: cursor,
        beats: b,
        stress: strong || b >= 1.5 ? 1 : 0,
        begins: true,
        comma: nextIsRest || (i > 0 && Math.abs(barPos) < 1e-6),
        lineEnd: false,
      })
    }
    cursor += b
  }
  if (timed.length) timed[timed.length - 1]!.lineEnd = true

  // 2. Compose a true two-voice bridge guide (`role: 'bridge'`) with harmonic handoff & arrival preparation
  const rawGuide = composeGuide({
    syllables: timed,
    beats: totalBeats,
    bpm,
    mode,
    ending,
    role: 'bridge',
    previous: previousGuide,
    random: forkWrongness(rng, 'guide'),
    progression,
    ...(nextShift !== undefined && nextShift !== (progression.shift ?? 0) ? { nextShift } : {}),
  })

  // Gently steer the closing chord of a roaming/half-ending bridge so it prepares `toChord` cleanly
  const guideChords = rawGuide.chords.map((c) => ({ ...c }))
  if (
    ending === 'half' &&
    guideChords.length >= 2 &&
    progression.style === 'roaming' &&
    (!progression.pattern || progression.pattern === 'free') &&
    nextShift === undefined
  ) {
    const last = guideChords.at(-1)!
    const prepRoot = preparationRootFor(toChord, mode, last.root)
    if (prepRoot !== last.root && last.semitone === undefined) {
      const n = mode.length
      last.root = prepRoot
      last.bass = prepRoot - n
      last.upper = (prepRoot + 2) % n
      last.function = 'tension'
    }
    // If outgoing section ended on a non-tonic chord and bar 1 jumped abruptly, keep bar 1 smoothly connected
    if (fromChord && fromChord.semitone === undefined && guideChords[0]!.semitone === undefined && guideChords.length >= 3) {
      const first = guideChords[0]!
      const second = guideChords[1]!
      if (first.root === 0 && fromChord.function === 'away' && second.root !== fromChord.root) {
        first.root = fromChord.root
        first.bass = fromChord.root - mode.length
        first.upper = (fromChord.root + 2) % mode.length
        first.function = 'away'
      }
    }
  }
  const guide: TwoVoiceGuide = { ...rawGuide, chords: guideChords }

  // 3. Build a style-specific melodic blueprint binding `fromContour` -> bridge arc -> `toContour`
  const nNotes = timed.length
  const anchorMidi: number[] = []
  const contourRand = forkWrongness(rng, 'contour')
  const archDir = exitMidi >= midReg + 3 ? -1 : exitMidi <= midReg - 3 ? 1 : contourRand() < 0.55 ? 1 : -1
  const archSpan = 4 + Math.floor(contourRand() * 5) // 4..8 semitones

  // Farewell tail (last 2..3 notes of outgoing part) and foreshadow head (first 2..4 notes of incoming part)
  const farewell = fromContour.length ? fromContour.slice(-3) : [exitMidi]
  const head = toContour.length ? toContour.slice(0, 4) : [entryMidi]
  const leadSide = exitMidi <= entryMidi ? -1 : 1
  const prepTarget = snapToMode(entryMidi + leadSide * 2, mode, tonic, lowMidi, highMidi)

  for (let i = 0; i < nNotes; i++) {
    const frac = nNotes > 1 ? i / (nNotes - 1) : 1
    let target: number
    if (i === 0) {
      // Opening note starts right where the outgoing part left off (or a gentle step from it)
      target = exitMidi
    } else if (i === nNotes - 1) {
      // Closing note leans cleanly into the incoming part's first pitch
      target = prepTarget
    } else if (i === nNotes - 2 && nNotes >= 4) {
      // Penultimate note prepares the closing lead-in by stepping from the opposite side or midway toward prepTarget
      const prevAnchor = anchorMidi[i - 1] ?? exitMidi
      target = Math.round(prevAnchor * 0.35 + prepTarget * 0.65)
    } else if (style === 'echo-answer') {
      if (frac < 0.3 && i < farewell.length) {
        target = farewell[i]!
      } else if (frac < 0.72) {
        const hi = head[i % head.length]!
        const mirror = exitMidi + (exitMidi - hi) * 0.6 + archDir * 3
        target = foldMidi(Math.round(mirror), lowMidi, highMidi, midReg)
      } else {
        target = Math.round(exitMidi * (1 - frac) + prepTarget * frac)
      }
    } else if (style === 'foreshadow') {
      if (frac < 0.25) {
        target = farewell[Math.min(i, farewell.length - 1)]!
      } else if (frac < 0.58) {
        // First hint of the coming head, displaced away from its arrival register
        const awaySemi = entryMidi >= midReg + 2 ? -5 : 5
        target = foldMidi(head[i % head.length]! + awaySemi, lowMidi, highMidi, midReg)
      } else {
        // Second hint, closer to home and converging on the lead-in
        const nearerSemi = entryMidi >= midReg + 2 ? -2 : 2
        target = foldMidi(head[i % head.length]! + nearerSemi, lowMidi, highMidi, entryMidi)
      }
    } else if (style === 'arch') {
      const bell = Math.sin(frac * Math.PI)
      const baseLine = exitMidi + (prepTarget - exitMidi) * frac
      target = baseLine + archDir * archSpan * bell
    } else if (style === 'call-response') {
      if (frac < 0.48) {
        // Statement climbing or dipping away from exitMidi
        const local = frac / 0.48
        target = exitMidi + archDir * Math.round(archSpan * 0.75 * Math.sin(local * Math.PI * 0.85))
      } else {
        // Answering phrase gliding toward the incoming part's opening register
        const local = (frac - 0.48) / 0.52
        const ansStart = foldMidi(entryMidi - archDir * 4, lowMidi, highMidi, midReg)
        target = ansStart + (prepTarget - ansStart) * local
      }
    } else {
      // 'walk': lyrical stepwise-with-turn connective line from exitMidi to prepTarget
      const turn = Math.sin(frac * Math.PI * 1.5) * 2.5 * archDir
      target = exitMidi + (prepTarget - exitMidi) * frac + turn
    }
    anchorMidi.push(snapToMode(target, mode, tonic, lowMidi, highMidi))
  }

  // 4. Compose the bridge lead melody over the composed two-voice guide
  let straightNotes: [number, number][]
  let inflections: (NoteInflection | null)[] | undefined
  if (nNotes === 0) {
    straightNotes = shaped.map(([m, b]): [number, number] => [m, b])
  } else {
    const effectiveCeiling = melody.ceiling !== undefined ? Math.max(0, Math.min(6, melody.ceiling)) : 2
    const written = writeOverGuideChromatic({
      syllables: timed,
      guide,
      mode,
      tonic,
      lowMidi,
      highMidi,
      random: forkWrongness(rng, 'melody'),
      closes: ending === 'full',
      anchorMidi,
      anchorWeight: style === 'foreshadow' || style === 'echo-answer' ? 0.55 : 0.42,
      sprinkle: 0.72,
      ceiling: effectiveCeiling,
      leap: lp,
      repeat: rep,
      blue: Math.max(bl, bnd * 0.7),
      push: psh,
      departure: progression.departure ?? 0,
    })

    // Ensure the final sounding note is a chord tone of the final bridge chord that leans smoothly into `entryMidi`
    if (written.length >= 2 && guide.chords.length > 0) {
      const lastChord = guide.chords.at(-1)!
      const pcs = new Set(chordPitchClasses(lastChord, mode, tonic))
      const prevMidi = written.at(-2)!
      let bestFinal = written.at(-1)!
      let bestCost = Infinity
      for (let m = lowMidi; m <= highMidi; m++) {
        if (!pcs.has(mod12(m))) continue
        const toEntry = Math.abs(m - entryMidi)
        // Strongly prefer 1–3 semitones away from entryMidi (true leading resolution into the next part)
        const resolutionCost = toEntry === 0 ? 4.0 : toEntry <= 3 ? toEntry * 0.5 : toEntry * 2.6
        const stepFromPrev = Math.abs(m - prevMidi)
        const leapCost = stepFromPrev === 0 ? 2.5 : stepFromPrev <= 4 ? stepFromPrev * 0.25 : stepFromPrev * 0.55
        const cost = resolutionCost + leapCost
        if (cost < bestCost) {
          bestCost = cost
          bestFinal = m
        }
      }
      written[written.length - 1] = bestFinal
      // If the penultimate note is > 5 semitones away from bestFinal, step it smoothly into the cadence
      if (written.length >= 3 && Math.abs(written.at(-2)! - bestFinal) > 5) {
        const mid = Math.round((written.at(-3)! + bestFinal) / 2)
        written[written.length - 2] = snapToMode(mid, mode, tonic, lowMidi, highMidi)
      }
    }

    const rawInflections =
      Math.max(bl, bnd) > 0.05
        ? inflectMelody({
            midi: written,
            syllables: timed,
            guide,
            tonic,
            bend: Math.max(bl, bnd),
          })
        : undefined

    let sIdx = 0
    const alignedInflections: (NoteInflection | null)[] = []
    straightNotes = shaped.map(([m, b]): [number, number] => {
      if (m <= 0) {
        alignedInflections.push(null)
        return [0, b]
      }
      const pitch = written[sIdx] ?? m
      alignedInflections.push(rawInflections?.[sIdx] ?? null)
      sIdx++
      return [pitch, b]
    })
    if (alignedInflections.some(Boolean)) inflections = alignedInflections
  }

  const notes = sw > 0 ? swingNotes(straightNotes, sw, minSwingBeats) : straightNotes.map(([m, b]): [number, number] => [m, b])
  return { style, notes, straightNotes, guide, timed, ...(inflections ? { inflections } : {}) }
}
