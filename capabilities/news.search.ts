import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches the news has in common: a query, how many articles to give,
// and the articles found, each with its address, its headline, the publisher and when it was
// published. What a provider adds (a summary of the story, the images, the authors, how well it
// matched) is named and shaped by the provider, so it is not here.
export const newsSearch: CapabilityDefinition = {
  name: "news.search",
  meta: {
    title: "Search the news",
    topics: ["web"],
    subject: "web",
    summary:
      "Search news articles for a query, with their publishers and dates.",
    description:
      "Asks the providers that serve it, one after another, for news articles that match the query, and returns them, each with its address and headline, and where the provider says them the publisher (`source`), when it was published (`published_at`, UTC) and a `snippet`. `limit` is how many articles, up to 20; a provider may give fewer. A query that finds nothing is not an error: the call ends with no result. To read an article, use `web.page.read`.",
    notes: [
      "Providers order by their own measures, such as how recent or how well matched, and index different publishers.",
      "A provider takes credits or its price for every search, including one that finds nothing.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            url: { type: "string" },
            title: { type: "string" },
            source: { type: "string" },
            published_at: { type: "string" },
            snippet: { type: "string" },
          },
          required: ["url", "title"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "federal reserve interest rate decision" } },
    { input: { query: "solid-state battery breakthrough", limit: 5 } },
  ],
};
