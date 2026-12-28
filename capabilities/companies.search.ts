import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches for companies has in common: filters on the name, the domain,
// where the company is, its size and keywords about it, and a list of companies in which each has a
// name. What a provider adds (the domain under its own name, the website, an identifier, the
// phone) is named and shaped differently from one provider to the next, so it is not here; it comes
// through in each company, and a caller who wants more asks for the provider's own answer.
export const companiesSearch: CapabilityDefinition = {
  name: "companies.search",
  meta: {
    title: "Find companies",
    topics: ["gtm"],
    subject: "companies",
    summary: "Find companies by name, place, size and keywords.",
    description:
      "Asks the providers that serve it, one after another, for companies that match the filters, until one finds some. Give at least one of `name`, `domains` (such as `reddit.com`), `locations` (where the company is based: cities, states or countries, such as `berlin` or `california`), `employee_ranges` (a range of employees as `from,to`, such as `11,50`) or `keywords`. `limit` is how many companies, 1 to 100, and is up to the provider when it is not given. Returns the companies: a name for each, with what else the provider shows of a company. A search that finds none is not an error: the call ends with no result.",
    notes: [
      "A provider may charge for each page of companies it returns, and for a search that finds none.",
      "Providers name a company's domain and website differently, so read them from each company as the provider gives them.",
    ],
  },
  input: {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1 },
      domains: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      locations: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      employee_ranges: {
        type: "array",
        items: { type: "string", pattern: "^[0-9]+,[0-9]+$" },
        minItems: 1,
      },
      keywords: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    additionalProperties: false,
    anyOf: [
      { required: ["name"] },
      { required: ["domains"] },
      { required: ["locations"] },
      { required: ["employee_ranges"] },
      { required: ["keywords"] },
    ],
  },
  output: {
    type: "object",
    properties: {
      companies: {
        type: "array",
        items: {
          type: "object",
          properties: { name: { type: "string" } },
          required: ["name"],
        },
      },
    },
    required: ["companies"],
  },
  examples: [
    {
      input: { employee_ranges: ["11,50"], locations: ["germany"], limit: 10 },
    },
    { input: { name: "apollo" } },
  ],
};
