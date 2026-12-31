import { describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { countSyllables, readSyllables, speakInto, throatScore } from '../index.js'

const native = fileURLToPath(new URL('../.chimera/target/release/chimera', import.meta.url))
const speechWasm = fileURLToPath(new URL('../../ui/public/throat/speech/chimera.wasm', import.meta.url))
const hasNative = existsSync(native)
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

  it.skipIf(!hasNative)('counts and parses Spanish syllables cleanly with lang: es', async () => {
    const line = 'La lluvia cae despacio sobre el cristal'
    const syls = await readSyllables(line, 'es')
    expect(syls.length).toBeGreaterThanOrEqual(10)
    expect(syls.length).toBeLessThanOrEqual(14)
    const count = await countSyllables(line, 'es')
    expect(count).toBeGreaterThanOrEqual(10)
    expect(count).toBeLessThanOrEqual(14)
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
