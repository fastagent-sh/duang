import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches products for sale has in common: a query, how many products to
// give, and the products found, each with its name, the page to buy it at and its price where the
// provider says it. What a provider adds (the offers of every store, the variants, the reviews, the
// delivery) is named and shaped by the provider, so it is not here.
export const productsSearch: CapabilityDefinition = {
  name: "products.search",
  meta: {
    title: "Search for products",
    topics: ["ecommerce"],
    subject: "products",
    summary: "Search products for sale online for a query, with their prices.",
    description:
      "Asks the providers that serve it, one after another, for products that match the query, and returns them, each with its `title`, the address of a page that sells it or shows it (`url`) and, where the provider says them, the shop (`merchant`), the `price` as a number with its `currency`, and the `image_url`. `limit` is how many products, up to 20; a provider may give fewer. A query that finds nothing is not an error: the call ends with no result.",
    notes: [
      "A provider that searches a shopping engine gives the address of the engine's page for the product, which leads to its shops; one that keeps a catalog gives a shop's own page.",
      "A price is what the provider shows now, in the currency it says; a provider that does not say the currency gives none.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            url: { type: "string" },
            merchant: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["title", "url"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "mechanical keyboard" } },
    { input: { query: "waterproof hiking boots women", limit: 5 } },
  ],
};
