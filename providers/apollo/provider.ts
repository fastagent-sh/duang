import {
  type Answered,
  at,
  filled,
  type Input,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { logo } from "./logo";

// Apollo is a database of people and companies, to search and to enrich. It is served only by a
// team's own connection: there is no `usage` yet, so nothing of it is metered or sold.
//
// Every parameter of every endpoint is in the query, even for a POST, and a list is the name with
// `[]` written once for each item. Credits: enriching a person takes one when Apollo returns
// demographics or an email (nine with a mobile phone, which is not offered here: it is delivered
// later, to a webhook or by polling) and none when nothing is found; enriching a company takes one;
// searching people takes none, and searching companies takes one for each page.
//
// Written from Apollo's documentation and its OpenAPI, and checked against recorded responses
// (fixtures/, recorded with record.ts): an unknown key is a 401, which is read as a refused
// credential by default. Every success is taken from the documentation and not seen, because
// Apollo wants a key and a paid plan for them: the shape of a match, an enrichment and each list;
// the 403 of a plan or key that may not use an endpoint (read as a refused credential); the 429 of
// the hourly limit (read as the rate limit); and what a person who is not matched looks like.
// Apollo says that a match Apollo could not make is a 200 whose `match_confidence` is `none`, and
// does not say whether the `person` is then null or present; both are read as no result.
//
// Searching people finds people but does not name them: it gives the first name, an obscured last
// name, the title and the company's name. Enriching a person (with the `id` it returns) is what
// gives the rest.
/** A 200 that has nothing under `field`. */
const empty =
  (field: string) =>
  ({ response }: Answered): boolean =>
    response.status === 200 && !filled(at(response.body, field));

/** The page asked for, the first when none was. */
const pageOf = (input: Input): number =>
  typeof input.query.page === "number" ? input.query.page : 1;

export const apollo: ProviderDefinition = {
  name: "apollo",
  meta: {
    title: "Apollo",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary: "Search and enrich people and companies.",
    homepage: "https://www.apollo.io",
    ask: [
      {
        say: "Find heads of marketing at SaaS companies in Berlin with 50 to 200 employees.",
        operation: "search-people",
        sample: {
          input: {
            query: {
              "person_titles[]": ["head of marketing"],
              "person_locations[]": ["Berlin, Germany"],
              q_keywords: "SaaS",
              "organization_num_employees_ranges[]": ["50,200"],
              per_page: 3,
            },
          },
          body: {
            people: [
              {
                id: "66f1a2c4b8d3e90001a7c101",
                first_name: "Lena",
                last_name_obfuscated: "Sc***r",
                title: "Head of Marketing",
                organization: { name: "Taskwise" },
                has_email: true,
                has_direct_phone: "Yes",
              },
              {
                id: "66f1a2c4b8d3e90001a7c102",
                first_name: "Jonas",
                last_name_obfuscated: "We***n",
                title: "Head of Marketing",
                organization: { name: "Brightloop" },
                has_email: true,
                has_direct_phone:
                  "Maybe: please request direct dial via people/bulk_match",
              },
              {
                id: "66f1a2c4b8d3e90001a7c103",
                first_name: "Mara",
                last_name_obfuscated: "Ko***z",
                title: "Head of Growth Marketing",
                organization: { name: "Fieldnote" },
                has_email: true,
                has_direct_phone: "Yes",
              },
            ],
            total_entries: 214,
          },
        },
        reply:
          "## Heads of marketing in Berlin\n\nApollo found **214** matches at SaaS companies with 50 to 200 employees. The first three:\n\n| Name | Title | Company | Email on file |\n|---|---|---|---|\n| Lena Sc***r | Head of Marketing | Taskwise | Yes |\n| Jonas We***n | Head of Marketing | Brightloop | Yes |\n| Mara Ko***z | Head of Growth Marketing | Fieldnote | Yes |\n\nApollo hides last names and addresses in a search. I can look each person up to get their full name and email.\n\nWant me to start with these three?",
      },
      {
        say: "Tell me about the company behind acme.com: its size and industry.",
        operation: "enrich-organization",
        sample: {
          input: { query: { domain: "acme.com" } },
          body: {
            organization: {
              name: "Acme",
              primary_domain: "acme.com",
              website_url: "http://www.acme.com",
              industry: "computer software",
              estimated_num_employees: 120,
              founded_year: 2016,
              city: "Berlin",
              country: "Germany",
              linkedin_url: "http://www.linkedin.com/company/acme",
            },
          },
        },
        reply:
          "## Acme\n\n| Field | Value |\n|---|---|\n| **Industry** | Computer software |\n| **Employees** | About 120 |\n| **Founded** | 2016 |\n| **Location** | Berlin, Germany |\n| **Website** | acme.com |\n| **LinkedIn** | linkedin.com/company/acme |\n\nWant me to find the heads of marketing there?",
      },
    ],
    documentation: "https://docs.apollo.io/reference/apollo-api",
    keySource: {
      url: "https://developer.apollo.io/#/keys",
      steps: [
        "Sign in to Apollo and open the API keys page of the developer settings.",
        "Create a key that may use the endpoints you want, or a master key, and copy it.",
      ],
    },
  },
  hosts: ["https://api.apollo.io"],
  headers: { Accept: "application/json" },
  // In a header, so that the key is in no address that is logged.
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: [
    {
      name: "match-person",
      meta: {
        summary: "One person in Apollo's database, with their title and email.",
        description:
          "Finds the person Apollo has that best matches what is given and returns them: name, title, company, LinkedIn page and work email, with the rest of what Apollo knows. The more is given, the better the match: an `email`, a `linkedin_url` or an Apollo `id` finds one person, and a name with the company's `domain` or `organization_name` usually does. A name alone may match no one, or the wrong person: `match_confidence` of the answer says how sure Apollo is.",
        notes: [
          "Apollo takes a credit from the team's own account when it returns the person's details or work email, and none when it finds no one.",
          "Personal emails and mobile phone numbers are not offered: Apollo delivers a phone number later, to a webhook.",
        ],
      },
      examples: [
        { input: { query: { name: "Jane Doe", domain: "apollo.io" } } },
        { input: { query: { email: "jane.doe@example.com" } } },
      ],
      effect: "read",
      input: parameters({
        query: {
          first_name: { type: "string", minLength: 1 },
          last_name: { type: "string", minLength: 1 },
          name: { type: "string", minLength: 1 },
          email: { type: "string", minLength: 3 },
          organization_name: { type: "string", minLength: 1 },
          domain: { type: "string", minLength: 1 },
          id: { type: "string", minLength: 1 },
          linkedin_url: { type: "string", minLength: 1 },
          reveal_phone_number: {
            const: false,
            description:
              "Apollo delivers a phone number later, to a webhook, which a call cannot receive.",
          },
        },
      }),
      capability: {
        name: "people.enrich",
        input: (asked) => ({
          query: {
            name: asked.full_name,
            email: asked.email,
            domain: asked.domain,
            linkedin_url: asked.linkedin_url,
          },
        }),
        output: ({ response }) => {
          const person = at(response.body, "person");
          return {
            full_name: at(person, "name"),
            title: at(person, "title"),
            email: at(person, "email"),
            linkedin_url: at(person, "linkedin_url"),
            company: at(person, "organization", "name"),
            domain: at(person, "organization", "primary_domain"),
          };
        },
      },
      // A 200 that matched no one: no person, or one Apollo has no confidence in.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          (!filled(at(response.body, "person")) ||
            at(response.body, "person", "match_confidence") === "none"),
      },
      output: {
        type: "object",
        properties: { person: { type: "object" } },
        required: ["person"],
      },
      request: {
        method: "POST",
        path: "/api/v1/people/match",
      },
    },
    {
      name: "enrich-organization",
      meta: {
        summary: "One company in Apollo's database, in full.",
        description:
          "Returns what Apollo has on a company: its name, website, primary domain, industry, number of employees, address, LinkedIn page, funding, revenue and technologies. Name the company by its `domain` (the best way), its `linkedin_url` or its `name`; one of them is needed.",
        notes: ["Apollo takes a credit from the team's own account for each."],
      },
      examples: [{ input: { query: { domain: "apollo.io" } } }],
      effect: "read",
      input: {
        type: "object",
        properties: {
          query: {
            type: "object",
            properties: {
              domain: { type: "string", minLength: 1 },
              linkedin_url: { type: "string", minLength: 1 },
              name: { type: "string", minLength: 1 },
            },
            anyOf: [
              { required: ["domain"] },
              { required: ["linkedin_url"] },
              { required: ["name"] },
            ],
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
      capability: {
        name: "companies.enrich",
        input: (asked) => ({ query: { domain: asked.domain } }),
        output: ({ response }) => {
          const company = at(response.body, "organization");
          return {
            name: at(company, "name"),
            domain: at(company, "primary_domain"),
            industry: at(company, "industry"),
            employee_count: at(company, "estimated_num_employees"),
            linkedin_url: at(company, "linkedin_url"),
            country: at(company, "country"),
            description: at(company, "short_description"),
          };
        },
      },
      // A 200 with no company in it.
      noResult: { when: empty("organization") },
      output: {
        type: "object",
        properties: { organization: { type: "object" } },
        required: ["organization"],
      },
      request: {
        method: "GET",
        path: "/api/v1/organizations/enrich",
      },
    },
    {
      name: "search-people",
      meta: {
        summary: "People in Apollo's database who match filters.",
        description:
          "Finds people by job title, seniority, where they or their company are, the company's domain or size, or a keyword or name. It gives each person's Apollo `id`, first name, an obscured last name, title and company name, and whether Apollo has an email and a phone for them, but not the email, the phone or the full name: `match-person` with the `id` gives those. `person_titles[]` also match similar titles unless `include_similar_titles` is false. A page has up to 100 people, and Apollo shows at most 500 pages. The `next_page` of the answer is the request for the next page.",
        notes: [
          "Apollo takes no credit for a search.",
          "Locations are cities, US states or countries, such as `berlin` or `california`. A company size is a range of employees as `from,to`, such as `11,50`.",
        ],
      },
      examples: [
        {
          input: {
            query: {
              "person_titles[]": ["head of marketing"],
              "person_locations[]": ["germany"],
              per_page: 10,
            },
          },
        },
        {
          input: {
            query: {
              "person_seniorities[]": ["vp", "c_suite"],
              "q_organization_domains_list[]": ["apollo.io"],
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        query: {
          "person_titles[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          include_similar_titles: { type: "boolean" },
          "person_seniorities[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "person_locations[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "organization_locations[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "q_organization_domains_list[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "organization_num_employees_ranges[]": {
            type: "array",
            items: { type: "string", pattern: "^[0-9]+,[0-9]+$" },
          },
          q_keywords: { type: "string", minLength: 1 },
          q_person_name: { type: "string", minLength: 1 },
          page: { type: "integer", minimum: 1, maximum: 500 },
          per_page: { type: "integer", minimum: 1, maximum: 100 },
        },
      }),
      capability: {
        name: "people.search",
        input: (asked) => ({
          query: {
            "person_titles[]": asked.titles,
            "person_locations[]": asked.locations,
            "q_organization_domains_list[]": asked.company_domains,
            q_keywords: asked.keywords,
            per_page: asked.limit,
          },
        }),
        output: ({ response }) => ({ people: at(response.body, "people") }),
      },
      noResult: { when: empty("people") },
      // The next page is the next `page`, for as long as a page has people.
      pagination: {
        next: ({ input, response }) =>
          filled(at(response.body, "people"))
            ? { query: { ...input.query, page: pageOf(input) + 1 } }
            : null,
      },
      output: {
        type: "object",
        properties: {
          people: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                first_name: { type: "string" },
              },
              required: ["id"],
            },
          },
          total_entries: { type: "integer" },
        },
        required: ["people"],
      },
      request: {
        method: "POST",
        path: "/api/v1/mixed_people/api_search",
      },
    },
    {
      name: "search-organizations",
      meta: {
        summary: "Companies in Apollo's database that match filters.",
        description:
          "Finds companies by name, domain, headquarters location, number of employees or keyword tags, and returns each with its Apollo `id`, name, website, primary domain, LinkedIn page, founding year and phone. A page has up to 100 companies, and Apollo shows at most 500 pages. The `next_page` of the answer is the request for the next page, for as long as there are more.",
        notes: [
          "Apollo takes a credit from the team's own account for each page.",
          "Locations are the headquarters, as a city, a US state or a country, such as `berlin` or `california`. A company size is a range of employees as `from,to`, such as `11,50`.",
          "This endpoint is for paid Apollo plans.",
        ],
      },
      examples: [
        {
          input: {
            query: {
              "organization_num_employees_ranges[]": ["11,50"],
              "organization_locations[]": ["germany"],
              per_page: 10,
            },
          },
        },
        { input: { query: { q_organization_name: "apollo" } } },
      ],
      effect: "read",
      input: parameters({
        query: {
          q_organization_name: { type: "string", minLength: 1 },
          "q_organization_domains_list[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "organization_num_employees_ranges[]": {
            type: "array",
            items: { type: "string", pattern: "^[0-9]+,[0-9]+$" },
          },
          "organization_locations[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "organization_not_locations[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          "q_organization_keyword_tags[]": {
            type: "array",
            items: { type: "string", minLength: 1 },
          },
          page: { type: "integer", minimum: 1, maximum: 500 },
          per_page: { type: "integer", minimum: 1, maximum: 100 },
        },
      }),
      capability: {
        name: "companies.search",
        input: (asked) => ({
          query: {
            q_organization_name: asked.name,
            "q_organization_domains_list[]": asked.domains,
            "organization_num_employees_ranges[]": asked.employee_ranges,
            "organization_locations[]": asked.locations,
            "q_organization_keyword_tags[]": asked.keywords,
            per_page: asked.limit,
          },
        }),
        output: ({ response }) => ({
          companies: at(response.body, "organizations"),
        }),
      },
      noResult: { when: empty("organizations"), billed: true },
      // The next page is the next `page`, until the last of the pages Apollo counted.
      pagination: {
        next: ({ input, response }) => {
          const page = at(response.body, "pagination", "page");
          const pages = at(response.body, "pagination", "total_pages");
          return typeof page === "number" &&
            typeof pages === "number" &&
            page < pages
            ? { query: { ...input.query, page: pageOf(input) + 1 } }
            : null;
        },
      },
      output: {
        type: "object",
        properties: {
          organizations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
              },
              required: ["id"],
            },
          },
        },
        required: ["organizations"],
      },
      request: {
        method: "POST",
        path: "/api/v1/mixed_companies/search",
      },
    },
  ],
};
