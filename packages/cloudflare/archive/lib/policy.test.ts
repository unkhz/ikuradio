import { describe, expect, it } from 'bun:test'
import { createArchiveHandler, type CacheLike } from '../index.js'
import { allowedKey, policyFor, upstreamUrlFor } from './policy.js'

const ORIGIN = 'https://hel1.your-objectstorage.com/ikuradio'

/** Minimal in-memory Cache API double mirroring Cloudflare `caches.default` semantics. */
function memoryCache(): CacheLike & { size: () => number } {
  const store = new Map<string, { status: number; headers: [string, string][]; body: ArrayBuffer }>()
  return {
    size: () => store.size,
    async match(request: Request) {
      const entry = store.get(request.url)
      if (!entry) return undefined
      return new Response(entry.body.slice(0), { status: entry.status, headers: entry.headers })
    },
    async put(request: Request, response: Response) {
      if (response.status !== 200) throw new Error('Cache API only stores 200 responses')
      const headers: [string, string][] = []
      response.headers.forEach((value, key) => headers.push([key, value]))
      store.set(request.url, {
        status: response.status,
        headers,
        body: await response.arrayBuffer(),
      })
    },
  }
}

describe('archive.ikurad.io allowlist and cache policy', () => {
  it('allows recordings, sessions, and public manifests for main and themed shows', () => {
    expect(allowedKey('/recordings/abc123.m4a')).toBe('recordings/abc123.m4a')
    expect(allowedKey('/shows/joulu/recordings/bed-9f2a.m4a')).toBe('shows/joulu/recordings/bed-9f2a.m4a')
    expect(allowedKey('/sessions/5.json')).toBe('sessions/5.json')
    expect(allowedKey('/shows/joulu/sessions/5.json')).toBe('shows/joulu/sessions/5.json')
    expect(allowedKey('/shows/joulu/sessions/intro-5.json')).toBe('shows/joulu/sessions/intro-5.json')
    expect(allowedKey('/sessions/dj-rezzy-42.json')).toBe('sessions/dj-rezzy-42.json')
    expect(allowedKey('/index.json')).toBe('index.json')
    expect(allowedKey('/shows/joulu/names.json')).toBe('shows/joulu/names.json')
    expect(allowedKey('/shows/joulu/version.json')).toBe('shows/joulu/version.json')
  })

  it('denies bucket listings, operational diary/thoughts files, and path traversal', () => {
    expect(allowedKey('/')).toBeUndefined()
    expect(allowedKey('/diary/writing.jsonl')).toBeUndefined()
    expect(allowedKey('/shows/joulu/diary/writing.jsonl')).toBeUndefined()
    expect(allowedKey('/shows/joulu/thoughts/2026-11.jsonl')).toBeUndefined()
    expect(allowedKey('/recordings/../diary/writing.jsonl')).toBeUndefined()
    expect(allowedKey('/recordings/%2e%2e/secret.json')).toBeUndefined()
    expect(allowedKey('//recordings/a.m4a')).toBeUndefined()
    expect(allowedKey('/sessions/1.txt')).toBeUndefined()
  })

  it('assigns immutable 1-year caching to recordings, short TTL to sessions, and no-store to manifests', () => {
    const rec = policyFor('shows/joulu/recordings/bed.m4a')
    expect(rec.kind).toBe('recording')
    expect(rec.cacheControl).toContain('immutable')

    const ses = policyFor('shows/joulu/sessions/1.json')
    expect(ses.kind).toBe('session')
    expect(ses.cacheControl).toContain('s-maxage=300')

    const man = policyFor('shows/joulu/index.json')
    expect(man.kind).toBe('manifest')
    expect(man.cacheControl).toBe('no-store')
  })

  it('joins upstream URLs cleanly regardless of trailing slash', () => {
    expect(upstreamUrlFor(ORIGIN, 'shows/joulu/sessions/1.json')).toBe(
      'https://hel1.your-objectstorage.com/ikuradio/shows/joulu/sessions/1.json',
    )
    expect(upstreamUrlFor(`${ORIGIN}/`, 'recordings/abc.m4a')).toBe(
      'https://hel1.your-objectstorage.com/ikuradio/recordings/abc.m4a',
    )
  })
})

