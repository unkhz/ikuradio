// Waking the mind. The song keeps its own mind: when it wakes, it starts
// llama.cpp's server with the model on its shelf, tuned for the machine it
// lives on, and when it rests, it lets the mind rest too. That way, one day,
// the Music can have the GPU while the mind sleeps.
//
// If a mind is already awake where the song looks for one, the song asks
// that one and leaves it alone.

import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getEnv } from './env.js'

export type Waking = {
  /** Resolves when the mind can answer, or when the song gives up waiting. */
  ready: Promise<boolean>
  /** Lets the mind rest, if the song woke it. Resolves when it has, and the GPU is free. */
  rest(): Promise<void>
}

/** How the mind is started, for the machine the song lives on. */
export function mindArguments({
  model,
  host,
  port,
  context,
  slots,
}: {
  model: string
  host: string
  port: number
  context: number
  slots: number
}): string[] {
  return [
    ['--model', model],
    ['--host', host],
    ['--port', `${port}`],
    // every layer on the GPU
    ['--n-gpu-layers', '999'],
    ['--flash-attn', 'on'],
    // each iteration asks for five verses at once; they are answered together
    ['--parallel', `${slots}`],
    ['--ctx-size', `${context * slots}`],
    // a cache of half the size, at no cost anyone could hear
    ['--cache-type-k', 'q8_0'],
    ['--cache-type-v', 'q8_0'],
    ['--no-webui'],
  ].flat()
}

export function isLocalHost(hostname: string): boolean {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1' || hostname === '[::1]'
}

export type MindFetcher = (input: string, init?: RequestInit) => Promise<Response>

async function answers(host: string, fetcher: MindFetcher = fetch) {
  try {
    const response = await fetcher(`${host}/health`, {
      signal: AbortSignal.timeout(2000),
    })
    return response.ok
  } catch {
    return false
  }
}

