import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const ebayProductsSearch: CapabilityDefinition = {
  name: "ebay.products.search",
  meta: {
    title: "Search eBay listings",
    topics: ["ecommerce"],
    subject: "ebay",
    summary:
      "Search eBay active or sold listings with price, condition, shipping, quantity sold, and seller feedback.",
    description:
      "Searches eBay product listings for `query`. Pass `sold: true` to restrict results to completed sold listings (useful for comps and resale pricing), `condition` for item condition, and `sort` to order results. Returns `products` with title, URL, extracted price, condition, shipping, buying format, quantity sold, and seller metrics.",
  },
  examples: [
    { input: { query: "coffee machine", limit: 10 } },
    { input: { query: "nintendo switch oled", sold: true, sort: "price_asc" } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      sold: {
        type: "boolean",
        description: "Set true to return sold/completed listings only.",
      },
      condition: {
        type: "string",
        enum: ["new", "used", "refurbished"],
      },
      sort: {
        type: "string",
        enum: ["best_match", "price_asc", "price_desc", "newly_listed"],
      },
      page: { type: "integer", minimum: 1 },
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
            product_id: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            url: { type: "string", minLength: 1 },
            price: { type: "number" },
            old_price: { type: "number" },
            condition: { type: "string" },
            shipping: { type: "string" },
            returns: { type: "string" },
            buying_format: { type: "string" },
            quantity_sold: { type: "integer" },
            seller_username: { type: "string" },
            seller_feedback_pct: { type: "number" },
            image_url: { type: "string" },
          },
          required: ["title", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["products"],
    additionalProperties: false,
  },
};
