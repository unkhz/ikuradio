// Idle-state controller for ikuradio and themed Shows (e.g. joulu.ikurad.io).
//
// Distinguishes explicit IDLE states:
//   - 'ended'          — single song, playlist, or grouping ended without autoplay
//   - 'front-live'     — live front page (`/`) shown, playback not started within grace period
//   - 'front-song'     — song front page (`/s/...`) shown, playback not started within grace period
//   - 'front-playlist' — playlist / grouping front page (`/p/...`) shown, playback not started within grace period
//   - 'quiet'          — radio connection lost / quiet while not playing
//
// Non-idle transitions (live song -> next live song, live song -> encore,
// song/playlist -> autoplay next) never enter idle.
//
// While idle:
//   - Caller suspends audio, media session, fast timers, and WebGL rendering.
//   - Zero polling occurs while the tab/app is hidden.
//   - While visible, a cheap, slow `/pulse` endpoint is polled to learn:
//       1) whether the radio is alive, and
//       2) the timestamp (`lastRevealAt`) of the latest reveal.
//   - Wakes and navigates to the live front page (`/`) on:
//       * the next reveal (skipping the single immediate post-end reveal on live
//         radio so ended-song CTAs aren't yanked away; waking immediately on the
//         next day's reveal on calendar Shows like Joulu),
//       * a local wall-clock timer (default 15 minutes), or
//       * radio recovery (`alive: true`) when idle due to `'quiet'`, or
//       * a new Radio `release` version.
//   - Immediately checks the wall-clock timer and `/pulse` whenever the user
//     returns to the active app/tab (`visibilitychange`, `focus`, `pageshow`).

export const IDLE_REASONS = Object.freeze(['ended', 'front-live', 'front-song', 'front-playlist', 'quiet'])

function parseBigIntValue(raw) {
  if (typeof raw === 'bigint') return raw
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return BigInt(raw)
  if (typeof raw === 'string' && /^\d{1,400}$/.test(raw.trim())) return BigInt(raw.trim())
  return null
}

function finiteNumber(raw) {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
}

/**
 * Creates a self-contained idle lifecycle controller with injectable clock,
 * timers, fetch, and browser environment for deterministic unit testing.
 */
