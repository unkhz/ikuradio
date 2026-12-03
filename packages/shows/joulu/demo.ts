import type { Session, SessionLine, SessionRecording, SessionTake } from 'archive'
import {
  chordsHeard,
  composeGuide,
  degreeToMidi,
  harmonizeChoir,
  keyFor,
  modes,
  roaming,
  traditional,
  vocalRange,
  writeOverGuide,
  wrongness,
  type Key,
  type ModeName,
  type Progression,
  type Score,
  type Singer,
  type TimedSyllable,
} from 'melody'
import { jouluBands } from './world.js'

type DemoLineSpec = {
  part: 'verse' | 'chorus' | 'outro'
  lyrics: string
  /** Rhythmic duration (in beats) for each Finnish syllable; count MUST match Chimera FI syllables. */
  rhythm: readonly number[]
  /** Optional 0/1 Finnish stress overrides per syllable (defaults to word-initial stress). */
  stresses?: readonly number[]
  /** When true, the backing choir joins with voice-led chord harmonies via `harmonizeChoir`. */
  choir?: boolean
}

type DemoSongSpec = {
  song: string
  name: string
  lang: 'fi'
  mood: string[]
  mode: ModeName
  tempo: number
  sound: string
  thought: string
  singers: { id?: string; name?: string; body: Singer; harmony: number }[]
  choir: string
  droneTonic: number
  pulseTone: number
  pulseDensity: number
  progression?: Progression
  lines: readonly DemoLineSpec[]
}

/** Voice compass in scale degrees, matching `packages/studio/lib/written.ts`. */
function compassOf(key: Key, body: Singer): [number, number] {
  const [lowest, highest] = vocalRange[body]
  const inRange = Array.from({ length: 15 }, (_, k) => k - 5).filter((d) => {
    const midi = degreeToMidi(d, key)
    return midi >= lowest && midi <= highest
  })
  return [inRange[0] ?? -5, inRange.at(-1) ?? 9]
}

/** Builds TimedSyllables for one line starting at `offset` beats into its section. */
function timedSyllablesFor(line: DemoLineSpec, offset: number): TimedSyllable[] {
  const out: TimedSyllable[] = []
  let at = offset
  for (let i = 0; i < line.rhythm.length; i++) {
    const beats = line.rhythm[i]!
    const stress = line.stresses?.[i] ?? (i === 0 || at % 2 === 0 ? 1 : 0)
    out.push({
      at,
      beats,
      stress,
      begins: stress === 1,
      comma: false,
      lineEnd: i === line.rhythm.length - 1,
    })
    at += beats
  }
  return out
}

/**
 * Builds a playable, 100%-browser-synthesized Session composed through ikuradio's
 * real modern melody pipeline (`composeGuide` → `writeOverGuide` → `harmonizeChoir`),
 * with the accompaniment drone locked directly to each section's composed `guide.chords`.
 */
