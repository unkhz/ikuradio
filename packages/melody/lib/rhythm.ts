// Programmatic rhythmic phrase parameterization (`bounce` in [0, 1]).
//
// Rather than locking every Song to the original solemn hymn phrasing of
// `verseWalk`/`chorusHook` (2–3 beat cadences, 1.5–4.5 beat rests, uniform
// legato eighths), `shapePhrase` smoothly reshapes any base Phrase on the
// 16th-note grid across 7 distinct rhythmic profiles — from solemn legato
// (`0.0`) through folk lilt, trochee, syncopated stride, crisp carol march
// (`ta-ta-TAA`), skipping dotted gallop, to effervescent staccato fanfare (`1.0`).
//
// Every shaped phrase stays strictly aligned to the 16th-note grid (multiples
// of 0.25 beats, >= 0.25), ends on an exact bar multiple (4 * k beats), keeps
// `phrase.notes.length` identical so syllable targets remain consistent, and
// preserves any `reciting` index so arbitrarily long iteration numbers still
// grow cleanly on chorus line 0.

import type { Score } from '../index.js'
import type { Note, Phrase } from './fit.js'

const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0))
const snap16 = (beats: number) => Math.max(0.25, Math.round(beats * 4) / 4)

export type RhythmProfile = {
  readonly name: string
  /** Target cadence hold for inner lines, in beats. */
  readonly innerHold: number
  /** Target cadence hold for closing lines (where base rest >= 3), in beats. */
  readonly finalHold: number
  /** Target breath after inner lines, in beats. */
  readonly innerRest: number
  /** Target breath after closing lines, in beats. */
  readonly finalRest: number
  /** Repeating rhythmic motif cells (in beats) applied across body notes (even vs odd lines). */
  readonly evenCell: readonly number[]
  readonly oddCell: readonly number[]
}

/**
 * 7 rhythmic profiles spanning `bounce` from 0 (solemn hymn) to 1 (effervescent staccato).
 * Interpolated and fitted programmatically onto any Phrase's exact note count and bar grid.
 */
export const RHYTHM_PROFILES: readonly RhythmProfile[] = [
  {
    name: 'hymn',
    innerHold: 2.0,
    finalHold: 3.0,
    innerRest: 1.5,
    finalRest: 4.5,
    evenCell: [0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 0.5],
    oddCell: [0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 0.5],
  },
  {
    name: 'lilt',
    innerHold: 1.75,
    finalHold: 2.5,
    innerRest: 1.25,
    finalRest: 3.0,
    evenCell: [0.75, 0.25, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5],
    oddCell: [0.5, 0.5, 0.75, 0.25, 0.5, 0.5, 1.0, 0.5],
  },
  {
    name: 'trochee',
    innerHold: 1.5,
    finalHold: 2.0,
    innerRest: 1.0,
    finalRest: 2.0,
    evenCell: [1.0, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 0.5],
    oddCell: [0.5, 0.5, 1.0, 0.5, 0.5, 1.0, 0.5, 0.5],
  },
  {
    name: 'stride',
    innerHold: 1.5,
    finalHold: 2.0,
    innerRest: 0.75,
    finalRest: 1.5,
    evenCell: [0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5],
    oddCell: [0.5, 0.5, 0.75, 0.75, 0.5, 0.5, 0.5, 0.5],
  },
  {
    name: 'march',
    innerHold: 1.0,
    finalHold: 1.5,
    innerRest: 0.5,
    finalRest: 1.0,
    // Classic carol bounce: short-short-LONG | short-short-LONG (ta-ta-TAA)
    evenCell: [0.5, 0.5, 1.0, 0.5, 0.5, 1.0, 0.5, 0.5],
    oddCell: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.0, 1.0],
  },
  {
    name: 'gallop',
    innerHold: 1.0,
    finalHold: 1.5,
    innerRest: 0.5,
    finalRest: 0.5,
    evenCell: [0.75, 0.25, 0.5, 0.5, 0.75, 0.25, 0.5, 1.0],
    oddCell: [0.5, 0.5, 0.75, 0.25, 0.5, 0.5, 0.5, 1.0],
  },
  {
    name: 'fanfare',
    innerHold: 1.0,
    finalHold: 1.0,
    innerRest: 0.5,
    finalRest: 0.5,
    evenCell: [0.5, 0.5, 1.0, 0.25, 0.25, 0.5, 0.5, 1.0],
    oddCell: [0.25, 0.25, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0],
  },
] as const

