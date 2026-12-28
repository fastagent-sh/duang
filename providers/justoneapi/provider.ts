import {
  at,
  type FailureRule,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  isSet,
  numberedPages,
  pageNumberOf,
  serving,
  tokenPaging,
} from "../serve";
import amazonSearchFixture from "./fixtures/amazon-search-products-v1.json" with {
  type: "json",
};
import taobaoSearchFixture from "./fixtures/taobao-search-item-list-v1.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { FEN } from "./prices";
import { SERVES } from "./serves";

// Just One API reads the public data of Chinese platforms and a few others as JSON: the products,
// shops, reviews and searches of Taobao, Tmall, JD, 1688, Xianyu, Dewu and Shopee, the posts,
// videos and creators of Douyin, Xiaohongshu, Weibo, WeChat, Bilibili and Zhihu, and also those of
// Instagram, TikTok, YouTube, Twitter and Amazon. It is served with a team's own key, which it
// calls a token, and which goes in the query.
//
// The operations are Just One API's OpenAPI document (see generate.ts), read as a team's import of
// it is: each takes the document's parameters under their own names, and the token, which is on
// every request in the document, is the key here. The platforms have several versions of one
// request (`taobao-get-item-detail-v1` to `-v9`) that return different fields, and the descriptions
// say how. Every answer is `{ code, message, data }`, and the business result is `code`: 0 is
// success, whatever the HTTP status. An invalid token is HTTP 401 with code 100 (recorded). The
// others codes, from the documentation and not seen: 301 a collection that failed and may be
// retried, 302 the rate limit, 303 and 601 and 602 the day's quota, the account's balance and the
// token's own budget, 400 a parameter that is wrong, 600 a request that the token may not make, 500 its own
// fault. Not here: the 14 requests that take their token in a form-encoded body, and the five that
// are deprecated.

// A request has one price, in hundredths of a yuan (`prices.ts`), and is charged it when it
// succeeds, which is `code` 0: every other code is not billed, as the documentation's table of codes
// says. An answer with no `code` cannot be read and is charged nothing.
const usageOf = (fen: number): UsageDefinition => ({
  meters: {
    fen: {
      estimate: () => fen,
      count: ({ response }) => {
        const code = at(response.body, "code");
        if (typeof code !== "number") return null;
        return code === 0 ? fen : 0;
      },
    },
  },
});

const failure: FailureRule = ({ response }) => {
  const code = at(response.body, "code");
  if (typeof code !== "number" || code === 0) return undefined;
  // 100 is a key that is not accepted, and 601 an account with no balance left (a 200, with
  // `INSUFFICIENT BALANCE`): either way the account cannot be used, and no input mends it.
  if (code === 100 || code === 601) return "credential_refused";
  if (code === 302) return "rate_limited";
  if (code === 301 || code === 500) return "provider_unavailable";
  return "provider_rejected";
};

/** The text of an answer's field, or none where it is empty or not text. */
const textAt = (
  body: Parameters<typeof at>[0],
  ...path: readonly (string | number)[]
): string | undefined => {
  const found = at(body, ...path);
  return typeof found === "string" && found !== "" ? found : undefined;
};

/**
 * How each operation that pages asks for the page after this one, by its name. The answer says
 * what a page is followed by, and only where it was seen to is an operation here (the recordings,
 * and a call for the page after each): one that is not here says nothing of more, which is not that
 * there is none.
 */
