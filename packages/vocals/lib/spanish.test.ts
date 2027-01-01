import { describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { countSyllables, readSyllables, speakInto, throatScore } from '../index.js'

const native = fileURLToPath(new URL('../.chimera/target/release/chimera', import.meta.url))
const singWasm = fileURLToPath(new URL('../../ui/public/throat/chimera.wasm', import.meta.url))
const throatJs = fileURLToPath(new URL('../../ui/public/throat.js', import.meta.url))
const speechWasm = fileURLToPath(new URL('../../ui/public/throat/speech/chimera.wasm', import.meta.url))
const hasNative = existsSync(native)
const hasSingWasm = existsSync(singWasm)
const hasSpeech = existsSync(speechWasm)

describe('Spanish singing and speaking via Chimera built-in es front end', () => {
  it('keeps Spanish lyrics untouched in throatScore with lang: es', () => {
    const score = throatScore({
      bpm: 84,
      lang: 'es',
      lyrics: '  La lluvia cae despacio sobre el cristal  ',
      notes: [[64, 1]],
    })
    expect(score.lyrics).toBe('La lluvia cae despacio sobre el cristal')
    expect(score.lang).toBe('es')
  })

  it.skipIf(!hasNative)('counts and parses Spanish syllables identically via SpanishG2P (including de/que/es)', async () => {
    for (const line of [
      'La lluvia cae despacio sobre el cristal',
      'Cruzan sombras de nubes en el cielo de bronce',
      'La lluvia susurra secretos a las piedras que la soportan',
    ]) {
      const syls = await readSyllables(line, 'es')
      const count = await countSyllables(line, 'es')
      expect(count).toBe(syls.length)
    }
  })

  it.skipIf(!hasSingWasm)('sings Spanish directly in Chimera WASM without loading cmudict', async () => {
    const { openThroat } = await import(throatJs)
    const throat = await openThroat(readFileSync(singWasm), '')
    const lyrics = 'Cruzan sombras de nubes en el cielo de bronce'
    const syls = throat.syllables(lyrics, 'es')
    expect(syls.length).toBe(14)
    const samples: Float32Array = throat.sing(
      {
        bpm: 84,
        lang: 'es',
        lyrics,
        notes: syls.map(() => [60, 0.5]),
      },
      'female',
    )
    let peak = 0
    for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]!) > peak) peak = Math.abs(samples[i]!)
    expect(samples.length).toBeGreaterThan(48000)
    expect(peak).toBeGreaterThan(0.05)
  })

  it.skipIf(!hasSpeech)('speaks Spanish text via Chimera speaking throat WASM with finite duration', async () => {
    const said = await speakInto({
      text: 'Escucha el eco de nuestra canción.',
      body: 'female',
      lang: 'es',
      rate: 0.9,
    })
    expect(said.seconds).toBeGreaterThan(0.8)
    expect(said.seconds).toBeLessThan(8)
    expect(said.segments.length).toBeGreaterThan(10)
  })
})
