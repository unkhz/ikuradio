import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'
import { encodePlaylist } from '../packages/radio/lib/playlist.js'

const e2eDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(e2eDir, '..')
const archiveFixtureRoot = join(e2eDir, 'fixtures', 'archive')
const radioEntry = join(repoRoot, 'packages', 'radio', 'index.ts')

const mimeTypes: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.wav': 'audio/wav',
}

async function findFreePort(): Promise<number> {
  return await new Promise((resolvePort, reject) => {
    const srv = createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close((err) => (err ? reject(err) : resolvePort(port)))
    })
  })
}

/** Lightweight static HTTP Archive server serving `e2e/fixtures/archive/` with CORS & HEAD support. */
function startMockArchive() {
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url)
      // Support both root (`/sessions/1.json`) and themed Show prefixes (`/shows/joulu/sessions/1.json`)
      const rel = url.pathname.replace(/^\/shows\/[^/]+/, '').replace(/^\/+/, '')
      if (!rel || rel.includes('..')) {
        return new Response('not found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
      }
      const filePath = join(archiveFixtureRoot, rel)
      const file = Bun.file(filePath)
      if (!(await file.exists())) {
        return new Response('not found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
      }
      const headers = {
        'Content-Type': mimeTypes[extname(filePath)] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      }
      if (req.method === 'HEAD') return new Response(null, { status: 200, headers })
      return new Response(file, { status: 200, headers })
    },
  })
  return {
    server,
    url: `http://127.0.0.1:${server.port}/`,
  }
}

type RunningRadio = {
  url: string
  stop: () => Promise<void>
}

async function waitForPulse(url: string, ready: (pulse: Record<string, unknown>) => boolean, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no response'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/pulse`, { cache: 'no-store' })
      if (res.ok) {
        const body = (await res.json()) as Record<string, unknown>
        if (ready(body)) return body
        lastError = `pulse not ready: ${JSON.stringify(body)}`
      } else {
        lastError = `HTTP ${res.status}`
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
    await Bun.sleep(100)
  }
  throw new Error(`Radio at ${url} did not become ready in ${timeoutMs}ms (${lastError})`)
}

/** Spawns the real `packages/radio/index.ts` server against the mock Archive in an isolated temp directory. */
async function startRealRadio({
  cwd,
  archiveUrl,
  extraEnv = {},
  ready,
}: {
  cwd: string
  archiveUrl: string
  extraEnv?: Record<string, string>
  ready: (pulse: Record<string, unknown>) => boolean
}): Promise<RunningRadio> {
  const port = await findFreePort()
  const url = `http://127.0.0.1:${port}`
  const proc = Bun.spawn(['bun', radioEntry], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...process.env,
      SERVER_PORT: String(port),
      ARCHIVE_URL: archiveUrl,
      PUBLIC_ARCHIVE_URL: archiveUrl,
      CACHE_PATH: ':memory:',
      ...extraEnv,
    },
  })

  try {
    await waitForPulse(url, ready)
  } catch (err) {
    proc.kill('SIGTERM')
    const stderr = await new Response(proc.stderr).text().catch(() => '')
    const stdout = await new Response(proc.stdout).text().catch(() => '')
    throw new Error(`${(err as Error).message}\nstdout:\n${stdout}\nstderr:\n${stderr}`)
  }

  return {
    url,
    async stop() {
      try {
        proc.kill('SIGTERM')
        await Promise.race([proc.exited, Bun.sleep(3000)])
      } catch {}
    },
  }
}

