// The numbers a part may be given, and what each can be: the ranges the
// Tides and the Perspectives move them within, kept here by the parts.

import { Type, type TNumber } from 'typebox'

/** How wordy a part's lines are, from 0, sparse, to 1, as full as the phrase can carry; 0.5 is the song as it always was. */
export const wordiness = (): TNumber => Type.Number({ minimum: 0, maximum: 1, default: 0.5, description: 'How wordy the lines are: 0.5 is the song as it always was' })

/** How high, bouncy, hooky, blue, swung, and pushed a part's melody is, plus optional per-section harmonic overrides. */
export const melody = () => ({
  ceiling: Type.Number({ minimum: 0, maximum: 14, default: 2, description: 'Steps below the top of the voice that the weightiest word stands' }),
  span: Type.Number({ minimum: 0, maximum: 10, default: 0, description: 'How far the melody is narrowed' }),
  travel: Type.Number({ minimum: 0, maximum: 10, default: 0, description: 'How far the melody is stilled' }),
  bounce: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Rhythmic phrase bounce: 0 hymn legato, 1 crisp dancing phrasing' }),
  leap: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Melodic hookiness & triad arpeggiation: 0 stepwise, 1 repeated hooks & bright triad leaps' }),
  blue: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Blues/jazz melodic inflection: 0 diatonic, 1 b3/b5/b7 blue notes & chromatic approaches' }),
  swing: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Eighth-note swing feel: 0 straight 50/50, 0.5 medium jazz bounce, 1 triplet 67/33 swing' }),
  push: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Syncopated rhythmic anticipation: 0 straight downbeats, 1 off-beat pushed entries across beats' }),
  clarity: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional harmonic clarity override: 0 modal/secondary wandering, 1 primary I-IV-V triads' }),
  grounding: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional counterpoint grounding override: 0 chorale counterpoint, 1 root-position block triads' }),
  color: Type.Number({ minimum: 0, maximum: 1, default: 0, description: 'Optional harmonic color override: 0 triads, 0.5 7ths & ii-V-I, 1 dom7 I7/IV7, 9ths & blues/jazz turnarounds' }),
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
