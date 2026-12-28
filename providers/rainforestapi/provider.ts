import {
  at,
  Declined,
  filled,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, namesOf, num, textOf, wholeOf } from "../serve";
import bestsellersFixture from "./fixtures/bestsellers.json" with {
  type: "json",
};
import productFixture from "./fixtures/product.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";
import {
  amazonDomainOf,
  BOOL,
  COST,
  creditsUsage,
  POSITIVE_INT,
  pageBound,
  rainforestOperation,
  TEXT,
  URL_TEXT,
} from "./request";

// Rainforest API returns real-time structured JSON data from Amazon marketplaces worldwide via
// `GET /request?type=...` and `GET /categories`. Every successful call charges credits (1 credit
// for standard single-page requests and `/categories`, 4 credits for `stock_estimation`, extra
// credits for multi-page `max_page` or product enrichment flags). `request_info` carries exact
// `credits_used_this_request` alongside account credit balances; `COST` strips the balance and
// quota fields before returning responses to callers.
//
// Checked against recorded responses (fixtures/, recorded with record.ts):
// - Invalid API key -> HTTP 401 (`credential_refused`, 0 credits)
// - Exhausted credits / overage -> HTTP 402 (`provider_rejected`, 0 credits)
// - Parsing incident (`type=reviews` during Amazon review-page outages) -> HTTP 503
//   (`provider_unavailable`, 0 credits)
// - Missing product (`type=offers` returning HTTP 200 with `{ message: "Product not found." }`) ->
//   `no_result` (`billed: true`, 1 credit)

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 402) return "provider_rejected";
  if (
    response.status >= 200 &&
    response.status < 300 &&
    at(response.body, "request_info", "success") === false
  ) {
    return "provider_rejected";
  }
  return undefined;
};

const SORT_BY = {
  enum: [
    "featured",
    "bestseller_rankings",
    "most_recent",
    "price_low_to_high",
    "price_high_to_low",
    "average_review",
  ],
} as const;

const productOp = rainforestOperation({
  name: "product",
  type: "product",
  summary: "Amazon product page details for an ASIN, GTIN, or URL, as JSON.",
  description:
    "Fetches structured product details from an Amazon product page: title, brand, buy box price and seller, ratings breakdown, categories, specifications, feature bullets, variants, bestseller ranks, and images. Identify the product by `asin` + `amazon_domain`, `gtin` + `amazon_domain`, or `url`.",
  notes: [
    "Costs 1 credit by default; `skip_gtin_cache`, `include_summarization_attributes`, `variant_prices`, `include_image_block_videos`, and `import_delivery` each add 1 credit.",
    "`include_safety_product_resources` adds 2 credits; `include_all_book_formats` charges 1 credit per format found (unbounded).",
  ],
  examples: [{ input: { amazon_domain: "amazon.com", asin: "B073JYC4XM" } }],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
    gtin: TEXT,
    url: URL_TEXT,
    skip_gtin_cache: BOOL,
    fields: TEXT,
    include_summarization_attributes: BOOL,
    include_a_plus_body: BOOL,
    variant_prices: BOOL,
    include_safety_product_resources: BOOL,
    include_all_book_formats: BOOL,
    include_image_block_videos: BOOL,
    import_delivery: BOOL,
  },
  estimate: (input) => {
    const q = input.query;
    if (q.include_all_book_formats === true) return null;
    return (
      1 +
      (q.skip_gtin_cache === true ? 1 : 0) +
      (q.include_summarization_attributes === true ? 1 : 0) +
      (q.variant_prices === true ? 1 : 0) +
      (q.include_safety_product_resources === true ? 2 : 0) +
      (q.include_image_block_videos === true ? 1 : 0) +
      (q.import_delivery === true ? 1 : 0)
    );
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "product", "title")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      product: {
        type: "object",
        properties: {
          asin: { type: "string" },
          title: { type: "string" },
          link: { type: "string" },
        },
        required: ["title"],
      },
    },
    required: ["product"],
  },
  capability: {
    name: "amazon.product.get",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, asin: asked.asin };
    },
    output: ({ input, response }) => {
      const p = at(response.body, "product");
      const asin = textOf(at(p, "asin")) ?? String(input.asin);
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        asin,
        title: textOf(at(p, "title")),
        url: textOf(at(p, "link")) ?? `https://www.${fallbackHost}/dp/${asin}`,
        brand: textOf(at(p, "brand")),
        price:
          num(at(p, "buybox_winner", "price", "value")) ??
          num(at(p, "price", "value")),
        currency:
          textOf(at(p, "buybox_winner", "price", "currency")) ??
          textOf(at(p, "price", "currency")),
        rating: num(at(p, "rating")),
        ratings_count: wholeOf(at(p, "ratings_total")),
        image_url: textOf(at(p, "main_image", "link")),
      };
    },
  },
});

