import type { Session, SessionLine, SessionRecording, SessionTake } from 'archive'
import { jouluBands } from './world.js'

type DemoLineSpec = {
  part: 'verse' | 'chorus' | 'outro'
  lyrics: string
  /** Exact [midi, beats] note pairs; sounding notes MUST equal the syllable count of `lyrics`. */
  lead: [number, number][]
  /** Optional harmony shifts in semitones for backing voices (e.g. [-4, -7] or [-3, -7]). */
  harmonies?: number[]
  /** Spoken lines bypass singing and use Chimera's speaking throat instead. */
  spoken?: boolean
}

type DemoSongSpec = {
  song: string
  name: string
  lang: 'fi' | 'en'
  mood: string[]
  mode: string
  tempo: number
  sound: string
  thought: string
  singers: { body: 'female' | 'male' | 'child'; harmony: number }[]
  choir: string
  droneTonic: number
  chords: { root: number; bass?: number; beats: number }[]
  pulseTone: number
  pulseDensity: number
  lines: DemoLineSpec[]
}

/** Builds a playable, 100%-browser-synthesized Session (Chimera WASM voices + WebAudio drone & pulse). */
function buildDemoSession(spec: DemoSongSpec): Session {
  const beatSec = 60 / spec.tempo
  let cursor = 1.0
  const recordings: SessionRecording[] = []
  const partBuckets: {
    type: string
    at: number
    seconds: number
    lines: SessionLine[]
  }[] = []

  const voiceTimbres: Partial<SessionTake>[] = [
    { pressure: 9.2, tension: 0.54, breathiness: 0.14, brightness: 0.62, epilarynx: 0.24, vibratoRate: 5.5, drift: 3.0, body: { female: 0.94, child: 0.04 } },
    { pressure: 8.6, tension: 0.5, breathiness: 0.19, brightness: 0.48, epilarynx: 0.12, vibratoRate: 6.1, drift: 3.2, body: { female: 0.12, child: 0.88 } },
    { pressure: 9.4, tension: 0.56, breathiness: 0.13, brightness: 0.45, epilarynx: 0.16, vibratoRate: 5.1, drift: 3.1, body: { female: 0.06, child: 0.02 } },
  ]

  let recCounter = 0

  for (const lineSpec of spec.lines) {
    const lineAt = cursor
    const totalBeats = lineSpec.lead.reduce((sum, [, b]) => sum + b, 0)
    const t0 = 0.28
    const duration = t0 + totalBeats * beatSec + 0.65
    const voicesToSing = lineSpec.harmonies?.length ? [0, ...lineSpec.harmonies] : [0]

    for (let v = 0; v < voicesToSing.length; v++) {
      const shift = voicesToSing[v]!
      const notes: [number, number][] = lineSpec.lead.map(([m, b]) => [m > 0 ? m + shift : 0, b])
      const timbre = voiceTimbres[v % voiceTimbres.length]!
      const take: SessionTake = {
        bpm: spec.tempo,
        lyrics: lineSpec.lyrics,
        notes,
        t0,
        vibrato: v === 0 ? 26 : 20,
        ...(spec.lang !== 'en' ? { lang: spec.lang } : {}),
        ...timbre,
      }
      recordings.push({
        id: `joulu-demo-${spec.song}-v${v}-${++recCounter}`,
        kind: 'voice',
        voice: v,
        at: lineAt,
        seconds: duration,
        gain: v === 0 ? 1 : 0.55,
        loudness: { lufs: v === 0 ? -15 : -19, peak: -3 },
        mix: { reverb: 0.38 },
        take,
      })
    }

    // Character timings in ms from `at` (`chars.length + 1` entries, last being line end)
    const chars = [...lineSpec.lyrics]
    const spanMs = Math.round(Math.max(0.5, totalBeats * beatSec - 0.2) * 1000)
    const stepMs = chars.length > 0 ? spanMs / chars.length : 0
    const typing = Array.from({ length: chars.length + 1 }, (_, idx) => Math.round(t0 * 1000 + idx * stepMs))
    const lineObj: SessionLine = {
      text: lineSpec.lyrics,
      at: lineAt,
      typing,
    }

    const prev = partBuckets.at(-1)
    if (prev && prev.type === lineSpec.part) {
      prev.lines.push(lineObj)
      prev.seconds = lineAt + duration - prev.at
    } else {
      partBuckets.push({
        type: lineSpec.part,
        at: lineAt,
        seconds: duration,
        lines: [lineObj],
      })
    }

    cursor += duration
  }

  const totalSeconds = Math.round((cursor + 2.5) * 100) / 100

  // Loop the harmonic progression across the entire Song duration for warm Christmas drone accompaniment
  const droneChords: { at: number; seconds: number; root: number; bass?: number }[] = []
  let ct = 0
  let ci = 0
  while (ct < totalSeconds) {
    const ch = spec.chords[ci % spec.chords.length]!
    const dur = ch.beats * beatSec
    droneChords.push({ at: Math.round(ct * 1000) / 1000, seconds: Math.round(dur * 1000) / 1000, root: ch.root, ...(ch.bass !== undefined ? { bass: ch.bass } : {}) })
    ct += dur
    ci++
  }

  recordings.unshift(
    {
      id: `joulu-demo-${spec.song}-drone`,
      kind: 'drone',
      at: 0,
      seconds: totalSeconds,
      gain: 0.65,
      fadeIn: 1.4,
      fade: 2.2,
      loudness: { lufs: -20, peak: -6 },
      mix: { reverb: 0.45 },
      synth: {
        kind: 'drone',
        seed: `joulu-demo-drone-${spec.song}`,
        seconds: totalSeconds,
        tonic: spec.droneTonic,
        mode: spec.mode,
        warmth: 0.56,
        build: 0.72,
        movement: 0.45,
        chords: droneChords,
      },
    },
    {
      id: `joulu-demo-${spec.song}-pulse`,
      kind: 'pulse',
      at: 0.5,
      seconds: Math.max(2, totalSeconds - 1.5),
      gain: 0.3,
      fadeIn: 1.5,
      fade: 2.0,
      loudness: { lufs: -24, peak: -8 },
      mix: { reverb: 0.35 },
      synth: {
        kind: 'pulse',
        seed: `joulu-demo-pulse-${spec.song}`,
        seconds: Math.max(2, totalSeconds - 1.5),
        bpm: spec.tempo,
        tonic: spec.droneTonic + 24,
        mode: spec.mode,
        tone: spec.pulseTone,
        density: spec.pulseDensity,
      },
    },
  )

  return {
    version: 1,
    song: spec.song,
    arrangement: 'the-nocturne',
    arrangementTitle: 'Joulu Demo',
    tracks: ['drone', 'pulse'],
    name: spec.name,
    mood: spec.mood,
    ...(spec.lang !== 'en' ? { lang: spec.lang } : {}),
    mode: spec.mode,
    tempo: spec.tempo,
    sound: spec.sound,
    choir: spec.choir,
    thought: spec.thought,
    rate: 6,
    singers: spec.singers,
    throat: 'joulu-demo',
    seconds: totalSeconds,
    iterations: [
      {
        iteration: spec.song,
        at: 0,
        seconds: totalSeconds,
        variation: 0,
        of: { at: 1, of: 1 },
        parts: partBuckets,
      },
    ],
    recordings,
  }
}