async function launchBrowser(): Promise<Browser> {
  const args = [
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    ...(process.platform === 'linux' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
  ]
  try {
    return await chromium.launch({ headless: true, args })
  } catch {
    return await chromium.launch({ channel: 'chrome', headless: true, args })
  }
}

const optional404Pattern = /\/sessions\/(?:intro|dj-[^/]+)-[^/]+\.json$|\/favicon\.ico$/

type TrackedPage = {
  context: BrowserContext
  page: Page
  pageErrors: string[]
  consoleErrors: string[]
  failedRequests: string[]
  assertClean: () => void
  close: () => Promise<void>
}

async function openTrackedPage(browser: Browser): Promise<TrackedPage> {
  // Compact viewport keeps full WebGL + frosted-glass shaders + 512x512 artwork snapshots fast on CPU-only CI runners
  const context = await browser.newContext({
    viewport: { width: 640, height: 480 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const failedRequests: string[] = []

  page.on('pageerror', (err) => pageErrors.push(err.stack || err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      // Ignore browser-logged 404 resource messages only when they correspond to optional intro/dj probes
      if (/status of 404/i.test(text)) return
      consoleErrors.push(text)
    }
  })
  page.on('response', (res) => {
    const status = res.status()
    if (status < 400) return
    const reqUrl = res.url()
    if (status === 404 && optional404Pattern.test(new URL(reqUrl).pathname)) return
    failedRequests.push(`${status} ${reqUrl}`)
  })

  return {
    context,
    page,
    pageErrors,
    consoleErrors,
    failedRequests,
    assertClean() {
      expect(pageErrors).toEqual([])
      expect(consoleErrors).toEqual([])
      expect(failedRequests).toEqual([])
    },
    async diagnose(label: string) {
      const snap = await page
        .evaluate(() => ({
          url: location.href,
          controlsDisplay: document.getElementById('controls')?.style.display,
          playHidden: document.getElementById('play')?.hidden,
          offered: document.getElementById('offered')?.textContent,
          output: document.getElementById('output')?.textContent,
          status: document.getElementById('status')?.textContent,
          signal: document.getElementById('signal')?.textContent,
        }))
        .catch(() => null)
      return `${label} | snap=${JSON.stringify(snap)} | pageErrors=${JSON.stringify(pageErrors)} | consoleErrors=${JSON.stringify(consoleErrors)} | failedRequests=${JSON.stringify(failedRequests)}`
    },
    async close() {
      await context.close()
    },
  }
}

describe('Receiver E2E against real Radio and static mock Archive', () => {
  let workDir = ''
  let archive: ReturnType<typeof startMockArchive>
  let mainRadio: RunningRadio
  let jouluRadio: RunningRadio
  let browser: Browser

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'ikuradio-e2e-'))
    const mainDir = join(workDir, 'main')
    const jouluDir = join(workDir, 'joulu')
    await mkdir(join(mainDir, 'memory'), { recursive: true })
    await mkdir(join(jouluDir, 'memory'), { recursive: true })

    // Seed live Tactus history: Songs 1 & 2 already aired (replay/playlist), Song 3 live right now (120s)
    const now = Date.now()
    const tactusLines = [
      { song: '1', begins: now - 120_000, seconds: 3.2 },
      { song: '2', begins: now - 60_000, seconds: 3.2 },
      { song: '3', begins: now - 1_000, seconds: 120 },
    ]
    await writeFile(join(mainDir, 'memory', 'tactus.jsonl'), `${tactusLines.map((l) => JSON.stringify(l)).join('\n')}\n`)

    archive = startMockArchive()

    ;[mainRadio, jouluRadio, browser] = await Promise.all([
      startRealRadio({
        cwd: mainDir,
        archiveUrl: archive.url,
        ready: (p) => p.alive === true && p.song === '3',
      }),
      startRealRadio({
        cwd: jouluDir,
        archiveUrl: archive.url,
        extraEnv: { SHOW: 'joulu', CALENDAR_DAY: '2' },
        ready: (p) => p.alive === true && p.mode === 'calendar' && Number(p.available) >= 2,
      }),
      launchBrowser(),
    ])
  })

  afterAll(async () => {
    await Promise.allSettled([browser?.close(), mainRadio?.stop(), jouluRadio?.stop()])
    archive?.server?.stop(true)
    if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => {})
  })

  it('live radio (/): plays live Song, renders lyrics, knob details, and songs list without errors', async () => {
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${mainRadio.url}/`, { waitUntil: 'load' })
      const play = page.locator('#play')
      await play.waitFor({ state: 'visible', timeout: 10_000 })
      await play.click()

      // Live Song 3 lyrics must render into #output
      await page.waitForFunction(
        () => (document.getElementById('output')?.textContent ?? '').includes('Lanterns drift across the quiet bay'),
        undefined,
        { polling: 150, timeout: 15_000 },
      )

      // Verify in-progress bar spinner replaces bottom-left #status stamp without borders (while center mode stays fixed)
      const signalLayout = await page.evaluate(() => {
        const sig = document.getElementById('signal')!
        const status = document.getElementById('status')!
        const statusBefore = status.getBoundingClientRect()
        sig.dataset.mode = 'bar'
        sig.dataset.tone = 'loading'
        sig.querySelector('.signal-art')!.textContent = '[~:......]'
        sig.querySelector('.signal-label')!.textContent = 'readying the next Song · 1 / 4'
        sig.hidden = false
        const sigRect = sig.getBoundingClientRect()
        const sigStyle = getComputedStyle(sig)
        const sigPosition = sigStyle.position
        const sigBorder = sigStyle.borderTopStyle
        const sigBg = sigStyle.backgroundColor
        const statusDisplayWhileSignal = getComputedStyle(status).display
        sig.dataset.mode = 'center'
        const centerPosition = getComputedStyle(sig).position
        sig.hidden = true
        const statusDisplayAfter = getComputedStyle(status).display
        return {
          statusBottom: statusBefore.bottom,
          sigBottom: sigRect.bottom,
          sigLeft: sigRect.left,
          sigPosition,
          sigBorder,
          sigBg,
          statusDisplayWhileSignal,
          centerPosition,
          statusDisplayAfter,
        }
      })
      expect(signalLayout.sigPosition).toBe('relative')
      expect(signalLayout.sigBorder).toBe('none')
      expect(signalLayout.sigBg).toBe('rgba(0, 0, 0, 0)')
      expect(Math.abs(signalLayout.sigBottom - signalLayout.statusBottom)).toBeLessThan(8)
      expect(signalLayout.sigLeft).toBeLessThan(10)
      expect(signalLayout.statusDisplayWhileSignal).toBe('none')
      expect(signalLayout.centerPosition).toBe('fixed')
      expect(signalLayout.statusDisplayAfter).not.toBe('none')

      // Open knob panel and verify identity, five collapsible sections (mood, composition, structure, musicianism, choir), and thought populated cleanly
      await page.locator('#knob').click()
      await page.locator('#panel').waitFor({ state: 'visible', timeout: 5_000 })
      const detailsText = await page.locator('#details').innerText()
      expect(detailsText).toContain('Lantern Drift')
      await page.locator('#mood summary').click()
      const moodText = await page.locator('#mood').innerText()
      expect(moodText).toContain('warm\nnocturnal')
      expect(moodText).toContain('aeolian')
      await page.locator('#composition summary').click()
      const compText = await page.locator('#composition').innerText()
      expect(compText).toContain('The Cypher')
      expect(compText).toContain('pattern')
      expect(compText).toContain('motif')
      await page.locator('#structure summary').click()
      expect(await page.locator('#structure').innerText()).toContain('1 part')
      await page.locator('#musicianism summary').click()
      const musText = await page.locator('#musicianism').innerText()
      expect(musText).toContain('band')
      expect(musText).toContain('deep bass and distant lantern chime')
      await page.locator('#choir summary').click()
      expect(await page.locator('#choir').innerText()).toContain('lead · male')
      expect(await page.locator('#thought').innerText()).toContain('Lanterns drifting over still dark water.')

      // Open Songs dialog and confirm all three songs are listed
      await page.locator('#open-songs').click()
      await page.locator('#songs[open]').waitFor({ state: 'visible', timeout: 5_000 })
      await page.waitForFunction(
        () => (document.getElementById('songs')?.textContent ?? '').includes('Copper Dawn'),
        undefined,
        { polling: 150, timeout: 10_000 },
      )
      const songsText = await page.locator('#songs').innerText()
      expect(songsText).toContain('Song 3')
      expect(songsText).toContain('tune to live')
      expect(songsText).toContain('Velvet Orbit')
      expect(songsText).toContain('Copper Dawn')

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })

  it('single song (/s/1/copper-dawn): renders SSR header, lyrics, ended CTAs with replay song first, and replays cleanly', async () => {
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${mainRadio.url}/s/1/copper-dawn`, { waitUntil: 'load' })
      expect(await page.title()).toContain('Copper Dawn')
      expect(await page.locator('#offered').innerText()).toContain('Copper Dawn')

      const play = page.locator('#play')
      await play.waitFor({ state: 'visible', timeout: 10_000 })
      await play.click()

      // Both verse lines render during the 3.2s song
      await page.waitForFunction(
        () => {
          const text = document.getElementById('output')?.textContent ?? ''
          return text.includes('Copper dawn wakes the wire') && text.includes('Soft light hums through the glass')
        },
        undefined,
        { polling: 150, timeout: 15_000 },
      )

      // Song finishes and shows 'replay song' CTA before 'autoplay next' and 'tune to live'
      await page.waitForFunction(
        () => {
          const out = document.getElementById('output')?.textContent ?? ''
          const status = document.getElementById('status')
          return out.includes('Song 1 has ended') && (status?.querySelectorAll('.carry').length ?? 0) >= 3
        },
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      const ctas = await page.locator('#status .carry').allInnerTexts()
      expect(ctas).toEqual(['replay song', 'autoplay next', 'tune to live'])

      // Clicking 'replay song' exits idle, clears ended state, and plays Song 1 again cleanly
      await page.locator('#status .carry', { hasText: 'replay song' }).click()
      await page.waitForFunction(
        () => {
          const text = document.getElementById('output')?.textContent ?? ''
          return !text.includes('Song 1 has ended') && text.includes('Copper dawn wakes the wire')
        },
        undefined,
        { polling: 150, timeout: 15_000 },
      )

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })

  it('playlist (/p/<slug>): plays Song 1 -> Song 2 seamlessly and finishes with playlist CTAs', async () => {
    const slug = encodePlaylist(['1', '2'])
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${mainRadio.url}/p/${slug}`, { waitUntil: 'load' })
      expect(await page.title()).toContain('Playlist')
      expect(await page.locator('#offered').innerText()).toContain('Playlist · 2')

      const play = page.locator('#play')
      await play.waitFor({ state: 'visible', timeout: 10_000 })
      await play.click()

      // Track 1 lyrics render first
      await page.waitForFunction(
        () => (document.getElementById('output')?.textContent ?? '').includes('Copper dawn wakes the wire'),
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      // Seamless handoff clears #output and renders Track 2 lyrics
      await page.waitForFunction(
        () => (document.getElementById('output')?.textContent ?? '').includes('Velvet orbit turns without sound'),
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      // Playlist finishes cleanly with end-of-playlist CTAs
      await page.waitForFunction(
        () => {
          const text = document.getElementById('output')?.textContent ?? ''
          return text.includes('playlist ended') && (document.getElementById('status')?.querySelectorAll('.carry').length ?? 0) >= 2
        },
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      const ctas = await page.locator('#status .carry').allInnerTexts()
      expect(ctas).toEqual(['autoplay again', 'tune to live'])

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })

  it('calendar show (joulu): shows revealed door, plays lyrics, and offers replay song before autoplay from start', async () => {
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${jouluRadio.url}/`, { waitUntil: 'load' })
      const play = page.locator('#play')
      await play.waitFor({ state: 'visible', timeout: 10_000 })
      expect(await page.locator('#offered').innerText()).toContain('Luukku 2 · Velvet Orbit')

      await play.click()
      await page
        .waitForFunction(
          () => (document.getElementById('output')?.textContent ?? '').includes('Velvet orbit turns without sound'),
          undefined,
          { polling: 150, timeout: 15_000 },
        )
        .catch(async (err) => {
          throw new Error(`${(err as Error).message}\n${await tracked.diagnose('joulu-lyrics')}`)
        })

      await page.waitForFunction(
        () => (document.getElementById('status')?.querySelectorAll('.carry').length ?? 0) >= 3,
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      const ctas = await page.locator('#status .carry').allInnerTexts()
      expect(ctas).toEqual(['replay song', 'autoplay from start', 'ikurad.io ↗'])

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })

  it('cheap /pulse endpoint reports alive, lastRevealAt, and release on both main and joulu', async () => {
    const [mainPulse, jouluPulse] = await Promise.all([
      fetch(`${mainRadio.url}/pulse`).then((r) => {
        expect(r.status).toBe(200)
        return r.json()
      }),
      fetch(`${jouluRadio.url}/pulse`).then((r) => {
        expect(r.status).toBe(200)
        return r.json()
      }),
    ])
    expect(mainPulse.alive).toBe(true)
    expect(typeof mainPulse.lastRevealAt).toBe('number')
    expect(typeof mainPulse.release).toBe('string')
    expect(mainPulse.revealed).toBe('3')

    expect(jouluPulse.alive).toBe(true)
    expect(jouluPulse.mode).toBe('calendar')
    expect(typeof jouluPulse.lastRevealAt).toBe('number')
    expect(typeof jouluPulse.release).toBe('string')
    expect(jouluPulse.revealed).toBe(2)
  })

  it('frequencies endpoints enforce album threshold and never reflect unknown slugs', async () => {
    // Mock archive has only 3 songs (< MIN_FREQUENCY_SONGS = 7), so no Frequency qualifies yet
    const listRes = await fetch(`${mainRadio.url}/frequencies`)
    expect(listRes.status).toBe(200)
    const listBody = (await listRes.json()) as { frequencies: unknown[] }
    expect(listBody.frequencies).toEqual([])

    const page404 = await fetch(`${mainRadio.url}/f/nonexistent-ugc-slug`)
    expect(page404.status).toBe(404)

    const tactus404 = await fetch(`${mainRadio.url}/tactus?f=nonexistent-ugc-slug`)
    expect(tactus404.status).toBe(404)
  })

  it('eternal math playlists (/m/<slug>): lists sequences, paginates lazily with cursor, and plays chronologically', async () => {
    const indexRes = await fetch(`${mainRadio.url}/math`)
    expect(indexRes.status).toBe(200)
    const indexBody = (await indexRes.json()) as { playlists: { slug: string }[] }
    expect(indexBody.playlists.map((p) => p.slug)).toEqual([
      'log10',
      'log2',
      'factorial',
      'fibonacci',
      'repdigit',
      'cube',
      'square',
      'palindrome',
      'prime',
    ])

    expect((await fetch(`${mainRadio.url}/m/unknown-seq`)).status).toBe(404)
    expect((await fetch(`${mainRadio.url}/m/unknown-seq.json`)).status).toBe(404)
    expect((await fetch(`${mainRadio.url}/m/log2.json?after=bad`)).status).toBe(400)

    // Lazy cursor pagination on /m/log2.json (Songs 1 and 2 match within mock 3-song archive)
    const p1 = (await (await fetch(`${mainRadio.url}/m/log2.json?limit=1`)).json()) as {
      songs: { song: string }[]
      nextAfter?: string
      hasMore: boolean
    }
    expect(p1.songs.map((s) => s.song)).toEqual(['1'])
    expect(p1.nextAfter).toBe('1')
    expect(p1.hasMore).toBe(true)

    const p2 = (await (await fetch(`${mainRadio.url}/m/log2.json?after=1&limit=1`)).json()) as {
      songs: { song: string }[]
      nextAfter?: string
      nextSong?: string
      hasMore: boolean
    }
    expect(p2.songs.map((s) => s.song)).toEqual(['2'])
    expect(p2.nextAfter).toBe('2')
    expect(p2.nextSong).toBe('4')
    expect(p2.hasMore).toBe(false)

    // /m/prime.json starts at 2 (never 1) and predicts next prime 5
    const primes = (await (await fetch(`${mainRadio.url}/m/prime.json`)).json()) as { songs: { song: string }[]; nextSong?: string }
    expect(primes.songs.map((s) => s.song)).toEqual(['2', '3'])
    expect(primes.nextSong).toBe('5')

    // Browser playback on /m/log2 plays Song 1 -> Song 2 seamlessly, never repeats, and waits forever for Song 4
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${mainRadio.url}/m/log2`, { waitUntil: 'load' })
      expect(await page.title()).toContain('Powers of 2')
      expect(await page.locator('#offered').innerText()).toContain('Powers of 2 · 2ⁿ')
      expect(await page.locator('#autoplay').isHidden()).toBe(true)

      const play = page.locator('#play')
      await play.waitFor({ state: 'visible', timeout: 10_000 })
      await play.click()

      await page.waitForFunction(
        () => (document.getElementById('output')?.textContent ?? '').includes('Copper dawn wakes the wire'),
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      await page.waitForFunction(
        () => (document.getElementById('output')?.textContent ?? '').includes('Velvet orbit turns without sound'),
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      await page.waitForFunction(
        () => {
          const text = document.getElementById('output')?.textContent ?? ''
          const status = document.getElementById('status')?.textContent ?? ''
          return text.includes('waiting for Song 4') && status.includes('Powers of 2 · waiting for Song 4')
        },
        undefined,
        { polling: 150, timeout: 15_000 },
      )
      const ctas = await page.locator('#status .carry').allInnerTexts()
      expect(ctas).toEqual(['tune to live'])

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })

  it('iku knob easter egg: typing "iku" reveals the secret knob and live Web Audio effect rack', async () => {
    const tracked = await openTrackedPage(browser)
    try {
      const { page } = tracked
      await page.goto(`${mainRadio.url}/`, { waitUntil: 'load' })
      await page.locator('#play').waitFor({ state: 'visible', timeout: 10_000 })

      // Never advertised or present in the DOM until "iku" is typed
      expect(await page.locator('#iku-knob').count()).toBe(0)

      await page.keyboard.type('iku')
      const ikuKnob = page.locator('#iku-knob')
      await ikuKnob.waitFor({ state: 'visible', timeout: 5_000 })
      expect(await page.locator('#iku-panel').isHidden()).toBe(true)

      await ikuKnob.click()
      const ikuPanel = page.locator('#iku-panel')
      await ikuPanel.waitFor({ state: 'visible', timeout: 5_000 })

      // All 5 rack units render in signal-chain order
      const unitIds = await page.locator('#iku-panel .iku-unit').evaluateAll((els) => els.map((e) => e.getAttribute('data-unit')))
      expect(unitIds).toEqual(['voice', 'glue', 'echo', 'echo-shape', 'limiter'])

      // Toggling glue bypass updates readout immediately; reset restores default
      const glueToggle = page.locator('[data-unit="glue"] .iku-power')
      const glueReadout = page.locator('[data-unit="glue"] .iku-readout')
      expect(await glueReadout.innerText()).toContain('-17 dB')
      await glueToggle.click()
      expect(await glueReadout.innerText()).toBe('bypass')

      // Adjusting echo warmth dial via keyboard updates readout live
      const warmthDial = page.locator('[data-unit="echo-shape"] .iku-dial')
      await warmthDial.focus()
      await page.keyboard.press('End')
      expect(await page.locator('[data-unit="echo-shape"] .iku-readout').innerText()).toContain('lp 1.1k')

      await page.locator('#iku-panel .iku-reset').click()
      expect(await glueReadout.innerText()).toContain('-17 dB')
      expect(await page.locator('[data-unit="echo-shape"] .iku-readout').innerText()).toContain('lp 2.2k')

      // Hidden interactive 4-stage Radio View is reachable only via the button behind the iku knob
      expect(await page.locator('#radio-stage').count()).toBe(0)
      const radioBtn = page.locator('#iku-radio-btn')
      await radioBtn.click()
      await page.locator('#radio-stage').waitFor({ state: 'visible', timeout: 5_000 })
      expect(await ikuPanel.isHidden()).toBe(true)
      expect(await page.locator('#radio-counter .rc-wheel').count()).toBeGreaterThanOrEqual(20)
      expect(await page.locator('#radio-stage .rv-bay').count()).toBe(3)
      expect(await page.locator('#rv-score-canvas').isVisible()).toBe(true)
      // Interactive stem mute lights reset-mix button and clicking reset restores clean state
      const firstMuteBtn = page.locator('#radio-stage .rv-stem-row .rv-ms button').first()
      await firstMuteBtn.click()
      expect(await firstMuteBtn.evaluate((el) => el.classList.contains('m-on'))).toBe(true)
      const resetMixBtn = page.locator('#radio-stage button.rv-btn.warn')
      expect(await resetMixBtn.isVisible()).toBe(true)
      await resetMixBtn.click()
      expect(await firstMuteBtn.evaluate((el) => el.classList.contains('m-on'))).toBe(false)
      expect(await resetMixBtn.isHidden()).toBe(true)
      await page.keyboard.press('Escape')
      expect(await page.locator('#radio-stage').isHidden()).toBe(true)

      // Opening the public knob closes the iku panel cleanly
      await ikuKnob.click()
      await ikuPanel.waitFor({ state: 'visible', timeout: 5_000 })
      await page.locator('#knob').click()
      expect(await ikuPanel.isHidden()).toBe(true)

      tracked.assertClean()
    } finally {
      await tracked.close()
    }
  })
})
