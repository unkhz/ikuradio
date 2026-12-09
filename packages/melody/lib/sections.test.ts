import { describe, expect, it } from 'bun:test'
import {
  breatheSparse,
  keyFor,
  realizeLine,
  roaming,
  traditional,
  writeSections,
  wrongness,
  type Fitted,
  type PhonemeSyllable,
  type Score,
  type Unwritten,
} from '../index.js'

const bpm = 84
const makeLine = (beats: number[], stresses: number[]): Fitted => ({
  score: { bpm, lyrics: '', notes: [...beats.map((b): [number, number] => [60, b]), [0, 2]] },
  words: stresses.map((s) => ({ stresses: [s] })),
})
const sampleLines: Fitted[] = [
  makeLine([1, 0.5, 0.5, 1, 1, 2], [1, 0, 0, 1, 0, 1]),
  makeLine([0.5, 0.5, 1, 0.5, 0.5, 1, 2], [0, 0, 1, 0, 0, 1, 1]),
  makeLine([1, 1, 0.5, 0.5, 1, 2], [1, 0, 0, 0, 1, 1]),
  makeLine([0.5, 0.5, 1, 1, 1, 2], [0, 0, 1, 0, 1, 1]),
]

const sectionWith = (
  progression: Unwritten['progression'],
  melody: Unwritten['melody'],
): Unwritten => ({
  name: 'part:0',
  ending: 'half',
  progression,
  melody,
  lines: sampleLines.map((fitted, index) => ({ key: `part:${index}:line-${index}`, index, fitted })),
})

