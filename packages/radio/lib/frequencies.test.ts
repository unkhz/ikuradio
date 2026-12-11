import { describe, expect, it } from 'bun:test'
import type { Session } from 'archive'
import {
  FREQUENCY_NEXT_LEAD_MS,
  frequenciesOf,
  frequencyAsked,
  FrequencyDeck,
  MIN_FREQUENCY_SONGS,
  shuffleCycle,
  suggestFrequency,
  type FrequencyCandidate,
  type FrequencyInfo,
} from './frequencies.js'

const mkSession = (overrides: Partial<Session> = {}): Session =>
  ({
    song: '100',
    mode: 'dorian',
    tempo: 96,
    mood: ['bagpipe drone', 'cold snap'],
    choir: 'solo lead',
    sound: 'warm kantele',
    perspectives: [],
    ...overrides,
  }) as unknown as Session

describe('frequencyAsked', () => {
  it('accepts valid kebab-case /f/<slug> paths and rejects arbitrary strings or traversal', () => {
    expect(frequencyAsked('/f/harmony-parallel')).toBe('harmony-parallel')
    expect(frequencyAsked('/f/tessa')).toBe('tessa')
    expect(frequencyAsked('/f/12-bar-blues')).toBe('12-bar-blues')
    expect(frequencyAsked('/f/')).toBeUndefined()
    expect(frequencyAsked('/f/Hello World')).toBeUndefined()
    expect(frequencyAsked('/f/a/b')).toBeUndefined()
    expect(frequencyAsked('/f/send%20btc')).toBeUndefined()
    expect(frequencyAsked('/s/100/slug')).toBeUndefined()
  })
})

describe('frequenciesOf (causal inputs only — zero post-hoc mind text)', () => {
  it('extracts structured parameters and causal MusicGen inputs while merging overlaps cleanly', () => {
    const tags = frequenciesOf(
      mkSession({
        name: "Tessa's Concrete Dorian Echo",
        thought: 'A meditation on parallel harmony and folk music.',
        lang: 'fi',
        mode: 'aeolian',
        arrangement: 'the-long-breath',
        arrangementTitle: 'The Long Breath',
        musicianism: 'imaginarium',
        pattern: 'drone',
        motif: 'abab',
        tracks: ['drone', 'pulse'],
        mood: ['midnight snow'],
        sound: 'brass choir',
        singers: [{ id: 'leo', name: 'Leo', body: 'male', harmony: 0 }],
        perspectives: [
          { slug: 'lang-finnish', title: 'Finnish song', facet: 'lang' },
          { slug: 'harmony-parallel', title: 'Parallel Harmony', facet: 'harmony' },
        ],
        iterations: [
          {
            iteration: '1',
            at: 0,
            seconds: 60,
            variation: 0,
            of: { at: 1, of: 1 },
            parts: [{ type: 'verse', at: 0, seconds: 60, lines: [{ text: 'Tessa sings concrete dorian folk', at: 0, typing: [0] }] }],
          },
        ],
      }),
    )
    const map = new Map(tags.map((t) => [t.slug, t.name]))

    // Included audible causal properties
    expect(map.get('finnish')).toBe('Finnish') // merged from language-finnish / lang-finnish + lang: 'fi'
    expect(map.get('harmony-parallel')).toBe('Parallel Harmony')
    expect(map.get('the-long-breath')).toBe('The Long Breath')
    expect(map.get('leo')).toBe('Leo')
    expect(map.get('imaginarium')).toBe('Imaginarium')
    expect(map.get('drone')).toBe('Drone')
    expect(map.get('pulse')).toBe('Pulse')
    expect(map.get('midnight-snow')).toBe('Midnight Snow')
    expect(map.get('brass-choir')).toBe('Brass Choir')

    // Composition technicalities (mode, pattern, motif) MUST NOT create Frequencies
    expect(map.has('aeolian')).toBe(false)
    expect(map.has('abab')).toBe(false)

    // Post-hoc mind outputs (name, thought) and lyrics MUST NOT create Frequencies
    expect(map.has('tessa')).toBe(false)
    expect(map.has('concrete')).toBe(false)
    expect(map.has('dorian')).toBe(false)
    expect(map.has('folk')).toBe(false)
    expect(map.has('lang-finnish')).toBe(false)
    expect(map.has('language-finnish')).toBe(false)
  })

  it('merges language-finnish perspective onto finnish', () => {
    const tags = frequenciesOf(
      mkSession({
        lang: 'fi',
        perspectives: [{ slug: 'language-finnish', title: 'Finnish vocals', facet: 'language' }],
      }),
    )
    const slugs = tags.map((t) => t.slug)
    expect(slugs).toContain('finnish')
    expect(slugs).not.toContain('language-finnish')
  })
})

