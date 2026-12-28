import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Taobao/Tmall listings has in common: a keyword query and
// optional limit, returning matching items with id, title, price (CNY), shop, location, sales, url.
export const taobaoProductsSearch: CapabilityDefinition = {
  name: "taobao.products.search",
  meta: {
    title: "Search Taobao & Tmall products",
    topics: ["ecommerce"],
    subject: "taobao",
    summary:
      "Search Taobao and Tmall product listings with CNY prices, shops, locations and order counts.",
    description:
      "Asks the providers that serve it, one after another, for Taobao and Tmall items matching `query`, up to `limit` items (20 unless another is given). Returns `products`, each with `id`, `title`, `url`, and where available `price_cny`, `shop`, `location`, `sales_text` and `image_url`. A query that finds nothing ends with no result.",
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
            location: { type: "string" },
            sales_text: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["products"],
  },
  examples: [
    { input: { query: "phone" } },
    { input: { query: "咖啡机", limit: 10 } },
  ],
};
