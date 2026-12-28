import {
  type Answered,
  at,
  type CostDefinition,
  decline,
  filled,
  type Input,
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
  listOf,
  num,
  type Serves,
  serving,
  textOf,
} from "../serve";
import getCompanyFixture from "./fixtures/get-company.json" with {
  type: "json",
};
import listInvestorsFixture from "./fixtures/list-investors.json" with {
  type: "json",
};
import searchDealsFixture from "./fixtures/search-deals.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// Fundable is a database of startup funding: companies and their funding rounds, the investors in
// each round, and the founders and partners behind them, each with the articles it was found in.
// Every response reports `meta.credits_used` alongside account credit balance fields.
//
// Seventeen public, stateless read operations are metered and sold, with `cost` stripping credit
// and balance fields from `meta` while preserving pagination (`page`, `page_size`, `total_count`):
// - 15 credit-billed endpoints: single lookups (`get-company`, `get-deal-by-id`,
//   `get-investor-by-identifier`, `get-person`: 1 credit), name/autocomplete searches
//   (`search-company`, `search-investors`, `search-person`: 0.1 credits observed, bounded at 1),
//   paginated list/search endpoints (`search-companies`, `search-deals`, `list-investors`,
//   `search-people`, `get-company-deals`, `get-investor-deals`, `get-person-deals`: 1 credit per
//   returned row, bounded by `page_size`, default 10, max 500), and `get-deal-investors`.
// - 2 free taxonomy searches (`search-industries`, `search-locations`, 0 credits observed).
// Account-scoped alerts, credit balance, and email/phone unlock writes remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (spent balance) and 403 (plan restriction)
// are `provider_rejected`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

const credits = ({ response }: Answered): number | null => {
  const said = at(response.body, "meta", "credits_used");
  return typeof said === "number" && Number.isFinite(said) ? said : null;
};

/** Strips credit and account balance fields from `meta` while keeping pagination metadata. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: [
    "meta.credits_used",
    "meta.credit_source",
    "meta.monthly_credits_remaining",
    "meta.purchased_credits_remaining",
  ],
};

/** The page size of a list that is not asked for one. */
const DEFAULT_SIZE = 10;

const pageBound = (input: Input): number => {
  const fromQuery = input.query.page_size;
  const fromBody = at(input.body, "page_size");
  const raw = typeof fromQuery === "number" ? fromQuery : fromBody;
  return typeof raw === "number" && raw > 0
    ? Math.min(500, Math.floor(raw))
    : DEFAULT_SIZE;
};

const PAID_ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  "get-company": () => 1,
  "get-deal-by-id": () => 1,
  "get-investor-by-identifier": () => 1,
  "get-person": () => 1,
  "search-company": () => 1,
  "search-investors": () => 1,
  "search-person": () => 1,
  "get-deal-investors": () => 25,
  "search-companies": pageBound,
  "search-deals": pageBound,
  "list-investors": pageBound,
  "search-people": pageBound,
  "get-company-deals": pageBound,
  "get-investor-deals": pageBound,
  "get-person-deals": pageBound,
};

const FREE_OPERATIONS = new Set(["search-industries", "search-locations"]);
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
 * Pages are numbered from 0, in the request's body or its query. The answer's `meta` says how
 * many rows match, and the next page is asked for while some are not yet seen.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const total = at(response.body, "meta", "total_count");
    if (typeof total !== "number") return null;
    const part = input.body !== undefined ? "body" : "query";
    const given = input[part] as Record<string, unknown> | undefined;
    const page = typeof given?.page === "number" ? given.page : 0;
    const asked = given?.page_size;
    const size = typeof asked === "number" ? asked : DEFAULT_SIZE;
    return (page + 1) * size < total
      ? { [part]: { ...given, page: page + 1 } }
      : null;
  },
};

