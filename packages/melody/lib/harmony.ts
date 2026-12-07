// The harmonizer: how the choir sings beside the lead.
//
// A choir that only sings the lead's tune a fixed step lower, every note,
// is a sound of its own, and the song keeps it as a Perspective. But it is
// not how a choir is led. Here each voice is given the lead's line and
// chooses, note by note, a consonance beside it: a third or a sixth most of
// the time, a fifth, an octave, a unison where they fall naturally. It
// would rather hold its note, or move a step, than leap. It does not move
// in fifths or octaves alongside the lead. It moves against the lead into
// the end of a line, and lands there on a third, a sixth or an octave. It
// stays within what its own body can sing, and never crosses the voice it
// stands beside. It is plain arithmetic, the old rules of part-writing, and
// the same Song is always harmonized the same way.
//
// Its base settings are a Facet the Perspectives may turn: which side of
// the lead the voices sing on, how far the first one above stands, and how
// widely the voices below spread. The defaults are traditional: below, and
// close. A chord source may be plugged in, so that the voices prefer the
// notes of the chord sounding under them: the two-voice guide's, the same
// chords the melody was written over and the band grew its bed from.

import type { Score, Singer } from '../index.js'
import { degreeOf, nearestDegree, vocalRange } from './reach.js'
import { degreeToMidi, type Key } from './scale.js'

/** How the harmonizer sings: its base settings. */
export type Harmony = {
  /** Voiced by the rules of part-writing, or parallel: the lead's degree and a fixed step, every note, as the song first sang. */
  style: 'voiced' | 'parallel'
  /** Which side of the lead the harmonies sing on: all below, all above, or turn about, the first above. */
  placement: 'below' | 'above' | 'alternating'
  /** How far above the lead the first voice above stands, in scale steps: 2 a third, 7 an octave. */
  above: number
  /** How widely the voices below spread from the lead: 1 as a choir stands, more for a wider one. */
  spread: number
  /** 0..1 continuous choir brightness & agility (0 = low chorale below lead, 0.5 = alternating, 1 = lifted above & agile). */
  lift?: number
  /** 0..1 jazz/blues voicing tension (0 = triadic 3rds/5ths/6ths/8ves, 1 = close 7ths, 9ths, and 3rd+b7 guide-tone shells). */
  tension?: number
}

/** A choir as it has always stood, led by the rules. */
export const traditional: Harmony = { style: 'voiced', placement: 'below', above: 2, spread: 1 }

/**
 * Where a chord, heard from the band someday, is: the pitch classes it
 * sounds at a beat from the start of a line, from 0 (C) to 11, or nothing
 * where it is not known.
 */
export type ChordSource = (beat: number) => readonly number[] | undefined

const clamp01 = (x: number | undefined) => Math.max(0, Math.min(1, Number.isFinite(x) ? x! : 0))

/** Resolves effective choir placement from explicit `placement` and continuous `lift` (`0..1`). */
export function placementOf({ placement, lift = 0 }: Pick<Harmony, 'placement' | 'lift'>): Harmony['placement'] {
  if (placement !== 'below') return placement
  const lifted = clamp01(lift)
  return lifted >= 0.72 ? 'above' : lifted >= 0.35 ? 'alternating' : 'below'
}

/** Which side of the lead each harmony voice sings on, in order. */
export function sidesOf(placement: Harmony['placement'], voices: number): ('below' | 'above')[] {
  return Array.from({ length: voices }, (_, k) =>
    placement === 'below' ? 'below' : placement === 'above' ? 'above' : k % 2 === 0 ? 'above' : 'below',
  )
}

/** Where each voice stands from the lead, by its place on its side, in scale steps. */
function homeOf(side: 'below' | 'above', place: number, { above, spread }: Harmony): number {
  const below = [2, 4, 7][place] ?? 7 + 2 * (place - 2)
  return side === 'below' ? -Math.round(below * spread) : above + ([0, 2, 5][place] ?? 5 + 2 * (place - 2))
}

/** The intervals a voice may sing beside the lead, in semitones above or below, octaves folded: unison, thirds, a fifth, sixths. */
const consonant = new Set([0, 3, 4, 7, 8, 9])
/** The perfect ones, which may not move alongside the lead. */
const perfect = new Set([0, 7])

const sign = Math.sign

/** How a step costs, by how far it moves in scale steps: holding and stepping are cheap, leaping dear. */
const motionCost = (steps: number) => [0, 0.2, 0.7, 1.6][steps] ?? 1.6 + 1.2 * (steps - 3)

/**
 * The lead's score sung by another voice, the lead's degree and a fixed
 * `harmony` step, every note, in that voice's own key: exactly as every
 * choir of the song sang before it was led.
 */
