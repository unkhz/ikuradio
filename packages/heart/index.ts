// The Heart: the loop that keeps the song breathing.
//
// It lives beside the Studio, on the machine with the GPU, and nowhere
// else, though it is not the Studio: the Studio makes a Song and ends; the
// Heart goes on. It opens no door and answers nobody. It only listens: to the
// Archive, for the Songs that are ready, and to the live Radio, for the
// Song being played. When too few Songs are waiting ahead of it, it calls a
// Studio, one at a time, and the Studio makes a Song and leaves it in the
// Archive. When enough Songs wait, the slack between Songs is spent on the
// intros of Songs that have aired and have none, new and old (plan "Intro
// with Rezzy"): a short run, a few intros at a time, that gives way at once
// when a Studio is wanted.
//
// If the Heart stops, nothing breaks. The Radio plays what it has, and
// then holds its breath, and the song stops breathing until the Heart is
// started again. Then it carries on from its diary.
//
//   bun run heart

import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getEnv } from 'tools'
import { archiveAddress, paths, type ArchiveIndex } from 'archive'
import { defaultShow, memoryDirForShow, shows } from 'shows'
import { liveReached, nextTask, queuedCount, waitingAfter, type Told } from './lib/beat.js'

const { RADIO_URL, SONGS_AHEAD } = getEnv()
/** The Studio beside the Heart, where it is called in. */
const studioHome = fileURLToPath(new URL('../studio/', import.meta.url))
const archive = archiveAddress()

async function read<T>(url: URL): Promise<T | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    return response.ok ? ((await response.json()) as T) : undefined
  } catch {
    return undefined
  }
}

