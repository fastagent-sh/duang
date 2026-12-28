import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Xiaohongshu (RED) user profile has in common: user_id in, and
// id, name, red_id, bio, followers, following, total likes/collects and avatar out.
export const xiaohongshuUserProfile: CapabilityDefinition = {
  name: "xiaohongshu.user.profile",
  meta: {
    title: "Get a Xiaohongshu user's profile",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Fetch a public Xiaohongshu (RED) creator's nickname, bio, follower count and total likes.",
    description:
      "Asks the providers that serve it, one after another, for the public Xiaohongshu profile of `user_id` (24-character hex ID). Returns `id`, `name`, and where available `red_id`, `bio`, `followers`, `following`, `likes`, `collects`, `url` and `image_url`. An unknown account ends with no result.",
    notes: [
      "Use `xiaohongshu.users.search` or `xiaohongshu.notes.search` to discover creator IDs.",
    ],
  },
  input: {
    type: "object",
    properties: {
      user_id: { type: "string", minLength: 8 },
    },
    required: ["user_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      red_id: { type: "string" },
      bio: { type: "string" },
      followers: { type: "integer" },
      following: { type: "integer" },
      likes: { type: "integer" },
      collects: { type: "integer" },
      url: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["id", "name"],
  },
  examples: [{ input: { user_id: "000000000000000000000001" } }],
};
