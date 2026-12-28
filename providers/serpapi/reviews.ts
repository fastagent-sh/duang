import {
  at,
  Declined,
  decline,
  type Json,
  type OperationDefinition,
} from "@duang-ai/engine/definition";
import { entries, isoOf, listOf, num, textOf, wholeOf } from "../serve";
import { engineOperation } from "./engine";

const TEXT = { type: "string", minLength: 1 } as const;
const COUNTRY = { type: "string", minLength: 2, maxLength: 2 } as const;
const LANGUAGE = { type: "string", minLength: 2, maxLength: 5 } as const;

const AMAZON_DOMAINS: Readonly<Record<string, string>> = {
  US: "amazon.com",
  GB: "amazon.co.uk",
  UK: "amazon.co.uk",
  DE: "amazon.de",
  FR: "amazon.fr",
  JP: "amazon.co.jp",
  CA: "amazon.ca",
  AU: "amazon.com.au",
  IT: "amazon.it",
  ES: "amazon.es",
};

function amazonDomainOf(country: unknown): string | Declined {
  const code =
    typeof country === "string" && country.trim() !== ""
      ? country.trim().toUpperCase()
      : "US";
  const domain = AMAZON_DOMAINS[code];
  if (domain === undefined) {
    return decline(`does not cover Amazon marketplace ${code}`, "country");
  }
  return domain;
}

function amazonKeywordSuggestionsOf(body: Json): string[] {
  const raw = at(body, "suggestions");
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => at(item, "type") !== "WIDGET")
    .map((item) => textOf(at(item, "value")))
    .filter((value): value is string => value !== undefined);
}

