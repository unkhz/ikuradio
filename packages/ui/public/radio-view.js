// Hidden Interactive "Radio View" — a living schematic of the entire ikuradio
// automaton behind the scientist's secret `iku` knob, aligned with ikuradio's
// own dark dot-matrix hardware aesthetic (`Doto`, 6px matrix hulls, dotted seams,
// amber/ice-blue/teal phosphor telemetry).
//
// Shows everything happening in real time for a Song to become alive across
// four connected chambers:
//   01 · MIND        Weather/mood, musicianism + MusicGen prompt, Perspectives,
//                    live Tides, and the Mind's journal thought.
//   02 · COMPOSITION Proportional Arrangement timeline, live scrolling Two-Voice
//                    Harmonic Guide + multi-voice Choir Piano Roll, and live
//                    multi-track Block & Shelf matrix.
//   03 · STUDIO      Interactive Chimera Choir rack (per-singer Mute/Solo,
//                    roster backstory & live pitch), live Component Mixer
//                    (turn Choir, Spoken, MusicGen Band, Drone, Pulse, Drums,
//                    Bass, and Space FX on/off or solo live), and synced master
//                    Web Audio FX rack controls.
//   04 · RADIO       Rolling 22-wheel nonillion iteration counter, Tactus clock,
//                    8-band dot-matrix spectrum, live lyric/Rezzy word slit,
//                    and interactive detail inspector.

import { resolveSinger } from './roster.js'

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const TAU = Math.PI * 2
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const VOICE_COLORS = ['#ffb347', '#cfe6ff', '#5fd0b4', '#b89cff', '#ff9bb3', '#ffd9a0', '#7ad4ff', '#a3e89c']
const STAND_PAN = [0, -0.36, 0.36, -0.66, 0.66, -0.85, 0.85, 0]

/** Formats a MIDI pitch number into a crisp musical note label (`A3`, `C#4`). */
export function midiToNoteName(midi) {
  if (!Number.isFinite(midi) || midi <= 0) return '—'
  const rounded = Math.round(midi)
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12]
  const oct = Math.floor(rounded / 12) - 1
  return `${name}${oct}`
}

/** Formats seconds into `m:ss`. */
function fmtClock(sec) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

