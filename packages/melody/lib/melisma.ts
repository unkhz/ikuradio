// Wordless breathing space and true multi-note melodic melismas.
//
// Sparse lines carry fewer syllables over the same two-bar phrase. Rather than
// stretching every word wall-to-wall with zero air between them, `breatheSparse`
// carves clean musical rests (`[0, beats]`) after long word endings and commas.
// And on long stressed or cadential vowels that stay held, `decorateMelismas`
// carries a single syllable across 2–4 distinct diatonic/chord-tone pitches
// using Chimera's native `melisma: true` continuation syllables — conserving
// exact bar lengths and staying safely within the Song's vocal pace ceiling.

import type { ChordSource } from './harmony.js'
import { nearestDegree } from './reach.js'
import { degreeToMidi, type Key } from './scale.js'
import type { Syllables } from './fit.js'
import type { PhonemeSyllable, Score } from '../index.js'

const round4 = (n: number) => Math.round(n * 10000) / 10000
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * Inserts clean breathing rests (`[0, beats]`) after long non-final word endings
 * and commas in sparse phrases, so few-word lines carry genuine silence and
 * phrasing instead of stretching every word wall-to-wall.
 *
 * Strictly preserves total beat duration, sounding note count, and bar grids
 * (rests are quantized to sixteenth-beat increments). Never splits inside a
 * multi-syllable word and never touches the final sounding note (which already
 * leads into the phrase's trailing rest).
 */
export function breatheSparse(score: Score, words?: readonly Syllables[]): Score {
  if (!words?.length) return score
  const marks = words.flatMap((word) =>
    word.stresses.map((_, i) => ({
      wordEnd: i === word.stresses.length - 1,
      comma: i === word.stresses.length - 1 && Boolean(word.comma),
    })),
  )
  const soundingCount = score.notes.filter(([midi]) => midi > 0).length
  if (soundingCount < 2 || marks.length !== soundingCount) return score

  const sparseLine = soundingCount <= 6
  const notes: [number, number][] = []
  let changed = false
  let si = 0

  for (const [midi, beats] of score.notes) {
    if (midi <= 0) {
      notes.push([midi, beats])
      continue
    }
    const meta = marks[si]!
    const isLast = si === soundingCount - 1
    si++

    if (isLast || !meta.wordEnd) {
      notes.push([midi, beats])
      continue
    }

    const shouldBreathe = (meta.comma && beats >= 1.75) || (sparseLine && beats >= 2.25)
    if (!shouldBreathe) {
      notes.push([midi, beats])
      continue
    }

    let rest: number
    if (beats >= 4) {
      const hold = Math.min(3, Math.round(beats * 0.58 * 4) / 4)
      rest = Math.round((beats - hold) * 4) / 4
    } else if (meta.comma && beats < 2.25) {
      rest = Math.round(Math.max(0.5, beats - 1.25) * 4) / 4
    } else {
      rest = Math.round(Math.min(beats * 0.4, Math.max(0.5, beats - 1.5)) * 4) / 4
    }

    const hold = round4(beats - rest)
    if (rest >= 0.5 && hold >= 1) {
      notes.push([midi, hold], [0, round4(rest)])
      changed = true
    } else {
      notes.push([midi, beats])
    }
  }

  return changed ? { ...score, notes } : score
}

export type MelismaOptions = {
  score: Score
  /** Explicit IPA syllables matching `score.notes.filter(([m]) => m > 0).length`. */
  syllables: readonly PhonemeSyllable[]
  /** Lead's key (tonic + mode) so melisma figures stay diatonically coherent. */
  key: Key
  /** Optional chord pitch classes at each beat (from `chordsHeard`). */
  chords?: ChordSource
  /** Maximum syllable rate (syllables/s) — every melisma sub-note stays safely above this floor. */
  rate?: number
  /** 0..1 base appetite for melodic melismas (0 disables). */
  appetite: number
  /** Singer's melisma style hint (`straight_pure`, `warm_swell`, `operatic_bloom`, `blue_climb`, `blue_dip`). */
  style?: string
  /** Optional vocal compass `[lowMidi, highMidi]` to keep melisma pitches comfortably singable. */
  range?: readonly [number, number]
  /** Deterministic PRNG (`wrongness(...)`). */
  random: () => number
}

const styleMultiplier = (style?: string): number => {
  switch (style) {
    case 'straight_pure':
      return 0.35
    case 'warm_swell':
      return 0.88
    case 'blue_dip':
      return 1.0
    case 'blue_climb':
      return 1.15
    case 'operatic_bloom':
      return 1.2
    default:
      return 0.9
  }
}

/** Splits `totalBeats` across `weights`, guaranteeing every slice >= `minSlice` and exact beat sum. */
function splitBeats(totalBeats: number, weights: readonly number[], minSlice: number): number[] | undefined {
  const n = weights.length
  if (n < 2 || totalBeats < n * minSlice - 1e-6) return undefined
  const weightSum = weights.reduce((a, b) => a + b, 0)
  const extra = Math.max(0, totalBeats - n * minSlice)
  const out: number[] = []
  let used = 0
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      out.push(round4(totalBeats - used))
    } else {
      const slice = round4(minSlice + extra * (weights[i]! / weightSum))
      out.push(slice)
      used += slice
    }
  }
  if (out.some((b) => b < minSlice - 1e-4)) return undefined
  return out
}