function buildDemoSession(spec: DemoSongSpec): Session {
  const beatSec = 60 / spec.tempo
  const scale = modes[spec.mode]
  const leadSinger = spec.singers[0]!
  const backingSingers = spec.singers.slice(1)
  const leadKey = keyFor(leadSinger.body, spec.mode)
  const frame = keyFor('female', spec.mode)
  const [low, high] = compassOf(leadKey, leadSinger.body)
  const semitones = (a: number, b: number) => Math.abs(degreeToMidi(a, leadKey) - degreeToMidi(b, leadKey))

  const voiceTimbres: Partial<SessionTake>[] = [
    { pressure: 9.2, tension: 0.54, breathiness: 0.14, brightness: 0.62, epilarynx: 0.24, vibratoRate: 5.5, drift: 3.0, body: { female: 0.94, child: 0.04 } },
    { pressure: 8.6, tension: 0.5, breathiness: 0.19, brightness: 0.48, epilarynx: 0.12, vibratoRate: 6.1, drift: 3.2, body: { female: 0.12, child: 0.88 } },
    { pressure: 9.4, tension: 0.56, breathiness: 0.13, brightness: 0.45, epilarynx: 0.16, vibratoRate: 5.1, drift: 3.1, body: { female: 0.06, child: 0.02 } },
  ]

  // Group consecutive lines of the same part into musical sections so each section gets its own TwoVoiceGuide.
  const sections: { part: DemoLineSpec['part']; lines: { line: DemoLineSpec; index: number }[] }[] = []
  for (const [index, line] of spec.lines.entries()) {
    const prev = sections.at(-1)
    if (prev && prev.part === line.part) prev.lines.push({ line, index })
    else sections.push({ part: line.part, lines: [{ line, index }] })
  }

  let cursor = 1.0
  let recCounter = 0
  const recordings: SessionRecording[] = []
  const partBuckets: { type: string; at: number; seconds: number; lines: SessionLine[] }[] = []
  const droneChords: { at: number; seconds: number; root: number; bass?: number }[] = []

  for (const [secIdx, section] of sections.entries()) {
    const sectionStart = cursor
    const lineOffsets: number[] = []
    const timedPerLine: TimedSyllable[][] = []
    let sectionBeats = 0
    for (const { line } of section.lines) {
      lineOffsets.push(sectionBeats)
      timedPerLine.push(timedSyllablesFor(line, sectionBeats))
      sectionBeats += line.rhythm.reduce((sum, b) => sum + b, 0)
    }

    const guide = composeGuide({
      syllables: timedPerLine.flat(),
      beats: sectionBeats,
      bpm: spec.tempo,
      mode: scale,
      ending: section.part === 'verse' ? 'half' : 'full',
      random: wrongness(`joulu-demo:guide:${spec.song}:${section.part}:${secIdx}`),
      progression: spec.progression ?? { ...roaming, temperature: 0.45 },
    })

    // Lock the accompaniment drone to the exact composed chord progression for this section
    for (const ch of guide.chords) {
      droneChords.push({
        at: Math.round((sectionStart + ch.at * beatSec) * 1000) / 1000,
        seconds: Math.round(ch.beats * beatSec * 1000) / 1000,
        root: ch.root,
        bass: ch.bass,
      })
    }

    // Write each line's lead melody over the two-voice guide using easy-listening ceilings (4 verse, 2 chorus)
    const ceiling = section.part === 'verse' ? 4 : 2
    let from: number | undefined
    const bucketLines: SessionLine[] = []

    for (const [i, { line, index }] of section.lines.entries()) {
      const lineAt = cursor
      const lineOffset = lineOffsets[i]!
      const totalBeats = line.rhythm.reduce((sum, b) => sum + b, 0)
      const t0 = 0.28
      const duration = t0 + totalBeats * beatSec + 0.65

      const degrees = writeOverGuide({
        syllables: timedPerLine[i]!,
        guide,
        low,
        high,
        random: wrongness(`joulu-demo:melody:${spec.song}:${index}`),
        semitones,
        from,
        closes: i === section.lines.length - 1,
        sprinkle: 1,
        pull: 1,
        ceiling,
        span: 0,
        travel: 0,
      })
      from = degrees.at(-1)

      const leadNotes: [number, number][] = line.rhythm.map((beats, k) => [degreeToMidi(degrees[k]!, leadKey), beats])
      const leadScore: Score = { bpm: spec.tempo, lyrics: line.lyrics, notes: leadNotes }
      const chords = chordsHeard(guide, scale, { offset: lineOffset, bpm: spec.tempo, lineBpm: spec.tempo })
      const voiceScores: Score[] =
        line.choir && backingSingers.length > 0
          ? [
              leadScore,
              ...harmonizeChoir({
                lead: leadScore,
                leadKey,
                frame,
                keyOf: (body) => keyFor(body, spec.mode),
                voices: backingSingers,
                harmony: traditional,
                random: wrongness(`joulu-demo:harmony:${spec.song}:${index}`),
                chords,
              }),
            ]
          : [leadScore]

      for (let v = 0; v < voiceScores.length; v++) {
        const notes: [number, number][] = voiceScores[v]!.notes.map(([m, b]) => [m, b])
        const timbre = voiceTimbres[v % voiceTimbres.length]!
        const take: SessionTake = {
          bpm: spec.tempo,
          lyrics: line.lyrics,
          notes,
          t0,
          vibrato: v === 0 ? 26 : 20,
          lang: spec.lang,
          ...timbre,
        }
        recordings.push({
          id: `joulu-demo-${spec.song}-v${v}-${++recCounter}`,
          kind: 'voice',
          voice: v,
          at: lineAt,
          seconds: duration,
          gain: v === 0 ? 1 : v === 1 ? 0.55 : 0.45,
          loudness: { lufs: v === 0 ? -15 : -19, peak: -3 },
          mix: { reverb: 0.38 },
          take,
        })
      }

      const chars = [...line.lyrics]
      const spanMs = Math.round(Math.max(0.5, totalBeats * beatSec - 0.2) * 1000)
      const stepMs = chars.length > 0 ? spanMs / chars.length : 0
      const typing = Array.from({ length: chars.length + 1 }, (_, idx) => Math.round(t0 * 1000 + idx * stepMs))
      bucketLines.push({ text: line.lyrics, at: lineAt, typing })

      cursor += duration
    }

    partBuckets.push({
      type: section.part,
      at: sectionStart,
      seconds: Math.round((cursor - sectionStart) * 1000) / 1000,
      lines: bucketLines,
    })
  }

  const totalSeconds = Math.round((cursor + 2.5) * 100) / 100

  // Pad intro/outro tonic chords so the warm drone breathes seamlessly from 0 to totalSeconds
  if (droneChords.length === 0 || droneChords[0]!.at > 0) {
    droneChords.unshift({ at: 0, seconds: droneChords[0]?.at ?? totalSeconds, root: 0 })
  }
  const lastChord = droneChords.at(-1)!
  const lastEnd = lastChord.at + lastChord.seconds
  if (lastEnd < totalSeconds) {
    droneChords.push({ at: Math.round(lastEnd * 1000) / 1000, seconds: Math.round((totalSeconds - lastEnd) * 1000) / 1000, root: 0 })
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
    lang: spec.lang,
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

/** Three complete playable Finnish Christmas demo Songs (Aeolian & Ionian) composed through ikuradio's two-voice guide engine. */
export function jouluDemoSessions(): Session[] {
  return [
    buildDemoSession({
      song: '1',
      name: 'Jouluyön Kynttilä',
      lang: 'fi',
      mood: ['kynttilänvalo lumessa', 'nordic winter brass chorale'],
      mode: 'aeolian',
      tempo: 76,
      sound: jouluBands[0],
      thought: 'Yö lepää kuusien yllä, ja yksi pieni kynttilä valaisee koko hangen.',
      choir: 'Kaita-02 Kanelivalo (female), with Luukku-01 Meripihka (child) and Honka-04 Kuusenkanto (male)',
      singers: [
        { id: 'kaita-02', name: 'Kaita-02 Kanelivalo', body: 'female', harmony: 0 },
        { id: 'luukku-01', name: 'Luukku-01 Meripihka', body: 'child', harmony: -2 },
        { id: 'honka-04', name: 'Honka-04 Kuusenkanto', body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      pulseTone: 0.72,
      pulseDensity: 0.5,
      lines: [
        // Hil-jai-nen lu-mi sa-taa maa-han (9 syl)
        { part: 'verse', lyrics: 'Hiljainen lumi sataa maahan', rhythm: [1, 0.5, 0.5, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 1, 0, 1, 0, 1, 0] },
        // Kynt-ti-lä pa-laa ik-ku-nas-sa (9 syl)
        { part: 'verse', lyrics: 'Kynttilä palaa ikkunassa', rhythm: [1, 0.5, 0.5, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 1, 0, 1, 0, 0, 0] },
        // Jou-lu-yö on rau-hal-li-nen (9 syl in Chimera FI)
        { part: 'chorus', lyrics: 'Jouluyö on rauhallinen', rhythm: [1, 0.5, 0.5, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 0, 1, 0, 0, 0, 0], choir: true },
        // Täh-ti lois-taa tai-vaal-la nyt (8 syl)
        { part: 'chorus', lyrics: 'Tähti loistaa taivaalla nyt', rhythm: [1, 1, 1, 1, 1, 1, 1, 2.5], stresses: [1, 0, 1, 0, 1, 0, 0, 1], choir: true },
        // Läm-pö täyt-tää pie-nen tu-van (8 syl)
        { part: 'outro', lyrics: 'Lämpö täyttää pienen tuvan', rhythm: [1, 1, 1, 1, 1, 1, 1, 3], stresses: [1, 0, 1, 0, 1, 0, 1, 0], choir: true },
      ],
    }),
    buildDemoSession({
      song: '2',
      name: 'Revontulien Kellot',
      lang: 'fi',
      mood: ['revontulet tunturilla', 'finnish kantele winter lullaby'],
      mode: 'ionian',
      tempo: 82,
      sound: jouluBands[1],
      thought: 'Vihreä valo tanssii tunturin yllä kuin kanteleen hiljainen sointu.',
      choir: 'Hila-05 Jääkukka (female), with Harju-06 Kelkkasointu (child) and Kello-09 Jousisylinteri (male)',
      singers: [
        { id: 'hila-05', name: 'Hila-05 Jääkukka', body: 'female', harmony: 0 },
        { id: 'harju-06', name: 'Harju-06 Kelkkasointu', body: 'child', harmony: -2 },
        { id: 'kello-09', name: 'Kello-09 Jousisylinteri', body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      pulseTone: 0.85,
      pulseDensity: 0.42,
      lines: [
        // Re-von-tu-let tans-si-vat yös-sä (9 syl)
        { part: 'verse', lyrics: 'Revontulet tanssivat yössä', rhythm: [1, 0.5, 0.5, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 0, 1, 0, 0, 1, 0] },
        // Pak-ka-nen soi kuu-si-kos-sa (8 syl)
        { part: 'verse', lyrics: 'Pakkanen soi kuusikossa', rhythm: [1, 1, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 1, 1, 0, 0, 0] },
        // Kel-lot kai-ku-vat kau-kaa (7 syl)
        { part: 'chorus', lyrics: 'Kellot kaikuvat kaukaa', rhythm: [1.5, 0.5, 1, 1, 1, 1, 2.5], stresses: [1, 0, 1, 0, 0, 1, 0], choir: true },
        // Jou-lu saa-puu tun-tu-ril-le (8 syl)
        { part: 'chorus', lyrics: 'Joulu saapuu tunturille', rhythm: [1, 1, 1, 1, 1, 1, 1, 3], stresses: [1, 0, 1, 0, 1, 0, 0, 0], choir: true },
      ],
    }),
    buildDemoSession({
      song: '3',
      name: 'Glögi ja Kynttilät',
      lang: 'fi',
      mood: ['glögi and crushed cardamom', 'cozy christmas jazz trio'],
      mode: 'ionian',
      tempo: 88,
      sound: jouluBands[3],
      thought: 'Kardemumma tuoksuu lämpimässä tuvassa kun pakkanen piirtää kukkia lasiin.',
      choir: 'Vaski-11 Kardemumma (female), with Jauho-03 Kuparikuono (child) and Reki-12 Punaviitta (male)',
      singers: [
        { id: 'vaski-11', name: 'Vaski-11 Kardemumma', body: 'female', harmony: 0 },
        { id: 'jauho-03', name: 'Jauho-03 Kuparikuono', body: 'child', harmony: -2 },
        { id: 'reki-12', name: 'Reki-12 Punaviitta', body: 'male', harmony: -4 },
      ],
      droneTonic: 45, // A2
      pulseTone: 0.65,
      pulseDensity: 0.62,
      lines: [
        // Lu-mi peit-tää kuu-si-puut (7 syl)
        { part: 'verse', lyrics: 'Lumi peittää kuusipuut', rhythm: [1, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 1, 0, 1, 0, 0] },
        // Kar-de-mum-ma tuok-suu taas (7 syl)
        { part: 'verse', lyrics: 'Kardemumma tuoksuu taas', rhythm: [1, 1, 1, 1, 1, 1, 2], stresses: [1, 0, 0, 0, 1, 0, 1] },
        // Lau-la jou-lun lau-lu nyt (7 syl)
        { part: 'chorus', lyrics: 'Laula joulun laulu nyt', rhythm: [1, 1, 1, 1, 1, 1, 2.5], stresses: [1, 0, 1, 0, 1, 0, 1], choir: true },
        // Kel-lot soi-vat lu-mes-sa (7 syl)
        { part: 'chorus', lyrics: 'Kellot soivat lumessa', rhythm: [1, 1, 1, 1, 1, 1, 3], stresses: [1, 0, 1, 0, 1, 0, 0], choir: true },
      ],
    }),
  ]
}
