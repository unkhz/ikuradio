import { describe, expect, it } from 'bun:test'
import { paths, type Session } from './session.js'
import { bucketAt, BucketStore } from './bucket.js'

const bucket = 'https://hel1.your-objectstorage.com/ikuradio'
const song = (n: string, name?: string) =>
  ({ song: n, mood: ['rain'], mode: 'dorian', tempo: 80, choir: 'a woman', sound: 'oud', perspectives: [], thought: '', seconds: 300, name }) as unknown as Session

/** A bucket that keeps its things in memory, so a Song can be put and read again. */
const kept = (seed?: Record<string, string>) => {
  const things = new Map(Object.entries(seed ?? {}))
  const store = new BucketStore({ url: bucket, accessKeyId: 'k', secretAccessKey: 's' })
  ;(store as unknown as { client: unknown }).client = {
    write: async (key: string, body: string) => void things.set(key, body),
    delete: async (key: string) => void things.delete(key),
    exists: async (key: string) => things.has(key),
    file: (key: string) => ({
      json: async () => {
        const thing = things.get(key)
        if (thing === undefined) throw new Error(`nothing at ${key}`)
        return JSON.parse(thing)
      },
    }),
    list: async () => ({ contents: [], isTruncated: false }),
  }
  return store
}

describe('a bucket that wears names', () => {
  it('wears the slug a new Song was named', async () => {
    const store = kept()
    await store.putSession(song('1', 'Hollow death, by boredom'))
    expect(await store.names()).toEqual({ 'hollow-death-by-boredom': '1' })
  })

  it('wears nothing for a Song without a name', async () => {
    const store = kept()
    await store.putSession(song('2'))
    expect(await store.names()).toEqual({})
  })

  it('lets a renamed Song shed its old slug, and wear the new', async () => {
    const store = kept()
    await store.putSession(song('1', 'A long, slow thaw'))
    expect(await store.names()).toEqual({ 'a-long-slow-thaw': '1' })
    await store.putSession(song('1', 'The thaw, long and slow'))
    expect(await store.names()).toEqual({ 'the-thaw-long-and-slow': '1' })
  })

  it('never takes a slug another Song is wearing, and lets it back when that Song is renamed', async () => {
    const store = kept()
    await store.putSession(song('1', 'Hollow death'))
    await store.putSession(song('2', 'Hollow death'))
    expect(await store.names()).toEqual({ 'hollow-death': '1' })
    await store.putSession(song('1', 'Something else'))
    await store.putSession(song('2', 'Hollow death'))
    expect(await store.names()).toEqual({ 'something-else': '1', 'hollow-death': '2' })
  })
})

describe('a bucket that reads a Session', () => {
  it('reads a Session back, and gives nothing for a Song that is not there', async () => {
    const store = kept()
    await store.putSession(song('1', 'Hollow death'))
    expect((await store.session('1'))?.name).toBe('Hollow death')
    expect(await store.session('99')).toBeUndefined()
  })

  it('asks again, when a read fails and the Session is there', async () => {
    const things = new Map<string, string>()
    const store = new BucketStore({ url: bucket, accessKeyId: 'k', secretAccessKey: 's' })
    const sessionKey = paths.session('1')
    let fails = 2
    ;(store as unknown as { client: unknown }).client = {
      write: async (key: string, body: string) => void things.set(key, body),
      exists: async (key: string) => things.has(key),
      file: (key: string) => ({
        json: async () => {
          const thing = things.get(key)
          if (thing === undefined) throw new Error(`nothing at ${key}`)
          if (key === sessionKey && fails > 0) {
            fails--
            throw new Error('the bucket did not answer')
          }
          return JSON.parse(thing)
        },
      }),
      list: async () => ({ contents: [], isTruncated: false }),
    }
    await store.putSession(song('1', 'Hollow death'))
    expect((await store.session('1'))?.name).toBe('Hollow death')
    expect(fails).toBe(0)
  })
})

describe('a Song the bucket cannot answer for', () => {
  const broken = (listed: string[]) => {
    const store = new BucketStore({ url: bucket, accessKeyId: 'k', secretAccessKey: 's' })
    ;(store as unknown as { pause: () => Promise<void> }).pause = async () => {}
    const sessionKey = paths.session('7')
    ;(store as unknown as { client: unknown }).client = {
      exists: async (key: string) => {
        if (key === sessionKey) throw new Error('an unexpected error has occurred')
        return false
      },
      file: (key: string) => ({ json: async () => (key === paths.index ? { songs: listed } : Promise.reject(new Error('nothing'))) }),
    }
    return store
  }

  it('is there, if the index lists it: the Archive is for ever, and it is never made again over the object that will not answer', async () => {
    expect(await broken(['6', '7']).hasSession('7')).toBe(true)
  })

  it('is an error, and not a Song that is not there, if the index does not list it either', async () => {
    await expect(broken(['6']).hasSession('7')).rejects.toThrow('an unexpected error')
  })
})

