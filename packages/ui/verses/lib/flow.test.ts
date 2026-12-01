import { describe, expect, test } from 'bun:test'
import { flow, needsComma, type Measured } from './flow.js'

// A make-believe page set in letters one unit wide, broken at spaces only
function measured(text: string): Measured {
  const wrap = (source: string, first: number, width: number) => {
    const words = source.split(' ')
    let count = 1
    let row = 0
    let room = first
    for (const word of words) {
      const wanted = row === 0 ? word.length : row + 1 + word.length
      if (wanted <= room || (row === 0 && room === width)) row = wanted
      else {
        count++
        row = word.length
        room = width
      }
    }
    return { count, last: row }
  }
  const firstWord = text.split(' ')[0]!.length
  return {
    firstWord,
    rows(first, width, runOn = false) {
      return wrap(runOn && needsComma(text) ? `${text.trimEnd()},` : text, first, width)
    },
  }
}
const set = (lines: string[], width: number, gap = 2) => flow(lines.map(measured), width, gap)

describe('flow', () => {
  test('lines that fit are rows of their own', () => {
    expect(set(['one two', 'three four', 'five six', 'seven'], 20)).toEqual([true, true, true, true])
  })

  test('the line after one that wraps runs on after its short last row', () => {
    // "aaaa bbbb cccc" at 10 wraps to "aaaa bbbb" / "cccc,"; "dd" runs on after "cccc,", in the 3 left after the gap
    expect(set(['aaaa bbbb cccc', 'dd', 'ff'], 10)).toEqual([false, true, true])
  })

  test('a line running on that wraps again keeps running on', () => {
    expect(set(['aaaa bbbb cccc', 'dd ee ff gg', 'hh'], 10)).toEqual([false, false, true])
  })

  test('where the next first word does not fit after the gap, the line begins its own row', () => {
    // "aaaa bbbb ccccccc" leaves a last row of 8 with comma; "dddd" would need 8 + 2 + 4 > 10
    expect(set(['aaaa bbbb ccccccc', 'dddd', 'ee'], 10)).toEqual([false, true, true])
  })

  test('an added comma on a run-on line is accounted for in the remaining room', () => {
    // "aaaa bbbb cccc" at 10 leaves "cccc," (5) + gap 1 + "eeee" (4) = 10 -> fits on same row -> breaks[1] = true
    // "aaaa bbbb ccccc" at 10 leaves "ccccc," (6) + gap 1 + "eeee" (4) = 11 -> wraps -> breaks[1] = true on own row
    // "aaaa bbbb ccccc" + "eeee ffff" at 10 with gap 1: without comma 5+1+4=10 so "eeee" fits on row 2 and "ffff" wraps (breaks[1]=false);
    // with comma 6+1+4=11 so "eeee ffff" starts on row 3 and fits in 1 row (breaks[1]=true)!
    expect(set(['aaaa bbbb ccccc', 'eeee ffff', 'gg'], 10, 1)).toEqual([false, true, true])
    // Whereas if the first line already ends with a comma, no extra comma is added: "aaaa bbbb cccc," is 5 + 1 + 4 = 10 -> "eeee" fits on row 2, "ffff" wraps
    expect(set(['aaaa bbbb cccc,', 'eeee ffff', 'gg'], 10, 1)).toEqual([false, false, true])
  })

  test('the last line always ends its row', () => {
    expect(set(['aaaa bbbb cccc'], 10)).toEqual([true])
    expect(set([], 10)).toEqual([])
  })
})

describe('needsComma', () => {
  test('adds a comma when a line has no ending delimiter', () => {
    expect(needsComma('Hiljainen tuuli heiluttaa oksaa')).toBe(true)
    expect(needsComma('Joulu lähestyy, avaan, uudeksi')).toBe(true)
    expect(needsComma("Keep on walkin'")).toBe(true)
    expect(needsComma('She said "stay"')).toBe(true)
  })

  test('skips adding a comma when a line already ends with a delimiter or is empty', () => {
    expect(needsComma('Kynttilän liekki nousee korkealle,')).toBe(false)
    expect(needsComma('kellot kutsuvat yöhön valkeaan.')).toBe(false)
    expect(needsComma('Avataan luukku!')).toBe(false)
    expect(needsComma('Kuka siellä?')).toBe(false)
    expect(needsComma('Hiljaa;')).toBe(false)
    expect(needsComma('Kuuntele:')).toBe(false)
    expect(needsComma('Yö saapuu…')).toBe(false)
    expect(needsComma('Talvi —')).toBe(false)
    expect(needsComma('She said "stay."')).toBe(false)
    expect(needsComma('')).toBe(false)
    expect(needsComma('   ')).toBe(false)
  })
})