let indexEtag: string | undefined
let cachedIndex: ArchiveIndex | undefined
/** Reads `index.json` with HTTP `If-None-Match` so idle 30s beats transfer 0 body bytes on 304. */
async function readIndex(): Promise<ArchiveIndex | undefined> {
  try {
    const response = await fetch(new URL(paths.index, archive), {
      ...(indexEtag ? { headers: { 'If-None-Match': indexEtag } } : {}),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 304 && cachedIndex) return cachedIndex
    if (!response.ok) return undefined
    cachedIndex = (await response.json()) as ArchiveIndex
    indexEtag = response.headers.get('etag') ?? undefined
    return cachedIndex
  } catch {
    return undefined
  }
}

/**
 * The last Song the Radio has reached: the live one playing, or the one it
 * has announced, or else the last one that aired, an encore being none of
 * them. Undefined if the Radio cannot be heard; null if it has never played
 * anything.
 */
async function reached(): Promise<string | null | undefined> {
  const tactus = await read<{ playing: Told; next: Told }>(new URL('tactus', RADIO_URL))
  if (!tactus) return undefined
  const now = liveReached(tactus)
  if (now !== undefined) return now
  const [last] = (await read<Told[]>(new URL('songs?count=1', RADIO_URL))) ?? []
  return last?.song ?? null
}

/** Where the Studio's words are kept, so that a Studio that falls leaves word of why. */
const studioLog = 'memory/studio.log'
/** Where the run that makes intros keeps its words. */
const introLog = 'memory/intro.log'

function keep(child: ChildProcess, file = studioLog, who = 'the Studio') {
  mkdirSync('memory', { recursive: true })
  if (existsSync(file)) renameSync(file, `${file}.1`)
  const log = createWriteStream(file)
  child.stdout?.on('data', (data) => {
    process.stdout.write(data)
    log.write(data)
  })
  child.stderr?.on('data', (data) => {
    process.stderr.write(data)
    log.write(data)
  })
  child.on('exit', (code) => log.end(`${who} ended (${code})\n`))
}

/** The Studio at work, or the run that makes intros: one of them at a time, so the GPU and the mind are never asked for twice. */
let studio: ChildProcess | undefined
/** Per-Show consecutive failed Studio exits and backoff deadlines so one broken Show never blocks another. */
const showBackoff = new Map<string, { failures: number; restUntil: number }>()
/** Which Show the Studio ran most recently, so queued Shows alternate cleanly with main `ikuradio`. */
let lastStudioShow: string | undefined
/** Until when the Heart asks for no more intros, because none was needed or the last run fell. */
let introsRestUntil = 0
/** When the run that makes intros was last called in. */
let introsAt = 0
/** How often, while no slack comes, intros are made before the next Studio: a few every twelve minutes. */
const introsEvery = 12 * 60_000
let resting = false
let deaf = false
/**
 * Whether a beat is listening now. A beat waits on the Archive and the Radio
 * before it calls a Studio, and the beats come both from the clock and after
 * a Studio ends; two of them listening at once would both find no Studio at
 * work, and both call one. Two Studios writing one diary make the same Song
 * twice. So a beat that finds another listening lets it be.
 */
let listening = false

/** One beat: listen, and call a Studio if too few Songs are waiting. */
async function beat() {
  if (resting || studio || listening) return
  listening = true
  try {
    await listen()
  } finally {
    listening = false
  }
}

async function queuedByShow(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  await Promise.all(
    shows.map(async (show) => {
      const file = join(studioHome, memoryDirForShow(show), 'queue.jsonl')
      const count = await queuedCount(file)
      if (count > 0) counts.set(show.id, count)
    }),
  )
  return counts
}

function callStudio(showId: string, summary: string) {
  console.log(`[${showId}] ${summary}: the Studio is called in`)
  lastStudioShow = showId
  const env = { ...process.env }
  if (showId === defaultShow.id) delete env.SHOW
  else env.SHOW = showId
  const called = spawn('bun', [`${studioHome}index.ts`], { cwd: studioHome, env, stdio: ['ignore', 'pipe', 'pipe'] })
  studio = called
  // what the Studio says is heard here, and kept: the last Studio's words in
  // studio.log, the one before it in studio.log.1
  keep(called)
  called.on('exit', (code) => {
    // only the Studio at work frees the Heart to call another
    if (studio === called) studio = undefined
    if (code) {
      const prev = showBackoff.get(showId) ?? { failures: 0, restUntil: 0 }
      const failures = prev.failures + 1
      const waitMs = Math.min(5 * 60_000, 30_000 * 2 ** Math.min(4, failures - 1))
      showBackoff.set(showId, { failures, restUntil: Date.now() + waitMs })
      console.warn(`[${showId}] the Studio stopped (${code}); next attempt in ${Math.round(waitMs / 1000)}s (failure #${failures})`)
      if (!resting) setTimeout(beat, 0)
    } else {
      showBackoff.delete(showId)
      // a Studio that made its Song may not be the last one needed
      if (!resting) setTimeout(beat, 0)
    }
  })
}

async function listen() {
  const [index, radio, queues] = await Promise.all([
    readIndex(),
    reached(),
    queuedByShow(),
  ])
  if (resting || studio) return
  const now = Date.now()
  const isResting = (showId: string) => (showBackoff.get(showId)?.restUntil ?? 0) > now
  const readyQueuedShows = shows
    .filter((s) => s.id !== defaultShow.id && (queues.get(s.id) ?? 0) > 0 && !isResting(s.id))
    .map((s) => s.id)

  if (radio === undefined) {
    if (!deaf) console.warn(`the Radio cannot be heard at ${RADIO_URL}; the Heart waits for it`)
    deaf = true
    // Non-main Show queues (e.g. Joulu) do not depend on main Radio's Tactus and can still drain cleanly.
    if (readyQueuedShows.length > 0) {
      const target = readyQueuedShows[0]!
      const count = queues.get(target) ?? 1
      callStudio(target, `${count} queued Song${count === 1 ? '' : 's'} waiting`)
    }
    return
  }
  if (deaf) console.log('the Radio can be heard again')
  deaf = false
  const waiting = waitingAfter(index?.songs ?? [], radio)
  const mainQueued = (queues.get(defaultShow.id) ?? 0) > 0
  const task = nextTask({
    waiting,
    ahead: SONGS_AHEAD,
    mainQueued,
    queuedShows: readyQueuedShows,
    lastStudioShow,
    mainResting: isResting(defaultShow.id),
    since: introsAt,
    every: introsEvery,
    restUntil: introsRestUntil,
    now,
  })
  if (task.kind === 'intros') {
    makeIntros(task.owed)
    return
  }
  if (task.kind === 'rest') return
  const qCount = queues.get(task.show) ?? 0
  const summary =
    task.show === defaultShow.id
      ? task.reason === 'queue' && waiting >= SONGS_AHEAD
        ? `${qCount} queued Song${qCount === 1 ? '' : 's'} waiting (${waiting} buffered)`
        : `${waiting} Songs waiting, ${SONGS_AHEAD} wanted${qCount > 0 ? ` (${qCount} queued)` : ''}`
      : `${qCount} queued Song${qCount === 1 ? '' : 's'} waiting (${waiting} main buffered)`
  callStudio(task.show, summary)
}

/**
 * Calls in the run that makes intros, in the slack between Songs. It makes a
 * few at a time and ends: with 0, when it made some or a Studio was wanted, and
 * the Heart listens again at once; with 3, when no Song needs one, and the Heart
 * does not ask again for ten minutes; with anything else it fell, and the
 * Heart waits a minute.
 */
function makeIntros(owed = false) {
  console.log(owed ? 'intros are owed a share: a few are made before the next Studio' : 'enough Songs wait: the slack is for intros')
  introsAt = Date.now()
  // a share is taken while one Song waits, and gives way only when none does
  const called = spawn('bun', [`${studioHome}intro.ts`, ...(owed ? ['--waiting', '1'] : [])], { cwd: studioHome, stdio: ['ignore', 'pipe', 'pipe'] })
  studio = called
  keep(called, introLog, 'the run that makes intros')
  called.on('exit', (code) => {
    if (code === 3) introsRestUntil = Date.now() + 10 * 60_000
    else if (code) {
      console.warn(`the run that makes intros stopped (${code})`)
      introsRestUntil = Date.now() + 60_000
    }
    if (studio === called) studio = undefined
    if (!resting) setTimeout(beat, code === 0 ? 0 : 30_000)
  })
}

/**
 * Asked to rest, the Heart calls no more Studios, but lets the one at work
 * finish its Song: a Song half made would leave half of itself in the
 * diary. Asked again, it stops at once.
 */
function rest(signal: NodeJS.Signals) {
  if (resting) {
    studio?.kill(signal)
    process.exit(0)
  }
  resting = true
  if (!studio) {
    console.log(`The Heart rests (${signal}). The song breathes again when it is started.`)
    process.exit(0)
  }
  console.log(`The Heart rests (${signal}) once the Song in hand is made.`)
  studio.on('exit', () => {
    console.log('The Song in hand is made, and the Heart rests.')
    process.exit(0)
  })
}
process.on('SIGTERM', () => rest('SIGTERM'))
process.on('SIGINT', () => rest('SIGINT'))

console.log(`The Heart beats: the Archive at ${archive}, the Radio at ${RADIO_URL}`)
await beat()
setInterval(beat, 30_000)
