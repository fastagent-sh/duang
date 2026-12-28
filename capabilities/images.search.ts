import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches the web for images has in common: a query, how many images to
// give, and the images found, each with its address, the page it is on and its size where the
// provider says it. Searching by an image, and what a provider adds (the colors, the license, a
// related search), are not here.
export const imagesSearch: CapabilityDefinition = {
  name: "images.search",
  meta: {
    title: "Search for images",
    topics: ["web"],
    subject: "web",
    summary: "Search the web for images that match a query.",
    description:
      "Asks the providers that serve it, one after another, for images that match the query, and returns them, each with the address of the image (`image_url`) and, where the provider says them, the page it is on (`page_url`), its `title`, its `width` and `height` in pixels and the address of a `thumbnail_url`. `limit` is how many images, up to 20; a provider may give fewer. A query that finds nothing is not an error: the call ends with no result.",
    notes: [
      "An image is the property of whoever made it: a provider does not say what the license of an image is.",
      "Some providers give at most ten images for a search.",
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
            image_url: { type: "string" },
            page_url: { type: "string" },
            title: { type: "string" },
            width: { type: "integer" },
            height: { type: "integer" },
            thumbnail_url: { type: "string" },
          },
          required: ["image_url"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "golden retriever puppy" } },
    { input: { query: "northern lights over a lake", limit: 5 } },
  ],
};