export function parallel(lead: Score, leadKey: Key, voiceKey: Key, harmony: number): Score {
  return {
    ...lead,
    notes: lead.notes.map(([midi, beats]): [number, number] => {
      if (midi === 0) return [0, beats]
      const exact = degreeOf(midi, leadKey)
      if (exact !== undefined) return [degreeToMidi(exact + harmony, voiceKey), beats]
      // preserve any chromatic/modulated semitone offset so parallel harmony never clashes against modulated leads
      const base = nearestDegree(midi, leadKey)
      const offset = midi - degreeToMidi(base, leadKey)
      return [degreeToMidi(base + harmony, voiceKey) + offset, beats]
    }),
  }
}

/**
 * One voice's line beside the lead, by the rules: `lead` the lead's
 * score, `frame` the key every voice is heard in, `home` where it stands
 * from the lead in scale steps (below if negative), `range` what its body
 * can sing, `neighbour` the notes of the voice it stands beside (the lead,
 * or the voice before it on its side), which it does not cross. The same
 * `random` gives the same line.
 */
export function voiceLine({
  lead,
  frame,
  home,
  range: [low, high],
  neighbour,
  others = [],
  random,
  chords,
  lift = 0,
  tension = 0,
}: {
  lead: Score
  frame: Key
  home: number
  range: readonly [number, number]
  neighbour: readonly number[]
  /** Already-voiced harmony lines (besides the lead) so every pair of choir voices stays consonant together. */
  others?: readonly (readonly number[])[]
  random: () => number
  chords?: ChordSource
  lift?: number
  tension?: number
}): Score {
  const lifted = clamp01(lift)
  const tense = clamp01(tension)
  const stepMotion = (steps: number) => motionCost(steps) * (steps === 0 ? 1 : 1 - 0.55 * lifted)
  const side = home < 0 ? -1 : 1
  const sounding = lead.notes.flatMap(([midi], i) => (midi === 0 ? [] : [i]))
  const beatAt = lead.notes.reduce<number[]>((at, [, beats], i) => [...at, (at[i] ?? 0) + beats], [0])
  const last = sounding.at(-1)

  type Choice = { degree: number; midi: number; cost: number }
  const modeClasses = new Set(frame.mode.map((s) => (((frame.tonic + s) % 12) + 12) % 12))
  const chordHasTritone = (chord: readonly number[] | undefined) => {
    if (!chord || chord.length < 3) return false
    for (let a = 0; a < chord.length; a++) {
      for (let b = a + 1; b < chord.length; b++) {
        if ((((chord[a]! - chord[b]!) % 12) + 12) % 12 === 6) return true
      }
    }
    return false
  }
  const intervalCost = (apart: number, midi: number, leadMidi: number, chord: readonly number[] | undefined): number | undefined => {
    const pc = ((midi % 12) + 12) % 12
    const leadPc = ((leadMidi % 12) + 12) % 12
    const inChord = !chord || chord.includes(pc)
    const leadInChord = !chord || chord.includes(leadPc)
    if (consonant.has(apart)) return apart === 7 ? 0.3 : 0
    // Never allow a raw 1-semitone crush against the lead
    if (Math.abs(midi - leadMidi) === 1) return undefined
    // At tension === 0, keep every harmony voice strictly consonant ({0, 3, 4, 7, 8, 9}) with the lead
    if (tense <= 0 || !inChord) return undefined
    if ((apart === 10 || apart === 11) && tense >= 0.15) {
      // Avoid crunchy minor-2nd inversions of maj7 in tight register
      if (apart === 11 && Math.abs(midi - leadMidi) < 11) return undefined
      return 1.15 * (1 - tense) - 0.55 * tense
    }
    if (apart === 6 && tense >= 0.25 && chordHasTritone(chord) && (leadInChord || tense >= 0.65)) {
      return 1.05 * (1 - tense) - 0.65 * tense
    }
    if (apart === 2 && tense >= 0.35 && Math.abs(midi - leadMidi) >= 2) {
      return 1.45 * (1 - tense) - 0.35 * tense
    }
    return undefined
  }
  /** Pairwise harmonic check between this candidate `midi` and every already-placed harmony voice at note `i`. */
  const peerCost = (midi: number, i: number, chord: readonly number[] | undefined): number | undefined => {
    let extra = 0
    const pc = ((midi % 12) + 12) % 12
    const inChord = !chord || chord.includes(pc)
    const hasTri = chordHasTritone(chord)
    for (const other of others) {
      const om = other[i] ?? 0
      if (om <= 0) continue
      const diff = Math.abs(midi - om)
      if (diff === 1) return undefined // never a raw minor-2nd clash between choir voices
      const apart = diff % 12
      if (apart === 1 || apart === 11) {
        // Major 7th (spaced >= 11 semitones) only allowed at higher tension when both are chord tones
        if (tense >= 0.35 && diff >= 11 && inChord && (!chord || chord.includes(((om % 12) + 12) % 12))) {
          extra += 0.6 * (1 - tense)
        } else {
          return undefined
        }
      } else if (apart === 6) {
        // Tritone between two harmony voices is only allowed when tension > 0 AND the active chord itself contains a tritone (V7 / m7b5)
        if (tense >= 0.2 && hasTri && inChord && (!chord || chord.includes(((om % 12) + 12) % 12))) {
          extra += 0.25 * (1 - tense)
        } else {
          return undefined
        }
      } else if (apart === 2 || apart === 10) {
        if (tense >= 0.2 && inChord && (!chord || chord.includes(((om % 12) + 12) % 12))) {
          extra += 0.5 * (1 - tense)
        } else {
          extra += 2.2
        }
      } else if (apart === 0) {
        // Avoid doubling an existing harmony voice's pitch class when another chord tone is available
        extra += 0.9
      }
    }
    return extra
  }
  const choicesAt = (i: number): Choice[] => {
    const leadMidi = lead.notes[i]![0]
    const leadDegree = nearestDegree(leadMidi, frame)
    const beside = neighbour[i] || leadMidi
    const chord = chords?.(beatAt[i]!)
    // Strictly restrict harmonic candidates to (active key scale U active chord tones) — NEVER arbitrary out-of-key semitones!
    const allowedClasses = new Set<number>(modeClasses)
    if (chord) for (const pc of chord) allowedClasses.add(((pc % 12) + 12) % 12)
    // Switch to MIDI candidate enumeration when the mode is non-7-note, the active chord steps outside the mode or carries extensions, or tension is raised.
    const chromatic =
      frame.mode.length !== 7 ||
      tense >= 0.35 ||
      Boolean(chord && chord.length > 3) ||
      !modeClasses.has(((leadMidi % 12) + 12) % 12) ||
      Boolean(chord?.some((pc) => !modeClasses.has(((pc % 12) + 12) % 12)))
    const tried = (strict: boolean): Choice[] => {
      const found: Choice[] = []
      if (chromatic) {
        const homeSemi = Math.round(home * (1.7 - 0.45 * tense))
        for (let semi = -24; semi <= 24; semi++) {
          const midi = leadMidi + semi
          if (midi < low || midi > high) continue
          const pc = ((midi % 12) + 12) % 12
          if (!allowedClasses.has(pc)) continue
          const apart = Math.abs(semi) % 12
          const ivCost = intervalCost(apart, midi, leadMidi, chord)
          if (ivCost === undefined) continue
          const pCost = peerCost(midi, i, chord)
          if (strict && pCost === undefined) continue
          if (strict && (side < 0 ? midi > beside : midi < beside)) continue
          const degree = nearestDegree(midi, frame)
          let cost = 0.45 * Math.abs(semi - homeSemi) + ivCost + (pCost ?? 5)
          if (midi === leadMidi) cost += 2.5
          if (midi === beside && beside !== leadMidi) cost += 3.2
          if (chord) {
            const idx = chord.indexOf(pc)
            if (idx < 0) cost += 4.5
            else if (tense > 0 && idx >= 3) cost -= 0.75 * tense
          }
          if (i === last) {
            const isColor = tense >= 0.35 && (apart === 10 || apart === 11 || apart === 2)
            cost += apart === 7 ? 1.5 : apart === 0 ? 0 : isColor ? -0.35 * tense : -0.5
          }
          if (!strict) cost += 4
          found.push({ degree, midi, cost: cost + random() * 0.05 })
        }
        return found
      }
      for (let step = -16; step <= 16; step++) {
        const degree = leadDegree + step
        const midi = degreeToMidi(degree, frame)
        if (midi < low || midi > high) continue
        const apart = Math.abs(midi - leadMidi) % 12
        const ivCost = intervalCost(apart, midi, leadMidi, chord)
        if (ivCost === undefined) continue
        const pCost = peerCost(midi, i, chord)
        if (strict && pCost === undefined) continue
        // on its own side of the voice it stands beside, never across it
        if (strict && (side < 0 ? midi > beside : midi < beside)) continue
        const pc = ((midi % 12) + 12) % 12
        let cost = 0.8 * Math.abs(step - home) + ivCost + (pCost ?? 5)
        if (midi === leadMidi) cost += 2.5
        if (midi === beside && beside !== leadMidi) cost += 2
        if (chord) {
          const idx = chord.indexOf(pc)
          if (idx < 0) cost += 4.5
          else if (tense > 0 && idx >= 3) cost -= 0.75 * tense
        }
        // a line ends on a third, a sixth or an octave (or jazz 7th/9th when tense), not hanging on a fifth
        if (i === last) {
          const isColor = tense >= 0.35 && (apart === 10 || apart === 11 || apart === 2)
          cost += apart === 7 ? 1.5 : apart === 0 ? 0 : isColor ? -0.35 * tense : -0.5
        }
        if (!strict) cost += 4
        found.push({ degree, midi, cost: cost + random() * 0.05 })
      }
      return found
    }
    const strict = tried(true)
    if (strict.length) return strict
    const loose = tried(false)
    if (loose.length) return loose
    // nothing consonant within reach: the lead's own note, an octave at a time into the voice's range
    let midi = leadMidi
    while (midi < low) midi += 12
    while (midi > high) midi -= 12
    return [{ degree: nearestDegree(midi, frame), midi, cost: 10 }]
  }

  // the cheapest line through every note's choices, from the first note to the last
  const columns = sounding.map((i) => ({ i, choices: choicesAt(i) }))
  const best: { cost: number; from: number }[][] = []
  for (const [c, { i, choices }] of columns.entries()) {
    if (c === 0) {
      best.push(choices.map(({ cost }) => ({ cost, from: -1 })))
      continue
    }
    const before = columns[c - 1]!
    const [leadWas, leadIs] = [lead.notes[before.i]![0], lead.notes[i]![0]]
    best.push(
      choices.map((choice) => {
        let cheapest = { cost: Infinity, from: 0 }
        for (const [p, prior] of before.choices.entries()) {
          let cost = best[c - 1]![p]!.cost + stepMotion(Math.abs(choice.degree - prior.degree))
          const moved = choice.midi !== prior.midi
          if (!moved && leadIs !== leadWas) cost -= 0.2 * (1 - lifted)
          // Smooth half-step guide-tone voice leading (e.g. b7 -> 3) rewarded as jazz tension rises
          if (tense > 0 && Math.abs(choice.midi - prior.midi) === 1) cost -= 0.55 * tense
          // no fifths or octaves in parallel with the lead
          const was = Math.abs(prior.midi - leadWas) % 12
          const is = Math.abs(choice.midi - leadIs) % 12
          if (perfect.has(was) && was === is && moved && leadIs !== leadWas) cost += 6
          // into the end of a line, against the lead in chorale mode; lifted choirs may cadence in parallel 3rds/6ths
          if (i === last && moved && sign(choice.midi - prior.midi) === sign(leadIs - leadWas)) cost += 1 * (1 - lifted)
          if (cost < cheapest.cost) cheapest = { cost, from: p }
        }
        return { cost: cheapest.cost + choice.cost, from: cheapest.from }
      }),
    )
  }
  const chosen = new Map<number, number>()
  let at = best.at(-1)?.reduce((b, x, k, all) => (x.cost < all[b]!.cost ? k : b), 0) ?? -1
  for (let c = columns.length - 1; c >= 0 && at >= 0; c--) {
    chosen.set(columns[c]!.i, columns[c]!.choices[at]!.midi)
    at = best[c]![at]!.from
  }
  return { ...lead, notes: lead.notes.map(([midi, beats], i): [number, number] => [midi === 0 ? 0 : chosen.get(i)!, beats]) }
}

