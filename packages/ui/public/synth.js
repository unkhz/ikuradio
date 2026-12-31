// Deterministic procedural 48 kHz PCM synthesis for non-MusicGen Tracks
// (`drone`, `pulse`, and `drums`) in the browser Receiver. Mirrors
// `packages/vocals/lib/synth.ts` sample-for-sample so late joins and Studio
// loudness measurements agree.
(() => {
  const synthRate = 48000
  const modeSteps = {
    ionian: [0, 2, 4, 5, 7, 9, 11],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    aeolian: [0, 2, 3, 5, 7, 8, 10],
    locrian: [0, 1, 3, 5, 6, 8, 10],
    harmonic: [0, 2, 3, 5, 7, 8, 11],
  }
  const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12)
  const degreeToMidi = (degree, mode, tonic) => {
    const scale = modeSteps[mode] ?? modeSteps.aeolian
    const octaves = Math.floor(degree / 7)
    const step = ((degree % 7) + 7) % 7
    return tonic + octaves * 12 + scale[step]
  }
  const prng = (seed) => {
    let h = 2166136261
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    let s = h >>> 0 || 0x9e3779b9
    return () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return (s >>> 0) / 4294967296
    }
  }

  function renderDrone(spec, sampleRate = synthRate) {
    const total = Math.max(1, Math.round(spec.seconds * sampleRate))
    const out = new Float32Array(total)
    const warmthStart = Math.max(0, Math.min(1, spec.warmth ?? 0.55))
    const warmthEnd = Math.max(0, Math.min(1, spec.build ?? warmthStart))
    const movement = Math.max(0, Math.min(1, spec.movement ?? 0.4))
    const octaveShift = Math.max(-1, Math.min(1, Math.round(spec.octave ?? 0))) * 12
    const baseTonic = spec.tonic + octaveShift
    const chords = spec.chords ?? []
    const rand = prng(`drone:${spec.seed}`)

    let pRoot = rand() * Math.PI * 2
    let pSub = rand() * Math.PI * 2
    let pFifthA = rand() * Math.PI * 2
    let pFifthB = rand() * Math.PI * 2
    let pOct = rand() * Math.PI * 2
    let pThird = rand() * Math.PI * 2
    const lfoPhaseA = rand() * Math.PI * 2
    const lfoPhaseB = rand() * Math.PI * 2

    const tonicHz = midiToHz(baseTonic)
    const fifthHz0 = midiToHz(degreeToMidi(4, spec.mode, baseTonic))
    const thirdHz0 = midiToHz(degreeToMidi(2, spec.mode, baseTonic + 12))
    let curRoot = tonicHz
    let curFifth = fifthHz0
    let curThird = thirdHz0

    const glide = 1 - Math.exp(-1 / (0.18 * sampleRate))
    let lp = 0
    let chordIdx = 0

    const edgeRamp = Math.min(Math.round(0.03 * sampleRate), Math.floor(total / 2))
    const twoPi = Math.PI * 2
    const invSr = 1 / sampleRate
    const detune = 0.0025 + movement * 0.004
    const invTotal = 1 / Math.max(1, total - 1)

    for (let i = 0; i < total; i++) {
      const t = i * invSr
      const progress = i * invTotal
      const warmth = warmthStart + (warmthEnd - warmthStart) * progress
      const cutoff = 140 + warmth * warmth * 1800
      const lpAlpha = Math.min(0.95, (twoPi * cutoff) / (twoPi * cutoff + sampleRate))

      while (chordIdx < chords.length - 1 && t >= chords[chordIdx].at + chords[chordIdx].seconds) {
        chordIdx++
      }
      const active = chords[chordIdx]
      let targetRoot = tonicHz
      let targetFifth = fifthHz0
      let targetThird = thirdHz0
      if (active && t >= active.at && (t <= active.at + active.seconds + 0.5 || active.semitone !== undefined)) {
        if (active.semitone !== undefined) {
          const bassSemi = active.bassSemitone ?? active.semitone
          const thirdIv = active.quality === 'major' || active.quality === 'augmented' ? 4 : 3
          const fifthIv = active.quality === 'diminished' ? 6 : active.quality === 'augmented' ? 8 : 7
          targetRoot = midiToHz(baseTonic + bassSemi)
          targetFifth = midiToHz(baseTonic + active.semitone + fifthIv)
          targetThird = midiToHz(baseTonic + 12 + active.semitone + thirdIv)
        } else {
          const deg = active.bass ?? active.root
          targetRoot = midiToHz(degreeToMidi(deg, spec.mode, baseTonic))
          targetFifth = midiToHz(degreeToMidi(active.root + 4, spec.mode, baseTonic))
          targetThird = midiToHz(degreeToMidi(active.root + 2, spec.mode, baseTonic + 12))
        }
      }
      curRoot += (targetRoot - curRoot) * glide
      curFifth += (targetFifth - curFifth) * glide
      curThird += (targetThird - curThird) * glide

      pRoot += twoPi * curRoot * invSr
      pSub += twoPi * (curRoot * 0.5) * invSr
      pFifthA += twoPi * (curFifth * (1 - detune)) * invSr
      pFifthB += twoPi * (curFifth * (1 + detune)) * invSr
      pOct += twoPi * (curRoot * 2) * invSr
      pThird += twoPi * curThird * invSr

      const breathA = 0.72 + 0.28 * movement * Math.sin(twoPi * 0.11 * t + lfoPhaseA)
      const breathB = 0.65 + 0.35 * movement * Math.sin(twoPi * 0.07 * t + lfoPhaseB)

      const bloom = warmth * warmth
      const raw =
        0.42 * Math.sin(pRoot) +
        0.16 * Math.sin(pSub) +
        0.16 * breathA * Math.sin(pFifthA) +
        0.16 * breathB * Math.sin(pFifthB) +
        (0.05 + 0.16 * warmth) * breathB * Math.sin(pOct) +
        (0.02 + 0.11 * warmth) * breathA * Math.sin(pThird) +
        0.14 * bloom * breathB * Math.sin(pOct * 2) +
        0.08 * bloom * breathA * Math.sin(pThird * 2)

      lp += lpAlpha * (raw - lp)
      let env = 1
      if (i < edgeRamp) env = i / edgeRamp
      else if (i >= total - edgeRamp) env = (total - 1 - i) / edgeRamp
      out[i] = Math.tanh(lp * 1.15) * 0.55 * env
    }
    return out
  }

  function renderPulse(spec, sampleRate = synthRate) {
    const total = Math.max(1, Math.round(spec.seconds * sampleRate))
    const out = new Float32Array(total)
    if (!Number.isFinite(spec.bpm) || spec.bpm <= 0) return out

    const density = Math.max(0, Math.min(1, spec.density ?? 0.5))
    const swing = Math.max(0, Math.min(0.5, spec.swing ?? 0))
    const tone = Math.max(0, Math.min(1, spec.tone ?? 0.45))
    const rand = prng(`pulse:${spec.seed}`)
    const beatSeconds = 60 / spec.bpm
    const tonicHz = midiToHz(spec.tonic - 12)
    const fifthHz = midiToHz(degreeToMidi(4, spec.mode, spec.tonic))
    const octHz = midiToHz(spec.tonic + 12)
    const twoPi = Math.PI * 2
    const invSr = 1 / sampleRate

    const addHit = (atSeconds, kind, vel) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = kind === 'low' ? 0.24 : kind === 'mid' ? 0.14 : 0.07
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      const fBase = kind === 'low' ? Math.max(48, Math.min(110, tonicHz)) : kind === 'mid' ? fifthHz : octHz * (1 + tone * 0.5)
      let phase = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const attack = Math.min(1, t / 0.003)
        const decay = Math.exp(-t / (kind === 'low' ? 0.075 : kind === 'mid' ? 0.042 : 0.018))
        const pitchDrop = kind === 'low' ? 1 + 0.9 * Math.exp(-t / 0.018) : 1 + 0.25 * Math.exp(-t / 0.008)
        phase += twoPi * (fBase * pitchDrop) * invSr
        const click = kind === 'tick' ? Math.sin(phase * 2.7) * tone * 0.4 : Math.sin(phase * 2) * tone * 0.15
        out[idx] += (Math.sin(phase) + click) * attack * decay * vel
      }
    }

    const beats = Math.ceil(spec.seconds / beatSeconds)
    for (let b = 0; b < beats; b++) {
      const step = b % 4
      const t0 = b * beatSeconds
      const human = 0.88 + rand() * 0.24
      if (step === 0) addHit(t0, 'low', 0.65 * human)
      else if (step === 2 && density >= 0.2) addHit(t0, 'mid', 0.36 * human)
      else if (density >= 0.45) addHit(t0, 'tick', (0.2 + 0.14 * density) * human)
      if (density >= 0.72) {
        const off = t0 + beatSeconds * (0.5 + swing * 0.32)
        if (off < spec.seconds) addHit(off, 'tick', 0.14 * (0.8 + rand() * 0.4))
      }
    }

    for (let i = 0; i < total; i++) out[i] = Math.tanh(out[i] * 1.1) * 0.7
    return out
  }

  function renderDrums(spec, sampleRate = synthRate) {
    const total = Math.max(1, Math.round(spec.seconds * sampleRate))
    const out = new Float32Array(total)
    if (!Number.isFinite(spec.bpm) || spec.bpm <= 0) return out

    const style = spec.style ?? 'tribal'
    const kit =
      spec.kit ??
      (style === 'brush'
        ? 'brush'
        : style === 'hand'
          ? 'hand'
          : style === 'industrial'
            ? 'industrial'
            : style === 'motorik'
              ? 'acoustic'
              : 'sub808')
    const startIntensity = Math.max(0, Math.min(1, spec.intensity ?? 0.5))
    const endIntensity = Math.max(0, Math.min(1, spec.build ?? startIntensity))
    const swing = Math.max(0, Math.min(0.4, spec.swing ?? 0.08))
    const half = spec.halfTime ? 2 : 1
    const rand = prng(`drums:${spec.seed}`)
    const noiseRand = prng(`drums-noise:${spec.seed}`)

    const beatSeconds = (60 / spec.bpm) * half
    const stepSeconds = beatSeconds / 4
    const lowHz = Math.max(48, Math.min(82, midiToHz(spec.tonic - 12)))
    const tomLowHz = Math.max(88, Math.min(150, midiToHz(spec.tonic)))
    const tomHighHz = Math.max(132, Math.min(220, midiToHz(degreeToMidi(4, spec.mode, spec.tonic))))
    const bellHz = Math.max(260, Math.min(520, midiToHz(degreeToMidi(4, spec.mode, spec.tonic + 12))))
    const twoPi = Math.PI * 2
    const invSr = 1 / sampleRate

    const addDeep = (atSeconds, vel, punch = 1) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur =
        kit === 'hand'
          ? 0.34
          : kit === 'brush'
            ? 0.19
            : kit === 'acoustic'
              ? 0.17
              : kit === 'industrial'
                ? 0.24
                : kit === 'analog'
                  ? 0.18
                  : style === 'ritual'
                    ? 0.42
                    : 0.28
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      let phase = 0
      let pShell = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        if (kit === 'acoustic') {
          const attack = Math.min(1, t / 0.0016)
          const decay = Math.exp(-t / 0.052)
          const pitch = 1 + 0.95 * punch * Math.exp(-t / 0.011)
          const kHz = Math.max(58, Math.min(78, lowHz * 1.12))
          phase += twoPi * kHz * pitch * invSr
          pShell += twoPi * (kHz * 1.58) * invSr
          const beater = t < 0.008 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.0022) * 0.42 : 0
          const body = 0.78 * Math.sin(phase) + 0.24 * Math.sin(pShell) * Math.exp(-t / 0.025)
          out[idx] += (body + beater) * attack * decay * vel
        } else if (kit === 'brush') {
          const attack = Math.min(1, t / 0.004)
          const decay = Math.exp(-t / 0.058)
          const pitch = 1 + 0.45 * Math.exp(-t / 0.014)
          phase += twoPi * Math.max(60, Math.min(82, lowHz * 1.15)) * pitch * invSr
          const felt = t < 0.01 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.0035) * 0.14 : 0
          out[idx] += (0.85 * Math.sin(phase) + 0.14 * Math.sin(phase * 1.5) + felt) * attack * decay * vel * 0.82
        } else if (kit === 'hand') {
          const attack = Math.min(1, t / 0.0035)
          const decay = Math.exp(-t / 0.095)
          const pitch = 1 + 0.24 * Math.exp(-t / 0.015)
          const fHz = Math.max(68, Math.min(108, lowHz * 1.35))
          phase += twoPi * fHz * pitch * invSr
          pShell += twoPi * (fHz * 1.59) * invSr
          const palm = t < 0.011 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.003) * 0.28 : 0
          out[idx] += (0.76 * Math.sin(phase) + 0.28 * Math.sin(pShell) * Math.exp(-t / 0.045) + palm) * attack * decay * vel
        } else if (kit === 'industrial') {
          const attack = Math.min(1, t / 0.001)
          const decay = Math.exp(-t / 0.075)
          const pitch = 1 + 1.8 * punch * Math.exp(-t / 0.012)
          phase += twoPi * lowHz * pitch * invSr
          pShell += twoPi * (lowHz * 2.73) * invSr
          const grit = t < 0.016 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.005) * 0.55 : 0
          const driven = Math.tanh((Math.sin(phase) + 0.35 * Math.sin(pShell) + grit) * 2.4)
          out[idx] += driven * attack * decay * vel * 0.92
        } else if (kit === 'analog') {
          const attack = Math.min(1, t / 0.0014)
          const decay = Math.exp(-t / 0.056)
          const pitch = 1 + 1.45 * punch * Math.exp(-t / 0.01)
          const aHz = Math.max(54, Math.min(76, lowHz * 1.08))
          phase += twoPi * aHz * pitch * invSr
          const snap = t < 0.005 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.0015) * 0.35 : 0
          const body = Math.tanh((Math.sin(phase) + 0.3 * Math.sin(phase * 2)) * 1.45)
          out[idx] += (body + snap) * attack * decay * vel * 0.92
        } else {
          const attack = Math.min(1, t / 0.0025)
          const decay = Math.exp(-t / (style === 'ritual' ? 0.13 : 0.085))
          const pitch = 1 + (1.25 * punch) * Math.exp(-t / 0.02)
          phase += twoPi * lowHz * pitch * invSr
          const slap = t < 0.012 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.004) * 0.22 : 0
          const body = Math.sin(phase) + 0.18 * Math.sin(phase * 2)
          out[idx] += (body + slap) * attack * decay * vel
        }
      }
    }

    const addTom = (atSeconds, hz, vel) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round((kit === 'hand' ? 0.16 : 0.22) * sampleRate))
      if (len <= 0) return
      let phase = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const attack = Math.min(1, t / 0.002)
        const decay = Math.exp(-t / (kit === 'hand' ? 0.044 : 0.055))
        const pitch = 1 + (kit === 'hand' ? 0.2 : 0.38) * Math.exp(-t / 0.016)
        phase += twoPi * hz * pitch * invSr
        const slap = t < 0.009 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.003) * (kit === 'hand' ? 0.44 : 0.28) : 0
        const ratio = kit === 'industrial' ? 2.13 : 1.59
        out[idx] += (Math.sin(phase) + (kit === 'hand' ? 0.24 : 0.16) * Math.sin(phase * ratio) + slap) * attack * decay * vel
      }
    }

    const addWood = (atSeconds, vel, high = false) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(0.055 * sampleRate))
      if (len <= 0) return
      const f = high ? 1180 + (tomHighHz - 150) * 1.4 : 740 + (tomLowHz - 100) * 1.2
      let p1 = 0
      let p2 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.0008) * Math.exp(-t / 0.011)
        p1 += twoPi * f * invSr
        p2 += twoPi * (f * 2.76) * invSr
        out[idx] += (0.78 * Math.sin(p1) + 0.22 * Math.sin(p2) * Math.exp(-t / 0.004)) * env * vel
      }
    }

    const addAnvil = (atSeconds, vel, bright = false) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(0.32 * sampleRate))
      if (len <= 0) return
      const f = (bright ? 620 : 390) + (tomHighHz - 150) * 0.8
      let p1 = 0
      let p2 = 0
      let p3 = 0
      let p4 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.0009) * Math.exp(-t / (bright ? 0.095 : 0.13))
        p1 += twoPi * f * invSr
        p2 += twoPi * (f * 1.47) * invSr
        p3 += twoPi * (f * 2.31) * invSr
        p4 += twoPi * (f * 3.89) * invSr
        const clang = 0.42 * Math.sin(p1) + 0.3 * Math.sin(p2) + 0.18 * Math.sin(p3) + 0.1 * Math.sin(p4)
        const hit = t < 0.006 ? (noiseRand() * 2 - 1) * 0.5 : 0
        out[idx] += Math.tanh((clang + hit) * 1.8) * env * vel
      }
    }

    const addBrushSweep = (atSeconds, vel, accent = false) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = accent ? 0.21 : 0.14
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      let prev = 0
      let lp1 = 0
      let lp2 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / (accent ? 0.009 : 0.022)) * Math.exp(-t / (accent ? 0.068 : 0.048))
        const white = noiseRand() * 2 - 1
        const hp = white - prev * 0.78
        prev = white
        lp1 += 0.34 * (hp - lp1)
        lp2 += 0.22 * (lp1 - lp2)
        out[idx] += (lp1 - lp2 * 0.5) * env * vel * 1.25
      }
    }

    const addRide = (atSeconds, vel, bellPing = false) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = bellPing ? 0.34 : 0.24
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      let prev = 0
      let p1 = 0
      let p2 = 0
      let p3 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.0018) * Math.exp(-t / (bellPing ? 0.11 : 0.075))
        const white = noiseRand() * 2 - 1
        const hp = white - prev * 0.9
        prev = white
        p1 += twoPi * 3180 * invSr
        p2 += twoPi * 4730 * invSr
        p3 += twoPi * 7420 * invSr
        const metal = (0.45 * Math.sin(p1) + 0.35 * Math.sin(p2) + 0.2 * Math.sin(p3)) * Math.exp(-t / (bellPing ? 0.08 : 0.032))
        out[idx] += (hp * 0.55 + metal * (bellPing ? 0.58 : 0.28)) * env * vel
      }
    }

    const addClap = (atSeconds, vel) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(0.14 * sampleRate))
      if (len <= 0) return
      let prev = 0
      let lp = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const burst =
          (t < 0.01 ? Math.exp(-t / 0.003) : 0) +
          (t >= 0.009 && t < 0.02 ? Math.exp(-(t - 0.009) / 0.003) * 0.9 : 0) +
          (t >= 0.019 ? Math.exp(-(t - 0.019) / 0.038) : 0)
        const white = noiseRand() * 2 - 1
        const hp = white - prev * 0.72
        prev = white
        lp += 0.36 * (hp - lp)
        out[idx] += lp * burst * vel * 0.95
      }
    }

    const addRim = (atSeconds, vel) => {
      if (kit === 'hand' || kit === 'brush') {
        addWood(atSeconds, vel, kit === 'hand')
        return
      }
      if (kit === 'industrial') {
        addAnvil(atSeconds, vel * 0.72, true)
        return
      }
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(0.065 * sampleRate))
      if (len <= 0) return
      const f = tomHighHz * 3.1
      let p1 = 0
      let p2 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.001) * Math.exp(-t / 0.014)
        p1 += twoPi * f * invSr
        p2 += twoPi * (f * 2.42) * invSr
        const snap = t < 0.007 ? (noiseRand() * 2 - 1) * 0.45 : 0
        out[idx] += (0.65 * Math.sin(p1) + 0.35 * Math.sin(p2) + snap) * env * vel
      }
    }

    const addShaker = (atSeconds, vel, open, bright) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = open ? 0.13 : 0.048
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      let prev = 0
      let lp = 0
      const alpha = 0.25 + 0.55 * bright
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / (open ? 0.004 : 0.008)) * Math.exp(-t / (open ? 0.042 : 0.016))
        const white = noiseRand() * 2 - 1
        const hp = white - prev * 0.86
        prev = white
        lp += alpha * (hp - lp)
        out[idx] += lp * env * vel
      }
    }

    const addBell = (atSeconds, vel) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(0.75 * sampleRate))
      if (len <= 0) return
      let p1 = 0
      let p2 = 0
      let p3 = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.24)
        p1 += twoPi * bellHz * invSr
        p2 += twoPi * (bellHz * 2.01) * invSr
        p3 += twoPi * (bellHz * 2.98) * invSr
        out[idx] += (0.6 * Math.sin(p1) + 0.28 * Math.sin(p2) + 0.12 * Math.sin(p3)) * env * vel
      }
    }

    const addKick = (atSeconds, vel, punch = 1) => {
      if (kit !== 'sub808') {
        addDeep(atSeconds, vel, punch)
        return
      }
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = 0.23
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      const kHz = Math.max(46, Math.min(64, lowHz))
      let phase = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const attack = Math.min(1, t / 0.0018)
        const decay = Math.exp(-t / 0.068)
        const sweep = 1 + (2.35 * punch) * Math.exp(-t / 0.014)
        phase += twoPi * kHz * sweep * invSr
        const click = t < 0.007 ? (noiseRand() * 2 - 1) * Math.exp(-t / 0.0022) * 0.28 : 0
        const body = Math.sin(phase) + 0.22 * Math.sin(phase * 2)
        out[idx] += (body + click) * attack * decay * vel
      }
    }

    const addSnare = (atSeconds, vel, ghost = false) => {
      if (kit === 'brush') {
        addBrushSweep(atSeconds, vel * (ghost ? 0.55 : 0.95), !ghost)
        return
      }
      if (kit === 'hand') {
        addTom(atSeconds, tomHighHz * 1.18, vel * (ghost ? 0.55 : 0.9))
        if (!ghost) addWood(atSeconds, vel * 0.45, true)
        return
      }
      if (kit === 'analog' && !ghost) {
        addClap(atSeconds, vel * 0.72)
      }
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = ghost ? 0.068 : kit === 'acoustic' ? 0.19 : 0.165
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      const bodyHz = (kit === 'acoustic' ? 204 : 188) + (tomLowHz - 100) * 0.22
      let phase = 0
      let prev = 0
      let lp = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const attack = Math.min(1, t / 0.0015)
        const bodyEnv = Math.exp(-t / (ghost ? 0.022 : kit === 'acoustic' ? 0.036 : 0.042))
        const wireEnv = Math.exp(-t / (ghost ? 0.024 : kit === 'acoustic' ? 0.078 : 0.062))
        const pitch = 1 + 0.42 * Math.exp(-t / 0.012)
        phase += twoPi * bodyHz * pitch * invSr
        const white = noiseRand() * 2 - 1
        const hp = white - prev * (kit === 'industrial' ? 0.55 : 0.72)
        prev = white
        lp += (kit === 'acoustic' ? 0.62 : 0.52) * (hp - lp)
        const body = (0.58 * Math.sin(phase) + 0.16 * Math.sin(phase * 1.62)) * bodyEnv
        const wire = lp * (kit === 'acoustic' ? 0.96 : 0.85) * wireEnv
        const mixed = kit === 'industrial' ? Math.tanh((body + wire) * 2.2) : body + wire
        out[idx] += mixed * attack * vel * (kit === 'analog' && !ghost ? 0.55 : 1)
      }
    }

    const addHat = (atSeconds, vel, open) => {
      if (kit === 'brush') {
        addRide(atSeconds, vel * 0.9, open)
        return
      }
      if (kit === 'hand') {
        addShaker(atSeconds, vel * 0.95, open, 0.7)
        return
      }
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const dur = open ? 0.165 : 0.038
      const len = Math.min(total - Math.max(0, start), Math.round(dur * sampleRate))
      if (len <= 0) return
      let prev = 0
      let prev2 = 0
      let pA = 0
      let pB = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const env = Math.min(1, t / 0.0012) * Math.exp(-t / (open ? 0.056 : 0.012))
        const white = noiseRand() * 2 - 1
        const hp1 = white - prev * 0.88
        prev = white
        const hp2 = hp1 - prev2 * 0.75
        prev2 = hp1
        pA += twoPi * (kit === 'acoustic' ? 5420 : 6140) * invSr
        pB += twoPi * (kit === 'acoustic' ? 8110 : 8870) * invSr
        const metal = (Math.sin(pA) * Math.sin(pB)) * (kit === 'industrial' ? 0.34 : 0.16)
        out[idx] += (hp2 * 0.78 + metal) * env * vel
      }
    }

    const legacyMode = spec.kit === undefined && spec.groove === undefined
    const boombapPattern =
      spec.groove !== undefined
        ? ((Math.floor(spec.groove) % 4) + 4) % 4
        : style === 'boombap'
          ? Math.floor(rand() * 4)
          : 0
    const pat = legacyMode ? 0 : boombapPattern
    const totalSteps = Math.ceil(spec.seconds / stepSeconds)
    const rising = endIntensity > startIntensity + 0.2
    for (let s = 0; s < totalSteps; s++) {
      const bar = Math.floor(s / 16)
      const step = s % 16
      const swingOffset = step % 2 === 1 ? swing * stepSeconds * 0.5 : 0
      const t0 = s * stepSeconds + swingOffset
      if (t0 >= spec.seconds) break
      const progress = t0 / Math.max(0.001, spec.seconds)
      const energy = Math.max(0, Math.min(1, startIntensity + (endIntensity - startIntensity) * progress))
      const human = 0.88 + rand() * 0.24
      const finalRamp = rising && spec.seconds - t0 < beatSeconds * 4
      const oddBar = bar % 2 === 1

      if (style === 'boombap') {
        const barBreath = bar % 8 === 7 && step >= 14
        if (!barBreath) {
          const kickMain =
            step === 0 ||
            (energy >= 0.22 &&
              ((boombapPattern === 0 && (step === 7 || step === 10)) ||
                (boombapPattern === 1 && (step === 10 || (oddBar && step === 6))) ||
                (boombapPattern === 2 && (step === 3 || step === 10)) ||
                (boombapPattern === 3 && (step === 8 || (oddBar && step === 10)))))
          if (kickMain) {
            const isDownbeat = step === 0
            addKick(t0, (isDownbeat ? 0.44 + 0.46 * energy : 0.34 + 0.34 * energy) * human, isDownbeat ? 1.05 : 0.85)
          } else if (step === 15 && energy >= 0.68 && (boombapPattern === 0 || boombapPattern === 2)) {
            addKick(t0, (0.28 + 0.16 * energy) * human, 0.72)
          }

          if ((step === 4 || step === 12) && energy >= 0.18) {
            addSnare(t0, (0.38 + 0.44 * energy) * human, false)
            if (boombapPattern === 3) addRim(t0, (0.14 + 0.12 * energy) * human)
          }
          if (energy >= 0.42 && ((boombapPattern === 0 && oddBar && step === 9) || (boombapPattern === 2 && (step === 7 || step === 9)))) {
            addSnare(t0, (0.14 + 0.12 * energy) * human, true)
          }

          if (energy >= 0.24) {
            const hatOn = step % 2 === 0 || (boombapPattern === 2 && energy >= 0.55)
            if (hatOn) {
              const isOpen = (step === 14 && bar % 2 === 0 && energy >= 0.45) || (boombapPattern === 1 && step === 2 && energy >= 0.65)
              const accent = step % 4 === 0 ? 1.15 : step % 4 === 2 ? 0.95 : 0.6
              addHat(t0, (0.11 + 0.15 * energy) * accent * human, isOpen)
            }
          }
        } else if (step === 14 && energy >= 0.5) {
          addSnare(t0, (0.26 + 0.16 * energy) * human, true)
        }
      } else if (style === 'brush') {
        if (pat === 0) {
          if (step === 0 || (step === 8 && energy >= 0.35)) addDeep(t0, (0.28 + 0.24 * energy) * human, 0.65)
          if ((step === 0 || step === 4 || step === 7 || step === 8 || step === 12 || step === 15) && energy >= 0.15) {
            addRide(t0, (0.12 + 0.16 * energy) * (step % 4 === 0 ? 1.15 : 0.85) * human, step === 0 && bar % 2 === 0)
          }
          if ((step === 4 || step === 12) && energy >= 0.22) addBrushSweep(t0, (0.26 + 0.32 * energy) * human, true)
          if ((step === 2 || step === 10) && energy >= 0.48) addBrushSweep(t0, (0.12 + 0.14 * energy) * human, false)
        } else if (pat === 1) {
          if (step === 0) addDeep(t0, (0.24 + 0.22 * energy) * human, 0.55)
          if ((step === 0 || step === 8) && energy >= 0.15) addBrushSweep(t0, (0.2 + 0.24 * energy) * human, false)
          if (step === 12 && energy >= 0.3) addWood(t0, (0.18 + 0.2 * energy) * human, false)
          if ((step === 4 || step === 10) && energy >= 0.42) addRide(t0, (0.1 + 0.14 * energy) * human, false)
        } else if (pat === 2) {
          if (step === 0 || step === 8) addDeep(t0, (0.34 + 0.3 * energy) * human, 0.75)
          if ((step === 4 || step === 12) && energy >= 0.2) {
            addBrushSweep(t0, (0.28 + 0.34 * energy) * human, true)
            addWood(t0, (0.14 + 0.16 * energy) * human, true)
          }
          if (step % 2 === 0 && energy >= 0.38) addRide(t0, (0.09 + 0.12 * energy) * human, step === 14 && oddBar)
        } else {
          if (step === 0 || (step === 6 && energy >= 0.25) || (step === 8 && energy >= 0.35) || (step === 14 && energy >= 0.5)) {
            addDeep(t0, (0.28 + 0.24 * energy) * human, 0.65)
          }
          if ((step === 0 || step === 3 || step === 6 || step === 10 || step === 12) && energy >= 0.2) {
            addWood(t0, (0.16 + 0.22 * energy) * human, false)
          }
          if (step % 2 === 0 && energy >= 0.3) addBrushSweep(t0, (0.1 + 0.14 * energy) * human, false)
        }
      } else if (style === 'motorik') {
        const fill = bar % 4 === 3 && step >= 12 && energy >= 0.52
        if (fill) {
          if (step === 12 || step === 14) addSnare(t0, (0.32 + 0.3 * energy) * human, false)
          if (step === 13) addTom(t0, tomHighHz, (0.24 + 0.22 * energy) * human)
          if (step === 15) addTom(t0, tomLowHz, (0.28 + 0.26 * energy) * human)
        } else if (pat === 0) {
          if (step === 0 || step === 2 || step === 8 || step === 10) addKick(t0, (0.36 + 0.36 * energy) * human, 0.9)
          if ((step === 4 || step === 12) && energy >= 0.18) addSnare(t0, (0.38 + 0.42 * energy) * human, false)
          if (step % 2 === 0 && energy >= 0.24) addHat(t0, (0.12 + 0.15 * energy) * (step % 4 === 0 ? 1.2 : 0.85) * human, step === 14 && oddBar)
        } else if (pat === 1) {
          if (step === 0 || (step === 3 && energy >= 0.35) || step === 8 || (step === 11 && energy >= 0.48)) {
            addKick(t0, (0.4 + 0.38 * energy) * human, 0.95)
          }
          if ((step === 4 || step === 12) && energy >= 0.2) addSnare(t0, (0.36 + 0.4 * energy) * human, false)
          if (step % 2 === 0 && energy >= 0.28) addRide(t0, (0.11 + 0.15 * energy) * human, step === 0)
        } else if (pat === 2) {
          if (step === 0 || (step === 6 && energy >= 0.3) || (step === 10 && energy >= 0.4)) addKick(t0, (0.4 + 0.36 * energy) * human, 0.9)
          if ((step === 4 || step === 12) && energy >= 0.2) addSnare(t0, (0.35 + 0.4 * energy) * human, false)
          if ((step === 2 || step === 7 || step === 14) && energy >= 0.38) addTom(t0, step === 7 ? tomHighHz : tomLowHz, (0.2 + 0.24 * energy) * human)
          if (step % 4 === 0 && energy >= 0.32) addHat(t0, (0.1 + 0.12 * energy) * human, false)
        } else {
          if (step === 0 || (step === 8 && energy >= 0.25)) addKick(t0, (0.42 + 0.36 * energy) * human, 0.95)
          if (step % 4 === 0 && energy >= 0.22) addSnare(t0, (0.22 + 0.24 * energy) * human, true)
          if ((step === 4 || step === 12) && energy >= 0.3) addSnare(t0, (0.36 + 0.38 * energy) * human, false)
          if (step % 2 === 0 && energy >= 0.32) addHat(t0, (0.1 + 0.14 * energy) * human, step === 6 && energy >= 0.6)
        }
      } else if (style === 'industrial') {
        if (pat === 0) {
          if (step === 0 || step === 8) addDeep(t0, (0.5 + 0.36 * energy) * human, 1.1)
          if ((step === 4 || step === 12) && energy >= 0.2) {
            addAnvil(t0, (0.24 + 0.32 * energy) * human, false)
            addSnare(t0, (0.28 + 0.32 * energy) * human, false)
          }
          if ((step === 6 || step === 14) && energy >= 0.48) addAnvil(t0, (0.14 + 0.2 * energy) * human, true)
          if (step % 2 === 1 && energy >= 0.4) addHat(t0, (0.1 + 0.14 * energy) * human, step === 15 && oddBar)
        } else if (pat === 1) {
          if (step === 0 || (step === 5 && energy >= 0.25) || (step === 8 && energy >= 0.35) || (step === 13 && energy >= 0.5)) {
            addDeep(t0, (0.48 + 0.34 * energy) * human, 1.0)
          }
          if ((step === 3 || step === 11) && energy >= 0.25) addAnvil(t0, (0.22 + 0.28 * energy) * human, step === 3)
          if (step === 12 && energy >= 0.35) addSnare(t0, (0.34 + 0.34 * energy) * human, false)
        } else if (pat === 2) {
          if (step % 4 === 0) addDeep(t0, (0.52 + 0.34 * energy) * human, 1.2)
          if ((step === 4 || step === 12) && energy >= 0.22) addSnare(t0, (0.36 + 0.36 * energy) * human, false)
          if (step % 4 === 2 && energy >= 0.3) addHat(t0, (0.14 + 0.18 * energy) * human, true)
          if ((step === 10 || (oddBar && step === 14)) && energy >= 0.45) addAnvil(t0, (0.22 + 0.26 * energy) * human, true)
        } else {
          if (step === 0) addDeep(t0, (0.56 + 0.32 * energy) * human, 1.1)
          if (step === 8 && bar % 2 === 0 && energy >= 0.2) addAnvil(t0, (0.28 + 0.34 * energy) * human, false)
          if (step === 12 && oddBar && energy >= 0.35) addAnvil(t0, (0.24 + 0.28 * energy) * human, true)
          if ((step === 6 || step === 14) && energy >= 0.45) addShaker(t0, (0.12 + 0.16 * energy) * human, true, 0.85)
        }
      } else if (style === 'hand') {
        if (pat === 0) {
          if (step === 0 || (step === 6 && energy >= 0.22) || (step === 8 && energy >= 0.35)) addDeep(t0, (0.44 + 0.32 * energy) * human, 0.8)
          if ((step === 4 || step === 12) && energy >= 0.25) addWood(t0, (0.2 + 0.26 * energy) * human, false)
          if ((step === 3 || step === 10 || step === 14) && energy >= 0.38) addTom(t0, tomHighHz, (0.2 + 0.22 * energy) * human)
          if (step % 2 === 0 && energy >= 0.34) addShaker(t0, (0.08 + 0.14 * energy) * human, step % 4 === 2, 0.55)
        } else if (pat === 1) {
          if (step === 0 || (step === 10 && energy >= 0.25)) addDeep(t0, (0.46 + 0.32 * energy) * human, 0.85)
          if ((step === 4 || step === 7 || step === 12) && energy >= 0.22) addTom(t0, tomHighHz * 1.15, (0.24 + 0.28 * energy) * human)
          if ((step === 2 || step === 14) && energy >= 0.42) addTom(t0, tomLowHz, (0.22 + 0.24 * energy) * human)
          if ((step === 6 || step === 12) && energy >= 0.48) addWood(t0, (0.16 + 0.2 * energy) * human, true)
        } else if (pat === 2) {
          if (step === 0 || (step === 6 && energy >= 0.25)) addDeep(t0, (0.46 + 0.3 * energy) * human, 0.9)
          if ((step === 4 || step === 8 || step === 12) && energy >= 0.22) addTom(t0, tomHighHz * 1.24, (0.22 + 0.26 * energy) * human)
          if ((step === 3 || step === 11 || step === 15) && energy >= 0.45) addWood(t0, (0.15 + 0.18 * energy) * human, true)
        } else {
          if (step === 0) addDeep(t0, (0.42 + 0.28 * energy) * human, 0.7)
          if ((step === 4 || step === 10) && energy >= 0.24) addWood(t0, (0.18 + 0.24 * energy) * human, step === 10)
          if (step === 8 && bar % 2 === 0 && energy >= 0.32) addBell(t0, (0.12 + 0.16 * energy) * human)
          if ((step === 2 || step === 6 || step === 14) && energy >= 0.4) addShaker(t0, (0.07 + 0.12 * energy) * human, false, 0.45)
        }
      } else if (style === 'tribal') {
        if (pat === 0) {
          if (step === 0) addDeep(t0, (0.52 + 0.34 * energy) * human, 0.8 + 0.5 * energy)
          if (step === 6 && energy >= 0.16) addDeep(t0, (0.24 + 0.26 * energy) * human, 0.7)
          if (step === 8 && energy >= 0.42) addDeep(t0, (0.34 + 0.28 * energy) * human, 0.9)
          if (step === 12 && energy >= 0.65) addDeep(t0, (0.28 + 0.22 * energy) * human, 0.75)

          if ((step === 3 || step === 10) && energy >= 0.24) addTom(t0, tomLowHz, (0.22 + 0.28 * energy) * human)
          if ((step === 4 || step === 14) && energy >= 0.36) addTom(t0, tomHighHz, (0.18 + 0.26 * energy) * human)
          if (step === 11 && energy >= 0.58) addTom(t0, tomHighHz * 1.12, (0.16 + 0.2 * energy) * human)

          if ((step === 4 || step === 12) && energy >= 0.48) addRim(t0, (0.12 + 0.18 * energy) * human)

          if (energy >= 0.32 && (step % 2 === 0 || energy >= 0.6)) {
            const accent = step % 4 === 2 ? 1.35 : 0.75
            addShaker(t0, (0.06 + 0.16 * energy) * accent * human, step === 2 || step === 10, energy)
          }
        } else if (pat === 1) {
          if (step === 0 || (step === 10 && energy >= 0.25)) addDeep(t0, (0.5 + 0.32 * energy) * human, 0.85)
          if ((step === 3 || step === 6 || step === 12) && energy >= 0.22) addTom(t0, tomLowHz, (0.24 + 0.28 * energy) * human)
          if ((step === 8 || step === 14) && energy >= 0.36) addTom(t0, tomHighHz, (0.2 + 0.24 * energy) * human)
          if ((step === 4 || step === 12) && energy >= 0.45) addWood(t0, (0.16 + 0.2 * energy) * human, true)
        } else if (pat === 2) {
          if (step === 0 || (step === 8 && energy >= 0.35)) addDeep(t0, (0.48 + 0.34 * energy) * human, 0.9)
          if ((step === 0 || step === 3 || step === 6 || step === 10 || step === 12) && energy >= 0.24) {
            addWood(t0, (0.16 + 0.2 * energy) * human, false)
          }
          if ((step === 5 || step === 13) && energy >= 0.34) addTom(t0, tomHighHz, (0.22 + 0.24 * energy) * human)
          if (step % 4 === 2 && energy >= 0.3) addShaker(t0, (0.1 + 0.16 * energy) * human, true, 0.6)
        } else {
          if (step === 0 || (step === 4 && energy >= 0.5)) addDeep(t0, (0.48 + 0.32 * energy) * human, 0.85)
          if (step % 2 === 0 && energy >= 0.25) addTom(t0, step % 4 === 0 ? tomLowHz : tomHighHz, (0.18 + 0.24 * energy) * human)
          if ((step === 4 || step === 12) && energy >= 0.38) addSnare(t0, (0.22 + 0.28 * energy) * human, false)
        }

        if ((bar % 4 === 3 && step >= 12 && energy >= 0.55) || (finalRamp && step % 2 === 0)) {
          const rampGain = finalRamp ? 0.25 + 0.35 * (1 - (spec.seconds - t0) / (beatSeconds * 4)) : 0.24 * energy
          addTom(t0, step % 4 === 0 ? tomLowHz : tomHighHz, rampGain * human)
        }
      } else if (style === 'trance') {
        if (pat === 0) {
          if (step % 4 === 0) addDeep(t0, (0.56 + 0.32 * energy) * human, 1.0 + 0.4 * energy)
          if (step % 4 === 2 && energy >= 0.22) addShaker(t0, (0.12 + 0.22 * energy) * human, true, 0.4 + 0.6 * energy)
          if (step % 2 === 1 && energy >= 0.45) addShaker(t0, (0.05 + 0.1 * energy) * human, false, 0.35 + 0.55 * energy)
          if ((step === 4 || step === 12) && energy >= 0.35) addRim(t0, (0.14 + 0.2 * energy) * human)
          if ((step === 6 || step === 14) && energy >= 0.55) addTom(t0, tomLowHz, (0.18 + 0.22 * energy) * human)
        } else if (pat === 1) {
          if (step === 0 || (step === 6 && energy >= 0.22) || (step === 10 && energy >= 0.3)) addDeep(t0, (0.52 + 0.32 * energy) * human, 1.0)
          if ((step === 4 || step === 12) && energy >= 0.24) addSnare(t0, (0.3 + 0.36 * energy) * human, false)
          if (step % 2 === 0 && energy >= 0.3) addHat(t0, (0.1 + 0.16 * energy) * human, step === 14 && oddBar)
        } else if (pat === 2) {
          if (step === 0 || step === 8) addDeep(t0, (0.54 + 0.3 * energy) * human, 0.95)
          if ((step === 3 || step === 11) && energy >= 0.24) addRim(t0, (0.18 + 0.24 * energy) * human)
          if (step % 4 === 2 && energy >= 0.25) addHat(t0, (0.12 + 0.18 * energy) * human, true)
        } else {
          if (step % 4 === 0) addDeep(t0, (0.54 + 0.3 * energy) * human, 1.05)
          if ((step === 4 || step === 12) && energy >= 0.28) addClap(t0, (0.22 + 0.26 * energy) * human)
          if (energy >= 0.3) addHat(t0, (0.06 + 0.12 * energy) * (step % 4 === 2 ? 1.5 : 0.7) * human, step % 4 === 2)
        }
        if (finalRamp && step % 2 === 0) addTom(t0, tomHighHz, (0.2 + 0.28 * energy) * human)
      } else {
        if (pat === 0) {
          if (step === 0) addDeep(t0, (0.55 + 0.3 * energy) * human, 0.9)
          if (step === 0 && bar % 2 === 0 && energy >= 0.18) addBell(t0, (0.1 + 0.16 * energy) * human)
          if (step === 8 && energy >= 0.22) addTom(t0, tomLowHz, (0.24 + 0.26 * energy) * human)
          if (step === 12 && energy >= 0.48) addTom(t0, tomHighHz, (0.16 + 0.2 * energy) * human)
          if (step % 4 === 2 && energy >= 0.38) addShaker(t0, (0.07 + 0.12 * energy) * human, true, 0.3 + 0.5 * energy)
        } else if (pat === 1) {
          if (step === 0 || (step === 8 && energy >= 0.2)) addDeep(t0, (0.5 + 0.32 * energy) * human, 0.85)
          if ((step === 4 || step === 12) && energy >= 0.25) addSnare(t0, (0.26 + 0.3 * energy) * human, false)
          if (oddBar && (step === 14 || step === 15) && energy >= 0.45) addSnare(t0, (0.16 + 0.18 * energy) * human, true)
        } else if (pat === 2) {
          if (!oddBar) {
            if (step === 0 || (step === 6 && energy >= 0.3)) addDeep(t0, (0.56 + 0.3 * energy) * human, 0.95)
            if (step === 8 && energy >= 0.25) addTom(t0, tomLowHz, (0.28 + 0.26 * energy) * human)
          } else {
            if ((step === 0 || step === 4 || step === 10) && energy >= 0.22) addTom(t0, tomHighHz, (0.24 + 0.26 * energy) * human)
            if ((step === 2 || step === 12) && energy >= 0.35) addWood(t0, (0.2 + 0.24 * energy) * human, true)
          }
        } else {
          if (step === 0 && bar % 2 === 0) {
            addDeep(t0, (0.48 + 0.28 * energy) * human, 0.75)
            addBell(t0, (0.14 + 0.18 * energy) * human)
          }
          if (step === 10 && energy >= 0.28) addWood(t0, (0.16 + 0.2 * energy) * human, false)
          if (step === 12 && oddBar && energy >= 0.35) addShaker(t0, (0.1 + 0.14 * energy) * human, true, 0.5)
        }
      }
    }

    const edge = Math.min(Math.round(0.015 * sampleRate), Math.floor(total / 2))
    for (let i = 0; i < total; i++) {
      let env = 1
      if (i >= total - edge) env = (total - 1 - i) / edge
      out[i] = Math.tanh(out[i] * 1.15) * 0.72 * env
    }
    return out
  }

  function renderBass(spec, sampleRate = synthRate) {
    const total = Math.max(1, Math.round(spec.seconds * sampleRate))
    const out = new Float32Array(total)
    if (!Number.isFinite(spec.bpm) || spec.bpm <= 0) return out

    const style = spec.style ?? 'boombap'
    const startIntensity = Math.max(0, Math.min(1, spec.intensity ?? 0.65))
    const endIntensity = Math.max(0, Math.min(1, spec.build ?? startIntensity))
    const warmth = Math.max(0, Math.min(1, spec.warmth ?? 0.5))
    const swing = Math.max(0, Math.min(0.4, spec.swing ?? 0.12))
    const chords = spec.chords ?? []
    const rand = prng(`bass:${spec.seed}`)
    const groove = Math.floor(rand() * 4)

    const beatSeconds = 60 / spec.bpm
    const stepSeconds = beatSeconds / 4
    const twoPi = Math.PI * 2
    const invSr = 1 / sampleRate

    const foldBassMidi = (m) => {
      let x = m
      while (x < 33) x += 12
      while (x > 46) x -= 12
      return x
    }
    const baseTonic = foldBassMidi(spec.tonic - 12)

    let chordIdx = 0
    const chordAt = (t, advance = true) => {
      let i = chordIdx
      while (i < chords.length - 1 && t >= chords[i].at + chords[i].seconds) {
        i++
      }
      if (advance) chordIdx = i
      const active = chords[i]
      if (active && t >= active.at && (t <= active.at + active.seconds + 0.5 || active.semitone !== undefined)) {
        if (active.semitone !== undefined) {
          const root = foldBassMidi(baseTonic + (active.bassSemitone ?? active.semitone))
          const thirdIv = active.quality === 'major' || active.quality === 'augmented' ? 4 : 3
          const fifthIv = active.quality === 'diminished' ? 6 : active.quality === 'augmented' ? 8 : 7
          return { root, third: root + thirdIv, fifth: root + fifthIv, octave: root + 12 }
        }
        const deg = active.bass ?? active.root
        const root = foldBassMidi(degreeToMidi(deg, spec.mode, baseTonic))
        let third = degreeToMidi(active.root + 2, spec.mode, baseTonic)
        let fifth = degreeToMidi(active.root + 4, spec.mode, baseTonic)
        while (third < root) third += 12
        while (third > root + 12) third -= 12
        while (fifth < root) fifth += 12
        while (fifth > root + 12) fifth -= 12
        return { root, third, fifth, octave: root + 12 }
      }
      return {
        root: baseTonic,
        third: degreeToMidi(2, spec.mode, baseTonic),
        fifth: degreeToMidi(4, spec.mode, baseTonic),
        octave: baseTonic + 12,
      }
    }

    const addBassNote = (atSeconds, midi, durSec, vel, slideFrom) => {
      const start = Math.round(atSeconds * sampleRate)
      if (start >= total) return
      const len = Math.min(total - Math.max(0, start), Math.round(durSec * sampleRate))
      if (len <= 0) return
      const targetHz = midiToHz(midi)
      const startHz = slideFrom !== undefined ? midiToHz(slideFrom) : targetHz
      const releaseStart = Math.max(0.02, durSec - 0.035)
      let phase = 0
      let lp = 0
      for (let k = 0; k < len; k++) {
        const idx = start + k
        if (idx < 0) continue
        const t = k * invSr
        const attack = Math.min(1, t / 0.011)
        const sustain = Math.exp(-t / Math.max(0.18, durSec * 0.95))
        const release = t > releaseStart ? Math.max(0, 1 - (t - releaseStart) / 0.035) : 1
        const hz = slideFrom !== undefined ? startHz + (targetHz - startHz) * Math.min(1, t / 0.045) : targetHz
        phase += twoPi * hz * invSr
        const raw =
          0.74 * Math.sin(phase) +
          (0.16 + 0.16 * warmth) * Math.sin(phase * 2) +
          (0.05 + 0.1 * warmth) * Math.sin(phase * 3) +
          0.05 * warmth * Math.sin(phase * 4)
        const pluck = 1 + 1.8 * warmth * Math.exp(-t / 0.055)
        const cutoff = Math.min(1400, (160 + 420 * warmth) * pluck)
        const alpha = Math.min(0.92, (twoPi * cutoff) / (twoPi * cutoff + sampleRate))
        lp += alpha * (raw - lp)
        out[idx] += lp * attack * sustain * release * vel
      }
    }

    const totalSteps = Math.ceil(spec.seconds / stepSeconds)
    let prevMidi
    for (let s = 0; s < totalSteps; s++) {
      const bar = Math.floor(s / 16)
      const step = s % 16
      const swingOffset = step % 2 === 1 ? swing * stepSeconds * 0.5 : 0
      const t0 = s * stepSeconds + swingOffset
      if (t0 >= spec.seconds) break
      const progress = t0 / Math.max(0.001, spec.seconds)
      const energy = Math.max(0, Math.min(1, startIntensity + (endIntensity - startIntensity) * progress))
      const human = 0.9 + rand() * 0.2
      const chord = chordAt(t0)
      const oddBar = bar % 2 === 1
      if (bar % 8 === 7 && step >= 14) continue

      let midi
      let stepsLen = 0
      let vel = 0
      let slide = false

      if (style === 'sub') {
        if (step === 0) {
          midi = chord.root
          stepsLen = 8.5
          vel = (0.68 + 0.22 * energy) * human
          slide = prevMidi !== undefined && prevMidi !== midi
        } else if (step === 10 && energy >= 0.35) {
          midi = oddBar && energy >= 0.6 ? chord.fifth - 12 : chord.root
          if (midi < 31) midi += 12
          stepsLen = 4.5
          vel = (0.48 + 0.22 * energy) * human
        }
      } else if (style === 'walking') {
        if (step === 0) {
          midi = chord.root
          stepsLen = 3.6
          vel = (0.64 + 0.2 * energy) * human
        } else if (step === 4) {
          midi = groove % 2 === 0 ? chord.third : chord.fifth
          stepsLen = 3.6
          vel = (0.5 + 0.18 * energy) * human
        } else if (step === 8) {
          midi = groove % 2 === 0 ? chord.fifth : chord.octave
          stepsLen = 3.6
          vel = (0.54 + 0.18 * energy) * human
        } else if (step === 12) {
          const nextChord = chordAt(t0 + stepSeconds * 4, false)
          midi = nextChord.root > chord.root ? nextChord.root - 1 : nextChord.root + 1
          stepsLen = 3.4
          vel = (0.46 + 0.18 * energy) * human
        }
      } else {
        if (step === 0) {
          midi = chord.root
          stepsLen = groove === 1 ? 5.5 : 4.2
          vel = (0.68 + 0.24 * energy) * human
        } else if ((groove === 0 && step === 7) || (groove === 2 && step === 6 && energy >= 0.4)) {
          midi = chord.root
          stepsLen = 2.4
          vel = (0.46 + 0.2 * energy) * human
        } else if (step === 10 && energy >= 0.22) {
          midi = groove === 3 && oddBar ? chord.fifth : chord.root
          stepsLen = groove === 1 ? 4.4 : 3.2
          vel = (0.56 + 0.22 * energy) * human
        } else if (step === 14 && energy >= 0.45 && (oddBar || groove === 0 || groove === 2)) {
          midi = groove === 2 ? chord.octave : chord.fifth
          stepsLen = 1.7
          vel = (0.42 + 0.18 * energy) * human
          slide = true
        } else if (groove === 3 && step === 8 && !oddBar) {
          midi = chord.root
          stepsLen = 3.2
          vel = (0.54 + 0.2 * energy) * human
        }
      }

      if (midi !== undefined && stepsLen > 0) {
        addBassNote(t0, midi, stepsLen * stepSeconds, vel, slide ? prevMidi : undefined)
        prevMidi = midi
      }
    }

    const edge = Math.min(Math.round(0.02 * sampleRate), Math.floor(total / 2))
    for (let i = 0; i < total; i++) {
      let env = 1
      if (i < edge) env = i / edge
      else if (i >= total - edge) env = (total - 1 - i) / edge
      out[i] = Math.tanh(out[i] * 1.1) * 0.72 * env
    }
    return out
  }

  globalThis.ikuradioSynth = {
    render(spec) {
      if (!spec) return undefined
      if (spec.kind === 'drone') return renderDrone(spec, synthRate)
      if (spec.kind === 'drums') return renderDrums(spec, synthRate)
      if (spec.kind === 'bass') return renderBass(spec, synthRate)
      return renderPulse(spec, synthRate)
    },
  }
})()
