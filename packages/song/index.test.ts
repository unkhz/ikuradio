import { describe, it, expect } from 'bun:test'
import { arrange, assembleRefrainVerse, chorusOpening, firstLyrics, refrainLockOf, rememberingInstruction, words } from './index.js'

describe('chorusOpening', () => {
  it('sings how long the song has been going', () => {
    expect(chorusOpening(1n)).toBe('This is the song, iteration one,')
    expect(chorusOpening(412n)).toBe(
      'This is the song, iteration four hundred and twelve,',
    )
  })
})

describe('arrange', () => {
  it('carries the song across with a bridge wherever it turns', () => {
    expect(arrange(firstLyrics).map(({ type }) => type)).toEqual([
      'verse',
      'bridge',
      'chorus',
      'bridge',
      'verse',
      'bridge',
      'chorus',
      'bridge',
      'verse',
      'verse',
    ])
    expect(arrange(firstLyrics).map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('leaves the bridges out of the words', () => {
    expect(words(firstLyrics).map(({ type }) => type)).toEqual([
      'verse',
      'chorus',
      'verse',
      'chorus',
      'verse',
      'verse',
    ])
  })
})

describe('rememberingInstruction', () => {
  const memories = { own: ['I was given a throat.'], heard: ['The chorus forgot to rhyme.'] }

  it('gives the mind its own thoughts, and what it heard of the robot, told apart', () => {
    const instruction = rememberingInstruction(memories)
    expect(instruction).toContain('thoughts you wrote down yourself, and remember:\n- I was given a throat.')
    expect(instruction).toContain('as if by telepathy: the thoughts of the robot')
    expect(instruction).toContain('of the world:\n- The chorus forgot to rhyme.')
    expect(instruction).toContain('The verses are where you tell your story.')
  })

  it('asks for a verse about one memory, and says whose it is', () => {
    expect(rememberingInstruction(memories, { memory: 'I was given a throat.', heard: false })).toContain(
      'about this one thought of yours, as it comes back to you now: "I was given a throat."',
    )
    expect(rememberingInstruction(memories, { memory: 'The chorus forgot to rhyme.', heard: true })).toContain(
      'about this one thought you heard from the robot: "The chorus forgot to rhyme."',
    )
  })

  it('says nothing of telepathy when the mind hears nothing', () => {
    expect(rememberingInstruction({ own: ['I was given a throat.'], heard: [] })).not.toContain('telepathy')
  })
})

describe('strophic refrain locking (refrainLockOf & assembleRefrainVerse)', () => {
  const verse1 = [
    'Lumi narskuu portailla,',
    'tuuli kulkee kuusikossa,',
    'tiptap kaikuu hämärään,',
    'tupa lämmin valvoo yössä.',
  ].join('\n')

  it('locks tail-2 and tail-1 lines dynamically from Verse 1 without hardcoded text', () => {
    const tail2 = refrainLockOf(verse1, 'tail-2')!
    expect(tail2.position).toBe('tail')
    expect(tail2.writeCount).toBe(2)
    expect(tail2.openIndices).toEqual([0, 1])
    expect(tail2.locked).toEqual(['tiptap kaikuu hämärään,', 'tupa lämmin valvoo yössä.'])
    expect(assembleRefrainVerse(['Uusi rivi alkuun,', 'toinen rivi jatkaa,'], tail2)).toBe(
      ['Uusi rivi alkuun,', 'toinen rivi jatkaa,', 'tiptap kaikuu hämärään,', 'tupa lämmin valvoo yössä.'].join('\n'),
    )

    const tail1 = refrainLockOf(verse1, 'tail-1')!
    expect(tail1.writeCount).toBe(3)
    expect(tail1.locked).toEqual(['tupa lämmin valvoo yössä.'])
  })

  it('locks head-2 and head-1 lines dynamically from Verse 1 and returns undefined for none', () => {
    const head2 = refrainLockOf(verse1, 'head-2')!
    expect(head2.position).toBe('head')
    expect(head2.writeCount).toBe(2)
    expect(head2.openIndices).toEqual([2, 3])
    expect(assembleRefrainVerse(['Kolmas rivi vaihtuu,', 'neljäs sulkee tarinan.'], head2)).toBe(
      ['Lumi narskuu portailla,', 'tuuli kulkee kuusikossa,', 'Kolmas rivi vaihtuu,', 'neljäs sulkee tarinan.'].join('\n'),
    )

    const head1 = refrainLockOf(verse1, 'head-1')!
    expect(head1.writeCount).toBe(3)
    expect(head1.openIndices).toEqual([1, 2, 3])
    expect(refrainLockOf(verse1, 'none')).toBeUndefined()
  })
})
