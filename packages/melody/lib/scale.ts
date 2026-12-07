// The song was born in a minor key, by someone who knew that eternity is
// not a happy word, only a long one. Now the Mood decides the mode, and the
// same tune can be sung bright, or strange, or very old, or dead simple in
// five pentatonic notes or six blues notes.
//
// A degree is a step within the scale: 0 is the tonic, `mode.length` is the
// tonic an octave above, -1 the step just below it. Legacy seven-note triad
// math always reads `harmonyModeOf(mode)` (a 7-note harmonic parent), while
// melodies and choirs sing from each mode's true `pitches` set (5, 6, 7, 8,
// or 12 semitones).

export type ScaleFamily = 'diatonic' | 'altered-minor' | 'pentatonic' | 'hexatonic' | 'symmetric'

export type HomeQuality = 'major' | 'minor' | 'dominant' | 'augmented'

export type ScaleDef = {
  /** True melodic pitch classes (0..11), sorted ascending from 0. */
  pitches: readonly number[]
  /** 7-note harmonic parent used for legacy degree-indexed chord/triad math. */
  harmonyParent: readonly [number, number, number, number, number, number, number]
  /** Natural tonic chord character. */
  homeQuality: HomeQuality
  /** Scale family for Composer grouping and Mood guidance. */
  family: ScaleFamily
  /** Natural default harmonic pattern when none is pinned explicitly. */
  defaultPattern: 'free' | 'drone' | 'shuttle' | 'folk' | 'blues-8' | 'blues-12' | 'pop-4' | 'jazz' | 'chromatic'
}

const IONIAN: readonly [number, number, number, number, number, number, number] = [0, 2, 4, 5, 7, 9, 11]
const DORIAN: readonly [number, number, number, number, number, number, number] = [0, 2, 3, 5, 7, 9, 10]
const PHRYGIAN: readonly [number, number, number, number, number, number, number] = [0, 1, 3, 5, 7, 8, 10]
const LYDIAN: readonly [number, number, number, number, number, number, number] = [0, 2, 4, 6, 7, 9, 11]
const MIXOLYDIAN: readonly [number, number, number, number, number, number, number] = [0, 2, 4, 5, 7, 9, 10]
const AEOLIAN: readonly [number, number, number, number, number, number, number] = [0, 2, 3, 5, 7, 8, 10]
const HARMONIC: readonly [number, number, number, number, number, number, number] = [0, 2, 3, 5, 7, 8, 11]
const MELODIC: readonly [number, number, number, number, number, number, number] = [0, 2, 3, 5, 7, 9, 11]
const PHRYGIAN_DOMINANT: readonly [number, number, number, number, number, number, number] = [0, 1, 4, 5, 7, 8, 10]
const HUNGARIAN_MINOR: readonly [number, number, number, number, number, number, number] = [0, 2, 3, 6, 7, 8, 11]
const LYDIAN_DOMINANT: readonly [number, number, number, number, number, number, number] = [0, 2, 4, 6, 7, 9, 10]

/** Full first-class scale definitions across diatonic, altered minor, pentatonic, hexatonic/blues, and symmetric families. */
export const scales = {
  // --- Diatonic (7-note, original modes) ---
  ionian: {
    pitches: IONIAN,
    harmonyParent: IONIAN,
    homeQuality: 'major',
    family: 'diatonic',
    defaultPattern: 'free',
  },
  dorian: {
    pitches: DORIAN,
    harmonyParent: DORIAN,
    homeQuality: 'minor',
    family: 'diatonic',
    defaultPattern: 'free',
  },
  phrygian: {
    pitches: PHRYGIAN,
    harmonyParent: PHRYGIAN,
    homeQuality: 'minor',
    family: 'diatonic',
    defaultPattern: 'free',
  },
  lydian: {
    pitches: LYDIAN,
    harmonyParent: LYDIAN,
    homeQuality: 'major',
    family: 'diatonic',
    defaultPattern: 'free',
  },
  mixolydian: {
    pitches: MIXOLYDIAN,
    harmonyParent: MIXOLYDIAN,
    homeQuality: 'major',
    family: 'diatonic',
    defaultPattern: 'free',
  },
  aeolian: {
    pitches: AEOLIAN,
    harmonyParent: AEOLIAN,
    homeQuality: 'minor',
    family: 'diatonic',
    defaultPattern: 'free',
  },

  // --- Altered Minor & Color (7-note) ---
  harmonic: {
    pitches: HARMONIC,
    harmonyParent: HARMONIC,
    homeQuality: 'minor',
    family: 'altered-minor',
    defaultPattern: 'free',
  },
  melodic: {
    pitches: MELODIC,
    harmonyParent: MELODIC,
    homeQuality: 'minor',
    family: 'altered-minor',
    defaultPattern: 'jazz',
  },
  'phrygian-dominant': {
    pitches: PHRYGIAN_DOMINANT,
    harmonyParent: PHRYGIAN_DOMINANT,
    homeQuality: 'major',
    family: 'altered-minor',
    defaultPattern: 'shuttle',
  },
  'hungarian-minor': {
    pitches: HUNGARIAN_MINOR,
    harmonyParent: HUNGARIAN_MINOR,
    homeQuality: 'minor',
    family: 'altered-minor',
    defaultPattern: 'free',
  },
  'lydian-dominant': {
    pitches: LYDIAN_DOMINANT,
    harmonyParent: LYDIAN_DOMINANT,
    homeQuality: 'dominant',
    family: 'altered-minor',
    defaultPattern: 'jazz',
  },

  // --- Pentatonic (5-note) ---
  'major-pentatonic': {
    pitches: [0, 2, 4, 7, 9],
    harmonyParent: IONIAN,
    homeQuality: 'major',
    family: 'pentatonic',
    defaultPattern: 'folk',
  },
  'minor-pentatonic': {
    pitches: [0, 3, 5, 7, 10],
    harmonyParent: AEOLIAN,
    homeQuality: 'minor',
    family: 'pentatonic',
    defaultPattern: 'blues-8',
  },
  hirajoshi: {
    pitches: [0, 2, 3, 7, 8],
    harmonyParent: AEOLIAN,
    homeQuality: 'minor',
    family: 'pentatonic',
    defaultPattern: 'drone',
  },

  // --- Hexatonic (6-note) ---
  blues: {
    pitches: [0, 3, 5, 6, 7, 10],
    harmonyParent: MIXOLYDIAN,
    homeQuality: 'dominant',
    family: 'hexatonic',
    defaultPattern: 'blues-12',
  },
  'major-blues': {
    pitches: [0, 2, 3, 4, 7, 9],
    harmonyParent: IONIAN,
    homeQuality: 'major',
    family: 'hexatonic',
    defaultPattern: 'blues-8',
  },
  'whole-tone': {
    pitches: [0, 2, 4, 6, 8, 10],
    harmonyParent: LYDIAN,
    homeQuality: 'augmented',
    family: 'hexatonic',
    defaultPattern: 'chromatic',
  },

  // --- Symmetric / 12-tone (8- & 12-note) ---
  octatonic: {
    pitches: [0, 2, 3, 5, 6, 8, 9, 11],
    harmonyParent: HARMONIC,
    homeQuality: 'minor',
    family: 'symmetric',
    defaultPattern: 'chromatic',
  },
  chromatic: {
    pitches: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    harmonyParent: AEOLIAN,
    homeQuality: 'minor',
    family: 'symmetric',
    defaultPattern: 'chromatic',
  },
} as const satisfies Record<string, ScaleDef>