/** Selects the active rhythmic profile for a continuous `bounce` value in `[0, 1]`. */
export function profileForBounce(bounce: number): RhythmProfile {
  const b = clamp01(bounce)
  const idx = Math.min(RHYTHM_PROFILES.length - 1, Math.round(b * (RHYTHM_PROFILES.length - 1)))
  return RHYTHM_PROFILES[idx]!
}

/**
 * Applies syncopated anticipation ("push", `0..1`) onto a phrase while keeping exact note count,
 * reciting index, 16th/8th grid alignment, exact total bar length, and — crucially — ZERO
 * downstream beat drift.
 *
 * Every transformation is strictly local so notes after a syncopation land right back on the beat:
 * - Pass 1 (strong-beat anticipation): when note `i` starts on a strong beat (`beat % 2 === 0`,
 *   or any integer beat at higher `push`) and `durations[i - 1] >= 1.0`, borrows `0.5` beats from
 *   note `i - 1` into note `i`, pulling note `i` onto the `&` before the beat and tying across it
 *   while note `i + 1` stays locked to its exact original beat.
 * - Pass 2 (local 3-note syncopation): on eighth-note runs where `durations[i - 1] === 0.5`,
 *   `durations[i] === 0.5` on an upbeat (`& of 2` / `& of 4` preferred), and the immediately
 *   following note `durations[i + 1] >= 1.0`, borrows `0.5` from `i + 1` into `i`
 *   (`[0.5, 0.5, 1.0] -> [0.5, 1.0, 0.5]`), creating a crisp local tie across the beat while
 *   `i + 2` and every subsequent note stay dead-on the grid. Never steals from the end of the line.
 */
function applyPush(phrase: Phrase, push: number, lineIndex: number): Phrase {
  const p = clamp01(push)
  if (p <= 0 || phrase.notes.length < 2) return phrase

  const durations = phrase.notes.map(([, b]) => b)
  const rest = phrase.rest
  const lastIdx = durations.length - 1
  const cadenceLimit = p >= 0.5 ? durations.length : lastIdx
  const isHalfOff = (t: number) => Math.abs((t % 1) - 0.5) < 1e-6

  // Pass 1: Local strong-beat anticipation (note i enters 0.5 early; note i+1 stays on exact beat)
  let at = durations[0]!
  const stride = p >= 0.72 ? 1 : p >= 0.4 ? 2 : 3
  let pushedCount = 0
  for (let i = 1; i < cadenceLimit; i++) {
    const onStrong = Math.abs(at % 2) < 1e-6 || (p >= 0.65 && Math.abs(at % 1) < 1e-6)
    if (onStrong && durations[i - 1]! >= 1.0 - 1e-6) {
      if ((i + lineIndex) % stride === 0 || (i === lastIdx && p >= 0.55)) {
        durations[i - 1] = Number((durations[i - 1]! - 0.5).toFixed(2))
        durations[i] = Number((durations[i]! + 0.5).toFixed(2))
        at -= 0.5
        pushedCount++
      }
    }
    at += durations[i]!
  }

  // Pass 2: Local syncopation borrowing strictly from `i + 1` (or `i + 2` only when `i + 2` is a long
  // cadence >= 1.5 beats immediately after a prime barline/beat-3 anticipation). Never steals from across
  // the phrase or from `rest`, so earlier/later beats stay dead-on the grid.
  const targetTies = p < 0.2 ? 0 : Math.round(p * 3)
  if (pushedCount < targetTies) {
    let cursor = 0
    for (let i = 0; i + 1 < durations.length && pushedCount < targetTies; i++) {
      const dur = durations[i]!
      const nextDur = durations[i + 1]!
      const isCadenceNext = i + 1 === lastIdx
      const minNextAfter = isCadenceNext ? 1.0 : 0.5
      if (isHalfOff(cursor) && dur <= 0.5 + 1e-6) {
        const mod4 = ((cursor % 4) + 4) % 4
        const isPrimePush = Math.abs(mod4 - 3.5) < 1e-6 || Math.abs(mod4 - 1.5) < 1e-6
        if (nextDur >= minNextAfter + 0.5 - 1e-6 && (isPrimePush || p >= 0.65)) {
          durations[i] = Number((dur + 0.5).toFixed(2))
          durations[i + 1] = Number((nextDur - 0.5).toFixed(2))
          pushedCount++
          // Advance past the shortened successor so two adjacent ties never double-borrow from the same note
          cursor += durations[i]! + durations[i + 1]!
          i++
          continue
        }
        if (isPrimePush && i + 2 === lastIdx && durations[lastIdx]! >= 1.5 - 1e-6) {
          durations[i] = Number((dur + 0.5).toFixed(2))
          durations[lastIdx] = Number((durations[lastIdx]! - 0.5).toFixed(2))
          pushedCount++
          break
        }
      }
      cursor += dur
    }
  }

  return {
    ...phrase,
    notes: phrase.notes.map(([degree], i): Note => [degree, durations[i]!]),
    rest,
  }
}

