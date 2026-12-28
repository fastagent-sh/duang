import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of backlink data has in common for the size of a site's links: how many links
// point to it and from how many domains. How a provider scores the site (rank, rating, spam) is that
// provider's own measure, so it is not here: a caller who wants it uses the provider's own operation.
export const seoBacklinksSummary: CapabilityDefinition = {
  name: "seo.backlinks.summary",
  meta: {
    title: "Count the backlinks of a site",
    topics: ["seo"],
    subject: "seo",
    summary:
      "How many links point to a domain or a page, and from how many domains.",
    description:
      "Asks the providers that serve it, one after another, for how many links other websites have to `target`, a domain such as `example.com` or the address of a page. Returns `backlinks`, the number of links, and `referring_domains`, the number of domains they are from, where the provider says them. A target that no provider knows a link to is not an error: the call ends with no result. To see the links, use `seo.backlinks.list`.",
    notes: [
      "A provider crawls the web in its own way, so two will not return the same counts.",
    ],
  },
  input: {
    type: "object",
    properties: {
      target: { type: "string", minLength: 3 },
    },
    required: ["target"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      backlinks: { type: "integer" },
      referring_domains: { type: "integer" },
    },
    required: ["backlinks"],
  },
  examples: [
    { input: { target: "ahrefs.com" } },
    { input: { target: "https://example.com/blog/post" } },
  ],
};
