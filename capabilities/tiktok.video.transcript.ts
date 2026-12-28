import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const tiktokVideoTranscript: CapabilityDefinition = {
  name: "tiktok.video.transcript",
  meta: {
    title: "Get a TikTok video's transcript",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "Extract spoken transcript and timed segments from a public TikTok video URL.",
    description:
      "Extract spoken transcript and timed segments from a public TikTok video URL.",
  },
  examples: [
    {
      input: {
        url: "https://www.tiktok.com/@tiktok/video/7106594312292453675",
      },
    },
  ],
  input: {
    type: "object",
    properties: {
      url: {
        type: "string",
        minLength: 1,
        description: "Full TikTok video URL.",
      },
      language: { type: "string", minLength: 2, maxLength: 5 },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      url: { type: "string" },
      text: { type: "string", minLength: 1 },
      duration_seconds: { type: "number" },
    },
    required: ["text"],
    additionalProperties: false,
  },
};
