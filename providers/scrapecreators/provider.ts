import {
  type Answered,
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { numberedPages, serving, tokenPaging } from "../serve";
import creatorEmailsFixture from "./fixtures/find-creator-emails.json" with {
  type: "json",
};
import tiktokProfileFixture from "./fixtures/tiktok-profile.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";

// Scrape Creators reads the public data of creators and platforms as JSON: profiles, posts,
// videos, comments, transcripts, followers, ad libraries and shops, of TikTok, Instagram, YouTube,
// Twitter, LinkedIn, Facebook, Reddit and some thirty others. It is served with a team's own key.
//
// The operations are Scrape Creators' OpenAPI document (see generate.ts), read as a team's import
// of it is: each takes the document's parameters under their own names. A request costs a credit,
// and one the service has already cached (`cache_max_age`) costs none; every answer says what it
// charged in `credits_charged`, which is what a call is metered at. The most a call is known to take
// is 10, for the finder of a creator's emails when it finds one (the rest are 1, as the recordings
// show for fifty-one of them), so that is what is held for an operation not recorded, and one is for
// those that were. An invalid key is HTTP 401 with
// `{"success":false,"message":"Invalid API key"}`, which the engine reads as a refused credential
// by default. Not here: the account's own balance and usage.

/** What Scrape Creators says it charged, in credits. */
const charged = ({ response }: Answered): number | null => {
  const credits = at(response.body, "credits_charged");
  return typeof credits === "number" ? credits : null;
};

const usageOf = (credits: number): UsageDefinition => ({
  meters: { credits: { estimate: () => credits, count: charged } },
});

/** What is held for an operation whose cost is not known: the most any is known to take. */
const USAGE = usageOf(10);

/**
 * The operations that were recorded (\`fixtures\`) answering \`credits_charged: 1\`, as \`METHOD path\`.
 * Holding 10 for these made a call that costs a tenth look ten times dearer, and refused it under a
 * \`max_cost_usd\` that would have covered it. The test holds each recorded charge to what its
 * operation holds.
 */
const ONE_CREDIT: ReadonlySet<string> = new Set([
  "GET /v1/bluesky/profile",
  "GET /v1/bluesky/user/posts",
  "GET /v1/facebook/adLibrary/ad/transcript",
  "GET /v1/facebook/adLibrary/search/ads",
  "GET /v1/facebook/profile",
  "GET /v1/facebook/profile/posts",
  "GET /v1/github/trending/repositories",
  "GET /v1/github/user",
  "GET /v1/google/company/ads",
  "GET /v1/google/search",
  "GET /v1/instagram/post",
  "GET /v1/instagram/profile",
  "GET /v1/instagram/search/hashtag",
  "GET /v1/instagram/user/reels",
  "GET /v1/linkedin/ads/search",
  "GET /v1/linkedin/company",
  "GET /v1/linkedin/company/posts",
  "GET /v1/linkedin/profile",
  "GET /v1/linkedin/search/posts",
  "GET /v1/pinterest/search",
  "GET /v1/reddit/post/comments",
  "GET /v1/reddit/search",
  "GET /v1/reddit/subreddit",
  "GET /v1/spotify/search",
  "GET /v1/telegram/channel",
  "GET /v1/telegram/channel/posts",
  "GET /v1/threads/profile",
  "GET /v1/threads/search",
  "GET /v1/threads/user/posts",
  "GET /v1/tiktok/ad-library/search",
  "GET /v1/tiktok/profile",
  "GET /v1/tiktok/search/keyword",
  "GET /v1/tiktok/search/users",
  "GET /v1/tiktok/shop/product/reviews",
  "GET /v1/tiktok/shop/search",
  "GET /v1/tiktok/video/transcript",
  "GET /v1/twitter/profile",
  "GET /v1/twitter/search/posts",
  "GET /v1/twitter/tweet",
  "GET /v1/twitter/user-tweets",
  "GET /v1/youtube/channel",
  "GET /v1/youtube/channel-videos",
  "GET /v1/youtube/search",
  "GET /v1/youtube/video",
  "GET /v1/youtube/video/comments",
  "GET /v1/youtube/video/transcript",
  "GET /v2/instagram/media/transcript",
  "GET /v2/instagram/post/comments",
  "GET /v2/instagram/user/posts",
  "GET /v2/tiktok/video",
  "GET /v3/tiktok/profile/videos",
]);
const ONE = usageOf(1);

/**
 * How each operation that pages asks for the page after this one, as `METHOD path`. The answer
 * says what a page is followed by, and only where it was seen to (the recordings, and a call for
 * the page after each) is an operation here: an operation not here says nothing of more, which is
 * not that there is none.
 */
/** The operations whose answer gives a cursor that is text, where the document types it a number. */
const TEXT_CURSOR = new Set(["GET /v1/tiktok/search/keyword"]);

/** The operation with its `cursor` taking the text that its answer gives (and the number it was told). */
function withTextCursor(operation: OperationDefinition): OperationDefinition {
  const input = operation.input as unknown as {
    readonly properties: Readonly<
      Record<string, { readonly properties: Readonly<Record<string, object>> }>
    >;
  };
  const { query } = input.properties;
  if (query === undefined) return operation;
  return {
    ...operation,
    input: {
      ...input,
      properties: {
        ...input.properties,
        query: {
          ...query,
          properties: {
            ...query.properties,
            cursor: {
              type: ["string", "number"],
              description:
                "Cursor to get more videos. Get 'cursor' from previous response.",
            },
          },
        },
      },
    },
  } as unknown as OperationDefinition;
}

const PAGING: Readonly<Record<string, PaginationDefinition>> = {
  "GET /v1/facebook/adLibrary/search/ads": tokenPaging("cursor", {
    items: ["searchResults"],
  }),
  // Its `has_more` stays true on the last page: the page after that one is empty.
  "GET /v1/tiktok/shop/product/reviews": numberedPages("page", {
    more: ["has_more"],
  }),
  // The cursor of its answer is text (a token), though its document types the parameter a number.
  "GET /v1/tiktok/search/keyword": tokenPaging("cursor", {
    items: ["search_item_list"],
  }),
  "GET /v1/facebook/profile/posts": tokenPaging("cursor"),
  "GET /v1/google/company/ads": tokenPaging("cursor"),
  "GET /v1/instagram/search/hashtag": tokenPaging("cursor"),
  "GET /v1/instagram/user/reels": tokenPaging("max_id", {
    token: ["paging_info", "max_id"],
    more: ["paging_info", "more_available"],
  }),
  "GET /v1/linkedin/company/posts": numberedPages("page", {
    items: ["posts"],
  }),
  "GET /v1/linkedin/ads/search": tokenPaging("paginationToken", {
    last: ["isLastPage"],
  }),
  "GET /v1/linkedin/search/posts": tokenPaging("cursor"),
  "GET /v1/pinterest/search": tokenPaging("cursor"),
  "GET /v1/reddit/search": tokenPaging("after"),
  "GET /v1/reddit/subreddit": tokenPaging("after"),
  "GET /v1/telegram/channel/posts": tokenPaging("cursor", {
    more: ["has_more"],
  }),
  "GET /v1/tiktok/ad-library/search": tokenPaging("cursor", {
    more: ["has_more"],
  }),
  "GET /v1/tiktok/search/users": tokenPaging("cursor", {
    more: ["has_more"],
    number: true,
  }),
  "GET /v1/tiktok/shop/search": numberedPages("page", {
    items: ["products"],
  }),
  "GET /v1/twitter/search/posts": tokenPaging("cursor"),
  "GET /v1/youtube/channel-videos": tokenPaging("continuationToken"),
  "GET /v1/youtube/search": tokenPaging("continuationToken"),
  "GET /v1/youtube/video/comments": tokenPaging("continuationToken"),
  "GET /v2/instagram/post/comments": tokenPaging("cursor"),
  "GET /v2/instagram/user/posts": tokenPaging("next_max_id", {
    more: ["more_available"],
  }),
  "GET /v3/tiktok/profile/videos": tokenPaging("max_cursor", {
    more: ["has_more"],
  }),
};

export const scrapecreators: ProviderDefinition = {
  name: "scrapecreators",
  meta: {
    title: "Scrape Creators",
    topics: ["social"],
    kind: "data",
    logo,
    summary:
      "Public profiles, posts, videos, comments and ads of TikTok, Instagram, YouTube and 30 more platforms.",
    homepage: "https://scrapecreators.com",
    documentation: "https://docs.scrapecreators.com",
    ask: [
      {
        say: "Get the public profile of the TikTok creator @tiktok, with its follower count.",
        operation: "v1-tiktok-profile",
        sample: sampleOf(tiktokProfileFixture, ["success", "user", "stats"]),
        reply:
          "## TikTok profile: `@tiktok`\n\n| Metric | Value |\n|---|---|\n| **Display name** | **TikTok** (Verified · ID `107955`) |\n| **Followers / Following** | **96.9M** / 2 |\n| **Total likes (hearts)** | **468.6M** |\n| **Videos posted** | **1,519** |\n| **Bio** | Your next discovery is waiting on TikTok. |\n\nWant me to fetch `@tiktok`'s recent videos or look up another creator handle?",
      },
      {
        say: "Look up the YouTube channel @NASA and its subscriber and view counts.",
        operation: "v1-youtube-channel",
      },
      {
        say: "Check whether the TikTok account @tiktok publishes a public creator email.",
        operation: "v1-find-creator-emails",
        sample: sampleOf(creatorEmailsFixture, [
          "success",
          "source",
          "emails",
          "scanned_profile_urls",
          "same_handle_candidate_urls",
          "partial",
        ]),
        reply:
          "## Creator email scan: `@tiktok` (TikTok)\n\n| Field | Result |\n|---|---|\n| **Public emails found** | **None** (`0`) |\n| **Profile scanned** | `https://www.tiktok.com/@tiktok` |\n| **Same-handle cross-platform candidates** | `instagram.com/tiktok`, `youtube.com/@tiktok`, `x.com/tiktok` |\n| **Scan status** | Partial (`google_search_failed: true`, no link-in-bio URLs listed) |\n\nWant me to run an email lookup on a creator who publishes a business contact in their bio?",
      },
    ],
    limits: [
      "Only public data: nothing behind a login, and no posting, liking or following.",
      "Each live request costs the team's credits; `cache_max_age` accepts an older answer, which costs none.",
    ],
    keySource: {
      url: "https://app.scrapecreators.com",
      steps: [
        "Sign in to Scrape Creators and open the dashboard.",
        "Copy your API key.",
      ],
    },
  },
  hosts: ["https://api.scrapecreators.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: serving(operationsOf(generated), SERVES).map((operation) => {
    const address = `${operation.request.method} ${operation.request.path}`;
    return {
      ...(TEXT_CURSOR.has(address) ? withTextCursor(operation) : operation),
      usage: ONE_CREDIT.has(address) ? ONE : USAGE,
      ...(PAGING[address] === undefined ? {} : { pagination: PAGING[address] }),
    };
  }),
};
