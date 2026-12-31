import { describe, expect, it } from 'bun:test'
import {
  firstSpanishLyrics,
  modifyingInstruction,
  namingInstruction,
  spanishChorusOpening,
  spanishNumberToWords,
  spanishRhymesFor,
  spanishWordsRhyme,
  thinkingInstruction,
} from '../index.js'

describe('Spanish song helpers', () => {
  it('spells Spanish numbers naturally including large BigInt song counts', () => {
    expect(spanishNumberToWords(0n)).toBe('cero')
    expect(spanishNumberToWords(1n)).toBe('uno')
    expect(spanishNumberToWords(24n)).toBe('veinticuatro')
    expect(spanishNumberToWords(100n)).toBe('cien')
    expect(spanishNumberToWords(1000n)).toBe('mil')
    expect(spanishNumberToWords(10_000n)).toBe('diez mil')
    expect(spanishNumberToWords(10_001n)).toBe('diez mil uno')
    expect(spanishChorusOpening(10_000n)).toBe('Esta es la canción sin final, vez diez mil,')
  })

  it('offers valid Spanish rhymes and seed lyrics', () => {
    const offer = spanishRhymesFor('uno')
    expect(offer.words).toContain('luna')
    expect(spanishWordsRhyme('luna', 'uno', offer.suffix)).toBe(true)
    expect(firstSpanishLyrics.firstVerse.split('\n')).toHaveLength(4)
    expect(firstSpanishLyrics.chorus.split('\n')).toHaveLength(4)
  })

  it('writes Spanish prompts for naming and thinking', () => {
    expect(namingInstruction(['lluvia'], { lang: 'es' })).toContain('título corto en español')
    expect(modifyingInstruction(['lluvia'], 'Lluvia', 'es')).toContain('título nuevo y propio en español')
    expect(thinkingInstruction(['lluvia'], { lang: 'es' })).toContain('pensamiento propio en español')
  })
})
