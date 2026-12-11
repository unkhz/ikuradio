// Frequencies (plan "Frequencies: Synchronized Evolving Stations"):
// Named, Archive-derived synchronized radio stations at `/f/<slug>` that emerge
// automatically once at least `MIN_FREQUENCY_SONGS` (7) revealed Songs share a
// causal property (structured parameters or recurring MusicGen mood inputs).
//
// Post-hoc mind text (`name`, `thought`) and song lyrics are NEVER consulted
// for Frequency membership. Every listener tuned to `/f/<slug>` hears the exact
// same Song at the exact same second via a lazy, deterministic per-cycle shuffle.

import { slugOf, type Session } from 'archive'
import { arrangementName, motifOf, musicianismOf, patternOf } from './speaks.js'
import { endOf, type Airing } from './tactus.js'
import { foldDiacritics, pgTokensOf } from './store.js'
import { modeName, parseSearchQuery } from './cache.js'

/** Minimum revealed Songs required before a signal crystallizes into a Frequency on the dial. */
export const MIN_FREQUENCY_SONGS = 7

/** One causal Frequency tag extracted from a Session. */
export type FrequencyTag = {
  slug: string
  name: string
}

/** Public summary of an eligible Frequency for discovery, search suggestions, and SSR. */
export type FrequencyInfo = {
  slug: string
  name: string
  count: number
}