/**
 * Pure stem-gain rule mirrored by `index.js` so unit tests verify Mute/Solo
 * precedence across tracks (`bed`, `drums`, `voice`, …) and individual singers (`voice:0..7`).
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
 * Flattens every iteration's parts from a Session into absolute-timed timeline
 * segments (`start`, `end`, `duration`, `type`, `tempo`, `mode`, `pattern`, `motif`, `lines`).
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
 * Classifies a Session v1 `SessionRecording` into its stem mixer lane (`dj`,
 * `spoken`, `bed`, `drone`, `pulse`, `drums`, `bass`, or `voice`).
 * Note: real Session v1 stores both MusicGen beds and procedural synths under
 * `kind: 'music'`, distinguished by `recording.synth?.kind`.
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
 * Extracts timed MIDI note events for the live scrolling Choir Piano Roll and
 * Two-Voice Harmonic Guide from a Session once per Song.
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
    if (r.synth) {
      synthMeta[kind] = r.synth
    }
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
// PRESERVED PURE KINEMATICS & ROLLING NONILLION COUNTER HELPERS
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

// =========================================================================
// IKURADIO-NATIVE DOT-MATRIX HARDWARE STYLESHEET
// =========================================================================

const RADIO_STYLES = `
#radio-stage {
  position: fixed;
  inset: 0;
  z-index: 3;
  background:
    radial-gradient(circle, #101922 0 1px, transparent 1.45px) 0 0 / var(--pitch, 6px) var(--pitch, 6px),
    var(--night, #05070b);
  color: var(--weather, #8a9a94);
  font-family: 'Doto', ui-monospace, Menlo, Consolas, monospace;
  font-weight: 700;
  font-variation-settings: 'ROND' 100;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 0.55rem;
  padding: 0.65rem 0.85rem calc(0.7rem + env(safe-area-inset-bottom));
  box-sizing: border-box;
  overflow: hidden;
  user-select: none;
}
#radio-stage[hidden] {
  display: none !important;
}
body.radio-view #panel {
  z-index: 6;
}
body.radio-view #iku-knob,
body.radio-view #knob {
  z-index: 6;
}
body.radio-view #status:has(.carry) {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  top: 0.55rem;
  z-index: 6;
}

/* Shared ikuradio dotted hardware bay */
.rv-bay {
  background:
    radial-gradient(circle, rgba(20, 30, 40, 0.72) 0 1px, transparent 1.4px) 0 0 / var(--pitch, 6px) var(--pitch, 6px),
    rgba(9, 14, 20, 0.94);
  border: 2px dotted var(--seam, #24313c);
  border-radius: 0.55rem;
  padding: 0.58rem 0.72rem;
  box-sizing: border-box;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  overflow: hidden;
}
.rv-bay-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.32rem;
  border-bottom: 1px dotted var(--seam, #24313c);
  flex-shrink: 0;
}
.rv-bay-title {
  font-size: 0.74rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--glow, #ffb347);
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.rv-bay-sub {
  font-size: 0.68rem;
  color: var(--edge, #5d6b66);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--seam, #24313c) transparent;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-right: 0.15rem;
}
.rv-label {
  font-size: 0.64rem;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--edge, #5d6b66);
  margin-bottom: 0.22rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

/* TOP BAR: iteration odometer + 4-stage live signal bus + clock/actions */
#rv-top {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) minmax(0, auto);
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem 0.75rem;
  padding-right: 6.9rem; /* stay clear of #iku-knob & #knob at top-right */
  background:
    radial-gradient(circle, rgba(20, 30, 40, 0.75) 0 1px, transparent 1.4px) 0 0 / var(--pitch, 6px) var(--pitch, 6px),
    rgba(9, 14, 20, 0.96);
  border: 2px dotted var(--seam, #24313c);
  border-radius: 0.55rem;
}
.rv-id {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  min-width: 0;
}
.rv-id-row {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.rv-song-title {
  font-size: 0.92rem;
  color: var(--words, #fff);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 24rem;
}
.rv-song-num {
  font-size: 0.72rem;
  color: var(--glow, #ffb347);
}
.rv-arr-tag {
  font-size: 0.68rem;
  color: var(--chorus, #cfe6ff);
  opacity: 0.85;
}
/* Rolling nonillion iteration counter */
.rv-wheels {
  display: flex;
  gap: 2px;
  align-items: center;
}
.rv-wheel-lbl {
  font-size: 0.58rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--edge, #5d6b66);
  margin-right: 0.35rem;
}
.rv-wheel {
  position: relative;
  width: 11px;
  height: 18px;
  overflow: hidden;
  border-radius: 2px;
  background: #060a0f;
  border: 1px solid #18232d;
}
.rv-wheel.lit {
  background: #1b1206;
  border-color: rgba(255, 179, 71, 0.55);
}
.rv-strip {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  will-change: transform;
}
.rv-glyph {
  height: 100%;
  flex: 0 0 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.68rem;
  color: #1f2b35;
  line-height: 1;
}
.rv-wheel.lit .rv-glyph {
  color: var(--glow, #ffb347);
  text-shadow: 0 0 7px rgba(255, 179, 71, 0.7);
}

/* 4-Stage Pipeline Signal Bus */
.rv-pipeline {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  min-width: 0;
}
.rv-stage-node {
  font: inherit;
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  color: var(--weather, #8a9a94);
  background: rgba(5, 8, 12, 0.8);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.35rem;
  padding: 0.22rem 0.5rem;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  white-space: nowrap;
  transition: border-color 0.2s, color 0.2s;
}
.rv-stage-node:hover,
.rv-stage-node.active {
  color: var(--chorus, #cfe6ff);
  border-color: var(--glow, #ffb347);
}
.rv-stage-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--seam, #24313c);
  transition: background 0.2s, box-shadow 0.2s;
}
.rv-stage-node.lit .rv-stage-dot {
  background: var(--glow, #ffb347);
  box-shadow: 0 0 8px var(--glow, #ffb347);
}
.rv-bus-wire {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 0 0.12rem;
}
.rv-bus-pip {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #1d2a36;
  transition: background 0.12s, box-shadow 0.12s;
}
.rv-bus-pip.on {
  background: var(--chorus, #cfe6ff);
  box-shadow: 0 0 6px var(--chorus, #cfe6ff);
}

.rv-top-right {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.rv-pill {
  font-size: 0.68rem;
  color: var(--chorus, #cfe6ff);
  background: rgba(5, 8, 12, 0.82);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.32rem;
  padding: 0.18rem 0.45rem;
  white-space: nowrap;
}
.rv-pill.amber {
  color: var(--glow, #ffb347);
  border-color: rgba(255, 179, 71, 0.45);
}
.rv-btn {
  font: inherit;
  font-size: 0.68rem;
  color: var(--weather, #8a9a94);
  background: rgba(5, 8, 12, 0.85);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.32rem;
  padding: 0.18rem 0.5rem;
  cursor: pointer;
  white-space: nowrap;
}
.rv-btn:hover,
.rv-btn:focus-visible {
  color: var(--words, #fff);
  border-color: var(--glow, #ffb347);
  outline: none;
}
.rv-btn.warn {
  color: var(--glow, #ffb347);
  border-color: var(--glow, #ffb347);
}

/* MAIN 3-COLUMN WORKSPACE */
#rv-main {
  display: grid;
  grid-template-columns: minmax(15.5rem, 21%) minmax(0, 1fr) minmax(18rem, 27%);
  gap: 0.55rem;
  min-height: 0;
}

/* 01 MIND CHAMBER */
.rv-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.28rem;
}
.rv-chip {
  font: inherit;
  font-size: 0.7rem;
  color: var(--chorus, #cfe6ff);
  background: rgba(16, 26, 36, 0.8);
  border: 1px dotted #2f4354;
  border-radius: 0.3rem;
  padding: 0.14rem 0.42rem;
  cursor: pointer;
  text-align: left;
}
.rv-chip:hover,
.rv-chip.selected {
  border-color: var(--glow, #ffb347);
  color: var(--words, #fff);
}
.rv-chip.persp {
  color: var(--glow, #ffb347);
  border-color: rgba(255, 179, 71, 0.45);
  background: rgba(34, 22, 8, 0.65);
}
.rv-chip.muted-chip {
  color: var(--edge, #5d6b66);
  cursor: default;
}
.rv-prompt-box {
  font-size: 0.72rem;
  line-height: 1.4;
  color: var(--words, #fff);
  background: rgba(5, 8, 12, 0.78);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.35rem;
  padding: 0.38rem 0.5rem;
}
.rv-prompt-strat {
  display: inline-block;
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #5fd0b4;
  margin-right: 0.4rem;
}
.rv-tide-list {
  display: flex;
  flex-direction: column;
  gap: 0.26rem;
}
.rv-tide-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 4.4rem auto;
  align-items: center;
  gap: 0.38rem;
  padding: 0.18rem 0.3rem;
  border-radius: 0.28rem;
  border: 1px solid transparent;
  background: rgba(5, 8, 12, 0.52);
  cursor: pointer;
  font-size: 0.68rem;
  color: var(--weather, #8a9a94);
  text-align: left;
  font-family: inherit;
  font-weight: inherit;
}
.rv-tide-row:hover,
.rv-tide-row.selected {
  border-color: var(--glow, #ffb347);
  color: var(--chorus, #cfe6ff);
}
.rv-tide-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-bar-track {
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: #101922;
  overflow: hidden;
  border: 1px solid #1e2c38;
}
.rv-bar-fill {
  display: block;
  height: 100%;
  background: var(--chorus, #cfe6ff);
  transition: width 0.25s;
}
.rv-bar-fill.rising { background: var(--glow, #ffb347); }
.rv-bar-fill.falling { background: #5fd0b4; }
.rv-tide-phase {
  font-size: 0.66rem;
  width: 1.1rem;
  text-align: center;
}
.rv-thought {
  font-size: 0.7rem;
  line-height: 1.45;
  color: var(--weather, #8a9a94);
  background: rgba(5, 8, 12, 0.72);
  border-left: 2px dotted var(--glow, #ffb347);
  padding: 0.35rem 0.5rem;
  border-radius: 0 0.3rem 0.3rem 0;
}

/* 02 COMPOSITION CHAMBER */
.rv-timeline-wrap {
  position: relative;
  display: flex;
  gap: 2px;
  height: 2.35rem;
  padding: 0.22rem;
  background: rgba(4, 7, 11, 0.92);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.38rem;
  flex-shrink: 0;
  overflow: hidden;
}
.rv-part-seg {
  position: relative;
  min-width: 14px;
  height: 100%;
  border-radius: 0.24rem;
  border: 1px solid #1d2b38;
  background: rgba(15, 24, 34, 0.85);
  color: var(--weather, #8a9a94);
  font: inherit;
  font-size: 0.6rem;
  padding: 0 0.25rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.rv-part-seg:hover {
  border-color: var(--chorus, #cfe6ff);
  color: var(--words, #fff);
}
.rv-part-seg.chorus { background: rgba(24, 42, 62, 0.85); color: var(--chorus, #cfe6ff); }
.rv-part-seg.bridge, .rv-part-seg.interlude { background: rgba(14, 28, 30, 0.8); color: #5fd0b4; }
.rv-part-seg.spoken, .rv-part-seg.flow { background: rgba(34, 24, 10, 0.82); color: #ffd9a0; }
.rv-part-seg.silence { background: rgba(8, 10, 14, 0.9); border-style: dotted; color: var(--edge, #5d6b66); }
.rv-part-seg.active {
  border-color: var(--glow, #ffb347);
  box-shadow: inset 0 0 12px rgba(255, 179, 71, 0.28);
  color: var(--words, #fff);
}
.rv-part-seg.selected {
  outline: 1px solid var(--chorus, #cfe6ff);
}
.rv-part-seg span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
  line-height: 1.15;
}
.rv-part-seg small {
  font-size: 0.54rem;
  opacity: 0.72;
  white-space: nowrap;
}
.rv-playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--glow, #ffb347);
  box-shadow: 0 0 10px var(--glow, #ffb347);
  pointer-events: none;
  z-index: 2;
}

.rv-score-box {
  position: relative;
  flex: 1;
  min-height: 9rem;
  background: rgba(4, 7, 11, 0.94);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.4rem;
  overflow: hidden;
}
#rv-score-canvas {
  width: 100%;
  height: 100%;
  display: block;
}
.rv-score-hud {
  position: absolute;
  top: 0.32rem;
  left: 0.48rem;
  right: 0.48rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  pointer-events: none;
  font-size: 0.62rem;
  color: var(--weather, #8a9a94);
}
.rv-score-legend {
  display: flex;
  gap: 0.55rem;
  flex-wrap: wrap;
}
.rv-score-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.rv-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}

/* Multi-track block matrix */
.rv-matrix {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 0.35rem 0.42rem;
  background: rgba(4, 7, 11, 0.9);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.38rem;
  flex-shrink: 0;
}
.rv-matrix-row {
  display: grid;
  grid-template-columns: 3.8rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.4rem;
  height: 1.05rem;
  cursor: pointer;
}
.rv-matrix-row.is-muted {
  opacity: 0.36;
}
.rv-matrix-name {
  font-size: 0.6rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--weather, #8a9a94);
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.rv-matrix-lane {
  position: relative;
  height: 0.72rem;
  background: #0a1016;
  border-radius: 2px;
  overflow: hidden;
  border: 1px solid #16222c;
}
.rv-matrix-clip {
  position: absolute;
  top: 1px;
  bottom: 1px;
  border-radius: 2px;
  opacity: 0.78;
}
.rv-matrix-fx {
  font-size: 0.56rem;
  color: var(--edge, #5d6b66);
  min-width: 3.4rem;
  text-align: right;
  white-space: nowrap;
}

/* 03 STUDIO SYNTHESIS & INTERACTIVE MIXER */
.rv-singer-list,
.rv-stem-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.rv-singer-row,
.rv-stem-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.3rem;
  padding: 0.19rem 0.32rem;
  background: rgba(5, 8, 12, 0.75);
  border: 1px solid #1a2733;
  border-radius: 0.3rem;
  transition: border-color 0.15s, opacity 0.15s;
}
.rv-singer-row.sounding,
.rv-stem-row.sounding {
  border-color: rgba(255, 179, 71, 0.45);
}
.rv-singer-row.is-muted,
.rv-stem-row.is-muted {
  opacity: 0.44;
}
.rv-stem-row.absent {
  opacity: 0.35;
  border-style: dotted;
}
.rv-led {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #1b2834;
  flex-shrink: 0;
}
.rv-led.on {
  background: var(--glow, #ffb347);
  box-shadow: 0 0 8px var(--glow, #ffb347);
}
.rv-led.teal.on {
  background: #5fd0b4;
  box-shadow: 0 0 8px #5fd0b4;
}
.rv-led.blue.on {
  background: var(--chorus, #cfe6ff);
  box-shadow: 0 0 8px var(--chorus, #cfe6ff);
}
.rv-row-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  cursor: pointer;
}
.rv-row-title {
  font-size: 0.72rem;
  color: var(--chorus, #cfe6ff);
  display: flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-row-sub {
  font-size: 0.6rem;
  color: var(--edge, #5d6b66);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-note-tag {
  font-size: 0.64rem;
  color: var(--glow, #ffb347);
  min-width: 2.1rem;
  text-align: right;
}
.rv-ms {
  display: inline-flex;
  gap: 0.2rem;
}
.rv-ms button {
  font: inherit;
  font-size: 0.62rem;
  width: 1.45rem;
  height: 1.35rem;
  padding: 0;
  border-radius: 0.25rem;
  border: 1px solid var(--seam, #24313c);
  background: rgba(8, 12, 18, 0.9);
  color: var(--weather, #8a9a94);
  cursor: pointer;
}
.rv-ms button:hover {
  border-color: var(--chorus, #cfe6ff);
  color: var(--words, #fff);
}
.rv-ms button.m-on {
  background: rgba(120, 32, 32, 0.7);
  border-color: #ff6b6b;
  color: #ffd0d0;
}
.rv-ms button.s-on {
  background: rgba(120, 82, 18, 0.78);
  border-color: var(--glow, #ffb347);
  color: #fff3d6;
}
.rv-ms button.fx-on {
  width: auto;
  padding: 0 0.42rem;
  border-color: #5fd0b4;
  color: #5fd0b4;
}

/* Compact synced FX Rack inside Studio bay */
.rv-fx-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.24rem;
}
.rv-fx-card {
  padding: 0.24rem 0.36rem;
  background: rgba(5, 8, 12, 0.78);
  border: 1px dotted var(--seam, #24313c);
  border-radius: 0.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
}
.rv-fx-card.on {
  border-color: rgba(255, 179, 71, 0.45);
}
.rv-fx-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
  font-size: 0.64rem;
  color: var(--chorus, #cfe6ff);
}
.rv-fx-toggle {
  font: inherit;
  font-size: 0.58rem;
  padding: 0.08rem 0.32rem;
  border-radius: 0.22rem;
  border: 1px solid var(--seam, #24313c);
  background: rgba(8, 12, 18, 0.9);
  color: var(--edge, #5d6b66);
  cursor: pointer;
}
.rv-fx-toggle[aria-pressed='true'] {
  color: var(--glow, #ffb347);
  border-color: var(--glow, #ffb347);
}
.rv-fx-slider {
  width: 100%;
  accent-color: var(--glow, #ffb347);
  height: 0.8rem;
  margin: 0;
  cursor: pointer;
}
.rv-fx-gr {
  display: flex;
  gap: 2px;
  align-items: center;
}
.rv-fx-gr i {
  display: block;
  flex: 1;
  height: 4px;
  border-radius: 2px;
  background: #141e27;
}
.rv-fx-gr i.lit {
  background: var(--glow, #ffb347);
  box-shadow: 0 0 6px var(--glow, #ffb347);
}

/* 04 BOTTOM RADIO GIRDER */
#rv-bottom {
  display: grid;
  grid-template-columns: minmax(11rem, 15rem) minmax(0, 1fr) minmax(10rem, auto);
  align-items: stretch;
  gap: 0.55rem;
}
.rv-spec-box {
  background: rgba(5, 8, 12, 0.92);
  border: 2px dotted var(--seam, #24313c);
  border-radius: 0.45rem;
  padding: 0.32rem 0.45rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
#rv-spec-canvas {
  width: 100%;
  height: 2.85rem;
  display: block;
}
.rv-center-bottom {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}
.rv-slit {
  position: relative;
  min-height: 3.35rem;
  max-height: 4.4rem;
  padding: 0.38rem 0.75rem 0.38rem 1.05rem;
  background:
    radial-gradient(circle, rgba(20, 31, 42, 0.55) 0 1px, transparent 1.45px) 0 0 / 6px 6px,
    rgba(4, 7, 11, 0.94);
  border: 2px dotted var(--seam, #24313c);
  border-radius: 0.45rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.14rem;
  overflow: hidden;
}
.rv-slit::before {
  content: '';
  position: absolute;
  left: 0.36rem;
  top: 0.4rem;
  bottom: 0.4rem;
  width: 6px;
  background: radial-gradient(circle, #3f6385 0 1.5px, transparent 2px) 0 0 / 6px 6px repeat-y;
}
.rv-slit-line {
  font-size: 0.86rem;
  line-height: 1.24;
  color: var(--chorus, #cfe6ff);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-slit-line.older {
  font-size: 0.72rem;
  opacity: 0.55;
}
.rv-slit-line.spoken { color: #ffd9a0; }
.rv-slit-line.dj { color: var(--glow, #ffb347); }
.rv-slit-line.bridge { color: var(--weather, #8a9a94); opacity: 0.65; }
.rv-cursor {
  display: inline-block;
  width: 0.48em;
  height: 0.88em;
  vertical-align: -0.1em;
  margin-left: 0.15em;
  border-radius: 2px;
  background: var(--glow, #ffb347);
  box-shadow: 0 0 8px rgba(255, 179, 71, 0.75);
}
.rv-inspector {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.3rem 0.55rem;
  background: rgba(12, 20, 28, 0.96);
  border: 1px dotted var(--glow, #ffb347);
  border-radius: 0.38rem;
  font-size: 0.68rem;
  color: var(--words, #fff);
}
.rv-inspector[hidden] { display: none !important; }
.rv-inspector-body {
  min-width: 0;
  line-height: 1.35;
}
.rv-inspector-body strong {
  color: var(--glow, #ffb347);
  margin-right: 0.4rem;
}
.rv-radio-stamp {
  background: rgba(5, 8, 12, 0.92);
  border: 2px dotted var(--seam, #24313c);
  border-radius: 0.45rem;
  padding: 0.38rem 0.62rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-end;
  text-align: right;
  font-size: 0.66rem;
  color: var(--edge, #5d6b66);
  white-space: nowrap;
}
.rv-pulse-row {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  color: var(--chorus, #cfe6ff);
}
.rv-beat-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #1c2a36;
  transition: transform 0.08s;
}
.rv-beat-dot.hit {
  background: var(--glow, #ffb347);
  box-shadow: 0 0 10px var(--glow, #ffb347);
  transform: scale(1.25);
}

@media (max-width: 1080px) {
  #radio-stage {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    gap: 0.55rem;
  }
  #rv-top {
    flex-shrink: 0;
    grid-template-columns: 1fr;
    padding-right: 0.75rem;
    padding-top: 3.2rem;
  }
  .rv-pipeline {
    justify-content: flex-start;
    overflow-x: auto;
  }
  #rv-main {
    flex-shrink: 0;
    grid-template-columns: 1fr;
    overflow: visible;
  }
  .rv-bay {
    overflow: visible;
  }
  .rv-bay-body {
    overflow: visible;
  }
  .rv-score-box {
    height: 15rem;
    min-height: 15rem;
    flex: none;
  }
  #rv-bottom {
    flex-shrink: 0;
    grid-template-columns: 1fr;
  }
  .rv-radio-stamp {
    align-items: flex-start;
    text-align: left;
  }
}
`

const WHEEL_COUNT = 22
const STEM_DEFS = [
  { key: 'voice', label: 'choir / voices', color: '#ffb347', led: '' },
  { key: 'spoken', label: 'spoken / whisper', color: '#ffd9a0', led: '' },
  { key: 'bed', label: 'band (musicgen)', color: '#cfe6ff', led: 'blue' },
  { key: 'drone', label: 'drone synth', color: '#5fd0b4', led: 'teal' },
  { key: 'pulse', label: 'pulse synth', color: '#7ad4ff', led: 'blue' },
  { key: 'drums', label: 'drums synth', color: '#ffb347', led: '' },
  { key: 'bass', label: 'bass synth', color: '#b89cff', led: 'teal' },
]

const FACET_NOTES = {
  voice: 'Shapes Chimera vocal tract timbre or redirects a part into aspirated whisper.',
  choir: 'Overrides the size or verse participation of the vocal ensemble.',
  harmony: 'Changes how backing singers voice chords alongside the lead.',
  melody: 'Shapes melodic ceiling, blue-note bends, leaps, and swing across parts.',
  progression: 'Replaces roaming diatonic harmony with a cyclic, chromatic, or modulated harmonic rule.',
  'bridge-beds': 'Alters how MusicGen accompanies bridges (alternate prompt, atonal 12-tone row, or total silence).',
  'bridge-singers': 'Controls whether and how often the choir hums bridges aloud.',
  'bridge-voice': 'Replaces plain humming on bridges with rhythmic IPA scat syllables.',
  language: 'Changes the language The Mind writes in and Chimera’s built-in G2P front end.',
  humanness: 'Scales micro-timing and pitch wavering from glassy precision to loose expression.',
  drift: 'Controls how many Mood weather phrases turn over when a Song begins.',
  development: 'Controls how far melodic Variations ornament across iterations.',
  'verse-tune': 'Writes a brand-new verse melody for this Song alone without changing the remembered tune.',
}

/**
 * Mounts the hidden interactive 4-stage Radio View controller.
 * Keeps zero canvas/animation work running until opened from behind the `iku` knob.
 */
export function createRadioView({ getState, getAudioLevels, getWords, rack, stems, onToggle }) {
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
  stage.setAttribute('aria-label', 'ikuradio living automaton view')

  // ── TOP SIGNAL BAR ────────────────────────────────────────────────────────
  const topBar = document.createElement('header')
  topBar.id = 'rv-top'

  const idBox = document.createElement('div')
  idBox.className = 'rv-id'
  const idRow = document.createElement('div')
  idRow.className = 'rv-id-row'
  const songNumEl = document.createElement('span')
  songNumEl.className = 'rv-song-num'
  songNumEl.textContent = 'SONG —'
  const songTitleEl = document.createElement('span')
  songTitleEl.className = 'rv-song-title'
  songTitleEl.textContent = 'standing by'
  const arrTagEl = document.createElement('span')
  arrTagEl.className = 'rv-arr-tag'
  idRow.append(songNumEl, songTitleEl, arrTagEl)

  const wheelsWrap = document.createElement('div')
  wheelsWrap.id = 'radio-counter'
  wheelsWrap.className = 'rv-wheels'
  const wheelLbl = document.createElement('span')
  wheelLbl.className = 'rv-wheel-lbl'
  wheelLbl.textContent = 'iter'
  wheelsWrap.appendChild(wheelLbl)
  const wheelNodes = []
  const rollPos = new Float64Array(WHEEL_COUNT)
  for (let i = 0; i < WHEEL_COUNT; i++) {
    const cell = document.createElement('span')
    cell.className = 'rv-wheel rc-wheel'
    const strip = document.createElement('span')
    strip.className = 'rv-strip'
    for (let d = 0; d <= 10; d++) {
      const g = document.createElement('span')
      g.className = 'rv-glyph'
      g.textContent = String(d % 10)
      strip.appendChild(g)
    }
    cell.appendChild(strip)
    wheelsWrap.appendChild(cell)
    wheelNodes.push({ cell, strip })
  }
  idBox.append(idRow, wheelsWrap)

  // 4-Stage Pipeline Indicator
  const pipeEl = document.createElement('nav')
  pipeEl.className = 'rv-pipeline'
  pipeEl.setAttribute('aria-label', 'Song production stages')
  const stageMeta = [
    { id: 'mind', label: '01 mind', note: 'The Mind drifts Weather, picks Musicianism & Perspectives, reads Tides, writes words, and keeps a journal thought.' },
    { id: 'comp', label: '02 composition', note: 'Arrangement lays out Parts & Tempi; Two-Voice Guide sets chords & harmonic pacing; Choir melodies & bends write over it.' },
    { id: 'studio', label: '03 studio', note: 'Chimera synthesizes every singer’s vocal tract; MusicGen grows guided beds via the Shelf; procedural synths render drone, pulse, drums, bass.' },
    { id: 'radio', label: '04 radio', note: 'Tactus locks every listener to the exact second while Web Audio mixes stems, spatial sends, glue compression, and master limiting.' },
  ]
  const stageNodes = {}
  const busPips = []
  stageMeta.forEach((sm, idx) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'rv-stage-node lit'
    const dot = document.createElement('span')
    dot.className = 'rv-stage-dot'
    btn.append(dot, document.createTextNode(sm.label))
    btn.addEventListener('click', () => showInspector(sm.label.toUpperCase(), sm.note))
    pipeEl.appendChild(btn)
    stageNodes[sm.id] = btn
    if (idx < stageMeta.length - 1) {
      const wire = document.createElement('span')
      wire.className = 'rv-bus-wire'
      wire.setAttribute('aria-hidden', 'true')
      for (let p = 0; p < 3; p++) {
        const pip = document.createElement('span')
        pip.className = 'rv-bus-pip'
        wire.appendChild(pip)
        busPips.push(pip)
      }
      pipeEl.appendChild(wire)
    }
  })

  const topRight = document.createElement('div')
  topRight.className = 'rv-top-right'
  const clockPill = document.createElement('span')
  clockPill.className = 'rv-pill'
  clockPill.textContent = '0:00 / 0:00'
  const pacePill = document.createElement('span')
  pacePill.className = 'rv-pill amber'
  pacePill.textContent = '— bpm'
  const modePill = document.createElement('span')
  modePill.className = 'rv-pill'
  modePill.textContent = '—'
  const resetMixBtn = document.createElement('button')
  resetMixBtn.type = 'button'
  resetMixBtn.className = 'rv-btn warn'
  resetMixBtn.hidden = true
  resetMixBtn.textContent = 'reset mix'
  resetMixBtn.addEventListener('click', () => {
    stems?.reset?.()
    rack?.reset?.()
  })
  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'rv-btn'
  closeBtn.textContent = '× close'
  closeBtn.addEventListener('click', () => setActive(false))
  topRight.append(clockPill, pacePill, modePill, resetMixBtn, closeBtn)

  topBar.append(idBox, pipeEl, topRight)

  // ── MAIN 3-CHAMBER WORKSPACE ──────────────────────────────────────────────
  const mainGrid = document.createElement('div')
  mainGrid.id = 'rv-main'

  // CHAMBER 1: 01 MIND
  const mindBay = document.createElement('section')
  mindBay.className = 'rv-bay'
  mindBay.innerHTML = `<div class="rv-bay-head"><span class="rv-bay-title">01 · the mind</span><span class="rv-bay-sub" id="rv-lang-sub">en</span></div>`
  const mindScroll = document.createElement('div')
  mindScroll.className = 'rv-scroll'
  const moodSection = document.createElement('div')
  moodSection.innerHTML = `<div class="rv-label"><span>weather / mood</span></div>`
  const moodChipsEl = document.createElement('div')
  moodChipsEl.className = 'rv-chips'
  moodSection.appendChild(moodChipsEl)

  const soundSection = document.createElement('div')
  soundSection.innerHTML = `<div class="rv-label"><span>musicianism → band prompt</span></div>`
  const promptBoxEl = document.createElement('div')
  promptBoxEl.className = 'rv-prompt-box'
  soundSection.appendChild(promptBoxEl)

  const perspSection = document.createElement('div')
  perspSection.innerHTML = `<div class="rv-label"><span>perspectives</span></div>`
  const perspChipsEl = document.createElement('div')
  perspChipsEl.className = 'rv-chips'
  perspSection.appendChild(perspChipsEl)

  const tideSection = document.createElement('div')
  tideSection.innerHTML = `<div class="rv-label"><span>active tides</span><span id="rv-tide-count"></span></div>`
  const tideListEl = document.createElement('div')
  tideListEl.className = 'rv-tide-list'
  tideSection.appendChild(tideListEl)

  const thoughtSection = document.createElement('div')
  thoughtSection.innerHTML = `<div class="rv-label"><span>mind journal</span></div>`
  const thoughtEl = document.createElement('div')
  thoughtEl.className = 'rv-thought'
  thoughtSection.appendChild(thoughtEl)

  mindScroll.append(moodSection, soundSection, perspSection, tideSection, thoughtSection)
  mindBay.appendChild(mindScroll)

  // CHAMBER 2: 02 COMPOSITION
  const compBay = document.createElement('section')
  compBay.className = 'rv-bay'
  compBay.innerHTML = `<div class="rv-bay-head"><span class="rv-bay-title">02 · composition & score</span><span class="rv-bay-sub" id="rv-comp-sub">arrangement · guide · choir</span></div>`

  const timelineWrap = document.createElement('div')
  timelineWrap.className = 'rv-timeline-wrap'
  const timelinePlayhead = document.createElement('div')
  timelinePlayhead.className = 'rv-playhead'
  timelineWrap.appendChild(timelinePlayhead)

  const scoreBox = document.createElement('div')
  scoreBox.className = 'rv-score-box'
  const scoreCanvas = document.createElement('canvas')
  scoreCanvas.id = 'rv-score-canvas'
  const scoreHud = document.createElement('div')
  scoreHud.className = 'rv-score-hud'
  const scoreLegend = document.createElement('div')
  scoreLegend.className = 'rv-score-legend'
  scoreLegend.innerHTML =
    `<span><i class="rv-dot" style="background:#ffb347"></i>lead</span>` +
    `<span><i class="rv-dot" style="background:#cfe6ff"></i>harmonies</span>` +
    `<span><i class="rv-dot" style="background:#5fd0b4"></i>2-voice guide</span>` +
    `<span><i class="rv-dot" style="background:#ffd9a0"></i>spoken/whisper</span>`
  const scoreProgReadout = document.createElement('span')
  scoreProgReadout.textContent = ''
  scoreHud.append(scoreLegend, scoreProgReadout)
  scoreBox.append(scoreCanvas, scoreHud)

  const matrixWrap = document.createElement('div')
  matrixWrap.className = 'rv-matrix'

  compBay.append(timelineWrap, scoreBox, matrixWrap)

  // CHAMBER 3: 03 STUDIO & MIXER
  const studioBay = document.createElement('section')
  studioBay.className = 'rv-bay'
  studioBay.innerHTML = `<div class="rv-bay-head"><span class="rv-bay-title">03 · studio & mixer</span><span class="rv-bay-sub" id="rv-studio-sub">throat · band · fx</span></div>`
  const studioScroll = document.createElement('div')
  studioScroll.className = 'rv-scroll'

  const throatSec = document.createElement('div')
  throatSec.innerHTML = `<div class="rv-label"><span>the throat · chimera choir</span><span>mute / solo</span></div>`
  const singerListEl = document.createElement('div')
  singerListEl.className = 'rv-singer-list'
  throatSec.appendChild(singerListEl)

  const stemsSec = document.createElement('div')
  stemsSec.innerHTML = `<div class="rv-label"><span>musical components</span><span>on/off · solo</span></div>`
  const stemListEl = document.createElement('div')
  stemListEl.className = 'rv-stem-list'
  stemsSec.appendChild(stemListEl)

  const fxSec = document.createElement('div')
  fxSec.innerHTML = `<div class="rv-label"><span>live web audio fx rack</span><span id="rv-fx-status">synced with iku</span></div>`
  const fxGrid = document.createElement('div')
  fxGrid.className = 'rv-fx-grid'
  fxSec.appendChild(fxGrid)

  studioScroll.append(throatSec, stemsSec, fxSec)
  studioBay.appendChild(studioScroll)

  mainGrid.append(mindBay, compBay, studioBay)

  // ── BOTTOM GIRDER: 04 RADIO SIGNAL ────────────────────────────────────────
  const bottomBar = document.createElement('footer')
  bottomBar.id = 'rv-bottom'

  const specBox = document.createElement('div')
  specBox.className = 'rv-spec-box'
  specBox.innerHTML = `<div class="rv-label" style="margin:0"><span>04 · spectrum</span><span id="rv-vu-readout">v 0% · m 0%</span></div>`
  const specCanvas = document.createElement('canvas')
  specCanvas.id = 'rv-spec-canvas'
  specBox.appendChild(specCanvas)

  const centerBottom = document.createElement('div')
  centerBottom.className = 'rv-center-bottom'
  const inspectorEl = document.createElement('div')
  inspectorEl.className = 'rv-inspector'
  inspectorEl.hidden = true
  const inspectorBody = document.createElement('div')
  inspectorBody.className = 'rv-inspector-body'
  const inspectorClose = document.createElement('button')
  inspectorClose.type = 'button'
  inspectorClose.className = 'rv-btn'
  inspectorClose.textContent = '×'
  inspectorClose.addEventListener('click', () => {
    inspectorEl.hidden = true
    selectedPartId = -1
    updateSelectionHighlights()
  })
  inspectorEl.append(inspectorBody, inspectorClose)

  const slitEl = document.createElement('div')
  slitEl.className = 'rv-slit'
  centerBottom.append(inspectorEl, slitEl)

  const stampBox = document.createElement('div')
  stampBox.className = 'rv-radio-stamp'
  const pulseRow = document.createElement('div')
  pulseRow.className = 'rv-pulse-row'
  const beatDot = document.createElement('span')
  beatDot.className = 'rv-beat-dot'
  const partStampEl = document.createElement('span')
  partStampEl.textContent = 'standing by'
  pulseRow.append(beatDot, partStampEl)
  const fxSendStamp = document.createElement('div')
  fxSendStamp.textContent = 'tactus synced'
  const hintStamp = document.createElement('div')
  hintStamp.textContent = 'click to inspect · esc to exit'
  stampBox.append(pulseRow, fxSendStamp, hintStamp)

  bottomBar.append(specBox, centerBottom, stampBox)
  stage.append(topBar, mainGrid, bottomBar)
  document.body.appendChild(stage)

  const langSubEl = mindBay.querySelector('#rv-lang-sub')
  const tideCountEl = mindBay.querySelector('#rv-tide-count')
  const compSubEl = compBay.querySelector('#rv-comp-sub')
  const studioSubEl = studioBay.querySelector('#rv-studio-sub')
  const vuReadoutEl = specBox.querySelector('#rv-vu-readout')

  // ── STATE & CACHES ────────────────────────────────────────────────────────
  let active = false
  let rafId = 0
  let lastTs = 0
  let lastDrawTs = 0
  let beatPhase = 0
  let pipPhase = 0
  let smoothVoice = 0
  let smoothMusic = 0
  const smoothBands = new Float32Array(8)

  let cachedSongKey = ''
  let cachedParts = []
  let cachedScore = extractScoreEvents(null)
  let cachedSingers = []
  let partNodes = []
  let singerNodes = []
  let stemNodes = new Map()
  let matrixRows = new Map()
  let matrixPlayheads = []
  let selectedPartId = -1
  let lastWordSig = ''
  let fxControls = null

  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false

  function showInspector(heading, body) {
    inspectorBody.innerHTML = ''
    const strong = document.createElement('strong')
    strong.textContent = heading
    inspectorBody.append(strong, document.createTextNode(body))
    inspectorEl.hidden = false
  }

  function updateSelectionHighlights() {
    for (const { el, part } of partNodes) {
      el.classList.toggle('selected', part.id === selectedPartId)
    }
  }

  // ── SYNCED MASTER FX RACK CARDS ───────────────────────────────────────────
  function buildFxRack() {
    fxGrid.innerHTML = ''
    if (!rack) {
      fxSec.hidden = true
      return
    }
    fxSec.hidden = false

    const makeCard = (name, { getOn, onToggleOn, slider, hasMeter }) => {
      const card = document.createElement('div')
      card.className = 'rv-fx-card'
      const top = document.createElement('div')
      top.className = 'rv-fx-top'
      const label = document.createElement('span')
      label.textContent = name
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'rv-fx-toggle'
      if (getOn) {
        btn.addEventListener('click', () => onToggleOn(!getOn()))
        top.append(label, btn)
      } else {
        top.append(label)
      }
      card.appendChild(top)

      let inputEl = null
      let valSpan = null
      if (slider) {
        const row = document.createElement('div')
        row.style.cssText = 'display:flex;align-items:center;gap:0.35rem'
        inputEl = document.createElement('input')
        inputEl.type = 'range'
        inputEl.className = 'rv-fx-slider'
        inputEl.min = String(slider.min)
        inputEl.max = String(slider.max)
        inputEl.step = String(slider.step)
        inputEl.addEventListener('input', () => slider.onChange(Number(inputEl.value)))
        valSpan = document.createElement('span')
        valSpan.style.cssText = 'font-size:0.58rem;color:var(--glow);min-width:2.5rem;text-align:right'
        row.append(inputEl, valSpan)
        card.appendChild(row)
      }

      let leds = null
      if (hasMeter) {
        const gr = document.createElement('div')
        gr.className = 'rv-fx-gr'
        leds = []
        for (let i = 0; i < 6; i++) {
          const led = document.createElement('i')
          gr.appendChild(led)
          leds.push(led)
        }
        card.appendChild(gr)
      }
      fxGrid.appendChild(card)
      return {
        sync() {
          const on = getOn ? Boolean(getOn()) : true
          card.classList.toggle('on', on)
          if (getOn) {
            btn.setAttribute('aria-pressed', String(on))
            btn.textContent = on ? 'on' : 'off'
          }
          if (slider && inputEl && valSpan) {
            const v = slider.getValue()
            if (document.activeElement !== inputEl) inputEl.value = String(v)
            valSpan.textContent = slider.format(v)
          }
        },
        setGr(db) {
          if (!leds) return
          const mag = Math.max(0, -db)
          const lit = mag < 0.25 ? 0 : Math.min(6, Math.ceil(mag / 1.5))
          for (let i = 0; i < leds.length; i++) leds[i].classList.toggle('lit', i < lit)
        },
      }
    }

    const voicesCard = makeCard('voices lvl', {
      getOn: () => rack.get().voiceOn,
      onToggleOn: (on) => rack.set({ voiceOn: on }),
      slider: {
        min: -12,
        max: 6,
        step: 0.5,
        getValue: () => rack.get().voiceDb,
        onChange: (v) => rack.set({ voiceDb: v }),
        format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`,
      },
    })
    const bandCard = makeCard('band lvl', {
      slider: {
        min: -12,
        max: 6,
        step: 0.5,
        getValue: () => rack.get().bandDb,
        onChange: (v) => rack.set({ bandDb: v }),
        format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`,
      },
    })
    const glueCard = makeCard('glue comp', {
      getOn: () => rack.get().glueOn,
      onToggleOn: (on) => rack.set({ glueOn: on }),
      slider: {
        min: 0,
        max: 1,
        step: 0.05,
        getValue: () => rack.get().glueDrive,
        onChange: (v) => rack.set({ glueDrive: v }),
        format: (v) => `${Math.round(v * 100)}%`,
      },
      hasMeter: true,
    })
    const echoCard = makeCard('choir echo', {
      getOn: () => rack.get().echoOn,
      onToggleOn: (on) => rack.set({ echoOn: on }),
      slider: {
        min: 0,
        max: 0.45,
        step: 0.02,
        getValue: () => rack.get().echoMix,
        onChange: (v) => rack.set({ echoMix: v }),
        format: (v) => `${Math.round(v * 100)}%`,
      },
    })
    const shapeCard = makeCard('echo tone', {
      getOn: () => rack.get().echoShapeOn,
      onToggleOn: (on) => rack.set({ echoShapeOn: on }),
      slider: {
        min: 0,
        max: 1,
        step: 0.05,
        getValue: () => rack.get().echoWarmth,
        onChange: (v) => rack.set({ echoWarmth: v }),
        format: (v) => `${Math.round(v * 100)}%`,
      },
    })
    const limCard = makeCard('limiter', {
      getOn: () => rack.get().limiterOn,
      onToggleOn: (on) => rack.set({ limiterOn: on }),
      slider: {
        min: -12,
        max: -1,
        step: 0.5,
        getValue: () => rack.get().limiterCeiling,
        onChange: (v) => rack.set({ limiterCeiling: v }),
        format: (v) => `${v.toFixed(0)}dB`,
      },
      hasMeter: true,
    })

    const syncAll = () => {
      voicesCard.sync()
      bandCard.sync()
      glueCard.sync()
      echoCard.sync()
      shapeCard.sync()
      limCard.sync()
      syncResetVisibility()
    }
    fxControls = { syncAll, glueCard, limCard }
    syncAll()
    rack.subscribe(syncAll)
  }

  function syncResetVisibility() {
    const stemDirty = stems?.get?.()?.hasOverride ?? false
    let rackDirty = false
    if (rack) {
      const s = rack.get()
      const d = rack.defaults
      rackDirty = Object.keys(d).some((k) => s[k] !== d[k])
    }
    resetMixBtn.hidden = !(stemDirty || rackDirty)
  }

  function syncStemButtons() {
    const st = stems?.get?.() ?? { muted: [], soloed: [], spaceFxOn: true }
    const mutedSet = new Set(st.muted)
    const soloSet = new Set(st.soloed)

    for (const sNode of singerNodes) {
      const key = `voice:${sNode.index}`
      const audible = stems ? stems.isAudible('voice', key) : true
      sNode.row.classList.toggle('is-muted', !audible)
      sNode.mBtn.classList.toggle('m-on', mutedSet.has(key))
      sNode.sBtn.classList.toggle('s-on', soloSet.has(key))
    }

    for (const [key, node] of stemNodes) {
      if (key === 'spaceFx') {
        node.fxBtn.classList.toggle('fx-on', st.spaceFxOn)
        node.fxBtn.textContent = st.spaceFxOn ? 'on' : 'off'
        node.row.classList.toggle('is-muted', !st.spaceFxOn)
        continue
      }
      const audible = stems ? stems.isAudible(key) : true
      node.row.classList.toggle('is-muted', !audible)
      node.mBtn.classList.toggle('m-on', mutedSet.has(key))
      node.sBtn.classList.toggle('s-on', soloSet.has(key))
      const mRow = matrixRows.get(key)
      if (mRow) mRow.row.classList.toggle('is-muted', !audible)
    }
    syncResetVisibility()
  }

  // ── REBUILD SONG-SCOPED PANELS WHEN SONG CHANGES ──────────────────────────
  function rebuildForSong(state) {
    const session = state?.session
    const songKey = session ? `${session.song}:${session.name || ''}:${session.seconds}` : ''
    if (songKey === cachedSongKey) return
    cachedSongKey = songKey
    selectedPartId = -1
    inspectorEl.hidden = true

    if (!session) {
      cachedParts = []
      cachedScore = extractScoreEvents(null)
      cachedSingers = []
      return
    }

    cachedParts = extractTimelineParts(session)
    cachedScore = extractScoreEvents(session)
    cachedSingers = (session.singers ?? []).map((entry, idx) => {
      const profile = resolveSinger(entry)
      return {
        index: idx,
        id: entry.id || profile.id,
        name: entry.name || profile.name,
        body: entry.body || profile.body,
        role: idx === 0 ? 'lead' : 'harm',
        pan: STAND_PAN[idx] ?? 0,
        archetype: profile.archetype,
        backstory: profile.backstory,
        color: VOICE_COLORS[idx % VOICE_COLORS.length],
      }
    })

    // Header identity
    const songLabel = session.song ? BigInt(session.song).toLocaleString('en') : '—'
    songNumEl.textContent = `SONG ${songLabel}`
    songTitleEl.textContent = session.name || `Song ${songLabel}`
    arrTagEl.textContent = `· ${session.arrangementTitle || session.arrangement || 'The Song as it always was'}`
    langSubEl.textContent = session.lang === 'fi' ? 'finnish (fi)' : session.lang === 'es' ? 'spanish (es)' : 'english (en)'

    // 01 MIND: Mood chips
    moodChipsEl.innerHTML = ''
    for (const phrase of session.mood ?? []) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = 'rv-chip'
      chip.textContent = phrase
      chip.addEventListener('click', () =>
        showInspector('WEATHER PHRASE', `"${phrase}" — blended into the Mind's mood to choose mode (${session.mode}), tempo (${session.tempo} bpm), lyrics, and MusicGen band prompt.`),
      )
      moodChipsEl.appendChild(chip)
    }

    // 01 MIND: Musicianism + Band Sound prompt
    const strat = session.musicianism || 'band'
    promptBoxEl.innerHTML = ''
    const stratSpan = document.createElement('span')
    stratSpan.className = 'rv-prompt-strat'
    stratSpan.textContent = `[${strat}]`
    promptBoxEl.append(stratSpan, document.createTextNode(session.sound || 'instrumental mood'))

    // 01 MIND: Perspectives
    perspChipsEl.innerHTML = ''
    const persps = session.perspectives ?? []
    if (persps.length === 0) {
      const plain = document.createElement('span')
      plain.className = 'rv-chip muted-chip'
      plain.textContent = 'heard plainly (no perspectives)'
      perspChipsEl.appendChild(plain)
    } else {
      for (const p of persps) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'rv-chip persp'
        chip.textContent = p.variant ? `${p.title}: ${p.variant}` : p.title
        chip.addEventListener('click', () => {
          const note = FACET_NOTES[p.facet] || `Turns the "${p.facet}" Studio Facet for this Song.`
          showInspector(`PERSPECTIVE · ${p.facet || p.slug}`, `${p.title}${p.variant ? ` (${p.variant})` : ''} — ${note}`)
        })
        perspChipsEl.appendChild(chip)
      }
    }

    // 01 MIND: Tides
    tideListEl.innerHTML = ''
    const tides = state?.iteration?.tides ?? session.iterations?.[0]?.tides ?? []
    const activeTides = tides
      .filter((t) => t && t.phase !== 'resting' && Number.isFinite(t.value))
      .map((t) => {
        let strength = t.value
        if (t.slug === 'verse-ceiling') strength = clamp((5 - t.value) / 3, 0, 1)
        else if (t.slug === 'chorus-ceiling') strength = clamp((3 - t.value) / 3, 0, 1)
        else strength = clamp(t.value, 0, 1)
        return { ...t, strength }
      })
      .filter((t) => t.strength >= 0.15)
      .sort((a, b) => b.strength - a.strength)

    tideCountEl.textContent = activeTides.length ? `${activeTides.length} moving` : 'resting'
    if (activeTides.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'rv-row-sub'
      empty.textContent = 'all slow tides resting at neutral baseline'
      tideListEl.appendChild(empty)
    } else {
      for (const t of activeTides) {
        const row = document.createElement('button')
        row.type = 'button'
        row.className = 'rv-tide-row'
        const glyph = t.phase === 'rising' ? '↗' : t.phase === 'falling' ? '↘' : '—'
        row.innerHTML =
          `<span class="rv-tide-name">${t.slug}</span>` +
          `<span class="rv-bar-track"><span class="rv-bar-fill ${t.phase}" style="width:${Math.round(t.strength * 100)}%"></span></span>` +
          `<span class="rv-tide-phase" style="color:${t.phase === 'rising' ? '#ffb347' : t.phase === 'falling' ? '#5fd0b4' : '#cfe6ff'}">${glyph}</span>`
        row.addEventListener('click', () => {
          const pct = Number.isFinite(t.through) ? ` · ${Math.round(t.through * 100)}% through wave` : ''
          showInspector(`TIDE · ${t.slug}`, `Phase: ${t.phase} (${glyph}) · Reading: ${Number(t.value).toFixed(2)}${pct}. Slow deterministic multi-Song wave shifting composition parameters.`)
        })
        tideListEl.appendChild(row)
      }
    }

    // 01 MIND: Thought
    thoughtEl.textContent = session.thought || 'The mind kept silent after singing this Song.'

    // 02 COMPOSITION: Interactive Arrangement Timeline
    timelineWrap.innerHTML = ''
    partNodes = []
    const totalDur = Math.max(1, session.seconds || cachedParts.at(-1)?.end || 1)
    for (const part of cachedParts) {
      const seg = document.createElement('button')
      seg.type = 'button'
      seg.className = `rv-part-seg ${part.type}`
      seg.style.flexGrow = String(Math.max(0.5, part.duration))
      const topLbl = document.createElement('span')
      topLbl.textContent = part.type
      const subBits = []
      if (part.tempo === null) subBits.push('free')
      else if (part.tempo !== session.tempo) subBits.push(`${part.tempo}`)
      if (part.pattern) subBits.push(part.pattern)
      const subLbl = document.createElement('small')
      subLbl.textContent = subBits.join('·')
      seg.append(topLbl, ...(subBits.length ? [subLbl] : []))
      seg.title = `${part.type} (${fmtClock(part.start)}–${fmtClock(part.end)})`
      seg.addEventListener('click', () => {
        selectedPartId = part.id
        updateSelectionHighlights()
        const meta = [
          `${fmtClock(part.start)}–${fmtClock(part.end)} (${Math.round(part.duration)}s)`,
          part.tempo === null ? 'free time' : `${part.tempo} bpm`,
          part.mode,
          part.pattern ? `pattern:${part.pattern}` : '',
          part.motif ? `motif:${part.motif}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const sample = part.lines.length ? ` — "${part.lines.slice(0, 2).join(' / ')}"` : ' — instrumental / wordless'
        showInspector(`PART · ${part.type.toUpperCase()}`, `${meta}${sample}`)
      })
      timelineWrap.appendChild(seg)
      partNodes.push({ el: seg, part })
    }
    timelineWrap.appendChild(timelinePlayhead)

    // 02 COMPOSITION: Live Multi-Track Block Matrix
    matrixWrap.innerHTML = ''
    matrixRows.clear()
    matrixPlayheads = []
    const presentKinds = new Set(cachedScore.trackBlocks.map((b) => b.kind))
    for (const def of STEM_DEFS) {
      if (!presentKinds.has(def.key) && def.key !== 'voice' && def.key !== 'bed') continue
      const row = document.createElement('div')
      row.className = 'rv-matrix-row'
      row.title = `Click to toggle ${def.label} mute`
      row.addEventListener('click', () => stems?.toggleMute?.(def.key))

      const nameEl = document.createElement('span')
      nameEl.className = 'rv-matrix-name'
      nameEl.innerHTML = `<i class="rv-dot" style="background:${def.color}"></i>${def.key}`

      const lane = document.createElement('div')
      lane.className = 'rv-matrix-lane'
      const blocks = cachedScore.trackBlocks.filter((b) => b.kind === def.key)
      const fxBadges = new Set()
      for (const b of blocks) {
        const leftPct = clamp((b.at / totalDur) * 100, 0, 100)
        const widthPct = clamp(((b.end - b.at) / totalDur) * 100, 0.8, 100 - leftPct)
        const clip = document.createElement('span')
        clip.className = 'rv-matrix-clip'
        clip.style.left = `${leftPct.toFixed(2)}%`
        clip.style.width = `${widthPct.toFixed(2)}%`
        clip.style.background = def.color
        if (def.key === 'bed' && (cachedScore.bedUseCount.get(b.id) ?? 0) > 1) {
          clip.style.boxShadow = 'inset 0 0 0 1px #ffffff88'
        }
        lane.appendChild(clip)
        if (b.mix?.reverb) fxBadges.add('rev')
        if (b.mix?.echo) fxBadges.add('echo')
        if (b.mix?.filter !== undefined && b.mix.filter < 0.99) fxBadges.add('flt')
      }
      const ph = document.createElement('span')
      ph.className = 'rv-playhead'
      lane.appendChild(ph)
      matrixPlayheads.push(ph)

      const fxEl = document.createElement('span')
      fxEl.className = 'rv-matrix-fx'
      if (def.key === 'bed') {
        const reused = [...cachedScore.bedUseCount.values()].filter((c) => c > 1).length
        fxEl.textContent = reused > 0 ? `shelf×${reused}` : [...fxBadges].join(' ') || 'm4a'
      } else {
        fxEl.textContent = [...fxBadges].join(' ') || (blocks.length ? `${blocks.length}×` : '—')
      }

      row.append(nameEl, lane, fxEl)
      matrixWrap.appendChild(row)
      matrixRows.set(def.key, { row, fxEl })
    }

    // 03 STUDIO: Chimera Choir Singer Rack
    singerListEl.innerHTML = ''
    singerNodes = []
    studioSubEl.textContent = `${cachedSingers.length} singer${cachedSingers.length === 1 ? '' : 's'} · ${presentKinds.size} tracks`
    for (const s of cachedSingers) {
      const row = document.createElement('div')
      row.className = 'rv-singer-row'
      const led = document.createElement('span')
      led.className = `rv-led${s.index === 0 ? '' : ' blue'}`

      const info = document.createElement('div')
      info.className = 'rv-row-info'
      const panGlyph = s.pan < -0.15 ? 'L●···R' : s.pan > 0.15 ? 'L···●R' : 'L··●··R'
      const title = document.createElement('div')
      title.className = 'rv-row-title'
      title.innerHTML = `<i class="rv-dot" style="background:${s.color}"></i><span>${s.name}</span><span style="font-size:0.56rem;color:var(--edge)">${s.body[0].toUpperCase()}·${s.role}</span>`
      const sub = document.createElement('div')
      sub.className = 'rv-row-sub'
      sub.textContent = `${s.archetype} · ${panGlyph}`
      info.append(title, sub)
      info.addEventListener('click', () =>
        showInspector(`SINGER · ${s.name.toUpperCase()} (${s.body}, ${s.role})`, `${s.archetype} — ${s.backstory}`),
      )

      const noteEl = document.createElement('span')
      noteEl.className = 'rv-note-tag'
      noteEl.textContent = '—'

      const ms = document.createElement('div')
      ms.className = 'rv-ms'
      const mBtn = document.createElement('button')
      mBtn.type = 'button'
      mBtn.textContent = 'M'
      mBtn.title = `Mute ${s.name}`
      mBtn.addEventListener('click', () => stems?.toggleMute?.(`voice:${s.index}`))
      const sBtn = document.createElement('button')
      sBtn.type = 'button'
      sBtn.textContent = 'S'
      sBtn.title = `Solo ${s.name}`
      sBtn.addEventListener('click', () => stems?.toggleSolo?.(`voice:${s.index}`))
      ms.append(mBtn, sBtn)

      row.append(led, info, noteEl, ms)
      singerListEl.appendChild(row)
      singerNodes.push({ index: s.index, row, led, noteEl, mBtn, sBtn })
    }

    // 03 STUDIO: Musical Components Mixer
    buildStemList(presentKinds, false)
  }

  function buildStemList(presentKinds, standby = false) {
    stemListEl.innerHTML = ''
    stemNodes.clear()
    for (const def of STEM_DEFS) {
      const present = presentKinds.has(def.key)
      const row = document.createElement('div')
      row.className = `rv-stem-row${present || standby ? '' : ' absent'}`
      const led = document.createElement('span')
      led.className = `rv-led ${def.led}`

      const info = document.createElement('div')
      info.className = 'rv-row-info'
      const title = document.createElement('div')
      title.className = 'rv-row-title'
      title.textContent = def.label
      const sub = document.createElement('div')
      sub.className = 'rv-row-sub'
      const meta = cachedScore.synthMeta[def.key]
      if (standby) sub.textContent = 'standing by — pre-arm M / S live'
      else if (!present) sub.textContent = 'unused in this arrangement'
      else if (def.key === 'drums' && meta) {
        const kit = meta.kit ? ` · ${meta.kit} kit` : ''
        const grv = meta.groove !== undefined ? ` · g${meta.groove}` : ''
        sub.textContent = `${meta.style || 'drums'}${kit}${grv}`
      } else if (def.key === 'bass' && meta) {
        sub.textContent = `${meta.style || 'bass'} · warmth ${Math.round((meta.warmth ?? 0.5) * 100)}%`
      } else if (def.key === 'drone' && meta) {
        sub.textContent = `oct ${meta.octave ?? 0} · warmth ${Math.round((meta.warmth ?? 0.5) * 100)}%`
      } else if (def.key === 'pulse' && meta) {
        sub.textContent = `density ${Math.round((meta.density ?? 0.5) * 100)}%`
      } else if (def.key === 'bed') {
        const uniqueBeds = cachedScore.bedUseCount.size
        sub.textContent = `${uniqueBeds} guided musicgen bed${uniqueBeds === 1 ? '' : 's'}`
      } else if (def.key === 'spoken') {
        const hasWhisper = cachedScore.spokenSpans.some((s) => s.whisper)
        sub.textContent = hasWhisper ? 'aspirated whisper throat' : 'chimera speaking throat'
      } else {
        sub.textContent = `${cachedSingers.length} chimera voice${cachedSingers.length === 1 ? '' : 's'}`
      }
      info.append(title, sub)
      info.addEventListener('click', () =>
        showInspector(`COMPONENT · ${def.label.toUpperCase()}`, `${sub.textContent}. Use M to mute or S to solo this layer live in Web Audio.`),
      )

      const countTag = document.createElement('span')
      countTag.className = 'rv-note-tag'
      countTag.textContent = present ? 'live' : standby ? 'arm' : '—'

      const ms = document.createElement('div')
      ms.className = 'rv-ms'
      const mBtn = document.createElement('button')
      mBtn.type = 'button'
      mBtn.textContent = 'M'
      mBtn.title = `Mute ${def.label}`
      mBtn.addEventListener('click', () => stems?.toggleMute?.(def.key))
      const sBtn = document.createElement('button')
      sBtn.type = 'button'
      sBtn.textContent = 'S'
      sBtn.title = `Solo ${def.label}`
      sBtn.addEventListener('click', () => stems?.toggleSolo?.(def.key))
      ms.append(mBtn, sBtn)

      row.append(led, info, countTag, ms)
      stemListEl.appendChild(row)
      stemNodes.set(def.key, { row, led, countTag, mBtn, sBtn, present })
    }

    // Space FX toggle row (controls declarative Reverb + Tempo-Synced Echo buses live)
    const spaceRow = document.createElement('div')
    spaceRow.className = 'rv-stem-row'
    const spaceLed = document.createElement('span')
    spaceLed.className = 'rv-led teal on'
    const spaceInfo = document.createElement('div')
    spaceInfo.className = 'rv-row-info'
    spaceInfo.innerHTML = `<div class="rv-row-title">space fx sends</div><div class="rv-row-sub">hall reverb + ping-pong dub echo</div>`
    const spaceTag = document.createElement('span')
    spaceTag.className = 'rv-note-tag'
    spaceTag.textContent = 'bus'
    const spaceMs = document.createElement('div')
    spaceMs.className = 'rv-ms'
    const fxBtn = document.createElement('button')
    fxBtn.type = 'button'
    fxBtn.className = 'fx-on'
    fxBtn.textContent = 'on'
    fxBtn.addEventListener('click', () => stems?.toggleSpaceFx?.())
    spaceMs.appendChild(fxBtn)
    spaceRow.append(spaceLed, spaceInfo, spaceTag, spaceMs)
    stemListEl.appendChild(spaceRow)
    stemNodes.set('spaceFx', { row: spaceRow, led: spaceLed, fxBtn })

    syncStemButtons()
  }

  // ── LIVE CANVAS RENDERERS (CRISP DOT-MATRIX INSTRUMENT DISPLAYS) ──────────
  function drawScoreCanvas(state) {
    const rect = scoreCanvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = Math.max(240, Math.round(rect.width * dpr))
    const H = Math.max(120, Math.round(rect.height * dpr))
    if (scoreCanvas.width !== W || scoreCanvas.height !== H) {
      scoreCanvas.width = W
      scoreCanvas.height = H
    }
    const g = scoreCanvas.getContext('2d')
    g.save()
    g.scale(dpr, dpr)
    const w = W / dpr
    const h = H / dpr

    // Deep recessed display background + subtle 6px round-dot grid
    g.fillStyle = '#04070b'
    g.fillRect(0, 0, w, h)
    g.fillStyle = 'rgba(30, 46, 60, 0.35)'
    const step = 12
    for (let y = 26; y < h - 8; y += step) {
      for (let x = 8; x < w - 8; x += step) {
        g.fillRect(x, y, 1.5, 1.5)
      }
    }

    const t = state?.t ?? 0
    const windowBack = 3.2
    const windowAhead = 6.8
    const windowTotal = windowBack + windowAhead
    const xOf = (sec) => ((sec - (t - windowBack)) / windowTotal) * w
    const nowX = xOf(t)

    const { minMidi, maxMidi, guideNotes, voiceNotes, spokenSpans } = cachedScore
    const span = Math.max(12, maxMidi - minMidi)
    const padTop = 26
    const padBot = 14
    const yOf = (midi) => padTop + (1 - (midi - minMidi) / span) * (h - padTop - padBot)

    // Subtle octave lines (C3, C4, C5)
    g.strokeStyle = 'rgba(42, 62, 78, 0.4)'
    g.lineWidth = 1
    g.font = '700 9px "Doto", ui-monospace, monospace'
    g.fillStyle = 'rgba(93, 107, 102, 0.7)'
    for (let octMidi = 36; octMidi <= 84; octMidi += 12) {
      if (octMidi < minMidi || octMidi > maxMidi) continue
      const y = yOf(octMidi)
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(w, y)
      g.stroke()
      g.fillText(midiToNoteName(octMidi), 6, y - 3)
    }

    // 1. Two-Voice Harmonic Guide underlayer
    let activeProg = null
    for (const gn of guideNotes) {
      if (gn.end < t - windowBack || gn.start > t + windowAhead) continue
      const x1 = xOf(gn.start)
      const x2 = xOf(gn.end)
      const y = yOf(gn.midi)
      const isNow = t >= gn.start && t <= gn.end
      if (isNow && gn.progression) activeProg = gn.progression
      g.fillStyle = gn.role === 'bass'
        ? isNow ? 'rgba(95, 208, 180, 0.42)' : 'rgba(95, 208, 180, 0.16)'
        : isNow ? 'rgba(130, 195, 240, 0.34)' : 'rgba(130, 195, 240, 0.13)'
      g.fillRect(x1, y - 5, Math.max(2, x2 - x1 - 1), 10)
    }
    if (activeProg) {
      const bits = [activeProg.style, activeProg.chromatic, activeProg.from].filter(Boolean)
      scoreProgReadout.textContent = `guide: ${bits.join(' · ')}`
    } else {
      scoreProgReadout.textContent = cachedScore.guideNotes.length ? '2-voice guide active' : 'no guide track'
    }

    // 2. Spoken / Whispered cadence bands
    const spokenAudible = stems ? stems.isAudible('spoken') : true
    for (const sp of spokenSpans) {
      if (sp.end < t - windowBack || sp.at > t + windowAhead) continue
      const x1 = xOf(sp.at)
      const x2 = xOf(sp.end)
      const y = h - 24
      g.fillStyle = sp.whisper ? 'rgba(255, 217, 160, 0.24)' : 'rgba(255, 179, 71, 0.22)'
      g.globalAlpha = spokenAudible ? 1 : 0.22
      g.fillRect(x1, y - 6, Math.max(4, x2 - x1), 12)
      g.strokeStyle = sp.whisper ? '#ffd9a0' : '#ffb347'
      g.setLineDash(sp.whisper ? [2, 3] : [])
      g.strokeRect(x1, y - 6, Math.max(4, x2 - x1), 12)
      g.setLineDash([])
      g.globalAlpha = 1
    }

    // 3. Multi-Voice Choir MIDI Piano Roll
    const activeByVoice = new Map()
    for (const n of voiceNotes) {
      if (n.end < t - windowBack || n.start > t + windowAhead) continue
      const audible = stems ? stems.isAudible('voice', `voice:${n.voice}`) : true
      const x1 = xOf(n.start)
      const x2 = xOf(n.end)
      const y = yOf(n.midi)
      const col = VOICE_COLORS[n.voice % VOICE_COLORS.length]
      const isNow = t >= n.start && t <= n.end
      if (isNow) activeByVoice.set(n.voice, n)

      g.globalAlpha = audible ? (isNow ? 1 : 0.68) : 0.18
      g.fillStyle = col
      const barH = n.voice === 0 ? 7 : 5
      if (isNow && audible) {
        g.shadowColor = col
        g.shadowBlur = 10
      } else {
        g.shadowBlur = 0
      }
      g.fillRect(x1, y - barH / 2, Math.max(2.5, x2 - x1 - 1), barH)

      // Expressive blue-note bend curve indicator
      if (n.inflection) {
        g.strokeStyle = '#ffffff'
        g.lineWidth = 1.2
        g.beginPath()
        const lift = n.inflection === 'fall-b7' ? 5 : -5
        g.moveTo(x1, y + (n.inflection === 'fall-b7' ? 0 : lift))
        g.quadraticCurveTo((x1 + x2) / 2, y, x2, y + (n.inflection === 'fall-b7' ? lift : 0))
        g.stroke()
      }
    }
    g.shadowBlur = 0
    g.globalAlpha = 1

    // Glowing amber NOW playhead hairline
    g.strokeStyle = '#ffb347'
    g.lineWidth = 1.5
    g.shadowColor = '#ffb347'
    g.shadowBlur = 8
    g.beginPath()
    g.moveTo(nowX, 20)
    g.lineTo(nowX, h - 4)
    g.stroke()
    g.shadowBlur = 0

    // Live sounding pitch badges right beside the playhead
    g.font = '700 10px "Doto", ui-monospace, monospace'
    for (const [vIdx, note] of activeByVoice) {
      const y = yOf(note.midi)
      const col = VOICE_COLORS[vIdx % VOICE_COLORS.length]
      g.fillStyle = col
      g.fillText(midiToNoteName(note.midi), nowX + 6, y + 3)
    }

    g.restore()
    return activeByVoice
  }

  function drawSpectrumCanvas() {
    const rect = specCanvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = Math.max(120, Math.round(rect.width * dpr))
    const H = Math.max(36, Math.round(rect.height * dpr))
    if (specCanvas.width !== W || specCanvas.height !== H) {
      specCanvas.width = W
      specCanvas.height = H
    }
    const g = specCanvas.getContext('2d')
    g.save()
    g.scale(dpr, dpr)
    const w = W / dpr
    const h = H / dpr
    g.fillStyle = '#04070b'
    g.fillRect(0, 0, w, h)

    const cols = 8
    const rows = 6
    const colW = w / cols
    const rowH = h / rows
    for (let c = 0; c < cols; c++) {
      const v = Math.pow(clamp(smoothBands[c] * 2.2, 0, 1), 0.75)
      const litRows = Math.round(v * rows)
      const cx = colW * (c + 0.5)
      for (let r = 0; r < rows; r++) {
        const cy = h - rowH * (r + 0.5)
        const on = r < litRows
        const col = r >= rows - 1 ? '#ffb347' : r >= rows - 3 ? '#cfe6ff' : '#5fd0b4'
        g.fillStyle = on ? col : '#121c25'
        g.shadowColor = on ? col : 'transparent'
        g.shadowBlur = on ? 6 : 0
        g.beginPath()
        g.arc(cx, cy, on ? 2.7 : 1.5, 0, TAU)
        g.fill()
      }
    }
    g.shadowBlur = 0
    g.restore()
  }

  // ── PER-FRAME LIVE UPDATE ─────────────────────────────────────────────────
  function tick(state, audio, dt) {
    rebuildForSong(state)

    const session = state?.session
    const t = state?.t ?? 0
    const total = Math.max(1, state?.totalSeconds || session?.seconds || 1)
    const progressPct = clamp((t / total) * 100, 0, 100)

    // Smooth live audio levels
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

    // Rolling nonillion iteration counter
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

    // Live BPM pulse & traveling pipeline signal pips
    const partTempo = state?.part?.tempo !== undefined ? state.part.tempo : session?.tempo
    const isSilent = state?.part?.type === 'silence' || !state?.playing
    const bpm = isSilent || partTempo === null ? 0 : Number(partTempo) || 0
    if (bpm > 0 && !reducedMotion()) {
      beatPhase = (beatPhase + dt * (bpm / 60)) % 1
      pipPhase = (pipPhase + dt * (bpm / 60) * 3) % Math.max(1, busPips.length)
    }
    beatDot.classList.toggle('hit', bpm > 0 && beatPhase < 0.22)
    if (!reducedMotion() && state?.playing) {
      const activePip = Math.floor(pipPhase) % Math.max(1, busPips.length)
      for (let i = 0; i < busPips.length; i++) {
        busPips[i].classList.toggle('on', i === activePip || i === (activePip + 3) % busPips.length)
      }
    }

    // Top telemetry pills
    clockPill.textContent = `${fmtClock(t)} / ${fmtClock(session?.seconds || total)}`
    pacePill.textContent = partTempo === null ? 'free time' : bpm ? `${bpm} bpm` : `${session?.tempo || '—'} bpm`
    const mode = state?.part?.mode || session?.mode || '—'
    const pat = state?.part?.pattern || session?.pattern
    modePill.textContent = pat && pat !== 'free' ? `${mode} · ${pat}` : mode

    // Arrangement timeline playhead + active part highlight
    timelinePlayhead.style.left = `${progressPct.toFixed(2)}%`
    for (const ph of matrixPlayheads) ph.style.left = `${progressPct.toFixed(2)}%`
    let activePart = null
    for (const { el, part } of partNodes) {
      const isNow = t >= part.start && t < part.end
      el.classList.toggle('active', isNow)
      if (isNow) activePart = part
    }
    const compBits = [activePart?.type || state?.part?.type || '—', activePart?.pattern, activePart?.motif].filter(Boolean)
    compSubEl.textContent = compBits.join(' · ')
    partStampEl.textContent = activePart ? `${activePart.type} · ${activePart.mode}` : state?.playing ? 'airing live' : 'standing by'

    // Score & Two-Voice Guide canvas
    const activeByVoice = drawScoreCanvas(state)

    // Update live Chimera singer rows
    for (const sNode of singerNodes) {
      const note = activeByVoice.get(sNode.index)
      const sounding = Boolean(note && state?.playing)
      sNode.row.classList.toggle('sounding', sounding)
      sNode.led.classList.toggle('on', sounding)
      sNode.noteEl.textContent = sounding ? (note.flow ? 'flow' : midiToNoteName(note.midi)) : '—'
    }

    // Update live Musical Components activity LEDs & active Mix FX stamp
    const activeKinds = new Set()
    const activeMixTags = new Set()
    for (const b of cachedScore.trackBlocks) {
      if (t >= b.at - 0.05 && t <= b.tailEnd) {
        activeKinds.add(b.kind)
        if (b.mix?.reverb) activeMixTags.add(`rev ${Math.round(b.mix.reverb * 100)}%`)
        if (b.mix?.echo) activeMixTags.add(`echo ${b.mix.echoBeats || 0.75}b`)
        if (b.mix?.filter !== undefined && b.mix.filter < 0.99) activeMixTags.add('lp-flt')
      }
    }
    for (const [key, node] of stemNodes) {
      if (key === 'spaceFx') continue
      const firing = state?.playing && activeKinds.has(key)
      node.row.classList.toggle('sounding', firing)
      node.led.classList.toggle('on', firing)
    }
    fxSendStamp.textContent = activeMixTags.size ? [...activeMixTags].join(' · ') : 'dry · tactus synced'

    // Update synced master FX GR meters
    if (fxControls && rack) {
      const m = rack.meters?.()
      if (m) {
        fxControls.glueCard.setGr(m.glueGr)
        fxControls.limCard.setGr(m.limiterGr)
      }
    }

    // Spectrum + VU readout
    vuReadoutEl.textContent = `v ${Math.round(smoothVoice * 100)}% · m ${Math.round(smoothMusic * 100)}%`
    drawSpectrumCanvas()

    // Live lyric & Rezzy DJ word slit
    const introSpeech = state?.intro?.speech
    const rezzySpeaking = introSpeech && Number.isFinite(state?.rawT) && state.rawT < 0
    const lines = rezzySpeaking
      ? [{ kind: 'dj', text: `rezzy: ${introSpeech.words}` }]
      : (getWords?.() ?? [])
    const sig = lines.map((l) => `${l.kind}:${l.text}`).join('\n')
    if (sig !== lastWordSig) {
      lastWordSig = sig
      slitEl.replaceChildren(
        ...lines.map((line, idx) => {
          const isLast = idx === lines.length - 1
          const div = document.createElement('div')
          div.className = `rv-slit-line${!isLast ? ' older' : ''}${line.kind === 'spoken' ? ' spoken' : ''}${line.kind === 'dj' ? ' dj' : ''}${line.kind === 'bridge' || line.kind === 'interlude' ? ' bridge' : ''}`
          div.textContent = line.text
          if (isLast && line.text && line.kind !== 'bridge' && line.kind !== 'interlude') {
            const cur = document.createElement('span')
            cur.className = 'rv-cursor'
            div.appendChild(cur)
          }
          return div
        }),
      )
    }
  }

  buildStemList(new Set(), true)
  buildFxRack()
  stems?.subscribe?.(syncStemButtons)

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
    tick(getState?.() ?? {}, getAudioLevels?.() ?? {}, dt)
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
      window.space?.setPaused?.(true)
      tick(getState?.() ?? {}, getAudioLevels?.() ?? {}, 0.033)
      rafId = requestAnimationFrame(loop)
    } else {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      window.space?.setPaused?.(false)
    }
    onToggle?.(active)
  }

  return {
    isActive: () => active,
    setActive,
    toggle: () => setActive(!active),
  }
}
