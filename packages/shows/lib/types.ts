import type { Session } from 'archive'
import type { Mood, MoodWorld } from 'mood'

/**
 * The musical and lyrical universe of a themed Show.
 * Extends `MoodWorld` (bands, instruments, textures, scenes, prompt guidance)
 * with show-level defaults for Studio composition.
 */
export type ShowWorld = MoodWorld & {
  /** The Mood the Show begins in at iteration 1. */
  firstMood: Mood
  /** Curated showcase band descriptions for this Show (also used in demos and fallbacks). */
  bands: readonly string[]
  /** Default lyric language for the Show (`'en'` or `'fi'`). */
  defaultLanguage?: 'en' | 'fi'
  /** Optional guidance for the mind when writing this Show's lyrics. */
  lyricGuidance?: string
  /** Optional Perspectives active by default when composing for this Show. */
  defaultPerspectives?: readonly string[]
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
  /** Optional offline demo sessions for local standalone previewing. */
  demo?: ShowDemo
}
