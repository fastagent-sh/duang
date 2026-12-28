import {
  at,
  filled,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { entries, listOf, num, type Serves, serving, textOf } from "../serve";
import detailFixture from "./fixtures/get-product-detail.json" with {
  type: "json",
};
import lookupFixture from "./fixtures/lookup-product.json" with {
  type: "json",
};
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Channel3 is a catalog of products from online stores, kept current: a search by words, by a
// photo or by the products that are like another, with the price, the offers from each store, the
// brand, the category and the reviews, and a link for each that pays its sender a commission when
// someone buys.
//
// Channel3's pricing (channel3.ai/docs/pricing) charges 1 credit per successful call to `search`,
// `browse`, `image-search`, `similar`, `lookup-product`, and `get-sticker`, and nothing for
// reading product details, reviews, brands, categories, and websites. Its responses carry no
// credit field or header, so each priced operation is metered at 1 credit on 2xx. Account-scoped
// writes/reads (`collections`, `price-alerts`, `price-tracking`, `product-subscriptions`,
// `monetize-url`, `reporting/*`, `submit-product-review`) and unbounded operations
// (`find-products-in-image`, `conversations*`) are not metered or sold.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 403 (`{"message":"Forbidden"}`, read as a refused credential by default), and 429 is the rate
// limit.

const ONE_CREDIT: UsageDefinition = {
  meters: {
    credits: {
      estimate: () => 1,
      count: ({ response }) =>
        response.status >= 200 && response.status < 300 ? 1 : 0,
    },
  },
};

const FREE: UsageDefinition = { meters: {} };

const PRICED_OPERATIONS = new Set([
  "search",
  "browse",
  "image-search",
  "similar",
  "lookup-product",
  "get-sticker",
]);

const FREE_OPERATIONS = new Set([
  "get-product-detail",
  "list-product-reviews",
  "search-brands",
  "list-brands",
  "get-brand-detail",
  "search-categories",
  "list-categories",
  "get-category",
  "search-websites",
  "list-websites",
  "get-website-detail",
]);

function metered(operation: OperationDefinition): OperationDefinition {
  if (PRICED_OPERATIONS.has(operation.name))
    return { ...operation, usage: ONE_CREDIT };
  if (FREE_OPERATIONS.has(operation.name)) return { ...operation, usage: FREE };
  return operation;
}

/**
 * A page is asked for with the token the last one gave, in the query (`cursor`) or, for a search,
 * in its body (`page_token`).
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const cursor = at(response.body, "next_cursor");
    if (typeof cursor === "string" && cursor !== "")
      return { query: { ...input.query, cursor } };
    const token = at(response.body, "next_page_token");
    if (typeof token !== "string" || token === "") return null;
    return input.body !== undefined
      ? { body: { ...(input.body as object), page_token: token } }
      : { query: { ...input.query, page_token: token } };
  },
};

/** What takes a page's token is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    const body = properties.body as
      | { properties?: Record<string, unknown> }
      | undefined;
    return one.fields.cursor === "query" ||
      one.fields.page_token === "query" ||
      body?.properties?.page_token !== undefined
      ? { ...operation, pagination: PAGES }
      : operation;
  });
}

// What a search is to a capability. A product's offers are the shops that sell it, and the first is
// the one that is given. A product with no offer has no page to buy it at and is left out.
const SERVES: Record<string, Serves> = {
  search: {
    capability: {
      name: "products.search",
      input: (asked) => ({ body: { query: asked.query, limit: asked.limit } }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "products"),
          (item) => {
            const images = listOf(at(item, "images"));
            const main =
              images.find((one) => at(one, "is_main_image") === true) ??
              images[0];
            return {
              title: textOf(at(item, "title")),
              url: textOf(at(item, "offers", 0, "url")),
              merchant: textOf(at(item, "offers", 0, "domain")),
              price: num(at(item, "offers", 0, "price", "price")),
              currency: textOf(at(item, "offers", 0, "price", "currency")),
              image_url: textOf(at(main, "url")),
            };
          },
          ["title", "url"],
        ),
      }),
    },
    // A search with no product is an empty list.
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "products")),
    },
  },
  "lookup-product": {
    capability: {
      name: "products.get",
      input: (asked) => ({ body: { url: asked.url } }),
      output: ({ response }) => {
        const product = at(response.body, "product");
        const images = listOf(at(product, "images"));
        const main =
          images.find((one) => at(one, "is_main_image") === true) ?? images[0];
        const offer = at(product, "offers", 0);
        return {
          id: textOf(at(product, "id")),
          title: textOf(at(product, "title")),
          brand: textOf(at(product, "brands", 0, "name")),
          description: textOf(at(product, "description")),
          price: num(at(offer, "price", "price")),
          currency: textOf(at(offer, "price", "currency")),
          availability: textOf(at(offer, "availability")),
          merchant: textOf(at(offer, "domain")),
          category: textOf(at(product, "category", "title")),
          url: textOf(at(offer, "url")),
          image_url: textOf(at(main, "url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "product"))),
    },
  },
};

export const channel3: ProviderDefinition = {
  name: "channel3",
  meta: {
    title: "Channel3",
    topics: ["ecommerce"],
    kind: "data",
    logo,
    summary:
      "A catalog of products from online stores: search by words or photo, prices and offers, brands, reviews and price alerts.",
    homepage: "https://trychannel3.com",
    documentation: "https://channel3.ai/docs",
    ask: [
      {
        say: "Find waterproof hiking boots under $150 for women, in stock now.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Waterproof women's hiking boots under $150 (in stock)\n\n| Product | Brand | Price | Retailer | Status |\n|---|---|---|---|---|\n| **Adventurer Womens Waterproof Hiking Boots** (`Vz7JM7m`) | Mountain Warehouse | **$29.99** ~~$89.99~~ | mountainwarehouse.com | In stock |\n| **Storm Womens Isogrip Waterproof Hiking Boots** (`22tWiUw`) | Mountain Warehouse | **$91.00** ~~$198.00~~ | next.us | In stock |\n| **Women's Terrain Mid Waterproof Hiking Boots** (`5PoTf5b`) | Ariat | **$139.99** | tractorsupply.com | In stock |\n\nThe Mountain Warehouse **Adventurer** is the lowest-priced match at $29.99 (67% off its $89.99 list price).\n\nWant me to pull full specs, sizes, and reviews for any of these boots?",
      },
      {
        say: "What is the best price for this product page across stores?",
        operation: "lookup-product",
        sample: sampleOf(lookupFixture),
        reply:
          "## Offer lookup for Adventurer Womens Waterproof Hiking Boots (`Vz7JM7m`)\n\n| Retailer | Price | List price | Availability |\n|---|---|---|---|\n| **mountainwarehouse.com** | **$29.99 USD** | $89.99 USD | In stock |\n\n- **Brand**: Mountain Warehouse · **Category**: Apparel & Accessories › Shoes › Boots\n- **Key features**: Waterproof, durable lightweight synthetic upper, cushioned footbed\n\nWant me to search for similar waterproof hiking boots to compare alternatives?",
      },
      {
        say: "Show full specs, variants, and ratings for product Vz7JM7m.",
        operation: "get-product-detail",
        sample: sampleOf(detailFixture),
        reply:
          "## Product details: Adventurer Womens Waterproof Hiking Boots (`Vz7JM7m`)\n\n- **Rating**: **4.6 / 5** across **1,444** reviews\n- **Current offer**: **$29.99** (was $89.99) at `mountainwarehouse.com` — In stock, new\n- **Selected color**: Dark Purple (other colors include Beige, Black, Dark Grey)\n- **In-stock sizes shown**: 5, 6, 6.5\n\n| Attribute | Value |\n|---|---|\n| Upper / lining | Synthetic & knit upper, mesh lining |\n| Outsole | Rubber with rubber lugs |\n| Cut & closure | High-top, lace-up, low heel |\n| Features | Arch support, cushioned, lightweight, waterproof |\n\nWant me to list customer reviews for `Vz7JM7m` or check another color variant?",
      },
    ],
    limits: [
      "Channel3 takes credits from the team's own account: 1 for a search, a lookup, an image search or a conversation turn, and 1000 are free each month; reading brands, categories and reviews is free.",
      "A key has a daily quota and a rate by its plan, 10 searches a second and 10,000 requests a day at first, and Channel3 answers 429 beyond it.",
      "It does not reach the client tokens of a browser conversation, which are credentials, or Stripe Projects, the UCP profiles and the health check.",
      "A price watch, a product subscription or a collection is kept in the team's account until it is deleted.",
    ],
    keySource: {
      url: "https://trychannel3.com/dashboard",
      steps: [
        "Create a developer account at Channel3, or sign in.",
        "Open the dashboard and copy the API key.",
      ],
    },
  },
  hosts: ["https://api.trychannel3.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "x-api-key", value: "{key}" }],
  },
  operations: serving(paged(), SERVES).map(metered),
};
