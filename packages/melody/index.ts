import { fitPhrase, fitToCount, growOnReciting, shortestBeats, spacing, type Phrase, type Syllables } from './lib/fit.js'
import { chorusHook, verseWalk } from './lib/hooks.js'
import {
  aeolian,
  degreeToMidi,
  harmonyModeOf,
  isSevenNoteMode,
  modeHomeQuality,
  modes,
  scaleFamilies,
  scaleOf,
  scales,
  type HomeQuality,
  type Key,
  type ModeName,
  type ScaleDef,
  type ScaleFamily,
} from './lib/scale.js'

import type { NoteInflection, PitchBend } from './lib/motifs.js'
import { firstTune, type Tune } from './lib/variation.js'
import { slowSection } from './lib/guide.js'
import { bridgeForm, journey, opening } from './lib/bridge.js'

export {
  fitPhrase,
  chorusHook,
  verseWalk,
  aeolian,
  modes,
  scales,
  scaleFamilies,
  scaleOf,
  harmonyModeOf,
  isSevenNoteMode,
  modeHomeQuality,
  degreeToMidi,
}
export { firstTune, evolve, step, variations, type Development } from './lib/variation.js'
export type { Tune } from './lib/variation.js'
export { coupledGumbel, coupledUniform, forkWrongness, seedOf, wrongness } from './lib/wrongness.js'
export { guideStep, slowPhrase, slowSection } from './lib/guide.js'
export {
  bridgeForm,
  bridgeStyleFor,
  bridgeStyles,
  composeBridge,
  journey,
  opening,
  parameterizeBridge,
  walkingDistance,
  type BridgeChordHint,
  type BridgeForm,
  type BridgeStyle,
  type Pitches,
} from './lib/bridge.js'
export { atonal, pitchNames, rowName, toneRow } from './lib/atonal.js'
export {
  changePoints,
  chordLengths,
  chordPath,
  stable,
  composeGuide,
  counterpoint,
  guideCosts,
  chordsHeard,
  harmonizeHum,
  laidByPlace,
  roaming,
  type Progression,
  inTurns,
  timedLine,
  type ChordExtension,
  type ChordFunction,
  type ChordQuality,
  type ChromaticFlavor,
  type Ending,
  type GuideChord,
  type TimedSyllable,
  type Turn,
  type TwoVoiceGuide,
} from './lib/guide.js'
export {
  applyDeparture,
  applyPatternPocket,
  applyVoicing,
  choosePattern,
  defaultChordPaceFor,
  defaultPatternWeights,
  defaultVoicingFor,
  modePatternWeights,
  patternChangePoints,
  patternIds,
  patternsHome,
  patternSpecs,
  patternWeightsFromRecords,
  readPatterns,
  slotBeatsForPace,
  type CompositionRecordState,
  type PatternId,
  type PatternRecord,
  type SectionRole,
} from './lib/patterns.js'
export {
  chordBassMidi,
  chordIntervals,
  chordLeadMidi,
  chordPitchClasses,
  chordUpperMidi,
  chromaticCounterpoint,
  chromaticSteps,
  colorizeSpecs,
  extensionSeventh,
  inTurnsPitches,
  isChromaticGuide,
  tonicizedSteps,
  triadIntervals,
  type MidiTurn,
} from './lib/chromatic.js'
export { degreeOf, nearestDegree, vocalRange } from './lib/reach.js'
export {
  alignContourToLength,
  bendsForInflection,
  chooseMotif,
  defaultMotifWeights,
  inflectMelody,
  motifAnchorForLine,
  motifIds,
  motifsHome,
  motifWeightsFromRecords,
  preserveTurnaroundSpace,
  readMotifs,
  splitSyllablesByLine,
  writeSectionWithMotif,
  type MotifId,
  type MotifRecord,
  type NoteInflection,
  type PitchBend,
} from './lib/motifs.js'
export {
  compass,
  hasMelismaCandidate,
  longestRun,
  realizeLine,
  standingOnChord,
  sungAs,
  sungMidi,
  timedScoreLine,
  writeSections,
  type Fitted,
  type SectionMelody,
  type SectionProgression,
  type Unwritten,
  type Written,
} from './lib/sections.js'
export { bluePitchClasses, standing, unfamiliarVerse, writeOverGuide, writeOverGuideChromatic, writerCosts } from './lib/writer.js'
export {
  harmonizeChoir,
  parallel,
  placementOf,
  sidesOf,
  traditional,
  voiceLine,
  type ChordSource,
  type Harmony,
} from './lib/harmony.js'
export { breatheSparse, decorateMelismas, type MelismaOptions } from './lib/melisma.js'
export {
  buildHypeScore,
  flowVariantOf,
  scoreFlowLine,
  styleFlowConsonants,
  type FlowLineOptions,
  type FlowScored,
  type FlowVariant,
  type HypeLineOptions,
} from './lib/flow.js'
export type { Phrase, Key, ModeName, ScaleDef, ScaleFamily, HomeQuality }
export type { Note } from './lib/fit.js'
export {
  profileForBounce,
  RHYTHM_PROFILES,
  shapePhrase,
  shapePhrases,
  swingNotes,
  swingScore,
  warpBeat,
  type RhythmProfile,
} from './lib/rhythm.js'
export {
  fitBars,
  fitToCount,
  growOnReciting,
  mostSyllables,
  paceOf,
  pushedStrength,
  recitingOf,
  shortestBeats,
  spacing,
  strength,
  type Fit,
  type Syllables,
} from './lib/fit.js'

