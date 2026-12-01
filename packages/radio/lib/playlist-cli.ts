// Helper CLI to encode or decode `/p/<slug>` playlist URLs.
//
// Usage:
//   bun run playlist [--show main|joulu] 2177 2178 2179 2180
//   bun run playlist --decode <slug-or-url>

import { radioUrlForShow, resolveShowOption } from 'shows'
import { decodePlaylist, encodePlaylist, playlistPath } from './playlist.js'

const rawArgs = process.argv.slice(2)
let showFlag: string | undefined
const args: string[] = []
for (let i = 0; i < rawArgs.length; i++) {
  const arg = rawArgs[i]!
  if (arg === '--show') {
    showFlag = rawArgs[++i]
    if (!showFlag) {
      console.error('--show requires a show id')
      process.exit(2)
    }
  } else if (arg.startsWith('--show=')) {
    showFlag = arg.slice('--show='.length)
  } else {
    args.push(arg)
  }
}

if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
  console.log('Usage:\n  bun run playlist [--show main|joulu] <songId> [songId ...]\n  bun run playlist --decode <slug-or-url>')
  process.exit(0)
}

if (args[0] === '--decode' || args[0] === '-d') {
  const raw = (args[1] ?? '').trim().replace(/[?#].*$/, '').replace(/^.*\/p\//, '').replace(/\.json$/, '')
  const ids = decodePlaylist(raw)
  if (!ids) {
    console.error(`Invalid playlist slug: "${args[1] ?? ''}"`)
    process.exit(1)
  }
  console.log(ids.join(' '))
  process.exit(0)
}

try {
  const show = resolveShowOption(showFlag)
  const slug = encodePlaylist(args)
  const path = playlistPath(args)
  console.log(path)
  console.log(`${radioUrlForShow(show)}${path}`)
  console.log(`slug: ${slug}`)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
