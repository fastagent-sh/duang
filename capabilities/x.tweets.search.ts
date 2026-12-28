import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches X (Twitter) for tweets has in common: a query in X's own search
// syntax, how many tweets to give, and the tweets found, each with its text, its author's handle, its
// time and its counts. What a provider adds (the entities, the media, the quoted tweet) is named
// and shaped by the provider, so it is not here.
export const xTweetsSearch: CapabilityDefinition = {
  name: "x.tweets.search",
  meta: {
    title: "Search tweets",
    topics: ["social"],
    subject: "x",
    summary: "Search X (Twitter) for tweets that match a query.",
    description:
      "Asks the providers that serve it, one after another, for tweets that match `query`, which takes X's own search syntax (`from:nasa`, `\"exact phrase\"`, `since:2026-01-01`, `-filter:replies`). `sort` is `latest` (the default) or `top`. Providers return one fixed page (typically 10-20 tweets) and rows are not cut to `limit`. Returns `tweets`, each with its `id`, `url`, `text` and, where the provider says them, its author's handle (`author`), when it was posted (`created_at`) and its `likes`, `retweets`, `replies`, `quotes` and `views` counts. A query that finds nothing is not an error: the call ends with no result.",
    notes: [
      "Providers return a fixed page (typically 10-20 tweets) and do not truncate to `limit`; per-tweet providers charge for every tweet returned on the page.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      sort: { enum: ["latest", "top"] },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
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
      },
    },
    required: ["tweets"],
  },
  examples: [
    { input: { query: "from:nasa since:2026-01-01" } },
    { input: { query: "open source ai", sort: "top" } },
  ],
};
