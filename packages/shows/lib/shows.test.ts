import { describe, expect, it } from 'bun:test'
import { samplePalette, sampleSparks } from 'mood'
import { countSyllables } from 'vocals'
import { createDemoHandler } from '../demo.js'
import {
  activeShow,
  archiveUrlForShow,
  defaultShow,
  jouluBands,
  jouluDemoSessions,
  jouluShow,
  jouluWorld,
  mainShow,
  resolveShow,
  showById,
  showForHost,
  shows,
} from '../index.js'

describe('themed shows registry & routing', () => {
  it('registers main and joulu alongside each other with distinct hosts and archive prefixes', () => {
    expect(shows.map((s) => s.id)).toContain('main')
    expect(shows.map((s) => s.id)).toContain('joulu')
    expect(defaultShow.id).toBe('main')
    expect(showById('joulu')).toBe(jouluShow)
    expect(showById('MAIN')).toBe(mainShow)
    expect(mainShow.archivePrefix).toBe('')
    expect(jouluShow.archivePrefix).toBe('shows/joulu/')
  })

  it('routes requests by subdomain host, query override, or process default', () => {
    expect(showForHost('joulu.ikurad.io')).toBe(jouluShow)
    expect(showForHost('joulu.localhost:3025')).toBe(jouluShow)
    expect(showForHost('ikurad.io')).toBe(mainShow)
    expect(showForHost('unknown.example.com')).toBeUndefined()

    const byHost = resolveShow(
      new Request('https://joulu.ikurad.io/', { headers: { host: 'joulu.ikurad.io' } }),
      new URL('https://joulu.ikurad.io/'),
      mainShow,
    )
    expect(byHost).toBe(jouluShow)

    const byQuery = resolveShow(
      new Request('http://127.0.0.1:3000/?show=joulu'),
      new URL('http://127.0.0.1:3000/?show=joulu'),
      mainShow,
    )
    expect(byQuery).toBe(jouluShow)

    const fallback = resolveShow(new Request('http://127.0.0.1:3000/'), new URL('http://127.0.0.1:3000/'), jouluShow)
    expect(fallback).toBe(jouluShow)
  })

  it('resolves SHOW env var and refuses unknown slugs cleanly', () => {
    expect(activeShow({})).toBe(mainShow)
    expect(activeShow({ SHOW: 'joulu' })).toBe(jouluShow)
    expect(() => activeShow({ SHOW: 'nonexistent' })).toThrow(/unknown SHOW/)
  })

  it('prefixes archive URLs for themed shows without double-appending', () => {
    expect(archiveUrlForShow('https://hel1.your-objectstorage.com/ikuradio/', mainShow)).toBe(
      'https://hel1.your-objectstorage.com/ikuradio/',
    )
    expect(archiveUrlForShow('https://hel1.your-objectstorage.com/ikuradio', jouluShow)).toBe(
      'https://hel1.your-objectstorage.com/ikuradio/shows/joulu/',
    )
    expect(archiveUrlForShow('https://hel1.your-objectstorage.com/ikuradio/shows/joulu/', jouluShow)).toBe(
      'https://hel1.your-objectstorage.com/ikuradio/shows/joulu/',
    )
  })
})

describe('joulu musical world & Christmas bands', () => {
  it('samples Christmas instruments, textures, styles, and winter weather sparks exclusively from jouluWorld', () => {
    const allJouluInstruments = new Set(Object.values(jouluWorld.instruments ?? {}).flat())
    const palette = samplePalette(() => 0.37, { world: jouluWorld })
    expect(palette.instruments.length).toBeGreaterThanOrEqual(6)
    expect(palette.instruments.every((i) => allJouluInstruments.has(i))).toBe(true)
    expect(palette.styles.every((s) => jouluWorld.styles?.includes(s))).toBe(true)
    expect(palette.textures.every((t) => jouluWorld.textures?.includes(t))).toBe(true)

    const sparks = sampleSparks(['kynttilänvalo lumessa'], () => 0.42, { world: jouluWorld })
    expect(sparks.length).toBe(6)
    expect(sparks).not.toContain('kynttilänvalo lumessa')
    expect(jouluBands.length).toBeGreaterThanOrEqual(12)
  })
})

describe('joulu local demo sessions', () => {
  it('builds 3 browser-synthesizable Christmas songs whose lyrics match Chimera syllable counts exactly', async () => {
    const sessions = jouluDemoSessions()
    expect(sessions).toHaveLength(3)
    for (const session of sessions) {
      expect(session.version).toBe(1)
      expect(session.recordings.some((r) => r.kind === 'drone' && r.synth)).toBe(true)
      expect(session.recordings.some((r) => r.kind === 'pulse' && r.synth)).toBe(true)
      const voices = session.recordings.filter((r) => r.kind === 'voice' && r.take)
      expect(voices.length).toBeGreaterThanOrEqual(4)
      for (const rec of voices) {
        const take = rec.take!
        const sounding = take.notes.filter(([m]) => m > 0).length
        const lang = (take.lang as 'en' | 'fi' | undefined) ?? 'en'
        const counted = await countSyllables(take.lyrics, lang)
        expect(counted).toBe(sounding)
        expect(take.fry ?? 0).toBe(0)
      }
    }
  })

  it('serves the built Joulu UI, all referenced hashed assets, tactus, sessions, and ?show=main side-by-side', async () => {
    const { handle } = await createDemoHandler('joulu')
    const get = (path: string) => handle(new Request(`http://127.0.0.1:3025${path}`))

    const root = await get('/')
    expect(root.status).toBe(200)
    const html = await root.text()
    expect(html).toContain('ikuradio · joulu')
    expect(html).toContain('meta name="show-id" content="joulu"')

    // Every hashed asset referenced in the built Joulu HTML must return 200 OK
    const refs = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]!)
    expect(refs.length).toBeGreaterThanOrEqual(8)
    for (const ref of refs) {
      const res = await get(ref)
      expect(res.status).toBe(200)
    }

    // Side-by-side ?show=main preview serves the original ikuradio HTML
    const mainHtml = await (await get('/?show=main')).text()
    expect(mainHtml).toContain('<title>ikuradio</title>')
    expect(mainHtml).not.toContain('meta name="show-id" content="joulu"')

    // Tactus, sessions, song page, and shared Chimera WASM all respond cleanly
    const tactus = (await (await get('/tactus')).json()) as { show: string; playing: { song: string } }
    expect(tactus.show).toBe('joulu')
    expect(['1', '2', '3']).toContain(tactus.playing.song)

    const s1 = (await (await get('/archive/sessions/1.json')).json()) as { name: string; lang: string }
    expect(s1.name).toBe('Jouluyön Kynttilä')
    expect(s1.lang).toBe('fi')

    const wasm = await get('/throat/chimera.wasm')
    expect(wasm.status).toBe(200)
    expect((await wasm.arrayBuffer()).byteLength).toBeGreaterThan(100_000)
  })
})
