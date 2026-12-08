// Hidden 2D dot-matrix "Radio View" — the still, eternal apparatus at the source
// of the broadcast, reachable only from behind the scientist's secret `iku` knob.
//
// Design principles:
// - Strictly 2D flat structural frame on ikuradio's 6 px round-dot grid over a
//   still `#05070b` void (no space nebulae, no fake 3D perspective, no reels).
// - Less is more: five physically honest, interconnected components:
//   1. Mathematically meshed 2D cog & belt/chain train driven by live BPM.
//   2. Left-side glass vocal valves moving smoothly with live voices & pitch.
//   3. Right-side hanging Tidal counterweights moving smoothly in unison.
//   4. Right-edge LED matrix relay rack pulsing with live audio bands & tracks.
//   5. Lower girder: rolling light-digit nonillion counter + tiny recessed word slit.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const TAU = Math.PI * 2

/**
 * Computes exact pitch radii, center positions, angular ratios, phase offsets,
 * and external belt tangent geometry for a 3-cog connected 2D train:
 *   - Gear A (`teethA`) meshes directly with Gear B (`teethB`) at `D = R_A + R_B`.
 *   - Gear B drives Gear C (`teethC`) via a taut external belt/chain at `beltSpan`.
 *
 * All rotational velocities and belt linear travel are mathematically locked:
 *   `omegaB = -omegaA * (teethA / teethB)`
 *   `omegaC =  omegaB * (teethB / teethC)`
 *   `beltLinearSpeed = omegaB * R_B = omegaC * R_C`
 */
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

  // External tangent angle between circles B and C (centers horizontal on y = originY)
  const sinAlpha = clamp((rC - rB) / beltSpan, -0.95, 0.95)
  const alpha = Math.asin(sinAlpha)
  // Top tangent goes from angle (-PI/2 - alpha) on B to (-PI/2 - alpha) on C
  const topAngle = -Math.PI / 2 - alpha
  const botAngle = Math.PI / 2 + alpha
  const bTop = { x: b.x + Math.cos(topAngle) * rB, y: b.y + Math.sin(topAngle) * rB }
  const cTop = { x: c.x + Math.cos(topAngle) * rC, y: c.y + Math.sin(topAngle) * rC }
  const cBot = { x: c.x + Math.cos(botAngle) * rC, y: c.y + Math.sin(botAngle) * rC }
  const bBot = { x: b.x + Math.cos(botAngle) * rB, y: b.y + Math.sin(botAngle) * rB }

  const topLen = Math.hypot(cTop.x - bTop.x, cTop.y - bTop.y)
  const cArcSweep = botAngle - topAngle // positive clockwise on canvas (y down)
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
    belt: {
      topAngle,
      botAngle,
      bTop,
      cTop,
      cBot,
      bBot,
      topLen,
      cArcSweep,
      cArcLen,
      botLen,
      bArcSweep,
      bArcLen,
      perimeter,
    },
  }
}

/**
 * Given Gear A's angle `thetaA` (radians, clockwise on canvas), returns exact
 * mathematically coupled angles for Gears A, B, C and linear belt distance `s` (px).
 */
export function cogAnglesAt(train, thetaA) {
  const { a, b, c } = train
  // Gear A & B mesh at the horizontal contact point (angle 0 on A meets angle PI on B):
  // when A has a tooth at 0, B must have a valley at PI => phase offset PI/teethB + PI*(1 - teethA/teethB)?
  // Exact meshing condition at contact (A angle = 0, B angle = PI):
  // Tooth centers of A are at thetaA + k*(TAU/Za); tooth centers of B are at thetaB + j*(TAU/Zb).
  // Require that when thetaA = 0, a tooth of A at angle 0 sits centered in a gap of B at angle PI:
  //   PI - thetaB0 = (m + 0.5) * (TAU / Zb)  =>  thetaB0 = PI - PI / Zb  (mod TAU / Zb).
  const phaseB = Math.PI - Math.PI / b.teeth
  const thetaB = -thetaA * (a.teeth / b.teeth) + phaseB
  // Belt wraps B and C externally without crossing: same rotational direction, v = omega * r
  const thetaC = thetaB * (b.r / c.r)
  // Positive belt travel along clockwise perimeter (bTop -> cTop -> cArc -> cBot -> bBot -> bArc)
  // equals deltaThetaB * rB
  const beltTravel = (thetaB - phaseB) * b.r
  return { thetaA, thetaB, thetaC, beltTravel }
}

/** Samples a point along the closed belt/chain perimeter at distance `dist` (mod perimeter). */
export function sampleBeltPoint(train, dist) {
  const { b, c, belt } = train
  const P = belt.perimeter
  let d = ((dist % P) + P) % P
  if (d < belt.topLen) {
    const t = d / belt.topLen
    return {
      x: belt.bTop.x + (belt.cTop.x - belt.bTop.x) * t,
      y: belt.bTop.y + (belt.cTop.y - belt.bTop.y) * t,
    }
  }
  d -= belt.topLen
  if (d < belt.cArcLen) {
    const a = belt.topAngle + (d / belt.cArcLen) * belt.cArcSweep
    return { x: c.x + Math.cos(a) * c.r, y: c.y + Math.sin(a) * c.r }
  }
  d -= belt.cArcLen
  if (d < belt.botLen) {
    const t = d / belt.botLen
    return {
      x: belt.cBot.x + (belt.bBot.x - belt.cBot.x) * t,
      y: belt.cBot.y + (belt.bBot.y - belt.cBot.y) * t,
    }
  }
  d -= belt.botLen
  const a = belt.botAngle + (d / belt.bArcLen) * belt.bArcSweep
  return { x: b.x + Math.cos(a) * b.r, y: b.y + Math.sin(a) * b.r }
}

