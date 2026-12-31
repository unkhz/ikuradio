import type { TemplateDefinition } from "arkku";

// A Pattern says which cyclic harmonic progression template a Song follows
// (or `free` for roaming harmony). Each record lives in a folder of its own
// under packages/melody/patterns/<slug>/pattern.md with its state and autonomous
// draw weight (0..10), mirroring how Arrangements are stored and weighted.

const knownPatterns = ["free", "drone", "shuttle", "folk", "blues-8", "blues-12", "pop-4", "jazz", "chromatic", "andalusian", "canon", "ostinato"];

export default {
  getFilename(input) {
    return `packages/melody/patterns/${input.slug}/pattern.md`;
  },
  meta: {
    type: "object",
    properties: {
      state: {
        type: "string",
        enum: ["draft", "active", "retired"],
        default: "draft",
        description: "Only an active Pattern may be drawn for a Song. A retired one is still read for archived Songs.",
      },
      weight: {
        type: "integer",
        minimum: 0,
        maximum: 10,
        description: "How likely it is to be drawn when no Pattern is pinned, from 0 (never drawn automatically) to 10 (common). Omitted defaults to 1.",
      },
    },
    required: ["state"],
    additionalProperties: false,
  },

  createRecord(input, api) {
    return api.createBody(input, `# ${input.title}\n`);
  },

  deriveMeta(body, api) {
    return api.deriveMeta(body);
  },

  validateRecord(record, api) {
    api.validateRecord(record);
    if (record.meta.state === "active" && !knownPatterns.includes(record.meta.slug)) {
      throw new Error(`an active Pattern must be implemented in packages/melody: unknown slug "${record.meta.slug}"`);
    }
  },
} satisfies TemplateDefinition;
