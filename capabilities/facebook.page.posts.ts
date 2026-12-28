import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists posts on a public Facebook page has in common: page URL and
// optional limit in, and posts with id, url, text, author, reactions, comments, shares and date out.
export const facebookPagePosts: CapabilityDefinition = {
  name: "facebook.page.posts",
  meta: {
    title: "List posts from a Facebook page",
    topics: ["social"],
    subject: "facebook",
    summary:
      "Fetch recent public posts from a Facebook page with text, reactions, comments, shares and URLs.",
    description:
      "Asks the providers that serve it, one after another, for recent public posts published by the Facebook page at `url`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `url`, `author`, `text`, `reactions`, `comments`, `shares` and `created_at`. A page with no public posts ends with no result.",
    notes: [
      "Pair with `facebook.page.profile` to inspect page reach alongside recent posts.",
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
            author: { type: "string" },
            text: { type: "string" },
            reactions: { type: "integer" },
            comments: { type: "integer" },
            shares: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [{ input: { url: "https://www.facebook.com/NASA", limit: 10 } }],
};
