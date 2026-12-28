import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that enriches a person has in common: enough to tell who they are (an email
// address, a LinkedIn page, or a full name at a company), and out come their name, title, work
// email, LinkedIn page and the company they work at. What a provider adds (employment history,
// location, seniority, how sure it is of the match) is named and shaped differently from one
// provider to the next, so it is not here; a caller who wants it asks for the provider's own
// answer.
export const peopleEnrich: CapabilityDefinition = {
  name: "people.enrich",
  meta: {
    title: "Look up a person",
    topics: ["gtm"],
    subject: "people",
    summary: "Find who a person is and where they work.",
    description:
      "Asks the providers that serve it, one after another, for what they know of one person, until one knows them. Say who by an `email` address, a `linkedin_url`, or a `full_name` together with the `domain` of the company they work at, such as `reddit.com` (not the company's name). Returns the person's name, title, work email, LinkedIn page, company and the company's domain, for whichever of them the provider has. A person no provider knows is not an error: the call ends with no result.",
    notes: [
      "A provider charges only when it finds the person, or nothing at all, depending on the provider.",
      "A name with a company can match the wrong person. Give an email address or a LinkedIn page when there is one.",
    ],
  },
  input: {
    type: "object",
    properties: {
      email: { type: "string", minLength: 3 },
      linkedin_url: { type: "string", minLength: 1 },
      full_name: { type: "string", minLength: 1 },
      domain: { type: "string", minLength: 1 },
    },
    additionalProperties: false,
    anyOf: [
      { required: ["email"] },
      { required: ["linkedin_url"] },
      { required: ["full_name", "domain"] },
    ],
  },
  output: {
    type: "object",
    properties: {
      full_name: { type: "string" },
      title: { type: "string" },
      email: { type: "string" },
      linkedin_url: { type: "string" },
      company: { type: "string" },
      domain: { type: "string" },
    },
    required: ["full_name"],
  },
  examples: [
    { input: { email: "jane.doe@example.com" } },
    { input: { full_name: "Jane Doe", domain: "apollo.io" } },
  ],
};
