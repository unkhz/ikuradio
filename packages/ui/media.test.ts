import { describe, expect, it } from 'bun:test'
import { createMediaPlayer, createSilentWavBytes, lookaheadSeconds, renderSongArtwork } from './public/media.js'

function createFakeEnv() {
  const docListeners = new Map<string, Set<() => void>>()
  const doc = {
    hidden: false,
    addEventListener(type: string, fn: () => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type)!.add(fn)
    },
    removeEventListener(type: string, fn: () => void) {
      docListeners.get(type)?.delete(fn)
    },
    setHidden(val: boolean) {
      this.hidden = val
      for (const fn of docListeners.get('visibilitychange') ?? []) fn()
    },
  }

  const actions = new Map<string, (() => void) | null>()
  let lastPosition: unknown = undefined
  const mediaSession = {
    metadata: null as unknown,
    playbackState: 'none',
    setActionHandler(action: string, handler: (() => void) | null) {
      actions.set(action, handler)
    },
    setPositionState(state?: unknown) {
      lastPosition = state
    },
  }
  const audioSession = { type: 'auto' }

  const audioElements: FakeAudio[] = []
  class FakeAudio {
    src = ''
    loop = false
    playsInline = false
    preload = ''
    muted = false
    volume = 1
    paused = true
    playCalls = 0
    pauseCalls = 0
    listeners = new Map<string, Set<() => void>>()
    constructor(src?: string) {
      if (src) this.src = src
      audioElements.push(this)
    }
    setAttribute() {}
    addEventListener(type: string, fn: () => void) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type)!.add(fn)
    }
    play() {
      this.playCalls++
      this.paused = false
      for (const fn of this.listeners.get('play') ?? []) fn()
      return Promise.resolve()
    }
    pause() {
      this.pauseCalls++
      this.paused = true
      for (const fn of this.listeners.get('pause') ?? []) fn()
    }
    /** Simulates OS / Bluetooth pause button firing pause directly on the audio element. */
    simulateOsPause() {
      this.paused = true
      for (const fn of this.listeners.get('pause') ?? []) fn()
    }
    simulateOsPlay() {
      this.paused = false
      for (const fn of this.listeners.get('play') ?? []) fn()
    }
  }

  class FakeMediaMetadata {
    title: string
    artist: string
    album: string
    artwork: unknown[]
    constructor(init: { title: string; artist: string; album: string; artwork: unknown[] }) {
      this.title = init.title
      this.artist = init.artist
      this.album = init.album
      this.artwork = init.artwork
    }
  }

  let workerInstance: { onmessage?: () => void; terminated: boolean } | null = null
  class FakeWorker {
    onmessage?: () => void
    terminated = false
    constructor() {
      workerInstance = this
    }
    postMessage() {}
    terminate() {
      this.terminated = true
    }
  }

  const createFakeContext = () => {
    const listeners = new Map<string, Set<() => void>>()
    const ctx = {
      state: 'running' as 'running' | 'suspended' | 'interrupted',
      resumeCalls: 0,
      suspendCalls: 0,
      addEventListener(type: string, fn: () => void) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(fn)
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn)
      },
      resume() {
        ctx.resumeCalls++
        ctx.state = 'running'
        for (const fn of listeners.get('statechange') ?? []) fn()
        return Promise.resolve()
      },
      suspend() {
        ctx.suspendCalls++
        ctx.state = 'suspended'
        for (const fn of listeners.get('statechange') ?? []) fn()
        return Promise.resolve()
      },
      simulateInterruption(nextState: 'suspended' | 'interrupted') {
        ctx.state = nextState
        for (const fn of listeners.get('statechange') ?? []) fn()
      },
    }
    return ctx
  }

  return {
    env: {
      navigator: { mediaSession, audioSession },
      document: doc,
      Audio: FakeAudio,
      MediaMetadata: FakeMediaMetadata,
      Worker: FakeWorker,
      Blob,
      URL,
    },
    doc,
    mediaSession,
    audioSession,
    actions,
    audioElements,
    createFakeContext,
    getWorker: () => workerInstance,
    getLastPosition: () => lastPosition,
  }
}