export function createIdleController({
  pulseUrl = '/pulse',
  calendarMode = false,
  currentRelease = '',
  frontGraceMs = 60_000,
  idleWakeMs = 15 * 60_000,
  pollMs = 60_000,
  quietPollMs = 30_000,
  minReturnPollGapMs = 2_000,
  env = globalThis,
  fetchImpl = (...args) => env.fetch(...args),
  now = () => Date.now(),
  setTimeoutImpl = (...args) => env.setTimeout(...args),
  clearTimeoutImpl = (...args) => env.clearTimeout(...args),
  isBusy = () => false,
  hasQueuedUpgrade = () => false,
  reloadedFor = () => null,
  onEnterIdle = () => {},
  onExitIdle = () => {},
  onWakeToFront = () => {},
} = {}) {
  const doc = env.document
  const isHidden = () => Boolean(doc?.hidden)

  // Active idle state (`null` when not idle)
  let state = null
  // Armed front-page grace timer (`null` when not armed)
  let grace = null
  // Deferred wake if user currently has knob/dialog open
  let pendingWake = null

  let wakeTimer = null
  let pollTimer = null
  let pulseInFlight = null
  let pulseEpoch = 0
  let lastPollAt = -Infinity

  // Latest known reveal metadata seen from `/tactus` or `/pulse`
  let knownRevealAt = null
  let knownRevealed = null
  let knownSeeded = false

  function clearIdleTimers() {
    if (wakeTimer !== null) {
      clearTimeoutImpl(wakeTimer)
      wakeTimer = null
    }
    if (pollTimer !== null) {
      clearTimeoutImpl(pollTimer)
      pollTimer = null
    }
  }

  function clearGrace() {
    if (!grace) return
    if (grace.timer !== null) clearTimeoutImpl(grace.timer)
    grace = null
  }

  function recordReveal({ lastRevealAt, revealed } = {}) {
    const at = finiteNumber(lastRevealAt)
    if (at !== null && (knownRevealAt === null || at > knownRevealAt)) {
      knownRevealAt = at
    }
    const rev = parseBigIntValue(revealed)
    if (rev !== null && (knownRevealed === null || rev > knownRevealed)) {
      knownRevealed = rev
    }
    if (at !== null || rev !== null) knownSeeded = true
  }

  function wake(detail) {
    if (!state) return
    if (isBusy()) {
      pendingWake = detail
      return
    }
    const prev = state
    state = null
    pendingWake = null
    clearIdleTimers()
    onExitIdle(prev.reason)
    onWakeToFront(detail)
  }

  function scheduleWakeTimer() {
    if (wakeTimer !== null) {
      clearTimeoutImpl(wakeTimer)
      wakeTimer = null
    }
    if (!state || state.reason === 'quiet' || isHidden()) return
    const remaining = Math.max(0, state.enteredAt + idleWakeMs - now())
    wakeTimer = setTimeoutImpl(() => {
      wakeTimer = null
      if (!state || isHidden()) return
      if (now() - state.enteredAt >= idleWakeMs) {
        wake({ trigger: 'timer', reason: state.reason, releaseChanged: false, pulse: null })
      } else {
        scheduleWakeTimer()
      }
    }, remaining)
  }

  function schedulePollTimer() {
    if (pollTimer !== null) {
      clearTimeoutImpl(pollTimer)
      pollTimer = null
    }
    if (!state || isHidden()) return
    const interval = state.reason === 'quiet' ? quietPollMs : pollMs
    pollTimer = setTimeoutImpl(() => {
      pollTimer = null
      if (!state || isHidden()) return
      void pollPulse().finally(() => {
        if (state && !isHidden()) schedulePollTimer()
      })
    }, interval)
  }

  function evaluatePulse(pulse) {
    if (!state || !pulse || typeof pulse !== 'object') return false
    const pulseRevealAt = finiteNumber(pulse.lastRevealAt)
    const pulseRevealed = parseBigIntValue(pulse.revealed)
    recordReveal({ lastRevealAt: pulseRevealAt, revealed: pulseRevealed })

    // 1. New Radio release deployed while idle -> wake & upgrade ASAP
    if (currentRelease && pulse.release && pulse.release !== currentRelease && reloadedFor() !== pulse.release) {
      wake({ trigger: 'release', reason: state.reason, releaseChanged: true, pulse })
      return true
    }

    // 2. Radio was quiet (connection lost) -> wake as soon as `/pulse` reports alive
    if (state.reason === 'quiet') {
      if (pulse.alive === true) {
        wake({ trigger: 'alive', reason: state.reason, releaseChanged: false, pulse })
        return true
      }
      return false
    }

    // 3. Seed baseline on first successful `/pulse` if idle entered before any server snapshot arrived
    if (!state.baselineSeeded) {
      if (pulseRevealAt !== null || pulseRevealed !== null) {
        state.baselineRevealAt = pulseRevealAt
        state.baselineRevealed = pulseRevealed
        state.baselineSeeded = true
      }
      return false
    }

    // 4. Check for a newer reveal (handles both 0 -> 1 Door 1 launch and subsequent timestamp advances)
    const newerByTime = pulseRevealAt !== null && (state.baselineRevealAt === null || pulseRevealAt > state.baselineRevealAt)
    const newerByCount = state.baselineRevealed !== null && pulseRevealed !== null && pulseRevealed > state.baselineRevealed
    if (newerByTime || newerByCount) {
      if (!state.skipNextReveal) {
        wake({ trigger: 'reveal', reason: state.reason, releaseChanged: false, pulse })
        return true
      }
      // On live radio `'ended'` idle, skip the single immediate post-end reveal so CTAs
      // stay readable; if >= 2 reveals elapsed (e.g. across background sleep), wake now.
      if (
        state.baselineRevealed !== null &&
        pulseRevealed !== null &&
        pulseRevealed - state.baselineRevealed >= 2n
      ) {
        wake({ trigger: 'reveal', reason: state.reason, releaseChanged: false, pulse })
        return true
      }
      state.skipNextReveal = false
      state.baselineRevealAt = pulseRevealAt
      state.baselineRevealed = pulseRevealed
      return false
    }

    return false
  }

  async function pollPulse({ force = false } = {}) {
    if (!state || isHidden()) return null
    if (pulseInFlight) return pulseInFlight
    const current = now()
    if (!force && current - lastPollAt < minReturnPollGapMs) return null
    lastPollAt = current
    const mine = state
    const epoch = ++pulseEpoch
    const req = (async () => {
      try {
        const signal = typeof env.AbortSignal?.timeout === 'function' ? env.AbortSignal.timeout(8_000) : undefined
        const response = await fetchImpl(pulseUrl, { cache: 'no-store', ...(signal ? { signal } : {}) })
        // `/pulse` returns 503 JSON `{ alive: false, ... }` when radio is down — still parse it cleanly
        const pulse = await response.json().catch(() => null)
        if (!pulse || state !== mine || epoch !== pulseEpoch) return pulse
        evaluatePulse(pulse)
        return pulse
      } catch {
        return null
      }
    })()
    pulseInFlight = req
    try {
      return await req
    } finally {
      if (pulseInFlight === req) pulseInFlight = null
    }
  }

  function enter(reason, opts = {}) {
    if (!IDLE_REASONS.includes(reason)) throw new Error(`unknown idle reason: ${reason}`)
    clearGrace()
    if (state && state.reason === reason) return
    if (state) {
      clearIdleTimers()
    }
    const baselineRevealAt = finiteNumber(opts.baselineRevealAt) ?? knownRevealAt
    const baselineRevealed = parseBigIntValue(opts.baselineRevealed) ?? knownRevealed
    const baselineSeeded = opts.baselineSeeded ?? (baselineRevealAt !== null || baselineRevealed !== null || knownSeeded)
    const skipNextReveal =
      opts.skipNextReveal !== undefined ? Boolean(opts.skipNextReveal) : reason === 'ended' && !calendarMode

    state = {
      reason,
      enteredAt: now(),
      baselineRevealAt,
      baselineRevealed,
      baselineSeeded,
      skipNextReveal,
    }
    pendingWake = null
    onEnterIdle(reason)
    if (!isHidden()) {
      if (hasQueuedUpgrade()) {
        wake({ trigger: 'release', reason, releaseChanged: true, pulse: null })
        return
      }
      scheduleWakeTimer()
      schedulePollTimer()
      // Check `/pulse` promptly on non-quiet idle entry (establishes baseline & catches pending upgrades ASAP)
      if (reason !== 'quiet') {
        void pollPulse({ force: true })
      }
    }
  }

  function exit() {
    clearGrace()
    pendingWake = null
    if (!state) return
    const prev = state
    state = null
    clearIdleTimers()
    onExitIdle(prev.reason)
  }

  function armFrontGrace(reason, { baselineRevealAt, baselineRevealed } = {}) {
    if (reason !== 'front-live' && reason !== 'front-song' && reason !== 'front-playlist') {
      throw new Error(`invalid front grace reason: ${reason}`)
    }
    clearGrace()
    if (state) return
    const armedAt = now()
    const fire = () => {
      if (!grace) return
      if (isBusy()) {
        // User is browsing the knob or songs list: check again after another grace window
        grace.armedAt = now()
        grace.timer = setTimeoutImpl(fire, frontGraceMs)
        return
      }
      const target = grace
      grace = null
      enter(target.reason, {
        baselineRevealAt: target.baselineRevealAt,
        baselineRevealed: target.baselineRevealed,
        skipNextReveal: false,
      })
    }
    grace = {
      reason,
      armedAt,
      baselineRevealAt,
      baselineRevealed,
      timer: setTimeoutImpl(fire, frontGraceMs),
    }
  }

  function bumpGrace() {
    if (!grace || state) return
    const { reason, baselineRevealAt, baselineRevealed } = grace
    armFrontGrace(reason, { baselineRevealAt, baselineRevealed })
  }

  function checkActiveReturn() {
    if (isHidden()) {
      // Stop visible timers and discard any stale pre-sleep poll so resume always fetches fresh state
      clearIdleTimers()
      pulseEpoch++
      pulseInFlight = null
      return
    }
    if (state) {
      if (hasQueuedUpgrade()) {
        wake({ trigger: 'release', reason: state.reason, releaseChanged: true, pulse: null })
        return
      }
      if (state.reason !== 'quiet' && now() - state.enteredAt >= idleWakeMs) {
        wake({ trigger: 'timer', reason: state.reason, releaseChanged: false, pulse: null })
        return
      }
      scheduleWakeTimer()
      schedulePollTimer()
      void pollPulse()
      return
    }
    if (grace) {
      if (hasQueuedUpgrade() && !isBusy()) {
        const target = grace
        clearGrace()
        onWakeToFront({ trigger: 'release', reason: target.reason, releaseChanged: true, pulse: null })
        return
      }
      const elapsed = now() - grace.armedAt
      if (elapsed >= frontGraceMs + idleWakeMs) {
        const target = grace
        clearGrace()
        if (!isBusy()) {
          onWakeToFront({ trigger: 'timer', reason: target.reason, releaseChanged: false, pulse: null })
        } else {
          enter(target.reason, {
            baselineRevealAt: target.baselineRevealAt,
            baselineRevealed: target.baselineRevealed,
            skipNextReveal: false,
          })
          if (!pendingWake) {
            pendingWake = { trigger: 'timer', reason: target.reason, releaseChanged: false, pulse: null }
          }
        }
        return
      }
      if (elapsed >= frontGraceMs) {
        if (!isBusy()) {
          const target = grace
          clearGrace()
          enter(target.reason, {
            baselineRevealAt: target.baselineRevealAt,
            baselineRevealed: target.baselineRevealed,
            skipNextReveal: false,
          })
          void pollPulse({ force: true })
        } else {
          bumpGrace()
        }
      }
    }
  }

  function flushPendingWake() {
    if (pendingWake && state && !isBusy()) {
      const detail = pendingWake
      pendingWake = null
      wake(detail)
    }
  }

  const onVisibility = () => checkActiveReturn()
  const onFocus = () => {
    if (!isHidden()) checkActiveReturn()
  }
  const onPageShow = () => {
    if (!isHidden()) checkActiveReturn()
  }

  doc?.addEventListener?.('visibilitychange', onVisibility)
  env.addEventListener?.('focus', onFocus)
  env.addEventListener?.('pageshow', onPageShow)

  return {
    enter,
    exit,
    armFrontGrace,
    clearGrace,
    bumpGrace,
    recordReveal,
    checkActiveReturn,
    flushPendingWake,
    pollPulse,
    isIdle: () => state !== null,
    reason: () => state?.reason ?? null,
    graceReason: () => grace?.reason ?? null,
    state: () => (state ? { ...state } : null),
    destroy() {
      clearGrace()
      clearIdleTimers()
      state = null
      pendingWake = null
      doc?.removeEventListener?.('visibilitychange', onVisibility)
      env.removeEventListener?.('focus', onFocus)
      env.removeEventListener?.('pageshow', onPageShow)
    },
  }
}
