import {
  type Answered,
  at,
  type Input,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  listOf,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import searchCompaniesFixture from "./fixtures/search-companies.json" with {
  type: "json",
};
import searchJobsFixture from "./fixtures/search-jobs.json" with {
  type: "json",
};
import technographicsFixture from "./fixtures/technographics.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// TheirStack tracks job postings, company technographics, and buying intent signals across 100+
// countries by indexing company career sites, ATS platforms, and job boards.
//
// Eleven read operations are metered and sold:
// - `search-jobs-v1` (`POST /v1/jobs/search`): 1 API credit per job returned (0 on empty match).
// - `search-companies-v1` (`POST /v1/companies/search`): 3 API credits per company returned.
// - `technographics-v1` (`POST /v1/companies/technologies`): 3 API credits per company lookup.
// - `buying-intents-v1` (`POST /v1/companies/buying_intents`): 3 API credits per company lookup.
// - 7 public catalog reference reads (`/v0/catalog/*`, `/v1/catalog/keywords/*`): free.
// Account-scoped company lists and saved searches remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 is `provider_rejected`; 429 is `rate_limited`.
// Every billed call reports the exact credits consumed in the `x-credits-charged` response header.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 402) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const charged = ({ response }: Answered): number | null => {
  if (response.status < 200 || response.status >= 300) return 0;
  const header = Object.entries(response.headers).find(
    ([name]) => name.toLowerCase() === "x-credits-charged",
  )?.[1];
  if (header === undefined) return null;
  const value = Number(header);
  return Number.isFinite(value) ? value : null;
};

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 500;

const pageLimit = (input: Input): number => {
  const limit = at(input.body, "limit");
  return typeof limit === "number" && limit > 0
    ? Math.min(MAX_LIMIT, Math.floor(limit))
    : DEFAULT_LIMIT;
};

const FREE_OPERATIONS = new Set([
  "get-catalog-keywords-v0",
  "get-catalog-jobs-companies-per-job-country-code-v0",
  "get-catalog-companies-per-company-country-code-v0",
  "get-catalog-locations-v0",
  "get-catalog-industries-v0",
  "list-keyword-categories-v1",
  "list-keyword-subcategories-v1",
]);

const FREE_USAGE: UsageDefinition = { meters: {} };

const FIXED_THREE: UsageDefinition = {
  meters: {
    credits: {
      estimate: () => 3,
      count: charged,
    },
  },
};

function metered(operation: OperationDefinition): OperationDefinition {
  if (operation.name === "search-jobs-v1") {
    return {
      ...operation,
      usage: {
        meters: {
          credits: {
            estimate: (input) => pageLimit(input),
            count: charged,
          },
        },
      },
    };
  }
  if (operation.name === "search-companies-v1") {
    return {
      ...operation,
      usage: {
        meters: {
          credits: {
            estimate: (input) => 3 * pageLimit(input),
            count: charged,
          },
        },
      },
    };
  }
  if (
    operation.name === "technographics-v1" ||
    operation.name === "buying-intents-v1"
  ) {
    return { ...operation, usage: FIXED_THREE };
  }
  if (FREE_OPERATIONS.has(operation.name)) {
    return { ...operation, usage: FREE_USAGE };
  }
  return operation;
}

function employeeBounds(ranges: Json | undefined): {
  min_employee_count?: number;
  max_employee_count?: number;
} {
  if (!Array.isArray(ranges) || ranges.length === 0) return {};
  let min: number | undefined;
  let max: number | undefined;
  for (const entry of ranges) {
    if (typeof entry !== "string") continue;
    const [rawMin, rawMax] = entry.split(",").map(Number);
    if (rawMin !== undefined && Number.isFinite(rawMin))
      min = min === undefined ? rawMin : Math.min(min, rawMin);
    if (rawMax !== undefined && Number.isFinite(rawMax))
      max = max === undefined ? rawMax : Math.max(max, rawMax);
  }
  return {
    ...(min === undefined ? {} : { min_employee_count: min }),
    ...(max === undefined ? {} : { max_employee_count: max }),
  };
}