/** Minimal candidate row needed by `FrequencyDeck` to schedule synchronized playback. */
export type FrequencyCandidate = {
  song: string
  seconds: number
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/

/** Extracts a valid Frequency slug from `/f/<slug>`, or undefined otherwise. */
export function frequencyAsked(pathname: string): string | undefined {
  const match = /^\/f\/([a-z0-9][a-z0-9-]{0,119})$/.exec(pathname)
  return match?.[1]
}

/** Normalizes any identifier or phrase into an ASCII kebab-case Frequency slug. */
export function frequencySlugOf(raw: string): string | undefined {
  const folded = foldDiacritics(raw)
  const slug = slugOf(folded).replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-')
  if (!slug || slug.length < 2 || slug.length > 80 || !SLUG_RE.test(slug)) return undefined
  return slug
}

function titleCase(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

const musicianismNames: Record<string, string> = {
  band: 'Band',
  imaginarium: 'Imaginarium',
  concrete: 'Musique Concrète',
  direct: 'Direct',
}

const patternNames: Record<string, string> = {
  'pop-4': '4-Pop',
  folk: 'Folk',
  shuttle: 'Shuttle',
  'blues-8': '8-Bar Blues',
  'blues-12': '12-Bar Blues',
  jazz: 'Jazz',
  drone: 'Drone',
  chromatic: 'Chromatic',
}

const motifNames: Record<string, string> = {
  aab: 'AAB',
  aabb: 'AABB',
  abab: 'ABAB',
  riff: 'Riff',
}

const trackNames: Record<string, string> = {
  drone: 'Drone',
  pulse: 'Pulse',
}

const languageNames: Record<string, string> = {
  fi: 'Finnish',
  sv: 'Swedish',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  ja: 'Japanese',
  la: 'Latin',
}

/**
 * Extracts every causal Frequency tag from a Session:
 * - Structured parameters: Perspectives, Arrangement, Mode, Singers, Musicianism, Patterns, Motifs, Tracks, Language
 * - Generative MusicGen inputs: Mood descriptions (eligible only once >= 7 Songs share the exact mood)
 *
 * Strictly ignores post-hoc mind outputs (`name`, `thought`) and song lyrics.
 * Natural overlaps (e.g. `drone` as Track + Pattern, or `finnish` as Perspective + `lang: 'fi'`)
 * merge cleanly onto the same slug, preferring structured human names.
 */
export function frequenciesOf(session: Session): FrequencyTag[] {
  const bySlug = new Map<string, string>()
  const add = (rawSlug: string | undefined, name: string | undefined, priority = true) => {
    if (!rawSlug || !name?.trim()) return
    const slug = frequencySlugOf(rawSlug)
    if (!slug) return
    if (priority || !bySlug.has(slug)) bySlug.set(slug, name.trim())
  }

  // 1. Perspectives (merging `lang-finnish` onto `finnish` so the words speak for themselves)
  for (const p of session.perspectives ?? []) {
    if (p.slug === 'lang-finnish') {
      add('finnish', 'Finnish')
    } else {
      add(p.slug, p.title)
    }
  }

  // 2. Arrangement
  const arrSlug = session.arrangement ?? 'the-song'
  const arrTitle = arrangementName(session.arrangement, session.arrangementTitle)
  add(arrSlug, arrTitle)

  // 3. Mode
  if (session.mode) {
    add(session.mode, modeName(session.mode))
  }

  // 4. Singers (named roster singers only; skip unnamed legacy prototypes)
  for (const s of session.singers ?? []) {
    const id = s.id?.trim()
    const name = s.name?.trim()
    if (id && name) add(id, name)
    else if (name) add(name, name)
  }

  // 5. Musicianism strategy
  const strategy = musicianismOf(session.perspectives, session.musicianism).strategy
  if (strategy) {
    add(strategy, musicianismNames[strategy] ?? titleCase(strategy))
  }

  // 6. Patterns & Motifs (song-level + per-part, excluding 'free' and arrow summaries)
  const allParts = (session.iterations ?? []).flatMap((it) => it.parts ?? [])
  const resolvedPattern = patternOf(session.perspectives, session.pattern, allParts).pattern
  if (resolvedPattern && resolvedPattern !== 'free' && !resolvedPattern.includes('→')) {
    add(resolvedPattern, patternNames[resolvedPattern] ?? titleCase(resolvedPattern.replace(/-/g, ' ')))
  }
  const resolvedMotif = motifOf(session.perspectives, session.motif, allParts).motif
  if (resolvedMotif && resolvedMotif !== 'free' && !resolvedMotif.includes('→')) {
    add(resolvedMotif, motifNames[resolvedMotif] ?? resolvedMotif.toUpperCase())
  }
  for (const part of allParts) {
    if (part.pattern && part.pattern !== 'free') {
      add(part.pattern, patternNames[part.pattern] ?? titleCase(part.pattern.replace(/-/g, ' ')))
    }
    if (part.motif && part.motif !== 'free') {
      add(part.motif, motifNames[part.motif] ?? part.motif.toUpperCase())
    }
  }

  // 7. Non-default Tracks (e.g. `drone` merges naturally with pattern `drone`)
  for (const track of session.tracks ?? []) {
    add(track, trackNames[track] ?? titleCase(track))
  }

  // 8. Non-default Language (e.g. `fi` -> `finnish` / "Finnish")
  const lang = session.lang?.trim().toLowerCase()
  if (lang && lang !== 'en') {
    const langName = languageNames[lang] ?? lang.toUpperCase()
    add(langName, langName)
  }

  // 9. Causal MusicGen inputs (`mood` descriptions + `sound` band/Imaginarium prompts);
  // lower priority on slug collision with structured props, and only emerge on the dial once >= 7 Songs share them.
  for (const mood of session.mood ?? []) {
    const cleaned = mood.trim()
    if (!cleaned) continue
    add(cleaned, titleCase(cleaned), false)
  }
  if (session.sound?.trim()) {
    add(session.sound.trim(), titleCase(session.sound.trim()), false)
  }

  return [...bySlug.entries()].map(([slug, name]) => ({ slug, name }))
}

/**
 * Matches a listener's search query `q` against eligible Frequencies (zero extra requests).
 * Supports exact `key:value` queries (`choir:tessa`, `heard:finnish`, `music:concrete`, `arr:"long breath"`),
 * exact slugs (`harmony-parallel`), and close human words (`parallel harmony`, `tessa`, `concrete`).
 */
export function suggestFrequency(rawQuery: string | undefined, frequencies: readonly FrequencyInfo[]): FrequencyInfo | undefined {
  if (!rawQuery || !frequencies.length) return undefined
  const parsed = parseSearchQuery(rawQuery)
  if (!parsed || parsed.clauses.length === 0) return undefined

  // Build candidate query string: if a single key:value clause with one value, match that value;
  // otherwise match the full plain text query.
  let needle: string | undefined
  if (parsed.clauses.length === 1 && parsed.clauses[0]!.values.length === 1) {
    needle = parsed.clauses[0]!.values[0]!.text
  } else if (parsed.clauses.every((c) => !c.field && c.values.length === 1)) {
    needle = parsed.clauses.map((c) => c.values[0]!.text).join(' ')
  } else {
    return undefined
  }

  const needleSlug = frequencySlugOf(needle)
  const needleTokens = pgTokensOf(needle)
  if (!needleTokens.length) return undefined

  let best: { freq: FrequencyInfo; score: number } | undefined
  for (const freq of frequencies) {
    if (freq.count < MIN_FREQUENCY_SONGS) continue
    const nameTokens = pgTokensOf(freq.name)
    const slugTokens = pgTokensOf(freq.slug)
    const allTokens = new Set([...nameTokens, ...slugTokens])

    let score = 0
    if (needleSlug && freq.slug === needleSlug) {
      score = 100
    } else if (foldDiacritics(freq.name) === foldDiacritics(needle).trim()) {
      score = 95
    } else if (needleSlug && (freq.slug.endsWith(`-${needleSlug}`) || freq.slug.startsWith(`${needleSlug}-`))) {
      // e.g. `long-breath` -> `the-long-breath`, `finnish` -> `lang-finnish`
      score = 80
    } else if (needleTokens.every((t) => allTokens.has(t))) {
      // Close word match: every query word is an exact token of the Frequency's name or slug
      const coverage = needleTokens.length / Math.max(1, nameTokens.length)
      if (coverage >= 0.45 || needleTokens.length >= 2) {
        score = Math.round(50 + coverage * 25)
      }
    } else if (needleTokens.length === 1 && needleTokens[0]!.length >= 4) {
      // Prefix match on a distinctive single word (e.g. `imagin` -> `Imaginarium`, `concret` -> `Musique Concrète`)
      const tok = needleTokens[0]!
      if (nameTokens.some((t) => t.startsWith(tok)) || slugTokens.some((t) => t.startsWith(tok))) {
        const coverage = 1 / Math.max(1, nameTokens.length)
        if (coverage >= 0.5) score = 45
      }
    }

    if (score > 0 && (!best || score > best.score || (score === best.score && freq.count > best.freq.count))) {
      best = { freq, score }
    }
  }
  return best?.freq
}

/** Deterministic 64-bit FNV-1a hash for age-independent per-cycle Frequency shuffling. */
function hash64(input: string): bigint {
  let h = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  const mask = 0xffffffffffffffffn
  for (let i = 0; i < input.length; i++) {
    h ^= BigInt(input.charCodeAt(i))
    h = (h * prime) & mask
  }
  return h
}

/**
 * Deterministic age-independent shuffle for `(slug, cycle)`.
 * Guarantees `result[0] !== avoidFirst` whenever `songs.length > 1` so cycle boundaries never repeat back-to-back.
 */
export function shuffleCycle(slug: string, cycle: number, songs: readonly string[], avoidFirst?: string): string[] {
  const unique = [...new Set(songs)]
  const keyed = unique.map((song) => ({ song, key: hash64(`${slug}:${cycle}:${song}`) }))
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.song < b.song ? -1 : a.song > b.song ? 1 : 0))
  const out = keyed.map((x) => x.song)
  if (avoidFirst && out.length > 1 && out[0] === avoidFirst) {
    const tmp = out[0]!
    out[0] = out[1]!
    out[1] = tmp
  }
  return out
}

