// Procedural Track rendering in the Studio (`drone`, `pulse`, and `drums`): builds
// deterministic `SynthSpec` payloads from the timeline, mode, tonic, tempo map,
// and hummed guide chords, then renders WAVs via `vocals` so the Studio can
// measure exact EBU R128 loudness and mix rehearsals. Only the declarative
// `SynthSpec` is written to the Session; Receivers render the exact same audio.

import { keyFor } from 'melody'
import type { Mood } from 'mood'
import type { SessionMix } from 'archive'
import { synthInto, type Placed, type SynthSpec } from 'vocals'
import type { Asking } from './asking.js'
import type { Guide } from './guide.js'

const round3 = (n: number) => Math.round(n * 1000) / 1000

/** Extracts non-default declarative browser-side Web Audio mix controls from Block parameters. */
export function mixOf(parameters?: Readonly<Record<string, number | string>>): SessionMix | undefined {
  if (!parameters) return undefined
  const out: SessionMix = {}
  if (typeof parameters.reverb === 'number' && Number.isFinite(parameters.reverb)) {
    const v = round3(parameters.reverb)
    if (v > 0) out.reverb = v
  }
  if (typeof parameters.echo === 'number' && Number.isFinite(parameters.echo)) {
    const v = round3(parameters.echo)
    if (v > 0) {
      out.echo = v
      if (typeof parameters.echoBeats === 'number' && Number.isFinite(parameters.echoBeats)) {
        const b = round3(parameters.echoBeats)
        if (b > 0) out.echoBeats = b
      }
    }
  }
  if (typeof parameters.filter === 'number' && Number.isFinite(parameters.filter)) {
    const v = round3(parameters.filter)
    if (v < 1) out.filter = v
  }
  if (typeof parameters.pan === 'number' && Number.isFinite(parameters.pan)) {
    const v = round3(parameters.pan)
    if (v !== 0) out.pan = v
  }
  return Object.keys(out).length ? out : undefined
}

export type KeyedSynth = Placed & {
  key: string
  track: 'drone' | 'pulse' | 'drums' | 'bass'
  synth: SynthSpec
  mix?: SessionMix
}

/**
 * Renders every `drone`, `pulse`, and `drums` placing in `pass`. A `pulse` or
 * `drums` placing under free time (`bpm === null`) produces nothing.
 */
