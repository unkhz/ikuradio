import { describe, expect, it } from 'bun:test'
import type { PhonemeSyllable } from '../index.js'
import { buildHypeScore, flowVariantOf, scoreFlowLine, styleFlowConsonants } from './flow.js'

function mkSyl(
  text: string,
  onset: string[],
  nucleus: string,
  coda: string[],
  opts: { stress?: number; wordEnd?: boolean; phraseEnd?: boolean; dur?: number; offglideShare?: number } = {},
): PhonemeSyllable {
  return {
    text,
    onset: onset.map((ipa) => ({ ipa, ...(opts.dur ? { dur: opts.dur } : {}) })),
    nucleus: { ipa: nucleus, stress: opts.stress ?? 0 },
    coda: coda.map((ipa) => ({ ipa })),
    wordEnd: opts.wordEnd ?? false,
    phraseEnd: opts.phraseEnd ?? false,
    ...(opts.offglideShare !== undefined ? { offglideShare: opts.offglideShare } : {}),
  }
}

describe('fast rhythmic spoken-word engine (flow)', () => {
  it('styles consonants crisply with tight stop VOT/shortRamp, onsetShare, and short-diphthong cap', () => {
    const raw = mkSyl('tai', ['t̪'], 'ɑi', [], { dur: 0.16, offglideShare: 0.65, wordEnd: true })
    const styled = styleFlowConsonants(raw, 0.12, false)
    expect(styled.onsetShare).toBe(0.5)
    expect(styled.onset[0]!.aspirated).toBe(true)
    expect(styled.onset[0]!.vot).toBe(0.01)
    expect(styled.onset[0]!.shortRamp).toBe(true)
    expect(styled.onset[0]!.dur).toBeGreaterThanOrEqual(0.084)
    expect(styled.onset[0]!.dur).toBeLessThanOrEqual(0.105)
    expect(styled.offglideShare).toBeLessThanOrEqual(0.45)

    const hype = styleFlowConsonants(raw, 0.11, true)
    expect(hype.onsetShare).toBe(0.52)
  })

  it('scores bar-locked fast speech with non-rising intra-word declination and Finnish hiatus short-vowel caps', () => {
    // 3-syllable word with vowel hiatus (a + i) followed by a punchy closing word
    const syls: PhonemeSyllable[] = [
      mkSyl('ka', ['k'], 'ɑ', [], { stress: 1 }),
      mkSyl('i', [], 'i', [], { stress: 0 }),
      mkSyl('ku', ['k'], 'u', [], { stress: 0, wordEnd: true, phraseEnd: true }),
      mkSyl('yö', [], 'yø', [], { stress: 1 }),
      mkSyl('tä', ['t̪'], 'æ', [], { stress: 0, wordEnd: true, phraseEnd: true }),
    ]
    const scored = scoreFlowLine({
      lyrics: 'Kaiku, yötä.',
      syllables: syls,
      bpm: 86,
      body: 'male',
      tonic: 45,
      lang: 'fi',
      lineIndex: 1,
      lineCount: 2,
      seed: 'fi-flow-test',
    })

    // Final line of section snaps cleanly to an integer bar (multiple of 4 beats)
    const sumBeats = scored.lead.notes.reduce((s, [, b]) => s + b, 0)
    expect(scored.beats % 4).toBe(0)
    expect(sumBeats).toBeCloseTo(scored.beats, 3)
    expect(scored.lead.delivery).toBe('flow')

    // Sounding notes match syllable count exactly
    const sounding = scored.lead.notes.filter(([m]) => m > 0)
    expect(sounding).toHaveLength(syls.length)

    // Non-rising intra-word declination on both multi-syllable words ("ka-i-ku" and "yö-tä")
    expect(sounding[1]![0]).toBeLessThanOrEqual(sounding[0]![0])
    expect(sounding[2]![0]).toBeLessThanOrEqual(sounding[1]![0])
    expect(sounding[4]![0]).toBeLessThanOrEqual(sounding[3]![0])

    // Short open vowel in hiatus ("ka" before vowel-initial "i") is strictly capped <= 96 ms
    const beatSec = 60 / 86
    expect(sounding[0]![1] * beatSec).toBeLessThanOrEqual(0.096)
  })

  it('builds a deep, staggered, staccato hype-man take covering ONLY the final 1-2 rhyming words', () => {
    const syls: PhonemeSyllable[] = [
      mkSyl('mid', ['m'], 'ɪ', ['d'], { stress: 1 }),
      mkSyl('night', ['n'], 'aɪ', ['t'], { stress: 0, wordEnd: true }),
      mkSyl('sig', ['s'], 'ɪ', ['ɡ'], { stress: 1 }),
      mkSyl('nal', ['n'], 'ə', ['l'], { stress: 0, wordEnd: true }),
      mkSyl('cuts', ['k'], 'ʌ', ['t', 's'], { stress: 1, wordEnd: true }),
      mkSyl('through', ['θ', 'ɹ'], 'uː', [], { stress: 1, wordEnd: true }),
      mkSyl('wire', ['w'], 'aɪ', ['ɹ'], { stress: 1, wordEnd: true, phraseEnd: true }),
    ]
    const scored = scoreFlowLine({
      lyrics: 'Midnight signal cuts through wire.',
      syllables: syls,
      bpm: 88,
      body: 'female',
      tonic: 57,
      seed: 'hype-test',
    })
    const hype = buildHypeScore({
      scored,
      syllables: syls,
      lyrics: 'Midnight signal cuts through wire.',
      bpm: 88,
      hypeBody: 'male',
      leadBody: 'female',
      tonic: 45,
      seed: 'hype-test',
    })
    expect(hype).toBeDefined()
    const hypeSounding = hype!.notes.filter(([m]) => m > 0)
    // Only punches the final 1-2 words ("through wire" = 2 syllables), never the whole 7-syllable line
    expect(hypeSounding.length).toBeGreaterThanOrEqual(1)
    expect(hypeSounding.length).toBeLessThanOrEqual(3)
    // Exact same bar total as the lead line
    const hypeTotal = hype!.notes.reduce((s, [, b]) => s + b, 0)
    expect(hypeTotal).toBeCloseTo(scored.beats, 3)
    // Deep male register strictly below female lead register
    const leadMin = Math.min(...scored.lead.notes.filter(([m]) => m > 0).map(([m]) => m))
    expect(hypeSounding[0]![0]).toBeLessThan(leadMin - 4)
    expect(hype!.delivery).toBe('flow')
    expect(hype!.syllables?.[0]?.onsetShare).toBe(0.52)
  })

  it('produces meaningful deterministic variance across Songs (pockets, pace, and solo vs hype density)', () => {
    const pockets = new Set<string>()
    let soloCount = 0
    let hypeCount = 0
    for (let s = 1; s <= 40; s++) {
      const v = flowVariantOf(`song-${s}`)
      expect(flowVariantOf(`song-${s}`)).toEqual(v)
      pockets.add(v.pocket)
      if (v.hypeDensity === 0) soloCount++
      else hypeCount++
    }
    expect(pockets.size).toBe(3)
    expect(soloCount).toBeGreaterThan(2)
    expect(hypeCount).toBeGreaterThan(15)
  })

  it('flows continuously across barlines without line-pause-line-pause, alternates short/long word durations, and lands section total on a bar', () => {
    const sampleLine = (): PhonemeSyllable[] => [
      mkSyl('in', [], 'ɪ', ['n'], { stress: 0, wordEnd: true }),
      mkSyl('the', ['ð'], 'ə', [], { stress: 0, wordEnd: true }),
      mkSyl('dark', ['d'], 'ɑː', ['ɹ', 'k'], { stress: 1, wordEnd: true }),
      mkSyl('wire', ['w'], 'aɪ', ['ɹ'], { stress: 1, wordEnd: true }),
      mkSyl('hum', ['h'], 'ʌ', ['m'], { stress: 1, wordEnd: true }),
      mkSyl('breaks', ['b', 'ɹ'], 'eɪ', ['k', 's'], { stress: 1, wordEnd: true }),
      mkSyl('o', [], 'oʊ', [], { stress: 1 }),
      mkSyl('pen', ['p'], 'ə', ['n'], { stress: 0, wordEnd: true }),
      mkSyl('now', ['n'], 'aʊ', [], { stress: 1, wordEnd: true, phraseEnd: true }),
    ]

    const bpm = 88
    const beatSec = 60 / bpm
    let sectionBeat = 0
    let nonBarAlignedLines = 0
    let tightEnjambedLines = 0
    let midLinePauses = 0
    let maxDurSec = 0
    let minDurSec = 99

    const linesCount = 8
    for (let i = 0; i < linesCount; i++) {
      const syls = sampleLine()
      const scored = scoreFlowLine({
        lyrics: 'In the dark wire hum breaks open now.',
        syllables: syls,
        bpm,
        body: 'male',
        tonic: 45,
        lineIndex: i,
        lineCount: linesCount,
        sectionBeat,
        isLastLine: i === linesCount - 1,
        seed: 'elastic-section-test',
      })
      sectionBeat += scored.beats
      if (i < linesCount - 1) {
        if (Math.abs(scored.beats % 4) > 0.01) nonBarAlignedLines++
        const lastNote = scored.lead.notes.at(-1)
        const trailingRestSec = lastNote && lastNote[0] === 0 ? lastNote[1] * beatSec : 0
        if (trailingRestSec < 0.7) tightEnjambedLines++
      }
      // Check for internal mid-line rests (excluding leading pickup rest and final trailing rest)
      const internalRests = scored.lead.notes.slice(1, -1).filter(([m]) => m === 0)
      midLinePauses += internalRests.length
      for (const [m, b] of scored.lead.notes) {
        if (m > 0) {
          const sec = b * beatSec
          if (sec > maxDurSec) maxDurSec = sec
          if (sec < minDurSec) minDurSec = sec
        }
      }
    }

    // Cumulative section total lands squarely on a bar boundary (multiple of 4 beats)
    expect(sectionBeat % 4).toBeCloseTo(0, 3)
    // Individual lines enjamb freely across barlines rather than padding every line to 4/8 beats
    expect(nonBarAlignedLines).toBeGreaterThanOrEqual(4)
    expect(tightEnjambedLines).toBeGreaterThanOrEqual(4)
    // Genuine elastic word-duration contrast (fast short bursts vs leaned anchor words)
    expect(maxDurSec / minDurSec).toBeGreaterThan(1.8)
    // Unexpected mid-line pauses appear inside lines (even with zero commas!)
    expect(midLinePauses).toBeGreaterThanOrEqual(1)
  })
})
