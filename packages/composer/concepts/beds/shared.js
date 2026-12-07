// Shared rendering for Beds Learn & Edit: the 10-parameter harmony/melody/choir core,
// Roman-numeral chord strip (with 7th/9th/blues extensions), multi-voice MIDI choir piano roll,
// live metrics, and browser Web Audio choir-only audition controls (backed by audio.js).

const pitchLetters = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const midiLabel = (midi) => `${pitchLetters[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
const romanFallback = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

/**
 * Renders a crisp, live 8-spoke SVG Axis Radar visualizing the current Song's
 * coordinates across Pace, Departure, Voicing, Repeat, Leap, Groove, Choir, and Bend.
 */
function axisRadarSvg(state) {
  const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
  const groove = Math.max(clamp01(state.bounce), clamp01(state.swing), clamp01(state.push))
  const choir = Math.max(clamp01(state.lift), clamp01(state.tension))
  const spokes = [
    { label: 'Pace', value: clamp01(state.chordPace ?? 0.95) },
    { label: 'Departure', value: clamp01(state.departure ?? 0) },
    { label: 'Voicing', value: clamp01(state.voicing ?? state.color ?? 0) },
    { label: 'Repeat', value: clamp01(state.repeat ?? 0) },
    { label: 'Leap', value: clamp01(state.leap ?? 0) },
    { label: 'Groove', value: groove },
    { label: 'Choir', value: choir },
    { label: 'Bend', value: clamp01(state.bend ?? state.blue ?? 0) },
  ]
  const width = 310
  const height = 236
  const cx = width / 2
  const cy = height / 2
  const radius = 76
  const n = spokes.length
  const angleOf = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n
  const pt = (i, r) => [cx + Math.cos(angleOf(i)) * r, cy + Math.sin(angleOf(i)) * r]
  const polyPoints = (vals) => vals.map((v, i) => pt(i, radius * (0.06 + 0.94 * v)).map((x) => x.toFixed(1)).join(',')).join(' ')

  const rings = [0.25, 0.5, 0.75, 1].map((r) => {
    const pts = spokes.map((_, i) => pt(i, radius * r).map((x) => x.toFixed(1)).join(',')).join(' ')
    return svgElement('polygon', {
      points: pts,
      fill: 'none',
      stroke: r === 1 ? '#363c52' : '#24293a',
      'stroke-width': r === 1 ? 1.2 : 0.8,
      'stroke-dasharray': r === 0.5 ? '2 2' : 'none',
    })
  })

  const axes = spokes.map((s, i) => {
    const [x2, y2] = pt(i, radius)
    const [lx, ly] = pt(i, radius + 16)
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end'
    return [
      svgElement('line', { x1: cx, y1: cy, x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: '#2a3044', 'stroke-width': 0.9 }),
      svgElement('text', {
        x: lx.toFixed(1),
        y: (ly + 3.5).toFixed(1),
        fill: s.value > 0.05 ? '#e9ecf5' : '#8b93ab',
        'font-size': 10.5,
        'font-weight': s.value > 0.5 ? '700' : '500',
        'text-anchor': anchor,
      }, s.label),
    ]
  }).flat()

  const values = spokes.map((s) => s.value)
  const dots = values.map((v, i) => {
    const [x, y] = pt(i, radius * (0.06 + 0.94 * v))
    return svgElement('circle', {
      cx: x.toFixed(1),
      cy: y.toFixed(1),
      r: v > 0.05 ? 3.4 : 2.2,
      fill: v > 0.05 ? '#46b8a8' : '#58607a',
      stroke: '#0d1018',
      'stroke-width': 1,
    })
  })

  return svgElement(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'axis-radar-svg', role: 'img', 'aria-label': '8-spoke Axis Radar' },
    ...rings,
    ...axes,
    svgElement('polygon', {
      points: polyPoints(values),
      fill: 'rgba(70, 184, 168, 0.22)',
      stroke: '#46b8a8',
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    }),
    ...dots,
  )
}

const coreFacetDocs = [
  {
    name: 'progression.clarity',
    low: '0.0 · secondary ii / iii / vi wandering',
    high: '1.0 · bright I / IV / V & tonic pedals',
    what: 'Controls harmonic gravity: penalizes minor/diminished detours and opens tonic pedals so major modes stay sunlit instead of sliding into minor pathos.',
  },
  {
    name: 'progression.grounding',
    low: '0.0 · chorale inversions & upper passing fills',
    high: '1.0 · root-position block chords',
    what: 'Shifts the two-voice guide from 16th-century inverted counterpoint (with legato passing tones) to direct, rooted accompaniment.',
  },
  {
    name: 'progression.color',
    low: '0.0 · pure triads & V → I cadences',
    high: '1.0 · 7ths, 9ths, dom7 I7/IV7 & jazz/blues turnarounds',
    what: 'Adds diatonic 7ths and ii–V–I motion mid-scale, opening into dominant I7/IV7 blues color, 9ths, backdoor bVII7, and tritone-sub bII7 cadences — exposing bass → 3rd → 7th in the hummed guide.',
  },
  {
    name: 'harmony.lift',
    low: '0.0 · church choir below lead',
    high: '1.0 · lifted above lead & agile voice-leading',
    what: 'Transitions choir placement from below (< 0.35) to alternating (0.35–0.71) to lifted above (>= 0.72) while easing contrary-motion drag.',
  },
  {
    name: 'harmony.tension',
    low: '0.0 · triadic 3rds / 5ths / 6ths / 8ves',
    high: '1.0 · close jazz 7ths, 9ths & 3rd+b7 shells',
    what: 'Opens choir voicing to chord-tone sevenths, ninths, and tritone guide-tone shells with half-step voice-leading rewards across chord changes.',
  },
  {
    name: 'melody.bounce',
    low: '0.0 · solemn hymn holds & long rests',
    high: '1.0 · crisp staccato fanfare',
    what: 'Reshapes base phrase rhythm on the 16th-note grid across 7 profiles: hymn, lilt, trochee, stride, march (ta-ta-TAA), gallop, fanfare.',
  },
  {
    name: 'melody.leap',
    low: '0.0 · stepwise legato contour',
    high: '1.0 · repeated hook notes & triad leaps',
    what: 'Rewards punchy repeated pitches (e.g. 3–3–3) and consonant chord-tone 3rd/4th/5th arpeggio leaps while keeping standing beats on-chord.',
  },
  {
    name: 'melody.blue',
    low: '0.0 · strictly diatonic scale degrees',
    high: '1.0 · b3 / b5 / b7 blue notes & chromatic approaches',
    what: 'Opens MIDI-level writing to blue-scale inflections, relaxed tritone leaps, half-step enclosures into chord tones, and subtle vocal pitch scoop.',
  },
  {
    name: 'melody.swing',
    low: '0.0 · straight 50/50 eighths',
    high: '1.0 · triplet 67/33 swing feel',
    what: 'Warps off-beat eighths continuously from 0.50 toward 0.667 across lead and choir alike while keeping every downbeat, barline, and vocal pace ceiling exact.',
  },
  {
    name: 'melody.push',
    low: '0.0 · square downbeat entries',
    high: '1.0 · syncopated off-beat anticipations',
    what: 'Shifts accented notes and stressed syllables onto & of 2 and & of 4, tying across beats and barlines and harmonically anticipating incoming chords.',
  },
]

function drawCoreReference() {
  return el(
    'section',
    { className: 'block-section' },
    el('h2', { textContent: 'The ten harmony, counterpoint, choir & melody parameters' }),
    el('p', {
      className: 'facts',
      textContent: 'All ten are continuous normalized axes (0 to 1) that evolve independently across Songs via Tides and can also be set per section in an Arrangement.',
    }),
    el(
      'table',
      { className: 'facet-table' },
      el('thead', {}, el('tr', {}, ...['parameter', '0.0 → 1.0 spectrum', 'musical effect'].map((h) => el('th', { textContent: h })))),
      el(
        'tbody',
        {},
        ...coreFacetDocs.map((row) =>
          el(
            'tr',
            {},
            el('td', {}, el('code', { textContent: row.name })),
            el('td', { className: 'spectrum', textContent: `${row.low} → ${row.high}` }),
            el('td', { textContent: row.what }),
          ),
        ),
      ),
    ),
  )
}

/** Multi-voice MIDI piano roll overlaying lead + harmony voices in exact pitch space, with animated playhead. */
function choirRollSvg(choir, totalBeats) {
  const width = 680
  const left = 36
  const plotW = width - left - 6
  const voices = choir.voices ?? []
  const allMidi = voices.flatMap((v) => v.notes.filter(([m]) => m > 0).map(([m]) => m))
  const minMidi = (allMidi.length ? Math.min(...allMidi) : 55) - 2
  const maxMidi = (allMidi.length ? Math.max(...allMidi) : 72) + 2
  const span = Math.max(8, maxMidi - minMidi)
  const rowH = Math.max(6, Math.min(10, Math.round(160 / span)))
  const height = (span + 1) * rowH + 10
  const xAt = (beat) => left + (beat / Math.max(1, totalBeats)) * plotW
  const yAt = (midi) => 4 + (maxMidi - midi) * rowH

  const gridLines = []
  // Pitch grid lines on C and A for quick octave orientation
  for (let m = minMidi; m <= maxMidi; m++) {
    const pc = ((m % 12) + 12) % 12
    if (pc === 0 || pc === 9) {
      const y = yAt(m) + rowH / 2
      gridLines.push(svgElement('line', { x1: left, x2: width - 4, y1: y, y2: y, stroke: 'var(--line)', 'stroke-dasharray': pc === 0 ? '' : '2 3', opacity: pc === 0 ? 0.8 : 0.45 }))
      gridLines.push(svgElement('text', { x: left - 5, y: y + 3, fill: 'var(--dim)', 'font-size': 10, 'text-anchor': 'end' }, midiLabel(m)))
    }
  }
  // Beat / bar lines
  for (let b = 0; b <= Math.ceil(totalBeats); b++) {
    if (b % 4 === 0 || b % 2 === 0) {
      gridLines.push(svgElement('line', { x1: xAt(b), x2: xAt(b), y1: 0, y2: height, stroke: b % 4 === 0 ? 'var(--dim)' : 'var(--line)', opacity: b % 4 === 0 ? 0.55 : 0.3 }))
    }
  }

  const fills = ['var(--made)', 'var(--shapes)', 'var(--edits)']
  const rects = []
  // Draw harmonies first so lead sits crisply on top
  for (let v = voices.length - 1; v >= 0; v--) {
    const voice = voices[v]
    const fill = fills[v] ?? 'var(--dim)'
    const opacity = v === 0 ? 0.96 : 0.78
    let at = 0
    for (const [midi, beats] of voice.notes) {
      if (midi > 0) {
        const w = Math.max(2, (beats / Math.max(1, totalBeats)) * plotW - 1.5)
        rects.push(
          svgElement('rect', {
            x: xAt(at),
            y: yAt(midi),
            width: w,
            height: Math.max(4, rowH - 1.5),
            rx: 2,
            fill,
            opacity,
          }),
        )
      }
      at += beats
    }
  }

  const head = svgElement('line', { x1: left, x2: left, y1: 0, y2: height, stroke: '#ffffff', 'stroke-width': 2, opacity: 0, class: 'playhead' })
  const svg = svgElement(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'choir-roll', role: 'img', 'aria-label': 'Multi-voice choir piano roll in MIDI pitch space' },
    ...gridLines,
    ...rects,
    head,
  )
  return {
    svg,
    setBeat(beat) {
      if (beat === null) {
        head.setAttribute('opacity', '0')
      } else {
        const px = xAt(beat)
        head.setAttribute('x1', px)
        head.setAttribute('x2', px)
        head.setAttribute('opacity', '0.9')
      }
    },
  }
}

/** Chord progression strip with major/minor Roman numerals and live playhead. */
function chordStripSvg(guide) {
  const width = 680
  const x = (beats) => (beats / Math.max(1, guide.beats)) * (width - 4) + 2
  const chordColour = { home: 'var(--made)', away: 'var(--edits)', tension: 'var(--shapes)' }
  const head = svgElement('line', { x1: 2, x2: 2, y1: 2, y2: 46, stroke: '#ffffff', 'stroke-width': 2.2, opacity: 0, class: 'playhead' })
  const svg = svgElement(
    'svg',
    { viewBox: `0 0 ${width} 64`, class: 'guide', role: 'img', 'aria-label': 'The chords of the guide' },
    ...guide.chords.flatMap((chord, i) => {
      const label = chord.roman ?? romanFallback[chord.root] ?? String(chord.root)
      const w = Math.max(2, x(chord.at + chord.beats) - x(chord.at) - 2)
      return [
        svgElement('rect', {
          x: x(chord.at),
          y: 4,
          width: w,
          height: 40,
          rx: 4,
          fill: chordColour[chord.function] ?? 'var(--dim)',
          opacity: i === guide.furthest ? 1 : 0.74,
          stroke: i === guide.furthest ? 'var(--words)' : 'none',
        }),
        svgElement('text', { x: x(chord.at) + (w < 34 ? 3 : 6), y: 29, fill: '#101015', 'font-size': w < 34 ? 10 : 12.5, 'font-weight': 700 }, label),
      ]
    }),
    svgElement('text', { x: 2, y: 60, fill: 'var(--dim)', 'font-size': 11 }, 'beat 0'),
    svgElement('text', { x: width - 2, y: 60, fill: 'var(--dim)', 'font-size': 11, 'text-anchor': 'end' }, `beat ${guide.beats}`),
    head,
  )
  return {
    svg,
    setBeat(beat) {
      if (beat === null) {
        head.setAttribute('opacity', '0')
      } else {
        const px = x(beat)
        head.setAttribute('x1', px)
        head.setAttribute('x2', px)
        head.setAttribute('opacity', '0.95')
      }
    },
  }
}

/** Builds the separated Voices & Clarity bar (Lead / Choir / Guide on-off + presets + pure-pitch toggle). */
function drawVoicesPanel() {
  if (typeof choirPlayer === 'undefined') return null
  const current = choirPlayer.getSettings()
  const presets = choirPlayer.presets

  const makeChannel = (label, onKey, presetKey, options) => {
    const check = el('input', { type: 'checkbox', checked: Boolean(current[onKey]) })
    const select = el(
      'select',
      { 'aria-label': `${label} singer preset` },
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
      choirPlayer.updateSettings({ [onKey]: on })
    })
    select.addEventListener('change', () => {
      choirPlayer.updateSettings({ [presetKey]: select.value })
    })
    return item
  }

  const pureCheck = el('input', { type: 'checkbox', checked: Boolean(current.purePitch) })
  pureCheck.addEventListener('change', () => {
    choirPlayer.updateSettings({ purePitch: pureCheck.checked })
  })
  const pureToggle = el(
    'label',
    {
      className: 'voice-clarity-toggle',
      title: 'Disables vibrato, pitch drift, roughness, and excess breathiness so harmonic intervals stay crystal-clear.',
    },
    pureCheck,
    el('span', { textContent: 'Pure pitch (no vibrato / drift)' }),
  )

  return el(
    'div',
    { className: 'voices-panel', role: 'group', 'aria-label': 'Voice settings' },
    el('span', { className: 'voices-title', textContent: 'Voices' }),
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

let activePlayToggle = null

if (typeof window !== 'undefined' && !window.__bedsSpaceBound) {
  window.__bedsSpaceBound = true
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target
    const tag = target?.tagName
    const type = target?.type
    const yieldToTarget =
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      tag === 'BUTTON' ||
      tag === 'A' ||
      target?.isContentEditable ||
      (tag === 'INPUT' && type !== 'range' && type !== 'checkbox')
    if (yieldToTarget || !activePlayToggle) return
    e.preventDefault()
    activePlayToggle()
  })
}

/** Interactive Choir + Harmony + Guide stage with separated Playback & Voices controls and live progress indicators. */
function drawHarmonyStage(container, { guide, choir, heading = 'Harmony, melody & choir preview' }) {
  if (!guide) {
    activePlayToggle = null
    container.replaceChildren(
      el('p', { className: 'pending', textContent: 'This part holds stillness with no melody or harmony.' }),
    )
    return
  }

  const strip = chordStripSvg(guide)
  const roll = choir ? choirRollSvg(choir, guide.beats) : null

  let isActive = false
  const playBtn = el('button', { type: 'button', className: 'chip play-btn primary', textContent: '▶ Play', title: 'Play / Stop (Space)' })
  const stopBtn = el('button', { type: 'button', className: 'chip play-btn', textContent: '■ Stop', disabled: true, title: 'Stop (Space)' })
  const spaceHint = el('kbd', { className: 'kbd', textContent: 'Space' })
  const spinner = el('span', { className: 'spinner', 'aria-hidden': 'true' })
  const statusText = el('span', { className: 'status-text' })
  const statusPill = el('span', { className: 'audio-status', hidden: true, role: 'status', 'aria-live': 'polite' }, spinner, statusText)

  const setStatus = ({ phase = 'idle', text = '', busy = false } = {}) => {
    statusPill.hidden = !text
    statusPill.classList.toggle('is-busy', Boolean(busy))
    statusPill.classList.toggle('is-playing', phase === 'playing' || phase === 'playing-rendering')
    statusPill.classList.toggle('is-error', phase === 'error')
    spinner.hidden = !busy
    statusText.textContent = text
    playBtn.classList.toggle('is-busy', Boolean(busy && phase !== 'playing-rendering'))
    const activePhase = phase !== 'idle' && phase !== 'error'
    setActiveState(activePhase)
  }

  const setActiveState = (on) => {
    isActive = on
    playBtn.classList.toggle('lit', on)
    playBtn.textContent = on ? '▶ Playing' : '▶ Play'
    stopBtn.disabled = !on
  }

  const startPlay = () => {
    if (!choir || typeof choirPlayer === 'undefined') return
    if (playBtn.disabled && !isActive) return
    if (isActive) {
      choirPlayer.stop()
      return
    }
    setActiveState(true)
    choirPlayer.play(choir, {
      onStatus(st) {
        setStatus(st)
      },
      onProgress(beat) {
        strip.setBeat(beat)
        roll?.setBeat(beat)
      },
      onDone() {
        strip.setBeat(null)
        roll?.setBeat(null)
        setActiveState(false)
      },
    })
  }
  activePlayToggle = startPlay

  playBtn.addEventListener('click', startPlay)
  stopBtn.addEventListener('click', () => typeof choirPlayer !== 'undefined' && choirPlayer.stop())

  const m = choir?.metrics
  const metricChips = m
    ? el(
        'div',
        { className: 'metrics-bar' },
        el('span', { className: 'metric', textContent: `I/IV/V ${m.primaryPct}% · 7th/9th ${m.extendedPct ?? 0}%` }),
        el('span', { className: 'metric', textContent: `root bass ${m.rootBassPct}% · fills ${m.passingFills}` }),
        el('span', { className: 'metric', textContent: `choir ${choir.placement} · shells ${m.tensionPct ?? 0}%` }),
        el('span', { className: 'metric', textContent: `rhythm ${choir.profile} · swing ${m.swingRatio ?? '50/50'} · push ${m.pushPct ?? 0}%` }),
        el('span', { className: 'metric', textContent: `blue ${m.bluePct ?? 0}% · hooks ${m.repeatPct + m.triadLeapPct}%` }),
        el('span', { className: 'metric', textContent: `${choir.mode} · ${choir.tempo} bpm · ${m.seconds}s` }),
      )
    : null

  const legend = choir
    ? el(
        'div',
        { className: 'choir-legend' },
        ...choir.voices.map((v, i) =>
          el(
            'span',
            { className: 'voice-tag' },
            el('i', { style: `background:${['var(--made)', 'var(--shapes)', 'var(--edits)'][i] ?? 'var(--dim)'}` }),
            v.name,
          ),
        ),
      )
    : null

  const voiceRoll = (notes) => rollSvg({ phrases: [{ notes, rest: 0 }], grid: true, beat: 680 / Math.max(1, guide.beats) })
  const guideDetails = el(
    'details',
    { className: 'details' },
    el('summary', { textContent: 'Two-voice guide (lower bass & upper counterpoint)' }),
    el('p', { className: 'facts', textContent: 'the lower voice (bass)' }),
    el('div', { className: 'roll-box' }, voiceRoll(guide.lower)),
    el('p', { className: 'facts', textContent: 'the upper voice (counterpoint / passing fills)' }),
    el('div', { className: 'roll-box' }, voiceRoll(guide.upper)),
  )

  const headerRow = el(
    'div',
    { className: 'stage-head' },
    el('h2', { textContent: heading }),
    choir
      ? el(
          'div',
          { className: 'transport-bar', role: 'group', 'aria-label': 'Playback controls' },
          playBtn,
          stopBtn,
          spaceHint,
          statusPill,
        )
      : '',
  )

  const voicesPanel = choir ? drawVoicesPanel() : null

  container.replaceChildren(
    headerRow,
    ...(voicesPanel ? [voicesPanel] : []),
    ...(metricChips ? [metricChips] : []),
    el('p', {
      className: 'facts',
      textContent: `${guide.syllables} syllables across ${guide.chords.length} chords (${guide.chords.map((c) => c.roman ?? romanFallback[c.root]).join(' – ')}). Ringed chord is furthest from home; colours show home, away, and tension.`,
    }),
    strip.svg,
    ...(roll ? [legend, el('div', { className: 'roll-box' }, roll.svg)] : []),
    guideDetails,
  )

  return { startPlay }
}

function drawKindsTable(data) {
  return el(
    'section',
    { className: 'block-section' },
    el('h2', { textContent: 'The beds an Arrangement asks for' }),
    el('p', { className: 'facts', textContent: `One for each part; a part with no words is told its own band by the parts either side of it. At ${data.tempo} beats a minute.` }),
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ...['#', 'instance', 'bed kind', 'beats', 'seconds'].map((name) => el('th', { textContent: name })))),
      el(
        'tbody',
        {},
        ...data.kinds.map((kind, i) =>
          el(
            'tr',
            {},
            el('td', { textContent: i + 1 }),
            el('td', { textContent: kind.instance }),
            el('td', {}, el('span', { className: 'chip', style: `border-color:${colour(kind.part)};color:${colour(kind.part)}`, textContent: kind.kind })),
            el('td', { textContent: kind.beats }),
            el('td', { textContent: kind.seconds.toFixed(1) }),
          ),
        ),
      ),
    ),
  )
}

function drawBody(root, data) {
  const stage = el('section', { className: 'block-section stage' })
  drawHarmonyStage(stage, { guide: data.guide, choir: data.choir, heading: 'The guide & choir a section grows from' })
  root.replaceChildren(
    stage,
    drawKindsTable(data),
    el(
      'section',
      { className: 'block-section' },
      el('h2', { textContent: 'What is not drawn' }),
      el('p', { className: 'pending', textContent: 'The beds themselves are made by MusicGen, grown from this guide hummed: never from words alone, and never without a guide. They are sound, kept in the Archive, and are not drawn here.' }),
    ),
  )
}
