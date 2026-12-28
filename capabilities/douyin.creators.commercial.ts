import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const douyinCreatorsCommercial: CapabilityDefinition = {
  name: "douyin.creators.commercial",
  meta: {
    title: "Search Douyin Xingtu commercial creators",
    topics: ["social", "gtm"],
    subject: "douyin",
    summary:
      "Search Douyin Xingtu commercial creators with follower counts, official sponsorship pricing, expected views, and e-commerce levels.",
    description:
      "Search Douyin Xingtu commercial creators with follower counts, official sponsorship pricing, expected views, and e-commerce levels.",
  },
  examples: [{ input: { query: "科技", limit: 10 } }],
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
            kol_id: { type: "string", minLength: 1 },
            name: { type: "string", minLength: 1 },
            followers: { type: "integer" },
            price_20_60s_cny: { type: "number" },
            price_60s_plus_cny: { type: "number" },
            expected_plays: { type: "integer" },
            city: { type: "string" },
            ecom_level: { type: "string" },
            avatar_url: { type: "string" },
          },
          required: ["kol_id", "name"],
          additionalProperties: false,
        },
      },
    },
    required: ["creators"],
    additionalProperties: false,
  },
};
