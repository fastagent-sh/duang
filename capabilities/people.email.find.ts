import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that finds an email from a name has in common: a person's full name and the
// domain of the company they work at in, an email address out. What a provider adds to that (a score, how
// it was verified) means something different from one provider to the next, so it is not here; a
// caller who wants it asks for the provider's own answer.
export const peopleEmailFind: CapabilityDefinition = {
  name: "people.email.find",
  meta: {
    title: "Find a work email",
    topics: ["gtm"],
    subject: "people",
    summary: "Find a person's work email address from their name and company.",
    description:
      "Asks the providers that serve it, one after another, until one finds the address of the person with this full name at the company with this domain. A provider that has no match is not an error: when none has, the call ends with no result. Give the domain, such as `reddit.com`, not the company's name.",
    notes: [
      "Most providers charge only when they find an address.",
      "An address may be a guess from the company's usual pattern: check it before sending anything that matters.",
    ],
  },
  input: {
    type: "object",
    properties: {
      full_name: { type: "string", minLength: 1 },
      domain: { type: "string", minLength: 1 },
    },
    required: ["full_name", "domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { email: { type: "string", minLength: 3 } },
    required: ["email"],
  },
  examples: [
    { input: { full_name: "Jane Doe", domain: "reddit.com" } },
    { input: { full_name: "Patrick Collison", domain: "stripe.com" } },
  ],
};
