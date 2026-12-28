import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists posts in a subreddit has in common: subreddit name, optional sort
// sort, the period of a top sort, and limit in, and posts with id, title, url, subreddit, author,
// text, score, comments, timestamp. A provider that has no period (TikHub's feed) declines a call that
// gives one, so that it is asked of one that has.
export const redditSubredditPosts: CapabilityDefinition = {
  name: "reddit.subreddit.posts",
  meta: {
    title: "List posts in a subreddit",
    topics: ["social"],
    subject: "reddit",
    summary:
      "Fetch recent or top public posts from a Reddit community with scores, comments and URLs.",
    description:
      "Asks the providers that serve it, one after another, for public posts in the subreddit `subreddit` (with or without leading `r/`), optionally ordered by `sort` (`hot`, `new`, `top`, `rising`), and with `top` over the period `time` (`day`, `week`, `month`, `year`, `all`; only the providers that can take a period are asked when it is given). A provider answers with one page, so it returns at most `limit` posts (20 unless another is given, and no more than 25) and often fewer. Returns `posts`, each with `id`, `title`, `url`, and where available `subreddit`, `author`, `text`, `score`, `comments` and `created_at`. An unknown or private subreddit ends with no result.",
    notes: ["Leading `r/` is stripped automatically if provided."],
  },
  input: {
    type: "object",
    properties: {
      subreddit: { type: "string", minLength: 1 },
      sort: { type: "string", enum: ["hot", "new", "top", "rising"] },
      time: { type: "string", enum: ["day", "week", "month", "year", "all"] },
      limit: { type: "integer", minimum: 1, maximum: 25 },
    },
    required: ["subreddit"],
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
            title: { type: "string" },
            url: { type: "string" },
            subreddit: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            score: { type: "integer" },
            comments: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { subreddit: "coffee" } },
    {
      input: { subreddit: "LocalLLaMA", sort: "top", time: "week", limit: 10 },
    },
  ],
};
