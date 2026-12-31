// A Song's page says what it is (plan "A Song's page says what it is"). The
// Radio writes into /s/<n>/<slug> what the knob's panel would show once the
// Song plays: its name, its weather, key, choir, band, how it is heard, its
// length, and what the mind thought of it. Above the play button, in smaller
// print, it offers the Song by its number and its name. It adds a little
// structured data for anyone reading the page as a machine. Nothing it writes
// links to the Song's sound. Only a Song that has aired is told about:
// nothing from the future.

import type { Session } from 'archive'
// @ts-expect-error — shared browser ES module in packages/ui/public/roster.js
import { resolveSinger as resolveRosterSinger } from '../../ui/public/roster.js'

/** One singer in a Song's choir, as the collapsible singers drilldown shows them. */
export type CardSinger = {
  id?: string
  name: string
  body: 'female' | 'male' | 'child'
  role: 'lead' | 'harmony'
  archetype: string
  backstory: string
}

/** One part of a Song, as the structure drilldown shows it: its kind, length, and any own pace, mode, pattern, or motif. */
export type CardPart = {
  type: string
  seconds: number
  tempo?: number | null
  mode?: string
  pattern?: string
  motif?: string
  lines: number
  iteration: number
}

/** One active Tide reading on a Song's card. */
export type CardTide = {
  slug: string
  value: number
  phase: 'rising' | 'holding' | 'falling' | 'resting'
}

/** What a Song's page tells of it: the little of its Session the panel shows, kept instead of the Session, which is large. */
export type Card = {
  song: string
  /** The Arrangement the Song was made as, by its human title (older Songs before Arrangements were recorded used `The Song as it always was`). */
  arrangement: string
  /** The name the mind gave it, punctuation and all: the first line of the panel, and the page's title. */
  name?: string
  mood: string[]
  lang?: string
  mode: string
  tempo: number
  choir: string
  musicianism?: 'band' | 'imaginarium' | 'concrete' | 'direct' | 'soloist' | 'chamber'
  sound?: string
  tracks?: string[]
  pattern?: string
  motif?: string
  harmony?: string
  tides?: CardTide[]
  perspectives: { slug?: string; facet?: string; title: string; variant?: string }[]
  thought?: string
  seconds: number
  /** Its iterations, first and last, as the page counts them. */
  iterations?: { first: string; last: string; count: number }
  /** Its choir members resolved with archetype and backstory, for the compact SSR singers drilldown. */
  singers?: CardSinger[]
  /** Its parts in order, for the compact SSR structure drilldown. */
  parts?: CardPart[]
  /** What Rezzy says to introduce it, once an intro has been made: the Song's excerpt wherever it is quoted. */
  intro?: string
}

/** The human title of an Arrangement from its Session: explicit title, legacy default, or humanized slug. */
export function arrangementName(slug?: string, title?: string): string {
  if (title?.trim()) return title.trim()
  if (!slug || slug === 'the-song') return 'The Song as it always was'
  return slug
    .split('-')
    .map((word) => (word ? `${word[0]!.toUpperCase()}${word.slice(1)}` : word))
    .join(' ')
}

/** Summarizes the distinct harmonic progression styles recorded on a Session's guides, one per line. */
export function harmonyOf(guides?: Session['guides']): string {
  if (!guides?.length) return ''
  const seen: string[] = []
  for (const g of guides) {
    const prog = g?.progression
    if (!prog?.style) continue
    const label =
      prog.style === 'chromatic' && prog.chromatic
        ? `chromatic ${prog.chromatic}`
        : prog.from
          ? `${prog.style} (${prog.from})`
          : prog.style
    if (!seen.includes(label)) seen.push(label)
  }
  return seen.join('\n')
}

