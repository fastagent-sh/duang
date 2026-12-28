import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads an Amazon third-party seller profile has in common: seller_id and
// optional country in, and storefront name, url, description, rating, review count and business
// details out.
export const amazonSellerGet: CapabilityDefinition = {
  name: "amazon.seller.get",
  meta: {
    title: "Get an Amazon seller's profile",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch an Amazon third-party seller's storefront name, rating, description, contact and business details by seller ID.",
    description:
      "Asks the providers that serve it, one after another, for profile details of Amazon seller `seller_id` in two-letter `country` (`US` by default). Returns `seller_id`, `name`, `url`, and where available `about`, `rating`, `ratings_count`, `positive_percentage`, `phone`, `business_name`, `business_address` and `logo_url`. An unknown seller ends with no result.",
    notes: [
      "Obtain `seller_id` from `amazon.product.offers` before calling this capability.",
    ],
  },
  input: {
    type: "object",
    properties: {
      seller_id: { type: "string", pattern: "^[A-Z0-9]{6,25}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["seller_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      seller_id: { type: "string" },
      name: { type: "string" },
      url: { type: "string" },
      about: { type: "string" },
      rating: { type: "number" },
      ratings_count: { type: "integer" },
      positive_percentage: { type: "integer" },
      phone: { type: "string" },
      business_name: { type: "string" },
      business_address: { type: "string" },
      logo_url: { type: "string" },
    },
    required: ["seller_id", "name", "url"],
  },
  examples: [{ input: { seller_id: "A35BKAA6VXTYCT", country: "US" } }],
};
