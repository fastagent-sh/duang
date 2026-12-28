import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches for people has in common: filters on the job title, where they
// are, the company's domain and a keyword, and a list of people in which each has a first name and a
// title. A search is for finding who to look at next, and providers give little of a person before
// they are enriched: some hide the last name, the email and the phone until then. What a provider
// adds (an identifier for the person, the company, whether it has an email) is named and shaped
// differently from one provider to the next, so it is not here; it comes through in each person,
// and a caller who wants more asks for the provider's own answer.
export const peopleSearch: CapabilityDefinition = {
  name: "people.search",
  meta: {
    title: "Find people",
    topics: ["gtm"],
    subject: "people",
    summary: "Find people by job title, place and company.",
    description:
      "Asks the providers that serve it, one after another, for people who match the filters, until one finds some. Give at least one of `titles` (any of them matches), `locations` (cities, states or countries, such as `berlin` or `california`), `company_domains` (such as `reddit.com`) or `keywords`. `limit` is how many people, 1 to 100, and is up to the provider when it is not given. Returns the people: a first name and a title for each, with what else the provider shows of a person. A search that finds no one is not an error: the call ends with no result.",
    notes: [
      "A provider may not show a person's last name, email or phone in a search, to charge for them when the person is enriched: use `people.enrich` with what the search gave for the rest.",
      "Providers differ in what a title match means: a search for `marketing manager` may include `content marketing manager`.",
    ],
  },
  input: {
    type: "object",
    properties: {
      titles: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      locations: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      company_domains: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
      },
      keywords: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    additionalProperties: false,
    anyOf: [
      { required: ["titles"] },
      { required: ["locations"] },
      { required: ["company_domains"] },
      { required: ["keywords"] },
    ],
  },
  output: {
    type: "object",
    properties: {
      people: {
        type: "array",
        items: {
          type: "object",
          properties: {
            first_name: { type: "string" },
            title: { type: "string" },
          },
        },
      },
    },
    required: ["people"],
  },
  examples: [
    { input: { titles: ["head of marketing"], locations: ["germany"] } },
    { input: { company_domains: ["apollo.io"], limit: 10 } },
  ],
};
