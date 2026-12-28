import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads the tweets of an X (Twitter) account has in common: the handle in,
// and the account's tweets out, each with its text, its time and its counts. What a provider adds
// (the media, the entities, the quoted tweet) is named and shaped by the provider, so it is not here.
export const xUserTweets: CapabilityDefinition = {
  name: "x.user.tweets",
  meta: {
    title: "Get an X account's tweets",
    topics: ["social"],
    subject: "x",
    summary: "The latest tweets of an X (Twitter) account.",
    description:
      "Asks the providers that serve it, one after another, for the tweets of the X (Twitter) account with this `username`, newest first, up to `limit` of them (20 unless another is given; a provider gives one page, and a page is at most about 20). Returns `tweets`, each with its `id`, `url`, `text` and, where the provider says them, when it was posted (`created_at`) and its `likes`, `retweets`, `replies`, `quotes` and `views` counts. An account with no tweets is not an error: the call ends with no result.",
    notes: [
      "Replies are left out unless a provider says otherwise.",
      "A provider charges for each tweet it returns.",
    ],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", pattern: "^@?[A-Za-z0-9_]{1,15}$" },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["username"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      tweets: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            text: { type: "string" },
            created_at: { type: "string" },
            likes: { type: "integer" },
            retweets: { type: "integer" },
            replies: { type: "integer" },
            quotes: { type: "integer" },
            views: { type: "integer" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["tweets"],
  },
  examples: [
    { input: { username: "NASA" } },
    { input: { username: "@NASA", limit: 5 } },
  ],
};
