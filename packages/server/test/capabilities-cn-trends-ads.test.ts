import { justoneapi } from "@duang-ai/providers/justoneapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { serpapi } from "@duang-ai/providers/serpapi";
import { tikhub } from "@duang-ai/providers/tikhub";
import { expect, test } from "vitest";
import { given, recorded, shipping } from "./support/provider";

shipping(justoneapi, scrapecreators, serpapi, tikhub);

// What Chinese social/e-commerce, Google Trends, and Ad Library capabilities give from recorded
// provider fixtures across Just One API, TikHub, Scrape Creators, and SerpApi.

test("douyin capabilities return search results, multi-provider video details, and trending videos", () => {
  const search = given(
    "douyin.videos.search",
    "justoneapi",
    { query: "咖啡", limit: 3 },
    recorded("justoneapi", "douyin-search-video-v4").answer,
  );
  expect(search.kind).toBe("succeeded");
  expect(search.outputProblems).toEqual([]);
  expect(
    (search.output as { videos: { id: string; likes?: number }[] }).videos[0],
  ).toMatchObject({ id: "900000000003391" });

  for (const [provider, fixture] of [
    ["tikhub", "douyin-web-fetch-one-video"],
    ["justoneapi", "douyin-get-video-detail-v2"],
  ] as const) {
    const detail = given(
      "douyin.video.get",
      provider,
      { video_id: "900000000003212" },
      recorded(provider, fixture).answer,
    );
    expect(detail.kind, provider).toBe("succeeded");
    expect(detail.outputProblems, provider).toEqual([]);
    expect(detail.output, provider).toMatchObject({
      id: "900000000003212",
      author: "Sample text 2806",
    });
  }

  const hot = given(
    "douyin.trending.list",
    "justoneapi",
    { limit: 3 },
    recorded("justoneapi", "douyin-hot-search-v1").answer,
  );
  expect(hot.kind).toBe("succeeded");
  expect(hot.outputProblems).toEqual([]);
  expect((hot.output as { videos: unknown[] }).videos.length).toBeGreaterThan(
    0,
  );
});

test("xiaohongshu, bilibili, weibo, taobao, and jd capabilities satisfy contracts", () => {
  const xhs = given(
    "xiaohongshu.notes.search",
    "justoneapi",
    { query: "咖啡", limit: 3 },
    recorded("justoneapi", "xiaohongshu-search-note-v2").answer,
  );
  expect(xhs.kind).toBe("succeeded");
  expect(xhs.outputProblems).toEqual([]);
  expect(
    (xhs.output as { notes: { id: string; author?: string }[] }).notes[0],
  ).toMatchObject({
    id: "sample000000000000005390",
    author: "Sample text 5443",
  });

  const bili = given(
    "bilibili.video.get",
    "tikhub",
    { bvid: "BVsample2566" },
    recorded("tikhub", "bilibili-web-fetch-one-video").answer,
  );
  expect(bili.kind).toBe("succeeded");
  expect(bili.outputProblems).toEqual([]);
  expect(bili.output).toMatchObject({
    bvid: "BVsample2566",
    author: "Sample text 2448",
  });

  const weibo = given(
    "weibo.trending.list",
    "tikhub",
    { limit: 3 },
    recorded("tikhub", "weibo-app-fetch-hot-search").answer,
  );
  expect(weibo.kind).toBe("succeeded");
  expect(weibo.outputProblems).toEqual([]);
  expect(
    (weibo.output as { topics: { rank: number; title: string }[] }).topics[0]
      ?.rank,
  ).toBe(1);

  const taobao = given(
    "taobao.products.search",
    "justoneapi",
    { query: "phone", limit: 3 },
    recorded("justoneapi", "taobao-search-item-list-v1").answer,
  );
  expect(taobao.kind).toBe("succeeded");
  expect(taobao.outputProblems).toEqual([]);
  expect(
    (taobao.output as { products: { price_cny?: number }[] }).products[0]
      ?.price_cny,
  ).toBe(10999);

  const jd = given(
    "jd.products.search",
    "justoneapi",
    { query: "手机", limit: 3 },
    recorded("justoneapi", "jd-search-item-list-v1").answer,
  );
  expect(jd.kind).toBe("succeeded");
  expect(jd.outputProblems).toEqual([]);
  expect(
    (jd.output as { products: { price_cny?: number }[] }).products[0]
      ?.price_cny,
  ).toBe(3399);
});

test("google.trends.* and ads.* capabilities satisfy contracts", () => {
  const interest = given(
    "google.trends.interest",
    "serpapi",
    { query: "coffee" },
    recorded("serpapi", "trends-interest-over-time").answer,
  );
  expect(interest.kind).toBe("succeeded");
  expect(interest.outputProblems).toEqual([]);
  expect(
    (interest.output as { points: { value: number }[] }).points[0]?.value,
  ).toBe(71);

  const related = given(
    "google.trends.related",
    "serpapi",
    { query: "coffee" },
    recorded("serpapi", "trends-related-queries").answer,
  );
  expect(related.kind).toBe("succeeded");
  expect(related.outputProblems).toEqual([]);
  expect(
    (related.output as { rising: unknown[]; top: unknown[] }).rising.length,
  ).toBeGreaterThan(0);
  expect(
    (related.output as { rising: unknown[]; top: unknown[] }).top.length,
  ).toBeGreaterThan(0);

  const metaAds = given(
    "ads.meta.search",
    "scrapecreators",
    { query: "coffee", limit: 3 },
    recorded("scrapecreators", "facebook-ad-library-search-ads").answer,
  );
  expect(metaAds.kind).toBe("succeeded");
  expect(metaAds.outputProblems).toEqual([]);
  expect(
    (metaAds.output as { ads: { advertiser?: string; active?: boolean }[] })
      .ads[0],
  ).toMatchObject({ advertiser: "Sample text 8225", active: true });

  const tiktokAds = given(
    "ads.tiktok.search",
    "scrapecreators",
    { query: "coffee", limit: 3 },
    recorded("scrapecreators", "tiktok-ad-library-search").answer,
  );
  expect(tiktokAds.kind).toBe("succeeded");
  expect(tiktokAds.outputProblems).toEqual([]);
  expect(
    (tiktokAds.output as { ads: { advertiser?: string }[] }).ads[0],
  ).toMatchObject({ advertiser: "Sample text 9245" });
});
