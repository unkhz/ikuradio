// Mobile & Car Bluetooth Media Player controller for ikuradio.
//
// Pure Web Audio (`AudioContext`) tabs are suspended by iOS Safari and starved
// by Android Chrome's background timer throttling a few minutes after the screen
// locks. This module makes the page behave like a real OS media player:
//
// 1. Sets `navigator.audioSession.type = 'playback'` (iOS Safari 17+) so WebKit
//    treats the page as background music playback and ignores the mute switch.
// 2. Plays a tiny looping in-memory silent WAV on an HTML `<audio>` element
//    unlocked synchronously inside the user's Play tap — registering the tab as
//    an active OS / Car Bluetooth A2DP+AVRCP media session without routing Web
//    Audio through `MediaStreamDestination` (avoiding latency and iOS Bluetooth
//    glitches).
// 3. Populates `navigator.mediaSession` metadata (Song title, choir, arrangement,
//    artwork) and wires lock-screen / steering-wheel `play`, `pause`, `stop`,
//    `nexttrack`, and `previoustrack` controls.
// 4. Runs a lightweight Web Worker heartbeat so scheduling and `/tactus` polling
//    stay alive even when browsers clamp main-thread `setInterval` while hidden,
//    paired with an expanded 35-second Web Audio lookahead while hidden.
// 5. Auto-resumes `AudioContext` after spurious OS/Bluetooth interruptions when
//    the listener did not manually pause.

/** Generates a valid silent 8-bit mono PCM WAV (exact 0.0 amplitude = 0x80, zero network). */
export function createSilentWavBytes(seconds = 2, sampleRate = 8000) {
  const numSamples = Math.max(1, Math.round(seconds * sampleRate))
  const buffer = new ArrayBuffer(44 + numSamples)
  const view = new DataView(buffer)
  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + numSamples, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true) // byte rate (8-bit mono)
  view.setUint16(32, 1, true) // block align
  view.setUint16(34, 8, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, numSamples, true)
  // 8-bit unsigned PCM silence is 128 (0x80), strictly zero amplitude with zero click
  new Uint8Array(buffer, 44).fill(0x80)
  return new Uint8Array(buffer)
}

/** Web Audio lookahead in seconds: 8s foreground, 35s when hidden/screen-locked to survive OS throttling. */
export function lookaheadSeconds(hidden) {
  return hidden ? 35 : 8
}

/** Creates an Object URL (or data URI fallback) for the tiny looping silent WAV anchor. */
export function createSilentAudioUrl() {
  const bytes = createSilentWavBytes(2, 8000)
  if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return {
      url: URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })),
      revoke: (u) => {
        try {
          URL.revokeObjectURL(u)
        } catch {}
      },
    }
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  const b64 = typeof btoa === 'function' ? btoa(binary) : ''
  return { url: `data:audio/wav;base64,${b64}`, revoke: () => {} }
}

/**
 * Creates a lightweight Web Worker ticking every `intervalMs` to keep background
 * audio scheduling alive when browsers clamp main-thread `setInterval`.
 */
export function startBackgroundTicker(intervalMs, onTick, env = globalThis) {
  const WorkerCtor = env.Worker
  const BlobCtor = env.Blob
  const UrlApi = env.URL
  if (typeof WorkerCtor === 'function' && typeof BlobCtor === 'function' && typeof UrlApi?.createObjectURL === 'function') {
    try {
      const code = `const id = setInterval(() => postMessage(0), ${Math.max(100, Math.round(intervalMs))}); onmessage = () => clearInterval(id);`
      const url = UrlApi.createObjectURL(new BlobCtor([code], { type: 'text/javascript' }))
      const worker = new WorkerCtor(url)
      worker.onmessage = () => {
        try {
          onTick()
        } catch {}
      }
      return () => {
        try {
          worker.postMessage('stop')
          worker.terminate()
        } catch {}
        try {
          UrlApi.revokeObjectURL(url)
        } catch {}
      }
    } catch {}
  }
  return () => {}
}

