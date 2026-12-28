import {
  type Answered,
  at,
  type CostDefinition,
  decline,
  type Input,
  type Json,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  type Serves,
  serving,
  textOf,
  whole,
} from "../serve";
import fetchCompanyFixture from "./fixtures/fetch-company.json" with {
  type: "json",
};
import searchCompaniesFixture from "./fixtures/search-companies.json" with {
  type: "json",
};
import searchSimilarFixture from "./fixtures/search-similar-companies.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// The Companies API is a database of 50M+ companies: profiles by domain, email, or social link,
// full AI context, attribute/name/prompt/similarity searches, counts, and reference taxonomies
// (industries, locations, technologies). Every response that touches credits reports `meta.cost`
// and the account's remaining balance in `meta.credits`.
//
// Twenty public, stateless read operations are metered and sold, with `cost` stripping `meta.cost`
// and `meta.credits` while preserving pagination metadata (`currentPage`, `lastPage`, `total`):
// - 9 credit-metered endpoints: `fetch-company` (1), `fetch-company-by-email` (1),
//   `fetch-company-by-social` (1), `fetch-company-context` (5), and 5 company search endpoints
//   (`search-companies`, `search-companies-post`, `search-companies-by-name`,
//   `search-companies-by-prompt`, `search-similar-companies`) billed at 1 credit per returned
//   company (bounded by `size`, default 25, max 100).
// - 11 free public read endpoints (`usage: { meters: {} }`): `count-companies`,
//   `count-companies-post`, `search-industries`, `search-industries-similar`, `search-cities`,
//   `search-counties`, `search-countries`, `search-states`, `search-continents`,
//   `search-technologies`, and `prompt-to-segmentation`.
// Account-scoped lists, actions, exports, prompt history, team/user management, analytics with
// list/action filters, `ask-company`, `enrich-job-titles`, and `fetch-company-email-patterns`
// remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): Basic token auth; an
// invalid token is HTTP 401 (read as a refused credential by default), and 402 is `provider_rejected`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

const credits = ({ response }: Answered): number | null => {
  const said = at(response.body, "meta", "cost");
  return typeof said === "number" && Number.isFinite(said) ? said : null;
};

