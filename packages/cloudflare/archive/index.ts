// Cloudflare Worker for https://archive.ikurad.io/
// Proxies public ikuradio Archive assets from Hetzner Object Storage with
// zero-buffer streaming, edge caching, Brotli compression, and open CORS.

import { allowedKey, buildResponseHeaders, corsHeaders, forwardRequestHeaders, policyFor, upstreamUrlFor } from './lib/policy.js'

export interface ArchiveWorkerEnv {
  /** Base bucket URL, e.g. `https://hel1.your-objectstorage.com/ikuradio`. */
  ORIGIN: string
}

type CloudflareFetchInit = RequestInit & {
  cf?: {
    cacheEverything?: boolean
    cacheTtlByStatus?: Record<string, number>
  }
}

export type Fetcher = (input: string | URL | Request, init?: CloudflareFetchInit) => Promise<Response>

export function createArchiveHandler(fetcher: Fetcher = (input, init) => fetch(input, init)) {
  return async function handle(request: Request, env: ArchiveWorkerEnv): Promise<Response> {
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
    const upstreamUrl = upstreamUrlFor(env.ORIGIN, key)
    const init: CloudflareFetchInit = {
      method: request.method,
      headers: forwardRequestHeaders(request.headers),
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: policy.edgeTtlByStatus,
      },
    }

    let upstream: Response
    try {
      upstream = await fetcher(upstreamUrl, init)
    } catch (error) {
      console.error(JSON.stringify({ event: 'archive_origin_error', key, error: String((error as Error)?.message ?? error) }))
      return new Response('Bad Gateway', {
        status: 502,
        headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
      })
    }

    const headers = buildResponseHeaders(upstream.headers, upstream.status, policy)
    // Stream the upstream body directly without buffering into Worker memory
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers,
    })
  }
}

const handle = createArchiveHandler()

export default {
  fetch: handle,
}
