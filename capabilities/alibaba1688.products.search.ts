import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches 1688 wholesale & factory listings has in common: keyword query
// and optional limit in, and wholesale offers with id, title, price_cny, supplier, factory flag,
// sales volume and product URL out.
export const alibaba1688ProductsSearch: CapabilityDefinition = {
  name: "alibaba1688.products.search",
  meta: {
    title: "Search 1688 wholesale products",
    topics: ["ecommerce"],
    subject: "alibaba-1688",
    summary:
      "Search Alibaba 1688 Chinese wholesale and factory product listings with CNY prices and suppliers.",
    description:
      "Asks the providers that serve it, one after another, for wholesale listings on 1688.com matching `query`, up to `limit` items (20 unless another is given). Returns `products`, each with `id`, `title`, `url`, and where available `price_cny`, `supplier`, `is_factory`, `sales_count` and `image_url`. A query with no listings ends with no result.",
    notes: [
      "Prices are reported in Chinese Yuan (CNY) for wholesale sourcing.",
    ],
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
            supplier: { type: "string" },
            is_factory: { type: "boolean" },
            sales_count: { type: "integer" },
            image_url: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["products"],
  },
  examples: [{ input: { query: "咖啡机", limit: 10 } }],
};
