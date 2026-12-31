// The Beds as an interactive Harmony, Counterpoint & Axis Radar Bench: choose any of
// 19 modes across 5 scale families, cyclic chord pattern, and line motif, drag the
// continuous Axis Radar sliders, watch the live 8-spoke radar morph, and audition
// Chimera harmony & blues microbends immediately in the browser. Nothing here is saved.

function drawEdit(root, data) {
  const partList = data.parts?.length
    ? data.parts
    : [...new Set(data.kinds.map((kind) => kind.part))].map((id) => ({ id, words: 'written', ending: 'half' }))
  const ids = partList.map((p) => p.id)
  const partById = new Map(partList.map((p) => [p.id, p]))
  const samplePart = data.guide ? (ids.find((id) => data.kinds.some((kind) => kind.part === id && kind.kind === id)) ?? ids[0]) : ids[0]
  const modeNames = data.modes ?? ['ionian', 'aeolian', 'dorian', 'mixolydian', 'lydian', 'phrygian', 'harmonic']
  const families = data.scaleFamilies ?? null
  const patternList = data.patterns ?? ['free', 'drone', 'shuttle', 'folk', 'blues-8', 'blues-12', 'pop-4', 'jazz', 'chromatic', 'andalusian', 'canon', 'ostinato']
  const motifList = data.motifs ?? ['free', 'aab', 'aabb', 'abab', 'riff', 'abac', 'staircase', 'call-response']
  const presets = data.presets ?? []

  const state = {
    part: samplePart,
    mode: 'blues',
    pattern: 'blues-12',
    motif: 'aab',
    ending: 'full',
    tempo: 78,
    chordPace: 0.25,
    departure: 0.1,
    voicing: 0.45,
    grounding: 0.9,
    repeat: 0.85,
    leap: 0.3,
    bounce: 0.2,
    swing: 0.75,
    push: 0.4,
    lift: 0.25,
    tension: 0.35,
    bend: 0.9,
    seed: 1,
  }

  const partSel = el('select', { id: 'bench-part' }, ...ids.map((id) => el('option', { value: id, textContent: id })))
  const modeSel = el(
    'select',
    { id: 'bench-mode' },
    ...(families?.length
      ? families.map((fam) =>
          el(
            'optgroup',
            { label: fam.label },
            ...fam.modes.map((m) => el('option', { value: m, textContent: m })),
          ),
        )
      : modeNames.map((m) => el('option', { value: m, textContent: m }))),
  )
  const patternSel = el('select', { id: 'bench-pattern' }, ...patternList.map((p) => el('option', { value: p, textContent: p })))
  const motifSel = el('select', { id: 'bench-motif' }, ...motifList.map((m) => el('option', { value: m, textContent: m })))
  const endSel = el('select', { id: 'bench-ending' }, el('option', { value: 'full', textContent: 'full (comes home)' }), el('option', { value: 'half', textContent: 'half (stays open)' }))
  const tempoRange = el('input', { id: 'bench-tempo-range', type: 'range', min: 60, max: 150, step: 2 })
  const tempoNum = el('input', { id: 'bench-tempo', type: 'number', min: 20, max: 300, step: 1, className: 'short' })
  const rollBtn = el('button', { id: 'bench-roll', type: 'button', textContent: '↻ Reroll base song' })
  const seedBadge = el('span', { className: 'facts seed-badge', textContent: `seed #${state.seed}` })
  const backBtn = el('button', { id: 'bench-sample', type: 'button', textContent: 'Reset to chorale' })

  const sliderSpecs = [
    { key: 'chordPace', label: 'Harmonic pace', lo: '2–4 bar holds', hi: 'word-stress driven' },
    { key: 'departure', label: 'Harmonic departure', lo: 'obey pattern strictly', hi: 'subs & jazz detours' },
    { key: 'voicing', label: 'Chord voicing', lo: 'bare triads', hi: 'dom7 → 7ths → 9ths' },
    { key: 'grounding', label: 'Bass grounding', lo: 'chorale inversions', hi: 'root-position chords' },
    { key: 'repeat', label: 'Melodic repeat', lo: 'through-composed', hi: 'blues/nursery hooks' },
    { key: 'leap', label: 'Melodic leap', lo: 'stepwise legato', hi: 'triad leaps & jumps' },
    { key: 'bounce', label: 'Rhythmic bounce', lo: 'hymn (0.0)', hi: 'fanfare (1.0)' },
    { key: 'swing', label: 'Swing feel', lo: 'straight 50/50', hi: 'triplet 67/33' },
    { key: 'push', label: 'Syncopated push', lo: 'square downbeats', hi: 'pushed & of 2 / 4' },
    { key: 'lift', label: 'Choir lift', lo: 'below lead', hi: 'lifted above & agile' },
    { key: 'tension', label: 'Choir tension', lo: '3rds / 5ths / 6ths', hi: '7ths, 9ths & shells' },
    { key: 'bend', label: 'Expressive bend', lo: 'pure 12-TET', hi: 'b3 scoops & b5 cries' },
  ]

  const radarBox = el('div', { className: 'radar-card' })
  const radarMeta = el('div', { className: 'radar-meta' })
  const radarWrap = el('div', { className: 'radar-wrap' }, radarBox, radarMeta)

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

  const applyPreset = (p) => {
    Object.assign(state, {
      part: p.part && ids.includes(p.part) ? p.part : state.part,
      mode: p.mode ?? 'aeolian',
      pattern: p.pattern ?? 'free',
      motif: p.motif ?? 'free',
      tempo: p.tempo ?? 88,
      ending: p.ending ?? 'full',
      chordPace: p.chordPace ?? 0.95,
      departure: p.departure ?? 0,
      voicing: p.voicing ?? p.color ?? 0,
      grounding: p.grounding ?? 0,
      repeat: p.repeat ?? 0,
      leap: p.leap ?? 0,
      bounce: p.bounce ?? 0,
      swing: p.swing ?? 0,
      push: p.push ?? 0,
      lift: p.lift ?? 0,
      tension: p.tension ?? 0,
      bend: p.bend ?? p.blue ?? 0,
    })
  }

  const presetButtons = presets.map((p) => {
    const btn = el('button', { type: 'button', className: 'chip', textContent: p.title })
    btn.dataset.preset = p.id
    btn.addEventListener('click', () => {
      if (typeof choirPlayer !== 'undefined') choirPlayer.stop()
      applyPreset(p)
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
      el('label', {}, 'Pattern ', patternSel),
      el('label', {}, 'Motif ', motifSel),
      el('label', {}, 'Cadence ', endSel),
      el('label', { className: 'tempo-slider' }, 'Tempo ', tempoRange, tempoNum, ' bpm'),
      el('div', { className: 'bench-actions' }, rollBtn, seedBadge, backBtn),
    ),
    radarWrap,
    sliderGrid,
  )
  const benchLayout = el('div', { className: 'beds-bench-layout' }, controlsCol, outputCol)
  const kindsBox = el('div', { id: 'bench-kinds' })

  root.replaceChildren(
    el('p', {
      className: 'hint',
      textContent: 'Axis Radar harmony & choir bench: nothing is saved and no MusicGen is run. Pick a mode, cyclic pattern, and motif or drag sliders on the left to inspect and audition Chimera harmony on the right.',
    }),
    el('div', { className: 'controls preset-bar' }, el('span', { className: 'facts', textContent: 'Archetypes:' }), ...presetButtons),
    benchLayout,
    kindsBox,
  )

  const profileNames = ['hymn', 'lilt', 'trochee', 'stride', 'march', 'gallop', 'fanfare']
  function syncControls() {
    partSel.value = state.part
    modeSel.value = state.mode
    patternSel.value = state.pattern
    motifSel.value = state.motif
    endSel.value = state.ending
    tempoRange.value = String(Math.min(150, Math.max(60, state.tempo)))
    tempoNum.value = String(state.tempo)
    seedBadge.textContent = `seed #${state.seed}`
    for (const spec of sliderSpecs) {
      const ref = sliderRefs[spec.key]
      const v = state[spec.key]
      ref.input.value = String(v)
      ref.val.textContent = v.toFixed(2)
      if (spec.key === 'chordPace') {
        ref.badge.textContent = v < 0.2 ? '2–4 bar' : v < 0.45 ? '2 bar' : v < 0.7 ? '1 bar' : v < 0.85 ? 'half-bar' : 'word-stress'
      } else if (spec.key === 'voicing') {
        ref.badge.textContent = v <= 0.12 ? 'triads' : v < 0.52 ? 'dom7' : v < 0.82 ? '7ths' : '9ths'
      } else if (spec.key === 'bounce') {
        ref.badge.textContent = profileNames[Math.round(v * (profileNames.length - 1))] ?? 'hymn'
      } else if (spec.key === 'lift') {
        ref.badge.textContent = v >= 0.72 ? 'above' : v >= 0.35 ? 'alternating' : 'below'
      } else if (spec.key === 'tension') {
        ref.badge.textContent = v < 0.15 ? 'triadic' : v < 0.4 ? '7ths' : 'shells + 9ths'
      } else if (spec.key === 'swing') {
        const pct = Math.round((0.5 + v / 6) * 100)
        ref.badge.textContent = `${pct}/${100 - pct}`
      } else if (spec.key === 'bend') {
        ref.badge.textContent = v <= 0.08 ? '12-TET' : v < 0.5 ? 'subtle' : 'blues bend'
      } else {
        ref.badge.textContent = ''
      }
    }
    radarBox.replaceChildren(axisRadarSvg(state))
    radarMeta.replaceChildren(
      el('div', { className: 'radar-title', textContent: 'Axis Radar (8 spokes)' }),
      el('div', { className: 'radar-pills' },
        el('span', { className: 'pill', textContent: `mode: ${state.mode}` }),
        el('span', { className: 'pill', textContent: `pattern: ${state.pattern}` }),
        el('span', { className: 'pill', textContent: `motif: ${state.motif}` }),
      ),
    )
  }

  let asking = 0
  let timer = 0
  let inflightAbort = null
  let renderedSnapshot = ''
  let freshTimer = 0
  const payloadOf = () => ({
    ...state,
    // Keep legacy aliases synchronized for server compatibility
    color: state.voicing,
    blue: state.bend,
  })
  const snapshotOf = () => JSON.stringify(payloadOf())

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
          ? `${answer.choir.part} · ${answer.choir.mode} · ${answer.choir.pattern ?? 'free'}/${answer.choir.motif ?? 'free'} @ ${answer.choir.tempo} bpm`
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
  modeSel.addEventListener('change', () => { state.mode = modeSel.value; syncControls(); show() })
  patternSel.addEventListener('change', () => { state.pattern = patternSel.value; syncControls(); show() })
  motifSel.addEventListener('change', () => { state.motif = motifSel.value; syncControls(); show() })
  endSel.addEventListener('change', () => { state.ending = endSel.value; show() })
  tempoRange.addEventListener('input', () => { state.tempo = Number(tempoRange.value); syncControls(); markDirtyAndSchedule() })
  tempoRange.addEventListener('change', () => { state.tempo = Number(tempoRange.value); syncControls(); flushAsk() })
  tempoNum.addEventListener('input', () => { const n = Number(tempoNum.value); if (Number.isFinite(n) && n >= 20 && n <= 300) { state.tempo = n; tempoRange.value = String(Math.min(150, Math.max(60, n))); markDirtyAndSchedule() } })
  tempoNum.addEventListener('change', () => { const n = Number(tempoNum.value); if (Number.isFinite(n) && n >= 20 && n <= 300) { state.tempo = n; tempoRange.value = String(Math.min(150, Math.max(60, n))); flushAsk() } })
  rollBtn.addEventListener('click', () => { state.seed = (state.seed + 1) % 1000; syncControls(); show() })
  backBtn.addEventListener('click', () => {
    if (typeof choirPlayer !== 'undefined') choirPlayer.stop()
    Object.assign(state, {
      mode: 'aeolian',
      pattern: 'free',
      motif: 'free',
      chordPace: 0.95,
      departure: 0,
      voicing: 0,
      grounding: 0,
      repeat: 0,
      leap: 0,
      bounce: 0,
      swing: 0,
      push: 0,
      lift: 0,
      tension: 0,
      bend: 0,
    })
    syncControls()
    show()
  })

  const initialPreset = presets.find((p) => p.id === 'kind-hearted-blues') ?? presets[0]
  if (initialPreset) applyPreset(initialPreset)
  syncControls()
  show()
}
