import { describe, it, expect } from 'bun:test'
import { settle } from './character.js'
import { cleanWeather, isWeather, resembles } from './forecast.js'
import { allInstruments, instrumentalStyles, instruments, samplePalette, sampleSparks, textures } from './palette.js'
import { describeWeather, moodScenes, musicalStyles, weather } from './weather.js'
import { nextMood } from '../index.js'

describe('settle', () => {
  it('lets the tempo walk, not leap', () => {
    expect(settle(130, 76)).toBe(92)
    expect(settle(40, 76)).toBe(60)
    expect(settle(80, 76)).toBe(80)
  })

  it('keeps the tempo singable', () => {
    expect(settle(200, 130)).toBe(132)
    expect(settle(10, 60)).toBe(56)
  })
})

describe('isWeather', () => {
  it('accepts a few plain words', () => {
    expect(isWeather('lighthouse at low tide', [])).toBe(true)
    expect(isWeather("a sailor's lament", [])).toBe(true)
    expect(isWeather('drömmar om snö', [])).toBe(true)
  })

  it('refuses sentences, lists, markup and what the song has just had', () => {
    expect(
      isWeather('the sea, the sky, and everything we ever lost in them', []),
    ).toBe(false)
    expect(isWeather('dub, reggae; and jazz.', [])).toBe(false)
    expect(isWeather('<b>dub</b>', [])).toBe(false)
    expect(isWeather('', [])).toBe(false)
    expect(isWeather('First Snow', ['first snow'])).toBe(false)
  })
})

describe('resembles', () => {
  it('hears the same weather in different words', () => {
    expect(
      resembles('whispers of a distant shore', 'a whisper of distant shores'),
    ).toBe(true)
    expect(resembles('first snow', 'the first snows')).toBe(true)
  })

  it('tells different weather apart, even when it shares a word', () => {
    expect(
      resembles(
        'echoes of a distant lullaby',
        'whispers of a forgotten lullaby',
      ),
    ).toBe(false)
    expect(
      resembles(
        'a ghostly echo in the wind',
        'rain-soaked whispers in the wind',
      ),
    ).toBe(false)
    expect(resembles('dub', 'desert blues')).toBe(false)
  })

  it('catches Finnish near-duplicate moods and inflections while keeping distinct Finnish moods apart', () => {
    expect(resembles('kaakeliuunin hiillos keskiyöllä', 'kaakeliuunin hiillos aamuhämärässä')).toBe(true)
    expect(resembles('pakkasen hiljainen kuiskaus', 'pakkanen ja hiljainen kuiskaus')).toBe(true)
    expect(resembles('kanelin tuoksu', 'pihka ja kuiva koivuhalko')).toBe(false)
    expect(cleanWeather(' "Vanhan radion rahina." ')).toBe('vanhan radion rahina')
  })
})

describe('nextMood without the mind', () => {
  const previous = {
    descriptions: ['eternity', 'dub'],
    character: { mode: 'aeolian' as const, tempo: 76 },
    remembered: ['spring', 'death'],
  }

  it('lets the oldest go, remembers it, and draws something it has not had lately', async () => {
    for (let i = 0; i < 20; i++) {
      const next = await nextMood(previous, 2, {
        mind: false,
        random: Math.random,
      })
      expect(next.descriptions[0]).toBe('dub')
      expect(['eternity', 'spring', 'death', 'dub']).not.toContain(
        next.descriptions[1],
      )
      expect(next.remembered).toEqual(['spring', 'death', 'eternity'])
    }
  })

  it('lets every description go in a big turn of the weather', async () => {
    const next = await nextMood(previous, 2, { mind: false, letGo: 10 })
    expect(next.descriptions).toHaveLength(2)
    expect(next.descriptions).not.toContain('eternity')
    expect(next.descriptions).not.toContain('dub')
    expect(next.remembered).toEqual(['spring', 'death', 'eternity', 'dub'])
  })

  it('remembers only so much', async () => {
    const long = {
      ...previous,
      remembered: Array.from({ length: 12 }, (_, i) => `w${i}`),
    }
    const next = await nextMood(long, 2, { mind: false })
    expect(next.remembered).toHaveLength(12)
    expect(next.remembered?.at(-1)).toBe('eternity')
  })

  it('respects extra show-wide avoid list across all earlier doors', async () => {
    const blocked = ['dub', 'eternity', 'spring', 'death', 'ambient', 'chamber music']
    for (let i = 0; i < 20; i++) {
      const next = await nextMood(previous, 2, {
        mind: false,
        letGo: 2,
        avoid: blocked,
      })
      expect(next.descriptions).toHaveLength(2)
      for (const d of next.descriptions) {
        expect(blocked).not.toContain(d)
      }
    }
  })
})

describe('abundant weather, styles, instruments, and textures', () => {
  it('provides an abundant, deduplicated, lowercase weather pool where every entry is valid weather', () => {
    expect(musicalStyles.length).toBeGreaterThanOrEqual(100)
    expect(moodScenes.length).toBeGreaterThanOrEqual(100)
    expect(weather.length).toBeGreaterThanOrEqual(200)
    const lower = weather.map((w) => w.toLowerCase())
    expect(new Set(lower).size).toBe(weather.length)
    for (const entry of weather) {
      expect(entry as string).toBe(entry.toLowerCase())
      expect(isWeather(entry, [])).toBe(true)
    }
  })

  it('provides an abundant, deduplicated instrument and texture palette', () => {
    expect(allInstruments.length).toBeGreaterThanOrEqual(120)
    expect(new Set(allInstruments.map((i) => i.toLowerCase())).size).toBe(allInstruments.length)
    expect(textures.length).toBeGreaterThanOrEqual(30)
    expect(new Set(textures.map((t) => t.toLowerCase())).size).toBe(textures.length)
    expect(Object.keys(instruments).length).toBeGreaterThanOrEqual(8)
  })

  it('samples cross-family palettes and fresh non-avoided sparks without duplicates', () => {
    const palette = samplePalette()
    expect(palette.styles).toHaveLength(4)
    expect(new Set(palette.styles).size).toBe(4)
    expect(palette.instruments).toHaveLength(8)
    expect(new Set(palette.instruments).size).toBe(8)
    expect(palette.textures).toHaveLength(3)
    expect(new Set(palette.textures).size).toBe(3)

    const avoid = [...musicalStyles.slice(0, 10), ...moodScenes.slice(0, 10), 'first snows', 'the granite quarry']
    const sparks = sampleSparks(avoid)
    expect(sparks).toHaveLength(6)
    expect(new Set(sparks).size).toBe(6)
    for (const spark of sparks) {
      expect(isWeather(spark, avoid)).toBe(true)
    }
    expect(instrumentalStyles.every((s) => !/\b(choir|quartet|chant|yodel|throat|polyphony|kulning|madrigal|qawwali|shanty|rhyme)\b/i.test(s))).toBe(true)
  })

  it('curates intentional descriptions for every weather style and scene', () => {
    expect(weather.length).toBe(moodScenes.length + musicalStyles.length)
    for (const label of weather) {
      const desc = describeWeather(label)
      expect(desc, `missing promo for "${label}"`).toBeTruthy()
      expect(desc!.length).toBeGreaterThan(20)
    }
    expect(describeWeather('Berlin School Arpeggios')).toContain('analog-synthesizer')
    expect(describeWeather('not in curated list')).toBeUndefined()
  })
})