/** A Session's card, with the words of its intro if it has one. */
export function cardOf(session: Session, intro?: string): Card {
  const first = session.iterations?.[0]
  const last = session.iterations?.at(-1)
  const parts: CardPart[] = (session.iterations ?? []).flatMap((it, index) =>
    (it.parts ?? []).map((part) => ({
      type: part.type,
      seconds: Math.round(part.seconds),
      ...(part.tempo !== undefined ? { tempo: part.tempo } : {}),
      ...(part.mode ? { mode: part.mode } : {}),
      ...(part.pattern && part.pattern !== 'free' ? { pattern: part.pattern } : {}),
      ...(part.motif && part.motif !== 'free' ? { motif: part.motif } : {}),
      lines: part.lines?.length ?? 0,
      iteration: index + 1,
    })),
  )
  const singers: CardSinger[] = (session.singers ?? []).map((entry, idx) => {
    const profile = resolveRosterSinger(entry) as {
      id: string
      name: string
      body: 'female' | 'male' | 'child'
      archetype: string
      backstory: string
    }
    return {
      ...(entry.id ? { id: entry.id } : {}),
      name: profile.name,
      body: entry.body ?? profile.body,
      role: idx === 0 ? 'lead' : 'harmony',
      archetype: profile.archetype,
      backstory: profile.backstory,
    }
  })
  const harmony = harmonyOf(session.guides)
  const tides = first?.tides?.map(({ slug, value, phase }) => ({ slug, value, phase }))
  return {
    song: session.song,
    arrangement: arrangementName(session.arrangement, session.arrangementTitle),
    ...(session.name ? { name: session.name } : {}),
    mood: session.mood ?? [],
    ...(session.lang ? { lang: session.lang } : {}),
    mode: session.mode,
    tempo: session.tempo,
    choir: session.choir ?? '',
    ...(session.musicianism ? { musicianism: session.musicianism } : {}),
    ...(session.sound ? { sound: session.sound } : {}),
    ...(session.tracks?.length ? { tracks: session.tracks } : {}),
    ...(session.pattern ? { pattern: session.pattern } : {}),
    ...(session.motif ? { motif: session.motif } : {}),
    ...(harmony ? { harmony } : {}),
    ...(tides?.length ? { tides } : {}),
    perspectives: (session.perspectives ?? []).map(({ slug, facet, title, variant }) => ({
      ...(slug ? { slug } : {}),
      ...(facet ? { facet } : {}),
      title,
      ...(variant ? { variant } : {}),
    })),
    ...(session.thought ? { thought: session.thought } : {}),
    seconds: session.seconds,
    ...(first && last ? { iterations: { first: first.iteration, last: last.iteration, count: session.iterations.length } } : {}),
    ...(singers.length ? { singers } : {}),
    ...(parts.length ? { parts } : {}),
    ...(intro?.trim() ? { intro: intro.trim() } : {}),
  }
}

export const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/**
 * What a Song is titled by, wherever a crawler or a card quotes it: its name and its weather, the line
 * that tells what it is, and the radio last.
 */
export function headlineOf(card: Card, site: string): string {
  const name = card.name ?? `Song ${number(card.song)}`
  const weather = card.mood.join(' + ')
  return [name, ...(weather ? [weather] : []), site].join(' · ')
}

/** The most a description is, in characters: more is cut by whoever quotes it. */
const mostExcerpt = 300

/** How the Song moves in time across its parts: one tempo, a range, and/or free time. */
export function paceOf(card: Pick<Card, 'tempo' | 'parts'>): string {
  const tempi = card.parts?.length ? card.parts.map((part) => (part.tempo !== undefined ? part.tempo : card.tempo)) : [card.tempo]
  const numbers = [...new Set(tempi.filter((t): t is number => typeof t === 'number' && Number.isFinite(t)))].sort((a, b) => a - b)
  const free = tempi.includes(null)
  const pieces: string[] = []
  if (numbers.length === 1) pieces.push(`${numbers[0]} bpm`)
  else if (numbers.length > 1) pieces.push(`${numbers[0]}–${numbers.at(-1)} bpm`)
  if (free) pieces.push('free time')
  return pieces.join(', ') || `${card.tempo} bpm`
}

/** Whether a Song's parts vary in tempo from the Song's base. */
const variesTempo = (card: Pick<Card, 'tempo' | 'parts'>) =>
  (card.parts ?? []).some((part) => part.tempo !== undefined && part.tempo !== card.tempo)

/**
 * What a Song is excerpted by: the words Rezzy says to introduce it, whole sentences of them, and,
 * for a Song that has no intro yet, what is known of it.
 */
