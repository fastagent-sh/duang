import {
  at,
  Declined,
  decline,
  filled,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type ProviderResponse,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  entries,
  listOf,
  namesOf,
  num,
  numberedPages,
  paged,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import dealsFixture from "./fixtures/deals.json" with { type: "json" };
import productFixture from "./fixtures/product.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Canopy API provides real-time Amazon product, search, offer, bestseller, deal, seller, stock,
// and sales-estimate data over a flat-rate pay-as-you-go REST API (100 free requests/month, then
// $0.01/request with no subscription or parameter multipliers). Review endpoints are omitted from
// the catalog because Canopy requires a personal Amazon browser session cookie (`AMAZON_COOKIE`).
//
// Checked against Canopy's OpenAPI 3.1 spec (see generate.ts) and live recorded responses
// (fixtures/, recorded with record.ts):
// - Invalid API key -> HTTP 401 code 7003 (`credential_refused`, 0 requests)
// - Unknown ASIN -> HTTP 404 code 7002 (`no_result`, unbilled, 0 requests)
// - Product, search, deals, autocomplete -> HTTP 200 (`succeeded`, 1 request)
// - HTTP 402 or HTTP 200 `success: false` -> `provider_rejected` (0 requests)
// - HTTP 200 with transient `PartialError` (code != PRODUCT_NOT_FOUND) and no usable data ->
//   `provider_unavailable` (0 requests)

const CANOPY_DOMAIN_HOSTS: Readonly<Record<string, string>> = {
  US: "amazon.com",
  UK: "amazon.co.uk",
  CA: "amazon.ca",
  DE: "amazon.de",
  FR: "amazon.fr",
  IT: "amazon.it",
  ES: "amazon.es",
  AU: "amazon.com.au",
  IN: "amazon.in",
  MX: "amazon.com.mx",
  BR: "amazon.com.br",
  JP: "amazon.co.jp",
  PL: "amazon.pl",
  AE: "amazon.ae",
  SG: "amazon.sg",
  NL: "amazon.nl",
  SE: "amazon.se",
  BE: "amazon.com.be",
  CN: "amazon.cn",
  EG: "amazon.eg",
  IE: "amazon.ie",
  SA: "amazon.sa",
  TR: "amazon.com.tr",
  ZA: "amazon.co.za",
};

function domainOf(country: Json | undefined): string | Declined {
  const raw =
    typeof country === "string" && country.trim() !== ""
      ? country.trim().toUpperCase()
      : "US";
  const normalized = raw === "GB" ? "UK" : raw;
  if (!(normalized in CANOPY_DOMAIN_HOSTS)) {
    return decline(`does not cover Amazon marketplace ${raw}`, "country");
  }
  return normalized;
}

function hostOf(country: Json | undefined): string {
  const domain = domainOf(country);
  if (domain instanceof Declined) return "amazon.com";
  return CANOPY_DOMAIN_HOSTS[domain] ?? "amazon.com";
}

function isNotFoundError(body: Json): boolean {
  const errs = at(body, "errors");
  return (
    Array.isArray(errs) &&
    errs.some((entry) => {
      const code = at(entry, "code");
      return code === 7002 || code === "PRODUCT_NOT_FOUND";
    })
  );
}

function hasTransientPartialError(body: Json): boolean {
  const errs = at(body, "errors");
  return (
    Array.isArray(errs) &&
    errs.some((entry) => {
      const code = at(entry, "code");
      return (
        code !== undefined &&
        code !== null &&
        code !== 7002 &&
        code !== "PRODUCT_NOT_FOUND"
      );
    })
  );
}

/** True when a 2xx `data` object contains at least one non-null, non-empty nested value. */
function hasUsableData(value: Json | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.some((item) => hasUsableData(item));
  if (typeof value === "object") {
    return Object.values(value).some((entry) => hasUsableData(entry));
  }
  return typeof value === "string" ? value.trim() !== "" : true;
}

function isTransientFailure(response: ProviderResponse): boolean {
  if (response.status < 200 || response.status >= 300) return false;
  if (!hasTransientPartialError(response.body)) return false;
  return !hasUsableData(at(response.body, "data"));
}

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 402) return "provider_rejected";
  if (response.status >= 200 && response.status < 300) {
    if (at(response.body, "success") === false) return "provider_rejected";
    if (isTransientFailure(response)) return "provider_unavailable";
  }
  return undefined;
};