/**
 * Expands eligible long vowels on a lead `Score` into true 2–4 note melodic
 * melismas using Chimera's native `melisma: true` continuation syllables.
 *
 * Follows Chimera's `sing.rs` convention: the parent syllable (`m === 0`) keeps
 * its `onset`, `nucleus`, and `coda` (Chimera automatically suppresses the
 * parent's coda until the final continuation note ends), while each `melisma: true`
 * continuation carries the vowel onto new scale/chord pitches with empty onset
 * and coda.
 *
 * Returns `score` untouched if no melismas are applied. Strictly conserves total
 * beats and never creates a sub-note faster than `rate` allows.
 */
export function decorateMelismas({
  score,
  syllables,
  key,
  chords,
  rate,
  appetite,
  style,
  range = [36, 84],
  random,
}: MelismaOptions): Score {
  const soundingIndices: number[] = []
  for (let i = 0; i < score.notes.length; i++) {
    if (score.notes[i]![0] > 0) soundingIndices.push(i)
  }
  const soundingCount = soundingIndices.length
  if (soundingCount === 0 || syllables.length !== soundingCount || appetite <= 0) return score

  const sparseBoost = soundingCount <= 4 ? 1.45 : soundingCount <= 6 ? 1.2 : soundingCount <= 8 ? 1.0 : 0.78
  const effectiveAppetite = clamp(appetite * styleMultiplier(style) * sparseBoost, 0, 0.92)
  if (effectiveAppetite <= 0.02) return score

  const beatSec = 60 / score.bpm
  const paceFloor = rate ? (score.bpm / 60) / rate : 0
  // Keep melisma sub-notes vocal and lyrical (>= 0.35 beats) and safely above the rate floor + humanize lean
  const minNoteBeats = Math.max(0.35, paceFloor * 1.12 + 0.02)
  const [rangeLow, rangeHigh] = range
  const maxMelismas = soundingCount <= 6 ? 2 : 1

  const outNotes: [number, number][] = []
  const outSyls: PhonemeSyllable[] = []
  const hasInflections = Array.isArray(score.inflections) && score.inflections.length === score.notes.length
  const outInflections = hasInflections ? ([] as (NonNullable<Score['inflections']>[number])[]) : undefined
  let melismasUsed = 0
  let prevWasMelisma = false
  let atBeats = 0
  let si = 0

  for (let i = 0; i < score.notes.length; i++) {
    const [midi, beats] = score.notes[i]!
    if (midi <= 0) {
      outNotes.push([midi, beats])
      if (outInflections) outInflections.push(score.inflections![i] ?? null)
      atBeats += beats
      continue
    }

    const syl = syllables[si]!
    const nextSyl = syllables[si + 1]
    const nextNote = score.notes[i + 1]
    const isPhraseEnd = Boolean(syl.phraseEnd) || !nextNote || nextNote[0] <= 0
    const nextSoundingMidi = nextNote && nextNote[0] > 0 ? nextNote[0] : undefined
    si++

    const durSec = beats * beatSec
    const inExisting = Boolean(syl.melisma) || Boolean(nextSyl?.melisma)
    const canBackToBack = soundingCount <= 3
    const isStressed = (syl.nucleus.stress ?? 0) > 0
    const isOpen = syl.coda.length === 0

    let weight = 0
    if (isPhraseEnd) weight = 1.0
    else if (isStressed && (isOpen || beats >= 1.75)) weight = 0.88
    else if (isStressed && beats >= 1.4) weight = 0.72
    else if (syl.wordEnd && beats >= 1.75) weight = 0.65

    const eligible =
      !inExisting &&
      weight > 0 &&
      melismasUsed < maxMelismas &&
      (!prevWasMelisma || canBackToBack) &&
      beats >= Math.max(1.25, 2 * minNoteBeats) &&
      durSec >= 0.72

    const rPick = random()
    if (!eligible || rPick >= clamp(effectiveAppetite * weight, 0, 0.9)) {
      outNotes.push([midi, beats])
      outSyls.push(syl)
      if (outInflections) outInflections.push(score.inflections![i] ?? null)
      prevWasMelisma = false
      atBeats += beats
      continue
    }

    // Determine melodic figure length (2, 3, or 4 notes)
    const allowLong = style !== 'straight_pure'
    const can4 = allowLong && beats >= Math.max(2.5, 4 * minNoteBeats) && durSec >= 1.55
    const can3 = allowLong && beats >= Math.max(1.75, 3 * minNoteBeats) && durSec >= 1.05
    const rLen = random()
    let count = 2
    if (can4 && rLen < (isPhraseEnd || soundingCount <= 4 ? 0.38 : 0.22)) count = 4
    else if (can3 && rLen < (isPhraseEnd || soundingCount <= 5 ? 0.64 : 0.45)) count = 3

    const d0 = nearestDegree(midi, key)
    const chromaticOffset = midi - degreeToMidi(d0, key)
    const deltaNext = nextSoundingMidi !== undefined ? nearestDegree(nextSoundingMidi, key) - d0 : 0
    const chordPcs = chords?.(atBeats)
    const isChordDeg = (off: number) => {
      if (!chordPcs?.length) return false
      const m = degreeToMidi(d0 + off, key) + chromaticOffset
      return chordPcs.includes(((Math.round(m) % 12) + 12) % 12)
    }

    const candidates: number[][] = []
    if (count === 2) {
      if (Math.abs(deltaNext) === 2) {
        // Classic passing step straight into the next syllable
        candidates.push([0, Math.sign(deltaNext)], [0, Math.sign(deltaNext)])
      }
      if (isPhraseEnd) {
        candidates.push([1, 0], [0, -1])
        if (isChordDeg(2)) candidates.push([2, 0])
        if (isChordDeg(-2)) candidates.push([0, -2])
      } else {
        candidates.push([0, 1], [0, -1], [1, 0])
        if (isChordDeg(2)) candidates.push([0, 2])
        if (isChordDeg(-2)) candidates.push([0, -2])
      }
    } else if (count === 3) {
      if (Math.abs(deltaNext) === 3) {
        const s = Math.sign(deltaNext)
        candidates.push([0, s, 2 * s], [0, s, 2 * s])
      }
      if (isPhraseEnd) {
        // Cadential 3-note figures resolve firmly onto 0 (home tone)
        candidates.push([0, 1, 0], [0, -1, 0], [2, 1, 0])
        if (style === 'operatic_bloom' || style === 'blue_climb') candidates.push([0, 2, 0], [1, 2, 0])
        if (style === 'blue_dip') candidates.push([0, -1, 0], [1, -1, 0])
      } else {
        candidates.push([0, 1, 0], [0, -1, 0], [0, 2, 1])
        if (deltaNext > 0 || isChordDeg(2)) candidates.push([0, 1, 2])
        if (deltaNext < 0 || isChordDeg(-2)) candidates.push([0, -1, -2])
      }
    } else {
      // 4-note figures
      if (isPhraseEnd) {
        candidates.push([0, 2, 1, 0], [0, 1, 2, 0], [1, 2, 1, 0], [0, 1, -1, 0])
      } else {
        candidates.push([0, 1, 2, 1], [0, 2, 1, 0])
        if (deltaNext < 0) candidates.push([0, 1, 0, -1])
        else candidates.push([0, -1, 0, 1])
      }
    }

    const toMidi = (off: number) => Math.round((degreeToMidi(d0 + off, key) + chromaticOffset) * 1000) / 1000
    const valid = candidates
      .map((offs) => offs.map(toMidi))
      .filter((pitches) =>
        pitches.every((p) => p >= rangeLow && p <= rangeHigh && Math.abs(p - midi) <= 5) &&
        pitches.some((p) => Math.abs(p - midi) >= 0.5),
      )

    const chosen = valid.length ? valid[Math.floor(random() * valid.length)]! : undefined
    const weights =
      count === 2
        ? isPhraseEnd
          ? [0.42, 0.58]
          : [0.56, 0.44]
        : count === 3
          ? isPhraseEnd
            ? [0.28, 0.28, 0.44]
            : [0.42, 0.28, 0.3]
          : isPhraseEnd
            ? [0.22, 0.22, 0.22, 0.34]
            : [0.28, 0.24, 0.24, 0.24]

    const slices = chosen ? splitBeats(beats, weights, minNoteBeats) : undefined
    if (!chosen || !slices) {
      outNotes.push([midi, beats])
      outSyls.push(syl)
      if (outInflections) outInflections.push(score.inflections![i] ?? null)
      prevWasMelisma = false
      atBeats += beats
      continue
    }

    // Emit parent syllable (retaining onset, nucleus, and coda for Chimera) + melisma continuations
    for (let m = 0; m < chosen.length; m++) {
      outNotes.push([chosen[m]!, slices[m]!])
      if (outInflections) outInflections.push(null)
      if (m === 0) {
        outSyls.push({
          ...syl,
          phraseEnd: false,
        })
      } else {
        outSyls.push({
          text: '~',
          onset: [],
          nucleus: { ...syl.nucleus },
          coda: [],
          melisma: true,
          wordEnd: syl.wordEnd,
          phraseEnd: m === chosen.length - 1 ? syl.phraseEnd : false,
          ...(syl.offglideShare !== undefined ? { offglideShare: syl.offglideShare } : {}),
        })
      }
    }
    melismasUsed++
    prevWasMelisma = true
    atBeats += beats
  }

  if (melismasUsed === 0) return score
  return {
    ...score,
    notes: outNotes,
    syllables: outSyls,
    ...(outInflections ? { inflections: outInflections } : {}),
  }
}
