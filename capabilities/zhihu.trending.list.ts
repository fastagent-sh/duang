import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads Zhihu's live hot list has in common: optional limit in, and ranked
// trending questions with rank, title, url, excerpt, answers, followers and heat text out.
export const zhihuTrendingList: CapabilityDefinition = {
  name: "zhihu.trending.list",
  meta: {
    title: "List Zhihu hot topics",
    topics: ["social"],
    subject: "zhihu",
    summary:
      "Get the live Zhihu Hot List with ranked questions, answer counts, followers and heat scores.",
    description:
      "Asks the providers that serve it, one after another, for Zhihu's live Hot List, up to `limit` topics (20 unless another is given). Returns `topics`, each with `rank`, `title`, and where available `url`, `excerpt`, `answers`, `followers` and `heat_text`.",
    notes: [
      "Zhihu Hot List updates continuously with trending Chinese tech, business and society discussions.",
    ],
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
            url: { type: "string" },
            excerpt: { type: "string" },
            answers: { type: "integer" },
            followers: { type: "integer" },
            heat_text: { type: "string" },
          },
          required: ["rank", "title"],
        },
      },
    },
    required: ["topics"],
  },
  examples: [{ input: {} }, { input: { limit: 10 } }],
};
