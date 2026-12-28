import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches JD.com listings has in common: a keyword query and optional
// limit, returning matching products with id, title, price (CNY), shop, comments, url and image.
export const jdProductsSearch: CapabilityDefinition = {
  name: "jd.products.search",
  meta: {
    title: "Search JD.com products",
    topics: ["ecommerce"],
    subject: "jd",
    summary:
      "Search JD.com product listings with CNY prices, shops, review counts and product URLs.",
    description:
      "Asks the providers that serve it, one after another, for JD.com products matching `query`, up to `limit` items (20 unless another is given). Returns `products`, each with `id`, `title`, `url`, and where available `price_cny`, `shop`, `comments_text`, `good_rate_pct` and `image_url`. A query that finds nothing ends with no result.",
    notes: ["Prices are reported in Chinese Yuan (CNY)."],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      products: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            price_cny: { type: "number" },
            shop: { type: "string" },
            comments_text: { type: "string" },
            good_rate_pct: { type: "number" },
            image_url: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["products"],
  },
  examples: [
    { input: { query: "手机" } },
    { input: { query: "机械键盘", limit: 10 } },
  ],
};