/**
 * Formats an iteration integer string into `width` counter wheels (default 24),
 * returning each wheel's digit (`0..9`) and whether it is lit (part of the
 * significant number, never leading zeros).
 */
export function counterWheelsOf(iterationStr, width = 24) {
  const clean = String(iterationStr ?? '0').replace(/\D/g, '') || '0'
  const trimmed = clean.replace(/^0+/, '') || '0'
  const padded = trimmed.padStart(width, '0').slice(-width)
  const firstLit = Math.max(0, width - trimmed.length)
  return [...padded].map((ch, idx) => ({
    digit: Number(ch),
    lit: idx >= firstLit && trimmed !== '0',
  }))
}

/**
 * Advances a rolling light-digit drum smoothly toward `target` (mod 10) along
 * the shortest forward/nearest mechanical roll, returning the continuous position.
 */
export function stepRollingDigit(current, target, dt, speed = 7.5) {
  let diff = ((target - current) % 10 + 10) % 10
  if (diff > 5) diff -= 10
  if (Math.abs(diff) < 0.004) return target
  const step = diff * Math.min(1, dt * speed)
  return ((current + step) % 10 + 10) % 10
}

const RADIO_STYLES = `
#radio-stage {
  position: fixed;
  inset: 0;
  z-index: 3;
  background: #05070b;
  overflow: hidden;
  user-select: none;
}
body.radio-view #panel {
  z-index: 4;
}
body.radio-view #status:has(.carry) {
  position: fixed;
  left: 0;
  right: 0;
  top: 0.7rem;
  z-index: 4;
  text-align: center;
}
#radio-stage[hidden] {
  display: none !important;
}
#radio-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
/* Bottom mechanical girder overlay: rolling nonillion counter + recessed word slit + quiet stamp */
#radio-girder {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  padding: 0.7rem clamp(2.4rem, 4.6vw, 5.2rem) calc(0.95rem + env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) minmax(0, auto);
  align-items: end;
  gap: clamp(0.8rem, 1.8vw, 1.6rem);
  pointer-events: none;
}
#radio-counter {
  padding: 0.42rem 0.65rem 0.48rem;
  background: rgba(5, 8, 12, 0.94);
  border: 2px dotted #283846;
  border-radius: 0.4rem;
  box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.95);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
#radio-counter .rc-head {
  display: flex;
  justify-content: space-between;
  gap: 0.8rem;
  font-size: 0.62rem;
  letter-spacing: 0.12em;
  color: #546976;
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
  width: clamp(11px, 0.92vw, 17px);
  height: clamp(22px, 1.85vw, 34px);
  overflow: hidden;
  border-radius: 2px;
  background: linear-gradient(180deg, #06090e 0%, #101720 50%, #06090e 100%);
  border: 1px solid #1b2630;
}
#radio-counter .rc-wheel.lit {
  background: linear-gradient(180deg, #191005 0%, #2a1b08 50%, #140d04 100%);
  border-color: rgba(255, 179, 71, 0.55);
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
  font-size: clamp(0.72rem, 0.95vw, 1.05rem);
  color: #1f2b35;
  line-height: 1;
}
#radio-counter .rc-wheel.lit .rc-glyph {
  color: var(--glow, #ffb347);
  text-shadow: 0 0 9px rgba(255, 179, 71, 0.72);
}
#radio-slit {
  position: relative;
  height: clamp(4.6rem, 6.2vw, 6.4rem);
  padding: 0.55rem 1rem 0.55rem 1.35rem;
  background:
    radial-gradient(circle, rgba(20, 31, 42, 0.55) 0 1px, transparent 1.45px) 0 0 / 6px 6px,
    rgba(4, 7, 11, 0.94);
  border: 2px dotted #2c3e4d;
  border-radius: 0.4rem;
  box-shadow: inset 0 0 22px rgba(0, 0, 0, 0.92);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.2rem;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(rgba(0, 0, 0, 0.35), #000 38%);
  mask-image: linear-gradient(rgba(0, 0, 0, 0.35), #000 38%);
}
#radio-slit::before {
  content: '';
  position: absolute;
  left: 0.45rem;
  top: 0.55rem;
  bottom: 0.55rem;
  width: 6px;
  background: radial-gradient(circle, #3f6385 0 1.5px, transparent 2px) 0 0 / 6px 6px repeat-y;
}
#radio-slit .slit-line {
  font-size: clamp(0.85rem, 1.15vw, 1.25rem);
  line-height: 1.28;
  color: var(--chorus, #cfe6ff);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#radio-slit .slit-line.older {
  font-size: clamp(0.75rem, 0.95vw, 1rem);
  opacity: 0.55;
}
#radio-slit .slit-line.spoken {
  color: #ffd9a0;
}
#radio-slit .slit-line.bridge {
  color: var(--weather, #8a9a94);
  opacity: 0.6;
}
#radio-slit .slit-cursor {
  display: inline-block;
  width: 0.55em;
  height: 0.95em;
  vertical-align: -0.12em;
  margin-left: 0.15em;
  border-radius: 2px;
  background: var(--glow, #ffb347);
  box-shadow: 0 0 10px rgba(255, 179, 71, 0.75);
}
#radio-stamp {
  text-align: right;
  font-size: clamp(0.65rem, 0.78vw, 0.82rem);
  line-height: 1.45;
  color: #526773;
  letter-spacing: 0.06em;
  white-space: nowrap;
}
#radio-stamp .rs-name {
  color: var(--chorus, #cfe6ff);
  font-size: clamp(0.76rem, 0.92vw, 0.96rem);
}
#radio-stamp .rs-meta {
  color: var(--glow, #ffb347);
}
@media (max-width: 960px) {
  #radio-girder {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }
  #radio-stamp {
    display: none;
  }
  #radio-counter {
    justify-self: start;
  }
}
`

