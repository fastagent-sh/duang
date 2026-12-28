import {
  at,
  type FailureRule,
  filled,
  type Json,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { numberedPages, serving, tokenPaging } from "../serve";
import costs from "./costs.json" with { type: "json" };
import tiktokProfileFixture from "./fixtures/tiktok-web-fetch-user-profile.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";

// TikHub reads the public data of Douyin, TikTok, Xiaohongshu, Bilibili, Kuaishou, Weibo, WeChat,
// Zhihu, Instagram, YouTube, Twitter, Reddit and others: profiles, posts, videos, comments,
// searches, hot lists and, for some, the platforms' own analytics for creators and advertisers. It
// is served with a team's own token.
//
// The operations are TikHub's OpenAPI document (see generate.ts), read as a team's import of it
// is: each takes the document's parameters under their own names. Several platforms are served
// twice, by their web API and by their app's, and the app's answers are often fuller, so the
// groups name which. No success was recorded, as there is no token to record with. A missing or
// invalid token is HTTP 401 with a `detail` that says so, which the engine reads as a refused
// credential by default; a balance that is spent is 402, which is the account failing as well. A 400
// whose `detail.message` begins "Request failed. Please retry" is the provider's own failure to fetch
// from the platform (it says so, and that nothing was charged), not an input that is wrong.
// Not here: the account's own information and usage, and what needs the cookie of a signed-in
// account.

// What a call costs is the price of its endpoint, which TikHub gives in the list of every endpoint
// with its cost (see costs.ts), in millionths of a dollar, before the discount that a tier of daily
// requests gives an account, so it is the most any account pays. An answer does not say what it
// charged, only whether it did (`message`: "This request will incur a charge."), and an answer that
// is a success is the charged one: the refusals (HTTP 400, 402) say that they are not.
const COSTS: Readonly<Record<string, number>> = costs;

const failure: FailureRule = ({ response }) => {
  if (response.status === 402) return "credential_refused";
  const message = at(response.body, "detail", "message");
  return response.status === 400 &&
    typeof message === "string" &&
    message.startsWith("Request failed. Please retry")
    ? "provider_unavailable"
    : undefined;
};

const usageOf = (cost: number): UsageDefinition => ({
  meters: {
    micro_usd: {
      estimate: () => cost,
      count: ({ response }) =>
        response.status >= 200 &&
        response.status < 300 &&
        at(response.body, "code") === 200
          ? cost
          : null,
    },
  },
});

/**
 * How each operation that pages asks for the page after this one, by its name. The answer says
 * what a page is followed by, and only where it was seen to is an operation here (the recordings,
 * and a call for the page after each): one that is not here says nothing of more, which is not that
 * there is none.
 */
const PAGING: Readonly<Record<string, PaginationDefinition>> = {
  "xiaohongshu-app-v2-get-note-comments": tokenPaging("cursor", {
    token: ["data", "data", "cursor"],
    more: ["data", "data", "has_more"],
  }),
  "xiaohongshu-app-v2-search-notes": numberedPages("page", {
    items: ["data", "data", "items"],
  }),
  // The posts go on from `start` by the `count` of a page, while the answer says there is more.
  "linkedin-web-v2-get-company-posts": {
    next: ({ input, response }) => {
      const paging = at(response.body, "data", "paging");
      const start = at(paging, "start");
      const count = at(paging, "count");
      const token = at(paging, "pagination_token");
      if (
        at(paging, "has_more") !== true ||
        typeof start !== "number" ||
        typeof count !== "number"
      )
        return null;
      return {
        query: {
          ...input.query,
          start: start + count,
          ...(typeof token === "string" && token !== ""
            ? { pagination_token: token }
            : {}),
        },
      };
    },
  },
  // The comments are the `thread` of the tweet, and the cursor is none on the last page.
  "twitter-web-fetch-post-comments": tokenPaging("cursor", {
    token: ["data", "cursor"],
    items: ["data", "thread"],
  }),
  // The page is a number in the body, and the answer says how many creators there are in all.
  "post-xiaohongshu-pgy-get-blogger-list": {
    next: ({ input, response }) => {
      const found = at(response.body, "data", "data");
      const { body } = input;
      if (typeof body !== "object" || body === null || Array.isArray(body))
        return null;
      const asked = at(body, "page_num");
      const sized = at(body, "page_size");
      const page = typeof asked === "number" ? asked : 1;
      const size = typeof sized === "number" ? sized : 20;
      const total = at(found, "total");
      if (
        !filled(at(found, "kols")) ||
        (typeof total === "number" && page * size >= total)
      )
        return null;
      return {
        body: {
          ...(body as Readonly<Record<string, Json>>),
          page_num: page + 1,
        },
      };
    },
  },
  "douyin-app-v3-fetch-user-post-videos": tokenPaging("max_cursor", {
    token: ["data", "max_cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "douyin-app-v3-fetch-video-comments": tokenPaging("cursor", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "douyin-xingtu-search-kol-v2": numberedPages("page", {
    more: ["data", "pagination", "has_more"],
    text: true,
  }),
  "instagram-v1-fetch-hashtag-posts": tokenPaging("end_cursor", {
    token: [
      "data",
      "data",
      "hashtag",
      "edge_hashtag_to_media",
      "page_info",
      "end_cursor",
    ],
  }),
  "instagram-v2-fetch-user-posts": tokenPaging("pagination_token", {
    token: ["data", "pagination_token"],
  }),
  "instagram-v2-fetch-user-reels": tokenPaging("pagination_token", {
    token: ["data", "pagination_token"],
  }),
  "bilibili-app-fetch-user-videos": numberedPages("page", {
    items: ["data", "data", "item"],
  }),
  "kuaishou-app-search-video-v2": tokenPaging("pcursor", {
    token: ["data", "pcursor"],
    items: ["data", "mixFeeds"],
  }),
  "telegram-web-fetch-channel-posts": tokenPaging("before", {
    token: ["data", "pagination", "before_cursor"],
    more: ["data", "pagination", "has_more_before"],
    number: true,
  }),
  "weibo-app-fetch-search-all": numberedPages("page", {
    items: ["data", "items"],
  }),
  "reddit-app-fetch-dynamic-search": tokenPaging("after", {
    token: [
      "data",
      "search",
      "dynamic",
      "components",
      "main",
      "pageInfo",
      "endCursor",
    ],
    more: [
      "data",
      "search",
      "dynamic",
      "components",
      "main",
      "pageInfo",
      "hasNextPage",
    ],
  }),
  "reddit-app-fetch-subreddit-feed": tokenPaging("after", {
    token: ["data", "subredditV3", "elements", "pageInfo", "endCursor"],
  }),
  "tiktok-app-v3-fetch-user-post-videos": tokenPaging("max_cursor", {
    token: ["data", "max_cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "tiktok-app-v3-fetch-user-search-result": tokenPaging("offset", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "tiktok-app-v3-fetch-video-comments": tokenPaging("cursor", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "tiktok-app-v3-fetch-video-search-result": tokenPaging("offset", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "twitter-web-fetch-user-post-tweet": tokenPaging("cursor", {
    token: ["data", "next_cursor"],
  }),
  "youtube-web-v2-get-channel-videos": tokenPaging("continuation_token", {
    token: ["data", "continuation_token"],
  }),
  "youtube-web-v2-get-general-search-v2": tokenPaging("continuation_token", {
    token: ["data", "continuation_token"],
  }),
};

export const tikhub: ProviderDefinition = {
  name: "tikhub",
  meta: {
    title: "TikHub",
    topics: ["social"],
    kind: "data",
    logo,
    summary:
      "Public profiles, posts, videos, comments and hot lists of Douyin, TikTok, Xiaohongshu, Bilibili, Weibo, Instagram, YouTube, X and more.",
    homepage: "https://tikhub.io",
    documentation: "https://docs.tikhub.io",
    ask: [
      {
        say: "Get the profile of the TikTok user with the handle tiktok.",
        operation: "tiktok-web-fetch-user-profile",
        sample: sampleOf(tiktokProfileFixture),
        reply:
          "## TikTok profile: `@tiktok`\n\n| Metric | Value |\n|---|---|\n| **Nickname** | **TikTok** (Verified) |\n| **Followers / Following** | **96.9M** / 2 |\n| **Total likes** | **468.7M** |\n| **Videos** | **1,519** |\n| **Bio** | Your next discovery is waiting on TikTok. |\n\nWant me to pull recent posts for `@tiktok` or inspect a creator on Douyin or Bilibili?",
      },
      {
        say: "Fetch metadata and engagement stats for Douyin video 7372484719365098803.",
        operation: "douyin-web-fetch-one-video",
      },
      {
        say: "Get views and engagement stats for Bilibili video BV1sample001.",
        operation: "bilibili-web-fetch-one-video",
      },
    ],
    limits: [
      "Only public data: nothing behind a login, and no posting, liking or following.",
      "Each request is charged to the team's balance at TikHub, at the price of its endpoint.",
    ],
    keySource: {
      url: "https://user.tikhub.io",
      steps: [
        "Sign in to TikHub and open the user center.",
        "Open the API token menu, create a token and copy it.",
      ],
    },
  },
  hosts: ["https://api.tikhub.io"],
  failure,
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: serving(operationsOf(generated), SERVES).map((operation) => {
    const cost = COSTS[operation.request.path];
    return {
      ...operation,
      ...(operation.capability ? { effect: "read" as const } : {}),
      ...(cost === undefined ? {} : { usage: usageOf(cost) }),
      ...(PAGING[operation.name] === undefined
        ? {}
        : { pagination: PAGING[operation.name] }),
    };
  }),
};