/** Small deterministic PRNG for procedural cover fallbacks when WebGL is unavailable. */
function artPrng(seed) {
  let h = 2166136261
  const text = String(seed ?? '0')
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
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

/** Wraps `text` into at most `maxLines` lines fitting within `maxWidth` pixels. */
function wrapCoverTitle(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines = []
  let line = ''
  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi]
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test
    } else {
      lines.push(line)
      line = word
      if (lines.length >= maxLines - 1) {
        let rest = words.slice(wi).join(' ')
        while (rest.length > 1 && ctx.measureText(rest).width > maxWidth) {
          rest = `${rest.slice(0, -2).trimEnd()}…`
        }
        lines.push(rest)
        return lines
      }
    }
  }
  if (line) lines.push(line)
  return lines.slice(0, maxLines)
}

/**
 * Renders a crisp square (`512×512`) album cover for the currently playing Song
 * using its live `space.js` cosmic/winter WebGL snapshot (or a Song-seeded deep
 * cosmic gradient + starfield fallback when WebGL is unavailable).
 * Returns a `MediaImage` entry (`{ src, sizes, type }`) or `null` if canvas is unavailable.
 */
export function renderSongArtwork({
  song = '0',
  title = '',
  subtitle = '',
  badge = '',
  showSite = 'ikuradio',
  snapshotCanvas = null,
  size = 512,
  env = globalThis,
} = {}) {
  const doc = env.document
  if (!doc || typeof doc.createElement !== 'function') return null
  try {
    const canvas = doc.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext?.('2d')
    if (!ctx) return null

    // 1. Background: live WebGL space/winter frame or deterministic deep-space fallback
    if (snapshotCanvas) {
      ctx.drawImage(snapshotCanvas, 0, 0, size, size)
    } else {
      const rand = artPrng(`cover:${song}`)
      const hueA = Math.floor(rand() * 360)
      const hueB = (hueA + 45 + Math.floor(rand() * 90)) % 360
      const grad = ctx.createRadialGradient(
        size * (0.28 + rand() * 0.44),
        size * (0.22 + rand() * 0.36),
        size * 0.04,
        size * 0.5,
        size * 0.5,
        size * 0.85,
      )
      grad.addColorStop(0, `hsl(${hueA}, 58%, 28%)`)
      grad.addColorStop(0.55, `hsl(${hueB}, 46%, 13%)`)
      grad.addColorStop(1, '#06070c')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, size, size)
      // Subtle starfield dots
      for (let i = 0; i < 64; i++) {
        const x = rand() * size
        const y = rand() * size
        const r = 0.6 + rand() * 1.4
        ctx.fillStyle = `rgba(255,255,255,${(0.18 + rand() * 0.55).toFixed(2)})`
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // 2. Subtle top & bottom editorial scrims so typography stays crisp on bright scenes & car screens
    const topScrim = ctx.createLinearGradient(0, 0, 0, size * 0.22)
    topScrim.addColorStop(0, 'rgba(4, 6, 12, 0.58)')
    topScrim.addColorStop(1, 'rgba(4, 6, 12, 0)')
    ctx.fillStyle = topScrim
    ctx.fillRect(0, 0, size, size * 0.22)

    const botScrim = ctx.createLinearGradient(0, size * 0.54, 0, size)
    botScrim.addColorStop(0, 'rgba(4, 6, 12, 0)')
    botScrim.addColorStop(0.55, 'rgba(4, 6, 12, 0.62)')
    botScrim.addColorStop(1, 'rgba(4, 6, 12, 0.86)')
    ctx.fillStyle = botScrim
    ctx.fillRect(0, size * 0.54, size, size * 0.46)

    const pad = Math.round(size * 0.065)

    // 3. Minimal top bar: Show brand left, Song/Day badge right
    ctx.save()
    ctx.font = `600 ${Math.round(size * 0.032)}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)'
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.fillText(String(showSite).toUpperCase(), pad, pad)
    if (badge) {
      ctx.textAlign = 'right'
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
      ctx.fillText(String(badge).toUpperCase(), size - pad, pad)
    }

    // 4. Bottom-left Song title & subtle arrangement/mode caption
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const titleSize = Math.round(size * 0.072)
    const subSize = Math.round(size * 0.03)
    const maxW = size - pad * 2

    let bottomY = size - pad
    if (subtitle) {
      ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
      ctx.fillText(String(subtitle).toUpperCase().slice(0, 42), pad, bottomY)
      bottomY -= Math.round(subSize * 1.65)
    }

    if (title) {
      ctx.font = `600 ${titleSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      ctx.fillStyle = '#ffffff'
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
      ctx.shadowBlur = 10
      const lines = wrapCoverTitle(ctx, title, maxW, 2)
      const lineStep = Math.round(titleSize * 1.18)
      for (let i = lines.length - 1; i >= 0; i--) {
        ctx.fillText(lines[i], pad, bottomY - (lines.length - 1 - i) * lineStep)
      }
    }
    ctx.restore()

    // Compact JPEG (~35 KB) transfers swiftly over Car Bluetooth AVRCP Cover Art; fall back to PNG if unsupported
    let src = ''
    let type = 'image/jpeg'
    if (typeof canvas.toDataURL === 'function') {
      src = canvas.toDataURL('image/jpeg', 0.88)
      if (!src || !src.startsWith('data:image/jpeg')) {
        src = canvas.toDataURL('image/png')
        type = 'image/png'
      }
    }
    if (!src) return null
    return { src, sizes: `${size}x${size}`, type }
  } catch {
    return null
  }
}

/**
 * Creates the mobile / Car Bluetooth Media Player controller.
 * Injectable `env` (`navigator`, `document`, `Audio`, `MediaMetadata`, `Worker`, `now`)
 * allows deterministic unit testing outside a browser.
 */
export function createMediaPlayer(options = {}) {
  const env = options.env ?? globalThis
  const nav = env.navigator
  const doc = env.document
  const clockNow = options.now ?? (() => Date.now())
  const artworkUrls = options.artworkUrls ?? []

  let active = false
  let audioContext = null
  let keepAlive = null
  let silentAsset = null
  let stopTicker = null
  let userPaused = false
  let pausedAt = null
  let ignoreAudioEvents = false
  let lastMetaKey = ''
  let stateChangeHandler = null
  let visibilityHandler = null
  let resumePromise = null

  let onUserPause = options.onPause ?? null
  let onUserResume = options.onResume ?? null
  let onWake = options.onWake ?? null
  let onTick = options.onTick ?? null
  let onNext = options.onNext ?? null
  let onPrev = options.onPrev ?? null

  const setAudioSessionPlayback = () => {
    try {
      if (nav?.audioSession && 'type' in nav.audioSession) {
        nav.audioSession.type = 'playback'
      }
    } catch {}
  }

  const setPlaybackState = (state) => {
    try {
      if (nav?.mediaSession) nav.mediaSession.playbackState = state
    } catch {}
  }

  const safeAction = (action, handler) => {
    try {
      nav?.mediaSession?.setActionHandler?.(action, handler)
    } catch {}
  }

  const syncSkipHandlers = () => {
    safeAction('nexttrack', onNext ? () => onNext() : null)
    safeAction('previoustrack', onPrev ? () => onPrev() : null)
  }

  const ensureKeepAlivePlaying = () => {
    if (!keepAlive || userPaused || !active) return
    try {
      if (keepAlive.paused) {
        const p = keepAlive.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
    } catch {}
  }

  const ensureContextRunning = () => {
    if (!audioContext || userPaused || !active) return Promise.resolve()
    if (audioContext.state === 'running') return Promise.resolve()
    if (resumePromise) return resumePromise
    // Invoke `audioContext.resume()` synchronously so iOS Safari honors the active Play user gesture!
    let p
    try {
      p = audioContext.resume?.()
    } catch {
      p = undefined
    }
    resumePromise = Promise.resolve(p)
      .catch(() => {})
      .finally(() => {
        resumePromise = null
        if (active && !userPaused && audioContext?.state === 'running') {
          setPlaybackState('playing')
          onWake?.()
        }
      })
    return resumePromise
  }

  const handlePause = () => {
    if (!active || userPaused) return
    userPaused = true
    pausedAt = clockNow()
    resumePromise = null
    setPlaybackState('paused')
    if (keepAlive && !keepAlive.paused) {
      ignoreAudioEvents = true
      try {
        keepAlive.pause()
      } catch {}
      ignoreAudioEvents = false
    }
    try {
      if (audioContext && audioContext.state === 'running') {
        const p = audioContext.suspend?.()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
    } catch {}
    onUserPause?.()
  }

  const handleResume = () => {
    if (!active) return
    const wasPaused = userPaused
    const pausedMs = pausedAt !== null ? Math.max(0, clockNow() - pausedAt) : 0
    userPaused = false
    pausedAt = null
    setAudioSessionPlayback()
    if (keepAlive && keepAlive.paused) {
      ignoreAudioEvents = true
      try {
        const p = keepAlive.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      } catch {}
      ignoreAudioEvents = false
    }
    setPlaybackState('playing')
    if (wasPaused) onUserResume?.(pausedMs)
    ensureContextRunning()
    onWake?.()
  }

  const attachAudioElement = (provided) => {
    if (keepAlive) return keepAlive
    const AudioCtor = env.Audio
    if (!provided && typeof AudioCtor !== 'function') return null
    const el = provided ?? new AudioCtor()
    if (!el.src || String(el.src).startsWith('data:')) {
      silentAsset = createSilentAudioUrl()
      el.src = silentAsset.url
    }
    el.loop = true
    el.playsInline = true
    el.preload = 'auto'
    el.muted = false
    el.volume = 1
    el.setAttribute?.('playsinline', '')
    el.setAttribute?.('webkit-playsinline', '')

    // Keep OS / Bluetooth pause & play events (e.g. headphone disconnect, car button, phone call end) in sync
    el.addEventListener?.('pause', () => {
      if (ignoreAudioEvents || !active) return
      handlePause()
    })
    el.addEventListener?.('play', () => {
      if (ignoreAudioEvents || !active) return
      if (userPaused) handleResume()
      else ensureContextRunning()
    })
    keepAlive = el
    return el
  }

  return {
    /**
     * Activates the media player synchronously inside a user Play gesture.
     * Passing `existingAudio` lets callers unlock `<audio>` even before async imports finish.
     */
    activate(ctx, existingAudio) {
      if (options.capturing) return
      active = true
      userPaused = false
      pausedAt = null
      setAudioSessionPlayback()

      // Detach old context listener if re-activating with a fresh AudioContext
      if (audioContext && stateChangeHandler) {
        try {
          audioContext.removeEventListener?.('statechange', stateChangeHandler)
        } catch {}
      }
      audioContext = ctx

      const el = attachAudioElement(existingAudio)
      if (el) {
        ignoreAudioEvents = true
        try {
          const p = el.play()
          if (p && typeof p.catch === 'function') p.catch(() => {})
        } catch {}
        ignoreAudioEvents = false
      }

      if (audioContext) {
        stateChangeHandler = () => {
          if (!active || userPaused) return
          if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
            ensureKeepAlivePlaying()
            ensureContextRunning()
          } else if (audioContext.state === 'running') {
            setPlaybackState('playing')
            onWake?.()
          }
        }
        audioContext.addEventListener?.('statechange', stateChangeHandler)
        ensureContextRunning()
      }

      safeAction('play', () => handleResume())
      safeAction('pause', () => handlePause())
      safeAction('stop', () => handlePause())
      syncSkipHandlers()
      setPlaybackState('playing')

      if (!stopTicker) {
        stopTicker = startBackgroundTicker(250, () => {
          if (!active || userPaused) return
          if (doc?.hidden) {
            ensureKeepAlivePlaying()
            if (audioContext && audioContext.state !== 'running') ensureContextRunning()
            onTick?.()
          }
        }, env)
      }

      if (!visibilityHandler && doc?.addEventListener) {
        visibilityHandler = () => {
          if (!active || userPaused) return
          if (doc.hidden) {
            // Immediately flush expanded 35-second Web Audio buffer before the OS sleeps JS timers
            ensureKeepAlivePlaying()
            onWake?.()
          } else {
            ensureKeepAlivePlaying()
            ensureContextRunning()
            onWake?.()
          }
        }
        doc.addEventListener('visibilitychange', visibilityHandler)
      }
    },

    /** Updates lock-screen & car Bluetooth dashboard metadata (and optional per-Song artwork) when the Song changes. */
    updateMetadata({ title, artist, album, artwork } = {}) {
      if (!active || options.capturing || !nav?.mediaSession) return
      const cleanTitle = title || 'ikuradio'
      const cleanArtist = artist || 'ikuradio'
      const cleanAlbum = album || 'ikuradio'
      const resolvedArtwork = Array.isArray(artwork) && artwork.length ? artwork : artworkUrls
      const src0 = resolvedArtwork[0]?.src ?? ''
      const artKey = `${src0.length}:${src0.slice(-48)}`
      const key = `${cleanTitle}\0${cleanArtist}\0${cleanAlbum}\0${artKey}`
      if (key === lastMetaKey) return
      lastMetaKey = key
      try {
        const MetaCtor = env.MediaMetadata
        if (typeof MetaCtor === 'function') {
          nav.mediaSession.metadata = new MetaCtor({
            title: cleanTitle,
            artist: cleanArtist,
            album: cleanAlbum,
            artwork: resolvedArtwork,
          })
        }
      } catch {}
    },

    /** Updates finite track progress on the lock screen (or clears for live radio). */
    setPositionState(state) {
      if (!active || options.capturing || !nav?.mediaSession?.setPositionState) return
      try {
        if (!state || !Number.isFinite(state.duration) || state.duration <= 0) {
          nav.mediaSession.setPositionState()
          return
        }
        const duration = Math.max(0.1, state.duration)
        const position = Math.max(0, Math.min(duration, state.position ?? 0))
        nav.mediaSession.setPositionState({ duration, playbackRate: userPaused ? 0 : 1, position })
      } catch {}
    },

    /** Updates dynamic steering-wheel / lock-screen skip callbacks (`null` disables the button). */
    setSkipHandlers({ next = null, prev = null } = {}) {
      onNext = next
      onPrev = prev
      if (active) syncSkipHandlers()
    },

    /** Updates lifecycle callbacks cleanly. */
    setCallbacks({ pause, resume, wake, tick } = {}) {
      if (pause !== undefined) onUserPause = pause
      if (resume !== undefined) onUserResume = resume
      if (wake !== undefined) onWake = wake
      if (tick !== undefined) onTick = tick
    },

    pause: handlePause,
    resume: handleResume,
    wake() {
      if (!active || userPaused) return
      ensureKeepAlivePlaying()
      ensureContextRunning()
      onWake?.()
    },

    isActive: () => active,
    isPaused: () => userPaused,

    /** Cleanly shuts down keep-alive, worker ticker, and Media Session handlers. */
    deactivate() {
      active = false
      userPaused = false
      pausedAt = null
      lastMetaKey = ''
      if (stopTicker) {
        stopTicker()
        stopTicker = null
      }
      if (visibilityHandler && doc?.removeEventListener) {
        doc.removeEventListener('visibilitychange', visibilityHandler)
        visibilityHandler = null
      }
      if (audioContext && stateChangeHandler) {
        try {
          audioContext.removeEventListener?.('statechange', stateChangeHandler)
        } catch {}
        stateChangeHandler = null
      }
      if (keepAlive) {
        ignoreAudioEvents = true
        try {
          keepAlive.pause()
        } catch {}
        ignoreAudioEvents = false
      }
      safeAction('play', null)
      safeAction('pause', null)
      safeAction('stop', null)
      safeAction('nexttrack', null)
      safeAction('previoustrack', null)
      setPlaybackState('none')
    },
  }
}
