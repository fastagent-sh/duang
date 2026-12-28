import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches a single Douyin video by ID has in common: the aweme_id in, and
// the video's description, author, share URL, publish time and engagement metrics out.
export const douyinVideoGet: CapabilityDefinition = {
  name: "douyin.video.get",
  meta: {
    title: "Get a Douyin video's details",
    topics: ["social"],
    subject: "douyin",
    summary:
      "Fetch metadata and engagement counts for a public Douyin video by its ID.",
    description:
      "Asks the providers that serve it, one after another, for metadata and engagement stats of the Douyin video with `video_id` (aweme_id). Returns `id`, and where available `description`, `author`, `url`, `created_at`, `likes`, `comments`, `collects` and `shares`. A deleted or unknown video ends with no result.",
    notes: [
      "Use `douyin.videos.search` or `douyin.trending.list` to discover video IDs.",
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
      likes: { type: "integer" },
      comments: { type: "integer" },
      collects: { type: "integer" },
      shares: { type: "integer" },
    },
    required: ["id"],
  },
  examples: [{ input: { video_id: "900000000000001" } }],
};