type FrequencyState = {
  slug: string
  cycle: number
  order: string[]
  cursor: number
  seen: Set<string>
  playing?: Airing
  next?: Airing
  lastPlayed?: string
}

/** How early before `endOf(playing)` a Frequency schedules and locks its `next` Song (45 seconds). */
export const FREQUENCY_NEXT_LEAD_MS = 45_000

/**
 * Lazy, on-demand synchronized Tactus manager for all active Frequencies.
 * Holds a bounded LRU of active stations (0 CPU/memory when nobody listens).
 * - `playing` is locked once begun and NEVER interrupted mid-Song.
 * - Newly aired Songs matching the Frequency are woven deterministically into the unplayed remainder of the current cycle.
 * - Cycle boundaries use a fresh seed and swap to prevent back-to-back repeats.
 */
export class FrequencyDeck {
  private readonly states = new Map<string, FrequencyState>()

  constructor(
    private readonly maxActive = 500,
    private readonly minSongs = MIN_FREQUENCY_SONGS,
  ) {}

  private touch(slug: string, state: FrequencyState) {
    this.states.delete(slug)
    this.states.set(slug, state)
    if (this.states.size > this.maxActive) {
      const oldest = this.states.keys().next().value
      if (oldest !== undefined) this.states.delete(oldest)
    }
  }

