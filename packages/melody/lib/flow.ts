// Rhythmic spoken-word ("flow") scoring engine, adapted from `music/uni`'s speech
// rules for both English and Finnish across male, female, and child vocal bodies.
//
// Renders fast, beat-locked speech through Chimera's `notes` engine (rather than
// slow ungridded `speak`), combining:
// - zero vibrato and crisp consonant articulation (`onsetShare`, tightened stops
//   with `shortRamp` + `vot: 0.010`, clamped long consonants, tight diphthongs),
// - fast speech-pace rhythmic pockets (~65–145 ms/syl) with hard open-short-vowel
//   ceilings (including Finnish vowel hiatus) so speech never sounds drawled/sung,
// - narrow body-adaptive speaking register with strictly non-rising intra-word
//   declination and natural clause/sentence F0 cadences,
// - an optional deep hype / call-and-response voice punching ONLY the final 1–2
//   rhyming words of a line, staggered slightly behind the pocket in staccato hits,
// - deterministic per-Song variance (pocket style, pickup feel, cadence slope,
//   hype density) so the arrangement evolves across decillion years.

import type { PhonemeSegment, PhonemeSyllable, Score, Singer, VoiceLang } from '../index.js'
import { wrongness } from './wrongness.js'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const round3 = (x: number) => Math.round(x * 1000) / 1000
const round4 = (x: number) => Math.round(x * 10000) / 10000

const UNVOICED_STOPS = new Set(['p', 't', 't̪', 'k'])

/** True if `ipa` represents a long vowel or diphthong (2+ vowel symbols or length mark). */
function isLongVowel(ipa: string): boolean {
  return ipa.includes('ː') || ipa.length >= 2
}

/** Comfortable natural speaking register [floorMidi, ceilingMidi] per Chimera body. */
const SPEECH_REGISTER: Record<Singer, [number, number]> = {
  male: [46.5, 52.5],
  female: [56.5, 62.5],
  child: [61.5, 67.5],
}

/**
 * Applies `uni`-style crisp speech articulation to one Chimera `PhonemeSyllable`:
 * sharp consonant onset share, tightened unvoiced stops (`vot: 0.010`, `shortRamp`),
 * clamped long consonants, tight short-diphthong off-glides, and zero singing bends.
 */
export function styleFlowConsonants(
  syl: PhonemeSyllable,
  durSec: number,
  hype = false,
): PhonemeSyllable {
  const styleSeg = (seg: PhonemeSegment, isOnset: boolean): PhonemeSegment => {
    const out: PhonemeSegment = { ...seg }
    if (typeof out.dur === 'number' && out.dur >= 0.13) {
      out.dur = isOnset
        ? round3(clamp(durSec * 0.42, 0.084, 0.105))
        : round3(clamp(durSec * 0.36, 0.072, 0.092))
    }
    if (UNVOICED_STOPS.has(out.ipa)) {
      out.aspirated = true
      out.vot = 0.01
      out.shortRamp = true
    }
    return out
  }

  const styled: PhonemeSyllable = {
    text: syl.text,
    onset: (syl.onset ?? []).map((s) => styleSeg(s, true)),
    nucleus: { ...syl.nucleus },
    coda: (syl.coda ?? []).map((s) => styleSeg(s, false)),
    wordEnd: Boolean(syl.wordEnd),
    phraseEnd: Boolean(syl.phraseEnd),
    onsetShare: hype ? 0.52 : 0.5,
  }

  if (durSec < 0.22 && syl.nucleus.ipa.length >= 2) {
    styled.offglideShare = Math.min(syl.offglideShare ?? 0.45, 0.45)
  } else if (syl.offglideShare !== undefined) {
    styled.offglideShare = syl.offglideShare
  }

  return styled
}