export async function renderSynths(
  asking: Asking,
  pass: number,
  mood: Mood,
  guides: readonly Guide[],
  songNumber: string,
): Promise<KeyedSynth[]> {
  const asked = asking.passes[pass]
  if (!asked) return []
  const offset = asking.resolved.regions[asked.regions[0]!.global]!.startSeconds
  const tonic = keyFor('male', mood.character.mode).tonic
  const results: KeyedSynth[] = []

  // collect guide chords in Song-relative seconds (callers pass guides with `at` relative to `pass` offset, or Song-wide guides when `guidesAtSong` is true)
  const allChords = guides
    .flatMap((guide) => {
      if (!guide.composed?.chords?.length) return []
      const bpm = guide.score.bpm || mood.character.tempo
      const secPerBeat = 60 / bpm
      return guide.composed.chords.map((c) => ({
        at: guide.at + c.at * secPerBeat,
        seconds: c.beats * secPerBeat,
        root: c.root,
        bass: c.bass,
        ...(c.semitone !== undefined ? { semitone: c.semitone } : {}),
        ...(c.bassSemitone !== undefined ? { bassSemitone: c.bassSemitone } : {}),
        ...(c.quality !== undefined ? { quality: c.quality } : {}),
      }))
    })
    .sort((a, b) => a.at - b.at)

  for (const making of asked.drones) {
    for (const [n, placing] of making.placings.entries()) {
      const at = placing.at - offset
      const end = at + placing.seconds
      const overlapping = allChords
        .filter((c) => c.at + c.seconds > at && c.at < end)
        .map((c) => ({
          at: Math.max(0, Math.round((c.at - at) * 1000) / 1000),
          seconds: Math.round(Math.min(end - Math.max(at, c.at), c.seconds) * 1000) / 1000,
          root: c.root,
          bass: c.bass,
          ...(c.semitone !== undefined ? { semitone: c.semitone } : {}),
          ...(c.bassSemitone !== undefined ? { bassSemitone: c.bassSemitone } : {}),
          ...(c.quality !== undefined ? { quality: c.quality } : {}),
        }))
        .filter((c) => c.seconds > 0)
      const params = placing.parameters ?? {}
      const spec: Extract<SynthSpec, { kind: 'drone' }> = {
        kind: 'drone',
        mode: mood.character.mode,
        tonic,
        seconds: Math.round(placing.seconds * 1000) / 1000,
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(overlapping.length ? { chords: overlapping } : {}),
        ...(typeof params.warmth === 'number' ? { warmth: params.warmth } : {}),
        ...(typeof params.build === 'number' ? { build: params.build } : {}),
        ...(typeof params.movement === 'number' ? { movement: params.movement } : {}),
        ...(typeof params.octave === 'number' ? { octave: params.octave } : {}),
        seed: `${songNumber}:${pass}:${making.key}:${n}`,
      }
      const { file } = await synthInto(spec)
      const mix = mixOf(placing.parameters)
      results.push({
        key: making.key,
        track: 'drone',
        file,
        at,
        gain: placing.gain,
        seconds: Math.max(0, placing.seconds - placing.fadeOut),
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(mix ? { mix } : {}),
        synth: spec,
      })
    }
  }

  for (const making of asked.pulses) {
    for (const [n, placing] of making.placings.entries()) {
      // pulse is strictly silent in free time
      if (placing.bpm === null || !(placing.bpm > 0)) continue
      const at = placing.at - offset
      const params = placing.parameters ?? {}
      const spec: Extract<SynthSpec, { kind: 'pulse' }> = {
        kind: 'pulse',
        mode: mood.character.mode,
        tonic,
        bpm: placing.bpm,
        seconds: Math.round(placing.seconds * 1000) / 1000,
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(typeof params.density === 'number' ? { density: params.density } : {}),
        ...(typeof params.swing === 'number' ? { swing: params.swing } : {}),
        ...(typeof params.tone === 'number' ? { tone: params.tone } : {}),
        seed: `${songNumber}:${pass}:${making.key}:${n}`,
      }
      const { file } = await synthInto(spec)
      const mix = mixOf(placing.parameters)
      results.push({
        key: making.key,
        track: 'pulse',
        file,
        at,
        gain: placing.gain,
        seconds: Math.max(0, placing.seconds - placing.fadeOut),
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(mix ? { mix } : {}),
        synth: spec,
      })
    }
  }

  const validDrumStyles = new Set([
    'tribal',
    'trance',
    'ritual',
    'boombap',
    'brush',
    'motorik',
    'industrial',
    'hand',
  ] as const)
  const validDrumKits = new Set(['acoustic', 'brush', 'hand', 'industrial', 'analog', 'sub808'] as const)
  type DrumStyle = Extract<SynthSpec, { kind: 'drums' }>['style']
  type DrumKit = NonNullable<Extract<SynthSpec, { kind: 'drums' }>['kit']>

  const pickDrumKit = (style: DrumStyle, explicitKit: unknown, songKey: string): DrumKit => {
    if (typeof explicitKit === 'string' && validDrumKits.has(explicitKit as DrumKit)) return explicitKit as DrumKit
    if (style === 'brush') return 'brush'
    if (style === 'hand') return 'hand'
    if (style === 'industrial') return 'industrial'
    if (style === 'motorik') return 'acoustic'
    const text = `${mood.descriptions.join(' ')} ${mood.character.sound ?? ''}`.toLowerCase()
    if (/\b(jazz|swing|cabaret|bossa|lounge|brush|nocturne|waltz)\b/.test(text)) return 'brush'
    if (/\b(industrial|metal|anvil|clockwork|foundry|mechanical|noise|concrete|factory|steel)\b/.test(text)) return 'industrial'
    if (/\b(folk|kantele|acoustic|chamber|wood|tribal|taiko|djembe|tabla|frame|nordic|celtic|medieval|sacred)\b/.test(text)) {
      return style === 'boombap' ? 'acoustic' : 'hand'
    }
    if (/\b(synth|analog|berlin|kraut|vapor|electro|retro|cassette|lofi|lo-fi|dub)\b/.test(text)) return 'analog'
    // Deterministic per-Song kit rotation biased toward non-808 organic & analog timbres
    let h = 2166136261
    for (let i = 0; i < songKey.length; i++) {
      h ^= songKey.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    const pool: DrumKit[] =
      style === 'boombap'
        ? ['acoustic', 'analog', 'acoustic', 'brush', 'sub808']
        : style === 'trance'
          ? ['analog', 'industrial', 'acoustic', 'sub808']
          : ['hand', 'acoustic', 'analog', 'industrial', 'hand', 'sub808']
    return pool[(h >>> 0) % pool.length]!
  }

  const pickDrumGroove = (style: DrumStyle, songKey: string): number => {
    let h = 0x811c9dc5
    const key = `${songKey}:${style}`
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return (h >>> 0) % 4
  }

  for (const making of asked.drums) {
    for (const [n, placing] of making.placings.entries()) {
      // drums are strictly silent in free time
      if (placing.bpm === null || !(placing.bpm > 0)) continue
      const at = placing.at - offset
      const params = placing.parameters ?? {}
      const style: DrumStyle =
        typeof params.style === 'string' && validDrumStyles.has(params.style as DrumStyle)
          ? (params.style as DrumStyle)
          : 'tribal'
      const kit = pickDrumKit(style, params.kit, `${songNumber}`)
      const groove = pickDrumGroove(style, `${songNumber}`)
      const spec: Extract<SynthSpec, { kind: 'drums' }> = {
        kind: 'drums',
        style,
        kit,
        groove,
        mode: mood.character.mode,
        tonic,
        bpm: placing.bpm,
        seconds: Math.round(placing.seconds * 1000) / 1000,
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(typeof params.intensity === 'number' ? { intensity: params.intensity } : {}),
        ...(typeof params.build === 'number' ? { build: params.build } : {}),
        ...(typeof params.swing === 'number' ? { swing: params.swing } : {}),
        ...(typeof params.halfTime === 'number' ? { halfTime: params.halfTime } : {}),
        seed: `${songNumber}:${pass}:${making.key}:${n}`,
      }
      const { file } = await synthInto(spec)
      const mix = mixOf(placing.parameters)
      results.push({
        key: making.key,
        track: 'drums',
        file,
        at,
        gain: placing.gain,
        seconds: Math.max(0, placing.seconds - placing.fadeOut),
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(mix ? { mix } : {}),
        synth: spec,
      })
    }
  }

  for (const making of asked.basses) {
    for (const [n, placing] of making.placings.entries()) {
      // bass is strictly silent in free time
      if (placing.bpm === null || !(placing.bpm > 0)) continue
      const at = placing.at - offset
      const end = at + placing.seconds
      const overlapping = allChords
        .filter((c) => c.at + c.seconds > at && c.at < end)
        .map((c) => ({
          at: Math.max(0, Math.round((c.at - at) * 1000) / 1000),
          seconds: Math.round(Math.min(end - Math.max(at, c.at), c.seconds) * 1000) / 1000,
          root: c.root,
          bass: c.bass,
          ...(c.semitone !== undefined ? { semitone: c.semitone } : {}),
          ...(c.bassSemitone !== undefined ? { bassSemitone: c.bassSemitone } : {}),
          ...(c.quality !== undefined ? { quality: c.quality } : {}),
        }))
        .filter((c) => c.seconds > 0)
      const params = placing.parameters ?? {}
      const style = params.style === 'sub' || params.style === 'walking' ? params.style : 'boombap'
      const spec: Extract<SynthSpec, { kind: 'bass' }> = {
        kind: 'bass',
        style,
        mode: mood.character.mode,
        tonic,
        bpm: placing.bpm,
        seconds: Math.round(placing.seconds * 1000) / 1000,
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(overlapping.length ? { chords: overlapping } : {}),
        ...(typeof params.intensity === 'number' ? { intensity: params.intensity } : {}),
        ...(typeof params.build === 'number' ? { build: params.build } : {}),
        ...(typeof params.warmth === 'number' ? { warmth: params.warmth } : {}),
        ...(typeof params.swing === 'number' ? { swing: params.swing } : {}),
        seed: `${songNumber}:${pass}:${making.key}:${n}`,
      }
      const { file } = await synthInto(spec)
      const mix = mixOf(placing.parameters)
      results.push({
        key: making.key,
        track: 'bass',
        file,
        at,
        gain: placing.gain,
        seconds: Math.max(0, placing.seconds - placing.fadeOut),
        ...(placing.fadeIn ? { fadeIn: placing.fadeIn } : {}),
        ...(placing.fadeOut ? { fade: placing.fadeOut } : {}),
        ...(mix ? { mix } : {}),
        synth: spec,
      })
    }
  }

  return results
}
