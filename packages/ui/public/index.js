// The Receiver. It asks the Radio what time it is and which Songs are
// playing and coming, fetches each coming Song whole from the Archive
// before it begins, and then plays it: every voice, every bed and every
// character of every line at its own moment, all against the Tactus, the
// Radio's clock. It never waits for anything while a Song plays, because
// everything a Song needs is already here.
//
// What the page shows and sounds is decided by one question, asked many
// times a second: what should have happened by now? Arriving late is only
// asking it for a later moment.

// The Radio serves this page itself, so it is found where the page came from.
const radio = ''

/** Optional `?reveal=YYYY-MM-DD` (calendar) or `?reveal=<songId>` (live) preview parameter carried across Radio API requests & navigation. */
const revealParam = new URLSearchParams(location.search).get('reveal')?.trim() || ''
const withReveal = (path) => {
  if (!revealParam) return path
  const join = path.includes('?') ? '&' : '?'
  return `${path}${join}reveal=${encodeURIComponent(revealParam)}`
}

// The Tactus, as this page knows it. Performance continuity comes first:
// once a Song is playing, the local clock offset stays locked so slow or
// asymmetric /tactus responses never pull newly scheduled vocals off-beat
// from playing beds. Clean low-RTT samples refine `targetOffset`, and the
// active `offset` snaps to `targetOffset` only between Songs.
const here = () => performance.timeOrigin + performance.now()

/**
 * Computes the next `/pulse` wait delay (ms) for a forever `/m/<slug>` playlist
 * waiting on a future milestone Song, using exponential backoff with ±20% jitter
 * so even billions of open tabs waiting a trillion years cannot DDoS the Radio:
 * - Starts at 15s, doubling each empty check (15s → 30s → 1m → 2m → …).
 * - Caps at 1h normally, or 6h when the target Song is >= 100 Songs away; tightens
 *   back to 30s max once within 2 Songs so imminent milestones begin promptly.
 */
function foreverBackoffMs({ attempt = 0, waitingSong, revealed, random = Math.random } = {}) {
  const baseMs = 15_000
  let maxMs = 60 * 60_000
  if (
    waitingSong !== undefined &&
    revealed !== undefined &&
    /^\d+$/.test(String(waitingSong)) &&
    /^\d+$/.test(String(revealed))
  ) {
    const gap = BigInt(waitingSong) - BigInt(revealed)
    if (gap <= 0n) return 1000
    if (gap <= 2n) maxMs = 30_000
    else if (gap >= 100n) maxMs = 6 * 60 * 60_000
  }
  const exp = Math.min(20, Math.max(0, Math.floor(attempt)))
  const raw = Math.min(maxMs, baseMs * 2 ** exp)
  const jitter = 0.8 + Math.min(1, Math.max(0, random())) * 0.4
  return Math.max(1000, Math.round(raw * jitter))
}

function createClock({ maxCleanRtt = 1500, maxSampleAge = 10 * 60_000, staleRtt = 500 } = {}) {
  let offset = 0
  let targetOffset = 0
  let best
  return {
    now: (at = here()) => at + offset,
    offset: () => offset,
    targetOffset: () => targetOffset,
    best: () => best,
    record(sent, got, serverNow, playing = false) {
      const rtt = Math.max(0, got - sent)
      const sample = { rtt, offset: serverNow - (sent + got) / 2, at: got }
      if (!best) {
        best = sample
        targetOffset = sample.offset
      } else if (rtt <= maxCleanRtt) {
        const stale = got - best.at > maxSampleAge && rtt <= staleRtt
        if (best.rtt > maxCleanRtt || rtt <= best.rtt * 1.15 || stale) {
          best = sample
          targetOffset = sample.offset
        }
      }
      if (!playing) offset = targetOffset
      return offset
    },
    sync(playing = false) {
      if (best && !playing && offset !== targetOffset) offset = targetOffset
      return offset
    },
  }
}
const clock = createClock()
const now = () => clock.now()
let tactusInFlight

/** How many seconds past `session.seconds` a Song's final bed/synth tails and reverb ring out. */
function songTailSecondsOf(session) {
  if (typeof mixApiRef !== 'undefined' && mixApiRef?.songTailSeconds) return mixApiRef.songTailSeconds(session)
  if (!session) return 0
  const base = Number.isFinite(session.seconds) ? session.seconds : 0
  let maxEnd = base
  let hasSpace = false
  for (const r of session.recordings ?? []) {
    if (!r) continue
    const end = (r.at ?? 0) + (r.seconds ?? 0) + (r.fade ?? 0)
    if (end > maxEnd) maxEnd = end
    if ((r.mix?.reverb ?? 0) > 0 || (r.mix?.echo ?? 0) > 0) hasSpace = true
  }
  const recordingTail = Math.max(0, maxEnd - base)
  return Math.min(10, Math.max(recordingTail + (hasSpace ? 1.2 : 0.25), hasSpace ? 2.0 : 0.4))
}

/** Whether a Song is currently mid-performance (including its outro fade-out tail), during which the clock offset stays locked. */
function isAudioPlaying() {
  if (typeof songs === 'undefined') return false
  const moment = now()
  for (const song of songs.values()) {
    if (!song.startable || !(song.placed?.size > 0)) continue
    const ends = song.airing.begins + (song.airing.seconds + songTailSecondsOf(song.session)) * 1000
    if (moment < ends) return true
  }
  return false
}

const calendarMode = document.querySelector('meta[name="show-mode"]')?.content === 'calendar'
const doorLabel = document.querySelector('meta[name="show-door-label"]')?.content || (calendarMode ? 'Day' : 'Song')
const showSite = document.querySelector('meta[name="show-site"]')?.content || 'ikuradio'
let calendarInfo
let liveRevealedSong
let stateSyncTimer

/** Applies state changes from `/tactus` (calendar reveals, live n + 1 reveals, frequency metadata, updated songs, front-page reloads). */
function applyTactusState(tactus) {
  recordIdleReveal(tactus)
  if (tactus.frequency && typeof frequency !== 'undefined' && frequency && frequency.slug === tactus.frequency.slug) {
    const changed = frequency.name !== tactus.frequency.name || frequency.count !== tactus.frequency.count
    frequency.name = tactus.frequency.name
    frequency.count = tactus.frequency.count
    if (changed) {
      if (typeof tellReplay === 'function') tellReplay()
      if (typeof panel !== 'undefined' && panel && !panel.hidden && typeof tellDetails === 'function') tellDetails()
    }
  }
  if (tactus.mode === 'calendar') {
    const prev = calendarInfo
    const changed =
      !prev ||
      prev.revealed !== tactus.revealed ||
      prev.today?.song !== tactus.today?.song ||
      prev.today?.slug !== tactus.today?.slug
    calendarInfo = tactus
    if (changed) {
      // Invalidate cached songs dialog so newly revealed doors appear immediately
      Object.assign(received, { total: undefined, rows: [], asked: new Set(), at: 0, frequency: undefined })
      if (typeof songsDialog !== 'undefined' && songsDialog?.open) drawSongs()
      if ((typeof listening === 'undefined' || !listening) && !idleCtrl?.isIdle()) {
        if (!replay && !playlist) {
          tellReplay()
          if (tactus.today) {
            tuneSpace(tactus.today.song)
            if (!looking && preloading?.song !== tactus.today.song) {
              const old = preloading
              old?.ready?.then?.((r) => r?.prepared && songs.delete(r.prepared.place))
              preloading = { song: tactus.today.song, ready: readyReplay(BigInt(tactus.today.song), false).catch(() => undefined) }
            }
            revealPlay()
          } else {
            const prep = document.getElementById('preparing')
            if (prep) prep.hidden = true
            document.getElementById('play').hidden = true
          }
          if (typeof panel !== 'undefined' && panel && !panel.hidden) tellDetails()
        }
      }
    }
  } else {
    // Live `n + 1` reveal: when a song ends and the next begins airing, refresh the songs list immediately
    const current = tactus.revealed ?? tactus.playing?.song
    if (liveRevealedSong !== undefined && current !== undefined && current !== liveRevealedSong) {
      Object.assign(received, { total: undefined, rows: [], asked: new Set(), at: 0, frequency: undefined })
      if (typeof songsDialog !== 'undefined' && songsDialog?.open) drawSongs()
    }
    if (current !== undefined) liveRevealedSong = current
  }
  scheduleStateSync(tactus)
}

/**
 * Generic Receiver state refresh scheduler: keeps front-page state and releases
 * fresh without needing an active live Tactus loop. When the Radio provides
 * `refreshAt` (e.g. a calendar Show's next midnight reveal), wakes right past
 * that moment on the Radio's clock, clamping each timer hop to 60s so laptop
 * sleep and tab throttling never drift past a reveal.
 */
function scheduleStateSync(tactus) {
  clearTimeout(stateSyncTimer)
  stateSyncTimer = undefined
  if (revealParam) return
  if (idleCtrl?.isIdle()) return
  if (typeof listening !== 'undefined' && listening) return
  if (typeof capturing !== 'undefined' && capturing) return
  if (typeof looking !== 'undefined' && looking) return
  const target = tactus?.refreshAt ?? tactus?.nextRevealAt
  const delay =
    typeof target === 'number' && Number.isFinite(target)
      ? Math.max(400, Math.min(60_000, Math.ceil(target - now() + 350)))
      : 60_000
  stateSyncTimer = setTimeout(() => {
    if (typeof listening !== 'undefined' && listening) return
    if (document.hidden) return
    askRadio().catch(() => scheduleStateSync(calendarInfo))
  }, delay)
}

async function askRadio() {
  if (tactusInFlight) return tactusInFlight
  const req = (async () => {
    const sent = here()
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(12_000) : undefined
    const tactusPath =
      typeof frequency !== 'undefined' && frequency
        ? `${radio}/tactus?f=${encodeURIComponent(frequency.slug)}`
        : `${radio}/tactus`
    const response = await fetch(withReveal(tactusPath), { cache: 'no-store', ...(signal ? { signal } : {}) })
    if (!response.ok) throw new Error(`tactus: ${response.status}`)
    const tactus = await response.json()
    const got = here()
    clock.record(sent, got, tactus.now, isAudioPlaying())
    noticeVersions(tactus)
    applyTactusState(tactus)
    return tactus
  })()
  tactusInFlight = req
  try {
    return await req
  } finally {
    if (tactusInFlight === req) tactusInFlight = undefined
  }
}

// Keeping up (plan "The Receiver updates itself"). The Tactus tells two
// versions with everything it says: the Radio's release, and the Archive's.
// A page that sees either move queues an update, and takes it at the one
// moment the song can spare: when the Song it was playing has ended. A Song
// is never cut short, and no next Song is begun until the update is done.
const running = document.querySelector('meta[name="release"]')?.content
let seenArchive
const queued = { radio: false, archive: false, ready: true, release: undefined }
let holdUntil = 0 // when the Song that was playing as the update was queued ends, in the Radio's time

/** The Song playing now, if one is: from the Songs this page knows. */
function playingNow() {
  const moment = now()
  return [...songs.values()].find(({ airing }) => airing.begins <= moment && moment < airing.begins + airing.seconds * 1000)
}

function noticeVersions({ release, archiveVersion }) {
  const wasQueued = queued.radio || queued.archive
  if (release && running && release !== running && !queued.radio && reloadedFor() !== release) {
    queued.radio = true
    queued.release = release
    queued.ready = false
    prepareReload()
  }
  if (archiveVersion) {
    if (seenArchive !== undefined && archiveVersion !== seenArchive) queued.archive = true
    seenArchive = archiveVersion
  }
  if (!wasQueued && (queued.radio || queued.archive)) {
    const playing = playingNow()
    holdUntil = playing ? playing.airing.begins + playing.airing.seconds * 1000 : 0
  }
}

/** Whether this page was reloaded to be updated while someone listened (a minute ago at most): it is, once, and then it is not. */
function takeResume() {
  try {
    const at = Number(sessionStorage.getItem('ikuradio:resume'))
    sessionStorage.removeItem('ikuradio:resume')
    return at > 0 && Date.now() - at < 60_000
  } catch {
    return false
  }
}

/** The release this page last reloaded for, so a Radio that keeps telling an old one does not send it round and round. */
function reloadedFor() {
  try {
    return sessionStorage.getItem('ikuradio:reloaded')
  } catch {
    return null
  }
}

/** While the Song plays: the new index is fetched quietly, and the files it names, so what changed is here when the reload comes. */
function prepareReload() {
  ;(async () => {
    const index = await fetch(location.pathname, { cache: 'no-cache' }).then((r) => r.text())
    const named = [...index.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
    await Promise.all(named.map((file) => fetch(file).then((r) => r.arrayBuffer())))
  })()
    .catch(() => {})
    .finally(() => {
      queued.ready = true
      if (idleCtrl?.isIdle()) {
        if (queued.radio && !document.hidden && !isIdleDisabled()) {
          if (isUiBusy()) idleCtrl.checkActiveReturn()
          else upgradeToFrontPage(queued.release)
        }
      } else if (typeof listening === 'undefined' || !listening) {
        if (typeof capturing === 'undefined' || !capturing) {
          if (queued.radio && !document.hidden && !isUiBusy()) reloadForUpdate({ resume: false })
        }
      }
    })
}

/** Whether an update is queued and the Song it waited for has stopped. */
function updateDue() {
  return (queued.radio || queued.archive) && now() >= holdUntil
}

/**
 * Takes the update queued, when its moment has come. The Archive's: what was
 * never heard is let go, so the Songs are fetched afresh. The Radio's: the
 * page reloads, as a first visit does, and only the files whose hashes
 * changed are fetched. Returns whether this moment is spent on it.
 */
function takeUpdate(then) {
  if (!updateDue()) return false
  if (queued.archive) {
    queued.archive = false
    songs.clear()
    then?.()
  }
  if (queued.radio) {
    if (!queued.ready) return true
    // Never reload a locked/hidden mobile tab mid-drive: background reloads lose the audio gesture and silence Bluetooth playback
    if (typeof document !== 'undefined' && document.hidden) return false
    reloadForUpdate()
    return true
  }
  return true
}

let reloading = false
async function reloadForUpdate({ resume = true } = {}) {
  if (reloading) return
  reloading = true
  try {
    const { release } = await fetch(withReveal(`${radio}/tactus`), { cache: 'no-store' }).then((r) => r.json())
    sessionStorage.setItem('ikuradio:reloaded', release)
  } catch {}
  // when listening, the reloaded page carries on by itself; on the front page it stays waiting for a click
  if (resume) {
    try {
      sessionStorage.setItem('ikuradio:resume', String(Date.now()))
    } catch {}
  }
  location.reload()
}

// The Songs this page knows. Each is fetched in the order it will be
// heard, from wherever the listener joins it; it may begin once the
// Recordings of its first stretch are here, and the rest follow behind.
const songs = new Map()
/**
 * A Song's place in `songs`: its number and its beginning when it was
 * prepared. An encore sings a Song again, and the one that has ended is not
 * the one that begins. It is kept on the Song, for a Song heard again is
 * given its beginning only after it is prepared.
 */
const placeOf = (airing) => (airing.slot !== undefined ? `${airing.song}#${airing.slot}` : `${airing.song}@${airing.begins}`)

// The choir, in this page. A Session keeps every voice as its take, the
// score exactly as the Studio's throat was given it, and the page sings each
// one itself, with the same throat compiled to WebAssembly (throat.js), in a
// few Workers of its own. Every singer is sung apart, so the page may place
// each one where it likes in its mix. Takes are sung in the order they are
// heard, never more than a little ahead, and let go once they have been
// heard: a page left open for weeks holds only the next minute or two of song.

/** The rate the throat sings at. */
const throatRate = 48000
/** How far ahead of its moment a take is sung, at most, in seconds. */
const singingAhead = 90
/** How many throats sing at once: a few, and never all of the machine. */
const throatCount = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))

/** Live choir performance controls: enabled by default; `?live=0` plays strict archived scores, `?seed=<text>` makes a playthrough reproducible. */
const livePerformance = new URLSearchParams(location.search).get('live') !== '0'
const liveSeedParam = new URLSearchParams(location.search).get('seed')?.trim() || ''
let choirApiRef = null
const choirMod = import('/choir.js')
  .then((m) => {
    choirApiRef = m
    if (typeof showing !== 'undefined' && showing) tellDetails()
    return m
  })
  .catch(() => undefined)
let mixApiRef = null
const mixMod = import('/mix.js')
  .then((m) => (mixApiRef = m))
  .catch(() => undefined)

let mediaApiRef = null
let mediaPlayer = null
let pendingMediaActivate = null
let songArtCache = { key: null, artwork: null }
const mediaArtwork = [
  { src: new URL('/icon-192.png', location.href).href, sizes: '192x192', type: 'image/png' },
  { src: new URL('/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' },
]
function ensureMediaPlayer() {
  if (mediaPlayer || !mediaApiRef) return mediaPlayer
  mediaPlayer = mediaApiRef.createMediaPlayer({
    capturing,
    artworkUrls: mediaArtwork,
    onWake: () => {
      if (!listening?.audioContext || mediaPlayer?.isPaused()) return
      placeSounds(listening.audioContext)
      singSoon()
    },
    onTick: () => {
      if (!listening || mediaPlayer?.isPaused()) return
      const t = Date.now()
      for (const spec of loopSpecs) {
        if (t - spec.lastAt >= spec.ms) {
          spec.lastAt = t
          try {
            spec.then()
          } catch {}
        }
      }
    },
    onResume: (pausedMs) => {
      if (!listening?.audioContext) return
      if (replay || playlist) {
        // Shift active Song timelines forward by the exact pause duration so replay/playlist resumes seamlessly
        for (const song of songs.values()) {
          if (Number.isFinite(song.airing.begins)) song.airing.begins += pausedMs
        }
        placeSounds(listening.audioContext)
        singSoon()
      } else if (pausedMs > 2000) {
        // Live radio paused for >2s: rejoin cleanly at the current live broadcast moment
        const { output, audioContext } = listening
        stopListening()
        listenLive(output, audioContext)
      }
    },
  })
  return mediaPlayer
}
const mediaMod = import('/media.js')
  .then((m) => {
    mediaApiRef = m
    const player = ensureMediaPlayer()
    if (pendingMediaActivate && player) {
      const { ctx, audio } = pendingMediaActivate
      pendingMediaActivate = null
      player.activate(ctx, audio)
      if (typeof showing !== 'undefined' && showing) tellDetails()
    }
    return m
  })
  .catch(() => undefined)

// Idle-state controller: cuts GPU, audio, and polling while idle (ended without autoplay,
// untouched front page after grace, or quiet/disconnected radio) and wakes cleanly to `/`.
let idleApiRef = null
let idleCtrl = null
let pendingIdleOp = null
let latestRevealMeta = null

function recordIdleReveal(tactus) {
  if (!tactus || typeof tactus !== 'object') return
  const meta = {
    lastRevealAt: tactus.lastRevealAt,
    revealed: tactus.revealed,
  }
  latestRevealMeta = meta
  idleCtrl?.recordReveal(meta)
}

function isIdleDisabled() {
  return (typeof capturing !== 'undefined' && capturing) || (typeof looking !== 'undefined' && looking)
}

function isUiBusy() {
  const panelOpen = typeof panel !== 'undefined' && panel && !panel.hidden
  const dialogOpen = typeof songsDialog !== 'undefined' && Boolean(songsDialog?.open)
  const ikuOpen = typeof ikuApiRef !== 'undefined' && Boolean(ikuApiRef?.isOpen?.())
  return Boolean(panelOpen || dialogOpen || ikuOpen)
}

function clearPendingMediaActivate() {
  if (!pendingMediaActivate) return
  try {
    pendingMediaActivate.audio?.pause?.()
  } catch {}
  pendingMediaActivate = null
}

function handleEnterIdle() {
  clearTimeout(stateSyncTimer)
  stateSyncTimer = undefined
  for (const loop of loops.splice(0)) clearInterval(loop)
  loopSpecs.length = 0
  generation++
  signalFreeze()
  bridgeEnds()
  rezzy.away()
  window.space?.setPaused?.(true)
  radioViewCtrl?.setActive?.(false)
  clearPendingMediaActivate()
  if (listening) {
    mediaPlayer?.setSkipHandlers({ next: null, prev: null })
    mediaPlayer?.setPositionState(null)
    mediaPlayer?.deactivate()
    const ctx = listening.audioContext
    const hadSound = activeSources.size > 0 || Boolean(reverbSpace) || echoSpaces.size > 0
    stopAllSounds(ctx)
    const idleGen = generation
    if (hadSound) {
      // Wait for the 120ms anti-snap fade-out ramp to complete before suspending hardware audio
      setTimeout(() => {
        if (idleGen === generation && idleCtrl?.isIdle()) ctx.suspend().catch(() => {})
      }, 180)
    } else {
      ctx.suspend().catch(() => {})
    }
    songs.clear()
  }
  if (preloading) {
    const abandoned = preloading
    preloading = undefined
    abandoned.ready.then((r) => r?.prepared && songs.delete(r.prepared.place))
  }
  if (preloadingPlaylist) {
    const abandoned = preloadingPlaylist
    preloadingPlaylist = undefined
    abandoned.ready.then((r) => r?.first && songs.delete(r.first.place))
  }
}

function handleExitIdle() {
  window.space?.setPaused?.(false)
}

function upgradeToFrontPage(nextRelease) {
  if (reloading) return
  reloading = true
  const targetRelease = nextRelease ?? queued.release
  if (targetRelease) {
    try {
      sessionStorage.setItem('ikuradio:reloaded', targetRelease)
    } catch {}
  }
  location.assign(withReveal('/'))
}

async function returnToLiveFrontPage({ releaseChanged, pulse } = {}) {
  if (releaseChanged || queued.radio) {
    upgradeToFrontPage(pulse?.release ?? queued.release)
    return
  }
  clearPendingMediaActivate()
  const prevCtx = listening?.audioContext
  if (listening) {
    stopListening()
    mediaPlayer?.deactivate()
    listening = undefined
  } else {
    clearTimeout(stateSyncTimer)
    stateSyncTimer = undefined
    if (preloading) {
      const abandoned = preloading
      preloading = undefined
      abandoned.ready.then((r) => r?.prepared && songs.delete(r.prepared.place))
    }
    if (preloadingPlaylist) {
      const abandoned = preloadingPlaylist
      preloadingPlaylist = undefined
      abandoned.ready.then((r) => r?.first && songs.delete(r.first.place))
    }
    songs.clear()
  }
  if (prevCtx) {
    resetAudioBuses()
    prevCtx.close?.().catch(() => {})
  }

  replay = undefined
  playlist = undefined
  frequency = undefined
  entry = false
  loadingEnds()
  signalReset()
  document.getElementById('output')?.replaceChildren()
  document.getElementById('status')?.replaceChildren()
  // Clear any SSR `data-served` locks from `/s/...` or `/p/...` so `/` renders fresh state
  for (const id of ['details', 'mood', 'composition', 'structure', 'musicianism', 'choir', 'offered']) {
    document.getElementById(id)?.removeAttribute('data-served')
  }
  showing = undefined
  const controls = document.getElementById('controls')
  if (controls) controls.style.display = ''
  if (location.pathname !== '/') {
    history.pushState(null, '', withReveal('/'))
  }
  calendarInfo = undefined
  Object.assign(received, { total: undefined, rows: [], asked: new Set(), at: 0, frequency: undefined })
  tellReplay()
  tellDetails()
  window.space?.setPaused?.(false)

  if (calendarMode) {
    const prep = document.getElementById('preparing')
    if (prep) prep.hidden = false
    document.getElementById('play').hidden = true
    const tactus = await Promise.race([askRadio().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 4000))])
    if (tactus?.release && running && tactus.release !== running && reloadedFor() !== tactus.release) {
      upgradeToFrontPage(tactus.release)
      return
    }
    if (listening) return
    tellReplay()
    if (calendarInfo?.today) revealPlay()
    else if (prep) prep.hidden = true
    if (!stateSyncTimer) scheduleStateSync(calendarInfo)
  } else {
    revealPlay()
    const tactus = await askRadio().catch(() => undefined)
    if (tactus?.release && running && tactus.release !== running && reloadedFor() !== tactus.release) {
      upgradeToFrontPage(tactus.release)
      return
    }
    if (listening) return
    if (tactus?.playing?.song) tuneSpace(tactus.playing.song)
  }
  armCurrentFrontGrace()
}

function ensureIdleController() {
  if (idleCtrl || !idleApiRef || isIdleDisabled()) return idleCtrl
  idleCtrl = idleApiRef.createIdleController({
    pulseUrl: withReveal(`${radio}/pulse`),
    calendarMode,
    currentRelease: running || '',
    isBusy: isUiBusy,
    hasQueuedUpgrade: () => queued.radio,
    reloadedFor,
    onEnterIdle: handleEnterIdle,
    onExitIdle: handleExitIdle,
    onWakeToFront: (detail) => void returnToLiveFrontPage(detail),
  })
  if (latestRevealMeta) idleCtrl.recordReveal(latestRevealMeta)
  return idleCtrl
}

function enterIdle(reason, opts) {
  if (isIdleDisabled()) return
  const ctrl = ensureIdleController()
  if (ctrl) {
    pendingIdleOp = null
    ctrl.enter(reason, opts)
  } else {
    pendingIdleOp = { op: 'enter', reason, opts }
  }
}

function frontIdleReason() {
  if (playlist) return 'front-playlist'
  if (replay) return 'front-song'
  return 'front-live'
}

function armCurrentFrontGrace() {
  if (isIdleDisabled() || listening) return
  const reason = frontIdleReason()
  const ctrl = ensureIdleController()
  if (ctrl) {
    pendingIdleOp = null
    ctrl.armFrontGrace(reason)
  } else {
    pendingIdleOp = { op: 'arm', reason }
  }
}

function exitIdleForPlayback() {
  pendingIdleOp = null
  idleCtrl?.exit()
  if (listening?.audioContext) {
    listening.audioContext.resume().catch(() => {})
    if (!capturing) {
      const player = ensureMediaPlayer()
      if (player && !player.isActive()) player.activate(listening.audioContext)
    }
  }
}

