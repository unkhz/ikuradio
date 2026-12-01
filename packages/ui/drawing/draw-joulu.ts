// Draws the dot-matrix artwork for the Joulu Christmas Show (`packages/ui/shows/joulu/`):
//   - `receiver.svg`: the lost receiver wearing a crimson & snow-white tonttulakki (Santa hat)
//     with a glowing candle-gold pom-pom, spruce-tinted hull, and holly accent
//   - `wordmark.svg`: `ikuradio · joulu` in frosted snow, cranberry, and antique gold dots
//   - `card.png`: 1200x630 OpenGraph / social preview card on the unified 10px winter dot matrix
//   - `icon-512.png`, `icon-192.png`, `apple-touch-icon.png`, `favicon.ico`, `favicon.svg`
//
// Run with: `bun run draw:joulu`

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  curve,
  distance,
  fbm,
  fromLine,
  fromOutline,
  hash,
  hex,
  mix,
  noise,
  smoothstep,
  turn,
  type Color,
  type Field,
  type Light,
  type Point,
} from './lib/field.js'
import { ico } from './lib/ico.js'
import { spell } from './lib/letters.js'
import { circles, sample, svg } from './lib/matrix.js'

const outDir = fileURLToPath(new URL('../shows/joulu/', import.meta.url))
mkdirSync(outDir, { recursive: true })
const scratch = mkdtempSync(join(tmpdir(), 'drawing-joulu-'))
const fontsDir = fileURLToPath(new URL('./fonts/', import.meta.url))
const dotoB64 = readFileSync(join(fontsDir, 'doto-round-bold.ttf')).toString('base64')
const fontconfig = join(scratch, 'fonts.conf')
writeFileSync(
  fontconfig,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>` +
    `<include ignore_missing="yes">/etc/fonts/fonts.conf</include><dir>${fontsDir}</dir>` +
    `<cachedir>${join(scratch, 'fontcache')}</cachedir></fontconfig>`,
)
const night = '#071412'

// Nordic Christmas palette
const snow = hex('#fbf5e8')
const frostRim = hex('#b8d6ca')
const spruce = hex('#1f4e43')
const spruceLit = hex('#3d7d6c')
const dark = hex('#081311')
const gold = hex('#f5c469')
const warmGold = hex('#ffda85')
const crimson = hex('#d23c42')
const deepCrimson = hex('#922026')
const berry = hex('#ff4f56')
const holly = hex('#2d7a4f')
const grey = hex('#6e8c84')
const unlit: Light = { color: hex('#162b26'), energy: 0.12 }

const lit = (color: Color, energy: number): Light => ({ color, energy })

// Base receiver silhouette (same proportions as main receiver.ts, shifted slightly down for the Santa hat)
const body = fromOutline(
  curve(
    [38, 86],
    [[46, 62], [98, 64]],
    [[162, 60], [171, 100]],
    [[182, 156], [128, 174]],
    [[70, 190], [40, 156]],
    [[22, 124], [38, 86]],
  ),
)

// Tonttulakki (Santa hat) perched jauntily over the top-left of the receiver's hull
const hatCrown = fromOutline(
  curve(
    [40, 74],
    [[48, 34], [90, 22]],
    [[118, 18], [134, 42]],
    [[120, 44], [108, 62]],
    [[82, 68], [40, 74]],
  ),
)
const hatBrim = fromLine(curve([34, 77], [[68, 63], [112, 66]]))
const pomPom: Point = [136, 44]

// Festive antenna with glowing Christmas-star tip
const antenna = [
  { line: fromLine([[124, 66], [137, 31]]), width: 2.3 },
  { line: fromLine([[137, 31], [148, 36]]), width: 1.8 },
  { line: fromLine([[148, 36], [158, 14]]), width: 1.4 },
]
const tip: Point = [158, 14]
const legs = [fromLine([[62, 170], [56, 192]]), fromLine([[104, 178], [106, 200]]), fromLine([[146, 166], [152, 178]])]
const feet = [fromLine([[50, 193], [61, 193]]), fromLine([[101, 201], [112, 201]]), fromLine([[148, 179], [158, 179]])]
const cable = fromLine(curve([42, 154], [[26, 178], [46, 184]], [[62, 188], [54, 200]]))
const crack = fromLine([[100, 66], [108, 82], [101, 90], [110, 102]])
const needle = fromLine([[128, 106], [141, 95]])
const speaker = (p: Point) => Math.hypot((p[0] - 71) / 21, (p[1] - 123) / 29)
const dial: Point = [128, 106]
const knob: Point = [145, 144]
const button: Point = [118, 148]
// Holly berries & leaves tucked beside the brim
const berries: Point[] = [[104, 68], [110, 65], [109, 72]]
const leafA = fromLine([[96, 67], [88, 61]])
const leafB = fromLine([[113, 68], [122, 72]])

function jouluReceiver(lean = -8): Field {
  return (x, y) => {
    const p = turn([x, y], [104, 114], -lean)

    // Glowing star-gold antenna tip (cross sparkle)
    const dt = distance(p, tip)
    if (dt < 6.5) return lit(warmGold, 1)
    if (dt < 13 && (Math.abs(p[0] - tip[0]) < 2.2 || Math.abs(p[1] - tip[1]) < 2.2)) {
      return lit(gold, 0.85 * (1 - (dt - 6) / 8))
    }

    // Glowing snow-gold pom-pom at the tip of the tonttulakki
    if (distance(p, pomPom) < 7.2) return lit(snow, 0.98)

    // Holly berries & leaves
    if (berries.some((b) => distance(p, b) < 3.4)) return lit(berry, 1)
    if (leafA(p) < 3.6 || leafB(p) < 3.6) return lit(holly, 0.92)

    // Fluffy white brim of the Santa hat
    if (hatBrim(p) < 6.2) return lit(snow, 0.95)

    // Crimson Santa hat crown
    const inHat = hatCrown(p)
    if (inHat < 0) {
      const shade = Math.max(0, Math.min(1, 0.8 - (p[1] - 24) / 65 + (p[0] - 45) / 140))
      return lit(mix(deepCrimson, crimson, shade), 0.78 + 0.2 * shade)
    }

    // Dial needle, crimson tuning knob, candlelit dial face
    if (needle(p) < 2.6) return lit(warmGold, 1)
    if (distance(p, knob) < 3.0) return lit(berry, 1)

    const fromDial = distance(p, dial) - 19
    if (Math.abs(fromDial) < 1.9) return lit(frostRim, 0.92)
    if (fromDial < 0) return lit(gold, 0.16 + 0.12 * (1 + fromDial / 19))

    const fromKnob = distance(p, knob) - 8
    if (Math.abs(fromKnob) < 1.5) return lit(frostRim, 0.82)
    if (fromKnob < 0) return lit(dark, 0.08)

    const fromButton = distance(p, button) - 5
    if (Math.abs(fromButton) < 1.3) return lit(gold, 0.72)
    if (fromButton < 0) return lit(dark, 0.06)

    const fromCentre = distance(p, dial)
    if (Math.abs(fromCentre - 25) < 2.6) {
      const angle = (Math.atan2(p[1] - dial[1], p[0] - dial[0]) * 180) / Math.PI
      if (angle < -15 && angle > -165 && Math.abs(((angle + 360) % 30) - 15) > 9) return lit(gold, 0.88)
    }

    if (crack(p) < 1.5) return lit(dark, 0.03)

    // Evergreen spruce receiver hull
    const inside = body(p)
    if (Math.abs(inside) < 2.3) return lit(frostRim, 0.9)
    if (inside < 0) {
      const oval = speaker(p)
      if (Math.abs(oval - 1) < 0.07) return lit(grey, 0.6)
      if (oval < 1) {
        const slat = ((((p[1] - 96) / 12) % 1) + 1) % 1
        return slat < 0.5 ? lit(dark, 0.03) : lit(frostRim, 0.52)
      }
      const wear = fbm(p[0] * 0.05, p[1] * 0.05)
      const light = Math.max(0, Math.min(1, 0.68 - (p[1] - 64) / 160 + (p[0] - 100) / 280 + (wear - 0.5)))
      return lit(mix(spruce, spruceLit, light), 0.38 + 0.34 * light)
    }

    if (antenna.some(({ line, width }) => line(p) < width)) return lit(frostRim, 0.85)
    if (legs.some((leg) => leg(p) < 2.2)) return lit(frostRim, 0.85)
    if (feet.some((foot) => foot(p) < 1.8)) return lit(grey, 0.78)
    if (cable(p) < 1.8) return lit(crimson, 0.9)

    // Warm golden halo radiating from the antenna star tip
    if (dt < 22) return lit(gold, 0.34 * (1 - (dt - 6.5) / 15.5) ** 2)
    return undefined
  }
}

const whole = { from: [-10, -10], across: 224 } as const
const close = { from: [12, -4], across: 192 } as const
const placed = (
  field: Field,
  at: readonly [number, number],
  pitch: number,
  cells: number,
  { from, across }: { from: readonly [number, number]; across: number } = whole,
): Field => {
  const scale = across / (cells * pitch)
  return (x, y) => field(from[0]! + (x - at[0]) * scale, from[1]! + (y - at[1]) * scale)
}

const over =
  (...fields: Field[]): Field =>
  (x, y) => {
    for (const field of fields) {
      const light = field(x, y)
      if (light) return light
    }
    return undefined
  }

/** Quiet Nordic winter aurora + drifting snowfall behind the social preview card. */
const winterSky: Field = (x, y) => {
  const [qx, qy] = [x * 0.0024 + 1.9, y * 0.0024 + 0.8]
  const ribbon = smoothstep(0.38, 0.74, fbm(qx * 1.15, qy * 0.65 + Math.sin(qx * 2.2) * 0.3))
  const veil = (0.38 + 0.34 * ribbon) * (0.62 + 0.55 * noise(qx * 28, qy * 28))
  const warmth = smoothstep(0.48, 0.78, fbm(qx * 0.9 - 1.4, qy * 1.1 + 2.3))
  const star = hash(Math.floor(x / 10), Math.floor(y / 10))
  if (star > 0.992) return { color: snow, energy: 0.72 }
  if (star > 0.985) return { color: warmGold, energy: 0.45 }
  const color = mix(hex('#266d5a'), hex('#c89c52'), warmth * 0.65)
  return { color: [color[0] * 0.5, color[1] * 0.5, color[2] * 0.5], energy: veil * 0.5 }
}

const hushed =
  (field: Field, [left, top, right, bottom]: readonly number[]): Field =>
  (x, y) => {
    const light = field(x, y)
    if (!light) return light
    const inside = Math.min(x - left!, right! - x, y - top!, bottom! - y)
    const fade = 1 - smoothstep(-15, 25, inside)
    return fade <= 0.02 ? undefined : { ...light, energy: light.energy * fade }
  }

/** Single-word dot-matrix display for stacked layouts on the 10px social card grid. */
function cardWord(word: string, at: readonly [number, number], pitch: number, style: 'snow' | 'joulu'): Field {
  const litDots = spell(word)
  return (x, y) => {
    const column = Math.floor((x - at[0]) / pitch)
    const row = Math.floor((y - at[1]) / pitch)
    if (row < -1 || row > litDots.length || column < -1 || column > litDots[0]!.length) return undefined
    if (!litDots[row]?.[column]) return unlit
    const glimmer = 0.86 + 0.14 * hash(column * 1.7, row * 2.3)
    const tittle = row === 0 && !litDots[1]![column] && !litDots[0]![column + 1] && !litDots[0]![column - 1]
    if (style === 'joulu') {
      if (tittle) return { color: berry, energy: 1 }
      const [r, g, b] = mix(gold, warmGold, glimmer)
      return { color: [r * glimmer, g * glimmer, b * glimmer], energy: 1 }
    }
    if (tittle) return { color: gold, energy: 1 }
    const [r, g, b] = mix(frostRim, snow, glimmer)
    return { color: [r * glimmer, g * glimmer, b * glimmer], energy: 1 }
  }
}

const grid = (width: number, height: number, pitch: number) => ({
  columns: Math.round(width / pitch),
  rows: Math.round(height / pitch),
  from: [0, 0] as const,
  step: pitch,
  pitch,
})

/** Dot-matrix display spelling `ikuradio · joulu` in snow-white, cranberry, and candle-gold. */
function jouluDisplay(at: readonly [number, number], pitch: number): Field {
  const text = 'ikuradio · joulu'
  const litDots = spell(text)
  // Columns: 'ikuradio' = 8 chars * 6 - 1 = 47 cols; ' · ' = cols 48..65; 'joulu' starts at col 66
  const dotCol = 54
  const jouluStart = 66
  return (x, y) => {
    const column = Math.floor((x - at[0]) / pitch)
    const row = Math.floor((y - at[1]) / pitch)
    if (row < -1 || row > litDots.length || column < -1 || column > litDots[0]!.length) return undefined
    if (!litDots[row]?.[column]) return unlit
    const glimmer = 0.86 + 0.14 * hash(column * 1.7, row * 2.3)
    // Center interpunct glows festive cranberry red
    if (column >= dotCol - 3 && column <= dotCol + 5) {
      return { color: berry, energy: 1 }
    }
    // `joulu` glows warm candlelit gold
    if (column >= jouluStart) {
      const [r, g, b] = mix(gold, warmGold, glimmer)
      return { color: [r * glimmer, g * glimmer, b * glimmer], energy: 1 }
    }
    // Tittles over `i` in `ikuradio` glow golden
    const tittle = row === 0 && !litDots[1]![column]
    if (tittle) return { color: gold, energy: 1 }
    const [r, g, b] = mix(frostRim, snow, glimmer)
    return { color: [r * glimmer, g * glimmer, b * glimmer], energy: 1 }
  }
}

// 1. Joulu receiver likeness (288x288, 6px dot pitch)
writeFileSync(
  join(outDir, 'receiver.svg'),
  svg(
    288,
    288,
    circles(sample(placed(jouluReceiver(), [0, 0], 6, 48), grid(288, 288, 6))),
    'The Joulu receiver: wearing a crimson tonttulakki, tuned to Nordic Christmas.',
  ),
)

// 2. Joulu wordmark: `ikuradio · joulu` (97 cells wide x 9 cells high @ 5px pitch = 485x45)
const wmCols = spell('ikuradio · joulu')[0]!.length + 2
const wmPitch = 5
writeFileSync(
  join(outDir, 'wordmark.svg'),
  svg(
    wmCols * wmPitch,
    9 * wmPitch,
    circles(sample(jouluDisplay([wmPitch, wmPitch], wmPitch), grid(wmCols * wmPitch, 9 * wmPitch, wmPitch))),
    'ikuradio · joulu wordmark on a winter dot-matrix display.',
  ),
)

// 3. Festive SVG favicon (64x64)
const favSize = 64
const favCells = 20
const favPitch = favSize / favCells
const favDots = sample(placed(jouluReceiver(-6), [0, 0], favPitch, favCells), {
  ...grid(favSize, favSize, favPitch),
  smallest: 0.2,
  largest: 0.5,
})
writeFileSync(
  join(outDir, 'favicon.svg'),
  svg(
    favSize,
    favSize,
    `<rect width="${favSize}" height="${favSize}" rx="14" fill="${night}"/>\n${circles(favDots)}`,
    'ikuradio · joulu tab icon.',
  ),
)

// Rasterizer: uses rsvg-convert when installed, falling back to headless Chrome (via playwright-core)
const hasRsvg = spawnSync('which', ['rsvg-convert']).status === 0
let browser: { newPage: Function; close: Function } | undefined

async function renderPng(name: string, image: string, width: number, height = width): Promise<Buffer> {
  if (hasRsvg) {
    const from = join(scratch, `${name}.svg`)
    const to = join(scratch, `${name}.png`)
    writeFileSync(from, image)
    const made = spawnSync('rsvg-convert', ['-w', `${width}`, '-h', `${height}`, from, '-o', to], {
      env: { ...process.env, FONTCONFIG_FILE: fontconfig },
    })
    if (made.status !== 0) throw new Error(`rsvg-convert could not draw ${name}: ${made.stderr}`)
    return readFileSync(to)
  }
  if (!browser) {
    const pwModule = '../../marketing/node_modules/playwright-core/index.mjs'
    const { chromium } = (await import(pwModule)) as { chromium: { launch: (opts: unknown) => Promise<{ newPage: Function; close: Function }> } }
    browser = await chromium.launch({ channel: 'chrome', headless: true })
  }
  const page = await browser!.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  try {
    await page.setContent(
      `<!doctype html><html><head><style>@font-face{font-family:'Doto';font-weight:700;src:url('data:font/ttf;base64,${dotoB64}') format('truetype');}html,body{margin:0;padding:0;overflow:hidden;background:transparent;}svg{display:block;width:${width}px;height:${height}px;}</style></head><body>${image}</body></html>`,
      { waitUntil: 'load' },
    )
    await page.evaluate('document.fonts.ready')
    return Buffer.from(await page.screenshot({ type: 'png', omitBackground: true }))
  } finally {
    await page.close()
  }
}

try {
  // 4. OpenGraph / social preview card (1200x630, unified 10px winter dot matrix)
  const card = over(
    placed(jouluReceiver(), [55, 70], 10, 48),
    cardWord('ikuradio', [580, 120], 10, 'snow'),
    cardWord('joulu', [580, 210], 10, 'joulu'),
    hushed(winterSky, [550, 100, 1140, 490]),
  )
  const cardImage = [
    `<rect width="1200" height="630" fill="${night}"/>`,
    circles(sample(card, { ...grid(1200, 630, 10), smallest: 0.05 })),
    `<g font-family="Doto" font-weight="700" font-size="27" fill="#e8dfd0">`,
    `<text x="580" y="362">himmeä joulusignaali lumisesta</text>`,
    `<text x="580" y="406">tuvasta, jossa vanhat koneet</text>`,
    `<text x="580" y="450">avaavat 24 luukkua keskiyöhön</text>`,
    `</g>`,
  ].join('\n')
  writeFileSync(
    join(outDir, 'card.png'),
    await renderPng('card', svg(1200, 630, cardImage, 'ikuradio · joulu — himmeä joulusignaali lumisesta tuvasta, jossa vanhat koneet avaavat 24 luukkua keskiyöhön.'), 1200, 630),
  )

  // 5. App & touch icons (512, 192, 180)
  function iconSvg(size: number) {
    const pitch = size / 60
    const dots = sample(placed(jouluReceiver(), [6 * pitch, 5 * pitch], pitch, 48), { ...grid(size, size, pitch), unlit })
    return svg(size, size, `<rect width="${size}" height="${size}" fill="${night}"/>\n${circles(dots)}`, 'ikuradio · joulu app icon.')
  }
  for (const [file, size] of [
    ['icon-512.png', 512],
    ['icon-192.png', 192],
    ['apple-touch-icon.png', 180],
  ] as const) {
    writeFileSync(join(outDir, file), await renderPng(file, iconSvg(size), size))
  }

  // 6. Multi-resolution favicon.ico (16, 32, 48)
  function tabSvg(size: number) {
    const cells = size <= 32 ? 18 : 24
    const pitch = size / cells
    const dots = sample(placed(jouluReceiver(-6), [0, 0], pitch, cells, close), { ...grid(size, size, pitch), smallest: 0.22, largest: 0.52 })
    return svg(size, size, `<rect width="${size}" height="${size}" rx="${size * 0.22}" fill="${night}"/>\n${circles(dots)}`, 'ikuradio · joulu tab icon.')
  }
  const tabPngs: Buffer[] = []
  for (const size of [16, 32, 48]) tabPngs.push(await renderPng(`tab-${size}`, tabSvg(size), size))
  writeFileSync(join(outDir, 'favicon.ico'), ico(tabPngs))
} finally {
  if (browser) await browser.close()
}

console.log(`drawn Joulu dot-matrix art & social assets into ${outDir}`)
