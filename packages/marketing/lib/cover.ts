// A cover: the front page of a Song, held still at its moment 0, kept as a PNG, so that the same
// Song always has the same one. For where a sound is posted and its cover cannot be read from the
// file (SoundCloud takes an mp3's sound and wants the picture beside it).

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { chromium } from 'playwright-core'
import { coverStyle, type Size } from './options.js'
import { tagSrgb } from './png.js'

export type Cover = {
  /** The Song's own address. */
  address: string
  out: string
  /** The pixels of the picture. */
  size: Size
  /** The page is laid out as on a screen of size / scale, and drawn at size: it is not a picture made larger. */
  scale: number
  /** Style for the page's text, if it is not to be as the page makes it. */
  text?: string
  /** Whether to keep the Song's offered title/door label visible (true by default; false for a nameless cover). */
  title?: boolean
}

export async function cover({ address, out, size, scale, text = '', title = true }: Cover): Promise<void> {
  await mkdir(dirname(out), { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const viewport = { width: Math.round(size.width / scale), height: Math.round(size.height / scale) }
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale })
    if (text) {
      await context.addInitScript(
        `{ const apply = () => { const style = document.createElement('style'); style.textContent = ${JSON.stringify(text)}; (document.head || document.documentElement).appendChild(style) }; if (document.head || document.documentElement) apply(); else document.addEventListener('DOMContentLoaded', apply, { once: true }) }`,
      )
    }
    const page = await context.newPage()
    const frontPage = new URL(address)
    const reveal = frontPage.searchParams.get('reveal')
    frontPage.search = '?time=0'
    if (reveal) frontPage.searchParams.set('reveal', reveal)
    await page.goto(frontPage.href)
    await page.addStyleTag({ content: coverStyle(title) })
    await page.waitForTimeout(2500)
    await writeFile(out, tagSrgb(await page.screenshot({ type: 'png' })))
  } finally {
    await browser.close()
  }
}