const idleMod = import('/idle.js')
  .then((m) => {
    idleApiRef = m
    const ctrl = ensureIdleController()
    if (ctrl && pendingIdleOp) {
      const queuedOp = pendingIdleOp
      pendingIdleOp = null
      if (queuedOp.op === 'enter') ctrl.enter(queuedOp.reason, queuedOp.opts)
      else if (queuedOp.op === 'arm' && !listening) ctrl.armFrontGrace(queuedOp.reason)
    }
    return m
  })
  .catch(() => undefined)

/** Per-occurrence key for vocal takes when performing live (so repeated chorus lines are sung fresh). */
const voiceKeyOf = (recording) =>
  recording?.take && livePerformance ? `${recording.id}@${Math.round((recording.at ?? 0) * 1000)}` : recording.id

const choir = { throats: undefined, dict: undefined, dictText: undefined, idle: [], takes: [], jobs: new Map(), next: 0, failed: false }

/** Whether a take needs the English CMU dictionary (Finnish and Spanish use Chimera's built-in G2P). */
const needsCmudict = (take) => !take?.lang || take.lang === 'en'

/** Compiles Chimera WASM once on the main thread so all Workers instantiate instantly. */
async function compileThroat() {
  const response = await fetch('/throat/chimera.wasm')
  if (!response.ok) throw new Error(`the throat: ${response.status}`)
  if (typeof WebAssembly.compileStreaming === 'function') {
    try {
      return await WebAssembly.compileStreaming(response.clone())
    } catch {}
  }
  return WebAssembly.compile(await response.arrayBuffer())
}

/** Fetches and decompresses the English CMU dictionary lazily, at most once. */
function loadCmudict() {
  choir.dict ??= fetch('/throat/cmudict.txt.gz')
    .then(async (r) => {
      if (!r.ok) throw new Error(`the dictionary: ${r.status}`)
      const text = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()
      choir.dictText = text
      return text
    })
    .then((text) => {
      singSoon()
      return text
    })
  return choir.dict
}

/**
 * Opens the throats, once: the WASM engine is compiled once and instantiated in
 * parallel Workers; each Worker joins `choir.idle` the instant it is ready so
 * the first take begins immediately without waiting for the slowest Worker.
 * The English CMU dictionary is loaded only when an English take is needed.
 */
function openThroats({ wantDict = false } = {}) {
  if (wantDict) void loadCmudict()
  choir.throats ??= (async () => {
    const engine = await compileThroat()
    const dictionary = wantDict ? await loadCmudict() : (choir.dictText ?? '')
    let openedAny = false
    await Promise.all(
      Array.from({ length: throatCount }, async () => {
        const worker = new Worker('/throat-worker.js', { type: 'module' })
        const answer = await new Promise((resolve) => {
          worker.onmessage = ({ data }) => resolve(data)
          worker.onerror = (error) => resolve({ opened: false, error: String(error.message ?? error) })
          worker.postMessage({ open: { engine, dictionary } })
        })
        if (!answer.opened) {
          worker.terminate()
          return
        }
        openedAny = true
        worker.hasDict = Boolean(answer.hasDict)
        worker.onmessage = ({ data }) => sung(worker, data)
        choir.idle.push(worker)
        singSoon()
      }),
    )
    if (!openedAny) throw new Error('no throat would open')
  })().catch((error) => {
    // a page that cannot sing still plays the Music and types the words
    console.warn(`the page cannot sing: ${error}`)
    choir.failed = true
    for (const take of choir.takes.splice(0)) lose(take)
  })
  return choir.throats
}

/** When a take is wanted by, on the Tactus: its moment, or, for a Song not yet begun, as if it began now. */
function dueOf({ song, at }) {
  // a Song with an intro, not yet begun, begins when the intro has played
  const begins = Number.isFinite(song.airing.begins) ? song.airing.begins : now() + (song.intro?.seconds ?? 0) * 1000
  return begins + at * 1000
}

/** A take that will not be sung: its Song goes on without it. */
function lose({ song, id }) {
  song.gone.add(id)
  song.missing = song.gone.size
  song.done?.()
}

/** Asks for a take to be sung, for the first moment it is heard in its Song. */
function wantSung(song, recording, key = voiceKeyOf(recording), plan) {
  const body = recording.body ?? song.session.singers?.[recording.voice ?? 0]?.body ?? 'female'
  const wantDict = needsCmudict(recording.take)
  choir.takes.push({ song, id: key, take: recording.take, body, plan, at: recording.at, seconds: recording.seconds ?? 0, wantDict })
  if (choir.failed) lose(choir.takes.pop())
  else openThroats({ wantDict })
}

/** Gives every idle throat the take due soonest, prioritizing opening-stretch takes before playback starts. */
function singSoon() {
  if (!choir.idle.length || !choir.takes.length) return
  const moment = now()
  // takes of Songs let go, and takes whose moment is already over, are not sung
  choir.takes = choir.takes.filter(
    (t) => songs.get(t.song.place) === t.song && dueOf(t) + t.seconds * 1000 > moment,
  )
  const isUrgent = (t) => !t.song.startable && Boolean(t.song.firstIds?.has(t.id))
  choir.takes.sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a)) || dueOf(a) - dueOf(b))
  const hasUrgent = choir.takes.some(isUrgent)
  while (choir.idle.length && choir.takes.length) {
    const idx = choir.takes.findIndex((t) => {
      if (hasUrgent && !isUrgent(t)) return false
      if (t.song.preloadOnly && t.song.startable) return false
      if (!isUrgent(t) && dueOf(t) - moment >= singingAhead * 1000) return false
      if (t.wantDict && !choir.dictText) return false
      return true
    })
    if (idx < 0) break
    const [take] = choir.takes.splice(idx, 1)
    const worker = choir.idle.pop()
    const job = choir.next++
    choir.jobs.set(job, take)
    const msg = { job, take: take.take, body: take.body, ...(take.plan ? { plan: take.plan } : {}) }
    if (take.wantDict && !worker.hasDict && choir.dictText) {
      msg.dictionary = choir.dictText
      worker.hasDict = true
    }
    worker.postMessage(msg)
  }
}

/** A take, sung: kept until it has been heard, and the throat sings on. */
function sung(worker, { job, samples, metrics, error }) {
  const take = choir.jobs.get(job)
  choir.jobs.delete(job)
  choir.idle.push(worker)
  if (take) {
    if (error) {
      console.warn(`a take could not be sung: ${error}`)
      lose(take)
    } else if (songs.get(take.song.place) === take.song) {
      take.song.voices.set(take.id, samples)
      if (metrics) take.song.voiceMetrics.set(take.id, metrics)
      take.song.fetched++
      take.song.done?.()
    }
  }
  singSoon()
}


// The intro (plan "Intro with Rezzy"). A Song made with one has four bars of
// music before its moment 0, and a DJ may speak over them. It is heard only
// by a visit: the page whose first entry is the Song's own. The intro lies
// before the Song's beginning, so everything else keeps its place; here it is
// only added to what the page will place, with the DJ's speech, if the Archive
// keeps one, sung by the page's own throat and moved by the DJ's own movements
// (dj.js: what a DJ sounds and looks like is the same for every Song).

// The speaking throat, apart from the choir's: Chimera's Speak mode, built
// from its own pinned revision (speech.js, throat/speech/), in a Worker of its
// own, opened only when a DJ has something to say. It never sings.
const speaking = { opened: undefined, jobs: new Map(), next: 0 }

function openSpeaking() {
  speaking.opened ??= (async () => {
    const [engine, dictionary] = await Promise.all([
      fetch('/throat/speech/chimera.wasm').then((r) => {
        if (!r.ok) throw new Error(`the speaking throat: ${r.status}`)
        return r.arrayBuffer()
      }),
      fetch('/throat/speech/cmudict.txt.gz').then(async (r) => {
        if (!r.ok) throw new Error(`the speaking dictionary: ${r.status}`)
        return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()
      }),
    ])
    const worker = new Worker('/speech-worker.js', { type: 'module' })
    const answer = await new Promise((resolve) => {
      worker.onmessage = ({ data }) => resolve(data)
      worker.onerror = (error) => resolve({ opened: false, error: String(error.message ?? error) })
      worker.postMessage({ open: { engine, dictionary } })
    })
    if (!answer.opened) throw new Error(answer.error)
    worker.onmessage = ({ data }) => {
      const job = speaking.jobs.get(data.job)
      speaking.jobs.delete(data.job)
      if (job) data.error ? job.reject(new Error(data.error)) : job.resolve(data)
    }
    return worker
  })()
  return speaking.opened
}

/** Says a request with the speaking throat: its samples, metrics, when the speech ends, and each sound it says and when. */
async function say(request, { safe = false } = {}) {
  const worker = await openSpeaking()
  return new Promise((resolve, reject) => {
    const job = speaking.next++
    speaking.jobs.set(job, { resolve, reject })
    worker.postMessage({ job, say: request, safe })
  })
}

/** Builds a versioned Archive Session URL so rewritten/rewound Songs bypass browser & CDN caches. */
function archiveSessionUrl(path, archive, version = seenArchive) {
  const url = new URL(path, archive)
  if (version) url.searchParams.set('v', version)
  return url.href
}

/** The recordings of a Song's intro: its music, and a DJ's speech if there is one; none if it has no intro. Sets `song.intro`. */
async function introOf(song, airing) {
  // an intro is made after its Song has aired, and kept beside the Session; the Songs
  // made while intros were still made with their Songs have theirs inside it
  const intro =
    song.session.intro ??
    (await fetch(archiveSessionUrl(`sessions/intro-${airing.song}.json`, airing.archive))
      .then((r) => (r.ok ? r.json() : undefined))
      .catch(() => undefined))
  if (!intro) return []
  const recordings = [{ ...intro.recording, kind: 'bed', intro: true }]
  song.intro = { seconds: intro.seconds }
  const dj = globalThis.djs?.rezzy
  if (!dj) return recordings
  const declaration = await fetch(archiveSessionUrl(`sessions/dj-${dj.name}-${airing.song}.json`, airing.archive))
    .then((r) => (r.ok ? r.json() : undefined))
    .catch(() => undefined)
  const said = declaration?.parts?.intro
  if (!said?.speech?.text) return recordings
  // a DJ has something to say: they may begin to walk on, while it is being said
  song.intro.coming = true
  // a promo has less time: fewer sentences, said faster (see `briefIntro`)
  const words = shortened ? briefly(said.speech.text) : said.speech.text
  const squeeze = shortened ? (said.speech.squeeze ?? 1) * briefIntro.speed : said.speech.squeeze
  // a page that cannot speak still plays the intro's music
  const spoken = await say(dj.request(words, squeeze)).catch((error) => {
    console.warn(`the page cannot speak: ${error}`)
    return undefined
  })
  if (!spoken) return recordings
  // a promo's intro lasts as long as its speech and a short tail; what comes before is not heard,
  // as if the page had joined the intro late, and the speech follows the Song's moment 0 back
  if (shortened) song.intro.seconds = Math.min(intro.seconds, briefIntro.lead + spoken.end + briefIntro.tail)
  const at = shortened ? -song.intro.seconds + briefIntro.lead : -intro.seconds + said.at
  const id = `dj-${dj.name}-${airing.song}`
  // the speech is already samples: it is heard like a take the page sang, and never fetched
  song.voices.set(id, spoken.samples)
  recordings.push({ id, said: true, at, kind: 'voice', voice: 'dj', seconds: spoken.end, gain: 0.9 })
  song.intro.speech = { title: dj.title, at, seconds: spoken.end, words, moves: dj.movements(spoken.segments) }
  return recordings
}

/** How many background Recordings are fetched in parallel once the opening stretch is here. */
const fetching = 3
/** How much of a Song, in seconds from where it is joined, must be here before it begins (> `ahead`). */
const startingStretch = 10

function prepare(airing) {
  if (songs.has(placeOf(airing))) return songs.get(placeOf(airing))
  const place = placeOf(airing)
  const song = { place, airing, session: undefined, files: new Map(), voices: new Map(), voiceMetrics: new Map(), uses: new Map(), gone: new Set(), ready: false, startable: false, fetched: 0, needed: 0, missing: 0, first: 0, firstReady: 0, firstIds: new Set() }
  songs.set(place, song)
  let started
  song.starting = new Promise((resolve) => (started = resolve))
  song.preparing = (async () => {
    const sessionHref = (() => {
      const u = new URL(airing.session, location.href)
      if (seenArchive && !u.searchParams.has('v')) u.searchParams.set('v', seenArchive)
      return u.href
    })()
    song.session = await fetch(sessionHref, { priority: 'high' }).then((r) => r.json())
    // a visit to the Song's page hears its intro first, before its moment 0. It is made ready
    // alongside the Song, not before it: the intro's speech takes the throats' time, and the
    // takes are sung meanwhile. The Song may begin once both are ready.
    const introducing = (airing.visit ? introOf(song, airing) : Promise.resolve([])).catch(() => [])
    let introduced
    // joined late, a listener needs nothing that is already over
    const from = Number.isFinite(airing.begins) ? Math.max(0, (now() - airing.begins) / 1000) : 0
    const heard = song.session.recordings
      .filter(({ at, seconds, fade }) => seconds === undefined || at + seconds + (fade ?? 0) > from)
    heard.sort((a, b) => a.at - b.at)
    song.heard = new Set(heard)
    // Pre-plan a fresh live choir performance for this playthrough (coordinated across lead & harmonies)
    const [choirApi] = await Promise.all([choirMod, mixMod])
    song.plans = choirApi ? choirApi.planChoirPerformance(song.session, liveSeedParam || choirApi.freshSeed(), { live: livePerformance }) : new Map()
    // the Music is fetched; voices with takes, spoken lines, and procedural synth tracks are made locally
    const isLocal = (r) => Boolean(r.take || r.said || r.speech || r.synth)
    const ids = [...new Set(heard.filter((r) => !isLocal(r)).map(({ id }) => id))]
    const takes = new Map()
    const speeches = new Map()
    const synths = new Map()
    for (const recording of heard) {
      if (recording.take) {
        const key = voiceKeyOf(recording)
        if (!takes.has(key)) takes.set(key, { key, recording, plan: song.plans.get(key) })
        song.uses.set(key, (song.uses.get(key) ?? 0) + 1)
      } else if (recording.speech) {
        if (!speeches.has(recording.id)) speeches.set(recording.id, recording)
        song.uses.set(recording.id, (song.uses.get(recording.id) ?? 0) + 1)
      } else if (recording.synth) {
        if (!synths.has(recording.id)) synths.set(recording.id, recording)
        song.uses.set(recording.id, (song.uses.get(recording.id) ?? 0) + 1)
      }
    }
    const first = new Set(heard.filter(({ at }) => at < from + startingStretch).map((r) => voiceKeyOf(r)))
    if (!first.size && heard[0]) first.add(voiceKeyOf(heard[0]))
    const localFirst = new Set(heard.filter((r) => isLocal(r) && first.has(voiceKeyOf(r))).map((r) => voiceKeyOf(r)))
    let bedGrace = false
    let bedGraceTimer
    song.needed = ids.length + takes.size + speeches.size + synths.size
    song.first = first.size
    song.firstIds = first
    const here = (id) => song.files.has(id) || song.voices.has(id) || song.gone.has(id)
    song.done = () => {
      song.firstReady = [...first].filter(here).length
      if (song.startable || !introduced) return
      const localReady = [...localFirst].every(here)
      if (song.firstReady < first.size && !(bedGrace && localReady && localFirst.size > 0)) return
      clearTimeout(bedGraceTimer)
      song.startable = true
      started()
      singSoon()
    }
    // On live broadcasts, if opening remote beds stall over a degraded network for >7s while local
    // Chimera vocals/synths are already synthesized, start singing rather than staying silent; beds
    // fade in seamlessly at their exact live offset once they finish downloading.
    if (Number.isFinite(airing.begins) && localFirst.size > 0 && ids.some((id) => first.has(id))) {
      bedGraceTimer = setTimeout(() => {
        if (songs.get(place) !== song || song.startable) return
        bedGrace = true
        song.done()
      }, 7000)
    }
    for (const { key, recording, plan } of takes.values()) wantSung(song, recording, key, plan)
    for (const recording of speeches.values()) {
      say(recording.speech, { safe: true })
        .then(({ samples, metrics }) => {
          song.voices.set(recording.id, samples)
          if (metrics) song.voiceMetrics.set(recording.id, metrics)
          song.fetched++
          song.done()
        })
        .catch(() => {
          song.gone.add(recording.id)
          song.missing = song.gone.size
          song.done()
        })
    }
    if (synths.size) {
      ;(async () => {
        for (const recording of synths.values()) {
          await new Promise((resolve) => setTimeout(resolve, 0))
          try {
            const samples = globalThis.ikuradioSynth?.render(recording.synth)
            if (samples) {
              song.voices.set(recording.id, samples)
              song.fetched++
            } else {
              song.gone.add(recording.id)
              song.missing = song.gone.size
            }
          } catch {
            song.gone.add(recording.id)
            song.missing = song.gone.size
          }
          song.done()
        }
      })()
    }
    // throats opened already, while the Session was fetched, are idle and are given the first takes now
    singSoon()
    const fetchOne = async (id, priority = 'auto') => {
      for (let attempt = 0; ; attempt++) {
        try {
          const url = new URL(`recordings/${id}`, airing.archive)
          const response = await fetch(url, { priority })
          // a Song whose voices were lost before the Archive kept everything;
          // its words remain, and the rest of it is not asked for
          if ((response.status === 403 || response.status === 404) && attempt >= 1) return false
          if (!response.ok) throw new Error(`${response.status}`)
          song.files.set(id, await response.arrayBuffer())
          song.fetched++
          return true
        } catch {
          // the Archive is busy, or the way to it; ask again, a little later
          await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, 500 * 2 ** attempt)))
        }
      }
    }
    // Two-phase priority fetch: focus 100% of network bandwidth on the opening stretch first,
    // then stream the remaining beds in chronological order once the Song can begin.
    const urgentIds = ids.filter((id) => first.has(id))
    const laterIds = ids.filter((id) => !first.has(id))
    const fetchQueue = async (queue, concurrency, priority) => {
      let aborted = false
      const worker = async () => {
        while (queue.length && !aborted) {
          const id = queue.shift()
          if (!(await fetchOne(id, priority))) {
            aborted = true
            for (const lost of [id, ...queue.splice(0)]) song.gone.add(lost)
            song.missing = song.gone.size
          }
          song.done()
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, worker))
      return !aborted
    }
    // the intro joins the Song when it is ready: its recordings are heard like any other
    const joining = introducing.then(async (recordings) => {
      heard.push(...recordings)
      for (const recording of recordings) song.heard.add(recording)
      song.session.recordings.push(...recordings)
      for (const recording of recordings) if (recording.at < from + startingStretch) first.add(recording.id)
      song.first = first.size
      introduced = recordings
      song.done()
      for (const recording of recordings) {
        if (isLocal(recording)) continue
        song.needed++
        if (!(await fetchOne(recording.id, 'high'))) song.gone.add(recording.id)
        song.done()
      }
    })
    const urgentOk = urgentIds.length ? await fetchQueue(urgentIds, 2, 'high') : true
    await joining
    if (urgentOk && laterIds.length) {
      await fetchQueue(laterIds, fetching, 'low')
    } else if (!urgentOk) {
      for (const lost of laterIds) song.gone.add(lost)
      song.missing = song.gone.size
      song.done()
    }
    song.ready = true
  })().catch(() => {
    // a Session that cannot be read is forgotten, and asked for again
    songs.delete(place)
    started()
  })
  return song
}

/** Lets go of Songs that have ended. Their words stay on the page; their sounds do not. */
function forget() {
  for (const [name, song] of songs) {
    const ends = song.airing.begins + song.airing.seconds * 1000
    if (now() - ends > 30_000) songs.delete(name)
  }
}

function createGain(audioContext, gainValue) {
  const gain = audioContext.createGain()
  gain.gain.value = gainValue
  return { in: gain, gain, out: gain }
}

function createDelay(audioContext, delayValue, gainValue) {
  // Now, create a gain node (to control the volume of the echo)
  const gain = createGain(audioContext, gainValue)

  // And a delay node
  const delay = audioContext.createDelay(60)
  delay.delayTime.value = delayValue
  delay.connect(gain.in)

  // Connect the gain back to the delay to create a feedback loop
  gain.out.connect(delay)

  return { in: delay, gain: gain.in, out: gain.out }
}


// The mix by ear: music beds, procedural tracks, spoken lines, and legacy pre-take
// recordings use `mix.js` (`-19.0 LUFS` beds, `-16.5 LUFS` spoken). Live Chimera
// singing takes are mixed 100% in the browser from their own rendered PCM via
// `mix.js` (`measureVoice` + `voiceMix`), preserving quiet-vs-loud dynamics while
// keeping bright/ringy singers seated comfortably on the music.
const voiceLoudness = -16.5
const bedsUnder = 2.0
const mostRaised = 12
const ceiling = -1
function levelOf(recording) {
  if (mixApiRef?.levelOf) return mixApiRef.levelOf(recording)
  const { kind, gain, loudness } = recording
  if (!loudness) return gain ?? 1
  const scaledTrack = kind === 'drone' || kind === 'pulse' || kind === 'drums' || kind === 'bass'
  if (scaledTrack && gain !== undefined && gain <= 0) return 0
  const wanted =
    kind === 'voice' || kind === 'spoken'
      ? voiceLoudness + 20 * Math.log10(Math.max(1e-4, gain ?? 1))
      : scaledTrack
        ? voiceLoudness - bedsUnder + 20 * Math.log10(Math.max(1e-4, gain ?? 1))
        : voiceLoudness - bedsUnder
  const raise = Math.min(mostRaised, wanted - loudness.lufs, ceiling - loudness.peak)
  return 10 ** (raise / 20)
}

// Scientist's live effect rack state & Web Audio node handles (driven by the secret "iku knob").
// All defaults match the Receiver's tuned acoustic baseline byte-for-byte.
const rackDefaults = Object.freeze({
  voiceOn: true,
  voiceDb: 0,
  bandDb: 0,
  glueOn: true,
  glueDrive: 0.45,
  echoOn: true,
  echoMix: 0.2,
  echoShapeOn: true,
  echoWarmth: 0.55,
  limiterOn: true,
  limiterCeiling: -6,
})
const rackState = { ...rackDefaults }
let rackNodes = {}
const rackListeners = new Set()

function rackSmooth(param, value, audioContext, immediate = false) {
  if (!param) return
  if (immediate || !audioContext) {
    param.value = value
  } else {
    param.setTargetAtTime(value, audioContext.currentTime, 0.025)
  }
}

function applyRackToNodes(immediate = false) {
  const ctx = rackNodes.ctx
  if (!ctx) return
  const s = rackState
  const voiceGain = s.voiceOn ? 10 ** (s.voiceDb / 20) : 0
  const bandGain = 10 ** (s.bandDb / 20)
  rackSmooth(rackNodes.voiceBus?.gain, voiceGain, ctx, immediate)
  rackSmooth(rackNodes.musicBus?.gain, bandGain, ctx, immediate)

  rackSmooth(rackNodes.glueWet?.gain, s.glueOn ? 1 : 0, ctx, immediate)
  rackSmooth(rackNodes.glueDry?.gain, s.glueOn ? 0 : 1, ctx, immediate)
  rackSmooth(rackNodes.glue?.threshold, -8 - 20 * s.glueDrive, ctx, immediate)
  rackSmooth(rackNodes.glue?.ratio, 1.7 + 4.0 * s.glueDrive, ctx, immediate)

  rackSmooth(rackNodes.echoSend?.gain, s.echoOn ? 1 : 0, ctx, immediate)
  rackSmooth(rackNodes.echoFb?.gain, s.echoOn ? s.echoMix : 0, ctx, immediate)

  const shape = s.echoShapeOn
  const lpHz = 5200 * (1100 / 5200) ** s.echoWarmth
  const pocketDb = -1.5 - 6.36 * s.echoWarmth
  rackSmooth(rackNodes.echoFiltWet?.gain, shape ? 1 : 0, ctx, immediate)
  rackSmooth(rackNodes.echoFiltDry?.gain, shape ? 0 : 1, ctx, immediate)
  rackSmooth(rackNodes.echoLpWet?.gain, shape ? 1 : 0, ctx, immediate)
  rackSmooth(rackNodes.echoLpDry?.gain, shape ? 0 : 1, ctx, immediate)
  rackSmooth(rackNodes.echoLp?.frequency, lpHz, ctx, immediate)
  rackSmooth(rackNodes.echoPocket?.gain, pocketDb, ctx, immediate)

  rackSmooth(rackNodes.masterWet?.gain, s.limiterOn ? 1 : 0, ctx, immediate)
  rackSmooth(rackNodes.masterDry?.gain, s.limiterOn ? 0 : 1, ctx, immediate)
  rackSmooth(rackNodes.out?.threshold, s.limiterCeiling, ctx, immediate)
}

const rackCtrl = {
  defaults: rackDefaults,
  get: () => ({ ...rackState }),
  set(patch) {
    Object.assign(rackState, patch)
    applyRackToNodes(false)
    for (const fn of rackListeners) fn(rackCtrl.get())
  },
  reset() {
    Object.assign(rackState, rackDefaults)
    applyRackToNodes(false)
    for (const fn of rackListeners) fn(rackCtrl.get())
  },
  subscribe(fn) {
    rackListeners.add(fn)
    return () => rackListeners.delete(fn)
  },
  meters() {
    return {
      active: Boolean(rackNodes.ctx && rackNodes.ctx.state === 'running'),
      glueGr: rackNodes.glue && rackState.glueOn ? Math.min(0, rackNodes.glue.reduction || 0) : 0,
      limiterGr: rackNodes.out && rackState.limiterOn ? Math.min(0, rackNodes.out.reduction || 0) : 0,
    }
  },
}

