import { describe, expect, it, mock } from 'bun:test'

// the mind, as scripted as a mind can be: it answers with the verses it is given, in turn
let answers: string[][] = []
let asked: string[] = []
let askedLines: number[] = []
mock.module('./mind.js', () => ({
  askVerse: async (instruction: string, _verse: string, _temperature: number, lines = 4) => {
    asked.push(instruction)
    askedLines.push(lines)
    return answers.shift() ?? Array.from({ length: lines }, () => 'the same old words are sung')
  },
}))
const { countInstruction, minLineLength, NoVerseFits, writeExtraPart, writeVerse, wordyCount, wordinessWords } = await import('../index.js')
const { forgotten } = await import('./memories.js')

// a line fits its bars if it has at most six words, takes a bar of grace up to eight, and is refused beyond
const fitting = {
  verse: [0, 1, 2, 3].map(() => ({ target: 9, most: 12 })),
  chorus: [0, 1, 2, 3].map(() => ({ target: 9, most: 12 })),
  check: async (_part: 'verse' | 'chorus', _line: number, text: string) => {
    const words = text.split(/\s+/).length
    return words <= 6 ? ('fits' as const) : words <= 8 ? ('grace' as const) : ('refused' as const)
  },
}
// marks without digits: a word that mixes letters and numbers is of this age, and never sung
const letters = (n: number) => [...String(n)].map((d) => 'abcdefghij'[Number(d)]).join('')
const verse = (words: number, mark: string) =>
  [0, 1, 2, 3].map((i) => [`${mark.replace(/\d+/g, (n) => letters(Number(n)))}${'abcd'[i]}`, ...Array.from({ length: words - 1 }, () => 'quietly')].join(' '))
const old = verse(5, 'old').join('\n')

describe('countInstruction', () => {
  it('tells the mind each line’s count, and its ceiling', () => {
    const counts = [{ target: 9, most: 12 }, { target: 10, most: 12 }, { target: 9, most: 11 }, { target: 9, most: 12 }]
    expect(countInstruction(counts)).toBe(
      'Count the syllables: the first line has about 9, and never more than 12; the second line has about 10, and never more than 12; the third line has about 9, and never more than 11; the fourth line has about 9, and never more than 12.',
    )
    expect(countInstruction(counts, [1, 2, 3])).toStartWith('Count the syllables: the second line has about 10')
    expect(countInstruction(undefined)).toBe('Each line has between eight and fourteen syllables.')
  })
})

describe('writeVerse, written to its count', () => {
  it('takes the first verse whose lines all fit their bars, and tells the mind the counts', async () => {
    answers = [verse(9, 'long'), verse(6, 'new')]
    asked = []
    expect(await writeVerse(old, ['snow'], [], forgotten, undefined, [], fitting)).toBe(verse(6, 'new').join('\n'))
    expect(asked[0]).toContain('never more than 12')
  })

  it('allows a bar of grace only when the mind keeps missing', async () => {
    answers = [...Array.from({ length: 8 }, (_, i) => verse(7, `near${i}`)), verse(7, 'graced')]
    expect(await writeVerse(old, ['snow'], [], forgotten, undefined, [], fitting)).toBe(verse(7, 'graced').join('\n'))
  })

  it('sings the old verse again if nothing new fits, and it still does', async () => {
    answers = Array.from({ length: 20 }, (_, i) => verse(10, `far${i}`))
    expect(await writeVerse(old, ['snow'], [], forgotten, undefined, [], fitting)).toBe(old)
  })

  it('sings nothing, and lets the iteration be made again, if not even the old verse fits', async () => {
    answers = Array.from({ length: 20 }, (_, i) => verse(10, `far${i}`))
    const longOld = verse(10, 'old').join('\n')
    await expect(writeVerse(longOld, ['snow'], [], forgotten, undefined, [], fitting)).rejects.toBeInstanceOf(NoVerseFits)
  })

  it('progressively relaxes sparse caps and resting bans before giving up, while keeping timeless safety', async () => {
    // Strict/grace refuse >6 words; checkRelaxed allows up to 9 words (melody's true bar capacity).
    const sparseWithRelaxed = {
      verse: [0, 1, 2, 3].map(() => ({ target: 4, most: 6 })),
      chorus: [0, 1, 2, 3].map(() => ({ target: 9, most: 12 })),
      check: async (_part: 'verse' | 'chorus', _line: number, text: string) =>
        text.split(/\s+/).length <= 4 ? ('fits' as const) : text.split(/\s+/).length <= 6 ? ('grace' as const) : ('refused' as const),
      checkRelaxed: async (_part: 'verse' | 'chorus', _line: number, text: string) =>
        text.split(/\s+/).length <= 9 ? ('fits' as const) : ('refused' as const),
    }
    const longOld = verse(8, 'old').join('\n')
    // 8 strict fails + 6 grace fails, then on the relaxed pass: first an ofItsAge line (still refused), then a valid 8-word line using a rested word (accepted!)
    const badAge = [0, 1, 2, 3].map((i) => `quietly streaming podcasts on wifi ${letters(i)}`)
    const relaxedFresh = verse(8, 'relaxed').map((l) => `snow ${l.split(' ').slice(1).join(' ')}`)
    answers = [...Array.from({ length: 14 }, (_, i) => verse(8, `dense${i}`)), badAge, relaxedFresh]
    const got = await writeVerse(longOld, ['snow'], ['snow'], forgotten, undefined, ['quietly'], sparseWithRelaxed)
    expect(got).toBe(relaxedFresh.join('\n'))
  })

  it('falls back to the previous verse under checkRelaxed when the sparse Tide alone refused it', async () => {
    const sparseWithRelaxed = {
      verse: [0, 1, 2, 3].map(() => ({ target: 4, most: 6 })),
      chorus: [0, 1, 2, 3].map(() => ({ target: 9, most: 12 })),
      check: async () => 'refused' as const,
      checkRelaxed: async (_part: 'verse' | 'chorus', _line: number, text: string) =>
        text.split(/\s+/).length <= 9 ? ('fits' as const) : ('refused' as const),
    }
    const longOld = verse(8, 'old').join('\n')
    // Every model attempt is too long even for checkRelaxed (12 words), so fallback reuses longOld which fits checkRelaxed
    answers = Array.from({ length: 25 }, (_, i) => verse(12, `huge${i}`))
    expect(await writeVerse(longOld, ['snow'], [], forgotten, undefined, [], sparseWithRelaxed)).toBe(longOld)
  })
})