/**
 * Programmatically reshapes `phrase`'s durations and rest according to `bounce` (`0..1`)
 * and optional syncopated anticipation `push` (`0..1`).
 * At `bounce <= 0` and `push <= 0`, returns `phrase` untouched.
 * Keeps `phrase.notes.length`, `reciting`, 16th-note grid, and exact 4-beat bar alignment intact.
 */
export function shapePhrase(phrase: Phrase, bounce = 0, lineIndex = 0, push = 0): Phrase {
  const b = clamp01(bounce)
  const p = clamp01(push)
  if ((b <= 0 && p <= 0) || phrase.notes.length < 2) return phrase

  let shaped = phrase
  const profile = profileForBounce(b)
  if (b > 0 && profile.name !== 'hymn') {
    const isClosing = phrase.rest >= 3
    const baseTotal = phrase.notes.reduce((sum, [, beats]) => sum + beats, 0) + phrase.rest
    const baseBars = Math.max(1, Math.round(baseTotal / 4))
    const bodyCount = phrase.notes.length - 1
    const cell = lineIndex % 2 === 0 ? profile.evenCell : profile.oddCell

    // Tighten standard 3-bar (12-beat) closing sighs into crisp 2-bar phrases as bounce rises,
    // while preserving intentionally stretched multi-bar phrases (e.g. Outro's 4-bar/6-bar lines).
    const targetBars =
      isClosing && baseBars === 3 && b >= 0.35
        ? Math.max(2, Math.ceil((bodyCount * 0.5 + profile.finalHold + profile.finalRest) / 4))
        : baseBars
    const targetTotal = targetBars * 4

    const targetHold = snap16(isClosing ? profile.finalHold : profile.innerHold)
    const targetRest = snap16(isClosing ? profile.finalRest : profile.innerRest)

    // Budget available for the body notes before the cadence note
    const minBody = bodyCount * 0.25
    let hold = targetHold
    let rest = targetRest
    let bodyBudget = targetTotal - hold - rest
    if (bodyBudget < minBody) {
      // Expand cleanly by whole bars if a phrase has many syllables
      const neededBars = Math.ceil((minBody + hold + rest) / 4)
      bodyBudget = neededBars * 4 - hold - rest
    }

    // Tile the rhythmic motif cell across the body notes and scale/snap to fill `bodyBudget` exactly
    const raw = Array.from({ length: bodyCount }, (_, i) => cell[i % cell.length]!)
    const rawSum = raw.reduce((a, x) => a + x, 0)
    const scale = rawSum > 0 ? bodyBudget / rawSum : 1
    const durations = raw.map((d) => snap16(d * scale))

    // Reconcile any 16th-note rounding residual cleanly across the longest/accented body notes
    const diffSixteenths = () => Math.round((bodyBudget - durations.reduce((a, x) => a + x, 0)) * 4)
    const maxSteps = Math.max(64, Math.abs(diffSixteenths()) + 16)
    let guard = 0
    while (diffSixteenths() !== 0 && guard++ < maxSteps) {
      const delta = diffSixteenths()
      if (delta > 0) {
        let best = 0
        for (let i = 1; i < durations.length; i++) {
          if (durations[i]! >= durations[best]!) best = i
        }
        durations[best] = Number((durations[best]! + 0.25).toFixed(2))
      } else {
        let best = -1
        for (let i = 0; i < durations.length; i++) {
          if (durations[i]! > 0.25 && (best < 0 || durations[i]! > durations[best]!)) best = i
        }
        if (best < 0) break
        durations[best] = Number((durations[best]! - 0.25).toFixed(2))
      }
    }

    // If still slightly off due to floor clamp, absorb exact residual into `hold` so bar alignment is guaranteed
    const residual = Number((bodyBudget - durations.reduce((a, x) => a + x, 0)).toFixed(2))
    if (Math.abs(residual) > 1e-6) {
      hold = Math.max(0.5, snap16(hold + residual))
    }

    const notes: Note[] = phrase.notes.map(([degree], i): Note => [degree, i < bodyCount ? durations[i]! : hold])
    shaped = {
      ...phrase,
      notes,
      rest,
    }
  }

  return p > 0 ? applyPush(shaped, p, lineIndex) : shaped
}

