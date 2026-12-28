import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const wikipediaArticleSummary: CapabilityDefinition = {
  name: "wikipedia.article.summary",
  meta: {
    title: "Get Wikipedia article summary",
    topics: ["web", "papers"],
    subject: "wikipedia",
    summary:
      "Fetch the structured summary, plain-text extract, Wikidata QID, and canonical URL for a Wikipedia article.",
    description:
      "Asks the providers that serve it, one after another, for the Wikipedia REST summary of `title` (article title or URL key such as `PostgreSQL` or `Model_Context_Protocol`). Returns `title`, `url`, `extract`, and where available `description`, `wikibase_item` (Wikidata QID), `thumbnail_url`, and `updated_at`.",
  },
  input: {
    type: "object",
    properties: {
      title: { type: "string", minLength: 1, maxLength: 300 },
    },
    required: ["title"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      page_id: { type: "integer" },
      title: { type: "string" },
      description: { type: "string" },
      extract: { type: "string" },
      url: { type: "string" },
      wikibase_item: { type: "string" },
      thumbnail_url: { type: "string" },
      updated_at: { type: "string" },
    },
    required: ["title", "extract", "url"],
  },
  examples: [
    { input: { title: "PostgreSQL" } },
    { input: { title: "Model_Context_Protocol" } },
  ],
};
