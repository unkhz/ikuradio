// Lightweight browser Web Audio choral synthesizer for auditioning real harmony,
// counterpoint, and melody progressions directly inside the Composer (zero external
// assets, instant playback). Supports choir-only (default), lead-only, and choir+guide.

const choirPlayer = (() => {
  let ctx = null
  let reverb = null
  let active = null

  const midiToHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

  // Warm choral vowel formant profiles (F1, F2, F3 in Hz + Q + relative gain)
  const formantsOf = (body) => {
    if (body === 'child') {
      return [
        { f: 820, q: 5.5, g: 1.0 },
        { f: 1480, q: 7.0, g: 0.55 },
        { f: 2950, q: 9.0, g: 0.22 },
      ]
    }
    if (body === 'male') {
      return [
        { f: 520, q: 5.0, g: 1.0 },
        { f: 1020, q: 6.5, g: 0.52 },
        { f: 2400, q: 8.5, g: 0.18 },
      ]
    }
    return [
      { f: 700, q: 5.2, g: 1.0 },
      { f: 1220, q: 6.8, g: 0.58 },
      { f: 2650, q: 8.5, g: 0.22 },
    ]
  }

  function ensureAudio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      ctx = new AC()
      // Build a gentle 1.4s warm choral hall impulse response once
      const sr = ctx.sampleRate
      const len = Math.floor(sr * 1.4)
      const ir = ctx.createBuffer(2, len, sr)
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch)
        let lp = 0
        for (let i = 0; i < len; i++) {
          const t = i / len
          const env = Math.pow(1 - t, 2.8) * (i < sr * 0.015 ? i / (sr * 0.015) : 1)
          const white = Math.random() * 2 - 1
          lp = lp * 0.72 + white * 0.28
          data[i] = lp * env * 0.35
        }
      }
      reverb = ctx.createConvolver()
      reverb.buffer = ir
    }
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  }

  function scheduleChoirVoice(audio, dest, voice, bpm, startTime, panValue, volume) {
    const pan = audio.createStereoPanner ? audio.createStereoPanner() : null
    const voiceBus = audio.createGain()
    voiceBus.gain.value = volume
    if (pan) {
      pan.pan.value = panValue
      voiceBus.connect(pan)
      pan.connect(dest)
    } else {
      voiceBus.connect(dest)
    }

    // Parallel formant filter bank
    const filterIn = audio.createGain()
    for (const fmt of formantsOf(voice.body)) {
      const bp = audio.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = fmt.f
      bp.Q.value = fmt.q
      const fg = audio.createGain()
      fg.gain.value = fmt.g
      filterIn.connect(bp)
      bp.connect(fg)
      fg.connect(voiceBus)
    }

    const secPerBeat = 60 / bpm
    let at = 0
    const nodes = []
    for (let i = 0; i < voice.notes.length; i++) {
      const [midi, beats] = voice.notes[i]
      const dur = beats * secPerBeat
      if (midi > 0 && dur > 0.01) {
        const t0 = startTime + at * secPerBeat
        const nextMidi = voice.notes[i + 1]?.[0] ?? 0
        // Slight crisp articulation gap before repeated pitch so hook repeats (3-3-3) pop cleanly
        const gap = nextMidi === midi ? Math.min(0.032, dur * 0.18) : Math.min(0.012, dur * 0.06)
        const tEnd = Math.max(t0 + 0.03, t0 + dur - gap)
        const freq = midiToHz(midi)

        const env = audio.createGain()
        const attack = Math.min(0.045, (tEnd - t0) * 0.28)
        const release = Math.min(0.075, (tEnd - t0) * 0.35)
        env.gain.setValueAtTime(0.0001, t0)
        env.gain.linearRampToValueAtTime(1.0, t0 + attack)
        env.gain.setValueAtTime(0.92, Math.max(t0 + attack, tEnd - release))
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd + 0.04)
        env.connect(filterIn)

        // Subtle choral vibrato on held notes
        const lfo = audio.createOscillator()
        const lfoGain = audio.createGain()
        lfo.frequency.value = voice.role === 'lead' ? 5.3 : 4.9
        lfoGain.gain.setValueAtTime(0, t0)
        lfoGain.gain.linearRampToValueAtTime(freq * 0.0045, Math.min(tEnd, t0 + 0.22))
        lfo.connect(lfoGain)
        lfo.start(t0)
        lfo.stop(tEnd + 0.05)

        // Warm dual-oscillator glottal source (sawtooth + triangle slightly detuned)
        const osc1 = audio.createOscillator()
        const osc2 = audio.createOscillator()
        osc1.type = 'sawtooth'
        osc2.type = 'triangle'
        osc1.frequency.setValueAtTime(freq, t0)
        osc2.frequency.setValueAtTime(freq, t0)
        osc1.detune.value = -4
        osc2.detune.value = 4
        lfoGain.connect(osc1.frequency)
        lfoGain.connect(osc2.frequency)

        const g1 = audio.createGain()
        const g2 = audio.createGain()
        g1.gain.value = 0.55
        g2.gain.value = 0.45
        osc1.connect(g1)
        osc2.connect(g2)
        g1.connect(env)
        g2.connect(env)

        osc1.start(t0)
        osc2.start(t0)
        osc1.stop(tEnd + 0.05)
        osc2.stop(tEnd + 0.05)
        nodes.push(osc1, osc2, lfo)
      }
      at += beats
    }
    return { nodes, totalBeats: at }
  }

  function scheduleGuideVoice(audio, dest, notes, bpm, startTime, volume) {
    const lp = audio.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 950
    const bus = audio.createGain()
    bus.gain.value = volume
    lp.connect(bus)
    bus.connect(dest)

    const secPerBeat = 60 / bpm
    let at = 0
    const nodes = []
    for (const [midi, beats] of notes) {
      const dur = beats * secPerBeat
      if (midi > 0 && dur > 0.01) {
        const t0 = startTime + at * secPerBeat
        const tEnd = t0 + dur
        const env = audio.createGain()
        env.gain.setValueAtTime(0.0001, t0)
        env.gain.linearRampToValueAtTime(1.0, t0 + 0.03)
        env.gain.setValueAtTime(0.85, Math.max(t0 + 0.03, tEnd - 0.08))
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd + 0.04)
        env.connect(lp)

        const osc = audio.createOscillator()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(midiToHz(midi), t0)
        osc.connect(env)
        osc.start(t0)
        osc.stop(tEnd + 0.05)
        nodes.push(osc)
      }
      at += beats
    }
    return nodes
  }

  function stop() {
    if (!active) return
    const cur = active
    active = null
    if (cur.raf) cancelAnimationFrame(cur.raf)
    if (cur.timer) clearTimeout(cur.timer)
    try {
      const now = ctx ? ctx.currentTime : 0
      cur.master.gain.cancelScheduledValues(now)
      cur.master.gain.setValueAtTime(cur.master.gain.value, now)
      cur.master.gain.linearRampToValueAtTime(0.0001, now + 0.04)
      setTimeout(() => {
        for (const n of cur.nodes) {
          try { n.stop() } catch {}
        }
        try { cur.master.disconnect() } catch {}
      }, 60)
    } catch {}
    cur.onDone?.()
  }

  function play(choir, { mode = 'choir', onProgress, onDone } = {}) {
    stop()
    if (!choir?.voices?.length) return
    const audio = ensureAudio()
    const master = audio.createGain()
    master.gain.value = 0.62

    const dry = audio.createGain()
    dry.gain.value = 0.78
    const wet = audio.createGain()
    wet.gain.value = 0.34
    master.connect(dry)
    dry.connect(audio.destination)
    master.connect(reverb)
    reverb.connect(wet)
    wet.connect(audio.destination)

    const startTime = audio.currentTime + 0.06
    const bpm = choir.tempo || 90
    const nodes = []
    let totalBeats = 0

    const selected = mode === 'lead' ? choir.voices.slice(0, 1) : choir.voices
    const pans = selected.length === 1 ? [0] : [0, -0.38, 0.38]
    const gains = selected.length === 1 ? [0.72] : [0.58, 0.38, 0.38]
    selected.forEach((voice, i) => {
      const res = scheduleChoirVoice(audio, master, voice, bpm, startTime, pans[i] ?? 0, gains[i] ?? 0.35)
      nodes.push(...res.nodes)
      totalBeats = Math.max(totalBeats, res.totalBeats)
    })

    if (mode === 'guide' && choir.guideVoices) {
      nodes.push(...scheduleGuideVoice(audio, master, choir.guideVoices.lower, bpm, startTime, 0.22))
      nodes.push(...scheduleGuideVoice(audio, master, choir.guideVoices.upper, bpm, startTime, 0.16))
    }

    const totalSec = (totalBeats * 60) / bpm
    const session = { master, nodes, raf: 0, timer: 0, onDone }
    active = session

    const tick = () => {
      if (active !== session) return
      const elapsed = Math.max(0, audio.currentTime - startTime)
      const beat = (elapsed * bpm) / 60
      onProgress?.(Math.min(totalBeats, beat), totalBeats)
      if (elapsed < totalSec + 0.15) {
        session.raf = requestAnimationFrame(tick)
      }
    }
    session.raf = requestAnimationFrame(tick)
    session.timer = setTimeout(() => {
      if (active === session) stop()
    }, Math.ceil((totalSec + 0.35) * 1000))
  }

  return {
    play,
    stop,
    get playing() {
      return Boolean(active)
    },
  }
})()
