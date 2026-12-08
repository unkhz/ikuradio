import type { Session } from 'archive'
import type { MotifId, PatternId } from 'melody'
import type { Mood, MoodWorld, Musicianism } from 'mood'
import type { ChorusConfig, LexiconRule } from 'song'
import type { TideOverrides } from 'tides'

/** Perspective policy for a themed Show. */
export type ShowPerspectives = {
  /** Pin exact Perspectives only (disables random drawing). */
  only?: readonly string[]
  /** Perspectives always included on every Song while still drawing other non-clashing ones. */
  always?: readonly string[]
  /** Perspectives excluded from random drawing (e.g. dissonant/atonal/gravel for easy listening). */
  exclude?: readonly string[]
}

/**
 * The musical and lyrical universe of a themed Show.
 * Extends `MoodWorld` (bands, instruments, textures, scenes, modes, prompt guidance)
 * with show-level defaults for Studio composition, Tides, and Perspectives.
 */
export type ShowWorld = MoodWorld & {
  /** The Mood the Show begins in at iteration 1. */
  firstMood: Mood
  /** Optional opening choir for Song 1 of this Show (defaults to `firstChoir`). */
  firstChoir?: readonly {
    id?: string
    name?: string
    body: 'female' | 'male' | 'child'
    harmony: number
    gain: number
    breath?: 'soft' | 'plain' | 'pressed'
  }[]
  /** Optional named choir roster pool for this Show (`'joulu'` for ikuradio · joulu; defaults to `'main'`). */
  roster?: string
  /** Curated showcase band descriptions for this Show (also used in demos and fallbacks). */
  bands: readonly string[]
  /** Default lyric language for the Show (`'en'` or `'fi'`). */
  defaultLanguage?: 'en' | 'fi'
  /** Optional guidance for the mind when writing this Show's lyrics. */
  lyricGuidance?: string
  /** Optional guidance for the mind's voice when writing its post-song thought (replaces the default songwriter/machine opener). */
  thoughtGuidance?: string
  /** Optional vocabulary translation rules applied to recalled memories and thoughts (modeled after `timeless.ts`). */
  lexicon?: readonly LexiconRule[]
  /** Optional immersion-breaking words or patterns refused in generated verses and mind thoughts. */
  avoidWords?: readonly (string | RegExp)[]
  /** Optional parameterized chorus theme, opening line builder, and Advent/door counting mode. */
  chorus?: ChorusConfig
  /** Optional cap on iterations per Song (e.g. `1` for Advent calendar: 1 iteration = 1 Song = 1 door). */
  maxIterationsPerSong?: number
  /** Optional directory containing this Show's own Arrangements (replaces the global `packages/parts/arrangements/` pool). */
  arrangementsDir?: string
  /** Optional path to a markdown file or directory of themed memories fed to the mind (replaces `thoughts/robot/` for this Show). */
  memoriesPath?: string
  /** Optional show-specific seed / fallback lines per arrangement part (`spoken`, `refrain`, `pre-chorus`, `outro`, `default`). */
  extraSeeds?: Partial<Record<string, readonly string[]>>
  /** Optional opening seed lyrics for Song 1 of this Show. */
  firstLyrics?: {
    chorus: string
    firstVerse: string
    secondVerse: string
    thirdVerse: string
    finalChorus: string
  }
  /** Optional Perspective policy (`always`, `exclude`, or `only`) for this Show. */
  perspectives?: ShowPerspectives
  /** Optional per-Show musicianism strategy weights (defaults to `defaultMusicianismWeights`). */
  musicianism?: Partial<Record<Musicianism, number>>
  /** Optional per-Show harmonic pattern weights (defaults to `defaultPatternWeights`). */
  patterns?: Partial<Record<PatternId, number>>
  /** Optional per-Show melodic motif weights (defaults to `defaultMotifWeights`). */
  motifs?: Partial<Record<MotifId, number>>
  /** Optional per-Tide overrides (e.g. `easyTides`) to shape melodic ceiling & wordiness. */
  tides?: TideOverrides
}

/** Visual metadata for a Show's Receiver UI. */
export type ShowVisuals = {
  /** Named background scenes supported by this Show's `space.js` shader (`?scene=<name>`). */
  scenes: readonly string[]
  /** Primary display & lyric font summary (for documentation and tooling). */
  fonts: {
    display: string
    lyrics: string
    readout: string
  }
  /** Key palette colours (`night`, `accent`, `secondary`, `text`). */
  palette: {
    night: string
    accent: string
    secondary: string
    text: string
  }
}

/** Offline playable demo payload so a Show can be previewed locally without S3 or GPU. */
export type ShowDemo = {
  /** Build deterministic playable `Session`s synthesized directly in the browser. */
  sessions: () => Session[]
  /** Default local port when running `bun run demo:<id>`. */
  port: number
}

/**
 * Time-based calendar reveal schedule (e.g. an Advent calendar where one new
 * Song opens each day at local midnight, with no continuous live broadcast).
 */
export type ShowCalendar = {
  /** Season start year (e.g. `2026`). */
  year: number
  /** Season start month (`1`–`12`, e.g. `12` for December). */
  month: number
  /** First day of the month when Door 1 opens (`1` for Dec 1). */
  startDay: number
  /** Total number of doors / daily Songs (`24`). */
  doors: number
  /** IANA timezone whose local midnight reveals each new Song (e.g. `'Europe/Helsinki'`). */
  timeZone: string
  /** Optional display label for each door/song number (e.g. `'Luukku'`; defaults to `'Day'`). */
  doorLabel?: string
}

/**
 * A themed ikuradio Show: a code module defining a complete radio world
 * (identity, subdomain, archive namespace, musical world, and UI overlay).
 */
export type Show = {
  /** Stable slug (`'main'`, `'joulu'`, ...). Used for `SHOW=<id>`, overlay dirs, and URLs. */
  id: string
  /** Site name shown in titles, OG metadata, and structured data (e.g. `'ikuradio · joulu'`). */
  site: string
  /** Canonical hostname / subdomain (e.g. `'ikurad.io'`, `'joulu.ikurad.io'`). */
  host: string
  /** Additional hostnames (or subdomain prefixes like `'joulu.'`) routed to this Show. */
  hosts?: readonly string[]
  /** Default meta description and `#about` copy. */
  tagline: string
  /** Short address displayed on promo cards (`'ikurad.io'`, `'joulu.ikurad.io'`). */
  address: string
  /** Default HTML language attribute. */
  lang: 'en' | 'fi'
  /** Browser `<meta name="theme-color">` hex colour. */
  themeColor: string
  /** Archive sub-prefix inside the bucket (`''` for main, `'shows/joulu/'` for joulu). */
  archivePrefix: string
  /** Optional UI overlay folder name under `packages/ui/shows/<ui>/`. Undefined means main `public/`. */
  ui?: string
  /** Optional musical & lyrical world override. Undefined means global ikuradio pools. */
  world?: ShowWorld
  /** Visual identity and scene metadata for this Show's Receiver. */
  visuals: ShowVisuals
  /** Optional daily calendar reveal schedule (disables live broadcast and reveals one Song per day at local midnight). */
  calendar?: ShowCalendar
  /** Optional offline demo sessions for local standalone previewing. */
  demo?: ShowDemo
}