/**
 * The choir's lines beside the lead's `lead` score, one for each of
 * `voices`, in order, by `harmony`: voiced by the rules, each within its
 * own body's range and on its own side, or parallel, as the song first
 * sang. `leadKey` is the key the lead sings in, `keyOf` a voice's own.
 */
export function harmonizeChoir({
  lead,
  leadKey,
  frame,
  keyOf,
  voices,
  harmony,
  random,
  chords,
}: {
  lead: Score
  leadKey: Key
  /** The key every voice is heard in, whatever octave it sings in. */
  frame: Key
  keyOf: (body: Singer) => Key
  voices: readonly { body: Singer; harmony: number }[]
  harmony: Harmony
  random: () => number
  chords?: ChordSource
}): Score[] {
  if (harmony.style === 'parallel') {
    return voices.map((voice) => parallel(lead, leadKey, keyOf(voice.body), voice.harmony))
  }
  const lift = clamp01(harmony.lift)
  const tension = clamp01(harmony.tension)
  const sides = sidesOf(placementOf(harmony), voices.length)
  const leadNotes = lead.notes.map(([midi]) => midi)
  const placed = { below: 0, above: 0 }
  const nearest = { below: leadNotes, above: leadNotes }
  const voicedPeers: number[][] = []
  return voices.map((voice, k) => {
    const side = sides[k]!
    const line = voiceLine({
      lead,
      frame,
      home: homeOf(side, placed[side]++, harmony),
      range: vocalRange[voice.body],
      neighbour: nearest[side],
      others: voicedPeers,
      random,
      chords,
      lift,
      tension,
    })
    const lineMidis = line.notes.map(([midi]) => midi)
    nearest[side] = lineMidis
    voicedPeers.push(lineMidis)
    return line
  })
}
