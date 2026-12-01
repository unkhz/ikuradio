import { mainShow } from './main/index.js'
import { jouluShow } from './joulu/index.js'
import type { Show } from './lib/types.js'

export * from './lib/types.js'
export * from './lib/calendar.js'
export { mainShow } from './main/index.js'
export {
  jouluBands,
  jouluDemoSessions,
  jouluInstruments,
  jouluScenes,
  jouluShow,
  jouluStyles,
  jouluTextures,
  jouluWorld,
} from './joulu/index.js'

/** Every registered Show module living alongside each other in the codebase. */
export const shows: readonly Show[] = [mainShow, jouluShow]

/** The default Show when none is requested (`ikuradio`). */
export const defaultShow: Show = mainShow

const byId = new Map<string, Show>(shows.map((s) => [s.id, s]))

/** Looks up a Show by its slug (`'main'`, `'joulu'`, ...). */
export function showById(id: string | undefined): Show | undefined {
  if (!id) return undefined
  return byId.get(id.trim().toLowerCase())
}

/** Matches a request `Host` header (ignoring port) to a registered Show, if any. */
export function showForHost(hostHeader: string | null | undefined): Show | undefined {
  if (!hostHeader) return undefined
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, '')
  if (!host) return undefined
  for (const show of shows) {
    if (show.host.toLowerCase() === host) return show
    if (show.hosts?.some((h) => h.toLowerCase() === host)) return show
    if (show.id !== 'main' && host.startsWith(`${show.id}.`)) return show
  }
  return undefined
}

/**
 * Resolves which Show is active for a process (`SHOW` env var), defaulting to `main`.
 * Throws a clear error if `SHOW` names an unknown show slug.
 */
export function activeShow(env: Readonly<Record<string, string | undefined>> = process.env): Show {
  const raw = env.SHOW?.trim()
  if (!raw) return defaultShow
  const found = showById(raw)
  if (!found) {
    const known = shows.map((s) => s.id).join(', ')
    throw new Error(`unknown SHOW "${raw}"; registered shows: ${known}`)
  }
  return found
}

/**
 * Resolves which Show answers an HTTP request:
 * 1. Explicit `?show=<id>` query preview (handy locally and for inspecting overlays)
 * 2. Matching `Host` subdomain (`joulu.ikurad.io`, `joulu.localhost`, ...)
 * 3. Process default (`fallback`, usually `activeShow()`).
 */
export function resolveShow(request: Request, url: URL, fallback: Show = defaultShow): Show {
  const query = url.searchParams.get('show')
  if (query) {
    const asked = showById(query)
    if (asked) return asked
  }
  const byHost = showForHost(request.headers.get('host') ?? url.hostname)
  if (byHost) return byHost
  return fallback
}

/**
 * Resolves a CLI `--show <id>` flag, falling back to the `SHOW` env var and then `main`.
 * Throws a clear error if an unknown Show slug is requested.
 */
export function resolveShowOption(flag: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env): Show {
  const raw = flag?.trim()
  if (raw) {
    const found = showById(raw)
    if (!found) {
      const known = shows.map((s) => s.id).join(', ')
      throw new Error(`unknown --show "${raw}"; registered shows: ${known}`)
    }
    return found
  }
  return activeShow(env)
}

/** Public HTTPS origin for a Show's Radio (`https://ikurad.io`, `https://joulu.ikurad.io`, ...). */
export function radioUrlForShow(show: Show): string {
  return `https://${show.host}`
}

/** Studio local memory directory for a Show (`memory` for main, `memory/shows/<id>` for themed shows). */
export function memoryDirForShow(show: Show): string {
  return show.id === 'main' ? 'memory' : `memory/shows/${show.id}`
}

/** Applies a Show's `archivePrefix` cleanly to a base Archive URL (`''` leaves it untouched). */
export function archiveUrlForShow(baseUrl: string, show: Show): string {
  const root = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  const prefix = show.archivePrefix.replace(/^\/+/, '')
  if (!prefix) return root
  // Do not double-append if the operator already pointed ARCHIVE_URL at the show's prefix
  if (root.endsWith(prefix)) return root
  return `${root}${prefix.endsWith('/') ? prefix : `${prefix}/`}`
}