// Live per-component & per-singer stem mute/solo controller for the hidden Radio View.
// Allows turning individual tracks (`bed`, `drone`, `pulse`, `drums`, `bass`, `spoken`,
// `voice`) and individual choir voices (`voice:0`..`voice:7`) or spatial FX sends on/off
// smoothly without clicks on currently playing audio.
const stemMuted = new Set()
const stemSoloed = new Set()
let stemSpaceFxOn = true
const stemListeners = new Set()

function stemEffectiveGain(trackKey, voiceKey) {
  if (trackKey === 'dj') return stemMuted.has('dj') ? 0 : 1
  if (stemSoloed.size > 0) {
    if (voiceKey && stemSoloed.has(voiceKey)) return 1
    if (stemSoloed.has(trackKey)) return voiceKey && stemMuted.has(voiceKey) ? 0 : 1
    return 0
  }
  if (stemMuted.has(trackKey)) return 0
  if (voiceKey && stemMuted.has(voiceKey)) return 0
  return 1
}

function applyStemsToActive(immediate = false) {
  const ctx = rackNodes.ctx
  for (const entry of activeSources) {
    if (!entry.stemGain) continue
    const g = stemEffectiveGain(entry.trackKey, entry.voiceKey)
    rackSmooth(entry.stemGain.gain, g, ctx, immediate)
  }
  if (reverbSpace?.wet) rackSmooth(reverbSpace.wet.gain, stemSpaceFxOn ? 0.68 : 0, ctx, immediate)
  for (const space of echoSpaces.values()) {
    if (space?.wet) rackSmooth(space.wet.gain, stemSpaceFxOn ? 0.72 : 0, ctx, immediate)
  }
}

function notifyStems() {
  const snap = stemCtrl.get()
  for (const fn of stemListeners) fn(snap)
}

const stemCtrl = {
  get: () => ({
    muted: [...stemMuted],
    soloed: [...stemSoloed],
    spaceFxOn: stemSpaceFxOn,
    hasOverride: stemMuted.size > 0 || stemSoloed.size > 0 || !stemSpaceFxOn,
  }),
  isAudible: (trackKey, voiceKey) => stemEffectiveGain(trackKey, voiceKey) > 0,
  toggleMute(key) {
    if (stemMuted.has(key)) stemMuted.delete(key)
    else {
      stemMuted.add(key)
      stemSoloed.delete(key)
    }
    applyStemsToActive(false)
    notifyStems()
  },
  toggleSolo(key) {
    if (stemSoloed.has(key)) stemSoloed.delete(key)
    else {
      stemSoloed.add(key)
      stemMuted.delete(key)
    }
    applyStemsToActive(false)
    notifyStems()
  },
  toggleSpaceFx() {
    stemSpaceFxOn = !stemSpaceFxOn
    applyStemsToActive(false)
    notifyStems()
  },
  reset() {
    stemMuted.clear()
    stemSoloed.clear()
    stemSpaceFxOn = true
    applyStemsToActive(false)
    notifyStems()
  },
  subscribe(fn) {
    stemListeners.add(fn)
    return () => stemListeners.delete(fn)
  },
}

// Everything goes out through a gentle limiter (bypassable live from the iku rack),
// so that the moments when the whole choir and the Music swell together are held, not clipped.
let speakersIn
let out
let master
function speakers(audioContext) {
  if (!speakersIn) {
    speakersIn = audioContext.createGain()
    const masterWet = audioContext.createGain()
    const masterDry = audioContext.createGain()
    out = audioContext.createDynamicsCompressor()
    out.threshold.value = rackState.limiterCeiling
    out.knee.value = 6
    out.ratio.value = 12
    out.attack.value = 0.003
    out.release.value = 0.25
    // the one level the whole page sounds at, so a promo can fade all of it out
    master = audioContext.createGain()
    speakersIn.connect(masterWet)
    masterWet.connect(out)
    out.connect(master)
    speakersIn.connect(masterDry)
    masterDry.connect(master)
    master.connect(audioContext.destination)
    rackNodes.ctx = audioContext
    rackNodes.out = out
    rackNodes.masterWet = masterWet
    rackNodes.masterDry = masterDry
    applyRackToNodes(true)
  }
  return speakersIn
}

// The voices. Pure dry vocal path (no EQ on top of Chimera's physical vocal
// tract) through a gentle glue compressor so choir swells sit smoothly on the
// music. The half-second echo path is shaped separately so even the first repeat
// sits warm and far behind the singer without trampling word intelligibility
// (1.5–4.5 kHz): high-passed at 280 Hz, carved -5 dB around 2.2 kHz on the send,
// and progressively darkened through a 2.2 kHz low-pass inside the feedback loop.
let voiceBus
function voices(audioContext) {
  if (!voiceBus) {
    voiceBus = audioContext.createGain()
    const glueWet = audioContext.createGain()
    const glueDry = audioContext.createGain()
    const glue = audioContext.createDynamicsCompressor()
    glue.threshold.value = -17
    glue.knee.value = 12
    glue.ratio.value = 3.5
    glue.attack.value = 0.012
    glue.release.value = 0.16
    const voiceOut = audioContext.createGain()

    voiceBus.connect(glueWet)
    glueWet.connect(glue)
    glue.connect(voiceOut)
    voiceBus.connect(glueDry)
    glueDry.connect(voiceOut)
    voiceOut.connect(speakers(audioContext))

    const echoSend = audioContext.createGain()
    const echoFiltWet = audioContext.createGain()
    const echoFiltDry = audioContext.createGain()
    const echoHp = audioContext.createBiquadFilter()
    echoHp.type = 'highpass'
    echoHp.frequency.value = 280
    echoHp.Q.value = 0.7
    const echoPocket = audioContext.createBiquadFilter()
    echoPocket.type = 'peaking'
    echoPocket.frequency.value = 2200
    echoPocket.Q.value = 0.75
    echoPocket.gain.value = -5
    const echoDelay = audioContext.createDelay(60)
    echoDelay.delayTime.value = 0.5
    const echoLpWet = audioContext.createGain()
    const echoLpDry = audioContext.createGain()
    const echoLp = audioContext.createBiquadFilter()
    echoLp.type = 'lowpass'
    echoLp.frequency.value = 2200
    echoLp.Q.value = 0.7
    const echoFb = createGain(audioContext, 0.2)

    voiceOut.connect(echoSend)
    echoSend.connect(echoFiltWet)
    echoFiltWet.connect(echoHp)
    echoHp.connect(echoPocket)
    echoPocket.connect(echoDelay)
    echoSend.connect(echoFiltDry)
    echoFiltDry.connect(echoDelay)

    echoDelay.connect(echoLpWet)
    echoLpWet.connect(echoLp)
    echoLp.connect(echoFb.in)
    echoDelay.connect(echoLpDry)
    echoLpDry.connect(echoFb.in)
    echoFb.out.connect(echoDelay)
    echoFb.out.connect(speakers(audioContext))

    rackNodes.ctx = audioContext
    rackNodes.voiceBus = voiceBus
    rackNodes.glue = glue
    rackNodes.glueWet = glueWet
    rackNodes.glueDry = glueDry
    rackNodes.echoSend = echoSend
    rackNodes.echoFiltWet = echoFiltWet
    rackNodes.echoFiltDry = echoFiltDry
    rackNodes.echoPocket = echoPocket
    rackNodes.echoLp = echoLp
    rackNodes.echoLpWet = echoLpWet
    rackNodes.echoLpDry = echoLpDry
    rackNodes.echoFb = echoFb.gain
    applyRackToNodes(true)
  }
  return voiceBus
}

// A DJ's voice. It is not the choir's: no echo, which makes the words hard to
// hear, and the processing of a voice on the radio. The low end is cleared away
// and the warmth of a close microphone is given back, the presence where
// consonants are is lifted, the dynamics are held close, and a little grit
// from a worked valve is added. Everything is kept gentle, for the voice is
// young and quiet, and has not to sound like it is shouting.
let djBus
function dj(audioContext) {
  if (!djBus) {
    const filter = (type, frequency, { gain = 0, q = 0.7 } = {}) => {
      const node = audioContext.createBiquadFilter()
      node.type = type
      node.frequency.value = frequency
      node.gain.value = gain
      node.Q.value = q
      return node
    }
    const chain = [
      filter('highpass', 95),
      filter('lowshelf', 190, { gain: 3 }),
      filter('peaking', 3200, { gain: 4.5, q: 0.9 }),
      filter('lowpass', 13000),
    ]
    const squeeze = audioContext.createDynamicsCompressor()
    squeeze.threshold.value = -26
    squeeze.knee.value = 10
    squeeze.ratio.value = 5
    squeeze.attack.value = 0.004
    squeeze.release.value = 0.14
    // soft saturation: a tanh curve, only a little bent
    const grit = audioContext.createWaveShaper()
    const drive = 1.6
    grit.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(((i / 511.5) - 1) * drive) / Math.tanh(drive))
    grit.oversample = '2x'
    const makeup = audioContext.createGain()
    makeup.gain.value = 0.7
    djBus = chain[0]
    ;[...chain, squeeze, grit, makeup].reduce((from, to) => (from.connect(to), to))
    makeup.connect(speakers(audioContext))
  }
  return djBus
}

// The Music. Each bed lies under its section of the song, at its own
// loudness, without the voices' echo, and lets go softly at its end.
let musicBus
function music(audioContext) {
  if (!musicBus) {
    musicBus = audioContext.createGain()
    musicBus.connect(speakers(audioContext))
    rackNodes.ctx = audioContext
    rackNodes.musicBus = musicBus
    applyRackToNodes(true)
  }
  return musicBus
}
const letGoOf = 2.0 // seconds a bed takes to fade at its end when it carries no explicit tail
const minFadeOut = 0.12 // minimum de-click fade-out (120ms) so no sound is ever cut mid-wave
// While a DJ speaks, the music under them is this much lower, and rises again
// over the last seconds of the speech.
const ducked = 0.38
const risesOver = 3

// Where each singer stands, as this page hears them: the lead in the middle,
// the harmonies a little to either side, the way a small choir stands
// around its lead. Every singer is their own Recording, so the page may
// place them as it likes.
const stand = [0, -0.36, 0.36, -0.66, 0.66, -0.85, 0.85, 0]
const standingOf = (voice = 0) => stand[voice] ?? 0

/** How far ahead sounds are placed on the audio clock, in seconds. */
const ahead = 8

/** A take has had one of its moments; after its last, its samples are let go. */
function heardOnce(song, recording) {
  // only the moments that were waited for count: one already over when the page joined does not
  if (!song.heard.has(recording)) return
  const key = voiceKeyOf(recording)
  const left = (song.uses.get(key) ?? 1) - 1
  song.uses.set(key, left)
  if (left <= 0) {
    song.voices.delete(key)
    song.voiceMetrics?.delete(key)
  }
}

// Declarative browser-side spatial sends (hall reverb + tempo-synced stereo dub echo).
// Both ring out naturally across silence drops when a dry source stops, and are
// faded & reset cleanly on mode switches (`stopAllSounds`).
let reverbSpace
const echoSpaces = new Map()

/** Releases all cached Web Audio graph nodes tied to a closed AudioContext so a new AudioContext builds fresh buses. */
function resetAudioBuses() {
  speakersIn = undefined
  out = undefined
  master = undefined
  voiceBus = undefined
  djBus = undefined
  musicBus = undefined
  rackNodes = {}
  reverbSpace = undefined
  echoSpaces.clear()
}

function reverbImpulse(audioContext, duration = 3.8) {
  const sr = audioContext.sampleRate
  const length = Math.round(sr * duration)
  const buffer = audioContext.createBuffer(2, length, sr)
  // deterministic PRNG so every Receiver builds the same warm stereo hall
  let seed = 0x5f3759df
  const nextRand = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5
  }
  const early = [
    [0.019, 0.42, 0.18],
    [0.031, 0.22, 0.38],
    [0.047, 0.34, 0.2],
    [0.064, 0.16, 0.3],
    [0.083, 0.25, 0.24],
  ]
  const alpha = 0.22 // warm high-frequency damping across the hall tail
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < length; i++) {
      const t = i / sr
      const env = Math.pow(1 - t / duration, 2.4) * Math.exp(-t / 1.35)
      const white = nextRand() * 2
      lp += alpha * (white - lp)
      data[i] = lp * env * 0.48
    }
    for (const [at, gL, gR] of early) {
      const idx = Math.round(at * sr)
      if (idx < length) data[idx] += (ch === 0 ? gL : gR) * 0.32
    }
  }
  return buffer
}

function reverbBus(audioContext) {
  if (!reverbSpace) {
    const input = audioContext.createGain()
    const convolver = audioContext.createConvolver()
    convolver.buffer = reverbImpulse(audioContext)
    const wet = audioContext.createGain()
    wet.gain.value = stemSpaceFxOn ? 0.68 : 0
    input.connect(convolver)
    convolver.connect(wet)
    wet.connect(speakers(audioContext))
    reverbSpace = { input, wet, convolver }
  }
  return reverbSpace.input
}

function echoBus(audioContext, delaySeconds) {
  const safe = Number.isFinite(delaySeconds) && delaySeconds > 0 ? delaySeconds : 0.6
  const clamped = Math.max(0.15, Math.min(1.8, safe))
  const key = Math.round(clamped * 20) * 50 // bucket to 50ms steps to reuse buses cleanly
  const existing = echoSpaces.get(key)
  if (existing) return existing.input
  const d = key / 1000
  const input = audioContext.createGain()
  const wet = audioContext.createGain()
  wet.gain.value = stemSpaceFxOn ? 0.72 : 0
  wet.connect(speakers(audioContext))
  const delayL = audioContext.createDelay(2)
  const delayR = audioContext.createDelay(2)
  delayL.delayTime.value = d
  delayR.delayTime.value = Math.min(1.95, d * 1.03)
  const toneL = audioContext.createBiquadFilter()
  const toneR = audioContext.createBiquadFilter()
  toneL.type = 'lowpass'
  toneR.type = 'lowpass'
  toneL.frequency.value = 2100
  toneR.frequency.value = 1650
  const fbL = audioContext.createGain()
  const fbR = audioContext.createGain()
  fbL.gain.value = 0.44
  fbR.gain.value = 0.42
  const panL = audioContext.createStereoPanner()
  const panR = audioContext.createStereoPanner()
  panL.pan.value = -0.45
  panR.pan.value = 0.45
  // ping-pong stereo dub loop: input -> L -> R -> L ..., darkening with each bounce
  input.connect(delayL)
  delayL.connect(toneL)
  toneL.connect(panL).connect(wet)
  toneL.connect(fbL).connect(delayR)
  delayR.connect(toneR)
  toneR.connect(panR).connect(wet)
  toneR.connect(fbR).connect(delayL)
  const space = { input, wet, delayL, delayR, toneL, toneR, fbL, fbR, panL, panR }
  echoSpaces.set(key, space)
  return input
}

/** Resolves the active musical tempo (BPM) at a moment in the Session, honoring per-part tempo changes. */
function tempoAt(session, at) {
  const allParts = session?.iterations?.flatMap((it) => it.parts ?? []) ?? []
  let lastTimed
  for (const part of allParts) {
    const partTempo = part.tempo === undefined ? session.tempo : part.tempo
    if (typeof partTempo === 'number' && partTempo > 0) lastTimed = partTempo
    if (at >= part.at - 0.05 && at < part.at + (part.seconds ?? 0) - 0.05) {
      return typeof partTempo === 'number' && partTempo > 0 ? partTempo : (lastTimed || session.tempo || 76)
    }
  }
  return lastTimed || session?.tempo || 76
}

/** Currently scheduled or playing Web Audio sources so switching modes silences the old Song immediately. */
const activeSources = new Set()

function stopAllSounds(audioContext) {
  const t = audioContext?.currentTime ?? 0
  for (const entry of activeSources) {
    activeSources.delete(entry)
    try {
      entry.level.gain.cancelScheduledValues(t)
      entry.level.gain.setValueAtTime(entry.level.gain.value, t)
      entry.level.gain.linearRampToValueAtTime(0, t + minFadeOut)
      entry.source.stop(t + minFadeOut + 0.02)
    } catch {}
  }
  // also silence and reset spatial send tails on explicit mode switch so old reverb/echo never bleeds into live
  if (reverbSpace) {
    const old = reverbSpace
    reverbSpace = undefined
    try {
      old.wet.gain.cancelScheduledValues(t)
      old.wet.gain.setValueAtTime(old.wet.gain.value, t)
      old.wet.gain.linearRampToValueAtTime(0, t + minFadeOut)
      setTimeout(() => {
        try {
          old.wet.disconnect()
          old.convolver.disconnect()
          old.input.disconnect()
        } catch {}
      }, 180)
    } catch {}
  }
  for (const [key, old] of echoSpaces) {
    echoSpaces.delete(key)
    try {
      old.fbL.gain.setValueAtTime(0, t)
      old.fbR.gain.setValueAtTime(0, t)
      old.wet.gain.cancelScheduledValues(t)
      old.wet.gain.setValueAtTime(old.wet.gain.value, t)
      old.wet.gain.linearRampToValueAtTime(0, t + minFadeOut)
      setTimeout(() => {
        for (const node of [old.input, old.delayL, old.delayR, old.toneL, old.toneR, old.fbL, old.fbR, old.panL, old.panR, old.wet]) {
          try {
            node.disconnect()
          } catch {}
        }
      }, 180)
    } catch {}
  }
}

/**
 * Places every sound that begins soon, or began a moment ago and is still
 * going, on the audio clock: at the moment the Tactus says, translated into
 * the audio clock's time just before it is placed, so the two never drift
 * apart for long. A sound already under way is joined where it would be.
 */
function placeSounds(audioContext) {
  if (mediaPlayer?.isPaused()) return
  const gen = generation
  const windowAhead = mediaApiRef?.lookaheadSeconds
    ? mediaApiRef.lookaheadSeconds(Boolean(document.hidden))
    : document.hidden
      ? 35
      : ahead
  for (const song of songs.values()) {
    if (!song.startable) continue
    const { begins } = song.airing
    song.placed ??= new Set()
    song.session.recordings.forEach((recording, n) => {
      if (song.placed.has(n)) return
      const key = voiceKeyOf(recording)
      const plan = recording.take ? song.plans?.get(key) : undefined
      const starts = begins + (recording.at + (plan?.timingOffsetSec ?? 0)) * 1000
      const until = (starts - now()) / 1000
      if (until > windowAhead) return
      // a line whose place is already over is not decoded at all
      const local = Boolean(recording.take || recording.said || recording.speech || recording.synth)
      if (recording.seconds !== undefined && until + recording.seconds + (recording.fade ?? 0) <= 0) {
        song.placed.add(n)
        if (local) heardOnce(song, recording)
        return
      }
      let buffering
      let voiceMetrics
      if (local) {
        // a take, speech, or synth made locally: its samples become a sound, and are let go once heard for the last time
        const samples = song.voices.get(key)
        if (!samples) return
        if (recording.take) {
          voiceMetrics = song.voiceMetrics?.get(key) ?? mixApiRef?.measureVoice?.(samples, throatRate)
        }
        song.placed.add(n)
        const buffer = audioContext.createBuffer(1, samples.length, throatRate)
        buffer.copyToChannel(samples, 0)
        heardOnce(song, recording)
        buffering = Promise.resolve(buffer)
      } else {
        const data = song.files.get(recording.id)
        if (!data) return
        song.placed.add(n)
        // decoding takes the data away, so a copy is decoded
        buffering = audioContext.decodeAudioData(data.slice(0))
      }
      buffering.then((buffer) => {
        if (gen !== generation) return
        const since = (now() - starts) / 1000
        if (since >= buffer.duration) return
        const when = audioContext.currentTime - since
        const source = audioContext.createBufferSource()
        source.buffer = buffer
        const level = audioContext.createGain()
        const trackKey = recording.said
          ? 'dj'
          : recording.kind === 'spoken' || recording.speech
            ? 'spoken'
            : recording.synth?.kind
              ? recording.synth.kind
              : recording.kind === 'music' || recording.kind === 'bed'
                ? 'bed'
                : recording.kind === 'drone' || recording.kind === 'pulse' || recording.kind === 'drums' || recording.kind === 'bass'
                  ? recording.kind
                  : 'voice'
        const voiceKey = trackKey === 'voice' ? `voice:${recording.voice ?? 0}` : undefined
        const stemGain = audioContext.createGain()
        stemGain.gain.value = stemEffectiveGain(trackKey, voiceKey)
        const owned = [source, level, stemGain]
        const mix = recording.mix
        let chain = level
        if (mix?.filter !== undefined && mix.filter < 0.99) {
          const lp = audioContext.createBiquadFilter()
          lp.type = 'lowpass'
          const norm = Math.max(0, Math.min(1, mix.filter))
          lp.frequency.value = 260 * Math.pow(18000 / 260, norm)
          lp.Q.value = 0.85
          chain.connect(lp)
          chain = lp
          owned.push(lp)
        }
        chain.connect(stemGain)
        chain = stemGain
        let stopAt
        if (recording.kind === 'bed' || recording.kind === 'drone' || recording.kind === 'pulse' || recording.kind === 'drums' || recording.kind === 'bass') {
          const gain = levelOf(recording)
          const now = audioContext.currentTime
          // a bed with a tail is held through its place, then fades out under
          // what follows, which has already begun; one without fades smoothly over 2s,
          // and every buffer always reaches 0 before its last sample (no mid-wave snap)
          const env = mixApiRef?.bedEnvelope
            ? mixApiRef.bedEnvelope({
                when,
                bufferDuration: buffer.duration,
                seconds: recording.seconds,
                fade: recording.fade,
                fadeIn: recording.fadeIn,
                now,
                defaultFade: letGoOf,
                minFade: minFadeOut,
              })
            : (() => {
                const dur = buffer.duration
                const bufEnd = when + dur
                const safeMin = Math.min(minFadeOut, dur * 0.45)
                const hasExplicit = typeof recording.fade === 'number' && recording.fade > 0 && recording.seconds !== undefined
                const desiredFade = hasExplicit ? Math.max(recording.fade, safeMin) : Math.min(letGoOf, dur * 0.45)
                const desiredFades = hasExplicit ? when + recording.seconds : bufEnd - desiredFade
                const ends = Math.min(bufEnd, desiredFades + desiredFade)
                if (ends <= now) return null
                const maxUsable = Math.max(safeMin, Math.min(desiredFade, letGoOf, dur * 0.45))
                const fades = desiredFades <= ends - safeMin ? Math.max(when, desiredFades) : Math.max(when, ends - Math.min(maxUsable, ends - when))
                const fadeIn = recording.fadeIn > 0 ? recording.fadeIn : 0
                const risenAt = Math.min(when + fadeIn, fades)
                return { hasFadeIn: fadeIn > 0 && fades > now && risenAt > now, fadeIn, risenAt, fades, ends, fade: Math.max(1e-3, ends - fades), stopAt: Math.max(now, ends) + 0.05 }
              })()
          if (!env) return
          const { hasFadeIn, fadeIn, risenAt, fades, ends, fade } = env
          if (hasFadeIn) {
            const startGain = when >= now ? 0 : gain * Math.min(1, Math.max(0, (now - when) / fadeIn))
            level.gain.setValueAtTime(startGain, Math.max(now, when))
            level.gain.linearRampToValueAtTime(gain, risenAt)
          } else {
            level.gain.value = gain
          }
          // under a DJ's speech the intro's music lies lower, and comes back
          // up over the last seconds of what is said
          const speech = recording.intro ? song.intro?.speech : undefined
          if (speech) {
            const begins = when + (speech.at - recording.at)
            // never past the end of the intro's own place, where its tail begins to fade
            const speechEnds = Math.min(begins + speech.seconds, when + recording.seconds, fades)
            const floor = hasFadeIn ? risenAt : 0
            if (speechEnds > Math.max(now, floor)) {
              const low = gain * (1 - ducked)
              const rises = Math.max(begins, speechEnds - risesOver)
              level.gain.setValueAtTime(gain, Math.min(fades, Math.max(floor, begins - 0.3)))
              level.gain.linearRampToValueAtTime(low, Math.min(fades, Math.max(floor, begins)))
              level.gain.setValueAtTime(low, Math.min(fades, Math.max(floor, rises)))
              level.gain.linearRampToValueAtTime(gain, speechEnds)
            }
          }
          if (fades <= now) {
            level.gain.setValueAtTime(Math.max(0, gain * (1 - (now - fades) / fade)), now)
          } else if (!hasFadeIn || fades > risenAt) {
            level.gain.setValueAtTime(gain, fades)
          }
          level.gain.linearRampToValueAtTime(0, Math.max(now, ends))
          stopAt = env.stopAt
          source.connect(level)
          if (mix?.pan) {
            const panner = audioContext.createStereoPanner()
            panner.pan.value = Math.max(-1, Math.min(1, mix.pan))
            chain.connect(panner).connect(music(audioContext))
            owned.push(panner)
          } else {
            chain.connect(music(audioContext))
          }
        } else {
          const gain =
            (recording.take || recording.speech) && mixApiRef?.voiceMix
              ? mixApiRef.voiceMix(voiceMetrics, {
                  gain: recording.gain ?? 1,
                  liveScale: plan?.gainScale ?? 1,
                }).mult
              : levelOf(recording) * (plan?.gainScale ?? 1)
          const now = audioContext.currentTime
          const vEnv = mixApiRef?.voiceEnvelope
            ? mixApiRef.voiceEnvelope({
                when,
                bufferDuration: buffer.duration,
                fadeIn: recording.fadeIn,
                now,
                fadeOut: minFadeOut,
              })
            : (() => {
                const ends = when + buffer.duration
                if (ends <= now) return null
                const outDur = Math.min(minFadeOut, buffer.duration * 0.25)
                const fades = Math.max(when, ends - outDur)
                const fadeIn = recording.fadeIn > 0 ? recording.fadeIn : 0
                const risenAt = Math.min(when + fadeIn, fades)
                return { hasFadeIn: fadeIn > 0 && fades > now && risenAt > now, fadeIn, risenAt, fades, ends, fade: Math.max(1e-3, ends - fades), stopAt: Math.max(now, ends) + 0.05 }
              })()
          if (!vEnv) return
          if (vEnv.hasFadeIn) {
            const startGain = when >= now ? 0 : gain * Math.min(1, Math.max(0, (now - when) / vEnv.fadeIn))
            level.gain.setValueAtTime(startGain, Math.max(now, when))
            level.gain.linearRampToValueAtTime(gain, vEnv.risenAt)
          } else {
            level.gain.value = gain
          }
          if (vEnv.fades <= now) {
            level.gain.setValueAtTime(Math.max(0, gain * (1 - (now - vEnv.fades) / vEnv.fade)), now)
          } else if (!vEnv.hasFadeIn || vEnv.fades > vEnv.risenAt) {
            level.gain.setValueAtTime(gain, vEnv.fades)
          }
          level.gain.linearRampToValueAtTime(0, Math.max(now, vEnv.ends))
          stopAt = vEnv.stopAt
          source.connect(level)
          if (recording.said) {
            // a DJ speaks to the listener, in the middle, close, and without an echo
            chain.connect(dj(audioContext))
          } else if (recording.kind === 'spoken' || recording.speech || recording.take?.delivery === 'flow') {
            // spoken and fast rhythmic flow parts sit crisp and upfront, without heavy choir delay smear (unless block mix sends them to space)
            const panValue =
              recording.take?.delivery === 'flow'
                ? standingOf(recording.voice) + (mix?.pan ?? 0)
                : mix?.pan ?? 0
            if (panValue) {
              const panner = audioContext.createStereoPanner()
              panner.pan.value = Math.max(-1, Math.min(1, panValue))
              chain.connect(panner).connect(speakers(audioContext))
              owned.push(panner)
            } else {
              chain.connect(speakers(audioContext))
            }
          } else {
            const place = audioContext.createStereoPanner()
            place.pan.value = Math.max(-1, Math.min(1, standingOf(recording.voice) + (mix?.pan ?? 0)))
            chain.connect(place).connect(voices(audioContext))
            owned.push(place)
          }
        }
        // declarative browser-side spatial sends (ring out naturally across silence drops after dry source stops)
        if (mix?.reverb > 0) {
          const send = audioContext.createGain()
          send.gain.value = Math.min(1, mix.reverb) * 0.85
          chain.connect(send).connect(reverbBus(audioContext))
          owned.push(send)
        }
        if (mix?.echo > 0) {
          const bpm = recording.synth?.bpm || recording.take?.bpm || tempoAt(song.session, recording.at)
          const beats = mix.echoBeats || 0.75
          const send = audioContext.createGain()
          send.gain.value = Math.min(1, mix.echo) * 0.72
          chain.connect(send).connect(echoBus(audioContext, (beats * 60) / bpm))
          owned.push(send)
        }
        const entry = { source, level, stemGain, trackKey, voiceKey }
        activeSources.add(entry)
        source.onended = () => {
          activeSources.delete(entry)
          for (const node of owned) {
            try {
              node.disconnect()
            } catch {}
          }
        }
        if (since > 0) source.start(audioContext.currentTime, since)
        else source.start(when)
        if (stopAt !== undefined) source.stop(stopAt)
      })
    })
  }
}

