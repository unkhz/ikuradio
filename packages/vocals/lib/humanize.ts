// A machine that sings the same score the same way twice is a recording,
// not a singer. Humanization is the small wrongness that makes it a voice:
// a pitch a few cents off, a note held a moment too long and the next one
// taken a moment early, a vibrato that is wider on a tired day.
//
// It is small. Nothing here moves a note far enough to change the tune,
// and nothing moves the bar lines: what one note takes, its neighbour gives.
// Nor does it ever hurry a syllable: no note is leaned so short that the
// next syllable comes sooner than the Song's rate allows. And a take that
// would still come too soon is never sung (`keepsPace`).
//
// It is not random. The same take, named the same way, is always the same,
// so a line can be sung again from memory. Only a new name, a new
// iteration, a new place in the song, gives a new take.

import { bendsForInflection, wrongness, type BodyMix, type Score } from 'melody'

export { wrongness }

/** A number between `low` and `high`. */
const between = (random: () => number, low: number, high: number) =>
  low + (high - low) * random()

/** At most this many cents away from true, for the whole take (skilled choir intonation). */
const drift = 3.5
/** At most this many cents away from the take's drift, for any one note. */
const wobble = 2.5
/** Chimera's continuous slow pitch micro-drift (cents) during held vowels: natural life without sounding autotuned. */
const microDrift = 3.5
/** At most this share of a note's length is given to its neighbour. */
const lean = 0.12

export type Take = Score & {
  /** Seconds of breath before the first note. */
  t0: number
  /** Vibrato depth in cents on held vowels. */
  vibrato: number
} & Partial<Throat>

/**
 * A throat of one's own: how hard a singer breathes, how tightly their folds
 * close, how much air escapes between them, and optional Chimera timbre/tract
 * properties. Missing, the throat sings with Chimera's defaults (9, 0.55, 0.15).
 */
export type Throat = {
  /** Lung pressure, in cmH2O. */
  pressure: number
  /** 0 slack … 1 pressed. */
  tension: number
  /** 0 clear … 1 all breath. */
  breathiness: number
  /** 0 warm … 1 bright spectral tilt (Chimera source brightness). */
  brightness?: number
  /** 0 smooth … 1 rough vocal folds (Chimera source roughness). */
  roughness?: number
  /** 0 modal … 1 vocal fry / creak (Chimera source fry). */
  fry?: number
  /** Vibrato rate in Hz (Chimera default 6.0). */
  vibratoRate?: number
  /** Pitch glide time constant in seconds. */
  glide?: number
  /** Pitch micro-drift amount. */
  drift?: number
  /** 0..1 epilarynx narrowing (Chimera singer's ring / twang). */
  epilarynx?: number
  /** 0..1 ventricular / false-fold engagement (growl). */
  ventricular?: number
  /** Continuous Chimera vocal-tract body blend override (`{ female, child }`). */
  body?: BodyMix
}

/** How far a lean may go at most, whatever a Song's humanness: a note never gives away a third of itself. */
const leanest = 0.3

/**
 * One human take of a score. `name` decides which wrongness it gets.
 * `humanness` scales how far it wanders: 1 as usual, less for a tight,
 * glassy take, more for a loose one. The vibrato moves half as much.
 * `rate`, if given, is how many syllables a second the voice may sing at
 * most: no lean makes a note shorter than that allows.
 */
export function humanize(score: Score, name: string, humanness = 1, rate?: number): Take {
  const random = wrongness(name)
  const scale = Math.max(0, humanness)
  // Good singers stay tightly in tune at scale = 1 (with subtle continuous micro-drift so they
  // never sound autotuned), while loose Perspectives (scale > 1) open up pitch drift superlinearly.
  const pitchScale = scale > 1 ? scale * scale : scale
  const takeDrift = between(random, -drift * pitchScale, drift * pitchScale)
  const notes = score.notes.map(([midi, beats]): [number, number] => [
    midi > 0
      ? midi + (takeDrift + between(random, -wobble * pitchScale, wobble * pitchScale)) / 100
      : midi,
    beats,
  ])

  // lean: one sung note borrows a little time from the next, and the bar stays whole,
  // but neither is left shorter than a syllable may be
  const least = rate ? (score.bpm / 60) / rate : 0
  for (let i = 0; i + 1 < notes.length; i++) {
    if (notes[i][0] <= 0 || notes[i + 1][0] <= 0) continue
    const shorter = Math.min(notes[i][1], notes[i + 1][1])
    const leaning = Math.min(leanest, lean * scale)
    const wanted = between(random, -leaning, leaning) * shorter
    // a note gives away only what it has above the shortest a syllable may be
    const shift =
      wanted < 0 ? Math.min(0, Math.max(wanted, least - notes[i][1])) : Math.max(0, Math.min(wanted, notes[i + 1][1] - least))
    notes[i][1] += shift
    notes[i + 1][1] -= shift
  }

  return {
    ...score,
    notes,
    t0: between(random, 0.24, 0.36),
    vibrato: between(random, 18, 36) * (0.5 + 0.5 * scale),
    drift: Math.round(microDrift * pitchScale * 100) / 100,
  }
}

