import type { Json } from "@duang-ai/engine/definition";
import { justoneapi } from "@duang-ai/providers/justoneapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { tikhub } from "@duang-ai/providers/tikhub";
import { twitterapiIo } from "@duang-ai/providers/twitterapi-io";
import { expect, test } from "vitest";
import {
  type Answer,
  asked,
  capabilityProblemsOf,
  given,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(justoneapi, scrapecreators, tikhub, twitterapiIo);

// Deep global social capabilities across Instagram, TikTok, YouTube, Reddit, and X verified
// against live-recorded provider fixtures.

test("instagram deep capabilities satisfy contracts across Scrape Creators and Just One API", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "instagram-user-posts"],
    ["justoneapi", "instagram-get-user-posts-v1"],
  ] as const) {
    const res = given(
      "instagram.user.posts",
      provider,
      { username: "sample4114", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(res.kind, provider).toBe("succeeded");
    expect(res.outputProblems, provider).toEqual([]);
    expect(
      (res.output as { posts: { shortcode?: string }[] }).posts[0]?.shortcode,
      provider,
    ).toBe("sample04147");
  }

  const reels = given(
    "instagram.user.reels",
    "scrapecreators",
    { username: "sample4114", limit: 3 },
    recorded("scrapecreators", "instagram-user-reels").answer,
  );
  expect(reels.kind).toBe("succeeded");
  expect(reels.outputProblems).toEqual([]);
  expect(
    (reels.output as { reels: { shortcode?: string }[] }).reels[0]?.shortcode,
  ).toBe("sample08591");

  for (const [provider, fixture] of [
    ["scrapecreators", "instagram-post"],
    ["justoneapi", "instagram-get-post-detail-v1"],
  ] as const) {
    const post = given(
      "instagram.post.get",
      provider,
      { url: "https://www.instagram.com/p/sample04147/" },
      recorded(provider, fixture).answer,
    );
    expect(post.kind, provider).toBe("succeeded");
    expect(post.outputProblems, provider).toEqual([]);
    expect(post.output, provider).toMatchObject({
      shortcode: "sample04147",
      author: "sample4114",
    });
  }

  const comments = given(
    "instagram.post.comments",
    "scrapecreators",
    { url: "https://www.instagram.com/p/sample04147/", limit: 3 },
    recorded("scrapecreators", "instagram-post-comments").answer,
  );
  expect(comments.kind).toBe("succeeded");
  expect(comments.outputProblems).toEqual([]);
  expect(
    (comments.output as { comments: { id: string }[] }).comments.length,
  ).toBeGreaterThan(0);

  for (const [provider, fixture] of [
    ["scrapecreators", "instagram-search-hashtag"],
    ["justoneapi", "instagram-search-hashtag-posts-v1"],
  ] as const) {
    const hash = given(
      "instagram.hashtag.posts",
      provider,
      { hashtag: "#coffee", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(hash.kind, provider).toBe("succeeded");
    expect(hash.outputProblems, provider).toEqual([]);
    expect(
      (hash.output as { posts: { id: string }[] }).posts.length,
      provider,
    ).toBeGreaterThan(0);
  }
});

test("tiktok deep capabilities satisfy contracts across TikHub, Scrape Creators, and Just One API", () => {
  for (const [provider, fixture] of [
    ["tikhub", "tiktok-app-v3-fetch-one-video"],
    ["scrapecreators", "tiktok-video"],
    ["justoneapi", "tiktok-get-post-detail-v1"],
  ] as const) {
    const detail = given(
      "tiktok.video.get",
      provider,
      { video_id: "900000000004614" },
      recorded(provider, fixture).answer,
    );
    expect(detail.kind, provider).toBe("succeeded");
    expect(detail.outputProblems, provider).toEqual([]);
    expect(detail.output, provider).toMatchObject({
      id: "900000000004614",
      author: "sample4618",
    });
  }

  for (const [provider, fixture] of [
    ["tikhub", "tiktok-app-v3-fetch-video-comments"],
    ["justoneapi", "tiktok-get-post-comment-v1"],
  ] as const) {
    const comments = given(
      "tiktok.video.comments",
      provider,
      { video_id: "900000000004614", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(comments.kind, provider).toBe("succeeded");
    expect(comments.outputProblems, provider).toEqual([]);
    expect(
      (comments.output as { comments: { id: string }[] }).comments[0]?.id,
      provider,
    ).toBe("900000000004615");
  }

  for (const [provider, fixture] of [
    ["tikhub", "tiktok-app-v3-fetch-user-search-result"],
    ["scrapecreators", "tiktok-search-users"],
  ] as const) {
    const users = given(
      "tiktok.users.search",
      provider,
      { query: "sample1570", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(users.kind, provider).toBe("succeeded");
    expect(users.outputProblems, provider).toEqual([]);
    expect(
      (users.output as { users: { username: string }[] }).users.length,
      provider,
    ).toBeGreaterThan(0);
  }

  const thSearch = given(
    "tiktok.videos.search",
    "tikhub",
    { query: "sample1570", limit: 3 },
    recorded("tikhub", "tiktok-app-v3-fetch-video-search-result").answer,
  );
  expect(thSearch.kind).toBe("succeeded");
  expect(thSearch.outputProblems).toEqual([]);
  expect((thSearch.output as { videos: { id: string }[] }).videos[0]?.id).toBe(
    "900000000014870",
  );
});

test("youtube, reddit, and x deep capabilities satisfy contracts across providers", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "youtube-channel-videos"],
    ["justoneapi", "youtube-get-channel-videos-v1"],
  ] as const) {
    const vids = given(
      "youtube.channel.videos",
      provider,
      { channel_id: "UCsample0000000000005652", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(vids.kind, provider).toBe("succeeded");
    expect(vids.outputProblems, provider).toEqual([]);
    expect(
      (vids.output as { videos: { id: string }[] }).videos[0]?.id,
      provider,
    ).toBe("sample05660");
  }

  for (const [provider, fixture] of [
    ["scrapecreators", "youtube-video"],
    ["justoneapi", "youtube-get-video-detail-v1"],
  ] as const) {
    const detail = given(
      "youtube.video.get",
      provider,
      { video_id: "sample05715" },
      recorded(provider, fixture).answer,
    );
    expect(detail.kind, provider).toBe("succeeded");
    expect(detail.outputProblems, provider).toEqual([]);
    expect(detail.output, provider).toMatchObject({
      id: "sample05715",
      channel_id: "sample0005719",
    });
  }

  for (const [provider, fixture] of [
    ["scrapecreators", "youtube-video-comments"],
    ["justoneapi", "youtube-get-video-comment-v1"],
  ] as const) {
    const comments = given(
      "youtube.video.comments",
      provider,
      { video_id: "sample05715", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(comments.kind, provider).toBe("succeeded");
    expect(comments.outputProblems, provider).toEqual([]);
    expect(
      (comments.output as { comments: { id: string }[] }).comments.length,
      provider,
    ).toBeGreaterThan(0);
  }

  const sub = given(
    "reddit.subreddit.posts",
    "scrapecreators",
    { subreddit: "r/coffee", limit: 3 },
    recorded("scrapecreators", "reddit-subreddit").answer,
  );
  expect(sub.kind).toBe("succeeded");
  expect(sub.outputProblems).toEqual([]);
  expect((sub.output as { posts: { id: string }[] }).posts[0]?.id).toBe(
    "sample8896",
  );

  const rPost = given(
    "reddit.post.get",
    "scrapecreators",
    {
      url: "https://www.reddit.com/r/sample4487/comments/sample4469/sample0000000000000000000004488/",
      limit: 3,
    },
    recorded("scrapecreators", "reddit-post-comments").answer,
  );
  expect(rPost.kind).toBe("succeeded");
  expect(rPost.outputProblems).toEqual([]);
  expect(rPost.output).toMatchObject({
    id: "sample4469",
    subreddit: "CloudFlare",
  });
  expect(
    (rPost.output as { comments: { id: string }[] }).comments.length,
  ).toBeGreaterThan(0);

  for (const [provider, fixture] of [
    ["scrapecreators", "twitter-tweet"],
    ["twitterapi-io", "tweets-by-ids-ok"],
    ["justoneapi", "twitter-get-post-detail-v1"],
  ] as const) {
    const tweet = given(
      "x.tweet.get",
      provider,
      { tweet_id: "900000000000001" },
      recorded(provider, fixture).answer,
    );
    expect(tweet.kind, provider).toBe("succeeded");
    expect(tweet.outputProblems, provider).toEqual([]);
    expect(tweet.output, provider).toMatchObject({
      id: "900000000005202",
      author: "sample00005203",
    });
  }

  for (const [provider, fixture] of [
    ["twitterapi-io", "tweet-replies"],
    ["justoneapi", "twitter-get-post-comments-v1"],
  ] as const) {
    const replies = given(
      "x.tweet.replies",
      provider,
      { tweet_id: "900000000005202", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(replies.kind, provider).toBe("succeeded");
    expect(replies.outputProblems, provider).toEqual([]);
    expect(
      (replies.output as { replies: { id: string }[] }).replies[0]?.id,
      provider,
    ).toBe("900000000005202");
  }
});

// A provider that fails with a 200 and no list in it is not a provider that found nothing: the
// first is said to be unavailable, which a caller may retry, and the second is final.
test("a 200 that has no list is the provider failing, and one with an empty list is nothing found", () => {
  const ask = (body: Json) =>
    given(
      "reddit.subreddit.posts",
      "scrapecreators",
      { subreddit: "coffee" },
      { status: 200, body },
    ).kind;
  expect(ask({ success: true, posts: [] })).toBe("no_result");
  expect(ask({ success: false, message: "Try again later" })).toBe(
    "provider_unavailable",
  );
  expect(ask({})).toBe("provider_unavailable");
});

// As answered by the two providers of `xiaohongshu.notes.search` on 2026-12-04. A deployment's
// account with no balance and a provider that failed to fetch are not an input to mend: the caller
// is not told to fix it, and the first is the deployment's to put right.
test("an account with no balance, and a provider that failed to fetch, are not the input being wrong", () => {
  const ask = (provider: "tikhub" | "justoneapi", answer: Answer) =>
    given("xiaohongshu.notes.search", provider, { query: "咖啡" }, answer).kind;
  expect(
    ask("justoneapi", {
      status: 200,
      body: {
        code: 601,
        data: null,
        message: "INSUFFICIENT BALANCE",
        requestParams: { query: { keyword: "咖啡", page: "1" }, body: null },
      },
    }),
  ).toBe("credential_refused");
  expect(
    ask("tikhub", {
      status: 400,
      body: {
        detail: {
          code: 400,
          message:
            "Request failed. Please retry. Check the docs below to verify your parameters, test with the default demo parameters, and send the response JSON to support. You won't be charged for this request.",
        },
      },
    }),
  ).toBe("provider_unavailable");
  expect(
    ask("tikhub", { status: 400, body: { detail: { message: "Bad cursor" } } }),
  ).toBe("provider_rejected");
  expect(ask("tikhub", { status: 402, body: { detail: { code: 402 } } })).toBe(
    "credential_refused",
  );
});

// The caller asked for the top posts of a week: a provider that cannot give a period must not give
// the posts of a day as though it had, so it declines and the call goes to one that can.
test("the period of a top sort goes to the provider that takes one, and the one that has none declines it", () => {
  const input = { subreddit: "coffee", sort: "top", time: "week" };
  expect(
    asked("reddit.subreddit.posts", "scrapecreators", input).query,
  ).toMatchObject({ sort: "top", timeframe: "week" });
  expect(providerProblemsOf("reddit.subreddit.posts", "tikhub", input)).toEqual(
    ["time has no period for a top sort"],
  );
  expect(
    providerProblemsOf("reddit.subreddit.posts", "tikhub", {
      subreddit: "coffee",
      sort: "top",
    }),
  ).toEqual([]);
  // A provider answers with one page: asking for more than it holds is refused, not cut short.
  expect(
    capabilityProblemsOf("reddit.subreddit.posts", {
      subreddit: "coffee",
      limit: 26,
    }),
  ).not.toEqual([]);
});

// Scrape Creators searches indexed posts rather than X's native search timeline: it must decline
// queries with X operators (such as `from:` or `OR`) so fallback routes to native X providers
// (like JustOneAPI) instead of silently returning unrelated authors.
test("x.tweets.search declines X operators on scrapecreators while keeping plain queries eligible", () => {
  for (const query of [
    "from:poteto (delusional OR empirical)",
    "from:nasa since:2026-01-01",
    '"open source" -filter:replies',
    "openai -elon",
    "bun OR deno",
  ]) {
    expect(
      providerProblemsOf("x.tweets.search", "scrapecreators", {
        query,
        sort: "top",
      }),
    ).toEqual([
      "query searches indexed posts and does not support X search operators",
    ]);
    expect(
      providerProblemsOf("x.tweets.search", "justoneapi", {
        query,
        sort: "top",
      }),
    ).toEqual([]);
  }
  for (const query of ["open-source ai", "cat or dog", "@poteto"]) {
    expect(
      providerProblemsOf("x.tweets.search", "scrapecreators", {
        query,
        sort: "top",
      }),
    ).toEqual([]);
  }
});
