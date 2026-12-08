// Whole-Song Chimera WASM choir + pure-sine guide audio engine for the unified Composer Edit Workbench.
// Streams entire multi-section Songs (honoring per-section tempos, solo/duet/choir ensemble sizes,
// silent pauses, and blue-note microbends) via parallel Chimera Web Workers + instant pure-sine guides.

const songPlayer = (() => {
  const SAMPLE_RATE = 48000
  const T0 = 0.04
  const MAX_CACHE = 180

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
    { id: 'sine', label: 'Pure sine', kind: 'sine' },
    { id: 'chimera', label: 'Chimera hum', kind: 'chimera', vowel: 'uu' },
  ]

  // Defaults to the choir + pure-sine guide combo with live microbends enabled
  const settings = {
    leadOn: true,
    choirOn: true,
    guideOn: true,
    leadPreset: 'soprano',
    choirPreset: 'mixed',
    guidePreset: 'sine',
    purePitch: false,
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
  const VOWEL_IPA = { aa: 'ɑ', oo: 'o', uu: 'u' }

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
      const len = Math.floor(sr * 1.15)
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
      melismaRate: Math.max(st.melismaRate ?? 0.28, bluesiness >= 0.55 ? 0.52 : 0),
      melismaStyle: bluesiness >= 0.5 ? 'blue_bend' : (st.melismaStyle ?? 'warm_swell'),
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
    const ends = when + buf.duration
    const fadeOut = Math.min(0.1, buf.duration * 0.25)
    const fades = Math.max(when, ends - fadeOut)
    gain.gain.setValueAtTime(volume, when)
    gain.gain.setValueAtTime(volume, fades)
    gain.gain.linearRampToValueAtTime(0, ends)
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
        const release = Math.min(0.055, dur * 0.3)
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
        cur.master.gain.linearRampToValueAtTime(0.0001, now + 0.1)
        setTimeout(() => {
          for (const n of cur.nodes) {
            try { n.stop() } catch {}
          }
          try { cur.master.disconnect() } catch {}
        }, 120)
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
    const { songData, options } = active
    playSong(songData, { ...options, startSection: active.currentSection ?? options.startSection ?? 0 })
  }

  /**
   * Plays an entire Song (or a single section when `singleSection: true`) with live Chimera choir
   * streaming + pure-sine (or Chimera hum) chord guide, handling per-section tempos, ensemble sizes,
   * and silent pauses seamlessly.
   */
  async function playSong(songData, options = {}) {
    stop({ silent: true })
    const allSections = songData?.sections ?? []
    if (!allSections.length) return
    if (!settings.leadOn && !settings.choirOn && !settings.guideOn) {
      options.onStatus?.({ phase: 'error', text: 'Enable at least one voice (Lead, Choir, or Guide).', busy: false })
      options.onDone?.()
      return
    }

    const startIdx = Math.max(0, Math.min(allSections.length - 1, options.startSection ?? 0))
    const slice = options.singleSection ? [allSections[startIdx]] : allSections.slice(startIdx)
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

    // Build chronological section windows + flat line render items across the play range
    const windows = []
    const lineItems = []
    let cursorSec = 0
    for (const sec of slice) {
      const durSec = Math.max(0.05, sec.seconds || (sec.beats && sec.tempo ? (sec.beats * 60) / sec.tempo : 0))
      const secBpm = sec.tempo || songData.tempo || 78
      const secPerBeat = 60 / secBpm
      windows.push({
        sectionIndex: sec.index,
        name: sec.name,
        startSec: cursorSec,
        endSec: cursorSec + durSec,
        durationSec: durSec,
        bpm: secBpm,
        beats: sec.beats || 0,
        choir: sec.choir,
      })

      if (sec.choir) {
        const lines = sec.choir.lines?.length
          ? sec.choir.lines
          : [{ offset: 0, beats: sec.beats, tracks: (sec.choir.voices ?? []).map((v) => v.notes) }]
        for (let l = 0; l < lines.length; l++) {
          const line = lines[l]
          lineItems.push({
            sectionIndex: sec.index,
            sectionName: sec.name,
            lineIndex: l,
            sectionLineCount: lines.length,
            bpm: secBpm,
            bend: sec.choir.bend ?? 0,
            voices: sec.choir.voices ?? [],
            guideVoices: sec.choir.guideVoices ?? null,
            offsetInSection: line.offset ?? 0,
            beats: line.beats ?? sec.beats,
            tracks: line.tracks ?? [],
            inflections: line.inflections ?? null,
            melisma: line.melisma ?? null,
            startSec: cursorSec + (line.offset ?? 0) * secPerBeat,
          })
        }
      }
      cursorSec += durSec
    }
    const totalSec = cursorSec
    const rendered = { lead: settings.leadOn, choir: settings.choirOn, guide: settings.guideOn }

    const session = {
      songData,
      options,
      master,
      leadBus,
      choirBus,
      guideBus,
      rendered,
      currentSection: slice[0].index,
      nodes: [],
      raf: 0,
      timer: 0,
      cancelled: false,
      onStatus: options.onStatus,
      onDone: options.onDone,
    }
    active = session

    const buildLineJobs = (item) => {
      const jobs = []
      const phraseSeed = `${songData.seed ?? 0}:${item.sectionName}:${item.lineIndex}`
      if (settings.leadOn && item.tracks[0]) {
        const take = makeTake(item.tracks[0], item.bpm, leadPreset.vowel, throatForVoice(leadPreset.throat, { purePitch: settings.purePitch }), {
          body: leadPreset.body,
          voiceIndex: 0,
          inflections: item.inflections,
          melisma: item.melisma,
          bend: item.bend,
          purePitch: settings.purePitch,
          seed: `${phraseSeed}:lead`,
          phraseSeed,
        })
        if (take) jobs.push({ stem: 'lead', body: leadPreset.body, pan: 0, vol: 0.72, take })
      }
      if (settings.choirOn) {
        for (let h = 1; h < item.tracks.length; h++) {
          const composedBody = item.voices[h]?.body ?? (h === 1 ? 'child' : 'male')
          const body = choirPreset.bodies ? choirPreset.bodies[h - 1] ?? composedBody : composedBody
          const take = makeTake(item.tracks[h], item.bpm, choirPreset.vowel, throatForVoice(baseThroatOfBody(body), { purePitch: settings.purePitch }), {
            body,
            voiceIndex: h,
            melisma: item.melisma,
            bend: item.bend,
            purePitch: settings.purePitch,
            seed: `${phraseSeed}:h${h}`,
            phraseSeed,
          })
          if (take) jobs.push({ stem: 'choir', body, pan: h === 1 ? -0.42 : 0.42, vol: 0.46, take })
        }
      }
      if (settings.guideOn && guidePreset.kind === 'chimera' && item.guideVoices) {
        const lowerSlice = sliceNotes(item.guideVoices.lower, item.offsetInSection, item.offsetInSection + item.beats)
        const upperSlice = sliceNotes(item.guideVoices.upper, item.offsetInSection, item.offsetInSection + item.beats)
        const lowTake = makeTake(lowerSlice, item.bpm, guidePreset.vowel, throatForVoice(baseThroatOfBody('male'), { purePitch: true, forceSteady: true }), {
          body: 'male',
          forceSteady: true,
        })
        const upTake = makeTake(upperSlice, item.bpm, guidePreset.vowel, throatForVoice(baseThroatOfBody('female'), { purePitch: true, forceSteady: true }), {
          body: 'female',
          forceSteady: true,
        })
        if (lowTake) jobs.push({ stem: 'guide', body: 'male', pan: -0.18, vol: 0.32, take: lowTake })
        if (upTake) jobs.push({ stem: 'guide', body: 'female', pan: 0.18, vol: 0.26, take: upTake })
      }
      return jobs
    }

    try {
      await ensureChoirEngine()
      if (session.cancelled) return
      const chimeraLines = lineItems.map((item) => ({ item, jobs: buildLineJobs(item) })).filter((entry) => entry.jobs.length > 0)
      const needsChimera = chimeraLines.length > 0

      if (needsChimera) {
        await ensurePool(options.onStatus)
        if (session.cancelled) return
      }

      const renderEntry = async (idx, playingAlready) => {
        const { item, jobs } = chimeraLines[idx]
        let done = 0
        const label = `${item.sectionName} (${idx + 1}/${chimeraLines.length})`
        const prefix = playingAlready ? 'Playing · preparing' : 'Singing'
        options.onStatus?.({
          phase: playingAlready ? 'playing-rendering' : 'rendering',
          text: `${prefix} ${label}…`,
          busy: true,
        })
        const results = await Promise.all(
          jobs.map(async (job) => {
            const pcm = await renderTake(job.take, job.body, () => session.cancelled)
            done++
            if (!session.cancelled && done < jobs.length) {
              options.onStatus?.({
                phase: playingAlready ? 'playing-rendering' : 'rendering',
                text: `${prefix} ${label} (${done}/${jobs.length})…`,
                busy: true,
              })
            }
            return pcm ? { ...job, pcm } : null
          }),
        )
        return { item, batch: results.filter(Boolean) }
      }

      // Render first audible Chimera line (if any) before starting the clock so voices enter cleanly on beat 0
      const firstRendered = chimeraLines.length ? await renderEntry(0, false) : null
      if (session.cancelled) return

      const startTime = audio.currentTime + 0.08
      const scheduleBatch = (item, batch) => {
        const at = startTime + item.startSec - T0
        for (const entry of batch) {
          const dest = entry.stem === 'lead' ? leadBus : entry.stem === 'choir' ? choirBus : guideBus
          const node = schedulePcm(audio, dest, entry.pcm, at, entry.pan, entry.vol)
          if (node) session.nodes.push(node)
        }
      }

      if (firstRendered) scheduleBatch(firstRendered.item, firstRendered.batch)

      // Schedule Pure Sine guide across ALL sections immediately (zero render wait, rock-solid chordal foundation)
      if (settings.guideOn && guidePreset.kind === 'sine') {
        for (const w of windows) {
          const gv = w.choir?.guideVoices
          if (!gv) continue
          session.nodes.push(...scheduleSineGuide(audio, guideBus, gv.lower, w.bpm, startTime + w.startSec, 0.15))
          session.nodes.push(...scheduleSineGuide(audio, guideBus, gv.upper, w.bpm, startTime + w.startSec, 0.11))
        }
      }

      let lastReportedSection = -1
      const tick = () => {
        if (active !== session || session.cancelled) return
        const elapsed = audio.currentTime - startTime
        if (elapsed >= totalSec + 0.15) {
          stop()
          return
        }
        if (elapsed >= 0) {
          const clamped = Math.min(totalSec, elapsed)
          const win = windows.find((w) => clamped >= w.startSec && clamped < w.endSec) ?? windows.at(-1)
          const beatInSection = win ? Math.min(win.beats, ((clamped - win.startSec) * win.bpm) / 60) : 0
          if (win && win.sectionIndex !== lastReportedSection) {
            lastReportedSection = win.sectionIndex
            session.currentSection = win.sectionIndex
            options.onSection?.(win.sectionIndex)
          }
          options.onProgress?.({
            songSec: (slice[0]?.startSeconds ?? 0) + clamped,
            elapsedSec: clamped,
            totalSec,
            sectionIndex: win?.sectionIndex ?? slice[0].index,
            beatInSection,
          })
        }
        session.raf = requestAnimationFrame(tick)
      }
      session.raf = requestAnimationFrame(tick)
      session.timer = setTimeout(() => {
        if (active === session) stop()
      }, Math.ceil((totalSec + 0.45) * 1000))

      const modeTag = settings.guideOn && guidePreset.kind === 'sine' ? 'Choir + Sine' : 'Chimera'
      if (chimeraLines.length <= 1) {
        options.onStatus?.({ phase: 'playing', text: `Playing (${modeTag})`, busy: false })
        return
      }

      // Stream remaining Chimera lines ahead of the playhead with bounded lookahead
      for (let i = 1; i < chimeraLines.length; i++) {
        if (session.cancelled) return
        // Wait gently if we are already > 14 seconds ahead of the playhead so large songs stay lightweight
        while (!session.cancelled && active === session) {
          const elapsed = audio.currentTime - startTime
          if (chimeraLines[i].item.startSec - elapsed <= 14) break
          await new Promise((r) => setTimeout(r, 250))
        }
        if (session.cancelled || active !== session) return
        const { item, batch } = await renderEntry(i, true)
        if (session.cancelled || active !== session) return
        scheduleBatch(item, batch)
      }
      if (!session.cancelled && active === session) {
        options.onStatus?.({ phase: 'playing', text: `Playing (${modeTag})`, busy: false })
      }
    } catch (error) {
      if (session.cancelled) return
      options.onStatus?.({ phase: 'error', text: `Audio error: ${error?.message ?? error}`, busy: false })
      stop()
    }
  }

  return {
    playSong,
    stop,
    isPlaying: () => Boolean(active),
    getSettings,
    updateSettings,
    presets: { lead: LEAD_PRESETS, choir: CHOIR_PRESETS, guide: GUIDE_PRESETS },
  }
})()