const PAGING: Readonly<Record<string, PaginationDefinition>> = {
  // Read from the recordings and not asked a second page: Just One API's Twitter, Douyin comments
  // answered every call the days this was written with a refusal of its own (a 200 with no data).
  "douyin-get-video-comment-v1": numberedPages("page", {
    more: ["data", "has_more"],
  }),
  "twitter-get-post-comments-v1": tokenPaging("cursor", {
    token: ["data", "next_cursor"],
    items: ["data", "timeline"],
  }),
  "twitter-search-v1": tokenPaging("cursor", {
    token: ["data", "next_cursor"],
    items: ["data", "timeline"],
  }),
  "1688-search-item-list-v2": numberedPages("page", {
    more: ["data", "has_next_page"],
  }),
  "amazon-get-best-sellers-v1": numberedPages("page", {
    items: ["data", "best_sellers"],
  }),
  "amazon-get-category-products-v1": numberedPages("page", {
    items: ["data", "products"],
  }),
  "amazon-search-products-v1": numberedPages("page", {
    items: ["data", "products"],
  }),
  "bilibili-search-video-v2": numberedPages("page", {
    pages: ["data", "data", "numPages"],
    text: true,
  }),
  "bilibili-get-user-video-list-v2": tokenPaging("param", {
    token: ["data", "data", "next_cursor"],
    more: ["data", "data", "has_next"],
  }),
  "bilibili-get-video-comment-v2": tokenPaging("cursor", {
    token: ["data", "data", "cursor", "pagination_reply", "next_offset"],
    last: ["data", "data", "cursor", "is_end"],
  }),
  "facebook-search-post-v1": tokenPaging("cursor", {
    token: ["data", "cursor"],
  }),
  "instagram-search-hashtag-posts-v1": tokenPaging("endCursor", {
    token: [
      "data",
      "data",
      "hashtag",
      "edge_hashtag_to_media",
      "page_info",
      "end_cursor",
    ],
  }),
  // Two parameters ask for the page after, both from the answer.
  "tiktok-shop-search-products-v1": {
    next: ({ input, response }) => {
      const more = at(response.body, "data", "data", "load_more_params");
      const offset = at(more, "offset");
      const pageToken = textAt(more, "page_token");
      if (
        !isSet(at(response.body, "data", "data", "has_more")) ||
        typeof offset !== "number" ||
        pageToken === undefined
      )
        return null;
      return { query: { ...input.query, offset, pageToken } };
    },
  },
  "xiaohongshu-get-note-comment-v2": tokenPaging("lastCursor", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
  }),
  // The page after starts at the offset the answer's own link to it has.
  "zhihu-search-v1": {
    next: ({ input, response }) => {
      const link = textAt(response.body, "data", "paging", "next");
      if (
        link === undefined ||
        isSet(at(response.body, "data", "paging", "is_end"))
      )
        return null;
      const offset = Number(new URL(link).searchParams.get("offset"));
      return Number.isInteger(offset) && offset > 0
        ? { query: { ...input.query, offset } }
        : null;
    },
  },
  "douyin-get-user-video-list-v1": tokenPaging("maxCursor", {
    token: ["data", "max_cursor"],
    more: ["data", "has_more"],
  }),
  "douyin-hot-search-v1": numberedPages("page", {
    more: ["data", "pagination", "has_more"],
  }),
  // A page after the first asks with the search the first began, which the answer names.
  "douyin-search-video-v4": {
    next: ({ input, response }) => {
      const config = at(response.body, "data", "business_config");
      const searchId = textAt(config, "next_page", "search_id");
      if (!isSet(at(config, "has_more")) || searchId === undefined) return null;
      return {
        query: {
          ...input.query,
          page: pageNumberOf(input, "page") + 1,
          searchId,
        },
      };
    },
  },
  "douyin-xingtu-gw-api-gsearch-search-for-author-square-v1": numberedPages(
    "page",
    { more: ["data", "pagination", "has_more"] },
  ),
  "instagram-get-user-posts-v1": tokenPaging("paginationToken", {
    token: ["data", "pagination_token"],
  }),
  "jd-search-item-list-v1": numberedPages("page", {
    pages: ["data", "totalPages"],
    text: true,
  }),
  "reddit-search-v1": tokenPaging("after", {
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
  "taobao-search-item-list-v1": numberedPages("page", {
    pages: ["data", "model", "page", "totalPages"],
  }),
  "tiktok-get-post-comment-v1": tokenPaging("cursor", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
  }),
  "tiktok-search-post-v1": tokenPaging("offset", {
    token: ["data", "cursor"],
    more: ["data", "has_more"],
    number: true,
  }),
  "xiaohongshu-get-user-note-list-v4": {
    // The page after is asked with the cursor of the last note of this one.
    next: ({ input, response }) => {
      const notes = at(response.body, "data", "notes");
      if (!isSet(at(response.body, "data", "has_more"))) return null;
      if (!Array.isArray(notes)) return null;
      const lastCursor = textAt(notes[notes.length - 1], "cursor");
      return lastCursor === undefined
        ? null
        : { query: { ...input.query, lastCursor } };
    },
  },
  "xiaohongshu-pgy-api-solar-cooperator-blogger-v2-v1": numberedPages("page", {
    items: ["data", "kols"],
  }),
  "xiaohongshu-search-user-v2": numberedPages("page", {
    items: ["data", "users"],
  }),
  "youtube-get-channel-videos-v1": tokenPaging("cursor", {
    token: ["data", "continuation_token"],
  }),
  "youtube-get-video-comment-v1": tokenPaging("cursor", {
    token: ["data", "continuation_token"],
  }),
  "youtube-search-v1": tokenPaging("nextToken", {
    token: ["data", "nextToken"],
  }),
};

