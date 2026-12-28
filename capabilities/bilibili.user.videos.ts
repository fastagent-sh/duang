import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a Bilibili creator's uploaded videos has in common: numeric user
// ID (`uid`) and optional limit in, and videos with bvid, title, url, views, danmaku, duration out.
export const bilibiliUserVideos: CapabilityDefinition = {
  name: "bilibili.user.videos",
  meta: {
    title: "List a Bilibili creator's videos",
    topics: ["social"],
    subject: "bilibili",
    summary:
      "Fetch recent public videos uploaded by a Bilibili creator (UID) with views, danmaku and URLs.",
    description:
      "Asks the providers that serve it, one after another, for recent public videos uploaded by the Bilibili creator `user_id` (numeric MID/UID), up to `limit` videos (20 unless another is given). Returns `videos`, each with `bvid`, `title`, `url`, and where available `author`, `views`, `danmaku`, `duration_seconds` and `published_at`. An unknown or empty account ends with no result.",
    notes: [
      "Pair with `bilibili.video.get` for full coin, favorite and share statistics.",
    ],
  },
  input: {
    type: "object",
    properties: {
      user_id: { type: "string", pattern: "^[0-9]{1,20}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["user_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      videos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            bvid: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            views: { type: "integer" },
            danmaku: { type: "integer" },
            duration_seconds: { type: "integer" },
            published_at: { type: "string" },
          },
          required: ["bvid", "title", "url"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [{ input: { user_id: "90000001", limit: 10 } }],
};
