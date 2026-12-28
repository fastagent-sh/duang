import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches TikTok creators by keyword has in common: a query and optional
// limit in, and matching accounts with username, id, name, followers, bio and verification out.
export const tiktokUsersSearch: CapabilityDefinition = {
  name: "tiktok.users.search",
  meta: {
    title: "Search TikTok creators",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "Search public TikTok accounts by keyword with handle, display name and follower count.",
    description:
      "Asks the providers that serve it, one after another, for public TikTok accounts matching `query`, up to `limit` accounts (20 unless another is given). Returns `users`, each with `username`, and where available `id`, `name`, `bio`, `followers`, `verified` and `url`. A query with no matching creators ends with no result.",
    notes: [
      "Pair with `tiktok.user.profile` and `tiktok.user.videos` to inspect a creator's recent posts.",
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
            username: { type: "string" },
            id: { type: "string" },
            name: { type: "string" },
            bio: { type: "string" },
            followers: { type: "integer" },
            verified: { type: "boolean" },
            url: { type: "string" },
          },
          required: ["username"],
        },
      },
    },
    required: ["users"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "home espresso", limit: 10 } },
  ],
};
