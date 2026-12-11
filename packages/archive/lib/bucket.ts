// The Archive, as a bucket: object storage in a cloud, reached over S3. The
// Studio puts Recordings and Sessions in with its keys; the Radio and every
// Receiver read them out again over plain HTTP, from the bucket's public
// address, and need no keys at all.
//
// A Session is listed in the index only after it and its Recordings are
// in, so nobody is ever sent to something that is not there yet. (Bun's S3
// client cannot set Cache-Control, so the bucket serves without it; the
// Radio and Receivers always ask afresh, and only a second visit misses the
// chance to keep a Recording, which never changes.)

import { S3Client } from 'bun'
import { mkdir, rename } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { paths, slugOf, type ArchiveIndex, type DjDeclaration, type IntroRecord, type Session } from './session.js'
import type { ArchiveStore } from './store.js'

/** Where a bucket (and optional show sub-prefix) is, from its public, path-style address: https://<host>/<bucket>[/<prefix>]. */
export function bucketAt(url: string): { endpoint: string; bucket: string; region: string; prefix?: string } {
  const { protocol, host, pathname } = new URL(url)
  const parts = pathname.split('/').filter(Boolean)
  const bucket = parts[0]
  if (!bucket) throw new Error(`no bucket in ${url}`)
  const prefix = parts.length > 1 ? `${parts.slice(1).join('/')}/` : undefined
  // Hetzner names its regions as the first part of the host: hel1, fsn1, nbg1
  const region = host.split('.')[0]
  return { endpoint: `${protocol}//${host}`, bucket, region, ...(prefix ? { prefix } : {}) }
}


export class BucketStore implements ArchiveStore {
  private readonly client: S3Client
  private readonly prefix: string

  constructor({
    url,
    accessKeyId,
    secretAccessKey,
  }: {
    /** The bucket's public, path-style address (optionally including a show sub-prefix such as `/shows/joulu/`). */
    url: string
    accessKeyId: string
    secretAccessKey: string
  }) {
    const { endpoint, bucket, region, prefix } = bucketAt(url)
    this.prefix = prefix ?? ''
    this.client = new S3Client({ endpoint, bucket, region, accessKeyId, secretAccessKey })
  }

  private keyOf(key: string): string {
    return this.prefix ? `${this.prefix}${key}` : key
  }

  private file(key: string) {
    return this.client.file(this.keyOf(key))
  }

