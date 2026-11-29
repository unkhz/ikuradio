// The Receiver's build (plan "The Receiver updates itself" & "Themed Shows").
// The base page is the files of public/, and any themed Show may live beside it
// as an override-only overlay in shows/<id>/ (e.g. shows/joulu/ overriding
// index.html, theme.css, space.js, receiver.svg, wordmark.svg, fonts/* while
// reusing the shared engine: chimera.wasm, index.js, synth.js, verses.js, dj.js).
//
// Each file is named by a hash of what it holds so browsers cache immutable
// assets forever. Shared files untouched by a Show hash to the exact same bytes
// and are emitted & imported ONCE in dist/receiver.ts, keeping the compiled
// Radio binary lean regardless of how many Shows live alongside each other.
//
// Run it as `bun run receiver`, with `RELEASE` set to the git hash.

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.gz': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

/** One file of the page: where it is, what it holds, and whether its name is a hash of that. */
export type Part = {
  /** Its place in the page, as it is named by hand: `throat/chimera.wasm`. */
  name: string
  body: Uint8Array
  /** The name it is served by, hashed unless it keeps its own. */
  served: string
  type: string
}

const text = new Set(['.html', '.css', '.js', '.svg', '.webmanifest'])
/** What keeps its name: the index, which tells the others', and licenses, which no one links to. */
const keeps = (name: string) => name === 'index.html' || /LICENSE/i.test(name)

const hashOf = (body: Uint8Array) => createHash('sha256').update(body).digest('hex').slice(0, 10)

/** `fonts/doto.woff2` named by its hash: `fonts/doto.<hash>.woff2`. */
export const hashed = (name: string, hash: string) => {
  const ext = name.endsWith('.txt.gz') ? '.txt.gz' : extname(name)
  return `${name.slice(0, name.length - ext.length)}.${hash}${ext}`
}

/** Whitespace out, nothing renamed: the page's scripts keep every name they have. */
const minify = (source: string) => new Bun.Transpiler({ loader: 'js', minifyWhitespace: true }).transformSync(source)

/**
 * The page's files, hashed. `files` are by name, as public/ holds them.
 * Returns each by the name it is served by, in the order they were made,
 * every file after the files it names.
 */
export function hash(files: ReadonlyMap<string, Uint8Array>, release: string): Part[] {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const names = [...files.keys()]
  const source = (name: string) => (text.has(extname(name)) ? decoder.decode(files.get(name)!) : undefined)
  // who names whom, by the path the page gives: `/space.js`, as an import `./throat.js` ends in too
  const names_of = new Map(
    names.map((name) => {
      const content = source(name)
      return [name, content === undefined ? [] : names.filter((other) => other !== name && !keeps(other) && content.includes(`/${other}`))]
    }),
  )
  const made = new Map<string, Part>()
  const making = new Set<string>()
  const order: Part[] = []
  const make = (name: string) => {
    if (made.has(name)) return made.get(name)!
    if (making.has(name)) throw new Error(`${name} names itself through ${[...making].join(' → ')}`)
    making.add(name)
    let body = files.get(name)!
    const content = source(name)
    if (content !== undefined) {
      let written = content
      for (const other of names_of.get(name)!) {
        const part = make(other)
        written = written.split(`/${other}`).join(`/${part.served}`)
      }
      if (name === 'index.html') {
        written = written.replace('<meta charset="utf-8" />', () => `<meta charset="utf-8" />\n    <meta name="release" content="${release}" />`)
      }
      if (name.endsWith('.js') && name !== 'verses.js') written = minify(written)
      body = encoder.encode(written)
    }
    const part: Part = {
      name,
      body,
      served: keeps(name) ? name : hashed(name, hashOf(body)),
      type: types[name.endsWith('.txt.gz') ? '.gz' : extname(name)] ?? 'application/octet-stream',
    }
    making.delete(name)
    made.set(name, part)
    order.push(part)
    return part
  }
  for (const name of names) make(name)
  return order
}

/**
 * Disk path for a Part in `dist/`. Shared hashed assets (`served !== name`) are
 * deduplicated at the root of `dist/`; unhashed show files (like `index.html`)
 * are namespaced under `shows/<show>/` so two Shows never overwrite each other.
 */
export function distPathOf(part: Part, showId: string): string {
  if (showId === 'main' || part.served !== part.name || /LICENSE/i.test(part.name)) return part.served
  return `shows/${showId}/${part.served}`
}

/**
 * The Radio's module: every unique file imported once `with { type: 'file' }`,
 * exporting the default `main` bundle (`files`, `named`, `release`) plus
 * `shows[id]` for every built Show overlay.
 */
