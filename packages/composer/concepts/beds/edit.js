// The Beds as an interactive Harmony, Counterpoint & Choir Bench: slide all ten core
// parameters continuously, switch modes/parts/tempi, roll new seeds, and hear real
// choir-only progressions immediately in the browser. Nothing here is saved.

function drawEdit(root, data) {
  const partList = data.parts?.length
    ? data.parts
    : [...new Set(data.kinds.map((kind) => kind.part))].map((id) => ({ id, words: 'written', ending: 'half' }))
  const ids = partList.map((p) => p.id)
  const partById = new Map(partList.map((p) => [p.id, p]))
  const samplePart = data.guide ? (ids.find((id) => data.kinds.some((kind) => kind.part === id && kind.kind === id)) ?? ids[0]) : ids[0]
  const modeNames = data.modes ?? ['ionian', 'aeolian', 'dorian', 'mixolydian', 'lydian', 'phrygian', 'locrian']
  const presets = [
    ...(data.presets ?? []),
    {
      id: 'gallop-fanfare',
      title: 'Galloping fanfare',
      part: (data.presets?.[2]?.part) ?? samplePart,
      mode: 'lydian',
      tempo: 128,
      ending: 'full',
      clarity: 0.95,
      grounding: 1.0,
      color: 0,
      lift: 1.0,
      tension: 0,
      bounce: 0.92,
      leap: 0.95,
      blue: 0,
      swing: 0,
      push: 0,
    },
  ]

  const state = {
    part: samplePart,
    mode: 'ionian',
    ending: 'full',
    tempo: 100,
    clarity: 0.55,
    grounding: 0.5,
    color: 0,
    lift: 0.5,
    tension: 0,
    bounce: 0.34,
    leap: 0.4,
    blue: 0,
    swing: 0,
    push: 0,
    seed: 1,
  }

  const partSel = el('select', { id: 'bench-part' }, ...ids.map((id) => el('option', { value: id, textContent: id })))
  const modeSel = el('select', { id: 'bench-mode' }, ...modeNames.map((m) => el('option', { value: m, textContent: m })))
  const endSel = el('select', { id: 'bench-ending' }, el('option', { value: 'full', textContent: 'full (comes home)' }), el('option', { value: 'half', textContent: 'half (stays open)' }))
  const tempoRange = el('input', { id: 'bench-tempo-range', type: 'range', min: 60, max: 150, step: 2 })
  const tempoNum = el('input', { id: 'bench-tempo', type: 'number', min: 20, max: 300, step: 1, className: 'short' })
  const rollBtn = el('button', { id: 'bench-roll', type: 'button', textContent: '↻ Reroll base song' })
  const seedBadge = el('span', { className: 'facts seed-badge', textContent: `seed #${state.seed}` })
  const backBtn = el('button', { id: 'bench-sample', type: 'button', textContent: 'Zero sliders' })

  const sliderSpecs = [
    { key: 'clarity', label: 'Harmony clarity', lo: 'ii / iii / vi wandering', hi: 'I / IV / V & pedals' },
    { key: 'grounding', label: 'Bass grounding', lo: 'chorale inversions + fills', hi: 'root-position chords' },
    { key: 'color', label: 'Harmonic color', lo: 'triads (V → I)', hi: 'dom7 I7/IV7, 9ths & subs' },
    { key: 'lift', label: 'Choir lift', lo: 'below lead', hi: 'lifted above & agile' },
    { key: 'tension', label: 'Choir tension', lo: '3rds / 5ths / 6ths', hi: '7ths, 9ths & 3rd+b7 shells' },
    { key: 'bounce', label: 'Rhythmic bounce', lo: 'hymn (0.0)', hi: 'fanfare (1.0)' },
    { key: 'leap', label: 'Melodic leap & hooks', lo: 'stepwise legato', hi: 'repeats & triad leaps' },
    { key: 'blue', label: 'Blue notes', lo: 'diatonic scale', hi: 'b3 / b5 / b7 & approaches' },
    { key: 'swing', label: 'Swing feel', lo: 'straight 50/50', hi: 'triplet 67/33' },
    { key: 'push', label: 'Syncopated push', lo: 'square downbeats', hi: 'pushed & of 2 / & of 4' },
  ]

  const sliderRefs = {}
  const sliderGrid = el(
    'div',
    { className: 'bench-sliders' },
    ...sliderSpecs.map((spec) => {
      const input = el('input', { id: `bench-${spec.key}`, type: 'range', min: 0, max: 1, step: 0.01, value: state[spec.key] })
      const val = el('strong', { className: 'slider-val', textContent: state[spec.key].toFixed(2) })
      const badge = el('span', { className: 'slider-tag' })
      sliderRefs[spec.key] = { input, val, badge }
      input.addEventListener('input', () => {
        state[spec.key] = Number(input.value)
        syncControls()
        markDirtyAndSchedule()
      })
      input.addEventListener('change', () => {
        state[spec.key] = Number(input.value)
        syncControls()
        flushAsk()
      })
      return el(
        'div',
        { className: 'bench-slider' },
        el('div', { className: 'bench-slider-top' }, el('span', { className: 'bench-slider-name', textContent: spec.label }), el('span', {}, badge, ' ', val)),
        input,
        el('div', { className: 'bench-slider-ends' }, el('span', { textContent: spec.lo }), el('span', { textContent: spec.hi })),
      )
    }),
  )

  const presetButtons = presets.map((p) => {
    const btn = el('button', { type: 'button', className: 'chip', textContent: p.title })
    btn.dataset.preset = p.id
    btn.addEventListener('click', () => {
      if (typeof choirPlayer !== 'undefined') choirPlayer.stop()
      Object.assign(state, {
        part: p.part && ids.includes(p.part) ? p.part : state.part,
        mode: p.mode,
        tempo: p.tempo,
        ending: p.ending,
        clarity: p.clarity ?? 0,
        grounding: p.grounding ?? 0,
        color: p.color ?? 0,
        lift: p.lift ?? 0,
        tension: p.tension ?? 0,
        bounce: p.bounce ?? 0,
        leap: p.leap ?? 0,
        blue: p.blue ?? 0,
        swing: p.swing ?? 0,
        push: p.push ?? 0,
      })
      syncControls()
      show()
    })
    return btn
  })

  const stage = el('section', { id: 'bench-stage', className: 'block-section stage' })
  const syncSpinner = el('span', { className: 'spinner', 'aria-hidden': 'true' })
  const syncText = el('span', { className: 'sync-text', textContent: 'Synced with controls' })
  const retryBtn = el('button', { type: 'button', className: 'chip sync-retry', textContent: '↻ Retry', hidden: true })
  const syncBanner = el(
    'div',
    { className: 'bench-sync is-synced', role: 'status', 'aria-live': 'polite' },
    syncSpinner,
    syncText,
    retryBtn,
  )
  const outputCol = el('div', { className: 'beds-output-col' }, syncBanner, stage)
  const controlsCol = el(
    'div',
    { className: 'beds-controls-col' },
    el(
      'div',
      { className: 'controls bench-meta-controls' },
      el('label', {}, 'Part ', partSel),
      el('label', {}, 'Mode ', modeSel),
      el('label', {}, 'Cadence ', endSel),
      el('label', { className: 'tempo-slider' }, 'Tempo ', tempoRange, tempoNum, ' bpm'),
      el('div', { className: 'bench-actions' }, rollBtn, seedBadge, backBtn),
    ),
    sliderGrid,
  )
  const benchLayout = el('div', { className: 'beds-bench-layout' }, controlsCol, outputCol)
  const kindsBox = el('div', { id: 'bench-kinds' })

  root.replaceChildren(
    el('p', {
      className: 'hint',
      textContent: 'A harmony & choir bench: nothing is saved and no MusicGen is run. Adjust controls on the left to inspect and audition Chimera harmony on the right.',
    }),
    el('div', { className: 'controls preset-bar' }, el('span', { className: 'facts', textContent: 'Presets:' }), ...presetButtons),
    benchLayout,
    kindsBox,
  )

  const profileNames = ['hymn', 'lilt', 'trochee', 'stride', 'march', 'gallop', 'fanfare']
  function syncControls() {
    partSel.value = state.part
    modeSel.value = state.mode
    endSel.value = state.ending
    tempoRange.value = String(Math.min(150, Math.max(60, state.tempo)))
    tempoNum.value = String(state.tempo)
    seedBadge.textContent = `seed #${state.seed}`
    for (const spec of sliderSpecs) {
      const ref = sliderRefs[spec.key]
      const v = state[spec.key]
      ref.input.value = String(v)
      ref.val.textContent = v.toFixed(2)
      if (spec.key === 'bounce') {
        ref.badge.textContent = profileNames[Math.round(v * (profileNames.length - 1))] ?? 'hymn'
      } else if (spec.key === 'lift') {
        ref.badge.textContent = v >= 0.72 ? 'above' : v >= 0.35 ? 'alternating' : 'below'
      } else if (spec.key === 'color') {
        ref.badge.textContent = v <= 0.05 ? 'triads' : v < 0.5 ? '7ths' : v < 0.75 ? 'dom7 / ii-V' : '9ths + subs'
      } else if (spec.key === 'tension') {
        ref.badge.textContent = v < 0.15 ? 'triadic' : v < 0.4 ? '7ths' : 'shells + 9ths'
      } else if (spec.key === 'swing') {
        const pct = Math.round((0.5 + v / 6) * 100)
        ref.badge.textContent = `${pct}/${100 - pct}`
      } else {
        ref.badge.textContent = ''
      }
    }
  }

  let asking = 0
  let timer = 0
  let inflightAbort = null
  let renderedSnapshot = ''
  let freshTimer = 0
  const snapshotOf = () => JSON.stringify(state)

  function setSyncState(mode, message) {
    syncBanner.classList.toggle('is-synced', mode === 'synced')
    syncBanner.classList.toggle('is-dirty', mode === 'dirty')
    syncBanner.classList.toggle('is-updating', mode === 'updating')
    syncBanner.classList.toggle('is-error', mode === 'error')
    syncSpinner.hidden = mode !== 'dirty' && mode !== 'updating'
    retryBtn.hidden = mode !== 'error'
    syncText.textContent = message
    const stale = mode === 'dirty' || mode === 'updating' || mode === 'error'
    stage.classList.toggle('is-updating', stale)
    stage.classList.toggle('is-stale', mode === 'dirty' || mode === 'error')
    if (stale) stage.setAttribute('aria-busy', 'true')
    else stage.removeAttribute('aria-busy')
    const playButton = stage.querySelector('.play-btn.primary')
    if (playButton) playButton.disabled = stale
  }

  function markDirtyAndSchedule() {
    if (typeof choirPlayer !== 'undefined' && choirPlayer.isPlaying()) choirPlayer.stop()
    if (snapshotOf() !== renderedSnapshot) {
      setSyncState('dirty', 'Settings changed — updating preview…')
    }
    clearTimeout(timer)
    timer = setTimeout(show, 120)
  }

  function flushAsk() {
    clearTimeout(timer)
    if (snapshotOf() !== renderedSnapshot) show()
  }

  retryBtn.addEventListener('click', () => show())

  async function show() {
    clearTimeout(timer)
    const targetSnap = snapshotOf()
    const mine = ++asking
    if (inflightAbort) inflightAbort.abort()
    inflightAbort = new AbortController()
    if (typeof choirPlayer !== 'undefined' && choirPlayer.isPlaying()) choirPlayer.stop()
    setSyncState('updating', 'Updating harmony & choir…')
    try {
      const response = await fetch('/bench/beds', {
        method: 'POST',
        body: targetSnap,
        signal: inflightAbort.signal,
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const answer = await response.json()
      if (mine !== asking) return
      renderedSnapshot = targetSnap
      drawHarmonyStage(stage, {
        guide: answer.guide,
        choir: answer.choir,
        heading: answer.choir
          ? `${answer.choir.part} · ${answer.choir.mode} @ ${answer.choir.tempo} bpm (${answer.choir.profile}, choir ${answer.choir.placement})`
          : 'The guide a section is grown from',
      })
      kindsBox.replaceChildren(drawKindsTable(answer))
      if (snapshotOf() === renderedSnapshot) {
        setSyncState('synced', 'Preview synced with current controls')
        clearTimeout(freshTimer)
        stage.classList.add('is-fresh')
        freshTimer = setTimeout(() => stage.classList.remove('is-fresh'), 450)
      } else {
        markDirtyAndSchedule()
      }
    } catch (error) {
      if (error?.name === 'AbortError' || mine !== asking) return
      setSyncState('error', `Settings changed — preview could not update (${error?.message ?? 'network error'})`)
    }
  }

  partSel.addEventListener('change', () => {
    state.part = partSel.value
    const meta = partById.get(state.part)
    if (meta?.ending) state.ending = meta.ending
    syncControls()
    show()
  })
  modeSel.addEventListener('change', () => { state.mode = modeSel.value; show() })
  endSel.addEventListener('change', () => { state.ending = endSel.value; show() })
  tempoRange.addEventListener('input', () => { state.tempo = Number(tempoRange.value); syncControls(); markDirtyAndSchedule() })
  tempoRange.addEventListener('change', () => { state.tempo = Number(tempoRange.value); syncControls(); flushAsk() })
  tempoNum.addEventListener('input', () => { const n = Number(tempoNum.value); if (Number.isFinite(n) && n >= 20 && n <= 300) { state.tempo = n; tempoRange.value = String(Math.min(150, Math.max(60, n))); markDirtyAndSchedule() } })
  tempoNum.addEventListener('change', () => { const n = Number(tempoNum.value); if (Number.isFinite(n) && n >= 20 && n <= 300) { state.tempo = n; tempoRange.value = String(Math.min(150, Math.max(60, n))); flushAsk() } })
  rollBtn.addEventListener('click', () => { state.seed = (state.seed + 1) % 1000; syncControls(); show() })
  backBtn.addEventListener('click', () => {
    if (typeof choirPlayer !== 'undefined') choirPlayer.stop()
    Object.assign(state, { clarity: 0, grounding: 0, color: 0, lift: 0, tension: 0, bounce: 0, leap: 0, blue: 0, swing: 0, push: 0 })
    syncControls()
    show()
  })

  // Start on Smoky blues preset if available so opening the bench immediately showcases the expanded range
  const initialPreset = presets.find((p) => p.id === 'smoky-blues') ?? presets.find((p) => p.id === 'warm-folk')
  if (initialPreset) {
    Object.assign(state, {
      part: initialPreset.part && ids.includes(initialPreset.part) ? initialPreset.part : samplePart,
      mode: initialPreset.mode,
      tempo: initialPreset.tempo,
      ending: initialPreset.ending,
      clarity: initialPreset.clarity ?? 0,
      grounding: initialPreset.grounding ?? 0,
      color: initialPreset.color ?? 0,
      lift: initialPreset.lift ?? 0,
      tension: initialPreset.tension ?? 0,
      bounce: initialPreset.bounce ?? 0,
      leap: initialPreset.leap ?? 0,
      blue: initialPreset.blue ?? 0,
      swing: initialPreset.swing ?? 0,
      push: initialPreset.push ?? 0,
    })
  }
  syncControls()
  show()
}