/** A list that takes `page` is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return serving(operationsOf(generated), SERVES).map((operation, index) => {
    const one = generated[index] as Generated;
    const body = (one.input.properties as Record<string, unknown> | undefined)
      ?.body as { properties?: Record<string, unknown> } | undefined;
    return one.fields.page !== undefined || body?.properties?.page !== undefined
      ? { ...operation, pagination: PAGES }
      : operation;
  });
}

// What a company by its domain is to a capability. A company Fundable does not have is a 404.
const SERVES: Record<string, Serves> = {
  "get-company": {
    capability: {
      name: "companies.enrich",
      input: (asked) => ({ query: { domain: asked.domain } }),
      output: ({ response }) => {
        const company = at(response.body, "data", "company");
        return {
          name: at(company, "name"),
          domain: at(company, "domain"),
          industry: at(company, "industries", 0, "name"),
          linkedin_url: at(company, "linkedin"),
          country: at(company, "location", "country", "name"),
          description: at(company, "short_description"),
        };
      },
    },
    noResult: { when: ({ response }) => response.status === 404 },
  },
  // The deals of a company are its rounds. A company that has none is an empty list, and one Fundable
  // does not have is a 404.
  "get-company-deals": {
    capability: {
      name: "companies.funding.rounds",
      input: (asked) => ({
        query: { domain: asked.domain, page_size: asked.limit ?? 10 },
      }),
      output: ({ response }) => ({
        rounds: listOf(at(response.body, "data", "deals")).flatMap((deal) => {
          const stage = textOf(at(deal, "round_type"));
          return stage === undefined
            ? []
            : [
                {
                  stage,
                  date: textOf(at(deal, "date")),
                  amount_usd: num(at(deal, "total_round_raised")),
                  valuation_usd: num(at(deal, "valuation", "valuation_usd")),
                },
              ];
        }),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "deals"))),
    },
  },
  // Name-only company search; structured filters require Fundable permalinks and are declined.
  "search-company": {
    capability: {
      name: "companies.search",
      input: (asked) => {
        if (asked.domains !== undefined)
          return decline(
            "searches companies by name, not domain list",
            "domains",
          );
        if (asked.locations !== undefined)
          return decline(
            "searches companies by name, not free-text locations",
            "locations",
          );
        if (asked.employee_ranges !== undefined)
          return decline(
            "searches companies by name, not employee ranges",
            "employee_ranges",
          );
        if (asked.keywords !== undefined)
          return decline(
            "searches companies by name, not keywords",
            "keywords",
          );
        return {
          query: {
            name: asked.name,
            ...(asked.limit === undefined ? {} : { limit: asked.limit }),
          },
        };
      },
      output: ({ response }) => ({
        companies: entries(
          at(response.body, "data", "companies"),
          (item) => ({
            name: textOf(at(item, "name")),
            domain: textOf(at(item, "domain")),
            linkedin_url: textOf(at(item, "linkedin")),
            description: textOf(at(item, "short_description")),
          }),
          ["name"],
        ),
      }),
    },
    noResult: emptyAt("data", "companies"),
  },
};

export const fundable: ProviderDefinition = {
  name: "fundable",
  meta: {
    title: "Fundable",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Startup funding data: companies, funding rounds, investors, and the founders and partners behind them.",
    homepage: "https://www.tryfundable.ai",
    documentation: "https://docs.tryfundable.ai",
    ask: [
      {
        say: "Get Stripe's funding summary, total raised, and latest valuation.",
        operation: "get-company",
        sample: sampleOf(getCompanyFixture),
        reply:
          "## Funding profile: Stripe (`stripe.com`)\n\n| Metric | Value |\n|---|---|\n| **Status** | Active · Private (founded 2010, South San Francisco, CA) |\n| **Total raised** | **$8.885B** across **15 rounds** (26 investors) |\n| **Latest valuation** | **$91.5B** (27 Feb 2025 tender offer) |\n| **Headcount** | 5,001–10,000 employees |\n| **Latest deal** | Secondary tender offer backed largely by existing investors including General Catalyst, GV, Silver Lake, and Atomico |\n\nWant me to list all 15 funding rounds with `get-company-deals` or look up other fintech startups?",
      },
      {
        say: "Show the latest startup funding deals reported on Fundable.",
        operation: "search-deals",
        sample: sampleOf(searchDealsFixture),
        reply:
          "## Latest startup funding deals\n\n| Company | Stage | Amount | Date | Lead / Notable Investors |\n|---|---|---|---|---|\n| **DAC** (Japan) | Pre-Series A | **$6.8M** | 20 Nov 2026 | Led by **ANRI**, with Spiral Capital, JAFCO Group, DBJ Capital |\n| **Tinker Tailor** (AI fashion) | Pre-Seed | **$3.0M** | 19 Nov 2026 | Led by **Brunnur Ventures** |\n\nFundable tracks **156,085** total funding rounds with source articles attached.\n\nWant me to filter deals by stage, minimum round size, industry, or location?",
      },
      {
        say: "List active venture capital investors and their recent deal activity.",
        operation: "list-investors",
        sample: sampleOf(listInvestorsFixture),
        reply:
          "## Venture capital investors (sample of 67,715)\n\n| Investor | Domain | Location | Total Deals | Lead Deals | Focus |\n|---|---|---|---|---|---|\n| **Afore Capital** | afore.vc | San Francisco, CA | **125** (22 in last 12m) | 21 (10 in last 12m) | Pre-seed (~$1M checks), Software & AI |\n| **Ambition Capital** | ambition.capital | — | **3** | 0 | Early-stage venture |\n\nWant me to pull **Afore Capital**'s recent investments with `get-investor-deals` or filter investors by stage and sector?",
      },
    ],
    limits: [
      "Fundable takes credits from the team's own account: a row of a list costs one, and unlocking an email or a phone number costs five the first time.",
      "A person's email or phone is personal data: unlocking one is a write that spends credits, and it is kept for the account.",
      "A list is a page of 10 rows unless `page_size` says otherwise, and a filter by location or industry takes the permalink that its search operation gives.",
      "It reaches the account the key belongs to: its alerts and its credit balance.",
    ],
    keySource: {
      url: "https://www.tryfundable.ai/api-access/",
      steps: [
        "Sign in to Fundable and open API Access.",
        "Create an API key; it begins with vg_.",
        "New accounts have 250 credits; more are bought on the Credits page.",
      ],
    },
  },
  hosts: ["https://www.tryfundable.ai/api/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged().map(metered),
};