export function excerptOf(card: Card): string {
  if (!card.intro) {
    const mood = card.mood.join(' + ')
    const key = [card.mode, paceOf(card)].filter(Boolean).join(', ')
    const voiced = card.choir ? `, sung by ${card.choir}` : ''
    return `${mood ? `${mood}: ` : ''}${key}${voiced}. ${Math.round(card.seconds / 60)} minutes, received from far away.`
  }
  const intro = card.intro.replace(/\s+/g, ' ')
  if (intro.length <= mostExcerpt) return intro
  // cut where a sentence ends, or, if none ends in time, at a word
  const cut = intro.slice(0, mostExcerpt)
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return sentence > 80 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/**
 * The page's first line of text, which a crawler reads first and a search quotes, said as `words`: a
 * Song's excerpt on a Song's page, the radio's own tagline everywhere else. It is not drawn.
 */
export const aboutOf = (page: string, words: string): string =>
  page.replace(/(<p id="about"[^>]*>)[^<]*(<\/p>)/, (_, open: string, close: string) => `${open}${escaped(words)}${close}`)

/** A number as the page writes it. */
const number = (n: string) => BigInt(n).toLocaleString('en')

/** How long a Song is, for a person. */
const minutes = (seconds: number) => {
  const m = Math.max(1, Math.round(seconds / 60))
  return `${m} minute${m === 1 ? '' : 's'}`
}

/** Formats a Song's numeric identity: `1,232 (4,532 - 4,553)`, `1,232 (4,532)`, or just `3` when song === iteration. */
export function songLabelOf(song: string, firstIteration?: string, lastIteration?: string): string {
  const id = number(song)
  if (!firstIteration) return id
  const last = lastIteration ?? firstIteration
  if (firstIteration === last) {
    return firstIteration === song ? id : `${id} (${number(firstIteration)})`
  }
  return `${id} (${number(firstIteration)} - ${number(last)})`
}

/** Formats a duration in seconds concisely, e.g. `3m 02s` or `45s`. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const s = Math.max(1, Math.round(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`
}

/** Human language name when a Song is sung in a non-default language. */
const languageName = (lang?: string): string | undefined => {
  if (!lang || lang === 'en') return undefined
  if (lang === 'fi') return 'Finnish'
  if (lang === 'es') return 'Spanish'
  return lang
}

const musicianismDescriptions: Record<'band' | 'imaginarium' | 'concrete' | 'direct' | 'soloist' | 'chamber', string> = {
  band: 'curated instrument ensemble',
  imaginarium: 'unconstrained sonic translation',
  concrete: 'physical materials & room textures',
  direct: 'raw mood straight to MusicGen',
  soloist: 'single-instrument spotlight',
  chamber: 'intimate acoustic chamber ensemble',
}

const patternDescriptions: Record<string, string> = {
  free: 'roaming diatonic harmony',
  'pop-4': 'four-chord cyclic loop',
  folk: 'three-chord folk cycle',
  shuttle: 'two-chord rhythmic shuttle',
  drone: 'held modal pedal',
  'blues-8': 'eight-bar blues cycle',
  'blues-12': 'twelve-bar blues cycle',
  jazz: 'extended ii–V–I & turnarounds',
  chromatic: 'coloristic chromatic motion',
  andalusian: 'descending four-chord lament',
  canon: 'eight-chord contrapuntal canon',
  ostinato: 'hypnotic grounded pedal cycle',
}

const motifDescriptions: Record<string, string> = {
  free: 'through-composed melody',
  abab: 'alternating melodic hook',
  aab: 'call and answer bar form',
  aabb: 'paired melodic couplets',
  riff: 'recurring melodic riff',
  abac: 'question–answer–question–resolution',
  staircase: 'ascending sequential melodic steps',
  'call-response': 'high call with lower answer',
}

/** Resolves a Song's harmonic pattern(s) from per-part instances (or legacy Song field / Perspectives), defaulting to `free`. */
export function patternOf(
  perspectives?: readonly { slug?: string; variant?: string }[],
  explicit?: string,
  parts?: readonly { pattern?: string }[],
): { pattern: string; label: string } {
  const format = (id: string) => ({
    pattern: id,
    label: patternDescriptions[id] ? `${id}\n${patternDescriptions[id]}` : id,
  })
  const partPatterns: string[] = []
  for (const part of parts ?? []) {
    if (part.pattern && part.pattern !== 'free' && part.pattern in patternDescriptions && !partPatterns.includes(part.pattern)) {
      partPatterns.push(part.pattern)
    }
  }
  if (partPatterns.length === 1) return format(partPatterns[0]!)
  if (partPatterns.length > 1) return { pattern: partPatterns.join(' → '), label: partPatterns.join(' → ') }
  if (explicit && explicit in patternDescriptions) return format(explicit)
  for (const p of perspectives ?? []) {
    if (p.variant && p.variant in patternDescriptions) return format(p.variant)
    if (p.slug === 'progression-pop-loop') return format('pop-4')
    if (p.slug === 'progression-jazz-changes') return format('jazz')
    if (p.slug === 'progression-modal-drone') return format('drone')
    if (p.slug === 'progression-folk-shuttle') return format('folk')
    if (p.slug === 'progression-blues-cycle') return format('blues-12')
  }
  return format('free')
}

/** Resolves a Song's melodic motif(s) from per-part instances (or legacy Song field / Perspectives), defaulting to `free`. */
export function motifOf(
  perspectives?: readonly { slug?: string; variant?: string }[],
  explicit?: string,
  parts?: readonly { motif?: string }[],
): { motif: string; label: string } {
  const format = (id: string) => ({
    motif: id,
    label: motifDescriptions[id] ? `${id}\n${motifDescriptions[id]}` : id,
  })
  const partMotifs: string[] = []
  for (const part of parts ?? []) {
    if (part.motif && part.motif !== 'free' && part.motif in motifDescriptions && !partMotifs.includes(part.motif)) {
      partMotifs.push(part.motif)
    }
  }
  if (partMotifs.length === 1) return format(partMotifs[0]!)
  if (partMotifs.length > 1) return { motif: partMotifs.join(' → '), label: partMotifs.join(' → ') }
  if (explicit && explicit in motifDescriptions) return format(explicit)
  for (const p of perspectives ?? []) {
    if (p.slug === 'melody-motif-hook' && p.variant && p.variant in motifDescriptions) return format(p.variant)
  }
  return format('free')
}

/** Resolves a Song's musicianism strategy from its explicit field (or legacy Perspectives), defaulting to `band`. */
export function musicianismOf(
  perspectives?: readonly { slug?: string; facet?: string; title?: string }[],
  explicit?: string,
): {
  strategy: 'band' | 'imaginarium' | 'concrete' | 'direct' | 'soloist' | 'chamber'
  label: string
} {
  if (explicit && explicit in musicianismDescriptions) {
    const strategy = explicit as 'band' | 'imaginarium' | 'concrete' | 'direct' | 'soloist' | 'chamber'
    return { strategy, label: `${strategy}\n${musicianismDescriptions[strategy]}` }
  }
  for (const p of perspectives ?? []) {
    const slug = p.slug ?? ''
    const title = p.title ?? ''
    if (p.facet === 'musicianism' || slug.startsWith('musicianism-')) {
      if (slug.includes('imaginarium') || /imaginarium/i.test(title)) {
        return { strategy: 'imaginarium', label: `imaginarium\n${musicianismDescriptions.imaginarium}` }
      }
      if (slug.includes('concrete') || /concr[eè]te/i.test(title)) {
        return { strategy: 'concrete', label: `concrete\n${musicianismDescriptions.concrete}` }
      }
      if (slug.includes('direct') || /direct/i.test(title)) {
        return { strategy: 'direct', label: `direct\n${musicianismDescriptions.direct}` }
      }
      if (slug.includes('soloist') || /soloist/i.test(title)) {
        return { strategy: 'soloist', label: `soloist\n${musicianismDescriptions.soloist}` }
      }
      if (slug.includes('chamber') || /chamber/i.test(title)) {
        return { strategy: 'chamber', label: `chamber\n${musicianismDescriptions.chamber}` }
      }
    }
  }
  return { strategy: 'band', label: `band\n${musicianismDescriptions.band}` }
}

const tideDescriptors: Record<string, readonly [string, string]> = {
  'song-swing': ['light swing', 'triplet swing'],
  'song-push': ['pushed phrasing', 'syncopated push'],
  'song-bend': ['subtle bends', 'blue-note bends'],
  'song-voicing': ['7th chords', '7ths & 9ths'],
  'song-chord-pace': ['moving harmony', 'word-stress chords'],
  'song-departure': ['gentle detours', 'harmonic detours'],
  'song-grounding': ['grounded bass', 'root-position bass'],
  'song-repeat': ['recurring motifs', 'repeated hooks'],
  'song-leap': ['open intervals', 'wide triad leaps'],
  'harmony-lift': ['open harmonies', 'lifted harmonies'],
  'harmony-tension': ['colored harmonies', 'close jazz shells'],
  'verse-wordiness': ['full verses', 'dense verses'],
  'chorus-wordiness': ['full chorus', 'dense chorus'],
  'verse-ceiling': ['rising verse register', 'high verse register'],
  'chorus-ceiling': ['lifted chorus', 'soaring chorus'],
}

const tidePhaseGlyph: Record<string, string> = { rising: '\u00a0↗', holding: '\u00a0—', falling: '\u00a0↘' }

/** Translates a non-numeric Tide reading into human-readable musical language. */
function describeTide(slug: string, strength: number): string {
  if (slug === 'song-bounce') {
    if (strength >= 0.85) return 'fanfare rhythm'
    if (strength >= 0.7) return 'gallop rhythm'
    if (strength >= 0.55) return 'march rhythm'
    return 'stride rhythm'
  }
  const pair = tideDescriptors[slug]
  if (pair) return strength >= 0.68 ? pair[1] : pair[0]
  const name = slug.replace(/^(song|verse|chorus|harmony)-/, '').replace(/-/g, ' ')
  return strength >= 0.68 ? `strong ${name}` : name
}

/** Summarizes the strongest active Tides shaping a Song in human-readable terms, one per line. */
export function tidesSummary(tides?: readonly CardTide[]): string {
  if (!tides?.length) return ''
  const active: { text: string; strength: number; glyph: string }[] = []
  for (const t of tides) {
    if (!t || t.phase === 'resting' || !Number.isFinite(t.value)) continue
    let strength: number
    if (t.slug === 'verse-ceiling') strength = Math.max(0, Math.min(1, (5 - t.value) / 3))
    else if (t.slug === 'chorus-ceiling') strength = Math.max(0, Math.min(1, (3 - t.value) / 3))
    else if (t.value >= 0 && t.value <= 1) strength = t.value
    else continue
    if (strength < 0.35) continue
    active.push({ text: describeTide(t.slug, strength), strength, glyph: tidePhaseGlyph[t.phase] ?? '' })
  }
  active.sort((a, b) => b.strength - a.strength)
  return active
    .slice(0, 5)
    .map(({ text, glyph }) => `${text}${glyph}`)
    .join('\n')
}

const compactRows = new Set(['name', 'song', 'arrangement', 'key', 'length', 'language', 'parts'])

/** The panel's top identity rows, as the page's tellDetails() writes them. */
export function rowsOf(card: Card): [string, string][] {
  const { iterations } = card
  return [
    ...(card.name ? [['name', card.name] as [string, string]] : []),
    ['song', songLabelOf(card.song, iterations?.first, iterations?.last)],
  ]
}

/** The collapsible mood section: summary preview and stacked weather, key, and language rows. */
export function moodSectionOf(card: Card): { preview: string; rows: [string, string][] } | undefined {
  const preview = card.mood.join(' + ')
  const weather = card.mood.join('\n')
  const key = [card.mode, paceOf(card)].filter(Boolean).join(', ')
  const lang = languageName(card.lang)
  const rows: [string, string][] = [
    ...(weather ? [['weather', weather] as [string, string]] : []),
    ...(key ? [['key', key] as [string, string]] : []),
    ...(lang ? [['language', lang] as [string, string]] : []),
  ]
  if (!rows.length) return undefined
  return { preview: preview || key, rows }
}

/** The collapsible composition section (the plan): arrangement, pattern, motif, harmony, perspectives, and human-readable tides. */
export function compositionSectionOf(card: Card): { preview: string; rows: [string, string][] } {
  const { label: patternLabel } = patternOf(card.perspectives, card.pattern, card.parts)
  const { label: motifLabel } = motifOf(card.perspectives, card.motif, card.parts)
  const heard = card.perspectives.length
    ? card.perspectives.map(({ title, variant }) => (variant ? `${title}: ${variant}` : title)).join('\n')
    : ''
  const tides = tidesSummary(card.tides)
  const rows: [string, string][] = [
    ['arrangement', card.arrangement],
    ['pattern', patternLabel],
    ['motif', motifLabel],
    ...(card.harmony ? [['harmony', card.harmony] as [string, string]] : []),
    ...(heard ? [['heard', heard] as [string, string]] : []),
    ...(tides ? [['tides', tides] as [string, string]] : []),
  ]
  return { preview: card.arrangement, rows }
}

/** The collapsible structure section (the result): length, pass/part count, and per-part timeline. */
export function structureSectionOf(card: Card): {
  preview: string
  rows: [string, string][]
  items: { label: string; meta: string }[]
} | undefined {
  const dur = formatDuration(card.seconds)
  const structure = partsOf(card)
  const items = structure?.items ?? []
  const passes = card.iterations?.count ?? 1
  const partsLabel = items.length ? `${items.length} part${items.length === 1 ? '' : 's'}` : ''
  const passesLabel = passes > 1 && items.length ? `${passes} iterations, ${partsLabel}` : partsLabel
  const rows: [string, string][] = [
    ...(dur ? [['length', dur] as [string, string]] : []),
    ...(passesLabel ? [['parts', passesLabel] as [string, string]] : []),
  ]
  if (!rows.length && !items.length) return undefined
  return {
    preview: [partsLabel, dur].filter(Boolean).join(' · '),
    rows,
    items,
  }
}

/** The collapsible musicianism section: strategy, MusicGen prompt, and active tracks. */
export function musicianismSectionOf(card: Card): { preview: string; rows: [string, string][] } {
  const { strategy, label } = musicianismOf(card.perspectives, card.musicianism)
  const prompt = card.sound || (strategy === 'direct' && card.mood.length ? `${card.mood.join(', ')}, instrumental` : '')
  const tracks = ['bed', 'voice', ...(card.tracks ?? [])].join(', ')
  const rows: [string, string][] = [
    ['strategy', label],
    ...(prompt ? [['prompt', prompt] as [string, string]] : []),
    ['tracks', tracks],
  ]
  return { preview: strategy, rows }
}

/** The collapsible choir drilldown: preview count, resolved singer entries, or legacy choir text. */
export function choirOf(card: Card): { preview: string; summary: string; items: CardSinger[]; note?: string } | undefined {
  const singers = card.singers
  if (!singers?.length) {
    if (!card.choir) return undefined
    return { preview: 'ensemble', summary: 'choir · ensemble', items: [], note: card.choir }
  }
  const preview = `${singers.length} voice${singers.length === 1 ? '' : 's'}`
  return {
    preview,
    summary: `choir · ${preview}`,
    items: singers,
  }
}

/** @deprecated Alias kept for callers importing `singersOf`. */
export const singersOf = choirOf

/** The collapsible structure drilldown: summary label and per-part rows, SSR'd for crawlers while keeping the panel compact. */
export function partsOf(card: Card): { summary: string; items: { label: string; meta: string }[] } | undefined {
  const parts = card.parts
  if (!parts?.length) return undefined
  const passes = card.iterations?.count ?? new Set(parts.map((p) => p.iteration)).size
  const summary =
    passes > 1
      ? `structure · ${passes} iterations, ${parts.length} parts`
      : `structure · ${parts.length} part${parts.length === 1 ? '' : 's'}`
  const showPace = variesTempo(card)
  const items = parts.map((part) => {
    const tempo = part.tempo !== undefined ? part.tempo : card.tempo
    const pace = tempo === null ? 'free time' : `${tempo} bpm`
    const meta = [
      `${Math.max(1, Math.round(part.seconds))}s`,
      ...(showPace ? [pace] : []),
      ...(part.mode && part.mode !== card.mode ? [part.mode] : []),
      ...(part.pattern && part.pattern !== 'free' ? [part.pattern] : []),
      ...(part.motif && part.motif !== 'free' ? [part.motif] : []),
      ...(part.lines > 0 ? [`${part.lines} line${part.lines === 1 ? '' : 's'}`] : []),
    ].join(' · ')
    return { label: part.type, meta }
  })
  return { summary, items }
}

/** An ISO 8601 duration, as schema.org reads one. */
const duration = (seconds: number) => {
  const s = Math.round(seconds)
  return `PT${Math.floor(s / 60)}M${s % 60}S`
}

/** The Song as structured data, schema.org's MusicRecording, safe inside a script element. */
export function structured(card: Card, url: string, { site = 'ikuradio', lang = 'en' }: { site?: string; lang?: string } = {}): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'MusicRecording',
    name: card.name ?? `Song ${number(card.song)}`,
    url,
    duration: duration(card.seconds),
    keywords: card.mood.join(', '),
    ...(card.intro ? { description: excerptOf(card) } : {}),
    inLanguage: lang,
    byArtist: { '@type': 'MusicGroup', name: site },
  }
  // nothing in it can close the script, or open a comment
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
}

