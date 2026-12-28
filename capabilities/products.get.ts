import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that resolves a single product page URL has in common: the URL in, and the
// product's title, brand, description, price, currency, availability, merchant and image out.
export const productsGet: CapabilityDefinition = {
  name: "products.get",
  meta: {
    title: "Look up a product by URL",
    topics: ["ecommerce"],
    subject: "products",
    summary:
      "Get structured details, price, brand, and availability for a product page URL.",
    description:
      "Asks the providers that serve it, one after another, for structured product details of the page at `url`. Returns `title` and, where the provider says them, `id`, `brand`, `description`, `price`, `currency`, `availability`, `merchant`, `category`, `url` and `image_url`. A product URL no provider recognizes ends with no result.",
    notes: [
      "Prices and stock status reflect the latest offer available from the provider.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      brand: { type: "string" },
      description: { type: "string" },
      price: { type: "number" },
      currency: { type: "string" },
      availability: { type: "string" },
      merchant: { type: "string" },
      category: { type: "string" },
      url: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["title"],
  },
  examples: [
    {
      input: {
        url: "https://buy.trychannel3.com/0f17cd44-4168-5600-8fbd-0b7f4b3ee577",
      },
    },
  ],
};
