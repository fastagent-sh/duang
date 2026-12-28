import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches scholarly papers has in common: a query, how many papers to
// give, and the papers found, each with its title, a page for it, its authors, its year and how
// often it is cited, where the provider says them. What a provider adds (the abstract, the topics,
// the institutions, the open access copy) is named and shaped by the provider, so it is not here.
export const papersSearch: CapabilityDefinition = {
  name: "papers.search",
  meta: {
    title: "Search scholarly papers",
    topics: ["papers"],
    subject: "papers",
    summary: "Search scholarly papers for a query, with authors and citations.",
    description:
      "Asks the providers that serve it, one after another, for scholarly papers that match the query, and returns them, each with its `title` and the address of a page for it (`url`, the DOI where the provider has one) and, where the provider says them, its `authors`, its `year`, how many papers cite it (`citations`) and a `snippet`. `limit` is how many papers, up to 20; a provider may give fewer. A query that finds nothing is not an error: the call ends with no result.",
    notes: [
      "A provider that searches the open scholarly record counts citations in its own graph, and one that searches Google Scholar counts as Google does, so the counts differ.",
      "A provider may give the authors of a paper in part: some give the first few.",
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
            title: { type: "string" },
            url: { type: "string" },
            authors: { type: "array", items: { type: "string" } },
            year: { type: "integer" },
            citations: { type: "integer" },
            snippet: { type: "string" },
          },
          required: ["title", "url"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "attention is all you need" } },
    { input: { query: "retrieval augmented generation", limit: 5 } },
  ],
};
