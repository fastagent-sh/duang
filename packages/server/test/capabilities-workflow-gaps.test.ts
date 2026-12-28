import { brightData } from "@duang-ai/providers/bright-data";
import { canopyapi } from "@duang-ai/providers/canopyapi";
import { dataforseo } from "@duang-ai/providers/dataforseo";
import { justoneapi } from "@duang-ai/providers/justoneapi";
import { rainforestapi } from "@duang-ai/providers/rainforestapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { serpapi } from "@duang-ai/providers/serpapi";
import { tikhub } from "@duang-ai/providers/tikhub";
import { expect, test } from "vitest";
import { given, recorded, shipping } from "./support/provider";

shipping(
  brightData,
  canopyapi,
  dataforseo,
  justoneapi,
  rainforestapi,
  scrapecreators,
  serpapi,
  tikhub,
);

// End-to-end operator workflow gap closures:
// 1. Amazon keyword discovery (dataforseo + serpapi)
// 2. App Store, Google Play, Google Maps & TikTok Shop reviews
// 3. Short-video & Meta video-ad spoken transcripts
// 4. Overseas creator email discovery + Douyin Xingtu & Xiaohongshu Pugongying commercial databases

test("amazon keyword discovery and app/maps/tiktok-shop reviews satisfy contracts", () => {
  for (const [provider, fixture] of [
    ["bright-data", "amazon-products-search-scrape"],
    ["canopyapi", "search"],
    ["dataforseo", "amazon-products"],
    ["rainforestapi", "search"],
    ["serpapi", "amazon-search"],
  ] as const) {
    const amz = given(
      "amazon.products.search",
      provider,
      { query: "wireless earbuds", country: "US", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(amz.kind, provider).toBe("succeeded");
    expect(amz.outputProblems, provider).toEqual([]);
    expect(
      (amz.output as { products: { asin: string }[] }).products.length,
      provider,
    ).toBeGreaterThan(0);
  }

  const iosRev = given(
    "apps.ios.reviews",
    "serpapi",
    { app_id: "1232780281", country: "US", limit: 3 },
    recorded("serpapi", "apple-reviews").answer,
  );
  expect(iosRev.kind).toBe("succeeded");
  expect(iosRev.outputProblems).toEqual([]);
  expect((iosRev.output as { reviews: { id: string }[] }).reviews[0]?.id).toBe(
    "14808293666",
  );

  const andRev = given(
    "apps.android.reviews",
    "serpapi",
    { app_id: "notion.id", limit: 3 },
    recorded("serpapi", "google-play-reviews").answer,
  );
  expect(andRev.kind).toBe("succeeded");
  expect(andRev.outputProblems).toEqual([]);
  expect(
    (andRev.output as { reviews: { rating?: number }[] }).reviews[0]?.rating,
  ).toBe(4);

  const mapsRev = given(
    "google.maps.reviews",
    "serpapi",
    { place_id: "0x88dd39e0efed696d:0xcdbff3b1de2f3e36", limit: 3 },
    recorded("serpapi", "google-maps-reviews").answer,
  );
  expect(mapsRev.kind).toBe("succeeded");
  expect(mapsRev.outputProblems).toEqual([]);
  expect(mapsRev.output).toMatchObject({
    place_title: "Sample text 10761",
    place_rating: 4.8,
  });

  const shopRev = given(
    "tiktok.shop.reviews",
    "scrapecreators",
    { product_id: "900000000009965", region: "US", limit: 3 },
    recorded("scrapecreators", "tiktok-shop-product-reviews").answer,
  );
  expect(shopRev.kind).toBe("succeeded");
  expect(shopRev.outputProblems).toEqual([]);
  expect(
    (shopRev.output as { reviews: { verified_purchase?: boolean }[] })
      .reviews[0]?.verified_purchase,
  ).toBe(true);
});

test("short-video and video-ad transcripts plus overseas creator emails satisfy contracts", () => {
  const ttTr = given(
    "tiktok.video.transcript",
    "scrapecreators",
    { url: "https://www.tiktok.com/@sample4618/video/900000000004614" },
    recorded("scrapecreators", "tiktok-video-transcript").answer,
  );
  expect(ttTr.kind).toBe("succeeded");
  expect(ttTr.outputProblems).toEqual([]);
  expect((ttTr.output as { text: string }).text.length).toBeGreaterThan(0);

  const igTr = given(
    "instagram.post.transcript",
    "scrapecreators",
    { url: "https://www.instagram.com/reel/sample08386/" },
    recorded("scrapecreators", "instagram-media-transcript").answer,
  );
  expect(igTr.kind).toBe("succeeded");
  expect(igTr.outputProblems).toEqual([]);
  expect((igTr.output as { text: string }).text).toContain("Sample text");

  const adTr = given(
    "ads.meta.transcript",
    "scrapecreators",
    { ad_id: "900000000008746" },
    recorded("scrapecreators", "meta-ad-transcript").answer,
  );
  expect(adTr.kind).toBe("succeeded");
  expect(adTr.outputProblems).toEqual([]);
  expect((adTr.output as { text: string }).text).toContain("Sample text 8747");

  const email = given(
    "creators.email.find",
    "scrapecreators",
    { platform: "youtube", handle: "sample5655" },
    recorded("scrapecreators", "find-creator-emails").answer,
  );
  expect(email.kind).toBe("succeeded");
  expect(email.outputProblems).toEqual([]);
  expect(
    (email.output as { emails: { email: string }[] }).emails[0]?.email,
  ).toBe("jane.doe@example.com");
});

test("douyin xingtu and xiaohongshu pugongying commercial creator capabilities satisfy contracts", () => {
  for (const [provider, fixture] of [
    ["tikhub", "douyin-xingtu-search-kol-v2"],
    ["justoneapi", "douyin-xingtu-search-v1"],
  ] as const) {
    const res = given(
      "douyin.creators.commercial",
      provider,
      { query: "科技", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(res.kind, provider).toBe("succeeded");
    expect(res.outputProblems, provider).toEqual([]);
    expect(
      (res.output as { creators: { kol_id: string }[] }).creators[0]?.kol_id,
      provider,
    ).toBe("9000000000000000101");
  }

  for (const [provider, fixture] of [
    ["tikhub", "douyin-xingtu-kol-audience-portrait-v1"],
    ["justoneapi", "douyin-xingtu-audience-v1"],
  ] as const) {
    const res = given(
      "douyin.creator.audience",
      provider,
      { kol_id: "9000000000000000101" },
      recorded(provider, fixture).answer,
    );
    expect(res.kind, provider).toBe("succeeded");
    expect(res.outputProblems, provider).toEqual([]);
    expect(
      (res.output as { dimensions: { dimension: string }[] }).dimensions.length,
      provider,
    ).toBeGreaterThan(0);
  }

  for (const [provider, fixture] of [
    ["tikhub", "xhs-pgy-blogger-list"],
    ["justoneapi", "xhs-pgy-blogger-list-v1"],
  ] as const) {
    const res = given(
      "xiaohongshu.creators.commercial",
      provider,
      { query: "咖啡", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(res.kind, provider).toBe("succeeded");
    expect(res.outputProblems, provider).toEqual([]);
    expect(
      (res.output as { creators: { user_id: string }[] }).creators.length,
      provider,
    ).toBeGreaterThan(0);
  }

  for (const [provider, fixture] of [
    ["tikhub", "xhs-pgy-blogger-detail"],
    ["justoneapi", "xhs-pgy-blogger-detail-v1"],
  ] as const) {
    const res = given(
      "xiaohongshu.creator.commercial",
      provider,
      { user_id: "sample0005295" },
      recorded(provider, fixture).answer,
    );
    expect(res.kind, provider).toBe("succeeded");
    expect(res.outputProblems, provider).toEqual([]);
    expect(res.output, provider).toMatchObject({
      user_id: "sample0005295",
      picture_price_cny: 2500,
      video_price_cny: 5000,
    });
  }

  const pgyFans = given(
    "xiaohongshu.creator.audience",
    "justoneapi",
    { user_id: "sample0005295" },
    recorded("justoneapi", "xhs-pgy-fans-profile-v1").answer,
  );
  expect(pgyFans.kind).toBe("succeeded");
  expect(pgyFans.outputProblems).toEqual([]);
  expect(
    (pgyFans.output as { female_ratio?: number }).female_ratio,
  ).toBeGreaterThan(0.9);
});
