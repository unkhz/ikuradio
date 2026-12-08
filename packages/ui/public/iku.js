// The Scientist's Secret "iku knob" & Live Web Audio Effect Rack.
//
// Part of the ikuradio performance-art lore: never advertised in the public UI,
// revealed only when the scientist types "iku" anywhere in the browser. Sits
// right beside the public tuning knob and opens a modular scientist menu whose
// first tool is a physical-rack-inspired live Web Audio effect mixer.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

/** Pure formatting helpers for live rack readouts (exported for unit tests). */
export function formatRackReadouts(state) {
  const voiceDb = `${state.voiceDb > 0 ? '+' : ''}${state.voiceDb.toFixed(1)} dB`
  const bandDb = `${state.bandDb > 0 ? '+' : ''}${state.bandDb.toFixed(1)} dB`
  const glueThresh = Math.round(-8 - 20 * state.glueDrive)
  const glueRatio = (1.7 + 4.0 * state.glueDrive).toFixed(1)
  const echoPct = `${Math.round(state.echoMix * 100)}%`
  const lpHz = Math.round(5200 * (1100 / 5200) ** state.echoWarmth)
  const lpLabel = lpHz >= 1000 ? `${(lpHz / 1000).toFixed(1)}k` : `${lpHz}`
  const pocketDb = (-1.5 - 6.36 * state.echoWarmth).toFixed(1)
  const ceilingDb = `${state.limiterCeiling.toFixed(0)} dB`
  return {
    voice: state.voiceOn ? `${voiceDb} · band ${bandDb}` : `muted · band ${bandDb}`,
    glue: state.glueOn ? `${glueThresh} dB · ${glueRatio}:1` : 'bypass',
    echo: state.echoOn ? `0.5s · ${echoPct}` : 'bypass',
    echoShape: state.echoOn && state.echoShapeOn ? `lp ${lpLabel} · ${pocketDb} dB` : state.echoOn ? 'raw echo' : 'idle',
    limiter: state.limiterOn ? `${ceilingDb} · 12:1` : 'bypass',
  }
}

/** Pure knob value math: maps normalized 0..1 to [min, max] snapped to step. */
export function normToValue(norm, min, max, step) {
  const raw = min + clamp(norm, 0, 1) * (max - min)
  if (!step) return raw
  const snapped = Math.round(raw / step) * step
  return Number(clamp(snapped, min, max).toFixed(4))
}

export function valueToNorm(value, min, max) {
  if (max <= min) return 0
  return clamp((value - min) / (max - min), 0, 1)
}