describe('bucketAt', () => {
  it('finds the endpoint, the bucket and the region in a public address', () => {
    expect(bucketAt('https://hel1.your-objectstorage.com/ikuradio')).toEqual({
      endpoint: 'https://hel1.your-objectstorage.com',
      bucket: 'ikuradio',
      region: 'hel1',
    })
    expect(bucketAt('https://hel1.your-objectstorage.com/ikuradio/').bucket).toBe('ikuradio')
  })

  it('refuses an address with no bucket in it', () => {
    expect(() => bucketAt('https://hel1.your-objectstorage.com/')).toThrow()
  })

  it('extracts a show sub-prefix and isolates every BucketStore key under it', async () => {
    expect(bucketAt('https://hel1.your-objectstorage.com/ikuradio/shows/joulu/')).toEqual({
      endpoint: 'https://hel1.your-objectstorage.com',
      bucket: 'ikuradio',
      region: 'hel1',
      prefix: 'shows/joulu/',
    })
    const things = new Map<string, string>()
    const store = new BucketStore({
      url: 'https://hel1.your-objectstorage.com/ikuradio/shows/joulu/',
      accessKeyId: 'k',
      secretAccessKey: 's',
    })
    ;(store as unknown as { client: unknown }).client = {
      write: async (key: string, body: string) => void things.set(key, body),
      exists: async (key: string) => things.has(key),
      file: (key: string) => ({
        json: async () => {
          const thing = things.get(key)
          if (thing === undefined) throw new Error(`nothing at ${key}`)
          return JSON.parse(thing)
        },
      }),
      list: async ({ prefix }: { prefix: string }) => ({
        contents: [...things.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
        isTruncated: false,
      }),
    }
    await store.putSession(song('1', 'Jouluyön Kynttilä'))
    expect([...things.keys()].every((k) => k.startsWith('shows/joulu/'))).toBe(true)
    expect(things.has('shows/joulu/index.json')).toBe(true)
    expect(things.has('shows/joulu/sessions/1.json')).toBe(true)
    expect(things.has('index.json')).toBe(false)
    expect((await store.session('1'))?.name).toBe('Jouluyön Kynttilä')
    expect(await store.newestSong()).toBe('1')
    expect(await store.kept('sessions/')).toEqual(['sessions/1.json'])
  })
})

describe('a bucket that is stamped', () => {
  it('keeps its version when a new Song comes, and changes it when a Song is put in afresh', async () => {
    const store = kept()
    const version = async () => ((await (store as unknown as { client: { file: (k: string) => { json: () => Promise<{ version: string }> } } }).client.file(paths.version).json().catch(() => ({ version: undefined }))).version)
    await store.putSession(song('1', 'A long, slow thaw'))
    await store.putSession(song('2'))
    expect(await version()).toBeUndefined()
    await store.putSession(song('1', 'The thaw, long and slow'))
    const first = await version()
    expect(first).toMatch(/^\d{4}-/)
    await store.putSession(song('1', 'Hollow death'))
    expect(await version()).not.toBe(first)
  })
})

describe('a DJ in a Song', () => {
  it('keeps what a DJ says beside the Session, where the Receiver reads it', async () => {
    const store = kept()
    const declaration = { dj: 'rezzy', song: '123', parts: { intro: { at: 0.8, seconds: 6, speech: { text: 'Hello there.', squeeze: 1.1 } } } }
    await store.putDj(declaration)
    const client = (store as unknown as { client: { file: (key: string) => { json: () => Promise<unknown> } } }).client
    expect(await client.file(paths.dj('rezzy', '123')).json()).toEqual(declaration)
    expect(paths.dj('rezzy', '123')).toBe('sessions/dj-rezzy-123.json')
  })
})

describe('an intro made after its Song', () => {
  it('keeps the intro beside the Session, which it does not touch, and not as a new version of the Archive', async () => {
    const store = kept()
    await store.putSession(song('9', 'A Song'))
    const before = await store.index()
    const record = { song: '9', seconds: 15, recording: { id: 'abc.m4a', at: -15, kind: 'bed' as const, gain: 0.45, seconds: 15, fade: 3 } }
    await store.putIntro(record)
    const client = (store as unknown as { client: { file: (key: string) => { json: () => Promise<unknown> } } }).client
    expect(await client.file(paths.intro('9')).json()).toEqual(record)
    expect(paths.intro('9')).toBe('sessions/intro-9.json')
    expect(await store.index()).toEqual(before)
  })
})

describe('rewinding unrevealed Songs in the Archive', () => {
  it('deletes Sessions and intros, removes index and name entries, and stamps version.json', async () => {
    const store = kept()
    await store.putSession(song('9', 'Keep Me'))
    await store.putSession(song('10', 'Drop Ten'))
    await store.putSession(song('11', 'Drop Eleven'))
    await store.putIntro({ song: '11', seconds: 10, recording: { id: 'x.m4a', at: -10, kind: 'bed', gain: 0.4, seconds: 10, fade: 2 } })

    const res = await store.rewind(['10', '11'])
    expect(res.removed.sort()).toEqual(['10', '11'])
    expect(res.version).toBeTruthy()
    expect(await store.index()).toEqual({ songs: ['9'] })
    expect(await store.names()).toEqual({ 'keep-me': '9' })
    expect(await store.session('9')).toBeDefined()
    expect(await store.session('10')).toBeUndefined()
    expect(await store.session('11')).toBeUndefined()
    const client = (store as unknown as { client: { file: (key: string) => { json: () => Promise<{ version?: string }> } } }).client
    expect((await client.file(paths.version).json()).version).toBe(res.version)
  })
})
