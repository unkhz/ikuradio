// Hidden 2D dot-matrix "Radio View" — the eternal deep-space musical automaton
// behind the scientist's secret `iku` knob.
//
// Design ethos:
// - Strictly concrete 6 px round-dot phosphor geometry floating in front of the
//   living cosmic background (`#space`), complementing space just as the words
//   do in the Receiver view.
// - No 21st-century software dashboards or Earth tech jargon — every subsystem
//   is a physical, timeless mechanism of the quadrillion-year machine:
//     • Left bay:   The Throats — 1..8 glass vocal valves with breathing bellows,
//                   rising pitch filaments, and physical breaker switches.
//     • Center bay: The Mind (armillary dreaming vessel + Perspective prisms),
//                   hanging Tidal counterweights, the mathematically meshed
//                   Clockwork Pulse Train + notched Arrangement Cam-Wheel,
//                   the Two-Voice Guide resonant strings, and Shelf memory reels.
//     • Right bay:  The Instrument Engines (Band twin spools, Drone bellows,
//                   Drums striking hammer, Pulse ratchet, Bass pendulum,
//                   Whisper reed) and the coiled Hall & Echo vessel.
//     • Crown:      Acoustic relay lattice and Tactus broadcast spire.
//     • Girder:     Rolling 22-wheel nonillion counter, engraved observer plaque,
//                   and recessed lyric slit.
// - Direct interaction on the machine: hover any assembly to read its plaque;
//   click any vocal valve, instrument engine, or the Hall vessel to silence or
//   re-engage it live; Shift-click (or right-click) to isolate it in the void.

import { resolveSinger } from './roster.js'

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const TAU = Math.PI * 2
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const VOICE_COLORS = ['#ffb347', '#cfe6ff', '#5fd0b4', '#b89cff', '#ff9bb3', '#ffd9a0', '#7ad4ff', '#a3e89c']
const STAND_PAN = [0, -0.36, 0.36, -0.66, 0.66, -0.85, 0.85, 0]

/** Formats a MIDI pitch number into a crisp musical pitch label (`A3`, `C#4`). */
export function midiToNoteName(midi) {
  if (!Number.isFinite(midi) || midi <= 0) return '—'
  const rounded = Math.round(midi)
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12]
  const oct = Math.floor(rounded / 12) - 1
  return `${name}${oct}`
}

/**
 * Classifies a Session v1 `SessionRecording` into its physical machine engine
 * (`dj`, `spoken`, `bed`, `drone`, `pulse`, `drums`, `bass`, or `voice`).
 */
export function classifyRecordingKind(r) {
  if (!r) return 'voice'
  if (r.said) return 'dj'
  if (r.kind === 'spoken' || r.speech) return 'spoken'
  if (r.synth?.kind) return r.synth.kind
  if (r.kind === 'music' || r.kind === 'bed') return 'bed'
  if (r.kind === 'drone' || r.kind === 'pulse' || r.kind === 'drums' || r.kind === 'bass') return r.kind
  return 'voice'
}

/**
 * Pure breaker gain rule mirrored by `index.js` so unit tests verify silence /
 * isolation precedence across engines (`bed`, `drums`, `voice`, …) and
 * individual vocal valves (`voice:0..7`).
 */
export function computeStemGain(trackKey, voiceKey, { muted = [], soloed = [] } = {}) {
  const m = muted instanceof Set ? muted : new Set(muted)
  const s = soloed instanceof Set ? soloed : new Set(soloed)
  if (trackKey === 'dj') return m.has('dj') ? 0 : 1
  if (s.size > 0) {
    if (voiceKey && s.has(voiceKey)) return 1
    if (s.has(trackKey)) return voiceKey && m.has(voiceKey) ? 0 : 1
    return 0
  }
  if (m.has(trackKey)) return 0
  if (voiceKey && m.has(voiceKey)) return 0
  return 1
}

/**
 * Flattens every iteration's parts from a Session into absolute-timed segments
 * for the rotating Arrangement Cam-Wheel.
 */
export function extractTimelineParts(session) {
  if (!session?.iterations?.length) return []
  const out = []
  let idx = 0
  for (let i = 0; i < session.iterations.length; i++) {
    const it = session.iterations[i]
    const baseAt = Number(it.at) || 0
    for (const part of it.parts ?? []) {
      const start = Number.isFinite(part.at) ? part.at : baseAt
      const duration = Math.max(0.1, Number(part.seconds) || 0)
      out.push({
        id: idx++,
        iterationIndex: i + 1,
        iteration: it.iteration,
        type: part.type || 'part',
        start,
        end: start + duration,
        duration,
        tempo: part.tempo !== undefined ? part.tempo : session.tempo,
        mode: part.mode || session.mode,
        pattern: part.pattern && part.pattern !== 'free' ? part.pattern : undefined,
        motif: part.motif && part.motif !== 'free' ? part.motif : undefined,
        words: part.words,
        lines: (part.lines ?? []).map((l) => l.text).filter(Boolean),
      })
    }
  }
  return out
}

/**
 * Extracts timed pitch events, spoken spans, Two-Voice Guide motions, Shelf
 * spool counts, and engine traits from a Session once per Song.
 */
export function extractScoreEvents(session) {
  const voiceNotes = []
  const spokenSpans = []
  const guideNotes = []
  const trackBlocks = []
  const bedUseCount = new Map()
  const synthMeta = {}
  let minMidi = 48
  let maxMidi = 72

  if (!session) {
    return { voiceNotes, spokenSpans, guideNotes, trackBlocks, bedUseCount, synthMeta, minMidi, maxMidi }
  }

  for (const r of session.recordings ?? []) {
    if (!r) continue
    const kind = classifyRecordingKind(r)
    if (kind === 'bed' && r.id) {
      bedUseCount.set(r.id, (bedUseCount.get(r.id) ?? 0) + 1)
    }
    const at = Number(r.at) || 0
    const dur = Math.max(0.15, Number(r.seconds) || 0)
    const fade = Math.max(0, Number(r.fade) || 0)
    if (r.synth) synthMeta[kind] = r.synth

    trackBlocks.push({
      id: r.id,
      kind,
      voice: r.voice,
      at,
      end: at + dur,
      tailEnd: at + dur + fade,
      mix: r.mix,
      synth: r.synth,
      delivery: r.take?.delivery,
      whisper: Boolean(r.speech && (r.speech.breathiness ?? 0) >= 0.85),
    })

    if (r.speech || r.kind === 'spoken') {
      spokenSpans.push({
        at,
        end: at + dur,
        text: r.speech?.text || '',
        whisper: Boolean(r.speech && (r.speech.breathiness ?? 0) >= 0.85),
        kind: 'spoken',
      })
      continue
    }

    if (r.kind === 'voice' && r.take?.notes?.length) {
      const bpm = Number(r.take.bpm) || Number(session.tempo) || 84
      const secPerBeat = 60 / bpm
      const vIdx = r.voice ?? 0
      const isFlow = r.take.delivery === 'flow'
      let cursor = at + (Number(r.take.t0) || 0)
      const inflections = r.take.inflections ?? []
      let noteIdx = 0
      for (const [midi, beats] of r.take.notes) {
        const noteDur = Math.max(0.02, Number(beats) * secPerBeat)
        if (midi > 0) {
          if (midi < minMidi) minMidi = Math.floor(midi)
          if (midi > maxMidi) maxMidi = Math.ceil(midi)
          voiceNotes.push({
            voice: vIdx,
            midi,
            start: cursor,
            end: cursor + noteDur,
            inflection: inflections[noteIdx] || null,
            flow: isFlow,
          })
          noteIdx++
        }
        cursor += noteDur
      }
    }
  }

  for (const g of session.guides ?? []) {
    if (!g) continue
    const gAt = Number(g.at) || 0
    const addGuideVoice = (notes, bpm, role) => {
      if (!notes?.length) return
      const secPerBeat = 60 / (Number(bpm) || Number(session.tempo) || 84)
      let cursor = gAt
      for (const [midi, beats] of notes) {
        const d = Math.max(0.04, Number(beats) * secPerBeat)
        if (midi > 0) {
          if (midi < minMidi) minMidi = Math.floor(midi)
          if (midi > maxMidi) maxMidi = Math.ceil(midi)
          guideNotes.push({
            role,
            midi,
            start: cursor,
            end: cursor + d,
            progression: g.progression,
          })
        }
        cursor += d
      }
    }
    addGuideVoice(g.score?.notes, g.score?.bpm, 'upper')
    addGuideVoice(g.lower?.take?.notes, g.lower?.take?.bpm ?? g.score?.bpm, 'bass')
  }

  return {
    voiceNotes,
    spokenSpans,
    guideNotes,
    trackBlocks,
    bedUseCount,
    synthMeta,
    minMidi: clamp(minMidi - 2, 30, 56),
    maxMidi: clamp(maxMidi + 2, 66, 92),
  }
}

// =========================================================================
// MATHEMATICALLY COUPLED 2D COG TRAIN & NONILLION COUNTER KINEMATICS
// =========================================================================

export function buildCogTrain({
  module = 7.2,
  teethA = 20,
  teethB = 12,
  teethC = 16,
  originX = 640,
  originY = 178,
  beltSpan = 310,
} = {}) {
  const rA = (module * teethA) / 2
  const rB = (module * teethB) / 2
  const rC = (module * teethC) / 2
  const a = { x: originX, y: originY, r: rA, teeth: teethA }
  const b = { x: originX + rA + rB, y: originY, r: rB, teeth: teethB }
  const c = { x: b.x + beltSpan, y: originY, r: rC, teeth: teethC }

  const sinAlpha = clamp((rC - rB) / beltSpan, -0.95, 0.95)
  const alpha = Math.asin(sinAlpha)
  const topAngle = -Math.PI / 2 - alpha
  const botAngle = Math.PI / 2 + alpha
  const bTop = { x: b.x + Math.cos(topAngle) * rB, y: b.y + Math.sin(topAngle) * rB }
  const cTop = { x: c.x + Math.cos(topAngle) * rC, y: c.y + Math.sin(topAngle) * rC }
  const cBot = { x: c.x + Math.cos(botAngle) * rC, y: c.y + Math.sin(botAngle) * rC }
  const bBot = { x: b.x + Math.cos(botAngle) * rB, y: b.y + Math.sin(botAngle) * rB }

  const topLen = Math.hypot(cTop.x - bTop.x, cTop.y - bTop.y)
  const cArcSweep = botAngle - topAngle
  const cArcLen = cArcSweep * rC
  const botLen = Math.hypot(bBot.x - cBot.x, bBot.y - cBot.y)
  const bArcSweep = TAU - cArcSweep
  const bArcLen = bArcSweep * rB
  const perimeter = topLen + cArcLen + botLen + bArcLen

  return {
    module,
    a,
    b,
    c,
    belt: { topAngle, botAngle, bTop, cTop, cBot, bBot, topLen, cArcSweep, cArcLen, botLen, bArcSweep, bArcLen, perimeter },
  }
}

export function cogAnglesAt(train, thetaA) {
  const { a, b, c } = train
  const phaseB = Math.PI - Math.PI / b.teeth
  const thetaB = -thetaA * (a.teeth / b.teeth) + phaseB
  const thetaC = thetaB * (b.r / c.r)
  const beltTravel = (thetaB - phaseB) * b.r
  return { thetaA, thetaB, thetaC, beltTravel }
}

