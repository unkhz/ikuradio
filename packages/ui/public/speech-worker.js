// The speaking throat, away from the page's own thread, so the page never
// stutters while a DJ's words are said. The page sends the compiled engine and
// the dictionary once, then asks for speech; each comes back as samples plus
// ear-weighted loudness metrics so spoken song parts sit cleanly beside sung vocals.

import { openSpeech, speechRate } from './speech.js'
import { safeThroat } from './choir.js'
import { measureVoice } from './mix.js'

let speech

onmessage = async ({ data }) => {
  if (data.open) {
    try {
      speech = await openSpeech(data.open.engine, data.open.dictionary)
      postMessage({ opened: true })
    } catch (error) {
      postMessage({ opened: false, error: String(error.message ?? error) })
    }
    return
  }
  try {
    const request = data.safe ? safeThroat(data.say) : data.say
    const said = speech.say(request)
    const metrics = measureVoice(said.samples, speechRate)
    postMessage({ job: data.job, ...said, metrics }, [said.samples.buffer])
  } catch (error) {
    postMessage({ job: data.job, error: String(error.message ?? error) })
  }
}
