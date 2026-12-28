import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const instagramPostTranscript: CapabilityDefinition = {
  name: "instagram.post.transcript",
  meta: {
    title: "Get an Instagram Reel or video transcript",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Extract spoken transcript text from a public Instagram Reel or video post URL.",
    description:
      "Extract spoken transcript text from a public Instagram Reel or video post URL.",
  },
  examples: [{ input: { url: "https://www.instagram.com/reel/sample00001/" } }],
  input: {
    type: "object",
    properties: {
      url: {
        type: "string",
        minLength: 1,
        description: "Full Instagram Reel or post URL.",
      },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      shortcode: { type: "string" },
      text: { type: "string", minLength: 1 },
    },
    required: ["text"],
    additionalProperties: false,
  },
};