describe('suggestFrequency', () => {
  const catalog: FrequencyInfo[] = [
    { slug: 'harmony-parallel', name: 'Parallel Harmony', count: 18 },
    { slug: 'tessa', name: 'Tessa', count: 42 },
    { slug: 'maren-19', name: 'Maren-19 Torchlight', count: 22 },
    { slug: 'concrete', name: 'Musique Concrète', count: 15 },
    { slug: 'the-long-breath', name: 'The Long Breath', count: 64 },
    { slug: 'finnish', name: 'Finnish', count: 20 },
    { slug: 'bagpipe-drone', name: 'Bagpipe Drone', count: 9 },
    { slug: 'too-small', name: 'Too Small', count: 4 },
  ]

  it('suggests matching eligible Frequencies for key:value, exact slug, and close words', () => {
    expect(suggestFrequency('heard:harmony-parallel', catalog)?.slug).toBe('harmony-parallel')
    expect(suggestFrequency('choir:tessa', catalog)?.slug).toBe('tessa')
    expect(suggestFrequency('choir:maren', catalog)?.slug).toBe('maren-19')
    expect(suggestFrequency('maren', catalog)?.slug).toBe('maren-19')
    expect(suggestFrequency('music:concrete', catalog)?.slug).toBe('concrete')
    expect(suggestFrequency('heard:finnish', catalog)?.slug).toBe('finnish')
    expect(suggestFrequency('arr:"long breath"', catalog)?.slug).toBe('the-long-breath')
    expect(suggestFrequency('parallel harmony', catalog)?.slug).toBe('harmony-parallel')
    expect(suggestFrequency('parallel', catalog)?.slug).toBe('harmony-parallel')
    expect(suggestFrequency('bagpipe drone', catalog)?.slug).toBe('bagpipe-drone')
    expect(suggestFrequency('concret', catalog)?.slug).toBe('concrete')
  })

  it('never suggests Frequencies below MIN_FREQUENCY_SONGS or unrelated queries', () => {
    expect(suggestFrequency('too-small', catalog)).toBeUndefined()
    expect(suggestFrequency('choir:tessa music:concrete', catalog)).toBeUndefined()
    expect(suggestFrequency('totally unrelated phrase', catalog)).toBeUndefined()
  })
})

describe('FrequencyDeck (lazy synchronized deterministic shuffle)', () => {
  const makePool = (count: number): FrequencyCandidate[] =>
    Array.from({ length: count }, (_, i) => ({ song: String(i + 1), seconds: 200 }))

  it('requires at least MIN_FREQUENCY_SONGS (7) before opening a Frequency', () => {
    const deck = new FrequencyDeck()
    expect(MIN_FREQUENCY_SONGS).toBe(7)
    expect(deck.tick('tessa', makePool(6), 1_000_000)).toEqual({ playing: undefined, next: undefined })
    const opened = deck.tick('tessa', makePool(7), 1_000_000)
    expect(opened.playing?.song).toBeDefined()
    expect(opened.playing?.begins).toBe(1_000_000)
  })

  it('keeps all listeners synced to the exact same Song & begins timestamp, locks playing during evolution, and never repeats back-to-back across cycles', () => {
    const deck = new FrequencyDeck()
    const pool = makePool(7)
    const t0 = 10_000_000

    // Listener A tunes in at t0
    const a = deck.tick('harmony-parallel', pool, t0)
    expect(a.playing).toBeDefined()
    expect(a.next).toBeUndefined()

    // Listener B tunes in 45s later -> exact same Song and exact same begins timestamp!
    const b = deck.tick('harmony-parallel', pool, t0 + 45_000)
    expect(b.playing).toEqual(a.playing)

    // New matching Song 8 arrives mid-song -> playing is NOT interrupted!
    const evolvedPool = [...pool, { song: '8', seconds: 200 }]
    const c = deck.tick('harmony-parallel', evolvedPool, t0 + 60_000)
    expect(c.playing).toEqual(a.playing)

    // Inside lead window (<= 45s remaining) -> `next` is scheduled and locked at endOf(playing)
    const nearEnd = t0 + 200_000 - FREQUENCY_NEXT_LEAD_MS + 1000
    const d = deck.tick('harmony-parallel', evolvedPool, nearEnd)
    expect(d.playing).toEqual(a.playing)
    expect(d.next?.begins).toBe(t0 + 200_000)
    expect(d.next?.song).not.toBe(a.playing!.song)

    // Step across 3 full cycles (~24 songs) and verify:
    // 1. Song 8 gets woven in and played
    // 2. Zero back-to-back repeats across all transitions and cycle boundaries!
    const played: string[] = [a.playing!.song]
    let now = t0 + 200_000
    for (let step = 0; step < 24; step++) {
      const tick = deck.tick('harmony-parallel', evolvedPool, now)
      expect(tick.playing).toBeDefined()
      played.push(tick.playing!.song)
      // Trigger next scheduling near end, then advance to end
      deck.tick('harmony-parallel', evolvedPool, tick.playing!.begins + tick.playing!.seconds * 1000 - 10_000)
      now = tick.playing!.begins + tick.playing!.seconds * 1000
    }
    expect(played).toContain('8')
    for (let i = 1; i < played.length; i++) {
      expect(played[i]).not.toBe(played[i - 1])
    }
  })

  it('produces fresh cycle orders and respects boundary avoidFirst swap', () => {
    const songs = ['1', '2', '3', '4', '5', '6', '7']
    const c0 = shuffleCycle('tessa', 0, songs)
    const c1 = shuffleCycle('tessa', 1, songs, c0.at(-1))
    expect(c0.length).toBe(7)
    expect(c1.length).toBe(7)
    expect(c1[0]).not.toBe(c0.at(-1))
    expect(c1).not.toEqual(c0)
  })
})
