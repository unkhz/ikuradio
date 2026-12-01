import { describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { samplePalette, sampleSparks } from 'mood'
import { defaults, perspectivesFor } from 'perspectives'
import {
  applyLexicon,
  hasEnglishDrift,
  matchesAvoided,
  modifyingInstruction,
  namingInstruction,
  ofItsAge,
  readMemories,
  recall,
  rememberingInstruction,
  thinkingInstruction,
} from 'song'
import { applyTides, easyTides, readTides } from 'tides'
import { countSyllables } from 'vocals'

const hasNativeChimera = existsSync(fileURLToPath(new URL('../../vocals/.chimera/target/release/chimera', import.meta.url)))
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
  memoryDirForShow,
  radioUrlForShow,
  resolveShow,
  resolveShowOption,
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

  it('resolves SHOW env var and --show CLI flag cleanly', () => {
    expect(activeShow({})).toBe(mainShow)
    expect(activeShow({ SHOW: 'joulu' })).toBe(jouluShow)
    expect(() => activeShow({ SHOW: 'nonexistent' })).toThrow(/unknown SHOW/)

    expect(resolveShowOption(undefined, {})).toBe(mainShow)
    expect(resolveShowOption(undefined, { SHOW: 'joulu' })).toBe(jouluShow)
    expect(resolveShowOption('joulu', {})).toBe(jouluShow)
    expect(resolveShowOption('main', { SHOW: 'joulu' })).toBe(mainShow)
    expect(() => resolveShowOption('bogus', {})).toThrow(/unknown --show/)

    expect(radioUrlForShow(mainShow)).toBe('https://ikurad.io')
    expect(radioUrlForShow(jouluShow)).toBe('https://joulu.ikurad.io')
    expect(memoryDirForShow(mainShow)).toBe('memory')
    expect(memoryDirForShow(jouluShow)).toBe('memory/shows/joulu')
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
    expect(jouluWorld.weatherLang).toBe('fi')
    for (const d of [...jouluWorld.firstMood.descriptions, ...(jouluWorld.scenes ?? []), ...(jouluWorld.weatherStyles ?? []), ...sparks]) {
      expect(hasEnglishDrift(d)).toBe(false)
    }
    expect(jouluBands.length).toBeGreaterThanOrEqual(12)
    expect(jouluWorld.modes).toEqual(['ionian', 'aeolian'])
    expect(jouluWorld.firstMood.character.mode).toBe('aeolian')
    expect(jouluWorld.tides).toBe(easyTides)
    expect(jouluWorld.perspectives?.always).toEqual(['language-finnish'])
    expect(jouluWorld.perspectives?.exclude).toContain('bridge-beds-atonal')
    expect(jouluWorld.perspectives?.exclude).toContain('harmony-parallel')
  })

  it('applies easyTides overrides cleanly and keeps joulu perspectives Finnish and dissonance-free', async () => {
    const tides = await readTides()
    for (let pos = 1; pos <= 20; pos += 0.5) {
      const { settings } = applyTides(defaults(3), tides, pos, jouluWorld.tides)
      expect(settings.melody.chorus.ceiling).toBeGreaterThanOrEqual(1.5)
      expect(settings.melody.verse.ceiling).toBeGreaterThanOrEqual(2.5)
      expect(settings.lyrics.chorus.wordiness).toBeLessThanOrEqual(0.6)
      expect(settings.lyrics.verse.wordiness).toBeLessThanOrEqual(0.55)
    }
    const excluded = new Set(jouluWorld.perspectives?.exclude ?? [])
    for (let song = 1; song <= 25; song++) {
      const { perspectives, settings } = await perspectivesFor(`${song}`, {
        choirSize: 3,
        always: jouluWorld.perspectives?.always,
        exclude: jouluWorld.perspectives?.exclude,
      })
      expect(settings.language.code).toBe('fi')
      expect(perspectives.some((p) => p.slug === 'language-finnish')).toBe(true)
      for (const p of perspectives) expect(excluded.has(p.slug)).toBe(false)
    }
  })

  it('configures joulukalenteri chorus (1 song = 1 door) and removes forever-song framing for temporary shows', async () => {
    expect(jouluWorld.maxIterationsPerSong).toBe(1)
    expect(jouluWorld.chorus?.countBy).toBe('song')
    expect(jouluWorld.chorus?.opening?.(1n)).toBe('Avataan joulun luukku yksi,')
    expect(jouluWorld.chorus?.opening?.(24n)).toBe('Avataan joulun luukku kaksikymmentäneljä,')
    if (hasNativeChimera) {
      expect(await countSyllables(jouluWorld.chorus!.opening!(1n), 'fi')).toBe(9)
    }
    expect(jouluWorld.arrangementsDir).toBeDefined()

    // Ensure no "forever / never ends" language leaks into jouluWorld or temporary-show prompts
    const worldStrings = [
      jouluWorld.lyricGuidance,
      jouluWorld.chorus?.guidance,
      ...(jouluWorld.chorus?.linePrompts ?? []),
      ...(jouluWorld.chorus?.fallback ?? []),
      jouluWorld.firstLyrics?.chorus,
      jouluWorld.firstLyrics?.finalChorus,
    ].join('\n')
    expect(worldStrings.toLowerCase()).not.toMatch(/ikuin|never ends|goes on and on/)

    const tempPrompts = [
      namingInstruction(['kynttilänvalo'], { lang: 'fi', temporary: true }),
      namingInstruction(['candlelight'], { lang: 'en', temporary: true }),
      modifyingInstruction(['kynttilänvalo'], 'Valo', 'fi', true),
      modifyingInstruction(['candlelight'], 'Light', 'en', true),
      thinkingInstruction(['kynttilänvalo'], { lang: 'fi', temporary: true }),
      thinkingInstruction(['candlelight'], { lang: 'en', temporary: true }),
      rememberingInstruction({ own: ['a candle on the sill'], heard: [] }, undefined, true),
    ]
    for (const p of tempPrompts) {
      expect(p.toLowerCase()).not.toMatch(/never ends|ikuisesti/)
    }
    // Main show prompts remain unchanged
    expect(namingInstruction(['rain'], { lang: 'en' })).toContain('song that never ends')
    expect(namingInstruction(['sade'], { lang: 'fi' })).toContain('ikuisesti jatkuvan laulun')
  })

  it('loads the Finnish Joulu robot-world memories book cleanly and filters human greeting-card clichés', async () => {
    expect(jouluWorld.memoriesPath).toBeDefined()
    expect(jouluWorld.thoughtGuidance).toBeDefined()
    expect(jouluWorld.lexicon?.length).toBeGreaterThanOrEqual(8)
    expect(jouluWorld.avoidWords?.length).toBeGreaterThanOrEqual(6)

    const memories = await readMemories(jouluWorld.memoriesPath!)
    expect(memories.length).toBeGreaterThanOrEqual(35)
    for (const m of memories) {
      expect(m).not.toContain('Something still wrong')
      expect(ofItsAge(m)).toBe(false)
      expect(matchesAvoided(m, jouluWorld.avoidWords)).toBeNull()
    }
    const all = memories.join('\n').toLowerCase()
    for (const motif of ['messinkiyksik', 'pienet', 'kaakeliuuni', 'kynttilä', 'manteli', 'kuusen']) {
      expect(all).toContain(motif)
    }

    // Lexicon translates stray human holiday clichés into robot-world vocabulary (like timeless.ts)
    const sampleHuman = 'Se tuo mieleen lapsuuden joulut, perheen ja halun viettää aikaa läheisten kanssa ja nauttia yhdessäolosta.'
    expect(matchesAvoided(sampleHuman, jouluWorld.avoidWords)).not.toBeNull()
    const translated = applyLexicon(sampleHuman, jouluWorld.lexicon)
    expect(matchesAvoided(translated, jouluWorld.avoidWords)).toBeNull()
    expect(translated).toContain('varhaisten talvien')
    expect(translated).toContain('neljän kotipiirin')

    const recalled = await recall({ own: [], heard: memories, hears: true, room: 900, random: () => 0.37 })
    expect(recalled.heard.length).toBeGreaterThanOrEqual(8)
    const prompt = rememberingInstruction(recalled, { memory: recalled.heard[0]!, heard: true }, true, jouluWorld.lexicon)
    expect(prompt).toContain("show's memory book")
    expect(prompt).not.toContain('telepathy')
    expect(prompt).not.toContain('song that never ends')

    const thoughtPrompt = thinkingInstruction(['kynttilänvalo'], {
      lang: 'fi',
      temporary: true,
      guidance: jouluWorld.thoughtGuidance,
    })
    expect(thoughtPrompt).toContain('pieni kone hiljaisessa talvisessa tuvassa')
  })
})