export type Singer = 'male' | 'female' | 'child'

/** Language front end for Chimera's built-in Latin-script router (`'en'` when omitted). */
export type VoiceLang = 'en' | 'tr' | 'fi' | 'es'

/** Continuous Chimera vocal-tract body blend (0..1 each; `{ female: 0, child: 0 }` is male). */
export type BodyMix = { female: number; child: number }

/** One IPA phoneme segment in a sung syllable (matches Chimera's Segment JSON). */
export type PhonemeSegment = {
  ipa: string
  dur?: number
  stress?: number
  wordEnd?: boolean
  aspirated?: boolean
  vot?: number
  shortRamp?: boolean
}

/** One explicit IPA syllable for Chimera's vocal tract (bypasses English G2P when present on a Score). */
export type PhonemeSyllable = {
  text: string
  onset: PhonemeSegment[]
  nucleus: PhonemeSegment
  coda: PhonemeSegment[]
  melisma?: boolean
  wordEnd: boolean
  phraseEnd: boolean
  onsetShare?: number
  offglideShare?: number
  /** Optional expressive Chimera pitch bends on this syllable. */
  pitch?: PitchBend[]
}

/** One line, written to the note, in the language Chimera reads. */
export type Score = {
  bpm: number
  lyrics: string
  /** Language front end Chimera reads `lyrics` with (`'en'` when omitted). */
  lang?: VoiceLang
  /** Optional explicit IPA syllables; when present, Chimera sings these instead of running G2P on `lyrics`. */
  syllables?: PhonemeSyllable[]
  /** [midi, beats]; a midi of 0 is silence. */
  notes: [number, number][]
  /** Optional vocal delivery hint (`'flow'` keeps live choir playback crisp, bend-free, and zero-vibrato). */
  delivery?: 'flow'
  /** Optional expressive microbend tags parallel to `notes` (performed by vocals/choir.js when `bend > 0`). */
  inflections?: (NoteInflection | null)[]
  /** Optional expressive bend intensity (`0..1`) scaling `inflections`. */
  bend?: number
}