const searchOp = rainforestOperation({
  name: "search",
  type: "search",
  summary: "Amazon keyword product search results, as JSON.",
  description:
    "Searches an Amazon marketplace by `search_term` (or a search page `url`) and returns product listings with ASIN, title, price, rating, review count, monthly sales text, Amazon's Choice / Best Seller badges, refinements, and pagination.",
  notes: [
    "Costs 1 credit per retrieved page (`max_page` concatenates multiple pages into one response). Setting `include_products_count` adds 1 credit per enriched product.",
  ],
  examples: [
    { input: { amazon_domain: "amazon.com", search_term: "memory cards" } },
    {
      input: {
        amazon_domain: "amazon.com",
        search_term: "memory cards",
        sort_by: "price_high_to_low",
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    search_term: TEXT,
    url: URL_TEXT,
    category_id: TEXT,
    sort_by: SORT_BY,
    refinements: TEXT,
    exclude_sponsored: BOOL,
    number_of_results: POSITIVE_INT,
    include_products_count: POSITIVE_INT,
    fields: TEXT,
  },
  paginated: true,
  estimate: (input) => {
    const extra =
      typeof input.query.include_products_count === "number"
        ? Math.floor(input.query.include_products_count)
        : 0;
    return pageBound(input) + extra;
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "search_results")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      search_results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string" },
            title: { type: "string" },
            link: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["search_results"],
  },
  capability: {
    name: "amazon.products.search",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return {
        amazon_domain: domain,
        search_term: asked.query,
        ...(typeof asked.limit === "number"
          ? { number_of_results: asked.limit }
          : {}),
      };
    },
    output: ({ input, response }) => {
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        products: entries(
          at(response.body, "search_results"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            return {
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "link")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.${fallbackHost}/dp/${asin}`),
              price: num(at(item, "price", "value")),
              currency: textOf(at(item, "price", "currency")),
              rating: num(at(item, "rating")),
              ratings_count: wholeOf(at(item, "ratings_total")),
              bought_past_month: textOf(at(item, "recent_sales")),
              is_best_seller: filled(at(item, "bestseller")) ? true : undefined,
              image_url: textOf(at(item, "image")),
            };
          },
          ["asin", "title", "url"],
        ),
      };
    },
  },
});

const offersOp = rainforestOperation({
  name: "offers",
  type: "offers",
  summary: "Seller offers and Buy Box winner for an Amazon product, as JSON.",
  description:
    "Retrieves seller offers from the Amazon offers listing panel for an ASIN, GTIN, or URL, including price, condition, shipping/FBA status, seller ID and rating, `offer_id` (usable in `stock-estimation`), and Buy Box winner flag.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        asin: "B073JYC4XM",
        offers_prime: true,
        offers_condition_new: true,
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
    gtin: TEXT,
    skip_gtin_cache: BOOL,
    url: URL_TEXT,
    offers_prime: BOOL,
    offers_free_shipping: BOOL,
    offers_condition_new: BOOL,
    offers_condition_used_like_new: BOOL,
    offers_condition_used_very_good: BOOL,
    offers_condition_used_good: BOOL,
    offers_condition_used_acceptable: BOOL,
    show_different_asins: BOOL,
  },
  paginated: true,
  estimate: (input) =>
    pageBound(input) + (input.query.skip_gtin_cache === true ? 1 : 0),
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "offers")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      offers: {
        type: "array",
        items: { type: "object" },
      },
    },
    required: ["offers"],
  },
  capability: {
    name: "amazon.product.offers",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, asin: asked.asin };
    },
    output: ({ input, response }) => ({
      asin: textOf(at(response.body, "product", "asin")) ?? String(input.asin),
      offers: listOf(at(response.body, "offers")).flatMap((item) => {
        const seller = at(item, "seller");
        const delivery = at(item, "delivery");
        const sellerName = textOf(at(seller, "name"));
        const price = num(at(item, "price", "value"));
        if (sellerName === undefined || price === undefined) return [];
        const isFba = at(delivery, "fulfilled_by_amazon");
        const isPrime = at(item, "is_prime");
        const isBuyBox = at(item, "buybox_winner");
        return [
          {
            seller_name: sellerName,
            seller_id: textOf(at(seller, "id")),
            price,
            currency: textOf(at(item, "price", "currency")),
            shipping_price: num(at(delivery, "price", "value")),
            condition: textOf(at(item, "condition", "title")),
            is_fba: typeof isFba === "boolean" ? isFba : undefined,
            is_prime: typeof isPrime === "boolean" ? isPrime : undefined,
            is_buy_box: typeof isBuyBox === "boolean" ? isBuyBox : undefined,
            seller_rating: num(at(seller, "rating")),
            seller_ratings_count: wholeOf(at(seller, "ratings_total")),
          },
        ];
      }),
    }),
  },
});

const bestsellersOp = rainforestOperation({
  name: "bestsellers",
  type: "bestsellers",
  summary:
    "Amazon Bestsellers, New Releases, and Movers & Shakers rankings, as JSON.",
  description:
    "Fetches ranked bestselling products for an Amazon bestseller `category_id` + `amazon_domain` (obtainable via `categories` with `type=bestsellers`) or a direct Amazon Bestsellers / New Releases / Movers & Shakers / Most Wished For `url`.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        category_id: "bestsellers_appliances",
      },
    },
    {
      input: {
        url: "https://www.amazon.com/Best-Sellers-Computers-Accessories-Memory-Cards/zgbs/pc/516866",
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    category_id: TEXT,
    url: URL_TEXT,
    top_free: BOOL,
  },
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "bestsellers")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      bestsellers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rank: { type: "integer" },
            asin: { type: "string" },
            title: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["bestsellers"],
  },
  capability: {
    name: "amazon.bestsellers.list",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      const slug = String(asked.category)
        .split("/")
        .filter((segment) => segment.length > 0)
        .map(encodeURIComponent)
        .join("/");
      return { url: `https://www.${domain}/gp/bestsellers/${slug}` };
    },
    output: ({ input, response }) => {
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        products: entries(
          at(response.body, "bestsellers"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            return {
              rank: wholeOf(at(item, "rank")),
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "link")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.${fallbackHost}/dp/${asin}`),
              price: num(at(item, "price", "value")),
              currency: textOf(at(item, "price", "currency")),
              rating: num(at(item, "rating")),
              ratings_count: wholeOf(at(item, "ratings_total")),
              image_url: textOf(at(item, "image")),
            };
          },
          ["asin", "title", "url"],
        ),
      };
    },
  },
});

const categoryOp = rainforestOperation({
  name: "category",
  type: "category",
  summary: "Product listings in an Amazon category, as JSON.",
  description:
    "Fetches products from an Amazon category listing page specified by `category_id` + `amazon_domain` (from `categories`) or `url`, with optional sorting and refinements.",
  examples: [{ input: { amazon_domain: "amazon.com", category_id: "516866" } }],
  properties: {
    amazon_domain: TEXT,
    category_id: TEXT,
    url: URL_TEXT,
    sort_by: SORT_BY,
    refinements: TEXT,
  },
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "category_results")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      category_results: { type: "array", items: { type: "object" } },
    },
    required: ["category_results"],
  },
  capability: {
    name: "amazon.category.products",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, category_id: String(asked.category_id) };
    },
    output: ({ input, response }) => {
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        products: entries(
          at(response.body, "category_results"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            return {
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "link")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.${fallbackHost}/dp/${asin}`),
              price: num(at(item, "price", "value")),
              currency: textOf(at(item, "price", "currency")),
              rating: num(at(item, "rating")),
              ratings_count: wholeOf(at(item, "ratings_total")),
              is_best_seller: filled(at(item, "bestseller")) ? true : undefined,
              image_url: textOf(at(item, "image")),
            };
          },
          ["asin", "title", "url"],
        ),
      };
    },
  },
});