export const justoneapi: ProviderDefinition = {
  name: "justoneapi",
  meta: {
    title: "Just One API",
    topics: ["ecommerce", "social"],
    kind: "data",
    logo,
    summary:
      "Products, shops and reviews of Taobao, Tmall, JD and 1688, and posts and creators of Douyin, Xiaohongshu, Weibo and more.",
    homepage: "https://justoneapi.com",
    documentation: "https://docs.justoneapi.com",
    ask: [
      {
        say: "Search Taobao for phones and list the top matching items with prices.",
        operation: "taobao-search-item-list-v1",
        sample: sampleOf(taobaoSearchFixture),
        reply:
          "## Taobao search results: `phone` (top 3)\n\n| Product | Price (CNY) | Location | Orders |\n|---|---|---|---|\n| **Apple/苹果 iPhone 18 Pro Max 手机** | **¥10,999** | 北京 | 1万+ |\n| **Apple/苹果 iPhone 18 Pro 手机** | **¥9,999** | 北京 | 1万+ |\n| **【需签收激活】Apple iPhone 18 Pro Max 手机** | **¥10,999** | 北京 | 1万+ |\n\nWant me to pull full SKU specifications or seller ratings for any of these item IDs?",
      },
      {
        say: "Search Amazon US for laptops and compare current prices and ratings.",
        operation: "amazon-search-products-v1",
        sample: sampleOf(amazonSearchFixture),
        reply:
          '## Amazon US search: `laptop` (top 3 of 125,027)\n\n| ASIN | Product | Price | Rating | Monthly volume |\n|---|---|---|---|---|\n| `B0H5X2GC1Y` | **Dell 15.6" FHD (Core 3 100U, 8GB)** | **$399.99** ~~$479.46~~ | 4.3 ★ (41) | 2K+ bought |\n| `B0HNK4TKN3` | **15.6" Laptop (N4020, 4GB, 128GB)** | **$229.99** ~~$399.99~~ | 4.8 ★ (2,003) | — |\n| `B0HGFTXXXM` | **HP 2027 Everyday (Intel, 128GB)** | **$319.95** ~~$539.00~~ | 4.5 ★ (1,313) | 2K+ bought |\n\nWant me to filter by price band or inspect customer reviews for a specific ASIN?',
      },
      {
        say: "Show the top trending videos on Douyin hot search right now.",
        operation: "douyin-hot-search-v1",
      },
    ],
    limits: [
      "Public data only: nothing behind a login, and no posting or buying.",
      "Each request is charged to the team's balance at Just One API, and a request can take up to two minutes.",
    ],
    keySource: {
      url: "https://dashboard.justoneapi.com/en",
      steps: [
        "Sign in to the Just One API dashboard.",
        "Create or copy an API token.",
      ],
    },
  },
  hosts: ["https://api.justoneapi.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "query", name: "token", value: "{key}" }] },
  failure,
  operations: serving(operationsOf(generated), SERVES).map((operation) => {
    const fen = FEN[operation.request.path];
    const pagination = PAGING[operation.name];
    return {
      ...operation,
      ...(fen === undefined ? {} : { usage: usageOf(fen) }),
      ...(pagination === undefined ? {} : { pagination }),
    };
  }),
};