describe('joulu local demo sessions', () => {
  it('builds 3 browser-synthesizable Christmas songs whose lyrics match Chimera syllable counts exactly', async () => {
    const sessions = jouluDemoSessions()
    expect(sessions).toHaveLength(3)
    for (const session of sessions) {
      expect(session.version).toBe(1)
      expect(session.lang).toBe('fi')
      expect(['ionian', 'aeolian']).toContain(session.mode)
      expect(session.recordings.some((r) => r.kind === 'drone' && r.synth)).toBe(true)
      expect(session.recordings.some((r) => r.kind === 'pulse' && r.synth)).toBe(true)
      const voices = session.recordings.filter((r) => r.kind === 'voice' && r.take)
      expect(voices.length).toBeGreaterThanOrEqual(4)
      for (const rec of voices) {
        const take = rec.take!
        const sounding = take.notes.filter(([m]) => m > 0).length
        expect(sounding).toBeGreaterThan(0)
        if (hasNativeChimera) {
          const lang = (take.lang as 'en' | 'fi' | undefined) ?? 'en'
          const counted = await countSyllables(take.lyrics, lang)
          expect(counted).toBe(sounding)
        }
        expect(take.fry ?? 0).toBe(0)
      }
      // Every harmonized chorus voice must use real voice-led harmony (not a static constant interval)
      const harmonies = voices.filter((r) => (r.voice ?? 0) > 0)
      expect(harmonies.length).toBeGreaterThanOrEqual(2)
      const leadsByAt = new Map(voices.filter((r) => (r.voice ?? 0) === 0).map((r) => [r.at, r.take!.notes]))
      for (const h of harmonies) {
        const leadNotes = leadsByAt.get(h.at)!
        const intervals = h.take!.notes.map(([m], i) => leadNotes[i]![0] - m)
        expect(new Set(intervals).size).toBeGreaterThan(1)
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
    expect(jouluShow.visuals.scenes).toHaveLength(24)
    expect(new Set(jouluShow.visuals.scenes).size).toBe(24)
    expect(jouluShow.calendar?.timeZone).toBe('Europe/Helsinki')
    expect(jouluShow.calendar?.doors).toBe(24)

    const tactus = (await (await get('/tactus')).json()) as {
      show: string
      mode: string
      revealed: number
      today: { song: string } | null
      first: { song: string } | null
      playing: null
    }
    expect(tactus.show).toBe('joulu')
    expect(tactus.mode).toBe('calendar')
    expect(tactus.playing).toBeNull()
    expect(tactus.today?.song).toBe('3')
    expect(tactus.first?.song).toBe('1')
    expect(html).not.toContain('id="joulu-scenes"')
    expect(html).toContain('meta name="show-mode" content="calendar"')

    const afterLast = (await (await get('/songs/after?song=3')).json()) as { done?: boolean }
    expect(afterLast.done).toBe(true)

    const s1 = (await (await get('/archive/sessions/1.json')).json()) as { name: string; lang: string }
    expect(s1.name).toBe('Jouluyön Kynttilä')
    expect(s1.lang).toBe('fi')

    const wasm = await get('/throat/chimera.wasm')
    expect(wasm.status).toBe(200)
    expect((await wasm.arrayBuffer()).byteLength).toBeGreaterThan(100_000)
  })
})
