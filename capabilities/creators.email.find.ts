import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const creatorsEmailFind: CapabilityDefinition = {
  name: "creators.email.find",
  meta: {
    title: "Find a social creator's business email",
    topics: ["social", "gtm"],
    subject: "creators",
    summary:
      "Discover public business contact emails and linked profiles for an Instagram, TikTok, YouTube, X, or Facebook creator.",
    description:
      "Discover public business contact emails and linked profiles for an Instagram, TikTok, YouTube, X, or Facebook creator.",
  },
  examples: [{ input: { platform: "youtube", handle: "nasa" } }],
  input: {
    type: "object",
    properties: {
      platform: {
        type: "string",
        enum: ["instagram", "tiktok", "youtube", "x", "facebook"],
      },
      handle: {
        type: "string",
        minLength: 1,
        description: "Creator handle without @.",
      },
    },
    required: ["platform", "handle"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      platform: { type: "string" },
      handle: { type: "string" },
      profile_url: { type: "string" },
      emails: {
        type: "array",
        items: {
          type: "object",
          properties: {
            email: { type: "string", minLength: 1 },
            source_urls: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["email"],
          additionalProperties: false,
        },
      },
      linked_profiles: {
        type: "array",
        items: { type: "string" },
      },
    },
    required: ["emails"],
    additionalProperties: false,
  },
};
