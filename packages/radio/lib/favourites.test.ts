import { describe, expect, it } from 'bun:test'
import scientist from '../../../critic/scientist.json' with { type: 'json' }
import { favouriteSongs, inTurn, memoriesOf } from './favourites.js'

describe('favouriteSongs', () => {
  it('names each Song once, verse before chorus before bridge, a section as its Song', () => {
    const critic = { favorites: { chorus: [7, '45:3'], bridge: ['1', 7], verse: [45, 'nonsense', '9:2'] } }
    expect(favouriteSongs(critic)).toEqual(['45', '9', '7', '1'])
  })

  it('includes additional favorite parts and memories qualifications, deduplicated', () => {
    const critic = {
      favorites: {
        chorus: [7],
        spoken: [2346],
        outro: [2437, 4721],
        interlude: [2664],
      },
      memories: {
        simularity_appeared: [6777],
        no_one_cared: [12345, 7, 'nonsense', '88:2'],
      },
    }
    expect(favouriteSongs(critic)).toEqual(['7', '2346', '2437', '4721', '2664', '6777', '12345', '88'])
  })

  it('supports a critic file containing only memories', () => {
    expect(favouriteSongs({ memories: { no_one_cared: [12345] } })).toEqual(['12345'])
  })

  it('names nothing from a file that names nothing', () => {
    expect(favouriteSongs(undefined)).toEqual([])
    expect(favouriteSongs({ favorites: { verse: 'one' as unknown as number[] }, memories: { x: null as unknown as number[] } })).toEqual([])
  })

  it('includes every valid Song from critic/scientist.json across favorites and memories', () => {
    const listed = favouriteSongs(scientist)
    const allFavs = Object.values(scientist.favorites ?? {}).flat()
    const allMems = Object.values(scientist.memories ?? {}).flat()
    for (const entry of [...allFavs, ...allMems]) {
      const id = String(entry).trim().split(':')[0]!
      expect(listed).toContain(id)
    }
  })
})

describe('memoriesOf', () => {
  it('returns normalized deduplicated song IDs per qualification and skips unreadable entries', () => {
    const critic = {
      memories: {
        no_one_cared: [12345, '12345:2', 'bad'],
        simularity_appeared: [6777],
        empty: ['nope'],
      },
    }
    expect(memoriesOf(critic)).toEqual({
      no_one_cared: ['12345'],
      simularity_appeared: ['6777'],
    })
    expect(memoriesOf(undefined)).toEqual({})
  })
})

describe('inTurn', () => {
  it('begins after the last encore and comes round to it again', () => {
    expect(inTurn(['45', '9', '7'], '9')).toEqual(['7', '45', '9'])
    expect(inTurn(['45', '9', '7'], '7')).toEqual(['45', '9', '7'])
  })
  it('begins at the first with no last, or one that is no longer a favourite', () => {
    expect(inTurn(['45', '9'], undefined)).toEqual(['45', '9'])
    expect(inTurn(['45', '9'], '3')).toEqual(['45', '9'])
  })
})