describe('core coupled base+edit sampling in writeSections and realizeLine', () => {
  const lead = { key: keyFor('female', 'aeolian'), body: 'female' as const }

  it('keeps guide chords identical when melody parameters change and keeps bass roots steady when grounding rises', () => {
    const base = writeSections({
      sections: [sectionWith({ ...roaming }, { ceiling: 2, span: 0, travel: 0, leap: 0, repeat: 0 })],
      iteration: 7n,
      mode: 'aeolian',
      bpm,
      lead,
      sprinkle: 1,
      pull: 1,
    })
    const leapy = writeSections({
      sections: [sectionWith({ ...roaming }, { ceiling: 2, span: 0, travel: 0, leap: 0.75, repeat: 0 })],
      iteration: 7n,
      mode: 'aeolian',
      bpm,
      lead,
      sprinkle: 1,
      pull: 1,
    })
    const grounded = writeSections({
      sections: [sectionWith({ ...roaming, grounding: 0.95 }, { ceiling: 2, span: 0, travel: 0, leap: 0, repeat: 0 })],
      iteration: 7n,
      mode: 'aeolian',
      bpm,
      lead,
      sprinkle: 1,
      pull: 1,
    })
    const baseGuide = base.get('part:0:line-0')!.guide
    const leapyGuide = leapy.get('part:0:line-0')!.guide
    const groundedGuide = grounded.get('part:0:line-0')!.guide

    // Melody edits never disturb the guide
    expect(leapyGuide).toEqual(baseGuide)
    // Grounding isolates counterpoint from chordPath, keeping every chord root identical
    expect(groundedGuide.chords.map((c) => c.root)).toEqual(baseGuide.chords.map((c) => c.root))
  })

  it('preserves high note stability under small coupled parameter nudges without any artificial anchor penalty', () => {
    const a = writeSections({
      sections: [sectionWith({ ...roaming, pattern: 'pop-4', chordPace: 0.5 }, { ceiling: 2, span: 0, travel: 0, leap: 0.2 })],
      iteration: 12n,
      mode: 'ionian',
      bpm: 100,
      lead: { key: keyFor('female', 'ionian'), body: 'female' },
      sprinkle: 1,
      pull: 1,
    })
    const b = writeSections({
      sections: [sectionWith({ ...roaming, pattern: 'pop-4', chordPace: 0.5 }, { ceiling: 2, span: 0, travel: 0, leap: 0.25 })],
      iteration: 12n,
      mode: 'ionian',
      bpm: 100,
      lead: { key: keyFor('female', 'ionian'), body: 'female' },
      sprinkle: 1,
      pull: 1,
    })
    let same = 0
    let total = 0
    for (const [key, wa] of a) {
      const pa = wa.midi ?? wa.degrees
      const pb = b.get(key)!.midi ?? b.get(key)!.degrees
      for (let i = 0; i < pa.length; i++) {
        total++
        if (pa[i] === pb[i]) same++
      }
    }
    expect(same / total).toBeGreaterThan(0.75)
  })

  it('realizeLine applies written pitches, melismas, swing, and choir harmonization in one shared pass', () => {
    const sparse: Score = breatheSparse(
      { bpm: 80, lyrics: 'Cold, still night', notes: [[60, 2], [60, 2], [60, 2], [0, 2]] },
      [{ stresses: [1], comma: true }, { stresses: [1] }, { stresses: [1] }],
    )
    const written = writeSections({
      sections: [
        {
          name: 'part:0',
          ending: 'full',
          progression: { ...roaming, pattern: 'pop-4', chordPace: 0.5 },
          melody: { ceiling: 2, span: 0, travel: 0, bend: 0.5, swing: 0.6 },
          lines: [{ key: 'part:0:sparse', index: 0, fitted: { score: sparse, words: [{ stresses: [1], comma: true }, { stresses: [1] }, { stresses: [1] }] } }],
        },
      ],
      iteration: 5n,
      mode: 'ionian',
      bpm: 80,
      lead: { key: keyFor('female', 'ionian'), body: 'female' },
      sprinkle: 1,
      pull: 1,
    }).get('part:0:sparse')!

    const syls: PhonemeSyllable[] = [0, 1, 2].map((i) => ({
      text: 'aa',
      onset: [],
      nucleus: { ipa: 'ɑ', stress: 1 },
      coda: [],
      wordEnd: true,
      phraseEnd: i === 2,
    }))
    const realized = realizeLine({
      tuned: sparse,
      written,
      mode: 'ionian',
      sectionBpm: 80,
      leadBody: 'female',
      harmonyVoices: [
        { body: 'child', harmony: -2 },
        { body: 'male', harmony: -4 },
      ],
      harmony: { ...traditional },
      harmonyRandom: wrongness('realize:harmony:1'),
      swing: 0.6,
      rate: 6,
      melisma: {
        syllables: syls,
        appetite: 0.9,
        style: 'warm_swell',
        random: wrongness('realize:melisma:1'),
      },
    })

    expect(realized.scores).toHaveLength(3)
    expect(realized.lead.notes.reduce((s, [, b]) => s + b, 0)).toBeCloseTo(8, 3)
    expect(realized.lead.syllables?.some((s) => s.melisma)).toBe(true)
    if (realized.lead.inflections) {
      expect(realized.lead.inflections).toHaveLength(realized.lead.notes.length)
    }
  })

  it('shares the exact harmonic guide and recognizable melody contour across strophic verses with different syllable counts', () => {
    const v1Line = (n: number): Score => ({
      bpm: 96,
      lyrics: Array.from({ length: n }, () => 'la').join(' '),
      notes: [...Array.from({ length: n }, (): [number, number] => [60, 1]), [0, 1]],
    })
    const written = writeSections({
      sections: [
        {
          name: 'verse:0',
          ending: 'half',
          strophe: 'verse',
          progression: { ...roaming, pattern: 'folk', chordPace: 0.5 },
          melody: { ceiling: 2, span: 0, travel: 0, bounce: 0.5, leap: 0.5, motif: 'aabb' },
          lines: [
            { key: 'v1:0', index: 0, fitted: { score: v1Line(8) } },
            { key: 'v1:1', index: 1, fitted: { score: v1Line(8) } },
            { key: 'v1:2', index: 2, fitted: { score: v1Line(7) } },
            { key: 'v1:3', index: 3, fitted: { score: v1Line(7) } },
          ],
        },
        {
          name: 'verse:1',
          ending: 'half',
          strophe: 'verse',
          progression: { ...roaming, pattern: 'folk', chordPace: 0.5 },
          melody: { ceiling: 2, span: 0, travel: 0, bounce: 0.5, leap: 0.5, motif: 'aabb' },
          lines: [
            { key: 'v2:0', index: 0, fitted: { score: v1Line(9) } },
            { key: 'v2:1', index: 1, fitted: { score: v1Line(7) } },
            { key: 'v2:2', index: 2, fitted: { score: v1Line(7) } },
            { key: 'v2:3', index: 3, fitted: { score: v1Line(7) } },
          ],
        },
      ],
      iteration: 16n,
      mode: 'ionian',
      bpm: 96,
      lead: { key: keyFor('female', 'ionian'), body: 'female' },
      sprinkle: 1,
      pull: 1,
    })

    const w1 = written.get('v1:2')!
    const w2 = written.get('v2:2')!
    expect(w2.guide).toBe(w1.guide)
    const m1 = w1.midi!
    const m2 = w2.midi!
    const exactMatches = m1.filter((pitch, i) => m2[i] === pitch).length
    expect(exactMatches / m1.length).toBeGreaterThanOrEqual(0.7)
    // Different-syllable-count opening line still adapts cleanly to 9 syllables
    expect(written.get('v2:0')!.midi).toHaveLength(9)
  })
})