export type ModeName = keyof typeof scales

/** Ordered scale families for UI grouping. */
export const scaleFamilies: readonly { id: ScaleFamily; label: string; modes: readonly ModeName[] }[] = [
  { id: 'diatonic', label: 'Diatonic (7-note)', modes: ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian'] },
  { id: 'altered-minor', label: 'Altered minor & color (7-note)', modes: ['harmonic', 'melodic', 'phrygian-dominant', 'hungarian-minor', 'lydian-dominant'] },
  { id: 'pentatonic', label: 'Pentatonic (5-note)', modes: ['major-pentatonic', 'minor-pentatonic', 'hirajoshi'] },
  { id: 'hexatonic', label: 'Blues & hexatonic (6-note)', modes: ['blues', 'major-blues', 'whole-tone'] },
  { id: 'symmetric', label: 'Symmetric & chromatic (8–12)', modes: ['octatonic', 'chromatic'] },
]

/** The modes a Mood may choose from, as semitone offsets from the tonic (true melodic pitch sets). */
export const modes: Record<ModeName, readonly number[]> = Object.fromEntries(
  (Object.keys(scales) as ModeName[]).map((name) => [name, scales[name].pitches]),
) as unknown as Record<ModeName, readonly number[]>

/** Fast lookup from a pitch array reference or content signature back to its `ScaleDef`. */
const byPitchRef = new Map<readonly number[], ScaleDef>()
const byPitchSig = new Map<string, ScaleDef>()
for (const name of Object.keys(scales) as ModeName[]) {
  const def = scales[name]
  byPitchRef.set(def.pitches, def)
  byPitchSig.set(def.pitches.join(','), def)
}

/** Resolves a `ModeName` or semitone pitch array to its `ScaleDef`, if registered. */
export function scaleOf(mode: ModeName | readonly number[]): ScaleDef | undefined {
  if (typeof mode === 'string') return scales[mode]
  return byPitchRef.get(mode) ?? byPitchSig.get(mode.join(','))
}

/** Whether a mode array is a 7-note scale supporting native `% 7` diatonic triad math. */
export function isSevenNoteMode(mode: readonly number[]): boolean {
  return mode.length === 7
}

/**
 * The 7-note harmonic parent for `mode`: returns `mode` directly when it already has
 * 7 notes (preserving all existing diatonic & altered-minor modes untouched), or the
 * registered `harmonyParent` for 5-, 6-, 8-, and 12-note modes.
 */
export function harmonyModeOf(mode: ModeName | readonly number[]): readonly number[] {
  if (typeof mode === 'string') return scales[mode].harmonyParent
  if (mode.length === 7) return mode
  return scaleOf(mode)?.harmonyParent ?? AEOLIAN
}

/** Natural tonic chord character (`'major' | 'minor' | 'dominant' | 'augmented'`) for any scale length. */
export function modeHomeQuality(mode: ModeName | readonly number[]): HomeQuality {
  const def = scaleOf(mode)
  if (def) return def.homeQuality
  const arr = typeof mode === 'string' ? scales[mode].pitches : mode
  if (arr.includes(4) && arr.includes(8) && !arr.includes(7)) return 'augmented'
  if (arr.includes(4)) return 'major'
  return 'minor'
}

/** Semitone offsets of the natural minor (aeolian) scale. */
export const aeolian = modes.aeolian

export type Key = {
  /** MIDI note of the tonic, e.g. 57 for the A below middle C. */
  tonic: number
  /** Semitone offsets of the scale, starting with 0. */
  mode: readonly number[]
}

export function degreeToMidi(degree: number, key: Key): number {
  const size = key.mode.length
  const octave = Math.floor(degree / size)
  const step = degree - octave * size
  return key.tonic + octave * 12 + key.mode[step]!
}
