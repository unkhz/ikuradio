// Written over the guide (plan "The two-voice guide", step 4): re-exports the
// single shared section-writing pipeline from `melody` so Studio and Composer
// always execute the exact same code path.

import type { UsedProgression } from './progression.js'
import {
  compass,
  longestRun,
  standingOnChord,
  sungAs,
  sungMidi,
  timedScoreLine as timedLine,
  writeSections,
  type Fitted,
  type Unwritten as BaseUnwritten,
  type Written as BaseWritten,
} from 'melody'

export { compass, longestRun, standingOnChord, sungAs, sungMidi, timedLine, writeSections }
export type { Fitted }
export type Written = BaseWritten<UsedProgression>
export type Unwritten = BaseUnwritten<UsedProgression>
