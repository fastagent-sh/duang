import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a single TikTok video by ID has in common: video_id in, and
// description, author, url, publish time, views, likes, comments, collects and shares out.
export const tiktokVideoGet: CapabilityDefinition = {
  name: "tiktok.video.get",
  meta: {
    title: "Get a TikTok video's details",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "Fetch metadata and engagement stats (views, likes, comments, bookmarks, shares) for a public TikTok video by ID.",
    description:
      "Asks the providers that serve it, one after another, for metadata and engagement counts of the public TikTok video `video_id`. Returns `id`, and where available `description`, `author`, `url`, `created_at`, `views`, `likes`, `comments`, `collects` and `shares`. A deleted or private video ends with no result.",
    notes: [
      "Use `tiktok.videos.search` or `tiktok.user.videos` to discover TikTok video IDs.",
    ],
  },
  input: {
    type: "object",
    properties: {
      video_id: { type: "string", pattern: "^[0-9]{10,25}$" },
    },
    required: ["video_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      description: { type: "string" },
      author: { type: "string" },
      url: { type: "string" },
      created_at: { type: "string" },
      views: { type: "integer" },
      likes: { type: "integer" },
      comments: { type: "integer" },
      collects: { type: "integer" },
      shares: { type: "integer" },
    },
    required: ["id"],
  },
  examples: [{ input: { video_id: "7106594312292453675" } }],
};
