// Local standalone demo server for any themed ikuradio Show (e.g. `bun run demo:joulu`).
// Runs 100% locally with no S3 bucket or GPU: serves the built Receiver UI overlay
// (`packages/ui/dist/receiver.js`) together with the Show's browser-synthesized demo
// Sessions (Chimera WASM voices + WebAudio drone & pulse) on a live rotating Tactus.
//
//   bun run demo:joulu
//   PORT=3025 bun packages/shows/demo.ts joulu
//
// Tip: pass `?scene=forest|window|stove|aurora|starlight` to pin a winter scene,
// or `?show=main` to compare against the original ikuradio Receiver side-by-side.

import { existsSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { paths, slugOf, type Session } from 'archive'
import { resolveShow, showById, shows as allShows, type Show } from './index.js'

type PageFile = { file: string; type: string; immutable: boolean }
type PageBundle = { files: Record<string, PageFile>; named: Record<string, string> }
type BuiltReceiver = {
  files: Record<string, PageFile>
  named: Record<string, string>
  release: string
  shows?: Record<string, PageBundle>
}

const here = dirname(fileURLToPath(import.meta.url))
const builtReceiverPath = join(here, '..', 'ui', 'dist', 'receiver.ts')

/** Loads the built Receiver bundle, building `packages/ui/dist/receiver.ts` on demand on a clean checkout. */
async function loadBuiltReceiver(): Promise<BuiltReceiver> {
  if (!existsSync(builtReceiverPath)) {
    const buildUrl = pathToFileURL(join(here, '..', 'ui', 'build.ts')).href
    const { buildReceiver } = (await import(buildUrl)) as { buildReceiver: () => Promise<unknown> }
    await buildReceiver()
  }
  return (await import(pathToFileURL(builtReceiverPath).href)) as BuiltReceiver
}

/** Creates the HTTP request handler for a Show's local demo (usable by both `Bun.serve` and tests). */
export async function createDemoHandler(requestedId = 'joulu') {
  const { files: mainFiles, named: mainNames, release, shows: builtShows } = await loadBuiltReceiver()
  const primaryShow = showById(requestedId)
  if (!primaryShow) {
    throw new Error(`Unknown show "${requestedId}". Registered shows: ${allShows.map((s) => s.id).join(', ')}`)
  }
  if (!primaryShow.demo) {
    throw new Error(`Show "${primaryShow.id}" has no local demo configured.`)
  }

  const sessions = primaryShow.demo.sessions()
  if (sessions.length === 0) {
    throw new Error(`Show "${primaryShow.id}" demo produced no sessions.`)
  }

  const bySong = new Map<string, Session>(sessions.map((s) => [s.song, s]))
  const totalLoopMs = sessions.reduce((sum, s) => sum + Math.round(s.seconds * 1000) + 1500, 0)
  const startedAt = Date.now() - 4000

  const bundles = (builtShows as Record<string, PageBundle> | undefined) ?? {
    main: { files: mainFiles as Record<string, PageFile>, named: mainNames as Record<string, string> },
  }
  const bundleFor = (show: Show): PageBundle => bundles[show.ui ?? 'main'] ?? bundles.main!

  const pageTexts = new Map<string, string>()
  for (const [id, b] of Object.entries(bundles)) {
    const indexEntry = b.files[b.named['index.html']!]
    if (indexEntry) pageTexts.set(id, await Bun.file(indexEntry.file).text())
  }

  const open = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET',
    'Cache-Control': 'no-store',
  }
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: open })
  const escaped = (text: string) =>
    text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

  function scheduleAt(nowMs: number) {
    const elapsed = Math.max(0, nowMs - startedAt)
    const cycle = Math.floor(elapsed / totalLoopMs)
    const cycleStart = startedAt + cycle * totalLoopMs
    let offset = 0
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i]!
      const slotMs = Math.round(s.seconds * 1000) + 1500
      const begins = cycleStart + offset
      if (nowMs < begins + slotMs) {
        const nextIdx = (i + 1) % sessions.length
        const nextSession = sessions[nextIdx]!
        const nextBegins = begins + slotMs
        return {
          playing: { song: s.song, begins, seconds: s.seconds, mode: 'live' as const },
          next: { song: nextSession.song, begins: nextBegins, seconds: nextSession.seconds, mode: 'live' as const },
        }
      }
      offset += slotMs
    }
    const first = sessions[0]!
    return {
      playing: { song: first.song, begins: nowMs, seconds: first.seconds, mode: 'live' as const },
      next: null,
    }
  }

  function renderHtml(show: Show, origin: string, pathname: string, song?: Session): Response {
    const html = pageTexts.get(show.ui ?? 'main') ?? pageTexts.get('main')!
    const title = song?.name ? `${song.name} · ${show.site}` : show.site
    const description = song ? `${song.mood.join(' + ')} — ${song.sound ?? show.tagline}` : show.tagline
    const meta = [
      `<title>${escaped(title)}</title>`,
      `<meta name="description" content="${escaped(description)}" />`,
      `<meta property="og:title" content="${escaped(title)}" />`,
      `<meta property="og:description" content="${escaped(description)}" />`,
      `<link rel="canonical" href="${escaped(origin + pathname)}" />`,
    ].join('\n    ')
    const rendered = html.replace(/<!--meta-->[\s\S]*<!--\/meta-->/, () => meta)
    return new Response(rendered, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
    })
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const origin = `${url.protocol}//${request.headers.get('host') ?? url.host}`
    const archive = `${origin}/archive/`
    const show = resolveShow(request, url, primaryShow)

    if (url.pathname === '/archive/index.json') {
      return json({ songs: sessions.map((s) => s.song) })
    }
    const sessionMatch = url.pathname.match(/^\/archive\/sessions\/(\d+)\.json$/)
    if (sessionMatch) {
      const found = bySong.get(sessionMatch[1]!)
      return found ? json(found) : json({ error: 'demo session not found' }, 404)
    }

    if (url.pathname === '/tactus') {
      const nowMs = Date.now()
      if (show.calendar) {
        const describeDoor = (s: Session | undefined) =>
          s
            ? {
                song: s.song,
                session: new URL(paths.session(s.song), archive).href,
                archive,
                seconds: s.seconds,
                ...(s.name ? { name: s.name, slug: slugOf(s.name) } : {}),
              }
            : null
        return json({
          now: nowMs,
          show: show.id,
          mode: 'calendar',
          demo: true,
          archive,
          release: release as string,
          archiveVersion: 'demo-1',
          revealed: sessions.length,
          totalDoors: show.calendar.doors,
          doorLabel: show.calendar.doorLabel ?? 'Day',
          lastRevealAt: startedAt,
          nextRevealAt: null,
          refreshAt: null,
          today: describeDoor(sessions.at(-1)),
          first: describeDoor(sessions[0]),
          playing: null,
          next: null,
        })
      }
      const { playing, next } = scheduleAt(nowMs)
      const tell = (a: { song: string; begins: number; seconds: number; mode: 'live' } | null) =>
        a && {
          song: a.song,
          session: new URL(paths.session(a.song), archive).href,
          archive,
          begins: a.begins,
          seconds: a.seconds,
          mode: a.mode,
        }
      return json({
        now: nowMs,
        show: show.id,
        demo: true,
        archive,
        release: release as string,
        archiveVersion: 'demo-1',
        lastRevealAt: playing.begins,
        nextRevealAt: next?.begins ?? playing.begins + playing.seconds * 1000,
        playing: tell(playing),
        next: tell(next),
      })
    }

    if (url.pathname === '/pulse') {
      const nowMs = Date.now()
      if (show.calendar) {
        return json({
          alive: true,
          mode: 'calendar',
          now: nowMs,
          lastRevealAt: startedAt,
          nextRevealAt: null,
          release: release as string,
          revealed: sessions.length,
          totalDoors: show.calendar.doors,
          demo: true,
        })
      }
      const { playing, next } = scheduleAt(nowMs)
      return json({
        alive: true,
        now: nowMs,
        lastRevealAt: playing.begins,
        nextRevealAt: next?.begins ?? playing.begins + playing.seconds * 1000,
        revealed: playing.song,
        release: release as string,
        song: playing.song,
        lasts: Math.round(playing.seconds),
        demo: true,
      })
    }

    if (url.pathname === '/songs') {
      return json(
        [...sessions].reverse().map((s, i) => ({
          song: s.song,
          session: new URL(paths.session(s.song), archive).href,
          archive,
          begins: startedAt - (i + 1) * 60_000,
          seconds: s.seconds,
          mode: 'live',
        })),
      )
    }

    if (url.pathname === '/songs/page') {
      const nowMs = Date.now()
      const { playing } = scheduleAt(nowMs)
      const list = [...sessions].reverse().map((s, i) => ({
        song: s.song,
        begins: s.song === playing.song ? playing.begins : startedAt - (i + 1) * 60_000,
        seconds: s.seconds,
        on: show.calendar ? false : s.song === playing.song,
        mood: s.mood,
        ...(s.name ? { name: s.name, slug: slugOf(s.name) } : {}),
      }))
      return json({ total: list.length, offset: 0, songs: list })
    }

    if (url.pathname === '/songs/options') {
      return json({ error: 'demo search uses song list' }, 503)
    }

    if (url.pathname === '/songs/after') {
      const asked = url.searchParams.get('song') ?? ''
      const idx = sessions.findIndex((s) => s.song === asked)
      if (show.calendar) {
        if (idx < 0 || idx + 1 >= sessions.length) return json({ done: true })
        const next = sessions[idx + 1]!
        return json({ song: next.song, name: next.name, slug: next.name ? slugOf(next.name) : next.song })
      }
      if (idx < 0) return json({ live: true })
      const next = sessions[(idx + 1) % sessions.length]!
      return json({ song: next.song, name: next.name, slug: next.name ? slugOf(next.name) : next.song })
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      return renderHtml(show, origin, url.pathname)
    }

    const songPage = url.pathname.match(/^\/s\/(\d+)\/([^/]+)$/)
    if (songPage) {
      const found = bySong.get(songPage[1]!)
      if (found) return renderHtml(show, origin, url.pathname, found)
      return new Response(null, { status: 404 })
    }

    const name = normalize(url.pathname).slice(1)
    const activeBundle = bundleFor(show)
    const findIn = (b: PageBundle): { part: PageFile; byHash: boolean } | undefined => {
      if (Object.hasOwn(b.files, name)) return { part: b.files[name]!, byHash: true }
      if (Object.hasOwn(b.named, name)) return { part: b.files[b.named[name]!]!, byHash: false }
      return undefined
    }
    const found =
      findIn(activeBundle) ??
      Object.values(bundles)
        .map((b) => (Object.hasOwn(b.files, name) ? { part: b.files[name]!, byHash: true } : undefined))
        .find(Boolean)
    if (found) {
      const { part, byHash } = found
      const cache = part.immutable && byHash ? 'public, max-age=31536000, immutable' : 'no-cache'
      return new Response(Bun.file(part.file), {
        headers: { 'Content-Type': part.type, 'Cache-Control': cache },
      })
    }

    return new Response(null, { status: 404 })
  }

  return { primaryShow, sessions, handle }
}

if (import.meta.main) {
  const requestedId = process.argv[2]?.trim() || process.env.SHOW?.trim() || 'joulu'
  const { primaryShow, sessions, handle } = await createDemoHandler(requestedId)
  const port = Number(process.env.PORT ?? primaryShow.demo!.port)
  const server = Bun.serve({
    port,
    hostname: '127.0.0.1',
    fetch: handle,
  })
  console.log(`\n  ✦ ${primaryShow.site} (local demo) listening on http://127.0.0.1:${server.port}/`)
  console.log(`    Songs:  ${sessions.map((s) => `#${s.song} "${s.name}" (${s.lang ?? 'en'}, ${s.mode} ${s.tempo} bpm)`).join(' · ')}`)
  console.log(`    Scenes: ${primaryShow.visuals.scenes.map((sc) => `http://127.0.0.1:${server.port}/?scene=${sc}`).join('\n            ')}`)
  console.log(`    Compare main UI: http://127.0.0.1:${server.port}/?show=main\n`)
}