const WHEEL_COUNT = 22
const TRACK_LANES = [
  { key: 'voice', color: '#ffb347' },
  { key: 'bed', color: '#cfe6ff' },
  { key: 'drone', color: '#5fd0b4' },
  { key: 'drums', color: '#ffb347' },
  { key: 'pulse', color: '#cfe6ff' },
  { key: 'spoken', color: '#ffd9a0' },
]

/**
 * Mounts the hidden 2D dot-matrix Radio View controller.
 * Keeps zero DOM/canvas work running until `setActive(true)` is invoked from behind the `iku` knob.
 */
export function createRadioView({ getState, getAudioLevels, getWords, onToggle }) {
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
  stage.setAttribute('aria-label', 'Radio apparatus view')

  const canvas = document.createElement('canvas')
  canvas.id = 'radio-canvas'
  canvas.setAttribute('aria-hidden', 'true')

  const girder = document.createElement('div')
  girder.id = 'radio-girder'

  // Rolling nonillion counter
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
    // 11 glyphs (0..9 + wrap 0) so rolling 9 -> 0 slides smoothly upward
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

  // Recessed word slit
  const slitEl = document.createElement('div')
  slitEl.id = 'radio-slit'

  // Minimal station stamp
  const stampEl = document.createElement('div')
  stampEl.id = 'radio-stamp'
  const stampName = document.createElement('div')
  stampName.className = 'rs-name'
  const stampMeta = document.createElement('div')
  stampMeta.className = 'rs-meta'
  const stampFoot = document.createElement('div')
  stampFoot.textContent = 'ikurad.io · radio'
  stampEl.append(stampName, stampMeta, stampFoot)

  girder.append(counterEl, slitEl, stampEl)
  stage.append(canvas, girder)
  document.body.appendChild(stage)

  // Offscreen light-field buffer quantized onto the exact 6 px round-dot grid
  const off = document.createElement('canvas')
  const offCtx = off.getContext('2d', { willReadFrequently: true })
  const outCtx = canvas.getContext('2d')

  let active = false
  let rafId = 0
  let lastTs = 0
  let lastDrawTs = 0
  let thetaA = 0
  let beatPhase = 0
  let smoothVoice = 0
  let smoothMusic = 0
  const smoothBands = new Float32Array(8)
  const smoothValvePitch = [0.45, 0.35, 0.25]
  const smoothValveEnergy = [0, 0, 0]
  const smoothWeightPos = [0.5, 0.5, 0.5, 0.5, 0.5]
  let lastWordSig = ''
  let lastCounterSong = ''

  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false

  function resize() {
    const w = Math.max(320, Math.floor(window.innerWidth))
    const h = Math.max(240, Math.floor(window.innerHeight))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      // Render light field at 1/2 scale (still 3 px per 6 px dot!) for crisp, silky-fast 30fps quantization
      off.width = Math.max(160, Math.floor(w / 2))
      off.height = Math.max(120, Math.floor(h / 2))
    }
  }

  /** Draws a strictly flat 2D structural truss beam (horizontal or vertical). */
  function drawTruss2D(g, x1, y1, x2, y2, thickness, color, braceColor, bays) {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const nx = (-dy / len) * (thickness / 2)
    const ny = (dx / len) * (thickness / 2)
    g.strokeStyle = color
    g.lineWidth = 2.4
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
      g.lineTo(bx - nx, by - ny)
      g.moveTo(ax - nx, ay - ny)
      g.lineTo(bx + nx, by + ny)
      g.moveTo(ax + nx, ay + ny)
      g.lineTo(ax - nx, ay - ny)
    }
    g.stroke()
  }

  /** Draws one 2D involute-profile gear centered at (cx, cy) with exact pitch radius r and teeth count. */
  function drawGear2D(g, gear, angle, module, rimCol, litAccent) {
    const { x, y, r, teeth } = gear
    const addendum = module * 0.42
    const dedendum = module * 0.48
    const outerR = r + addendum
    const rootR = Math.max(6, r - dedendum)
    const step = TAU / teeth

    g.save()
    g.translate(x, y)
    g.rotate(angle)

    // Gear perimeter with crisp trapezoidal teeth centered on pitch circle `r`
    g.beginPath()
    for (let i = 0; i < teeth; i++) {
      const base = i * step
      const a0 = base - step * 0.30
      const a1 = base - step * 0.16
      const a2 = base + step * 0.16
      const a3 = base + step * 0.30
      const p0x = Math.cos(a0) * rootR
      const p0y = Math.sin(a0) * rootR
      if (i === 0) g.moveTo(p0x, p0y)
      else g.lineTo(p0x, p0y)
      g.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR)
      g.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR)
      g.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR)
    }
    g.closePath()
    g.fillStyle = 'rgba(18, 28, 38, 0.92)'
    g.fill()
    g.strokeStyle = rimCol
    g.lineWidth = 2.2
    g.stroke()

    // Inner web ring + spokes
    g.strokeStyle = rimCol
    g.lineWidth = 1.8
    g.beginPath()
    g.arc(0, 0, rootR * 0.72, 0, TAU)
    g.stroke()
    g.beginPath()
    g.arc(0, 0, rootR * 0.24, 0, TAU)
    g.stroke()
    const spokes = teeth >= 16 ? 6 : 4
    for (let s = 0; s < spokes; s++) {
      const sa = (s / spokes) * TAU
      g.beginPath()
      g.moveTo(Math.cos(sa) * rootR * 0.24, Math.sin(sa) * rootR * 0.24)
      g.lineTo(Math.cos(sa) * rootR * 0.72, Math.sin(sa) * rootR * 0.72)
      g.stroke()
    }

    // Single glowing index pin on tooth 0 so rotation speed is immediately readable
    g.fillStyle = litAccent
    g.shadowColor = litAccent
    g.shadowBlur = 8
    g.beginPath()
    g.arc(rootR * 0.5, 0, 2.4, 0, TAU)
    g.fill()
    g.shadowBlur = 0

    // Axle hub
    g.fillStyle = '#7b8f9c'
    g.beginPath()
    g.arc(0, 0, 3.2, 0, TAU)
    g.fill()
    g.restore()
  }

  /** Extracts active singer normalized pitch (0..1) and active flag from the live Session at song time `t`. */
  function readValves(state) {
    const session = state?.session
    const t = state?.t ?? 0
    const count = Math.max(1, Math.min(3, session?.singers?.length || 3))
    const out = []
    for (let i = 0; i < count; i++) {
      let singing = false
      let normPitch = 0.45 - i * 0.08
      if (session?.recordings?.length) {
        for (const r of session.recordings) {
          if (r.kind !== 'voice' || (r.voice ?? 0) !== i) continue
          if (t < r.at || t > r.at + (r.seconds ?? 0)) continue
          singing = true
          const notes = r.take?.notes
          const bpm = r.take?.bpm || session.tempo || 86
          if (notes?.length) {
            const curBeat = ((t - r.at) * bpm) / 60
            let acc = 0
            for (const [midi, dur] of notes) {
              if (curBeat >= acc && curBeat <= acc + dur) {
                if (midi > 0) normPitch = clamp((midi - 46) / 28, 0.08, 0.94)
                else singing = false
                break
              }
              acc += dur
            }
          }
          break
        }
      }
      out.push({
        isLead: i === 0,
        singing,
        normPitch,
      })
    }
    return out
  }

  /** Extracts up to 5 normalized Tide levels (0..1) for the hanging right-side counterweights. */
  function readTideWeights(state) {
    const tides = state?.iteration?.tides ?? state?.session?.iterations?.[0]?.tides ?? []
    const vals = []
    for (const t of tides) {
      if (!t || t.phase === 'resting' || !Number.isFinite(t.value)) continue
      let s
      if (t.slug === 'verse-ceiling') s = clamp((5 - t.value) / 3, 0, 1)
      else if (t.slug === 'chorus-ceiling') s = clamp((3 - t.value) / 3, 0, 1)
      else if (t.value >= 0 && t.value <= 1) s = t.value
      else continue
      if (s >= 0.25) vals.push({ s, phase: t.phase })
    }
    vals.sort((a, b) => b.s - a.s)
    const picked = vals.slice(0, 5)
    while (picked.length < 4) picked.push({ s: 0.35 + picked.length * 0.12, phase: 'holding' })
    return picked
  }

  /** Determines which of the 6 track lanes are sounding right now. */
  function readActiveLanes(state) {
    const activeSet = new Set()
    const session = state?.session
    const t = state?.t ?? 0
    if (session?.recordings?.length) {
      for (const r of session.recordings) {
        const end = (r.at ?? 0) + (r.seconds ?? 0) + (r.fade ?? 0)
        if (t >= (r.at ?? 0) - 0.05 && t <= end) {
          activeSet.add(r.kind === 'spoken' || r.speech ? 'spoken' : r.kind)
        }
      }
    }
    return activeSet
  }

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

    // Minimal stamp on bottom-right girder
    stampName.textContent = session?.name || (session?.song ? `Song ${songText}` : 'standing by')
    const partType = state?.part?.type ?? ''
    const tempo = state?.part?.tempo !== undefined ? state.part.tempo : session?.tempo
    const pace = tempo === null ? 'free time' : tempo ? `${tempo} bpm` : ''
    const mode = state?.part?.mode ?? session?.mode ?? ''
    stampMeta.textContent = [partType, pace, mode].filter(Boolean).join(' · ')

    // Recessed word slit (mirrors live typed lines from #output cleanly)
    const lines = getWords?.() ?? []
    const sig = lines.map((l) => `${l.kind}:${l.text}`).join('\n')
    if (sig !== lastWordSig) {
      lastWordSig = sig
      slitEl.replaceChildren(
        ...lines.map((line, idx) => {
          const isLast = idx === lines.length - 1
          const div = document.createElement('div')
          div.className = `slit-line${!isLast ? ' older' : ''}${line.kind === 'spoken' ? ' spoken' : ''}${line.kind === 'bridge' || line.kind === 'interlude' ? ' bridge' : ''}`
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

  function drawFrame(state, audio, dt) {
    const W = off.width
    const H = off.height
    const g = offCtx

    // Smooth live audio energy & 8-band spectrum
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

    // Advance mathematically locked cog train at exact live BPM (halts smoothly in free time / silence)
    const partTempo = state?.part?.tempo !== undefined ? state.part.tempo : state?.session?.tempo
    const isSilent = state?.part?.type === 'silence' || !state?.playing
    const bpm = isSilent || partTempo === null ? 0 : Number(partTempo) || 0
    const motionScale = reducedMotion() ? 0 : 1
    const teethA = 20
    if (bpm > 0 && motionScale > 0) {
      const beatsPerSec = bpm / 60
      beatPhase = (beatPhase + dt * beatsPerSec) % 1
      // Subtle escapement pulse modulated onto exact average speed: 1 tooth per beat!
      thetaA += dt * (TAU / teethA) * beatsPerSec
    }

    // Clear to still deep void
    g.fillStyle = '#05070b'
    g.fillRect(0, 0, W, H)

    // Strict 2D structural frame (top beam, bottom girder, side columns, upper horizontal drive beam)
    const padX = Math.max(18, Math.round(W * 0.026))
    const topY = Math.max(22, Math.round(H * 0.068))
    const botY = Math.round(H * 0.815)
    const shaftY = Math.round(H * 0.21)

    drawTruss2D(g, 0, topY, W, topY, 20, '#364b5d', '#22313e', 28)
    drawTruss2D(g, 0, botY, W, botY, 22, '#364b5d', '#22313e', 28)
    drawTruss2D(g, padX, topY, padX, H, 18, '#304354', '#1d2a36', 16)
    drawTruss2D(g, W - padX, topY, W - padX, H, 18, '#304354', '#1d2a36', 16)

    // --- 1. CONNECTED 2D COG & CHAIN TRAIN (Upper-center, mathematically meshed) ---
    const mod = clamp(Math.min(W, H) * 0.0068, 2.4, 4.4)
    const cogOriginX = Math.round(W * 0.34)
    const beltSpan = Math.round(W * 0.165)
    const train = buildCogTrain({
      module: mod,
      teethA,
      teethB: 12,
      teethC: 16,
      originX: cogOriginX,
      originY: shaftY,
      beltSpan,
    })
    const { thetaB, thetaC, beltTravel } = cogAnglesAt(train, thetaA)

    // Upper horizontal drive shaft running cleanly from Gear C right to the counterweight pulleys
    const weightsEndX = Math.round(W * 0.795)
    g.strokeStyle = '#3f5669'
    g.lineWidth = 3.2
    g.beginPath()
    g.moveTo(train.c.x, shaftY)
    g.lineTo(weightsEndX, shaftY)
    g.stroke()

    // Vertical mounting struts anchoring the 3 gears rigidly to the top 2D truss
    g.strokeStyle = '#2f4252'
    g.lineWidth = 2.8
    for (const gear of [train.a, train.b, train.c]) {
      g.beginPath()
      g.moveTo(gear.x, topY + 10)
      g.lineTo(gear.x, gear.y)
      g.stroke()
    }

    // Continuous taut belt/chain backing along exact external tangents + pulley arcs so zero links drop
    g.strokeStyle = 'rgba(105, 132, 154, 0.58)'
    g.lineWidth = 2.4
    g.beginPath()
    g.moveTo(train.belt.bTop.x, train.belt.bTop.y)
    g.lineTo(train.belt.cTop.x, train.belt.cTop.y)
    g.arc(train.c.x, train.c.y, train.c.r, train.belt.topAngle, train.belt.botAngle, false)
    g.lineTo(train.belt.bBot.x, train.belt.bBot.y)
    g.arc(train.b.x, train.b.y, train.b.r, train.belt.botAngle, train.belt.topAngle + TAU, false)
    g.stroke()

    // Moving chain-pin links traveling at exact tangential speed `v = omegaB * rB`
    const linkPitch = Math.max(7.5, mod * 2.6)
    const linkCount = Math.max(12, Math.floor(train.belt.perimeter / linkPitch))
    const actualPitch = train.belt.perimeter / linkCount
    for (let i = 0; i < linkCount; i++) {
      const pt = sampleBeltPoint(train, i * actualPitch + beltTravel)
      const isPin = i % 3 === 0
      g.fillStyle = isPin ? '#ffb347' : '#a8c0d4'
      g.beginPath()
      g.arc(pt.x, pt.y, isPin ? 2.8 : 1.9, 0, TAU)
      g.fill()
    }

    // Draw the 3 mathematically meshed gears
    const beatPulse = bpm > 0 ? Math.exp(-beatPhase * 5.5) : 0
    drawGear2D(g, train.a, thetaA, mod, '#4d6578', beatPulse > 0.35 ? '#ffe3a3' : '#ffb347')
    drawGear2D(g, train.b, thetaB, mod, '#465d70', '#cfe6ff')
    drawGear2D(g, train.c, thetaC, mod, '#4d6578', '#5fd0b4')

    // --- 2. LEFT-SIDE GLASS VOCAL VALVES (2D flat, moving smoothly in unison with voices) ---
    const valves = readValves(state)
    const valveAreaL = Math.round(W * 0.085)
    const valveAreaW = Math.round(W * 0.21)
    const valveTop = Math.round(H * 0.31)
    const valveBot = Math.round(H * 0.69)
    const valveH = valveBot - valveTop
    const spacing = valveAreaW / Math.max(1, valves.length)
    const tubeR = clamp(spacing * 0.32, 13, 25)
    const firstX = valveAreaL + spacing * 0.5
    const lastX = valveAreaL + spacing * (valves.length - 0.5)

    // Flat 2D brass manifold connecting the valves to the top truss and bottom girder
    g.strokeStyle = '#634f34'
    g.lineWidth = 4.5
    g.beginPath()
    g.moveTo(firstX, valveTop - 16)
    g.lineTo(lastX, valveTop - 16)
    g.moveTo(firstX, valveBot + 16)
    g.lineTo(lastX, valveBot + 16)
    const midManifoldX = (firstX + lastX) / 2
    g.moveTo(midManifoldX, topY + 10)
    g.lineTo(midManifoldX, valveTop - 16)
    g.moveTo(midManifoldX, valveBot + 16)
    g.lineTo(midManifoldX, botY - 11)
    g.stroke()

    valves.forEach((v, idx) => {
      const vx = valveAreaL + spacing * (idx + 0.5)
      // Smooth pitch & energy in unison across the choir
      const targetEnergy = v.singing ? clamp(0.45 + smoothVoice * 1.4, 0.45, 1) : 0.08
      smoothValvePitch[idx] += (v.normPitch - smoothValvePitch[idx]) * Math.min(1, dt * 8)
      smoothValveEnergy[idx] += (targetEnergy - smoothValveEnergy[idx]) * Math.min(1, dt * 9)
      const energy = smoothValveEnergy[idx]
      const pitch = smoothValvePitch[idx]
      const col = v.isLead ? '#ffb347' : '#cfe6ff'
      const core = v.isLead ? '#fff0cc' : '#ffffff'

      // Valve radiance
      if (energy > 0.14) {
        const rg = g.createRadialGradient(vx, valveTop + valveH * (1 - pitch * 0.5), 4, vx, valveTop + valveH * 0.48, tubeR * 3.4)
        rg.addColorStop(0, v.isLead ? `rgba(255, 179, 71, ${(energy * 0.42).toFixed(2)})` : `rgba(180, 222, 255, ${(energy * 0.34).toFixed(2)})`)
        rg.addColorStop(1, 'rgba(5, 7, 11, 0)')
        g.fillStyle = rg
        g.fillRect(vx - tubeR * 3.4, valveTop - 24, tubeR * 6.8, valveH + 48)
      }

      // Top & bottom 2D brass caps
      g.fillStyle = '#53432d'
      g.fillRect(vx - tubeR - 2, valveTop - 16, (tubeR + 2) * 2, 16)
      g.fillRect(vx - tubeR - 2, valveBot, (tubeR + 2) * 2, 16)

      // 2D glass cylinder outline
      g.fillStyle = 'rgba(8, 14, 21, 0.86)'
      g.fillRect(vx - tubeR, valveTop, tubeR * 2, valveH)
      g.strokeStyle = energy > 0.25 ? 'rgba(180, 210, 232, 0.52)' : 'rgba(95, 120, 140, 0.32)'
      g.lineWidth = 1.8
      g.strokeRect(vx - tubeR, valveTop, tubeR * 2, valveH)

      // Lower accordion bellows (compress/expand gently in unison with voice energy!)
      const bellowsBase = valveBot - 8
      const bellowsStep = (6.2 + energy * 2.2) * (valveH / 195)
      for (let b = 0; b < 7; b++) {
        const by = bellowsBase - b * bellowsStep
        const bw = tubeR - 5 - (b % 2) * 3.5
        g.strokeStyle = b === 6 && energy > 0.2 ? col : '#405363'
        g.lineWidth = 2.4
        g.beginPath()
        g.moveTo(vx - bw, by)
        g.lineTo(vx + bw, by)
        g.stroke()
      }

      // Vertical pitch filament (rises with real MIDI pitch, brightens with vocal energy)
      const filBot = valveBot - bellowsStep * 7.4
      const filSpan = Math.max(18, filBot - (valveTop + 14))
      const filTop = filBot - filSpan * (0.18 + 0.78 * pitch)
      g.strokeStyle = col
      g.globalAlpha = 0.2 + 0.8 * energy
      g.shadowColor = col
      g.shadowBlur = 12 * energy
      g.lineWidth = 5.5 + energy * 3
      g.beginPath()
      g.moveTo(vx, filTop)
      g.lineTo(vx, filBot)
      g.stroke()
      g.strokeStyle = core
      g.lineWidth = 2.2
      g.beginPath()
      g.moveTo(vx, filTop + 2)
      g.lineTo(vx, filBot - 2)
      g.stroke()
      g.shadowBlur = 0
      g.globalAlpha = 1
    })

    // --- 3. RIGHT-SIDE HANGING COUNTERWEIGHTS (Tides, moving smoothly in unison) ---
    const weights = readTideWeights(state)
    const wStartX = Math.round(W * 0.635)
    const wSpanX = Math.max(60, weightsEndX - wStartX)
    const wStepX = wSpanX / Math.max(1, weights.length - 1)
    const unisonBreath = (smoothVoice * 0.6 + smoothMusic * 0.4) * 14 + Math.sin(thetaC) * 4

    weights.forEach((w, idx) => {
      const wx = Math.round(wStartX + idx * wStepX)
      smoothWeightPos[idx] += (w.s - smoothWeightPos[idx]) * Math.min(1, dt * 3)
      const maxDrop = Math.round((botY - shaftY) * 0.58)
      // Higher Tide strength pulls the counterweight higher toward the shaft, breathing in unison with music!
      const drop = clamp(32 + (1 - smoothWeightPos[idx]) * maxDrop - unisonBreath * (0.65 + 0.35 * smoothWeightPos[idx]), 26, maxDrop + 22)
      const wy = shaftY + drop

      // Pulley on the horizontal drive shaft
      g.fillStyle = '#384c5c'
      g.beginPath()
      g.arc(wx, shaftY, 6, 0, TAU)
      g.fill()

      // Vertical chain links descending to counterweight
      g.strokeStyle = '#485d6e'
      g.lineWidth = 1.6
      g.setLineDash([3, 3])
      g.beginPath()
      g.moveTo(wx, shaftY + 6)
      g.lineTo(wx, wy)
      g.stroke()
      g.setLineDash([])

      // 2D flat hanging brass counterweight cylinder
      const cw = 18
      const ch = 28
      g.fillStyle = '#534025'
      g.fillRect(wx - cw / 2, wy, cw, ch)
      g.strokeStyle = '#8b6d41'
      g.lineWidth = 1.5
      g.strokeRect(wx - cw / 2, wy, cw, ch)

      // Glowing indicator band across middle of weight (amber rising, blue holding, teal falling)
      const bandCol = w.phase === 'rising' ? '#ffb347' : w.phase === 'falling' ? '#5fd0b4' : '#cfe6ff'
      g.strokeStyle = bandCol
      g.shadowColor = bandCol
      g.shadowBlur = 8
      g.lineWidth = 2.6
      g.beginPath()
      g.moveTo(wx - cw / 2 + 1, wy + ch / 2)
      g.lineTo(wx + cw / 2 - 1, wy + ch / 2)
      g.stroke()
      g.shadowBlur = 0
    })

    // --- 4. RIGHT-EDGE LED MATRIX RELAY RACK (Keeper! Pulsing with live audio bands & tracks) ---
    const rackW = clamp(Math.round(W * 0.125), 88, 136)
    const rackH = Math.round((botY - topY) * 0.72)
    const rackX = W - padX - rackW - 14
    const rackY = Math.round(topY + (botY - topY - rackH) * 0.52)

    g.fillStyle = '#090e14'
    g.fillRect(rackX, rackY, rackW, rackH)
    g.strokeStyle = '#364a5b'
    g.lineWidth = 2
    g.strokeRect(rackX, rackY, rackW, rackH)

    const activeLanes = readActiveLanes(state)
    const laneH = (rackH - 16) / TRACK_LANES.length
    TRACK_LANES.forEach((lane, idx) => {
      const ly = rackY + 8 + idx * laneH
      const isLit = activeLanes.has(lane.key)
      g.fillStyle = isLit ? '#111b24' : '#080c11'
      g.fillRect(rackX + 6, ly + 2, rackW - 12, laneH - 5)
      g.strokeStyle = isLit ? '#334859' : '#18222c'
      g.lineWidth = 1.2
      g.strokeRect(rackX + 6, ly + 2, rackW - 12, laneH - 5)

      // 8-column LED matrix row pulsing with live frequency bands
      const cols = 8
      const padIn = 12
      const stepX = (rackW - padIn * 2) / (cols - 1)
      const bandEnergy = lane.key === 'voice' || lane.key === 'spoken' ? smoothVoice : smoothBands[idx % 8] * 0.75 + smoothMusic * 0.45
      for (let c = 0; c < cols; c++) {
        const lx = rackX + padIn + c * stepX
        const bandVal = smoothBands[c] ?? 0
        const threshold = (c + 0.5) / cols
        const topOn = isLit && (bandVal > 0.12 + (c % 3) * 0.08 || bandEnergy > threshold * 0.75)
        const botOn = isLit && bandEnergy * 1.15 > threshold

        // Upper indicator LEDs
        g.fillStyle = topOn ? lane.color : '#1b2630'
        if (topOn) {
          g.shadowColor = lane.color
          g.shadowBlur = 7
        } else {
          g.shadowBlur = 0
        }
        g.beginPath()
        g.arc(lx, ly + laneH * 0.34, topOn ? 2.7 : 1.7, 0, TAU)
        g.fill()

        // Lower level bar LEDs
        g.shadowBlur = 0
        g.fillStyle = botOn ? (c >= 6 ? '#ffb347' : lane.color) : '#151f28'
        g.beginPath()
        g.arc(lx, ly + laneH * 0.68, botOn ? 2.2 : 1.4, 0, TAU)
        g.fill()
      }
    })

    // Subtle Perspective indicator bulb mounted cleanly beside the top of the relay rack
    const hasPersp = (state?.session?.perspectives?.length ?? 0) > 0
    g.fillStyle = hasPersp ? '#ffb347' : '#18232d'
    if (hasPersp) {
      g.shadowColor = '#ffb347'
      g.shadowBlur = 12
    }
    g.beginPath()
    g.arc(rackX - 14, rackY + 14, 4.2, 0, TAU)
    g.fill()
    g.shadowBlur = 0

    // =========================================================================
    // QUANTIZE THE 2D LIGHT FIELD ONTO IKURADIO'S EXACT 6 px ROUND-DOT MATRIX
    // =========================================================================
    const CW = canvas.width
    const CH = canvas.height
    outCtx.fillStyle = '#05070b'
    outCtx.fillRect(0, 0, CW, CH)

    const img = g.getImageData(0, 0, W, H).data
    const pitch = 6
    const cols = Math.floor(CW / pitch)
    const rows = Math.floor(CH / pitch)
    const sxScale = W / CW
    const syScale = H / CH

    for (let row = 0; row < rows; row++) {
      const cy = row * pitch + 3
      const sy = Math.min(H - 2, Math.floor(cy * syScale))
      for (let col = 0; col < cols; col++) {
        const cx = col * pitch + 3
        const sx = Math.min(W - 2, Math.floor(cx * sxScale))
        // 2x2 neighborhood max-blend keeps fine 2D chains, teeth, and struts crisp on the 6 px grid
        const p0 = (sy * W + sx) * 4
        const p1 = (sy * W + sx + 1) * 4
        const p2 = ((sy + 1) * W + sx) * 4
        const p3 = ((sy + 1) * W + sx + 1) * 4
        const r = (img[p0] + img[p1] + img[p2] + img[p3]) * 0.25
        const gr = (img[p0 + 1] + img[p1 + 1] + img[p2 + 1] + img[p3 + 1]) * 0.25
        const b = (img[p0 + 2] + img[p1 + 2] + img[p2 + 2] + img[p3 + 2]) * 0.25

        const lum = Math.max(0, (0.299 * r + 0.587 * gr + 0.114 * b - 6) / 249)
        if (lum < 0.015) {
          // Quiet unlit 6 px matrix background dot
          outCtx.fillStyle = '#090e14'
          outCtx.beginPath()
          outCtx.arc(cx, cy, 0.9, 0, TAU)
          outCtx.fill()
          continue
        }
        const radius = 1.05 + Math.pow(lum, 0.72) * 1.85
        const lift = 1.18 + lum * 0.25
        outCtx.fillStyle = `rgb(${Math.min(255, Math.round(r * lift))},${Math.min(255, Math.round(gr * lift))},${Math.min(255, Math.round(b * lift))})`
        outCtx.beginPath()
        outCtx.arc(cx, cy, radius, 0, TAU)
        outCtx.fill()
      }
    }
  }

  function loop(ts) {
    if (!active) return
    rafId = requestAnimationFrame(loop)
    if (document.hidden) {
      lastTs = ts
      return
    }
    // Pace to ~30fps for silky motion on the 6 px dot grid with low CPU usage
    if (ts - lastDrawTs < 30) return
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.033
    lastTs = ts
    lastDrawTs = ts
    resize()
    const state = getState?.() ?? {}
    const audio = getAudioLevels?.() ?? {}
    updateDom(state, dt)
    drawFrame(state, audio, dt)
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
      // Pause #space WebGL while the still Radio view covers the screen
      window.space?.setPaused?.(true)
      rafId = requestAnimationFrame(loop)
    } else {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      window.space?.setPaused?.(false)
    }
    onToggle?.(active)
  }

  window.addEventListener('resize', () => {
    if (active) resize()
  })

  return {
    isActive: () => active,
    setActive,
    toggle: () => setActive(!active),
  }
}
