import { brightData } from "@duang-ai/providers/bright-data";
import { canopyapi } from "@duang-ai/providers/canopyapi";
import { dataforseo } from "@duang-ai/providers/dataforseo";
import { justoneapi } from "@duang-ai/providers/justoneapi";
import { rainforestapi } from "@duang-ai/providers/rainforestapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { serpapi } from "@duang-ai/providers/serpapi";
import { expect, test } from "vitest";
import { asked, given, recorded, shipping } from "./support/provider";

shipping(
  brightData,
  canopyapi,
  dataforseo,
  justoneapi,
  rainforestapi,
  scrapecreators,
  serpapi,
);

// Growth intelligence: domain traffic, SEO competitors, ranked keywords, backlink anchors,
// Lighthouse audits, Google Ads Transparency, iOS/Android App Stores, Amazon, TikTok Shop, 1688,
// GitHub Trending, Spotify, and dual-provider technographics & Google Trends.

test("dataforseo domain traffic, SEO, lighthouse, technographics, trends, and app stores satisfy contracts", () => {
  const traffic = given(
    "seo.domain.traffic",
    "dataforseo",
    { domain: "dataforseo.com" },
    recorded("dataforseo", "domain-rank-overview").answer,
  );
  expect(traffic.kind).toBe("succeeded");
  expect(traffic.outputProblems).toEqual([]);
  expect(traffic.output).toMatchObject({
    domain: "Sample text 1266",
    organic_keywords: 8401,
  });

  const compBuilt = asked("seo.domain.competitors", "dataforseo", {
    domain: "stripe.com",
    limit: 3,
  });
  expect(compBuilt.body).toEqual([
    {
      target: "stripe.com",
      location_code: 2840,
      language_code: "en",
      limit: 3,
      exclude_top_domains: true,
    },
  ]);
  const compAllBuilt = asked("seo.domain.competitors", "dataforseo", {
    domain: "stripe.com",
    limit: 3,
    exclude_top_domains: false,
  });
  expect(compAllBuilt.body).toEqual([
    {
      target: "stripe.com",
      location_code: 2840,
      language_code: "en",
      limit: 3,
      exclude_top_domains: false,
    },
  ]);

  const comp = given(
    "seo.domain.competitors",
    "dataforseo",
    { domain: "stripe.com", limit: 3 },
    recorded("dataforseo", "competitors-domain").answer,
  );
  expect(comp.kind).toBe("succeeded");
  expect(comp.outputProblems).toEqual([]);
  const compDomains = (
    comp.output as { competitors: { domain: string }[] }
  ).competitors.map((c) => c.domain);
  expect(compDomains.length).toBeGreaterThan(0);
  expect(compDomains).not.toContain("stripe.com");

  const kw = given(
    "seo.domain.keywords",
    "dataforseo",
    { domain: "dataforseo.com", limit: 3 },
    recorded("dataforseo", "ranked-keywords").answer,
  );
  expect(kw.kind).toBe("succeeded");
  expect(kw.outputProblems).toEqual([]);
  expect(
    (kw.output as { keywords: { keyword: string }[] }).keywords[0]?.keyword,
  ).toBe("Sample text 1389");

  const anchors = given(
    "seo.backlinks.anchors",
    "dataforseo",
    { target: "dataforseo.com", limit: 3 },
    recorded("dataforseo", "backlinks-anchors").answer,
  );
  expect(anchors.kind).toBe("succeeded");
  expect(anchors.outputProblems).toEqual([]);
  expect(
    (anchors.output as { anchors: { anchor: string }[] }).anchors.length,
  ).toBeGreaterThan(0);

  const lh = given(
    "web.page.lighthouse",
    "dataforseo",
    { url: "https://example.com" },
    recorded("dataforseo", "on-page-lighthouse").answer,
  );
  expect(lh.kind).toBe("succeeded");
  expect(lh.outputProblems).toEqual([]);
  expect(lh.output).toMatchObject({
    performance: 100,
    accessibility: 96,
    seo: 80,
  });

  const tech = given(
    "companies.technographics",
    "dataforseo",
    { domain: "dataforseo.com", limit: 10 },
    recorded("dataforseo", "domain-technologies").answer,
  );
  expect(tech.kind).toBe("succeeded");
  expect(tech.outputProblems).toEqual([]);
  expect(
    (tech.output as { technologies: { name: string }[] }).technologies.some(
      (t) => t.name === "Sample text 1294",
    ),
  ).toBe(true);

  const trends = given(
    "google.trends.interest",
    "dataforseo",
    { query: "coffee", country: "US" },
    recorded("dataforseo", "trends-explore").answer,
  );
  expect(trends.kind).toBe("succeeded");
  expect(trends.outputProblems).toEqual([]);
  expect(
    (trends.output as { points: { value: number }[] }).points[0]?.value,
  ).toBe(70);

  const ios = given(
    "apps.ios.search",
    "dataforseo",
    { query: "notion", limit: 3 },
    recorded("dataforseo", "app-apple-search").answer,
  );
  expect(ios.kind).toBe("succeeded");
  expect(ios.outputProblems).toEqual([]);
  expect((ios.output as { apps: { app_id: string }[] }).apps[0]?.app_id).toBe(
    "1232780281",
  );

  const android = given(
    "apps.android.search",
    "dataforseo",
    { query: "notion", limit: 3 },
    recorded("dataforseo", "app-google-search").answer,
  );
  expect(android.kind).toBe("succeeded");
  expect(android.outputProblems).toEqual([]);
  expect(
    (android.output as { apps: { app_id: string }[] }).apps[0]?.app_id,
  ).toBe("notion.id");
});

