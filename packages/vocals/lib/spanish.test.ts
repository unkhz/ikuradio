import { describe, expect, it } from 'bun:test'
import { countSyllables, readSyllables, speakInto } from '../index.js'

describe('Spanish singing and speaking via Chimera built-in es front end', () => {
  it('counts and parses Spanish syllables cleanly with lang: es', async () => {
    const line = 'La lluvia cae despacio sobre el cristal'
    const syls = await readSyllables(line, 'es')
    expect(syls.length).toBeGreaterThanOrEqual(10)
    expect(syls.length).toBeLessThanOrEqual(14)
    const count = await countSyllables(line, 'es')
    expect(count).toBeGreaterThanOrEqual(10)
    expect(count).toBeLessThanOrEqual(14)
  })

  it('speaks Spanish text via Chimera speaking throat WASM with finite duration', async () => {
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