/** What a Mood tells the tune: which mode to sing in, and how fast. */
export type Character = {
  mode: ModeName
  /** Beats per minute. */
  tempo: number
  /**
   * What the music under the voice sounds like, in a musician's words: its
   * instruments and its style. Missing in characters heard before the mind
   * was asked, and then the Music hears the Mood's own words.
   */
  sound?: string
  /**
   * Who the mind heard leading the singing in this Mood, and how the choir
   * sings: soft and breathy, plain, or pressed and clear. Missing in
   * characters heard before the mind was asked, and then the choir is
   * gathered by chance alone.
   */
  voice?: { lead: Singer; breath: Breath }
}

/** How a choir sings: soft and breathy, plain, or pressed and clear. */
export type Breath = 'soft' | 'plain' | 'pressed'

/** The character the song was born with: A minor, slow enough to be mournful, quick enough to keep walking. */
export const firstCharacter: Character = { mode: 'aeolian', tempo: 76 }

/** Every singer sings on A, each in their own octave, in the mode the Mood chose. */
export function keyFor(singer: Singer, mode: ModeName = 'aeolian'): Key {
  return { tonic: singer === 'male' ? 45 : 57, mode: modes[mode] }
}

export type LineOptions = {
  part: string
  /** Explicit phrases for the part (e.g. from `part.phrases(tune, place)`); falls back to `tune.chorus` / `tune.verse`. */
  phrases?: readonly Phrase[]
  /** Which line of the part, from 0. Lines past the hook wrap around. */
  line: number
  lyrics: string
  syllables: number
  singer: Singer
  character?: Character
  /**
   * How many scale steps below (negative) or above the tune this voice sings.
   * -2 is a third below, -4 a fifth below: the choir stays in the mode, so
   * its thirds are major or minor wherever the scale says they are.
   */
  harmony?: number
  /** The tune to sing, if not the one the song was born with. */
  tune?: Tune
  /** How many syllables a second the voice may sing at most; the line is fitted to the grid that allows. */
  rate?: number
  /**
   * The line's words, with each syllable's stress, as many syllables as
   * `syllables`: with a rate, the line is fitted bar by bar, stressed
   * syllables on the strong beats.
   */
  words?: readonly Syllables[]
  /** 0..1 rhythmic anticipation / syncopated push (0 = straight downbeat placement, 1 = off-beat pushed entries). */
  push?: number
}

/** Sets one line of lyrics to its tune, for one voice. */
export function setLine({
  part,
  phrases: explicit,
  line,
  lyrics,
  syllables,
  singer,
  character = firstCharacter,
  harmony = 0,
  tune = firstTune,
  rate,
  words,
  push = 0,
}: LineOptions): Score {
  const phrases = explicit?.length ? explicit : part === 'chorus' ? tune.chorus : tune.verse
  const phrase = phrases[line % phrases.length]!
  const least = rate ? shortestBeats(character.tempo, rate) : undefined
  const counted = words?.reduce((sum, word) => sum + word.stresses.length, 0)
  // the line that carries the number grows on its reciting note; the tune it
  // is read from may be an old copy, so the mark is read from the hook itself
  const reciting = part === 'chorus' ? chorusHook[line % chorusHook.length]?.reciting : undefined
  const k = rate ? spacing(character.tempo, rate) : 1
  let fitted: Phrase | undefined
  if (rate && words && counted === syllables) {
    if (reciting !== undefined) fitted = growOnReciting({ ...phrase, reciting }, words, k, Infinity, push)
    else {
      // a line written to its count: its own bars, or one of grace, and never more
      fitted = fitToCount(phrase, words, k, push)?.phrase
      if (!fitted) throw new NoRoom(`"${lyrics}" does not fit its bars, even with one more`)
    }
  }
  const { notes, rest } = fitted ?? fitPhrase(phrase, syllables, least)
  const key = keyFor(singer, character.mode)
  return {
    bpm: character.tempo,
    lyrics,
    notes: [
      ...notes.map(([degree, beats]): [number, number] => [
        degreeToMidi(degree + harmony, key),
        beats,
      ]),
      [0, rest],
    ],
  }
}

