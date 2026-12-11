// The run that makes intros (plan "Intro with Rezzy"): the Songs that have aired
// and have no intro, newest first, a few at a time. The Heart calls it in the
// slack between Songs, when enough Songs wait and it has no Studio to call; it
// can be run by hand too. It stops at once if a Studio is wanted.
//
//   bun run intro                 make the intros of the next few Songs that need one
//   bun run intro --most 10       ...of the next ten
//   bun run intro --song 1100     ...of that Song, whether it has one or not: it is made again
//   bun run intro --song 1100,1101   ...of those Songs
//   bun run intro --list          tell which Songs need one, and make none
//
// It ends with 0 if it made an intro or yielded to a Studio, 3 if no Song needs
// one, and 1 if it fell. A Studio at work is let finish first.

import { join } from 'node:path'
import { openArchive, paths } from 'archive'
import { rezzy } from 'dj'
import { restBand, wakeBand } from 'music'
import { archiveUrlForShow, memoryDirForShow, radioUrlForShow, resolveShowOption } from 'shows'
import { syllableCount, writeSpeech } from 'song'
import { getEnv, Sleeper } from 'tools'
import { loudnessOf } from 'vocals'
import { StudioCache } from './lib/cache.js'
import { growIntro } from './lib/intro.js'
import { introduce, type Introducing } from './lib/introducing.js'
import { holdStudioFree, StudioBusy } from './lib/lock.js'

const env = getEnv()
const { SONGS_AHEAD } = env
const args = process.argv.slice(2)
const option = (name: string) => {
  const inline = args.find((a) => a.startsWith(`${name}=`))
  if (inline) return inline.slice(name.length + 1)
  return args.includes(name) ? args[args.indexOf(name) + 1] : undefined
}
const show = resolveShowOption(option('--show'))
const radioUrl = option('--radio') ?? (show.id === 'main' ? env.RADIO_URL : radioUrlForShow(show))
const most = option('--most') ? Number(option('--most')) : (option('--song')?.split(',').length ?? 3)

// the Studio at work is let finish: this run keeps the mind and the band as a Studio does,
// and the two shall not at once
try {
  await holdStudioFree()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(error instanceof StudioBusy ? 75 : 1)
}

const { store, where } = openArchive({
  ...env,
  ...(env.ARCHIVE_PUBLIC_URL ? { ARCHIVE_PUBLIC_URL: archiveUrlForShow(env.ARCHIVE_PUBLIC_URL, show) } : {}),
})
const read = async <T>(url: URL): Promise<T | undefined> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    return response.ok ? ((await response.json()) as T) : undefined
  } catch {
    return undefined
  }
}
const tactus = await read<{ playing: { song: string } | null; next: { song: string } | null; today?: { song: string } | null }>(new URL('tactus', radioUrl))
if (!tactus) {
  console.error(`the Radio cannot be heard at ${radioUrl}`)
  process.exit(1)
}
const playing = tactus.playing?.song ?? tactus.today?.song
if (playing === undefined) {
  console.log('nothing has aired yet, so nothing needs an intro')
  process.exit(3)
}

const cachePath = env.STUDIO_CACHE_PATH ?? join(memoryDirForShow(show), 'cache.sqlite')
const archiveBase = where.startsWith('http://') || where.startsWith('https://') ? where : undefined
const studioCache = new StudioCache(cachePath)
const cacheStatus = await studioCache.reconcile(store, { archiveUrl: archiveBase })
const named = option('--song')?.split(',').map((song) => song.trim()).filter(Boolean)
const wanted = named ?? studioCache.unintroduced(playing)
console.log(
  `the Archive is ${where} (cache: ${cacheStatus}); ${wanted.length} Songs that have aired need an intro, newest first${wanted.length ? `: ${wanted.slice(0, 8).join(', ')}${wanted.length > 8 ? ', …' : ''}` : ''}`,
)
if (args.includes('--list')) {
  studioCache.close()
  process.exit(0)
}
if (!wanted.length) {
  studioCache.close()
  process.exit(3)
}

/** How many Songs must wait for the run to go on: the Heart's number, or fewer when the Heart asks for a share of the time. */
const keepWaiting = Number(option('--waiting') ?? SONGS_AHEAD)

let indexEtag: string | undefined
let cachedIndex: { songs: string[] } | undefined
async function readIndex(): Promise<{ songs: string[] } | undefined> {
  if (!archiveBase) return store.index().catch(() => undefined)
  try {
    const response = await fetch(new URL(paths.index, archiveBase.endsWith('/') ? archiveBase : `${archiveBase}/`), {
      ...(indexEtag ? { headers: { 'If-None-Match': indexEtag } } : {}),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 304 && cachedIndex) return cachedIndex
    if (!response.ok) return cachedIndex
    cachedIndex = (await response.json()) as { songs: string[] }
    indexEtag = response.headers.get('etag') ?? undefined
    return cachedIndex
  } catch {
    return cachedIndex
  }
}

/** Whether a Studio is wanted: fewer Songs wait than the Heart wants, counted after the one the Radio has reached. */
async function yields() {
  const [index, now] = await Promise.all([readIndex(), read<typeof tactus>(new URL('tactus', radioUrl))])
  if (!index || !now) return false
  const reached = now.next?.song ?? now.playing?.song ?? now.today?.song
  const waiting = reached === undefined ? index.songs.length : index.songs.filter((song) => BigInt(song) > BigInt(reached)).length
  return waiting < keepWaiting
}

const mind = new Sleeper()
const run: Introducing = {
  store,
  dj: rezzy,
  mind,
  band: { wake: wakeBand, rest: restBand },
  async speak(facts, speaker) {
    const text = await writeSpeech(speaker, facts)
    return text ? { text, syllables: await syllableCount(text) } : undefined
  },
  grow: growIntro,
  loudness: (file) => loudnessOf(file),
  yields: args.includes('--song') ? async () => false : yields,
  onAlreadyHasIntro: (song) => studioCache.recordIntro(song),
  onIntroMade: (song) => studioCache.recordIntro(song),
  log: (line) => console.log(line),
}

const started = Date.now()
try {
  const done = await introduce(run, wanted, most)
  console.log(`${done.made.length} intros made${done.made.length ? ` (${done.made.join(', ')})` : ''}, ${done.failed.length} left for another time${done.yielded ? ', and a Studio is wanted' : ''}, in ${Math.round((Date.now() - started) / 1000)}s`)
  studioCache.close()
  process.exit(done.made.length || done.yielded ? 0 : done.failed.length ? 1 : 3)
} catch (error) {
  studioCache.close()
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