const dealsOp = rainforestOperation({
  name: "deals",
  type: "deals",
  summary: "Amazon Lightning Deals and daily Goldbox deals, as JSON.",
  description:
    "Fetches active deals on an Amazon marketplace, optionally filtered by comma-separated `category_id`s, `deal_types`, `price_range`, `discount`, Prime flags, or `minimum_rating`.",
  examples: [{ input: { amazon_domain: "amazon.com" } }],
  properties: {
    amazon_domain: TEXT,
    category_id: TEXT,
    deal_types: TEXT,
    price_range: TEXT,
    discount: TEXT,
    prime_early_access: BOOL,
    prime_exclusive: BOOL,
    minimum_rating: TEXT,
  },
  required: ["amazon_domain"],
  paginated: true,
  location: false,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "deals_results")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      deals_results: { type: "array", items: { type: "object" } },
    },
    required: ["deals_results"],
  },
  capability: {
    name: "amazon.deals.list",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return {
        amazon_domain: domain,
        ...(typeof asked.category_id === "string"
          ? { category_id: asked.category_id }
          : {}),
      };
    },
    output: ({ input, response }) => {
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        deals: entries(
          at(response.body, "deals_results"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            const isLightning = at(item, "is_lightning_deal");
            return {
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "link")) ??
                textOf(at(item, "deals_link")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.${fallbackHost}/dp/${asin}`),
              price:
                num(at(item, "deal_price", "value")) ??
                num(at(item, "current_price", "value")),
              list_price: num(at(item, "list_price", "value")),
              currency:
                textOf(at(item, "deal_price", "currency")) ??
                textOf(at(item, "current_price", "currency")),
              percent_off: wholeOf(at(item, "percent_off")),
              deal_type: textOf(at(item, "deal_type")),
              is_lightning:
                typeof isLightning === "boolean" ? isLightning : undefined,
              badge: textOf(at(item, "deal_badge")),
              image_url: textOf(at(item, "image")),
            };
          },
          ["asin", "title", "url"],
        ),
      };
    },
  },
});

const autocompleteOp = rainforestOperation({
  name: "autocomplete",
  type: "autocomplete",
  summary: "Amazon search bar autocomplete keyword suggestions, as JSON.",
  description:
    "Returns Amazon search autocomplete suggestions for `search_term` on `amazon_domain`, optionally scoped to a department via `autocomplete_alias` (such as `stripbooks` or `electronics`).",
  examples: [
    { input: { amazon_domain: "amazon.com", search_term: "memory cards" } },
  ],
  properties: {
    amazon_domain: TEXT,
    search_term: TEXT,
    autocomplete_alias: TEXT,
  },
  required: ["amazon_domain", "search_term"],
  noResult: {
    when: ({ response }) =>
      response.status === 200 &&
      !filled(at(response.body, "autocomplete_results")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      autocomplete_results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            suggestion: { type: "string" },
            type: { type: "string" },
          },
          required: ["suggestion"],
        },
      },
    },
    required: ["autocomplete_results"],
  },
  capability: {
    name: "amazon.autocomplete.suggest",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, search_term: asked.query };
    },
    output: ({ response }) => ({
      suggestions: namesOf(
        at(response.body, "autocomplete_results"),
        "suggestion",
      ),
    }),
  },
});

const stockEstimationOp = rainforestOperation({
  name: "stock-estimation",
  type: "stock_estimation",
  summary: "Cart-based inventory stock estimation for an Amazon ASIN, as JSON.",
  description:
    "Estimates available inventory (`stock_level`, `in_stock`, `min_quantity`, seller, and price) from the Amazon shopping cart for an ASIN's Buy Box winner or a specific `offer_id` from `offers`.",
  notes: [
    "Charges 4 credits per request due to the multiple cart requests Rainforest API performs internally.",
  ],
  examples: [{ input: { amazon_domain: "amazon.com", asin: "B073JYC4XM" } }],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
    offer_id: TEXT,
  },
  required: ["amazon_domain", "asin"],
  estimate: () => 4,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "stock_estimation")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      stock_estimation: {
        type: "object",
        properties: {
          asin: { type: "string" },
          in_stock: { type: "boolean" },
        },
        required: ["asin"],
      },
    },
    required: ["stock_estimation"],
  },
  capability: {
    name: "amazon.product.stock",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, asin: asked.asin };
    },
    output: ({ input, response }) => {
      const est = at(response.body, "stock_estimation");
      const inStock = at(est, "in_stock");
      return {
        asin: textOf(at(est, "asin")) ?? String(input.asin),
        in_stock: typeof inStock === "boolean" ? inStock : undefined,
        stock_level: wholeOf(at(est, "stock_level")),
        availability_message:
          textOf(at(est, "availability_message")) ?? textOf(at(est, "message")),
      };
    },
  },
});

const asinToGtinOp = rainforestOperation({
  name: "asin-to-gtin",
  type: "asin_to_gtin",
  summary: "Look up GTIN, EAN, UPC, or ISBN codes for an Amazon ASIN.",
  description:
    "Converts an Amazon `asin` on `amazon_domain` into its public-domain GTIN / EAN-13 / UPC-A / ISBN identifiers. Returns no result (HTTP 404 from Rainforest API, 0 credits) when no GTIN mapping is found.",
  examples: [{ input: { amazon_domain: "amazon.com", asin: "B073JYC4XM" } }],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
  },
  required: ["amazon_domain", "asin"],
  location: false,
  noResult: {
    when: ({ response }) =>
      response.status === 404 ||
      (response.status === 200 &&
        !filled(at(response.body, "asin_to_gtin_results"))),
    billed: false,
  },
  output: {
    type: "object",
    properties: {
      asin_to_gtin_results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            value: { type: "string" },
            format: { type: "string" },
          },
          required: ["value"],
        },
      },
    },
    required: ["asin_to_gtin_results"],
  },
  capability: {
    name: "amazon.product.gtin",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, asin: asked.asin };
    },
    output: ({ input, response }) => ({
      asin: String(input.asin),
      gtin: textOf(at(response.body, "asin_to_gtin_results", 0, "value")),
    }),
  },
});

const alsoBoughtOp = rainforestOperation({
  name: "also-bought",
  type: "also_bought",
  summary:
    "Products frequently bought alongside an Amazon ASIN (plus product metadata), as JSON.",
  description:
    "Retrieves also-bought recommendations and product metadata for an Amazon product specified by `asin` + `amazon_domain` or `url`.",
  examples: [{ input: { amazon_domain: "amazon.com", asin: "B073JYC4XM" } }],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
    url: URL_TEXT,
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 &&
      !filled(at(response.body, "also_bought")) &&
      !filled(at(response.body, "product")),
    billed: true,
  },
});

const sellerProfileOp = rainforestOperation({
  name: "seller-profile",
  type: "seller_profile",
  summary: "Amazon seller storefront profile and rating breakdown, as JSON.",
  description:
    "Retrieves an Amazon third-party seller's profile, business address, rating breakdown, and storefront metadata by `seller_id` + `amazon_domain` or `url`.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        seller_id: "A02211013Q5HP3OMSZC7W",
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    seller_id: TEXT,
    url: URL_TEXT,
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "seller_details")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      seller_details: { type: "object" },
    },
    required: ["seller_details"],
  },
  capability: {
    name: "amazon.seller.get",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, seller_id: asked.seller_id };
    },
    output: ({ input, response }) => {
      const s = at(response.body, "seller_details");
      const sellerId = String(input.seller_id);
      const domain = amazonDomainOf(input.country);
      const fallbackHost = domain instanceof Declined ? "amazon.com" : domain;
      return {
        seller_id: sellerId,
        name: textOf(at(s, "name")),
        url:
          textOf(at(s, "store_link")) ??
          `https://www.${fallbackHost}/sp?seller=${sellerId}`,
        about: textOf(at(s, "about_this_seller")),
        rating: num(at(s, "rating")),
        ratings_count: wholeOf(at(s, "ratings_total")),
        positive_percentage: wholeOf(at(s, "ratings_total_percentage")),
        phone: textOf(at(s, "phone")),
        business_name: textOf(at(s, "business_name")),
        business_address: textOf(at(s, "business_address")),
        logo_url: textOf(at(s, "logo")),
      };
    },
  },
});