/** Per-Song deterministic rhythmic-speech variance profile (evolves every Song). */
export type FlowVariant = {
  /** Base speed multiplier (~0.88 laid-back pocket .. ~1.18 rapid-fire). */
  paceScale: number
  /** Groove subdivision feel: straight 16ths, swung boom-bap, or nimble triplet bounce. */
  pocket: 'tight' | 'swung' | 'triplet'
  /** Probability of an anacrusis / syncopated pickup rest before a line (0..0.6). */
  pickupRate: number
  /** How often the hype voice punches rhyme endings (0 = solo MC, 0.45 = couplets, 0.85 = heavy hype). */
  hypeDensity: number
  /** Slight pitch-register personality shift within the body's speaking band (-1.0..+1.0 st). */
  registerShift: number
}

/** Deterministic Song-level flow personality so every Song on `the-cypher` has its own pocket. */
export function flowVariantOf(seed: string): FlowVariant {
  const rand = wrongness(`flow-variant:${seed}`)
  const pocketRoll = rand()
  const pocket: FlowVariant['pocket'] = pocketRoll < 0.4 ? 'swung' : pocketRoll < 0.75 ? 'tight' : 'triplet'
  const paceScale = round3(0.9 + rand() * 0.26)
  const pickupRate = round3(0.12 + rand() * 0.48)
  // Full variance spectrum: ~25% solo/minimal hype, ~45% couplet hype, ~30% heavy hype
  const hypeRoll = rand()
  const hypeDensity = hypeRoll < 0.25 ? 0 : hypeRoll < 0.7 ? round3(0.42 + rand() * 0.2) : round3(0.75 + rand() * 0.2)
  const registerShift = round3((rand() - 0.5) * 1.8)
  return { paceScale, pocket, pickupRate, hypeDensity, registerShift }
}

/** Detects punctuation intent at the end of a line for natural speech F0 cadence. */
function linePunctuation(lyrics: string): '.' | '?' | '!' | ',' | '' {
  const trimmed = lyrics.trim()
  const last = trimmed.at(-1) ?? ''
  if (last === '?') return '?'
  if (last === '!') return '!'
  if (last === '.') return '.'
  if (last === ',' || last === ';' || last === '—' || last === '–') return ','
  return ''
}

export type FlowLineOptions = {
  lyrics: string
  syllables: readonly PhonemeSyllable[]
  bpm: number
  body: Singer
  /** Tonic MIDI (pitch class is used to seat the speech register subtly in key). */
  tonic: number
  lang?: VoiceLang
  /** Part-level pace parameter (`0.6..1.4`, default `1`). */
  pace?: number
  /** Line index inside the section (for couplet alternation and cadence). */
  lineIndex?: number
  /** Total lines in the section (final line drops deeper like a punchline). */
  lineCount?: number
  /** Deterministic seed for this line. */
  seed: string
  /** Optional Song-level flow variant (computed from `seed` if omitted). */
  variant?: FlowVariant
}

export type FlowScored = {
  /** Lead MC Chimera `Score` (zero vibrato, exact bar-locked beats, styled syllables). */
  lead: Score
  /** Exact total beats (always a positive multiple of 4 beats = 1 bar). */
  beats: number
  /** Word spans `[startNoteIdx, endNoteIdx, startBeat, endBeat]` for hype-voice slicing. */
  wordSpans: {
    startSyl: number
    endSyl: number
    startBeat: number
    endBeat: number
    midis: number[]
    dursSec: number[]
  }[]
}

/**
 * Scores one rhythmic spoken-word line into a beat-locked Chimera `Score` with
 * `uni`'s fast-speech timing, consonant crispness, short-vowel guards, and
 * non-rising intra-word F0 declination.
 */
