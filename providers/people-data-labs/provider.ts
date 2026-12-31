import {
  type Answered,
  at,
  filled,
  type Input,
  type Json,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  entries,
  paged,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import companyEnrichFixture from "./fixtures/company-enrich.json" with {
  type: "json",
};
import companySearchFixture from "./fixtures/company-search.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// People Data Labs sells a dataset of people (over three billion records: their jobs, schools,
// emails, phones and profiles) and of companies, by enriching what is known of one, identifying
// who it may be, and searching the whole by a query. It is served with a team's own key, and a
// request that matches a record is charged to its credits: an answer says how many in the header
// `x-call-credits-spent` (1 for a record enriched or retrieved, 1 for each record a search returns,
// 0 for a call that finds nothing), and that is what a call is metered at. The cleaners and the
// autocomplete have no such header and are free (their limits are in `x-ratelimit-*`).
//
// The operations are People Data Labs' OpenAPI document (see generate.ts) in the words of its
// documentation, read as a team's import of it is: each takes the document's parameters under
// their own names, and a POST's input is `body`. A request that finds no record is HTTP 404 with
// `error.type` `not_found`, which is an answer, is not charged, and is a miss here. An invalid
// key is HTTP 401 (recorded), 402 is the account's matches used up and 429 the rate limit.
// Recorded with a key (fixtures/): a company enriched, a miss of each of a company and a person, a
// search of each, the cleaners, the autocomplete, a job title and an IP that is a hosting provider.
// Not here: bulk enrichment, which the
// document does not describe, and the account's own usage.

/** What PDL says a call spent, in credits. */
const spent = ({ response }: Answered): number | null => {
  const said = response.headers["x-call-credits-spent"];
  const credits = Number(said);
  return said === undefined || !Number.isFinite(credits) ? null : credits;
};

/** The records a call asks for, of which each costs a credit: a search's `size`, a bulk's list. */
const records = (input: Input): number => {
  const body = bodyOf(input);
  const size = input.query.size ?? body.size;
  if (typeof size === "number") return size;
  return Array.isArray(body.requests) ? body.requests.length : 1;
};

const metered: UsageDefinition = {
  meters: { credits: { estimate: records, count: spent } },
};
const FREE: UsageDefinition = { meters: {} };
const FREE_OPERATIONS =
  /^(autocomplete|company-clean|school-clean|location-clean)/;

// What an enrichment is to a capability. A person is enriched by what is known of them, and a company
// by its website. PDL puts a likelihood of a match on 1 to 10 and answers from 2 by default, which
// is often another person with the same name, so a person is asked for at 6 or more. The answer to
// a person is its `data` (the document gives the person's fields at the top, which is not how the
// API answers), and to a company the company itself.
const sqlLiteral = (value: string): string =>
  `'${value.trim().toLowerCase().replaceAll("'", "''")}'`;

const sqlOr = (field: string, values: Json | undefined): string | undefined => {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  const clauses = values
    .filter((v): v is string => typeof v === "string" && v.trim() !== "")
    .map((v) => `${field}=${sqlLiteral(v)}`);
  return clauses.length === 0 ? undefined : `(${clauses.join(" OR ")})`;
};

const sqlEmployeeRanges = (values: Json | undefined): string | undefined => {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  const clauses: string[] = [];
  for (const entry of values) {
    if (typeof entry !== "string") continue;
    const [min, max] = entry.split(",").map(Number);
    if (Number.isFinite(min) && Number.isFinite(max))
      clauses.push(`(employee_count>=${min} AND employee_count<=${max})`);
  }
  return clauses.length === 0 ? undefined : `(${clauses.join(" OR ")})`;
};

const sqlLocationOr = (
  fields: readonly string[],
  values: Json | undefined,
): string | undefined => {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  const clauses = values
    .filter((v): v is string => typeof v === "string" && v.trim() !== "")
    .map(
      (v) =>
        `(${fields.map((field) => `${field}=${sqlLiteral(v)}`).join(" OR ")})`,
    );
  return clauses.length === 0 ? undefined : `(${clauses.join(" OR ")})`;
};

const SERVES: Record<string, Serves> = {
  "person-enrich": {
    capability: {
      name: "people.enrich",
      input: (asked) => ({
        query: {
          email: asked.email,
          profile: asked.linkedin_url,
          name: asked.full_name,
          company: asked.domain,
          min_likelihood: 6,
        },
      }),
      output: ({ response }) => {
        const person = filled(at(response.body, "data"))
          ? at(response.body, "data")
          : response.body;
        return {
          full_name: at(person, "full_name"),
          title: at(person, "job_title"),
          email: at(person, "work_email"),
          linkedin_url: at(person, "linkedin_url"),
          company: at(person, "job_company_name"),
          domain: at(person, "job_company_website"),
        };
      },
    },
    noResult: { when: ({ response }) => response.status === 404 },
  },
  "company-enrich": {
    capability: {
      name: "companies.enrich",
      input: (asked) => ({ query: { website: asked.domain } }),
      output: ({ response }) => ({
        name: at(response.body, "name"),
        domain: at(response.body, "website"),
        industry: at(response.body, "industry"),
        employee_count: at(response.body, "employee_count"),
        linkedin_url: at(response.body, "linkedin_url"),
        country: at(response.body, "location", "country"),
        description: at(response.body, "summary"),
      }),
    },
    noResult: { when: ({ response }) => response.status === 404 },
  },
  "company-search": {
    capability: {
      name: "companies.search",
      input: (asked) => {
        const parts = [
          typeof asked.name === "string"
            ? `name=${sqlLiteral(asked.name)}`
            : undefined,
          sqlOr("website", asked.domains),
          sqlLocationOr(
            ["location.country", "location.region", "location.locality"],
            asked.locations,
          ),
          sqlEmployeeRanges(asked.employee_ranges),
          sqlOr("tags", asked.keywords),
        ].filter((part): part is string => part !== undefined);
        return {
          query: {
            sql: `SELECT * FROM company WHERE ${parts.join(" AND ")}`,
            size: typeof asked.limit === "number" ? asked.limit : 10,
          },
        };
      },
      output: ({ response }) => ({
        companies: entries(
          at(response.body, "data"),
          (item) => ({
            name: textOf(at(item, "display_name")) ?? textOf(at(item, "name")),
            domain: textOf(at(item, "website")),
            industry: textOf(at(item, "industry")),
            employee_count: wholeOf(at(item, "employee_count")),
            linkedin_url: textOf(at(item, "linkedin_url")),
            country: textOf(at(item, "location", "country")),
          }),
          ["name"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "data"))),
    },
  },
  "person-search": {
    capability: {
      name: "people.search",
      input: (asked) => {
        const parts = [
          sqlOr("job_title", asked.titles),
          sqlLocationOr(
            ["location_country", "location_region", "location_locality"],
            asked.locations,
          ),
          sqlOr("job_company_website", asked.company_domains),
          typeof asked.keywords === "string"
            ? `skills=${sqlLiteral(asked.keywords)}`
            : undefined,
        ].filter((part): part is string => part !== undefined);
        return {
          query: {
            sql: `SELECT * FROM person WHERE ${parts.join(" AND ")}`,
            size: typeof asked.limit === "number" ? asked.limit : 10,
          },
        };
      },
      output: ({ response }) => ({
        people: entries(
          at(response.body, "data"),
          (item) => ({
            first_name:
              textOf(at(item, "first_name")) ?? textOf(at(item, "full_name")),
            title: textOf(at(item, "job_title")),
            company: textOf(at(item, "job_company_name")),
            linkedin_url: textOf(at(item, "linkedin_url")),
          }),
          [],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "data"))),
    },
  },
};

/**
 * A search goes on with the `scroll_token` of its answer, for as long as a page holds records. The
 * token is for the same search, and PDL does not take `from` with it.
 */
const SCROLL: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "scroll_token");
    if (
      typeof token !== "string" ||
      token === "" ||
      !filled(at(response.body, "data"))
    )
      return null;
    const { from: _from, ...query } = input.query;
    return { query: { ...query, scroll_token: token } };
  },
};

