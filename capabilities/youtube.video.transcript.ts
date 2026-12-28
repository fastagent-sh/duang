import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches a YouTube video's captions or transcript has in common: a
// YouTube video URL (and optional language code) in, and the plain-text transcript out.
export const youtubeVideoTranscript: CapabilityDefinition = {
  name: "youtube.video.transcript",
  meta: {
    title: "Get a YouTube video's transcript",
    topics: ["social"],
    subject: "youtube",
    summary: "The spoken caption transcript of a YouTube video as plain text.",
    description:
      "Asks the providers that serve it, one after another, for the captions or transcript of the YouTube video at `url` (such as `https://www.youtube.com/watch?v=sample00001` or a `youtu.be` link). Give `language` (such as `en`) to request a specific caption track. Returns `text` (plain text without timestamps) and, where the provider says them, `video_id` and `language`. A video with no captions ends with no result.",
    notes: [
      "Videos without manual or auto-generated captions return no result.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
      language: { type: "string", minLength: 2, maxLength: 10 },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      video_id: { type: "string" },
      language: { type: "string" },
      text: { type: "string" },
    },
    required: ["text"],
  },
  examples: [
    { input: { url: "https://www.youtube.com/watch?v=sample00001" } },
    {
      input: {
        url: "https://www.youtube.com/watch?v=sample00001",
        language: "en",
      },
    },
  ],
};
