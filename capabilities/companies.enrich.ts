import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that enriches a company has in common: the company's domain in, and out its
// name, industry, size, LinkedIn page, country and a line about what it does. What a provider adds
// (funding, revenue, technologies, an address, subsidiaries) is named and shaped differently from
// one provider to the next, so it is not here; a caller who wants it asks for the provider's own
// answer.
export const companiesEnrich: CapabilityDefinition = {
  name: "companies.enrich",
  meta: {
    title: "Look up a company",
    topics: ["gtm"],
    subject: "companies",
    summary: "Find what a company does, how big it is and where.",
    description:
      "Asks the providers that serve it, one after another, for what they know of the company with this domain, until one knows it. Give the domain, such as `reddit.com`, not the company's name. Returns the company's name, domain, industry, number of employees, LinkedIn page, country and a short description, for whichever of them the provider has. A company no provider knows is not an error: the call ends with no result.",
    notes: [
      "Most providers charge for each company they know, and not for one they do not.",
      "`employee_count` is an estimate, and industries are named in each provider's own words.",
    ],
  },
  input: {
    type: "object",
    properties: { domain: { type: "string", minLength: 1 } },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      name: { type: "string" },
      domain: { type: "string" },
      industry: { type: "string" },
      employee_count: { type: "integer" },
      linkedin_url: { type: "string" },
      country: { type: "string" },
      description: { type: "string" },
    },
    required: ["name"],
  },
  examples: [
    { input: { domain: "apollo.io" } },
    { input: { domain: "reddit.com" } },
  ],
};
