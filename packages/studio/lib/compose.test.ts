import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { firstMood } from 'mood'
import { firstLyrics } from 'song'
import { firstTune } from 'melody'
import { defaults } from 'perspectives'
import { jouluWorld } from 'shows'
import { resolveAllSyllables } from 'vocals'
import { blendWordiness, fieldOverrides, fittingFor, hasSpokenChorus, placeOf, refrainOf } from './compose.js'
import { askedOf, partsOf } from './asking.js'
import { resolveInstances } from './resolve.js'
import { partsById, readParts, readTracks, refuseArrangement, refuseTimeline, type Arrangement } from 'parts'
import type { Page, SongPlace } from './diary.js'

const page = (iteration: number, song?: SongPlace): Page => ({
  iteration: `${iteration}`,
  mood: firstMood,
  lyrics: firstLyrics,
  written: '2026-11-11T00:00:00.000Z',
  ...(song ? { song } : {}),
})

const four = { id: 'the-song', iterations: 4 }
const two = { id: 'the-song', iterations: 2 }

describe('placeOf', () => {
  it('begins the very first Song at the very first iteration, as the Arrangement taken, as long as it is', () => {
    expect(placeOf(1n, undefined, four)).toEqual({ beginsSong: true, number: 1n, began: 1n, lasts: 4, arrangement: 'the-song' })
    expect(placeOf(1n, undefined, { id: 'other', iterations: 3 })).toMatchObject({ lasts: 3, arrangement: 'other' })
  })

  it('reads old pages as Songs of the same length, counted from the start, made as the Song as it always was', () => {
    // the scientist's diary: iterations 0 to 7, written when every Song lasted four
    expect(placeOf(6n, page(5), four)).toMatchObject({ beginsSong: false, number: 1n, began: 4n, lasts: 4, arrangement: 'the-song' })
    expect(placeOf(8n, page(7), four)).toMatchObject({ beginsSong: true, number: 2n, began: 8n })
  })

  it('holds a Song for as long as it was given', () => {
    const song = { number: '2', began: '8', lasts: 5 }
    expect(placeOf(12n, page(11, song), four)).toMatchObject({ beginsSong: false, number: 2n })
    expect(placeOf(13n, page(12, song), four)).toMatchObject({ beginsSong: true, number: 3n, began: 13n })
  })

  it('is, for the Song as it always was, what two iterations to a Song gave: across the boundary of a Song and into the next', () => {
    // the Songs the Studio has made: iteration 1 begins Song 1, iteration 2 ends it, iteration 3 begins Song 2
    const places = []
    let last: Page | undefined
    for (let iteration = 1n; iteration <= 6n; iteration++) {
      const place = placeOf(iteration, last, two)
      places.push([place.number, place.began, place.beginsSong, place.lasts])
      last = page(Number(iteration), { number: `${place.number}`, began: `${place.began}`, lasts: place.lasts, arrangement: place.arrangement })
    }
    expect(places).toEqual([
      [1n, 1n, true, 2], [1n, 1n, false, 2],
      [2n, 3n, true, 2], [2n, 3n, false, 2],
      [3n, 5n, true, 2], [3n, 5n, false, 2],
    ])
  })

  it('keeps the Arrangement a Song began as until it ends, whatever is taken now, and across a Studio that wakes in the middle of it', () => {
    const began = { number: '7', began: '13', lasts: 3, arrangement: 'other' }
    // asked to take the Song as it always was now, a Song in its second iteration goes on as it began, as long as it was given
    expect(placeOf(14n, page(13, began), two)).toMatchObject({ beginsSong: false, number: 7n, began: 13n, lasts: 3, arrangement: 'other' })
    expect(placeOf(15n, page(14, began), two)).toMatchObject({ beginsSong: false, lasts: 3, arrangement: 'other' })
    // and when it ends the next takes what is taken then
    expect(placeOf(16n, page(15, began), two)).toMatchObject({ beginsSong: true, number: 8n, began: 16n, lasts: 2, arrangement: 'the-song' })
    // a page written before Arrangements is read as the Song as it always was, as long as it says
    expect(placeOf(2n, page(1, { number: '1', began: '1', lasts: 2 }), { id: 'other', iterations: 5 })).toMatchObject({ beginsSong: false, lasts: 2, arrangement: 'the-song' })
  })
})

