// Arrangement Instance Story-Arc Editor & Visual Evolution Chart for Composer (/edit/).
//
// Operates directly on a live, schema-valid Arrangement draft (`instances[]`, `tempo[]`,
// `tracks[]`, `blocks[]`):
//   1. Parameter Picker (Part parameters + Track parameters per Track) — select a focused
//      subset of axes to sculpt rather than modifying everything at once.
//   2. Visual Story-Arc Evolution Chart (SVG continuous curves + intensity→build ramps +
//      discrete pattern/motif/ensemble/track ribbons + synced audio playhead).
//   3. Part-by-Part Evolution Matrix (inline controls + 1-click arc presets per axis).
//   4. Track-by-Track Evolution Matrix (toggle tracks & blocks, split spanning blocks,
//      sculpt track parameters like voice.singers/reverb, drums.intensity→build, drone.warmth→build).

((root) => {
  const CURVE_PALETTE = [
    '#f0806e', // coral
    '#46b8a8', // teal
    '#e9b949', // amber
    '#a78bfa', // violet
    '#56b4e9', // sky
    '#8fd16a', // lime
    '#ec7ab5', // rose
    '#f4a261', // orange
  ]

  const TRACK_ORDER = ['voice', 'bed', 'drone', 'drums', 'pulse', 'bass']
  const TOP_LEVEL_BLOCK_PARAMS = new Set(['gain', 'fadeIn', 'fadeOut'])
  const TRACK_DEFAULT_PARAMS = {
    voice: ['singers', 'breath', 'reverb'],
    bed: ['gain', 'filter', 'reverb'],
    drone: ['warmth', 'build', 'octave', 'gain'],
    drums: ['style', 'intensity', 'build', 'gain'],
    pulse: ['density', 'tone', 'gain'],
    bass: ['style', 'intensity', 'build', 'gain'],
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))
  const round2 = (v) => Math.round(v * 100) / 100
  const round3 = (v) => Math.round(v * 1000) / 1000
  const deepClone = (v) => JSON.parse(JSON.stringify(v))

  const canonicalJson = (v) => {
    if (!v || typeof v !== 'object') return JSON.stringify(v ?? null)
    const keys = Object.keys(v).sort()
    return JSON.stringify(Object.fromEntries(keys.map((k) => [k, v[k]])))
  }

  function colour(id) {
    let h = 0
    for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    return `hsl(${h % 360} 58% 62%)`
  }

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }

  const svgEl = (tag, attrs = {}, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
    node.append(...children)
    return node
  }

  /** Computes the 1-based hearing number for each instance index in `draft.instances`. */
  function hearingsOf(draft) {
    const seen = new Map()
    return (draft?.instances ?? []).map((inst) => {
      const h = (seen.get(inst.name) ?? 0) + 1
      seen.set(inst.name, h)
      return h
    })
  }

  /** Resolves an anchor `{ region, hearing }` to its instance index (or -1). */
  function regionIndexOf(draft, regionName, hearing = 1) {
    let seen = 0
    for (let i = 0; i < (draft?.instances?.length ?? 0); i++) {
      if (draft.instances[i].name === regionName) {
        seen++
        if (seen === hearing) return i
      }
    }
    return -1
  }

  /**
   * Client-side mirror of `parts/lib/arc.ts`'s `ensureDistinctHearingKeys`:
   * splits shared block keys only when two hearings of the same region name diverge.
   */
  function splitDivergedHearingKeys(draft) {
    if (!draft?.blocks?.length) return draft
    const seen = new Map()
    const firstSig = new Map()
    const diverged = new Set()
    for (const inst of draft.instances ?? []) {
      const h = (seen.get(inst.name) ?? 0) + 1
      seen.set(inst.name, h)
      const sig = `${inst.part}|${inst.ending ?? ''}|${inst.seconds ?? ''}|${canonicalJson(inst.parameters ?? {})}`
      if (h === 1) firstSig.set(inst.name, sig)
      else if (sig !== firstSig.get(inst.name)) diverged.add(`${inst.name}#${h}`)
    }
    const firstBlockSig = new Map()
    const existingKeys = new Set(draft.blocks.map((b) => b.key))
    for (let i = 0; i < draft.blocks.length; i++) {
      const b = draft.blocks[i]
      const h = b.from?.hearing ?? 1
      const sameSingle = b.from?.region === b.to?.region && (b.from?.hearing ?? 1) === (b.to?.hearing ?? 1)
      const sig = `${b.gain ?? ''}|${b.fadeIn ?? ''}|${b.fadeOut ?? ''}|${canonicalJson(b.parameters ?? {})}`
      const prev = firstBlockSig.get(b.key)
      if (prev === undefined) {
        firstBlockSig.set(b.key, sig)
        continue
      }
      if (sig === prev && !(sameSingle && diverged.has(`${b.from.region}#${h}`))) continue
      let candidate = `${b.key}:h${h}`
      let n = 2
      while (existingKeys.has(candidate)) candidate = `${b.key}:h${h}-${n++}`
      existingKeys.add(candidate)
      b.key = candidate
    }
    return draft
  }

  /** Detects which Part parameters are explicitly authored anywhere in `draft.instances`. */
  function detectActivePartParams(draft, allSpecs) {
    const valid = new Set(allSpecs.map((s) => s.key))
    const found = []
    for (const inst of draft?.instances ?? []) {
      for (const k of Object.keys(inst.parameters ?? {})) {
        if (valid.has(k) && !found.includes(k)) found.push(k)
      }
    }
    if (!found.length) return ['bounce', 'pattern']
    return found
  }

  /** Detects which Track parameters are authored/interesting on `trackId` in `draft.blocks`. */
  function detectActiveTrackParams(draft, trackId, trackSchemaParams = []) {
    const valid = new Set(trackSchemaParams.map((p) => p.name))
    const found = []
    for (const b of draft?.blocks ?? []) {
      if (b.track !== trackId) continue
      if (b.gain !== undefined && b.gain !== 1 && valid.has('gain') && !found.includes('gain')) found.push('gain')
      if (b.fadeIn && valid.has('fadeIn') && !found.includes('fadeIn')) found.push('fadeIn')
      if (b.fadeOut && valid.has('fadeOut') && !found.includes('fadeOut')) found.push('fadeOut')
      for (const k of Object.keys(b.parameters ?? {})) {
        if (valid.has(k) && !found.includes(k)) found.push(k)
      }
    }
    for (const def of TRACK_DEFAULT_PARAMS[trackId] ?? []) {
      if (valid.has(def) && !found.includes(def) && found.length < 3) found.push(def)
    }
    if (!found.length && trackSchemaParams.length) found.push(trackSchemaParams[0].name)
    return found
  }

  /** Mutates `draft.instances[index]` for a Part parameter (or `ending`), preserving schema validity. */
  function setInstanceParam(draft, index, key, value) {
    const inst = draft?.instances?.[index]
    if (!inst) return draft
    if (key === 'ending') {
      if (!value) delete inst.ending
      else inst.ending = value
      return splitDivergedHearingKeys(draft)
    }
    if (value === undefined || value === '' || value === null) {
      if (inst.parameters) {
        delete inst.parameters[key]
        if (!Object.keys(inst.parameters).length) delete inst.parameters
      }
    } else {
      inst.parameters = { ...(inst.parameters ?? {}), [key]: value }
    }
    return splitDivergedHearingKeys(draft)
  }

  /** Applies a quick story-arc curve preset to one Part parameter across musical instances (part-name agnostic). */
  function applyArcPreset(draft, spec, shape, sections) {
    const count = sections?.length ?? draft.instances.length
    const nameCounts = new Map()
    for (let i = 0; i < count; i++) {
      const nm = sections?.[i]?.name ?? draft.instances[i]?.name ?? ''
      nameCounts.set(nm, (nameCounts.get(nm) ?? 0) + 1)
    }
    const targets = []
    for (let i = 0; i < count; i++) {
      const sec = sections?.[i]
      if (sec && (sec.words === 'silent' || sec.words === 'spoken' || sec.words === 'none')) continue
      const nm = sec?.name ?? draft.instances[i]?.name ?? ''
      const isPeak = (nameCounts.get(nm) ?? 0) > 1 || sec?.ending === 'full' || sec?.singers === 'choir'
      targets.push({ index: i, isPeak })
    }
    if (shape === 'clear') {
      for (let i = 0; i < count; i++) setInstanceParam(draft, i, spec.key, undefined)
      return draft
    }
    const n = targets.length
    if (spec.kind === 'enum') {
      targets.forEach((t, pos) => {
        const isClose = pos === n - 1 && n > 2
        if (spec.key === 'pattern') {
          if (shape === 'vc' || shape === 'hymn-fanfare') {
            setInstanceParam(draft, t.index, 'pattern', isClose ? 'folk' : t.isPeak ? 'pop-4' : 'drone')
          } else if (shape === 'rise') {
            setInstanceParam(draft, t.index, 'pattern', t.isPeak ? 'pop-4' : 'shuttle')
          }
        } else if (spec.key === 'motif') {
          if (shape === 'vc' || shape === 'hymn-fanfare') setInstanceParam(draft, t.index, 'motif', t.isPeak && !isClose ? 'abab' : 'free')
          else if (shape === 'rise') setInstanceParam(draft, t.index, 'motif', t.isPeak ? 'abab' : 'riff')
        }
      })
      return draft
    }
    const lo = spec.min ?? 0
    const hi = spec.max ?? 1
    const step = spec.step ?? 0.05
    const snap = (norm) => {
      const effective = spec.inverted ? 1 - norm : norm
      const raw = lo + clamp(effective, 0, 1) * (hi - lo)
      return step >= 1 ? Math.round(raw) : round2(Math.round(raw / step) * step)
    }
    targets.forEach((t, pos) => {
      const p = n > 1 ? pos / (n - 1) : 0.5
      const isClose = pos === n - 1 && n > 2
      let norm = 0.5
      if (shape === 'rise') {
        norm = 0.12 + 0.78 * p
      } else if (shape === 'arch') {
        norm = 0.12 + 0.78 * Math.sin(p * Math.PI)
      } else if (shape === 'hymn-fanfare') {
        // Start calm hymn → peak fanfare → settle halfway between fanfare and hymn
        if (isClose) norm = 0.45
        else if (t.isPeak) norm = 0.88
        else norm = 0.08 + 0.52 * p
      } else if (shape === 'vc') {
        if (isClose) norm = 0.48
        else if (t.isPeak) norm = 0.82
        else norm = 0.16 + 0.16 * p
      }
      setInstanceParam(draft, t.index, spec.key, snap(norm))
    })
    return draft
  }

  /** Ensures `trackId` is listed in `draft.tracks`. */
  function ensureTrackOnDraft(draft, trackId) {
    draft.tracks = Array.isArray(draft.tracks) ? [...draft.tracks] : ['voice', 'bed', 'guide']
    if (!draft.tracks.includes(trackId)) draft.tracks.push(trackId)
    if (!Array.isArray(draft.blocks)) draft.blocks = []
    return draft
  }

  /** Finds every block on `trackId` covering `regionIndex`. */
  function blocksCovering(draft, trackId, regionIndex) {
    const out = []
    for (let i = 0; i < (draft?.blocks?.length ?? 0); i++) {
      const b = draft.blocks[i]
      if (b.track !== trackId) continue
      const start = regionIndexOf(draft, b.from.region, b.from.hearing ?? 1)
      const end = regionIndexOf(draft, b.to.region, b.to.hearing ?? 1)
      if (start >= 0 && regionIndex >= start && regionIndex <= Math.max(start, end)) {
        out.push({ blockIndex: i, block: b, start, end: Math.max(start, end) })
      }
    }
    return out
  }

  /** Reads a Track parameter value from a block (top-level `gain`/`fadeIn`/`fadeOut` or `block.parameters`). */
  function readBlockParam(block, paramName, fallback) {
    if (!block) return fallback
    if (TOP_LEVEL_BLOCK_PARAMS.has(paramName)) {
      return block[paramName] !== undefined ? block[paramName] : fallback
    }
    if (block.parameters && block.parameters[paramName] !== undefined) {
      return block.parameters[paramName]
    }
    return fallback
  }

  /** Writes a Track parameter value onto `draft.blocks[blockIndex]`. */
  function setBlockParam(draft, blockIndex, paramName, value) {
    const block = draft?.blocks?.[blockIndex]
    if (!block) return draft
    if (TOP_LEVEL_BLOCK_PARAMS.has(paramName)) {
      if (value === undefined || value === '' || value === null) delete block[paramName]
      else block[paramName] = round3(Number(value))
    } else if (value === undefined || value === '' || value === null) {
      if (block.parameters) {
        delete block.parameters[paramName]
        if (!Object.keys(block.parameters).length) delete block.parameters
      }
    } else {
      block.parameters = { ...(block.parameters ?? {}), [paramName]: value }
    }
    return splitDivergedHearingKeys(draft)
  }

  /** Creates a single-region block on `trackId` anchored to `draft.instances[regionIndex]`. */
  function addRegionBlock(draft, trackId, regionIndex) {
    ensureTrackOnDraft(draft, trackId)
    const inst = draft.instances[regionIndex]
    if (!inst) return draft
    const hearings = hearingsOf(draft)
    const h = hearings[regionIndex]
    const anchor = (edge) => ({ region: inst.name, ...(h > 1 ? { hearing: h } : {}), edge })
    const existingKeys = new Set(draft.blocks.map((b) => b.key))
    let key = `${trackId}:${inst.name}${h > 1 ? `:h${h}` : ''}`
    let suffix = 2
    while (existingKeys.has(key)) key = `${trackId}:${inst.name}:h${h}-${suffix++}`
    const needsSource = trackId === 'voice' || trackId === 'bed' || trackId === 'guide'
    const newBlock = {
      track: trackId,
      key,
      from: anchor('start'),
      to: trackId === 'bed' ? { ...anchor('end'), plus: 3 } : anchor('end'),
      ...(needsSource ? { source: [inst.name] } : {}),
      ...(trackId === 'bed' ? { gain: 0.45, fadeOut: 3 } : {}),
      ...(trackId === 'drone' ? { gain: 0.55, fadeIn: 1.5, fadeOut: 2, parameters: { warmth: 0.45, build: 0.65, movement: 0.4, octave: 0 } } : {}),
      ...(trackId === 'drums' ? { gain: 0.8, fadeIn: 0.5, fadeOut: 1, parameters: { style: 'tribal', intensity: 0.45, build: 0.75, swing: 0.08, halfTime: 0 } } : {}),
      ...(trackId === 'pulse' ? { gain: 0.55, fadeIn: 0.5, fadeOut: 1, parameters: { density: 0.5, swing: 0.1, tone: 0.5 } } : {}),
      ...(trackId === 'bass' ? { gain: 0.75, fadeIn: 0.5, fadeOut: 1, parameters: { style: 'boombap', intensity: 0.6, build: 0.7, warmth: 0.5, swing: 0.12 } } : {}),
    }
    draft.blocks.push(newBlock)
    return draft
  }

  /** Removes `draft.blocks[blockIndex]`. */
  function removeBlock(draft, blockIndex) {
    if (!draft?.blocks || blockIndex < 0 || blockIndex >= draft.blocks.length) return draft
    draft.blocks.splice(blockIndex, 1)
    return draft
  }

  /** Splits a multi-region spanning block into one block per covered region, interpolating `intensity/warmth → build`. */
  function splitBlockPerPart(draft, blockIndex) {
    const block = draft?.blocks?.[blockIndex]
    if (!block) return draft
    const start = regionIndexOf(draft, block.from.region, block.from.hearing ?? 1)
    const end = regionIndexOf(draft, block.to.region, block.to.hearing ?? 1)
    if (start < 0 || end <= start) return draft
    const hearings = hearingsOf(draft)
    const existingKeys = new Set(draft.blocks.map((b) => b.key))
    existingKeys.delete(block.key)
    const spanCount = end - start + 1
    const baseParams = block.parameters ?? {}
    const rampKey = block.track === 'drone' ? 'warmth' : 'intensity'
    const hasRamp = typeof baseParams[rampKey] === 'number' && typeof baseParams.build === 'number'
    const replacements = []
    for (let r = start; r <= end; r++) {
      const inst = draft.instances[r]
      const h = hearings[r]
      const t0 = (r - start) / spanCount
      const t1 = (r - start + 1) / spanCount
      const params = { ...baseParams }
      if (hasRamp) {
        const a = baseParams[rampKey]
        const b = baseParams.build
        params[rampKey] = round2(a + (b - a) * t0)
        params.build = round2(a + (b - a) * t1)
      }
      let key = `${block.track}:${inst.name}${h > 1 ? `:h${h}` : ''}`
      let suffix = 2
      while (existingKeys.has(key)) key = `${block.track}:${inst.name}:h${h}-${suffix++}`
      existingKeys.add(key)
      replacements.push({
        ...deepClone(block),
        key,
        from: { region: inst.name, ...(h > 1 ? { hearing: h } : {}), edge: 'start' },
        to: { region: inst.name, ...(h > 1 ? { hearing: h } : {}), edge: 'end' },
        ...(r > start ? { fadeIn: 0.25 } : {}),
        ...(r < end ? { fadeOut: 0.25 } : {}),
        ...(Object.keys(params).length ? { parameters: params } : {}),
      })
    }
    draft.blocks.splice(blockIndex, 1, ...replacements)
    return draft
  }

  /**
   * Renders the Visual Story-Arc Evolution Chart:
   * - Top SVG: continuous curves for every selected numeric Part parameter + Track ramps/curves
   * - Bottom Ribbons: discrete ribbons for pattern, motif, mode, voice.singers, drums.style, and track coverage
   */
  function renderEvolutionVisual({
    draft,
    song,
    sections,
    selectedIndex,
    activePartParams,
    activeTrack,
    activeTrackParams,
    partSpecsByKey,
    trackMetaById,
    onSelectSection,
  }) {
    const count = sections?.length ?? 0
    if (!count) {
      return {
        node: el('div', { className: 'arc-visual-empty facts', textContent: 'Compose a Song to see its Story Arc.' }),
        setSongSec() {},
      }
    }

    const totalSec = Math.max(0.1, sections.reduce((s, x) => s + Math.max(0.5, x.seconds || 1), 0))
    const width = 820
    const padL = 34
    const padR = 14
    const padT = 22
    const padB = 18
    const plotW = width - padL - padR
    const plotH = 128
    const height = padT + plotH + padB

    // Compute proportional x spans for each section
    const spans = []
    let cursor = 0
    for (const sec of sections) {
      const dur = Math.max(0.5, sec.seconds || 1)
      const x0 = padL + (cursor / totalSec) * plotW
      const x1 = padL + ((cursor + dur) / totalSec) * plotW
      spans.push({ sec, x0, x1, cx: (x0 + x1) / 2, w: x1 - x0, pct: (dur / totalSec) * 100 })
      cursor += dur
    }

    const yOf = (norm) => padT + (1 - clamp(norm, 0, 1)) * plotH

    // Gridlines (0%, 50%, 100%)
    const grid = [0, 0.5, 1].flatMap((g) => {
      const y = yOf(g)
      return [
        svgEl('line', {
          x1: padL,
          x2: width - padR,
          y1: y.toFixed(1),
          y2: y.toFixed(1),
          stroke: g === 0.5 ? '#2e364c' : '#23283a',
          'stroke-dasharray': g === 0.5 ? '3 3' : 'none',
          'stroke-width': 1,
        }),
        svgEl(
          'text',
          { x: padL - 6, y: (y + 3).toFixed(1), fill: '#7f89a6', 'font-size': 9.5, 'text-anchor': 'end' },
          g === 1 ? 'hi' : g === 0.5 ? 'mid' : 'lo',
        ),
      ]
    })

    // Background section bands & top labels
    const bands = spans.flatMap(({ sec, x0, w, cx }, i) => {
      const isSel = sec.index === selectedIndex
      const isSilent = sec.words === 'silent'
      const rect = svgEl('rect', {
        x: x0.toFixed(1),
        y: padT,
        width: Math.max(1, w).toFixed(1),
        height: plotH,
        fill: isSel ? 'rgba(70, 184, 168, 0.13)' : isSilent ? 'rgba(15, 18, 28, 0.55)' : i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.005)',
        stroke: isSel ? 'rgba(70, 184, 168, 0.5)' : '#1e2334',
        'stroke-width': isSel ? 1.2 : 0.6,
        class: 'arc-band',
      })
      rect.addEventListener('click', () => onSelectSection(sec.index))
      const shortName = w < 44 ? String(sec.index + 1) : sec.name.length > 10 ? `${sec.name.slice(0, 9)}…` : sec.name
      const lbl = svgEl(
        'text',
        {
          x: cx.toFixed(1),
          y: 13,
          fill: isSel ? '#e9ecf5' : '#8b93ab',
          'font-size': 9.5,
          'font-weight': isSel ? '700' : '500',
          'text-anchor': 'middle',
          class: 'arc-band-lbl',
        },
        shortName,
      )
      lbl.addEventListener('click', () => onSelectSection(sec.index))
      const partTick = svgEl('rect', {
        x: (x0 + 1).toFixed(1),
        y: padT + plotH + 4,
        width: Math.max(2, w - 2).toFixed(1),
        height: 4,
        rx: 2,
        fill: isSilent ? '#282d40' : colour(sec.part),
        opacity: isSel ? 1 : 0.72,
      })
      return [rect, lbl, partTick]
    })

    // Collect continuous Part series + continuous Track series
    const legendItems = []
    const curveNodes = []
    let colorIdx = 0

    for (const key of activePartParams) {
      const spec = partSpecsByKey.get(key)
      if (!spec || spec.kind !== 'number') continue
      const stroke = CURVE_PALETTE[colorIdx++ % CURVE_PALETTE.length]
      const lo = spec.min ?? 0
      const hi = spec.max ?? 1
      const toNorm = (v) => {
        const raw = (v - lo) / Math.max(1e-6, hi - lo)
        return clamp(spec.inverted ? 1 - raw : raw, 0, 1)
      }
      const pts = []
      for (const { sec, cx } of spans) {
        if (sec.words === 'silent' || sec.words === 'spoken') continue
        const effVal = sec.effective?.[key]
        if (typeof effVal !== 'number' || !Number.isFinite(effVal)) continue
        const explicit = draft?.instances?.[sec.index]?.parameters?.[key] !== undefined
        pts.push({ sec, cx, y: yOf(toNorm(effVal)), val: effVal, explicit })
      }
      if (!pts.length) continue
      legendItems.push({ label: spec.label, color: stroke, kind: 'part' })

      // Dashed Song baseline for reference
      const baseVal = song?.[key]
      if (typeof baseVal === 'number' && Number.isFinite(baseVal)) {
        const by = yOf(toNorm(baseVal))
        curveNodes.push(
          svgEl('line', {
            x1: padL,
            x2: width - padR,
            y1: by.toFixed(1),
            y2: by.toFixed(1),
            stroke,
            'stroke-width': 0.9,
            'stroke-dasharray': '2 4',
            opacity: 0.35,
          }),
        )
      }

      if (pts.length > 1) {
        curveNodes.push(
          svgEl('polyline', {
            points: pts.map((p) => `${p.cx.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
            fill: 'none',
            stroke,
            'stroke-width': 2.2,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          }),
        )
      }

      for (const p of pts) {
        const c = svgEl(
          'circle',
          {
            cx: p.cx.toFixed(1),
            cy: p.y.toFixed(1),
            r: p.explicit ? 4.4 : 2.8,
            fill: p.explicit ? stroke : '#121624',
            stroke,
            'stroke-width': p.explicit ? 1.5 : 1.4,
            class: 'arc-node',
          },
          svgEl('title', {}, `${p.sec.name} · ${spec.label} = ${spec.step >= 1 ? Math.round(p.val) : p.val.toFixed(2)}${p.explicit ? ' (sculpted)' : ' (song base)'}`),
        )
        c.addEventListener('click', () => onSelectSection(p.sec.index))
        curveNodes.push(c)
      }
    }

    // Plot continuous Track curves/ramps for the currently inspected Track (if present in draft)
    const trackMeta = trackMetaById.get(activeTrack)
    if (trackMeta && (draft?.tracks ?? []).includes(activeTrack)) {
      const schemaByName = new Map((trackMeta.parameters ?? []).map((p) => [p.name, p]))
      const hasIntensityBuild =
        (activeTrack === 'drums' || activeTrack === 'bass') &&
        (activeTrackParams.includes('intensity') || activeTrackParams.includes('build'))
      const hasWarmthBuild =
        activeTrack === 'drone' &&
        (activeTrackParams.includes('warmth') || activeTrackParams.includes('build'))

      // Special ramp visualization for intensity→build / warmth→build
      const rampStartKey = hasIntensityBuild ? 'intensity' : hasWarmthBuild ? 'warmth' : null
      if (rampStartKey) {
        const stroke = CURVE_PALETTE[colorIdx++ % CURVE_PALETTE.length]
        legendItems.push({ label: `${activeTrack} · ${rampStartKey}→build`, color: stroke, kind: 'track' })
        for (const b of draft.blocks ?? []) {
          if (b.track !== activeTrack) continue
          const sIdx = regionIndexOf(draft, b.from.region, b.from.hearing ?? 1)
          const eIdx = regionIndexOf(draft, b.to.region, b.to.hearing ?? 1)
          if (sIdx < 0 || sIdx >= count) continue
          const clampedEnd = Math.min(count - 1, Math.max(sIdx, eIdx))
          const xStart = spans[sIdx].x0 + 2
          const xEnd = spans[clampedEnd].x1 - 2
          const v0 = Number(readBlockParam(b, rampStartKey, 0.5))
          const v1 = Number(readBlockParam(b, 'build', v0))
          const y0 = yOf(clamp(v0, 0, 1))
          const y1 = yOf(clamp(v1, 0, 1))
          const yBase = yOf(0)
          curveNodes.push(
            svgEl('polygon', {
              points: `${xStart.toFixed(1)},${yBase.toFixed(1)} ${xStart.toFixed(1)},${y0.toFixed(1)} ${xEnd.toFixed(1)},${y1.toFixed(1)} ${xEnd.toFixed(1)},${yBase.toFixed(1)}`,
              fill: stroke,
              opacity: 0.14,
            }),
            svgEl('line', {
              x1: xStart.toFixed(1),
              y1: y0.toFixed(1),
              x2: xEnd.toFixed(1),
              y2: y1.toFixed(1),
              stroke,
              'stroke-width': 2.1,
              'stroke-dasharray': '5 3',
            }),
          )
        }
      }

      for (const tKey of activeTrackParams) {
        if (rampStartKey && (tKey === rampStartKey || tKey === 'build')) continue
        const pSpec = schemaByName.get(tKey)
        if (!pSpec || pSpec.type !== 'number') continue
        const stroke = CURVE_PALETTE[colorIdx++ % CURVE_PALETTE.length]
        const lo = pSpec.minimum ?? 0
        const hi = pSpec.maximum ?? 1
        const pts = []
        for (const { sec, cx } of spans) {
          const cov = blocksCovering(draft, activeTrack, sec.index)[0]
          if (!cov) continue
          const val = Number(readBlockParam(cov.block, tKey, pSpec.default ?? lo))
          if (!Number.isFinite(val)) continue
          pts.push({ sec, cx, y: yOf((val - lo) / Math.max(1e-6, hi - lo)), val })
        }
        if (!pts.length) continue
        legendItems.push({ label: `${activeTrack} · ${tKey}`, color: stroke, kind: 'track' })
        if (pts.length > 1) {
          curveNodes.push(
            svgEl('polyline', {
              points: pts.map((p) => `${p.cx.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
              fill: 'none',
              stroke,
              'stroke-width': 1.8,
              'stroke-dasharray': '4 3',
            }),
          )
        }
        for (const p of pts) {
          curveNodes.push(
            svgEl(
              'rect',
              {
                x: (p.cx - 3).toFixed(1),
                y: (p.y - 3).toFixed(1),
                width: 6,
                height: 6,
                rx: 1.5,
                fill: stroke,
              },
              svgEl('title', {}, `${p.sec.name} · ${activeTrack}.${tKey} = ${p.val}`),
            ),
          )
        }
      }
    }

    const playhead = svgEl('line', {
      x1: padL,
      x2: padL,
      y1: padT,
      y2: padT + plotH,
      stroke: '#ffffff',
      'stroke-width': 2,
      opacity: 0,
      class: 'playhead',
    })

    const chartSvg = svgEl(
      'svg',
      { viewBox: `0 0 ${width} ${height}`, class: 'arc-chart-svg', role: 'img', 'aria-label': 'Story Arc visual evolution chart' },
      ...grid,
      ...bands,
      ...curveNodes,
      playhead,
    )

    // Legend strip
    const legendBar = el(
      'div',
      { className: 'arc-legend' },
      ...(legendItems.length
        ? legendItems.map((item) =>
            el(
              'span',
              { className: `arc-legend-item${item.kind === 'track' ? ' is-track' : ''}` },
              el('i', { style: `background:${item.color}` }),
              item.label,
            ),
          )
        : [el('span', { className: 'facts', textContent: 'Select numeric parameters below to plot their story-arc curves.' })]),
    )

    // Discrete evolution ribbons (aligned proportionally to the exact same sections!)
    const ribbons = []
    const pushRibbon = (label, cells) => {
      ribbons.push(
        el(
          'div',
          { className: 'arc-ribbon-row' },
          el('span', { className: 'arc-ribbon-label', textContent: label }),
          el(
            'div',
            { className: 'arc-ribbon-cells' },
            ...spans.map(({ sec, pct }, idx) => {
              const cell = cells[idx]
              const btn = el('button', {
                type: 'button',
                className: `arc-ribbon-cell${sec.index === selectedIndex ? ' is-selected' : ''}${cell.accent ? ' is-accent' : ''}${cell.muted ? ' is-muted' : ''}`,
                style: `flex-basis:${pct.toFixed(2)}%${cell.tint ? `;--ribbon-tint:${cell.tint}` : ''}`,
                textContent: cell.text,
                title: `${sec.name} · ${label}: ${cell.title ?? cell.text}`,
              })
              btn.addEventListener('click', () => onSelectSection(sec.index))
              return btn
            }),
          ),
        ),
      )
    }

    for (const key of activePartParams) {
      const spec = partSpecsByKey.get(key)
      if (!spec || spec.kind !== 'enum') continue
      pushRibbon(
        spec.label,
        spans.map(({ sec }) => {
          if (sec.words === 'silent' || sec.words === 'spoken') return { text: '—', muted: true }
          const v = sec.effective?.[key] ?? 'free'
          const explicit = draft?.instances?.[sec.index]?.parameters?.[key] !== undefined
          return {
            text: v === 'free' && !explicit ? '·' : v,
            accent: explicit && v !== 'free',
            muted: v === 'free' && !explicit,
            tint: v !== 'free' ? colour(`${key}:${v}`) : '',
            title: `${v}${explicit ? ' (sculpted)' : ''}`,
          }
        }),
      )
    }

    // Voice ensemble ribbon (always informative!)
    pushRibbon(
      'voice',
      spans.map(({ sec }) => {
        const cov = blocksCovering(draft, 'voice', sec.index)[0]
        const s = sec.words === 'silent' ? 'pause' : sec.words === 'spoken' ? 'spoken' : sec.singers
        const breath = cov ? readBlockParam(cov.block, 'breath', '') : ''
        return {
          text: breath && breath !== 'plain' ? `${s}·${breath}` : s,
          accent: s === 'choir',
          muted: s === 'pause' || s === 'none',
          tint: s === 'choir' ? '#46b8a8' : s === 'duet' ? '#e9b949' : '',
        }
      }),
    )

    // Active non-voice/guide Track presence ribbons (bed, drone, drums, pulse, bass)
    for (const trackId of TRACK_ORDER) {
      if (trackId === 'voice' || !(draft?.tracks ?? []).includes(trackId)) continue
      pushRibbon(
        trackId,
        spans.map(({ sec }) => {
          const cov = blocksCovering(draft, trackId, sec.index)[0]
          if (!cov) return { text: '·', muted: true, title: 'off' }
          const style = readBlockParam(cov.block, 'style', '')
          const g = readBlockParam(cov.block, 'gain', 1)
          const label = style ? `${style}` : `${Math.round(Number(g) * 100)}%`
          return {
            text: label,
            accent: true,
            tint: colour(`track:${trackId}`),
            title: `${cov.block.key} (gain ${g})`,
          }
        }),
      )
    }

    const node = el('div', { className: 'arc-visual-wrap' }, legendBar, chartSvg, el('div', { className: 'arc-ribbons' }, ...ribbons))
    return {
      node,
      setSongSec(sec) {
        if (sec === null || sec === undefined) {
          playhead.setAttribute('opacity', '0')
        } else {
          const px = padL + clamp(sec / totalSec, 0, 1) * plotW
          playhead.setAttribute('x1', px.toFixed(1))
          playhead.setAttribute('x2', px.toFixed(1))
          playhead.setAttribute('opacity', '0.92')
        }
      },
    }
  }

  /**
   * Builds the interactive Arrangement Instance Editor card (Visual Story-Arc Chart +
   * Part-by-Part Matrix + Track-by-Track Matrix + Export arrangement.json).
   */
  function createArcEditor({ bootData, onDraftChange, onSelectSection, onAutoArcChange, onResetArrangement, onExportArrangement }) {
    const partSpecs = bootData.partParamSpecs ?? []
    const partSpecsByKey = new Map(partSpecs.map((s) => [s.key, s]))
    const trackMetaById = new Map((bootData.tracks ?? []).map((t) => [t.id, t]))

    let editorTab = 'parts' // 'parts' | 'tracks'
    let activeTrack = 'voice'
    let activePartParams = []
    const activeTrackParamsByTrack = new Map()
    let lastArrangementId = ''
    let visualHandle = null

    const statusPill = el('span', { className: 'pill arc-status-pill', textContent: 'Stock arrangement' })
    const autoArcCheck = el('input', { id: 'wb-auto-arc', type: 'checkbox' })
    const autoArcLabel = el(
      'label',
      {
        className: 'arc-auto-toggle',
        title: 'Preview Studio automatic story-arc contrast & anti-cheese pattern rolling on unpinned parts',
      },
      autoArcCheck,
      el('span', { textContent: 'Studio auto-arc' }),
    )
    const tabPartsBtn = el('button', { id: 'wb-arc-tab-parts', type: 'button', className: 'wb-scope-btn is-active', textContent: 'Part by part' })
    const tabTracksBtn = el('button', { id: 'wb-arc-tab-tracks', type: 'button', className: 'wb-scope-btn', textContent: 'Track by track' })
    const resetArrBtn = el('button', { id: 'wb-arc-reset', type: 'button', className: 'chip', textContent: 'Reset arc', hidden: true })
    const copyArrBtn = el('button', { id: 'wb-arc-copy', type: 'button', className: 'chip', textContent: 'Copy arrangement.json' })
    const dlArrBtn = el('button', { id: 'wb-arc-export', type: 'button', className: 'chip', textContent: 'Export arrangement.json' })

    const header = el(
      'div',
      { className: 'arc-card-head' },
      el(
        'div',
        { className: 'arc-title-group' },
        el('h2', { textContent: 'Arrangement Story Arc' }),
        statusPill,
        autoArcLabel,
      ),
      el('div', { className: 'arc-head-actions' }, resetArrBtn, copyArrBtn, dlArrBtn),
    )

    const visualHost = el('div', { id: 'wb-arc-visual', className: 'arc-visual-host' })
    const tabsBar = el('div', { className: 'wb-scope-tabs arc-tabs', role: 'tablist' }, tabPartsBtn, tabTracksBtn)
    const bodyHost = el('div', { id: 'wb-arc-body', className: 'arc-body' })
    const container = el('section', { id: 'wb-arc-editor', className: 'wb-card arc-card' }, header, visualHost, tabsBar, bodyHost)

    let currentCtx = null

    autoArcCheck.addEventListener('change', () => onAutoArcChange(autoArcCheck.checked))
    tabPartsBtn.addEventListener('click', () => {
      editorTab = 'parts'
      if (currentCtx) render(currentCtx)
    })
    tabTracksBtn.addEventListener('click', () => {
      editorTab = 'tracks'
      if (currentCtx) render(currentCtx)
    })
    resetArrBtn.addEventListener('click', () => onResetArrangement())
    copyArrBtn.addEventListener('click', () => onExportArrangement('copy', copyArrBtn))
    dlArrBtn.addEventListener('click', () => onExportArrangement('download', dlArrBtn))

    function syncActiveParamsForDraft(draft, forceReset = false) {
      if (forceReset || draft.id !== lastArrangementId || !activePartParams.length) {
        lastArrangementId = draft.id
        activePartParams = detectActivePartParams(draft, partSpecs)
        activeTrackParamsByTrack.clear()
        for (const t of bootData.tracks ?? []) {
          activeTrackParamsByTrack.set(t.id, detectActiveTrackParams(draft, t.id, t.parameters))
        }
        if (!(draft.tracks ?? []).includes(activeTrack)) {
          activeTrack = (draft.tracks ?? [])[0] ?? 'voice'
        }
      }
    }

    function renderPartsBody(ctx) {
      const { draft, sections, selectedIndex, song } = ctx
      const focusWarn = activePartParams.length > 5
      const picker = el(
        'div',
        { className: 'arc-picker' },
        el(
          'div',
          { className: 'arc-picker-head' },
          el('span', { className: 'facts', textContent: 'Select parameters to sculpt across parts:' }),
          el('span', {
            className: `arc-focus-badge${focusWarn ? ' is-warn' : ''}`,
            textContent: focusWarn
              ? `${activePartParams.length} axes · tip: focus on 2–5 so Song Tides can breathe`
              : `${activePartParams.length} axis${activePartParams.length === 1 ? '' : 'es'} active`,
          }),
        ),
        el(
          'div',
          { className: 'arc-chip-list' },
          ...partSpecs.map((spec) => {
            const on = activePartParams.includes(spec.key)
            const btn = el('button', {
              type: 'button',
              className: `chip arc-param-chip${on ? ' lit' : ''}`,
              textContent: spec.label,
              title: spec.lo && spec.hi ? `${spec.label} (${spec.lo} → ${spec.hi})` : spec.label,
            })
            btn.dataset.param = spec.key
            btn.addEventListener('click', () => {
              if (on) activePartParams = activePartParams.filter((k) => k !== spec.key)
              else activePartParams = [...activePartParams, spec.key]
              render(ctx)
            })
            return btn
          }),
        ),
      )

      const count = sections?.length ?? 0
      if (!count || !activePartParams.length) {
        bodyHost.replaceChildren(
          picker,
          el('p', { className: 'facts', textContent: 'Pick one or more parameters above to define their part-by-part story arc.' }),
        )
        return
      }

      const table = el(
        'table',
        { className: 'arc-matrix' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { className: 'arc-col-param', textContent: 'Parameter / Arc shapes' }),
            ...sections.map((sec) => {
              const th = el(
                'th',
                {
                  className: `arc-col-sec${sec.index === selectedIndex ? ' is-selected' : ''}${sec.words === 'silent' ? ' is-muted' : ''}`,
                  title: `${sec.index + 1}. ${sec.name} (${sec.part})`,
                },
                el('span', { className: 'arc-sec-dot', style: `background:${colour(sec.part)}` }),
                el('span', { textContent: sec.name }),
              )
              th.addEventListener('click', () => onSelectSection(sec.index))
              return th
            }),
          ),
        ),
        el(
          'tbody',
          {},
          ...activePartParams.map((key) => {
            const spec = partSpecsByKey.get(key)
            if (!spec) return el('tr')
            const shapeBtns = el(
              'div',
              { className: 'arc-shapes' },
              ...(spec.kind === 'number'
                ? [
                    ['hymn-fanfare', '♩ H→F→S', 'Hymn → Fanfare → Settle'],
                    ['rise', '↗', 'Rise across Song'],
                    ['arch', '⌢', 'Arch (peak in middle)'],
                    ['vc', '⇄', 'Peak / base contrast'],
                  ]
                : [
                    ['vc', '⇄ Peak', 'Peak / base contrast'],
                    ['rise', '↗', 'Build across parts'],
                  ]
              ).map(([shapeId, sym, tip]) => {
                const b = el('button', { type: 'button', className: 'arc-shape-btn', textContent: sym, title: tip })
                b.addEventListener('click', () => {
                  applyArcPreset(draft, spec, shapeId, sections)
                  onDraftChange(draft, true)
                })
                return b
              }),
              (() => {
                const clr = el('button', { type: 'button', className: 'arc-shape-btn is-clear', textContent: '×', title: `Clear all ${spec.label} values` })
                clr.addEventListener('click', () => {
                  applyArcPreset(draft, spec, 'clear', sections)
                  onDraftChange(draft, true)
                })
                return clr
              })(),
            )

            return el(
              'tr',
              {},
              el('td', { className: 'arc-row-head' }, el('strong', { textContent: spec.label }), shapeBtns),
              ...sections.map((sec) => {
                const nonMusical = sec.words === 'silent' || sec.words === 'spoken'
                if (nonMusical) return el('td', { className: 'arc-cell is-muted' }, el('span', { textContent: '—' }))

                const instParams = draft.instances[sec.index]?.parameters ?? {}
                const explicitVal = instParams[key]
                const isExplicit = explicitVal !== undefined
                const effVal = isExplicit ? explicitVal : sec.effective?.[key] ?? song?.[key]

                if (spec.kind === 'enum') {
                  const sel = el(
                    'select',
                    { className: `arc-cell-select${isExplicit ? ' is-explicit' : ''}`, 'aria-label': `${sec.name} ${spec.label}` },
                    el('option', { value: '', textContent: `· ${sec.effective?.[key] ?? 'free'}` }),
                    ...(spec.options ?? []).map((opt) => el('option', { value: opt, textContent: opt, selected: isExplicit && explicitVal === opt })),
                  )
                  sel.value = isExplicit ? String(explicitVal) : ''
                  sel.addEventListener('change', () => {
                    setInstanceParam(draft, sec.index, key, sel.value || undefined)
                    onDraftChange(draft, true)
                  })
                  return el('td', { className: `arc-cell${sec.index === selectedIndex ? ' is-selected' : ''}${isExplicit ? ' is-explicit' : ''}` }, sel)
                }

                const numVal = Number.isFinite(Number(effVal)) ? Number(effVal) : spec.min ?? 0
                const range = el('input', {
                  type: 'range',
                  className: 'arc-cell-range',
                  min: spec.min ?? 0,
                  max: spec.max ?? 1,
                  step: spec.step ?? 0.05,
                  value: String(numVal),
                  'aria-label': `${sec.name} ${spec.label}`,
                })
                const readout = el('span', {
                  className: 'arc-cell-val',
                  textContent: spec.step >= 1 ? String(Math.round(numVal)) : numVal.toFixed(2),
                })
                const clearDot = el('button', {
                  type: 'button',
                  className: 'arc-cell-clear',
                  textContent: '×',
                  title: 'Inherit from Song base',
                  hidden: !isExplicit,
                })
                range.addEventListener('input', () => {
                  const v = Number(range.value)
                  readout.textContent = spec.step >= 1 ? String(Math.round(v)) : v.toFixed(2)
                  setInstanceParam(draft, sec.index, key, v)
                  onDraftChange(draft, false)
                })
                range.addEventListener('change', () => {
                  setInstanceParam(draft, sec.index, key, Number(range.value))
                  onDraftChange(draft, true)
                })
                clearDot.addEventListener('click', () => {
                  setInstanceParam(draft, sec.index, key, undefined)
                  onDraftChange(draft, true)
                })
                return el(
                  'td',
                  { className: `arc-cell${sec.index === selectedIndex ? ' is-selected' : ''}${isExplicit ? ' is-explicit' : ''}` },
                  el('div', { className: 'arc-cell-num' }, range, el('div', { className: 'arc-cell-sub' }, readout, clearDot)),
                )
              }),
            )
          }),
        ),
      )

      bodyHost.replaceChildren(picker, el('div', { className: 'arc-matrix-scroll' }, table))
    }

    function renderTracksBody(ctx) {
      const { draft, sections, selectedIndex } = ctx
      const enabledTracks = new Set(draft.tracks ?? [])
      const trackBar = el(
        'div',
        { className: 'arc-track-bar' },
        ...TRACK_ORDER.filter((id) => trackMetaById.has(id)).map((trackId) => {
          const on = enabledTracks.has(trackId)
          const blockCount = (draft.blocks ?? []).filter((b) => b.track === trackId).length
          const btn = el('button', {
            type: 'button',
            className: `chip arc-track-chip${activeTrack === trackId ? ' lit' : ''}${on ? '' : ' is-off'}`,
            textContent: on ? `${trackId} (${blockCount})` : `+ ${trackId}`,
            title: trackMetaById.get(trackId)?.title ?? trackId,
          })
          btn.dataset.track = trackId
          btn.addEventListener('click', () => {
            if (!on) {
              ensureTrackOnDraft(draft, trackId)
              activeTrack = trackId
              onDraftChange(draft, true)
            } else {
              activeTrack = trackId
              render(ctx)
            }
          })
          return btn
        }),
      )

      const meta = trackMetaById.get(activeTrack)
      const schemaParams = meta?.parameters ?? []
      if (!activeTrackParamsByTrack.has(activeTrack)) {
        activeTrackParamsByTrack.set(activeTrack, detectActiveTrackParams(draft, activeTrack, schemaParams))
      }
      const selectedTrackParams = activeTrackParamsByTrack.get(activeTrack) ?? []

      const paramPicker = el(
        'div',
        { className: 'arc-picker' },
        el(
          'div',
          { className: 'arc-picker-head' },
          el('span', { className: 'facts', textContent: `${activeTrack} parameters to sculpt:` }),
          el('span', { className: 'facts', textContent: meta?.makes ? `${meta.makes.by} · from ${meta.makes.from}` : '' }),
        ),
        el(
          'div',
          { className: 'arc-chip-list' },
          ...schemaParams.map((pSpec) => {
            const on = selectedTrackParams.includes(pSpec.name)
            const btn = el('button', {
              type: 'button',
              className: `chip arc-param-chip${on ? ' lit' : ''}`,
              textContent: pSpec.name,
              title: pSpec.description ?? pSpec.name,
            })
            btn.addEventListener('click', () => {
              const next = on ? selectedTrackParams.filter((k) => k !== pSpec.name) : [...selectedTrackParams, pSpec.name]
              activeTrackParamsByTrack.set(activeTrack, next)
              render(ctx)
            })
            return btn
          }),
        ),
      )

      const count = sections?.length ?? 0
      if (!count) {
        bodyHost.replaceChildren(trackBar, paramPicker)
        return
      }

      // Compute block coverage per section column for `activeTrack`
      const covBySec = sections.map((sec) => blocksCovering(draft, activeTrack, sec.index)[0] ?? null)

      const presenceRow = el(
        'tr',
        { className: 'arc-track-presence-row' },
        el('td', { className: 'arc-row-head' }, el('strong', { textContent: 'Block coverage' })),
        ...sections.map((sec, idx) => {
          const cov = covBySec[idx]
          if (!cov) {
            const addBtn = el('button', { type: 'button', className: 'arc-block-toggle', textContent: '+ Add' })
            addBtn.addEventListener('click', () => {
              addRegionBlock(draft, activeTrack, sec.index)
              onDraftChange(draft, true)
            })
            return el('td', { className: `arc-cell is-muted${sec.index === selectedIndex ? ' is-selected' : ''}` }, addBtn)
          }
          const isSpan = cov.end > cov.start
          const isStart = cov.start === sec.index
          const acts = []
          if (isStart && isSpan) {
            const splitBtn = el('button', {
              type: 'button',
              className: 'arc-shape-btn',
              textContent: 'Split',
              title: `Split spanning block (${cov.block.key}) into per-part blocks`,
            })
            splitBtn.addEventListener('click', () => {
              splitBlockPerPart(draft, cov.blockIndex)
              onDraftChange(draft, true)
            })
            acts.push(splitBtn)
          }
          if (isStart && activeTrack !== 'voice' && activeTrack !== 'bed') {
            const rmBtn = el('button', { type: 'button', className: 'arc-shape-btn is-clear', textContent: '×', title: `Remove block ${cov.block.key}` })
            rmBtn.addEventListener('click', () => {
              removeBlock(draft, cov.blockIndex)
              onDraftChange(draft, true)
            })
            acts.push(rmBtn)
          }
          return el(
            'td',
            { className: `arc-cell is-explicit${sec.index === selectedIndex ? ' is-selected' : ''}` },
            el('div', { className: 'arc-block-head' }, el('span', { className: 'arc-block-tag', textContent: isSpan ? (isStart ? '● span →' : '← span') : '● on' }), ...acts),
          )
        }),
      )

      const schemaByName = new Map(schemaParams.map((p) => [p.name, p]))
      const paramRows = selectedTrackParams
        .map((pName) => schemaByName.get(pName))
        .filter(Boolean)
        .map((pSpec) =>
          el(
            'tr',
            {},
            el('td', { className: 'arc-row-head' }, el('strong', { textContent: pSpec.name })),
            ...sections.map((sec, idx) => {
              const cov = covBySec[idx]
              if (!cov) return el('td', { className: 'arc-cell is-muted' }, el('span', { textContent: '—' }))
              if (cov.end > cov.start && cov.start !== sec.index) {
                return el('td', { className: 'arc-cell is-span-cont' }, el('span', { className: 'facts', textContent: '←' }))
              }
              const cur = readBlockParam(cov.block, pSpec.name, pSpec.default)
              if (pSpec.type === 'enum') {
                const sel = el(
                  'select',
                  { className: 'arc-cell-select is-explicit', 'aria-label': `${sec.name} ${activeTrack}.${pSpec.name}` },
                  ...(pSpec.values ?? []).map((v) => el('option', { value: v, textContent: v, selected: String(cur) === String(v) })),
                )
                sel.addEventListener('change', () => {
                  setBlockParam(draft, cov.blockIndex, pSpec.name, sel.value)
                  onDraftChange(draft, true)
                })
                return el('td', { className: `arc-cell is-explicit${sec.index === selectedIndex ? ' is-selected' : ''}` }, sel)
              }
              const lo = pSpec.minimum ?? 0
              const hi = pSpec.maximum ?? 1
              const step = pSpec.integer ? 1 : hi - lo > 5 ? 0.25 : 0.05
              const numVal = Number.isFinite(Number(cur)) ? Number(cur) : lo
              const range = el('input', {
                type: 'range',
                className: 'arc-cell-range',
                min: lo,
                max: hi,
                step,
                value: String(numVal),
                'aria-label': `${sec.name} ${activeTrack}.${pSpec.name}`,
              })
              const readout = el('span', {
                className: 'arc-cell-val',
                textContent: pSpec.integer ? String(Math.round(numVal)) : numVal.toFixed(2),
              })
              range.addEventListener('input', () => {
                const v = pSpec.integer ? Math.round(Number(range.value)) : Number(range.value)
                readout.textContent = pSpec.integer ? String(v) : v.toFixed(2)
                setBlockParam(draft, cov.blockIndex, pSpec.name, v)
                onDraftChange(draft, false)
              })
              range.addEventListener('change', () => {
                const v = pSpec.integer ? Math.round(Number(range.value)) : Number(range.value)
                setBlockParam(draft, cov.blockIndex, pSpec.name, v)
                onDraftChange(draft, true)
              })
              return el(
                'td',
                { className: `arc-cell is-explicit${sec.index === selectedIndex ? ' is-selected' : ''}` },
                el('div', { className: 'arc-cell-num' }, range, el('div', { className: 'arc-cell-sub' }, readout)),
              )
            }),
          ),
        )

      const table = el(
        'table',
        { className: 'arc-matrix' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { className: 'arc-col-param', textContent: `${activeTrack} track` }),
            ...sections.map((sec) => {
              const th = el(
                'th',
                { className: `arc-col-sec${sec.index === selectedIndex ? ' is-selected' : ''}` },
                el('span', { className: 'arc-sec-dot', style: `background:${colour(sec.part)}` }),
                el('span', { textContent: sec.name }),
              )
              th.addEventListener('click', () => onSelectSection(sec.index))
              return th
            }),
          ),
        ),
        el('tbody', {}, presenceRow, ...paramRows),
      )

      bodyHost.replaceChildren(trackBar, paramPicker, el('div', { className: 'arc-matrix-scroll' }, table))
    }

    function render(ctx) {
      currentCtx = ctx
      const { draft, song, sections, selectedIndex, isDirty, autoArc, forceReset } = ctx
      if (!draft) return
      syncActiveParamsForDraft(draft, Boolean(forceReset))
      autoArcCheck.checked = Boolean(autoArc)
      statusPill.textContent = isDirty ? '★ Sculpted arc' : 'Stock arrangement'
      statusPill.classList.toggle('wb-pill-ov', Boolean(isDirty))
      resetArrBtn.hidden = !isDirty

      tabPartsBtn.classList.toggle('is-active', editorTab === 'parts')
      tabTracksBtn.classList.toggle('is-active', editorTab === 'tracks')

      const trackParamsForVisual = activeTrackParamsByTrack.get(activeTrack) ?? []
      visualHandle = renderEvolutionVisual({
        draft,
        song,
        sections,
        selectedIndex,
        activePartParams,
        activeTrack,
        activeTrackParams: trackParamsForVisual,
        partSpecsByKey,
        trackMetaById,
        onSelectSection,
      })
      visualHost.replaceChildren(visualHandle.node)

      if (editorTab === 'parts') renderPartsBody(ctx)
      else renderTracksBody(ctx)
    }

    return {
      container,
      render,
      setSongSec(sec) {
        visualHandle?.setSongSec(sec)
      },
    }
  }

  const api = {
    cloneArrangement: deepClone,
    detectActivePartParams,
    detectActiveTrackParams,
    splitDivergedHearingKeys,
    setInstanceParam,
    applyArcPreset,
    ensureTrackOnDraft,
    blocksCovering,
    readBlockParam,
    setBlockParam,
    addRegionBlock,
    removeBlock,
    splitBlockPerPart,
    createArcEditor,
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (root) root.arrangementArcEditor = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
