// Dedicated Chimera WASM Web Worker for the Composer Beds harmony bench.
// Uses Chimera's built-in rule G2P with static vowel hums (no dictionary download).

import { openThroat } from '/throat/throat.js'

let throat

onmessage = async ({ data }) => {
  if (data.open) {
    try {
      throat = await openThroat(data.open.engine, '')
      postMessage({ opened: true })
    } catch (error) {
      postMessage({ opened: false, error: String(error?.message ?? error) })
    }
    return
  }
  const { job, take, body } = data
  try {
    const samples = throat.sing(take, body)
    postMessage({ job, samples }, [samples.buffer])
  } catch (error) {
    postMessage({ job, error: String(error?.message ?? error) })
  }
}
