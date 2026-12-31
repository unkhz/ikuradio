import { describe, expect, it } from 'bun:test'
import { band, chooseMusicianism, defaultMusicianismWeights, directSound, echoesMood, instructionFor, musicianisms, musicianismWeightsFromRecords, readMusicianisms } from './character.js'

describe('echoesMood', () => {
  const mood = ['romantic chamber music with violin and cello', 'gregorian chant']

  it('hears the Mood handed back as its own sound', () => {
    expect(echoesMood('romantic chamber music with violin and cello + gregorian chant', mood)).toBe(true)
    expect(echoesMood('', mood)).toBe(true)
  })

  it('lets a band through that the mind truly heard', () => {
    expect(echoesMood('medieval pipe organ and a lone, deep timpani roll', ['gregorian chant', 'death'])).toBe(false)
    expect(echoesMood('a cello drone under monks in a stone hall', mood)).toBe(false)
  })
})

describe('band', () => {
  it('ends on a whole word, not cut off', () => {
    expect(
      band('fuzzed-out wah-wah guitar licks, groovy basslines, and funky drum breaks interspersed with'),
    ).toBe('fuzzed-out wah-wah guitar licks, groovy basslines, and funky drum breaks')
    expect(
      band('dusty desert blues guitar and hand drums, with a melancholic violin and subtle, low-key c\u0e44'),
    ).toBe('dusty desert blues guitar and hand drums, with a melancholic violin and subtle, low-key')
  })

  it('lets go of a word the mind was cut off in', () => {
    expect(band('soft synth pads and a low c\u0e44')).toBe('soft synth pads and a low')
  })

  it('says no more than a musician would', () => {
    expect(band('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen').split(' ')).toHaveLength(14)
  })
})

describe('musicianisms', () => {
  it('supports band, imaginarium, concrete, direct, soloist, and chamber strategies', () => {
    expect([...musicianisms]).toEqual(['band', 'imaginarium', 'concrete', 'direct', 'soloist', 'chamber'])
  })

  it('builds direct MusicGen prompts directly from Mood descriptions', () => {
    expect(directSound(['8-bit chiptune', 'solstice bonfire'])).toBe('8-bit chiptune, solstice bonfire, instrumental')
    expect(directSound([])).toBe('instrumental')
  })

  it('tailors LLM instructions per musicianism without leaking band instructions into concrete or direct', () => {
    const bandInst = instructionFor(['aeolian'], undefined, 'band')
    const imagInst = instructionFor(['aeolian'], undefined, 'imaginarium')
    const concInst = instructionFor(['aeolian'], undefined, 'concrete')
    const dirInst = instructionFor(['aeolian'], undefined, 'direct')
    const soloInst = instructionFor(['aeolian'], undefined, 'soloist')
    const chamberInst = instructionFor(['aeolian'], undefined, 'chamber')
    expect(bandInst).toContain('sound of the band')
    expect(imagInst).toContain('no limits')
    expect(concInst).toContain('musique concrète')
    expect(concInst).toContain('Do not name conventional musical instruments')
    expect(soloInst).toContain('ONE single instrument only')
    expect(chamberInst).toContain('two to four instruments')
    expect(chamberInst).toContain('Do not include synthesizers')
    expect(dirInst).not.toContain('sound of the band')
    expect(dirInst).not.toContain('musique concrète')
    // bandGuidance must not override musique concrète's no-conventional-instruments rule
    const concGuided = instructionFor(['aeolian'], 'favouring bells, celesta, organ', 'concrete')
    expect(concGuided).not.toContain('bells, celesta, organ')
  })

  it('reads all active Musicianism arkku records with valid weights and prose', () => {
    const records = readMusicianisms()
    expect(records.map((r) => r.slug)).toEqual(['band', 'chamber', 'concrete', 'direct', 'imaginarium', 'soloist'])
    for (const r of records) {
      expect(r.state).toBe('active')
      expect(r.weight).toBeGreaterThan(0)
      expect(r.weight).toBeLessThanOrEqual(10)
      expect(r.title.length).toBeGreaterThan(2)
      expect(r.text.length).toBeGreaterThan(20)
    }
    expect(musicianismWeightsFromRecords()).toEqual(defaultMusicianismWeights)
  })

  it('deterministically chooses a musicianism strategy per Song according to weights', () => {
    expect(chooseMusicianism(4775)).toBe(chooseMusicianism('4775'))
    const counts = { band: 0, imaginarium: 0, concrete: 0, direct: 0, soloist: 0, chamber: 0 }
    for (let song = 1; song <= 1000; song++) {
      counts[chooseMusicianism(song, defaultMusicianismWeights)]++
    }
    expect(counts.band).toBeGreaterThan(280)
    expect(counts.imaginarium).toBeGreaterThan(170)
    expect(counts.chamber).toBeGreaterThan(100)
    expect(counts.direct).toBeGreaterThan(75)
    expect(counts.soloist).toBeGreaterThan(75)
    expect(counts.concrete).toBeGreaterThan(45)

    const jouluCounts = { band: 0, imaginarium: 0, concrete: 0, direct: 0, soloist: 0, chamber: 0 }
    for (let song = 1; song <= 400; song++) {
      jouluCounts[chooseMusicianism(song, { band: 65, imaginarium: 35, concrete: 0, direct: 0 })]++
    }
    expect(jouluCounts.band).toBeGreaterThan(200)
    expect(jouluCounts.imaginarium).toBeGreaterThan(100)
    expect(jouluCounts.concrete).toBe(0)
    expect(jouluCounts.direct).toBe(0)
    expect(jouluCounts.soloist).toBe(0)
    expect(jouluCounts.chamber).toBe(0)
    expect(chooseMusicianism(1, { band: 0, imaginarium: 0, concrete: 0, direct: 0 })).toBe('band')
  })
})