/** Reshapes an entire part's phrase list with `bounce` (`0..1`) and optional `push` (`0..1`). */
export function shapePhrases(phrases: readonly Phrase[], bounce = 0, push = 0): Phrase[] {
  const b = clamp01(bounce)
  const p = clamp01(push)
  if (b <= 0 && p <= 0) return [...phrases]
  return phrases.map((phrase, i) => shapePhrase(phrase, b, i, p))
}

/**
 * Maps a straight beat position `beat` through continuous eighth-note swing (`0..1`):
 * - `0.0`: straight 50/50 (`0.50` -> `0.50`)
 * - `0.5`: medium jazz swing (`0.50` -> `0.583`)
 * - `1.0`: triplet 2:1 swing (`0.50` -> `0.667`)
 * Every integer beat and barline stays mathematically invariant.
 */
export function warpBeat(beat: number, swing: number): number {
  const s = clamp01(swing)
  if (s <= 0) return beat
  const mid = 0.5 + s / 6
  const whole = Math.floor(beat + 1e-9)
  const frac = Math.max(0, beat - whole)
  if (frac <= 0.5) return whole + (frac / 0.5) * mid
  return whole + mid + ((frac - 0.5) / 0.5) * (1 - mid)
}

/**
 * Applies continuous eighth-note swing (`0..1`) to a `[midi, beats][]` note list while keeping
 * every integer beat, every barline, and the total duration exact.
 * When `minBeats` is supplied (e.g. from the Song's vocal `rate`), smoothly caps effective swing
 * for this line so no sounding note shrinks below `minBeats`.
 */
export function swingNotes(
  notes: readonly (readonly [number, number])[],
  swing = 0,
  minBeats = 0,
): [number, number][] {
  const requested = clamp01(swing)
  if (requested <= 0 || notes.length === 0) return notes.map(([m, b]) => [m, b])

  const warpAt = (s: number): [number, number][] => {
    let at = 0
    const out: [number, number][] = []
    for (const [midi, beats] of notes) {
      const start = warpBeat(at, s)
      const end = warpBeat(at + beats, s)
      out.push([midi, Math.max(0.01, Math.round((end - start) * 10000) / 10000)])
      at += beats
    }
    // Reconcile any 0.0001 rounding residual on the final note/rest so total beats stay exact
    const targetTotal = notes.reduce((sum, [, b]) => sum + b, 0)
    const actualTotal = out.reduce((sum, [, b]) => sum + b, 0)
    const residual = Math.round((targetTotal - actualTotal) * 10000) / 10000
    if (out.length > 0 && Math.abs(residual) > 1e-9) {
      const last = out[out.length - 1]!
      last[1] = Math.max(0.01, Math.round((last[1] + residual) * 10000) / 10000)
    }
    return out
  }

  let effective = requested
  if (minBeats > 0) {
    // Never shrink a sounding note below minBeats (or below its original length if already shorter than minBeats)
    const safeAt = (s: number) => {
      const warped = warpAt(s)
      for (let i = 0; i < notes.length; i++) {
        const [midi, orig] = notes[i]!
        if (midi <= 0) continue
        const floor = Math.min(orig, minBeats)
        if (warped[i]![1] < floor) return false
      }
      return true
    }
    if (!safeAt(effective)) {
      let lo = 0
      let hi = effective
      for (let step = 0; step < 12; step++) {
        const mid = (lo + hi) / 2
        if (safeAt(mid)) lo = mid
        else hi = mid
      }
      effective = lo
    }
  }

  return effective <= 1e-4 ? notes.map(([m, b]) => [m, b]) : warpAt(effective)
}

/** Applies continuous eighth-note swing (`0..1`) to a `Score`, preserving exact barlines and optional vocal pace floor `minBeats`. */
export function swingScore(score: Score, swing = 0, minBeats = 0): Score {
  const s = clamp01(swing)
  if (s <= 0) return score
  return { ...score, notes: swingNotes(score.notes, s, minBeats) }
}
