// Generates the preproduced static mock Archive under `e2e/fixtures/archive/`.
// Run with `bun e2e/fixtures/build-fixtures.ts` if session schemas ever change;
// CI serves the committed static files directly with zero build overhead.

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sessionVersion, type Session, type SessionLine } from 'archive'

const root = join(dirname(fileURLToPath(import.meta.url)), 'archive')

function typingFor(text: string, durationMs: number): number[] {
  const n = text.length
  return Array.from({ length: n + 1 }, (_, i) => Math.round((i * durationMs) / Math.max(1, n)))
}

function line(text: string, at: number, durationMs = 1200): SessionLine {
  return { text, at, typing: typingFor(text, durationMs) }
}

/** Builds a tiny valid 8kHz mono 8-bit PCM WAV (gentle 220 Hz tone at low level, ~28 KB for 3.5s). */
function createBedWav(seconds = 3.5, sampleRate = 8000): Uint8Array {
  const numSamples = Math.round(seconds * sampleRate)
  const buf = new ArrayBuffer(44 + numSamples)
  const view = new DataView(buf)
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + numSamples, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  ascii(36, 'data')
  view.setUint32(40, numSamples, true)
  const out = new Uint8Array(buf)
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    const env = Math.min(1, t / 0.15) * Math.min(1, (seconds - t) / 0.2)
    const sample = Math.sin(2 * Math.PI * 220 * t) * 0.12 * env
    out[44 + i] = Math.max(0, Math.min(255, Math.round(128 + sample * 127)))
  }
  return out
}

const song1: Session = {
  version: sessionVersion,
  song: '1',
  name: 'Copper Dawn',
  arrangement: 'the-song',
  arrangementTitle: 'The Song as it always was',
  tracks: ['voice', 'bed', 'drone'],
  mood: ['bright', 'curious'],
  mode: 'dorian',
  tempo: 112,
  sound: 'warm analog synth pad',
  choir: 'three voices in warm harmony',
  thought: 'First morning light across the copper coils.',
  singers: [
    { id: 'aria', name: 'Aria', body: 'female', harmony: 0 },
    { id: 'milo', name: 'Milo', body: 'male', harmony: -2 },
  ],
  seconds: 3.2,
  iterations: [
    {
      iteration: '1',
      at: 0,
      seconds: 3.2,
      variation: 1,
      of: { at: 1, of: 1 },
      parts: [
        {
          type: 'verse',
          at: 0,
          seconds: 3.2,
          lines: [
            line('Copper dawn wakes the wire', 0.1, 1100),
            line('Soft light hums through the glass', 1.4, 1200),
          ],
        },
      ],
    },
  ],
  recordings: [
    {
      id: 'e2e-bed.wav',
      kind: 'music',
      at: 0,
      seconds: 3.2,
      gain: 0.4,
      loudness: { lufs: -18, peak: -6 },
    },
    {
      id: 'e2e-drone-1',
      kind: 'music',
      at: 0,
      seconds: 3.0,
      gain: 0.35,
      synth: { kind: 'drone', mode: 'dorian', tonic: 62, seconds: 3.0, seed: 'e2e-1' },
    },
    {
      id: 'e2e-voice-1',
      kind: 'voice',
      voice: 0,
      at: 0.1,
      seconds: 2.6,
      gain: 1,
      take: {
        bpm: 112,
        lyrics: 'copper dawn wakes the wire',
        notes: [
          [62, 0.5],
          [64, 0.5],
          [65, 0.5],
          [67, 0.5],
          [65, 0.5],
          [64, 0.5],
        ],
      },
    },
  ],
}