/** A line whose words do not fit its bars, even with a bar of grace: it was not written to its count, and is not sung. */
export class NoRoom extends Error {}

/** How many beats a bar has. */
export const beatsPerBar = 4

/** How many beats a bridge lasts: four bars. */
export const bridgeBeats = 4 * beatsPerBar

/**
 * The hum of a bridge, for one voice, from part `from` to part `to`: a
 * farewell to the part that has just ended, in its key; the head of the
 * part to come, foreshadowed away from where it begins and then nearer; and
 * a lead-in that stops a step short of its first note, for it to resolve.
 * Or, in an odd `song` where the two parts lie far apart, an echo of the
 * part that ended and a long walk to the coming part's first note.
 * Every part of a Song is in the Song's key today; if a part ever has a key
 * of its own, the bridge already leads from one to the other. `lyrics` is
 * what is hummed, one sound for each note.
 */
export function setBridge({
  from,
  to,
  lyrics,
  singer,
  character = firstCharacter,
  harmony = 0,
  tune = firstTune,
  beats = bridgeBeats,
  song,
}: {
  from: string
  to: string
  lyrics: (notes: number) => string
  singer: Singer
  character?: Character
  harmony?: number
  tune?: Tune
  beats?: number
  /** The Song the bridge is in, which decides whether it walks. */
  song?: string | bigint
}): Score {
  const phrases = (part: string) => (part === 'chorus' || part === 'refrain' ? tune.chorus : tune.verse)
  const key = keyFor(singer, character.mode)
  const leaving = phrases(from).at(-1)!
  const coming = phrases(to)[0]
  const notes = journey({
    from: leaving,
    fromKey: key,
    to: coming,
    toKey: key,
    beats,
    harmony,
    form: bridgeForm(song, leaving, coming),
  })
  return { bpm: character.tempo, lyrics: lyrics(notes.length), notes }
}

/** A score with its last note held `beats` longer: a tail, for the Music to carry on into. */
export function holdLast(score: Score, beats: number): Score {
  if (beats <= 0 || score.notes.length === 0) return score
  const notes = score.notes.map(([midi, b]): [number, number] => [midi, b])
  notes[notes.length - 1][1] += beats
  return { ...score, notes }
}

/** The phrase a line of a part is sung to: lines past the hook wrap around. */
export function phraseOf(tune: Tune, part: string, line: number, explicit?: readonly Phrase[]): Phrase {
  const phrases = explicit?.length ? explicit : part === 'chorus' ? tune.chorus : tune.verse
  return phrases[line % phrases.length]!
}

/**
 * The guide hum of a section, for one voice: its lines' phrases slowed to
 * their skeleton, each lasting as long as its line, in the singer's key.
 * `lyrics` is what is hummed, one sound for each note.
 */
export function setGuide({
  lines,
  lyrics,
  singer,
  character = firstCharacter,
  harmony = 0,
}: {
  lines: { phrase: Phrase; beats: number }[]
  lyrics: (notes: number) => string
  singer: Singer
  character?: Character
  harmony?: number
}): Score {
  const key = keyFor(singer, character.mode)
  const notes = slowSection(lines)
  return {
    bpm: character.tempo,
    lyrics: lyrics(notes.length),
    notes: notes.map(([degree, beats]): [number, number] => [
      degreeToMidi(degree + harmony, key),
      beats,
    ]),
  }
}

/** How long a phrase takes, its rest included, in beats: the line as the tune first has it, before any words bend or grow it. */
export const phraseBeats = ({ notes, rest }: Phrase): number => notes.reduce((sum, [, beats]) => sum + beats, 0) + rest

/** How long a line takes, rest included, in seconds. */
export function scoreSeconds(score: Score): number {
  const beats = score.notes.reduce((sum, [, b]) => sum + b, 0)
  return (beats * 60) / score.bpm
}