const SERVES: Record<string, Serves> = {
  "search-jobs-v1": {
    capability: {
      name: "jobs.search",
      input: (asked) => ({
        body: {
          job_title_or: [String(asked.query)],
          posted_at_max_age_days: 30,
          ...(typeof asked.location === "string"
            ? { job_location_pattern_or: [asked.location] }
            : {}),
          limit: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        jobs: entries(
          at(response.body, "data"),
          (item) => {
            const techs = listOf(at(item, "technology_slugs")).filter(
              (t): t is string => typeof t === "string" && t !== "",
            );
            return {
              title: textOf(at(item, "job_title")),
              company: textOf(at(item, "company")),
              location:
                textOf(at(item, "long_location")) ??
                textOf(at(item, "location")),
              url: textOf(at(item, "url")) ?? textOf(at(item, "final_url")),
              posted_at: textOf(at(item, "date_posted")),
              remote:
                typeof at(item, "remote") === "boolean"
                  ? at(item, "remote")
                  : undefined,
              technologies: techs.length > 0 ? techs : undefined,
            };
          },
          ["title"],
        ),
      }),
    },
    noResult: emptyAt("data"),
  },
  "technographics-v1": {
    capability: {
      name: "companies.technographics",
      input: (asked) => ({
        body: {
          company_domain: asked.domain,
          limit: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        technologies: entries(
          at(response.body, "data"),
          (item) => ({
            name: textOf(at(item, "technology", "name")),
            slug: textOf(at(item, "technology", "slug")),
            category: textOf(at(item, "technology", "category")),
            confidence: textOf(at(item, "confidence")),
            jobs: wholeOf(at(item, "jobs")),
            first_seen: textOf(at(item, "first_date_found")),
            last_seen: textOf(at(item, "last_date_found")),
          }),
          ["name"],
        ),
      }),
    },
    noResult: emptyAt("data"),
  },
  "search-companies-v1": {
    capability: {
      name: "companies.search",
      input: (asked) => ({
        body: {
          ...(typeof asked.name === "string"
            ? { company_name_partial_match_or: [asked.name] }
            : {}),
          ...(Array.isArray(asked.domains)
            ? { company_domain_or: asked.domains }
            : {}),
          ...(Array.isArray(asked.locations)
            ? { company_location_pattern_or: asked.locations }
            : {}),
          ...employeeBounds(asked.employee_ranges),
          ...(Array.isArray(asked.keywords)
            ? { company_description_pattern_or: asked.keywords }
            : {}),
          ...(asked.limit === undefined ? {} : { limit: asked.limit }),
        },
      }),
      output: ({ response }) => ({
        companies: entries(
          at(response.body, "data"),
          (item) => ({
            name: textOf(at(item, "name")),
            domain: textOf(at(item, "domain")),
            industry: textOf(at(item, "industry")),
            employee_count: wholeOf(at(item, "employee_count")),
            linkedin_url: textOf(at(item, "linkedin_url")),
            country: textOf(at(item, "country")),
          }),
          ["name"],
        ),
      }),
    },
    noResult: emptyAt("data"),
  },
};

export const theirstack: ProviderDefinition = {
  name: "theirstack",
  meta: {
    title: "TheirStack",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Global job postings, hiring signals, company technographics, and buying intent topics from career sites and ATS feeds.",
    homepage: "https://theirstack.com",
    documentation: "https://api.theirstack.com/openapi",
    ask: [
      {
        say: "Find recent US engineering jobs mentioning TypeScript posted in the last 7 days.",
        operation: "search-jobs-v1",
        sample: sampleOf(searchJobsFixture),
        reply:
          "## Recent US TypeScript job postings (sample)\n\n| Role | Company | Location | Posted | Tech stack |\n|---|---|---|---|---|\n| **Senior Frontend Engineer** | **Chekhub** (`chekhub.com`) | Raleigh, NC | 2026-11-20 | `react`, `javascript`, `reduxjs` |\n\nSource posting: `jobs.workable.com/view/pyDE78LkdCsfeKy8uiD5kh`.\n\nWant me to expand the limit, filter for remote roles, or target a specific seniority or salary band?",
      },
      {
        say: "Find US companies actively hiring for TypeScript roles.",
        operation: "search-companies-v1",
        sample: sampleOf(searchCompaniesFixture),
        reply:
          "## US companies using TypeScript (sample)\n\n| Company | Domain | Industry | Employees | Jobs (30d / total) | Technologies |\n|---|---|---|---|---|---|\n| **Capital One** | `capitalone.com` | Financial Services | **60,833** | **5,336** / 88,781 | 1,145 tracked |\n\nCapital One also tracks **3,284** buying intent topics across its open roles.\n\nWant me to filter by headcount band, funding stage, or additional technology slugs?",
      },
      {
        say: "Which technologies does stripe.com use according to its job postings?",
        operation: "technographics-v1",
        sample: sampleOf(technographicsFixture),
        reply:
          "## Technographics for `stripe.com` (top 3 by mentions)\n\n| Technology | Category | Confidence | Jobs (30d / total) | Observed window |\n|---|---|---|---|---|\n| **Greenhouse** | HRMS | High | **316** / 3,651 | 2021-02-23 → 2026-11-19 |\n| **Java** | Languages | High | **45** / 817 | 2020-10-09 → 2026-11-17 |\n| **Thrive** | Learning Management Systems | High | **27** / 779 | 2019-08-06 → 2026-11-18 |\n\nWant me to inspect Stripe's buying intent topics with `buying-intents-v1` or check another company's stack?",
      },
    ],
    limits: [
      "Job searches cost 1 API credit per job returned (0 on empty results); company search, technographics, and buying-intent lookups cost 3 credits per company.",
      "Catalog endpoints for technologies, categories, industries, and locations are free to read.",
    ],
    keySource: {
      url: "https://app.theirstack.com/settings/api",
      steps: [
        "Sign in to TheirStack and open Settings → API.",
        "Generate or copy your Bearer API key.",
      ],
    },
  },
  hosts: ["https://api.theirstack.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