test("google ads, amazon, tiktok shop, 1688, github trending, and spotify capabilities satisfy contracts", () => {
  const gAds = given(
    "ads.google.search",
    "scrapecreators",
    { domain: "stripe.com", limit: 3 },
    recorded("scrapecreators", "google-company-ads").answer,
  );
  expect(gAds.kind).toBe("succeeded");
  expect(gAds.outputProblems).toEqual([]);
  expect(
    (gAds.output as { ads: { advertiser?: string }[] }).ads[0]?.advertiser,
  ).toBe("Sample text 8373");

  const amz = given(
    "amazon.product.get",
    "justoneapi",
    { asin: "B0BSHF7WHW", country: "US" },
    recorded("justoneapi", "amazon-get-product-detail-v1").answer,
  );
  expect(amz.kind).toBe("succeeded");
  expect(amz.outputProblems).toEqual([]);
  expect(amz.output).toMatchObject({
    asin: "B0BSHF7WHW",
    brand: "Sample text 2332",
  });

  const canopyAmz = given(
    "amazon.product.get",
    "canopyapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("canopyapi", "product").answer,
  );
  expect(canopyAmz.kind).toBe("succeeded");
  expect(canopyAmz.outputProblems).toEqual([]);
  expect(canopyAmz.output).toMatchObject({
    asin: "B073JYC4XM",
    brand: "SANDISK",
    price: 31.5,
    currency: "USD",
    rating: 4.7,
    ratings_count: 865048,
  });

  const canopyMiss = given(
    "amazon.product.get",
    "canopyapi",
    { asin: "B0ZZZZZZZZ", country: "US" },
    recorded("canopyapi", "product-not-found").answer,
  );
  expect(canopyMiss.kind).toBe("no_result");

  const dfsAmz = given(
    "amazon.product.get",
    "dataforseo",
    { asin: "B073JYC4XM", country: "US" },
    recorded("dataforseo", "amazon-asin").answer,
  );
  expect(dfsAmz.kind).toBe("succeeded");
  expect(dfsAmz.outputProblems).toEqual([]);
  expect(dfsAmz.output).toMatchObject({
    asin: "B073JYC4XM",
    brand: "Sample text 565",
    price: 31.5,
    currency: "USD",
    rating: 4.7,
    ratings_count: 865048,
  });

  const bdAmz = given(
    "amazon.product.get",
    "bright-data",
    { asin: "B073JYC4XM", country: "US" },
    recorded("bright-data", "amazon-products-scrape").answer,
  );
  expect(bdAmz.kind).toBe("succeeded");
  expect(bdAmz.outputProblems).toEqual([]);
  expect(bdAmz.output).toMatchObject({
    asin: "B073JYC4XM",
    brand: "SANDISK",
    price: 31.5,
    currency: "USD",
    rating: 4.7,
    ratings_count: 865048,
  });

  const amzRev = given(
    "amazon.product.reviews",
    "justoneapi",
    { asin: "B0BSHF7WHW", country: "US", limit: 3 },
    recorded("justoneapi", "amazon-get-product-top-reviews-v1").answer,
  );
  expect(amzRev.kind).toBe("succeeded");
  expect(amzRev.outputProblems).toEqual([]);
  expect((amzRev.output as { reviews: { id: string }[] }).reviews[0]?.id).toBe(
    "sample-review",
  );

  for (const [provider, fixture] of [
    ["dataforseo", "amazon-sellers"],
    ["canopyapi", "offers"],
  ] as const) {
    const offers = given(
      "amazon.product.offers",
      provider,
      { asin: "B073JYC4XM", country: "US", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(offers.kind, provider).toBe("succeeded");
    expect(offers.outputProblems, provider).toEqual([]);
    expect(offers.output, provider).toMatchObject({
      asin: "B073JYC4XM",
      offers: [
        {
          seller_name: "Sample text 198",
          seller_id: "A35BKAA6VXTYCT",
          price: 31.5,
          currency: "USD",
          condition: "New",
          is_fba: true,
          is_buy_box: true,
        },
        expect.objectContaining({
          seller_name: "Sample text 239",
          seller_id: "A2NDNAPHQ3UDKH",
          price: 34.49,
        }),
        expect.objectContaining({
          seller_name: "Sample text 198",
          price: 38.99,
        }),
      ],
    });
  }

  for (const [provider, fixture] of [
    ["canopyapi", "seller"],
    ["bright-data", "amazon-sellers-scrape"],
  ] as const) {
    const seller = given(
      "amazon.seller.get",
      provider,
      { seller_id: "A35BKAA6VXTYCT", country: "US" },
      recorded(provider, fixture).answer,
    );
    expect(seller.kind, provider).toBe("succeeded");
    expect(seller.outputProblems, provider).toEqual([]);
    expect(seller.output, provider).toMatchObject({
      seller_id: "A35BKAA6VXTYCT",
      name: "Sample text 198",
      url: "https://www.amazon.com/sp?seller=A35BKAA6VXTYCT",
      phone: "+15550100000",
    });
  }

  const canopyAuto = given(
    "amazon.autocomplete.suggest",
    "canopyapi",
    { query: "wireless", country: "US" },
    recorded("canopyapi", "autocomplete").answer,
  );
  expect(canopyAuto.kind).toBe("succeeded");
  expect(canopyAuto.outputProblems).toEqual([]);
  expect(
    (canopyAuto.output as { suggestions: string[] }).suggestions,
  ).toContain("Sample text 462");

  const serpAuto = given(
    "amazon.autocomplete.suggest",
    "serpapi",
    { query: "coffee", country: "US" },
    recorded("serpapi", "amazon-autocomplete").answer,
  );
  expect(serpAuto.kind).toBe("succeeded");
  expect(serpAuto.outputProblems).toEqual([]);
  expect((serpAuto.output as { suggestions: string[] }).suggestions).toEqual([
    "Sample text 5167",
    "Sample text 1568",
    "Sample text 10499",
  ]);

  for (const [provider, fixture] of [
    ["canopyapi", "bestsellers"],
    ["justoneapi", "amazon-get-best-sellers-v1"],
  ] as const) {
    const bs = given(
      "amazon.bestsellers.list",
      provider,
      { category: "electronics", country: "US", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(bs.kind, provider).toBe("succeeded");
    expect(bs.outputProblems, provider).toEqual([]);
    expect(
      (bs.output as { products: { rank?: number; asin: string }[] })
        .products[0],
      provider,
    ).toMatchObject({ rank: 1, asin: "B08JHCVHTY" });
  }

  const amzCat = given(
    "amazon.category.products",
    "justoneapi",
    { category_id: "172282", country: "US", limit: 3 },
    recorded("justoneapi", "amazon-get-category-products-v1").answer,
  );
  expect(amzCat.kind).toBe("succeeded");
  expect(amzCat.outputProblems).toEqual([]);
  expect(
    (amzCat.output as { products: { asin: string }[] }).products[0]?.asin,
  ).toBe("B0FQFB8FMG");

  const amzDeals = given(
    "amazon.deals.list",
    "canopyapi",
    { country: "US", limit: 3 },
    recorded("canopyapi", "deals").answer,
  );
  expect(amzDeals.kind).toBe("succeeded");
  expect(amzDeals.outputProblems).toEqual([]);
  expect(
    (amzDeals.output as { deals: { asin: string; percent_off?: number }[] })
      .deals[0],
  ).toMatchObject({ asin: "B0HGHB3V16", percent_off: 9 });

  const amzSales = given(
    "amazon.product.sales",
    "canopyapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("canopyapi", "sales").answer,
  );
  expect(amzSales.kind).toBe("succeeded");
  expect(amzSales.outputProblems).toEqual([]);
  expect(amzSales.output).toEqual({
    asin: "B073JYC4XM",
    weekly_units: 32,
    monthly_units: 140,
    annual_units: 1680,
  });

  const amzStock = given(
    "amazon.product.stock",
    "canopyapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("canopyapi", "stock").answer,
  );
  expect(amzStock.kind).toBe("succeeded");
  expect(amzStock.outputProblems).toEqual([]);
  expect(amzStock.output).toMatchObject({
    asin: "B073JYC4XM",
    in_stock: true,
    stock_level: 383,
  });

  const amzVar = given(
    "amazon.product.variants",
    "canopyapi",
    { asin: "B073JYC4XM", country: "US", limit: 3 },
    recorded("canopyapi", "variants").answer,
  );
  expect(amzVar.kind).toBe("succeeded");
  expect(amzVar.outputProblems).toEqual([]);
  expect(
    (amzVar.output as { variants: { asin: string; label: string }[] })
      .variants[0],
  ).toMatchObject({ asin: "B073JWXGNT", label: "Sample text 211" });

  const amzGtin = given(
    "amazon.product.gtin",
    "canopyapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("canopyapi", "gtin").answer,
  );
  expect(amzGtin.kind).toBe("succeeded");
  expect(amzGtin.outputProblems).toEqual([]);
  expect(amzGtin.output).toEqual({
    asin: "B073JYC4XM",
    gtin: "708557124442",
  });

  // Rainforest API serves 11 Amazon capabilities (6 recorded here + search in workflow-gaps + 4 below).
  const rfProduct = given(
    "amazon.product.get",
    "rainforestapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("rainforestapi", "product").answer,
  );
  expect(rfProduct.kind).toBe("succeeded");
  expect(rfProduct.outputProblems).toEqual([]);
  expect(rfProduct.output).toMatchObject({
    asin: "B073JYC4XM",
    brand: "SANDISK",
    price: 31.5,
    currency: "USD",
    rating: 4.7,
    ratings_count: 865041,
  });

  const rfOffers = given(
    "amazon.product.offers",
    "rainforestapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("rainforestapi", "offers").answer,
  );
  expect(rfOffers.kind).toBe("succeeded");
  expect(rfOffers.outputProblems).toEqual([]);
  expect(rfOffers.output).toMatchObject({
    asin: "B073JYC4XM",
    offers: [
      {
        seller_name: "Sample text 198",
        seller_id: "A35BKAA6VXTYCT",
        price: 31.5,
        currency: "USD",
        shipping_price: 0,
        condition: "New",
        is_fba: true,
        is_prime: true,
        is_buy_box: true,
      },
    ],
  });

  const rfOffersMiss = given(
    "amazon.product.offers",
    "rainforestapi",
    { asin: "B0ZZZZZZZZ", country: "US" },
    recorded("rainforestapi", "offers-not-found").answer,
  );
  expect(rfOffersMiss.kind).toBe("no_result");

  const rfBest = given(
    "amazon.bestsellers.list",
    "rainforestapi",
    { category: "appliances", country: "US" },
    recorded("rainforestapi", "bestsellers").answer,
  );
  expect(rfBest.kind).toBe("succeeded");
  expect(rfBest.outputProblems).toEqual([]);
  expect(
    (rfBest.output as { products: { rank?: number; asin: string }[] })
      .products[0],
  ).toMatchObject({ rank: 1, asin: "B0882ZJ48W" });

  const rfAuto = given(
    "amazon.autocomplete.suggest",
    "rainforestapi",
    { query: "memory cards", country: "US" },
    recorded("rainforestapi", "autocomplete").answer,
  );
  expect(rfAuto.kind).toBe("succeeded");
  expect(rfAuto.outputProblems).toEqual([]);
  expect((rfAuto.output as { suggestions: string[] }).suggestions).toContain(
    "Sample text 7581",
  );

  const rfStock = given(
    "amazon.product.stock",
    "rainforestapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("rainforestapi", "stock-estimation").answer,
  );
  expect(rfStock.kind).toBe("succeeded");
  expect(rfStock.outputProblems).toEqual([]);
  expect(rfStock.output).toMatchObject({
    asin: "B073JYC4XM",
    in_stock: true,
    stock_level: 383,
  });

  const rfGtin = given(
    "amazon.product.gtin",
    "rainforestapi",
    { asin: "B073JYC4XM", country: "US" },
    recorded("rainforestapi", "asin-to-gtin").answer,
  );
  expect(rfGtin.kind).toBe("succeeded");
  expect(rfGtin.outputProblems).toEqual([]);
  expect(rfGtin.output).toEqual({
    asin: "B073JYC4XM",
    gtin: "708557124442",
  });

  const rfCat = given(
    "amazon.category.products",
    "rainforestapi",
    { category_id: "516866", country: "US" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        request_info: { success: true },
        category_results: [
          {
            asin: "B073JYC4XM",
            title: "SanDisk 128GB",
            link: "https://www.amazon.com/dp/sample0205",
            price: { value: 31.5, currency: "USD" },
            rating: 4.7,
            ratings_total: 865041,
            bestseller: { category: "Memory Cards" },
            image: "https://m.media-amazon.com/images/I/example.jpg",
          },
        ],
      },
    },
  );
  expect(rfCat.kind).toBe("succeeded");
  expect(rfCat.outputProblems).toEqual([]);
  expect(rfCat.output).toMatchObject({
    products: [{ asin: "B073JYC4XM", is_best_seller: true, price: 31.5 }],
  });

  const rfDeals = given(
    "amazon.deals.list",
    "rainforestapi",
    { country: "US" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        request_info: { success: true },
        deals_results: [
          {
            asin: "B073JYC4XM",
            title: "SanDisk 128GB",
            link: "https://www.amazon.com/dp/sample0205",
            deal_price: { value: 24.99, currency: "USD" },
            list_price: { value: 31.5, currency: "USD" },
            percent_off: 21,
            deal_type: "LIGHTNING_DEAL",
            is_lightning_deal: true,
            deal_badge: "Limited Time Deal",
          },
        ],
      },
    },
  );
  expect(rfDeals.kind).toBe("succeeded");
  expect(rfDeals.outputProblems).toEqual([]);
  expect(rfDeals.output).toMatchObject({
    deals: [
      {
        asin: "B073JYC4XM",
        price: 24.99,
        list_price: 31.5,
        percent_off: 21,
        is_lightning: true,
        badge: "Limited Time Deal",
      },
    ],
  });

  const rfSeller = given(
    "amazon.seller.get",
    "rainforestapi",
    { seller_id: "A35BKAA6VXTYCT", country: "US" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        request_info: { success: true },
        seller_details: {
          name: "First Choice Online",
          store_link: "https://www.amazon.com/sp?seller=A35BKAA6VXTYCT",
          rating: 4.9,
          ratings_total: 68310,
          ratings_total_percentage: 96,
          phone: "+15550100000",
          business_name: "First Choice LLC",
        },
      },
    },
  );
  expect(rfSeller.kind).toBe("succeeded");
  expect(rfSeller.outputProblems).toEqual([]);
  expect(rfSeller.output).toMatchObject({
    seller_id: "A35BKAA6VXTYCT",
    name: "First Choice Online",
    positive_percentage: 96,
    phone: "+15550100000",
  });

  const rfReviews = given(
    "amazon.product.reviews",
    "rainforestapi",
    { asin: "B073JYC4XM", country: "US" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        request_info: { success: true },
        reviews: [
          {
            id: "R1234567890",
            title: "Works great",
            body: "Fast and reliable card.",
            rating: 5,
            profile: { name: "Alex" },
            date: { raw: "Reviewed in the United States on January 1, 2026" },
            verified_purchase: true,
          },
        ],
      },
    },
  );
  expect(rfReviews.kind).toBe("succeeded");
  expect(rfReviews.outputProblems).toEqual([]);
  expect(rfReviews.output).toMatchObject({
    reviews: [
      {
        id: "R1234567890",
        title: "Works great",
        text: "Fast and reliable card.",
        rating: 5,
        author: "Alex",
        verified_purchase: true,
      },
    ],
  });

  const amzVol = given(
    "amazon.keywords.volume",
    "dataforseo",
    { keywords: ["wireless earbuds", "microsd card"], country: "US" },
    recorded("dataforseo", "amazon-search-volume").answer,
  );
  expect(amzVol.kind).toBe("succeeded");
  expect(amzVol.outputProblems).toEqual([]);
  expect(
    (
      amzVol.output as {
        keywords: { keyword: string; search_volume?: number }[];
      }
    ).keywords,
  ).toContainEqual({ keyword: "Sample text 265", search_volume: 43309 });

  const amzIdeas = given(
    "amazon.keywords.ideas",
    "dataforseo",
    { keyword: "wireless earbuds", country: "US", limit: 3 },
    recorded("dataforseo", "amazon-related-keywords").answer,
  );
  expect(amzIdeas.kind).toBe("succeeded");
  expect(amzIdeas.outputProblems).toEqual([]);
  expect(
    (
      amzIdeas.output as {
        keywords: { keyword: string; search_volume?: number }[];
      }
    ).keywords[0],
  ).toMatchObject({ keyword: "Sample text 1136", search_volume: 179819 });

  const amzKw = given(
    "amazon.product.keywords",
    "dataforseo",
    { asin: "B073JYC4XM", country: "US", limit: 3 },
    recorded("dataforseo", "amazon-ranked-keywords").answer,
  );
  expect(amzKw.kind).toBe("succeeded");
  expect(amzKw.outputProblems).toEqual([]);
  expect(
    (amzKw.output as { keywords: { keyword: string; position?: number }[] })
      .keywords[0],
  ).toMatchObject({ keyword: "Sample text 1112", position: 3 });

  const amzComp = given(
    "amazon.product.competitors",
    "dataforseo",
    { asin: "B073JYC4XM", country: "US", limit: 3 },
    recorded("dataforseo", "amazon-product-competitors").answer,
  );
  expect(amzComp.kind).toBe("succeeded");
  expect(amzComp.outputProblems).toEqual([]);
  const competitors = (
    amzComp.output as {
      competitors: { asin: string; intersections?: number }[];
    }
  ).competitors;
  expect(competitors.some((c) => c.asin === "B073JYC4XM")).toBe(false);
  expect(competitors[0]).toMatchObject({
    asin: "B0G8L1RNPF",
    intersections: 35,
  });

  for (const [provider, fixture] of [
    ["scrapecreators", "tiktok-shop-search"],
    ["justoneapi", "tiktok-shop-search-products-v1"],
  ] as const) {
    const shop = given(
      "tiktok.shop.search",
      provider,
      { query: "coffee", region: "US", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(shop.kind, provider).toBe("succeeded");
    expect(shop.outputProblems, provider).toEqual([]);
    expect(
      (shop.output as { products: { id: string }[] }).products.length,
      provider,
    ).toBeGreaterThan(0);
  }

  const p1688 = given(
    "alibaba1688.products.search",
    "justoneapi",
    { query: "咖啡机", limit: 3 },
    recorded("justoneapi", "1688-search-item-list-v2").answer,
  );
  expect(p1688.kind).toBe("succeeded");
  expect(p1688.outputProblems).toEqual([]);
  expect(
    (p1688.output as { products: { is_factory?: boolean }[] }).products[0]
      ?.is_factory,
  ).toBe(true);

  const gh = given(
    "github.trending.list",
    "scrapecreators",
    { limit: 3 },
    recorded("scrapecreators", "github-trending-repositories").answer,
  );
  expect(gh.kind).toBe("succeeded");
  expect(gh.outputProblems).toEqual([]);
  expect(
    (gh.output as { repositories: { rank?: number }[] }).repositories[0]?.rank,
  ).toBe(1);

  const spotify = given(
    "spotify.tracks.search",
    "scrapecreators",
    { query: "lofi", limit: 3 },
    recorded("scrapecreators", "spotify-search").answer,
  );
  expect(spotify.kind).toBe("succeeded");
  expect(spotify.outputProblems).toEqual([]);
  expect((spotify.output as { tracks: { id: string }[] }).tracks[0]?.id).toBe(
    "sample0000000000009092",
  );
});
