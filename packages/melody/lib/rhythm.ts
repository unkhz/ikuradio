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
 * Programmatically reshapes `phrase`'s durations and rest according to `bounce` (`0..1`).
 * At `bounce <= 0`, returns `phrase` untouched.
 * At `bounce > 0`, sculpts body notes on the 16th-note grid, tightens solemn cadence
 * holds and silences, and keeps the total phrase duration aligned to exact 4-beat bars.
 */
export function shapePhrase(phrase: Phrase, bounce = 0, lineIndex = 0): Phrase {
  const b = clamp01(bounce)
  if (b <= 0 || phrase.notes.length < 2) return phrase

  const profile = profileForBounce(b)
  if (profile.name === 'hymn') return phrase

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
      // Add a 16th to the longest (most accented) note — or note before cadence — to preserve punch
      let best = 0
      for (let i = 1; i < durations.length; i++) {
        if (durations[i]! >= durations[best]!) best = i
      }
      durations[best] = Number((durations[best]! + 0.25).toFixed(2))
    } else {
      // Trim a 16th from the longest body note that can still stay >= 0.5 (or >= 0.25 if needed)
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
  return {
    ...phrase,
    notes,
    rest,
  }
}

/** Reshapes an entire part's phrase list with `bounce` (`0..1`). */
export function shapePhrases(phrases: readonly Phrase[], bounce = 0): Phrase[] {
  const b = clamp01(bounce)
  if (b <= 0) return [...phrases]
  return phrases.map((phrase, i) => shapePhrase(phrase, b, i))
}
