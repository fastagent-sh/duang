import {
  at,
  type FailureRule,
  type Json,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import {
  entries,
  listOf,
  num,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import conceptFixture from "./fixtures/company-concept.json" with {
  type: "json",
};
import searchCompaniesFixture from "./fixtures/search-companies.json" with {
  type: "json",
};
import searchFilingsFixture from "./fixtures/search-filings.json" with {
  type: "json",
};
import { logo } from "./logo";

// SEC EDGAR is what US public companies file with the Securities and Exchange Commission: their
// annual and quarterly reports, current reports, insider holdings, and the numbers inside the
// financial statements as structured data. It is read with no key and is free, so every operation
// is `anonymous`.
//
// The SEC does not take a request that does not say who sends it: its fair access rule is a
// `User-Agent` that names the sender (it answers 403 with a web page to none), at most ten
// requests a second from an address, and every call from a deployment comes from one address. The
// header below is that name; it carries no credential.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). `data.sec.gov` serves
// the company's filings (`submissions`) and the XBRL facts (`company-concept`, `frames`).
// `efts.sec.gov` is what the search page of sec.gov calls, and serves `search-companies` (what the
// search box suggests as it is typed) and `search-filings` (full-text search of the filings since
// 2001). The SEC documents the first and not the second, so a change there is not announced. A
// search that finds nothing is a 200 with an empty `hits`. A search that cannot run, such as one
// past the first 10,000 results, is a 200 as well, with `errorType` and a stack trace in place of
// `hits`, and is read as rejected. A company, a fact or a period that does not exist is a 404 with
// an XML body (`NoSuchKey`), which duang refuses as content that is not JSON, so that call is
// rejected and is not a miss (it is not recorded either).
//
// Not here: the documents of a filing as such (their addresses are in the answers, built as
// described by `search-filings`), the bulk files (they are zip files), and the ticker files of
// www.sec.gov, which the SEC serves only to a request whose `User-Agent` carries an email address
// to reach the sender at. `company-facts` is 4 to 8 MB for a big company, and a few are over the
// 8 MiB that duang returns.
const DATA = "https://data.sec.gov";
const SEARCH = "https://efts.sec.gov";

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

// The ten-digit form of a CIK, the number that the SEC gives each filer, as its addresses write it.
const company = { type: "string", pattern: "^CIK[0-9]{10}$" } as const;

const cikNote =
  "A filer is named by `CIK` and its CIK, the SEC's number for it, in ten digits with leading zeros: `CIK0000320193` is Apple. To find a company's CIK from its name or ticker, use `search-companies`.";
const missNote =
  "A company or fact that the SEC has none of is answered with an XML page, which duang does not return, so that call is rejected and does not end with no result.";

/** The search answers a request it cannot run with a 200 that has `errorType` and no `hits`. */
const searchFailure: FailureRule = ({ response }) =>
  response.status === 200 && at(response.body, "errorType") !== undefined
    ? "provider_rejected"
    : undefined;

const noHits: NoResultRule = {
  when: ({ response }) => {
    const hits = at(response.body, "hits", "hits");
    return response.status === 200 && Array.isArray(hits) && hits.length === 0;
  },
};

const hits = {
  type: "object",
  properties: {
    hits: {
      type: "object",
      properties: {
        total: { type: "object" },
        hits: { type: "array" },
      },
      required: ["hits"],
    },
  },
  required: ["hits"],
} as const;

const searchCompanies: OperationDefinition = {
  name: "search-companies",
  meta: meta(
    "Companies that match a name or a ticker, with their CIK.",
    "Returns the filers whose name or ticker matches what is typed, best match first, in `hits.hits`: each has `_id`, which is the CIK, and `_source` with `entity` (the name, and the ticker in brackets), `tickers` and `rank`. This is the way from a name or a ticker to the CIK that every other operation asks for. A name that matches no one is not an error: the call ends with no result.",
    [
      "It is the suggestion list of the SEC's search box, which the SEC does not document; a ticker ranks above a name.",
    ],
  ),
  examples: [
    { input: { query: { keysTyped: "apple" } } },
    { input: { query: { keysTyped: "NVDA" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: { keysTyped: { type: "string", minLength: 1, maxLength: 100 } },
    required: ["keysTyped"],
  }),
  failure: searchFailure,
  noResult: noHits,
  output: hits,
  request: {
    baseUrl: SEARCH,
    method: "GET",
    path: "/LATEST/search-index",
  },
};

// The search shows 100 results a page and reaches no further than its first 10,000.
const SEARCH_PAGE = 100;
const searchPages: PaginationDefinition = {
  next: ({ input, response }) => {
    const { from } = input.query;
    const next = (typeof from === "number" ? from : 0) + SEARCH_PAGE;
    const total = at(response.body, "hits", "total", "value");
    return typeof total === "number" && next < Math.min(total, 10_000)
      ? { query: { ...input.query, from: next } }
      : null;
  },
};

const searchFilings: OperationDefinition = {
  name: "search-filings",
  meta: meta(
    "Filings that contain words, with who filed them, the form and the date.",
    "Searches the text of the filings since 2001 and returns up to 100 at a time in `hits.hits`, best match first, with `hits.total` (a count that stops at 10,000). Each hit has `_id` as `accession:filename` and `_source` with `ciks`, `display_names`, `form`, `file_date`, `period_ending`, `adsh` (the accession number) and `biz_locations`. `q` is words; put a phrase in double quotes. `forms` narrows to forms joined by commas (`10-K`, `10-Q`, `8-K`, `4`), `ciks` to filers joined by commas (each CIK in ten digits with leading zeros), and `dateRange=custom` with `startdt` and `enddt` (all three, `YYYY-MM-DD`) to the dates a filing was filed. `from` is how many hits to skip, in steps of 100. A search that finds nothing is not an error: the call ends with no result. To list a company's filings without words, use `submissions`.",
    [
      "A filing's page is `https://www.sec.gov/Archives/edgar/data/{cik}/{adsh without dashes}/{filename}`, with `filename` the part of `_id` after the colon; duang does not read it.",
      "It is what the SEC's full-text search page calls, which the SEC does not document. Without `q` it lists filings by the other narrowings.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          q: '"supply chain"',
          forms: "10-K",
          ciks: "0000320193",
          dateRange: "custom",
          startdt: "2024-01-01",
          enddt: "2024-12-31",
        },
      },
    },
    {
      input: {
        query: { q: '"going concern"', forms: "10-K,10-Q" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: {
    type: "object",
    properties: {
      query: {
        type: "object",
        properties: {
          q: { type: "string", minLength: 1, maxLength: 500 },
          forms: {
            type: "string",
            pattern: "^[A-Za-z0-9/-]+(,[A-Za-z0-9/-]+)*$",
            maxLength: 200,
          },
          ciks: {
            type: "string",
            pattern: "^[0-9]{10}(,[0-9]{10})*$",
            maxLength: 220,
          },
          dateRange: { const: "custom" },
          startdt: { type: "string", format: "date" },
          enddt: { type: "string", format: "date" },
          from: { type: "integer", minimum: 0, maximum: 9900, multipleOf: 100 },
        },
        // The SEC ignores the dates without `dateRange`, and one of the two without the other.
        dependentRequired: {
          startdt: ["enddt", "dateRange"],
          enddt: ["startdt", "dateRange"],
        },
      },
    },
    additionalProperties: false,
  },
  failure: searchFailure,
  noResult: noHits,
  pagination: searchPages,
  output: hits,
  request: {
    baseUrl: SEARCH,
    method: "GET",
    path: "/LATEST/search-index",
    // What the search page sends with every search. It also tells this operation from
    // `search-companies`, which is at the same address and is told apart by having no such name.
    query: { category: "custom" },
  },
};

const submissions: OperationDefinition = {
  name: "submissions",
  meta: meta(
    "A company's profile and its list of filings.",
    `Returns the filer: \`name\`, \`tickers\`, \`exchanges\`, \`sic\` and \`sicDescription\` (its industry), \`fiscalYearEnd\`, \`stateOfIncorporation\`, former names, and \`filings.recent\`, its latest filings (at least a year, or 1,000) as parallel lists: the same position in \`accessionNumber\`, \`filingDate\`, \`reportDate\`, \`form\`, \`primaryDocument\` and \`primaryDocDescription\` is one filing. Older filings are in the files named in \`filings.files\`, such as \`CIK0000320193-submissions-001.json\`: ask for one by its name without \`.json\`, and the answer is only the same parallel lists, without the profile. ${cikNote}`,
    [
      "A filing's page is `https://www.sec.gov/Archives/edgar/data/{cik}/{accessionNumber without dashes}/{primaryDocument}`; duang does not read it.",
      missNote,
    ],
  ),
  examples: [
    { input: { path: { file: "CIK0000320193" } } },
    { input: { path: { file: "CIK0000320193-submissions-001" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      file: {
        type: "string",
        pattern: "^CIK[0-9]{10}(-submissions-[0-9]{3})?$",
      },
    },
  }),
  // The profile and its recent filings, or, for a `part`, only the lists of an older file.
  output: { type: "object" },
  request: {
    baseUrl: DATA,
    method: "GET",
    path: "/submissions/{file}.json",
  },
};

const companyFacts: OperationDefinition = {
  name: "company-facts",
  meta: meta(
    "Every number a company has reported, for every tag.",
    `Returns all the XBRL facts of the company in \`facts\`, by taxonomy (\`us-gaap\`, \`dei\`, \`ifrs-full\`) and then by tag, each with its \`label\`, \`description\` and \`units\`, whose values are as \`company-concept\` gives them. It is large: 4 to 8 MB for a big company, and a few are over the 8 MiB that duang returns, which fail as a rejected call. To read one tag, use \`company-concept\`. ${cikNote}`,
    [missNote],
  ),
  examples: [{ input: { path: { company: "CIK0000320193" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { company } }),
  output: {
    type: "object",
    properties: { cik: { type: "integer" }, facts: { type: "object" } },
    required: ["facts"],
  },
  request: {
    baseUrl: DATA,
    method: "GET",
    path: "/api/xbrl/companyfacts/{company}.json",
  },
};

const companyConcept: OperationDefinition = {
  name: "company-concept",
  meta: meta(
    "One reported number of a company, at every date it reported it.",
    `Returns every value that the company has reported under one XBRL tag, such as \`Assets\`, \`Revenues\`, \`NetIncomeLoss\` or \`EntityCommonStockSharesOutstanding\`, in \`units\` (by unit, such as \`USD\` or \`shares\`): each value has \`end\` (the date it is as of, and \`start\` for a period), \`val\`, \`fy\` and \`fp\` (the fiscal year and period of the filing), \`form\`, \`filed\`, \`accn\` and \`frame\` (the calendar period it fits, when it fits one). The same value appears once for each filing that repeats it. \`taxonomy\` is \`us-gaap\` for the accounting concepts, \`dei\` for the facts of the filing itself (shares outstanding, the public float), \`ifrs-full\` for companies that report under IFRS and \`srt\` for the rest. ${cikNote}`,
    [
      "The tag is exact and case-sensitive. A company reports revenue under `Revenues`, `RevenueFromContractWithCustomerExcludingAssessedTax` or another, by year, so a rejected tag does not prove it has no such number.",
      missNote,
    ],
  ),
  examples: [
    {
      input: {
        path: { company: "CIK0000320193", taxonomy: "us-gaap", tag: "Assets" },
      },
    },
    {
      input: {
        path: {
          company: "CIK0000789019",
          taxonomy: "us-gaap",
          tag: "NetIncomeLoss",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      company,
      taxonomy: { enum: ["us-gaap", "ifrs-full", "dei", "srt"] },
      tag: { type: "string", pattern: "^[A-Za-z0-9_]{1,200}$" },
    },
  }),
  output: {
    type: "object",
    properties: {
      cik: { type: "integer" },
      tag: { type: "string" },
      units: { type: "object" },
    },
    required: ["tag", "units"],
  },
  request: {
    baseUrl: DATA,
    method: "GET",
    path: "/api/xbrl/companyconcept/{company}/{taxonomy}/{tag}.json",
  },
};

const frames: OperationDefinition = {
  name: "frames",
  meta: meta(
    "One reported number of every company, for one period.",
    "Returns, in `data`, the value that each company reported under one XBRL tag for one calendar period: `entityName`, `cik`, `val`, `end`, `accn` and `loc` (its state or country). It is the way to compare companies, or to rank them, on one number. `period` is `CY2023` for a year (a flow, such as revenue), `CY2023Q4` for a quarter (a flow) and `CY2023Q4I` for an instant, the end of a quarter (a balance, such as assets). `unit` is `USD`, `shares`, `USD-per-shares` or `pure`. Each company gives one value: the latest filing that reports it, over the nearest fit to the period.",
    [
      "A frame of a common tag is hundreds of kilobytes, with thousands of companies, and is not paged: it is for ranking or looking up known `cik`s.",
      missNote,
    ],
  ),
  examples: [
    {
      input: {
        path: {
          taxonomy: "us-gaap",
          tag: "AccountsPayableCurrent",
          unit: "USD",
          period: "CY2019Q1I",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      taxonomy: { enum: ["us-gaap", "ifrs-full", "dei", "srt"] },
      tag: { type: "string", pattern: "^[A-Za-z0-9_]{1,200}$" },
      unit: { type: "string", pattern: "^[A-Za-z]+(-per-[A-Za-z]+)?$" },
      period: { type: "string", pattern: "^CY[0-9]{4}(Q[1-4])?I?$" },
    },
  }),
  output: {
    type: "object",
    properties: { tag: { type: "string" }, data: { type: "array" } },
    required: ["tag", "data"],
  },
  request: {
    baseUrl: DATA,
    method: "GET",
    path: "/api/xbrl/frames/{taxonomy}/{tag}/{unit}/{period}.json",
  },
};

// Normalize a numeric or CIK-prefixed SEC identifier into the 10-digit `CIK0000320193` path form.
function padCik(raw: unknown): string {
  const digits = String(raw).replace(/^CIK/i, "").replace(/^0+/, "") || "0";
  return `CIK${digits.padStart(10, "0")}`;
}

type XbrlFactRow = {
  readonly tag: string;
  readonly label?: string;
  readonly unit: string;
  readonly value: number;
  readonly period_end?: string;
  readonly filed_at?: string;
  readonly form?: string;
  readonly fiscal_year?: number;
  readonly fiscal_period?: string;
};

const HEADLINE_TAGS: Readonly<Record<string, readonly string[]>> = {
  revenue: [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
  ],
  net_income: ["NetIncomeLoss", "ProfitLoss"],
  assets: ["Assets"],
  liabilities: ["Liabilities"],
  operating_cash_flow: ["NetCashProvidedByUsedInOperatingActivities"],
  cash: [
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
  ],
  eps_diluted: ["EarningsPerShareDiluted"],
  shares_outstanding: [
    "EntityCommonStockSharesOutstanding",
    "CommonStockSharesOutstanding",
  ],
};

function latestObservation(
  concept: Json | undefined,
): { unit: string; item: Readonly<Record<string, Json>> } | undefined {
  const units = at(concept, "units");
  if (typeof units !== "object" || units === null || Array.isArray(units)) {
    return undefined;
  }
  const unitEntries = Object.entries(units);
  const preferred =
    unitEntries.find(([u]) => u === "USD") ??
    unitEntries.find(([u]) => u === "USD/shares") ??
    unitEntries.find(([u]) => u === "shares") ??
    unitEntries[0];
  if (preferred === undefined) return undefined;
  const [unit, rawList] = preferred;
  const items = listOf(rawList).filter(
    (entry): entry is Readonly<Record<string, Json>> =>
      typeof entry === "object" &&
      entry !== null &&
      !Array.isArray(entry) &&
      typeof at(entry, "val") === "number",
  );
  if (items.length === 0) return undefined;
  let best = items[0];
  for (const item of items) {
    const bestKey = `${textOf(best?.end) ?? ""}|${textOf(best?.filed) ?? ""}`;
    const curKey = `${textOf(item.end) ?? ""}|${textOf(item.filed) ?? ""}`;
    if (curKey > bestKey) best = item;
  }
  return best === undefined ? undefined : { unit, item: best };
}

function summarizeCompanyFacts(body: Json | undefined, fallbackCik: string) {
  const cikRaw = at(body, "cik");
  const cik =
    typeof cikRaw === "number" || typeof cikRaw === "string"
      ? String(cikRaw).padStart(10, "0")
      : fallbackCik.replace(/^CIK/i, "");
  const entityName = textOf(at(body, "entityName")) ?? cik;
  const allByTag = new Map<string, XbrlFactRow>();
  for (const taxonomy of ["us-gaap", "dei"] as const) {
    const group = at(body, "facts", taxonomy);
    if (typeof group !== "object" || group === null || Array.isArray(group)) {
      continue;
    }
    for (const [tag, concept] of Object.entries(group)) {
      if (allByTag.has(tag)) continue;
      const latest = latestObservation(concept);
      if (latest === undefined) continue;
      const value = num(latest.item.val);
      if (value === undefined) continue;
      const label = textOf(at(concept, "label"));
      const periodEnd = textOf(latest.item.end);
      const filedAt = textOf(latest.item.filed);
      const form = textOf(latest.item.form);
      const fiscalYear = wholeOf(latest.item.fy);
      const fiscalPeriod = textOf(latest.item.fp);
      allByTag.set(tag, {
        tag,
        ...(label === undefined ? {} : { label }),
        unit: latest.unit,
        value,
        ...(periodEnd === undefined ? {} : { period_end: periodEnd }),
        ...(filedAt === undefined ? {} : { filed_at: filedAt }),
        ...(form === undefined ? {} : { form }),
        ...(fiscalYear === undefined ? {} : { fiscal_year: fiscalYear }),
        ...(fiscalPeriod === undefined ? {} : { fiscal_period: fiscalPeriod }),
      });
    }
  }

  const headline: Record<string, number> = {};
  const prioritizedTags = new Set<string>();
  for (const [field, candidates] of Object.entries(HEADLINE_TAGS)) {
    for (const tag of candidates) {
      const hit = allByTag.get(tag);
      if (hit !== undefined) {
        headline[field] = hit.value;
        prioritizedTags.add(tag);
        break;
      }
    }
  }

  const facts = [...allByTag.values()]
    .sort((a, b) => {
      const aPri = prioritizedTags.has(a.tag) ? 1 : 0;
      const bPri = prioritizedTags.has(b.tag) ? 1 : 0;
      if (aPri !== bPri) return bPri - aPri;
      return (b.period_end ?? "").localeCompare(a.period_end ?? "");
    })
    .slice(0, 60);

  return {
    cik,
    entity_name: entityName,
    ...headline,
    facts,
  };
}

// What a search for a company is to a capability. The SEC's register has the companies that file with
// it, and the ones that are listed have a ticker, which is what is told: a filer with none (a person,
// a fund that is not traded) is left out. The name has its ticker in brackets after it.
const SERVES: Record<string, Serves> = {
  "company-facts": {
    capability: {
      name: "stocks.financials.get",
      input: (asked) => ({
        path: { company: padCik(asked.cik) },
      }),
      output: ({ input, response }) =>
        summarizeCompanyFacts(response.body, padCik(input.cik)),
    },
    noResult: { when: ({ response }) => response.status === 404 },
  },
  "search-companies": {
    capability: {
      name: "stocks.search",
      input: (asked) => ({ query: { keysTyped: asked.query } }),
      output: ({ response }) => ({
        results: listOf(at(response.body, "hits", "hits")).flatMap((hit) => {
          const entity = textOf(at(hit, "_source", "entity"));
          const symbol = textOf(at(hit, "_source", "tickers"))?.split(
            /[,\s]+/,
          )[0];
          return entity === undefined || symbol === undefined || symbol === ""
            ? []
            : [{ symbol, name: entity.replace(/\s*\([^)]*\)\s*$/, "") }];
        }),
      }),
    },
  },
  "search-filings": {
    capability: {
      name: "stocks.filings.search",
      input: (asked) => ({
        query: {
          q: asked.query,
          ...(typeof asked.forms === "string" ? { forms: asked.forms } : {}),
          ...(typeof asked.start_date === "string" ||
          typeof asked.end_date === "string"
            ? {
                dateRange: "custom",
                ...(typeof asked.start_date === "string"
                  ? { startdt: asked.start_date }
                  : {}),
                ...(typeof asked.end_date === "string"
                  ? { enddt: asked.end_date }
                  : {}),
              }
            : {}),
        },
      }),
      output: ({ response }) => ({
        filings: entries(
          at(response.body, "hits", "hits"),
          (hit) => {
            const src = at(hit, "_source");
            return {
              form: textOf(at(src, "form")) ?? textOf(at(src, "root_forms", 0)),
              filed_at: textOf(at(src, "file_date")),
              company: textOf(at(src, "display_names", 0)),
              cik: textOf(at(src, "ciks", 0)),
              accession_number: textOf(at(src, "adsh")),
              period_ending: textOf(at(src, "period_ending")),
            };
          },
          ["form", "filed_at"],
        ),
      }),
    },
  },
};

export const secEdgar: ProviderDefinition = {
  name: "sec-edgar",
  meta: {
    title: "SEC EDGAR",
    topics: ["stocks"],
    kind: "data",
    logo,
    summary:
      "What US public companies file: reports, disclosures, and the numbers in their statements.",
    homepage: "https://www.sec.gov/edgar",
    documentation:
      "https://www.sec.gov/search-filings/edgar-application-programming-interfaces",
    ask: [
      {
        say: "What is Apple's CIK, and what other companies are called Apple?",
        operation: "search-companies",
        sample: sampleOf(searchCompaniesFixture, ["hits"]),
        reply:
          "SEC EDGAR company search results:\n\n- **Apple Inc.** — CIK `0000320193` (matches query)\n\nUse CIK `0000320193` to look up Apple's 10-K/10-Q filings, XBRL facts, or recent submissions.",
      },
      {
        say: "Which 10-K filings of Apple in 2024 mention the supply chain?",
        operation: "search-filings",
        sample: sampleOf(searchFilingsFixture, ["hits"]),
        reply:
          'Matching **10-K** filings for **Apple Inc.** (`0000320193`) mentioning "supply chain" in 2024 are listed in the filing hits above, including accession numbers and filing dates.\n\nWant me to pull the full submission metadata or specific XBRL financial concepts for Apple?',
      },
      {
        say: "How have Apple's total assets changed over the years it has reported?",
        operation: "company-concept",
        sample: sampleOf(conceptFixture),
        reply:
          "## Apple Inc. — Total Assets (`us-gaap:Assets`)\n\n| Period end | Form | Fiscal | Filed | Total Assets |\n|---|---|---|---|---|\n| **2008-09-27** | 10-Q | FY2009 Q3 | 2009-07-22 | $39.57B |\n| **2008-09-27** | 10-K | FY2009 FY | 2009-10-27 | $39.57B |\n| **2008-09-27** | 10-K/A | FY2009 FY | 2010-01-25 | $36.17B |\n\nThe 10-K/A amendment in January 2010 restated September 2008 assets from $39.57B to $36.17B.",
      },
    ],
    limits: [
      "Only companies that file with the SEC: US public companies, and foreign ones listed in the US.",
      "A company or fact the SEC has none of fails as a rejected call, not as an empty answer.",
      "The SEC allows ten requests a second from an address, and every call from a deployment comes from one.",
      "The text of a filing's document is not read, only the list of filings and the numbers in them.",
    ],
  },
  hosts: [DATA, SEARCH],
  // The SEC refuses a request that does not name its sender, and one that names a web address.
  headers: { Accept: "application/json", "User-Agent": "duang fastagent-sh" },
  anonymous: true,
  operations: serving(
    [
      searchCompanies,
      searchFilings,
      submissions,
      companyFacts,
      companyConcept,
      frames,
    ],
    SERVES,
  ),
};