/** What the page says of the Song it offers, above the play button: its number, and its name when it has one. */
const offeredOf = (card: Card, unit = 'Song') => `${unit} ${number(card.song)}${card.name ? ` · ${card.name}` : ''}`

const renderDlRows = (rows: readonly [string, string][]) =>
  rows
    .map(([name, value]) => {
      const cls = compactRows.has(name) ? '' : ' class="wide"'
      return `<dt${cls}>${escaped(name)}</dt><dd${cls}>${escaped(value)}</dd>`
    })
    .join('')

/**
 * The page, telling what it knows of a Song that has aired: the number and
 * name offered above the play button, the panel's identity rows and collapsible
 * sections marked as served so the page keeps them until it plays, the mind's
 * thought, and the structured data beside the social tags. A Song not yet aired,
 * `undefined`, is told nothing, and the page is as it was.
 */
export function speak(
  page: string,
  card: Card | undefined,
  url: string,
  unit = 'Song',
  meta: { site?: string; lang?: string } = {},
): string {
  if (!card) return page
  const rows = renderDlRows(rowsOf(card))
  // replaced by functions, so that a `$` in a Song's words is only a `$`
  let told = page
    .replace('<p id="offered" hidden></p>', () => `<p id="offered" data-served>${escaped(offeredOf(card, unit))}</p>`)
    .replace('<dl id="details"></dl>', () => `<dl id="details" data-served>${rows}</dl>`)
  const moodSection = moodSectionOf(card)
  if (moodSection) {
    told = told.replace(
      /<details id="mood"[^>]*hidden>[\s\S]*?<\/details>/,
      () =>
        `<details id="mood" class="panel-section" data-served><summary><span class="section-label">mood</span><span class="section-preview">${escaped(moodSection.preview)}</span></summary><dl class="section-dl">${renderDlRows(moodSection.rows)}</dl></details>`,
    )
  }
  const compSection = compositionSectionOf(card)
  told = told.replace(
    /<details id="composition"[^>]*hidden>[\s\S]*?<\/details>/,
    () =>
      `<details id="composition" class="panel-section" data-served><summary><span class="section-label">composition</span><span class="section-preview">${escaped(compSection.preview)}</span></summary><dl class="section-dl">${renderDlRows(compSection.rows)}</dl></details>`,
  )
  const structSection = structureSectionOf(card)
  if (structSection) {
    const list = structSection.items
      .map(({ label, meta }) => `<li><span class="part-type">${escaped(label)}</span><span class="part-meta">${escaped(meta)}</span></li>`)
      .join('')
    told = told.replace(
      /<details id="structure"[^>]*hidden>[\s\S]*?<\/details>/,
      () =>
        `<details id="structure" class="panel-section" data-served><summary><span class="section-label">structure</span><span class="section-preview">${escaped(structSection.preview)}</span></summary><dl class="section-dl">${renderDlRows(structSection.rows)}</dl><ol class="parts-list">${list}</ol></details>`,
    )
  }
  const musSection = musicianismSectionOf(card)
  told = told.replace(
    /<details id="musicianism"[^>]*hidden>[\s\S]*?<\/details>/,
    () =>
      `<details id="musicianism" class="panel-section" data-served><summary><span class="section-label">musicianism</span><span class="section-preview">${escaped(musSection.preview)}</span></summary><dl class="section-dl">${renderDlRows(musSection.rows)}</dl></details>`,
  )
  const choirList = choirOf(card)
  if (choirList) {
    const noteHtml = choirList.note ? `<p class="section-note">${escaped(choirList.note)}</p>` : '<p class="section-note" hidden></p>'
    const list = choirList.items
      .map((s) => {
        const meta = `${s.role} · ${s.body}`
        const story = [s.archetype, s.backstory].filter(Boolean).join(' — ')
        return `<li><span class="singer-head"><span class="singer-name">${escaped(s.name)}</span><span class="singer-meta">${escaped(meta)}</span></span>${story ? `<span class="singer-story">${escaped(story)}</span>` : ''}</li>`
      })
      .join('')
    told = told.replace(
      /<details id="choir"[^>]*hidden>[\s\S]*?<\/details>/,
      () =>
        `<details id="choir" class="panel-section" data-served><summary><span class="section-label">choir</span><span class="section-preview">${escaped(choirList.preview)}</span></summary>${noteHtml}<ol>${list}</ol></details>`,
    )
  }
  if (card.thought) {
    told = told.replace(
      /<figure id="thought" hidden>([\s\S]*?)<p><\/p>/,
      (_, between: string) => `<figure id="thought">${between}<p>${escaped(card.thought!)}</p>`,
    )
  }
  return told.replace('</head>', () => `  <script type="application/ld+json">${structured(card, url, meta)}</script>\n  </head>`)
}

