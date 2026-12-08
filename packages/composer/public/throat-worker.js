// Dedicated Chimera WASM Web Worker for the Composer audio benches.
// Uses Chimera's vocal tract directly with the production `safeThroat` acoustic bounds.

import { openThroat } from '/throat/throat.js'
import { safeThroat } from '/throat/choir.js'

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
    const samples = throat.sing(safeThroat(take), body)
    postMessage({ job, samples }, [samples.buffer])
  } catch (error) {
    postMessage({ job, error: String(error?.message ?? error) })
  }
}
