import { describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encodeWav, speakInto } from './speak.js'
import { readFileSync } from 'node:fs'
import { renderBass, renderDrone, renderDrums, renderPulse, renderSynth, synthRate } from './synth.js'

describe('procedural synth tracks (drone & pulse)', () => {
  it('renders deterministic harmonic drone audio with smooth chord glides and bounded peaks', () => {
    const spec = {
      kind: 'drone' as const,
      mode: 'dorian',
      tonic: 45,
      seconds: 1.5,
      warmth: 0.6,
      movement: 0.5,
      octave: 0,
      chords: [
        { at: 0, seconds: 0.75, root: 0, bass: 0 },
        { at: 0.75, seconds: 0.75, root: 3, bass: 3 },
      ],
      seed: 'song-1',
    }
    const a = renderDrone(spec)
    const b = renderSynth(spec)
    expect(a.length).toBe(Math.round(1.5 * synthRate))
    expect(a).toEqual(b)
    let peak = 0
    for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i]!))
    expect(peak).toBeGreaterThan(0.05)
    expect(peak).toBeLessThanOrEqual(0.8)
    // edge fade prevents click at t=0
    expect(Math.abs(a[0]!)).toBe(0)
  })

  it('renders deterministic pitched pulse locked to bpm and falls silent in free time', () => {
    const spec = {
      kind: 'pulse' as const,
      mode: 'aeolian',
      tonic: 57,
      bpm: 96,
      seconds: 2.0,
      density: 0.8,
      swing: 0.2,
      tone: 0.5,
      seed: 'song-2',
    }
    const a = renderPulse(spec)
    const b = renderSynth(spec)
    expect(a.length).toBe(Math.round(2.0 * synthRate))
    expect(a).toEqual(b)
    let peak = 0
    for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i]!))
    expect(peak).toBeGreaterThan(0.1)
    expect(peak).toBeLessThanOrEqual(0.8)

    // free time (bpm <= 0) must be strictly silent
    const silent = renderPulse({ ...spec, bpm: 0 })
    expect(silent.every((s) => s === 0)).toBe(true)
  })

  it('evolves drone brightness across the block when build differs from warmth', () => {
    const bloom = renderDrone({
      kind: 'drone',
      mode: 'dorian',
      tonic: 45,
      seconds: 4,
      warmth: 0.1,
      build: 0.95,
      movement: 0.3,
      octave: -1,
      seed: 'bloom-1',
    })
    const steady = renderDrone({
      kind: 'drone',
      mode: 'dorian',
      tonic: 45,
      seconds: 4,
      warmth: 0.1,
      movement: 0.3,
      octave: -1,
      seed: 'bloom-1',
    })
    // high-frequency delta (rough spectral brightness proxy) in the final quarter is significantly higher when blooming
    const hf = (buf: Float32Array, from: number, to: number) => {
      let sum = 0
      for (let i = from + 1; i < to; i++) sum += Math.abs(buf[i]! - buf[i - 1]!)
      return sum / (to - from)
    }
    const q = Math.floor(bloom.length / 4)
    expect(hf(bloom, 3 * q, bloom.length - 1000)).toBeGreaterThan(hf(steady, 3 * q, steady.length - 1000) * 1.25)
  })

  it('renders deterministic evolving drums across tribal, trance, and ritual styles, and stays silent in free time', () => {
    const rms = (buf: Float32Array, from: number, to: number) => {
      let sum = 0
      for (let i = from; i < to; i++) sum += buf[i]! * buf[i]!
      return Math.sqrt(sum / (to - from))
    }
    for (const style of ['tribal', 'trance', 'ritual', 'boombap'] as const) {
      const spec = {
        kind: 'drums' as const,
        style,
        mode: 'aeolian',
        tonic: 45,
        bpm: 76,
        seconds: 8,
        intensity: 0.12,
        build: 0.96,
        swing: 0.1,
        halfTime: style === 'ritual' ? 1 : 0,
        seed: `drums-${style}`,
      }
      const a = renderDrums(spec)
      const b = renderSynth(spec)
      expect(a.length).toBe(Math.round(8 * synthRate))
      expect(a).toEqual(b)
      let peak = 0
      for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i]!))
      expect(peak).toBeGreaterThan(0.15)
      expect(peak).toBeLessThanOrEqual(0.82)
      // genuine crescendo: last quarter RMS clearly exceeds opening quarter RMS
      const q = Math.floor(a.length / 4)
      expect(rms(a, 3 * q, a.length)).toBeGreaterThan(rms(a, 0, q) * 1.3)
    }
    // free time (bpm <= 0) must be strictly silent
    const silent = renderDrums({ kind: 'drums', style: 'tribal', mode: 'dorian', tonic: 45, bpm: 0, seconds: 1, seed: 'silent-1' })
    expect(silent.every((s) => s === 0)).toBe(true)
  })

  it('renders all 8 drum styles, 6 distinct timbre kits, and 4 grooves with bit-for-bit browser synth.js parity', () => {
    const browserSource = readFileSync(new URL('../../ui/public/synth.js', import.meta.url), 'utf8')
    const sandbox: { ikuradioSynth?: { render: (spec: unknown) => Float32Array } } = {}
    new Function('globalThis', browserSource)(sandbox)

    const styles = ['tribal', 'trance', 'ritual', 'boombap', 'brush', 'motorik', 'industrial', 'hand'] as const
    const kits = ['acoustic', 'brush', 'hand', 'industrial', 'analog', 'sub808'] as const

    // Every style produces non-silent bounded audio and matches browser synth.js sample-for-sample
    for (const style of styles) {
      const groove0 = renderDrums({ kind: 'drums', style, groove: 0, mode: 'dorian', tonic: 45, bpm: 92, seconds: 3, intensity: 0.7, build: 0.85, seed: `s-${style}` })
      const groove2 = renderDrums({ kind: 'drums', style, groove: 2, mode: 'dorian', tonic: 45, bpm: 92, seconds: 3, intensity: 0.7, build: 0.85, seed: `s-${style}` })
      expect(groove0).not.toEqual(groove2)
      const browser0 = sandbox.ikuradioSynth!.render({ kind: 'drums', style, groove: 0, mode: 'dorian', tonic: 45, bpm: 92, seconds: 3, intensity: 0.7, build: 0.85, seed: `s-${style}` })
      expect(browser0).toEqual(groove0)
      let peak = 0
      for (let i = 0; i < groove0.length; i++) peak = Math.max(peak, Math.abs(groove0[i]!))
      expect(peak).toBeGreaterThan(0.12)
      expect(peak).toBeLessThanOrEqual(0.8)
    }

    // All 6 kits produce genuinely distinct waveforms for the same groove & seed, with 100% browser parity
    const renderedKits = kits.map((kit) => {
      const spec = { kind: 'drums' as const, style: 'boombap' as const, kit, groove: 1, mode: 'aeolian', tonic: 45, bpm: 84, seconds: 2, intensity: 0.75, build: 0.85, seed: 'kit-diff' }
      const native = renderDrums(spec)
      const browser = sandbox.ikuradioSynth!.render(spec)
      expect(browser).toEqual(native)
      return native
    })
    for (let i = 0; i < renderedKits.length; i++) {
      for (let j = i + 1; j < renderedKits.length; j++) {
        expect(renderedKits[i]).not.toEqual(renderedKits[j])
      }
    }
  })

  it('renders chromatic and modulated drone chords smoothly with bounded peaks', () => {
    const chrom = renderDrone({
      kind: 'drone',
      mode: 'aeolian',
      tonic: 45,
      seconds: 4,
      chords: [
        { at: 0, seconds: 2, root: 0, bass: -7, semitone: 1, bassSemitone: -11, quality: 'major' },
        { at: 2, seconds: 2, root: 0, bass: -7, semitone: 0, bassSemitone: -12, quality: 'minor' },
      ],
      warmth: 0.5,
      movement: 0.3,
      seed: 'chrom-drone-1',
    })
    const diatonic = renderDrone({
      kind: 'drone',
      mode: 'aeolian',
      tonic: 45,
      seconds: 4,
      chords: [
        { at: 0, seconds: 2, root: 0, bass: -7 },
        { at: 2, seconds: 2, root: 0, bass: -7 },
      ],
      warmth: 0.5,
      movement: 0.3,
      seed: 'chrom-drone-1',
    })
    expect(chrom.length).toBe(Math.round(4 * synthRate))
    let peak = 0
    for (let i = 0; i < chrom.length; i++) peak = Math.max(peak, Math.abs(chrom[i]!))
    expect(peak).toBeGreaterThan(0.1)
    expect(peak).toBeLessThanOrEqual(0.6)
    // Chromatic bII -> i produces genuinely distinct frequencies from static i -> i
    expect(chrom).not.toEqual(diatonic)
  })

  it('renders chord-following bass across boombap, sub, and walking styles and matches browser synth.js bit-for-bit', () => {
    const chords = [
      { at: 0, seconds: 2, root: 0, bass: 0 },
      { at: 2, seconds: 2, root: 5, bass: 5 },
      { at: 4, seconds: 2, root: 3, bass: 3 },
      { at: 6, seconds: 2, root: 4, bass: 4 },
    ]
    for (const style of ['boombap', 'sub', 'walking'] as const) {
      const spec = {
        kind: 'bass' as const,
        style,
        mode: 'dorian',
        tonic: 57,
        bpm: 88,
        seconds: 8,
        chords,
        intensity: 0.7,
        build: 0.9,
        warmth: 0.55,
        swing: 0.14,
        seed: `bass-${style}`,
      }
      const a = renderBass(spec)
      const b = renderSynth(spec)
      expect(a.length).toBe(Math.round(8 * synthRate))
      expect(a).toEqual(b)
      let peak = 0
      for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i]!))
      expect(peak).toBeGreaterThan(0.15)
      expect(peak).toBeLessThanOrEqual(0.8)
    }
    const silent = renderBass({ kind: 'bass', style: 'boombap', mode: 'dorian', tonic: 57, bpm: 0, seconds: 1, seed: 'silent-bass' })
    expect(silent.every((s) => s === 0)).toBe(true)

    // Verify 100% sample-for-sample parity between Studio `synth.ts` and browser `packages/ui/public/synth.js`
    const browserSource = readFileSync(new URL('../../ui/public/synth.js', import.meta.url), 'utf8')
    const sandbox: { ikuradioSynth?: { render: (spec: unknown) => Float32Array } } = {}
    new Function('globalThis', browserSource)(sandbox)
    expect(sandbox.ikuradioSynth).toBeDefined()

    const boombapSpec = {
      kind: 'drums' as const,
      style: 'boombap' as const,
      mode: 'aeolian',
      tonic: 45,
      bpm: 88,
      seconds: 3,
      intensity: 0.65,
      build: 0.92,
      swing: 0.16,
      halfTime: 0,
      seed: 'parity-drums',
    }
    const bassSpec = {
      kind: 'bass' as const,
      style: 'boombap' as const,
      mode: 'aeolian',
      tonic: 57,
      bpm: 88,
      seconds: 3,
      chords: [
        { at: 0, seconds: 1.5, root: 0, bass: 0 },
        { at: 1.5, seconds: 1.5, root: 3, bass: 3 },
      ],
      intensity: 0.72,
      build: 0.88,
      warmth: 0.55,
      swing: 0.16,
      seed: 'parity-bass',
    }
    expect(sandbox.ikuradioSynth!.render(boombapSpec)).toEqual(renderSynth(boombapSpec))
    expect(sandbox.ikuradioSynth!.render(bassSpec)).toEqual(renderSynth(bassSpec))
  })

  it('encodes valid 16-bit mono RIFF WAV headers', () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1]), 48000)
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE')
    expect(wav.length).toBe(44 + 5 * 2)
  })

  it('speaks text via Chimera speaking throat WASM with finite duration and segments', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ikuradio-speak-'))
    try {
      const said = await speakInto({ text: 'A quiet breath in the dark.', body: 'female', rate: 0.92 }, join(dir, 'line.wav'))
      expect(said.file.endsWith('.wav')).toBe(true)
      expect(said.seconds).toBeGreaterThan(0.5)
      expect(said.segments.length).toBeGreaterThan(3)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
