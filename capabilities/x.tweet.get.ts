import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a single post on X by numeric tweet ID has in common: tweet_id in,
// and id, text, author, url, timestamp and engagement counts out.
export const xTweetGet: CapabilityDefinition = {
  name: "x.tweet.get",
  meta: {
    title: "Get a post on X by ID",
    topics: ["social"],
    subject: "x",
    summary:
      "Fetch full text, author and engagement counts (likes, retweets, replies, views) for a post on X.",
    description:
      "Asks the providers that serve it, one after another, for the public post on X (formerly Twitter) with numeric `tweet_id`. Returns `id`, `text`, and where available `url`, `author`, `created_at`, `likes`, `retweets`, `replies`, `quotes` and `views`. A deleted or protected post ends with no result.",
    notes: ["Use `x.tweets.search` or `x.user.tweets` to discover tweet IDs."],
  },
  input: {
    type: "object",
    properties: {
      tweet_id: { type: "string", pattern: "^[0-9]{5,25}$" },
    },
    required: ["tweet_id"],
    additionalProperties: false,
  },
  output: {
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
      quotes: { type: "integer" },
      views: { type: "integer" },
    },
    required: ["id", "text"],
  },
  examples: [{ input: { tweet_id: "900000000000001" } }],
};
