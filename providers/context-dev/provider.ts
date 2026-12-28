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
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  hostOf,
  isoOf,
  listOf,
  paged,
  pageOf,
  pagesOf,
  type Serves,
  serving,
  textOf,
} from "../serve";
import retrieveBrandFixture from "./fixtures/retrieve-brand.json" with {
  type: "json",
};
import scrapeWebFixture from "./fixtures/scrape-web.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Context.dev reads the web for agents: it scrapes pages into markdown/HTML/JSON, maps and crawls
// sites, searches web and news, produces grounded answers, and extracts brand, company, and people
// data. Every response reports the credits consumed in `key_metadata.credits_consumed` (and in the
// `x-credits-used` header) alongside `key_metadata.credits_remaining`.
//
// Twelve synchronous, stateless read endpoints are metered and sold in `credits`, with `cost`
// stripping `key_metadata` so the platform account's remaining balance is never exposed to callers:
// `scrape-web`, `search-web`, `map-urls`, `crawl-website`, `answer-from-web`, `retrieve-brand`,
// `search-brands`, `extract-styleguide`, `search-news`, `search-companies`, `search-people`, and
// `enrich-person`. Account logs, batches, monitors, webhook deliveries, feedback, and prefetch
// writes remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (out of credits) and 403 (scope restriction)
// are `provider_rejected`; 429 is the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

