import { describe, it, expect } from 'bun:test'
import { isLocalHost, mindArguments, mindHealth } from './waking.js'

describe('mindArguments', () => {
  const args = mindArguments({
    model: '/song/models/mind.gguf',
    host: '127.0.0.1',
    port: 8088,
    context: 2048,
    slots: 5,
  })
  const value = (flag: string) => args[args.indexOf(flag) + 1]

  it('puts the whole mind on the GPU, with flash attention', () => {
    expect(value('--n-gpu-layers')).toBe('999')
    expect(value('--flash-attn')).toBe('on')
  })

  it('answers five questions at once, each with its own context', () => {
    expect(value('--parallel')).toBe('5')
    expect(value('--ctx-size')).toBe(`${2048 * 5}`)
  })

  it('listens only on the machine itself', () => {
    expect(value('--host')).toBe('127.0.0.1')
    expect(value('--port')).toBe('8088')
    expect(value('--model')).toBe('/song/models/mind.gguf')
  })
})

describe('mindHealth', () => {
  it('detects a wedged llama-server that answers /health but stalls on /slots', async () => {
    const wedgedFetch = async (url: string) => {
      if (url.endsWith('/health')) return new Response('{"status":"ok"}', { status: 200 })
      throw new DOMException('The operation timed out.', 'TimeoutError')
    }
    expect(await mindHealth('http://127.0.0.1:8088', { fetcher: wedgedFetch, slotsTimeoutMs: 50, retryDelayMs: 0 })).toBe('wedged')
  })

  it('reports ok when both /health and /slots respond, or when /slots is unimplemented (404/501)', async () => {
    const okFetch = async () => new Response('{"status":"ok"}', { status: 200 })
    const noSlotsFetch = async (url: string) =>
      url.endsWith('/health') ? new Response('ok', { status: 200 }) : new Response('not found', { status: 404 })
    expect(await mindHealth('http://127.0.0.1:8088', { fetcher: okFetch, retryDelayMs: 0 })).toBe('ok')
    expect(await mindHealth('http://127.0.0.1:8088', { fetcher: noSlotsFetch, retryDelayMs: 0 })).toBe('ok')
  })

  it('reports down when /health fails', async () => {
    const downFetch = async () => {
      throw new Error('ECONNREFUSED')
    }
    expect(await mindHealth('http://127.0.0.1:8088', { fetcher: downFetch, retryDelayMs: 0 })).toBe('down')
  })

  it('identifies loopback hosts safely', () => {
    expect(isLocalHost('127.0.0.1')).toBe(true)
    expect(isLocalHost('localhost')).toBe(true)
    expect(isLocalHost('::1')).toBe(true)
    expect(isLocalHost('192.168.1.50')).toBe(false)
    expect(isLocalHost('example.com')).toBe(false)
  })
})
