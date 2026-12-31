import type { TemplateDefinition } from "arkku";

// A Motif says how lines inside a section echo or answer one another melodically
// (`free`, `aab`, `aabb`, `abab`, `riff`). Each record lives in a folder of its
// own under packages/melody/motifs/<slug>/motif.md with its state and autonomous
// draw weight (0..10), mirroring how Arrangements are stored and weighted.

const knownMotifs = ["free", "aab", "aabb", "abab", "riff", "abac", "staircase", "call-response"];

export default {
  getFilename(input) {
    return `packages/melody/motifs/${input.slug}/motif.md`;
  },
  meta: {
    type: "object",
    properties: {
      state: {
        type: "string",
        enum: ["draft", "active", "retired"],
        default: "draft",
        description: "Only an active Motif may be drawn for a Song. A retired one is still read for archived Songs.",
      },
      weight: {
        type: "integer",
        minimum: 0,
        maximum: 10,
        description: "How likely it is to be drawn when no Motif is pinned, from 0 (never drawn automatically) to 10 (common). Omitted defaults to 1.",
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
    if (record.meta.state === "active" && !knownMotifs.includes(record.meta.slug)) {
      throw new Error(`an active Motif must be implemented in packages/melody: unknown slug "${record.meta.slug}"`);
    }
  },
} satisfies TemplateDefinition;
