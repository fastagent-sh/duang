import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Douyin creator's profile has in common: sec_uid in, and uid,
// sec_uid, name, bio, followers, following, total likes and video count out.
export const douyinUserProfile: CapabilityDefinition = {
  name: "douyin.user.profile",
  meta: {
    title: "Get a Douyin user's profile",
    topics: ["social"],
    subject: "douyin",
    summary:
      "Fetch a public Douyin creator's nickname, bio, followers, total likes and video count by sec_uid.",
    description:
      "Asks the providers that serve it, one after another, for the public Douyin creator profile with `sec_uid`. Returns `sec_uid`, `name`, and where available `id`, `handle`, `bio`, `followers`, `following`, `likes`, `videos` and `url`. An unknown account ends with no result.",
    notes: [
      "Pair with `douyin.user.videos` to pull recent videos by the same `sec_uid`.",
    ],
  },
  input: {
    type: "object",
    properties: {
      sec_uid: { type: "string", minLength: 8 },
    },
    required: ["sec_uid"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      sec_uid: { type: "string" },
      name: { type: "string" },
      handle: { type: "string" },
      bio: { type: "string" },
      followers: { type: "integer" },
      following: { type: "integer" },
      likes: { type: "integer" },
      videos: { type: "integer" },
      url: { type: "string" },
    },
    required: ["sec_uid", "name"],
  },
  examples: [
    {
      input: {
        sec_uid: "MS4wLjABAAAAsample",
      },
    },
  ],
};