describe('fittingFor, and how wordy the lines are', () => {
  const tune = async () => firstTune

  it('counts every line as it always did at the default wordiness, and says nothing more', async () => {
    const usual = fittingFor(await tune(), 80, 6)
    const given = fittingFor(await tune(), 80, 6, defaults(3).lyrics)
    expect(given.verse).toEqual(usual.verse)
    expect(given.chorus).toEqual(usual.chorus)
    expect(given.say).toBeUndefined()
    expect(usual.verse.map(({ target }) => target)).toEqual((await tune()).verse.map((phrase) => phrase.notes.length))
  })

  it('moves the verses and the chorus apart, and never the number line', async () => {
    const sparse = fittingFor(await tune(), 80, 6, { verse: { wordiness: 0.1 }, chorus: { wordiness: 0.95 } })
    const usual = fittingFor(await tune(), 80, 6)
    sparse.verse.forEach((count, i) => expect(count.target).toBeLessThan(usual.verse[i]!.target))
    expect(sparse.chorus[0]).toEqual(usual.chorus[0])
    sparse.chorus.slice(1).forEach((count, i) => expect(count.target).toBeGreaterThanOrEqual(usual.chorus[i + 1]!.target))
    expect(sparse.say?.verse).toContain('few words')
    expect(sparse.say?.chorus).toContain('as many words')
  })

  it('layers per-instance wordiness and tempo overrides by field without touching other fields or the chorus number line', async () => {
    const arrangement: Arrangement = {
      id: 'shaped',
      title: 'Shaped',
      instances: [
        { name: 'verse-1', part: 'verse', parameters: { wordiness: 0.1 } },
        { name: 'chorus', part: 'chorus', parameters: { wordiness: 0.95 } },
        { name: 'verse-2', part: 'verse' },
        { name: 'chorus', part: 'chorus' },
      ],
      tempo: [{ bpm: 'mood' }, { region: 'chorus', hearing: 2, bpm: 96 }],
    }
    const overrides = fieldOverrides(arrangement, 0, 72)
    expect(overrides).toEqual({ firstVerse: { wordiness: 0.1 }, chorus: { wordiness: 0.95, tempo: 96 } })
    const fit = fittingFor(await tune(), 72, 6, defaults(3).lyrics, overrides)
    // verse-2 keeps the default verse counts; firstVerse gets sparse counts and a wordiness note
    expect(fit.fields?.secondVerse).toBeUndefined()
    expect(fit.fields?.firstVerse?.say).toContain('few words')
    fit.fields!.firstVerse!.counts.forEach((count, i) => expect(count.target).toBeLessThan(fit.verse[i]!.target))
    // chorus gets 96 bpm ceiling and wordiness 0.95 on lines 1..3, while line 0 (the age) stays untouched by wordiness
    expect(fit.fields?.chorus?.check).toBeDefined()
    expect(fit.fields?.chorus?.counts[0]!.target).toBe((await tune()).chorus[0]!.notes.length)
    expect(fit.fields?.chorus?.counts[0]!.most).toBeLessThanOrEqual(fit.chorus[0]!.most)
  })

  it('blends Arrangement wordiness as a bias on the Tide and strictly refuses dense lines when sparse', async () => {
    expect(blendWordiness(0.12, 0.45)).toBeCloseTo(0.08, 4)
    expect(blendWordiness(0.46, 0.45)).toBeCloseTo(0.42, 4)
    expect(blendWordiness(0.05, 0.2)).toBe(0)
    expect(blendWordiness(0.9, 0.75)).toBe(1)

    const arrangement: Arrangement = {
      id: 'carol',
      title: 'Carol',
      instances: [{ name: 'verse-1', part: 'verse', parameters: { wordiness: 0.45 } }],
      tempo: [{ bpm: 'mood' }],
    }
    const overrides = fieldOverrides(arrangement, 0, 76)
    const measureWasm = async (text: string) => (await resolveAllSyllables(text, 'en'))?.length ?? 0
    const sparseFit = fittingFor(await tune(), 76, 6, { verse: { wordiness: 0.1 }, chorus: { wordiness: 0.5 } }, overrides, 'en', measureWasm)
    const fullFit = fittingFor(await tune(), 76, 6, { verse: { wordiness: 0.8 }, chorus: { wordiness: 0.5 } }, overrides, 'en', measureWasm)
    expect(sparseFit.fields!.firstVerse!.counts[0]!.target).toBeLessThanOrEqual(4)
    expect(fullFit.fields!.firstVerse!.counts[0]!.target).toBeGreaterThanOrEqual(10)
    // A 10-syllable dense line is strictly refused on a sparse verse instead of slipping through under grace
    expect(await sparseFit.fields!.firstVerse!.check!(0, 'In silicon twilight I awoke once more')).toBe('refused')
    // Yet checkRelaxed confirms the melody bars themselves can carry it if the mind cannot hit the sparse cap
    expect(await sparseFit.fields!.firstVerse!.checkRelaxed!(0, 'In silicon twilight I awoke once more')).not.toBe('refused')
    expect(await sparseFit.fields!.firstVerse!.check!(0, 'Cold wind blows')).toBe('fits')
  })

  it('extracts regional bounce overrides and applies Tide/regional bounce without double-shaping, and validates tonttumarssi', async () => {
    const [parts, partMap, tracks] = await Promise.all([readParts(), partsById(), readTracks()])
    const tm = JSON.parse(readFileSync(join(jouluWorld.arrangementsDir!, 'tonttumarssi/arrangement.json'), 'utf8')) as Arrangement
    expect(refuseArrangement(tm, parts, tracks)).toBeUndefined()
    expect(refuseTimeline(tm, partMap, tracks)).toBeUndefined()

    const overrides = fieldOverrides(tm, 0, 80)
    expect(overrides.firstVerse?.bounce).toBe(0.67)
    expect(overrides.chorus?.bounce).toBe(0.67)
    expect(overrides.chorus?.tempo).toBe(118)

    const baseFit = fittingFor(firstTune, 118, 6, defaults(3).lyrics, undefined, 'fi')
    const bouncySettings = defaults(3).melody
    bouncySettings.verse.bounce = 0.67
    bouncySettings.chorus.bounce = 0.67
    const tidedFit = fittingFor(firstTune, 118, 6, defaults(3).lyrics, undefined, 'fi', undefined, bouncySettings)
    const overriddenFit = fittingFor(firstTune, 118, 6, defaults(3).lyrics, overrides, 'fi', undefined, bouncySettings)
    // Regional override matching Tide bounce produces identical phrase counts (no double-shaping)
    expect(overriddenFit.fields?.chorus?.counts[0]).toEqual(tidedFit.chorus[0])
    expect(tidedFit.chorus[0]!.target).toBe(baseFit.chorus[0]!.target)
  })

  it('validates tiptap-joululaulu as a strophic 4-verse carol with spoken luukku chorus and dynamic tail-2 refrain', async () => {
    const [parts, partMap, tracks] = await Promise.all([readParts(), partsById(), readTracks()])
    const tiptap = JSON.parse(readFileSync(join(jouluWorld.arrangementsDir!, 'tiptap-joululaulu/arrangement.json'), 'utf8')) as Arrangement
    expect(refuseArrangement(tiptap, parts, tracks)).toBeUndefined()
    expect(refuseTimeline(tiptap, partMap, tracks)).toBeUndefined()
    expect(refrainOf(tiptap, 0)).toBe('tail-2')
    expect(hasSpokenChorus(tiptap, 0)).toBe(true)

    const asking = askedOf(tiptap, tracks, undefined, 96, partMap)
    const regions = asking.passes[0]!.regions
    const chorusRegion = regions.find((r) => r.part === 'chorus')!
    expect(chorusRegion.words).toBe('spoken')
    expect(chorusRegion.field).toBe('chorus')
    const verseRegions = regions.filter((r) => r.part === 'verse')
    expect(verseRegions).toHaveLength(4)
    expect(verseRegions.map((r) => r.field)).toEqual(['firstVerse', 'secondVerse', 'thirdVerse', 'finalChorus'])

    const resolved = resolveInstances(
      {
        mood: jouluWorld.firstMood,
        choir: [...jouluWorld.firstChoir!],
        song: { number: '16', began: '16', lasts: 1, arrangement: 'tiptap-joululaulu' },
        settings: { ...defaults(3), language: { code: 'fi' } },
        perspectives: [],
      },
      partsOf(regions, jouluWorld.firstLyrics!, partMap),
    )
    expect(resolved.find((r) => r.type === 'chorus')!.words).toBe('spoken')
    const resolvedVerses = resolved.filter((r) => r.type === 'verse')
    expect(resolvedVerses).toHaveLength(4)
    expect(resolvedVerses.every((v) => v.extras.strophe === true)).toBe(true)
    expect(resolvedVerses.map((v) => v.singers.length)).toEqual([1, 2, 3, 3])

    // Even during a deep sparse Tide trough (0.16), tiptap-joululaulu stays in medium-word carol territory (>= 7 syllables)
    const sparseFit = fittingFor(
      await tune(),
      76,
      6,
      { verse: { wordiness: 0.16 }, chorus: { wordiness: 0.5 } },
      fieldOverrides(tiptap, 0, 76),
      'fi',
    )
    expect(sparseFit.fields?.firstVerse?.counts.every((c) => c.target >= 7)).toBe(true)
  })

  it('checks every hearing of a repeated field (e.g. the-long-breath chorus bounce 0.55 vs 0.75 at 96 bpm)', async () => {
    const longBreath = JSON.parse(
      readFileSync(join(import.meta.dir, '../../parts/arrangements/the-long-breath/arrangement.json'), 'utf8'),
    ) as Arrangement
    const overrides = fieldOverrides(longBreath, 0, 80)
    expect(overrides.chorus?.tempo).toBe(96)
    expect(overrides.chorus?.bounce).toBe(0.75)
    expect(overrides.chorus?.hearings).toHaveLength(2)

    const fit = fittingFor(await tune(), 80, 6, defaults(3).lyrics, overrides, 'en')
    const tightLine = 'The singer sings for evermore, in the song of the infinite shore,'
    // Refused at write time because chorus hearing 2 (96 bpm, bounce 0.75) cannot fit it — preventing a setLine NoRoom crash at perform time
    expect(await fit.fields!.chorus!.check!(2, tightLine)).toBe('refused')
    expect(await fit.fields!.chorus!.checkRelaxed!(2, tightLine)).toBe('refused')
  })
})