describe('the mind, told how its lines missed', () => {
  // as the throat counts them: two syllables a word
  const measured = { ...fitting, measure: async (text: string) => 2 * text.split(/\s+/).length }

  it('is told which lines did not fit, how many syllables each had, and the most each may have', async () => {
    const long = verse(5, 'long')
    long[2] = 'quietly '.repeat(9).trim()
    answers = [long, verse(6, 'new')]
    asked = []
    expect(await writeVerse(old, ['snow'], [], forgotten, undefined, [], measured)).toBe(verse(6, 'new').join('\n'))
    expect(asked[0]).not.toContain('did not fit')
    expect(asked[1]).toContain('What you wrote last did not fit its bars: the third line has 18 syllables, and may have no more than 12.')
    expect(asked[1]!.split('did not fit')[1]).not.toContain('first line')
  })

  it('is told about the last try only, and nothing when the lines fit but the verse was refused for another reason', async () => {
    const long = verse(9, 'long')
    // a resting word sung twice: the verse is refused, but its lines fit
    const resting = verse(5, 'snow').map((line) => `snow ${line}`)
    answers = [long, resting, verse(6, 'new')]
    asked = []
    await writeVerse(old, ['snow'], ['snow'], forgotten, undefined, [], measured)
    expect(asked[1]).toContain('did not fit')
    expect(asked[2]).not.toContain('did not fit')
  })

  it('without a way to count, is asked again as before', async () => {
    answers = [verse(9, 'long'), verse(6, 'new')]
    asked = []
    await writeVerse(old, ['snow'], [], forgotten, undefined, [], fitting)
    expect(asked[1]).not.toContain('did not fit')
  })
})

describe('wordiness', () => {
  it('leaves every count as it always was at 0.5, and says nothing', () => {
    for (const target of [5, 7, 9, 10, 12]) expect(wordyCount({ target, most: target + 3 }, 0.5)).toEqual({ target, most: target + 3 })
    expect(wordinessWords(0.5)).toBeUndefined()
  })

  it('asks for fewer syllables toward 0, down to a sparse 2–3 syllable floor, and more toward 1, up to the most', () => {
    expect(wordyCount({ target: 10, most: 13 }, 0)).toEqual({ target: 3, most: 6 })
    expect(wordyCount({ target: 10, most: 13 }, 0.25)).toEqual({ target: 7, most: 11 })
    expect(wordyCount({ target: 10, most: 13 }, 1)).toEqual({ target: 13, most: 13 })
    expect(wordyCount({ target: 9, most: 12 }, 0)).toEqual({ target: 2, most: 5 })
    expect(wordyCount({ target: 4, most: 6 }, 0).target).toBe(2)
    for (let w = 0; w <= 1; w += 0.1) {
      const { target, most } = wordyCount({ target: 9, most: 12 }, w)
      expect(target).toBeGreaterThanOrEqual(2)
      expect(target).toBeLessThanOrEqual(12)
      expect(most).toBeGreaterThanOrEqual(target)
      expect(most).toBeLessThanOrEqual(12)
    }
  })

  it('tells the mind, at the far ends, in words', () => {
    expect(wordinessWords(0.08)).toContain('very few words')
    expect(wordinessWords(0.25)).toContain('few words')
    expect(wordinessWords(0.9)).toContain('as many words')
  })

  it('lowers minLineLength on sparse lines so 2–3 word lines are accepted', () => {
    expect(minLineLength([{ target: 3, most: 6 }])).toBe(4)
    expect(minLineLength([{ target: 6, most: 9 }])).toBe(7)
    expect(minLineLength([{ target: 9, most: 12 }])).toBe(10)
    expect(minLineLength(undefined)).toBe(16)
  })

  it('passes exact line counts (1, 2, 6, 8) to askVerse for writeExtraPart and never emits a hardcoded fallback sentence', async () => {
    const words = ['alpha', 'bravo', 'cedar', 'delta', 'ember', 'flint', 'glass', 'haven']
    for (const lines of [1, 2, 6, 8]) {
      const fresh = Array.from({ length: lines }, (_, i) => `Fresh copper signal glowing across ${words[i]}`)
      answers = [fresh]
      askedLines = []
      const got = await writeExtraPart(
        { name: `part-${lines}`, part: lines >= 6 ? 'flow' : 'spoken', lines, spoken: lines <= 2 },
        '',
        ['dripping cathedral'],
      )
      expect(askedLines).toEqual([lines])
      expect(got.split('\n')).toEqual(fresh)
      expect(got).not.toContain('holds its breath')
    }
  })
})
