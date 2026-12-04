// Rhythmic spoken-word ("flow") scoring engine, adapted from `music/uni`'s speech
// rules for both English and Finnish across male, female, and child vocal bodies.
//
// Renders fast, free-flowing beat-pocket speech through Chimera's `notes` engine:
// - zero vibrato and crisp consonant articulation (`onsetShare`, tightened stops
//   with `shortRamp` + `vot: 0.010`, clamped long consonants, tight diphthongs),
// - continuous enjambed flow across barlines (NO robotic line-pause-line-pause!),
//   with only the final line of a section snapping cumulative beats to the bar,
// - elastic rhythm alternating rapid staccato short-word bursts (68–100 ms/syl)
//   with weighted, leaned anchor words (160–265 ms) while keeping Finnish hiatus
//   and short open vowels crisp so speech never sounds sung,
// - unexpected mid-line caesuras / beat-pocket drops (after a short opener jab or
//   right before a punchword) and non-periodic breath pockets,
// - narrow body-adaptive speaking register with strictly non-rising intra-word
//   declination and natural clause/sentence F0 cadences,
// - optional deep hype / call-and-response voice punching ONLY the final 1–2
//   rhyming words, staggered slightly behind the pocket in staccato hits,
// - deterministic per-Song variance so the flow evolves across decillion years.

import type { PhonemeSegment, PhonemeSyllable, Score, Singer, VoiceLang } from '../index.js'
import { wrongness } from './wrongness.js'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const round3 = (x: number) => Math.round(x * 1000) / 1000
const round4 = (x: number) => Math.round(x * 10000) / 10000

const UNVOICED_STOPS = new Set(['p', 't', 't̪', 'k'])

/** Short function words that naturally fly past quickly in conversational rap flow. */
const FAST_WORDS = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'to', 'of', 'for', 'and', 'or', 'but', 'as', 'by', 'it', 'is', 'be', 'my', 'we', 'no', 'so', 'up', 'if', 'its', 'his', 'her', 'our', 'with', 'from', 'that', 'this',
  'ja', 'se', 'on', 'ei', 'et', 'en', 'kun', 'tai', 'jos', 'nyt', 'niin', 'vain', 'sen', 'mä', 'sä', 'me', 'te', 'ne',
])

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
  /** Probability of an anacrusis / syncopated pickup rest before a line (0..0.55). */
  pickupRate: number
  /** How often the hype voice punches rhyme endings (0 = solo MC, 0.45 = couplets, 0.85 = heavy hype). */
  hypeDensity: number
  /** Slight pitch-register personality shift within the body's speaking band (-1.0..+1.0 st). */
  registerShift: number
  /** How strongly the MC alternates stretched anchor words against rapid-fire bursts (0.6..1.4). */
  elasticity: number
  /** How often unexpected mid-line caesuras / beat drops occur (0.28..0.68). */
  caesuraRate: number
}

/** Deterministic Song-level flow personality so every Song on `the-cypher` has its own pocket. */
export function flowVariantOf(seed: string): FlowVariant {
  const rand = wrongness(`flow-variant:${seed}`)
  const pocketRoll = rand()
  const pocket: FlowVariant['pocket'] = pocketRoll < 0.4 ? 'swung' : pocketRoll < 0.75 ? 'tight' : 'triplet'
  const paceScale = round3(0.9 + rand() * 0.26)
  const pickupRate = round3(0.1 + rand() * 0.42)
  // Full variance spectrum: ~25% solo/minimal hype, ~45% couplet hype, ~30% heavy hype
  const hypeRoll = rand()
  const hypeDensity = hypeRoll < 0.25 ? 0 : hypeRoll < 0.7 ? round3(0.42 + rand() * 0.2) : round3(0.75 + rand() * 0.2)
  const registerShift = round3((rand() - 0.5) * 1.8)
  const elasticity = round3(0.75 + rand() * 0.65)
  const caesuraRate = round3(0.32 + rand() * 0.36)
  return { paceScale, pocket, pickupRate, hypeDensity, registerShift, elasticity, caesuraRate }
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
  /** Line index inside the section (for elastic gear shifts and cadence). */
  lineIndex?: number
  /** Total lines in the section (final line snaps section total to a bar boundary). */
  lineCount?: number
  /** Cumulative beats already elapsed in this `flow` section before this line (enables continuous enjambment across barlines!). */
  sectionBeat?: number
  /** True for the final line of a `flow` section so the total section ends cleanly on a bar boundary. */
  isLastLine?: boolean
  /** Deterministic seed for this line/section. */
  seed: string
  /** Optional Song-level flow variant (computed from `seed` if omitted). */
  variant?: FlowVariant
}