const IKU_STYLES = `
#iku-knob {
  position: fixed;
  top: 0.7rem;
  right: 4.05rem;
  z-index: 5;
  width: 2.6rem;
  height: 2.6rem;
  padding: 0;
  background: none;
  border: 0 none;
  cursor: pointer;
  color: var(--weather);
  animation: iku-arrive 0.55s ease-out;
}
#iku-knob[hidden],
#iku-panel[hidden] {
  display: none !important;
}
#iku-knob svg {
  width: 100%;
  height: 100%;
  transition: transform 0.4s;
}
#iku-knob[aria-expanded='true'] svg {
  transform: rotate(70deg);
}
#iku-knob:hover,
#iku-knob:focus-visible {
  color: var(--glow);
}
@keyframes iku-arrive {
  0% { opacity: 0; transform: scale(0.72) rotate(-45deg); }
  65% { opacity: 1; transform: scale(1.08) rotate(8deg); }
  100% { opacity: 1; transform: scale(1) rotate(0deg); }
}
#iku-panel {
  position: fixed;
  top: 3.6rem;
  right: 0.9rem;
  z-index: 4;
  width: min(25rem, calc(100vw - 1.8rem));
  max-height: calc(100dvh - 4.5rem);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--seam) transparent;
  box-sizing: border-box;
  padding: 0.85rem 0.95rem 0.9rem;
  background:
    radial-gradient(circle, #141d25 0 1px, transparent 1.4px) 0 0 / var(--pitch, 8px) var(--pitch, 8px),
    var(--hull);
  border: 2px dotted var(--seam);
  border-radius: 0.8rem 0.2rem 0.8rem 0.8rem;
  font-size: 0.84rem;
  color: var(--weather);
}
#iku-panel .iku-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding-bottom: 0.6rem;
  margin-bottom: 0.65rem;
  border-bottom: 2px dotted var(--seam);
}
#iku-panel .iku-title {
  letter-spacing: 0.08em;
  color: var(--glow);
  font-size: 0.82rem;
}
#iku-panel .iku-menu {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}
#iku-panel .iku-menu button {
  font: inherit;
  font-size: 0.78rem;
  color: var(--weather);
  background: none;
  border: 2px dotted var(--seam);
  border-radius: 0.35rem;
  padding: 0.16rem 0.55rem;
  cursor: pointer;
}
#iku-panel .iku-menu button[aria-selected='true'],
#iku-panel .iku-menu button[aria-pressed='true'] {
  color: var(--chorus);
  border-color: var(--glow);
}
/* Physical studio effect rack */
.iku-rack {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.iku-patch {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  height: 1.05rem;
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  color: var(--edge);
  opacity: 0.82;
  user-select: none;
}
.iku-patch::before,
.iku-patch::after {
  content: '';
  flex: 1;
  border-top: 1px dotted var(--seam);
}
.iku-patch.iku-branch {
  color: var(--weather);
  opacity: 0.68;
}
.iku-unit {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.65rem;
  padding: 0.52rem 0.7rem;
  background: rgba(6, 10, 14, 0.58);
  border: 1px solid var(--seam);
  border-radius: 0.38rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), inset 0 -1px 0 rgba(0, 0, 0, 0.45);
  transition: opacity 0.2s, border-color 0.2s;
}
.iku-unit::before,
.iku-unit::after {
  content: '·';
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  font-size: 1rem;
  line-height: 1;
  color: var(--seam);
  pointer-events: none;
}
.iku-unit::before { left: 0.22rem; }
.iku-unit::after { right: 0.22rem; }
.iku-unit.iku-sub {
  margin-left: 0.85rem;
  border-style: dashed;
}
.iku-unit[data-active='false'] {
  opacity: 0.56;
}
.iku-unit[data-active='true'] {
  border-color: color-mix(in srgb, var(--seam) 60%, var(--glow) 40%);
}
.iku-power {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border-radius: 0.32rem;
  border: 1px solid var(--seam);
  background: rgba(0, 0, 0, 0.4);
  cursor: pointer;
  margin-left: 0.2rem;
}
.iku-power:hover,
.iku-power:focus-visible {
  border-color: var(--glow);
}
.iku-led {
  width: 0.52rem;
  height: 0.52rem;
  border-radius: 50%;
  background: var(--seam);
  box-shadow: none;
  transition: background 0.18s, box-shadow 0.18s;
}
.iku-power[aria-pressed='true'] .iku-led {
  background: var(--glow);
  box-shadow: 0 0 8px var(--glow), 0 0 2px #fff;
}
.iku-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
}
.iku-name-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.iku-name {
  font-size: 0.78rem;
  letter-spacing: 0.09em;
  color: var(--chorus);
  text-transform: uppercase;
}
.iku-readout {
  font-size: 0.7rem;
  color: var(--edge);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.iku-meter {
  display: inline-flex;
  gap: 2px;
  align-items: center;
  height: 0.45rem;
}
.iku-meter i {
  display: block;
  width: 4px;
  height: 5px;
  border-radius: 1px;
  background: rgba(255, 255, 255, 0.08);
  transition: background 0.08s;
}
.iku-meter i.lit {
  background: var(--glow);
  box-shadow: 0 0 4px var(--glow);
}
.iku-controls {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-right: 0.25rem;
}
/* Tactile rotary rack knob */
.iku-dial-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.12rem;
  user-select: none;
}
.iku-dial {
  position: relative;
  width: 2.1rem;
  height: 2.1rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: ns-resize;
  touch-action: none;
  color: var(--weather);
}
.iku-dial svg {
  width: 100%;
  height: 100%;
  display: block;
}
.iku-dial:hover,
.iku-dial:focus-visible {
  color: var(--glow);
  outline: none;
}
.iku-dial-lbl {
  font-size: 0.62rem;
  letter-spacing: 0.05em;
  color: var(--edge);
  text-transform: lowercase;
}
.iku-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 0.7rem;
  padding-top: 0.55rem;
  border-top: 2px dotted var(--seam);
  font-size: 0.72rem;
  color: var(--edge);
}
.iku-status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.iku-status-dot {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: var(--seam);
}
.iku-status[data-live='true'] .iku-status-dot {
  background: var(--glow);
  box-shadow: 0 0 6px var(--glow);
}
.iku-reset {
  font: inherit;
  color: var(--words);
  background: none;
  border: 2px dotted var(--seam);
  border-radius: 0.35rem;
  padding: 0.14rem 0.6rem;
  cursor: pointer;
}
.iku-reset:hover,
.iku-reset:focus-visible {
  border-color: var(--glow);
  color: var(--chorus);
}
body.promo #iku-knob,
body.promo #iku-panel {
  display: none !important;
}
@media (max-width: 560px) {
  #iku-knob[aria-expanded='true'] {
    top: 1.35rem;
    right: 4.5rem;
    background: radial-gradient(circle, var(--hull) 58%, transparent 74%);
    border-radius: 50%;
  }
  #iku-panel {
    top: 0.9rem;
    left: 0.9rem;
    right: 0.9rem;
    bottom: calc(0.9rem + env(safe-area-inset-bottom));
    width: auto;
    max-height: none;
    border-radius: 0.8rem;
  }
}
`

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Builds an SVG rotary hardware dial with a 270-degree sweep (-135° .. +135°). */
function createRotaryDial({ label, min, max, step, defaultValue, getValue, onChange }) {
  const wrap = document.createElement('div')
  wrap.className = 'iku-dial-wrap'

  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'iku-dial'
  btn.setAttribute('role', 'slider')
  btn.setAttribute('aria-label', label)
  btn.setAttribute('aria-valuemin', String(min))
  btn.setAttribute('aria-valuemax', String(max))
  btn.title = `${label} (drag, scroll, or double-click to reset)`

  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 36 36')
  svg.setAttribute('aria-hidden', 'true')

  // Track arc (270 degrees, radius 14, center 18,18)
  const r = 13.5
  const cx = 18
  const cy = 18
  const polar = (deg) => {
    const rad = ((deg - 90) * Math.PI) / 180
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
  }
  const arcPath = (startDeg, endDeg) => {
    const [x1, y1] = polar(startDeg)
    const [x2, y2] = polar(endDeg)
    const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
  }

  const track = document.createElementNS(SVG_NS, 'path')
  track.setAttribute('d', arcPath(-135, 135))
  track.setAttribute('fill', 'none')
  track.setAttribute('stroke', 'currentColor')
  track.setAttribute('stroke-opacity', '0.28')
  track.setAttribute('stroke-width', '2.2')
  track.setAttribute('stroke-linecap', 'round')
  svg.appendChild(track)

  const fillArc = document.createElementNS(SVG_NS, 'path')
  fillArc.setAttribute('fill', 'none')
  fillArc.setAttribute('stroke', 'var(--glow)')
  fillArc.setAttribute('stroke-width', '2.4')
  fillArc.setAttribute('stroke-linecap', 'round')
  svg.appendChild(fillArc)

  const cap = document.createElementNS(SVG_NS, 'circle')
  cap.setAttribute('cx', '18')
  cap.setAttribute('cy', '18')
  cap.setAttribute('r', '9.4')
  cap.setAttribute('fill', 'rgba(10, 15, 20, 0.92)')
  cap.setAttribute('stroke', 'currentColor')
  cap.setAttribute('stroke-opacity', '0.55')
  cap.setAttribute('stroke-width', '1.2')
  svg.appendChild(cap)

  const needle = document.createElementNS(SVG_NS, 'line')
  needle.setAttribute('x1', '18')
  needle.setAttribute('y1', '18')
  needle.setAttribute('x2', '18')
  needle.setAttribute('y2', '10.6')
  needle.setAttribute('stroke', 'var(--glow)')
  needle.setAttribute('stroke-width', '2.1')
  needle.setAttribute('stroke-linecap', 'round')
  svg.appendChild(needle)

  btn.appendChild(svg)

  const lbl = document.createElement('span')
  lbl.className = 'iku-dial-lbl'
  lbl.textContent = label

  wrap.append(btn, lbl)

  const render = (val) => {
    const norm = valueToNorm(val, min, max)
    const angle = -135 + norm * 270
    needle.setAttribute('transform', `rotate(${angle.toFixed(1)} 18 18)`)
    if (norm <= 0.005) {
      fillArc.setAttribute('d', '')
    } else {
      fillArc.setAttribute('d', arcPath(-135, angle))
    }
    btn.setAttribute('aria-valuenow', String(val))
  }

  let dragStartY = 0
  let dragStartX = 0
  let dragStartNorm = 0
  let dragging = false

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    dragging = true
    dragStartY = e.clientY
    dragStartX = e.clientX
    dragStartNorm = valueToNorm(getValue(), min, max)
    btn.setPointerCapture?.(e.pointerId)
    btn.focus()
  })
  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return
    const dy = dragStartY - e.clientY
    const dx = e.clientX - dragStartX
    const delta = (dy + dx * 0.5) / 130
    const next = normToValue(dragStartNorm + delta, min, max, step)
    if (next !== getValue()) onChange(next)
  })
  const stopDrag = (e) => {
    if (!dragging) return
    dragging = false
    try {
      btn.releasePointerCapture?.(e.pointerId)
    } catch {}
  }
  btn.addEventListener('pointerup', stopDrag)
  btn.addEventListener('pointercancel', stopDrag)

  btn.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const dir = e.deltaY < 0 ? 1 : -1
      const inc = step || (max - min) / 40
      const next = normToValue(valueToNorm(getValue() + dir * inc, min, max), min, max, step)
      if (next !== getValue()) onChange(next)
    },
    { passive: false },
  )

  btn.addEventListener('dblclick', () => {
    onChange(defaultValue)
  })

  btn.addEventListener('keydown', (e) => {
    const inc = step || (max - min) / 20
    let next
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = clamp(getValue() + inc, min, max)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = clamp(getValue() - inc, min, max)
    else if (e.key === 'Home') next = min
    else if (e.key === 'End') next = max
    else return
    e.preventDefault()
    onChange(normToValue(valueToNorm(next, min, max), min, max, step))
  })

  render(getValue())
  return { el: wrap, render }
}