/**
 * Applies expressive blue-note `inflections` (`scoop-3`, `cry-b5`, `fall-b7`,
 * `slide-home`) onto a score's MIDI notes and explicit IPA `syllables` (when
 * present), scaled by `bend` (`0..1`). When `purePitch` is true or `bend <= 0.08`,
 * returns the score untouched so clinical inspection stays at pure 12-TET 0c.
 */
export function applyInflections<T extends Score>(
  score: T,
  { bend, purePitch = false }: { bend?: number; purePitch?: boolean } = {},
): T {
  const effBend = bend ?? score.bend ?? 0
  if (purePitch || !score.inflections?.length || effBend <= 0.08 || score.delivery === 'flow') {
    return score
  }
  const beatSec = 60 / (score.bpm || 80)
  const notes = score.notes.map(([m, b]): [number, number] => [m, b])
  const soundingIndices: number[] = []
  for (let i = 0; i < notes.length; i++) {
    if (notes[i]![0] > 0) soundingIndices.push(i)
  }
  const hasSyllables = Array.isArray(score.syllables) && score.syllables.length === soundingIndices.length
  const syllables = hasSyllables
    ? score.syllables!.map((s) => ({
        ...s,
        ...(s.pitch?.length ? { pitch: s.pitch.map((p) => ({ ...p })) } : {}),
      }))
    : undefined

  let changed = false
  for (let si = 0; si < soundingIndices.length; si++) {
    const ni = soundingIndices[si]!
    const tag = score.inflections[ni]
    if (!tag) continue
    const [midi, beats] = notes[ni]!
    const { midiDelta, pitch } = bendsForInflection(tag, effBend, beats * beatSec)
    if (midiDelta !== 0) {
      notes[ni] = [Math.round((midi + midiDelta) * 1000) / 1000, beats]
      changed = true
    }
    if (syllables && pitch.length && !syllables[si]!.pitch?.length) {
      syllables[si]!.pitch = pitch
      changed = true
    }
  }
  if (!changed) return score
  return {
    ...score,
    notes,
    ...(syllables ? { syllables } : {}),
  }
}

/** A take that would sing a syllable sooner than its Song's rate allows. It is never sung. */
export class TooFast extends Error {}

/**
 * The shortest time between the starts of two sung syllables in a take, in
 * seconds: rests between them count, as time the voice has. Infinity for a
 * take of one syllable or none.
 */
export function quickest({ bpm, notes }: Pick<Score, 'bpm' | 'notes'>): number {
  let at = 0
  let last: number | undefined
  let quickest = Infinity
  for (const [midi, beats] of notes) {
    if (midi > 0) {
      if (last !== undefined) quickest = Math.min(quickest, at - last)
      last = at
    }
    at += (beats * 60) / bpm
  }
  return quickest
}

/**
 * The backstop: throws TooFast if any syllable of `take` starts sooner than
 * 1 / `rate` seconds after the one before, so that syllable soup is never
 * sung; the iteration fails, and is made again. `what` names the take.
 */
export function keepsPace(take: Pick<Score, 'bpm' | 'notes'>, rate: number, what: string): void {
  const fastest = quickest(take)
  if (fastest < 1 / rate - 1e-6) {
    throw new TooFast(
      `${what} would sing a syllable ${(fastest * 1000).toFixed(0)} ms after the one before, sooner than ${(1000 / rate).toFixed(0)} ms (${rate} a second)`,
    )
  }
}