export const reviewsOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "amazon-search",
    engine: "amazon",
    summary: "Amazon product search results for a keyword, as JSON.",
    description:
      "Returns organic Amazon product listings with ASIN, title, price, star rating, review count, monthly purchases, and badges.",
    examples: [
      { input: { k: "wireless earbuds", amazon_domain: "amazon.com" } },
    ],
    properties: {
      k: TEXT,
      amazon_domain: TEXT,
      page: { type: "integer", minimum: 1 },
    },
    required: ["k"],
    capability: {
      name: "amazon.products.search",
      input: (asked) => ({
        k: asked.query,
        amazon_domain:
          AMAZON_DOMAINS[String(asked.country ?? "US").toUpperCase()] ??
          "amazon.com",
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "organic_results"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            const badges = at(item, "badges");
            const isBestSeller =
              Array.isArray(badges) &&
              badges.some(
                (b) => typeof b === "string" && /best seller/i.test(b),
              );
            return {
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "link_clean")) ??
                textOf(at(item, "link")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.amazon.com/dp/${asin}`),
              price: num(at(item, "extracted_price")),
              rating: num(at(item, "rating")),
              ratings_count: wholeOf(at(item, "reviews")),
              bought_past_month: textOf(at(item, "bought_last_month")),
              is_best_seller: isBestSeller ? true : undefined,
              image_url: textOf(at(item, "thumbnail")),
            };
          },
          ["asin", "title", "url"],
        ),
      }),
    },
    pagination: { by: "page", step: 1, first: 1 },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          asin: { type: "string" },
          title: { type: "string" },
          link: { type: "string" },
        },
        required: ["title"],
      },
    },
  }),
  {
    ...engineOperation({
      name: "amazon-autocomplete",
      engine: "amazon_autocomplete",
      summary:
        "Amazon search-box autocomplete suggestions for a query, as JSON.",
      description:
        "Returns the completions Amazon's search box offers for a partial query `k` on `amazon_domain` (`amazon.com` by default).",
      examples: [
        { input: { k: "coffee" } },
        { input: { k: "wireless", amazon_domain: "amazon.co.uk" } },
      ],
      properties: {
        k: TEXT,
        amazon_domain: TEXT,
        amazon_department: TEXT,
      },
      required: ["k"],
      capability: {
        name: "amazon.autocomplete.suggest",
        input: (asked) => {
          const domain = amazonDomainOf(asked.country);
          if (domain instanceof Declined) return domain;
          return {
            k: asked.query,
            ...(domain === "amazon.com" ? {} : { amazon_domain: domain }),
          };
        },
        output: ({ response }) => ({
          suggestions: amazonKeywordSuggestionsOf(response.body),
        }),
      },
      results: {
        key: "suggestions",
        kind: "array",
        item: {
          type: "object",
          properties: {
            value: { type: "string" },
            type: { type: "string" },
          },
          required: ["value"],
        },
      },
    }),
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        amazonKeywordSuggestionsOf(response.body).length === 0,
      billed: true,
    },
  },
  engineOperation({
    name: "apple-reviews",
    engine: "apple_reviews",
    summary: "Apple App Store user reviews for an iOS app, as JSON.",
    description:
      "Returns user reviews, star ratings, reviewed app versions, and review dates for an iOS App Store product ID.",
    examples: [{ input: { product_id: "9000000001", country: "us" } }],
    properties: {
      product_id: TEXT,
      country: COUNTRY,
      sort: TEXT,
      page: { type: "integer", minimum: 1 },
    },
    required: ["product_id"],
    capability: {
      name: "apps.ios.reviews",
      input: (asked) => ({
        product_id: asked.app_id,
        country:
          typeof asked.country === "string"
            ? asked.country.toLowerCase()
            : "us",
      }),
      output: ({ response }) => ({
        reviews: entries(
          at(response.body, "reviews"),
          (r) => ({
            id: textOf(at(r, "id")),
            title: textOf(at(r, "title")),
            text: textOf(at(r, "text")),
            rating: num(at(r, "rating")),
            author: textOf(at(r, "author", "name")),
            version: textOf(at(r, "reviewed_version")),
            date_text: textOf(at(r, "review_date")),
          }),
          ["id", "text"],
        ),
      }),
    },
    pagination: { by: "page", step: 1, first: 1 },
    results: {
      key: "reviews",
      kind: "array",
      item: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          rating: { type: "number" },
        },
        required: ["id"],
      },
    },
  }),
  engineOperation({
    name: "google-play-reviews",
    engine: "google_play_product",
    fixed: { store: "apps", all_reviews: "true" },
    summary: "Google Play Store user reviews for an Android app, as JSON.",
    description:
      "Returns user reviews, star ratings, helpful vote counts, and timestamps for an Android Google Play package ID.",
    examples: [{ input: { product_id: "notion.id", num: 10 } }],
    properties: {
      product_id: TEXT,
      gl: COUNTRY,
      hl: LANGUAGE,
      num: { type: "integer", minimum: 1, maximum: 199 },
      rating: { type: "integer", minimum: 1, maximum: 5 },
      sort_by: { type: "integer" },
      next_page_token: TEXT,
    },
    required: ["product_id"],
    capability: {
      name: "apps.android.reviews",
      input: (asked) => ({
        product_id: asked.app_id,
        ...(typeof asked.country === "string"
          ? { gl: asked.country.toLowerCase() }
          : {}),
        num: typeof asked.limit === "number" ? asked.limit : 20,
      }),
      output: ({ response }) => ({
        reviews: entries(
          at(response.body, "reviews"),
          (r) => ({
            id: textOf(at(r, "id")),
            author: textOf(at(r, "title")),
            text: textOf(at(r, "snippet")),
            rating: num(at(r, "rating")),
            likes: wholeOf(at(r, "likes")),
            published_at: isoOf(at(r, "iso_date")),
          }),
          ["id", "text"],
        ),
      }),
    },
    pagination: { token: "next_page_token" },
    results: {
      key: "reviews",
      kind: "array",
      item: {
        type: "object",
        properties: {
          id: { type: "string" },
          snippet: { type: "string" },
          rating: { type: "number" },
        },
        required: ["id"],
      },
    },
  }),
  engineOperation({
    name: "google-maps-reviews",
    engine: "google_maps_reviews",
    summary: "Google Maps customer reviews for a place, as JSON.",
    description:
      "Returns customer reviews, star ratings, and business rating summary for a Google Maps data_id or place_id.",
    examples: [
      { input: { data_id: "0x88dd39e0efed696d:0xcdbff3b1de2f3e36", hl: "en" } },
    ],
    properties: {
      data_id: TEXT,
      place_id: TEXT,
      hl: LANGUAGE,
      sort_by: TEXT,
      next_page_token: TEXT,
    },
    capability: {
      name: "google.maps.reviews",
      input: (asked) => {
        const id = String(asked.place_id);
        return {
          ...(id.includes(":") ? { data_id: id } : { place_id: id }),
          hl: typeof asked.language === "string" ? asked.language : "en",
        };
      },
      output: ({ response }) => {
        const info = at(response.body, "place_info");
        return {
          place_title: textOf(at(info, "title")),
          place_rating: num(at(info, "rating")),
          reviews_count: wholeOf(at(info, "reviews")),
          reviews: entries(
            at(response.body, "reviews"),
            (r) => ({
              id: textOf(at(r, "review_id")),
              author: textOf(at(r, "user", "name")),
              rating: num(at(r, "rating")),
              text: textOf(at(r, "snippet")),
              likes: wholeOf(at(r, "likes")),
              published_at: isoOf(at(r, "iso_date")),
            }),
            ["id"],
          ),
        };
      },
    },
    pagination: { token: "next_page_token" },
    results: {
      key: "reviews",
      kind: "array",
      item: {
        type: "object",
        properties: {
          review_id: { type: "string" },
          rating: { type: "number" },
        },
      },
    },
  }),
  engineOperation({
    name: "google-play-search",
    engine: "google_play",
    fixed: { store: "apps" },
    summary: "Search Android apps on the Google Play Store.",
    description:
      "Returns matching Android apps from Google Play with package IDs, developers, ratings, install counts, descriptions, and icons.",
    examples: [{ input: { q: "coffee" } }],
    properties: {
      q: TEXT,
      gl: COUNTRY,
      hl: LANGUAGE,
      next_page_token: TEXT,
    },
    required: ["q"],
    capability: {
      name: "apps.android.search",
      input: (asked) => ({ q: String(asked.query) }),
      output: ({ response }) => ({
        apps: entries(
          listOf(at(response.body, "organic_results")).flatMap((section) => {
            const items = at(section, "items");
            return Array.isArray(items) ? items : [section];
          }),
          (item) => ({
            app_id: textOf(at(item, "product_id")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "link")),
            developer: textOf(at(item, "author")),
            rating: num(at(item, "rating")),
            installs: textOf(at(item, "downloads")),
            description: textOf(at(item, "description"))?.slice(0, 400),
            icon_url: textOf(at(item, "thumbnail")),
          }),
          ["app_id", "title", "url"],
        ),
      }),
    },
    pagination: { token: "next_page_token" },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          items: { type: "array", items: { type: "object" } },
        },
      },
    },
  }),
  engineOperation({
    name: "apple-app-store-search",
    engine: "apple_app_store",
    summary: "Search iOS apps on the Apple App Store.",
    description:
      "Returns matching iOS apps from the Apple App Store with numeric app IDs, developers, ratings, rating counts, descriptions, and icons.",
    examples: [{ input: { term: "coffee" } }],
    properties: {
      term: TEXT,
      country: COUNTRY,
      lang: LANGUAGE,
      num: { type: "integer", minimum: 1, maximum: 200 },
      page: { type: "integer", minimum: 0 },
    },
    required: ["term"],
    capability: {
      name: "apps.ios.search",
      input: (asked) => ({
        term: String(asked.query),
        ...(typeof asked.limit === "number" ? { num: asked.limit } : {}),
      }),
      output: ({ response }) => ({
        apps: entries(
          at(response.body, "organic_results"),
          (item) => {
            const rawId = at(item, "id");
            const appId =
              typeof rawId === "number" || typeof rawId === "string"
                ? String(rawId)
                : undefined;
            const firstRating = at(item, "rating", 0);
            const logos = listOf(at(item, "logos"));
            const largeLogo = logos.find((l) => at(l, "size") === "512x512");
            const iconUrl =
              textOf(at(largeLogo, "link")) ?? textOf(at(logos[0], "link"));
            return {
              app_id: appId,
              title: textOf(at(item, "title")),
              url: textOf(at(item, "link")),
              developer: textOf(at(item, "developer", "name")),
              rating: num(at(firstRating, "rating")),
              ratings_count: wholeOf(at(firstRating, "count")),
              description: textOf(at(item, "description"))?.slice(0, 400),
              icon_url: iconUrl,
            };
          },
          ["app_id", "title", "url"],
        ),
      }),
    },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          link: { type: "string" },
        },
      },
    },
  }),
];