/** One Song summarized for a playlist's SSR page and API payload. */
export type PlaylistEntry = {
  song: string
  name?: string
  slug?: string
  arrangement?: string
  seconds: number
}

/** Plain description for a playlist's meta tags and `#about`. */
export function playlistExcerptOf(entries: readonly PlaylistEntry[]): string {
  const total = entries.reduce((sum, item) => sum + item.seconds, 0)
  const count = `${entries.length} song${entries.length === 1 ? '' : 's'}`
  const titles = entries
    .slice(0, 6)
    .map((item) => item.name ?? `Song ${number(item.song)}`)
    .join(', ')
  const more = entries.length > 6 ? `, and ${entries.length - 6} more` : ''
  return `${count} (${minutes(total)}): ${titles}${more}.`
}

/**
 * The page, telling what it knows of a playlist at `/p/<slug>`: offered line,
 * knob details with tracklist, and schema.org MusicPlaylist structured data.
 */
export function speakPlaylist(page: string, entries: readonly PlaylistEntry[], url: string, site = 'ikuradio'): string {
  if (!entries.length) return page
  const totalSeconds = entries.reduce((sum, item) => sum + item.seconds, 0)
  const count = `${entries.length} song${entries.length === 1 ? '' : 's'}`
  const offered = `Playlist · ${count}`
  const rows: [string, string][] = [
    ['playlist', `${count}, ${minutes(totalSeconds)}`],
    ...entries.map((item, i): [string, string] => [
      `${i + 1}`,
      `${item.name ?? `Song ${number(item.song)}`}${item.arrangement ? ` · ${item.arrangement}` : ''}`,
    ]),
  ]
  const detailsHtml = rows.map(([k, v]) => `<dt>${escaped(k)}</dt><dd>${escaped(v)}</dd>`).join('')
  const data = {
    '@context': 'https://schema.org',
    '@type': 'MusicPlaylist',
    name: `Playlist · ${count}`,
    numTracks: entries.length,
    url,
    track: entries.map((item) => ({
      '@type': 'MusicRecording',
      name: item.name ?? `Song ${number(item.song)}`,
      duration: duration(item.seconds),
      byArtist: { '@type': 'MusicGroup', name: site },
    })),
  }
  const ld = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  return page
    .replace('<p id="offered" hidden></p>', () => `<p id="offered" data-served>${escaped(offered)}</p>`)
    .replace('<dl id="details"></dl>', () => `<dl id="details" data-served>${detailsHtml}</dl>`)
    .replace('</head>', () => `  <script type="application/ld+json">${ld}</script>\n  </head>`)
}

