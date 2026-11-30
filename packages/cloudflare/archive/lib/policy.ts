// Pure request routing, allowlist, caching, and CORS policy for archive.ikurad.io.
// Kept pure and runtime-agnostic so it can be unit-tested cleanly with `bun test`.

export type CachePolicy = {
  kind: 'recording' | 'session' | 'manifest'
  /** Browser + shared-cache Cache-Control header applied to 2xx responses. */
  cacheControl: string
  /** Cloudflare edge `cf.cacheTtlByStatus` map for the upstream fetch. */
  edgeTtlByStatus: Record<string, number>
}

export const corsHeaders: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, If-None-Match, If-Modified-Since',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, ETag',
  'Access-Control-Max-Age': '86400',
}

/**
 * Valid public Archive object paths, optionally scoped under `shows/<show>/`:
 *   - `recordings/<id>` (content-hashed audio beds, immutable forever)
 *   - `sessions/<name>.json` (Session, intro, and DJ JSON records)
 *   - `index.json`, `names.json`, `version.json` (mutable Archive manifests)
 *
 * Internal operational paths (`diary/*`, `thoughts/*`, bucket listings, traversal)
 * are strictly denied so only public Receiver assets are exposed.
 */
const recordingPath = /^(?:shows\/[a-z0-9-]+\/)?recordings\/[a-zA-Z0-9._-]+$/
const sessionPath = /^(?:shows\/[a-z0-9-]+\/)?sessions\/[a-zA-Z0-9._-]+\.json$/
const manifestPath = /^(?:shows\/[a-z0-9-]+\/)?(?:index|names|version)\.json$/

/** Normalizes and validates a URL pathname, returning the bucket-relative key or `undefined` if denied. */
export function allowedKey(pathname: string): string | undefined {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return undefined
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.includes('..') || decoded.includes('//')) {
    return undefined
  }
  const key = decoded.replace(/^\/+/, '')
  if (!key) return undefined
  if (recordingPath.test(key) || sessionPath.test(key) || manifestPath.test(key)) return key
  return undefined
}

/** Returns the edge + browser caching policy for a validated Archive key. */
export function policyFor(key: string): CachePolicy {
  if (recordingPath.test(key)) {
    return {
      kind: 'recording',
      cacheControl: 'public, max-age=31536000, immutable',
      edgeTtlByStatus: { '200-299': 31536000, '404': 5, '500-599': 0 },
    }
  }
  if (sessionPath.test(key)) {
    return {
      kind: 'session',
      cacheControl: 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      edgeTtlByStatus: { '200-299': 300, '404': 5, '500-599': 0 },
    }
  }
  return {
    kind: 'manifest',
    cacheControl: 'no-store',
    edgeTtlByStatus: { '200-299': 5, '404': 0, '500-599': 0 },
  }
}

/** Resolves the upstream Hetzner Object Storage URL for a validated bucket-relative key. */
export function upstreamUrlFor(origin: string, key: string): string {
  const base = origin.endsWith('/') ? origin : `${origin}/`
  return new URL(key, base).href
}

/** Copies safe client headers onto the upstream request (Range & conditional validators). */
export function forwardRequestHeaders(incoming: Headers): Headers {
  const out = new Headers()
  for (const name of ['range', 'if-none-match', 'if-modified-since']) {
    const value = incoming.get(name)
    if (value) out.set(name, value)
  }
  return out
}

/** Builds clean public response headers from an upstream response and caching policy. */
export function buildResponseHeaders(upstreamHeaders: Headers, status: number, policy: CachePolicy): Headers {
  const out = new Headers()
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
    const value = upstreamHeaders.get(name)
    if (value) out.set(name, value)
  }
  if (status >= 200 && status < 300) {
    out.set('Cache-Control', policy.cacheControl)
  } else if (status === 304) {
    out.set('Cache-Control', policy.cacheControl)
  } else {
    out.set('Cache-Control', 'no-store')
  }
  out.set('X-Content-Type-Options', 'nosniff')
  for (const [k, v] of Object.entries(corsHeaders)) out.set(k, v)
  return out
}