describe('mobile & car Bluetooth media player (media.js)', () => {
  it('generates a valid silent 8-bit mono PCM WAV with exact 0x80 silence bytes', () => {
    const bytes = createSilentWavBytes(1, 8000)
    expect(bytes.length).toBe(44 + 8000)
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE')
    // Every PCM sample is strictly 0x80 (zero amplitude)
    expect(bytes.slice(44).every((b) => b === 0x80)).toBe(true)
  })

  it('expands Web Audio lookahead from 8s foreground to 35s when hidden/screen-locked', () => {
    expect(lookaheadSeconds(false)).toBe(8)
    expect(lookaheadSeconds(true)).toBe(35)
  })

  it('registers OS playback session, looping silent <audio> anchor, metadata, and auto-resumes interruptions', async () => {
    const fake = createFakeEnv()
    let wakes = 0
    let ticks = 0
    let nowMs = 10_000
    let resumedAfter: number | null = null

    const player = createMediaPlayer({
      env: fake.env,
      now: () => nowMs,
      artworkUrls: [{ src: 'https://ikurad.io/icon-512.png', sizes: '512x512', type: 'image/png' }],
      onWake: () => wakes++,
      onTick: () => ticks++,
      onResume: (ms: number) => {
        resumedAfter = ms
      },
    })

    const ctx = fake.createFakeContext()
    player.activate(ctx)

    expect(fake.audioSession.type).toBe('playback')
    expect(fake.mediaSession.playbackState).toBe('playing')
    expect(fake.audioElements).toHaveLength(1)
    expect(fake.audioElements[0]!.loop).toBe(true)
    expect(fake.audioElements[0]!.muted).toBe(false)
    expect(fake.audioElements[0]!.paused).toBe(false)

    // Metadata updates populate MediaMetadata and deduplicate identical updates
    player.updateMetadata({ title: 'Copper Signal', artist: 'Tessa-07, Orion-02', album: 'The Cypher · ikuradio' })
    expect(fake.mediaSession.metadata).toMatchObject({
      title: 'Copper Signal',
      artist: 'Tessa-07, Orion-02',
      album: 'The Cypher · ikuradio',
    })

    // Spurious OS interruption (e.g. screen lock or notification) auto-resumes AudioContext
    ctx.simulateInterruption('interrupted')
    await Promise.resolve()
    expect(ctx.resumeCalls).toBeGreaterThanOrEqual(1)
    expect(ctx.state).toBe('running')

    // Locking the screen flushes lookahead immediately and runs Worker background ticks
    const wakesBeforeHide = wakes
    fake.doc.setHidden(true)
    expect(wakes).toBeGreaterThan(wakesBeforeHide)
    fake.getWorker()?.onmessage?.()
    expect(ticks).toBe(1)

    // Car steering-wheel / Bluetooth pause suspends AudioContext & tracks paused duration
    fake.actions.get('pause')?.()
    expect(player.isPaused()).toBe(true)
    expect(ctx.state).toBe('suspended')
    expect(fake.mediaSession.playbackState).toBe('paused')
    expect(fake.audioElements[0]!.paused).toBe(true)

    // Worker ticks do NOT fire while user-paused
    fake.getWorker()?.onmessage?.()
    expect(ticks).toBe(1)

    // Pressing Play on the steering wheel 4.5s later resumes and reports exact pausedMs
    nowMs += 4500
    fake.actions.get('play')?.()
    await Promise.resolve()
    expect(player.isPaused()).toBe(false)
    expect(resumedAfter).toBe(4500)
    expect(ctx.state).toBe('running')
    expect(fake.mediaSession.playbackState).toBe('playing')

    // Skip handlers wire cleanly to nexttrack / previoustrack
    let skipped = ''
    player.setSkipHandlers({ next: () => (skipped = 'next'), prev: () => (skipped = 'prev') })
    fake.actions.get('nexttrack')?.()
    expect(skipped).toBe('next')
    fake.actions.get('previoustrack')?.()
    expect(skipped).toBe('prev')

    // Clean teardown terminates Worker and clears MediaSession handlers
    player.deactivate()
    expect(fake.getWorker()?.terminated).toBe(true)
    expect(fake.mediaSession.playbackState).toBe('none')
    expect(fake.actions.get('play')).toBeNull()
  })

  it('syncs OS-initiated audio element pause (e.g. Bluetooth disconnect) without falsely auto-resuming', () => {
    const fake = createFakeEnv()
    const player = createMediaPlayer({ env: fake.env })
    const ctx = fake.createFakeContext()
    player.activate(ctx)

    // Bluetooth disconnect pauses <audio> directly
    fake.audioElements[0]!.simulateOsPause()
    expect(player.isPaused()).toBe(true)
    expect(ctx.state).toBe('suspended')
    expect(fake.mediaSession.playbackState).toBe('paused')

    // Reconnecting / pressing play resumes cleanly
    fake.audioElements[0]!.simulateOsPlay()
    expect(player.isPaused()).toBe(false)
    expect(ctx.state).toBe('running')
    expect(fake.mediaSession.playbackState).toBe('playing')
  })

  it('generates per-Song 512x512 album art (from WebGL snapshot or fallback) and publishes it to MediaMetadata', () => {
    const drawnTexts: string[] = []
    let drewSnapshot = false
    const fakeGrad = { addColorStop() {} }
    const fakeCtx = {
      font: '',
      fillStyle: '' as unknown,
      textBaseline: '',
      textAlign: '',
      shadowColor: '',
      shadowBlur: 0,
      drawImage() {
        drewSnapshot = true
      },
      createRadialGradient: () => fakeGrad,
      createLinearGradient: () => fakeGrad,
      fillRect() {},
      beginPath() {},
      arc() {},
      fill() {},
      save() {},
      restore() {},
      measureText: (t: string) => ({ width: t.length * 18 }),
      fillText(t: string) {
        drawnTexts.push(t)
      },
    }
    const fakeEnv = {
      document: {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: (mime: string) => `data:${mime};base64,FAKECOVER`,
        }),
      },
    }

    const cover = renderSongArtwork({
      song: '4225',
      title: 'Midnight Copper Wire Reverie',
      subtitle: 'The Cypher · dorian',
      badge: '#4,225',
      showSite: 'ikuradio',
      snapshotCanvas: { width: 512, height: 512 },
      env: fakeEnv,
    })

    expect(drewSnapshot).toBe(true)
    expect(cover).toEqual({
      src: 'data:image/jpeg;base64,FAKECOVER',
      sizes: '512x512',
      type: 'image/jpeg',
    })
    expect(drawnTexts).toContain('IKURADIO')
    expect(drawnTexts).toContain('#4,225')
    expect(drawnTexts.some((t) => t.includes('Midnight'))).toBe(true)

    // Verify updateMetadata publishes dynamic per-Song artwork instead of static fallback
    const fake = createFakeEnv()
    const player = createMediaPlayer({
      env: fake.env,
      artworkUrls: [{ src: 'https://ikurad.io/icon-512.png', sizes: '512x512', type: 'image/png' }],
    })
    player.activate(fake.createFakeContext())
    player.updateMetadata({
      title: 'Midnight Copper Wire Reverie',
      artist: 'Tessa-07',
      album: 'The Cypher · ikuradio',
      artwork: [cover!],
    })
    expect((fake.mediaSession.metadata as { artwork: unknown[] }).artwork).toEqual([cover])
  })
})