/** Compiled Frequency promo catalog (kind lead sentences + record/mood/singer promos). */
export type FrequencyCatalog = {
  kinds: Record<string, string>
  entries: Record<string, { kind: string; promo: string }>
}

/**
 * Evergreen OpenGraph / meta description for a Frequency (no volatile song count):
 * combines the kind-level opening sentence from `.arkku` with the record or mood's own promo.
 */
export function frequencyExcerptOf(
  frequency: { slug?: string; name: string },
  site = 'ikuradio',
  catalog?: FrequencyCatalog,
): string {
  const entry = frequency.slug ? catalog?.entries[frequency.slug] : undefined
  if (entry) {
    const lead = catalog?.kinds[entry.kind]
    return lead ? `${lead} ${entry.promo}` : entry.promo
  }
  const moodLead = catalog?.kinds.mood ?? 'This frequency collects songs sharing a particular mood.'
  return `${moodLead} ${frequency.name} plays endlessly in sync on ${site}, evolving as new matching songs air.`
}

/**
 * The page, telling what it knows of a Frequency at `/f/<slug>`: offered line,
 * knob summary, and schema.org RadioChannel structured data (evergreen description, no count in OG/JSON-LD).
 */
export function speakFrequency(
  page: string,
  frequency: { slug: string; name: string; count: number },
  url: string,
  site = 'ikuradio',
  catalog?: FrequencyCatalog,
): string {
  const count = `${frequency.count.toLocaleString('en')} song${frequency.count === 1 ? '' : 's'}`
  const offered = `${frequency.name} · ${count}`
  const rows: [string, string][] = [
    ['frequency', frequency.name],
    ['songs', count],
  ]
  const detailsHtml = rows.map(([k, v]) => `<dt>${escaped(k)}</dt><dd>${escaped(v)}</dd>`).join('')
  const data = {
    '@context': 'https://schema.org',
    '@type': 'RadioChannel',
    name: `${frequency.name} · ${site}`,
    description: frequencyExcerptOf(frequency, site, catalog),
    url,
  }
  const ld = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  return page
    .replace('<p id="offered" hidden></p>', () => `<p id="offered" data-served>${escaped(offered)}</p>`)
    .replace('<dl id="details"></dl>', () => `<dl id="details" data-served>${detailsHtml}</dl>`)
    .replace('</head>', () => `  <script type="application/ld+json">${ld}</script>\n  </head>`)
}

