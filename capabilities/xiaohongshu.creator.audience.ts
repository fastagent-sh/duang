import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const xiaohongshuCreatorAudience: CapabilityDefinition = {
  name: "xiaohongshu.creator.audience",
  meta: {
    title: "Get a Xiaohongshu creator's Pugongying audience demographics",
    topics: ["social", "gtm"],
    subject: "xiaohongshu",
    summary:
      "Get fan gender split, age brackets, and top interest categories for a Xiaohongshu Pugongying creator.",
    description:
      "Get fan gender split, age brackets, and top interest categories for a Xiaohongshu Pugongying creator.",
  },
  examples: [{ input: { user_id: "000000000000000000000001" } }],
  input: {
    type: "object",
    properties: {
      user_id: {
        type: "string",
        minLength: 1,
        description: "Xiaohongshu user ID.",
      },
    },
    required: ["user_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      user_id: { type: "string", minLength: 1 },
      female_ratio: { type: "number" },
      male_ratio: { type: "number" },
      ages: {
        type: "array",
        items: {
          type: "object",
          properties: {
            group: { type: "string", minLength: 1 },
            ratio: { type: "number" },
          },
          required: ["group", "ratio"],
          additionalProperties: false,
        },
      },
      interests: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            ratio: { type: "number" },
          },
          required: ["name", "ratio"],
          additionalProperties: false,
        },
      },
    },
    required: ["user_id", "ages", "interests"],
    additionalProperties: false,
  },
};