export function sampleBeltPoint(train, dist) {
  const { b, c, belt } = train
  const P = belt.perimeter
  let d = ((dist % P) + P) % P
  if (d < belt.topLen) {
    const t = d / belt.topLen
    return { x: belt.bTop.x + (belt.cTop.x - belt.bTop.x) * t, y: belt.bTop.y + (belt.cTop.y - belt.bTop.y) * t }
  }
  d -= belt.topLen
  if (d < belt.cArcLen) {
    const a = belt.topAngle + (d / belt.cArcLen) * belt.cArcSweep
    return { x: c.x + Math.cos(a) * c.r, y: c.y + Math.sin(a) * c.r }
  }
  d -= belt.cArcLen
  if (d < belt.botLen) {
    const t = d / belt.botLen
    return { x: belt.cBot.x + (belt.bBot.x - belt.cBot.x) * t, y: belt.cBot.y + (belt.bBot.y - belt.cBot.y) * t }
  }
  d -= belt.botLen
  const a = belt.botAngle + (d / belt.bArcLen) * belt.bArcSweep
  return { x: b.x + Math.cos(a) * b.r, y: b.y + Math.sin(a) * b.r }
}

export function counterWheelsOf(iterationStr, width = 22) {
  const clean = String(iterationStr ?? '0').replace(/\D/g, '') || '0'
  const trimmed = clean.replace(/^0+/, '') || '0'
  const padded = trimmed.padStart(width, '0').slice(-width)
  const firstLit = Math.max(0, width - trimmed.length)
  return [...padded].map((ch, idx) => ({
    digit: Number(ch),
    lit: idx >= firstLit && trimmed !== '0',
  }))
}

export function stepRollingDigit(current, target, dt, speed = 7.5) {
  let diff = ((target - current) % 10 + 10) % 10
  if (diff > 5) diff -= 10
  if (Math.abs(diff) < 0.004) return target
  const step = diff * Math.min(1, dt * speed)
  return ((current + step) % 10 + 10) % 10
}

/** Hit-tests pointer `(x, y)` against registered interactive machine zones (topmost first). */
export function hitTestZone(zones, x, y) {
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i]
    if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z
  }
  return null
}

// =========================================================================
// STYLESHEET — TRANSLUCENT SPACE VEIL + LOWER MECHANICAL GIRDER
// =========================================================================

const RADIO_STYLES = `
#radio-stage {
  position: fixed;
  inset: 0;
  z-index: 3;
  /* Translucent cosmic veil so the living space nebula breathes behind the dot-matrix apparatus */
  background: radial-gradient(ellipse at 50% 42%, rgba(5, 7, 11, 0.42) 0%, rgba(5, 7, 11, 0.72) 66%, rgba(4, 6, 10, 0.88) 100%);
  overflow: hidden;
  user-select: none;
  font-family: 'Doto', ui-monospace, Menlo, Consolas, monospace;
  font-weight: 700;
  font-variation-settings: 'ROND' 100;
}
#radio-stage[hidden] {
  display: none !important;
}
body.radio-view #panel,
body.radio-view #iku-knob,
body.radio-view #knob {
  z-index: 6;
}
body.radio-view #output,
body.radio-view #status:not(:has(.carry)),
body.radio-view #offered {
  opacity: 0 !important;
  pointer-events: none !important;
}
body.radio-view #status:has(.carry) {
  position: fixed;
  left: 0;
  right: 0;
  top: 0.7rem;
  z-index: 6;
  text-align: center;
}
#radio-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
#radio-canvas.interactive {
  cursor: pointer;
}

/* Lower mechanical girder: nonillion drum, observer plaque + word slit, station stamp */
#radio-girder {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  padding: 0.45rem clamp(1.4rem, 3.6vw, 4.2rem) calc(0.7rem + env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) minmax(0, auto);
  align-items: end;
  gap: clamp(0.65rem, 1.5vw, 1.3rem);
  pointer-events: none;
}

#radio-counter-col {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  align-items: flex-start;
  pointer-events: auto;
}
#radio-counter {
  padding: 0.38rem 0.58rem 0.42rem;
  background: rgba(5, 8, 12, 0.9);
  border: 2px dotted #2a3c4b;
  border-radius: 0.4rem;
  box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.95);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
#radio-counter .rc-head {
  display: flex;
  justify-content: space-between;
  gap: 0.8rem;
  font-size: 0.6rem;
  letter-spacing: 0.12em;
  color: #5b7280;
  text-transform: uppercase;
}
#radio-counter .rc-head strong {
  color: var(--weather, #8a9a94);
}
#radio-counter .rc-wheels {
  display: flex;
  gap: 2px;
}
#radio-counter .rc-wheel {
  position: relative;
  width: clamp(10px, 0.86vw, 15px);
  height: clamp(20px, 1.65vw, 30px);
  overflow: hidden;
  border-radius: 2px;
  background: linear-gradient(180deg, #06090e 0%, #101720 50%, #06090e 100%);
  border: 1px solid #1b2630;
}
#radio-counter .rc-wheel.lit {
  background: linear-gradient(180deg, #191005 0%, #2a1b08 50%, #140d04 100%);
  border-color: rgba(255, 179, 71, 0.58);
}
#radio-counter .rc-strip {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  will-change: transform;
}
#radio-counter .rc-glyph {
  height: 100%;
  flex: 0 0 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(0.68rem, 0.88vw, 0.96rem);
  color: #1f2b35;
  line-height: 1;
}
#radio-counter .rc-wheel.lit .rc-glyph {
  color: var(--glow, #ffb347);
  text-shadow: 0 0 9px rgba(255, 179, 71, 0.72);
}

#radio-restore {
  font: inherit;
  font-size: 0.64rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 0.2rem 0.55rem;
  border-radius: 0.3rem;
  border: 1px solid var(--glow, #ffb347);
  background: rgba(26, 18, 8, 0.92);
  color: var(--glow, #ffb347);
  cursor: pointer;
}
#radio-restore:hover {
  background: rgba(54, 34, 12, 0.95);
  color: var(--words, #fff);
}
#radio-restore[hidden] {
  display: none !important;
}

#radio-center-col {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  min-width: 0;
}

/* Engraved observer plaque above the lyric slit */
#radio-plaque {
  padding: 0.28rem 0.72rem;
  background: rgba(5, 9, 14, 0.9);
  border: 1px dotted #354b5d;
  border-radius: 0.35rem;
  font-size: clamp(0.64rem, 0.76vw, 0.78rem);
  line-height: 1.34;
  color: var(--weather, #8a9a94);
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 1.6rem;
  transition: border-color 0.18s;
}
#radio-plaque.lit {
  border-color: rgba(255, 179, 71, 0.72);
  color: var(--chorus, #cfe6ff);
}
#radio-plaque.lit .rp-hint {
  display: none;
}
#radio-plaque .rp-text {
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
#radio-plaque strong {
  color: var(--glow, #ffb347);
  margin-right: 0.45rem;
  letter-spacing: 0.06em;
}
#radio-plaque .rp-hint {
  flex-shrink: 0;
  font-size: 0.58rem;
  color: var(--edge, #5d6b66);
  letter-spacing: 0.05em;
}

#radio-slit {
  position: relative;
  height: clamp(3.6rem, 5.1vw, 5.1rem);
  padding: 0.42rem 0.9rem 0.42rem 1.25rem;
  background:
    radial-gradient(circle, rgba(20, 31, 42, 0.55) 0 1px, transparent 1.45px) 0 0 / 6px 6px,
    rgba(4, 7, 11, 0.92);
  border: 2px dotted #2c3e4d;
  border-radius: 0.4rem;
  box-shadow: inset 0 0 22px rgba(0, 0, 0, 0.92);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.16rem;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(rgba(0, 0, 0, 0.35), #000 38%);
  mask-image: linear-gradient(rgba(0, 0, 0, 0.35), #000 38%);
}
#radio-slit::before {
  content: '';
  position: absolute;
  left: 0.42rem;
  top: 0.45rem;
  bottom: 0.45rem;
  width: 6px;
  background: radial-gradient(circle, #3f6385 0 1.5px, transparent 2px) 0 0 / 6px 6px repeat-y;
}
#radio-slit .slit-line {
  font-size: clamp(0.8rem, 1.05vw, 1.12rem);
  line-height: 1.25;
  color: var(--chorus, #cfe6ff);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#radio-slit .slit-line.older {
  font-size: clamp(0.7rem, 0.88vw, 0.92rem);
  opacity: 0.52;
}
#radio-slit .slit-line.spoken {
  color: #ffd9a0;
}
#radio-slit .slit-line.dj {
  color: var(--glow, #ffb347);
}
#radio-slit .slit-line.bridge {
  color: var(--weather, #8a9a94);
  opacity: 0.6;
}
#radio-slit .slit-cursor {
  display: inline-block;
  width: 0.5em;
  height: 0.9em;
  vertical-align: -0.1em;
  margin-left: 0.15em;
  border-radius: 2px;
  background: var(--glow, #ffb347);
  box-shadow: 0 0 10px rgba(255, 179, 71, 0.75);
}

#radio-stamp-col {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.3rem;
  pointer-events: auto;
}
#radio-stamp {
  text-align: right;
  font-size: clamp(0.62rem, 0.74vw, 0.78rem);
  line-height: 1.4;
  color: #5b7280;
  letter-spacing: 0.06em;
  white-space: nowrap;
}
#radio-stamp .rs-name {
  color: var(--chorus, #cfe6ff);
  font-size: clamp(0.74rem, 0.88vw, 0.92rem);
}
#radio-stamp .rs-meta {
  color: var(--glow, #ffb347);
}
#radio-exit {
  font: inherit;
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  padding: 0.16rem 0.5rem;
  border-radius: 0.28rem;
  border: 1px dotted #324657;
  background: rgba(6, 10, 15, 0.88);
  color: var(--weather, #8a9a94);
  cursor: pointer;
}
#radio-exit:hover {
  border-color: var(--glow, #ffb347);
  color: var(--words, #fff);
}

@media (max-width: 960px) {
  #radio-girder {
    grid-template-columns: 1fr;
    gap: 0.4rem;
    padding: 0.4rem 0.8rem calc(0.6rem + env(safe-area-inset-bottom));
  }
  #radio-stamp-col {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    width: 100%;
  }
  #radio-stamp {
    text-align: left;
  }
  #radio-plaque .rp-hint {
    display: none;
  }
}
`

const WHEEL_COUNT = 22
const ENGINE_DEFS = [
  { key: 'bed', name: 'the band', role: 'twin-spool accompaniment loom', color: '#cfe6ff' },
  { key: 'drone', name: 'the drone', role: 'slow breathing bellows vessel', color: '#5fd0b4' },
  { key: 'drums', name: 'the drums', role: 'taut membrane & striking hammer', color: '#ffb347' },
  { key: 'pulse', name: 'the pulse', role: 'clockwork subdivision ratchet', color: '#7ad4ff' },
  { key: 'bass', name: 'the bass', role: 'heavy resonant pendulum beam', color: '#b89cff' },
  { key: 'spoken', name: 'the whisper', role: 'delicate spoken & whispered reed', color: '#ffd9a0' },
]