/**
 * The page, telling what it knows of an eternal mathematical playlist at `/m/<slug>`:
 * offered line (`Name · formula`), knob details with the first page of numbered tracks,
 * and schema.org MusicPlaylist structured data with evergreen description.
 */
export function speakMathPlaylist(
  page: string,
  seq: { slug: string; name: string; formula: string; description: string },
  entries: readonly PlaylistEntry[],
  hasMore: boolean,
  url: string,
  site = 'ikuradio',
  nextSong?: string,
): string {
  const offered = `${seq.name} · ${seq.formula}`
  const rows: [string, string][] = [
    ['sequence', `${seq.name} (${seq.formula})`],
    ...entries.map((item): [string, string] => [
      `#${number(item.song)}`,
      `${item.name ?? `Song ${number(item.song)}`}${item.arrangement ? ` · ${item.arrangement}` : ''}`,
    ]),
    ...(hasMore
      ? [['…', 'and more as the sequence continues'] as [string, string]]
      : nextSong
        ? [['next', `Song ${number(nextSong)} (waiting)`] as [string, string]]
        : []),
  ]
  const detailsHtml = rows.map(([k, v]) => `<dt>${escaped(k)}</dt><dd>${escaped(v)}</dd>`).join('')
  const data = {
    '@context': 'https://schema.org',
    '@type': 'MusicPlaylist',
    name: `${seq.name} · ${site}`,
    description: seq.description,
    url,
    ...(entries.length
      ? {
          track: entries.map((item) => ({
            '@type': 'MusicRecording',
            name: item.name ?? `Song ${number(item.song)}`,
            duration: duration(item.seconds),
            byArtist: { '@type': 'MusicGroup', name: site },
          })),
        }
      : {}),
  }
  const ld = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  return page
    .replace('<p id="offered" hidden></p>', () => `<p id="offered" data-served>${escaped(offered)}</p>`)
    .replace('<dl id="details"></dl>', () => `<dl id="details" data-served>${detailsHtml}</dl>`)
    .replace('</head>', () => `  <script type="application/ld+json">${ld}</script>\n  </head>`)
}