// The words. Every part of the song is its own paragraph, and the words are
// only ever added as text: whatever the mind writes is shown, never obeyed.
//
// The page keeps the words of the last few iterations only. A listener may
// leave it open for weeks, and a page that kept every word ever sung would
// grow heavy and slow; what has gone can be looked back on.
const keptIterations = 12
function turnPage(output) {
  const turn = document.createElement('span')
  turn.className = 'turn'
  turn.hidden = true
  output.appendChild(turn)
  const turns = output.querySelectorAll('.turn')
  if (turns.length <= keptIterations) return
  const oldest = turns[turns.length - keptIterations]
  while (output.firstChild && output.firstChild !== oldest) {
    output.removeChild(output.firstChild)
  }
}
let el
function switchStoryElement(parent, kind = 'verse', lines = []) {
  el = document.createElement('p')
  el.className = kind
  parent.appendChild(el)
  if (lines.length) {
    // every line is known before it is typed, so where the rows break is
    // known too, and the page does not jump as the words arrive
    el.lines = lines.map((line) => line.text)
    setLines(el)
  }
}
function appendStoryElement(text) {
  const last = el.lastChild
  if (last && last.nodeType === Node.TEXT_NODE) last.appendData(text)
  else el.appendChild(document.createTextNode(text))
}
/**
 * The end of a line: a seam, which either ends its row or, where the line
 * wrapped and left its last row short, lets the next line run on after it.
 */
function breakLine() {
  const seam = document.createElement('span')
  seam.className = 'seam'
  seam.textContent = ' '
  el.appendChild(seam)
  setSeam(el, el.querySelectorAll('.seam').length - 1, seam)
}
function setSeam(paragraph, index, seam) {
  const run = paragraph.breaks?.[index] === false
  seam.classList.toggle('run', run)
  seam.textContent = run && globalThis.verses?.needsComma(paragraph.lines?.[index] ?? '') ? ', ' : ' '
}

// Where each line of a paragraph ends its row, measured in the page's own
// letters (verses.js) rather than by laying the page out to see. Without the
// measure every line is a row of its own, as it always was.
/** The extra room a line running on is set after the one before, in em; as `.seam.run` sets it. */
const runOn = 0
function setLines(paragraph) {
  if (!paragraph.lines || !globalThis.verses) return
  const style = getComputedStyle(paragraph)
  const width = paragraph.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  if (width <= 0) return
  const size = parseFloat(style.fontSize)
  const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  paragraph.breaks = verses.breaks(paragraph.lines, font, width, runOn * size)
  paragraph.querySelectorAll('.seam').forEach((seam, i) => setSeam(paragraph, i, seam))
}
function setAllLines() {
  document.querySelectorAll('#output p').forEach(setLines)
}
// the page's width changes, and its letters arrive after the first words may have
let settingLines = 0
addEventListener('resize', () => {
  cancelAnimationFrame(settingLines)
  settingLines = requestAnimationFrame(setAllLines)
})
document.fonts?.addEventListener('loadingdone', () => {
  globalThis.verses?.forget()
  setAllLines()
})
function weather(output, words) {
  bridgeEnds()
  switchStoryElement(output, 'weather')
  appendStoryElement(`~ ${words} ~`)
}

/**
 * Where the page has reached in a Song's words: which iteration, part and
 * line, and how many characters of it are shown. It only ever moves
 * forward, to wherever the Tactus says the song has reached.
 */
function writeUpTo(output, song, t) {
  const { session } = song
  if (!song.cursor) {
    // a new Song clears the page: only the one being received is shown.
    // A listener who arrives late begins with the weather, then the
    // iteration being sung, its words so far shown at once
    // (a DJ's words, still scrolling away, are kept)
    for (const child of [...output.children]) if (!child.classList.contains('dj')) child.remove()
    weather(output, session.mood.join(' + '))
    syncSignalMode()
    const current = Math.max(0, session.iterations.findLastIndex((it) => it.at <= t))
    song.cursor = { i: current, p: -1, l: 0, c: 0 }
  }
  const cursor = song.cursor
  for (;;) {
    const iteration = session.iterations[cursor.i]
    if (!iteration) return
    if (cursor.p < 0) {
      if (t < iteration.at) return
      turnPage(output)
      describe(session, iteration, song.airing.mode === 'encore')
      cursor.p = 0
      cursor.l = 0
      cursor.c = -1
    }
    const part = iteration.parts[cursor.p]
    if (!part) {
      cursor.i++
      cursor.p = -1
      continue
    }
    if (cursor.c < 0) {
      if (t < part.at) return
      bridgeEnds()
      const role = part.words ?? (part.type === 'bridge' ? 'none' : 'written')
      switchStoryElement(output, role === 'none' ? `${part.type} wordless` : part.type, part.lines)
      if (showing && showing.part !== part) {
        showing.part = part
        tellDetails()
      }
      if (role === 'none' && t < part.at + part.seconds) bridgeBegins(el)
      cursor.c = 0
    }
    const line = part.lines[cursor.l]
    if (!line) {
      cursor.p++
      cursor.l = 0
      cursor.c = -1
      continue
    }
    // characters, each at its moment; the last moment is the line's end
    const since = (t - line.at) * 1000
    while (cursor.c < line.text.length && line.typing[cursor.c] <= since) {
      appendStoryElement(line.text[cursor.c])
      cursor.c++
    }
    if (cursor.c < line.text.length || line.typing[line.text.length] > since) return
    breakLine()
    cursor.l++
    cursor.c = 0
  }
}

// A quiet line at the edge of the page: the Song, and its iteration as a
// side note. Everything else the receiver knows is behind the knob.
const number = (n) => BigInt(n).toLocaleString('en')
const span = (className, textContent) => Object.assign(document.createElement('span'), { className, textContent })
let showing // what is being received: a Session, and the iteration of it

function describe(session, iteration, encore = false) {
  if (showing?.session !== session) window.space?.tune(session.song, session.scene)
  showing = { session, iteration }
  const inPlaylist = playlist && playlist.items?.length && playlist.at !== undefined
  const playlistBadge = inPlaylist
    ? playlist.kind === 'm'
      ? ` · ${playlist.name ?? playlist.slug} · #${playlist.at + 1}`
      : ` · ${playlist.at + 1} of ${playlist.items.length}`
    : ''
  document.getElementById('status').replaceChildren(
    // a rerun is not mistaken for a new Song: the Tactus declares it an encore
    ...(encore ? [span('encore', 'encore · ')] : []),
    span('song', `Song ${number(session.song)}`),
    ...(playlistBadge ? [span('side', playlistBadge)] : []),
    span('side', ` · iteration ${number(iteration.iteration)}`),
    // the name, written after the iteration, as the Song is known
    ...(session.name ? [span('side', ` · ${session.name}`)] : []),
  )
  tellDetails()
}

/** What the status line says while nothing is being sung. */
function waiting(words) {
  document.getElementById('status').replaceChildren(document.createTextNode(words))
}

// Rezzy, drawn (plan "Intro with Rezzy"): a small creature of a radio, the
// receiver's own kind, in the page's own dots, only while a Song's intro
// plays and there is a speech to move with. Like the receiver, Rezzy has a lopsided
// hull with a bright rim, an antenna that pulls out in pieces with a warm tip,
// a feeler, a dial for an eye, a speaker of slats for a mouth, and uneven
// feet. Rezzy is an announcer, not an animal: they walk on from beyond the
// edge of the screen while the Song is still readying, a steady gait, feet
// taking turns, and stand where they are while the intro plays, which begins
// when they are in position. The speaker opens on each vowel, the dial's
// needle swings with it, the antenna's tip glows with the voice, and the body
// leans a little where the voice does. Between syllables Rezzy breathes, and
// now and then blinks. Rezzy stays two seconds into the Song, and walks off.
const rezzy = (() => {
  const canvas = document.getElementById('rezzy')
  const context = canvas.getContext('2d')
  // Rezzy's grid is 20 dots across and 19 down; how far apart the dots lie is set by the size she is given
  const columns = 20
  const rowsOf = 19
  let pitch = 6
  // the receiver's colours: hull, the rim catching the light, and the warm of its antenna
  const hull = '#38536c'
  const hullLit = '#6284a4'
  const rim = '#a9c4b3'
  const amber = '#ffb347'
  /** How long a walk on or off takes, in milliseconds. */
  const walkMs = 2400
  /** How many steps a second the gait keeps. */
  const stepsPerSecond = 2.4
  let on
  let frame
  /**
   * Rezzy is drawn in the bottom right corner, as large as the screen allows:
   * her area no more than 14.6% of the square of the screen's shorter side, so that a
   * wide, short screen does not make her tall, and no larger than the receiver's
   * likeness as it comes in (the width the CSS gives it: 78vw, 432px, 55vh).
   * Her dots are drawn at the device's own pixels, so they stay round.
   */
  function fit() {
    const width = innerWidth
    const height = innerHeight
    const likeness = Math.min(0.78 * width, 432, 0.55 * height)
    const shorter = Math.min(width, height)
    const across = Math.min(likeness, Math.sqrt(0.146 * shorter * shorter * (columns / rowsOf)))
    const scale = devicePixelRatio || 1
    pitch = Math.max(2, Math.floor((across * scale) / columns))
    canvas.width = pitch * columns
    canvas.height = pitch * rowsOf
    canvas.style.width = `${canvas.width / scale}px`
    canvas.style.height = `${canvas.height / scale}px`
    // a DJ's words keep to the room Rezzy leaves them, and do not run under them
    document.documentElement.style.setProperty('--rezzy-room', `${canvas.width / scale + 40}px`)
  }
  addEventListener('resize', () => {
    if (on) fit()
  })
  const dot = (x, y, colour, alpha = 1, size = 0.34) => {
    context.globalAlpha = alpha
    context.fillStyle = colour
    context.beginPath()
    context.arc(x * pitch + pitch / 2, y * pitch + pitch / 2, pitch * size, 0, Math.PI * 2)
    context.fill()
  }
  /** Dots along a line of points, a dot to a step. */
  const along = (points, colour, alpha = 1, size = 0.3) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [x0, y0] = points[i]
      const [x1, y1] = points[i + 1]
      const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)))
      for (let k = 0; k < steps; k++) dot(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, colour, alpha, size)
    }
  }
  /** What the movements ask at `t` seconds into the speech: how open the mouth is, and how far the body is up. */
  function moving(moves, t) {
    for (const move of moves) {
      if (t < move.at) break
      if (t < move.at + move.seconds) {
        const swell = Math.sin(((t - move.at) / move.seconds) * Math.PI)
        return { mouth: move.mouth * Math.pow(swell, 0.7), bob: move.bob * swell }
      }
    }
    return { mouth: 0, bob: 0 }
  }
  let glow = 0 // the tip's glow follows the voice, a little slower than it
  function draw() {
    frame = undefined
    if (!on) return
    const t = (now() - on.start) / 1000
    const { mouth, bob } = moving(on.moves, t)
    const still = stillness.matches
    // the walk, on or off: the whole of Rezzy slides in or out over the edge of the screen,
    // the feet taking turns, the body rising a little on each step
    let heading = 0
    let phase = 0
    if (on.walk !== 'here') {
      const progress = Math.min(1, (now() - on.since) / walkMs)
      const eased = progress * progress * (3 - 2 * progress)
      const far = parseFloat(canvas.style.width) + 96
      canvas.style.transform = `translateX(${(on.walk === 'in' ? 1 - eased : eased) * far}px)`
      heading = on.walk === 'in' ? -1 : 1
      phase = (now() / 1000) * stepsPerSecond * Math.PI
      if (progress >= 1) {
        if (on.walk === 'in') {
          on.walk = 'here'
          canvas.style.transform = ''
          heading = 0
        } else {
          finish()
          return
        }
      }
    }
    glow += (mouth - glow) * 0.25
    const breath = still ? 0 : Math.sin((now() / 1000) * 2.1) * 0.3
    const stride = heading ? Math.abs(Math.sin(phase)) * 0.4 : 0
    const hop = still ? 0 : bob * 0.7 + breath + stride
    const blink = !still && Math.floor(now() / 1000) % 5 === 0 && now() % 1000 < 140
    // a row of room above, for the antenna when the body hops
    context.setTransform(1, 0, 0, 1, 0, pitch)
    context.clearRect(0, -pitch, canvas.width, canvas.height)

    // the uneven feet and the legs: still where they stand, and lifting in turn, forward, when they walk
    const lifts = [heading ? Math.max(0, Math.sin(phase)) : 0, heading ? Math.max(0, -Math.sin(phase)) : 0]
    for (const [x, y] of [[5, 16], [6, 17], [5, 17]]) dot(x + heading * lifts[0], y - lifts[0] * 1.2, rim, 0.9, 0.3)
    for (const [x, y] of [[12, 16], [13, 17], [14, 17], [12, 17]]) dot(x + heading * lifts[1], y - lifts[1] * 1.2, rim, 0.9, 0.3)

    // the body rises with the voice
    context.translate(0, -hop * pitch * 0.5)
    // the hull: a lopsided oval of haze, its rim catching the light
    for (let y = 4; y < 17; y++) {
      for (let x = 0; x < 20; x++) {
        const dx = (x - 9.5 - (y - 10.5) * 0.1) / 7.8
        const dy = (y - 10.5) / 5
        const d = dx * dx + dy * dy
        if (d > 1) continue
        if (d > 0.72) dot(x, y, rim, 0.9)
        else dot(x, y, d < 0.3 && x < 9 ? hullLit : hull, d < 0.3 ? 0.55 : 0.75)
      }
    }
    // the dial for an eye, on the right, ticked, and the needle swinging with the voice
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * Math.PI * 2
      dot(12.3 + Math.cos(angle) * 2.3, 9.8 + Math.sin(angle) * 2.3, k % 3 === 0 ? amber : rim, k % 3 === 0 ? 0.95 : 0.7, 0.26)
    }
    const needle = -1.1 + mouth * 1.5 + (still ? 0 : Math.sin(now() / 700) * 0.06)
    along([[12.3, 9.8], [12.3 + Math.cos(needle) * 1.9, 9.8 + Math.sin(needle) * 1.9]], amber, 1, 0.3)
    dot(12.3, 9.8, amber, 1, 0.38)
    // the other eye, small, on the left, which blinks
    for (const [x, y] of blink ? [[6.2, 10]] : [[6.2, 9.4], [6.2, 10.3]]) dot(x, y, '#ffffff', 0.95, 0.36)
    // the speaker of slats: a grille either side, and the mouth between them, opening
    for (const y of [12.6, 15]) for (let x = 6.5; x <= 12.5; x++) dot(x, y, rim, 0.3, 0.22)
    const open = Math.round(mouth * 4) / 2
    for (let x = 7.5; x <= 11.5; x++) dot(x, 13.8, amber, 1, 0.3)
    for (let k = 1; k <= open; k++) for (let x = k === Math.max(1, Math.floor(open)) && open >= 2 ? 8.5 : 7.5; x <= (k === Math.max(1, Math.floor(open)) && open >= 2 ? 10.5 : 11.5); x++) dot(x, 13.8 + k * 0.8, amber, 0.9, 0.3)

    // the feeler, which flicks with the voice, and the antenna, pulled out in pieces, bent
    const flick = still ? 0 : bob * 1.2
    along([[4, 7], [2.6, 5.8 - flick], [1, 6.8 - flick]], rim, 0.9, 0.28)
    const sway = still ? 0 : Math.sin(now() / 480) * 0.35 + bob * 0.4 + (heading ? Math.sin(phase / 2) * 0.5 : 0)
    const kink = [[6, 6.4], [7, 3.4], [8.8 + sway * 0.4, 4.2], [10.6 + sway, 1.2]]
    along(kink, rim, 0.95, 0.3)
    // its tip, the brightest thing in it, warm enough to bleed into the dark around it
    const [tx, ty] = kink[3]
    dot(tx, ty, amber, 0.18 + glow * 0.3, 0.95 + glow * 0.6)
    dot(tx, ty, amber, 1, 0.5)
    context.globalAlpha = 1
    frame = requestAnimationFrame(draw)
  }
  /** Rezzy is gone: off the screen, not drawn. */
  function finish() {
    on = undefined
    canvas.hidden = true
    canvas.style.transform = ''
    if (frame) cancelAnimationFrame(frame)
    frame = undefined
  }
  return {
    /**
     * Rezzy walks on from beyond the right edge of the screen, once; asked
     * again, they are already on their way, or here. Returns when they will
     * be in position, in the page's time.
     */
    comeIn(standing = false) {
      if (on) return on.arrives
      fit()
      const since = now()
      // a promo has Rezzy there already, where the recording begins
      const walks = !standing && !stillness.matches
      on = { moves: [], start: Infinity, walk: walks ? 'in' : 'here', since, arrives: since + (walks ? walkMs : 0) }
      // out of sight to begin with, so that they are never seen at their place before they walk on
      canvas.style.transform = on.walk === 'in' ? `translateX(${parseFloat(canvas.style.width) + 96}px)` : ''
      canvas.hidden = false
      frame = requestAnimationFrame(draw)
      return on.arrives
    },
    /** Rezzy moves their mouth, their needle and their body with `moves`, which begin at `start`, in the page's time. */
    speak(moves, start) {
      if (on) {
        on.moves = moves
        on.start = start
      }
    },
    /** Rezzy walks off, to the right, and is gone. */
    leave() {
      if (!on || on.walk === 'out') return
      if (stillness.matches) return finish()
      on.walk = 'out'
      on.since = now()
    },
    /** Rezzy is put away. */
    away() {
      if (on) finish()
    },
  }
})()

/** How long Rezzy stays in the Song, after it has begun, before they walk off, in seconds. */
const staysFor = 2

/** How long a DJ's words take to scroll up and away, once the Song has begun, in seconds. */
const scrollsAway = 6

/** How heavily each character weighs in the time a DJ takes to say it: a letter, a space, a pause at a comma, a longer one at a stop. */
const weighs = (character) => (/[,;:]/.test(character) ? 3 : /[.!?]/.test(character) ? 5 : /\s/.test(character) ? 0.6 : 1)

/**
 * A DJ's words, typed as the Song's are, into the same page, as the DJ says
 * them: a paragraph of its own, in its own light, whose room is kept from the
 * first, so the page does not jump as the words arrive.
 */
/**
 * Keeps a DJ's words from jumping when the Song's own text comes in under them. The page keeps
 * its words at the bottom, so every new line pushes the ones above it up at once; here the push is
 * seen: whatever the words' place in the page changes by, they are put back where they were seen,
 * and let up to their place quickly. They are moved with `translate`, which the words' leaving, a
 * `transform`, does not touch.
 */
