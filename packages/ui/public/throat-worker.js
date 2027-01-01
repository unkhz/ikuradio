// One singer's throat, away from the page's own thread, so the page never
// stutters while a take is sung. The page sends the compiled engine (and
// optional English dictionary) once, then takes one at a time; each comes back
// as samples.

import { openThroat, sampleRate } from './throat.js'
import { performTake, reconcileSyllableMismatch, safeThroat } from './choir.js'
import { measureVoice } from './mix.js'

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
    let syllables = take.syllables
    if (!syllables && take.lyrics && (plan || take.lang === 'es')) {
      try {
        syllables = throat.syllables(take.lyrics, take.lang ?? 'en')
      } catch {}
    }
    // Reconcile any legacy archived syllable/note mismatch (e.g., early Spanish takes
    // composed before `notes.rs` routed `Lang::Es` through `SpanishG2P`) — no-op when aligned.
    const aligned = syllables ? reconcileSyllableMismatch(take, syllables) : { take, syllables }
    const baseTake = aligned.take
    const score = plan ? performTake(baseTake, plan, aligned.syllables) : baseTake
    let samples
    const prepareForChimera = (s) => {
      if (!s) return s
      const bounded = safeThroat(s)
      if (bounded.delivery === undefined) return bounded
      const { delivery: _delivery, ...rest } = bounded
      return rest
    }
    try {
      samples = throat.sing(prepareForChimera(score), body)
    } catch (error) {
      if (!plan) throw error
      samples = throat.sing(prepareForChimera(baseTake), body)
    }
    const metrics = measureVoice(samples, sampleRate)
    postMessage({ job, samples, metrics }, [samples.buffer])
  } catch (error) {
    postMessage({ job, error: String(error.message ?? error) })
  }
}
