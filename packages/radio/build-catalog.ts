// Builds the static Frequency promo catalog (`packages/radio/dist/frequency-catalog.json`)
// compiled directly into the distroless Radio executable alongside the Receiver bundle.
//
// Combines:
// - Kind-level opening sentences from `.arkku/frequencies.ts` (which pulls from `.arkku/templates/*.ts`)
// - Record-level `promo` frontmatter from Arrangements, Perspectives, Musicianisms, and Tracks
// - Named choir singer backstories from `packages/ui/public/roster.js`
// - Curated mood & style descriptions from `packages/mood/lib/weather.ts`
// - Language descriptions for non-English vocal frequencies

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { weatherEntries } from '../mood/lib/weather.js'
// @ts-ignore — shared browser ES module
import { NAMED_SINGERS } from '../ui/public/roster.js'
import { frequencySlugOf } from './lib/frequencies.js'
import type { FrequencyCatalog } from './lib/speaks.js'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..', '..')
const outFile = join(here, 'dist', 'frequency-catalog.json')

const arkkuFrequencies = (await import(pathToFileURL(join(repoRoot, '.arkku', 'frequencies.ts')).href)) as {
  frequencyKindPromos: Readonly<Record<string, string>>
}
const { frequencyKindPromos } = arkkuFrequencies
type FrequencyKind = keyof typeof frequencyKindPromos

function parseFrontmatterPromo(markdown: string): { slug?: string; promo?: string } {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(markdown)
  if (!match) return {}
  const parsed = Bun.YAML.parse(match[1]!) as Record<string, unknown> | null
  if (!parsed || typeof parsed !== 'object') return {}
  const slug = typeof parsed.slug === 'string' ? parsed.slug.trim() : undefined
  const promo = typeof parsed.promo === 'string' ? parsed.promo.trim() : undefined
  return { slug, promo }
}

function readRecordPromos(dir: string, filename: string): Array<{ slug: string; promo: string }> {
  const base = join(repoRoot, dir)
  const files = (readdirSync(base, { recursive: true }) as string[]).filter((f) => f.endsWith(filename)).sort()
  const out: Array<{ slug: string; promo: string }> = []
  for (const rel of files) {
    const raw = readFileSync(join(base, rel), 'utf8')
    const { slug, promo } = parseFrontmatterPromo(raw)
    if (slug && promo) out.push({ slug, promo })
  }
  return out
}

const articleFor = (phrase: string) => (/^[aeiou]/i.test(phrase.trim()) ? 'an' : 'a')

function formatSingerPromo(singer: { name: string; archetype?: string; backstory?: string }): string {
  const backstory = singer.backstory?.trim() ?? ''
  const lowerBackstory = backstory ? backstory.charAt(0).toLowerCase() + backstory.slice(1) : ''
  if (singer.archetype && lowerBackstory) {
    return `${singer.name} is ${articleFor(singer.archetype)} ${singer.archetype} — ${lowerBackstory}`
  }
  return backstory ? `${singer.name} — ${backstory}` : `${singer.name} sings in the ikuradio choir.`
}

const languagePromos: Record<string, string> = {
  finnish: 'Finnish vocals sing through the northern light, crisp consonants, and quiet melancholy of the Finnish language.',
  swedish: 'Swedish vocals carry clear Nordic cadence and understated northern lyricism.',
  german: 'German vocals bring sharp consonantal poise and wintry Central European phrasing.',
  french: 'French vocals glide across velvety vowels and intimate chanson cadence.',
  spanish: 'Spanish vocals flow with resonant open vowels and warm Iberian and Latin rhythm.',
  italian: 'Italian vocals open wide into clear, lyrical Mediterranean vowels.',
  japanese: 'Japanese vocals move with crisp syllable timing and spare nocturnal imagery.',
  latin: 'Latin vocals echo with solemn liturgical gravity and timeless choral weight.',
}

const entries: Record<string, { kind: FrequencyKind; promo: string }> = {}

// 1. Curated moods & musical styles (lower priority than structured records if slugs ever collide)
for (const entry of weatherEntries) {
  const slug = frequencySlugOf(entry.label)
  if (slug && entry.promo.trim()) {
    entries[slug] = { kind: 'mood', promo: entry.promo.trim() }
  }
}

// 2. Named choir singers (main + themed Show rosters)
for (const singer of NAMED_SINGERS as Array<{ id: string; name: string; archetype?: string; backstory?: string }>) {
  const slug = frequencySlugOf(singer.id)
  if (slug) {
    entries[slug] = { kind: 'singer', promo: formatSingerPromo(singer) }
  }
}

// 3. Languages
for (const [slug, promo] of Object.entries(languagePromos)) {
  entries[slug] = { kind: 'lang', promo }
}

// 4. Structured arkku records (arrangements, musicianisms, tracks, perspectives)
for (const { slug, promo } of readRecordPromos('packages/parts/arrangements', 'arrangement.md')) {
  entries[slug] = { kind: 'arrangement', promo }
}
for (const { slug, promo } of readRecordPromos('packages/mood/musicianisms', 'musicianism.md')) {
  entries[slug] = { kind: 'musicianism', promo }
}
for (const { slug, promo } of readRecordPromos('packages/parts/tracks', 'track.md')) {
  entries[slug] = { kind: 'track', promo }
}
for (const { slug, promo } of readRecordPromos('packages/perspectives', 'perspective.md')) {
  if (slug === 'language-finnish' || slug === 'lang-finnish') {
    entries.finnish = { kind: 'lang', promo }
  } else {
    entries[slug] = { kind: 'perspective', promo }
  }
}

const catalog: FrequencyCatalog = {
  kinds: { ...frequencyKindPromos },
  entries,
}

mkdirSync(dirname(outFile), { recursive: true })
writeFileSync(outFile, `${JSON.stringify(catalog, null, 2)}\n`)
console.log(`Built Frequency catalog: ${Object.keys(entries).length} entries across ${Object.keys(catalog.kinds).length} kinds`)
