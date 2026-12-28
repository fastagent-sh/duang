import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Zhihu user profile has in common: url_token in, and url_token,
// id, name, headline, followers, answers, articles, url and avatar out.
export const zhihuUserProfile: CapabilityDefinition = {
  name: "zhihu.user.profile",
  meta: {
    title: "Get a Zhihu user's profile",
    topics: ["social"],
    subject: "zhihu",
    summary:
      "Fetch a public Zhihu member's name, headline, follower count, answer count and article count.",
    description:
      "Asks the providers that serve it, one after another, for the public Zhihu profile with `url_token` (the slug in `zhihu.com/people/<url_token>`). Returns `url_token`, `name`, and where available `id`, `headline`, `followers`, `answers`, `articles`, `url` and `image_url`. An unknown account ends with no result.",
    notes: ["Accepts the Zhihu profile URL slug such as `zhihuadmin`."],
  },
  input: {
    type: "object",
    properties: {
      url_token: { type: "string", minLength: 1 },
    },
    required: ["url_token"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      url_token: { type: "string" },
      id: { type: "string" },
      name: { type: "string" },
      headline: { type: "string" },
      followers: { type: "integer" },
      answers: { type: "integer" },
      articles: { type: "integer" },
      url: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["url_token", "name"],
  },
  examples: [{ input: { url_token: "zhihuadmin" } }],
};
