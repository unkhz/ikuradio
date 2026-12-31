import type { TemplateDefinition } from "arkku";

// A Musicianism strategy says how a Song's Mood is translated into the sound
// prompt fed to MusicGen. Each record lives in a folder of its own under
// packages/mood/musicianisms/<slug>/musicianism.md with its state and autonomous
// draw weight (0..10), mirroring how Arrangements are stored and weighted.

const knownStrategies = ["band", "imaginarium", "concrete", "direct", "soloist", "chamber"];

/** Opening sentence for any Frequency derived from a Musicianism strategy record. */
export const promo = "This frequency collects songs scored with one accompaniment approach.";

export default {
  getFilename(input) {
    return `packages/mood/musicianisms/${input.slug}/musicianism.md`;
  },
  meta: {
    type: "object",
    properties: {
      state: {
        type: "string",
        enum: ["draft", "active", "retired"],
        default: "draft",
        description: "Only an active Musicianism strategy may be drawn for a Song. A retired one is still read for archived Songs.",
      },
      weight: {
        type: "integer",
        minimum: 0,
        maximum: 10,
        description: "How likely it is to be drawn when no Musicianism is pinned, from 0 (never drawn automatically) to 10 (common). Omitted defaults to 1.",
      },
      promo: {
        type: "string",
        description: "Short evergreen description for this Musicianism's Frequency and prompt context.",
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
    if (record.meta.state === "active" && !knownStrategies.includes(record.meta.slug)) {
      throw new Error(`an active Musicianism strategy must be implemented in packages/mood: unknown slug "${record.meta.slug}"`);
    }
  },
} satisfies TemplateDefinition;
