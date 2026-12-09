// Rewinds unrevealed Songs cleanly across Archive (sessions, index, names,
// version.json), local Studio diary & thoughts (and their Archive backups),
// and optionally Cloudflare edge cache.
//
//   bun run rewind --show joulu --from 10
//   bun run rewind --show joulu 11 12
//   bun run rewind --show joulu 9 --force

import { BucketStore } from 'archive'
import { archiveUrlForShow, memoryDirForShow, radioUrlForShow, resolveShowOption } from 'shows'
import { getEnv } from 'tools'
import { rewindSongs } from './lib/rewind.js'

function usage(): never {
  console.error(
    [
      'Usage:',
      '  bun run rewind [--show <main|joulu>] [--from <song>] [<song> ...] [--force]',
      '',
      'Examples:',
      '  bun run rewind --show joulu --from 10   # rewind every unrevealed Joulu Song >= 10',
      '  bun run rewind --show joulu 11 12       # rewind specific unrevealed Joulu Songs',
    ].join('\n'),
  )
  process.exit(1)
}

const args = process.argv.slice(2)
let showArg: string | undefined
let fromArg: string | undefined
let force = false
const explicitSongs: string[] = []

for (let i = 0; i < args.length; i++) {
  const a = args[i]!
  if (a === '--help' || a === '-h') usage()
  else if (a === '--force') force = true
  else if (a === '--show') showArg = args[++i]
  else if (a.startsWith('--show=')) showArg = a.slice('--show='.length)
  else if (a === '--from') fromArg = args[++i]
  else if (a.startsWith('--from=')) fromArg = a.slice('--from='.length)
  else if (a.startsWith('-')) {
    console.error(`unknown option: ${a}`)
    usage()
  } else {
    explicitSongs.push(a)
  }
}

const env = getEnv()
const show = resolveShowOption(showArg)
if (!env.ARCHIVE_PUBLIC_URL || !env.ARCHIVE_ACCESS_KEY || !env.ARCHIVE_SECRET_KEY) {
  throw new Error('ARCHIVE_PUBLIC_URL, ARCHIVE_ACCESS_KEY, and ARCHIVE_SECRET_KEY are required')
}
const archiveUrl = archiveUrlForShow(env.ARCHIVE_PUBLIC_URL, show)
const store = new BucketStore({
  url: archiveUrl,
  accessKeyId: env.ARCHIVE_ACCESS_KEY,
  secretAccessKey: env.ARCHIVE_SECRET_KEY,
})

let targets = [...explicitSongs]
if (fromArg !== undefined) {
  if (!/^[1-9]\d*$/.test(fromArg)) throw new Error(`invalid --from Song number: "${fromArg}"`)
  const floor = BigInt(fromArg)
  const { songs } = await store.index()
  const matched = songs.filter((s) => /^\d+$/.test(s) && BigInt(s) >= floor)
  targets.push(...matched)
}
targets = [...new Set(targets)]
if (targets.length === 0) {
  console.log(`Nothing to rewind for ${show.id}.`)
  process.exit(0)
}

// For live (non-calendar) Shows, check Radio's tactus ceiling so we never rewind an aired Song by accident
let airedCeiling: bigint | undefined
if (!show.calendar && !force) {
  try {
    const res = await fetch(`${radioUrlForShow(show)}/tactus`, { signal: AbortSignal.timeout(8_000) })
    if (res.ok) {
      const tactus = (await res.json()) as { playing?: { song?: string } | null; next?: { song?: string } | null }
      const liveSong = tactus.next?.song ?? tactus.playing?.song
      if (liveSong && /^\d+$/.test(liveSong)) airedCeiling = BigInt(liveSong)
    }
  } catch {
    // if Radio cannot be reached, require explicit --force for live Shows
    throw new Error(`could not verify live Radio ceiling for ${show.id}; pass --force if you are sure`)
  }
}

const cfToken = process.env.CF_API_TOKEN ?? process.env.CLOUDFLARE_API_TOKEN
const cfZone = process.env.CF_ZONE_ID ?? process.env.CLOUDFLARE_ZONE_ID
const publicArchiveBase = env.PUBLIC_ARCHIVE_URL ? archiveUrlForShow(env.PUBLIC_ARCHIVE_URL, show) : undefined

const result = await rewindSongs({
  show,
  songs: targets,
  store,
  memoryDir: memoryDirForShow(show),
  force,
  airedCeiling,
  publicArchiveUrl: publicArchiveBase,
  ...(cfToken && cfZone ? { cloudflare: { token: cfToken, zoneId: cfZone } } : {}),
})

console.log(
  [
    `Rewound ${show.id} Songs: ${result.songs.join(', ')}`,
    `  Archive sessions deleted: ${result.removedSessions.join(', ') || '(none)'}`,
    `  Archive version stamped:  ${result.archiveVersion} (Radio clears catalog/cards/SQLite within 15s)`,
    `  Diary pages removed:      ${result.diaryRemoved}`,
    `  Thought lines removed:    ${result.thoughtsRemoved}`,
    `  Cloudflare URLs purged:   ${result.purgedUrls.length || 'none (set CF_API_TOKEN + CF_ZONE_ID for instant PoP purge)'}`,
  ].join('\n'),
)