describe('archive.ikurad.io Worker fetch handler & edge Cache API', () => {
  it('handles CORS preflight, rejects non-GET/HEAD methods, and blocks disallowed paths', async () => {
    const handle = createArchiveHandler({ fetcher: async () => new Response('unexpected', { status: 500 }) })

    const preflight = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/1.json', { method: 'OPTIONS' }), { ORIGIN })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')

    const post = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/1.json', { method: 'POST' }), { ORIGIN })
    expect(post.status).toBe(405)

    const diary = await handle(new Request('https://archive.ikurad.io/shows/joulu/diary/writing.jsonl'), { ORIGIN })
    expect(diary.status).toBe(404)
    expect(diary.headers.get('Cache-Control')).toBe('no-store')
  })

  it('caches recordings and sessions in edge Cache API (MISS -> HIT with zero second origin call, ignoring query strings)', async () => {
    const cache = memoryCache()
    let originCalls = 0
    const pending: Promise<unknown>[] = []
    const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) }
    const handle = createArchiveHandler({
      cache: () => cache,
      fetcher: async (input) => {
        originCalls++
        expect(String(input)).toBe('https://hel1.your-objectstorage.com/ikuradio/shows/joulu/recordings/bed1.m4a')
        return new Response('full-audio-bytes', {
          status: 200,
          headers: {
            'Content-Type': 'audio/mp4',
            ETag: '"abc"',
            'x-amz-request-id': 'secret-s3-header',
          },
        })
      },
    })

    // First GET → MISS, populates Cache API via ctx.waitUntil
    const r1 = await handle(new Request('https://archive.ikurad.io/shows/joulu/recordings/bed1.m4a'), { ORIGIN }, ctx)
    expect(r1.status).toBe(200)
    expect(r1.headers.get('X-Archive-Cache')).toBe('MISS')
    expect(r1.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(r1.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(r1.headers.get('x-amz-request-id')).toBeNull()
    expect(await r1.text()).toBe('full-audio-bytes')
    await Promise.all(pending)
    expect(originCalls).toBe(1)
    expect(cache.size()).toBe(1)

    // Second GET (even with stray query string) → HIT straight from PoP cache, zero origin call!
    const r2 = await handle(new Request('https://archive.ikurad.io/shows/joulu/recordings/bed1.m4a?cb=123'), { ORIGIN }, ctx)
    expect(r2.status).toBe(200)
    expect(r2.headers.get('X-Archive-Cache')).toBe('HIT')
    expect(await r2.text()).toBe('full-audio-bytes')
    expect(originCalls).toBe(1)

    // HEAD also serves HIT with empty body and zero origin call
    const rHead = await handle(new Request('https://archive.ikurad.io/shows/joulu/recordings/bed1.m4a', { method: 'HEAD' }), { ORIGIN }, ctx)
    expect(rHead.status).toBe(200)
    expect(rHead.headers.get('X-Archive-Cache')).toBe('HIT')
    expect(await rHead.text()).toBe('')
    expect(originCalls).toBe(1)
  })

  it('keys mutable Session JSON cache entries by ?v=<archiveVersion> so rewritten Songs bypass stale PoP cache immediately', async () => {
    const cache = memoryCache()
    let originCalls = 0
    const handle = createArchiveHandler({
      cache: () => cache,
      fetcher: async () => {
        originCalls++
        return new Response(JSON.stringify({ rev: originCalls }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    const v1a = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/11.json?v=2026-12-09T17:00:00Z-aaa'), { ORIGIN })
    expect(v1a.headers.get('X-Archive-Cache')).toBe('MISS')
    expect(await v1a.json()).toEqual({ rev: 1 })

    const v1b = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/11.json?v=2026-12-09T17:00:00Z-aaa'), { ORIGIN })
    expect(v1b.headers.get('X-Archive-Cache')).toBe('HIT')
    expect(await v1b.json()).toEqual({ rev: 1 })

    // Bumped archiveVersion -> immediate cache MISS, fetches fresh Session JSON
    const v2 = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/11.json?v=2026-12-09T18:00:00Z-bbb'), { ORIGIN })
    expect(v2.headers.get('X-Archive-Cache')).toBe('MISS')
    expect(await v2.json()).toEqual({ rev: 2 })
    expect(originCalls).toBe(2)
  })

  it('bypasses edge cache for manifests and partial 206 Range misses, and never caches 404/502', async () => {
    const cache = memoryCache()
    let originCalls = 0
    const handle = createArchiveHandler({
      cache: () => cache,
      fetcher: async (input, init) => {
        originCalls++
        const url = String(input)
        if (url.endsWith('index.json')) return new Response('{"songs":["1"]}', { status: 200, headers: { 'Content-Type': 'application/json' } })
        if (url.endsWith('missing.m4a')) return new Response('NoSuchKey', { status: 404 })
        if (url.endsWith('broken.m4a')) throw new Error('network down')
        expect((init?.headers as Headers).get('Range')).toBe('bytes=0-10')
        return new Response('partial', { status: 206, headers: { 'Content-Type': 'audio/mp4', 'Content-Range': 'bytes 0-10/100' } })
      },
    })

    // Manifest bypasses edge cache every time
    const m1 = await handle(new Request('https://archive.ikurad.io/shows/joulu/index.json'), { ORIGIN })
    const m2 = await handle(new Request('https://archive.ikurad.io/shows/joulu/index.json'), { ORIGIN })
    expect(m1.headers.get('X-Archive-Cache')).toBe('BYPASS')
    expect(m1.headers.get('Cache-Control')).toBe('no-store')
    expect(m2.headers.get('X-Archive-Cache')).toBe('BYPASS')
    expect(originCalls).toBe(2)

    // Cold 206 Range response is streamed without calling cache.put
    const partial = await handle(
      new Request('https://archive.ikurad.io/shows/joulu/recordings/bed2.m4a', { headers: { Range: 'bytes=0-10' } }),
      { ORIGIN },
    )
    expect(partial.status).toBe(206)
    expect(partial.headers.get('X-Archive-Cache')).toBe('BYPASS')
    expect(cache.size()).toBe(0)

    // 404 & 502 never stored
    const r404 = await handle(new Request('https://archive.ikurad.io/recordings/missing.m4a'), { ORIGIN })
    expect(r404.status).toBe(404)
    expect(r404.headers.get('Cache-Control')).toBe('no-store')
    expect(r404.headers.get('X-Archive-Cache')).toBe('BYPASS')

    const r502 = await handle(new Request('https://archive.ikurad.io/recordings/broken.m4a'), { ORIGIN })
    expect(r502.status).toBe(502)
    expect(r502.headers.get('Cache-Control')).toBe('no-store')
    expect(cache.size()).toBe(0)
  })
})
