import { describe, expect, it } from 'bun:test'
import { createIdleController, IDLE_REASONS } from './public/idle.js'

function createHarness({
  calendarMode = false,
  currentRelease = 'rel-1',
  frontGraceMs = 60_000,
  idleWakeMs = 15 * 60_000,
  pollMs = 60_000,
  quietPollMs = 30_000,
  pulseResponse = { alive: true, lastRevealAt: 1_000_000, revealed: '10', release: 'rel-1' },
} = {}) {
  let clock = 2_000_000
  let hidden = false
  let busy = false
  let queuedUpgrade = false
  let reloadedRelease: string | null = null
  let nextTimerId = 1
  const timers = new Map<number, { at: number; fn: () => void }>()
  const docListeners = new Map<string, Set<() => void>>()
  const winListeners = new Map<string, Set<() => void>>()
  const events: string[] = []
  const wakes: Array<{ trigger: string; reason: string; releaseChanged: boolean; pulse: unknown }> = []
  let currentPulse: unknown = pulseResponse
  let fetchCount = 0

  const add = (map: Map<string, Set<() => void>>, name: string, fn: () => void) => {
    if (!map.has(name)) map.set(name, new Set())
    map.get(name)!.add(fn)
  }
  const remove = (map: Map<string, Set<() => void>>, name: string, fn: () => void) => {
    map.get(name)?.delete(fn)
  }
  const emit = (map: Map<string, Set<() => void>>, name: string) => {
    for (const fn of [...(map.get(name) ?? [])]) fn()
  }

  const env = {
    document: {
      get hidden() {
        return hidden
      },
      addEventListener: (name: string, fn: () => void) => add(docListeners, name, fn),
      removeEventListener: (name: string, fn: () => void) => remove(docListeners, name, fn),
    },
    addEventListener: (name: string, fn: () => void) => add(winListeners, name, fn),
    removeEventListener: (name: string, fn: () => void) => remove(winListeners, name, fn),
  }

  const setTimeoutImpl = (fn: () => void, delay: number) => {
    const id = nextTimerId++
    timers.set(id, { at: clock + Math.max(0, delay), fn })
    return id
  }
  const clearTimeoutImpl = (id: number) => {
    timers.delete(id)
  }

  const fetchImpl = async () => {
    fetchCount++
    if (currentPulse instanceof Error) throw currentPulse
    const payload = currentPulse
    const ok = (payload as { alive?: boolean })?.alive !== false
    return {
      ok,
      status: ok ? 200 : 503,
      json: async () => payload,
    }
  }

  const ctrl = createIdleController({
    calendarMode,
    currentRelease,
    frontGraceMs,
    idleWakeMs,
    pollMs,
    quietPollMs,
    minReturnPollGapMs: 2_000,
    env,
    fetchImpl,
    now: () => clock,
    setTimeoutImpl,
    clearTimeoutImpl,
    isBusy: () => busy,
    hasQueuedUpgrade: () => queuedUpgrade,
    reloadedFor: () => reloadedRelease,
    onEnterIdle: (reason: string) => events.push(`enter:${reason}`),
    onExitIdle: (reason: string) => events.push(`exit:${reason}`),
    onWakeToFront: (detail: { trigger: string; reason: string; releaseChanged: boolean; pulse: unknown }) => {
      events.push(`wake:${detail.trigger}:${detail.reason}`)
      wakes.push(detail)
    },
  })

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve()
  }

  const advance = async (ms: number) => {
    const target = clock + ms
    while (true) {
      let nextId: number | null = null
      let nextAt = Infinity
      for (const [id, entry] of timers) {
        if (entry.at <= target && entry.at < nextAt) {
          nextAt = entry.at
          nextId = id
        }
      }
      if (nextId === null) break
      clock = nextAt
      const entry = timers.get(nextId)!
      timers.delete(nextId)
      entry.fn()
      await flushMicrotasks()
    }
    clock = target
  }

  const setHidden = (next: boolean) => {
    hidden = next
    emit(docListeners, 'visibilitychange')
  }

  return {
    ctrl,
    events,
    wakes,
    advance,
    flushMicrotasks,
    setHidden,
    emitFocus: () => emit(winListeners, 'focus'),
    emitPageShow: () => emit(winListeners, 'pageshow'),
    setPulse: (p: unknown) => {
      currentPulse = p
    },
    setBusy: (b: boolean) => {
      busy = b
    },
    setQueuedUpgrade: (q: boolean) => {
      queuedUpgrade = q
    },
    setReloadedFor: (rel: string | null) => {
      reloadedRelease = rel
    },
    get fetchCount() {
      return fetchCount
    },
    get clock() {
      return clock
    },
    setClock: (ms: number) => {
      clock = ms
    },
  }
}

