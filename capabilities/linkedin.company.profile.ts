import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public LinkedIn company page has in common: the company page URL
// in, and name, description, website, industry, followers, size, location and logo out.
export const linkedinCompanyProfile: CapabilityDefinition = {
  name: "linkedin.company.profile",
  meta: {
    title: "Get a LinkedIn company profile",
    topics: ["social", "gtm"],
    subject: "linkedin",
    summary:
      "Fetch a public LinkedIn company page's name, description, followers, website, industry and headquarters.",
    description:
      "Asks the providers that serve it, one after another, for the public LinkedIn company profile at `url` (such as `https://www.linkedin.com/company/stripe/`). Returns `name`, and where available `id`, `handle`, `url`, `description`, `slogan`, `website`, `industry`, `followers`, `size`, `location` and `image_url`. An unknown page ends with no result.",
    notes: [
      "Pair with `linkedin.company.posts` to monitor recent company announcements and updates.",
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
      handle: { type: "string" },
      name: { type: "string" },
      url: { type: "string" },
      description: { type: "string" },
      slogan: { type: "string" },
      website: { type: "string" },
      industry: { type: "string" },
      followers: { type: "integer" },
      size: { type: "string" },
      location: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["name"],
  },
  examples: [{ input: { url: "https://www.linkedin.com/company/stripe/" } }],
};