const sellerProductsOp = rainforestOperation({
  name: "seller-products",
  type: "seller_products",
  summary: "Product catalog listed by an Amazon seller, as JSON.",
  description:
    "Retrieves product listings sold by an Amazon seller identified by `seller_id` + `amazon_domain` or `url`, with optional refinements and pagination.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        seller_id: "A02211013Q5HP3OMSZC7W",
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    seller_id: TEXT,
    url: URL_TEXT,
    refinements: TEXT,
  },
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "seller_products")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      seller_products: { type: "array", items: { type: "object" } },
    },
    required: ["seller_products"],
  },
});

const sellerFeedbackOp = rainforestOperation({
  name: "seller-feedback",
  type: "seller_feedback",
  summary: "Customer feedback ratings and comments for an Amazon seller.",
  description:
    "Retrieves paginated customer feedback entries (up to 5 per page) for an Amazon seller identified by `seller_id` + `amazon_domain`.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        seller_id: "A02211013Q5HP3OMSZC7W",
        page: 1,
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    seller_id: TEXT,
  },
  required: ["amazon_domain", "seller_id"],
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "seller_feedback")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      seller_feedback: { type: "array", items: { type: "object" } },
    },
    required: ["seller_feedback"],
  },
});

const storeOp = rainforestOperation({
  name: "store",
  type: "store",
  summary: "Amazon Brand Store page products and editorial sections, as JSON.",
  description:
    "Retrieves product and editorial listings from an Amazon Brand Store specified by `store_id` + `amazon_domain` (from `product.brand_store.id`) or `url`.",
  examples: [
    {
      input: {
        amazon_domain: "amazon.com",
        store_id: "70F3122D-4966-4242-A8A6-871C8D7E6F8B",
      },
    },
  ],
  properties: {
    amazon_domain: TEXT,
    store_id: TEXT,
    url: URL_TEXT,
  },
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 &&
      !filled(at(response.body, "store_results")) &&
      !filled(at(response.body, "editorial_results")),
    billed: true,
  },
});