export function scoreFlowLine(opts: FlowLineOptions): FlowScored {
  const {
    lyrics,
    syllables,
    bpm,
    body,
    tonic,
    lang = 'en',
    pace = 1,
    lineIndex = 0,
    lineCount = 4,
    seed,
  } = opts
  const variant = opts.variant ?? flowVariantOf(seed)
  const rand = wrongness(`flow-line:${seed}:${lineIndex}`)
  const beatSec = 60 / bpm
  const effectivePace = clamp(pace * variant.paceScale, 0.72, 1.42)

  // Group syllables into words using Chimera's `wordEnd` boundary markers
  const words: PhonemeSyllable[][] = []
  let curWord: PhonemeSyllable[] = []
  for (const syl of syllables) {
    curWord.push(syl)
    if (syl.wordEnd) {
      words.push(curWord)
      curWord = []
    }
  }
  if (curWord.length) words.push(curWord)

  // Compute natural fast-speech duration (seconds) for every syllable with short-vowel caps
  const nSyl = syllables.length
  const rawDurs: number[] = new Array(nSyl).fill(0.1)
  const gapAfter: number[] = new Array(nSyl).fill(0)

  const minSylSec = 0.068
  const baseUnstressed = (0.095 + (rand() - 0.5) * 0.012) / effectivePace
  const baseStressed = (0.132 + (rand() - 0.5) * 0.016) / effectivePace

  let idx = 0
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!
    const isLastWord = w === words.length - 1
    for (let j = 0; j < word.length; j++, idx++) {
      const syl = word[j]!
      const next = syllables[idx + 1]
      const stress = syl.nucleus.stress ?? (j === 0 ? 1 : 0)
      const longV = isLongVowel(syl.nucleus.ipa)
      const hasCoda = (syl.coda?.length ?? 0) > 0
      const hasHeavyOnset = (syl.onset?.length ?? 0) >= 2

      // Hiatus check: open short vowel followed immediately by vowel-initial syllable
      const inHiatus =
        !longV && !hasCoda && next !== undefined && (next.onset?.length ?? 0) === 0

      let dur = stress >= 1 ? baseStressed : baseUnstressed
      if (longV) dur *= 1.22
      if (hasCoda) dur *= 1.14
      if (hasHeavyOnset) dur *= 1.08
      if (isLastWord && j === word.length - 1) dur *= 1.16

      // Subtle rhythmic pocket quantization (16th / triplet / swung micro-feel)
      const unitSec = variant.pocket === 'triplet' ? beatSec / 3 : beatSec / 4
      const snapTarget = clamp(Math.round(dur / (unitSec * 0.5)) * (unitSec * 0.5), minSylSec, 0.21)
      dur = dur * 0.6 + snapTarget * 0.4
      if (variant.pocket === 'swung' && idx % 2 === 1) dur *= 0.94

      // Strict short-vowel ceilings from `build_uni.py` so speech never sounds sung/drawled
      if (!longV && !hasCoda) {
        if (inHiatus) {
          dur = Math.min(dur, lang === 'fi' ? 0.094 : 0.105)
        } else if (syl.wordEnd) {
          dur = Math.min(dur, 0.128)
        } else {
          dur = Math.min(dur, 0.136)
        }
      } else {
        dur = Math.min(dur, isLastWord && j === word.length - 1 ? 0.23 : 0.195)
      }

      rawDurs[idx] = Math.max(minSylSec, dur)

      // Micro-pauses: clause punctuation gets a real breath gap; word-end short vowels stay crisp
      if (idx < nSyl - 1) {
        if (syl.phraseEnd) {
          gapAfter[idx] = clamp((0.15 + rand() * 0.08) / Math.sqrt(effectivePace), 0.14, 0.25)
        } else if (syl.wordEnd && !longV && !hasCoda && rand() < 0.22) {
          gapAfter[idx] = 0.068
        }
      }
    }
  }

  // Optional syncopated pickup rest before syllable 0 (beat 1.0, 1.25, or 1.5)
  let leadRestBeats = 0
  if (rand() < variant.pickupRate) {
    leadRestBeats = rand() < 0.55 ? 0.25 : 0.5
  }
  const leadRestSec = leadRestBeats * beatSec

  // Decide exact bar count (integer multiple of 4 beats so drums + bass stay locked!)
  const speechSec = rawDurs.reduce((a, b) => a + b, 0) + gapAfter.reduce((a, b) => a + b, 0)
  // Leave a clean breath / hype-turnaround gap at the end of the line (>= 0.45s when possible)
  const wantedSec = leadRestSec + speechSec + 0.55
  const barSec = 4 * beatSec
  let bars = Math.max(1, Math.ceil(wantedSec / barSec))
  // Most normal lines sit in a punchy 2-bar pocket; only very sparse (<=4 syl) take 1 bar
  if (nSyl >= 5 && bars < 2) bars = 2
  if (bars > 4) bars = 4
  const totalBeats = bars * 4
  const totalSec = totalBeats * beatSec

  // If a very dense line would crowd the end of `bars`, gently compress durations above `minSylSec`
  const maxSpeechBudget = totalSec - leadRestSec - 0.18
  if (speechSec > maxSpeechBudget && speechSec > 0) {
    const scale = maxSpeechBudget / speechSec
    for (let i = 0; i < nSyl; i++) {
      rawDurs[i] = Math.max(minSylSec, rawDurs[i]! * scale)
      gapAfter[i] = gapAfter[i]! > 0 ? Math.max(0.065, gapAfter[i]! * scale) : 0
    }
  }

  // Build natural speech-cadence F0 contour (non-rising intra-word declination)
  const [regLo, regHi] = SPEECH_REGISTER[body]
  // Seat the speech floor gently near the tonic/5th pitch class inside the body's speaking band
  const tonicPc = ((tonic % 12) + 12) % 12
  let anchor = regLo + 2.2 + variant.registerShift
  let bestAnchor = anchor
  let bestDist = 99
  for (const offset of [0, 7, 3]) {
    const pc = (tonicPc + offset) % 12
    for (let m = Math.floor(regLo); m <= Math.ceil(regHi); m++) {
      if (((m % 12) + 12) % 12 === pc) {
        const d = Math.abs(m - anchor)
        if (d < bestDist && m >= regLo + 0.8 && m <= regHi - 1.2) {
          bestDist = d
          bestAnchor = m
        }
      }
    }
  }
  const baseMidi = clamp(anchor * 0.55 + bestAnchor * 0.45, regLo + 1.0, regHi - 1.2)
  const punct = linePunctuation(lyrics)
  const isFinalLine = lineIndex >= lineCount - 1
  const isEvenCoupletEnd = lineIndex % 2 === 1

  const midis: number[] = new Array(nSyl).fill(baseMidi)
  let sIdx = 0
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!
    const wordFrac = words.length > 1 ? w / (words.length - 1) : 0
    const isLastWord = w === words.length - 1
    // Gentle line-wide declination: starts slightly energized, settles toward the bar end
    const phraseSlope = (0.5 - wordFrac) * 1.45
    const wordAccent =
      (word[0]?.nucleus.stress ?? 1) >= 1 ? 0.55 + (rand() - 0.35) * 0.75 : -0.25 + (rand() - 0.5) * 0.5
    let wordMidi = clamp(baseMidi + phraseSlope + wordAccent, regLo + 0.4, regHi)

    if (isLastWord) {
      if (punct === '?') {
        wordMidi = clamp(baseMidi + 0.35, regLo + 0.4, regHi)
      } else if (isFinalLine || punct === '!' || punct === '.' || isEvenCoupletEnd) {
        wordMidi = clamp(wordMidi - (isFinalLine ? 0.9 : 0.45), regLo, regHi)
      }
    }

    let curMidi = wordMidi
    for (let j = 0; j < word.length; j++, sIdx++) {
      const syl = word[j]!
      const prev = j > 0 ? word[j - 1] : undefined
      if (j === 0) {
        midis[sIdx] = round3(curMidi)
        continue
      }

      // Strictly non-rising intra-word declination (matches `build_uni.py` L297-314)
      const prevHiatus =
        prev !== undefined &&
        !isLongVowel(prev.nucleus.ipa) &&
        (prev.coda?.length ?? 0) === 0 &&
        (syl.onset?.length ?? 0) === 0

      if (isLastWord && j === word.length - 1 && punct === '?') {
        curMidi = clamp(curMidi + 0.85, regLo, regHi)
      } else {
        const drop = isLastWord
          ? isFinalLine
            ? 1.15
            : punct === '.' || punct === '!' || isEvenCoupletEnd
              ? 0.85
              : 0.4
          : prevHiatus
            ? 0.45
            : 0.55 + rand() * 0.45
        const maxStep = prevHiatus ? 0.8 : 1.65
        const cand = curMidi - Math.min(maxStep, drop)
        curMidi = clamp(Math.min(curMidi, cand), regLo, regHi)
      }
      midis[sIdx] = round3(curMidi)
    }
  }

  // Assemble Chimera notes & styled syllables, conserving exact `totalBeats`
  const notes: [number, number][] = []
  const styledSyls: PhonemeSyllable[] = []
  let cursorBeats = 0

  if (leadRestBeats > 0) {
    notes.push([0, round4(leadRestBeats)])
    cursorBeats += leadRestBeats
  }

  const wordSpans: FlowScored['wordSpans'] = []
  let curStartSyl = 0
  let curStartBeat = cursorBeats
  let curWordMidis: number[] = []
  let curWordDurs: number[] = []

  for (let i = 0; i < nSyl; i++) {
    const durSec = rawDurs[i]!
    const gapSec = gapAfter[i]!
    const noteBeats = round4(durSec / beatSec)
    const midi = midis[i]!
    notes.push([midi, noteBeats])
    cursorBeats += noteBeats

    const baseSyl = syllables[i]!
    const styled = styleFlowConsonants(baseSyl, durSec, false)
    if (gapSec >= 0.14 || i === nSyl - 1) styled.phraseEnd = true
    styledSyls.push(styled)

    curWordMidis.push(midi)
    curWordDurs.push(durSec)

    if (baseSyl.wordEnd || i === nSyl - 1) {
      wordSpans.push({
        startSyl: curStartSyl,
        endSyl: i + 1,
        startBeat: curStartBeat,
        endBeat: cursorBeats,
        midis: curWordMidis,
        dursSec: curWordDurs,
      })
      curWordMidis = []
      curWordDurs = []
      curStartSyl = i + 1
    }

    if (gapSec > 0) {
      const gapBeats = round4(gapSec / beatSec)
      notes.push([0, gapBeats])
      cursorBeats += gapBeats
    }
    if (baseSyl.wordEnd || i === nSyl - 1) {
      curStartBeat = cursorBeats
    }
  }

  // Pad trailing bar rest so every line aligns cleanly to exact integer bars
  const used = notes.reduce((sum, [, b]) => sum + b, 0)
  const rem = round4(totalBeats - used)
  if (rem > 0.0005) {
    notes.push([0, rem])
  } else if (rem < -0.0005 && notes.length > 0) {
    const last = notes[notes.length - 1]!
    last[1] = round4(Math.max(minSylSec / beatSec, last[1] + rem))
  }

  return {
    lead: {
      bpm,
      lyrics,
      ...(lang !== 'en' ? { lang } : {}),
      syllables: styledSyls,
      notes,
      delivery: 'flow',
    },
    beats: totalBeats,
    wordSpans,
  }
}

