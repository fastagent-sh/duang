import { justoneapi } from "@duang-ai/providers/justoneapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { tikhub } from "@duang-ai/providers/tikhub";
import { expect, test } from "vitest";
import {
  given,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(justoneapi, scrapecreators, tikhub);

// What the cross-platform social capabilities give from recorded responses across Scrape Creators,
// Just One API, and TikHub.

test("tiktok.user.profile returns consistent profile fields across Scrape Creators, TikHub, and Just One API", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "tiktok-profile"],
    ["tikhub", "tiktok-web-fetch-user-profile"],
    ["justoneapi", "tiktok-get-user-detail-v1"],
  ] as const) {
    const result = given(
      "tiktok.user.profile",
      provider,
      { username: "@tiktok" },
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    expect(result.output, provider).toMatchObject({
      username: "sample4618",
      name: "Sample text 4653",
      verified: true,
    });
    expect(
      (result.output as { followers: number }).followers,
      provider,
    ).toBeGreaterThan(90_000_000);
  }
});

test("tiktok.videos.search and tiktok.user.videos return video items with counts", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "tiktok-search-keyword"],
    ["justoneapi", "tiktok-search-post-v1"],
  ] as const) {
    const result = given(
      "tiktok.videos.search",
      provider,
      { query: "coffee", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    const videos = (
      result.output as { videos: { id: string; likes?: number }[] }
    ).videos;
    expect(videos.length, provider).toBeGreaterThan(0);
    expect(typeof videos[0]?.likes, provider).toBe("number");
  }

  const userVideos = given(
    "tiktok.user.videos",
    "scrapecreators",
    { username: "tiktok", limit: 2 },
    recorded("scrapecreators", "tiktok-profile-videos").answer,
  );
  expect(userVideos.kind).toBe("succeeded");
  expect(userVideos.outputProblems).toEqual([]);
  expect(
    (userVideos.output as { videos: unknown[] }).videos.length,
  ).toBeGreaterThan(0);
});

test("youtube capabilities return channel profiles, search results, and plain-text transcripts", () => {
  const channel = given(
    "youtube.channel.profile",
    "scrapecreators",
    { handle: "@janedoe" },
    recorded("scrapecreators", "youtube-channel").answer,
  );
  expect(channel.kind).toBe("succeeded");
  expect(channel.outputProblems).toEqual([]);
  expect(channel.output).toMatchObject({
    name: "Sample text 10248",
    verified: true,
  });

  for (const [provider, fixture] of [
    ["scrapecreators", "youtube-search"],
    ["justoneapi", "youtube-search-v1"],
  ] as const) {
    const search = given(
      "youtube.videos.search",
      provider,
      { query: "cloudflare workers", limit: 2 },
      recorded(provider, fixture).answer,
    );
    expect(search.kind, provider).toBe("succeeded");
    expect(search.outputProblems, provider).toEqual([]);
    expect(
      (search.output as { videos: { id: string; title: string }[] }).videos[0],
      provider,
    ).toMatchObject({
      id: "sample05688",
      title: "Sample text 5764",
    });
  }

  for (const [provider, fixture] of [
    ["scrapecreators", "youtube-video-transcript"],
    ["justoneapi", "youtube-get-video-captions-v1"],
  ] as const) {
    const transcript = given(
      "youtube.video.transcript",
      provider,
      { url: "https://www.youtube.com/watch?v=sample05688", language: "en" },
      recorded(provider, fixture).answer,
    );
    expect(transcript.kind, provider).toBe("succeeded");
    expect(transcript.outputProblems, provider).toEqual([]);
    const text = (transcript.output as { text: string }).text;
    expect(text, provider).toContain("Sample");
    expect(text, provider).not.toContain("-->");
  }

  expect(
    providerProblemsOf("youtube.video.transcript", "justoneapi", {
      url: "https://example.com/not-youtube",
    }),
  ).not.toEqual([]);
});

test("instagram.user.profile returns consistent profile metadata across Scrape Creators and Just One API", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "instagram-profile"],
    ["justoneapi", "instagram-get-user-detail-v1"],
  ] as const) {
    const result = given(
      "instagram.user.profile",
      provider,
      { username: "@instagram" },
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    expect(result.output, provider).toMatchObject({
      username: "sample316",
      name: "Sample text 317",
      verified: true,
    });
  }
});

test("reddit.posts.search returns matching posts across Scrape Creators and Just One API", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "reddit-search"],
    ["justoneapi", "reddit-search-v1"],
  ] as const) {
    const result = given(
      "reddit.posts.search",
      provider,
      { query: "cloudflare", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    expect(
      (result.output as { posts: { id: string; subreddit?: string }[] })
        .posts[0],
      provider,
    ).toMatchObject({
      id: "sample4469",
      subreddit: "CloudFlare",
    });
  }
});

test("linkedin.person.profile, Just One API X search, and Amazon product search satisfy contracts", () => {
  const li = given(
    "linkedin.person.profile",
    "scrapecreators",
    { url: "https://www.linkedin.com/in/sample004386" },
    recorded("scrapecreators", "linkedin-profile").answer,
  );
  expect(li.kind).toBe("succeeded");
  expect(li.outputProblems).toEqual([]);
  expect(li.output).toMatchObject({
    name: "Sample text 4387",
    company: "Sample text 4439",
  });

  const tweets = given(
    "x.tweets.search",
    "justoneapi",
    { query: "nasa", sort: "latest", limit: 3 },
    recorded("justoneapi", "twitter-search-v1").answer,
  );
  expect(tweets.kind).toBe("succeeded");
  expect(tweets.outputProblems).toEqual([]);
  expect(
    (tweets.output as { tweets: unknown[] }).tweets.length,
  ).toBeGreaterThan(0);

  const products = given(
    "amazon.products.search",
    "justoneapi",
    { query: "laptop", limit: 3 },
    recorded("justoneapi", "amazon-search-products-v1").answer,
  );
  expect(products.kind).toBe("succeeded");
  expect(products.outputProblems).toEqual([]);
  expect(
    (products.output as { products: { asin?: string; price?: number }[] })
      .products[0],
  ).toMatchObject({ price: 399.99 });
});