const reviewsOp = rainforestOperation({
  name: "reviews",
  type: "reviews",
  summary: "Customer reviews for an Amazon product by ASIN or URL, as JSON.",
  description:
    "Requests customer reviews for an Amazon product (`asin` + `amazon_domain`, or `url`) with star, media, reviewer-type, and sort filters.",
  notes: [
    "Rainforest API may answer HTTP 503 (`provider_unavailable`, 0 credits) when Amazon review-page parsing incidents are active.",
  ],
  examples: [{ input: { amazon_domain: "amazon.com", asin: "B073JYC4XM" } }],
  properties: {
    amazon_domain: TEXT,
    asin: TEXT,
    gtin: TEXT,
    url: URL_TEXT,
    review_stars: {
      enum: [
        "all_stars",
        "five_star",
        "four_star",
        "three_star",
        "two_star",
        "one_star",
        "all_positive",
        "all_critical",
      ],
    },
    reviewer_type: { enum: ["all", "verified_purchase"] },
    sort_by: { enum: ["most_helpful", "most_recent"] },
    review_media_type: { enum: ["all_reviews", "media_reviews_only"] },
    search_string: TEXT,
  },
  paginated: true,
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "reviews")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      reviews: { type: "array", items: { type: "object" } },
    },
    required: ["reviews"],
  },
  capability: {
    name: "amazon.product.reviews",
    input: (asked) => {
      const domain = amazonDomainOf(asked.country);
      if (domain instanceof Declined) return domain;
      return { amazon_domain: domain, asin: asked.asin };
    },
    output: ({ response }) => ({
      reviews: entries(
        at(response.body, "reviews"),
        (r) => {
          const verified = at(r, "verified_purchase");
          return {
            id: textOf(at(r, "id")),
            title: textOf(at(r, "title")),
            text: textOf(at(r, "body")),
            rating: num(at(r, "rating")),
            author: textOf(at(r, "profile", "name")),
            date_text: textOf(at(r, "date", "raw")),
            verified_purchase:
              typeof verified === "boolean" ? verified : undefined,
          };
        },
        ["id", "text"],
      ),
    }),
  },
});

