import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a Douyin creator's posted videos has in common: sec_uid and
// optional limit in, and videos with id, description, author, url, timestamp and engagement out.
export const douyinUserVideos: CapabilityDefinition = {
  name: "douyin.user.videos",
  meta: {
    title: "List a Douyin user's videos",
    topics: ["social"],
    subject: "douyin",
    summary:
      "Fetch recent public videos published by a Douyin creator with likes, comments, saves and shares.",
    description:
      "Asks the providers that serve it, one after another, for recent public videos posted by the Douyin creator `sec_uid`, up to `limit` videos (20 unless another is given). Returns `videos`, each with `id`, and where available `description`, `author`, `url`, `created_at`, `likes`, `comments`, `collects` and `shares`. A creator with no public videos ends with no result.",
    notes: ["Requires the creator's Douyin `sec_uid`."],
  },
  input: {
    type: "object",
    properties: {
      sec_uid: { type: "string", minLength: 8 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["sec_uid"],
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
      },
    },
    required: ["videos"],
  },
  examples: [
    {
      input: {
        sec_uid: "MS4wLjABAAAAsample",
        limit: 10,
      },
    },
  ],
};
