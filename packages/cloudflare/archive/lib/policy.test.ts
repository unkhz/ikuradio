import { describe, expect, it } from 'bun:test'
import { createArchiveHandler } from '../index.js'
import { allowedKey, policyFor, upstreamUrlFor } from './policy.js'

const ORIGIN = 'https://hel1.your-objectstorage.com/ikuradio'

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
    expect(rec.edgeTtlByStatus['200-299']).toBe(31536000)

    const ses = policyFor('shows/joulu/sessions/1.json')
    expect(ses.kind).toBe('session')
    expect(ses.cacheControl).toContain('s-maxage=300')
    expect(ses.edgeTtlByStatus['200-299']).toBe(300)

    const man = policyFor('shows/joulu/index.json')
    expect(man.kind).toBe('manifest')
    expect(man.cacheControl).toBe('no-store')
    expect(man.edgeTtlByStatus['200-299']).toBe(5)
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

describe('archive.ikurad.io Worker fetch handler', () => {
  it('handles CORS preflight, rejects non-GET/HEAD methods, and blocks disallowed paths', async () => {
    const handle = createArchiveHandler(async () => new Response('unexpected', { status: 500 }))

    const preflight = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/1.json', { method: 'OPTIONS' }), { ORIGIN })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')

    const post = await handle(new Request('https://archive.ikurad.io/shows/joulu/sessions/1.json', { method: 'POST' }), { ORIGIN })
    expect(post.status).toBe(405)

    const diary = await handle(new Request('https://archive.ikurad.io/shows/joulu/diary/writing.jsonl'), { ORIGIN })
    expect(diary.status).toBe(404)
    expect(diary.headers.get('Cache-Control')).toBe('no-store')
  })

  it('streams recordings with immutable caching, CORS, Range forwarding, and stripped S3 headers', async () => {
    let seenUrl = ''
    let seenInit: any
    const handle = createArchiveHandler(async (input, init) => {
      seenUrl = String(input)
      seenInit = init
      return new Response('audio-bytes', {
        status: 206,
        headers: {
          'Content-Type': 'audio/mp4',
          'Content-Range': 'bytes 0-10/100',
          ETag: '"abc"',
          'x-amz-request-id': 'secret-s3-header',
        },
      })
    })

    const res = await handle(
      new Request('https://archive.ikurad.io/shows/joulu/recordings/bed1.m4a', { headers: { Range: 'bytes=0-10' } }),
      { ORIGIN },
    )
    expect(seenUrl).toBe('https://hel1.your-objectstorage.com/ikuradio/shows/joulu/recordings/bed1.m4a')
    expect((seenInit.headers as Headers).get('Range')).toBe('bytes=0-10')
    expect(seenInit.cf).toEqual({ cacheEverything: true, cacheTtlByStatus: { '200-299': 31536000, '404': 5, '500-599': 0 } })

    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Type')).toBe('audio/mp4')
    expect(res.headers.get('Content-Range')).toBe('bytes 0-10/100')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(res.headers.get('x-amz-request-id')).toBeNull()
    expect(await res.text()).toBe('audio-bytes')
  })

  it('never caches 404s as immutable and returns 502 when upstream fails', async () => {
    const missing = createArchiveHandler(async () => new Response('NoSuchKey', { status: 404 }))
    const r404 = await missing(new Request('https://archive.ikurad.io/recordings/missing.m4a'), { ORIGIN })
    expect(r404.status).toBe(404)
    expect(r404.headers.get('Cache-Control')).toBe('no-store')

    const broken = createArchiveHandler(async () => {
      throw new Error('network down')
    })
    const r502 = await broken(new Request('https://archive.ikurad.io/recordings/bed1.m4a'), { ORIGIN })
    expect(r502.status).toBe(502)
    expect(r502.headers.get('Cache-Control')).toBe('no-store')
  })
})
