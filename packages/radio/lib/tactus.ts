// The Tactus: the beat everyone keeps. It is nothing but a list of moments,
// each Song and when it began, and the Radio is its keeper.
//
// The next Song is the first one in the Archive after the last that aired.
// It begins the moment the last one ends, if it is ready by then, and if
// Receivers have had time to fetch it. If it arrives late, it begins a
// little while after it arrives: the song holds its breath, and every
// Receiver holds it at the same moment. Once a beginning has been told to
// anyone, it never moves.
//
// When no new Song is waiting, the song does not fall silent: an encore, a
// Song already aired, is announced the same way (plan "Encores"). It is an
// Airing marked as one. It is heard, and it moves the Tactus' time, but it is
// not a Song received: the history, the order of the live show, and what
// follows a Song heard again know nothing of it.

export type Airing = {
  /** The Song, counted from 0. */
  song: string
  /** When it begins, in milliseconds since the epoch, on the Radio's clock. */
  begins: number
  /** How long it lasts. */
  seconds: number
  /** Present only on a rerun: the mode the Tactus declared for it. A Song without it is the live show. */
  mode?: 'encore'
  /** What chose the rerun, in an encore: `favourites`. */
  setup?: string
}

/** When an Airing ends, in milliseconds since the epoch. */
export const endOf = ({ begins, seconds }: Airing) => begins + seconds * 1000

/**
 * Keeps every live Airing ever recorded (so early Songs like Song 1 or Song 100
 * never age out of history, search, or replay), while bounding retained encores
 * to the most recent `maxEncores` in chronological order.
 */
export function rememberedOf(aired: readonly Airing[], maxEncores = 200): Airing[] {
  let encores = 0
  for (const a of aired) if (a.mode === 'encore') encores++
  let skip = Math.max(0, encores - maxEncores)
  if (skip === 0) return [...aired]
  const out: Airing[] = []
  for (const a of aired) {
    if (a.mode === 'encore' && skip > 0) {
      skip--
      continue
    }
    out.push(a)
  }
  return out
}

/** How long Receivers are given to fetch a Song that arrived late, in milliseconds. */
export const lead = 20_000

/** How long the song may be silent before its heart is said to have stopped, in milliseconds. */
export const grace = 15 * 60_000

const order = (a: string, b: string) =>
  BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0

export class Tactus {
  constructor(
    private readonly aired: Airing[] = [],
    private readonly now: () => number = Date.now,
  ) {}

  /** The Song playing now, if one is. */
  get playing(): Airing | undefined {
    const now = this.now()
    return this.aired.findLast((a) => a.begins <= now && now < endOf(a))
  }

  /** The Song announced to begin after now, if one is. */
  get next(): Airing | undefined {
    const now = this.now()
    return this.aired.find((a) => a.begins > now)
  }

  /** The Songs that have aired, the newest last: the live show, no encores. */
  get history(): readonly Airing[] {
    return this.aired.filter((a) => !a.mode)
  }

  /** The Airings that are encores, the newest last. */
  get encores(): readonly Airing[] {
    return this.aired.filter((a) => a.mode === 'encore')
  }

  /** The mode the Tactus declares now: `encore` while a rerun is being aired, else `live`. */
  get mode(): 'live' | 'encore' {
    return this.playing?.mode ?? 'live'
  }

  /**
   * Whether an encore should be announced now: nothing waits to begin, and
   * nothing is playing, or what plays ends within the time Receivers need
   * to fetch the next. A new Song that arrives meanwhile is announced first,
   * and begins when what plays has ended.
   */
  get hungry(): boolean {
    if (this.next) return false
    const playing = this.playing
    return !playing || endOf(playing) - this.now() <= 2 * lead
  }

  /**
   * What follows a Song for someone hearing Songs again, one after another:
   * the next Song that aired to its end after it, in the order they aired,
   * a Song aired twice counted once; or live, if what follows it is the Song
   * playing now, or nothing has aired after it. Never a Song still to come.
   */
  after(song: string): { song: string } | { live: true } {
    const now = this.now()
    const live = this.history
    const at = live.findIndex((a) => a.song === song)
    const later = at >= 0 ? live.slice(at + 1) : live.filter((a) => order(a.song, song) > 0)
    const next = later.find((a) => a.song !== song)
    return next && endOf(next) <= now ? { song: next.song } : { live: true }
  }

  /** The Songs that could be announced next, of those the Archive has, in order. */
  candidates(songs: readonly string[]): string[] {
    const last = this.history.at(-1)
    return [...songs].sort(order).filter((s) => !last || order(s, last.song) > 0)
  }

  /** Which Song should be announced next, of those the Archive has. */
  candidate(songs: readonly string[]): string | undefined {
    return this.candidates(songs)[0]
  }

  /**
   * Announces a Song, if none is waiting to begin yet. Returns the Airing,
   * to be remembered, or undefined if nothing changed.
   */
  announce(song: string, seconds: number, encore?: { setup: string }): Airing | undefined {
    if (this.next) return undefined
    const last = this.aired.at(-1)
    const soonest = this.now() + lead
    const begins = last ? Math.max(endOf(last), soonest) : soonest
    const airing: Airing = { song, begins, seconds, ...(encore ? { mode: 'encore' as const, setup: encore.setup } : {}) }
    this.aired.push(airing)
    return airing
  }

  /** Whether the song is alive: singing, about to, or not silent for too long. */
  pulse(): { alive: boolean; because: string } {
    const now = this.now()
    if (this.playing) return { alive: true, because: 'singing' }
    if (this.next) return { alive: true, because: 'about to begin the next Song' }
    const last = this.aired.at(-1)
    if (!last) return { alive: true, because: 'waiting for its first Song' }
    return now - endOf(last) < grace
      ? { alive: true, because: 'holding its breath: the next Song is late' }
      : { alive: false, because: 'silent for too long, and nothing announced' }
  }
}