export type HypeLineOptions = {
  scored: FlowScored
  syllables: readonly PhonemeSyllable[]
  lyrics: string
  bpm: number
  hypeBody: Singer
  leadBody: Singer
  tonic: number
  lang?: VoiceLang
  seed: string
}

/**
 * Builds `uni`'s signature Hype-Man / Call-and-Response track for a `flow` line:
 * punches ONLY the final 1–2 rhyming words (2–5 syllables), staggered +35–48 ms
 * behind the lead pocket, compressed to 82–88% staccato lengths, in a deeper
 * grounded register (~5–6 st below lead, or male chest floor under female lead),
 * zero vibrato, padded to the exact same bar total as the lead line.
 */
export function buildHypeScore(opts: HypeLineOptions): Score | undefined {
  const { scored, syllables, lyrics, bpm, hypeBody, leadBody, tonic, lang = 'en', seed } = opts
  if (scored.wordSpans.length === 0) return undefined
  const rand = wrongness(`flow-hype:${seed}`)
  const beatSec = 60 / bpm

  // Pick final 1 or 2 words (aiming for 2–5 punchy syllables — never spanning a clause pause or whole long lines)
  const lastWord = scored.wordSpans[scored.wordSpans.length - 1]!
  const prevWord = scored.wordSpans.length >= 2 ? scored.wordSpans[scored.wordSpans.length - 2] : undefined
  const lastLen = lastWord.endSyl - lastWord.startSyl
  const hasInterWordGap = prevWord !== undefined && lastWord.startBeat - prevWord.endBeat > 0.05
  const takeTwo =
    prevWord !== undefined &&
    !hasInterWordGap &&
    !syllables[prevWord.endSyl - 1]?.phraseEnd &&
    lastLen <= 2 &&
    lastWord.endSyl - prevWord.startSyl <= 5
  const startSyl = takeTwo ? prevWord!.startSyl : lastWord.startSyl
  const endSyl = lastWord.endSyl
  const startBeatBase = takeTwo ? prevWord!.startBeat : lastWord.startBeat
  const sliceCount = endSyl - startSyl
  if (sliceCount < 1 || sliceCount > 6) return undefined

  // Stagger +35–48 ms behind the lead pocket
  const lagBeats = (0.036 + rand() * 0.012) / beatSec
  const enterBeats = round4(startBeatBase + lagBeats)
  if (enterBeats >= scored.beats - 0.15) return undefined

  // Deep grounded hype register (~5–6 st below lead, clamped into hypeBody's low chest range)
  const [hypeLo, hypeHi] = SPEECH_REGISTER[hypeBody]
  const leadLastMidi = lastWord.midis[0] ?? SPEECH_REGISTER[leadBody][0] + 2
  const rawTarget =
    hypeBody === leadBody
      ? leadLastMidi - (4.8 + rand() * 1.4)
      : Math.min(leadLastMidi - 5.5, hypeLo + 2.0)
  // Subtle pull toward tonic pitch class in hype chest range
  const tonicPc = ((tonic % 12) + 12) % 12
  let tonicAnchor = rawTarget
  let bestDist = 99
  for (let m = Math.floor(hypeLo - 2); m <= Math.ceil(hypeLo + 4); m++) {
    if (((m % 12) + 12) % 12 === tonicPc && Math.abs(m - rawTarget) < bestDist) {
      bestDist = Math.abs(m - rawTarget)
      tonicAnchor = m
    }
  }
  const hypeBase = clamp(rawTarget * 0.55 + tonicAnchor * 0.45, hypeLo - 2.0, hypeHi - 2.0)

  const compress = 0.82 + rand() * 0.06
  const notes: [number, number][] = []
  const hypeSyls: PhonemeSyllable[] = []
  if (enterBeats > 0) notes.push([0, enterBeats])

  let used = enterBeats
  const rawSliceDurs = takeTwo
    ? [...prevWord!.dursSec, ...lastWord.dursSec]
    : [...lastWord.dursSec]

  let curMidi = hypeBase + 0.6
  for (let i = 0; i < sliceCount; i++) {
    const syl = syllables[startSyl + i]!
    const durSec = clamp(rawSliceDurs[i]! * compress, 0.065, 0.175)
    const noteBeats = round4(durSec / beatSec)
    if (used + noteBeats > scored.beats - 0.02) break
    // Descending punchline weight
    if (i > 0) curMidi = Math.max(hypeLo - 2.5, curMidi - (0.45 + rand() * 0.35))
    notes.push([round3(curMidi), noteBeats])
    used += noteBeats
    const styled = styleFlowConsonants(syl, durSec, true)
    hypeSyls.push(styled)
  }

  if (hypeSyls.length === 0) return undefined
  hypeSyls[hypeSyls.length - 1]!.phraseEnd = true

  const rem = round4(scored.beats - used)
  if (rem > 0.0005) notes.push([0, rem])

  const tailLyrics = hypeSyls.map((s) => s.text).join('') || lyrics
  return {
    bpm,
    lyrics: tailLyrics,
    ...(lang !== 'en' ? { lang } : {}),
    syllables: hypeSyls,
    notes,
    delivery: 'flow',
  }
}
