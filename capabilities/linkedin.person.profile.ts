import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public LinkedIn person profile has in common: the profile URL
// in, and the person's name, location, summary, followers and current company out.
export const linkedinPersonProfile: CapabilityDefinition = {
  name: "linkedin.person.profile",
  meta: {
    title: "Get a LinkedIn person's profile",
    topics: ["social", "gtm"],
    subject: "linkedin",
    summary:
      "The public profile of a person on LinkedIn: name, location, summary and followers.",
    description:
      "Asks the providers that serve it, one after another, for the public LinkedIn profile at `url` (such as `https://www.linkedin.com/in/jane-doe-example`). Returns `name` and, where the provider says them, `location`, `about`, `followers`, `company` and `image_url`. A profile that does not exist or is not public ends with no result.",
    notes: [
      "Only public profile fields are returned; private contact details are not included.",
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
      name: { type: "string" },
      location: { type: "string" },
      about: { type: "string" },
      followers: { type: "integer" },
      company: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["name"],
  },
  examples: [
    { input: { url: "https://www.linkedin.com/in/jane-doe-example" } },
    { input: { url: "https://www.linkedin.com/in/jane-doe-example" } },
  ],
};