  private nextSongFrom(state: FrequencyState, candidateSet: ReadonlySet<string>, allSongs: readonly string[]): string | undefined {
    // Advance cursor past any pruned Songs
    while (state.cursor < state.order.length) {
      const pick = state.order[state.cursor++]!
      if (candidateSet.has(pick)) return pick
    }
    // Start a fresh cycle with boundary anti-repeat
    state.cycle += 1
    state.order = shuffleCycle(state.slug, state.cycle, allSongs, state.lastPlayed)
    state.cursor = 0
    state.seen = new Set(allSongs)
    if (!state.order.length) return undefined
    return state.order[state.cursor++]
  }

  /**
   * Advances (lazily) and returns the synchronized `{ playing, next }` for `slug` at `now`.
   * Returns empty `{ playing: undefined, next: undefined }` if fewer than `minSongs` candidates exist.
   */
  tick(
    slug: string,
    candidates: readonly FrequencyCandidate[],
    now = Date.now(),
  ): { playing: Airing | undefined; next: Airing | undefined } {
    if (candidates.length < this.minSongs) {
      return { playing: undefined, next: undefined }
    }
    const secondsBySong = new Map<string, number>()
    const allSongs: string[] = []
    for (const c of candidates) {
      if (!secondsBySong.has(c.song)) {
        secondsBySong.set(c.song, c.seconds)
        allSongs.push(c.song)
      }
    }
    const candidateSet = new Set(allSongs)

    let state = this.states.get(slug)
    if (!state) {
      // Seed initial cycle from slug so every fresh boot starts cleanly shuffled
      const order = shuffleCycle(slug, 0, allSongs)
      state = {
        slug,
        cycle: 0,
        order,
        cursor: 0,
        seen: new Set(allSongs),
      }
    } else {
      // Weave any newly aired matching Songs deterministically into the unplayed tail of the current cycle
      const arrived = allSongs.filter((song) => !state!.seen.has(song))
      if (arrived.length) {
        const remaining = state.order.slice(state.cursor).filter((s) => candidateSet.has(s))
        const woven = shuffleCycle(`${slug}:evolve`, state.cycle * 1000 + state.seen.size, [...remaining, ...arrived])
        state.order = [...state.order.slice(0, state.cursor), ...woven]
        for (const s of arrived) state.seen.add(s)
      }
    }
    this.touch(slug, state)

    // Promote `next` -> `playing` once its scheduled start time arrives
    if (state.next && now >= state.next.begins) {
      state.playing = state.next
      state.next = undefined
      state.lastPlayed = state.playing.song
    }

    // If nothing is playing (first listener, or quiet gap since last listener), pick and lock `playing`
    if (!state.playing || now >= endOf(state.playing)) {
      const prevEnd = state.playing ? endOf(state.playing) : undefined
      const song = this.nextSongFrom(state, candidateSet, allSongs)
      if (!song) return { playing: undefined, next: undefined }
      const seconds = secondsBySong.get(song) ?? 180
      // Chain seamlessly if previous Song just ended (<2s ago), otherwise begin immediately at `now`
      const begins = prevEnd !== undefined && now - prevEnd < 2_000 ? prevEnd : now
      state.playing = { song, begins, seconds }
      state.next = undefined
      state.lastPlayed = song
    }

    // Schedule and lock `next` when `playing` enters the lead window before ending
    if (state.playing && !state.next && endOf(state.playing) - now <= FREQUENCY_NEXT_LEAD_MS) {
      const song = this.nextSongFrom(state, candidateSet, allSongs)
      if (song) {
        const seconds = secondsBySong.get(song) ?? 180
        state.next = { song, begins: endOf(state.playing), seconds }
      }
    }

    return { playing: state.playing, next: state.next }
  }

  /** Drops cached state for a Frequency (e.g. after a rewrite/rewind). */
  reset(slug?: string) {
    if (slug) this.states.delete(slug)
    else this.states.clear()
  }
}
