import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads Weibo's live hot search board has in common: optional limit in,
// and ranked trending topics with title and heat score out.
export const weiboTrendingList: CapabilityDefinition = {
  name: "weibo.trending.list",
  meta: {
    title: "List Weibo hot search topics",
    topics: ["social"],
    subject: "weibo",
    summary:
      "Get the live Weibo hot search ranking with topic titles and heat scores.",
    description:
      "Asks the providers that serve it, one after another, for Weibo's real-time hot search board, up to `limit` topics (20 unless another is given). Returns `topics`, each with `rank`, `title`, and where available `heat` and `label`.",
    notes: ["Weibo hot search updates every minute."],
  },
  input: {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      topics: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rank: { type: "integer" },
            title: { type: "string" },
            heat: { type: "integer" },
            label: { type: "string" },
          },
          required: ["rank", "title"],
        },
      },
    },
    required: ["topics"],
  },
  examples: [{ input: {} }, { input: { limit: 10 } }],
};
