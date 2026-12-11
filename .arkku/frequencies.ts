// Kind-level opening sentences for Frequency OpenGraph descriptions.
//
// Each record kind that produces Frequencies exports its own `promo` from its
// `.arkku/templates/<kind>.ts` module; non-record Frequency kinds (`singer`,
// `mood`, `lang`) keep theirs here alongside them so every Frequency's lead
// sentence lives in one place on the `.arkku` side.

import { promo as arrangement } from "./templates/arrangement.ts";
import { promo as musicianism } from "./templates/musicianism.ts";
import { promo as perspective } from "./templates/perspective.ts";
import { promo as track } from "./templates/track.ts";

export type FrequencyKind =
  | "arrangement"
  | "perspective"
  | "musicianism"
  | "track"
  | "singer"
  | "mood"
  | "lang";

export const frequencyKindPromos: Readonly<Record<FrequencyKind, string>> = {
  arrangement,
  perspective,
  musicianism,
  track,
  singer: "This frequency focuses on songs featuring a specific singer from the choir.",
  mood: "This frequency collects songs sharing a particular mood.",
  lang: "This frequency gathers songs sung in one language.",
};