const categoriesOp: OperationDefinition = {
  name: "categories",
  meta: {
    summary: "List or search Amazon category IDs for a marketplace, as JSON.",
    description:
      "Lists top-level Amazon categories, browses child categories via `parent_id`, fetches one category by `id`, or searches across the category hierarchy with `search_term` for use in `search`, `category`, `bestsellers`, and `deals`. Pass at most one of `id`, `parent_id`, or `search_term`.",
    notes: [
      "Charges 1 credit per request. `id`, `parent_id`, and `search_term` are mutually exclusive.",
    ],
  },
  examples: [
    { input: { query: { domain: "amazon.com" } } },
    {
      input: {
        query: {
          domain: "amazon.com",
          type: "bestsellers",
          search_term: "appliances",
        },
      },
    },
  ],
  effect: "read",
  usage: creditsUsage(() => 1),
  cost: COST,
  input: parameters({
    query: {
      domain: TEXT,
      type: {
        enum: [
          "standard",
          "bestsellers",
          "gift_ideas",
          "most_wished_for",
          "movers_and_shakers",
          "new_releases",
          "deals",
        ],
      },
      id: TEXT,
      parent_id: TEXT,
      search_term: TEXT,
    },
    required: ["domain"],
  }),
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "categories")),
    billed: true,
  },
  output: {
    type: "object",
    properties: {
      categories: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
          },
          required: ["id", "name"],
        },
      },
    },
    required: ["categories"],
  },
  request: {
    method: "GET",
    path: "/categories",
  },
};

