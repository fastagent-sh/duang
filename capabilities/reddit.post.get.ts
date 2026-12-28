import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Reddit thread by URL has in common: the post URL and optional
// comment limit in, and the post metadata/body plus its top public comments out.
export const redditPostGet: CapabilityDefinition = {
  name: "reddit.post.get",
  meta: {
    title: "Get a Reddit post and its comments",
    topics: ["social"],
    subject: "reddit",
    summary:
      "Fetch a Reddit post's full text, score and top public comments from its thread URL.",
    description:
      "Asks the providers that serve it, one after another, for the Reddit post at `url` together with up to `limit` top-level public comments (20 unless another is given). Returns `id`, `title`, `url`, `comments`, and where available `subreddit`, `author`, `text`, `score`, `comment_count` and `created_at`. A deleted or private thread ends with no result.",
    notes: [
      "Use `reddit.posts.search` or `reddit.subreddit.posts` to discover thread URLs.",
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
      id: { type: "string" },
      title: { type: "string" },
      url: { type: "string" },
      subreddit: { type: "string" },
      author: { type: "string" },
      text: { type: "string" },
      score: { type: "integer" },
      comment_count: { type: "integer" },
      created_at: { type: "string" },
      comments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            score: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["id", "title", "url", "comments"],
  },
  examples: [
    {
      input: {
        url: "https://www.reddit.com/r/CloudFlare/comments/sample/sample_post/",
        limit: 10,
      },
    },
  ],
};