export function moduleOf(
  parts: readonly Part[],
  release: string,
  extraShows: Readonly<Record<string, readonly Part[]>> = {},
): string {
  const allShows: Record<string, readonly Part[]> = { main: parts, ...extraShows }
  const uniquePaths = new Map<string, string>()
  const imports: string[] = []

  const varFor = (diskPath: string): string => {
    const existing = uniquePaths.get(diskPath)
    if (existing) return existing
    const sym = `f${uniquePaths.size}`
    uniquePaths.set(diskPath, sym)
    imports.push(`import ${sym} from './${diskPath}' with { type: 'file' }`)
    return sym
  }

  const bundleBlock = (showId: string, showParts: readonly Part[], indent = '  ') => {
    const fileLines = showParts.map((part) => {
      const sym = varFor(distPathOf(part, showId))
      return `${indent}  ${JSON.stringify(part.served)}: { file: ${sym} as unknown as string, type: ${JSON.stringify(part.type)}, immutable: ${part.served !== part.name} },`
    })
    const nameLines = showParts.map(
      (part) => `${indent}  ${JSON.stringify(part.name)}: ${JSON.stringify(part.served)},`,
    )
    return { fileLines, nameLines }
  }

  const mainBundle = bundleBlock('main', parts, '')
  const showEntries = Object.entries(allShows).map(([showId, showParts]) => {
    const b = bundleBlock(showId, showParts, '    ')
    return [
      `  ${JSON.stringify(showId)}: {`,
      '    files: {',
      ...b.fileLines,
      '    },',
      '    named: {',
      ...b.nameLines,
      '    },',
      '  },',
    ].join('\n')
  })

  return [
    '// @ts-nocheck',
    '// Written by packages/ui/build.ts. Do not edit: it is built again with every Radio.',
    ...imports,
    '',
    `export const release = ${JSON.stringify(release)}`,
    '/** Every file of the default page, by the name it is served by. */',
    'export const files: Record<string, { file: string; type: string; immutable: boolean }> = {',
    ...mainBundle.fileLines,
    '}',
    '/** The name each file is served by, by the name it is given by hand. */',
    'export const named: Record<string, string> = {',
    ...mainBundle.nameLines,
    '}',
    '/** Every built Show UI bundle (main + any overlay in packages/ui/shows/<id>/), sharing deduplicated assets. */',
    'export const shows: Record<string, { files: Record<string, { file: string; type: string; immutable: boolean }>; named: Record<string, string> }> = {',
    ...showEntries,
    '}',
    '',
  ].join('\n')
}

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else yield path
  }
}

async function readTree(dir: string): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>()
  for await (const path of walk(dir)) out.set(relative(dir, path), new Uint8Array(await readFile(path)))
  return out
}

async function discoverShowOverlays(showsDir: string): Promise<string[]> {
  try {
    if (!(await stat(showsDir)).isDirectory()) return []
    const entries = await readdir(showsDir, { withFileTypes: true })
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()
  } catch {
    return []
  }
}

/** Builds all Receiver bundles (base `public/` + every `shows/<id>/` overlay) into `packages/ui/dist/`. */
export async function buildReceiver(release = process.env.RELEASE?.trim() || 'dev') {
  const publicDir = join(here, 'public')
  const showsDir = join(here, 'shows')
  const dist = join(here, 'dist')

  const baseFiles = await readTree(publicDir)
  const mainParts = hash(baseFiles, release)
  const overlayIds = await discoverShowOverlays(showsDir)
  const extraShows: Record<string, Part[]> = {}

  for (const id of overlayIds) {
    const overlayFiles = await readTree(join(showsDir, id))
    const merged = new Map<string, Uint8Array>(baseFiles)
    for (const [name, body] of overlayFiles) merged.set(name, body)
    extraShows[id] = hash(merged, release)
  }

  await rm(dist, { recursive: true, force: true })
  const written = new Set<string>()
  const emit = async (showId: string, parts: readonly Part[]) => {
    for (const part of parts) {
      const rel = distPathOf(part, showId)
      if (written.has(rel)) continue
      written.add(rel)
      await mkdir(dirname(join(dist, rel)), { recursive: true })
      await writeFile(join(dist, rel), part.body)
    }
  }

  await emit('main', mainParts)
  for (const [id, parts] of Object.entries(extraShows)) await emit(id, parts)
  await writeFile(join(dist, 'receiver.ts'), moduleOf(mainParts, release, extraShows))

  return { release, files: written.size, shows: overlayIds }
}

if (import.meta.main) {
  const built = await buildReceiver()
  const showSummary = built.shows.length ? ` (+ shows: ${built.shows.join(', ')})` : ''
  console.log(
    `The Receiver is built for release ${built.release}: ${built.files} unique files${showSummary}`,
  )
}