/** Builds one 1U rack unit strip with LED toggle, title/readout, optional GR meter, and rotary knobs. */
function createRackUnit({ id, name, sub = false, hasMeter = false, isOn, onToggle, dials }) {
  const unit = document.createElement('div')
  unit.className = sub ? 'iku-unit iku-sub' : 'iku-unit'
  unit.dataset.unit = id

  const power = document.createElement('button')
  power.type = 'button'
  power.className = 'iku-power'
  power.setAttribute('aria-label', `Toggle ${name}`)
  const led = document.createElement('span')
  led.className = 'iku-led'
  power.appendChild(led)
  power.addEventListener('click', () => onToggle(!isOn()))

  const meta = document.createElement('div')
  meta.className = 'iku-meta'
  const nameRow = document.createElement('div')
  nameRow.className = 'iku-name-row'
  const title = document.createElement('span')
  title.className = 'iku-name'
  title.textContent = name
  nameRow.appendChild(title)

  let meterLeds = null
  if (hasMeter) {
    const meter = document.createElement('span')
    meter.className = 'iku-meter'
    meter.setAttribute('aria-hidden', 'true')
    meterLeds = Array.from({ length: 6 }, () => {
      const seg = document.createElement('i')
      meter.appendChild(seg)
      return seg
    })
    nameRow.appendChild(meter)
  }

  const readout = document.createElement('span')
  readout.className = 'iku-readout'
  meta.append(nameRow, readout)

  const controls = document.createElement('div')
  controls.className = 'iku-controls'
  const dialHandles = dials.map((cfg) => {
    const dial = createRotaryDial(cfg)
    controls.appendChild(dial.el)
    return { ...cfg, render: dial.render }
  })

  unit.append(power, meta, controls)

  return {
    el: unit,
    update(active, text) {
      unit.dataset.active = String(Boolean(active))
      power.setAttribute('aria-pressed', String(Boolean(isOn())))
      readout.textContent = text
      for (const d of dialHandles) d.render(d.getValue())
    },
    setMeter(reductionDb) {
      if (!meterLeds) return
      // reductionDb is <= 0 (e.g. -6 dB lights ~4 LEDs)
      const mag = Math.max(0, -reductionDb)
      const litCount = mag < 0.25 ? 0 : Math.min(6, Math.ceil(mag / 1.5))
      for (let i = 0; i < meterLeds.length; i++) {
        meterLeds[i].classList.toggle('lit', i < litCount)
      }
    },
  }
}