const productSample = (() => {
  const p = productFixture.response.body.product;
  return sampleOf({
    recorded_at: productFixture.recorded_at,
    input: productFixture.input,
    response: {
      body: {
        product: {
          asin: p.asin,
          title: p.title,
          brand: p.brand,
          link: p.link,
          rating: p.rating,
          ratings_total: p.ratings_total,
          main_image: p.main_image,
          buybox_winner: p.buybox_winner,
          feature_bullets: p.feature_bullets,
          bestsellers_rank: p.bestsellers_rank,
        },
      },
    },
  });
})();

export const rainforestapi: ProviderDefinition = {
  name: "rainforestapi",
  meta: {
    title: "Rainforest API",
    topics: ["ecommerce"],
    kind: "data",
    logo,
    summary:
      "Real-time Amazon product, search, seller, offers, bestsellers, deals, and stock data as JSON.",
    homepage: "https://www.rainforestapi.com",
    ask: [
      {
        say: "Get the Amazon US product details and Buy Box price for ASIN B073JYC4XM.",
        operation: "product",
        sample: productSample,
        reply:
          "**SanDisk 128GB Ultra MicroSDXC UHS-I Memory Card with Adapter** (`B073JYC4XM`, brand: `SANDISK`)\n\n- **Buy Box price:** $31.50 USD (Prime, In Stock, free shipping)\n- **Seller:** First Choice Online (Fulfilled by Amazon)\n- **Rating:** 4.7 / 5 across 865,041 ratings\n\nWant me to pull all seller offers or estimate cart stock for this ASIN?",
      },
      {
        say: "Search Amazon US for “memory cards” and list the top results with prices and ratings.",
        operation: "search",
        sample: sampleOf(searchFixture, ["search_results", "pagination"]),
        reply:
          "## Top Amazon US results for “memory cards”\n\n| # | ASIN | Product | Price | Rating | Monthly sales |\n|---|---|---|---|---|---|\n| 1 | `B0G8L1RNPF` | SANDISK 128GB Ultra microSD Card + Adapter, 195MB/s (Amazon's Choice) | $30.59 | 4.7 (2,834) | 10K+ bought in past month |\n| 2 | `B0GDQRNTF3` | SANDISK 128GB Extreme PRO SD Memory Card, 250MB/s (Best Seller) | $49.97 | 4.8 (1,791) | 10K+ bought in past month |\n| 3 | `B0GDQW8GQX` | SANDISK 256GB Extreme PRO SD Memory Card, 250MB/s (Best Seller) | $89.99 | 4.8 (1,791) | 7K+ bought in past month |\n\nPage 1 of 20. Want me to inspect one of these ASINs or fetch page 2?",
      },
      {
        say: "What are the top bestselling appliances on Amazon US right now?",
        operation: "bestsellers",
        sample: sampleOf(bestsellersFixture, [
          "bestsellers",
          "bestsellers_info",
          "pagination",
        ]),
        reply:
          "## Amazon US Appliances Bestsellers (top 3 of 50)\n\n| Rank | ASIN | Product | Price | Rating |\n|---|---|---|---|---|\n| 1 | `B0882ZJ48W` | GE XWFE Refrigerator Water Filter, 1-pack | $49.98 | 4.5 (43,742) |\n| 2 | `B00UXG4WR8` | everydrop by Whirlpool Ice & Water Refrigerator Filter 1 | — | 4.7 (109,620) |\n| 3 | `B071NFVVNG` | Samsung HAF-QIN/EXP Genuine Refrigerator Water Filter | $34.99 | 4.6 (47,087) |\n\nSubcategories include Dishwashers, Appliance Warranties, and Garbage Disposals & Compactors.",
      },
    ],
    keySource: {
      url: "https://app.rainforestapi.com/account",
      steps: [
        "Sign in to the Rainforest API dashboard and open your Account page.",
        "Copy your API key from the Account Details section.",
      ],
    },
  },
  hosts: ["https://api.rainforestapi.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "query", name: "api_key", value: "{key}" }] },
  failure,
  operations: [
    productOp,
    searchOp,
    offersOp,
    bestsellersOp,
    categoryOp,
    dealsOp,
    autocompleteOp,
    stockEstimationOp,
    asinToGtinOp,
    alsoBoughtOp,
    sellerProfileOp,
    sellerProductsOp,
    sellerFeedbackOp,
    storeOp,
    reviewsOp,
    categoriesOp,
  ],
};