const PAGING = { "company-search": SCROLL, "person-search": SCROLL };

export const peopleDataLabs: ProviderDefinition = {
  name: "people-data-labs",
  meta: {
    title: "People Data Labs",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "A dataset of over 3 billion people and 20 million companies: enrich, identify and search them.",
    homepage: "https://www.peopledatalabs.com",
    documentation: "https://docs.peopledatalabs.com",
    ask: [
      {
        say: "Find engineering leaders in the United States with their current companies.",
        operation: "person-search",
      },
      {
        say: "What is the size, industry, headquarters, and funding of stripe.com?",
        operation: "company-enrich",
        sample: sampleOf(companyEnrichFixture),
        reply:
          "## Company profile: Stripe (`stripe.com`)\n\n| Field | Value |\n|---|---|\n| **Company** | **Stripe** (Private · founded 2010) |\n| **Industry** | Technology, Information and Internet (NAICS `5112`) |\n| **Employees** | **12,488** (tier `1001-5000`) |\n| **Headquarters** | South San Francisco, California, United States |\n| **Total funding raised** | **$11.13B** (`$11,134,407,503`) |\n\nWant me to enrich another domain or search for engineering leaders at Stripe?",
      },
      {
        say: "Search for computer software companies in the United States.",
        operation: "company-search",
        sample: sampleOf(companySearchFixture),
        reply:
          "## US computer software companies (sample of 2)\n\n| Company | Size band | Industry | Location | LinkedIn |\n|---|---|---|---|---|\n| **N Ask Inc** | `1-10` | Software Development | Parker, Colorado, US | `linkedin.com/company/n-ask-inc` |\n| **Bristol-Saybrook Company** | `11-50` | Software Development | Old Saybrook, Connecticut, US | `linkedin.com/company/bristol-saybrook-company` |\n\nWant me to filter by headcount range, funding stage, or state?",
      },
    ],
    limits: [
      "A request that matches a record is charged to the team's credits; one that finds nothing is not.",
      "A search returns at most 100 records a request, and reaches at most the first 10,000 of a query.",
    ],
    keySource: {
      url: "https://dashboard.peopledatalabs.com/api-keys",
      steps: [
        "Sign in to the People Data Labs dashboard and open API Keys.",
        "Copy your API key.",
      ],
    },
  },
  hosts: ["https://api.peopledatalabs.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "X-Api-Key", value: "{key}" }] },
  operations: serving(operationsOf(generated), SERVES).map((operation) =>
    paged(PAGING)({
      ...operation,
      // Search is bounded by size, not by the names in its query DSL.
      ...(["person-search-post", "company-search-post"].includes(operation.name)
        ? { costIndependentBodyFields: ["query"] }
        : {}),
      // No record is a 404 with an explanation; it is an answer.
      noResult: { when: ({ response }) => response.status === 404 },
      usage: FREE_OPERATIONS.test(operation.name) ? FREE : metered,
    }),
  ),
};
