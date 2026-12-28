import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const xiaohongshuCreatorCommercial: CapabilityDefinition = {
  name: "xiaohongshu.creator.commercial",
  meta: {
    title: "Get a Xiaohongshu creator's Pugongying pricing profile",
    topics: ["social", "gtm"],
    subject: "xiaohongshu",
    summary:
      "Get official Pugongying image-note and video-note sponsorship quotes, follower count, and commercial stats for a Xiaohongshu creator.",
    description:
      "Get official Pugongying image-note and video-note sponsorship quotes, follower count, and commercial stats for a Xiaohongshu creator.",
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
      name: { type: "string", minLength: 1 },
      red_id: { type: "string" },
      location: { type: "string" },
      followers: { type: "integer" },
      likes_and_collects: { type: "integer" },
      business_notes: { type: "integer" },
      picture_price_cny: { type: "number" },
      video_price_cny: { type: "number" },
      avatar_url: { type: "string" },
    },
    required: ["user_id", "name"],
    additionalProperties: false,
  },
};
