import { describe, expect, it } from 'bun:test'
import { StudioCache, type CacheArchiveSource, type FetchLike } from './cache.js'

function mockArchive({
  keys = ['sessions/1.json', 'sessions/2.json', 'sessions/3.json', 'sessions/intro-1.json'],
  names = { 'first-song': '1', 'second-song': '2' } as Record<string, string>,
  diaryBooks = ['diary/books/00001-00500.jsonl'],
}: {
  keys?: string[]
  names?: Record<string, string>
  diaryBooks?: string[]
} = {}) {
  const calls = { kept: [] as string[], names: 0, index: 0 }
  const store: CacheArchiveSource = {
    async kept(prefix: string) {
      calls.kept.push(prefix)
      return prefix.startsWith('sessions/') ? [...keys] : [...diaryBooks]
    },
    async names() {
      calls.names++
      return { ...names }
    },
    async index() {
      calls.index++
      const songs = keys
        .map((k) => /^sessions\/(\d+)\.json$/.exec(k)?.[1])
        .filter((s): s is string => Boolean(s))
      return { songs }
    },
  }
  return { store, calls, keys, names, diaryBooks }
}

const mockHead = (etags: Record<string, string | undefined>): FetchLike => async (input) => {
  const path = new URL(String(input)).pathname.replace(/^\//, '')
  const etag = etags[path]
  if (!etag) return new Response(null, { status: 404 })
  return new Response(null, { status: 200, headers: { etag } })
}

describe('StudioCache (rebuildable local SQLite writer index)', () => {
  it('hydrates once from S3, then answers unintroduced/names/books with 0 S3 list calls when ETags match', async () => {
    const archive = mockArchive()
    const etags: Record<string, string> = { 'index.json': '"idx-1"', 'version.json': '"ver-1"' }
    const cache = new StudioCache(':memory:')

    expect(cache.isHydrated()).toBe(false)
    expect(await cache.reconcile(archive.store, { archiveUrl: 'https://archive.example/', fetch: mockHead(etags) })).toBe('hydrated')
    expect(cache.isHydrated()).toBe(true)
    expect(archive.calls.kept).toEqual(['sessions/', 'diary/books/'])
    expect(archive.calls.names).toBe(1)

    // Steady-state queries make 0 network calls
    expect(cache.unintroduced('3')).toEqual(['3', '2'])
    expect(cache.unintroduced('2')).toEqual(['2'])
    expect(cache.takenNames()).toEqual({ 'first-song': '1', 'second-song': '2' })
    expect(cache.songsList()).toEqual(['1', '2', '3'])
    expect(cache.newestSong()).toBe('3')
    expect([...cache.shelvedBooks()]).toEqual(['00001-00500.jsonl'])

    // Second reconcile with unchanged ETags is 'fresh' (0 kept/names/index calls!)
    archive.calls.kept.length = 0
    archive.calls.names = 0
    archive.calls.index = 0
    expect(await cache.reconcile(archive.store, { archiveUrl: 'https://archive.example/', fetch: mockHead(etags) })).toBe('fresh')
    expect(archive.calls.kept).toEqual([])
    expect(archive.calls.names).toBe(0)
    expect(archive.calls.index).toBe(0)

    // Local write-through updates stay consistent without any S3 list calls
    cache.recordSession('4', 'fourth-song')
    cache.recordIntro('2')
    cache.markBookShelved('00501-01000.jsonl')
    expect(cache.unintroduced('4')).toEqual(['4', '3'])
    expect(cache.takenNames()['fourth-song']).toBe('4')
    expect(cache.shelvedBooks().has('00501-01000.jsonl')).toBe(true)

    cache.removeSongs(['4'])
    expect(cache.songsList()).toEqual(['1', '2', '3'])
    expect(cache.takenNames()['fourth-song']).toBeUndefined()
    cache.close()
  })

  it('merges external index.json changes incrementally and re-hydrates on version.json bumps', async () => {
    const archive = mockArchive()
    const etags: Record<string, string> = { 'index.json': '"idx-1"', 'version.json': '"ver-1"' }
    const cache = new StudioCache(':memory:')
    await cache.reconcile(archive.store, { archiveUrl: 'https://archive.example/', fetch: mockHead(etags) })
    archive.calls.kept.length = 0

    // External machine publishes Song 4 → index.json ETag changes → incremental merge (0 kept() list calls!)
    archive.keys.push('sessions/4.json')
    archive.names['external-song'] = '4'
    etags['index.json'] = '"idx-2"'
    expect(await cache.reconcile(archive.store, { archiveUrl: 'https://archive.example/', fetch: mockHead(etags) })).toBe('merged')
    expect(archive.calls.kept).toEqual([])
    expect(cache.songsList()).toEqual(['1', '2', '3', '4'])
    expect(cache.takenNames()['external-song']).toBe('4')

    // External machine rewinds Song 4 → version.json ETag changes → full re-hydration
    archive.keys.pop()
    delete archive.names['external-song']
    etags['version.json'] = '"ver-2"'
    expect(await cache.reconcile(archive.store, { archiveUrl: 'https://archive.example/', fetch: mockHead(etags) })).toBe('rehydrated')
    expect(archive.calls.kept).toEqual(['sessions/', 'diary/books/'])
    expect(cache.songsList()).toEqual(['1', '2', '3'])
    expect(cache.takenNames()['external-song']).toBeUndefined()
    cache.close()
  })

  it('rebuilds cleanly from S3 after deleting the SQLite file', async () => {
    const file = `/tmp/studio-cache-test-${process.pid}.sqlite`
    const archive = mockArchive()
    const c1 = new StudioCache(file)
    await c1.hydrateFromArchive(archive.store)
    expect(c1.unintroduced('3')).toEqual(['3', '2'])
    c1.close()

    for (const end of ['', '-wal', '-shm']) await Bun.file(`${file}${end}`).delete().catch(() => {})

    const c2 = new StudioCache(file)
    expect(c2.isHydrated()).toBe(false)
    await c2.hydrateFromArchive(archive.store)
    expect(c2.unintroduced('3')).toEqual(['3', '2'])
    c2.close()
    for (const end of ['', '-wal', '-shm']) await Bun.file(`${file}${end}`).delete().catch(() => {})
  })
})
