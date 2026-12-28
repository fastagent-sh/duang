import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of backlink data has in common for the sites that link to a site: the
// domain, how many links it has to the target, and when it was first seen. How a provider scores
// the domain (rank, rating, spam) is that provider's own measure, so it is not here.
export const seoBacklinksDomains: CapabilityDefinition = {
  name: "seo.backlinks.domains",
  meta: {
    title: "List the domains that link to a site",
    topics: ["seo"],
    subject: "seo",
    summary:
      "The websites that link to a domain or a page, with how many links each has.",
    description:
      "Asks the providers that serve it, one after another, for the domains whose pages link to `target`, a domain such as `example.com` or the address of a page, the one with the most links first. Returns them, each with its `domain` and, where the provider says them, how many links it has to the target (`backlinks`) and when it was `first_seen`. `limit` is how many domains, up to 100 (50 unless another is given). A target that no provider knows a link to is not an error: the call ends with no result.",
    notes: [
      "A provider crawls the web in its own way, so two will not return the same domains or the same counts.",
      "A provider takes credits or its price for each domain it returns.",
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
      domains: {
        type: "array",
        items: {
          type: "object",
          properties: {
            domain: { type: "string" },
            backlinks: { type: "integer" },
            first_seen: { type: "string" },
          },
          required: ["domain"],
        },
      },
    },
    required: ["domains"],
  },
  examples: [
    { input: { target: "ahrefs.com" } },
    { input: { target: "https://example.com/blog/post", limit: 20 } },
  ],
};