function patchArrow(text, branch = false) {
  const el = document.createElement('div')
  el.className = branch ? 'iku-patch iku-branch' : 'iku-patch'
  el.textContent = text
  return el
}

/**
 * Mounts the scientist's secret "iku knob" right next to the public tuning knob
 * and wires its modular menu + live Web Audio physical effect rack.
 */
export function mountIkuKnob({ rack, radioView, onOpen, onClose, onActivity }) {
  if (!document.getElementById('iku-style')) {
    const style = document.createElement('style')
    style.id = 'iku-style'
    style.textContent = IKU_STYLES
    document.head.appendChild(style)
  }

  // The scientist's secret knob: same dot-matrix hardware family as `#knob`,
  // distinguished by a dual-ring laboratory vernier dial and twin pointer dots.
  const ikuKnob = document.createElement('button')
  ikuKnob.id = 'iku-knob'
  ikuKnob.type = 'button'
  ikuKnob.hidden = true
  ikuKnob.setAttribute('aria-label', 'iku knob')
  ikuKnob.setAttribute('aria-expanded', 'false')
  ikuKnob.setAttribute('aria-controls', 'iku-panel')
  ikuKnob.innerHTML = `<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
    <g><circle cx="20.0" cy="9.5" r="1.4"/><circle cx="25.2" cy="10.9" r="1.4"/><circle cx="29.1" cy="14.8" r="1.4"/><circle cx="30.5" cy="20.0" r="1.4"/><circle cx="29.1" cy="25.2" r="1.4"/><circle cx="25.2" cy="29.1" r="1.4"/><circle cx="20.0" cy="30.5" r="1.4"/><circle cx="14.8" cy="29.1" r="1.4"/><circle cx="10.9" cy="25.2" r="1.4"/><circle cx="9.5" cy="20.0" r="1.4"/><circle cx="10.9" cy="14.8" r="1.4"/><circle cx="14.8" cy="10.9" r="1.4"/></g>
    <g opacity="0.5"><circle cx="20.0" cy="14.0" r="1.0"/><circle cx="26.0" cy="20.0" r="1.0"/><circle cx="20.0" cy="26.0" r="1.0"/><circle cx="14.0" cy="20.0" r="1.0"/></g>
    <g fill="var(--glow)"><circle cx="20.0" cy="20.0" r="1.8"/><circle cx="20.0" cy="14.0" r="1.3"/><circle cx="20.0" cy="5.0" r="1.4"/></g>
  </svg>`

  const ikuPanel = document.createElement('section')
  ikuPanel.id = 'iku-panel'
  ikuPanel.hidden = true
  ikuPanel.setAttribute('data-nosnippet', '')
  ikuPanel.setAttribute('aria-label', 'iku bench')

  const head = document.createElement('div')
  head.className = 'iku-head'
  const title = document.createElement('span')
  title.className = 'iku-title'
  title.textContent = 'iku // bench'

  const menu = document.createElement('nav')
  menu.className = 'iku-menu'
  menu.setAttribute('role', 'tablist')
  const mixerTab = document.createElement('button')
  mixerTab.type = 'button'
  mixerTab.setAttribute('role', 'tab')
  mixerTab.setAttribute('aria-selected', 'true')
  mixerTab.textContent = 'mixer'
  menu.appendChild(mixerTab)

  let radioBtn
  if (radioView) {
    radioBtn = document.createElement('button')
    radioBtn.id = 'iku-radio-btn'
    radioBtn.type = 'button'
    radioBtn.setAttribute('aria-pressed', String(Boolean(radioView.isActive())))
    radioBtn.textContent = 'radio'
    radioBtn.addEventListener('click', async () => {
      onActivity?.()
      const nowActive = await radioView.toggle()
      radioBtn.setAttribute('aria-pressed', String(Boolean(nowActive)))
      if (nowActive) setOpen(false)
    })
    menu.appendChild(radioBtn)
  }
  head.append(title, menu)

  // Live Effect Rack
  const rackEl = document.createElement('div')
  rackEl.className = 'iku-rack'

  const setPatch = (patch) => {
    rack.set(patch)
    onActivity?.()
  }

  const voiceUnit = createRackUnit({
    id: 'voice',
    name: 'voices',
    isOn: () => rack.get().voiceOn,
    onToggle: (on) => setPatch({ voiceOn: on }),
    dials: [
      {
        label: 'voices',
        min: -12,
        max: 6,
        step: 0.5,
        defaultValue: rack.defaults.voiceDb,
        getValue: () => rack.get().voiceDb,
        onChange: (v) => setPatch({ voiceDb: v }),
      },
      {
        label: 'band',
        min: -12,
        max: 6,
        step: 0.5,
        defaultValue: rack.defaults.bandDb,
        getValue: () => rack.get().bandDb,
        onChange: (v) => setPatch({ bandDb: v }),
      },
    ],
  })

  const glueUnit = createRackUnit({
    id: 'glue',
    name: 'glue',
    hasMeter: true,
    isOn: () => rack.get().glueOn,
    onToggle: (on) => setPatch({ glueOn: on }),
    dials: [
      {
        label: 'weight',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: rack.defaults.glueDrive,
        getValue: () => rack.get().glueDrive,
        onChange: (v) => setPatch({ glueDrive: v }),
      },
    ],
  })

  const echoUnit = createRackUnit({
    id: 'echo',
    name: 'echo',
    isOn: () => rack.get().echoOn,
    onToggle: (on) => setPatch({ echoOn: on }),
    dials: [
      {
        label: 'mix',
        min: 0,
        max: 0.45,
        step: 0.01,
        defaultValue: rack.defaults.echoMix,
        getValue: () => rack.get().echoMix,
        onChange: (v) => setPatch({ echoMix: v }),
      },
    ],
  })

  const echoShapeUnit = createRackUnit({
    id: 'echo-shape',
    name: 'echo shape',
    sub: true,
    isOn: () => rack.get().echoShapeOn,
    onToggle: (on) => setPatch({ echoShapeOn: on }),
    dials: [
      {
        label: 'warmth',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: rack.defaults.echoWarmth,
        getValue: () => rack.get().echoWarmth,
        onChange: (v) => setPatch({ echoWarmth: v }),
      },
    ],
  })

  const limiterUnit = createRackUnit({
    id: 'limiter',
    name: 'limiter',
    hasMeter: true,
    isOn: () => rack.get().limiterOn,
    onToggle: (on) => setPatch({ limiterOn: on }),
    dials: [
      {
        label: 'ceiling',
        min: -12,
        max: -1,
        step: 1,
        defaultValue: rack.defaults.limiterCeiling,
        getValue: () => rack.get().limiterCeiling,
        onChange: (v) => setPatch({ limiterCeiling: v }),
      },
    ],
  })

  rackEl.append(
    voiceUnit.el,
    patchArrow('voice bus ↓'),
    glueUnit.el,
    patchArrow('dry → master · send ↴', true),
    echoUnit.el,
    patchArrow('echo loop ↓', true),
    echoShapeUnit.el,
    patchArrow('voices + echo + band ↓'),
    limiterUnit.el,
  )

  const foot = document.createElement('div')
  foot.className = 'iku-foot'
  const status = document.createElement('span')
  status.className = 'iku-status'
  status.dataset.live = 'false'
  status.innerHTML = '<span class="iku-status-dot"></span><span class="iku-status-text">standby</span>'
  const statusText = status.querySelector('.iku-status-text')

  const resetBtn = document.createElement('button')
  resetBtn.type = 'button'
  resetBtn.className = 'iku-reset'
  resetBtn.textContent = 'reset'
  resetBtn.addEventListener('click', () => {
    rack.reset()
    onActivity?.()
  })
  foot.append(status, resetBtn)

  ikuPanel.append(head, rackEl, foot)

  // Insert next to `#knob`
  const publicKnob = document.getElementById('knob')
  if (publicKnob?.parentElement) publicKnob.insertAdjacentElement('afterend', ikuKnob)
  else document.body.appendChild(ikuKnob)
  const publicPanel = document.getElementById('panel')
  if (publicPanel) publicPanel.insertAdjacentElement('afterend', ikuPanel)
  else document.body.appendChild(ikuPanel)

  const syncUi = (state = rack.get()) => {
    const r = formatRackReadouts(state)
    voiceUnit.update(state.voiceOn, r.voice)
    glueUnit.update(state.glueOn && state.voiceOn, r.glue)
    echoUnit.update(state.echoOn && state.voiceOn, r.echo)
    echoShapeUnit.update(state.echoOn && state.echoShapeOn && state.voiceOn, r.echoShape)
    limiterUnit.update(state.limiterOn, r.limiter)
  }
  syncUi()
  rack.subscribe(syncUi)

  let meterTimer = null
  const startMeters = () => {
    if (meterTimer) return
    const tick = () => {
      const m = rack.meters()
      status.dataset.live = String(m.active)
      if (statusText) statusText.textContent = m.active ? 'live chain' : 'standby'
      glueUnit.setMeter(m.glueGr)
      limiterUnit.setMeter(m.limiterGr)
    }
    tick()
    meterTimer = setInterval(tick, 60)
  }
  const stopMeters = () => {
    if (!meterTimer) return
    clearInterval(meterTimer)
    meterTimer = null
    glueUnit.setMeter(0)
    limiterUnit.setMeter(0)
  }

  const setOpen = (open) => {
    ikuPanel.hidden = !open
    ikuKnob.setAttribute('aria-expanded', String(open))
    if (open) {
      onOpen?.()
      onActivity?.()
      syncUi()
      if (radioBtn && radioView) radioBtn.setAttribute('aria-pressed', String(Boolean(radioView.isActive())))
      startMeters()
    } else {
      stopMeters()
      onClose?.()
    }
  }

  ikuKnob.addEventListener('click', () => setOpen(ikuPanel.hidden))
  document.addEventListener('click', (event) => {
    if (!ikuPanel.hidden && !ikuPanel.contains(event.target) && !ikuKnob.contains(event.target)) {
      setOpen(false)
    }
  })

  return {
    reveal() {
      const wasHidden = ikuKnob.hidden
      ikuKnob.hidden = false
      if (!wasHidden) setOpen(ikuPanel.hidden)
    },
    open: () => setOpen(true),
    close: () => {
      if (!ikuPanel.hidden) setOpen(false)
    },
    isOpen: () => !ikuPanel.hidden,
  }
}
