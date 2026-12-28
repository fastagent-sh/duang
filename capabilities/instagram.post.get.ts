import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a single Instagram post or Reel by URL has in common: the public
// URL in, and id, shortcode, author, caption, timestamp, likes, comments and views out.
export const instagramPostGet: CapabilityDefinition = {
  name: "instagram.post.get",
  meta: {
    title: "Get an Instagram post's details",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Fetch metadata, caption and engagement counts for a public Instagram post or Reel by URL.",
    description:
      "Asks the providers that serve it, one after another, for details of the public Instagram post or Reel at `url` (such as `https://www.instagram.com/p/sample00001/` or `/reel/...`). Returns `id`, and where available `shortcode`, `url`, `author`, `caption`, `created_at`, `likes`, `comments`, `views` and `is_video`. A deleted or private post ends with no result.",
    notes: [
      "Accepts standard Instagram `/p/<shortcode>/` and `/reel/<shortcode>/` URLs.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      shortcode: { type: "string" },
      url: { type: "string" },
      author: { type: "string" },
      caption: { type: "string" },
      created_at: { type: "string" },
      likes: { type: "integer" },
      comments: { type: "integer" },
      views: { type: "integer" },
      is_video: { type: "boolean" },
    },
    required: ["id"],
  },
  examples: [{ input: { url: "https://www.instagram.com/p/sample00001/" } }],
};
