import { ask, Unshapely } from 'tools'

/** Exact `lines` items, no more, no fewer. The mind is told so in a schema, not only in words. */
export function verseSchema(lines = 4) {
  const count = Math.max(1, Math.round(lines))
  return {
    type: 'object',
    properties: {
      lines: {
        type: 'array',
        items: { type: 'string' },
        minItems: count,
        maxItems: count,
      },
    },
    required: ['lines'],
  }
}

/** Asks the mind for a verse of `lines` lines (default 4). Throws Unshapely if it answers in a shape that is not a verse. */
export async function askVerse(
  instruction: string,
  verse: string,
  temperature: number,
  lines = 4,
): Promise<string[]> {
  const answer = await ask<{ lines?: unknown }>({
    instruction,
    input: verse,
    schema: verseSchema(lines),
    temperature,
  })
  const got = answer?.lines
  if (
    !Array.isArray(got) ||
    !got.every((line) => typeof line === 'string')
  ) {
    throw new Unshapely(JSON.stringify(answer))
  }
  return got.map((line: string) => line.trim())
}