async function slotsRespond(host: string, fetcher: MindFetcher = fetch, timeoutMs = 4000) {
  try {
    const response = await fetcher(`${host}/slots`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    // A 2xx response confirms the inference loop answered; 404/501 means a non-llama server without /slots answered promptly.
    return response.ok || response.status === 404 || response.status === 501
  } catch {
    return false
  }
}

export type MindHealth = 'ok' | 'down' | 'wedged'

/**
 * Checks whether the mind at `host` is truly serving inference, not merely
 * answering `/health` from an idle HTTP thread while its CUDA/slot loop is deadlocked.
 */
export async function mindHealth(
  host: string,
  {
    fetcher = fetch,
    slotsTimeoutMs = 4000,
    retryDelayMs = 1500,
  }: { fetcher?: MindFetcher; slotsTimeoutMs?: number; retryDelayMs?: number } = {},
): Promise<MindHealth> {
  if (!(await answers(host, fetcher))) return 'down'
  if (await slotsRespond(host, fetcher, slotsTimeoutMs)) return 'ok'
  if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
  if (await slotsRespond(host, fetcher, slotsTimeoutMs)) return 'ok'
  return (await answers(host, fetcher)) ? 'wedged' : 'down'
}

function signalPid(pid: number, signal: NodeJS.Signals) {
  try {
    process.kill(pid, signal)
    return true
  } catch {
    return false
  }
}

async function waitUntilDown(host: string, maxMs: number): Promise<boolean> {
  const deadline = Date.now() + maxMs
  while (Date.now() < deadline) {
    if (!(await answers(host))) return true
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return !(await answers(host))
}

async function killWedgedLocalMind(host: string, pidFile: string, port: number) {
  if (existsSync(pidFile)) {
    const raw = readFileSync(pidFile, 'utf8').trim()
    const pid = Number(raw)
    if (Number.isInteger(pid) && pid > 1 && pid !== process.pid) {
      signalPid(pid, 'SIGTERM')
      if (await waitUntilDown(host, 3000)) {
        rmSync(pidFile, { force: true })
        return
      }
      signalPid(pid, 'SIGKILL')
      await waitUntilDown(host, 2000)
    }
    rmSync(pidFile, { force: true })
  }
  if (!(await answers(host))) return
  // Fallback when a wedged local llama-server predates PID tracking
  const pattern = `llama-server.*--port ${port}(\\s|$)`
  spawnSync('pkill', ['-TERM', '-f', pattern], { stdio: 'ignore' })
  if (await waitUntilDown(host, 3000)) return
  spawnSync('pkill', ['-KILL', '-f', pattern], { stdio: 'ignore' })
  await waitUntilDown(host, 2000)
}

/** Wakes the mind, unless it is already awake and responsive or has no model to wake with. */
export function wakeMind(log = 'memory/mind.log', modelOverride?: string): Waking {
  const { MIND_HOST, MIND_MODEL, MIND_CONTEXT, MIND_SLOTS } = getEnv()
  const chosenModel = modelOverride && existsSync(modelOverride) ? modelOverride : MIND_MODEL
  if (modelOverride && chosenModel !== modelOverride) {
    console.warn(`no model at ${modelOverride}; falling back to ${MIND_MODEL}`)
  }
  const pidFile = join(dirname(log), 'mind.pid')
  let child: ChildProcess | undefined

  const ready = (async () => {
    const url = new URL(MIND_HOST)
    const port = Number(url.port || 80)
    const health = await mindHealth(MIND_HOST)
    if (health === 'ok') return true
    if (health === 'wedged') {
      if (!isLocalHost(url.hostname)) {
        console.warn(`the mind at ${MIND_HOST} answered /health but stalled on /slots`)
        return false
      }
      console.warn(`the mind at ${MIND_HOST} answered /health but stalled on /slots; restarting local llama-server`)
      await killWedgedLocalMind(MIND_HOST, pidFile, port)
      if (await answers(MIND_HOST)) {
        console.warn(`the wedged mind at ${MIND_HOST} could not be stopped`)
        return false
      }
    }
    if (!existsSync(chosenModel)) {
      console.warn(
        `there is no mind on the shelf at ${chosenModel}; the song will wait for one at ${MIND_HOST}`,
      )
      return false
    }
    mkdirSync(dirname(log), { recursive: true })
    // the log of this waking, and of the one before; nothing older is kept
    if (existsSync(log)) renameSync(log, `${log}.1`)
    const out = openSync(log, 'w')
    child = spawn(
      'llama-server',
      mindArguments({
        model: chosenModel,
        host: url.hostname,
        port,
        context: MIND_CONTEXT,
        slots: MIND_SLOTS,
      }),
      { stdio: ['ignore', out, out] },
    )
    if (child.pid) writeFileSync(pidFile, `${child.pid}\n`)
    // whoever woke the mind takes it down when it ends, however it ends: a
    // mind left awake by a Studio that fell holds the GPU, and the next
    // Studio, finding it awake, only asks it and never lets it rest, so the
    // Music has no room
    const mind = child
    const letGo = () => {
      try {
        mind.kill('SIGTERM')
      } catch {
        // already gone
      }
    }
    process.once('exit', letGo)
    child.on('exit', (code) => {
      process.off('exit', letGo)
      rmSync(pidFile, { force: true })
      if (code) console.warn(`the mind stopped (${code}); see ${log}`)
      child = undefined
    })
    // a model of a few gigabytes takes a while to settle onto the GPU
    for (let waited = 0; waited < 300 && child; waited++) {
      if ((await answers(MIND_HOST)) && (await slotsRespond(MIND_HOST, fetch, 2000))) {
        console.log(`the mind is awake: ${chosenModel}`)
        return true
      }
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    return false
  })()

  return {
    ready,
    rest() {
      const resting = child
      if (!resting || resting.exitCode !== null) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const forceKill = setTimeout(() => {
          try {
            resting.kill('SIGKILL')
          } catch {
            // already gone
          }
        }, 5000)
        forceKill.unref()
        resting.once('exit', () => {
          clearTimeout(forceKill)
          resolve()
        })
        resting.kill('SIGTERM')
      })
    },
  }
}

/**
 * A mind that sleeps between its words. It is woken when words are needed
 * and let rest when they are written, so that whatever else needs the GPU,
 * the Music, can have it in between. Waking a mind that is awake, or
 * letting a resting one rest, does nothing.
 */
export class Sleeper {
  private waking?: Waking

  constructor(private readonly log = 'memory/mind.log') {}

  /** Wakes the mind, if it sleeps. Optionally overrides the GGUF model path (e.g. Poro for Finnish). */
  wake(model?: string): Promise<boolean> {
    this.waking ??= wakeMind(this.log, model)
    return this.waking.ready
  }

  /** Lets the mind rest, if it is awake. Resolves when the GPU is free. */
  async rest(): Promise<void> {
    const waking = this.waking
    this.waking = undefined
    if (!waking) return
    await waking.ready
    await waking.rest()
  }
}
