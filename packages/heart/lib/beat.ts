import { readFile } from 'node:fs/promises'

// What the Heart counts on every beat: how many finished Songs wait in the
// Archive after the last one the Radio has reached, and which Shows have
// manually queued Songs waiting to be produced.

const after = (a: string, b: string) => BigInt(a) > BigInt(b)

/** What the Radio tells of a Song it has airing: its number, and whether it is an encore, an old Song aired again. */
export type Told = { song: string; mode?: string } | null

/**
 * The last Song the Radio has reached, counting only what is live: the next
 * Song if it is one, else the one playing if it is. An encore is a Song aired
 * again, so its number says nothing of how far the live show has come; read as
 * if it did, the Heart would find every newer Song waiting, and call no Studio
 * while the Radio played one old Song after another. Undefined when neither is
 * live: the caller looks to the last live Song the Radio announced.
 */
export function liveReached(tactus: { playing: Told; next: Told }): string | undefined {
  const live = (told: Told) => (told && told.mode !== 'encore' ? told.song : undefined)
  return live(tactus.next) ?? live(tactus.playing)
}

/**
 * How many of the Archive's Songs come after `reached`, the last Song the
 * Radio has played or announced. If it has never played anything, every
 * Song in the Archive is still to come.
 */
export function waitingAfter(songs: readonly string[], reached: string | null): number {
  return songs.filter((song) => reached === null || after(song, reached)).length
}

/** Counts valid JSONL entries currently pending in a Show's `queue.jsonl` (0 if missing or empty). */
export async function queuedCount(file: string): Promise<number> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return 0
  }
  let count = 0
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    try {
      const parsed = JSON.parse(line) as { id?: unknown }
      if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string' && parsed.id) count++
    } catch {
      // ignore torn or unparseable lines; Studio's SongQueue will skip/drop them cleanly
    }
  }
  return count
}

/** What the Heart does on a beat (main-show legacy shape): calls in a Studio, runs the intros, or lets be. */
export type Work = 'studio' | 'intros' | 'rest'

/**
 * What the Heart does next, with `waiting` Songs ahead of the Radio and `ahead` wanted. When enough
 * Songs wait, the slack is for intros. But a Studio that keeps pace with the Radio leaves no slack
 * (a Song is made in about seven minutes and sung in eight or nine, and the next is begun as one
 * is taken), so intros that wait for slack never come, and neither do the new Songs' own. So when
 * a Song does wait, and no intros have been made for `every` milliseconds (`since` is when they
 * last were asked for), a few are made before the next Studio is called. `restUntil` is when the
 * Heart last learned that none is needed, or that the run fell.
 */
export function nextWork({ waiting, ahead, since, every, restUntil, now }: { waiting: number; ahead: number; since: number; every: number; restUntil: number; now: number }): Work {
  const owed = waiting >= 1 && now - since >= every
  if (waiting >= ahead || owed) return now >= restUntil ? 'intros' : waiting >= ahead ? 'rest' : 'studio'
  return 'studio'
}

/** Concrete Heart decision across the main live Radio and any manually queued Shows. */
export type HeartTask =
  | { kind: 'studio'; show: string; reason: 'buffer' | 'queue' }
  | { kind: 'intros'; owed: boolean }
  | { kind: 'rest' }

/** Picks the next queued non-main Show in round-robin order after `lastShow`. */
function pickQueuedShow(queuedShows: readonly string[], lastShow?: string): string {
  if (!lastShow) return queuedShows[0]!
  const idx = queuedShows.indexOf(lastShow)
  if (idx < 0) return queuedShows[0]!
  return queuedShows[(idx + 1) % queuedShows.length]!
}

/**
 * Schedules the Heart's next task across main `ikuradio` and any Shows with manually queued Songs.
 *
 * - Queued Songs are a first-class feature: the Heart drains them promptly without needing to pause.
 * - Whenever both main `ikuradio` needs a Song (`waiting < ahead`) and another Show has queued Songs,
 *   the Heart strictly alternates (`main` <-> queued Show) so main never starves and queues never stall.
 *   If main has zero buffer (`waiting === 0`) and did not just run, main goes first.
 * - When main already has `waiting >= ahead`, queued Shows drain ahead of intros, and a manually queued
 *   Song on `main` itself gets one extra buffer slot (`waiting < ahead + 1`) so it builds promptly.
 */
export function nextTask({
  waiting,
  ahead,
  mainQueued = false,
  queuedShows = [],
  lastStudioShow,
  mainResting = false,
  since,
  every,
  restUntil,
  now,
}: {
  waiting: number
  ahead: number
  mainQueued?: boolean
  queuedShows?: readonly string[]
  lastStudioShow?: string
  mainResting?: boolean
  since: number
  every: number
  restUntil: number
  now: number
}): HeartTask {
  const mainNeedsBuffer = waiting < ahead
  const mainWantsQueue = mainQueued && waiting < ahead + 1
  const mainWantsRun = !mainResting && (mainNeedsBuffer || mainWantsQueue)

  if (queuedShows.length > 0) {
    const nextShow = pickQueuedShow(queuedShows, lastStudioShow)
    if (!mainWantsRun) {
      return { kind: 'studio', show: nextShow, reason: 'queue' }
    }
    // Both main and a queued themed Show want the GPU: alternate cleanly while protecting zero-buffer live radio.
    const mainReason = mainQueued ? 'queue' : 'buffer'
    if (waiting === 0 && lastStudioShow !== 'main') {
      return { kind: 'studio', show: 'main', reason: mainReason }
    }
    if (lastStudioShow === 'main') {
      return { kind: 'studio', show: nextShow, reason: 'queue' }
    }
    if (lastStudioShow !== undefined) {
      return { kind: 'studio', show: 'main', reason: mainReason }
    }
    // Main already has >= 1 Song buffered and no prior turn recorded: serve the queued Show first.
    return { kind: 'studio', show: nextShow, reason: 'queue' }
  }

  if (mainWantsQueue && !mainNeedsBuffer) {
    return { kind: 'studio', show: 'main', reason: 'queue' }
  }

  const work = nextWork({ waiting, ahead, since, every, restUntil, now })
  if (work === 'studio') {
    return mainResting ? { kind: 'rest' } : { kind: 'studio', show: 'main', reason: mainQueued ? 'queue' : 'buffer' }
  }
  if (work === 'intros') return { kind: 'intros', owed: waiting < ahead }
  return { kind: 'rest' }
}