  /** How long the Archive waits before it asks again: a thing to change in a test, never at the bucket. */
  private pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  /** Asks again, a little later each time, before giving up: the bucket is far away. */
  private async patiently<T>(what: string, work: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await work()
      } catch (error) {
        if (attempt >= 6) throw error
        console.warn(`the Archive did not answer (${what}), asking again: ${String(error).slice(0, 160)}`)
        await this.pause(1000 * 2 ** attempt)
      }
    }
  }

  private async put(key: string, body: Blob | string, type: string) {
    const full = this.keyOf(key)
    await this.patiently(`put ${full}`, () => this.client.write(full, body, { type, acl: 'public-read' }))
  }

  private exists(key: string) {
    const full = this.keyOf(key)
    return this.patiently(`look for ${full}`, () => this.client.exists(full))
  }

  /**
   * Whether a Song is in the Archive. The bucket is asked; if it cannot say (an object it holds can fail to answer for hours, as sessions/1934.json did on 2026-11-24),
   * the index is: a Session is listed there only after it and its Recordings are in, and the Archive is for ever, so a Song that is listed is there, and is never made
   * again over the object that will not answer. A Song neither answered for nor listed is an error, not a Song that is not there.
   */
  async hasSession(song: string): Promise<boolean> {
    try {
      return await this.exists(paths.session(song))
    } catch (error) {
      const { songs } = await this.index()
      if (!songs.includes(song)) throw error
      console.warn(`the Archive could not say whether Song ${song} is there, and the index lists it: it is taken to be there`)
      return true
    }
  }

  async putRecording(file: string): Promise<string> {
    const id = basename(file)
    const key = paths.recording(id)
    if (await this.exists(key)) return id
    await this.put(key, Bun.file(file), 'audio/mp4')
    return id
  }

  async index(): Promise<ArchiveIndex> {
    try {
      return (await this.file(paths.index).json()) as ArchiveIndex
    } catch {
      return { songs: [] }
    }
  }

  async session(song: string): Promise<Session | undefined> {
    const key = paths.session(song)
    try {
      return (await this.file(key).json()) as Session
    } catch {
      if (!(await this.exists(key))) return undefined
      // the Session is there, and the read of it failed: not a Song that is
      // not there, but a read that failed, and the Archive is asked again
      // before it may go on without an answer
      return (await this.patiently(`read the Session of Song ${song}`, () =>
        this.file(key).json() as Promise<Session>)) as Session
    }
  }

  async putDj(declaration: DjDeclaration) {
    await this.put(paths.dj(declaration.dj, declaration.song), JSON.stringify(declaration), 'application/json')
  }

  async putIntro(record: IntroRecord) {
    await this.put(paths.intro(record.song), JSON.stringify(record), 'application/json')
  }

  async putSession(session: Session) {
    await this.put(paths.session(session.song), JSON.stringify(session), 'application/json')
    if (session.name) await this.wear(session)
    const { songs } = await this.index()
    const listed = [...new Set([...songs, session.song])].sort((a, b) =>
      BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0,
    )
    await this.put(paths.index, JSON.stringify({ songs: listed }), 'application/json')
    // a Song put in afresh, one the Archive already listed, changes the Archive's version
    if (songs.includes(session.song)) await this.stamp(session.song)
  }

  /** Stamps the Archive with a new version: the moment, a little chance, and optionally the rewritten Song number. */
  async stamp(song?: string): Promise<string> {
    const version = `${new Date().toISOString()}-${Math.random().toString(36).slice(2, 8)}`
    await this.put(paths.version, JSON.stringify({ version, ...(song ? { song } : {}) }), 'application/json')
    return version
  }

  /**
   * Removes unrevealed Songs from the Archive (Session + intro JSONs, index
   * entries, and worn slugs) and stamps `version.json` so Radio drops stale
   * catalog/card/SQLite entries on its next poll.
   */
  async rewind(songs: readonly string[]): Promise<{ removed: string[]; version: string }> {
    const drop = new Set(songs.map((s) => s.trim()).filter(Boolean))
    const removed: string[] = []
    for (const song of drop) {
      for (const k of [paths.session(song), paths.intro(song)]) {
        if (await this.exists(k)) {
          const full = this.keyOf(k)
          await this.patiently(`delete ${full}`, () => this.client.delete(full))
          if (k === paths.session(song)) removed.push(song)
        }
      }
    }
    const { songs: listed } = await this.index()
    const nextSongs = listed.filter((s) => !drop.has(s))
    if (nextSongs.length !== listed.length) {
      await this.put(paths.index, JSON.stringify({ songs: nextSongs }), 'application/json')
    }
    const worn = await this.names()
    const nextNames = Object.fromEntries(Object.entries(worn).filter(([, s]) => !drop.has(s)))
    if (Object.keys(nextNames).length !== Object.keys(worn).length) {
      await this.put(paths.names, JSON.stringify(nextNames), 'application/json')
    }
    const version = await this.stamp()
    return { removed, version }
  }

  async putDiary({
    writing,
    books,
    knownShelved,
    onShelved,
  }: {
    writing: string
    books: string[]
    knownShelved?: ReadonlySet<string>
    onShelved?: (bookName: string) => void
  }) {
    let shelved = 0
    for (const file of books) {
      const name = basename(file)
      if (knownShelved?.has(name)) continue
      const key = paths.diaryBook(name)
      if (await this.exists(key)) {
        onShelved?.(name)
        continue
      }
      await this.put(key, Bun.file(file), 'application/x-ndjson')
      onShelved?.(name)
      shelved++
    }
    // a book just closed leaves nothing being written in, and so does the copy
    const open = Bun.file(writing)
    await this.put(paths.diary, (await open.exists()) ? open : '', 'application/x-ndjson')
    return shelved
  }

  async putThoughts(file: string) {
    const month = basename(file, '.jsonl')
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`not a month of thoughts: ${file}`)
    await this.put(paths.thoughts(month), Bun.file(file), 'application/x-ndjson')
  }

  async newestSong() {
    if (!(await this.exists(paths.index))) return undefined
    const { songs } = await this.patiently('read the index', () => this.file(paths.index).json() as Promise<ArchiveIndex>)
    return songs.at(-1)
  }

  async names(): Promise<Record<string, string>> {
    if (!(await this.exists(paths.names))) return {}
    return (await this.patiently('read the names', () =>
      this.file(paths.names).json() as Promise<Record<string, string>>))!
  }

  /**
   * Lets a Song wear its name: its slug, and itself, beside the others'. A
   * slug already worn by another Song is never taken from it, so no two
   * Songs ever wear the same link.
   */
  private async wear(session: Session) {
    const slug = slugOf(session.name!)
    if (!slug) return
    const names = await this.names()
    for (const [worn, song] of Object.entries(names)) if (song === session.song && worn !== slug) delete names[worn]
    if (!names[slug] || names[slug] === session.song) names[slug] = session.song
    await this.put(paths.names, JSON.stringify(names), 'application/json')
  }

  async kept(prefix: string) {
    const fullPrefix = this.keyOf(prefix)
    const keys: string[] = []
    let startAfter: string | undefined
    for (;;) {
      const page = await this.patiently(`list ${fullPrefix}`, () =>
        this.client.list({ prefix: fullPrefix, ...(startAfter ? { startAfter } : {}) }),
      )
      const found = (page.contents ?? []).map(({ key }) => key)
      for (const key of found) {
        keys.push(this.prefix && key.startsWith(this.prefix) ? key.slice(this.prefix.length) : key)
      }
      if (!page.isTruncated || !found.length) return keys
      startAfter = found.at(-1)
    }
  }

  async copyOut(key: string, file: string) {
    if (!(await this.exists(key))) return false
    await mkdir(dirname(file), { recursive: true })
    // copied beside it first, so a copy cut off halfway is never mistaken for the thing itself
    const coming = `${file}.${process.pid}.coming`
    await this.patiently(`copy out ${this.keyOf(key)}`, () => Bun.write(coming, this.file(key)))
    await rename(coming, file)
    return true
  }
}
