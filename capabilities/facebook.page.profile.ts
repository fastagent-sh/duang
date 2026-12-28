import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public Facebook page has in common: page URL in, and id, name,
// url, category, intro, website, followers and likes out.
export const facebookPageProfile: CapabilityDefinition = {
  name: "facebook.page.profile",
  meta: {
    title: "Get a Facebook page profile",
    topics: ["social"],
    subject: "facebook",
    summary:
      "Fetch a public Facebook page's name, category, bio, website, follower count and like count.",
    description:
      "Asks the providers that serve it, one after another, for the public Facebook page at `url` (such as `https://www.facebook.com/NASA`). Returns `name`, and where available `id`, `url`, `category`, `intro`, `website`, `followers`, `likes` and `image_url`. An unknown or gated page ends with no result.",
    notes: ["Only public Facebook pages and profiles can be read."],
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
      name: { type: "string" },
      url: { type: "string" },
      category: { type: "string" },
      intro: { type: "string" },
      website: { type: "string" },
      followers: { type: "integer" },
      likes: { type: "integer" },
      image_url: { type: "string" },
    },
    required: ["name"],
  },
  examples: [{ input: { url: "https://www.facebook.com/NASA" } }],
};
