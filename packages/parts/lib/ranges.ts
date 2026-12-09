// The numbers a part may be given, and what each can be: the ranges the
// Tides and the Perspectives move them within, kept here by the parts.

import { Type, type TNumber } from 'typebox'
import { modes, motifIds, patternIds, type ModeName } from 'melody'

/** How wordy a part's lines are, from 0, sparse, to 1, as full as the phrase can carry; 0.5 is the song as it always was. */
export const wordiness = (): TNumber => Type.Number({ minimum: 0, maximum: 1, default: 0.5, description: 'How wordy the lines are: 0.5 is the song as it always was' })

/** How high, bouncy, hooky, blue, swung, pushed, repetitive, and bent a part's melody is, plus optional explicit per-region style overrides. */
export const melody = () => ({
  ceiling: Type.Number({ minimum: 0, maximum: 14, default: 2, description: 'Steps below the top of the voice that the weightiest word stands' }),
  span: Type.Number({ minimum: 0, maximum: 10, default: 0, description: 'How far the melody is narrowed' }),
  travel: Type.Number({ minimum: 0, maximum: 10, default: 0, description: 'How far the melody is stilled' }),
  bounce: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Rhythmic phrase bounce: 0 hymn legato, 1 crisp dancing phrasing' }),
  leap: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Melodic hookiness & triad arpeggiation: 0 stepwise, 1 repeated hooks & bright triad leaps' }),
  blue: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Blues/jazz melodic inflection: 0 diatonic, 1 b3/b5/b7 blue notes & chromatic approaches' }),
  swing: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Eighth-note swing feel: 0 straight 50/50, 0.5 medium jazz bounce, 1 triplet 67/33 swing' }),
  push: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Syncopated rhythmic anticipation: 0 straight downbeats, 1 off-beat pushed entries across beats' }),
  repeat: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Melodic recitation & pitch repetition freedom: 0 through-composed, 1 blues hollers & nursery hooks' }),
  bend: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Expressive blue-note microbend intensity: 0 pure 12-TET, 1 neutral-third scoops, b5 cries & b7 falls' }),
  clarity: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional harmonic clarity override: 0 modal/secondary wandering, 1 primary I-IV-V triads' }),
  grounding: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional counterpoint grounding override: 0 chorale counterpoint, 1 root-position block triads' }),
  color: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional harmonic color override: 0 triads, 0.5 7ths & ii-V-I, 1 dom7 I7/IV7, 9ths & blues/jazz turnarounds' }),
  chordPace: Type.Number({ minimum: 0, maximum: 1, default: 0.95, description: 'Optional harmonic pace override: 0 slow 2–4 bar holds, 0.5 1-bar grid, 0.85+ word-driven' }),
  departure: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional pattern-breaking override: 0 obey cycle verbatim, 1 secondary dominants & tritone subs' }),
  voicing: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional chord voicing density override: 0 bare triads, 0.45 blues 7ths, 0.85+ 9ths & shells' }),
  lift: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional choir lift override: 0 harmonies below lead, 0.5 alternating, 1 lifted above lead' }),
  tension: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional choir harmony tension override: 0 pure triads, 0.5 7ths, 1 close jazz shells & 9ths' }),
  mode: Type.Union((Object.keys(modes) as ModeName[]).map((m) => Type.Literal(m)), { description: 'Optional explicit per-region mode override for electronic/hybrid arrangements' }),
  pattern: Type.Union(patternIds.map((p) => Type.Literal(p)), { description: 'Optional explicit per-region cyclic chord pattern override' }),
  motif: Type.Union(motifIds.map((m) => Type.Literal(m)), { description: 'Optional explicit per-region line-level melodic motif override' }),
})

/** Declarative browser-side Web Audio mixing sends and tone shaping available on every heard Track. */
export const mixParameters = () => ({
  reverb: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Stereo hall reverb send (0 dry, 1 cavernous wash that rings across silences)' }),
  echo: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Warm tempo-synced stereo dub echo send (0 dry, 1 deep repeating trail)' }),
  echoBeats: Type.Number({ minimum: 0.25, maximum: 2, default: 0.75, description: 'Echo delay length in beats (e.g. 0.5 eighth, 0.75 dotted eighth, 1.5 dotted quarter)' }),
  filter: Type.Number({ minimum: 0, maximum: 1, default: 1, description: 'Low-pass warmth filter (1 fully open, 0 muffled underwater haze)' }),
  pan: Type.Number({ minimum: -1, maximum: 1, default: 0, description: 'Stereo placement (-1 left, 0 center, 1 right)' }),
})

/** What a Block may be given: a gain, fades, and optional browser-side spatial/tone mixing controls. */
export const blockParameters = ({ gain = 2, fade = 10 }: { gain?: number; fade?: number } = {}) => ({
  gain: Type.Number({ minimum: 0, maximum: gain, default: 1, description: 'How loud the Block is: 1 as it is made' }),
  fadeIn: Type.Number({ minimum: 0, maximum: fade, default: 0, description: 'Seconds it takes to rise from nothing' }),
  fadeOut: Type.Number({ minimum: 0, maximum: fade, default: 0, description: 'Seconds it takes to fall to nothing, at its end' }),
  ...mixParameters(),
})
