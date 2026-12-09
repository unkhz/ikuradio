import { describe, expect, it } from 'bun:test'
import { firstMood } from 'mood'
import { defaults } from 'perspectives'
import { firstChoir } from 'vocals'
import { chooseSectionMotifs, chooseSectionPatterns, resolveInstances, type PerformedPart } from './resolve.js'

const baseIteration = (songNumber = '42', overrides?: Partial<ReturnType<typeof defaults>>) => ({
  mood: { ...firstMood, character: { ...firstMood.character, mode: 'ionian' as const, tempo: 112 } },
  choir: [...firstChoir],
  song: { number: songNumber, began: '1', lasts: 2, arrangement: 'the-song', musicianism: 'band' as const },
  settings: { ...defaults(3), ...overrides },
  perspectives: [],
})

const standardSongParts = (): PerformedPart[] => [
  { name: 'verse-1', type: 'verse', content: 'line one\nline two', index: 0 },
  { name: 'bridge-1', type: 'bridge', content: '', index: 1 },
  { name: 'chorus', type: 'chorus', content: 'chorus one\nchorus two', index: 2 },
  { name: 'bridge-2', type: 'bridge', content: '', index: 3 },
  { name: 'verse-2', type: 'verse', content: 'line three\nline four', index: 4 },
  { name: 'bridge-3', type: 'bridge', content: '', index: 5 },
  { name: 'chorus', type: 'chorus', content: 'chorus one\nchorus two', index: 6 },
  { name: 'bridge-4', type: 'bridge', content: '', index: 7 },
  { name: 'verse-3', type: 'verse', content: 'line five\nline six', index: 8 },
  { name: 'final-chorus', type: 'verse', content: 'final line', index: 9, ending: 'full' },
]