/** Deterministic seeded pseudo-random helper for the Mind's star sparks. */
function hash01(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/**
 * Mounts the hidden 2D dot-matrix eternal automaton Radio View.
 * Keeps zero canvas/animation work running until opened from behind `iku`.
 */
export function createRadioView({ getState, getAudioLevels, getWords, stems, onToggle }) {
  if (!document.getElementById('radio-view-style')) {
    const style = document.createElement('style')
    style.id = 'radio-view-style'
    style.textContent = RADIO_STYLES
    document.head.appendChild(style)
  }

  const stage = document.createElement('div')
  stage.id = 'radio-stage'
  stage.hidden = true
  stage.setAttribute('data-nosnippet', '')
  stage.setAttribute('aria-label', 'The eternal apparatus')

  const canvas = document.createElement('canvas')
  canvas.id = 'radio-canvas'

  const girder = document.createElement('div')
  girder.id = 'radio-girder'

  // Left: rolling 22-wheel nonillion counter + restore-all switch
  const counterCol = document.createElement('div')
  counterCol.id = 'radio-counter-col'
  const restoreBtn = document.createElement('button')
  restoreBtn.id = 'radio-restore'
  restoreBtn.type = 'button'
  restoreBtn.textContent = 'restore all switches'
  restoreBtn.hidden = true
  restoreBtn.addEventListener('click', () => stems?.reset?.())

  const counterEl = document.createElement('div')
  counterEl.id = 'radio-counter'
  const counterHead = document.createElement('div')
  counterHead.className = 'rc-head'
  const counterLabel = document.createElement('span')
  counterLabel.textContent = 'iteration'
  const counterSong = document.createElement('span')
  counterSong.innerHTML = 'song <strong>—</strong>'
  counterHead.append(counterLabel, counterSong)
  const wheelsWrap = document.createElement('div')
  wheelsWrap.className = 'rc-wheels'
  const wheelNodes = []
  const rollPos = new Float64Array(WHEEL_COUNT)
  for (let i = 0; i < WHEEL_COUNT; i++) {
    const cell = document.createElement('span')
    cell.className = 'rc-wheel'
    const strip = document.createElement('span')
    strip.className = 'rc-strip'
    for (let d = 0; d <= 10; d++) {
      const g = document.createElement('span')
      g.className = 'rc-glyph'
      g.textContent = String(d % 10)
      strip.appendChild(g)
    }
    cell.appendChild(strip)
    wheelsWrap.appendChild(cell)
    wheelNodes.push({ cell, strip })
  }
  counterEl.append(counterHead, wheelsWrap)
  counterCol.append(restoreBtn, counterEl)

  // Center: engraved observer plaque + recessed word slit
  const centerCol = document.createElement('div')
  centerCol.id = 'radio-center-col'
  const plaqueEl = document.createElement('div')
  plaqueEl.id = 'radio-plaque'
  const plaqueText = document.createElement('span')
  plaqueText.className = 'rp-text'
  const plaqueHint = document.createElement('span')
  plaqueHint.className = 'rp-hint'
  plaqueHint.textContent = 'click valve or engine to silence · shift-click to isolate'
  plaqueEl.append(plaqueText, plaqueHint)

  const slitEl = document.createElement('div')
  slitEl.id = 'radio-slit'
  centerCol.append(plaqueEl, slitEl)

  // Right: quiet station stamp + exit latch
  const stampCol = document.createElement('div')
  stampCol.id = 'radio-stamp-col'
  const stampEl = document.createElement('div')
  stampEl.id = 'radio-stamp'
  const stampName = document.createElement('div')
  stampName.className = 'rs-name'
  const stampMeta = document.createElement('div')
  stampMeta.className = 'rs-meta'
  const stampFoot = document.createElement('div')
  stampFoot.textContent = 'ikurad.io · apparatus'
  stampEl.append(stampName, stampMeta, stampFoot)

  const exitBtn = document.createElement('button')
  exitBtn.id = 'radio-exit'
  exitBtn.type = 'button'
  exitBtn.textContent = '× close'
  exitBtn.addEventListener('click', () => setActive(false))
  stampCol.append(stampEl, exitBtn)

  girder.append(counterCol, centerCol, stampCol)
  stage.append(canvas, girder)
  document.body.appendChild(stage)

  // Offscreen light-field canvas at 1/2 scale (3 px offscreen = 6 px dot cell on screen)
  const off = document.createElement('canvas')
  const offCtx = off.getContext('2d', { willReadFrequently: true })
  const outCtx = canvas.getContext('2d')

  let active = false
  let rafId = 0
  let lastTs = 0
  let lastDrawTs = 0
  let elapsed = 0
  let thetaA = 0
  let beatPhase = 0
  let smoothVoice = 0
  let smoothMusic = 0
  const smoothBands = new Float32Array(8)
  const smoothValvePitch = new Float64Array(8).fill(0.45)
  const smoothValveEnergy = new Float64Array(8).fill(0.1)
  const smoothWeightPos = new Float64Array(5).fill(0.5)

  let cachedSongKey = ''
  let cachedParts = []
  let cachedScore = extractScoreEvents(null)
  let cachedSingers = []
  let lastWordSig = ''
  let lastCounterSong = ''
  let lastPlaqueSig = ''

  // Interactive hit zones (screen CSS pixels) rebuilt each frame
  let hitZones = []
  let hoveredId = null
  let pointer = { x: -1, y: -1, inside: false }

  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false

  function syncRestoreBtn() {
    const hasOverride = stems?.get?.()?.hasOverride ?? false
    restoreBtn.hidden = !hasOverride
  }
  stems?.subscribe?.(syncRestoreBtn)

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = e.clientX - rect.left
    pointer.y = e.clientY - rect.top
    pointer.inside = true
    const hit = hitTestZone(hitZones, pointer.x, pointer.y)
    hoveredId = hit ? hit.id : null
    canvas.classList.toggle('interactive', Boolean(hit?.action))
  }

  function onPointerLeave() {
    pointer.inside = false
    hoveredId = null
    canvas.classList.remove('interactive')
  }

  function onCanvasClick(e) {
    const rect = canvas.getBoundingClientRect()
    const hit = hitTestZone(hitZones, e.clientX - rect.left, e.clientY - rect.top)
    if (!hit?.action) return
    e.preventDefault()
    if (hit.action.type === 'spaceFx') {
      stems?.toggleSpaceFx?.()
    } else if (hit.action.type === 'stem') {
      if (e.shiftKey) stems?.toggleSolo?.(hit.action.key)
      else stems?.toggleMute?.(hit.action.key)
    }
    syncRestoreBtn()
  }

  function onCanvasContextMenu(e) {
    const rect = canvas.getBoundingClientRect()
    const hit = hitTestZone(hitZones, e.clientX - rect.left, e.clientY - rect.top)
    if (!hit?.action || hit.action.type !== 'stem') return
    e.preventDefault()
    stems?.toggleSolo?.(hit.action.key)
    syncRestoreBtn()
  }

  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('click', onCanvasClick)
  canvas.addEventListener('contextmenu', onCanvasContextMenu)

  function resize() {
    const w = Math.max(320, Math.floor(window.innerWidth))
    const h = Math.max(240, Math.floor(window.innerHeight))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      off.width = Math.max(160, Math.floor(w / 2))
      off.height = Math.max(120, Math.floor(h / 2))
    }
  }

  function ensureSongCache(state) {
    const session = state?.session
    const key = session ? `${session.song}:${session.name || ''}:${session.seconds}` : ''
    if (key === cachedSongKey) return
    cachedSongKey = key
    if (!session) {
      cachedParts = []
      cachedScore = extractScoreEvents(null)
      cachedSingers = []
      return
    }
    cachedParts = extractTimelineParts(session)
    cachedScore = extractScoreEvents(session)
    cachedSingers = (session.singers ?? []).slice(0, 8).map((entry, idx) => {
      const profile = resolveSinger(entry)
      return {
        index: idx,
        name: entry.name || profile.name,
        body: entry.body || profile.body,
        role: idx === 0 ? 'lead' : 'harmony',
        pan: STAND_PAN[idx] ?? 0,
        archetype: profile.archetype,
        backstory: profile.backstory,
        color: VOICE_COLORS[idx % VOICE_COLORS.length],
      }
    })
  }

  // ── 2D STRUCTURAL & MECHANICAL DRAWING PRIMITIVES (OFFSCREEN 1/2 SCALE) ──

  function drawTruss2D(g, x1, y1, x2, y2, thickness, color, braceColor, bays) {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const nx = (-dy / len) * (thickness / 2)
    const ny = (dx / len) * (thickness / 2)
    g.strokeStyle = color
    g.lineWidth = 2.1
    g.beginPath()
    g.moveTo(x1 + nx, y1 + ny)
    g.lineTo(x2 + nx, y2 + ny)
    g.moveTo(x1 - nx, y1 - ny)
    g.lineTo(x2 - nx, y2 - ny)
    g.stroke()

    g.strokeStyle = braceColor
    g.lineWidth = 1.4
    g.beginPath()
    for (let i = 0; i < bays; i++) {
      const t0 = i / bays
      const t1 = (i + 1) / bays
      const ax = x1 + dx * t0
      const ay = y1 + dy * t0
      const bx = x1 + dx * t1
      const by = y1 + dy * t1
      g.moveTo(ax + nx, ay + ny)
      g.lineTo(ax - nx, ay - ny)
      if (i % 2 === 0) {
        g.moveTo(ax - nx, ay - ny)
        g.lineTo(bx + nx, by + ny)
      } else {
        g.moveTo(ax + nx, ay + ny)
        g.lineTo(bx - nx, by - ny)
      }
    }
    g.stroke()
  }

  function drawGear2D(g, gear, angle, mod, rimColor, hubColor, hovered = false) {
    const { x, y, r, teeth } = gear
    const rOut = r + mod * 0.9
    const rRoot = Math.max(4, r - mod * 1.1)
    const rInner = Math.max(3, rRoot * 0.72)

    g.save()
    g.translate(x, y)
    g.rotate(angle)

    // Gear silhouette with exact involute-style flat teeth
    g.beginPath()
    const step = TAU / teeth
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step
      const a1 = a0 + step * 0.16
      const a2 = a0 + step * 0.34
      const a3 = a0 + step * 0.52
      const a4 = a0 + step * 0.72
      if (i === 0) g.moveTo(Math.cos(a0 - step * 0.18) * rRoot, Math.sin(a0 - step * 0.18) * rRoot)
      g.lineTo(Math.cos(a0 - step * 0.16) * rOut, Math.sin(a0 - step * 0.16) * rOut)
      g.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut)
      g.lineTo(Math.cos(a2) * rRoot, Math.sin(a2) * rRoot)
      g.lineTo(Math.cos(a3) * rRoot, Math.sin(a3) * rRoot)
      g.lineTo(Math.cos(a4) * rRoot, Math.sin(a4) * rRoot)
    }
    g.closePath()
    g.fillStyle = hovered ? 'rgba(42, 60, 74, 0.9)' : 'rgba(18, 28, 38, 0.92)'
    g.fill()
    g.strokeStyle = hovered ? '#ffb347' : rimColor
    g.lineWidth = 2.0
    g.stroke()

    // Cutout spokes
    g.fillStyle = '#070b10'
    g.beginPath()
    g.arc(0, 0, rInner, 0, TAU)
    g.fill()
    g.strokeStyle = rimColor
    g.lineWidth = 2.2
    const spokes = teeth >= 18 ? 6 : 5
    for (let s = 0; s < spokes; s++) {
      const sa = (s / spokes) * TAU
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(Math.cos(sa) * rInner, Math.sin(sa) * rInner)
      g.stroke()
    }

    // Glowing hub
    g.fillStyle = hubColor
    g.shadowColor = hubColor
    g.shadowBlur = 8
    g.beginPath()
    g.arc(0, 0, Math.max(3.2, r * 0.18), 0, TAU)
    g.fill()
    g.shadowBlur = 0
    g.restore()
  }

  /** Draws a glowing conduit pipe with traveling phosphor beads when active. */
  function drawConduit(g, points, color, activeFlow, phase) {
    if (points.length < 2) return
    g.strokeStyle = activeFlow ? 'rgba(84, 114, 138, 0.72)' : 'rgba(38, 52, 64, 0.55)'
    g.lineWidth = 2.0
    g.beginPath()
    g.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1])
    g.stroke()

    if (!activeFlow) return
    // Compute total length & drop luminous signal beads along the pipe
    let total = 0
    const segs = []
    for (let i = 1; i < points.length; i++) {
      const len = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
      segs.push({ x1: points[i - 1][0], y1: points[i - 1][1], x2: points[i][0], y2: points[i][1], len })
      total += len
    }
    if (total < 12) return
    const beads = Math.max(2, Math.floor(total / 42))
    g.fillStyle = color
    g.shadowColor = color
    g.shadowBlur = 6
    for (let b = 0; b < beads; b++) {
      let d = (((b / beads) + phase) % 1) * total
      for (const s of segs) {
        if (d <= s.len) {
          const u = s.len ? d / s.len : 0
          g.beginPath()
          g.arc(s.x1 + (s.x2 - s.x1) * u, s.y1 + (s.y2 - s.y1) * u, 2.2, 0, TAU)
          g.fill()
          break
        }
        d -= s.len
      }
    }
    g.shadowBlur = 0
  }

  /** Draws a physical breaker indicator pill (green/amber engaged, dark-red silenced, bright ring isolated). */
  function drawBreaker(g, cx, cy, audible, muted, soloed, color) {
    g.fillStyle = '#0a1016'
    g.fillRect(cx - 8, cy - 3.5, 16, 7)
    g.strokeStyle = soloed ? '#ffb347' : muted ? '#a84242' : '#3a5063'
    g.lineWidth = 1.4
    g.strokeRect(cx - 8, cy - 3.5, 16, 7)

    const knobX = audible ? cx + 3.5 : cx - 3.5
    const knobCol = soloed ? '#ffe49e' : muted ? '#ff5d5d' : audible ? color : '#3c4c59'
    g.fillStyle = knobCol
    if (audible || soloed) {
      g.shadowColor = knobCol
      g.shadowBlur = 6
    }
    g.beginPath()
    g.arc(knobX, cy, 2.6, 0, TAU)
    g.fill()
    g.shadowBlur = 0
  }

  // ── LIVE SESSION TELEMETRY READERS ───────────────────────────────────────

  function readActiveValves(state) {
    const t = state?.t ?? 0
    const list = cachedSingers.length
      ? cachedSingers
      : [
          { index: 0, name: 'Throat I', body: 'female', role: 'lead', archetype: 'lead throat', backstory: 'Awaiting the next Song.', color: '#ffb347' },
          { index: 1, name: 'Throat II', body: 'male', role: 'harmony', archetype: 'harmony throat', backstory: 'Awaiting the next Song.', color: '#cfe6ff' },
          { index: 2, name: 'Throat III', body: 'child', role: 'harmony', archetype: 'harmony throat', backstory: 'Awaiting the next Song.', color: '#5fd0b4' },
        ]

    const noteByVoice = new Map()
    for (const n of cachedScore.voiceNotes) {
      if (t >= n.start && t <= n.end) noteByVoice.set(n.voice, n)
    }

    return list.map((s) => {
      const note = noteByVoice.get(s.index)
      const singing = Boolean(note && state?.playing)
      const normPitch = note
        ? clamp((note.midi - cachedScore.minMidi) / Math.max(12, cachedScore.maxMidi - cachedScore.minMidi), 0.1, 0.94)
        : clamp(0.55 - s.index * 0.06, 0.16, 0.85)
      return { ...s, singing, note, normPitch }
    })
  }

  function readTideWeights(state) {
    const tides = state?.iteration?.tides ?? state?.session?.iterations?.[0]?.tides ?? []
    const vals = []
    for (const td of tides) {
      if (!td || td.phase === 'resting' || !Number.isFinite(td.value)) continue
      let s
      if (td.slug === 'verse-ceiling') s = clamp((5 - td.value) / 3, 0, 1)
      else if (td.slug === 'chorus-ceiling') s = clamp((3 - td.value) / 3, 0, 1)
      else if (td.value >= 0 && td.value <= 1) s = td.value
      else continue
      if (s >= 0.18) vals.push({ slug: td.slug, s, phase: td.phase, through: td.through, value: td.value })
    }
    vals.sort((a, b) => b.s - a.s)
    const picked = vals.slice(0, 5)
    while (picked.length < 4) {
      picked.push({ slug: 'quiet tide', s: 0.34 + picked.length * 0.11, phase: 'holding', resting: true })
    }
    return picked
  }

  // ── MAIN FRAME RENDERER + DOT-MATRIX PHOSPHOR QUANTIZATION ───────────────

  function drawFrame(state, audio, dt) {
    ensureSongCache(state)

    const W = off.width
    const H = off.height
    const g = offCtx
    const scaleX = canvas.width / W
    const scaleY = canvas.height / H
    const zones = []
    const etchings = []

    const addEtch = (text, ox, oy, align = 'center', color = 'rgba(138, 154, 148, 0.52)') => {
      etchings.push({ text, x: ox * scaleX, y: oy * scaleY, align, color })
    }

    const addZone = (id, ox, oy, ow, oh, plaque, action = null) => {
      zones.push({
        id,
        x: ox * scaleX,
        y: oy * scaleY,
        w: ow * scaleX,
        h: oh * scaleY,
        plaque,
        action,
      })
    }

    const session = state?.session
    const t = state?.t ?? 0
    const playing = Boolean(state?.playing)
    const motion = reducedMotion() ? 0 : 1
    elapsed += dt * motion

    // Smooth audio levels & 8-band spectrum
    const rawVoice = audio?.voice ?? 0
    const rawMusic = audio?.music ?? 0
    const attack = Math.min(1, dt * 16)
    const release = Math.min(1, dt * 6)
    smoothVoice += (rawVoice - smoothVoice) * (rawVoice > smoothVoice ? attack : release)
    smoothMusic += (rawMusic - smoothMusic) * (rawMusic > smoothMusic ? attack : release)
    const bands = audio?.bands
    for (let i = 0; i < 8; i++) {
      const v = bands ? bands[i] ?? 0 : 0
      smoothBands[i] += (v - smoothBands[i]) * (v > smoothBands[i] ? attack : release)
    }

    // Stem switcher state
    const stemState = stems?.get?.() ?? { muted: [], soloed: [], spaceFxOn: true, hasOverride: false }
    const mutedSet = new Set(stemState.muted)
    const soloSet = new Set(stemState.soloed)
    const isAudible = (trackKey, voiceKey) => (stems ? stems.isAudible(trackKey, voiceKey) : true)

    // Active engines right now
    const presentKinds = new Set(cachedScore.trackBlocks.map((b) => b.kind))
    const soundingKinds = new Set()
    let hasActiveReverb = false
    let hasActiveEcho = false
    for (const b of cachedScore.trackBlocks) {
      if (playing && t >= b.at - 0.05 && t <= b.tailEnd) {
        soundingKinds.add(b.kind)
        if (b.mix?.reverb) hasActiveReverb = true
        if (b.mix?.echo) hasActiveEcho = true
      }
    }

    // Advance mathematically locked cog train at exact live tempo
    const partTempo = state?.part?.tempo !== undefined ? state.part.tempo : session?.tempo
    const isSilent = state?.part?.type === 'silence' || !playing
    const bpm = isSilent || partTempo === null ? 0 : Number(partTempo) || 0
    const teethA = 20
    if (bpm > 0 && motion > 0) {
      const bps = bpm / 60
      beatPhase = (beatPhase + dt * bps) % 1
      thetaA += dt * (TAU / teethA) * bps
    }
    const beatPulse = bpm > 0 ? Math.exp(-beatPhase * 5.2) : 0
    const flowPhase = (elapsed * (bpm > 0 ? bpm / 150 : 0.25)) % 1

    // Clear offscreen light field to transparent/black (zero luminance cells stay transparent over #space!)
    g.clearRect(0, 0, W, H)

    // Structural gantry coordinates
    const padX = Math.max(14, Math.round(W * 0.024))
    const topY = Math.max(16, Math.round(H * 0.056))
    const botY = Math.round(H * 0.818)
    const shaftY = Math.round(H * 0.175)
    const leftDivX = Math.round(W * 0.285)
    const rightDivX = Math.round(W * 0.655)

    // ── OUTER GANTRY TRUSSES & BAY STANCHIONS ─────────────────────────────
    drawTruss2D(g, 0, topY, W, topY, 16, '#395166', '#21303d', 30)
    drawTruss2D(g, 0, botY, W, botY, 18, '#395166', '#21303d', 30)
    drawTruss2D(g, padX, topY, padX, H, 14, '#324759', '#1c2935', 16)
    drawTruss2D(g, W - padX, topY, W - padX, H, 14, '#324759', '#1c2935', 16)

    // Subtle vertical iron stanchions framing the 3 bays (open to the stars behind!)
    g.strokeStyle = 'rgba(46, 66, 82, 0.55)'
    g.lineWidth = 2.0
    g.beginPath()
    g.moveTo(leftDivX, topY + 8)
    g.lineTo(leftDivX, botY - 9)
    g.moveTo(rightDivX, topY + 8)
    g.lineTo(rightDivX, botY - 9)
    g.stroke()

    // ── 1. THE MIND (ARMILLARY DREAMING VESSEL & PERSPECTIVE PRISMS) ──────
    const mindX = Math.round(W * 0.405)
    const mindY = Math.round(H * 0.285)
    const mindR = clamp(Math.min(W * 0.088, H * 0.145), 34, 68)
    const mindHover = hoveredId === 'mind'

    // Solid dark glass housing inside the Mind vessel so its stars read crisp against space
    g.fillStyle = 'rgba(9, 15, 23, 0.92)'
    g.beginPath()
    g.arc(mindX, mindY, mindR, 0, TAU)
    g.fill()

    // Soft internal weather nebula glow
    const mindGlow = g.createRadialGradient(mindX, mindY, 3, mindX, mindY, mindR * 1.1)
    const mindEnergy = playing ? 0.34 + smoothVoice * 0.22 + smoothMusic * 0.2 : 0.16
    mindGlow.addColorStop(0, `rgba(255, 195, 105, ${mindEnergy.toFixed(2)})`)
    mindGlow.addColorStop(0.55, `rgba(115, 185, 230, ${(mindEnergy * 0.55).toFixed(2)})`)
    mindGlow.addColorStop(1, 'rgba(9, 15, 23, 0)')
    g.fillStyle = mindGlow
    g.beginPath()
    g.arc(mindX, mindY, mindR, 0, TAU)
    g.fill()

    // Orbiting Weather & Thought constellation sparks inside the Mind
    const moodCount = Math.max(1, session?.mood?.length || 2)
    const sparkCount = 16 + moodCount * 4
    const songSeed = Number(session?.song || 17) % 997
    for (let i = 0; i < sparkCount; i++) {
      const a0 = hash01(songSeed + i * 3.1) * TAU
      const rad = (0.18 + hash01(songSeed + i * 7.7) * 0.68) * (mindR - 6)
      const spd = (i % 2 === 0 ? 1 : -1) * (0.12 + hash01(i * 11.3) * 0.25)
      const ang = a0 + elapsed * spd
      const sx = mindX + Math.cos(ang) * rad
      const sy = mindY + Math.sin(ang) * rad * (0.72 + 0.28 * Math.sin(elapsed * 0.5 + i))
      const twinkle = 0.45 + 0.55 * Math.sin(elapsed * 2.1 + i * 1.7)
      g.fillStyle = i % 3 === 0 ? '#ffb347' : i % 3 === 1 ? '#cfe6ff' : '#5fd0b4'
      g.globalAlpha = 0.35 + twinkle * 0.65
      g.beginPath()
      g.arc(sx, sy, i % 4 === 0 ? 2.5 : 1.7, 0, TAU)
      g.fill()
    }
    g.globalAlpha = 1

    // Outer double brass armillary rings + slowly tilting meridian arc
    g.strokeStyle = mindHover ? '#ffb347' : '#587185'
    g.lineWidth = 2.2
    g.beginPath()
    g.arc(mindX, mindY, mindR, 0, TAU)
    g.stroke()
    g.strokeStyle = '#6c5838'
    g.lineWidth = 1.6
    g.beginPath()
    g.arc(mindX, mindY, mindR + 5, 0, TAU)
    g.stroke()

    g.save()
    g.translate(mindX, mindY)
    g.rotate(elapsed * 0.14)
    g.strokeStyle = 'rgba(207, 230, 255, 0.38)'
    g.lineWidth = 1.3
    g.beginPath()
    g.ellipse(0, 0, mindR * 0.92, mindR * 0.34, 0, 0, TAU)
    g.stroke()
    g.restore()

    // Mounting yoke from top truss to Mind vessel
    g.strokeStyle = '#485d70'
    g.lineWidth = 2.6
    g.beginPath()
    g.moveTo(mindX, topY + 8)
    g.lineTo(mindX, mindY - mindR - 5)
    g.stroke()

    const moodSummary = session?.mood?.length ? session.mood.join(' · ') : 'calm stillness'
    const thoughtSnippet = session?.thought ? ` — "${session.thought}"` : ''
    addEtch('MIND', mindX, mindY - mindR - 10, 'center', mindHover ? '#ffb347' : 'rgba(138, 154, 148, 0.52)')
    addZone(
      'mind',
      mindX - mindR - 6,
      mindY - mindR - 6,
      (mindR + 6) * 2,
      (mindR + 6) * 2,
      { title: 'THE MIND', body: `Weather: ${moodSummary}${thoughtSnippet}` },
    )

    // Angled Perspective Prisms ringing the Mind's outer rim
    const persps = (session?.perspectives ?? []).slice(0, 5)
    persps.forEach((p, idx) => {
      const span = Math.PI * 0.72
      const a = Math.PI * 0.64 + (persps.length === 1 ? span * 0.5 : (idx / (persps.length - 1)) * span)
      const px = mindX + Math.cos(a) * (mindR + 15)
      const py = mindY + Math.sin(a) * (mindR + 15)
      const pHover = hoveredId === `prism:${idx}`

      // Refracted beam exiting prism
      g.strokeStyle = pHover ? 'rgba(255, 224, 150, 0.85)' : 'rgba(255, 179, 71, 0.42)'
      g.lineWidth = 1.6
      g.beginPath()
      g.moveTo(mindX + Math.cos(a) * mindR, mindY + Math.sin(a) * mindR)
      g.lineTo(px + Math.cos(a) * 14, py + Math.sin(a) * 14)
      g.stroke()

      // Diamond crystal prism
      g.save()
      g.translate(px, py)
      g.rotate(a + Math.PI / 4)
      g.fillStyle = pHover ? '#ffe49e' : '#ffb347'
      g.shadowColor = '#ffb347'
      g.shadowBlur = pHover ? 10 : 6
      g.fillRect(-4.5, -4.5, 9, 9)
      g.shadowBlur = 0
      g.restore()

      addZone(
        `prism:${idx}`,
        px - 10,
        py - 10,
        20,
        20,
        {
          title: `PRISM · ${p.title.toUpperCase()}`,
          body: `${p.variant ? `${p.variant} — ` : ''}Refracts the Mind's light through the ${p.facet} lens.`,
        },
      )
    })

    // ── 2. HANGING TIDAL COUNTERWEIGHTS (Upper-Right of Center Bay) ───────
    const weights = readTideWeights(state)
    const wStartX = Math.round(W * 0.525)
    const wEndX = Math.round(W * 0.635)
    const wStepX = (wEndX - wStartX) / Math.max(1, weights.length - 1)
    const unisonBreath = (smoothVoice * 0.5 + smoothMusic * 0.5) * 8 + Math.sin(thetaA * 0.6) * 2.5

    // Upper crossbar supporting the Tide pulleys
    g.strokeStyle = '#475e72'
    g.lineWidth = 2.8
    g.beginPath()
    g.moveTo(wStartX - 10, shaftY)
    g.lineTo(wEndX + 10, shaftY)
    g.stroke()
    addEtch('TIDES', (wStartX + wEndX) / 2, shaftY - 8, 'center', 'rgba(138, 154, 148, 0.48)')

    const wTop = shaftY + 12
    const wBot = Math.round(H * 0.415)
    weights.forEach((w, idx) => {
      const wx = Math.round(wStartX + idx * wStepX)
      smoothWeightPos[idx] += (w.s - smoothWeightPos[idx]) * Math.min(1, dt * 3)
      const wy = Math.round(wBot - smoothWeightPos[idx] * (wBot - wTop - 16) + unisonBreath * (0.45 + idx * 0.1))
      const wHover = hoveredId === `tide:${idx}`
      const col = w.phase === 'rising' ? '#ffb347' : w.phase === 'falling' ? '#5fd0b4' : '#cfe6ff'

      // Pulley + chain
      g.fillStyle = '#4b6377'
      g.beginPath()
      g.arc(wx, shaftY, 4, 0, TAU)
      g.fill()
      g.strokeStyle = 'rgba(130, 158, 178, 0.5)'
      g.lineWidth = 1.5
      g.beginPath()
      g.moveTo(wx, shaftY + 4)
      g.lineTo(wx, wy - 8)
      g.stroke()

      // Brass/glass counterweight cylinder
      g.fillStyle = '#18222c'
      g.fillRect(wx - 6, wy - 8, 12, 18)
      g.strokeStyle = wHover ? '#ffe49e' : w.resting ? '#3c5061' : col
      g.lineWidth = 1.8
      g.strokeRect(wx - 6, wy - 8, 12, 18)
      g.fillStyle = w.resting ? '#3c5061' : col
      if (!w.resting) {
        g.shadowColor = col
        g.shadowBlur = 7
      }
      g.fillRect(wx - 3.5, wy - 2, 7, 5)
      g.shadowBlur = 0

      addZone(
        `tide:${idx}`,
        wx - 10,
        wy - 14,
        20,
        30,
        {
          title: `TIDE · ${w.slug.toUpperCase()}`,
          body: w.resting
            ? 'Resting quietly at neutral balance.'
            : `Slow multi-Song wave (${w.phase}${Number.isFinite(w.through) ? ` · ${Math.round(w.through * 100)}% through cycle` : ''}).`,
        },
      )
    })

    // ── 3. CLOCKWORK PULSE TRAIN & ARRANGEMENT CAM-WHEEL (Center Bay) ─────
    const camY = Math.round(H * 0.545)
    const mod = clamp(Math.min(W, H) * 0.0056, 2.0, 3.6)
    const cogOriginX = Math.round(W * 0.375)
    const beltSpan = Math.round(W * 0.145)
    const train = buildCogTrain({
      module: mod,
      teethA,
      teethB: 12,
      teethC: 16,
      originX: cogOriginX,
      originY: camY,
      beltSpan,
    })
    const { thetaB, thetaC, beltTravel } = cogAnglesAt(train, thetaA)

    // Vertical feed conduit from Mind down to the Clockwork Loom
    drawConduit(g, [[mindX, mindY + mindR + 5], [mindX, camY - train.a.r - 12], [train.a.x, camY - train.a.r - 12], [train.a.x, camY]], '#ffb347', playing, flowPhase)

    // Belt backing & moving chain pins
    g.strokeStyle = 'rgba(105, 132, 154, 0.62)'
    g.lineWidth = 2.2
    g.beginPath()
    g.moveTo(train.belt.bTop.x, train.belt.bTop.y)
    g.lineTo(train.belt.cTop.x, train.belt.cTop.y)
    g.arc(train.c.x, train.c.y, train.c.r, train.belt.topAngle, train.belt.botAngle, false)
    g.lineTo(train.belt.bBot.x, train.belt.bBot.y)
    g.arc(train.b.x, train.b.y, train.b.r, train.belt.botAngle, train.belt.topAngle + TAU, false)
    g.stroke()

    const linkPitch = Math.max(6.5, mod * 2.5)
    const linkCount = Math.max(12, Math.floor(train.belt.perimeter / linkPitch))
    const actualPitch = train.belt.perimeter / linkCount
    for (let i = 0; i < linkCount; i++) {
      const pt = sampleBeltPoint(train, i * actualPitch + beltTravel)
      const isPin = i % 3 === 0
      g.fillStyle = isPin ? '#ffb347' : '#a8c0d4'
      g.beginPath()
      g.arc(pt.x, pt.y, isPin ? 2.4 : 1.6, 0, TAU)
      g.fill()
    }

    // Draw the 3 meshed gears
    const trainHover = hoveredId === 'clockwork'
    drawGear2D(g, train.a, thetaA, mod, '#6e8ea6', beatPulse > 0.35 ? '#ffe3a3' : '#ffb347', trainHover)
    drawGear2D(g, train.b, thetaB, mod, '#63839b', '#cfe6ff', trainHover)
    drawGear2D(g, train.c, thetaC, mod, '#6e8ea6', '#5fd0b4', trainHover)

    // Outer Notched Arrangement Cam-Ring concentric around Gear A
    const camR = train.a.r + mod * 2.6 + 8
    const totalDur = Math.max(1, session?.seconds || cachedParts.at(-1)?.end || 1)
    const progAngle = clamp(t / totalDur, 0, 1) * TAU
    const camHover = hoveredId === 'cam'
    let activePart = null

    if (cachedParts.length) {
      for (const part of cachedParts) {
        const a0 = -Math.PI / 2 + (part.start / totalDur) * TAU - progAngle
        const a1 = -Math.PI / 2 + (part.end / totalDur) * TAU - progAngle
        const isNow = t >= part.start && t < part.end
        if (isNow) activePart = part
        const pCol =
          part.type === 'chorus'
            ? '#cfe6ff'
            : part.type === 'bridge' || part.type === 'interlude'
              ? '#5fd0b4'
              : part.type === 'spoken' || part.type === 'flow'
                ? '#ffd9a0'
                : part.type === 'silence'
                  ? '#384857'
                  : '#84a0b5'
        g.strokeStyle = isNow || camHover ? '#ffb347' : pCol
        g.lineWidth = isNow ? 4.4 : 2.6
        g.beginPath()
        g.arc(train.a.x, train.a.y, camR, a0 + 0.03, Math.max(a0 + 0.05, a1 - 0.03))
        g.stroke()
      }
    } else {
      g.strokeStyle = '#3c5061'
      g.lineWidth = 2.4
      g.beginPath()
      g.arc(train.a.x, train.a.y, camR, 0, TAU)
      g.stroke()
    }

    // Stationary glowing amber reading needle at 12 o'clock on the Cam-Wheel
    g.strokeStyle = '#ffb347'
    g.shadowColor = '#ffb347'
    g.shadowBlur = 8
    g.lineWidth = 2.2
    g.beginPath()
    g.moveTo(train.a.x, train.a.y - camR - 9)
    g.lineTo(train.a.x, train.a.y - camR + 4)
    g.stroke()
    g.shadowBlur = 0

    addZone(
      'cam',
      train.a.x - camR - 6,
      train.a.y - camR - 10,
      (camR + 6) * 2,
      (camR + 8) * 2,
      {
        title: `ARRANGEMENT · ${(session?.arrangementTitle || session?.arrangement || 'THE SONG').toUpperCase()}`,
        body: activePart
          ? `Reading ${activePart.type} (${activePart.mode}${activePart.pattern ? ` · ${activePart.pattern}` : ''}${activePart.motif ? ` · ${activePart.motif}` : ''}) — ${activePart.tempo === null ? 'free time' : `${activePart.tempo} pulses/min`}.`
          : `${cachedParts.length || '—'} notched sections waiting under the stylus.`,
      },
    )
    addZone(
      'clockwork',
      train.b.x - train.b.r - 4,
      train.b.y - Math.max(train.b.r, train.c.r) - 6,
      train.c.x + train.c.r - (train.b.x - train.b.r) + 8,
      Math.max(train.b.r, train.c.r) * 2 + 12,
      {
        title: 'THE ESCAPEMENT',
        body:
          partTempo === null
            ? 'Free time — gears rest poised while the Song breathes unmeasured.'
            : bpm > 0
              ? `Locked at ${bpm} pulses per minute, driving the Loom and the Engines in unison.`
              : 'Standing still between Songs.',
      },
    )

    // ── 4. TWO-VOICE HARMONIC GUIDE STRINGS & SHELF MEMORY REELS ──────────
    const guideL = Math.round(W * 0.315)
    const guideR = Math.round(W * 0.625)
    const guideY = Math.round(H * 0.705)
    const guideHover = hoveredId === 'guide'

    let upperGuide = null
    let bassGuide = null
    for (const gn of cachedScore.guideNotes) {
      if (t >= gn.start && t <= gn.end) {
        if (gn.role === 'upper') upperGuide = gn
        else bassGuide = gn
      }
    }

    // Insulated brass bridge posts
    g.fillStyle = '#5c4b32'
    g.fillRect(guideL - 4, guideY - 16, 8, 32)
    g.fillRect(guideR - 4, guideY - 16, 8, 32)

    const drawGuideString = (yBase, note, col, ampBase, freqMult) => {
      const vib = playing && note ? ampBase + (smoothMusic * 4 + smoothVoice * 3) : 0.6
      g.strokeStyle = guideHover ? '#ffe49e' : note ? col : 'rgba(92, 118, 138, 0.42)'
      g.lineWidth = note ? 2.2 : 1.4
      if (note) {
        g.shadowColor = col
        g.shadowBlur = 7
      }
      g.beginPath()
      const steps = 28
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const env = Math.sin(u * Math.PI)
        const wave = Math.sin(u * Math.PI * freqMult - elapsed * 6.5) * vib * env
        const x = guideL + (guideR - guideL) * u
        const y = yBase + wave
        if (i === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
      g.shadowBlur = 0
    }
    drawGuideString(guideY - 7, upperGuide, '#cfe6ff', 3.4, 3)
    drawGuideString(guideY + 7, bassGuide, '#5fd0b4', 2.8, 2)

    // Conduits connecting the Guide Bridge out to the Throats (left) & Engines (right)
    drawConduit(g, [[guideL - 4, guideY], [leftDivX, guideY], [Math.round(W * 0.255), guideY]], '#ffb347', playing && isAudible('voice'), (flowPhase + 0.3) % 1)
    drawConduit(g, [[guideR + 4, guideY], [rightDivX, guideY], [Math.round(W * 0.685), guideY]], '#cfe6ff', playing && (isAudible('bed') || isAudible('drone') || isAudible('bass')), (flowPhase + 0.6) % 1)

    const progInfo = upperGuide?.progression || bassGuide?.progression
    addZone(
      'guide',
      guideL - 6,
      guideY - 18,
      guideR - guideL + 12,
      36,
      {
        title: 'THE TWO-VOICE GUIDE',
        body:
          upperGuide || bassGuide
            ? `Resonating ${bassGuide ? midiToNoteName(bassGuide.midi) : '—'} below / ${upperGuide ? midiToNoteName(upperGuide.midi) : '—'} above${progInfo?.style ? ` (${progInfo.style}${progInfo.from ? ` · ${progInfo.from}` : ''})` : ''} — guiding both Throats and Band.`
            : 'Twin harmonic resonator strings linking the Mind to the Throats and Engines.',
      },
    )

    // The Shelf (small glowing memory reels right below the Guide Bridge)
    const shelfEntries = [...cachedScore.bedUseCount.entries()].slice(0, 6)
    const shelfY = Math.round(H * 0.772)
    const shelfCount = Math.max(1, shelfEntries.length)
    const shelfSpan = Math.min(guideR - guideL - 20, shelfCount * 28)
    const shelfX0 = Math.round((guideL + guideR) / 2 - shelfSpan / 2)
    const shelfHover = hoveredId === 'shelf'

    for (let i = 0; i < shelfCount; i++) {
      const rx = shelfCount === 1 ? Math.round((guideL + guideR) / 2) : Math.round(shelfX0 + (i / (shelfCount - 1)) * shelfSpan)
      const uses = shelfEntries[i]?.[1] ?? 0
      const reused = uses > 1
      g.strokeStyle = shelfHover ? '#ffe49e' : reused ? '#ffb347' : uses > 0 ? '#84a8c4' : '#324454'
      g.lineWidth = reused ? 2.1 : 1.5
      g.beginPath()
      g.arc(rx, shelfY, 6.5, 0, TAU)
      g.stroke()
      if (reused) {
        g.beginPath()
        g.arc(rx, shelfY, 3.2, 0, TAU)
        g.stroke()
      }
      g.fillStyle = reused ? '#ffb347' : uses > 0 ? '#cfe6ff' : '#324454'
      g.beginPath()
      g.arc(rx, shelfY, 1.8, 0, TAU)
      g.fill()
    }
    const reusedCount = shelfEntries.filter(([, c]) => c > 1).length
    addEtch('SHELF', (guideL + guideR) / 2, shelfY + 13, 'center', shelfHover ? '#ffb347' : 'rgba(138, 154, 148, 0.44)')
    addZone(
      'shelf',
      shelfX0 - 14,
      shelfY - 12,
      shelfSpan + 28,
      24,
      {
        title: 'THE SHELF',
        body: shelfEntries.length
          ? `${shelfEntries.length} remembered passage reel${shelfEntries.length === 1 ? '' : 's'}${reusedCount ? ` (${reusedCount} recalled across recurring sections)` : ''}.`
          : 'Memory reels holding passages woven for the current Song.',
      },
    )

    // ── 5. LEFT BAY — THE THROATS (1..8 INTERACTIVE GLASS VOCAL VALVES) ───
    const valves = readActiveValves(state)
    const valveAreaL = Math.round(W * 0.052)
    const valveAreaW = Math.round(W * 0.21)
    const twoRows = valves.length > 4
    const rows = twoRows ? [valves.slice(0, Math.ceil(valves.length / 2)), valves.slice(Math.ceil(valves.length / 2))] : [valves]

    rows.forEach((rowValves, rowIdx) => {
      const rTop = twoRows ? Math.round(H * (rowIdx === 0 ? 0.215 : 0.515)) : Math.round(H * 0.25)
      const rBot = twoRows ? Math.round(H * (rowIdx === 0 ? 0.435 : 0.735)) : Math.round(H * 0.705)
      const rH = rBot - rTop
      const stepX = valveAreaW / Math.max(1, rowValves.length)
      const tubeR = clamp(stepX * 0.265, 8, 16.5)
      const firstX = valveAreaL + stepX * 0.5
      const lastX = valveAreaL + stepX * (rowValves.length - 0.5)

      // Brass upper & lower manifold bar
      g.strokeStyle = '#634f34'
      g.lineWidth = 3.6
      g.beginPath()
      g.moveTo(firstX, rTop - 11)
      g.lineTo(lastX, rTop - 11)
      g.moveTo(firstX, rBot + 11)
      g.lineTo(lastX, rBot + 11)
      if (rowIdx === 0) {
        const midX = (firstX + lastX) / 2
        g.moveTo(midX, topY + 8)
        g.lineTo(midX, rTop - 11)
      }
      if (rowIdx === rows.length - 1) {
        const midX = (firstX + lastX) / 2
        g.moveTo(midX, rBot + 11)
        g.lineTo(midX, botY - 9)
      }
      g.stroke()

      rowValves.forEach((v, colIdx) => {
        const vx = Math.round(valveAreaL + stepX * (colIdx + 0.5))
        const voiceKey = `voice:${v.index}`
        const audible = isAudible('voice', voiceKey)
        const muted = mutedSet.has(voiceKey) || mutedSet.has('voice')
        const soloed = soloSet.has(voiceKey)
        const vHover = hoveredId === voiceKey

        const targetEnergy = audible && v.singing ? clamp(0.45 + smoothVoice * 1.35, 0.45, 1) : audible ? 0.12 : 0.03
        smoothValvePitch[v.index] += (v.normPitch - smoothValvePitch[v.index]) * Math.min(1, dt * 8)
        smoothValveEnergy[v.index] += (targetEnergy - smoothValveEnergy[v.index]) * Math.min(1, dt * 9)
        const energy = smoothValveEnergy[v.index]
        const pitch = smoothValvePitch[v.index]
        const col = v.color

        // Phosphor radiance when singing
        if (audible && energy > 0.16) {
          const rg = g.createRadialGradient(vx, rTop + rH * (1 - pitch * 0.5), 3, vx, rTop + rH * 0.48, tubeR * 3.1)
          rg.addColorStop(0, `${col}66`)
          rg.addColorStop(1, 'rgba(5, 7, 11, 0)')
          g.fillStyle = rg
          g.fillRect(vx - tubeR * 3.1, rTop - 16, tubeR * 6.2, rH + 32)
        }

        // Brass caps
        g.fillStyle = audible ? '#5a4830' : '#2a2a30'
        g.fillRect(vx - tubeR - 1.5, rTop - 11, (tubeR + 1.5) * 2, 11)
        g.fillRect(vx - tubeR - 1.5, rBot, (tubeR + 1.5) * 2, 11)

        // Dark concrete glass tube interior
        g.fillStyle = 'rgba(8, 14, 21, 0.92)'
        g.fillRect(vx - tubeR, rTop, tubeR * 2, rH)
        g.strokeStyle = vHover ? '#ffb347' : soloed ? '#ffe49e' : audible ? 'rgba(180, 212, 236, 0.5)' : 'rgba(72, 86, 98, 0.35)'
        g.lineWidth = vHover || soloed ? 2.2 : 1.6
        g.strokeRect(vx - tubeR, rTop, tubeR * 2, rH)

        // Accordion bellows at base
        const bellowsCount = twoRows ? 5 : 7
        const bellowsStep = ((twoRows ? 4.4 : 5.8) + (audible ? energy * 1.8 : 0)) * (rH / (twoRows ? 110 : 185))
        for (let b = 0; b < bellowsCount; b++) {
          const by = rBot - 6 - b * bellowsStep
          const bw = tubeR - 4 - (b % 2) * 3
          g.strokeStyle = audible && b === bellowsCount - 1 && energy > 0.2 ? col : '#394b5b'
          g.lineWidth = 2.0
          g.beginPath()
          g.moveTo(vx - bw, by)
          g.lineTo(vx + bw, by)
          g.stroke()
        }

        // Vertical rising pitch filament
        const filBot = rBot - bellowsStep * (bellowsCount + 0.3)
        const filSpan = Math.max(14, filBot - (rTop + 10))
        const filTop = filBot - filSpan * (0.16 + 0.78 * pitch)
        g.strokeStyle = audible ? col : '#2e3c47'
        g.globalAlpha = audible ? 0.2 + 0.8 * energy : 0.35
        if (audible) {
          g.shadowColor = col
          g.shadowBlur = 10 * energy
        }
        g.lineWidth = 4.6 + energy * 2.6
        g.beginPath()
        g.moveTo(vx, filTop)
        g.lineTo(vx, filBot)
        g.stroke()
        if (audible && energy > 0.2) {
          g.strokeStyle = '#ffffff'
          g.lineWidth = 1.8
          g.beginPath()
          g.moveTo(vx, filTop + 2)
          g.lineTo(vx, filBot - 2)
          g.stroke()
        }
        g.shadowBlur = 0
        g.globalAlpha = 1

        // Physical breaker switch right beneath the lower brass cap
        const brY = rBot + 20
        drawBreaker(g, vx, brY, audible, muted, soloed, col)
        addEtch(
          v.name.toUpperCase(),
          vx,
          brY + 11,
          'center',
          vHover || soloed ? '#ffb347' : audible ? 'rgba(180, 206, 224, 0.62)' : 'rgba(100, 114, 126, 0.36)',
        )

        const noteTxt = audible && v.singing && v.note ? ` · sounding ${midiToNoteName(v.note.midi)}` : ''
        const stateTxt = soloed ? ' [isolated]' : !audible ? ' [silenced]' : ''
        addZone(
          voiceKey,
          vx - tubeR - 4,
          rTop - 12,
          (tubeR + 4) * 2,
          rH + 40,
          {
            title: `THROAT · ${v.name.toUpperCase()} (${v.role})${stateTxt}`,
            body: `${v.archetype}${noteTxt} — ${v.backstory}`,
          },
          { type: 'stem', key: voiceKey },
        )
      })
    })

    // ── 6. RIGHT BAY — THE 6 INSTRUMENT ENGINES & HALL VESSEL ─────────────
    const bayL = Math.round(W * 0.675)
    const bayR = Math.round(W * 0.95)
    const bayW = bayR - bayL
    const engTop = Math.round(H * 0.205)
    const engBot = Math.round(H * 0.665)
    const colGap = 10
    const rowGap = 10
    const cellW = Math.floor((bayW - colGap) / 2)
    const cellH = Math.floor((engBot - engTop - rowGap * 2) / 3)

    ENGINE_DEFS.forEach((def, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const ex = bayL + col * (cellW + colGap)
      const ey = engTop + row * (cellH + rowGap)
      const cx = ex + cellW / 2
      const cy = ey + cellH / 2 - 4

      const present = presentKinds.has(def.key)
      const firing = soundingKinds.has(def.key)
      const audible = isAudible(def.key)
      const muted = mutedSet.has(def.key)
      const soloed = soloSet.has(def.key)
      const eHover = hoveredId === `eng:${def.key}`
      const activeMotion = present && firing && audible && playing
      const engCol = !audible ? '#3c4c59' : present ? def.color : '#384b5c'

      // Dark concrete housing cell
      g.fillStyle = 'rgba(8, 13, 19, 0.9)'
      g.fillRect(ex, ey, cellW, cellH)
      g.strokeStyle = eHover ? '#ffb347' : soloed ? '#ffe49e' : activeMotion ? engCol : '#283947'
      g.lineWidth = eHover || soloed ? 2.1 : 1.5
      g.strokeRect(ex, ey, cellW, cellH)

      // Subtle glowing mechanical diagram unique to each engine
      const rad = Math.min(cellW * 0.26, cellH * 0.34)
      g.save()
      if (activeMotion) {
        g.shadowColor = engCol
        g.shadowBlur = 7
      }
      g.strokeStyle = engCol
      g.fillStyle = engCol
      g.lineWidth = 1.9

      if (def.key === 'bed') {
        // Twin counter-rotating Band spools + glowing taut strand
        const sR = Math.max(8, rad * 0.85)
        const s1x = cx - sR * 1.45
        const s2x = cx + sR * 1.45
        const spin = activeMotion ? elapsed * 1.6 : 0
        for (const [sx, dir] of [
          [s1x, 1],
          [s2x, -1],
        ]) {
          g.beginPath()
          g.arc(sx, cy, sR, 0, TAU)
          g.stroke()
          for (let sp = 0; sp < 4; sp++) {
            const a = spin * dir + (sp * Math.PI) / 2
            g.beginPath()
            g.moveTo(sx, cy)
            g.lineTo(sx + Math.cos(a) * sR * 0.82, cy + Math.sin(a) * sR * 0.82)
            g.stroke()
          }
        }
        g.beginPath()
        g.moveTo(s1x, cy - sR)
        g.lineTo(s2x, cy - sR)
        g.moveTo(s1x, cy + sR)
        g.lineTo(s2x, cy + sR)
        g.stroke()
      } else if (def.key === 'drone') {
        // Breathing ribbed Helmholtz bellows vessel
        const breath = activeMotion ? Math.sin(elapsed * 1.3) * 3.5 + smoothMusic * 4 : 0
        const wB = rad * 1.65 + breath
        const hB = rad * 0.95
        for (let r = -2; r <= 2; r++) {
          const ry = cy + (r / 2.2) * hB
          const rw = wB * (1 - Math.abs(r) * 0.14)
          g.beginPath()
          g.moveTo(cx - rw, ry)
          g.lineTo(cx + rw, ry)
          g.stroke()
        }
        g.beginPath()
        g.arc(cx, cy, Math.max(3, 4 + breath * 0.4), 0, TAU)
        g.fill()
      } else if (def.key === 'drums') {
        // Taut circular membrane + striking mallet arm
        const strike = activeMotion ? beatPulse : 0
        const dR = rad * (0.95 + strike * 0.14)
        g.beginPath()
        g.arc(cx - 4, cy, dR, 0, TAU)
        g.stroke()
        if (strike > 0.25) {
          g.beginPath()
          g.arc(cx - 4, cy, dR * 0.52, 0, TAU)
          g.stroke()
        }
        // Pivoting mallet arm on right
        const armAngle = -0.55 + strike * 0.45
        const pivotX = cx + dR + 10
        const pivotY = cy + 6
        const headX = pivotX - Math.cos(armAngle) * (dR + 11)
        const headY = pivotY - Math.sin(armAngle) * (dR + 11)
        g.beginPath()
        g.moveTo(pivotX, pivotY)
        g.lineTo(headX, headY)
        g.stroke()
        g.beginPath()
        g.arc(headX, headY, 3.2, 0, TAU)
        g.fill()
      } else if (def.key === 'pulse') {
        // Sharp 8-point ticking star ratchet
        const ticks = activeMotion ? Math.floor(elapsed * ((bpm || 90) / 30)) * (TAU / 8) : 0
        g.beginPath()
        for (let p = 0; p < 16; p++) {
          const a = ticks + (p / 16) * TAU
          const pr = p % 2 === 0 ? rad * 1.15 : rad * 0.5
          const px = cx + Math.cos(a) * pr
          const py = cy + Math.sin(a) * pr
          if (p === 0) g.moveTo(px, py)
          else g.lineTo(px, py)
        }
        g.closePath()
        g.stroke()
      } else if (def.key === 'bass') {
        // Heavy oscillating bass pendulum beneath pivot
        const swing = activeMotion ? Math.sin(elapsed * 2.2) * 0.55 : 0
        const pTop = cy - rad * 0.9
        const pLen = rad * 1.65
        const bx = cx + Math.sin(swing) * pLen
        const by = pTop + Math.cos(swing) * pLen
        g.beginPath()
        g.moveTo(cx - 12, pTop)
        g.lineTo(cx + 12, pTop)
        g.moveTo(cx, pTop)
        g.lineTo(bx, by)
        g.stroke()
        g.beginPath()
        g.arc(bx, by, 5.2, 0, TAU)
        g.fill()
      } else if (def.key === 'spoken') {
        // Delicate fluttering glass reed filament
        const quiver = activeMotion ? 3.6 + smoothVoice * 5 : 0.4
        g.beginPath()
        for (let i = 0; i <= 16; i++) {
          const u = i / 16
          const rx = cx - rad * 1.5 + u * rad * 3.0
          const ry = cy + Math.sin(u * Math.PI * 3 + elapsed * 14) * quiver * Math.sin(u * Math.PI)
          if (i === 0) g.moveTo(rx, ry)
          else g.lineTo(rx, ry)
        }
        g.stroke()
      }
      g.shadowBlur = 0
      g.restore()

      // Physical breaker switch at bottom center of each engine bay
      drawBreaker(g, cx, ey + cellH - 8, audible, muted, soloed, def.color)
      const shortLbl = def.key === 'spoken' ? 'REED' : def.key === 'bed' ? 'BAND' : def.key.toUpperCase()
      addEtch(
        shortLbl,
        ex + 6,
        ey + 10,
        'left',
        eHover || soloed ? '#ffb347' : audible && present ? 'rgba(180, 206, 224, 0.62)' : 'rgba(100, 114, 126, 0.36)',
      )

      // Build timeless description for observer plaque
      const meta = cachedScore.synthMeta[def.key]
      let detail = present ? def.role : `${def.role} — resting quiet in this Song`
      if (present && def.key === 'drums' && meta) {
        detail = `${meta.style || 'rhythmic'} membrane${meta.kit ? ` · ${meta.kit}` : ''}${meta.groove !== undefined ? ` · cadence ${meta.groove + 1}` : ''}`
      } else if (present && def.key === 'bass' && meta) {
        detail = `${meta.style || 'deep'} pendulum · warmth ${Math.round((meta.warmth ?? 0.5) * 100)}%`
      } else if (present && def.key === 'drone' && meta) {
        detail = `bellows vessel · warmth ${Math.round((meta.warmth ?? 0.5) * 100)}%`
      } else if (present && def.key === 'bed') {
        const uniq = cachedScore.bedUseCount.size
        detail = `${uniq} woven accompaniment spool${uniq === 1 ? '' : 's'}${session?.musicianism ? ` (${session.musicianism})` : ''}`
      } else if (present && def.key === 'spoken') {
        const isWhisp = cachedScore.spokenSpans.some((s) => s.whisper)
        detail = isWhisp ? 'aspirated whisper reed' : 'spoken cadence reed'
      }
      const stLabel = soloed ? ' [isolated]' : !audible ? ' [silenced]' : ''

      addZone(
        `eng:${def.key}`,
        ex,
        ey,
        cellW,
        cellH,
        {
          title: `${def.name.toUpperCase()}${stLabel}`,
          body: `${detail}. Click to ${audible ? 'silence' : 're-engage'}; shift-click to isolate.`,
        },
        { type: 'stem', key: def.key },
      )
    })

    // ── 7. HALL & ECHO COIL VESSEL (Base of Right Bay) ────────────────────
    const hallY = engBot + 10
    const hallH = Math.max(24, botY - 16 - hallY)
    const hallOn = stemState.spaceFxOn
    const hallHover = hoveredId === 'spaceFx'
    const hallActive = hallOn && playing && (hasActiveReverb || hasActiveEcho || smoothVoice > 0.08)

    g.fillStyle = 'rgba(8, 13, 19, 0.9)'
    g.fillRect(bayL, hallY, bayW, hallH)
    g.strokeStyle = hallHover ? '#ffb347' : hallActive ? '#5fd0b4' : '#283947'
    g.lineWidth = hallHover ? 2.1 : 1.5
    g.strokeRect(bayL, hallY, bayW, hallH)

    // Coiled helical spring spanning the Hall vessel
    const spL = bayL + 12
    const spR = bayR - 30
    const spCy = hallY + hallH / 2
    const spAmp = Math.max(4, hallH * 0.28)
    g.strokeStyle = hallOn ? (hallActive ? '#5fd0b4' : '#53768a') : '#323f4b'
    g.lineWidth = 1.8
    if (hallActive) {
      g.shadowColor = '#5fd0b4'
      g.shadowBlur = 7
    }
    g.beginPath()
    const coils = 22
    for (let i = 0; i <= coils * 2; i++) {
      const u = i / (coils * 2)
      const sx = spL + (spR - spL) * u
      const pulse = hallActive ? Math.sin(u * 10 - elapsed * 5) * 1.5 : 0
      const sy = spCy + (i % 2 === 0 ? -spAmp : spAmp) + pulse
      if (i === 0) g.moveTo(sx, spCy)
      else g.lineTo(sx, sy)
    }
    g.stroke()
    g.shadowBlur = 0
    drawBreaker(g, bayR - 14, spCy, hallOn, !hallOn, false, '#5fd0b4')
    addEtch('HALL', bayL + 6, hallY + 10, 'left', hallHover ? '#ffb347' : hallOn ? 'rgba(140, 212, 192, 0.62)' : 'rgba(100, 114, 126, 0.36)')

    addZone(
      'spaceFx',
      bayL,
      hallY,
      bayW,
      hallH,
      {
        title: `THE HALL & ECHO COIL${hallOn ? '' : ' [DRY]'}`,
        body: hallOn
          ? 'Resonant hall and tempo-locked echo chamber ringing across silence drops. Click to switch dry.'
          : 'Bypassed — every voice and engine plays dry. Click to re-engage the Hall.',
      },
      { type: 'spaceFx' },
    )

    // ── 8. TOP-RIGHT CROWN — ACOUSTIC RELAY LATTICE & TACTUS SPIRE ────────
    const relayL = bayL
    const relayTop = topY + 14
    const relayW = Math.round(bayW * 0.48)
    const relayH = Math.max(24, engTop - relayTop - 10)
    g.fillStyle = 'rgba(7, 12, 18, 0.88)'
    g.fillRect(relayL, relayTop, relayW, relayH)
    g.strokeStyle = hoveredId === 'relay' ? '#ffb347' : '#2f4556'
    g.lineWidth = 1.4
    g.strokeRect(relayL, relayTop, relayW, relayH)

    // 8 columns × 5 rows of glowing acoustic relay lamps
    const cols = 8
    const lRows = 5
    for (let c = 0; c < cols; c++) {
      const level = Math.pow(clamp(smoothBands[c] * 2.2, 0, 1), 0.72)
      const lit = Math.round(level * lRows)
      const lx = relayL + ((c + 0.5) / cols) * relayW
      for (let r = 0; r < lRows; r++) {
        const ly = relayTop + relayH - ((r + 0.5) / lRows) * relayH
        const on = r < lit
        g.fillStyle = on ? (r >= lRows - 1 ? '#ffb347' : r >= lRows - 3 ? '#cfe6ff' : '#5fd0b4') : '#1c2a36'
        g.beginPath()
        g.arc(lx, ly, on ? 2.1 : 1.1, 0, TAU)
        g.fill()
      }
    }
    addZone(
      'relay',
      relayL,
      relayTop,
      relayW,
      relayH,
      {
        title: 'ACOUSTIC RELAY LATTICE',
        body: `Measuring live energy leaving the hull (voices ${Math.round(smoothVoice * 100)}% · accompaniment ${Math.round(smoothMusic * 100)}%).`,
      },
    )

    // Tactus Broadcast Spire (placed cleanly left of the top-right knobs!)
    const spireX = Math.round(relayL + relayW + (bayR - (relayL + relayW)) * 0.34)
    const spireBaseY = engTop - 10
    const spireTipY = topY + 20
    g.strokeStyle = hoveredId === 'tactus' ? '#ffe49e' : '#658096'
    g.lineWidth = 2.0
    g.beginPath()
    g.moveTo(spireX - 8, spireBaseY)
    g.lineTo(spireX, spireTipY)
    g.lineTo(spireX + 8, spireBaseY)
    g.stroke()

    // Radiating concentric dot-matrix Tactus waves
    const waveCol = playing ? '#ffb347' : '#5b7280'
    g.fillStyle = waveCol
    g.shadowColor = waveCol
    g.shadowBlur = 8
    g.beginPath()
    g.arc(spireX, spireTipY, 2.8 + beatPulse * 1.4, 0, TAU)
    g.fill()
    g.shadowBlur = 0

    for (let k = 0; k < 3; k++) {
      const p = (elapsed * 0.65 + k / 3) % 1
      const wr = 6 + p * 22
      g.strokeStyle = playing ? `rgba(255, 179, 71, ${((1 - p) * 0.72).toFixed(2)})` : 'rgba(91, 114, 128, 0.28)'
      g.lineWidth = 1.6
      g.beginPath()
      g.arc(spireX, spireTipY, wr, -Math.PI * 0.85, -Math.PI * 0.15)
      g.stroke()
    }
    addZone(
      'tactus',
      spireX - 24,
      spireTipY - 14,
      48,
      spireBaseY - spireTipY + 18,
      {
        title: 'THE TACTUS BEACON',
        body: 'Canonical broadcast clock keeping every distant listener aligned to the exact same instant in the Song.',
      },
    )

    // Store hit zones for pointer interaction
    hitZones = zones

    // ── CONCRETE 6 px ROUND-DOT PHOSPHOR QUANTIZATION OVER LIVE SPACE ─────
    const img = g.getImageData(0, 0, W, H).data
    const out = outCtx
    out.clearRect(0, 0, canvas.width, canvas.height)

    // Sample every 3 offscreen px => exact 6 px round-dot grid on screen
    const step = 3
    const pitchX = step * scaleX
    const pitchY = step * scaleY
    const maxDotR = Math.min(pitchX, pitchY) * 0.45

    for (let oy = 1; oy < H; oy += step) {
      const rowOff = oy * W
      const sy = (oy + 0.5) * scaleY
      for (let ox = 1; ox < W; ox += step) {
        const idx = (rowOff + ox) * 4
        const a = img[idx + 3]
        if (a < 22) continue // transparent gap — let the eternal cosmos breathe through!
        const r = img[idx]
        const gr = img[idx + 1]
        const b = img[idx + 2]
        const lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255
        if (lum < 0.045) continue

        const sx = (ox + 0.5) * scaleX
        const radius = clamp(0.85 + Math.pow(lum, 0.72) * (maxDotR - 0.85), 0.85, maxDotR)
        out.fillStyle = `rgba(${r},${gr},${b},${(a / 255).toFixed(2)})`
        out.beginPath()
        out.arc(sx, sy, radius, 0, TAU)
        out.fill()
      }
    }

    // Subtle Doto chassis engravings directly on the machine hull
    out.save()
    out.font = '700 10px "Doto", ui-monospace, monospace'
    out.textBaseline = 'middle'
    for (const et of etchings) {
      out.textAlign = et.align
      out.fillStyle = et.color
      out.fillText(et.text, et.x, et.y)
    }
    out.restore()
  }

  // ── LOWER GIRDER DOM UPDATES ─────────────────────────────────────────────

  function updateDom(state, dt) {
    const session = state?.session
    const iterationStr = state?.iteration?.iteration ?? session?.iterations?.[0]?.iteration ?? '0'
    const wheels = counterWheelsOf(iterationStr, WHEEL_COUNT)
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const target = wheels[i].digit
      const next = reducedMotion() ? target : stepRollingDigit(rollPos[i], target, dt, 7.5)
      rollPos[i] = next
      const node = wheelNodes[i]
      node.cell.classList.toggle('lit', wheels[i].lit)
      node.strip.style.transform = `translateY(${(-next * 100).toFixed(2)}%)`
    }

    const songText = session?.song ? BigInt(session.song).toLocaleString('en') : '—'
    if (songText !== lastCounterSong) {
      lastCounterSong = songText
      counterSong.innerHTML = `song <strong>${songText}</strong>`
    }

    stampName.textContent = session?.name || (session?.song ? `Song ${songText}` : 'standing by')
    const partType = state?.part?.type ?? ''
    const tempo = state?.part?.tempo !== undefined ? state.part.tempo : session?.tempo
    const pace = tempo === null ? 'free time' : tempo ? `${tempo} pulse` : ''
    const mode = state?.part?.mode ?? session?.mode ?? ''
    stampMeta.textContent = [partType, pace, mode].filter(Boolean).join(' · ')

    // Update engraved observer plaque from hovered assembly or default Song summary
    const hoveredZone = hoveredId ? hitZones.find((z) => z.id === hoveredId) : null
    const pTitle = hoveredZone ? hoveredZone.plaque.title : session ? `SONG ${songText}` : 'APPARATUS'
    const pBody = hoveredZone
      ? hoveredZone.plaque.body
      : session
        ? `${session.arrangementTitle || session.arrangement || 'The Song as it always was'} · ${(session.mood ?? []).slice(0, 3).join(', ')}`
        : 'Drifting in silence — waiting for the next Song.'
    const pSig = `${Boolean(hoveredZone)}|${pTitle}|${pBody}`
    if (pSig !== lastPlaqueSig) {
      lastPlaqueSig = pSig
      plaqueEl.classList.toggle('lit', Boolean(hoveredZone))
      plaqueText.innerHTML = ''
      const strong = document.createElement('strong')
      strong.textContent = pTitle
      plaqueText.append(strong, document.createTextNode(pBody))
    }

    // Recessed word slit (live singing / spoken / Rezzy words)
    const introSpeech = state?.intro?.speech
    const rezzySpeaking = introSpeech && Number.isFinite(state?.rawT) && state.rawT < 0
    const lines = rezzySpeaking ? [{ kind: 'dj', text: `rezzy: ${introSpeech.words}` }] : (getWords?.() ?? [])
    const sig = lines.map((l) => `${l.kind}:${l.text}`).join('\n')
    if (sig !== lastWordSig) {
      lastWordSig = sig
      slitEl.replaceChildren(
        ...lines.map((line, idx) => {
          const isLast = idx === lines.length - 1
          const div = document.createElement('div')
          div.className = `slit-line${!isLast ? ' older' : ''}${line.kind === 'spoken' ? ' spoken' : ''}${line.kind === 'dj' ? ' dj' : ''}${line.kind === 'bridge' || line.kind === 'interlude' ? ' bridge' : ''}`
          div.textContent = line.text
          if (isLast && line.text && line.kind !== 'bridge' && line.kind !== 'interlude') {
            const cur = document.createElement('span')
            cur.className = 'slit-cursor'
            div.appendChild(cur)
          }
          return div
        }),
      )
    }
  }

  function loop(ts) {
    if (!active) return
    rafId = requestAnimationFrame(loop)
    if (document.hidden) {
      lastTs = ts
      return
    }
    if (ts - lastDrawTs < 32) return
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.033
    lastTs = ts
    lastDrawTs = ts
    resize()
    const state = getState?.() ?? {}
    drawFrame(state, getAudioLevels?.() ?? {}, dt)
    updateDom(state, dt)
  }

  function setActive(next) {
    const want = Boolean(next)
    if (want === active) return
    active = want
    stage.hidden = !active
    document.body.classList.toggle('radio-view', active)
    if (active) {
      lastTs = 0
      lastDrawTs = 0
      resize()
      syncRestoreBtn()
      // Keep the eternal cosmic background alive behind the concrete dot-matrix apparatus!
      window.space?.setPaused?.(false)
      const state = getState?.() ?? {}
      drawFrame(state, getAudioLevels?.() ?? {}, 0.033)
      updateDom(state, 0.033)
      rafId = requestAnimationFrame(loop)
    } else {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
    }
    onToggle?.(active)
  }

  return {
    isActive: () => active,
    setActive,
    toggle: () => setActive(!active),
  }
}
