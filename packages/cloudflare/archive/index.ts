// Cloudflare Worker for https://archive.ikurad.io/
// Proxies public ikuradio Archive assets from Hetzner Object Storage with
// real edge caching via the Workers Cache API (`caches.default`), zero-buffer
// streaming, Brotli compression, and open CORS.

import { allowedKey, buildResponseHeaders, corsHeaders, forwardRequestHeaders, policyFor, upstreamUrlFor } from './lib/policy.js'

export interface ArchiveWorkerEnv {
  /** Base bucket URL, e.g. `https://hel1.your-objectstorage.com/ikuradio`. */
  ORIGIN: string
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
}

export interface CacheLike {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

export type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

/** Resolves Cloudflare's default edge cache at runtime (undefined outside Workers). */
function defaultEdgeCache(): CacheLike | undefined {
  const storage = globalThis.caches as (CacheStorage & { default?: CacheLike }) | undefined
  return storage?.default
}

export function createArchiveHandler({
  fetcher = (input, init) => fetch(input, init),
  cache = defaultEdgeCache,
}: {
  fetcher?: Fetcher
  cache?: () => CacheLike | undefined
} = {}) {
  return async function handle(
    request: Request,
    env: ArchiveWorkerEnv,
    ctx?: ExecutionContextLike,
  ): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { ...corsHeaders, Allow: 'GET, HEAD, OPTIONS', 'Cache-Control': 'no-store' },
      })
    }

    const url = new URL(request.url)
    const key = allowedKey(url.pathname)
    if (!key) {
      return new Response('Not Found', {
        status: 404,
        headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
      })
    }

    const policy = policyFor(key)
    const cacheable = policy.kind !== 'manifest'
    const edgeCache = cacheable ? cache() : undefined
    // Mutable Session JSONs honor a `?v=<archiveVersion>` cache-buster so rewound/rewritten
    // Songs bypass stale PoP & browser caches immediately; immutable recordings ignore query strings.
    const rawVersion = policy.kind === 'session' ? url.searchParams.get('v')?.trim() : undefined
    const version = rawVersion && /^[A-Za-z0-9._:-]{1,64}$/.test(rawVersion) ? rawVersion : undefined
    const canonicalUrl = version ? `${url.origin}/${key}?v=${encodeURIComponent(version)}` : `${url.origin}/${key}`
    const forwarded = forwardRequestHeaders(request.headers)
    const cacheKey = new Request(canonicalUrl, { method: 'GET' })

    // 1. Serve directly from the Cloudflare PoP cache on HIT (zero origin request)
    if (edgeCache) {
      const hasForwarded = forwarded.has('range') || forwarded.has('if-none-match') || forwarded.has('if-modified-since')
      const lookup = hasForwarded ? new Request(canonicalUrl, { method: 'GET', headers: forwarded }) : cacheKey
      const hit = await edgeCache.match(lookup)
      if (hit) {
        const headers = new Headers(hit.headers)
        headers.set('X-Archive-Cache', 'HIT')
        return new Response(request.method === 'HEAD' ? null : hit.body, {
          status: hit.status,
          headers,
        })
      }
    }

    // 2. Cache MISS (or uncached manifest): stream from Hetzner Object Storage
    const upstreamUrl = upstreamUrlFor(env.ORIGIN, key)
    let upstream: Response
    try {
      upstream = await fetcher(upstreamUrl, {
        method: request.method,
        headers: forwarded,
      })
    } catch (error) {
      console.error(JSON.stringify({ event: 'archive_origin_error', key, error: String((error as Error)?.message ?? error) }))
      return new Response('Bad Gateway', {
        status: 502,
        headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'X-Archive-Cache': 'BYPASS' },
      })
    }

    const headers = buildResponseHeaders(upstream.headers, upstream.status, policy)
    const canStore = Boolean(edgeCache && request.method === 'GET' && upstream.status === 200)
    headers.set('X-Archive-Cache', canStore ? 'MISS' : 'BYPASS')

    const response = new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers,
    })

    // 3. Populate PoP cache asynchronously (only full 200 GET responses; Cache API rejects 206/errors)
    if (canStore && edgeCache) {
      const write = edgeCache.put(cacheKey, response.clone()).catch((error) => {
        console.warn(JSON.stringify({ event: 'archive_cache_put_error', key, error: String((error as Error)?.message ?? error) }))
      })
      if (ctx) ctx.waitUntil(write)
      else await write
    }

    return response
  }
}

const handle = createArchiveHandler()

export default {
  fetch: handle,
}