describe('resolveInstances (4-role composition model)', () => {
  it('evolves verses gently, lifts choruses across hearings, and contrasts chorus vs verse more drastically', () => {
    const it42 = baseIteration('42')
    it42.settings.melody.verse = { ...it42.settings.melody.verse, ceiling: 3, bounce: 0.35, leap: 0.35 }
    it42.settings.melody.chorus = { ...it42.settings.melody.chorus, ceiling: 1, bounce: 0.35, leap: 0.35 }

    const resolved = resolveInstances(it42, standardSongParts())
    const v1 = resolved[0]!
    const c1 = resolved[2]!
    const v2 = resolved[4]!
    const c2 = resolved[6]!
    const v3 = resolved[8]!
    const fin = resolved[9]!

    // Verses differ gently along the arc (opening register and energy gradually)
    expect(v1.melody.ceiling).toBeGreaterThan(v2.melody.ceiling)
    expect(v2.melody.ceiling).toBeGreaterThan(v3.melody.ceiling)
    expect(v1.melody.bounce!).toBeLessThan(v2.melody.bounce!)
    expect(v2.melody.bounce!).toBeLessThan(v3.melody.bounce!)

    // Choruses differ gently across hearings and get distinct scopes
    expect(c2.melody.bounce!).toBeGreaterThan(c1.melody.bounce!)
    expect(c2.melody.ceiling).toBeLessThan(c1.melody.ceiling)
    expect(c1.scope).not.toBe(c2.scope)

    // Between-part contrast (chorus vs verse) is strictly more drastic than within-type steps
    const verseStep = Math.abs(v2.melody.bounce! - v1.melody.bounce!)
    const chorusStep = Math.abs(c2.melody.bounce! - c1.melody.bounce!)
    const chorusVsVerse = Math.abs(c1.melody.bounce! - v2.melody.bounce!)
    expect(chorusVsVerse).toBeGreaterThan(verseStep * 2)
    expect(chorusVsVerse).toBeGreaterThan(chorusStep * 2)

    const verseCeilStep = Math.abs(v2.melody.ceiling - v1.melody.ceiling)
    const chorusVsVerseCeil = Math.abs(v2.melody.ceiling - c1.melody.ceiling)
    expect(chorusVsVerseCeil).toBeGreaterThan(verseCeilStep * 2)

    // Final-chorus settles halfway between chorus peak and verse calm
    expect(fin.melody.bounce!).toBeGreaterThan(v2.melody.bounce!)
    expect(fin.melody.bounce!).toBeLessThan(c1.melody.bounce!)
  })

  it('never repeats a cheesy cyclic pattern identically across both verse and chorus', () => {
    let sawPopChorus = 0
    let sawCyclicVerse = 0
    for (let n = 1; n <= 200; n++) {
      const pats = chooseSectionPatterns(String(n), 'ionian')
      if (pats.chorus !== 'free') {
        expect(pats.verse).not.toBe(pats.chorus)
        expect(pats.verse).not.toBe('pop-4')
      }
      if (pats.chorus === 'pop-4') sawPopChorus++
      if (pats.verse !== 'free') sawCyclicVerse++

      const mots = chooseSectionMotifs(String(n), pats)
      if (mots.chorus !== 'free') {
        expect(mots.verse).not.toBe(mots.chorus)
      }
    }
    expect(sawPopChorus).toBeGreaterThan(5)
    expect(sawCyclicVerse).toBeGreaterThan(10)
  })

  it('lets an Arrangement sculpt focused axes (hymn → fanfare → settle, drone → pop-4) while leaving unpinned axes to Song Tides', () => {
    const it99 = baseIteration('99')
    it99.settings.melody.verse = { ...it99.settings.melody.verse, swing: 0.62, bend: 0.77 }
    it99.settings.melody.chorus = { ...it99.settings.melody.chorus, swing: 0.62, bend: 0.77 }
    it99.settings.progression.verse = { ...it99.settings.progression.verse, voicing: 0.55 }
    it99.settings.progression.chorus = { ...it99.settings.progression.chorus, voicing: 0.55 }

    const parts: PerformedPart[] = [
      { name: 'verse-1', type: 'verse', content: 'hymn line', index: 0, parameters: { bounce: 0.08, pattern: 'drone' } },
      { name: 'bridge-1', type: 'bridge', content: '', index: 1 },
      { name: 'chorus', type: 'chorus', content: 'fanfare line', index: 2, parameters: { bounce: 0.88, pattern: 'pop-4', motif: 'abab' } },
      { name: 'outro', type: 'outro', content: 'settle line', index: 3, parameters: { bounce: 0.42, pattern: 'folk' } },
    ]
    const resolved = resolveInstances(it99, parts)

    expect(resolved[0]!.melody.bounce).toBe(0.08)
    expect(resolved[0]!.progression.pattern).toBe('drone')
    expect(resolved[1]!.progression.pattern).toBe('free')
    expect(resolved[2]!.melody.bounce).toBe(0.88)
    expect(resolved[2]!.progression.pattern).toBe('pop-4')
    expect(resolved[2]!.melody.motif).toBe('abab')
    expect(resolved[3]!.melody.bounce).toBe(0.42)
    expect(resolved[3]!.progression.pattern).toBe('folk')

    // Unpinned Song Tide axes flow cleanly through untouched
    expect(resolved[0]!.melody.swing).toBe(0.62)
    expect(resolved[0]!.melody.bend).toBe(0.77)
    expect(resolved[2]!.melody.swing).toBe(0.62)
    expect(resolved[2]!.melody.bend).toBe(0.77)
  })

  it('lets Facet / Perspective overrides win for unexpected drastic changes (chromatic verses, choir in verses)', () => {
    const it77 = baseIteration('77')
    it77.settings.progression.verse = {
      ...it77.settings.progression.verse,
      style: 'chromatic',
      chromatic: 'descent',
    }
    it77.settings.choir = { ...it77.settings.choir, verses: true }

    const parts: PerformedPart[] = [
      {
        name: 'verse-1',
        type: 'verse',
        content: 'dark descent',
        index: 0,
        parameters: { pattern: 'drone' },
        voice: { singers: 'solo' },
      },
      {
        name: 'chorus',
        type: 'chorus',
        content: 'open light',
        index: 1,
        parameters: { pattern: 'pop-4' },
      },
    ]

    const resolved = resolveInstances(it77, parts)
    // Role 4 (chromatic Perspective) overrides Arrangement's cyclic pattern on verse
    expect(resolved[0]!.progression.style).toBe('chromatic')
    expect(resolved[0]!.progression.pattern).toBe('free')
    // Role 4 (choir-in-the-verses Perspective) overrides block soloing on verse
    expect(resolved[0]!.singers.length).toBe(it77.choir.length)
    // Untouched chorus keeps its Arrangement pattern
    expect(resolved[1]!.progression.pattern).toBe('pop-4')
  })
})
