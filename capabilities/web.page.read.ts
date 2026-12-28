import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a web page has in common: the page's address in, the page's
// content as text out. Most give markdown and some plain text, so the caller is told it is text and
// not which. What a provider adds (the page's metadata, its links, a summary) is named and shaped
// by the provider, so it is not here; a caller who wants it asks for the provider's own answer.
export const webPageRead: CapabilityDefinition = {
  name: "web.page.read",
  meta: {
    title: "Read a web page",
    topics: ["web"],
    subject: "web",
    summary: "Read a web page as text.",
    description:
      "Asks the providers that serve it, one after another, to read the page at `url` and return its content as text (markdown where the provider gives it), without the page's navigation where the provider can leave it out. A page that cannot be read, or has no content, is not an error: the call ends with no result. To find pages first, use `web.search`.",
    notes: [
      "A provider takes credits or its price for every page, including one it could not read.",
      "A page that needs a login, or that blocks automated readers, may come back empty from one provider and not from another.",
    ],
  },
  input: {
    type: "object",
    properties: { url: { type: "string", minLength: 4 } },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { content: { type: "string", minLength: 1 } },
    required: ["content"],
  },
  examples: [
    { input: { url: "https://example.com" } },
    { input: { url: "https://en.wikipedia.org/wiki/Web_scraping" } },
  ],
};
