// Chimera WASM choral & guide audio engine for the Composer Beds bench.
// Uses static vowel hums ('uu' / 'oo' / 'aa') through Chimera's built-in rule G2P
// (no dictionary download), parallel Web Workers for fast line-by-line streaming,
// basic singer presets for Lead / Choir / Guide, a "Pure pitch (no vibrato / drift)"
// toggle for surgical harmony auditing, and a master limiter so audio never clips.

const choirPlayer = (() => {
  const SAMPLE_RATE = 48000
  const T0 = 0.04
  const MAX_CACHE = 96

  const LEAD_PRESETS = [
    {
      id: 'soprano',
      label: 'Soprano (female)',
      body: 'female',
      vowel: 'aa',
      throat: { body: { female: 1.0, child: 0.0 }, pressure: 7.8, tension: 0.48, brightness: 0.28, epilarynx: 0.14, breathiness: 0.16, vibrato: 22, vibratoRate: 5.7, drift: 2.2, glide: 0.022 },
    },
    {
      id: 'alto',
      label: 'Warm alto',
      body: 'female',
      vowel: 'oo',
      throat: { body: { female: 0.78, child: 0.0 }, pressure: 7.7, tension: 0.46, brightness: 0.24, epilarynx: 0.12, breathiness: 0.18, vibrato: 20, vibratoRate: 5.4, drift: 2.2, glide: 0.024 },
    },
    {
      id: 'baritone',
      label: 'Baritone (male)',
      body: 'male',
      vowel: 'oo',
      throat: { body: { female: 0.0, child: 0.0 }, pressure: 7.9, tension: 0.48, brightness: 0.26, epilarynx: 0.12, breathiness: 0.16, vibrato: 22, vibratoRate: 5.5, drift: 2.2, glide: 0.024 },
    },
    {
      id: 'treble',
      label: 'Treble (child)',
      body: 'child',
      vowel: 'aa',
      throat: { body: { female: 0.0, child: 1.0 }, pressure: 7.6, tension: 0.46, brightness: 0.30, epilarynx: 0.12, breathiness: 0.16, vibrato: 18, vibratoRate: 5.9, drift: 2.0, glide: 0.020 },
    },
  ]

  const CHOIR_PRESETS = [
    { id: 'mixed', label: 'Mixed (auto)', vowel: 'oo', bodies: null },
    { id: 'warm', label: 'Warm (female + male)', vowel: 'oo', bodies: ['female', 'male'] },
    { id: 'bright', label: 'Bright (child + female)', vowel: 'uu', bodies: ['child', 'female'] },
    { id: 'deep', label: 'Deep (male + male)', vowel: 'uu', bodies: ['male', 'male'] },
  ]

  const GUIDE_PRESETS = [
    { id: 'chimera', label: 'Chimera hum', kind: 'chimera', vowel: 'uu' },
    { id: 'sine', label: 'Pure sine', kind: 'sine' },
  ]

  const settings = {
    leadOn: true,
    choirOn: true,
    guideOn: false,
    leadPreset: 'soprano',
    choirPreset: 'mixed',
    guidePreset: 'chimera',
    purePitch: true,
  }

  let ctx = null
  let reverb = null
  let poolPromise = null
  let choirEnginePromise = null
  let choirEngine = null
  let workers = []
  let idleWorkers = []
  const queue = []
  const inflight = new Map()
  let nextJobId = 1
  const pcmCache = new Map()
  let active = null

  const midiToHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

  function ensureChoirEngine() {
    if (!choirEnginePromise) {
      choirEnginePromise = import('/throat/choir.js').then((mod) => {
        choirEngine = mod
        return mod
      })
    }
    return choirEnginePromise
  }

  function ensureAudio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      ctx = new AC()
      const sr = ctx.sampleRate
      const len = Math.floor(sr * 1.1)
      const ir = ctx.createBuffer(2, len, sr)
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch)
        let lp = 0
        for (let i = 0; i < len; i++) {
          const t = i / len
          const env = Math.pow(1 - t, 3.0) * (i < sr * 0.012 ? i / (sr * 0.012) : 1)
          const white = Math.random() * 2 - 1
          lp = lp * 0.76 + white * 0.24
          data[i] = lp * env * 0.28
        }
      }
      reverb = ctx.createConvolver()
      reverb.buffer = ir
    }
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  }

  function pumpQueue() {
    while (idleWorkers.length && queue.length) {
      const item = queue.shift()
      if (item.cancelled?.()) {
        item.resolve(null)
        continue
      }
      const worker = idleWorkers.pop()
      const job = nextJobId++
      inflight.set(job, { worker, item })
      worker.postMessage({ job, take: item.take, body: item.body })
    }
  }

  async function ensurePool(onStatus) {
    if (poolPromise) return poolPromise
    onStatus?.({ phase: 'loading', text: 'Loading Chimera engine…', busy: true })
    poolPromise = (async () => {
      const response = await fetch('/throat/chimera.wasm')
      if (!response.ok) throw new Error(`Chimera WASM HTTP ${response.status}`)
      let engine
      if (typeof WebAssembly.compileStreaming === 'function') {
        try {
          engine = await WebAssembly.compileStreaming(response.clone())
        } catch {}
      }
      if (!engine) engine = await WebAssembly.compile(await response.arrayBuffer())

      const count = Math.max(2, Math.min(4, navigator.hardwareConcurrency || 3))
      const created = []
      await Promise.all(
        Array.from({ length: count }, async () => {
          const worker = new Worker('/throat-worker.js', { type: 'module' })
          const opened = await new Promise((resolve) => {
            worker.onmessage = ({ data }) => resolve(data)
            worker.onerror = (err) => resolve({ opened: false, error: String(err?.message ?? err) })
            worker.postMessage({ open: { engine } })
          })
          if (!opened?.opened) {
            worker.terminate()
            return
          }
          worker.onmessage = ({ data }) => {
            const entry = inflight.get(data.job)
            if (!entry) return
            inflight.delete(data.job)
            idleWorkers.push(worker)
            if (data.error) entry.item.reject(new Error(data.error))
            else entry.item.resolve(data.samples)
            pumpQueue()
          }
          created.push(worker)
          idleWorkers.push(worker)
        }),
      )
      if (!created.length) throw new Error('Could not initialize Chimera Web Worker')
      workers = created
      return workers
    })().catch((err) => {
      poolPromise = null
      throw err
    })
    return poolPromise
  }

  function normalizePcm(samples, targetPeak = 0.45) {
    let peak = 0
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i])
      if (a > peak) peak = a
    }
    if (peak <= targetPeak || peak < 1e-6) return samples
    const scale = targetPeak / peak
    const out = new Float32Array(samples.length)
    for (let i = 0; i < samples.length; i++) out[i] = samples[i] * scale
    return out
  }

  function renderTake(take, body, cancelled) {
    const key = JSON.stringify({ take, body })
    if (pcmCache.has(key)) {
      const cached = pcmCache.get(key)
      pcmCache.delete(key)
      pcmCache.set(key, cached)
      return Promise.resolve(cached)
    }
    return new Promise((resolve, reject) => {
      queue.push({
        take,
        body,
        cancelled,
        resolve(samples) {
          if (!samples) {
            resolve(null)
            return
          }
          const norm = normalizePcm(samples)
          pcmCache.set(key, norm)
          while (pcmCache.size > MAX_CACHE) {
            const oldest = pcmCache.keys().next().value
            pcmCache.delete(oldest)
          }
          resolve(norm)
        },
        reject,
      })
      pumpQueue()
    })
  }

  function throatForVoice(baseThroat, { purePitch, forceSteady = false }) {
    const safe = choirEngine ? choirEngine.safeThroat : (x) => x
    if (forceSteady || purePitch) {
      return safe({
        ...baseThroat,
        vibrato: 0,
        drift: 0,
        roughness: 0,
        breathiness: Math.min(baseThroat.breathiness ?? 0.14, 0.14),
        glide: 0.012,
      })
    }
    return safe({ ...baseThroat })
  }

  function baseThroatOfBody(body) {
    if (body === 'male') {
      return { body: { female: 0.0, child: 0.0 }, pressure: 7.8, tension: 0.48, brightness: 0.25, epilarynx: 0.12, breathiness: 0.16, vibrato: 18, vibratoRate: 5.5, drift: 2.0, glide: 0.022 }
    }
    if (body === 'child') {
      return { body: { female: 0.0, child: 1.0 }, pressure: 7.5, tension: 0.46, brightness: 0.29, epilarynx: 0.12, breathiness: 0.16, vibrato: 16, vibratoRate: 5.8, drift: 1.9, glide: 0.020 }
    }
    return { body: { female: 1.0, child: 0.0 }, pressure: 7.6, tension: 0.48, brightness: 0.27, epilarynx: 0.14, breathiness: 0.16, vibrato: 18, vibratoRate: 5.6, drift: 2.0, glide: 0.022 }
  }

  const VOWEL_IPA = { aa: 'ɑ', oo: 'o', uu: 'u' }

  function buildWordlessSyllables(notes, vowel, melisma = null) {
    const ipa = VOWEL_IPA[vowel] ?? 'ɑ'
    const syllables = []
    for (let i = 0; i < notes.length; i++) {
      const [m] = notes[i]
      if (m <= 0) continue
      const isMel = Boolean(melisma?.[i])
      const nextIsRest = i + 1 >= notes.length || notes[i + 1][0] <= 0
      const nextIsMel = !nextIsRest && Boolean(melisma?.[i + 1])
      syllables.push({
        text: isMel ? '~' : vowel,
        onset: [],
        nucleus: { ipa, stress: isMel ? 0 : 1 },
        coda: [],
        ...(isMel ? { melisma: true } : {}),
        wordEnd: !nextIsMel,
        phraseEnd: nextIsRest && !nextIsMel,
      })
    }
    return syllables
  }

  function livePlanFor(body, voiceIndex, seed, phraseSeed, bend) {
    if (!choirEngine) return null
    const profile = choirEngine.defaultSingerFor(body)
    const st = profile.style ?? {}
    const bluesiness = Math.max(0.25, Math.min(1, Number.isFinite(bend) ? bend : 0))
    return {
      seed,
      phraseSeed,
      voice: voiceIndex,
      intensity: 0.9,
      bluesiness,
      centerCents: st.tuningBias ?? 0,
      pitchScatter: st.pitchScatter ?? 2.8,
      leapBias: st.leapBias ?? 0,
      overtoneBias: st.overtoneBias ?? 0,
      rubato: st.rubato ?? 0.65,
      lean: st.lean ?? 0.65,
      scoopRate: st.scoopRate ?? 0.4,
      scoopDepth: st.scoopDepth ?? 0.85,
      scoopFromAbove: st.scoopFromAbove ?? 0.15,
      falloffRate: st.falloffRate ?? 0.35,
      falloffDepth: st.falloffDepth ?? 0.8,
      upwardTurnRate: st.upwardTurnRate ?? 0.2,
      midDipRate: st.midDipRate ?? 0.2,
      melismaRate: st.melismaRate ?? 0.28,
      melismaStyle: st.melismaStyle ?? (bluesiness >= 0.48 ? 'blue_climb' : 'warm_swell'),
      liveVariance: st.liveVariance ?? 0.85,
      effort: {},
    }
  }

  function makeTake(
    notes,
    bpm,
    vowel,
    throat,
    { body = 'female', voiceIndex = 0, inflections = null, melisma = null, bend = 0, purePitch = false, forceSteady = false, seed = 'live', phraseSeed = 'phrase' } = {},
  ) {
    const sounding = notes.filter(([m]) => m > 0).length
    if (!sounding) return null
    const syllables = buildWordlessSyllables(notes, vowel, melisma)
    const baseTake = {
      bpm,
      lyrics: '',
      syllables,
      notes: notes.map(([m, b]) => [m, b]),
      t0: T0,
      ...(Array.isArray(inflections) && inflections.some(Boolean) && bend > 0.08 ? { inflections, bend } : {}),
      ...throat,
    }
    if (purePitch || forceSteady || !choirEngine) {
      return choirEngine ? choirEngine.safeThroat(baseTake) : baseTake
    }
    const plan = livePlanFor(body, voiceIndex, seed, phraseSeed, bend)
    return choirEngine.performTake(baseTake, plan, syllables)
  }

  /** Slices a [midi, beats][] track cleanly onto [fromBeat, toBeat], preserving leading silence. */
  function sliceNotes(notes, fromBeat, toBeat) {
    if (!notes?.length || toBeat <= fromBeat + 1e-6) return []
    const out = []
    let cursor = 0
    let emitted = fromBeat
    for (const [midi, beats] of notes) {
      const nStart = cursor
      const nEnd = cursor + beats
      cursor = nEnd
      if (nEnd <= fromBeat + 1e-6) continue
      if (nStart >= toBeat - 1e-6) break
      const segStart = Math.max(nStart, fromBeat)
      const segEnd = Math.min(nEnd, toBeat)
      const dur = segEnd - segStart
      if (dur <= 1e-4) continue
      if (segStart > emitted + 1e-4) out.push([0, segStart - emitted])
      out.push([midi, dur])
      emitted = segEnd
    }
    return out
  }

  function schedulePcm(audio, dest, samples, when, panValue, volume) {
    const buf = audio.createBuffer(1, samples.length, SAMPLE_RATE)
    buf.copyToChannel(samples, 0)
    const src = audio.createBufferSource()
    src.buffer = buf

    const gain = audio.createGain()
    gain.gain.value = volume
    src.connect(gain)
    if (audio.createStereoPanner) {
      const pan = audio.createStereoPanner()
      pan.pan.value = panValue
      gain.connect(pan)
      pan.connect(dest)
    } else {
      gain.connect(dest)
    }

    const now = audio.currentTime
    if (when >= now) {
      src.start(when)
    } else {
      const skip = now - when
      if (skip < buf.duration - 0.02) src.start(now, skip)
      else return null
    }
    return src
  }

  function scheduleSineGuide(audio, dest, notes, bpm, startTime, volume) {
    const secPerBeat = 60 / bpm
    let at = 0
    const nodes = []
    for (const [midi, beats] of notes) {
      const dur = beats * secPerBeat
      if (midi > 0 && dur > 0.015) {
        const t0 = startTime + at * secPerBeat
        const tEnd = t0 + dur
        const env = audio.createGain()
        const attack = Math.min(0.025, dur * 0.25)
        const release = Math.min(0.05, dur * 0.3)
        env.gain.setValueAtTime(0.0001, t0)
        env.gain.linearRampToValueAtTime(volume, t0 + attack)
        env.gain.setValueAtTime(volume * 0.9, Math.max(t0 + attack, tEnd - release))
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd + 0.03)
        env.connect(dest)

        const osc = audio.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(midiToHz(midi), t0)
        osc.connect(env)
        osc.start(t0)
        osc.stop(tEnd + 0.04)
        nodes.push(osc)
      }
      at += beats
    }
    return nodes
  }

  function buildLines(choir) {
    if (choir.lines?.length) return choir.lines
    const totalBeats = choir.voices[0]?.notes.reduce((s, [, b]) => s + b, 0) ?? 0
    return [{ offset: 0, beats: totalBeats, tracks: choir.voices.map((v) => v.notes) }]
  }

  function stop({ silent = false } = {}) {
    if (!active) return
    const cur = active
    active = null
    cur.cancelled = true
    if (cur.raf) cancelAnimationFrame(cur.raf)
    if (cur.timer) clearTimeout(cur.timer)
    try {
      if (ctx && cur.master) {
        const now = ctx.currentTime
        cur.master.gain.cancelScheduledValues(now)
        cur.master.gain.setValueAtTime(cur.master.gain.value, now)
        cur.master.gain.linearRampToValueAtTime(0.0001, now + 0.04)
        setTimeout(() => {
          for (const n of cur.nodes) {
            try { n.stop() } catch {}
          }
          try { cur.master.disconnect() } catch {}
        }, 55)
      }
    } catch {}
    if (!silent) {
      cur.onStatus?.({ phase: 'idle', text: '', busy: false })
      cur.onDone?.()
    }
  }

  function applyLiveChannelGains() {
    if (!active || !ctx) return
    const now = ctx.currentTime
    const ramp = (node, on) => {
      if (!node) return
      node.gain.cancelScheduledValues(now)
      node.gain.setTargetAtTime(on ? 1 : 0, now, 0.015)
    }
    ramp(active.leadBus, settings.leadOn)
    ramp(active.choirBus, settings.choirOn)
    ramp(active.guideBus, settings.guideOn)
  }

  function getSettings() {
    return { ...settings }
  }

  function updateSettings(patch) {
    const prev = { ...settings }
    Object.assign(settings, patch)
    if (!active) return
    // If only muting/unmuting an already-rendered channel, apply live without restart!
    const presetChanged =
      prev.leadPreset !== settings.leadPreset ||
      prev.choirPreset !== settings.choirPreset ||
      prev.guidePreset !== settings.guidePreset ||
      prev.purePitch !== settings.purePitch
    const enabledUnrendered =
      (!prev.leadOn && settings.leadOn && !active.rendered.lead) ||
      (!prev.choirOn && settings.choirOn && !active.rendered.choir) ||
      (!prev.guideOn && settings.guideOn && !active.rendered.guide)
    if (!settings.leadOn && !settings.choirOn && !settings.guideOn) {
      stop()
      return
    }
    if (!presetChanged && !enabledUnrendered) {
      applyLiveChannelGains()
      return
    }
    // Preset or unrendered stem changed while playing: cleanly restart with updated settings
    const { choir, callbacks } = active
    play(choir, callbacks)
  }

  async function play(choir, callbacks = {}) {
    stop({ silent: true })
    if (!choir?.voices?.length) return
    if (!settings.leadOn && !settings.choirOn && !settings.guideOn) {
      callbacks.onStatus?.({ phase: 'error', text: 'Enable at least one voice (Lead, Choir, or Guide).', busy: false })
      callbacks.onDone?.()
      return
    }

    const audio = ensureAudio()
    const leadPreset = LEAD_PRESETS.find((p) => p.id === settings.leadPreset) ?? LEAD_PRESETS[0]
    const choirPreset = CHOIR_PRESETS.find((p) => p.id === settings.choirPreset) ?? CHOIR_PRESETS[0]
    const guidePreset = GUIDE_PRESETS.find((p) => p.id === settings.guidePreset) ?? GUIDE_PRESETS[0]

    const mixBus = audio.createGain()
    mixBus.gain.value = 1.0

    const leadBus = audio.createGain()
    const choirBus = audio.createGain()
    const guideBus = audio.createGain()
    leadBus.gain.value = settings.leadOn ? 1 : 0
    choirBus.gain.value = settings.choirOn ? 1 : 0
    guideBus.gain.value = settings.guideOn ? 1 : 0
    leadBus.connect(mixBus)
    choirBus.connect(mixBus)
    guideBus.connect(mixBus)

    // Soft limiter / compressor prevents any digital clipping even with all 5 voices sounding
    const limiter = audio.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.knee.value = 12
    limiter.ratio.value = 8
    limiter.attack.value = 0.003
    limiter.release.value = 0.12
    mixBus.connect(limiter)

    const master = audio.createGain()
    master.gain.value = 0.85
    const dry = audio.createGain()
    dry.gain.value = 0.86
    const wet = audio.createGain()
    wet.gain.value = 0.16
    limiter.connect(dry)
    dry.connect(master)
    limiter.connect(reverb)
    reverb.connect(wet)
    wet.connect(master)
    master.connect(audio.destination)

    const bpm = choir.tempo || 90
    const secPerBeat = 60 / bpm
    const lines = buildLines(choir)
    const totalBeats = lines.reduce((m, l) => Math.max(m, l.offset + l.beats), 0) || 16
    const rendered = { lead: settings.leadOn, choir: settings.choirOn, guide: settings.guideOn }

    const session = {
      choir,
      callbacks,
      master,
      leadBus,
      choirBus,
      guideBus,
      rendered,
      nodes: [],
      raf: 0,
      timer: 0,
      cancelled: false,
      onStatus: callbacks.onStatus,
      onDone: callbacks.onDone,
    }
    active = session

    const needsChimera = settings.leadOn || settings.choirOn || (settings.guideOn && guidePreset.kind === 'chimera')
    try {
      await ensureChoirEngine()
      if (session.cancelled) return
      if (needsChimera) {
        await ensurePool(callbacks.onStatus)
        if (session.cancelled) return
      }

      const buildLineJobs = (line, lineIdx) => {
        const jobs = []
        const phraseSeed = `${choir.params?.seed ?? 0}:${choir.part ?? 'part'}:${lineIdx}`
        if (settings.leadOn && line.tracks[0]) {
          const take = makeTake(line.tracks[0], bpm, leadPreset.vowel, throatForVoice(leadPreset.throat, { purePitch: settings.purePitch }), {
            body: leadPreset.body,
            voiceIndex: 0,
            inflections: line.inflections ?? null,
            melisma: line.melisma ?? null,
            bend: choir.bend ?? 0,
            purePitch: settings.purePitch,
            seed: `${phraseSeed}:lead`,
            phraseSeed,
          })
          if (take) jobs.push({ stem: 'lead', body: leadPreset.body, pan: 0, vol: 0.72, take })
        }
        if (settings.choirOn) {
          for (let h = 1; h < line.tracks.length; h++) {
            const composedBody = choir.voices[h]?.body ?? (h === 1 ? 'child' : 'male')
            const body = choirPreset.bodies ? choirPreset.bodies[h - 1] ?? composedBody : composedBody
            const take = makeTake(line.tracks[h], bpm, choirPreset.vowel, throatForVoice(baseThroatOfBody(body), { purePitch: settings.purePitch }), {
              body,
              voiceIndex: h,
              melisma: line.melisma ?? null,
              bend: choir.bend ?? 0,
              purePitch: settings.purePitch,
              seed: `${phraseSeed}:h${h}`,
              phraseSeed,
            })
            if (take) jobs.push({ stem: 'choir', body, pan: h === 1 ? -0.42 : 0.42, vol: 0.46, take })
          }
        }
        if (settings.guideOn && guidePreset.kind === 'chimera' && choir.guideVoices) {
          const lowerSlice = sliceNotes(choir.guideVoices.lower, line.offset, line.offset + line.beats)
          const upperSlice = sliceNotes(choir.guideVoices.upper, line.offset, line.offset + line.beats)
          const lowTake = makeTake(lowerSlice, bpm, guidePreset.vowel, throatForVoice(baseThroatOfBody('male'), { purePitch: true, forceSteady: true }), {
            body: 'male',
            forceSteady: true,
          })
          const upTake = makeTake(upperSlice, bpm, guidePreset.vowel, throatForVoice(baseThroatOfBody('female'), { purePitch: true, forceSteady: true }), {
            body: 'female',
            forceSteady: true,
          })
          if (lowTake) jobs.push({ stem: 'guide', body: 'male', pan: -0.18, vol: 0.34, take: lowTake })
          if (upTake) jobs.push({ stem: 'guide', body: 'female', pan: 0.18, vol: 0.28, take: upTake })
        }
        return jobs
      }

      const renderLine = async (lineIdx, playingAlready) => {
        const line = lines[lineIdx]
        const jobs = buildLineJobs(line, lineIdx)
        let done = 0
        const prefix = playingAlready ? 'Playing · rendering' : 'Singing'
        if (jobs.length) {
          callbacks.onStatus?.({
            phase: playingAlready ? 'playing-rendering' : 'rendering',
            text: `${prefix} line ${lineIdx + 1}/${lines.length} (0/${jobs.length})…`,
            busy: true,
          })
        }
        const results = await Promise.all(
          jobs.map(async (job) => {
            const pcm = await renderTake(job.take, job.body, () => session.cancelled)
            done++
            if (!session.cancelled && jobs.length) {
              callbacks.onStatus?.({
                phase: playingAlready ? 'playing-rendering' : 'rendering',
                text: `${prefix} line ${lineIdx + 1}/${lines.length} (${done}/${jobs.length})…`,
                busy: true,
              })
            }
            return pcm ? { ...job, pcm } : null
          }),
        )
        return results.filter(Boolean)
      }

      // Render Line 1 first so playback starts quickly (~1s) while Lines 2..N stream in parallel
      const firstBatch = await renderLine(0, false)
      if (session.cancelled) return

      const startTime = audio.currentTime + 0.08
      const scheduleBatch = (line, batch) => {
        const lineAt = startTime + line.offset * secPerBeat - T0
        for (const item of batch) {
          const dest = item.stem === 'lead' ? leadBus : item.stem === 'choir' ? choirBus : guideBus
          const node = schedulePcm(audio, dest, item.pcm, lineAt, item.pan, item.vol)
          if (node) session.nodes.push(node)
        }
      }

      scheduleBatch(lines[0], firstBatch)

      // Pure sine guide schedules instantaneously with zero render wait
      if (settings.guideOn && guidePreset.kind === 'sine' && choir.guideVoices) {
        session.nodes.push(...scheduleSineGuide(audio, guideBus, choir.guideVoices.lower, bpm, startTime, 0.16))
        session.nodes.push(...scheduleSineGuide(audio, guideBus, choir.guideVoices.upper, bpm, startTime, 0.12))
      }

      const totalSec = totalBeats * secPerBeat
      const tick = () => {
        if (active !== session || session.cancelled) return
        const elapsed = audio.currentTime - startTime
        if (elapsed >= totalSec + 0.15) {
          stop()
          return
        }
        if (elapsed >= 0) callbacks.onProgress?.(Math.min(totalBeats, elapsed / secPerBeat))
        session.raf = requestAnimationFrame(tick)
      }
      session.raf = requestAnimationFrame(tick)
      session.timer = setTimeout(() => {
        if (active === session) stop()
      }, Math.ceil((totalSec + 0.4) * 1000))

      if (lines.length === 1) {
        callbacks.onStatus?.({ phase: 'playing', text: 'Playing (Chimera)', busy: false })
        return
      }

      // Stream remaining lines ahead of the playhead
      for (let i = 1; i < lines.length; i++) {
        if (session.cancelled) return
        const batch = await renderLine(i, true)
        if (session.cancelled) return
        scheduleBatch(lines[i], batch)
      }
      if (!session.cancelled && active === session) {
        callbacks.onStatus?.({ phase: 'playing', text: 'Playing (Chimera)', busy: false })
      }
    } catch (error) {
      if (session.cancelled) return
      callbacks.onStatus?.({ phase: 'error', text: `Audio error: ${error?.message ?? error}`, busy: false })
      stop()
    }
  }

  return {
    play,
    stop,
    isPlaying: () => Boolean(active),
    getSettings,
    updateSettings,
    presets: { lead: LEAD_PRESETS, choir: CHOIR_PRESETS, guide: GUIDE_PRESETS },
  }
})()
