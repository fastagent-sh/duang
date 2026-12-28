import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every podcast directory search has in common: a topic or show query (plus optional limit)
// in, and matching podcast shows with title, publisher, genre, episode count, RSS feed, and URL out.
export const podcastsSearch: CapabilityDefinition = {
  name: "podcasts.search",
  meta: {
    title: "Search podcasts",
    topics: ["social"],
    subject: "podcasts",
    summary:
      "Search podcast shows (Apple Podcasts) by topic, show name, or host with RSS feed URL and episode count.",
    description:
      "Asks the podcast directory providers that serve it for podcast shows matching `query`, up to `limit` shows (10 unless another is given). Returns `podcasts`, each with `title`, and where available `id`, `publisher`, `genre`, `episode_count`, `feed_url`, `url`, `artwork_url` and `latest_release_at`. A query with no matches ends with no result.",
    notes: [
      "Returns direct RSS `feed_url` values so agents can inspect full episode lists when needed.",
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
      podcasts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            publisher: { type: "string" },
            genre: { type: "string" },
            episode_count: { type: "integer" },
            feed_url: { type: "string" },
            url: { type: "string" },
            artwork_url: { type: "string" },
            latest_release_at: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["podcasts"],
  },
  examples: [
    { input: { query: "ai", limit: 3 } },
    { input: { query: "acquired", limit: 5 } },
  ],
};
