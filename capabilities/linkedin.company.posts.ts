import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a LinkedIn company's recent posts has in common: company URL and
// optional limit in, and posts with id, url, text and published timestamp out.
export const linkedinCompanyPosts: CapabilityDefinition = {
  name: "linkedin.company.posts",
  meta: {
    title: "List a LinkedIn company's posts",
    topics: ["social", "gtm"],
    subject: "linkedin",
    summary:
      "Fetch recent public updates published by a LinkedIn company page with post text, URLs and dates.",
    description:
      "Asks the providers that serve it, one after another, for recent public posts from the LinkedIn company page at `url`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, `text`, `url`, and where available `published_at`. A page with no public posts ends with no result.",
    notes: [
      "Useful for tracking product launches, hiring announcements and executive commentary.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      posts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            text: { type: "string" },
            published_at: { type: "string" },
          },
          required: ["id", "url"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { url: "https://www.linkedin.com/company/stripe/", limit: 10 } },
  ],
};