function glide(node) {
  if (stillness.matches) return
  let top = node.offsetTop
  let offset = 0
  let before = performance.now()
  const step = (at) => {
    if (!node.isConnected) return
    if (node.offsetTop !== top) {
      offset += top - node.offsetTop
      top = node.offsetTop
    }
    offset *= Math.exp(-(at - before) / 1000 / glideSeconds)
    before = at
    if (Math.abs(offset) < 0.3) offset = 0
    node.style.translate = offset ? `0 ${offset}px` : ''
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
/** How quickly words pushed up by the Song's text slide to their place: most of the way in this many seconds, a little over. */
const glideSeconds = 0.16

function typeSpeech(speech, t) {
  const output = listening?.output
  if (!output) return
  if (!speech.node) {
    if (t < speech.at) return
    const node = document.createElement('p')
    node.className = 'dj'
    node.append(document.createTextNode(''), Object.assign(document.createElement('span'), { className: 'unsaid', textContent: speech.words }))
    output.appendChild(node)
    glide(node)
    let total = 0
    speech.weights = [...speech.words].map((character) => (total += weighs(character)))
    speech.total = total
    speech.node = node
  }
  const along = Math.max(0, Math.min(1, (t - speech.at) / speech.seconds))
  const shown = speech.weights.filter((cumulative) => cumulative <= along * speech.total).length
  const [said, unsaid] = [speech.node.firstChild, speech.node.lastChild]
  if (said.data.length !== shown) {
    said.data = speech.words.slice(0, shown)
    unsaid.textContent = speech.words.slice(shown)
  }
}

/** The DJ's words, once the Song has begun, scroll up and out of the Song's way, and are let go. */
function scrollAway(speech) {
  const node = speech.node
  if (!node || speech.going) return
  speech.going = true
  // what has not been said by now is not said: the words are whole
  node.firstChild.data = speech.words
  node.lastChild.textContent = ''
  const still = stillness.matches
  node.style.transition = still ? 'opacity 1s' : `transform ${scrollsAway}s cubic-bezier(0.55, 0, 0.9, 0.55), opacity ${scrollsAway}s ease-in`
  requestAnimationFrame(() => {
    if (!still) node.style.transform = `translateY(${-(listening?.output.clientHeight ?? innerHeight)}px)`
    node.style.opacity = '0'
  })
  setTimeout(() => node.remove(), (still ? 1 : scrollsAway) * 1000 + 200)
}

/**
 * While a Song's intro plays, and a DJ has a speech, the DJ is here: walking on
 * while the Song readies, speaking over the intro, their words typed in the
 * Song's own way, still there when the Song begins, and, `staysFor` seconds in,
 * walking off, their words scrolling up and away from the moment the Song
 * begins. `t` is seconds from the Song's moment 0.
 */
function tellIntro(song, t) {
  const speech = song.intro?.speech
  if (!speech) return undefined
  if (t >= 0) scrollAway(speech)
  else typeSpeech(speech, t)
  if (t >= staysFor) {
    rezzy.leave()
    return undefined
  }
  rezzy.comeIn()
  rezzy.speak(speech.moves, song.airing.begins + speech.at * 1000)
  return undefined
}

const compactRows = new Set(['name', 'song', 'arrangement', 'key', 'length', 'language'])

function row(name, value) {
  const wide = !compactRows.has(name)
  const both = document.createDocumentFragment()
  both.append(
    Object.assign(document.createElement('dt'), { textContent: name, ...(wide ? { className: 'wide' } : {}) }),
    Object.assign(document.createElement('dd'), { textContent: value, ...(wide ? { className: 'wide' } : {}) }),
  )
  return both
}

/** Formats a duration in seconds concisely, e.g. `3m 02s` or `45s`. */
function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const s = Math.max(1, Math.round(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`
}

/** Human language name when a Song is sung in a non-default language. */
function languageName(lang) {
  if (!lang || lang === 'en') return undefined
  if (lang === 'fi') return 'Finnish'
  if (lang === 'es') return 'Spanish'
  return lang
}

const patternDescriptions = {
  free: 'roaming diatonic harmony',
  'pop-4': 'four-chord cyclic loop',
  folk: 'three-chord folk cycle',
  shuttle: 'two-chord rhythmic shuttle',
  drone: 'held modal pedal',
  'blues-8': 'eight-bar blues cycle',
  'blues-12': 'twelve-bar blues cycle',
  jazz: 'extended ii–V–I & turnarounds',
  chromatic: 'coloristic chromatic motion',
  andalusian: 'descending four-chord lament',
  canon: 'eight-chord contrapuntal canon',
  ostinato: 'hypnotic grounded pedal cycle',
}

const motifDescriptions = {
  free: 'through-composed melody',
  abab: 'alternating melodic hook',
  aab: 'call and answer bar form',
  aabb: 'paired melodic couplets',
  riff: 'recurring melodic riff',
  abac: 'question–answer–question–resolution',
  staircase: 'ascending sequential melodic steps',
  'call-response': 'high call with lower answer',
}

/** Resolves a Song's harmonic pattern(s) from per-part instances (or legacy Song field / Perspectives), defaulting to `free`. */
function patternOf(session) {
  const format = (id) => ({
    pattern: id,
    label: patternDescriptions[id] ? `${id}\n${patternDescriptions[id]}` : id,
  })
  const partPatterns = []
  for (const it of session?.iterations ?? []) {
    for (const part of it.parts ?? []) {
      if (part.pattern && part.pattern !== 'free' && patternDescriptions[part.pattern] && !partPatterns.includes(part.pattern)) {
        partPatterns.push(part.pattern)
      }
    }
  }
  if (partPatterns.length === 1) return format(partPatterns[0])
  if (partPatterns.length > 1) return { pattern: partPatterns.join(' → '), label: partPatterns.join(' → ') }
  const explicit = session?.pattern
  if (explicit && patternDescriptions[explicit]) return format(explicit)
  for (const p of session?.perspectives ?? []) {
    if (p.variant && patternDescriptions[p.variant]) return format(p.variant)
    if (p.slug === 'progression-pop-loop') return format('pop-4')
    if (p.slug === 'progression-jazz-changes') return format('jazz')
    if (p.slug === 'progression-modal-drone') return format('drone')
    if (p.slug === 'progression-folk-shuttle') return format('folk')
    if (p.slug === 'progression-blues-cycle') return format('blues-12')
  }
  return format('free')
}

/** Resolves a Song's melodic motif(s) from per-part instances (or legacy Song field / Perspectives), defaulting to `free`. */
function motifOf(session) {
  const format = (id) => ({
    motif: id,
    label: motifDescriptions[id] ? `${id}\n${motifDescriptions[id]}` : id,
  })
  const partMotifs = []
  for (const it of session?.iterations ?? []) {
    for (const part of it.parts ?? []) {
      if (part.motif && part.motif !== 'free' && motifDescriptions[part.motif] && !partMotifs.includes(part.motif)) {
        partMotifs.push(part.motif)
      }
    }
  }
  if (partMotifs.length === 1) return format(partMotifs[0])
  if (partMotifs.length > 1) return { motif: partMotifs.join(' → '), label: partMotifs.join(' → ') }
  const explicit = session?.motif
  if (explicit && motifDescriptions[explicit]) return format(explicit)
  for (const p of session?.perspectives ?? []) {
    if (p.slug === 'melody-motif-hook' && p.variant && motifDescriptions[p.variant]) return format(p.variant)
  }
  return format('free')
}

const musicianismDescriptions = {
  band: 'curated instrument ensemble',
  imaginarium: 'unconstrained sonic translation',
  concrete: 'physical materials & room textures',
  direct: 'raw mood straight to MusicGen',
  soloist: 'single-instrument spotlight',
  chamber: 'intimate acoustic chamber ensemble',
}

/** Resolves a Song's musicianism strategy from its perspectives (or explicit field), defaulting to `band`. */
function musicianismOf(session) {
  const explicit = session?.musicianism
  if (explicit && musicianismDescriptions[explicit]) {
    return { strategy: explicit, label: `${explicit}\n${musicianismDescriptions[explicit]}` }
  }
  for (const p of session?.perspectives ?? []) {
    const slug = p.slug ?? ''
    const title = p.title ?? ''
    if (p.facet === 'musicianism' || slug.startsWith('musicianism-')) {
      if (slug.includes('imaginarium') || /imaginarium/i.test(title)) {
        return { strategy: 'imaginarium', label: `imaginarium\n${musicianismDescriptions.imaginarium}` }
      }
      if (slug.includes('concrete') || /concr[eè]te/i.test(title)) {
        return { strategy: 'concrete', label: `concrete\n${musicianismDescriptions.concrete}` }
      }
      if (slug.includes('direct') || /direct/i.test(title)) {
        return { strategy: 'direct', label: `direct\n${musicianismDescriptions.direct}` }
      }
      if (slug.includes('soloist') || /soloist/i.test(title)) {
        return { strategy: 'soloist', label: `soloist\n${musicianismDescriptions.soloist}` }
      }
      if (slug.includes('chamber') || /chamber/i.test(title)) {
        return { strategy: 'chamber', label: `chamber\n${musicianismDescriptions.chamber}` }
      }
    }
  }
  return { strategy: 'band', label: `band\n${musicianismDescriptions.band}` }
}

/** Summarizes the distinct harmonic progression styles recorded on a Song's guides, one per line. */
function harmonyOf(guides) {
  if (!guides?.length) return ''
  const seen = []
  for (const g of guides) {
    const prog = g?.progression
    if (!prog?.style) continue
    const label =
      prog.style === 'chromatic' && prog.chromatic
        ? `chromatic ${prog.chromatic}`
        : prog.from
          ? `${prog.style} (${prog.from})`
          : prog.style
    if (!seen.includes(label)) seen.push(label)
  }
  return seen.join('\n')
}

const tideDescriptors = {
  'song-swing': ['light swing', 'triplet swing'],
  'song-push': ['pushed phrasing', 'syncopated push'],
  'song-bend': ['subtle bends', 'blue-note bends'],
  'song-voicing': ['7th chords', '7ths & 9ths'],
  'song-chord-pace': ['moving harmony', 'word-stress chords'],
  'song-departure': ['gentle detours', 'harmonic detours'],
  'song-grounding': ['grounded bass', 'root-position bass'],
  'song-repeat': ['recurring motifs', 'repeated hooks'],
  'song-leap': ['open intervals', 'wide triad leaps'],
  'harmony-lift': ['open harmonies', 'lifted harmonies'],
  'harmony-tension': ['colored harmonies', 'close jazz shells'],
  'verse-wordiness': ['full verses', 'dense verses'],
  'chorus-wordiness': ['full chorus', 'dense chorus'],
  'verse-ceiling': ['rising verse register', 'high verse register'],
  'chorus-ceiling': ['lifted chorus', 'soaring chorus'],
}

const tidePhaseGlyph = { rising: '\u00a0↗', holding: '\u00a0—', falling: '\u00a0↘' }

/** Translates a non-numeric Tide reading into human-readable musical language. */
function describeTide(slug, strength) {
  if (slug === 'song-bounce') {
    if (strength >= 0.85) return 'fanfare rhythm'
    if (strength >= 0.7) return 'gallop rhythm'
    if (strength >= 0.55) return 'march rhythm'
    return 'stride rhythm'
  }
  const pair = tideDescriptors[slug]
  if (pair) return strength >= 0.68 ? pair[1] : pair[0]
  const name = slug.replace(/^(song|verse|chorus|harmony)-/, '').replace(/-/g, ' ')
  return strength >= 0.68 ? `strong ${name}` : name
}

/** Summarizes the strongest active Tides shaping the current iteration in human-readable terms, one per line. */
function tidesSummary(tides) {
  if (!tides?.length) return ''
  const active = []
  for (const t of tides) {
    if (!t || t.phase === 'resting' || !Number.isFinite(t.value)) continue
    let strength
    if (t.slug === 'verse-ceiling') strength = Math.max(0, Math.min(1, (5 - t.value) / 3))
    else if (t.slug === 'chorus-ceiling') strength = Math.max(0, Math.min(1, (3 - t.value) / 3))
    else if (t.value >= 0 && t.value <= 1) strength = t.value
    else continue
    if (strength < 0.35) continue
    active.push({ text: describeTide(t.slug, strength), strength, glyph: tidePhaseGlyph[t.phase] ?? '' })
  }
  active.sort((a, b) => b.strength - a.strength)
  return active
    .slice(0, 5)
    .map(({ text, glyph }) => `${text}${glyph}`)
    .join('\n')
}

/** Lists all audible layers active in the Song (`bed`, `voice`, plus any extra tracks like `spoken`, `drone`, `pulse`, `drums`). */
function tracksOf(session) {
  const seen = []
  const add = (kind) => {
    if (kind && !seen.includes(kind)) seen.push(kind)
  }
  if (session?.recordings?.length) {
    const kinds = new Set(session.recordings.map((r) => r.kind).filter(Boolean))
    for (const first of ['bed', 'voice']) if (kinds.has(first)) add(first)
    for (const kind of kinds) add(kind)
  } else {
    add('bed')
    add('voice')
    for (const track of session?.tracks ?? []) add(track)
  }
  return seen.join(', ')
}

/** Updates a collapsible section's summary preview span without resetting its open state. */
function setSectionPreview(box, preview) {
  const el = box.querySelector('.section-preview')
  if (el) el.textContent = preview ?? ''
}

/** Formats a Song's numeric identity: `1,232 (4,532 - 4,553)`, `1,232 (4,532)`, or just `3` when song === iteration. */
function songLabelOf(song, firstIteration, lastIteration) {
  const id = number(song)
  if (!firstIteration) return id
  const last = lastIteration ?? firstIteration
  if (firstIteration === last) {
    return firstIteration === song ? id : `${id} (${number(firstIteration)})`
  }
  return `${id} (${number(firstIteration)} - ${number(last)})`
}

/** What the mind thought of the Song being shown, beneath what is known of it: nothing, if it kept no thought. */
function tellThought(thought) {
  const figure = document.getElementById('thought')
  figure.querySelector('p').textContent = thought ?? ''
  figure.hidden = !thought
}

function arrangementName(slug, title) {
  if (title?.trim()) return title.trim()
  if (!slug || slug === 'the-song') return 'The Song as it always was'
  return slug
    .split('-')
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1)}` : word))
    .join(' ')
}

function tellMood(session, activePart) {
  const box = document.getElementById('mood')
  if (!box) return
  if (!session) {
    if (box.hasAttribute('data-served')) return
    box.hidden = true
    return
  }
  const partTempo = activePart?.tempo !== undefined ? activePart.tempo : session.tempo
  const pace = partTempo === null ? 'free time' : `${partTempo} bpm`
  const mode = activePart?.mode ?? session.mode
  const key = [mode, pace].filter(Boolean).join(', ')
  const preview = session.mood?.length ? session.mood.join(' + ') : key
  const weather = session.mood?.length ? session.mood.join('\n') : ''
  const lang = languageName(session.lang)
  setSectionPreview(box, preview)
  box.querySelector('dl').replaceChildren(
    ...(weather ? [row('weather', weather)] : []),
    ...(key ? [row('key', key)] : []),
    ...(lang ? [row('language', lang)] : []),
  )
  box.removeAttribute('data-served')
  box.hidden = !weather && !key && !lang
}

function tellComposition(session, iteration) {
  const box = document.getElementById('composition')
  if (!box) return
  if (!session) {
    if (box.hasAttribute('data-served')) return
    box.hidden = true
    return
  }
  const arr = arrangementName(session.arrangement, session.arrangementTitle)
  const { label: patternLabel } = patternOf(session)
  const { label: motifLabel } = motifOf(session)
  const harmony = harmonyOf(session.guides)
  const heard = session.perspectives?.length
    ? session.perspectives.map(({ title, variant }) => (variant ? `${title}: ${variant}` : title)).join('\n')
    : ''
  const tides = tidesSummary(iteration?.tides ?? session.iterations?.[0]?.tides)
  setSectionPreview(box, arr)
  box.querySelector('dl').replaceChildren(
    row('arrangement', arr),
    row('pattern', patternLabel),
    row('motif', motifLabel),
    ...(harmony ? [row('harmony', harmony)] : []),
    ...(heard ? [row('heard', heard)] : []),
    ...(tides ? [row('tides', tides)] : []),
  )
  box.removeAttribute('data-served')
  box.hidden = false
}

function tellStructure(session, activePart) {
  const box = document.getElementById('structure')
  if (!box) return
  if (!session) {
    if (box.hasAttribute('data-served')) return
    box.hidden = true
    return
  }
  const dur = formatDuration(session.seconds)
  const iterations = session.iterations ?? []
  const items = iterations.flatMap((it) => it.parts ?? [])
  const passes = iterations.length
  const partsLabel = items.length ? `${items.length} part${items.length === 1 ? '' : 's'}` : ''
  const passesLabel = passes > 1 && items.length ? `${passes} iterations, ${partsLabel}` : partsLabel
  setSectionPreview(box, [partsLabel, dur].filter(Boolean).join(' · '))
  box.querySelector('dl').replaceChildren(
    ...(dur ? [row('length', dur)] : []),
    ...(passesLabel ? [row('parts', passesLabel)] : []),
  )
  const list = box.querySelector('ol')
  if (items.length) {
    const variesTempo = items.some((p) => p.tempo !== undefined && p.tempo !== session.tempo)
    list.replaceChildren(
      ...items.map((p) => {
        const li = document.createElement('li')
        if (p === activePart) li.setAttribute('aria-current', 'step')
        const tempo = p.tempo !== undefined ? p.tempo : session.tempo
        const pace = tempo === null ? 'free time' : `${tempo} bpm`
        const lines = p.lines?.length ?? 0
        const meta = [
          `${Math.max(1, Math.round(p.seconds))}s`,
          ...(variesTempo ? [pace] : []),
          ...(p.mode && p.mode !== session.mode ? [p.mode] : []),
          ...(p.pattern && p.pattern !== 'free' ? [p.pattern] : []),
          ...(p.motif && p.motif !== 'free' ? [p.motif] : []),
          ...(lines > 0 ? [`${lines} line${lines === 1 ? '' : 's'}`] : []),
        ].join(' · ')
        li.append(span('part-type', p.type), span('part-meta', meta))
        return li
      }),
    )
  } else {
    list.replaceChildren()
  }
  box.removeAttribute('data-served')
  box.hidden = !dur && !items.length
}

function tellMusicianism(session) {
  const box = document.getElementById('musicianism')
  if (!box) return
  if (!session) {
    if (box.hasAttribute('data-served')) return
    box.hidden = true
    return
  }
  const { strategy, label } = musicianismOf(session)
  const tracks = tracksOf(session)
  const prompt = session.sound || (strategy === 'direct' && session.mood?.length ? `${session.mood.join(', ')}, instrumental` : '')
  setSectionPreview(box, strategy)
  box.querySelector('dl').replaceChildren(
    row('strategy', label),
    ...(prompt ? [row('prompt', prompt)] : []),
    ...(tracks ? [row('tracks', tracks)] : []),
  )
  box.removeAttribute('data-served')
  box.hidden = false
}

function tellChoir(session, activePart) {
  const box = document.getElementById('choir')
  if (!box) return
  if (!session) {
    if (box.hasAttribute('data-served')) return
    box.hidden = true
    return
  }
  const singers = session.singers ?? []
  const note = box.querySelector('.section-note')
  const list = box.querySelector('ol')
  if (!singers.length) {
    if (session.choir) {
      setSectionPreview(box, 'ensemble')
      if (note) {
        note.textContent = session.choir
        note.hidden = false
      }
      list.replaceChildren()
      box.removeAttribute('data-served')
      box.hidden = false
      return
    }
    box.hidden = true
    return
  }
  if (note) note.hidden = true
  const activeVoices = new Set()
  if (activePart) {
    const pStart = activePart.at ?? 0
    const pEnd = pStart + (activePart.seconds ?? 0)
    for (const rec of session.recordings ?? []) {
      if (rec.kind !== 'voice' || rec.voice === undefined) continue
      const rStart = rec.at ?? 0
      const rEnd = rStart + (rec.seconds ?? 0)
      if (rStart < pEnd - 0.05 && rEnd > pStart + 0.05) activeVoices.add(rec.voice)
    }
  }
  setSectionPreview(box, `${singers.length} voice${singers.length === 1 ? '' : 's'}`)
  list.replaceChildren(
    ...singers.map((entry, idx) => {
      const profile = choirApiRef?.resolveSinger ? choirApiRef.resolveSinger(entry) : undefined
      const li = document.createElement('li')
      if (activeVoices.has(idx)) li.setAttribute('aria-current', 'true')
      const head = document.createElement('span')
      head.className = 'singer-head'
      const role = idx === 0 ? 'lead' : 'harmony'
      const body = entry.body ?? profile?.body
      const meta = [role, body].filter(Boolean).join(' · ')
      head.append(span('singer-name', profile?.name ?? entry.name ?? body ?? 'voice'), span('singer-meta', meta))
      li.append(head)
      if (profile) {
        const story = [profile.archetype, profile.backstory].filter(Boolean).join(' — ')
        if (story) li.append(span('singer-story', story))
      }
      return li
    }),
  )
  box.removeAttribute('data-served')
  box.hidden = false
}

function tellDetails() {
  const details = document.getElementById('details')
  if (!showing) {
    // a Song's page comes with what the Radio knows of it: kept until the Song plays
    if (details.hasAttribute('data-served')) return
    const statusText = playlist
      ? playlist.kind === 'm'
        ? playlist.waitingSong
          ? `waiting for ${doorLabel} ${number(playlist.waitingSong)}`
          : `${playlist.name ?? playlist.slug}, soon`
        : 'playlist, soon'
      : frequency
        ? `${frequency.name ?? frequency.slug}, tuning`
        : replay
          ? `${doorLabel} ${replay.number}, soon`
          : calendarMode
            ? calendarInfo?.today
              ? `${doorLabel} ${number(calendarInfo.today.song)}, ready`
              : 'waiting for midnight'
            : 'nothing yet'
    details.replaceChildren(row('receiving', statusText))
    tellMood(undefined)
    tellComposition(undefined)
    tellStructure(undefined)
    tellMusicianism(undefined)
    tellChoir(undefined)
    tellThought(undefined)
    return
  }
  const { session, iteration, part } = showing
  const firstIteration = session.iterations?.[0]?.iteration ?? iteration?.iteration
  const lastIteration = session.iterations?.at(-1)?.iteration ?? firstIteration
  const baseSong = songLabelOf(session.song, firstIteration, lastIteration)
  const songLabel =
    playlist && playlist.items?.length && playlist.at !== undefined
      ? playlist.kind === 'm' || playlist.hasMore
        ? `${baseSong} · #${playlist.at + 1}`
        : `${baseSong} · ${playlist.at + 1}/${playlist.items.length}`
      : frequency
        ? `${baseSong} · ${frequency.name ?? frequency.slug}`
        : !replay && !calendarMode
          ? `${baseSong} · live`
          : baseSong
  details.replaceChildren(
    ...(playlist?.kind === 'm' ? [row('sequence', `${playlist.name ?? playlist.slug}${playlist.formula ? ` · ${playlist.formula}` : ''}`)] : []),
    ...(frequency ? [row('frequency', `${frequency.name ?? frequency.slug}${frequency.count ? ` · ${frequency.count.toLocaleString('en')} songs` : ''}`)] : []),
    ...(session.name ? [row('name', session.name)] : []),
    row('song', songLabel),
  )
  tellMood(session, part)
  tellComposition(session, iteration)
  tellStructure(session, part)
  tellMusicianism(session)
  tellChoir(session, part)
  tellThought(session.thought)
  if (mediaPlayer?.isActive()) {
    const title = session.name || `${doorLabel} ${number(session.song)}`
    const arrName = arrangementName(session.arrangement, session.arrangementTitle)
    const artKey = `${session.song}:${title}`
    if (songArtCache.key !== artKey) {
      const snap = window.space?.snapshot?.(512) ?? null
      const cover = mediaApiRef?.renderSongArtwork?.({
        song: session.song,
        title,
        subtitle: [arrName, session.mode].filter(Boolean).join(' · '),
        badge: calendarMode ? `${doorLabel} ${number(session.song)}` : `#${number(session.song)}`,
        showSite,
        snapshotCanvas: snap,
      })
      songArtCache = { key: artKey, artwork: cover ? [cover] : null }
    }
    mediaPlayer.updateMetadata({
      title,
      artist: session.choir || showSite,
      album: `${arrName} · ${showSite}`,
      artwork: songArtCache.artwork ?? undefined,
    })
  }
}

// Bridges. A bridge has no words, so while the music carries the song
// across, the page draws one line of its own: whichever of these it likes,
// chosen afresh for every bridge. When the next part begins, the line
// settles into a quiet ~. A listener who would rather nothing moved is
// shown the ~ alone.
const width = 24
const pingPong = (t, span) => {
  const p = t % (2 * span)
  return p < span ? p : 2 * span - p
}
const motions = [
  // the tide
  (t) =>
    Array.from({ length: width }, (_, i) => "_.-~'~-."[(i + t) % 8]).join(''),
  // a stone skipping across, and back
  (t) => {
    const at = pingPong(t, width - 1)
    return Array.from({ length: width }, (_, i) =>
      i === at ? 'o' : Math.abs(i - at) < 3 ? '.' : ' ',
    ).join('')
  },
  // a breath, in and out
  (t) => {
    const half = Math.round((Math.sin(t / 4) + 1) * ((width / 2 - 2) / 2))
    const breath = `(${' '.repeat(half * 2)})`
    return breath.padStart((width + breath.length) / 2, ' ')
  },
  // stars, coming and going
  (t) =>
    Array.from({ length: width }, (_, i) => {
      const n = Math.sin(i * 12.9898 + Math.floor(t / 3) * 78.233) * 43758.5453
      const twinkle = n - Math.floor(n)
      return twinkle > 0.85 ? '*' : twinkle > 0.7 ? '+' : twinkle > 0.5 ? '.' : ' '
    }).join(''),
  // a pendulum, slow
  (t) => {
    const at = Math.round(((Math.sin(t / 5) + 1) / 2) * (width - 1))
    return Array.from({ length: width }, (_, i) =>
      i === at ? '|' : i === width / 2 ? ':' : ' ',
    ).join('')
  },
]
const still = '~'
const stillness = window.matchMedia('(prefers-reduced-motion: reduce)')
let motion
function bridgeBegins(paragraph) {
  bridgeEnds()
  const line = document.createElement('span')
  line.className = 'motion'
  paragraph.appendChild(line)
  if (stillness.matches) {
    line.textContent = still
    return
  }
  const draw = motions[Math.floor(Math.random() * motions.length)]
  let t = 0
  line.textContent = draw(t)
  motion = { line, timer: setInterval(() => (line.textContent = draw(++t)), 140) }
}
function bridgeEnds() {
  if (!motion) return
  clearInterval(motion.timer)
  motion.line.textContent = still
  motion = undefined
}

// Receiver signal & loading layer (`#signal`): completely separate from `#output`
// so loading animations and choppy-connection notices never interrupt typed lyrics
// or hijack the active story paragraph (`el`).
const showId = document.querySelector('meta[name="show-id"]')?.content || 'main'
const loadingFrames =
  showId === 'joulu'
    ? [
        '[❄:......]  ·   *     ·',
        '[:❄:.....]    ·   *    ',
        '[.:❄:....]  *   ·   *  ',
        '[..:❄:...]    *   ·   ·',
        '[...:❄:..]  ·   *   ·  ',
        '[....:❄:.]    ·   ·   *',
        '[.....:❄:]  *   ·   ·  ',
        '[......:❄]    ·   *    ',
        '[.....:❄:]  ·   *   ·  ',
        '[....:❄:.]    *   ·   *',
        '[...:❄:..]  ·   ·   *  ',
        '[..:❄:...]    ·   *   ·',
        '[.:❄:....]  *   ·   ·  ',
        '[:❄:.....]    ·   ·   *',
      ]
    : [
        '[~:......]  ·   :     ·',
        '[:~:.....]    ·   :    ',
        '[.:~:....]  :   ·   :  ',
        '[..:~:...]    :   ·   ·',
        '[...:~:..]  ·   :   ·  ',
        '[....:~:.]    ·   ·   :',
        '[.....:~:]  :   ·   ·  ',
        '[......:~]    ·   :    ',
        '[.....:~:]  ·   :   ·  ',
        '[....:~:.]    :   ·   :',
        '[...:~:..]  ·   ·   :  ',
        '[..:~:...]    ·   :   ·',
        '[.:~:....]  :   ·   ·  ',
        '[:~:.....]    ·   ·   :',
      ]
const quietFrames =
  showId === 'joulu'
    ? ['[❄ · · ·]', '[· ❄ · ·]', '[· · ❄ ·]', '[· · · ❄]', '[· · ❄ ·]', '[· ❄ · ·]']
    : ['[~ · · ·]', '[· ~ · ·]', '[· · ~ ·]', '[· · · ~]', '[· · ~ ·]', '[· ~ · ·]']

const signal = { loading: null, notice: null, tone: null, timer: undefined, frameIdx: 0 }

function signalFrameText(frames, idx, mode, tone) {
  const frame = frames[idx] ?? frames[0] ?? ''
  // Keep the wide trailing sparkle when centered on opening; use the compact animated bracket in the bottom-left stamp
  return mode === 'bar' && tone === 'loading' ? frame.slice(0, 10) : frame
}

function syncSignalMode() {
  const box = document.getElementById('signal')
  if (!box || box.hidden) return
  const hasOutput = (document.getElementById('output')?.childElementCount ?? 0) > 0
  const mode = hasOutput ? 'bar' : 'center'
  if (box.dataset.mode === mode) return
  box.dataset.mode = mode
  const art = box.querySelector('.signal-art')
  if (art && signal.tone) {
    const frames = signal.tone === 'loading' ? loadingFrames : quietFrames
    const idx = stillness.matches ? Math.min(3, frames.length - 1) : signal.frameIdx % frames.length
    art.textContent = signalFrameText(frames, idx, mode, signal.tone)
  }
}

function renderSignal() {
  const box = document.getElementById('signal')
  if (!box) return
  const art = box.querySelector('.signal-art')
  const caption = box.querySelector('.signal-label')
  const activeTone = signal.loading ? 'loading' : signal.notice ? 'quiet' : null
  const label = signal.loading ?? signal.notice ?? ''

  if (!activeTone) {
    clearInterval(signal.timer)
    signal.timer = undefined
    signal.tone = null
    box.hidden = true
    return
  }

  const frames = activeTone === 'loading' ? loadingFrames : quietFrames
  const intervalMs = activeTone === 'loading' ? 120 : 260
  const hasOutput = (document.getElementById('output')?.childElementCount ?? 0) > 0
  const mode = hasOutput ? 'bar' : 'center'
  box.dataset.mode = mode
  box.dataset.tone = activeTone
  caption.textContent = label
  box.hidden = false

  if (signal.tone !== activeTone) {
    clearInterval(signal.timer)
    signal.timer = undefined
    signal.tone = activeTone
    signal.frameIdx = 0
    if (stillness.matches) {
      art.textContent = signalFrameText(frames, Math.min(3, frames.length - 1), mode, activeTone)
    } else {
      art.textContent = signalFrameText(frames, 0, mode, activeTone)
      signal.timer = setInterval(() => {
        signal.frameIdx = (signal.frameIdx + 1) % frames.length
        art.textContent = signalFrameText(frames, signal.frameIdx, box.dataset.mode, activeTone)
      }, intervalMs)
    }
  } else if (art) {
    const idx = stillness.matches ? Math.min(3, frames.length - 1) : signal.frameIdx % frames.length
    art.textContent = signalFrameText(frames, idx, mode, activeTone)
  }
}

function loadingBegins(_output, label) {
  const text = typeof _output === 'string' ? _output : label
  signal.loading = text || 'tuning in'
  renderSignal()
}
function loadingUpdate(label) {
  if (!signal.loading || !label) return
  signal.loading = label
  renderSignal()
}
function loadingEnds() {
  if (!signal.loading) return
  signal.loading = null
  renderSignal()
}
function signalNotice(label) {
  if (!label) return
  signal.notice = label
  renderSignal()
}
function signalFreeze() {
  clearInterval(signal.timer)
  signal.timer = undefined
}
function signalClearNotice() {
  if (!signal.notice) return
  signal.notice = null
  renderSignal()
}
function signalReset() {
  signal.loading = null
  signal.notice = null
  renderSignal()
}

// The Songs. Every Song received is in the Archive, with its words; anyone
// may leaf back through them, newest first, and tune to any one of them from
// its beginning, at the link its name makes. The Radio hands them out a page at a
// time; the dialog is a window onto them, showing only the rows that fit,
// and is moved, never scrolled: by the wheel, a finger, the keys, or the
// buttons at its corners. The page in view is fetched, and the one after it.
//
// They can be searched across all metadata (name, weather, band, arrangement,
// mode, perspectives, choir, tempo, tracks, thought, Song number) via a single
// free-text query kept in the address (`?q=…`). A Radio without its cache offers
// no search, and the search box stays hidden until `/songs/page` answers with
// `searched: true`.
const rowPx = 52
const received = { total: undefined, rows: [], asked: new Set(), at: 0, frequency: undefined }
let firstShown = 0 // the first row in the window

/** What is searched for, from the address: free-text metadata query `q`. */
const asking = new URLSearchParams(location.search)
const search = { q: (asking.get('q') || '').trim() }
/** Whether the Radio's cache answered `/songs/page` with search enabled. */
let searching = false
const searchInput = document.getElementById('search-text')
const searchHelpBtn = document.getElementById('search-help-btn')
const searchHelp = document.getElementById('search-help')
if (searchInput) searchInput.value = search.q
searchHelpBtn?.addEventListener('click', () => {
  if (!searchHelp) return
  const open = searchHelp.hidden
  searchHelp.hidden = !open
  searchHelpBtn.setAttribute('aria-expanded', String(open))
  drawSongs()
})

/** The search as the Radio is asked it (`&q=…`). */
const searchQuery = () => (search.q ? `&q=${encodeURIComponent(search.q)}` : '')

/** The height the search takes above the list, when it is shown. */
const searchPx = () =>
  ['song-search', 'song-found'].reduce((sum, id) => {
    const element = document.getElementById(id)
    return sum + (element.hidden ? 0 : element.offsetHeight + 8)
  }, 0)

/** How many rows fit in the window, from the dialog's height and what the search takes of it. */
const pageRows = () => Math.max(3, Math.floor((Math.min(640, innerHeight - 64) - 72 - searchPx()) / rowPx))

/** Shows the search bar and result count summary, or hides them when the Radio has no search cache. */
function drawSearch() {
  const form = document.getElementById('song-search')
  const found = document.getElementById('song-found')
  form.hidden = !searching
  if (!searching) {
    found.hidden = true
    return
  }
  if (searchInput && document.activeElement !== searchInput && searchInput.value !== search.q) searchInput.value = search.q
  found.hidden = !search.q
  if (search.q) {
    const count = received.total
    const label = `"${search.q}"`
    const countText = count === undefined ? ': …' : `: ${count.toLocaleString('en')} Song${count === 1 ? '' : 's'}, by relevance`
    const clear = Object.assign(document.createElement('button'), { type: 'button', className: 'clear', textContent: 'clear', onclick: () => choose({ q: '' }) })
    const pieces = [document.createTextNode(`${label}${countText}`), clear]
    if (received.frequency) {
      const freq = received.frequency
      const tune = Object.assign(document.createElement('a'), {
        className: 'tune-freq',
        href: withReveal(`/f/${freq.slug}`),
        textContent: `tune to ${freq.name} ↗`,
        onclick: (event) => {
          if (!listening) return
          event.preventDefault()
          songsDialog.close()
          tuneFrequency(freq.slug, freq.name, freq.count)
        },
      })
      pieces.push(tune)
    }
    if (received.math) {
      const m = received.math
      const playMath = Object.assign(document.createElement('a'), {
        className: 'tune-freq',
        href: withReveal(`/m/${m.slug}`),
        textContent: `play ${m.name} (${m.formula}) ↗`,
        onclick: (event) => {
          if (!listening) return
          event.preventDefault()
          songsDialog.close()
          carryOnToPlaylist({ kind: 'm', slug: m.slug, name: m.name, formula: m.formula })
        },
      })
      pieces.push(playMath)
    }
    found.replaceChildren(...pieces)
  }
}

/** Updates the search query: remembers it in the address and loads matching rows immediately from the top. */
function choose(changes) {
  if ('q' in changes) changes = { ...changes, q: String(changes.q ?? '').trim() }
  Object.assign(search, changes)
  if (searchInput && 'q' in changes && document.activeElement !== searchInput) searchInput.value = search.q
  const address = new URLSearchParams(location.search)
  search.q ? address.set('q', search.q) : address.delete('q')
  const query = address.toString()
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}`)
  Object.assign(received, { total: undefined, rows: [], asked: new Set(), at: Date.now(), frequency: undefined, math: undefined })
  firstShown = 0
  drawSearch()
  drawSongs()
}
let typingSearch
searchInput?.addEventListener('input', () => {
  clearTimeout(typingSearch)
  const next = searchInput.value.trim()
  typingSearch = setTimeout(() => {
    if (next !== search.q) choose({ q: next })
  }, 180)
})
document.getElementById('song-search').addEventListener('submit', (event) => {
  event.preventDefault()
  clearTimeout(typingSearch)
  const next = (searchInput?.value ?? '').trim()
  if (next !== search.q) choose({ q: next })
})

async function loadPage(page) {
  const size = pageRows()
  if (page < 0 || (received.total !== undefined && page * size >= received.total)) return
  const query = searchQuery()
  const key = `${size}:${page}:${query}`
  if (received.asked.has(key)) return
  received.asked.add(key)
  try {
    const found = await fetch(withReveal(`${radio}/songs/page?offset=${page * size}&count=${size}${query}`)).then((r) => r.json())
    // a page asked for before the search changed is not this search's
    if (query !== searchQuery()) return
    const hadSearch = searching
    searching = !!found.searched
    const counted = received.total
    const prevFreq = received.frequency?.slug
    const prevMath = received.math?.slug
    received.total = found.total
    if (page === 0) {
      received.frequency = found.frequency
      received.math = found.math
    }
    if (hadSearch !== searching || (counted !== found.total && searching) || ((prevFreq !== received.frequency?.slug || prevMath !== received.math?.slug) && searching)) drawSearch()
    found.songs.forEach((song, i) => (received.rows[found.offset + i] = song))
    drawSongs()
  } catch {
    received.asked.delete(key) // asked again when it next comes into view
  }
}

/** Forgets what was fetched, when it is old enough that new Songs have moved every row down. */
function freshen() {
  if (Date.now() - received.at < 60_000) return
  Object.assign(received, { total: undefined, rows: [], asked: new Set(), at: Date.now() })
}

function songRow(song, index) {
  const item = document.createElement('li')
  if (!song) {
    item.className = 'unknown'
    item.textContent = '…'
    return item
  }
  // the Song on now is not looked back on: it is where the receiver tunes in live.
  // Only the Radio knows which is on; when the song holds its breath, none is,
  // and the newest is a Song like any other, to be played from its beginning
  const latest = !calendarMode && index === 0 && song.on === true && !search.q
  const about = song.mood ? `${song.mood.join(' + ')} · ${Math.round(song.seconds / 60)} min${song.on && !latest ? ' · live' : ''}` : '…'
  // a Song is linked by the name it was given; a Song with no name is not linked
  const link = Object.assign(
    document.createElement('a'),
    latest ? { href: withReveal('/') } : song.slug && { href: withReveal(`/s/${song.song}/${song.slug}`) },
  )
  link.append(document.createTextNode(latest ? 'tune to live' : song.name ?? `${doorLabel} ${number(song.song)}`))
  link.append(span('mood', `${doorLabel} ${number(song.song)} · ${about}`))
  item.append(link)
  return item
}

function drawSongs() {
  if (!songsDialog.open) return
  // rows fetched for another search, or before the Radio said it could search, are not these
  if (received.query !== searchQuery()) Object.assign(received, { total: undefined, rows: [], asked: new Set(), query: searchQuery() })
  const size = pageRows()
  const total = received.total ?? 0
  const list = document.getElementById('song-list')
  document.getElementById('song-window').style.height = `${size * rowPx}px`
  firstShown = Math.max(0, Math.min(firstShown, Math.max(0, total - size)))
  if (received.total === 0) {
    const nothing = search.q ? 'no Song received matches that' : 'nothing received yet'
    list.replaceChildren(Object.assign(document.createElement('li'), { className: 'unknown', textContent: nothing }))
  } else {
    const shown = Math.min(size, received.total === undefined ? size : total - firstShown)
    list.replaceChildren(...Array.from({ length: shown }, (_, i) => songRow(received.rows[firstShown + i], firstShown + i)))
  }
  document.getElementById('page-up').disabled = firstShown === 0
  document.getElementById('page-down').disabled = firstShown + size >= total
  // the pages in view, and the one after
  const first = Math.floor(firstShown / size)
  const last = Math.floor((firstShown + size - 1) / size)
  for (let page = first; page <= last + 1; page++) loadPage(page)
}

function moveSongs(rows) {
  if (!rows) return
  firstShown += rows
  drawSongs()
}

const songWindow = document.getElementById('song-window')
let wheeled = 0
songWindow.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault()
    wheeled += event.deltaMode === 1 ? event.deltaY * rowPx : event.deltaY
    const rows = Math.trunc(wheeled / rowPx)
    wheeled -= rows * rowPx
    moveSongs(rows)
  },
  { passive: false },
)
let touched
songWindow.addEventListener('touchstart', (event) => (touched = event.touches[0].clientY), { passive: true })
songWindow.addEventListener(
  'touchmove',
  (event) => {
    if (touched === undefined) return
    event.preventDefault()
    const rows = Math.trunc((touched - event.touches[0].clientY) / rowPx)
    if (!rows) return
    touched -= rows * rowPx
    moveSongs(rows)
  },
  { passive: false },
)
songWindow.addEventListener('touchend', () => (touched = undefined))
document.getElementById('page-up').addEventListener('click', () => moveSongs(-pageRows()))
document.getElementById('page-down').addEventListener('click', () => moveSongs(pageRows()))
document.getElementById('songs').addEventListener('keydown', (event) => {
  if (event.target?.matches?.('input, select, textarea')) return
  const moves = {
    ArrowDown: 1,
    ArrowUp: -1,
    PageDown: pageRows(),
    PageUp: -pageRows(),
    Home: -Infinity,
    End: Infinity,
  }
  if (!(event.key in moves)) return
  event.preventDefault()
  const by = moves[event.key]
  if (by === -Infinity) firstShown = 0
  else if (by === Infinity) firstShown = received.total ?? 0
  else firstShown += by
  drawSongs()
})
addEventListener('resize', () => drawSongs())

const knob = document.getElementById('knob')
const panel = document.getElementById('panel')
const songsDialog = document.getElementById('songs')
let ikuApiRef = null
function showPanel(shown, { flush = true } = {}) {
  panel.hidden = !shown
  knob.setAttribute('aria-expanded', String(shown))
  if (shown) {
    ikuApiRef?.close?.()
    tellDetails()
    idleCtrl?.bumpGrace()
  } else if (flush) {
    idleCtrl?.flushPendingWake()
  }
}
knob.addEventListener('click', () => showPanel(panel.hidden))
document.addEventListener('click', (event) => {
  if (!panel.hidden && !panel.contains(event.target) && !knob.contains(event.target)) showPanel(false)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    showPanel(false)
    ikuApiRef?.close?.()
  }
})

// Scientist's hidden 2D dot-matrix Radio View (lazy-loaded only from behind the `iku` knob).
let radioViewCtrl = null
let radioTaps = null

function ensureRadioTaps() {
  const ctx = rackNodes.ctx || listening?.audioContext
  if (!ctx) return null
  if (radioTaps && radioTaps.ctx === ctx) {
    if (rackNodes.voiceBus && !radioTaps.voiceConnected) {
      try {
        rackNodes.voiceBus.connect(radioTaps.voiceAnalyser)
        radioTaps.voiceConnected = true
      } catch {}
    }
    if (rackNodes.musicBus && !radioTaps.musicConnected) {
      try {
        rackNodes.musicBus.connect(radioTaps.musicAnalyser)
        radioTaps.musicConnected = true
      } catch {}
    }
    return radioTaps
  }
  const voiceAnalyser = ctx.createAnalyser()
  voiceAnalyser.fftSize = 256
  voiceAnalyser.smoothingTimeConstant = 0.72
  const musicAnalyser = ctx.createAnalyser()
  musicAnalyser.fftSize = 256
  musicAnalyser.smoothingTimeConstant = 0.76
  radioTaps = {
    ctx,
    voiceAnalyser,
    musicAnalyser,
    voiceBuf: new Uint8Array(voiceAnalyser.fftSize),
    musicBuf: new Uint8Array(musicAnalyser.fftSize),
    freqBuf: new Uint8Array(musicAnalyser.frequencyBinCount),
    voiceFreqBuf: new Uint8Array(voiceAnalyser.frequencyBinCount),
    voiceConnected: false,
    musicConnected: false,
    bands: new Float32Array(8),
  }
  return ensureRadioTaps()
}

function readRadioAudioLevels() {
  const taps = ensureRadioTaps()
  if (!taps || taps.ctx.state !== 'running') return { voice: 0, music: 0, bands: null }
  const rmsOf = (analyser, buf) => {
    analyser.getByteTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128
      sum += v * v
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 3.4)
  }
  const voice = taps.voiceConnected ? rmsOf(taps.voiceAnalyser, taps.voiceBuf) : 0
  const music = taps.musicConnected ? rmsOf(taps.musicAnalyser, taps.musicBuf) : 0
  const edges = [1, 3, 6, 11, 18, 28, 44, 72, 120]
  taps.bands.fill(0)
  if (taps.musicConnected) {
    taps.musicAnalyser.getByteFrequencyData(taps.freqBuf)
    for (let b = 0; b < 8; b++) {
      let s = 0
      const lo = edges[b]
      const hi = Math.min(taps.freqBuf.length, edges[b + 1])
      for (let k = lo; k < hi; k++) s += taps.freqBuf[k]
      taps.bands[b] = hi > lo ? s / ((hi - lo) * 255) : 0
    }
  }
  if (taps.voiceConnected) {
    taps.voiceAnalyser.getByteFrequencyData(taps.voiceFreqBuf)
    for (let b = 0; b < 8; b++) {
      let s = 0
      const lo = edges[b]
      const hi = Math.min(taps.voiceFreqBuf.length, edges[b + 1])
      for (let k = lo; k < hi; k++) s += taps.voiceFreqBuf[k]
      const vBand = hi > lo ? s / ((hi - lo) * 255) : 0
      if (vBand > taps.bands[b]) taps.bands[b] = vBand
    }
  }
  return { voice, music, bands: taps.bands }
}

function readRadioState() {
  if (!showing?.session) return { playing: false }
  const { session, iteration, part } = showing
  const activeSong = [...songs.values()].find((s) => s.session === session)
  const rawT = activeSong && Number.isFinite(activeSong.airing?.begins) ? (now() - activeSong.airing.begins) / 1000 : 0
  const t = Math.max(0, rawT)
  const totalSeconds = session.seconds + songTailSecondsOf(session)
  return {
    session,
    iteration,
    part,
    t,
    rawT,
    totalSeconds,
    intro: activeSong?.intro,
    airing: activeSong?.airing,
    playing: Boolean(listening && activeSong && t < totalSeconds),
  }
}

function readRadioWords() {
  const out = document.getElementById('output')
  if (!out) return []
  const paras = [...out.querySelectorAll('p')].filter((p) => !p.classList.contains('weather') && !p.classList.contains('silence'))
  if (!paras.length) return []
  const last = paras.at(-1)
  const kind = last.className || 'verse'
  const lines = []
  let buf = ''
  for (const node of last.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) buf += node.textContent || ''
    else if (node.nodeType === Node.ELEMENT_NODE && node.classList?.contains('seam')) {
      if (buf.trim()) lines.push({ kind, text: buf.trim() })
      buf = ''
    } else if (node.nodeType === Node.ELEMENT_NODE && !node.classList?.contains('unsaid')) {
      buf += node.textContent || ''
    }
  }
  if (buf.trim()) lines.push({ kind, text: buf.trim() })
  if (lines.length < 2 && paras.length > 1) {
    const prev = paras.at(-2)
    const prevText = (prev.textContent || '').trim().split(/\s{2,}|\n/).at(-1)
    if (prevText) lines.unshift({ kind: prev.className || 'verse', text: prevText })
  }
  return lines.slice(-3)
}

let loadingRadioView
const radioViewProxy = {
  isActive: () => Boolean(radioViewCtrl?.isActive?.()),
  async toggle() {
    if (!radioViewCtrl) {
      loadingRadioView ??= import('/radio-view.js').then((mod) => {
        radioViewCtrl = mod.createRadioView({
          getState: readRadioState,
          getAudioLevels: readRadioAudioLevels,
          getWords: readRadioWords,
          rack: rackCtrl,
          stems: stemCtrl,
        })
        return radioViewCtrl
      })
      await loadingRadioView
    }
    radioViewCtrl.toggle()
    return radioViewCtrl.isActive()
  },
}

// Easter egg: typing "iku" anywhere on the page reveals the scientist's secret
// "iku knob" next to the public tuning knob (never advertised in the UI).
;(() => {
  let typed = ''
  let loadingIku
  const isEditable = (el) =>
    Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && radioViewCtrl?.isActive?.() && panel.hidden && !ikuApiRef?.isOpen?.() && !songsDialog?.open) {
      radioViewCtrl.setActive(false)
      return
    }
    if (capturing || event.ctrlKey || event.metaKey || event.altKey) return
    if (isEditable(event.target) || event.key.length !== 1) return
    typed = (typed + event.key.toLowerCase()).slice(-3)
    if (typed !== 'iku') return
    typed = ''
    if (ikuApiRef) {
      ikuApiRef.reveal()
      return
    }
    loadingIku ??= import('/iku.js')
      .then((mod) => {
        ikuApiRef = mod.mountIkuKnob({
          rack: rackCtrl,
          radioView: radioViewProxy,
          onOpen: () => showPanel(false, { flush: false }),
          onActivity: () => idleCtrl?.bumpGrace(),
          onClose: () => idleCtrl?.flushPendingWake(),
        })
        ikuApiRef.reveal()
        return ikuApiRef
      })
      .catch(() => {
        loadingIku = undefined
      })
  })
})()
for (const evt of ['pointerdown', 'keydown']) {
  document.addEventListener(evt, () => {
    if (!listening) idleCtrl?.bumpGrace()
  })
}
document.getElementById('open-songs').addEventListener('click', () => {
  showPanel(false, { flush: false })
  freshen()
  firstShown = 0
  songsDialog.showModal()
  drawSearch()
  drawSongs()
})
document.getElementById('close-songs').addEventListener('click', () => songsDialog.close())
songsDialog.addEventListener('close', () => idleCtrl?.flushPendingWake())

// A Song asked for by its name, at /s/<its number>/<the slug its name makes>,
// is played from its beginning. The Radio serves it only when the slug is the
// Song's; a Song is never asked for by its number alone.
const replayAt = (path) => {
  // the address says a slug's letters by percent signs (silicon-serenade%C2%B2); the slug is what they spell
  let said = path
  try {
    said = decodeURIComponent(path).normalize('NFC')
  } catch {}
  const asked = /^\/s\/([1-9]\d{0,399})\/([\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\-]{0,399})$/u.exec(said)
  return asked ? { index: BigInt(asked[1]), number: BigInt(asked[1]).toLocaleString('en'), slug: asked[2] } : undefined
}
const playlistAt = (path) => {
  const p = /^\/p\/([0-9a-z]{2,512})$/.exec(path)
  if (p) return { kind: 'p', slug: p[1] }
  const m = /^\/m\/([a-z0-9]{1,32})$/.exec(path)
  if (m) return { kind: 'm', slug: m[1] }
  return undefined
}
const playlistKey = (pl) => (pl ? `${pl.kind ?? 'p'}:${pl.slug}` : '')
const playlistPathOf = (pl) => (pl.kind === 'm' ? `/m/${pl.slug}` : `/p/${pl.slug}`)
const playlistJsonUrlOf = (pl, after) =>
  pl.kind === 'm'
    ? `${radio}/m/${pl.slug}.json${after ? `?after=${encodeURIComponent(after)}` : ''}`
    : `${radio}/p/${pl.slug}.json`
const frequencyAt = (path) => {
  const asked = /^\/f\/([a-z0-9][a-z0-9-]{0,119})$/.exec(path)
  return asked ? { slug: asked[1] } : undefined
}
let replay = replayAt(location.pathname)
let playlist = replay ? undefined : playlistAt(location.pathname)
let frequency = replay || playlist ? undefined : frequencyAt(location.pathname)
// A visit is the page's first entry being a Song's page: only then is the Song's
// intro heard. Everything after the first entry, carrying on, the back button,
// live, is not a visit, whatever address it lands on.
// `?intro=0` leaves the intro out, for a capture of the Song's sound alone (packages/marketing)
// a page that carries on after an update has no use for an intro: it is not a visit
const resuming = takeResume()
const introOff = new URLSearchParams(location.search).get('intro') === '0' || resuming
let entry = Boolean(replay) && !introOff

// Carrying on (plan "Carry on listening"). A Song heard again ends, and the
// listener may carry on: to the next Song that aired, and the next, until
// the song is live again, or straight to live. It is all taken up within
// this page, on the same sound, because a browser lets a page sound only
// after a click, and a page loaded again would have to be clicked again. The
// address follows what is heard, so it can still be shared, and the back
// button returns to the Song before. Autoplay, carrying on without being
// asked, is remembered in this browser until it is turned off.
const autoplayKey = 'ikuradio:autoplay'
function autoplaying() {
  try {
    return localStorage.getItem(autoplayKey) === 'on'
  } catch {
    return false
  }
}
function setAutoplay(on) {
  if (!calendarMode) {
    try {
      if (on) localStorage.setItem(autoplayKey, 'on')
      else localStorage.removeItem(autoplayKey)
    } catch {
      // a browser that keeps nothing still carries on for as long as the page is open
    }
  }
  autoplayOn = on
  drawAutoplay()
}
let autoplayOn = calendarMode ? false : autoplaying()

/** The knob's toggle: shown on single-Song and finite playlist pages (forever `/m/` playlists and live always carry on and never repeat). */
function drawAutoplay() {
  const toggle = document.getElementById('autoplay')
  toggle.hidden = !replay && !(playlist && playlist.kind !== 'm')
  toggle.setAttribute('aria-pressed', String(autoplayOn))
  toggle.textContent = autoplayOn ? 'autoplay ✓' : 'autoplay'
}
document.getElementById('autoplay').addEventListener('click', () => setAutoplay(!autoplayOn))

/** What the page says of the Song or playlist it will play from its beginning, or of live. */
let titled = true // the Radio titled the page it served
function tellReplay() {
  document.getElementById('play').textContent = playlist
    ? playlist.kind === 'm' && playlist.name
      ? `play ${playlist.name}`
      : 'play playlist'
    : frequency
      ? frequency.name
        ? `tune to ${frequency.name}`
        : 'tune in'
      : replay || calendarMode
        ? 'play song'
        : 'tune to live'
  const offered = document.getElementById('offered')
  // the Radio wrote the number and the name of the Song (or playlist/frequency summary) it served the page for;
  // a Song taken up in this page is told its number, and its name when known
  if (!offered.hasAttribute('data-served')) {
    if (playlist) {
      offered.textContent =
        playlist.kind === 'm'
          ? `${playlist.name ?? playlist.slug}${playlist.formula ? ` · ${playlist.formula}` : ''}`
          : playlist.items?.length
            ? `Playlist · ${playlist.items.length} song${playlist.items.length === 1 ? '' : 's'}`
            : 'Playlist'
    } else if (frequency) {
      offered.textContent = frequency.name
        ? `${frequency.name}${frequency.count ? ` · ${frequency.count.toLocaleString('en')} songs` : ''}`
        : frequency.slug
    } else if (replay) {
      offered.textContent = `${doorLabel} ${replay.number}${replay.name ? ` · ${replay.name}` : ''}`
    } else if (calendarMode) {
      if (calendarInfo?.today) {
        offered.textContent = `${doorLabel} ${number(calendarInfo.today.song)}${calendarInfo.today.name ? ` · ${calendarInfo.today.name}` : ''}`
      } else if (calendarInfo && calendarInfo.revealed === 0) {
        offered.textContent = `${doorLabel} 1 opens Dec 1 at 00:00 Finland time`
      } else {
        offered.textContent = ''
      }
    } else {
      offered.textContent = ''
    }
  }
  offered.hidden = !offered.textContent
  document.getElementById('live').hidden = calendarMode || (!replay && !playlist && !frequency)
  // the Radio titled the served page; the page titles itself only after client navigation
  if (titled) titled = false
  else {
    document.title = playlist
      ? playlist.kind === 'm'
        ? `${playlist.name ?? playlist.slug} · ${showSite}`
        : playlist.items?.length
          ? `Playlist · ${playlist.items.length} Song${playlist.items.length === 1 ? '' : 's'} · ${showSite}`
          : `Playlist · ${showSite}`
      : frequency
        ? `${frequency.name ?? frequency.slug} · ${showSite}`
        : replay
          ? replay.name
            ? `${replay.name} · ${showSite}`
            : `Song ${replay.number} · ${showSite}`
          : showSite
  }
  drawAutoplay()
}
tellReplay()

// What is being listened to, once the page is switched on: its sound, where
// its words go, and the loops that keep it going, stopped when it carries on.
let listening
const loops = []
const loopSpecs = []
let generation = 0
let futureWaitTimer
let futureWaitCleanup
function every(ms, then) {
  const spec = { ms, then, lastAt: Date.now() }
  loopSpecs.push(spec)
  loops.push(
    setInterval(() => {
      if (mediaPlayer?.isPaused()) return
      spec.lastAt = Date.now()
      then()
    }, ms),
  )
}
/** Stops whatever is being listened to, so something else may be taken up. */
function stopListening({ keep } = {}) {
  for (const loop of loops.splice(0)) clearInterval(loop)
  loopSpecs.length = 0
  clearTimeout(futureWaitTimer)
  futureWaitTimer = undefined
  if (futureWaitCleanup) {
    futureWaitCleanup()
    futureWaitCleanup = undefined
  }
  mediaPlayer?.setSkipHandlers({ next: null, prev: null })
  mediaPlayer?.setPositionState(null)
  generation++
  bridgeEnds()
  signalReset()
  rezzy.away()
  document.querySelectorAll('#output .dj').forEach((node) => node.remove())
  // abandon any preloads still in flight so they never leak into `songs` after switching modes
  if (preloading) {
    const abandoned = preloading
    preloading = undefined
    abandoned.ready.then((r) => r?.prepared && r.prepared !== keep && songs.delete(r.prepared.place))
  }
  if (preloadingPlaylist) {
    const abandoned = preloadingPlaylist
    preloadingPlaylist = undefined
    abandoned.ready.then((r) => r?.first && r.first !== keep && songs.delete(r.first.place))
  }
  // stop any audio already playing or scheduled on the Web Audio clock with a brief click-free fade
  stopAllSounds(listening?.audioContext)
  for (const [key, s] of songs) {
    if (s !== keep) songs.delete(key)
  }
  // what it would have let go is gone with the Songs
  queued.archive = false
  showing = undefined
  // the details, sections, and offered line the Radio wrote were of the Song it served for
  for (const id of ['details', 'mood', 'composition', 'structure', 'musicianism', 'choir', 'offered']) {
    document.getElementById(id)?.removeAttribute('data-served')
  }
  tellDetails()
}

/** Takes up Song `n` from its beginning, in this page, at the link its name makes. */
function carryOnTo(n, slug, name, { push = true, ready } = {}) {
  exitIdleForPlayback()
  stopListening({ keep: ready?.prepared })
  playlist = undefined
  frequency = undefined
  const at = `/s/${n}/${slug}`
  replay = { ...replayAt(at), name }
  if (push) history.pushState(null, '', withReveal(at))
  tellReplay()
  listenAgain(listening.output, listening.audioContext, ready)
}

/** Takes up a playlist at `/p/<slug>` or `/m/<slug>`, playing every Song in order seamlessly. */
function carryOnToPlaylist(target, { push = true } = {}) {
  const next = typeof target === 'string' ? { kind: 'p', slug: target } : { kind: target.kind ?? 'p', slug: target.slug, ...(target.name ? { name: target.name } : {}), ...(target.formula ? { formula: target.formula } : {}) }
  exitIdleForPlayback()
  stopListening()
  replay = undefined
  frequency = undefined
  playlist = next
  if (push) history.pushState(null, '', withReveal(playlistPathOf(next)))
  tellReplay()
  listenPlaylist(listening.output, listening.audioContext)
}

/** Tunes to a synchronized Frequency at `/f/<slug>`, in this page. */
function tuneFrequency(slug, name, count, { push = true } = {}) {
  exitIdleForPlayback()
  stopListening()
  replay = undefined
  playlist = undefined
  frequency = { slug, ...(name ? { name } : {}), ...(count ? { count } : {}) }
  if (push) history.pushState(null, '', withReveal(`/f/${slug}`))
  tellReplay()
  listenLive(listening.output, listening.audioContext)
}

/** Takes up live, in this page. */
function tuneLive({ push = true } = {}) {
  exitIdleForPlayback()
  stopListening()
  replay = undefined
  playlist = undefined
  frequency = undefined
  if (push) history.pushState(null, '', withReveal('/'))
  tellReplay()
  listenLive(listening.output, listening.audioContext)
}

/** Carries on after Song `song`: with the next Song that aired after it, or with live (or end CTAs on calendar Shows). */
async function carryOn(song, preloaded) {
  const mine = generation
  if (preloaded?.after?.song && preloaded.ready?.prepared && songs.has(preloaded.ready.prepared.place)) {
    const { after, ready } = preloaded
    carryOnTo(after.song, after.slug, after.name, { ready })
    return
  }
  if (preloaded?.after) {
    const after = preloaded.after
    if (after.song) carryOnTo(after.song, after.slug, after.name)
    else if (calendarMode || after.done) {
      setAutoplay(false)
      offerToCarryOn(song)
    } else tuneLive()
    return
  }
  waiting('finding the next Song')
  try {
    const after = await fetch(withReveal(`${radio}/songs/after?song=${song}`)).then((r) => {
      if (!r.ok) throw new Error(`${r.status}`)
      return r.json()
    })
    if (mine !== generation) return
    if (after.song) carryOnTo(after.song, after.slug, after.name)
    else if (calendarMode || after.done) {
      setAutoplay(false)
      offerToCarryOn(song)
    } else tuneLive()
  } catch {
    if (mine !== generation) return
    offerToCarryOn(song)
  }
}

/** On a calendar Show, starts playing from Luukku/Day 1 with autoplay enabled through all revealed doors. */
async function autoplayFromStart() {
  exitIdleForPlayback()
  const mine = generation
  setAutoplay(true)
  waiting(`starting from ${doorLabel} 1`)
  try {
    const tactus = calendarInfo?.first ? calendarInfo : await askRadio()
    if (mine !== generation) return
    const first = tactus.first ?? tactus.today
    if (first?.song && first?.slug) {
      carryOnTo(first.song, first.slug, first.name)
      return
    }
  } catch {}
  if (mine !== generation) return
  setAutoplay(false)
  offerToCarryOn('1')
}

/** A Song heard again has ended, and the Radio has a new release: the page reloads at the Song it would carry on to, or where it is. */
async function updateAfter(song) {
  waiting('the receiver is being updated')
  if (autoplayOn) {
    const after = await fetch(withReveal(`${radio}/songs/after?song=${song}`)).then((r) => r.json()).catch(() => ({}))
    history.replaceState(null, '', withReveal(after.song ? `/s/${after.song}/${after.slug}` : '/'))
  }
  await reloadForUpdate()
}

/** Replays a single Song from its beginning (cancelling idle and resuming media inside the user gesture). */
function replayCurrentSong(song) {
  exitIdleForPlayback()
  if (replay && String(replay.index) === String(song)) {
    stopListening()
    tellReplay()
    listenAgain(listening.output, listening.audioContext)
    return
  }
  const slug = replay?.slug || (calendarInfo?.today?.song === String(song) ? calendarInfo.today.slug : undefined)
  if (slug) {
    carryOnTo(song, slug, replay?.name ?? calendarInfo?.today?.name, { push: false })
    return
  }
  tuneLive()
}

/** Where a Song heard again has ended: replay, autoplay, or live, in place of the hint. */
function offerToCarryOn(song, { deferIdle = false } = {}) {
  const button = (words, then) => Object.assign(document.createElement('button'), { type: 'button', className: 'carry', textContent: words, onclick: then })
  if (calendarMode) {
    const mainStation = Object.assign(document.createElement('a'), {
      className: 'carry',
      href: 'https://ikurad.io/',
      textContent: 'ikurad.io ↗',
    })
    document.getElementById('status').replaceChildren(
      button('replay song', () => replayCurrentSong(song)),
      button('autoplay from start', () => autoplayFromStart()),
      mainStation,
    )
    if (!deferIdle) enterIdle('ended')
    return
  }
  document.getElementById('status').replaceChildren(
    button('replay song', () => replayCurrentSong(song)),
    button('autoplay next', () => {
      exitIdleForPlayback()
      setAutoplay(true)
      carryOn(song)
    }),
    button('tune to live', () => tuneLive()),
  )
  if (!deferIdle) enterIdle('ended')
}

/** Where a playlist has ended: loop it with autoplay on, or tune to live. */
function offerToCarryOnPlaylist(target, { deferIdle = false } = {}) {
  const button = (words, then) => Object.assign(document.createElement('button'), { type: 'button', className: 'carry', textContent: words, onclick: then })
  if (calendarMode) {
    const mainStation = Object.assign(document.createElement('a'), {
      className: 'carry',
      href: 'https://ikurad.io/',
      textContent: 'ikurad.io ↗',
    })
    document.getElementById('status').replaceChildren(
      button('autoplay from start', () => {
        setAutoplay(true)
        carryOnToPlaylist(target, { push: false })
      }),
      mainStation,
    )
    if (!deferIdle) enterIdle('ended')
    return
  }
  document.getElementById('status').replaceChildren(
    button('autoplay again', () => {
      setAutoplay(true)
      carryOnToPlaylist(target, { push: false })
    }),
    button('tune to live', () => tuneLive()),
  )
  if (!deferIdle) enterIdle('ended')
}

// the knob's way back to live is taken up in this page, once it is switched on
document.getElementById('live').addEventListener('click', (event) => {
  if (!listening) return
  event.preventDefault()
  showPanel(false)
  tuneLive()
})

// back and forward go to the Song, playlist, or live (or today's song on calendar Shows) the address names
addEventListener('popstate', () => {
  const askedSong = replayAt(location.pathname)
  const askedList = askedSong ? undefined : playlistAt(location.pathname)
  const askedFreq = askedSong || askedList ? undefined : frequencyAt(location.pathname)
  if (!listening) {
    replay = askedSong
    playlist = askedList
    frequency = askedFreq
    // the page's first entry was not this one
    entry = false
    idleCtrl?.exit()
    document.getElementById('offered')?.removeAttribute('data-served')
    tellReplay()
    revealPlay()
    if (frequency) askRadio().catch(() => {})
    armCurrentFrontGrace()
    return
  }
  if (askedList) carryOnToPlaylist(askedList, { push: false })
  else if (askedFreq) tuneFrequency(askedFreq.slug, undefined, undefined, { push: false })
  else if (askedSong) carryOnTo(String(askedSong.index), askedSong.slug, undefined, { push: false })
  else if (calendarMode && calendarInfo?.today) {
    carryOnTo(calendarInfo.today.song, calendarInfo.today.slug, calendarInfo.today.name, { push: false })
  } else tuneLive({ push: false })
})

/**
 * Gets a Song heard again ready: asks the Radio whether it has been
 * received, and, if so, begins to prepare it: its Session, its Music, its
 * takes sung, a visit's intro said. Nothing here needs the page to be
 * switched on, so it may begin before the first click.
 */
async function readyReplay(index, visit) {
  const song = String(index)
  // the throats' engine and dictionary are fetched while the Radio and the Archive are asked
  openThroats()
  const tactus = await askRadio()
  // only what has been received may be heard again: nothing from the future
  const revealedByCeiling =
    !calendarMode &&
    tactus.revealed &&
    /^\d+$/.test(String(tactus.revealed)) &&
    index >= 1n &&
    index <= BigInt(tactus.revealed)
  const aired =
    tactus.playing?.song === song ||
    revealedByCeiling ||
    (await fetch(withReveal(`${radio}/songs?before=${index + 1n}&count=1`))
      .then((r) => r.json())
      .then((found) => found.some((a) => a.song === song))
      .catch(() => false))
  if (!aired) return { aired: false }
  const airing = { song, session: archiveSessionUrl(`sessions/${song}.json`, tactus.archive, tactus.archiveVersion ?? seenArchive), archive: tactus.archive, begins: Infinity, seconds: 0, visit }
  const prepared = prepare(airing)
  // If the Session pins a cosmic scene (e.g. `starburst`), tune the front page as soon as its Session loads
  prepared.starting.then(() => {
    if (prepared.session?.scene && replay && String(replay.index) === song) {
      tuneSpace(prepared.session.song, prepared.session.scene)
    }
  })
  // a hidden sign for whatever films the page: everything is fetched and the Song may begin
  Promise.all([prepared.starting, prepared.preparing]).then(() => prepared.startable && (document.body.dataset.ready = 'yes'))
  return { aired: true, tactus, airing, prepared }
}

/** Fetches a playlist's metadata (first page for `/m/<slug>`) and begins preloading its first Song before the play click. */
async function readyPlaylist(target) {
  openThroats()
  const kind = target.kind ?? 'p'
  const response = await fetch(withReveal(playlistJsonUrlOf(target)), { cache: 'no-store' })
  if (!response.ok) return { found: false }
  const data = await response.json()
  const items = Array.isArray(data?.songs) ? data.songs : []
  if (!items.length) {
    return kind === 'm'
      ? {
          found: true,
          empty: true,
          kind,
          slug: target.slug,
          name: data.name,
          formula: data.formula,
          archive: data.archive,
          items: [],
          hasMore: false,
          ...(data.nextAfter ? { nextAfter: data.nextAfter } : {}),
          ...(data.nextSong ? { nextSong: data.nextSong } : {}),
        }
      : { found: false }
  }
  window.space?.tune(items[0].song)
  const airing = {
    song: items[0].song,
    session: items[0].session,
    archive: data.archive,
    begins: Infinity,
    seconds: items[0].seconds || 0,
    slot: 0,
    visit: false,
  }
  const first = prepare(airing)
  return {
    found: true,
    kind,
    slug: target.slug,
    ...(data.name ? { name: data.name } : {}),
    ...(data.formula ? { formula: data.formula } : {}),
    archive: data.archive,
    items,
    hasMore: Boolean(data.hasMore),
    ...(data.nextAfter ? { nextAfter: data.nextAfter } : {}),
    ...(data.nextSong ? { nextSong: data.nextSong } : {}),
    first,
  }
}

const tuneSpace = (song, requestedScene) => {
  if (window.space?.tune) window.space.tune(String(song), requestedScene)
  else addEventListener('DOMContentLoaded', () => window.space?.tune?.(String(song), requestedScene), { once: true })
}

// A page that is opened at a Song or playlist begins to ready it at once, before anything
// is clicked, so that it is ready sooner when it is. Only the page at
// `/` waits for the click: it has nothing yet to ready.
// ?time=<seconds> is a look at the page, held still: nothing is readied until the Song is played
const looking = new URLSearchParams(location.search).has('time')
// a Song's own page has the space of its Song from the first moment, before it is played
if (replay) tuneSpace(replay.index)
let preloading = replay && !looking ? { song: String(replay.index), ready: readyReplay(replay.index, !introOff).catch(() => undefined) } : undefined
let preloadingPlaylist = playlist && !looking ? { key: playlistKey(playlist), ready: readyPlaylist(playlist).catch(() => undefined) } : undefined

/**
 * Hidden signs for whatever films the page (packages/marketing): `started` when the
 * front page has gone and the page is sounding, `finished` when what is filmed is over,
 * just before the page shows anything after it. They change nothing in the page.
 */
const announce = (name) => dispatchEvent(new CustomEvent(`ikuradio:${name}`))

// Promo (hidden): a Song's own address with `?promo=<seconds>` is a page to be
// screen-recorded as a short film. The clock starts at the click. The Song
// begins with its intro as a visit does, and at `seconds` minus `outro` the
// sound and the words fade out together, and the promo view comes up, to
// stay: no autoplay, no links, nothing to press.
// `?promo=<seconds>` (twenty or more) is a promo, as above. `?promo=0` is a capture of the Song
// as it is, whole: the same page, with nothing in it that could come between a recording and
// the Song (the Radio is not asked again, the Songs are not listed, an update does not
// reload it), and no fade out: when the Song has ended, the page says so (`finished`) and rests.
const promoLength = (() => {
  const asked = new URLSearchParams(location.search).get('promo')
  if (!replay || asked === null) return undefined
  const seconds = Number(asked)
  return seconds === 0 || (Number.isFinite(seconds) && seconds >= 20) ? seconds : undefined
})()
const capturing = promoLength !== undefined
/** A promo, which has a length, and so a brief intro and an outro. */
const shortened = promoLength > 0
const outroSeconds = 4
// What a promo does to Rezzy's introduction, for it to be short: the speech is said this much
// faster, is cut after the sentence that reaches this many syllables, begins this many seconds
// into the intro, and the Song begins this many seconds after it ends.
const briefIntro = { speed: 1.25, syllables: 36, lead: 0.6, tail: 1 }
/** The first sentences of a speech, as many as fit `briefIntro.syllables`; the first always. */
function briefly(text) {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text]
  const syllables = (s) => (s.match(/[aeiouy]+/gi) ?? []).length
  let kept = ''
  let count = 0
  for (const sentence of sentences) {
    count += syllables(sentence)
    if (kept && count > briefIntro.syllables) break
    kept += sentence
  }
  return kept.trim()
}
if (capturing) document.body.classList.add('promo')
let promoClock // when the click began the promo, in ms
let promoPhase = 0 // 0 playing, 1 fading out, 2 the promo view

/** Steps the promo; true once it has taken over from the Song. */
function promoStep(audioContext, songOver) {
  const spent = (Date.now() - promoClock) / 1000
  if (promoPhase === 0 && (songOver || spent >= promoLength - outroSeconds)) {
    promoPhase = 1
    const level = audioContext.currentTime
    master?.gain.setValueAtTime(master.gain.value, level)
    master?.gain.linearRampToValueAtTime(0, level + outroSeconds)
    document.body.classList.add('outro')
    promoOutAt = Date.now() + outroSeconds * 1000
  }
  // the promo view comes up in the middle of the fade out, and its address flashes in the last second
  if (promoPhase === 1) {
    if (Date.now() >= promoOutAt - (outroSeconds / 2) * 1000) document.body.classList.add('promoted')
    if (Date.now() >= promoOutAt - 1000) document.body.classList.add('flash')
  }
  if (promoPhase === 1 && Date.now() >= promoOutAt) {
    promoPhase = 2
    for (const loop of loops.splice(0)) clearInterval(loop)
    audioContext.suspend().catch(() => {})
    announce('finished')
  }
  return promoPhase > 0
}
let promoOutAt = 0

async function listenAgain(output, audioContext, handedReady) {
  const mine = generation
  const { index, number: named } = replay
  const song = String(index)
  const visit = entry
  entry = false
  // what was readied before the click or handed off from the previous Song; any other is let go
  const early = preloading
  preloading = undefined
  let ready
  if (handedReady?.prepared) {
    handedReady.prepared.preloadOnly = false
    ready = handedReady
    early?.ready.then((r) => r?.prepared && r.prepared !== ready.prepared && songs.delete(r.prepared.place))
  } else {
    if (!early || early.song !== song) loadingBegins(output, `readying ${doorLabel} ${named}`)
    if (early?.song === song) ready = await early.ready
    else early?.ready.then((r) => r?.prepared && songs.delete(r.prepared.place))
    if (!ready) {
      loadingBegins(output, `readying ${doorLabel} ${named}`)
      ready = await readyReplay(index, visit).catch(() => undefined)
    }
  }
  if (mine !== generation) return
  if (!ready) {
    loadingEnds()
    signalNotice('the radio is quiet')
    enterIdle('quiet')
    return
  }
  if (!ready.aired) {
    loadingEnds()
    weather(output, calendarMode ? `${doorLabel} ${named} has not opened yet` : `Song ${named} has not been received yet`)
    waiting(calendarMode ? 'open songs from the knob' : 'tune to live from the knob')
    enterIdle('ended')
    return
  }
  const { tactus, airing, prepared } = ready
  if (!prepared.startable) {
    every(160, () => {
      // throats already open from a Song before are idle, and are asked to sing this one's first takes
      singSoon()
      // a DJ with something to say walks on while the Song is still readying
      if (prepared.intro?.coming) rezzy.comeIn()
      if (!prepared.startable) {
        const progress = `readying ${doorLabel} ${named} · ${prepared.firstReady} / ${prepared.first || '…'}`
        loadingBegins(output, progress)
        waiting(progress)
      }
    })
    await prepared.starting
    if (mine !== generation) return
    for (const loop of loops.splice(0)) clearInterval(loop)
  }
  if (!prepared.startable) {
    loadingEnds()
    weather(output, `${doorLabel} ${named} cannot be found in the Archive`)
    offerToCarryOn(song)
    return
  }
  loadingEnds()
  airing.seconds = prepared.session.seconds
  // a Song with no speech to introduce it has no use for Rezzy, who was in place for the promo
  if (capturing && !prepared.intro?.speech) rezzy.away()
  // a visit hears the Song's intro first, which lies before its moment 0, and begins
  // when the DJ, if there is one, is in position; an autoplay handoff begins right away
  const arrives = prepared.intro?.speech ? rezzy.comeIn() : 0
  const leadMs = prepared.intro?.speech ? 1200 : handedReady ? 150 : 600
  airing.begins = Math.max(now() + leadMs, arrives + 500) + (prepared.intro?.seconds ?? 0) * 1000
  // Preload the next Song while this one plays whenever autoplay is on so transitions start instantly without a loader
  let nextPrep
  const releaseNextPrep = () => {
    if (!nextPrep) return
    const old = nextPrep
    nextPrep = undefined
    if (old.ready?.prepared) songs.delete(old.ready.prepared.place)
  }
  const syncNextPreload = () => {
    if (capturing || shortened) return
    if (!autoplayOn || queued.radio) {
      releaseNextPrep()
      return
    }
    if (nextPrep) return
    const state = { after: undefined, ready: undefined }
    nextPrep = state
    fetch(withReveal(`${radio}/songs/after?song=${song}`))
      .then((r) => (r.ok ? r.json() : undefined))
      .then((after) => {
        if (mine !== generation || nextPrep !== state || !after) return
        state.after = after
        if (!after.song) return
        const nextAiring = {
          song: after.song,
          session: archiveSessionUrl(`sessions/${after.song}.json`, tactus.archive, tactus.archiveVersion ?? seenArchive),
          archive: tactus.archive,
          begins: Infinity,
          seconds: 0,
          visit: false,
        }
        const nextPrepared = prepare(nextAiring)
        nextPrepared.preloadOnly = true
        state.ready = { aired: true, tactus, airing: nextAiring, prepared: nextPrepared }
        singSoon()
      })
      .catch(() => {
        if (nextPrep === state) nextPrep = undefined
      })
  }
  syncNextPreload()
  // heard again, the page still asks, so it learns when it is out of date
  if (!capturing) every(5000, () => askRadio().catch(() => {}))
  const tailSeconds = songTailSecondsOf(prepared.session)
  let ended = false
  let tailSettled = false
  every(50, () => {
    placeSounds(audioContext)
    singSoon()
    syncNextPreload()
    const t = (now() - airing.begins) / 1000
    if (shortened && promoStep(audioContext, t >= airing.seconds)) return
    const said = tellIntro(prepared, t)
    if (t < 0) {
      if (said) loadingEnds()
      else if (t < -0.5) loadingUpdate(`${doorLabel} ${named} begins in ${Math.ceil(-t)}s`)
      return waiting(said ?? `${doorLabel} ${named} begins in ${Math.ceil(-t)}s`)
    }
    loadingEnds()
    if (t < airing.seconds) {
      writeUpTo(output, prepared, t)
      if (prepared.missing && t < 6) waiting('its voices were lost; only its words remain')
      return
    }
    if (!ended) {
      ended = true
      announce('finished')
      if (capturing) return
      bridgeEnds()
      weather(output, `Song ${named} has ended`)
      if (!autoplayOn && !queued.radio) {
        releaseNextPrep()
        // Show carry-on controls right away, but let the final bed/drone/reverb tail finish fading before entering idle
        offerToCarryOn(song, { deferIdle: tailSeconds > 0 })
      }
    }
    if (capturing || tailSettled) return
    const settleAfter = queued.radio ? Math.min(tailSeconds, 2.0) : autoplayOn ? Math.min(tailSeconds, 3.0) : tailSeconds
    if (t < airing.seconds + settleAfter) return
    tailSettled = true
    // a Radio that has moved on is taken up now; where the page lands is the Song it would have carried on to
    if (queued.radio) {
      releaseNextPrep()
      return updateAfter(song)
    }
    if (autoplayOn) carryOn(song, nextPrep)
    else if (tailSeconds > 0) enterIdle('ended')
  })
}

// Listening, for as long as the page is open. Every few seconds the Radio is
// asked what plays and what comes; many times a second, the page catches up
// with the Tactus. If the Radio cannot be reached, the page goes on with
// what it already has, shows a quiet signal notice on `#signal`, and asks again.
const breath = '~ the song holds its breath ~'

/**
 * Plays every Song in `playlist` seamlessly in order: no pause or bottom
 * navigation buttons between Songs. When the last Song finishes, `autoplayOn`
 * loops the playlist seamlessly back to Track 1; otherwise end-of-playlist
 * CTAs (`autoplay again` and `tune to live`) are offered.
 */
async function listenPlaylist(output, audioContext) {
  const mine = generation
  const target = playlist ? { kind: playlist.kind ?? 'p', slug: playlist.slug, name: playlist.name, formula: playlist.formula } : undefined
  if (!target?.slug) return
  const key = playlistKey(target)
  const early = preloadingPlaylist
  preloadingPlaylist = undefined
  let loaded
  if (early?.key === key) loaded = await early.ready
  else early?.ready.then((r) => r?.first && songs.delete(r.first.place))
  loaded ??= await readyPlaylist(target).catch(() => undefined)
  if (mine !== generation) {
    if (loaded?.first) songs.delete(loaded.first.place)
    return
  }
  if (!loaded || !loaded.found) {
    weather(output, 'this playlist cannot be found')
    waiting('tune to live from the knob')
    enterIdle('ended')
    return
  }
  const forever = target.kind === 'm'
  const { archive, items, first } = loaded
  let hasMore = Boolean(loaded.hasMore)
  let nextAfter = loaded.nextAfter
  let waitingSong = loaded.nextSong
  let waitingForFuture = false
  let futureWaitAttempt = 0
  let lastFuturePollAt = 0
  let pageFetchFailures = 0
  let nextPageFetchAt = 0
  let fetchingMore
  const resolvedTarget = {
    kind: target.kind,
    slug: target.slug,
    ...(loaded.name ? { name: loaded.name } : {}),
    ...(loaded.formula ? { formula: loaded.formula } : {}),
  }
  playlist = { ...resolvedTarget, items, hasMore, ...(nextAfter ? { nextAfter } : {}), at: 0 }
  tellReplay()

  const clearFutureWaitTimer = () => {
    clearTimeout(futureWaitTimer)
    futureWaitTimer = undefined
  }

  const currentRevealed = () => (calendarMode ? calendarInfo?.revealed : liveRevealedSong)

  const scheduleFuturePoll = () => {
    clearFutureWaitTimer()
    if (!forever || !waitingForFuture || mine !== generation) return
    const delay = foreverBackoffMs({
      attempt: futureWaitAttempt,
      waitingSong,
      revealed: currentRevealed(),
    })
    futureWaitTimer = setTimeout(() => {
      futureWaitTimer = undefined
      if (mine !== generation || !waitingForFuture) return
      void pollPulseForFuture()
    }, delay)
  }

  const showWaitingForFuture = ({ resetBackoff = true } = {}) => {
    const wasWaiting = waitingForFuture
    waitingForFuture = true
    if (resetBackoff && !wasWaiting) futureWaitAttempt = 0
    playlist.waitingSong = waitingSong
    loadingEnds()
    bridgeEnds()
    showing = undefined
    tellDetails()
    const waitText = waitingSong ? `waiting for ${doorLabel} ${number(waitingSong)}` : 'waiting for the next Song'
    weather(output, waitText)
    const label = span('side', `${resolvedTarget.name ?? resolvedTarget.slug} · ${waitText}`)
    if (calendarMode) {
      const mainStation = Object.assign(document.createElement('a'), {
        className: 'carry',
        href: 'https://ikurad.io/',
        textContent: 'ikurad.io ↗',
      })
      document.getElementById('status').replaceChildren(label, mainStation)
    } else {
      const liveBtn = Object.assign(document.createElement('button'), {
        type: 'button',
        className: 'carry',
        textContent: 'tune to live',
        onclick: () => tuneLive(),
      })
      document.getElementById('status').replaceChildren(label, liveBtn)
    }
    if (!wasWaiting) scheduleFuturePoll()
  }

  const fetchNextMathPage = (cursor, { fromFuturePoll = false } = {}) => {
    if (!forever || fetchingMore) return
    if (!fromFuturePoll && Date.now() < nextPageFetchAt) return
    if (fromFuturePoll) lastFuturePollAt = Date.now()
    fetchingMore = fetch(withReveal(playlistJsonUrlOf(resolvedTarget, cursor)), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : undefined))
      .then((data) => {
        if (mine !== generation) return
        if (!data) {
          pageFetchFailures++
          nextPageFetchAt = Date.now() + Math.min(60_000, 5_000 * 2 ** Math.min(4, pageFetchFailures - 1))
          if (fromFuturePoll && waitingForFuture) {
            futureWaitAttempt++
            scheduleFuturePoll()
          }
          return
        }
        pageFetchFailures = 0
        nextPageFetchAt = 0
        const more = Array.isArray(data.songs) ? data.songs : []
        if (more.length) items.push(...more)
        hasMore = Boolean(data.hasMore) && Boolean(data.nextAfter) && data.nextAfter !== cursor
        if (data.nextAfter) nextAfter = data.nextAfter
        const prevWaiting = waitingSong
        if (data.nextSong) waitingSong = data.nextSong
        playlist.hasMore = hasMore
        playlist.nextAfter = nextAfter
        if (waitingForFuture) {
          if (more.length > 0) {
            clearFutureWaitTimer()
            waitingForFuture = false
            futureWaitAttempt = 0
            playlist.waitingSong = undefined
            prepareSlot(current, Infinity)
          } else {
            if (waitingSong !== prevWaiting) showWaitingForFuture({ resetBackoff: false })
            futureWaitAttempt++
            scheduleFuturePoll()
          }
        }
      })
      .catch(() => {
        if (mine !== generation) return
        pageFetchFailures++
        nextPageFetchAt = Date.now() + Math.min(60_000, 5_000 * 2 ** Math.min(4, pageFetchFailures - 1))
        if (fromFuturePoll && waitingForFuture) {
          futureWaitAttempt++
          scheduleFuturePoll()
        }
      })
      .finally(() => {
        fetchingMore = undefined
      })
  }

  const pollPulseForFuture = async () => {
    if (!forever || !waitingForFuture || fetchingMore || mine !== generation) return
    lastFuturePollAt = Date.now()
    try {
      const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(10_000) : undefined
      const response = await fetch(withReveal(`${radio}/pulse`), { cache: 'no-store', ...(signal ? { signal } : {}) })
      if (mine !== generation || !waitingForFuture) return
      if (response.ok) {
        const pulse = await response.json()
        if (mine !== generation || !waitingForFuture) return
        if (pulse?.revealed !== undefined) {
          if (calendarMode && calendarInfo) calendarInfo.revealed = pulse.revealed
          else if (!calendarMode) liveRevealedSong = pulse.revealed
        }
        const revealedRaw = pulse?.revealed ?? currentRevealed()
        const hasRevealed = revealedRaw !== undefined && /^\d+$/.test(String(revealedRaw))
        if (!waitingSong || (hasRevealed && BigInt(revealedRaw) >= BigInt(waitingSong))) {
          fetchNextMathPage(nextAfter ?? '0', { fromFuturePoll: true })
          return
        }
      }
    } catch {
      // transient outage: back off exponentially and try again later
    }
    if (mine !== generation || !waitingForFuture) return
    futureWaitAttempt++
    scheduleFuturePoll()
  }

  const maybeFetchMore = (nearIdx) => {
    if (!forever || !hasMore || !nextAfter || fetchingMore) return
    if (nearIdx < items.length - 4) return
    fetchNextMathPage(nextAfter)
  }

  const checkForFutureSongs = () => {
    if (!forever || hasMore || fetchingMore || waitingForFuture) return
    if (current < items.length - 2) return
    const revealedRaw = currentRevealed()
    const hasRevealed = revealedRaw !== undefined && /^\d+$/.test(String(revealedRaw))
    if (waitingSong && hasRevealed && BigInt(revealedRaw) >= BigInt(waitingSong)) {
      fetchNextMathPage(nextAfter ?? '0', { fromFuturePoll: true })
    }
  }

  if (forever) {
    const onVisible = () => {
      if (mine !== generation || document.hidden || !waitingForFuture || fetchingMore) return
      if (Date.now() - lastFuturePollAt < 15_000) return
      clearFutureWaitTimer()
      futureWaitAttempt = 0
      void pollPulseForFuture()
    }
    document.addEventListener('visibilitychange', onVisible)
    futureWaitCleanup = () => document.removeEventListener('visibilitychange', onVisible)
  }

  // monotonic slot index `idx`; forever (`/m/`) playlists never wrap around and never repeat
  const slots = new Map(first ? [[0, first]] : [])
  const posOf = (idx) => (!forever && !hasMore && !fetchingMore && items.length > 0 ? idx % items.length : idx)
  const itemOf = (idx) => items[posOf(idx)]
  const isLastInPass = (idx) => !forever && !hasMore && !fetchingMore && posOf(idx) === items.length - 1
  const progressLabel = (idx) => (forever || hasMore ? `#${posOf(idx) + 1}` : `${posOf(idx) + 1} / ${items.length}`)

  const prepareSlot = (idx, begins) => {
    if (idx < 0) return undefined
    const existing = slots.get(idx)
    if (existing) return existing
    maybeFetchMore(idx)
    const item = itemOf(idx)
    if (!item) return undefined
    const airing = {
      song: item.song,
      session: item.session,
      archive,
      begins,
      seconds: item.seconds || 0,
      slot: idx,
      visit: false,
    }
    const created = prepare(airing)
    slots.set(idx, created)
    return created
  }

  let current = 0
  if (loaded.empty && forever) {
    showWaitingForFuture()
  } else {
    // find the first playable Song in the playlist
    while (current < items.length) {
      const slot = prepareSlot(current, Infinity)
      if (!slot) break
      every(160, () => {
        singSoon()
        if (!slot.startable) {
          const progress = `readying ${doorLabel} ${number(itemOf(current).song)} (${progressLabel(current)}) · ${slot.firstReady} / ${slot.first || '…'}`
          loadingBegins(output, progress)
          waiting(progress)
        }
      })
      await slot.starting
      if (mine !== generation) return
      for (const loop of loops.splice(0)) clearInterval(loop)
      if (slot.startable) break
      current++
    }
    if (current >= items.length) {
      if (forever) {
        showWaitingForFuture()
      } else {
        loadingEnds()
        weather(output, 'none of the Songs in this playlist could be found')
        waiting(calendarMode ? 'open songs from the knob' : 'tune to live from the knob')
        enterIdle('ended')
        return
      }
    }
  }

  const startSlot = (idx, beginsAt) => {
    const slot = slots.get(idx)
    slot.airing.seconds = slot.session.seconds
    // never shift begins after audio has already been placed for this slot
    if (!(slot.placed?.size > 0)) slot.airing.begins = beginsAt
    playlist.at = posOf(idx)
    playlist.waitingSong = undefined
    maybeFetchMore(idx + 1)
    // preload the next Song in this pass, or Track 1 of the next pass when looping a finite playlist with autoplay
    if (forever || !isLastInPass(idx) || autoplayOn) {
      prepareSlot(idx + 1, slot.airing.begins + slot.airing.seconds * 1000)
    }
  }

  const forgetPastSlots = (moment) => {
    for (const [idx, past] of slots) {
      if (idx >= current) continue
      const ends = past.airing.begins + past.airing.seconds * 1000
      if (moment - ends > 30_000) {
        songs.delete(past.place)
        slots.delete(idx)
      }
    }
  }

  let tailEndAt = 0
  let playlistIdleEntered = false
  const finishPlaylist = (lastSlot) => {
    if (ended) return
    ended = true
    announce('finished')
    bridgeEnds()
    weather(output, 'playlist ended')
    if (queued.radio) return reloadForUpdate()
    const tail = lastSlot?.session ? songTailSecondsOf(lastSlot.session) : 0
    if (tail > 0 && Number.isFinite(lastSlot?.airing?.begins)) {
      tailEndAt = lastSlot.airing.begins + (lastSlot.airing.seconds + tail) * 1000
      offerToCarryOnPlaylist(resolvedTarget, { deferIdle: true })
    } else {
      playlistIdleEntered = true
      offerToCarryOnPlaylist(resolvedTarget)
    }
  }

  if (!waitingForFuture) startSlot(current, now() + 1200)
  const jumpToSlot = (targetIdx) => {
    if (ended || targetIdx < 0) return
    if (!itemOf(targetIdx)) {
      maybeFetchMore(targetIdx)
      return
    }
    clearFutureWaitTimer()
    waitingForFuture = false
    futureWaitAttempt = 0
    playlist.waitingSong = undefined
    stopAllSounds(audioContext)
    bridgeEnds()
    for (const [idx, s] of slots) {
      if (idx !== targetIdx) {
        songs.delete(s.place)
        slots.delete(idx)
      }
    }
    current = targetIdx
    skippedInRow = 0
    const next = prepareSlot(current, Infinity)
    if (next?.startable) startSlot(current, now() + 150)
  }
  const skipHandlers = {
    next: () => {
      if (ended || waitingForFuture) return
      if (forever && !hasMore && current + 1 >= items.length) return
      if (isLastInPass(current) && !autoplayOn) return
      jumpToSlot(current + 1)
    },
    prev: () => {
      if (ended) return
      if (waitingForFuture && items.length > 0) jumpToSlot(items.length - 1)
      else if (current > 0) jumpToSlot(current - 1)
      else if (items.length > 0) jumpToSlot(0)
    },
  }
  mediaPlayer?.setSkipHandlers(skipHandlers)
  if (!mediaPlayer) mediaMod.then(() => { if (mine === generation) mediaPlayer?.setSkipHandlers(skipHandlers) })
  if (!capturing) {
    every(5000, () => {
      // While waiting for a future milestone Song, the jittered exponential-backoff `/pulse`
      // loop owns Radio checks so billions of waiting tabs never hammer `/tactus` every 5s.
      if (waitingForFuture) return
      askRadio()
        .then(() => {
          if (mine === generation && forever) checkForFutureSongs()
        })
        .catch(() => {})
    })
  }
  let ended = false
  let skippedInRow = 0
  every(50, () => {
    const moment = now()
    if (waitingForFuture) {
      placeSounds(audioContext)
      forgetPastSlots(moment)
      return
    }
    // resolve any completed track handoff BEFORE placing sounds or singing takes so delayed slots never desync or deadlock
    while (!ended && !waitingForFuture) {
      const active = slots.get(current)
      if (!active || !songs.has(active.place)) {
        skippedInRow++
        if (forever && !hasMore && !fetchingMore && current + 1 >= items.length) {
          current = items.length
          showWaitingForFuture()
          break
        }
        if (skippedInRow >= Math.max(1, items.length) || (isLastInPass(current) && !autoplayOn)) {
          if (forever) {
            current = items.length
            showWaitingForFuture()
          } else {
            finishPlaylist()
          }
          break
        }
        current++
        prepareSlot(current, Infinity)
        continue
      }
      if (!active.startable) {
        // active track (after a skip) is still loading: wait without placing sounds or dropping takes
        if (Number.isFinite(active.airing.begins) && !(active.placed?.size > 0)) active.airing.begins = Infinity
        const progress = `readying ${doorLabel} ${number(itemOf(current).song)} (${progressLabel(current)}) · ${active.firstReady} / ${active.first || '…'}`
        loadingBegins(output, progress)
        waiting(progress)
        singSoon()
        forgetPastSlots(moment)
        return
      }
      if (!Number.isFinite(active.airing.begins)) {
        skippedInRow = 0
        startSlot(current, moment + 150)
        break
      }
      const endsAt = active.airing.begins + active.airing.seconds * 1000
      // keep loop-next preloading in sync if the listener toggles autoplay during the final track of a finite playlist
      if (isLastInPass(current)) {
        if (autoplayOn && !queued.radio) {
          prepareSlot(current + 1, endsAt)
        } else {
          const pre = slots.get(current + 1)
          if (pre && !(pre.placed?.size > 0)) {
            songs.delete(pre.place)
            slots.delete(current + 1)
          }
        }
      }
      if (moment < endsAt) break
      // active track ended: forever playlists never repeat — wait for the next Song in the sequence
      if (forever && !hasMore && !fetchingMore && current + 1 >= items.length) {
        current = items.length
        showWaitingForFuture()
        break
      }
      // finite playlist: advance within pass, loop if autoplayOn, or offer end-of-playlist CTAs
      if (isLastInPass(current)) {
        if (!autoplayOn) {
          finishPlaylist(active)
          break
        }
        if (queued.radio && !document.hidden) {
          ended = true
          reloadForUpdate()
          return
        }
      }
      const nextIdx = current + 1
      const next = prepareSlot(nextIdx, endsAt)
      if (!next) {
        // waiting on the next page of a mathematical playlist
        const progress = `loading more ${resolvedTarget.name ?? 'songs'}…`
        loadingBegins(output, progress)
        waiting(progress)
        forgetPastSlots(moment)
        return
      }
      if (!songs.has(next.place)) {
        // next track's Session failed to load; skip directly past it
        skippedInRow++
        if (skippedInRow >= items.length) {
          if (forever) {
            current = items.length
            showWaitingForFuture()
          } else {
            finishPlaylist()
          }
          break
        }
        current = nextIdx
        continue
      }
      if (next.startable) {
        skippedInRow = 0
        current = nextIdx
        const delayed = !(next.placed?.size > 0) && (!Number.isFinite(next.airing.begins) || moment - next.airing.begins > 1000)
        startSlot(current, delayed ? moment + 150 : next.airing.begins)
        break
      }
      // still buffering past endsAt: hold begins at Infinity so singSoon prioritizes takes without dropping them
      if (Number.isFinite(next.airing.begins) && !(next.placed?.size > 0)) next.airing.begins = Infinity
      const progress = `readying ${doorLabel} ${number(itemOf(nextIdx).song)} (${progressLabel(nextIdx)}) · ${next.firstReady} / ${next.first || '…'}`
      loadingBegins(output, progress)
      waiting(progress)
      singSoon()
      forgetPastSlots(moment)
      return
    }

    placeSounds(audioContext)
    singSoon()
    forgetPastSlots(moment)
    if (ended) {
      if (!playlistIdleEntered && tailEndAt > 0 && moment >= tailEndAt) {
        playlistIdleEntered = true
        enterIdle('ended')
      }
      return
    }
    if (waitingForFuture) return
    const active = slots.get(current)
    if (!active?.session) return
    const t = (now() - active.airing.begins) / 1000
    if (t < 0) return waiting(`${doorLabel} ${number(active.airing.song)} (${forever || hasMore ? `#${posOf(current) + 1}` : `${posOf(current) + 1} of ${items.length}`}) begins in ${Math.ceil(-t)}s`)
    loadingEnds()
    writeUpTo(output, active, t)
    if (active.missing && t < 6) waiting('its voices were lost; only its words remain')
  })
}

/** The first click: the page may sound from now on, and takes up the playlist, Song asked for, today's calendar Song, or live. */
async function listen() {
  pendingIdleOp = null
  idleCtrl?.exit()
  clearTimeout(stateSyncTimer)
  stateSyncTimer = undefined
  promoClock = Date.now()
  // a promo's recording begins here: Rezzy is already in place, not walking on from an empty screen
  if (capturing && !introOff) rezzy.comeIn(true)
  document.getElementById('controls').style.display = 'none'
  announce('started')
  const audioContext = new AudioContext()
  listening = { output: document.getElementById('output'), audioContext }
  // Activate OS Media Player session synchronously inside the Play gesture (keeps mobile & car Bluetooth alive when locked)
  if (!capturing) {
    try {
      if (navigator.audioSession && 'type' in navigator.audioSession) navigator.audioSession.type = 'playback'
    } catch {}
    const player = ensureMediaPlayer()
    if (player) {
      player.activate(audioContext)
    } else {
      // If media.js is still finishing its initial import, unlock an <audio> element synchronously inside the user gesture
      let earlyAudio = null
      try {
        earlyAudio = new Audio('data:audio/wav;base64,UklGRi0AAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQkAAACAgICAgICAgIA=')
        earlyAudio.playsInline = true
        earlyAudio.loop = true
        earlyAudio.play().catch(() => {})
      } catch {}
      pendingMediaActivate = { ctx: audioContext, audio: earlyAudio }
    }
  }
  // the first page of Songs comes with the first Song, so the dialog opens full
  received.at = Date.now()
  if (!capturing) loadPage(0)
  if (playlist) return listenPlaylist(listening.output, listening.audioContext)
  if (replay) return listenAgain(listening.output, listening.audioContext)
  if (frequency) return listenLive(listening.output, listening.audioContext)
  if (calendarMode) {
    const tactus = calendarInfo ?? (await askRadio().catch(() => undefined))
    if (tactus?.today) {
      replay = {
        index: BigInt(tactus.today.song),
        number: BigInt(tactus.today.song).toLocaleString('en'),
        slug: tactus.today.slug,
        name: tactus.today.name,
      }
      tellReplay()
      return listenAgain(listening.output, listening.audioContext)
    }
    weather(listening.output, `${doorLabel} 1 opens Dec 1 at 00:00 Finland time`)
    waiting('come back at midnight Finland time')
    return
  }
  return listenLive(listening.output, listening.audioContext)
}

async function listenLive(output, audioContext) {
  const mine = generation
  let said // the last thing said into the quiet, so it is said only once
  let heard = false
  loadingBegins(output, 'tuning in')

  let quietStrikes = 0
  const ask = async () => {
    try {
      const tactus = await askRadio()
      if (mine !== generation) return
      heard = true
      quietStrikes = 0
      signalClearNotice()
      for (const airing of [tactus.playing, tactus.next]) if (airing) prepare(airing)
      forget()
    } catch {
      quietStrikes++
      // If a Song is already playing smoothly, ignore a single transient /tactus blip
      if (!heard || !isAudioPlaying() || quietStrikes >= 2) {
        loadingEnds()
        signalNotice('the radio is quiet')
      }
      // Once playback is silent and the Radio cannot be reached, enter 'quiet' idle
      if (!isAudioPlaying() && quietStrikes >= 2) {
        enterIdle('quiet')
      }
    }
  }
  await ask()
  if (mine !== generation) return
  every(5000, ask)

  every(50, () => {
    clock.sync(isAudioPlaying())
    placeSounds(audioContext)
    singSoon()
    // an update queued is taken when the Song has stopped, and nothing new is begun until it is
    if (takeUpdate(ask)) return
    const moment = now()
    const playing = [...songs.values()].find(
      ({ airing }) => airing.begins <= moment && moment < airing.begins + airing.seconds * 1000,
    )
    if (playing?.startable) {
      said = undefined
      loadingEnds()
      writeUpTo(output, playing, (moment - playing.airing.begins) / 1000)
    } else if (playing) {
      // arrived in the middle of a Song that is not yet fetched: it is joined when it is
      const progress = `readying the Song being sung · ${playing.firstReady} / ${playing.first || '…'}`
      loadingBegins(output, progress)
      waiting(progress)
    } else if (heard) {
      bridgeEnds()
      const coming = [...songs.values()].find(({ airing }) => airing.begins > moment)
      if (coming) {
        const inSeconds = Math.ceil((coming.airing.begins - moment) / 1000)
        const progress = coming.startable
          ? `the next Song begins in ${inSeconds}s`
          : `readying the next Song · ${coming.firstReady} / ${coming.first || '…'}`
        if (!coming.startable) loadingBegins(output, progress)
        else loadingEnds()
        waiting(progress)
      } else if (said !== breath) {
        loadingEnds()
        weather(output, breath.slice(2, -2))
        said = breath
        waiting('waiting for the next Song')
      }
    }
  })
}

/** Reveals the play button once the page is ready for this route, retiring the preparing animation. */
function revealPlay() {
  const prep = document.getElementById('preparing')
  if (prep) prep.hidden = true
  document.getElementById('play').hidden = false
}

document.getElementById('play').addEventListener('click', () => listen())

if (preloadingPlaylist) {
  const waitingKey = preloadingPlaylist.key
  Promise.race([preloadingPlaylist.ready, new Promise((resolve) => setTimeout(resolve, 4000))])
    .then((res) => {
      if (res?.found && playlistKey(playlist) === waitingKey && !playlist.items) {
        playlist.items = res.items
        if (res.name) playlist.name = res.name
        if (res.formula) playlist.formula = res.formula
        if (res.hasMore !== undefined) playlist.hasMore = res.hasMore
      }
    })
    .finally(() => {
      if (playlistKey(playlist) === waitingKey) {
        tellReplay()
        revealPlay()
        armCurrentFrontGrace()
      }
    })
} else if (calendarMode && !replay && !playlist && !frequency) {
  // On a calendar Show's front page, fetch today's revealed door, tune its background, preload it,
  // and let `applyTactusState` / `scheduleStateSync` keep the page live across midnight reveals
  Promise.race([askRadio().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 4000))])
    .finally(() => {
      tellReplay()
      if (calendarInfo?.today) {
        revealPlay()
      } else {
        const prep = document.getElementById('preparing')
        if (prep) prep.hidden = true
      }
      if (!stateSyncTimer) scheduleStateSync(calendarInfo)
      armCurrentFrontGrace()
    })
} else {
  revealPlay()
  if (frequency && !capturing && !looking) {
    askRadio().catch(() => {})
  }
  if (!capturing && !looking) {
    scheduleStateSync()
    armCurrentFrontGrace()
  }
}

// Re-sync front-page state immediately when returning to a visible tab while still in the grace window
// (once idle, `idleCtrl` owns visibility/focus/pageshow wakeup & cheap `/pulse` checks)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !listening && !capturing && !looking && !idleCtrl?.isIdle()) {
    askRadio().catch(() => scheduleStateSync(calendarInfo))
  }
})

// a page reloaded for an update carries on listening by itself. Where the browser will not sound without
// a touch, it listens in silence and says so, and sounds at the first touch.
if (resuming && !capturing && !looking) {
  listen().then(() => {
    const context = listening?.audioContext
    context?.resume?.().catch(() => {})
    setTimeout(() => {
      if (!context || context.state === 'running') return
      waiting('touch the screen to hear the receiver')
      const wake = () =>
        context.resume().then(() => {
          mediaPlayer?.wake()
          return context.state === 'running' && ['pointerdown', 'keydown'].forEach((name) => removeEventListener(name, wake))
        })
      for (const name of ['pointerdown', 'keydown']) addEventListener(name, wake)
    }, 1000)
  })
}
