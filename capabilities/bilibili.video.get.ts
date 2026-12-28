import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Bilibili video by BV ID has in common: bvid in, and title,
// creator, duration, publish time, views, danmaku, likes, coins, favorites, replies, shares out.
export const bilibiliVideoGet: CapabilityDefinition = {
  name: "bilibili.video.get",
  meta: {
    title: "Get a Bilibili video's details",
    topics: ["social"],
    subject: "bilibili",
    summary:
      "Fetch metadata and engagement stats (views, danmaku, likes, coins, favorites) for a Bilibili video by BV ID.",
    description:
      "Asks the providers that serve it, one after another, for details of the Bilibili video with `bvid` (such as `BV1sample001`). Returns `bvid` and `title`, plus `url`, `author`, `duration_seconds`, `published_at`, `views`, `danmaku`, `likes`, `coins`, `favorites`, `comments`, `shares` and `thumbnail_url` where available.",
    notes: ["Only public Bilibili videos are returned."],
  },
  input: {
    type: "object",
    properties: {
      bvid: { type: "string", pattern: "^BV[A-Za-z0-9]{8,14}$" },
    },
    required: ["bvid"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      bvid: { type: "string" },
      title: { type: "string" },
      url: { type: "string" },
      author: { type: "string" },
      duration_seconds: { type: "integer" },
      published_at: { type: "string" },
      views: { type: "integer" },
      danmaku: { type: "integer" },
      likes: { type: "integer" },
      coins: { type: "integer" },
      favorites: { type: "integer" },
      comments: { type: "integer" },
      shares: { type: "integer" },
      thumbnail_url: { type: "string" },
    },
    required: ["bvid", "title"],
  },
  examples: [{ input: { bvid: "BV1sample001" } }],
};
