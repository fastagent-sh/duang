import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of backlink data has in common: a site or a page, how many links to give,
// and the links found, each with the page it is on, the page it points to, its anchor text and
// when it was first seen. How a provider scores the linking page or domain (rank, rating, spam) is
// that provider's own measure, so it is not here: a caller who wants it uses the provider's own
// operation.
export const seoBacklinksList: CapabilityDefinition = {
  name: "seo.backlinks.list",
  meta: {
    title: "List the backlinks of a site",
    topics: ["seo"],
    subject: "seo",
    summary: "The links from other sites to a domain or a page.",
    description:
      "Asks the providers that serve it, one after another, for the links that other websites have to `target`, a domain such as `example.com` or the address of a page, and returns them, each with the address of the page the link is on (`source_url`), the page it points to (`target_url`) and, where the provider says them, its `anchor` text, when it was `first_seen` and whether it is `dofollow`. `limit` is how many links, up to 100 (50 unless another is given). A target that no provider knows a link to is not an error: the call ends with no result.",
    notes: [
      "A provider crawls the web in its own way and orders the links by its own measure, so two will not return the same links.",
      "A provider takes credits or its price for each link it returns.",
    ],
  },
  input: {
    type: "object",
    properties: {
      target: { type: "string", minLength: 3 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["target"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      backlinks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            source_url: { type: "string" },
            target_url: { type: "string" },
            anchor: { type: "string" },
            first_seen: { type: "string" },
            dofollow: { type: "boolean" },
          },
          required: ["source_url", "target_url"],
        },
      },
    },
    required: ["backlinks"],
  },
  examples: [
    { input: { target: "ahrefs.com" } },
    { input: { target: "https://example.com/blog/post", limit: 20 } },
  ],
};
