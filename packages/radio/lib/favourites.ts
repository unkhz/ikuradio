// The encore's first setup, Favourites (plan "Encores"): the critic's
// favourites and memories, rotated. The critic's file is hand-written and
// the scientist's; the Radio only reads it.
// - `favorites`: part-keyed Songs (`1`) or sections (`"45:3"`) marking a
//   memorable part; an encore plays the Song (a section counts as its Song).
// - `memories`: qualification-keyed Songs (e.g. `{ no_one_cared: [12345] }`)
//   classifying whole Songs for encores and future features.

/** A critic's file, as the Radio reads it. */
export type Critic = {
  favorites?: Partial<Record<string, (number | string)[]>>
  memories?: Partial<Record<string, (number | string)[]>>
}

/** Canonical part order flattened first; any other favorite parts follow in file order. */
const coreParts = ['verse', 'chorus', 'bridge']

function parseSongId(entry: number | string): string | undefined {
  const match = /^(\d{1,400})(?::\d+)?$/.exec(String(entry).trim())
  return match ? `${BigInt(match[1]!)}` : undefined
}

function listEntries(entries: unknown): string[] {
  if (!Array.isArray(entries)) return []
  const songs: string[] = []
  for (const entry of entries) {
    const id = parseSongId(entry as number | string)
    if (id) songs.push(id)
  }
  return songs
}

/**
 * The critic's per-qualification song memories, normalized to deduplicated Song IDs.
 * Unreadable entries and empty/non-array lists are omitted.
 */
export function memoriesOf(critic: Critic | undefined): Record<string, string[]> {
  const memories = critic?.memories
  if (!memories || typeof memories !== 'object') return {}
  const out: Record<string, string[]> = {}
  for (const [qualification, listed] of Object.entries(memories)) {
    const songs = [...new Set(listEntries(listed))]
    if (songs.length > 0) out[qualification] = songs
  }
  return out
}

/**
 * The Songs a critic names across all `favorites` parts and `memories` qualifications,
 * each once, in order (`verse`, `chorus`, `bridge`, other favorite parts, then memories);
 * anything unreadable is left out.
 */
export function favouriteSongs(critic: Critic | undefined): string[] {
  const favorites = critic?.favorites
  const extraParts =
    favorites && typeof favorites === 'object'
      ? Object.keys(favorites).filter((part) => !coreParts.includes(part))
      : []
  const favoriteIds = [...coreParts, ...extraParts].flatMap((part) => listEntries(favorites?.[part]))
  const memoryIds =
    critic?.memories && typeof critic.memories === 'object'
      ? Object.values(critic.memories).flatMap((listed) => listEntries(listed))
      : []
  return [...new Set([...favoriteIds, ...memoryIds])]
}

/**
 * The Songs to try for the next encore, in turn: the one after the last
 * encore aired, then each after it, round again to the last itself. A last
 * that is no longer a favourite starts the list over, so a restart does not
 * always begin at the first, and a changed file does not strand it.
 */
export function inTurn(favourites: readonly string[], last: string | undefined): string[] {
  const at = last === undefined ? -1 : favourites.indexOf(last)
  return [...favourites.slice(at + 1), ...favourites.slice(0, at + 1)]
}