/** Strips `meta.cost` and `meta.credits` (account balance) while keeping pagination fields in `meta`. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: ["meta.cost", "meta.credits"],
};

const pageBound = (input: Input): number => {
  const fromQuery = input.query.size;
  const fromBody = at(input.body, "size");
  const raw = typeof fromQuery === "number" ? fromQuery : fromBody;
  return typeof raw === "number" && raw > 0
    ? Math.min(100, Math.floor(raw))
    : 25;
};

const PAID_ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  "fetch-company": () => 1,
  "fetch-company-by-email": () => 1,
  "fetch-company-by-social": () => 1,
  "fetch-company-context": () => 5,
  "search-companies": pageBound,
  "search-companies-post": pageBound,
  "search-companies-by-name": pageBound,
  "search-companies-by-prompt": pageBound,
  "search-similar-companies": pageBound,
};

const FREE_OPERATIONS = new Set([
  "count-companies",
  "count-companies-post",
  "search-industries",
  "search-industries-similar",
  "search-cities",
  "search-counties",
  "search-countries",
  "search-states",
  "search-continents",
  "search-technologies",
  "prompt-to-segmentation",
]);

const FREE_USAGE: UsageDefinition = { meters: {} };

function metered(operation: OperationDefinition): OperationDefinition {
  const estimate = PAID_ESTIMATORS[operation.name];
  if (estimate !== undefined) {
    return {
      ...operation,
      usage: { meters: { credits: { estimate, count: credits } } },
      cost: COST,
    };
  }
  if (FREE_OPERATIONS.has(operation.name)) {
    return {
      ...operation,
      usage: FREE_USAGE,
      cost: COST,
    };
  }
  return operation;
}

/**
 * A list is a page of its answer's `meta`, and the next page is asked for after this one's, in the
 * query or, for a request that carries a body, in it.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const page = at(response.body, "meta", "currentPage");
    const last = at(response.body, "meta", "lastPage");
    if (typeof page !== "number" || typeof last !== "number" || page >= last)
      return null;
    const part = input.body !== undefined ? "body" : "query";
    return {
      [part]: { ...(input[part] as Record<string, unknown>), page: page + 1 },
    };
  },
};

// Shared normalized company fields for both `fetch-company` and `search-companies`.
// Falls back to `descriptions.website` / `descriptions.tagline` when `descriptions.primary` is
// absent (common for newer developer-tools domains such as supabase.com).
const companyFields = (item: Json | undefined) => ({
  name: textOf(at(item, "about", "name")),
  domain: textOf(at(item, "domain", "domain")),
  industry:
    textOf(at(item, "about", "industry")) ??
    textOf(at(item, "about", "industries", 0)),
  employee_count: whole(at(item, "about", "totalEmployeesExact")),
  linkedin_url: textOf(at(item, "socials", "linkedin", "url")),
  country:
    textOf(at(item, "locations", "headquarters", "country", "name")) ??
    textOf(at(item, "locations", "headquarters", "country", "code")),
  description:
    textOf(at(item, "descriptions", "primary")) ??
    textOf(at(item, "descriptions", "website")) ??
    textOf(at(item, "descriptions", "tagline")),
});

// Some newer domains return HTTP 200 with only a stub record (domain/name/broad industry, while
// description, LinkedIn, headquarters country, and exact headcount are all empty). Treat such
// stubs as `noResult` so `companies.enrich` fails over to a richer provider (e.g. Context.dev).
const hasProfileDetail = (body: Json): boolean => {
  const fields = companyFields(body);
  return (
    fields.description !== undefined ||
    fields.linkedin_url !== undefined ||
    fields.country !== undefined ||
    fields.employee_count !== undefined
  );
};

// What a company's data by its domain or search is to a capability. An unknown domain is a 404,
// and a 200 stub lacking description, LinkedIn, headquarters country, and headcount is a miss.
const SERVES: Record<string, Serves> = {
  "fetch-company": {
    capability: {
      name: "companies.enrich",
      input: (asked) => ({ path: { domain: asked.domain } }),
      output: ({ response }) => companyFields(response.body),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !hasProfileDetail(response.body)),
    },
  },
  "search-companies": {
    capability: {
      name: "companies.search",
      input: (asked) => {
        if (asked.locations !== undefined)
          return decline(
            "requires structured location codes rather than free-text locations",
            "locations",
          );
        if (asked.employee_ranges !== undefined)
          return decline(
            "uses fixed headcount buckets rather than custom employee ranges",
            "employee_ranges",
          );
        const conditions: Record<string, Json>[] = [];
        if (Array.isArray(asked.domains) && asked.domains.length > 0) {
          conditions.push({
            attribute: "domain.domain",
            operator: "or",
            sign: "equals",
            values: asked.domains,
          });
        }
        const terms = [
          typeof asked.name === "string" ? asked.name : undefined,
          ...(Array.isArray(asked.keywords)
            ? asked.keywords.filter((v): v is string => typeof v === "string")
            : []),
        ].filter((v): v is string => v !== undefined);
        return {
          query: {
            ...(terms.length > 0 ? { search: terms.join(" ") } : {}),
            ...(conditions.length > 0 ? { query: conditions } : {}),
            ...(asked.limit === undefined ? {} : { size: asked.limit }),
          },
        };
      },
      output: ({ response }) => ({
        companies: entries(
          at(response.body, "companies"),
          (item) => companyFields(item),
          ["name"],
        ),
      }),
    },
    noResult: emptyAt("companies"),
  },
};

/** A list that takes `page` is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return serving(operationsOf(generated), SERVES).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    const body = properties.body as
      | { properties?: Record<string, unknown> }
      | undefined;
    return (one.method === "GET" && one.fields.page === "query") ||
      body?.properties?.page !== undefined
      ? { ...operation, pagination: PAGES }
      : operation;
  });
}

export const theCompaniesApi: ProviderDefinition = {
  name: "the-companies-api",
  meta: {
    title: "The Companies API",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Company data by domain: profile, industry, size, technologies, funding and social profiles, with search by attributes or a sentence.",
    homepage: "https://www.thecompaniesapi.com",
    documentation: "https://www.thecompaniesapi.com/api",
    ask: [
      {
        say: "What does stripe.com do, how big is it, and where is it headquartered?",
        operation: "fetch-company",
        sample: sampleOf(fetchCompanyFixture),
        reply:
          "## Company profile: Stripe (`stripe.com`)\n\n| Field | Value |\n|---|---|\n| **Legal name** | Stripe, Inc. (Privately held, founded 2010) |\n| **Industry** | Financial services · Banking · Internet technology |\n| **Headquarters** | 510 Townsend Street, San Francisco, CA, United States |\n| **Headcount** | ~8,000 employees (`1k-5k` tier) |\n| **Estimated revenue** | Over $1B (`over-1b`) |\n| **Monthly web traffic** | 100M–500M visitors |\n| **Primary email pattern** | `[F]@stripe.com` (59.2%), `[F1][L]@stripe.com` (28.2%) |\n\n**Summary**: *Financial Infrastructure to Increase Your Revenue* — online and in-person payment processing, global payouts, billing, and no-code financial APIs.\n\nWant me to pull Stripe's full AI context (`fetch-company-context`) or search for similar fintech companies?",
      },
      {
        say: "Search for companies matching “stripe” and list their industry and headcount.",
        operation: "search-companies",
        sample: sampleOf(searchCompaniesFixture),
        reply:
          "## Companies matching “stripe” (top 3 of 415)\n\n| Company | Domain | Industry | Employees | Headquarters |\n|---|---|---|---|---|\n| **Stripe** | stripe.com | Financial services | 8,000 | San Francisco, US |\n| **Stripes Convenience Stores** | stripesstores.com | Retail | 1,730 | Corpus Christi, US |\n| **White Stripe Foods** | whitestripefoods.com | Import & export | 200–500 | Sydney, Australia |\n\nWant me to narrow the search with structured segmentation filters (industry, employee range, or country) or inspect the next page?",
      },
      {
        say: "Which companies are similar to linear.app and figma.com?",
        operation: "search-similar-companies",
        sample: sampleOf(searchSimilarFixture),
        reply:
          "## Companies similar to `linear.app` & `figma.com`\n\n| Company | Domain | Similarity | Industry | Employees | Location |\n|---|---|---|---|---|---|\n| **LinearB** | linearb.io | **0.943** | Computer software | 83 | Los Angeles, US |\n| **Linear Systems** | linear-systems.com | **0.924** | Computer software | 6 | Rancho Cucamonga, US |\n| **LinearCode** | linearcode.com.br | **0.915** | Computer software | 10–50 | Brazil / US |\n\n**LinearB** ranks closest (similarity **0.943**), focusing on software engineering intelligence and developer project workflows.\n\nWant me to enrich `linearb.io` with `fetch-company` or pull more similar companies?",
      },
    ],
    limits: [
      "It takes credits from the team's own account: a company's profile costs one, and a search costs per page of results.",
      "An action enriches many companies at once and spends credits for each; an estimate says the cost before it is run.",
      "A list comes a page at a time, with `size` up to 100 rows a page.",
      "It reaches the team the token belongs to, and its lists, prompts and settings can be changed.",
    ],
    keySource: {
      url: "https://www.thecompaniesapi.com/api/authentication",
      steps: [
        "Sign in to The Companies API and open Settings, then API tokens (or the Authentication page of its documentation).",
        "Create a token and copy it; it does not expire.",
        "New accounts have 500 free credits.",
      ],
    },
  },
  hosts: ["https://api.thecompaniesapi.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Basic {key}" }],
  },
  failure,
  operations: paged().map(metered),
};
