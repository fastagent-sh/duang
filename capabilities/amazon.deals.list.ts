import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonDealsList: CapabilityDefinition = {
  name: "amazon.deals.list",
  meta: {
    title: "List active Amazon deals",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch active Amazon Today's Deals with deal price, list price, discount percentage, badge and URL.",
    description:
      "Fetches active Amazon promotional deals in two-letter `country` (`US` by default), optionally narrowed by `category_id` and `limit` (20 unless another is given). Returns `deals`, each with `asin`, `title`, `url`, and where available `price`, `list_price`, `currency`, `percent_off`, `deal_type`, `is_lightning`, `badge` and `image_url`.",
  },
  input: {
    type: "object",
    properties: {
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      category_id: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 40 },
    },
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      deals: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            price: { type: "number" },
            list_price: { type: "number" },
            currency: { type: "string" },
            percent_off: { type: "integer" },
            deal_type: { type: "string" },
            is_lightning: { type: "boolean" },
            badge: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["asin", "title", "url"],
        },
      },
    },
    required: ["deals"],
  },
  examples: [{ input: { country: "US", limit: 10 } }],
};
