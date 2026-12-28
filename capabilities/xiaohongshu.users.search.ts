import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Xiaohongshu creators by keyword has in common: query and
// optional limit in, and matching users with id, name, red_id, summary, url and avatar out.
export const xiaohongshuUsersSearch: CapabilityDefinition = {
  name: "xiaohongshu.users.search",
  meta: {
    title: "Search Xiaohongshu creators",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Search public Xiaohongshu (RED) accounts by keyword with IDs, nicknames and follower summaries.",
    description:
      "Asks the providers that serve it, one after another, for public Xiaohongshu accounts matching `query`, up to `limit` users (20 unless another is given). Returns `users`, each with `id`, `name`, and where available `red_id`, `summary`, `url` and `image_url`. A query with no matching accounts ends with no result.",
    notes: [
      "Use returned `id` with `xiaohongshu.user.profile` and `xiaohongshu.user.notes`.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      users: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            red_id: { type: "string" },
            summary: { type: "string" },
            url: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["id", "name"],
        },
      },
    },
    required: ["users"],
  },
  examples: [{ input: { query: "咖啡", limit: 10 } }],
};
