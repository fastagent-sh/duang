import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const douyinCreatorAudience: CapabilityDefinition = {
  name: "douyin.creator.audience",
  meta: {
    title: "Get a Douyin creator's Xingtu audience demographics",
    topics: ["social", "gtm"],
    subject: "douyin",
    summary:
      "Get audience gender, age, city tier, device brand, and interest breakdowns for a Douyin Xingtu creator.",
    description:
      "Get audience gender, age, city tier, device brand, and interest breakdowns for a Douyin Xingtu creator.",
  },
  examples: [{ input: { kol_id: "900000000000001" } }],
  input: {
    type: "object",
    properties: {
      kol_id: {
        type: "string",
        minLength: 1,
        description: "Douyin Xingtu star_id / kolId.",
      },
    },
    required: ["kol_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      kol_id: { type: "string", minLength: 1 },
      dimensions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            dimension: { type: "string", minLength: 1 },
            summary: { type: "string" },
            buckets: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  label: { type: "string", minLength: 1 },
                  value: { type: "number" },
                },
                required: ["label", "value"],
                additionalProperties: false,
              },
            },
          },
          required: ["dimension", "buckets"],
          additionalProperties: false,
        },
      },
    },
    required: ["kol_id", "dimensions"],
    additionalProperties: false,
  },
};
