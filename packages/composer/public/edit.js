// Unified Composer Edit UI (Phase 6 — Song Workbench):
// A single studio interface to audition entire Songs across any Arrangement,
// shape Song-wide musical parameters (Mode, Pattern, Motif, 12 Axis Radar sliders,
// lyric density & vocal ceiling), apply real Tides & Perspectives, add explicit
// per-section overrides, inspect chord progressions & multi-voice MIDI piano rolls,
// and hear the whole Song streamed through the Chimera choir + pure-sine guide combo.

(() => {
  const pitchLetters = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
  const romanFallback = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
  const profileNames = ['hymn', 'lilt', 'trochee', 'stride', 'march', 'gallop', 'fanfare']

  const midiLabel = (midi) => `${pitchLetters[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
  const fmtClock = (sec) => {
    const s = Math.max(0, Math.round(sec || 0))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${r < 10 ? '0' : ''}${r}`
  }

  function colour(id) {
    let h = 0
    for (const letter of String(id || '')) h = (h * 31 + letter.charCodeAt(0)) >>> 0
    return `hsl(${h % 360} 58% 62%)`
  }

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }

  const svgEl = (tag, attributes = {}, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
    node.append(...children)
    return node
  }

  /** 8-spoke Axis Radar SVG with optional dashed Song-wide baseline ghost when inspecting a section override. */
  function axisRadarSvg(effective, baseline = null) {
    const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
    const valuesOf = (s) => [
      clamp01(s.chordPace ?? 0.95),
      clamp01(s.departure ?? 0),
      clamp01(s.voicing ?? 0),
      clamp01(s.repeat ?? 0),
      clamp01(s.leap ?? 0),
      Math.max(clamp01(s.bounce), clamp01(s.swing), clamp01(s.push)),
      Math.max(clamp01(s.lift), clamp01(s.tension)),
      clamp01(s.bend ?? 0),
    ]
    const labels = ['Pace', 'Departure', 'Voicing', 'Repeat', 'Leap', 'Groove', 'Choir', 'Bend']
    const values = valuesOf(effective)
    const baseValues = baseline ? valuesOf(baseline) : null

    const width = 310
    const height = 236
    const cx = width / 2
    const cy = height / 2
    const radius = 76
    const n = labels.length
    const angleOf = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n
    const pt = (i, r) => [cx + Math.cos(angleOf(i)) * r, cy + Math.sin(angleOf(i)) * r]
    const polyPoints = (vals) => vals.map((v, i) => pt(i, radius * (0.06 + 0.94 * v)).map((x) => x.toFixed(1)).join(',')).join(' ')

    const rings = [0.25, 0.5, 0.75, 1].map((r) =>
      svgEl('polygon', {
        points: labels.map((_, i) => pt(i, radius * r).map((x) => x.toFixed(1)).join(',')).join(' '),
        fill: 'none',
        stroke: r === 1 ? '#363c52' : '#24293a',
        'stroke-width': r === 1 ? 1.2 : 0.8,
        'stroke-dasharray': r === 0.5 ? '2 2' : 'none',
      }),
    )

    const axes = labels.flatMap((label, i) => {
      const [x2, y2] = pt(i, radius)
      const [lx, ly] = pt(i, radius + 16)
      const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end'
      return [
        svgEl('line', { x1: cx, y1: cy, x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: '#2a3044', 'stroke-width': 0.9 }),
        svgEl('text', {
          x: lx.toFixed(1),
          y: (ly + 3.5).toFixed(1),
          fill: values[i] > 0.05 ? '#e9ecf5' : '#8b93ab',
          'font-size': 10.5,
          'font-weight': values[i] > 0.5 ? '700' : '500',
          'text-anchor': anchor,
        }, label),
      ]
    })

    const isOverridePoly = Boolean(baseValues)
    const strokeCol = isOverridePoly ? '#e8806f' : '#46b8a8'
    const fillCol = isOverridePoly ? 'rgba(232, 128, 111, 0.22)' : 'rgba(70, 184, 168, 0.22)'

    const dots = values.map((v, i) => {
      const [x, y] = pt(i, radius * (0.06 + 0.94 * v))
      return svgEl('circle', {
        cx: x.toFixed(1),
        cy: y.toFixed(1),
        r: v > 0.05 ? 3.4 : 2.2,
        fill: v > 0.05 ? strokeCol : '#58607a',
        stroke: '#0d1018',
        'stroke-width': 1,
      })
    })

    return svgEl(
      'svg',
      { viewBox: `0 0 ${width} ${height}`, class: 'axis-radar-svg', role: 'img', 'aria-label': '8-spoke Axis Radar' },
      ...rings,
      ...axes,
      ...(baseValues
        ? [
            svgEl('polygon', {
              points: polyPoints(baseValues),
              fill: 'rgba(70, 184, 168, 0.10)',
              stroke: '#46b8a8',
              'stroke-width': 1.4,
              'stroke-dasharray': '4 3',
              'stroke-linejoin': 'round',
            }),
          ]
        : []),
      svgEl('polygon', {
        points: polyPoints(values),
        fill: fillCol,
        stroke: strokeCol,
        'stroke-width': 2,
        'stroke-linejoin': 'round',
      }),
      ...dots,
    )
  }

  /** Roman-numeral chord strip with live beat playhead. */
  function chordStripSvg(guide) {
    const width = 760
    const x = (beats) => (beats / Math.max(1, guide.beats)) * (width - 4) + 2
    const chordColour = { home: 'var(--made)', away: 'var(--edits)', tension: 'var(--shapes)' }
    const head = svgEl('line', { x1: 2, x2: 2, y1: 2, y2: 46, stroke: '#ffffff', 'stroke-width': 2.2, opacity: 0, class: 'playhead' })
    const svg = svgEl(
      'svg',
      { viewBox: `0 0 ${width} 62`, class: 'guide', role: 'img', 'aria-label': 'Section chord progression' },
      ...guide.chords.flatMap((chord, i) => {
        const label = chord.roman ?? romanFallback[chord.root] ?? String(chord.root)
        const w = Math.max(2, x(chord.at + chord.beats) - x(chord.at) - 2)
        return [
          svgEl('rect', {
            x: x(chord.at),
            y: 4,
            width: w,
            height: 40,
            rx: 4,
            fill: chordColour[chord.function] ?? 'var(--dim)',
            opacity: i === guide.furthest ? 1 : 0.74,
            stroke: i === guide.furthest ? 'var(--words)' : 'none',
          }),
          svgEl('text', { x: x(chord.at) + (w < 34 ? 3 : 6), y: 29, fill: '#101015', 'font-size': w < 34 ? 9.5 : 12, 'font-weight': 700 }, label),
        ]
      }),
      svgEl('text', { x: 2, y: 58, fill: 'var(--dim)', 'font-size': 10.5 }, 'beat 0'),
      svgEl('text', { x: width - 2, y: 58, fill: 'var(--dim)', 'font-size': 10.5, 'text-anchor': 'end' }, `beat ${guide.beats}`),
      head,
    )
    return {
      svg,
      setBeat(beat) {
        if (beat === null) head.setAttribute('opacity', '0')
        else {
          const px = x(beat)
          head.setAttribute('x1', px)
          head.setAttribute('x2', px)
          head.setAttribute('opacity', '0.95')
        }
      },
    }
  }

  /** Multi-voice MIDI piano roll (Lead + Harmonies + optional Guide overlay) with live beat playhead. */
  function choirRollSvg(choir, totalBeats) {
    const width = 760
    const left = 36
    const plotW = width - left - 6
    const voices = choir?.voices ?? []
    const allMidi = [
      ...voices.flatMap((v) => v.notes.filter(([m]) => m > 0).map(([m]) => m)),
      ...((!voices.length && choir?.guideVoices)
        ? [...choir.guideVoices.lower, ...choir.guideVoices.upper].filter(([m]) => m > 0).map(([m]) => m)
        : []),
    ]
    const minMidi = (allMidi.length ? Math.min(...allMidi) : 55) - 2
    const maxMidi = (allMidi.length ? Math.max(...allMidi) : 72) + 2
    const span = Math.max(8, maxMidi - minMidi)
    const rowH = Math.max(6, Math.min(10, Math.round(156 / span)))
    const height = (span + 1) * rowH + 10
    const xAt = (beat) => left + (beat / Math.max(1, totalBeats)) * plotW
    const yAt = (midi) => 4 + (maxMidi - midi) * rowH

    const gridLines = []
    for (let m = minMidi; m <= maxMidi; m++) {
      const pc = ((m % 12) + 12) % 12
      if (pc === 0 || pc === 9) {
        const y = yAt(m) + rowH / 2
        gridLines.push(svgEl('line', { x1: left, x2: width - 4, y1: y, y2: y, stroke: 'var(--line)', 'stroke-dasharray': pc === 0 ? '' : '2 3', opacity: pc === 0 ? 0.8 : 0.45 }))
        gridLines.push(svgEl('text', { x: left - 5, y: y + 3, fill: 'var(--dim)', 'font-size': 10, 'text-anchor': 'end' }, midiLabel(m)))
      }
    }
    for (let b = 0; b <= Math.ceil(totalBeats); b++) {
      if (b % 4 === 0 || b % 2 === 0) {
        gridLines.push(svgEl('line', { x1: xAt(b), x2: xAt(b), y1: 0, y2: height, stroke: b % 4 === 0 ? 'var(--dim)' : 'var(--line)', opacity: b % 4 === 0 ? 0.55 : 0.3 }))
      }
    }

    const fills = ['var(--made)', 'var(--shapes)', 'var(--edits)']
    const rects = []
    const tracksToDraw = voices.length
      ? voices
      : choir?.guideVoices
        ? [
            { name: 'Guide upper', notes: choir.guideVoices.upper },
            { name: 'Guide bass', notes: choir.guideVoices.lower },
          ]
        : []

    const leadInflections = (choir?.lines ?? []).flatMap((l) => l.inflections ?? (l.tracks?.[0] ?? []).map(() => null))
    for (let v = tracksToDraw.length - 1; v >= 0; v--) {
      const voice = tracksToDraw[v]
      const fill = voices.length ? (fills[v] ?? 'var(--dim)') : v === 0 ? 'var(--edits)' : 'var(--dim)'
      const opacity = v === 0 ? 0.96 : 0.78
      let at = 0
      for (let ni = 0; ni < voice.notes.length; ni++) {
        const [midi, beats] = voice.notes[ni]
        if (midi > 0) {
          const x = xAt(at)
          const y = yAt(midi)
          const w = Math.max(2, (beats / Math.max(1, totalBeats)) * plotW - 1.5)
          const h = Math.max(4, rowH - 1.5)
          const inf = voices.length && v === 0 ? leadInflections[ni] : null
          rects.push(
            svgEl('rect', {
              x,
              y,
              width: w,
              height: h,
              rx: 2,
              fill,
              opacity,
              ...(inf ? { stroke: '#f6dc9c', 'stroke-width': 1.2 } : {}),
            }),
          )
        }
        at += beats
      }
    }

    const head = svgEl('line', { x1: left, x2: left, y1: 0, y2: height, stroke: '#ffffff', 'stroke-width': 2, opacity: 0, class: 'playhead' })
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'choir-roll', role: 'img', 'aria-label': 'Section multi-voice piano roll' }, ...gridLines, ...rects, head)
    return {
      svg,
      setBeat(beat) {
        if (beat === null) head.setAttribute('opacity', '0')
        else {
          const px = xAt(beat)
          head.setAttribute('x1', px)
          head.setAttribute('x2', px)
          head.setAttribute('opacity', '0.9')
        }
      },
    }
  }

  /** Simple degree roll for the collapsible two-voice guide preview. */
  function degreeRollSvg(notes, totalBeats) {
    const width = 720
    const degrees = notes.map(([d]) => d)
    if (!degrees.length) return svgEl('svg', { viewBox: `0 0 ${width} 24`, class: 'roll' })
    const lo = Math.min(...degrees) - 1
    const hi = Math.max(...degrees) + 1
    const row = 8
    const height = (hi - lo + 1) * row + 6
    const beatPx = width / Math.max(1, totalBeats)
    let at = 0
    const rects = notes.map(([d, b]) => {
      const r = svgEl('rect', {
        x: at * beatPx,
        y: (hi - d) * row + 2,
        width: Math.max(2, b * beatPx - 1.5),
        height: row - 2,
        rx: 2,
        fill: 'var(--made)',
      })
      at += b
      return r
    })
    return svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'roll', style: 'width:100%;max-width:720px' }, ...rects)
  }

  function buildVoicesPanel() {
    const current = songPlayer.getSettings()
    const presets = songPlayer.presets
    const makeChannel = (label, onKey, presetKey, options) => {
      const check = el('input', { type: 'checkbox', checked: Boolean(current[onKey]) })
      const select = el(
        'select',
        { 'aria-label': `${label} preset` },
        ...options.map((p) => el('option', { value: p.id, textContent: p.label, selected: current[presetKey] === p.id })),
      )
      select.disabled = !check.checked
      const item = el(
        'div',
        { className: `voice-channel${check.checked ? ' is-on' : ''}` },
        el('label', { className: 'voice-toggle' }, check, el('span', { textContent: label })),
        select,
      )
      check.addEventListener('change', () => {
        const on = check.checked
        select.disabled = !on
        item.classList.toggle('is-on', on)
        songPlayer.updateSettings({ [onKey]: on })
      })
      select.addEventListener('change', () => songPlayer.updateSettings({ [presetKey]: select.value }))
      return item
    }

    const pureCheck = el('input', { type: 'checkbox', checked: Boolean(current.purePitch) })
    pureCheck.addEventListener('change', () => songPlayer.updateSettings({ purePitch: pureCheck.checked }))
    const pureToggle = el(
      'label',
      {
        className: 'voice-clarity-toggle',
        title: 'Disables vibrato, pitch drift, and blues microbends for surgical interval inspection.',
      },
      pureCheck,
      el('span', { textContent: 'Pure pitch' }),
    )

    return el(
      'div',
      { className: 'voices-panel', role: 'group', 'aria-label': 'Audio combo settings' },
      el('span', { className: 'voices-title', textContent: 'Audio' }),
      el(
        'div',
        { className: 'voices-channels' },
        makeChannel('Lead', 'leadOn', 'leadPreset', presets.lead),
        makeChannel('Choir', 'choirOn', 'choirPreset', presets.choir),
        makeChannel('Guide', 'guideOn', 'guidePreset', presets.guide),
      ),
      pureToggle,
    )
  }

  const SLIDER_GROUPS = [
    {
      title: 'Harmony & Structure',
      items: [
        { key: 'chordPace', label: 'Harmonic pace', min: 0, max: 1, step: 0.01, lo: '2–4 bar holds', hi: 'word-stress' },
        { key: 'departure', label: 'Harmonic departure', min: 0, max: 1, step: 0.01, lo: 'strict pattern', hi: 'subs & detours' },
        { key: 'voicing', label: 'Chord voicing', min: 0, max: 1, step: 0.01, lo: 'bare triads', hi: 'dom7 → 7ths → 9ths' },
        { key: 'grounding', label: 'Bass grounding', min: 0, max: 1, step: 0.01, lo: 'inversions', hi: 'root-position' },
      ],
    },
    {
      title: 'Melody & Groove',
      items: [
        { key: 'repeat', label: 'Melodic repeat', min: 0, max: 1, step: 0.01, lo: 'through-composed', hi: 'hooks & recit.' },
        { key: 'leap', label: 'Melodic leap', min: 0, max: 1, step: 0.01, lo: 'stepwise', hi: 'triad leaps' },
        { key: 'bounce', label: 'Rhythmic bounce', min: 0, max: 1, step: 0.01, lo: 'hymn (0)', hi: 'fanfare (1)' },
        { key: 'swing', label: 'Swing feel', min: 0, max: 1, step: 0.01, lo: 'straight 50/50', hi: 'triplet 67/33' },
        { key: 'push', label: 'Syncopated push', min: 0, max: 1, step: 0.01, lo: 'downbeats', hi: '& of 2 / 4' },
        { key: 'bend', label: 'Expressive bend', min: 0, max: 1, step: 0.01, lo: '12-TET', hi: 'b3 scoops & b5' },
      ],
    },
    {
      title: 'Choir & Density',
      items: [
        { key: 'lift', label: 'Choir lift', min: 0, max: 1, step: 0.01, lo: 'below lead', hi: 'lifted above' },
        { key: 'tension', label: 'Choir tension', min: 0, max: 1, step: 0.01, lo: 'triadic', hi: '7ths & shells' },
        { key: 'wordiness', label: 'Lyric density', min: 0, max: 1, step: 0.05, lo: 'sparse lines', hi: 'dense lines' },
        { key: 'ceiling', label: 'Vocal ceiling', min: 0, max: 6, step: 1, lo: 'top of range (0)', hi: 'lowered (6)' },
      ],
    },
  ]

  function badgeFor(key, v) {
    if (key === 'chordPace') return v < 0.2 ? '2–4 bar' : v < 0.45 ? '2 bar' : v < 0.7 ? '1 bar' : v < 0.85 ? 'half-bar' : 'word-stress'
    if (key === 'voicing') return v <= 0.12 ? 'triads' : v < 0.52 ? 'dom7' : v < 0.82 ? '7ths' : '9ths'
    if (key === 'bounce') return profileNames[Math.round(v * (profileNames.length - 1))] ?? 'hymn'
    if (key === 'lift') return v >= 0.72 ? 'above' : v >= 0.35 ? 'alternating' : 'below'
    if (key === 'tension') return v < 0.15 ? 'triadic' : v < 0.4 ? '7ths' : 'shells + 9ths'
    if (key === 'swing') {
      const pct = Math.round((0.5 + v / 6) * 100)
      return `${pct}/${100 - pct}`
    }
    if (key === 'bend') return v <= 0.08 ? '12-TET' : v < 0.5 ? 'subtle' : 'blues bend'
    if (key === 'wordiness') return v < 0.34 ? 'sparse' : v > 0.68 ? 'dense' : 'medium'
    if (key === 'ceiling') return v === 0 ? 'full height' : `-${Math.round(v)} steps`
    return ''
  }

  async function boot() {
    drawToggle(document.getElementById('mode'))
    const root = document.getElementById('workbench')
    const bootData = await fetch('/edit.json').then((r) => r.json())

    const stockDraftFor = (arrId) => {
      const meta = bootData.arrangements.find((a) => a.id === arrId)
      return meta?.declaration && globalThis.arrangementArcEditor
        ? globalThis.arrangementArcEditor.cloneArrangement(meta.declaration)
        : null
    }

    const state = {
      arrangement: bootData.defaultArrangement || bootData.arrangements[0]?.id || '',
      cycle: 'first',
      tempo: 78,
      seed: 1,
      song: { ...bootData.defaults },
      // Live editable Arrangement instance (`instances[]`, `tempo[]`, `tracks[]`, `blocks[]`)
      draft: null,
      draftDirty: false,
      autoArc: false,
      // Map of instanceName (or '#index') -> partial override object
      overrides: {},
      selectedIndex: 0,
      scope: 'song', // 'song' | 'section'
      overrideTarget: 'name', // 'name' | 'index'
      followPlayhead: true,
      tideSongNumber: 1,
      selectedPerspective: '',
      activePresetId: 'song-arc-blues',
    }
    state.draft = stockDraftFor(state.arrangement)

    let latestSong = null
    let activeStrip = null
    let activeRoll = null
    let activeTimelinePlayhead = null
    let playingMode = null // null | 'song' | 'section'

    // ---- Top Preset & Radio Shaping Bar ----
    const presetButtons = new Map()
    const presetBar = el(
      'div',
      { className: 'controls wb-preset-bar' },
      el('span', { className: 'facts wb-bar-label', textContent: 'Presets:' }),
      ...bootData.presets.map((p) => {
        const btn = el('button', { type: 'button', className: 'chip', textContent: p.title, title: p.note })
        btn.dataset.preset = p.id
        btn.addEventListener('click', () => {
          songPlayer.stop()
          applyPreset(p)
          syncControls()
          renderArcEditor(true)
          scheduleCompose(true)
        })
        presetButtons.set(p.id, btn)
        return btn
      }),
    )

    const tideNumInput = el('input', { id: 'wb-tide-song', type: 'number', min: 1, max: 100000, step: 1, value: '1', className: 'short' })
    const perspSelect = el(
      'select',
      { id: 'wb-perspective', 'aria-label': 'Perspective' },
      el('option', { value: '', textContent: 'No Perspective' }),
      ...bootData.perspectives.map((p) => el('option', { value: p.slug, textContent: `${p.title} (${p.facet})` })),
    )
    const applyShapingBtn = el('button', { id: 'wb-apply-shaping', type: 'button', className: 'chip', textContent: 'Load Tides / Perspective' })
    const shapingInfo = el('span', { className: 'facts wb-shaping-info' })
    const copyJsonBtn = el('button', { id: 'wb-copy-json', type: 'button', className: 'chip', textContent: 'Copy JSON', title: 'Copy current composition settings as JSON' })
    const exportJsonBtn = el('button', { id: 'wb-export-json', type: 'button', className: 'chip', textContent: 'Export .json', title: 'Download current composition settings as a JSON file' })
    const importFileInput = el('input', { id: 'wb-import-file', type: 'file', accept: '.json,application/json', hidden: true })
    const importJsonLabel = el('label', { id: 'wb-import-json', className: 'chip wb-import-label', title: 'Import composition settings from a JSON file' }, 'Import .json', importFileInput)
    const ioActions = el('div', { className: 'wb-io-actions', role: 'group', 'aria-label': 'Composition settings export and import' }, copyJsonBtn, exportJsonBtn, importJsonLabel)
    const shapingBar = el(
      'div',
      { className: 'controls wb-shaping-bar' },
      el('span', { className: 'facts wb-bar-label', textContent: 'Radio shaping:' }),
      el('label', {}, 'Song # ', tideNumInput),
      el('label', {}, 'Perspective ', perspSelect),
      applyShapingBtn,
      shapingInfo,
      ioActions,
    )

    applyShapingBtn.addEventListener('click', async () => {
      songPlayer.stop()
      const songNumber = Math.max(1, Number(tideNumInput.value) || 1)
      const perspectives = perspSelect.value ? [perspSelect.value] : []
      applyShapingBtn.disabled = true
      try {
        const res = await fetch('/bench/shaping', {
          method: 'POST',
          body: JSON.stringify({ songNumber, perspectives }),
        }).then((r) => r.json())
        if (res?.song) {
          state.activePresetId = ''
          Object.assign(state.song, res.song)
          state.scope = 'song'
          const pTag = res.perspectives?.length ? ` + ${res.perspectives.map((p) => p.slug).join(', ')}` : ''
          shapingInfo.textContent = `Applied Song #${res.songNumber} (${res.readings?.length ?? 0} active Tides${pTag})`
          syncControls()
          scheduleCompose(true)
        }
      } finally {
        applyShapingBtn.disabled = false
      }
    })

    // ---- Left Column: Arrangement + Scope + Radar + Sliders ----
    const arrSelect = el(
      'select',
      { id: 'wb-arrangement' },
      ...bootData.arrangements.map((a) =>
        el('option', { value: a.id, textContent: `${a.title} (${a.instances} sections)` }),
      ),
    )
    const cycleSelect = el(
      'select',
      { id: 'wb-cycle' },
      el('option', { value: 'first', textContent: '1st cycle' }),
      el('option', { value: 'all', textContent: 'Full song (all cycles)' }),
    )
    const cycleWrap = el('label', {}, 'Cycle ', cycleSelect)
    const tempoRange = el('input', { id: 'wb-tempo-range', type: 'range', min: 52, max: 156, step: 2 })
    const tempoNum = el('input', { id: 'wb-tempo', type: 'number', min: 20, max: 300, step: 1, className: 'short' })
    const rerollBtn = el('button', { id: 'wb-reroll', type: 'button', textContent: '↻ Reroll' })
    const seedBadge = el('span', { className: 'facts seed-badge' })
    const resetAllBtn = el('button', { id: 'wb-reset-chorale', type: 'button', textContent: 'Reset to chorale' })
    const arrDesc = el('p', { className: 'facts wb-arr-desc' })

    const arrangementCard = el(
      'section',
      { className: 'wb-card' },
      el(
        'div',
        { className: 'controls wb-arr-controls' },
        el('label', { className: 'wb-grow' }, 'Arrangement ', arrSelect),
        cycleWrap,
        el('label', { className: 'tempo-slider' }, 'Tempo ', tempoRange, tempoNum, ' bpm'),
        el('div', { className: 'bench-actions' }, rerollBtn, seedBadge, resetAllBtn),
      ),
      arrDesc,
    )

    // Scope tabs: Whole Song vs Override for selected section
    const scopeSongBtn = el('button', { id: 'wb-scope-song', type: 'button', className: 'wb-scope-btn', textContent: 'Whole Song' })
    const scopeSecBtn = el('button', { id: 'wb-scope-section', type: 'button', className: 'wb-scope-btn', textContent: 'Section override' })
    const clearOverrideBtn = el('button', { id: 'wb-clear-override', type: 'button', className: 'chip wb-clear-btn', textContent: 'Clear override', hidden: true })
    const overrideTargetSelect = el(
      'select',
      { id: 'wb-override-target', 'aria-label': 'Override scope' },
      el('option', { value: 'name', textContent: 'All sections with this name' }),
      el('option', { value: 'index', textContent: 'Only this slot' }),
    )
    const overrideTargetBar = el('div', { className: 'wb-override-bar', hidden: true }, el('label', {}, 'Apply to ', overrideTargetSelect), clearOverrideBtn)

    const scopeBar = el('div', { className: 'wb-scope-tabs', role: 'tablist' }, scopeSongBtn, scopeSecBtn)

    // Mode / Pattern / Motif (+ section-only Ending / Singers / Tempo) selectors
    const makeModeSelect = (id, withInherit) =>
      el(
        'select',
        { id },
        ...(withInherit ? [el('option', { value: '', textContent: '— inherit from Song —' })] : []),
        ...bootData.scaleFamilies.map((fam) =>
          el(
            'optgroup',
            { label: fam.label },
            ...fam.modes.map((m) => el('option', { value: m, textContent: m })),
          ),
        ),
      )

    const modeSel = makeModeSelect('wb-mode', false)
    const patternSel = el('select', { id: 'wb-pattern' }, ...bootData.patterns.map((p) => el('option', { value: p, textContent: p })))
    const motifSel = el('select', { id: 'wb-motif' }, ...bootData.motifs.map((m) => el('option', { value: m, textContent: m })))
    const musicianismSel = el(
      'select',
      { id: 'wb-musicianism' },
      ...(bootData.musicianisms ?? ['band', 'imaginarium', 'concrete', 'direct', 'soloist', 'chamber']).map((m) => el('option', { value: m, textContent: m })),
    )

    // Section-only selectors (visible when scope === 'section')
    const secModeSel = makeModeSelect('wb-sec-mode', true)
    const secPatternSel = el('select', { id: 'wb-sec-pattern' }, el('option', { value: '', textContent: '— inherit —' }), ...bootData.patterns.map((p) => el('option', { value: p, textContent: p })))
    const secMotifSel = el('select', { id: 'wb-sec-motif' }, el('option', { value: '', textContent: '— inherit —' }), ...bootData.motifs.map((m) => el('option', { value: m, textContent: m })))
    const secSingersSel = el(
      'select',
      { id: 'wb-sec-singers' },
      el('option', { value: '', textContent: '— auto (Arrangement) —' }),
      el('option', { value: 'solo', textContent: 'solo (lead only)' }),
      el('option', { value: 'duet', textContent: 'duet (2 voices)' }),
      el('option', { value: 'choir', textContent: 'choir (3 voices)' }),
      el('option', { value: 'none', textContent: 'none (guide only)' }),
    )
    const secEndingSel = el(
      'select',
      { id: 'wb-sec-ending' },
      el('option', { value: '', textContent: '— auto —' }),
      el('option', { value: 'half', textContent: 'half (open)' }),
      el('option', { value: 'full', textContent: 'full (comes home)' }),
    )
    const secTempoInput = el('input', { id: 'wb-sec-tempo', type: 'number', min: 20, max: 300, step: 1, placeholder: 'auto', className: 'short' })

    const songSelectorsRow = el(
      'div',
      { className: 'controls wb-style-selectors' },
      el('label', {}, 'Mode ', modeSel),
      el('label', {}, 'Pattern ', patternSel),
      el('label', {}, 'Motif ', motifSel),
      el('label', {}, 'Musicianism ', musicianismSel),
    )
    const secSelectorsRow = el(
      'div',
      { className: 'controls wb-style-selectors', hidden: true },
      el('label', {}, 'Mode ', secModeSel),
      el('label', {}, 'Pattern ', secPatternSel),
      el('label', {}, 'Motif ', secMotifSel),
      el('label', {}, 'Ensemble ', secSingersSel),
      el('label', {}, 'Cadence ', secEndingSel),
      el('label', {}, 'Tempo ', secTempoInput, ' bpm'),
    )

    // Live 8-spoke Axis Radar card
    const radarBox = el('div', { className: 'radar-card' })
    const radarMeta = el('div', { className: 'radar-meta' })
    const radarWrap = el('div', { className: 'radar-wrap' }, radarBox, radarMeta)

    // Sliders (shared between Song scope and Section override scope!)
    const sliderRefs = {}
    const slidersContainer = el(
      'div',
      { className: 'wb-slider-groups' },
      ...SLIDER_GROUPS.map((group) =>
        el(
          'div',
          { className: 'wb-slider-group' },
          el('h3', { className: 'wb-group-title', textContent: group.title }),
          el(
            'div',
            { className: 'bench-sliders wb-sliders-inner' },
            ...group.items.map((spec) => {
              const input = el('input', { id: `wb-slider-${spec.key}`, type: 'range', min: spec.min, max: spec.max, step: spec.step })
              const val = el('strong', { className: 'slider-val' })
              const badge = el('span', { className: 'slider-tag' })
              const resetBtn = el('button', { type: 'button', className: 'wb-slider-reset', textContent: '×', title: 'Clear override for this slider', hidden: true })
              const row = el(
                'div',
                { className: 'bench-slider' },
                el('div', { className: 'bench-slider-top' }, el('span', { className: 'bench-slider-name', textContent: spec.label }), el('span', { className: 'wb-val-wrap' }, badge, ' ', val, resetBtn)),
                input,
                el('div', { className: 'bench-slider-ends' }, el('span', { textContent: spec.lo }), el('span', { textContent: spec.hi })),
              )
              sliderRefs[spec.key] = { spec, input, val, badge, resetBtn, row }

              input.addEventListener('input', () => {
                setParamValue(spec.key, Number(input.value))
                syncControls()
                markDirtyAndSchedule()
              })
              input.addEventListener('change', () => {
                setParamValue(spec.key, Number(input.value))
                syncControls()
                scheduleCompose(true)
              })
              resetBtn.addEventListener('click', () => {
                clearSectionOverrideKey(spec.key)
                syncControls()
                scheduleCompose(true)
              })
              return row
            }),
          ),
        ),
      ),
    )

    const controlsCol = el(
      'div',
      { className: 'beds-controls-col wb-controls-col' },
      arrangementCard,
      el('section', { className: 'wb-card wb-scope-card' }, scopeBar, overrideTargetBar, songSelectorsRow, secSelectorsRow),
      radarWrap,
      slidersContainer,
    )

    // ---- Right Column: Sync Banner + Transport + Whole-Song Timeline + Focused Section Stage ----
    const syncSpinner = el('span', { className: 'spinner', 'aria-hidden': 'true' })
    const syncText = el('span', { className: 'sync-text', textContent: 'Composing whole Song…' })
    const retryBtn = el('button', { type: 'button', className: 'chip sync-retry', textContent: '↻ Retry', hidden: true })
    const syncBanner = el('div', { className: 'bench-sync is-updating', role: 'status', 'aria-live': 'polite' }, syncSpinner, syncText, retryBtn)

    const playSongBtn = el('button', { id: 'wb-play-song', type: 'button', className: 'chip play-btn primary', textContent: '▶ Play Song', title: 'Play entire Song (Space)' })
    const playFromBtn = el('button', { id: 'wb-play-from', type: 'button', className: 'chip play-btn', textContent: '▶ From Section', title: 'Play Song starting from selected section' })
    const playSecBtn = el('button', { id: 'wb-play-section', type: 'button', className: 'chip play-btn', textContent: '▶ Section Only', title: 'Audition only the selected section' })
    const stopBtn = el('button', { id: 'wb-stop', type: 'button', className: 'chip play-btn', textContent: '■ Stop', disabled: true, title: 'Stop (Space)' })
    const clockEl = el('span', { id: 'wb-clock', className: 'wb-clock', textContent: '0:00 / 0:00' })
    const audioSpinner = el('span', { className: 'spinner', 'aria-hidden': 'true' })
    const audioStatusText = el('span', { className: 'status-text' })
    const audioStatusPill = el('span', { className: 'audio-status', hidden: true, role: 'status', 'aria-live': 'polite' }, audioSpinner, audioStatusText)
    const voicesPanel = buildVoicesPanel()

    const followCheck = el('input', { id: 'wb-follow', type: 'checkbox', checked: true })
    followCheck.addEventListener('change', () => {
      state.followPlayhead = followCheck.checked
    })
    const songSummaryBar = el('div', { className: 'metrics-bar wb-song-summary' })
    const timelineWrap = el('div', { id: 'wb-timeline', className: 'wb-timeline', role: 'list', 'aria-label': 'Whole-Song arrangement timeline' })

    const arcEditor = globalThis.arrangementArcEditor
      ? globalThis.arrangementArcEditor.createArcEditor({
          bootData,
          onDraftChange(draft, immediate) {
            state.draft = draft
            state.draftDirty = true
            state.activePresetId = ''
            if (immediate) scheduleCompose(true)
            else markDirtyAndSchedule()
            renderArcEditor()
            syncControls()
          },
          onSelectSection(idx) {
            state.selectedIndex = idx
            renderSelectedSection()
            syncControls()
            renderArcEditor()
          },
          onAutoArcChange(on) {
            state.autoArc = Boolean(on)
            scheduleCompose(true)
            syncControls()
          },
          onResetArrangement() {
            state.draft = stockDraftFor(state.arrangement)
            state.draftDirty = false
            renderArcEditor(true)
            syncControls()
            scheduleCompose(true)
          },
          async onExportArrangement(mode, triggerBtn) {
            if (!state.draft) return
            try {
              const res = await fetch('/format', {
                method: 'POST',
                body: JSON.stringify(state.draft),
              }).then((r) => r.json())
              if (res?.refusal) {
                shapingInfo.textContent = `Arrangement refused: ${res.refusal}`
                return
              }
              const text = res?.text ?? `${JSON.stringify(state.draft, null, 2)}\n`
              if (mode === 'copy') {
                let copied = false
                try {
                  if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(text)
                    copied = true
                  }
                } catch {}
                if (copied) {
                  flashCopyButton(triggerBtn, 'Copy arrangement.json')
                  shapingInfo.textContent = `Copied valid arrangement.json (${state.draft.id})`
                } else {
                  shapingInfo.textContent = 'Clipboard blocked — use Export arrangement.json'
                }
              } else {
                const filename = `${state.draft.id || 'arrangement'}.json`
                const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const link = el('a', { href: url, download: filename })
                document.body.append(link)
                link.click()
                link.remove()
                setTimeout(() => URL.revokeObjectURL(url), 1000)
                shapingInfo.textContent = `Exported valid ${filename}`
              }
            } catch (err) {
              shapingInfo.textContent = `Arrangement export failed: ${err?.message ?? err}`
            }
          },
        })
      : null

    function renderArcEditor(forceReset = false) {
      if (!arcEditor || !state.draft) return
      arcEditor.render({
        draft: state.draft,
        song: state.song,
        sections: latestSong?.sections ?? [],
        selectedIndex: state.selectedIndex,
        isDirty: state.draftDirty,
        autoArc: state.autoArc,
        forceReset,
      })
    }

    const sectionStage = el('div', { id: 'wb-section-stage', className: 'wb-section-stage' })
    const chordSheetDetails = el('details', { className: 'details wb-chord-sheet', open: true })
    const guideDetails = el('details', { className: 'details wb-guide-details' })

    const jsonText = el('textarea', {
      id: 'wb-json-text',
      className: 'wb-json-text',
      rows: 14,
      spellcheck: false,
      'aria-label': 'Composition settings JSON',
    })
    const jsonDrawerCopyBtn = el('button', { type: 'button', className: 'chip', textContent: 'Copy JSON' })
    const jsonDrawerExportBtn = el('button', { type: 'button', className: 'chip', textContent: 'Download .json' })
    const jsonDrawerApplyBtn = el('button', { id: 'wb-apply-json', type: 'button', className: 'chip', textContent: 'Apply pasted JSON' })
    const jsonDrawerStatus = el('span', { id: 'wb-json-status', className: 'facts wb-json-status', role: 'status', 'aria-live': 'polite' })
    const jsonDetails = el(
      'details',
      { id: 'wb-json-details', className: 'details wb-json-details' },
      el('summary', { textContent: 'Composition settings JSON (inspect, copy, or paste)' }),
      el('div', { className: 'controls wb-json-actions' }, jsonDrawerCopyBtn, jsonDrawerExportBtn, jsonDrawerApplyBtn, jsonDrawerStatus),
      jsonText,
    )

    const stagePanel = el(
      'section',
      { id: 'wb-stage', className: 'block-section stage wb-stage' },
      el(
        'div',
        { className: 'stage-head wb-transport-head' },
        el(
          'div',
          { className: 'transport-bar', role: 'group', 'aria-label': 'Whole-Song transport' },
          playSongBtn,
          playFromBtn,
          playSecBtn,
          stopBtn,
          el('kbd', { className: 'kbd', textContent: 'Space' }),
          clockEl,
          audioStatusPill,
        ),
        el('label', { className: 'wb-follow-toggle' }, followCheck, el('span', { textContent: 'Follow playhead' })),
      ),
      voicesPanel,
      songSummaryBar,
      timelineWrap,
      ...(arcEditor ? [arcEditor.container] : []),
      sectionStage,
      chordSheetDetails,
      guideDetails,
      jsonDetails,
    )

    const outputCol = el('div', { className: 'beds-output-col wb-output-col' }, syncBanner, stagePanel)
    const layout = el('div', { className: 'beds-bench-layout wb-layout' }, controlsCol, outputCol)

    root.replaceChildren(presetBar, shapingBar, layout)

    // ---- Helper functions for state & overrides ----
    function selectedSection() {
      if (!latestSong?.sections?.length) return null
      const idx = Math.max(0, Math.min(latestSong.sections.length - 1, state.selectedIndex))
      return latestSong.sections[idx]
    }

    function currentOverrideKey() {
      const sec = selectedSection()
      if (!sec) return null
      return state.overrideTarget === 'index' ? `#${sec.index}` : sec.name
    }

    function activeSectionOverrideObj() {
      const sec = selectedSection()
      if (!sec) return {}
      return { ...(state.overrides[sec.name] ?? {}), ...(state.overrides[`#${sec.index}`] ?? {}) }
    }

    function setParamValue(key, value) {
      state.activePresetId = ''
      if (state.scope === 'song') {
        state.song[key] = value
      } else {
        const k = currentOverrideKey()
        if (!k) return
        state.overrides[k] = { ...(state.overrides[k] ?? {}), [key]: value }
      }
    }

    function clearSectionOverrideKey(key) {
      const sec = selectedSection()
      if (!sec) return
      for (const k of [sec.name, `#${sec.index}`]) {
        if (state.overrides[k] && key in state.overrides[k]) {
          delete state.overrides[k][key]
          if (!Object.keys(state.overrides[k]).length) delete state.overrides[k]
        }
      }
    }

    function clearAllForSelectedSection() {
      const sec = selectedSection()
      if (!sec) return
      delete state.overrides[sec.name]
      delete state.overrides[`#${sec.index}`]
    }

    function applyPreset(p) {
      state.activePresetId = p.id
      if (p.arrangement && bootData.arrangements.some((a) => a.id === p.arrangement)) {
        state.arrangement = p.arrangement
      }
      if (p.cycle) state.cycle = p.cycle
      if (p.tempo !== undefined) state.tempo = p.tempo
      Object.assign(state.song, {
        mode: p.mode ?? 'aeolian',
        pattern: p.pattern ?? 'free',
        motif: p.motif ?? 'free',
        musicianism: p.musicianism ?? 'band',
        chordPace: p.chordPace ?? 0.95,
        departure: p.departure ?? 0,
        voicing: p.voicing ?? 0,
        grounding: p.grounding ?? 0,
        repeat: p.repeat ?? 0,
        leap: p.leap ?? 0,
        bounce: p.bounce ?? 0,
        swing: p.swing ?? 0,
        push: p.push ?? 0,
        lift: p.lift ?? 0,
        tension: p.tension ?? 0,
        bend: p.bend ?? 0,
        wordiness: p.wordiness ?? 0.5,
        ceiling: p.ceiling ?? 2,
      })
      state.overrides = p.overrides ? JSON.parse(JSON.stringify(p.overrides)) : {}
      state.draft = stockDraftFor(state.arrangement)
      state.draftDirty = false
      state.scope = 'song'
      state.selectedIndex = 0
      shapingInfo.textContent = p.note ?? ''
    }

    function syncControls() {
      arrSelect.value = state.arrangement
      const arrMeta = bootData.arrangements.find((a) => a.id === state.arrangement)
      cycleWrap.hidden = !(arrMeta && arrMeta.turns > 0)
      cycleSelect.value = state.cycle
      tempoRange.value = String(Math.min(156, Math.max(52, state.tempo)))
      tempoNum.value = String(state.tempo)
      seedBadge.textContent = `seed #${state.seed}`
      arrDesc.textContent = arrMeta ? `${arrMeta.text}${arrMeta.defaultTempo ? ` · Fixed start ${arrMeta.defaultTempo} bpm` : ''}` : ''

      for (const [id, btn] of presetButtons) {
        btn.classList.toggle('lit', id === state.activePresetId)
      }

      const sec = selectedSection()
      const secOverride = activeSectionOverrideObj()
      const secOverrideCount = Object.keys(secOverride).length
      const totalOverrideCount = Object.keys(state.overrides).length

      scopeSongBtn.classList.toggle('is-active', state.scope === 'song')
      scopeSecBtn.classList.toggle('is-active', state.scope === 'section')
      scopeSongBtn.textContent = totalOverrideCount ? `Whole Song (${totalOverrideCount} ov)` : 'Whole Song'
      scopeSecBtn.textContent = sec
        ? `Override: ${sec.name}${secOverrideCount ? ` (${secOverrideCount})` : ''}`
        : 'Section override'
      scopeSecBtn.disabled = !sec

      const inSection = state.scope === 'section' && Boolean(sec)
      overrideTargetBar.hidden = !inSection
      clearOverrideBtn.hidden = !inSection || secOverrideCount === 0
      overrideTargetSelect.value = state.overrideTarget
      songSelectorsRow.hidden = inSection
      secSelectorsRow.hidden = !inSection

      modeSel.value = state.song.mode
      patternSel.value = state.song.pattern
      motifSel.value = state.song.motif
      musicianismSel.value = state.song.musicianism ?? 'band'

      if (inSection) {
        secModeSel.value = secOverride.mode ?? ''
        secPatternSel.value = secOverride.pattern ?? ''
        secMotifSel.value = secOverride.motif ?? ''
        secSingersSel.value = secOverride.singers ?? ''
        secEndingSel.value = secOverride.ending ?? ''
        secTempoInput.value = secOverride.tempo !== undefined ? String(secOverride.tempo) : ''
      }

      const effective = inSection ? { ...state.song, ...(sec?.effective ?? {}), ...secOverride } : state.song
      for (const [key, ref] of Object.entries(sliderRefs)) {
        const v = Number(effective[key] ?? 0)
        const isOverridden = inSection && key in secOverride
        ref.input.value = String(v)
        ref.val.textContent = ref.spec.step >= 1 ? String(Math.round(v)) : v.toFixed(2)
        ref.badge.textContent = isOverridden ? `★ ${badgeFor(key, v) || 'override'}` : badgeFor(key, v)
        ref.resetBtn.hidden = !isOverridden
        ref.row.classList.toggle('is-overridden', isOverridden)
      }

      // Live 8-spoke Axis Radar (overlaying section override on dashed Song baseline when in section scope)
      radarBox.replaceChildren(axisRadarSvg(effective, inSection && secOverrideCount > 0 ? state.song : null))
      radarMeta.replaceChildren(
        el('div', { className: 'radar-title', textContent: inSection ? `Radar · ${sec.name}` : 'Axis Radar · Whole Song' }),
        el(
          'div',
          { className: 'radar-pills' },
          el('span', { className: 'pill', textContent: `mode: ${effective.mode}` }),
          el('span', { className: 'pill', textContent: `pattern: ${effective.pattern}` }),
          el('span', { className: 'pill', textContent: `motif: ${effective.motif}` }),
          el('span', { className: 'pill', textContent: `musicianism: ${state.song.musicianism ?? 'band'}` }),
        ),
        ...(inSection && secOverrideCount > 0
          ? [el('div', { className: 'facts', textContent: 'Coral = section override · Dashed teal = Song' })]
          : []),
      )

      if (globalThis.compositionSettingsIO && document.activeElement !== jsonText) {
        jsonText.value = globalThis.compositionSettingsIO.formatCompositionSettings(state)
      }
    }

    // ---- Export / Copy / Import composition settings ----
    let copyFlashTimer = 0
    function flashCopyButton(btn, label = 'Copy JSON') {
      btn.textContent = '✓ Copied'
      btn.classList.add('lit')
      clearTimeout(copyFlashTimer)
      copyFlashTimer = setTimeout(() => {
        btn.textContent = label
        btn.classList.remove('lit')
      }, 1500)
    }

    async function copyCompositionJson(triggerBtn) {
      const io = globalThis.compositionSettingsIO
      if (!io) return
      const text = io.formatCompositionSettings(state)
      let copied = false
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          copied = true
        }
      } catch {}
      if (!copied) {
        try {
          const area = el('textarea', { value: text, style: 'position:fixed;opacity:0;pointer-events:none' })
          document.body.append(area)
          area.select()
          copied = document.execCommand('copy')
          area.remove()
        } catch {}
      }
      if (copied) {
        flashCopyButton(triggerBtn)
        shapingInfo.textContent = 'Copied composition settings JSON to clipboard'
        jsonDrawerStatus.textContent = 'Copied to clipboard'
        jsonDrawerStatus.classList.remove('is-error')
      } else {
        jsonDetails.open = true
        jsonText.focus()
        jsonText.select()
        shapingInfo.textContent = 'Clipboard blocked — JSON selected below for manual copy'
        jsonDrawerStatus.textContent = 'Press Ctrl/Cmd-C to copy'
        jsonDrawerStatus.classList.remove('is-error')
      }
    }

    function downloadCompositionJson() {
      const io = globalThis.compositionSettingsIO
      if (!io) return
      const serialized = io.serializeCompositionSettings(state)
      const text = `${JSON.stringify(serialized, null, 2)}\n`
      const filename = io.compositionFilename(serialized)
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = el('a', { href: url, download: filename })
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      shapingInfo.textContent = `Exported ${filename}`
      jsonDrawerStatus.textContent = `Downloaded ${filename}`
      jsonDrawerStatus.classList.remove('is-error')
    }

    function applyImportedJson(rawText, sourceLabel = 'JSON') {
      const io = globalThis.compositionSettingsIO
      if (!io) return false
      const parsed = io.parseCompositionSettings(rawText, bootData)
      if (parsed.error) {
        shapingInfo.textContent = parsed.error
        jsonDrawerStatus.textContent = parsed.error
        jsonDrawerStatus.classList.add('is-error')
        return false
      }
      songPlayer.stop()
      const s = parsed.settings
      state.activePresetId = ''
      if (s.arrangement) state.arrangement = s.arrangement
      if (s.cycle) state.cycle = s.cycle
      if (s.tempo !== undefined) state.tempo = s.tempo
      if (s.seed !== undefined) state.seed = s.seed
      state.song = { ...bootData.defaults, ...s.song }
      state.overrides = s.overrides ? JSON.parse(JSON.stringify(s.overrides)) : {}
      if (s.autoArc !== undefined) state.autoArc = s.autoArc
      if (s.arrangementDraft) {
        state.draft = s.arrangementDraft
        state.draftDirty = true
      } else {
        state.draft = stockDraftFor(state.arrangement)
        state.draftDirty = false
      }
      state.scope = 'song'
      state.selectedIndex = 0
      const warnSuffix = parsed.warnings?.length ? ` (${parsed.warnings.join('; ')})` : ''
      const msg = `Imported ${sourceLabel}${warnSuffix}`
      shapingInfo.textContent = msg
      jsonDrawerStatus.textContent = msg
      jsonDrawerStatus.classList.remove('is-error')
      if (document.activeElement === jsonText) jsonText.blur()
      syncControls()
      renderArcEditor(true)
      scheduleCompose(true)
      return true
    }

    copyJsonBtn.addEventListener('click', () => copyCompositionJson(copyJsonBtn))
    jsonDrawerCopyBtn.addEventListener('click', () => copyCompositionJson(jsonDrawerCopyBtn))
    exportJsonBtn.addEventListener('click', () => downloadCompositionJson())
    jsonDrawerExportBtn.addEventListener('click', () => downloadCompositionJson())
    jsonDrawerApplyBtn.addEventListener('click', () => applyImportedJson(jsonText.value, 'pasted JSON'))
    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files?.[0]
      importFileInput.value = ''
      if (!file) return
      try {
        const text = await file.text()
        applyImportedJson(text, file.name)
      } catch (err) {
        shapingInfo.textContent = `Could not read ${file.name}: ${err?.message ?? err}`
      }
    })

    // ---- Audio status & playback wiring ----
    function setAudioStatus({ phase = 'idle', text = '', busy = false } = {}) {
      audioStatusPill.hidden = !text
      audioStatusPill.classList.toggle('is-busy', Boolean(busy))
      audioStatusPill.classList.toggle('is-playing', phase === 'playing' || phase === 'playing-rendering')
      audioStatusPill.classList.toggle('is-error', phase === 'error')
      audioSpinner.hidden = !busy
      audioStatusText.textContent = text
      const playing = phase !== 'idle' && phase !== 'error'
      playSongBtn.classList.toggle('lit', playing && playingMode === 'song')
      playSecBtn.classList.toggle('lit', playing && playingMode === 'section')
      playSongBtn.textContent = playing && playingMode === 'song' ? '▶ Playing Song' : '▶ Play Song'
      playSecBtn.textContent = playing && playingMode === 'section' ? '▶ Playing Section' : '▶ Section Only'
      stopBtn.disabled = !playing
    }

    function startPlayback({ startSection = 0, singleSection = false } = {}) {
      if (!latestSong?.sections?.length) return
      if (songPlayer.isPlaying() && ((singleSection && playingMode === 'section') || (!singleSection && playingMode === 'song' && startSection === 0))) {
        songPlayer.stop()
        return
      }
      playingMode = singleSection ? 'section' : 'song'
      setAudioStatus({ phase: 'rendering', text: 'Preparing audio…', busy: true })
      songPlayer.playSong(latestSong, {
        startSection,
        singleSection,
        onStatus: setAudioStatus,
        onSection(secIdx) {
          updateTimelinePlayingMark(secIdx)
          if (state.followPlayhead && state.selectedIndex !== secIdx) {
            state.selectedIndex = secIdx
            renderSelectedSection()
            syncControls()
          }
        },
        onProgress({ songSec, sectionIndex, beatInSection }) {
          clockEl.textContent = `${fmtClock(songSec)} / ${fmtClock(latestSong.totalSeconds)}`
          if (activeTimelinePlayhead && latestSong.totalSeconds > 0) {
            const pct = Math.max(0, Math.min(100, (songSec / latestSong.totalSeconds) * 100))
            activeTimelinePlayhead.style.left = `${pct.toFixed(2)}%`
            activeTimelinePlayhead.style.opacity = '1'
          }
          arcEditor?.setSongSec(songSec)
          if (state.selectedIndex === sectionIndex) {
            activeStrip?.setBeat(beatInSection)
            activeRoll?.setBeat(beatInSection)
          } else {
            activeStrip?.setBeat(null)
            activeRoll?.setBeat(null)
          }
        },
        onDone() {
          playingMode = null
          updateTimelinePlayingMark(-1)
          activeStrip?.setBeat(null)
          activeRoll?.setBeat(null)
          if (activeTimelinePlayhead) activeTimelinePlayhead.style.opacity = '0'
          arcEditor?.setSongSec(null)
          if (latestSong) clockEl.textContent = `0:00 / ${fmtClock(latestSong.totalSeconds)}`
          setAudioStatus({ phase: 'idle', text: '', busy: false })
        },
      })
    }

    playSongBtn.addEventListener('click', () => startPlayback({ startSection: 0, singleSection: false }))
    playFromBtn.addEventListener('click', () => startPlayback({ startSection: state.selectedIndex, singleSection: false }))
    playSecBtn.addEventListener('click', () => startPlayback({ startSection: state.selectedIndex, singleSection: true }))
    stopBtn.addEventListener('click', () => songPlayer.stop())

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = e.target?.tagName
      const type = e.target?.type
      const skip = tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || (tag === 'INPUT' && type !== 'range' && type !== 'checkbox')
      if (skip) return
      e.preventDefault()
      if (songPlayer.isPlaying()) songPlayer.stop()
      else startPlayback({ startSection: 0, singleSection: false })
    })

    // ---- Rendering the Whole-Song Timeline, Focused Section, and Full Chord Sheet ----
    function updateTimelinePlayingMark(secIdx) {
      for (const block of timelineWrap.querySelectorAll('.wb-sec-block')) {
        block.classList.toggle('is-playing', Number(block.dataset.index) === secIdx)
      }
      for (const row of chordSheetDetails.querySelectorAll('tbody tr')) {
        row.classList.toggle('is-playing', Number(row.dataset.index) === secIdx)
      }
    }

    function renderSong(song) {
      latestSong = song
      if (song.draft) state.draft = song.draft
      if (state.selectedIndex >= song.sections.length) state.selectedIndex = 0
      clockEl.textContent = `0:00 / ${fmtClock(song.totalSeconds)}`

      // Aggregate summary bar
      const sum = song.summary
      songSummaryBar.replaceChildren(
        el('span', { className: 'metric', textContent: `${song.arrangement.title} · ${sum.sectionCount} sections` }),
        el('span', { className: 'metric', textContent: `${fmtClock(song.totalSeconds)} (${song.totalSeconds.toFixed(1)}s)` }),
        el('span', { className: 'metric', textContent: `${sum.totalChords} chords` }),
        el('span', { className: 'metric', textContent: `modes: ${sum.modesUsed.join(', ') || song.song.mode}` }),
        el('span', { className: 'metric', textContent: `patterns: ${sum.patternsUsed.join(', ') || song.song.pattern}` }),
        ...(sum.overriddenSections ? [el('span', { className: 'metric wb-metric-ov', textContent: `★ ${sum.overriddenSections} overridden` })] : []),
      )

      // Whole-Song Timeline strip
      const totalSec = Math.max(0.1, song.totalSeconds)
      const playhead = el('div', { className: 'wb-timeline-playhead', 'aria-hidden': 'true' })
      activeTimelinePlayhead = playhead

      const blocks = song.sections.map((sec) => {
        const pct = Math.max(3.5, (sec.seconds / totalSec) * 100)
        const hasUserOv = sec.userOverrides.length > 0
        const hasArrOv = sec.arrangementOverrides.length > 0
        const singersLabel = sec.words === 'silent' ? 'pause' : sec.words === 'spoken' ? 'guide' : sec.singers
        const tempoNote = sec.freeTime ? 'free' : sec.tempo !== song.tempo ? `${sec.tempo}bpm` : ''
        const btn = el(
          'button',
          {
            type: 'button',
            className: `wb-sec-block${sec.index === state.selectedIndex ? ' is-selected' : ''}${sec.words === 'silent' ? ' is-silent' : ''}${hasUserOv ? ' is-overridden' : ''}`,
            style: `flex-basis:${pct.toFixed(2)}%;background:${sec.words === 'silent' ? '#1a1d2a' : colour(sec.part)}`,
            title: `${sec.index + 1}. ${sec.name} (${sec.part}) · ${sec.seconds.toFixed(1)}s · ${sec.tempo} bpm · ${sec.effective.mode} / ${sec.effective.pattern}`,
          },
          el('span', { className: 'wb-sec-name', textContent: `${hasUserOv ? '★ ' : ''}${sec.name}` }),
          el('span', { className: 'wb-sec-meta', textContent: [sec.part, singersLabel, tempoNote].filter(Boolean).join(' · ') }),
          el('span', { className: 'wb-sec-time', textContent: `${sec.seconds.toFixed(0)}s` }),
          el('span', { className: `wb-sec-end${sec.ending === 'full' ? ' full' : ''}`, 'aria-hidden': 'true' }),
          ...(hasArrOv && !hasUserOv ? [el('span', { className: 'wb-sec-arrdot', title: 'Has Arrangement parameter hints' })] : []),
        )
        btn.dataset.index = String(sec.index)
        btn.addEventListener('click', () => {
          state.selectedIndex = sec.index
          renderSelectedSection()
          syncControls()
          renderArcEditor()
        })
        return btn
      })
      timelineWrap.replaceChildren(...blocks, playhead)

      // Full-Song Chord Sheet (collapsible table)
      chordSheetDetails.replaceChildren(
        el('summary', { textContent: `Full-Song chord sheet (${song.sections.length} sections · ${sum.totalChords} chords)` }),
        el(
          'div',
          { className: 'wb-sheet-scroll' },
          el(
            'table',
            { className: 'wb-sheet-table' },
            el('thead', {}, el('tr', {}, ...['#', 'section', 'part', 'time', 'bpm', 'ensemble', 'style', 'chords'].map((h) => el('th', { textContent: h })))),
            el(
              'tbody',
              {},
              ...song.sections.map((sec) => {
                const chordsText = sec.guide?.chords?.length
                  ? sec.guide.chords.map((c) => c.roman ?? romanFallback[c.root]).join(' – ')
                  : sec.words === 'silent'
                    ? '(silence)'
                    : '(no chords)'
                const tr = el(
                  'tr',
                  { className: sec.index === state.selectedIndex ? 'is-selected' : '' },
                  el('td', { textContent: String(sec.index + 1) }),
                  el('td', { textContent: `${sec.userOverrides.length ? '★ ' : ''}${sec.name}` }),
                  el('td', {}, el('span', { className: 'chip wb-part-chip', style: `border-color:${colour(sec.part)};color:${colour(sec.part)}`, textContent: sec.part })),
                  el('td', { textContent: `${fmtClock(sec.startSeconds)} (${sec.seconds.toFixed(1)}s)` }),
                  el('td', { textContent: sec.freeTime ? 'free' : String(sec.tempo) }),
                  el('td', { textContent: sec.words === 'silent' ? 'pause' : sec.singers }),
                  el('td', { textContent: `${sec.effective.mode} · ${sec.effective.pattern}` }),
                  el('td', { className: 'wb-chords-cell', textContent: chordsText }),
                )
                tr.dataset.index = String(sec.index)
                tr.addEventListener('click', () => {
                  state.selectedIndex = sec.index
                  renderSelectedSection()
                  syncControls()
                  renderArcEditor()
                })
                return tr
              }),
            ),
          ),
        ),
      )

      renderSelectedSection()
      syncControls()
      renderArcEditor()
    }

    function renderSelectedSection() {
      const sec = selectedSection()
      if (!sec) {
        sectionStage.replaceChildren()
        guideDetails.replaceChildren()
        return
      }

      // Highlight active block & row
      for (const block of timelineWrap.querySelectorAll('.wb-sec-block')) {
        block.classList.toggle('is-selected', Number(block.dataset.index) === sec.index)
      }
      for (const row of chordSheetDetails.querySelectorAll('tbody tr')) {
        row.classList.toggle('is-selected', Number(row.dataset.index) === sec.index)
      }

      const ovBtn = el('button', {
        type: 'button',
        className: `chip${state.scope === 'section' ? ' lit' : ''}`,
        textContent: state.scope === 'section' ? '← Back to Whole Song' : `Override ${sec.name} →`,
      })
      ovBtn.addEventListener('click', () => {
        state.scope = state.scope === 'section' ? 'song' : 'section'
        syncControls()
        renderSelectedSection()
      })

      const secHeader = el(
        'div',
        { className: 'wb-sec-head' },
        el(
          'div',
          { className: 'wb-sec-title-group' },
          el('span', { className: 'wb-sec-swatch', style: `background:${colour(sec.part)}` }),
          el('h2', { textContent: `${sec.index + 1}. ${sec.name}` }),
          el('span', { className: 'pill', textContent: sec.part }),
          el('span', { className: 'pill', textContent: `${fmtClock(sec.startSeconds)} · ${sec.seconds.toFixed(1)}s · ${sec.tempo} bpm` }),
          el('span', { className: 'pill', textContent: sec.words === 'silent' ? 'silence' : sec.singers }),
          el('span', { className: 'pill', textContent: `${sec.effective.mode} / ${sec.effective.pattern} / ${sec.effective.motif}` }),
          ...(sec.userOverrides.length ? [el('span', { className: 'pill wb-pill-ov', textContent: `★ overrides: ${sec.userOverrides.join(', ')}` })] : []),
        ),
        ovBtn,
      )

      if (!sec.guide) {
        activeStrip = null
        activeRoll = null
        sectionStage.replaceChildren(
          secHeader,
          el('p', { className: 'pending', textContent: `This section holds ${sec.seconds.toFixed(1)}s of stillness with no melody or harmony.` }),
        )
        guideDetails.replaceChildren()
        return
      }

      const strip = chordStripSvg(sec.guide)
      const roll = sec.choir ? choirRollSvg(sec.choir, sec.guide.beats) : null
      activeStrip = strip
      activeRoll = roll

      const m = sec.choir?.metrics
      const metricsRow = m
        ? el(
            'div',
            { className: 'metrics-bar' },
            el('span', { className: 'metric', textContent: `I/IV/V ${m.primaryPct}% · 7th/9th ${m.extendedPct ?? 0}%` }),
            el('span', { className: 'metric', textContent: `root bass ${m.rootBassPct}% · fills ${m.passingFills}` }),
            el('span', { className: 'metric', textContent: `choir ${sec.choir.placement} · shells ${m.tensionPct ?? 0}%` }),
            el('span', { className: 'metric', textContent: `rhythm ${sec.choir.profile} · swing ${m.swingRatio ?? '50/50'} · push ${m.pushPct ?? 0}%` }),
            el('span', { className: 'metric', textContent: `blue ${m.bluePct ?? 0}% · ${m.bendCount ?? 0} bends · hooks ${m.repeatPct + m.triadLeapPct}%` }),
          )
        : null

      const voices = sec.choir?.voices ?? []
      const legend = el(
        'div',
        { className: 'choir-legend' },
        ...(voices.length
          ? voices.map((v, i) =>
              el('span', { className: 'voice-tag' }, el('i', { style: `background:${['var(--made)', 'var(--shapes)', 'var(--edits)'][i] ?? 'var(--dim)'}` }), v.name),
            )
          : [el('span', { className: 'voice-tag' }, el('i', { style: 'background:var(--edits)' }), 'Pure sine chord guide (no sung vocals)')]),
      )

      sectionStage.replaceChildren(
        secHeader,
        ...(metricsRow ? [metricsRow] : []),
        el('p', {
          className: 'facts',
          textContent: `${sec.guide.syllables} notes across ${sec.guide.chords.length} chords (${sec.guide.chords.map((c) => c.roman ?? romanFallback[c.root]).join(' – ')}).`,
        }),
        strip.svg,
        ...(roll ? [legend, el('div', { className: 'roll-box' }, roll.svg)] : []),
      )

      guideDetails.replaceChildren(
        el('summary', { textContent: `Two-voice guide for ${sec.name} (lower bass & upper counterpoint)` }),
        el('p', { className: 'facts', textContent: 'lower voice (bass)' }),
        el('div', { className: 'roll-box' }, degreeRollSvg(sec.guide.lower, sec.guide.beats)),
        el('p', { className: 'facts', textContent: 'upper voice (counterpoint / fills)' }),
        el('div', { className: 'roll-box' }, degreeRollSvg(sec.guide.upper, sec.guide.beats)),
      )
    }

    // ---- Server sync (debounced POST /bench/compose) ----
    let reqId = 0
    let debounceTimer = 0
    let inflightAbort = null
    let freshTimer = 0

    function setSyncState(kind, message) {
      syncBanner.classList.toggle('is-synced', kind === 'synced')
      syncBanner.classList.toggle('is-dirty', kind === 'dirty')
      syncBanner.classList.toggle('is-updating', kind === 'updating')
      syncBanner.classList.toggle('is-error', kind === 'error')
      syncSpinner.hidden = kind !== 'dirty' && kind !== 'updating'
      retryBtn.hidden = kind !== 'error'
      syncText.textContent = message
      const stale = kind === 'dirty' || kind === 'updating' || kind === 'error'
      stagePanel.classList.toggle('is-updating', stale)
      stagePanel.classList.toggle('is-stale', kind === 'dirty' || kind === 'error')
    }

    async function composeNow() {
      clearTimeout(debounceTimer)
      const mine = ++reqId
      if (inflightAbort) inflightAbort.abort()
      const controller = new AbortController()
      inflightAbort = controller
      setSyncState('updating', 'Composing entire Song…')
      const t0 = performance.now()
      try {
        const res = await fetch(`/bench/compose?tempo=${state.tempo}`, {
          method: 'POST',
          body: JSON.stringify({
            arrangement: state.arrangement,
            ...(state.draft ? { draft: state.draft } : {}),
            autoArc: state.autoArc,
            cycle: state.cycle,
            tempo: state.tempo,
            seed: state.seed,
            song: state.song,
            overrides: state.overrides,
          }),
          signal: controller.signal,
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const answer = await res.json()
        if (mine !== reqId) return
        if (answer.refusal) throw new Error(answer.refusal)
        inflightAbort = null
        renderSong(answer)
        const ms = Math.round(performance.now() - t0)
        setSyncState('synced', `Synced · ${answer.sections.length} sections · ${fmtClock(answer.totalSeconds)} (${ms}ms)`)
        stagePanel.classList.add('is-fresh')
        clearTimeout(freshTimer)
        freshTimer = setTimeout(() => stagePanel.classList.remove('is-fresh'), 450)
      } catch (err) {
        if (err?.name === 'AbortError' || mine !== reqId) return
        setSyncState('error', `Failed to compose Song: ${err?.message ?? err}`)
      }
    }

    function markDirtyAndSchedule() {
      songPlayer.stop()
      setSyncState('dirty', 'Adjusting Song…')
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => composeNow(), 220)
    }

    function scheduleCompose(immediate = false) {
      songPlayer.stop()
      clearTimeout(debounceTimer)
      if (immediate) composeNow()
      else debounceTimer = setTimeout(() => composeNow(), 120)
    }

    retryBtn.addEventListener('click', () => composeNow())

    // ---- Control listeners ----
    arrSelect.addEventListener('change', () => {
      state.arrangement = arrSelect.value
      state.selectedIndex = 0
      state.scope = 'song'
      state.overrides = {}
      state.draft = stockDraftFor(state.arrangement)
      state.draftDirty = false
      // If the newly selected Arrangement curates its own patterns/motifs, clear Song-base pattern/motif to `free`
      // so the Arrangement's story arc shines cleanly without a previous preset's loop leaking onto unpinned parts.
      const insts = state.draft?.instances ?? []
      if (insts.some((inst) => inst.parameters?.pattern !== undefined)) state.song.pattern = 'free'
      if (insts.some((inst) => inst.parameters?.motif !== undefined)) state.song.motif = 'free'
      state.activePresetId = ''
      const meta = bootData.arrangements.find((a) => a.id === state.arrangement)
      if (meta?.defaultTempo) state.tempo = meta.defaultTempo
      syncControls()
      renderArcEditor(true)
      scheduleCompose(true)
    })
    cycleSelect.addEventListener('change', () => {
      state.cycle = cycleSelect.value
      syncControls()
      scheduleCompose(true)
    })
    tempoRange.addEventListener('input', () => {
      state.tempo = Number(tempoRange.value)
      syncControls()
      markDirtyAndSchedule()
    })
    tempoRange.addEventListener('change', () => scheduleCompose(true))
    tempoNum.addEventListener('change', () => {
      state.tempo = Math.max(20, Math.min(300, Number(tempoNum.value) || 78))
      syncControls()
      scheduleCompose(true)
    })
    rerollBtn.addEventListener('click', () => {
      state.seed = (state.seed % 99) + 1
      syncControls()
      scheduleCompose(true)
    })
    resetAllBtn.addEventListener('click', () => {
      const chorale = bootData.presets.find((p) => p.id === 'chorale-anchor')
      if (chorale) applyPreset(chorale)
      syncControls()
      scheduleCompose(true)
    })

    scopeSongBtn.addEventListener('click', () => {
      state.scope = 'song'
      syncControls()
      renderSelectedSection()
    })
    scopeSecBtn.addEventListener('click', () => {
      if (!selectedSection()) return
      state.scope = 'section'
      syncControls()
      renderSelectedSection()
    })
    overrideTargetSelect.addEventListener('change', () => {
      state.overrideTarget = overrideTargetSelect.value
      syncControls()
    })
    clearOverrideBtn.addEventListener('click', () => {
      clearAllForSelectedSection()
      syncControls()
      scheduleCompose(true)
    })

    modeSel.addEventListener('change', () => {
      state.activePresetId = ''
      state.song.mode = modeSel.value
      syncControls()
      scheduleCompose(true)
    })
    patternSel.addEventListener('change', () => {
      state.activePresetId = ''
      state.song.pattern = patternSel.value
      syncControls()
      scheduleCompose(true)
    })
    motifSel.addEventListener('change', () => {
      state.activePresetId = ''
      state.song.motif = motifSel.value
      syncControls()
      scheduleCompose(true)
    })
    musicianismSel.addEventListener('change', () => {
      state.activePresetId = ''
      state.song.musicianism = musicianismSel.value
      syncControls()
      scheduleCompose(true)
    })

    const bindSectionSelect = (sel, key) => {
      sel.addEventListener('change', () => {
        if (!sel.value) clearSectionOverrideKey(key)
        else setParamValue(key, sel.value)
        syncControls()
        scheduleCompose(true)
      })
    }
    bindSectionSelect(secModeSel, 'mode')
    bindSectionSelect(secPatternSel, 'pattern')
    bindSectionSelect(secMotifSel, 'motif')
    bindSectionSelect(secSingersSel, 'singers')
    bindSectionSelect(secEndingSel, 'ending')
    secTempoInput.addEventListener('change', () => {
      const v = Number(secTempoInput.value)
      if (!secTempoInput.value || !Number.isFinite(v)) clearSectionOverrideKey('tempo')
      else setParamValue('tempo', Math.max(20, Math.min(300, Math.round(v))))
      syncControls()
      scheduleCompose(true)
    })

    // Boot with the Whole-Song Blues Arc preset so the user immediately sees & hears an entire Song
    const initialPreset = bootData.presets.find((p) => p.id === 'song-arc-blues') ?? bootData.presets[0]
    if (initialPreset) applyPreset(initialPreset)
    syncControls()
    await composeNow()
  }

  addEventListener('load', () => {
    boot().catch((err) => {
      const root = document.getElementById('workbench')
      if (root) root.replaceChildren(el('p', { className: 'verdict refused', textContent: `Failed to load Song Workbench: ${err?.message ?? err}` }))
    })
  })
})()