/** Three complete playable Christmas demo Songs (2 Finnish, 1 English) for `bun run demo:joulu`. */
export function jouluDemoSessions(): Session[] {
  return [
    buildDemoSession({
      song: '1',
      name: 'Jouluyön Kynttilä',
      lang: 'fi',
      mood: ['kynttilänvalo lumessa', 'nordic winter brass chorale'],
      mode: 'dorian',
      tempo: 76,
      sound: jouluBands[0],
      thought: 'Yö lepää kuusien yllä, ja yksi pieni kynttilä valaisee koko hangen.',
      choir: 'female, with child and male',
      singers: [
        { body: 'female', harmony: 0 },
        { body: 'child', harmony: -2 },
        { body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      chords: [
        { root: 0, beats: 4 },
        { root: 3, beats: 4 },
        { root: 5, beats: 4 },
        { root: 4, beats: 4 },
      ],
      pulseTone: 0.72,
      pulseDensity: 0.5,
      lines: [
        // Hil-jai-nen lu-mi sa-taa maa-han (9 syl)
        {
          part: 'verse',
          lyrics: 'Hiljainen lumi sataa maahan',
          lead: [[64, 1], [62, 0.5], [60, 0.5], [62, 1], [64, 1], [67, 1], [64, 1], [62, 1], [60, 2]],
        },
        // Kynt-ti-lä palaa ik-ku-nas-sa (9 syl -> kynt-ti-lä pa-laa ik-ku-nas-sa = 9)
        {
          part: 'verse',
          lyrics: 'Kynttilä palaa ikkunassa',
          lead: [[60, 1], [62, 0.5], [64, 0.5], [67, 1], [69, 1], [67, 1], [64, 1], [62, 1], [57, 2]],
        },
        // Jou-lu-yö on rau-hal-li-nen (9 syl in Chimera FI)
        {
          part: 'chorus',
          lyrics: 'Jouluyö on rauhallinen',
          lead: [[69, 1], [67, 0.5], [64, 0.5], [62, 1], [64, 1], [67, 1], [64, 1], [62, 1], [60, 2]],
          harmonies: [-3, -12],
        },
        // Täh-ti loistaa taivaalla nyt (8 syl -> täh-ti lois-taa tai-vaal-la nyt = 8)
        {
          part: 'chorus',
          lyrics: 'Tähti loistaa taivaalla nyt',
          lead: [[67, 1], [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [60, 1], [57, 2.5]],
          harmonies: [-3, -12],
        },
        // Läm-pö täyt-tää pie-nen tu-van (8 syl)
        {
          part: 'outro',
          lyrics: 'Lämpö täyttää pienen tuvan',
          lead: [[64, 1], [62, 1], [60, 1], [59, 1], [60, 1], [62, 1], [59, 1], [57, 3]],
          harmonies: [-3, -12],
        },
      ],
    }),
    buildDemoSession({
      song: '2',
      name: 'Revontulien Kellot',
      lang: 'fi',
      mood: ['revontulet tunturilla', 'finnish kantele winter lullaby'],
      mode: 'lydian',
      tempo: 82,
      sound: jouluBands[1],
      thought: 'Vihreä valo tanssii tunturin yllä kuin kanteleen hiljainen sointu.',
      choir: 'female, with child and male',
      singers: [
        { body: 'female', harmony: 0 },
        { body: 'child', harmony: -2 },
        { body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      chords: [
        { root: 0, beats: 4 },
        { root: 1, beats: 4 },
        { root: 4, beats: 4 },
        { root: 0, beats: 4 },
      ],
      pulseTone: 0.85,
      pulseDensity: 0.42,
      lines: [
        // Re-von-tu-let tans-si-vat yös-sä (9 syl)
        {
          part: 'verse',
          lyrics: 'Revontulet tanssivat yössä',
          lead: [[64, 1], [66, 0.5], [68, 0.5], [69, 1], [68, 1], [66, 1], [64, 1], [61, 1], [59, 2]],
        },
        // Pak-ka-nen soi kuu-si-kos-sa (8 syl)
        {
          part: 'verse',
          lyrics: 'Pakkanen soi kuusikossa',
          lead: [[61, 1], [64, 1], [66, 1], [68, 1], [69, 1], [68, 1], [66, 1], [64, 2]],
        },
        // Kel-lot kai-ku-vat kau-kaa (7 syl)
        {
          part: 'chorus',
          lyrics: 'Kellot kaikuvat kaukaa',
          lead: [[69, 1.5], [68, 0.5], [66, 1], [64, 1], [66, 1], [64, 1], [61, 2.5]],
          harmonies: [-4, -12],
        },
        // Jou-lu saa-puu tun-tu-ril-le (8 syl)
        {
          part: 'chorus',
          lyrics: 'Joulu saapuu tunturille',
          lead: [[68, 1], [66, 1], [64, 1], [61, 1], [64, 1], [66, 1], [64, 1], [57, 3]],
          harmonies: [-4, -12],
        },
      ],
    }),
    buildDemoSession({
      song: '3',
      name: 'Midnight Hearth & Glögi',
      lang: 'en',
      mood: ['glögi and crushed cardamom', 'cozy christmas jazz trio'],
      mode: 'ionian',
      tempo: 88,
      sound: jouluBands[3],
      thought: 'Cardamom rises from warm mugs while frost paints ferns across the glass.',
      choir: 'female, with child and male',
      singers: [
        { body: 'female', harmony: 0 },
        { body: 'child', harmony: -2 },
        { body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      chords: [
        { root: 0, beats: 4 },
        { root: 5, beats: 4 },
        { root: 3, beats: 4 },
        { root: 4, beats: 4 },
      ],
      pulseTone: 0.65,
      pulseDensity: 0.62,
      lines: [
        // Snow falls soft on win-ter pines (7 syl)
        {
          part: 'verse',
          lyrics: 'Snow falls soft on winter pines',
          lead: [[64, 1], [66, 1], [68, 1], [69, 1], [68, 1], [66, 1], [64, 2]],
        },
        // Can-dle light in ev-ry room (7 syl -> Can-dle-light in ev-ery room; use crisp unambiguous English words!)
        {
          part: 'verse',
          lyrics: 'Warm gold light in quiet rooms',
          lead: [[61, 1], [64, 1], [66, 1], [64, 1], [61, 1], [59, 1], [57, 2]],
        },
        // Sing the win-ter song to-night (7 syl)
        {
          part: 'chorus',
          lyrics: 'Sing the winter song tonight',
          lead: [[69, 1], [68, 1], [66, 1], [64, 1], [66, 1], [64, 1], [61, 2.5]],
          harmonies: [-4, -12],
        },
        // Bells ring clear through frost and snow (7 syl)
        {
          part: 'chorus',
          lyrics: 'Bells ring clear through frost and snow',
          lead: [[68, 1], [66, 1], [64, 1], [61, 1], [64, 1], [61, 1], [57, 3]],
          harmonies: [-4, -12],
        },
      ],
    }),
  ]
}
