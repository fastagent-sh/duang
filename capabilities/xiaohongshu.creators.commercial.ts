import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const xiaohongshuCreatorsCommercial: CapabilityDefinition = {
  name: "xiaohongshu.creators.commercial",
  meta: {
    title: "Search Xiaohongshu Pugongying commercial creators",
    topics: ["social", "gtm"],
    subject: "xiaohongshu",
    summary:
      "Search Xiaohongshu Pugongying commercial creators with official image-note and video-note sponsorship pricing.",
    description:
      "Search Xiaohongshu Pugongying commercial creators with official image-note and video-note sponsorship pricing.",
  },
  examples: [{ input: { query: "咖啡", limit: 10 } }],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      creators: {
        type: "array",
        items: {
          type: "object",
          properties: {
            user_id: { type: "string", minLength: 1 },
            name: { type: "string", minLength: 1 },
            red_id: { type: "string" },
            location: { type: "string" },
            followers: { type: "integer" },
            picture_price_cny: { type: "number" },
            video_price_cny: { type: "number" },
            business_notes: { type: "integer" },
            avatar_url: { type: "string" },
          },
          required: ["user_id", "name"],
          additionalProperties: false,
        },
      },
    },
    required: ["creators"],
    additionalProperties: false,
  },
};
