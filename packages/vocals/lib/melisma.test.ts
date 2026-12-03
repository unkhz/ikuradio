import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { breatheSparse, decorateMelismas, harmonizeChoir, keyFor, setLine, traditional, vocalRange, wrongness } from 'melody'
import { humanize, keepsPace } from './humanize.js'
import { resolveAllSyllables } from './special.js'

const page = new URL('../../ui/public/', import.meta.url).pathname

describe('sparse breathing + Studio melodic melismas in Chimera WASM & live performTake', () => {
  it('synthesizes sparse English and Finnish lines with breathing rests and multi-note melismas cleanly', async () => {
    const { openThroat } = await import(`${page}throat.js`)
    const { performTake, planChoirPerformance } = await import(`${page}choir.js`)
    const throat = await openThroat(
      readFileSync(`${page}throat/chimera.wasm`),
      gunzipSync(readFileSync(`${page}throat/cmudict.txt.gz`)).toString(),
    )

    const cases = [
      {
        lang: 'en' as const,
        lyrics: 'Stay, home.',
        words: [{ stresses: [1], comma: true }, { stresses: [1] }],
        seed: 'en-sparse-melisma',
      },
      {
        lang: 'fi' as const,
        lyrics: 'Lumi, soi.',
        words: [{ stresses: [1, 0], comma: true }, { stresses: [1] }],
        seed: 'fi-sparse-melisma',
      },
    ]

    for (const { lang, lyrics, words, seed } of cases) {
      const syls = (await resolveAllSyllables(lyrics, lang))!
      expect(syls.length).toBeGreaterThanOrEqual(2)

      const base = setLine({
        part: 'verse',
        line: 0,
        lyrics,
        syllables: syls.length,
        singer: 'female',
        character: { mode: 'aeolian', tempo: 76 },
        rate: 6,
        words,
      })
      const breathed = breatheSparse(base, words)
      const decorated = decorateMelismas({
        score: breathed,
        syllables: syls,
        key: keyFor('female', 'aeolian'),
        rate: 6,
        appetite: 0.85,
        style: 'operatic_bloom',
        range: vocalRange.female,
        random: wrongness(seed),
      })

      expect(decorated.syllables).toBeDefined()
      expect(decorated.syllables!.some((s) => s.melisma)).toBe(true)

      // Harmonize across 3 voices, humanize each, verify keepsPace, and synthesize both Studio & live browser takes
      const voices = [
        { body: 'female' as const, harmony: 0 },
        { body: 'male' as const, harmony: -2 },
        { body: 'child' as const, harmony: 2 },
      ]
      const leadKey = keyFor('female', 'aeolian')
      const harmonies = harmonizeChoir({
        lead: decorated,
        leadKey,
        frame: leadKey,
        keyOf: (body) => keyFor(body, 'aeolian'),
        voices: voices.slice(1),
        harmony: traditional,
        random: wrongness(seed),
      })
      const scores = [decorated, ...harmonies]
      const leadTake = humanize(scores[0]!, `${seed}:lead`, 1, 6)
      keepsPace(leadTake, 6, `${lang} sparse melisma`)

      const studioSamples: Float32Array = throat.sing({ ...leadTake, ...(lang !== 'en' ? { lang } : {}) }, 'female')
      expect(studioSamples.length).toBeGreaterThan(48_000)
      let peak = 0
      for (let i = 0; i < studioSamples.length; i++) peak = Math.max(peak, Math.abs(studioSamples[i]!))
      expect(peak).toBeGreaterThan(0.05)

      // Verify browser live choir.js performTake respects Studio-composed melismas without double-expanding them
      const plans = planChoirPerformance(
        {
          song: '9999',
          mood: ['candlelight', 'winter stillness'],
          singers: [{ body: 'female', id: 'sable-08', harmony: 0 }],
          recordings: [{ at: 0, voice: 0, take: leadTake }],
        },
        `${seed}:live`,
      )
      const plan = [...plans.values()][0]!
      const liveTake = performTake(leadTake, plan, leadTake.syllables)
      expect(liveTake.notes.length).toBe(leadTake.notes.length)
      expect(liveTake.syllables.length).toBe(leadTake.syllables!.length)

      const liveSamples: Float32Array = throat.sing(liveTake, 'female')
      expect(liveSamples.length).toBeGreaterThan(48_000)
      let livePeak = 0
      for (let i = 0; i < liveSamples.length; i++) livePeak = Math.max(livePeak, Math.abs(liveSamples[i]!))
      expect(livePeak).toBeGreaterThan(0.05)
    }
  }, 30_000)
})