function usageFor(noResult?: OperationDefinition["noResult"]): UsageDefinition {
  return {
    meters: {
      requests: {
        estimate: () => 1,
        count: (answered) => {
          const { response } = answered;
          if (
            response.status < 200 ||
            response.status >= 300 ||
            at(response.body, "success") === false
          ) {
            return 0;
          }
          if (
            isTransientFailure(response) ||
            (noResult !== undefined &&
              hasTransientPartialError(response.body) &&
              noResult.when(answered))
          ) {
            return 0;
          }
          if (
            noResult !== undefined &&
            noResult.billed !== true &&
            noResult.when(answered)
          ) {
            return 0;
          }
          return 1;
        },
      },
    },
  };
}

const SERVES: Record<string, Serves> = {
  "get-amazon-product": {
    capability: {
      name: "amazon.product.get",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const p = at(response.body, "data", "amazonProduct");
        const asin = textOf(at(p, "asin")) ?? String(input.asin);
        const host = hostOf(input.country);
        return {
          asin,
          title: textOf(at(p, "title")),
          url: textOf(at(p, "url")) ?? `https://www.${host}/dp/${asin}`,
          brand: textOf(at(p, "brand")),
          price: num(at(p, "price", "value")),
          currency: textOf(at(p, "price", "currency")),
          rating: num(at(p, "rating")),
          ratings_count: wholeOf(at(p, "ratingsTotal")),
          image_url: textOf(at(p, "mainImageUrl")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonProduct", "title"))),
      billed: false,
    },
  },
  "get-amazon-product-search-results": {
    capability: {
      name: "amazon.products.search",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : {
              query: {
                searchTerm: asked.query,
                domain,
                ...(typeof asked.limit === "number"
                  ? { limit: asked.limit }
                  : {}),
              },
            };
      },
      output: ({ input, response }) => {
        const host = hostOf(input.country);
        return {
          products: entries(
            at(
              response.body,
              "data",
              "amazonProductSearchResults",
              "productResults",
              "results",
            ),
            (item) => {
              const asin = textOf(at(item, "asin"));
              return {
                asin,
                title: textOf(at(item, "title")),
                url:
                  textOf(at(item, "url")) ??
                  (asin === undefined
                    ? undefined
                    : `https://www.${host}/dp/${asin}`),
                price: num(at(item, "price", "value")),
                currency: textOf(at(item, "price", "currency")),
                rating: num(at(item, "rating")),
                ratings_count: wholeOf(at(item, "ratingsTotal")),
                image_url: textOf(at(item, "mainImageUrl")),
              };
            },
            ["asin", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(
          at(
            response.body,
            "data",
            "amazonProductSearchResults",
            "productResults",
            "results",
          ),
        ),
      billed: true,
    },
  },
  "get-amazon-product-offers": {
    capability: {
      name: "amazon.product.offers",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const offers = listOf(
          at(
            response.body,
            "data",
            "amazonProduct",
            "offersPaginated",
            "offers",
          ),
        ).flatMap((item) => {
          const seller = at(item, "seller");
          const delivery = at(item, "delivery");
          const sellerName = textOf(at(seller, "name"));
          const price = num(at(item, "price", "value"));
          if (sellerName === undefined || price === undefined) return [];
          return [
            {
              seller_name: sellerName,
              seller_id: textOf(at(seller, "id")),
              price,
              currency: textOf(at(item, "price", "currency")),
              shipping_price: num(at(delivery, "price", "value")),
              condition: textOf(at(item, "title")),
              is_fba:
                typeof at(delivery, "fulfilledByAmazon") === "boolean"
                  ? at(delivery, "fulfilledByAmazon")
                  : undefined,
              is_prime:
                typeof at(item, "isPrime") === "boolean"
                  ? at(item, "isPrime")
                  : undefined,
              is_buy_box:
                typeof at(item, "buyboxWinner") === "boolean"
                  ? at(item, "buyboxWinner")
                  : undefined,
              seller_rating: num(at(seller, "rating")),
              seller_ratings_count: wholeOf(at(seller, "ratingsTotal")),
            },
          ];
        });
        return { asin: String(input.asin), offers };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(
            at(
              response.body,
              "data",
              "amazonProduct",
              "offersPaginated",
              "offers",
            ),
          )),
      billed: true,
    },
  },
  "get-amazon-seller": {
    capability: {
      name: "amazon.seller.get",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { sellerId: asked.seller_id, domain } };
      },
      output: ({ input, response }) => {
        const s = at(response.body, "data", "amazonSeller");
        const sellerId = textOf(at(s, "sellerId")) ?? String(input.seller_id);
        const host = hostOf(input.country);
        return {
          seller_id: sellerId,
          name: textOf(at(s, "name")),
          url: `https://www.${host}/sp?seller=${sellerId}`,
          about: textOf(at(s, "about")),
          rating: num(at(s, "rating")),
          phone: textOf(at(s, "phone")),
          logo_url: textOf(at(s, "logoUrl")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonSeller", "name"))),
      billed: true,
    },
  },
  "get-amazon-search-autocomplete-results": {
    capability: {
      name: "amazon.autocomplete.suggest",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { searchTerm: asked.query, domain } };
      },
      output: ({ response }) => ({
        suggestions: namesOf(
          at(response.body, "data", "amazonSearchAutocompleteResults"),
          "suggestion",
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(at(response.body, "data", "amazonSearchAutocompleteResults")),
      billed: true,
    },
  },
  "get-amazon-best-sellers": {
    capability: {
      name: "amazon.bestsellers.list",
      input: (asked) => {
        const domain = domainOf(asked.country);
        if (domain instanceof Declined) return domain;
        const host = CANOPY_DOMAIN_HOSTS[domain] ?? "amazon.com";
        const slug = String(asked.category)
          .split("/")
          .filter((segment) => segment.length > 0)
          .map(encodeURIComponent)
          .join("/");
        return {
          query: {
            url: `https://www.${host}/gp/bestsellers/${slug}`,
            ...(typeof asked.limit === "number" ? { limit: asked.limit } : {}),
          },
        };
      },
      output: ({ input, response }) => {
        const host = hostOf(input.country);
        return {
          products: entries(
            at(
              response.body,
              "data",
              "amazonBestSellers",
              "productResults",
              "results",
            ),
            (item) => {
              const asin = textOf(at(item, "asin"));
              return {
                rank: wholeOf(at(item, "bestSellersRank")),
                asin,
                title: textOf(at(item, "title")),
                url:
                  textOf(at(item, "url")) ??
                  (asin === undefined
                    ? undefined
                    : `https://www.${host}/dp/${asin}`),
                price: num(at(item, "price", "value")),
                currency: textOf(at(item, "price", "currency")),
                rating: num(at(item, "rating")),
                ratings_count: wholeOf(at(item, "ratingsTotal")),
                image_url: textOf(at(item, "mainImageUrl")),
              };
            },
            ["asin", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(
            at(
              response.body,
              "data",
              "amazonBestSellers",
              "productResults",
              "results",
            ),
          )),
      billed: true,
    },
  },
  "get-amazon-deals": {
    capability: {
      name: "amazon.deals.list",
      input: (asked) => {
        const domain = domainOf(asked.country);
        if (domain instanceof Declined) return domain;
        return {
          query: {
            domain,
            ...(typeof asked.category_id === "string"
              ? { categoryId: asked.category_id }
              : {}),
            ...(typeof asked.limit === "number" ? { limit: asked.limit } : {}),
          },
        };
      },
      output: ({ input, response }) => {
        const host = hostOf(input.country);
        return {
          deals: entries(
            at(
              response.body,
              "data",
              "amazonDeals",
              "productResults",
              "results",
            ),
            (item) => {
              const asin = textOf(at(item, "asin"));
              return {
                asin,
                title: textOf(at(item, "title")),
                url:
                  textOf(at(item, "url")) ??
                  textOf(at(item, "dealUrl")) ??
                  (asin === undefined
                    ? undefined
                    : `https://www.${host}/dp/${asin}`),
                price:
                  num(at(item, "dealPrice", "value")) ??
                  num(at(item, "price", "value")),
                list_price: num(at(item, "dealListPrice", "value")),
                currency:
                  textOf(at(item, "dealPrice", "currency")) ??
                  textOf(at(item, "price", "currency")),
                percent_off: wholeOf(at(item, "dealPercentOff")),
                deal_type: textOf(at(item, "dealType")),
                is_lightning:
                  typeof at(item, "dealIsLightningDeal") === "boolean"
                    ? at(item, "dealIsLightningDeal")
                    : undefined,
                badge: textOf(at(item, "dealBadge")),
                image_url: textOf(at(item, "mainImageUrl")),
              };
            },
            ["asin", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(
          at(response.body, "data", "amazonDeals", "productResults", "results"),
        ),
      billed: true,
    },
  },
  "get-amazon-sales-estimates": {
    capability: {
      name: "amazon.product.sales",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const est = at(response.body, "data", "amazonProduct", "salesEstimate");
        return {
          asin: String(input.asin),
          weekly_units: wholeOf(at(est, "weeklyUnitSales")),
          monthly_units: wholeOf(at(est, "monthlyUnitSales")),
          annual_units: wholeOf(at(est, "annualUnitSales")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonProduct", "salesEstimate"))),
      billed: true,
    },
  },
  "get-amazon-stock-estimates": {
    capability: {
      name: "amazon.product.stock",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const est = at(response.body, "data", "amazonProduct", "stockEstimate");
        return {
          asin: String(input.asin),
          in_stock:
            typeof at(est, "inStock") === "boolean"
              ? at(est, "inStock")
              : undefined,
          stock_level: wholeOf(at(est, "stockLevel")),
          availability_message: textOf(at(est, "availabilityMessage")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonProduct", "stockEstimate"))),
      billed: true,
    },
  },
  "get-amazon-product-variants": {
    capability: {
      name: "amazon.product.variants",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const host = hostOf(input.country);
        return {
          asin: String(input.asin),
          variants: entries(
            at(response.body, "data", "amazonProduct", "variants"),
            (item) => {
              const asin = textOf(at(item, "asin"));
              return {
                asin,
                label: textOf(at(item, "text")),
                url:
                  textOf(at(item, "url")) ??
                  (asin === undefined
                    ? undefined
                    : `https://www.${host}/dp/${asin}`),
                price: num(at(item, "price", "value")),
                currency: textOf(at(item, "price", "currency")),
              };
            },
            ["asin", "label", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonProduct", "variants"))),
      billed: true,
    },
  },
  "get-amazon-gtin-from-asin": {
    capability: {
      name: "amazon.product.gtin",
      input: (asked) => {
        const domain = domainOf(asked.country);
        return domain instanceof Declined
          ? domain
          : { query: { asin: asked.asin, domain } };
      },
      output: ({ input, response }) => {
        const p = at(response.body, "data", "amazonProduct");
        return {
          asin: textOf(at(p, "asin")) ?? String(input.asin),
          gtin: textOf(at(p, "gtin")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        (response.status === 404 && isNotFoundError(response.body)) ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "amazonProduct", "gtin"))),
      billed: true,
    },
  },
};

const guarded = (operation: OperationDefinition): OperationDefinition => {
  const { noResult } = operation;
  return {
    ...operation,
    ...(noResult === undefined
      ? {}
      : {
          failure: (answered) =>
            answered.response.status >= 200 &&
            answered.response.status < 300 &&
            hasTransientPartialError(answered.response.body) &&
            noResult.when(answered)
              ? "provider_unavailable"
              : undefined,
        }),
    usage: usageFor(noResult),
  };
};

/**
 * How each operation that pages asks for the page after this one, by its name. Only where it was
 * seen to (the recordings, and a call for the page after each) is an operation here: one that is not
 * here says nothing of more, which is not that there is none.
 */
const PAGING = {
  "get-amazon-best-sellers": numberedPages("page", {
    more: [
      "data",
      "amazonBestSellers",
      "productResults",
      "pageInfo",
      "hasNextPage",
    ],
  }),
  "get-amazon-deals": numberedPages("page", {
    more: ["data", "amazonDeals", "productResults", "pageInfo", "hasNextPage"],
  }),
  // Its pages are told as those of the others are, but the products asked for had one page each.
  "get-amazon-product-offers": numberedPages("page", {
    more: [
      "data",
      "amazonProduct",
      "offersPaginated",
      "pageInfo",
      "hasNextPage",
    ],
  }),
  "get-amazon-product-search-results": numberedPages("page", {
    more: [
      "data",
      "amazonProductSearchResults",
      "productResults",
      "pageInfo",
      "hasNextPage",
    ],
  }),
  "get-amazon-seller": numberedPages("page", {
    more: ["data", "amazonSeller", "productResults", "pageInfo", "hasNextPage"],
  }),
};

export const canopyapi: ProviderDefinition = {
  name: "canopyapi",
  meta: {
    title: "Canopy API",
    topics: ["ecommerce"],
    kind: "data",
    logo,
    summary:
      "Flat-rate pay-as-you-go Amazon product, search, offers, bestsellers, deals, stock, and sales estimate data.",
    homepage: "https://www.canopyapi.co",
    documentation: "https://docs.canopyapi.co",
    ask: [
      {
        say: "Get the Amazon US product details, price, and rating for ASIN B073JYC4XM.",
        operation: "get-amazon-product",
        sample: sampleOf(productFixture),
        reply:
          "**SanDisk 128GB Ultra MicroSDXC UHS-I Memory Card with Adapter** (`B073JYC4XM`, brand: `SANDISK`)\n\n- **Price:** $31.50 USD (Prime, In Stock, New)\n- **Rating:** 4.7 / 5 across 865,048 ratings (717,990 five-star)\n- **Seller:** First Choice Online (`A35BKAA6VXTYCT`)\n\nWant me to pull seller offers, variants, or stock estimates for this ASIN?",
      },
      {
        say: "Search Amazon US for “wireless earbuds” and list the top products with prices and ratings.",
        operation: "get-amazon-product-search-results",
        sample: sampleOf(searchFixture),
        reply:
          "## Amazon US results for “wireless earbuds” (Page 1 of 20)\n\n| # | ASIN | Product | Price | Rating |\n|---|---|---|---|---|\n| 1 | `B0HJBQVNXQ` | Wireless Earbuds, 2026 Bluetooth 5.4 Headphones 50H Playtime | — | 4.5 (817) |\n| 2 | `B0BQPNMXQV` | JBL Vibe Beam - True Wireless Earbuds - Black | $29.95 | 4.2 (42,016) |\n| 3 | `B0FQFB8FMG` | Apple AirPods Pro 3 Wireless Earbuds with Active Noise Cancellation | $189.00 | 4.4 (18,650) |\n\nWant me to inspect one of these ASINs or fetch page 2?",
      },
      {
        say: "What are the top Amazon US deals right now?",
        operation: "get-amazon-deals",
        sample: sampleOf(dealsFixture),
        reply:
          "## Top Amazon US Deals (126 active across 5 pages)\n\n| ASIN | Product | Deal Price | List Price | Discount |\n|---|---|---|---|---|\n| `B0HGHB3V16` | Nintendo Switch 2 + Mario Kart World Bundle | $499.00 | $549.99 | 9% off |\n| `B0GRK1N94H` | Oura Ring 5 Smart Ring - Silver - Size 8 | $299.00 | $399.00 | 25% off |\n| `B0DDQLGDY3` | Beats Solo 4 On-Ear Headphones | $99.95 | $149.99 | 33% off |\n\nWant me to inspect any of these deals in detail?",
      },
    ],
    keySource: {
      url: "https://www.canopyapi.co/dashboard",
      steps: [
        "Sign up or sign in at Canopy API (100 free requests/month, then pay-as-you-go).",
        "Copy your API key from the Dashboard.",
      ],
    },
  },
  hosts: ["https://rest.canopyapi.co"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "API-KEY", value: "{key}" }] },
  failure,
  operations: serving(operationsOf(generated), SERVES)
    .map(guarded)
    .map(paged(PAGING)),
};
