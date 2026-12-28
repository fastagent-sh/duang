import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads replies/conversation posts on X for a tweet ID has in common:
// tweet_id and optional limit in, and reply tweets with id, text, author, engagement, timestamp.
export const xTweetReplies: CapabilityDefinition = {
  name: "x.tweet.replies",
  meta: {
    title: "List replies to a post on X",
    topics: ["social"],
    subject: "x",
    summary:
      "Fetch public replies and conversation thread entries for a post on X by tweet ID.",
    description:
      "Asks the providers that serve it, one after another, for public replies in the conversation of `tweet_id` on X, up to `limit` items (20 unless another is given). Returns `replies`, each with `id`, `text`, and where available `url`, `author`, `created_at`, `likes`, `retweets`, `replies` and `views`. A post with no conversation entries ends with no result.",
    notes: [
      "Some providers include the root post as the first entry when no replies exist yet.",
    ],
  },
  input: {
    type: "object",
    properties: {
      tweet_id: { type: "string", pattern: "^[0-9]{5,25}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["tweet_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      replies: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            text: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            created_at: { type: "string" },
            likes: { type: "integer" },
            retweets: { type: "integer" },
            replies: { type: "integer" },
            views: { type: "integer" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["replies"],
  },
  examples: [{ input: { tweet_id: "900000000000001", limit: 10 } }],
};
