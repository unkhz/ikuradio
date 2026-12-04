// One singer's throat, away from the page's own thread, so the page never
// stutters while a take is sung. The page sends the compiled engine (and
// optional English dictionary) once, then takes one at a time; each comes back
// as samples.

import { openThroat } from './throat.js'
import { performTake } from './choir.js'

let throat

onmessage = async ({ data }) => {
  if (data.open) {
    try {
      throat = await openThroat(data.open.engine, data.open.dictionary ?? '')
      postMessage({ opened: true, hasDict: Boolean(data.open.dictionary) })
    } catch (error) {
      postMessage({ opened: false, error: String(error.message ?? error) })
    }
    return
  }
  const { job, take, body, dictionary, plan } = data
  try {
    if (dictionary) throat.loadDictionary(dictionary)
    let score = take
    if (plan) {
      let syllables = take.syllables
      if (!syllables && take.lyrics) {
        try {
          syllables = throat.syllables(take.lyrics, take.lang ?? 'en')
        } catch {}
      }
      score = performTake(take, plan, syllables)
    }
    let samples
    const stripMeta = (s) => {
      if (!s || s.delivery === undefined) return s
      const { delivery: _delivery, ...rest } = s
      return rest
    }
    try {
      samples = throat.sing(stripMeta(score), body)
    } catch (error) {
      if (!plan) throw error
      samples = throat.sing(stripMeta(take), body)
    }
    postMessage({ job, samples }, [samples.buffer])
  } catch (error) {
    postMessage({ job, error: String(error.message ?? error) })
  }
}