export type FlowScored = {
  /** Lead MC Chimera `Score` (zero vibrato, crisp styled syllables, elastic free-flowing timing). */
  lead: Score
  /** Exact total beats for this line (fractional quarter-beats mid-section for enjambment; bar-aligned on section end). */
  beats: number
  /** Word spans `[startSyl, endSyl, startBeat, endBeat]` for hype-voice slicing. */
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
 * Scores one free-flowing rhythmic spoken-word line into a Chimera `Score`:
 * - Enjambs continuously across barlines (NO forced 4-bar `line - pause - line - pause` cycle!)
 * - Alternates quick staccato short-word bursts (68–100 ms/syl) with stretched,
 *   leaning anchor words (160–265 ms) for organic hip-hop phrasing
 * - Drops unexpected mid-line caesuras / beat-pocket pauses at non-periodic points
 * - Snaps the final line of the section cleanly to an integer bar boundary so
 *   drums and bass resolve right onto bar 1 of the next section.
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
    sectionBeat = 0,
    isLastLine = lineIndex >= lineCount - 1,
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

  // Pick a per-line elastic gear so consecutive lines shift rhythm naturally instead of marching identically
  const gearRoll = rand()
  const gear: 'sprint' | 'elastic' | 'laidback' =
    gearRoll < 0.34 ? 'sprint' : gearRoll < 0.76 ? 'elastic' : 'laidback'
  const gearPace = gear === 'sprint' ? 1.18 : gear === 'laidback' ? 0.86 : 1.0

  // Classify each word as 'fast' (short/function burst), 'anchor' (stretched leaned word), or 'normal'
  // so long weighted words deliberately alternate against brisk staccato clusters!
  const wordRoles: ('fast' | 'normal' | 'anchor')[] = words.map((word, w) => {
    const text = word.map((s) => s.text).join('').toLowerCase().replace(/[^\p{L}']/gu, '')
    const isLastWord = w === words.length - 1
    if (word.length === 1 && FAST_WORDS.has(text) && !isLastWord) return 'fast'
    const hasLongOrCoda = word.some((s) => isLongVowel(s.nucleus.ipa) || (s.coda?.length ?? 0) > 0)
    if (isLastWord && hasLongOrCoda && rand() < 0.62) return 'anchor'
    if (word.length <= 2 && hasLongOrCoda && rand() < 0.24 * variant.elasticity) return 'anchor'
    if (word.length >= 3 && rand() < 0.55) return 'fast' // multi-syllable tumbling bursts!
    return 'normal'
  })
  // Prevent two consecutive anchors so long words genuinely alternate with short/fast clusters
  for (let w = 1; w < wordRoles.length; w++) {
    if (wordRoles[w] === 'anchor' && wordRoles[w - 1] === 'anchor') {
      wordRoles[w] = 'normal'
    }
  }
  // Guarantee at least 1 anchor word on longer elastic/laidback lines for clear long-vs-short contrast
  if (words.length >= 4 && gear !== 'sprint' && !wordRoles.includes('anchor')) {
    const pick = 1 + Math.floor(rand() * (words.length - 1))
    const hasBody = words[pick]!.some((s) => isLongVowel(s.nucleus.ipa) || (s.coda?.length ?? 0) > 0)
    if (hasBody) wordRoles[pick] = 'anchor'
  }

  // Pick 0 or 1 unexpected mid-line caesura (beat-pocket drop at a surprising word boundary, NOT at line end!)
  let surpriseBreakWord = -1
  if (words.length >= 4 && rand() < variant.caesuraRate) {
    const modeRoll = rand()
    if (modeRoll < 0.38) {
      // Sharp 1–2 word opener jab, then sudden pocket drop ("Eyes wide — [drop] — I watch...")
      surpriseBreakWord = rand() < 0.55 ? 0 : 1
    } else if (modeRoll < 0.72) {
      // Dramatic suspense drop right BEFORE the final punchword ("...cuts through — [drop] — wire.")
      surpriseBreakWord = words.length - 2
    } else {
      // Asymmetric off-center mid-line cut
      surpriseBreakWord = Math.min(words.length - 2, Math.max(1, Math.floor(words.length * (0.35 + rand() * 0.35))))
    }
  }

  // Compute dynamic speech duration (seconds) for every syllable with short-vowel / Finnish hiatus guards
  const nSyl = syllables.length
  const rawDurs: number[] = new Array(nSyl).fill(0.1)
  const gapAfter: number[] = new Array(nSyl).fill(0)

  const minSylSec = 0.068
  const speed = effectivePace * gearPace
  const baseUnstressed = (0.088 + (rand() - 0.5) * 0.012) / speed
  const baseStressed = (0.128 + (rand() - 0.5) * 0.018) / speed

  let idx = 0
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!
    const role = wordRoles[w]!
    const isLastWord = w === words.length - 1
    for (let j = 0; j < word.length; j++, idx++) {
      const syl = word[j]!
      const next = syllables[idx + 1]
      const stress = syl.nucleus.stress ?? (j === 0 ? 1 : 0)
      const longV = isLongVowel(syl.nucleus.ipa)
      const hasCoda = (syl.coda?.length ?? 0) > 0
      const hasHeavyOnset = (syl.onset?.length ?? 0) >= 2
      const isPrimarySyl = stress >= 1 || j === 0

      // Hiatus check: open short vowel followed immediately by vowel-initial syllable
      const inHiatus =
        !longV && !hasCoda && next !== undefined && (next.onset?.length ?? 0) === 0

      let dur = stress >= 1 ? baseStressed : baseUnstressed
      if (role === 'fast') {
        dur *= 0.8
      } else if (role === 'anchor' && isPrimarySyl && (longV || hasCoda)) {
        // Deliberately leaned/stretched spoken anchor word contrasting against fast short bursts
        dur *= (1.42 + rand() * 0.38) * Math.min(1.25, variant.elasticity)
      }
      if (longV) dur *= 1.18
      if (hasCoda) dur *= 1.12
      if (hasHeavyOnset) dur *= 1.07
      if (isLastWord && j === word.length - 1 && role === 'anchor') dur *= 1.12

      // Loose rhythmic pocket pull (keeps groove without quantizing away speech elasticity)
      const unitSec = variant.pocket === 'triplet' ? beatSec / 3 : beatSec / 4
      const snapTarget = clamp(Math.round(dur / (unitSec * 0.5)) * (unitSec * 0.5), minSylSec, 0.27)
      dur = dur * 0.68 + snapTarget * 0.32
      if (variant.pocket === 'swung' && idx % 2 === 1) dur *= 0.93

      // Strict short-vowel / Finnish hiatus ceilings so speech NEVER sounds drawled or sung
      if (!longV && !hasCoda) {
        if (inHiatus) {
          dur = Math.min(dur, lang === 'fi' ? 0.094 : 0.105)
        } else if (syl.wordEnd) {
          dur = Math.min(dur, 0.13)
        } else {
          dur = Math.min(dur, 0.138)
        }
      } else {
        // Stretched anchor words with long vowels / codas can lean up to ~265 ms without singing
        const maxDur = role === 'anchor' && isPrimarySyl ? 0.265 : isLastWord && j === word.length - 1 ? 0.23 : 0.195
        dur = Math.min(dur, maxDur)
      }

      rawDurs[idx] = Math.max(minSylSec, dur)

      // Mid-line pauses: punctuation breaths + unexpected caesura beat-pocket drops
      if (idx < nSyl - 1) {
        const isWordFinal = j === word.length - 1
        if (isWordFinal && w === surpriseBreakWord) {
          // Unexpected caesura: sudden 0.24–0.52s drop right in the middle of the bar!
          gapAfter[idx] = clamp((0.25 + rand() * 0.27) / Math.sqrt(effectivePace), 0.22, 0.54)
        } else if (syl.phraseEnd) {
          // Punctuation breath — varied between quick crisp catch (0.14s) and airy pause (0.34s)
          gapAfter[idx] = clamp((0.14 + rand() * 0.2) / Math.sqrt(effectivePace), 0.13, 0.36)
        } else if (isWordFinal && role === 'anchor' && rand() < 0.32) {
          // Subtle beat breath after a heavy anchor word
          gapAfter[idx] = 0.085 + rand() * 0.065
        }
      }
    }
  }

  // Optional syncopated entry pickup on line 0 or after an airy drop (never repetitive)
  let leadRestBeats = 0
  if ((lineIndex === 0 || rand() < variant.pickupRate * 0.55) && rand() < variant.pickupRate) {
    leadRestBeats = rand() < 0.5 ? 0.25 : 0.5
  }
  const leadRestSec = leadRestBeats * beatSec

  // Decide organic, non-periodic trailing breath / seam duration — NO forced 4-bar box per line!
  const speechSec = rawDurs.reduce((a, b) => a + b, 0) + gapAfter.reduce((a, b) => a + b, 0)
  const rawBeats = (leadRestSec + speechSec) / beatSec

  let totalBeats: number
  if (isLastLine) {
    // Final line of the `flow` section snaps cumulative section beats to an exact integer bar (multiple of 4)
    // with at least 0.35s breath so drums/bass transition cleanly onto bar 1 of the next section.
    const minEndBeats = sectionBeat + rawBeats + Math.max(0.35 / beatSec, 0.5)
    const sectionEndBars = Math.max(1, Math.ceil(minEndBeats / 4))
    totalBeats = round4(sectionEndBars * 4 - sectionBeat)
  } else {
    // Free-flowing continuous cadence across barlines:
    // ~65% enjamb straight into the next line (tight 0.10–0.26s catch breath),
    // ~20% syncopated off-beat seam (0.30–0.55s),
    // ~15% unexpected airy pocket drop (0.85–1.8s letting beat+bass breathe alone!).
    const seamRoll = rand()
    let tailSec: number
    if (seamRoll < 0.65) {
      tailSec = 0.1 + rand() * 0.16
    } else if (seamRoll < 0.85) {
      tailSec = 0.3 + rand() * 0.25
    } else {
      tailSec = 0.85 + rand() * 0.95
    }
    // Snap line length to a 16th-note (0.25 beat) grid so entries lock tightly to the pocket while crossing barlines freely
    const wantedBeats = (leadRestSec + speechSec + tailSec) / beatSec
    totalBeats = round4(Math.max(1.0, Math.ceil(wantedBeats * 4) / 4))
  }

  // Build natural speech-cadence F0 contour (non-rising intra-word declination)
  const [regLo, regHi] = SPEECH_REGISTER[body]
  const tonicPc = ((tonic % 12) + 12) % 12
  const anchorCenter = regLo + 2.2 + variant.registerShift
  let bestAnchor = anchorCenter
  let bestDist = 99
  for (const offset of [0, 7, 3]) {
    const pc = (tonicPc + offset) % 12
    for (let m = Math.floor(regLo); m <= Math.ceil(regHi); m++) {
      if (((m % 12) + 12) % 12 === pc) {
        const d = Math.abs(m - anchorCenter)
        if (d < bestDist && m >= regLo + 0.8 && m <= regHi - 1.2) {
          bestDist = d
          bestAnchor = m
        }
      }
    }
  }
  const baseMidi = clamp(anchorCenter * 0.55 + bestAnchor * 0.45, regLo + 1.0, regHi - 1.2)
  const punct = linePunctuation(lyrics)
  const isFinalLine = lineIndex >= lineCount - 1

  const midis: number[] = new Array(nSyl).fill(baseMidi)
  let sIdx = 0
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!
    const role = wordRoles[w]!
    const wordFrac = words.length > 1 ? w / (words.length - 1) : 0
    const isLastWord = w === words.length - 1
    const phraseSlope = (0.5 - wordFrac) * 1.4
    const roleBoost = role === 'anchor' ? 0.7 : role === 'fast' ? -0.35 : 0
    const wordAccent =
      roleBoost +
      ((word[0]?.nucleus.stress ?? 1) >= 1 ? 0.45 + (rand() - 0.35) * 0.7 : -0.2 + (rand() - 0.5) * 0.45)
    let wordMidi = clamp(baseMidi + phraseSlope + wordAccent, regLo + 0.4, regHi)

    if (isLastWord) {
      if (punct === '?') {
        wordMidi = clamp(baseMidi + 0.35, regLo + 0.4, regHi)
      } else if (isFinalLine || punct === '!' || punct === '.') {
        wordMidi = clamp(wordMidi - (isFinalLine ? 0.95 : 0.45), regLo, regHi)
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
            : punct === '.' || punct === '!'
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

  // Pad trailing rest cleanly to `totalBeats`
  const used = notes.reduce((sum, [, b]) => sum + b, 0)
  const rem = round4(totalBeats - used)
  if (rem > 0.0005) {
    notes.push([0, rem])
  } else if (rem < -0.0005 && notes.length > 0) {
    // Expand `totalBeats` by 0.25-beat steps rather than squeezing syllables if rounding overshot
    const extra = Math.ceil(-rem * 4) / 4
    totalBeats = round4(totalBeats + extra)
    const pad = round4(totalBeats - used)
    if (pad > 0.0005) notes.push([0, pad])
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
 * behind the lead pocket, compressed to 80–86% staccato lengths, in a deeper
 * grounded register (~5–6 st below lead, or male chest floor under female lead),
 * zero vibrato, padded to the exact same beat total as the lead line.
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

  // Stagger +34–46 ms behind the lead pocket
  const lagBeats = (0.034 + rand() * 0.012) / beatSec
  const enterBeats = round4(startBeatBase + lagBeats)
  if (enterBeats >= scored.beats - 0.14) return undefined

  // Deep grounded hype register (~5–6 st below lead, clamped into hypeBody's low chest range)
  const [hypeLo, hypeHi] = SPEECH_REGISTER[hypeBody]
  const leadLastMidi = lastWord.midis[0] ?? SPEECH_REGISTER[leadBody][0] + 2
  const rawTarget =
    hypeBody === leadBody
      ? leadLastMidi - (4.8 + rand() * 1.4)
      : Math.min(leadLastMidi - 5.5, hypeLo + 2.0)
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

  const compress = 0.8 + rand() * 0.06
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
