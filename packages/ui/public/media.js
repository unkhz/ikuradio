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

    /** Updates lock-screen & car Bluetooth dashboard metadata when the Song changes. */
    updateMetadata({ title, artist, album } = {}) {
      if (!active || options.capturing || !nav?.mediaSession) return
      const cleanTitle = title || 'ikuradio'
      const cleanArtist = artist || 'ikuradio'
      const cleanAlbum = album || 'ikuradio'
      const key = `${cleanTitle}\0${cleanArtist}\0${cleanAlbum}`
      if (key === lastMetaKey) return
      lastMetaKey = key
      try {
        const MetaCtor = env.MediaMetadata
        if (typeof MetaCtor === 'function') {
          nav.mediaSession.metadata = new MetaCtor({
            title: cleanTitle,
            artist: cleanArtist,
            album: cleanAlbum,
            artwork: artworkUrls,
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