describe('idle state controller', () => {
  it('supports all five explicit idle reasons', () => {
    expect(IDLE_REASONS).toEqual(['ended', 'front-live', 'front-song', 'front-playlist', 'quiet'])
  })

  it('Joulu iPad scenario: wakes immediately next morning on returning to active app after 15+ min or new reveal', async () => {
    const dec5 = Date.parse('2026-12-04T22:00:00.000Z')
    const dec6 = Date.parse('2026-12-05T22:00:00.000Z')
    const h = createHarness({
      calendarMode: true,
      pulseResponse: { alive: true, mode: 'calendar', lastRevealAt: dec5, revealed: 5, release: 'rel-1' },
    })

    // Dec 5 morning: Luukku 5 finishes with autoplay off -> enters 'ended' idle
    h.ctrl.recordReveal({ lastRevealAt: dec5, revealed: 5 })
    h.ctrl.enter('ended')
    expect(h.ctrl.isIdle()).toBe(true)
    expect(h.ctrl.reason()).toBe('ended')
    expect(h.events).toEqual(['enter:ended'])

    // Kids switch away to another iPad app (zero background polling while hidden)
    const fetchesBeforeHide = h.fetchCount
    h.setHidden(true)
    await h.advance(23 * 60 * 60_000) // 23 hours later: next morning Dec 6
    expect(h.fetchCount).toBe(fetchesBeforeHide)
    expect(h.wakes).toHaveLength(0)

    // Next morning kids reopen the Joulu web app -> wall-clock timer wakes immediately!
    h.setPulse({ alive: true, mode: 'calendar', lastRevealAt: dec6, revealed: 6, release: 'rel-1' })
    h.setHidden(false)
    await h.flushMicrotasks()

    expect(h.ctrl.isIdle()).toBe(false)
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'timer', reason: 'ended', releaseChanged: false })
  })

  it('Joulu midnight reveal: wakes immediately on return even if < 15 minutes elapsed', async () => {
    const dec5 = Date.parse('2026-12-04T22:00:00.000Z')
    const dec6 = Date.parse('2026-12-05T22:00:00.000Z')
    const h = createHarness({
      calendarMode: true,
      pulseResponse: { alive: true, mode: 'calendar', lastRevealAt: dec5, revealed: 5, release: 'rel-1' },
    })

    h.ctrl.recordReveal({ lastRevealAt: dec5, revealed: 5 })
    h.ctrl.enter('ended')
    await h.flushMicrotasks()
    const fetchesBeforeHide = h.fetchCount
    h.setHidden(true)
    await h.advance(4 * 60_000) // Only 4 minutes later, but midnight passed!

    h.setPulse({ alive: true, mode: 'calendar', lastRevealAt: dec6, revealed: 6, release: 'rel-1' })
    h.setHidden(false)
    await h.flushMicrotasks()

    expect(h.fetchCount).toBe(fetchesBeforeHide + 1)
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'reveal', reason: 'ended', releaseChanged: false })
  })

  it('live radio ended idle skips the immediate post-end reveal and wakes on the next reveal after that', async () => {
    const h = createHarness({
      calendarMode: false,
      pulseResponse: { alive: true, lastRevealAt: 1_900_000, revealed: '4224', release: 'rel-1' },
    })

    h.ctrl.recordReveal({ lastRevealAt: 1_900_000, revealed: '4224' })
    h.ctrl.enter('ended')
    expect(h.ctrl.state()?.skipNextReveal).toBe(true)

    // 1st reveal right after song ended (Song 4225): skipped so user can still read CTAs
    h.setPulse({ alive: true, lastRevealAt: 2_010_000, revealed: '4225', release: 'rel-1' })
    await h.advance(60_000)
    expect(h.ctrl.isIdle()).toBe(true)
    expect(h.wakes).toHaveLength(0)

    // 2nd reveal after song ended (Song 4226): wakes and navigates to live front page!
    h.setPulse({ alive: true, lastRevealAt: 2_070_000, revealed: '4226', release: 'rel-1' })
    await h.advance(60_000)
    expect(h.ctrl.isIdle()).toBe(false)
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'reveal', reason: 'ended' })
  })

  it('live radio ended idle wakes immediately on return if >= 2 reveals elapsed while backgrounded', async () => {
    const h = createHarness({
      calendarMode: false,
      pulseResponse: { alive: true, lastRevealAt: 1_900_000, revealed: '4224', release: 'rel-1' },
    })

    h.ctrl.recordReveal({ lastRevealAt: 1_900_000, revealed: '4224' })
    h.ctrl.enter('ended')
    h.setHidden(true)
    await h.advance(7 * 60_000) // < 15 min, but 2 live songs revealed (4225 and 4226)

    h.setPulse({ alive: true, lastRevealAt: 2_380_000, revealed: '4226', release: 'rel-1' })
    h.setHidden(false)
    await h.flushMicrotasks()

    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'reveal', reason: 'ended' })
  })

  it('enters front-page idle after grace period for live, song, and playlist front pages, and cancels on exit', async () => {
    for (const reason of ['front-live', 'front-song', 'front-playlist'] as const) {
      const h = createHarness({ frontGraceMs: 60_000, idleWakeMs: 15 * 60_000 })
      h.ctrl.recordReveal({ lastRevealAt: 1_900_000, revealed: '100' })
      h.ctrl.armFrontGrace(reason)
      expect(h.ctrl.isIdle()).toBe(false)

      await h.advance(59_000)
      expect(h.ctrl.isIdle()).toBe(false)

      await h.advance(1_000)
      expect(h.ctrl.isIdle()).toBe(true)
      expect(h.ctrl.reason()).toBe(reason)

      // Wakes after 15-min local timer
      await h.advance(15 * 60_000)
      expect(h.wakes).toHaveLength(1)
      expect(h.wakes[0]).toMatchObject({ trigger: 'timer', reason })
      h.ctrl.destroy()
    }
  })

  it('handles quiet (connection lost) idle by slow-polling /pulse and waking when radio recovers', async () => {
    const h = createHarness({
      quietPollMs: 30_000,
      pulseResponse: { alive: false, lastRevealAt: 1_900_000, release: 'rel-1' },
    })

    h.ctrl.enter('quiet')
    expect(h.ctrl.reason()).toBe('quiet')

    // Still down after 30s -> stays idle
    await h.advance(30_000)
    expect(h.fetchCount).toBe(1)
    expect(h.ctrl.isIdle()).toBe(true)

    // Radio recovers -> next poll wakes immediately
    h.setPulse({ alive: true, lastRevealAt: 2_050_000, revealed: '4225', release: 'rel-1' })
    await h.advance(30_000)
    expect(h.ctrl.isIdle()).toBe(false)
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'alive', reason: 'quiet' })
  })

  it('wakes immediately with releaseChanged=true on idle entry when a newer release is deployed (and respects reloadedFor)', async () => {
    const h = createHarness({
      currentRelease: 'rel-1',
      pulseResponse: { alive: true, lastRevealAt: 1_900_000, revealed: '4224', release: 'rel-2' },
    })
    h.ctrl.recordReveal({ lastRevealAt: 1_900_000, revealed: '4224' })
    h.ctrl.enter('front-song')
    await h.flushMicrotasks()
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'release', reason: 'front-song', releaseChanged: true })

    // If already reloaded for rel-2, does not reload-loop
    h.setReloadedFor('rel-2')
    h.ctrl.enter('front-song')
    await h.flushMicrotasks()
    expect(h.wakes).toHaveLength(1)
  })

  it('executes a queued upgrade immediately on idle entry and on returning from background', async () => {
    const h = createHarness({ currentRelease: 'rel-1' })
    h.setQueuedUpgrade(true)
    h.ctrl.enter('ended')
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'release', reason: 'ended', releaseChanged: true })

    // If queued while hidden, executes immediately on returning to visible tab
    h.setQueuedUpgrade(false)
    h.ctrl.enter('ended')
    h.setHidden(true)
    h.setQueuedUpgrade(true)
    h.setHidden(false)
    expect(h.wakes).toHaveLength(2)
    expect(h.wakes[1]).toMatchObject({ trigger: 'release', reason: 'ended', releaseChanged: true })
  })

  it('defers wake while user is busy in the knob/dialog and flushes cleanly once closed', async () => {
    const h = createHarness({ frontGraceMs: 10_000, idleWakeMs: 60_000 })
    h.ctrl.recordReveal({ lastRevealAt: 1_900_000, revealed: '10' })
    h.ctrl.enter('ended')
    h.setBusy(true)

    await h.advance(60_000)
    expect(h.wakes).toHaveLength(0)

    h.setBusy(false)
    h.ctrl.flushPendingWake()
    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'timer', reason: 'ended' })
  })

  it('dedupes visibilitychange + focus + pageshow firing together on iOS/iPad resume', async () => {
    const h = createHarness({
      calendarMode: true,
      pulseResponse: { alive: true, mode: 'calendar', lastRevealAt: 1_000_000, revealed: 5, release: 'rel-1' },
    })
    h.ctrl.recordReveal({ lastRevealAt: 1_000_000, revealed: 5 })
    h.ctrl.enter('ended')
    await h.flushMicrotasks()
    const fetchesBeforeHide = h.fetchCount
    h.setHidden(true)
    await h.advance(5 * 60_000) // < 15 min

    h.setHidden(false)
    h.emitFocus()
    h.emitPageShow()
    await h.flushMicrotasks()

    expect(h.fetchCount).toBe(fetchesBeforeHide + 1)
  })

  it('wakes on calendar 0 -> 1 launch reveal (e.g. Joulu Door 1 opening at Dec 1 midnight)', async () => {
    const dec1 = Date.parse('2026-11-30T22:00:00.000Z')
    const h = createHarness({
      calendarMode: true,
      pulseResponse: { alive: true, mode: 'calendar', lastRevealAt: null, revealed: 0, release: 'rel-1' },
    })

    // Nov 30: 0 doors revealed, lastRevealAt is null
    h.ctrl.recordReveal({ lastRevealAt: null, revealed: 0 })
    h.ctrl.enter('front-live')
    await h.flushMicrotasks()
    expect(h.wakes).toHaveLength(0)

    // Midnight Dec 1 arrives -> Door 1 opens!
    h.setPulse({ alive: true, mode: 'calendar', lastRevealAt: dec1, revealed: 1, release: 'rel-1' })
    await h.advance(60_000)

    expect(h.wakes).toHaveLength(1)
    expect(h.wakes[0]).toMatchObject({ trigger: 'reveal', reason: 'front-live', releaseChanged: false })
  })
})
