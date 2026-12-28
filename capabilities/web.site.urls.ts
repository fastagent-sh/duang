import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists the pages of a website has in common: the website, how many
// addresses to give, and the addresses found, each with its title where the provider says it. How
// the pages were found (a sitemap, or a walk through the links), and what a provider adds (a
// description, the language, a page's content), is named and shaped by the provider, so it is not
// here.
export const webSiteUrls: CapabilityDefinition = {
  name: "web.site.urls",
  meta: {
    title: "List the pages of a website",
    topics: ["web"],
    subject: "web",
    summary: "The addresses of the pages of a website, without their content.",
    description:
      "Asks the providers that serve it, one after another, for the addresses of the pages of the website at `url`, and returns them, each with its `title` where the provider says it. `limit` is how many, up to 1000 (100 unless another is given); a provider may give fewer. A site that a provider finds no pages of is not an error: the next is asked, and when none finds any the call ends with no result. To read a page, use `web.page.read`.",
    notes: [
      "A provider that reads the site's sitemap lists what the site says it has, and one that follows the links lists what it can reach, so the lists differ.",
      "A provider takes credits or its price for the pages it finds, more for a larger list.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", minLength: 4 },
      limit: { type: "integer", minimum: 1, maximum: 1000 },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      urls: {
        type: "array",
        items: {
          type: "object",
          properties: {
            url: { type: "string" },
            title: { type: "string" },
          },
          required: ["url"],
        },
      },
    },
    required: ["urls"],
  },
  examples: [
    { input: { url: "https://docs.firecrawl.dev" } },
    { input: { url: "https://example.com", limit: 50 } },
  ],
};