const song2: Session = {
  version: sessionVersion,
  song: '2',
  name: 'Velvet Orbit',
  arrangement: 'the-song',
  arrangementTitle: 'The Song as it always was',
  tracks: ['voice', 'bed', 'drone'],
  mood: ['gentle', 'dreamy'],
  mode: 'lydian',
  tempo: 108,
  sound: 'glass bells and soft tape strings',
  choir: 'two voices drifting slowly',
  thought: 'A quiet arc around the sleeping planet.',
  singers: [
    { id: 'aria', name: 'Aria', body: 'female', harmony: 0 },
    { id: 'nova', name: 'Nova', body: 'child', harmony: 2 },
  ],
  seconds: 3.2,
  iterations: [
    {
      iteration: '2',
      at: 0,
      seconds: 3.2,
      variation: 1,
      of: { at: 1, of: 1 },
      parts: [
        {
          type: 'chorus',
          at: 0,
          seconds: 3.2,
          lines: [
            line('Velvet orbit turns without sound', 0.1, 1100),
            line('Silver bells answer the tide', 1.4, 1200),
          ],
        },
      ],
    },
  ],
  recordings: [
    {
      id: 'e2e-bed.wav',
      kind: 'music',
      at: 0,
      seconds: 3.2,
      gain: 0.4,
      loudness: { lufs: -18, peak: -6 },
    },
    {
      id: 'e2e-drone-2',
      kind: 'music',
      at: 0,
      seconds: 3.0,
      gain: 0.35,
      synth: { kind: 'drone', mode: 'lydian', tonic: 60, seconds: 3.0, seed: 'e2e-2' },
    },
    {
      id: 'e2e-voice-2',
      kind: 'voice',
      voice: 0,
      at: 0.1,
      seconds: 2.6,
      gain: 1,
      take: {
        bpm: 108,
        lyrics: 'velvet orbit turns without sound',
        notes: [
          [60, 0.5],
          [62, 0.5],
          [64, 0.5],
          [66, 0.5],
          [67, 0.5],
          [64, 0.5],
          [62, 0.5],
          [60, 0.5],
        ],
      },
    },
  ],
}

// Live broadcast song (120s long) with lyrics visible immediately on join and throughout the run
const song3: Session = {
  version: sessionVersion,
  song: '3',
  name: 'Lantern Drift',
  arrangement: 'the-cypher',
  arrangementTitle: 'The Cypher',
  tracks: ['voice', 'bed', 'drone'],
  mood: ['warm', 'nocturnal'],
  mode: 'aeolian',
  tempo: 96,
  sound: 'deep bass and distant lantern chime',
  choir: 'solo lead over midnight pulse',
  thought: 'Lanterns drifting over still dark water.',
  singers: [{ id: 'milo', name: 'Milo', body: 'male', harmony: 0 }],
  seconds: 120,
  iterations: [
    {
      iteration: '3',
      at: 0,
      seconds: 120,
      variation: 1,
      of: { at: 1, of: 1 },
      parts: [
        {
          type: 'verse',
          at: 0,
          seconds: 120,
          lines: [
            line('Lanterns drift across the quiet bay', 0.1, 1400),
            line('Every signal answers from afar', 2.0, 1400),
            line('Warm static holds the midnight line', 4.5, 1400),
            line('Radio waves keep the harbor bright', 8.0, 1400),
          ],
        },
      ],
    },
  ],
  recordings: [
    {
      id: 'e2e-bed.wav',
      kind: 'music',
      at: 0,
      seconds: 3.5,
      gain: 0.4,
      loudness: { lufs: -18, peak: -6 },
    },
    {
      id: 'e2e-drone-3',
      kind: 'music',
      at: 0,
      seconds: 12,
      gain: 0.35,
      synth: { kind: 'drone', mode: 'aeolian', tonic: 57, seconds: 12, seed: 'e2e-3' },
    },
    {
      id: 'e2e-voice-3',
      kind: 'voice',
      voice: 0,
      at: 0.1,
      seconds: 3.0,
      gain: 1,
      take: {
        bpm: 96,
        lyrics: 'lanterns drift across the bay',
        notes: [
          [57, 0.5],
          [60, 0.5],
          [62, 0.5],
          [64, 0.5],
          [62, 0.5],
          [60, 0.5],
          [57, 0.5],
        ],
      },
    },
  ],
}

await mkdir(join(root, 'sessions'), { recursive: true })
await mkdir(join(root, 'recordings'), { recursive: true })

await writeFile(join(root, 'index.json'), `${JSON.stringify({ songs: ['1', '2', '3'] }, null, 2)}\n`)
await writeFile(join(root, 'version.json'), `${JSON.stringify({ version: 'e2e-1' }, null, 2)}\n`)
await writeFile(
  join(root, 'names.json'),
  `${JSON.stringify({ 'copper-dawn': '1', 'velvet-orbit': '2', 'lantern-drift': '3' }, null, 2)}\n`,
)
await writeFile(join(root, 'sessions', '1.json'), `${JSON.stringify(song1, null, 2)}\n`)
await writeFile(join(root, 'sessions', '2.json'), `${JSON.stringify(song2, null, 2)}\n`)
await writeFile(join(root, 'sessions', '3.json'), `${JSON.stringify(song3, null, 2)}\n`)
await writeFile(join(root, 'recordings', 'e2e-bed.wav'), createBedWav(3.5))

console.log(`Wrote static E2E mock Archive to ${root}`)