/** What Context.dev says a call charged, from `key_metadata.credits_consumed` or `x-credits-used`. */
const credits = ({ response }: Answered): number | null => {
  const fromBody = at(response.body, "key_metadata", "credits_consumed");
  if (typeof fromBody === "number" && Number.isFinite(fromBody))
    return fromBody;
  const fromHeader = response.headers["x-credits-used"];
  if (fromHeader !== undefined) {
    const parsed = Number(fromHeader);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

/** Strips `key_metadata` (which carries `credits_remaining`) before answering callers. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: ["key_metadata"],
};

const ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  "scrape-web": (input) => {
    const actions = at(input.body, "sharedParams", "actions");
    const hasActions = Array.isArray(actions) && actions.length > 0;
    const base = hasActions ? 2 : 1;
    const jsonAddon = at(input.body, "formats", "json") === true ? 4 : 0;
    const highlightsAddon =
      at(input.body, "formats", "highlights") === true ? 1 : 0;
    return base + jsonAddon + highlightsAddon;
  },
  "search-web": (input) => {
    const rawNum = at(input.body, "numResults");
    const num =
      typeof rawNum === "number" && rawNum > 0
        ? Math.min(100, Math.floor(rawNum))
        : 10;
    const pages = Math.ceil(num / 10);
    const hasHighlights = filled(at(input.body, "highlightsOptions"));
    const hasMarkdown = filled(at(input.body, "markdownOptions"));
    const fanout = at(input.body, "queryFanout") === true ? 2 : 1;
    return (
      (pages + (hasHighlights ? pages : 0) + (hasMarkdown ? num : 0)) * fanout
    );
  },
  "map-urls": (input) => (filled(input.query.search) ? 2 : 1),
  "crawl-website": (input) => {
    const maxPages = at(input.body, "maxPages");
    return typeof maxPages === "number" && maxPages > 0
      ? Math.min(500, Math.floor(maxPages))
      : 100;
  },
  "answer-from-web": (input) => (at(input.body, "mode") === "fast" ? 10 : 100),
  "retrieve-brand": () => 10,
  "search-brands": () => 1,
  "extract-styleguide": () => 10,
  "search-news": (input) => {
    const rawLimit = at(input.body, "limit");
    const limit =
      typeof rawLimit === "number" && rawLimit > 0
        ? Math.min(100, Math.floor(rawLimit))
        : 10;
    return Math.ceil(limit / 10);
  },
  "search-companies": (input) => (at(input.body, "mode") === "ultra" ? 10 : 2),
  "search-people": (input) => (at(input.body, "mode") === "ultra" ? 50 : 10),
  "enrich-person": () => 20,
};

function metered(operation: OperationDefinition): OperationDefinition {
  const estimate = ESTIMATORS[operation.name];
  if (estimate === undefined) return operation;
  const usage: UsageDefinition = {
    meters: { credits: { estimate, count: credits } },
  };
  return { ...operation, usage, cost: COST };
}

// What a search and a page read are to a capability.
const SERVES: Record<string, Serves> = {
  "search-web": {
    capability: {
      name: "web.search",
      input: (asked) => ({
        body: { query: asked.query, numResults: asked.limit },
      }),
      output: ({ response }) => ({
        results: pagesOf(at(response.body, "results"), {
          url: "url",
          title: "title",
          snippet: ["description"],
        }),
      }),
    },
    noResult: emptyAt("results"),
  },
  "map-urls": {
    capability: {
      name: "web.site.urls",
      // It is asked for a domain, which a site's address has.
      input: (asked) => {
        const domain = hostOf(String(asked.url));
        return domain === undefined
          ? decline("needs an address that has a host", "url")
          : { query: { domain, maxLinks: asked.limit ?? 100 } };
      },
      output: ({ response }) => ({
        urls: entries(at(response.body, "urls"), pageOf),
      }),
    },
    noResult: { ...emptyAt("urls"), billed: true },
  },
  "search-news": {
    capability: {
      name: "news.search",
      input: (asked) => ({
        body: {
          searchBy: { type: "natural_language", query: asked.query },
          limit: asked.limit,
        },
      }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "data"),
          (item) => ({
            url: at(item, "url"),
            title: textOf(at(item, "title")),
            source: textOf(at(item, "source", "name")),
            published_at: isoOf(at(item, "published_at")),
            snippet: textOf(at(item, "description")),
          }),
          ["url", "title"],
        ),
      }),
    },
    noResult: emptyAt("data"),
  },
  "scrape-web": {
    capability: {
      name: "web.page.read",
      input: (asked) => ({
        body: { url: asked.url, formats: { markdown: true } },
      }),
      output: ({ response }) => ({
        content: at(response.body, "markdown", "data"),
      }),
    },
    // The markdown was asked for, and is not there.
    noResult: {
      when: ({ input, response }) =>
        response.status === 200 &&
        at(input.body, "formats", "markdown") === true &&
        !filled(at(response.body, "markdown", "data")),
    },
  },
  "retrieve-brand": {
    capability: {
      name: "companies.enrich",
      input: (asked) => ({
        body: { type: "by_domain", domain: asked.domain },
      }),
      output: ({ response }) => {
        const brand = at(response.body, "brand");
        const linkedin = listOf(at(brand, "socials")).find(
          (item) => textOf(at(item, "type"))?.toLowerCase() === "linkedin",
        );
        return {
          name: textOf(at(brand, "title")) ?? textOf(at(brand, "domain")),
          domain: textOf(at(brand, "domain")),
          industry: textOf(at(brand, "industries", "eic", 0, "industry")),
          linkedin_url: textOf(at(linkedin, "url")),
          country: textOf(at(brand, "address", "country")),
          description: textOf(at(brand, "description")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "brand"))),
    },
  },
  "search-companies": {
    capability: {
      name: "companies.search",
      input: (asked) => {
        const parts: string[] = [];
        if (typeof asked.name === "string") parts.push(asked.name);
        if (Array.isArray(asked.domains) && asked.domains.length > 0)
          parts.push(`domains: ${asked.domains.join(", ")}`);
        if (Array.isArray(asked.locations) && asked.locations.length > 0)
          parts.push(`in ${asked.locations.join(" or ")}`);
        if (Array.isArray(asked.keywords) && asked.keywords.length > 0)
          parts.push(asked.keywords.join(" "));
        let minEmp: number | undefined;
        let maxEmp: number | undefined;
        if (Array.isArray(asked.employee_ranges)) {
          for (const entry of asked.employee_ranges) {
            if (typeof entry !== "string") continue;
            const [lo, hi] = entry.split(",").map(Number);
            if (lo !== undefined && Number.isFinite(lo))
              minEmp = minEmp === undefined ? lo : Math.min(minEmp, lo);
            if (hi !== undefined && Number.isFinite(hi))
              maxEmp = maxEmp === undefined ? hi : Math.max(maxEmp, hi);
          }
        }
        const query =
          parts.length > 0
            ? parts.join(" ")
            : `companies with ${minEmp ?? 1} to ${maxEmp ?? 1000} employees`;
        return {
          body: {
            query: query.slice(0, 500),
            mode: "fast",
            ...(minEmp !== undefined || maxEmp !== undefined
              ? {
                  filters: {
                    ...(minEmp === undefined ? {} : { employees_min: minEmp }),
                    ...(maxEmp === undefined ? {} : { employees_max: maxEmp }),
                  },
                }
              : {}),
          },
        };
      },
      output: ({ response }) => ({
        companies: entries(
          at(response.body, "results"),
          (item) => ({
            name: textOf(at(item, "name")),
            domain: textOf(at(item, "domain")),
            linkedin_url: textOf(at(item, "socials", "linkedin")),
            description: textOf(at(item, "description")),
          }),
          ["name"],
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
  "search-people": {
    capability: {
      name: "people.search",
      input: (asked) => {
        const parts: string[] = [];
        if (Array.isArray(asked.titles) && asked.titles.length > 0)
          parts.push(asked.titles.join(" or "));
        if (
          Array.isArray(asked.company_domains) &&
          asked.company_domains.length > 0
        )
          parts.push(`at ${asked.company_domains.join(" or ")}`);
        if (Array.isArray(asked.locations) && asked.locations.length > 0)
          parts.push(`in ${asked.locations.join(" or ")}`);
        if (typeof asked.keywords === "string") parts.push(asked.keywords);
        return {
          body: {
            query: parts.join(" ").slice(0, 500),
            mode: "fast",
          },
        };
      },
      output: ({ response }) => ({
        people: entries(
          at(response.body, "results"),
          (item) => {
            const fullName = textOf(at(item, "name"));
            const firstName = fullName?.split(/\s+/)[0];
            return {
              first_name: firstName,
              title: textOf(at(item, "role", "title")),
              company: textOf(at(item, "role", "company", "name")),
              linkedin_url: textOf(at(item, "profiles", 0)),
            };
          },
          [],
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
};

/**
 * How each operation that pages asks for the page after this one, by its name. The searches give
 * the cursor of the next page, which goes in the body, and none once there is no more: the news
 * search also says `has_more`, and the others leave it out.
 */
const byCursor: PaginationDefinition = {
  next: ({ input, response }: Answered) => {
    const cursor = at(response.body, "next_cursor");
    const { body } = input;
    if (
      at(response.body, "has_more") === false ||
      typeof cursor !== "string" ||
      cursor === "" ||
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    )
      return null;
    return { body: { ...body, cursor } };
  },
};

const PAGING = {
  "search-news": byCursor,
  "search-companies": byCursor,
  "search-people": byCursor,
};

export const contextDev: ProviderDefinition = {
  name: "context-dev",
  meta: {
    title: "Context.dev",
    topics: ["web", "gtm"],
    kind: "data",
    logo,
    summary:
      "Scrape, crawl and search the web, get answers with sources, and turn a domain into brand, company and people data.",
    homepage: "https://context.dev",
    documentation: "https://docs.context.dev",
    ask: [
      {
        say: "Get the logo, colors and slogan of stripe.com.",
        operation: "retrieve-brand",
        sample: sampleOf(retrieveBrandFixture),
        reply:
          "## Brand profile: Stripe (`stripe.com`)\n\n- **Slogan**: *Financial infrastructure to grow your revenue.*\n- **Summary**: Online and in-person payments, global money movement, billing and subscriptions, fraud prevention, card issuing, and embedded financial services.\n\n| Asset | Value | Details |\n|---|---|---|\n| **Primary color** | `#533afd` (Meteor Shower) | Site accent |\n| **Secondary color** | `#ae9cfc` (Shy Moment) | Logo palette |\n| **Dark color** | `#040404` (Armor Wash) | Light-mode wordmark |\n| **Icon (SVG, dark)** | `512 × 512` (1:1) | Hosted SVG via `media.brand.dev` |\n| **Wordmark (SVG, light)** | `60 × 25` (2.4:1) | Hosted SVG via `media.brand.dev` |\n\nWant me to extract Stripe's full typography and spacing tokens with `extract-styleguide`?",
      },
      {
        say: "Read https://example.com and give me its content as markdown.",
        operation: "scrape-web",
        sample: sampleOf(scrapeWebFixture),
        reply:
          "## Scraped page: Example Domain (`https://example.com/`)\n\n- **Title**: Example Domain (`lang: en`)\n- **Markdown excerpt**: *“This domain is for use in documentation examples without needing permission. This is not a service; avoid relying on it for testing and monitoring purposes.”* (followed by official IANA translations and a `Learn more` link to `iana.org/help/example-domains`)\n\nWant me to scrape another page with structured `json` extraction or capture a full-page `screenshot`?",
      },
      {
        say: "Find engineering leaders at Notion.",
        operation: "search-people",
      },
    ],
    limits: [
      "Context.dev takes credits from the team's own organization for each call: a scrape costs 1, an answer 10 to 100, a brand 10, and a person enriched 20.",
      "A restricted key reaches only the groups it was given, and a call outside them is refused with 403.",
      "It cannot create or read monitors or submit a batch, whose answers hold a webhook secret, parse an uploaded file, or sign in to a site with a password.",
      "Pages are read as they are on the web, and a site's own terms and robots apply to what is scraped.",
    ],
    keySource: {
      url: "https://context.dev/dashboard/api-keys",
      steps: [
        "Sign in to Context.dev and open the API keys page.",
        "Create a key; Full access reaches everything, and a Restricted key only what it is given.",
        "Copy the key and keep it, as it is shown once.",
      ],
    },
  },
  hosts: ["https://api.context.dev/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES)
    .map(metered)
    .map(paged(PAGING)),
};
