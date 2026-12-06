// The Beds as an interactive Harmony, Counterpoint & Choir Bench: slide the five core
// parameters continuously, switch modes/parts/tempi, roll new seeds, and hear real
// choir-only progressions immediately in the browser. Nothing here is saved.

function drawEdit(root, data) {
  const ids = [...new Set(data.kinds.map((kind) => kind.part))]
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
      lift: 1.0,
      bounce: 0.92,
      leap: 0.95,
    },
  ]

  const state = {
    part: samplePart,
    mode: 'ionian',
    ending: 'full',
    tempo: 100,
    clarity: 0.55,
    grounding: 0.5,
    lift: 0.5,
    bounce: 0.34,
    leap: 0.4,
    seed: 1,
  }

  const partSel = el('select', { id: 'bench-part' }, ...ids.map((id) => el('option', { value: id, textContent: id })))
  const modeSel = el('select', { id: 'bench-mode' }, ...modeNames.map((m) => el('option', { value: m, textContent: m })))
  const endSel = el('select', { id: 'bench-ending' }, el('option', { value: 'full', textContent: 'full (comes home)' }), el('option', { value: 'half', textContent: 'half (stays open)' }))
  const tempoRange = el('input', { id: 'bench-tempo-range', type: 'range', min: 60, max: 150, step: 2 })
  const tempoNum = el('input', { id: 'bench-tempo', type: 'number', min: 20, max: 300, step: 1, className: 'short' })
  const rollBtn = el('button', { id: 'bench-roll', type: 'button', textContent: '↻ Another roll' })
  const backBtn = el('button', { id: 'bench-sample', type: 'button', textContent: 'Reset sample' })

  const sliderSpecs = [
    { key: 'clarity', label: 'Harmony clarity', lo: 'ii / iii / vi wandering', hi: 'I / IV / V & pedals' },
    { key: 'grounding', label: 'Bass grounding', lo: 'chorale inversions + fills', hi: 'root-position triads' },
    { key: 'lift', label: 'Choir lift', lo: 'below lead', hi: 'lifted above & agile' },
    { key: 'bounce', label: 'Rhythmic bounce', lo: 'hymn (0.0)', hi: 'fanfare (1.0)' },
    { key: 'leap', label: 'Melodic leap & hooks', lo: 'stepwise legato', hi: 'repeats & triad leaps' },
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
        scheduleAsk()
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
        clarity: p.clarity,
        grounding: p.grounding,
        lift: p.lift,
        bounce: p.bounce,
        leap: p.leap,
      })
      syncControls()
      show()
    })
    return btn
  })

  const stage = el('section', { id: 'bench-stage', className: 'block-section stage' })
  const kindsBox = el('div', { id: 'bench-kinds' })

  root.replaceChildren(
    el('p', {
      className: 'hint',
      textContent: 'A harmony & choir bench: nothing is saved and no MusicGen is run. Drag the sliders or pick a preset, then press Play choir to hear the real voiced progression.',
    }),
    el('div', { className: 'controls preset-bar' }, el('span', { className: 'facts', textContent: 'Presets:' }), ...presetButtons),
    el(
      'div',
      { className: 'controls' },
      el('label', {}, 'Part ', partSel),
      el('label', {}, 'Mode ', modeSel),
      el('label', {}, 'Cadence ', endSel),
      el('label', { className: 'tempo-slider' }, 'Tempo ', tempoRange, tempoNum, ' bpm'),
      rollBtn,
      backBtn,
    ),
    sliderGrid,
    stage,
    kindsBox,
  )

  const profileNames = ['hymn', 'lilt', 'trochee', 'stride', 'march', 'gallop', 'fanfare']
  function syncControls() {
    partSel.value = state.part
    modeSel.value = state.mode
    endSel.value = state.ending
    tempoRange.value = String(Math.min(150, Math.max(60, state.tempo)))
    tempoNum.value = String(state.tempo)
    for (const spec of sliderSpecs) {
      const ref = sliderRefs[spec.key]
      const v = state[spec.key]
      ref.input.value = String(v)
      ref.val.textContent = v.toFixed(2)
      if (spec.key === 'bounce') {
        ref.badge.textContent = profileNames[Math.round(v * (profileNames.length - 1))] ?? 'hymn'
      } else if (spec.key === 'lift') {
        ref.badge.textContent = v >= 0.72 ? 'above' : v >= 0.35 ? 'alternating' : 'below'
      } else {
        ref.badge.textContent = ''
      }
    }
  }

  let asking = 0
  let timer = 0
  function scheduleAsk() {
    clearTimeout(timer)
    timer = setTimeout(show, 70)
  }

  async function show() {
    const mine = ++asking
    const answer = await fetch('/bench/beds', { method: 'POST', body: JSON.stringify(state) }).then((r) => r.json())
    if (mine !== asking) return
    drawHarmonyStage(stage, {
      guide: answer.guide,
      choir: answer.choir,
      heading: answer.choir
        ? `${answer.choir.part} · ${answer.choir.mode} @ ${answer.choir.tempo} bpm (${answer.choir.profile}, choir ${answer.choir.placement})`
        : 'The guide a section is grown from',
    })
    kindsBox.replaceChildren(drawKindsTable(answer))
  }

  partSel.addEventListener('change', () => { state.part = partSel.value; show() })
  modeSel.addEventListener('change', () => { state.mode = modeSel.value; show() })
  endSel.addEventListener('change', () => { state.ending = endSel.value; show() })
  tempoRange.addEventListener('input', () => { state.tempo = Number(tempoRange.value); syncControls(); scheduleAsk() })
  tempoNum.addEventListener('input', () => { const n = Number(tempoNum.value); if (Number.isFinite(n) && n >= 20 && n <= 300) { state.tempo = n; tempoRange.value = String(Math.min(150, Math.max(60, n))); scheduleAsk() } })
  rollBtn.addEventListener('click', () => { state.seed = (state.seed + 1) % 1000; show() })
  backBtn.addEventListener('click', () => {
    if (typeof choirPlayer !== 'undefined') choirPlayer.stop()
    Object.assign(state, { part: samplePart, mode: 'aeolian', ending: 'half', tempo: data.tempo, clarity: 0, grounding: 0, lift: 0, bounce: 0, leap: 0, seed: 0 })
    syncControls()
    show()
  })

  // Start on Bright carol preset if available so opening the bench immediately showcases the new range
  const initialPreset = presets.find((p) => p.id === 'warm-folk')
  if (initialPreset) {
    Object.assign(state, {
      part: initialPreset.part && ids.includes(initialPreset.part) ? initialPreset.part : samplePart,
      mode: initialPreset.mode,
      tempo: initialPreset.tempo,
      ending: initialPreset.ending,
      clarity: initialPreset.clarity,
      grounding: initialPreset.grounding,
      lift: initialPreset.lift,
      bounce: initialPreset.bounce,
      leap: initialPreset.leap,
    })
  }
  syncControls()
  show()
}
