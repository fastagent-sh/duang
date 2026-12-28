import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { sampleOf } from "../sample";
import { entries, listOf, num, textOf } from "../serve";
import { endpoints, releaseObservations } from "./endpoints";
import observationsFixture from "./fixtures/observations.json" with {
  type: "json",
};
import observationsUnitsFixture from "./fixtures/observations-units.json" with {
  type: "json",
};
import searchSeriesFixture from "./fixtures/search-series.json" with {
  type: "json",
};
import { logo } from "./logo";

// FRED is the economic database of the Federal Reserve Bank of St. Louis: 800,000 time series of
// interest rates, inflation, employment, money, output and trade, from the Federal Reserve, the
// Bureau of Labor Statistics, the Census Bureau and other sources in the US and abroad. The St.
// Louis Fed issues API keys for nothing and charges nothing per call, so every operation is metered
// with nothing.
//
// Every request asks for JSON (`file_type=json`); FRED answers XML otherwise. A request that
// FRED refuses is a 400 whose JSON body has `error_code` and `error_message`, and that is the
// answer to all of: a key that is not given, a key that is not registered, a series or a category
// that does not exist, and a parameter that is not valid. The message tells them apart, so the
// failure and no-result rules read it. The rate limit is 120 requests a minute, with a 429.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): a key that FRED does
// not know is a 400 that names `api_key` on v1, and a 401 on v2. Recorded with a registered key:
// the search, a series, its observations (also with `units`), a category with its children and its
// series, releases, sources, tags, v2 `release-observations` (and its 404 when a release does not
// exist), and a search and a series that find nothing. The other operations' shapes are taken from
// FRED's documentation.
// Numbers are strings in `observations`, and a date with no value has `"."`, as FRED writes them.
//
// Version 2 of the API has one request, `release-observations`, which reads every series of a
// release at once, a page at a time (`has_more` and `next_cursor`). It takes the key in an
// `Authorization` header and not in the query.
//
// Not here: FRED's maps (GeoFRED), and the file formats other than JSON.
import {
  categoryId,
  date,
  doesNotExist,
  emptyList,
  FRED,
  failure,
  fredExample,
  fredInput,
  meta,
  offsets,
  SEARCH_ORDER,
  SERIES_ORDER,
  seriesId,
  sortOrder,
} from "./shared";

const FREE: UsageDefinition = { meters: {} };

const realtime = { realtime_start: date, realtime_end: date } as const;
const tagNames = {
  type: "string",
  pattern: "^[a-z0-9 ._:-]+(;[a-z0-9 ._:-]+)*$",
  maxLength: 500,
} as const;
const realtimeNote =
  "`realtime_start` and `realtime_end` (`YYYY-MM-DD`) give the data as FRED had it in that period, which is how a past vintage is read (ALFRED). Without them it is today's.";

const searchSeries: OperationDefinition = {
  name: "search-series",
  capability: {
    name: "economy.series.search",
    input: (asked) => ({
      query: {
        file_type: "json",
        search_text: asked.query,
        limit: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      series: entries(
        at(response.body, "seriess"),
        (item) => ({
          id: textOf(at(item, "id")),
          title: textOf(at(item, "title")),
          frequency: textOf(at(item, "frequency")),
          units: textOf(at(item, "units")),
          seasonal_adjustment: textOf(at(item, "seasonal_adjustment")),
          observation_start: textOf(at(item, "observation_start")),
          observation_end: textOf(at(item, "observation_end")),
        }),
        ["id", "title"],
      ),
    }),
  },
  meta: meta(
    "Economic data series that match words, with what each measures and how often.",
    "Returns the series that match `search_text`, best match first, in `seriess` (FRED's spelling), with `count`, how many match in all. Each has its `id` (what `observations` asks for), `title`, `frequency`, `units`, `seasonal_adjustment`, `observation_start`, `observation_end`, `last_updated`, `popularity` and `notes`. `search_type` is `full_text` (the default) or `series_id`, which matches the start of the id. `filter_variable` with `filter_value` narrows to a `frequency` (such as `Monthly`), `units` or `seasonal_adjustment` (`Seasonally Adjusted` or `Not Seasonally Adjusted`). `order_by` with `sort_order` orders them, such as `popularity` and `desc`. `limit` is up to 1,000, which is also what FRED gives when it is not set, and each series carries long notes, so ask for fewer; `offset` skips that many. A search that finds nothing is not an error: the call ends with no result.",
    [
      "A series id is FRED's own, such as `CPIAUCSL` (consumer prices), `UNRATE` (unemployment), `FEDFUNDS` (the federal funds rate), `GDP` or `DGS10` (the 10-year Treasury yield).",
    ],
  ),
  examples: [
    { input: fredExample({ search_text: "consumer price index", limit: 5 }) },
    {
      input: fredExample({
        search_text: "unemployment rate",
        filter_variable: "frequency",
        filter_value: "Monthly",
        order_by: "popularity",
        sort_order: "desc",
        limit: 5,
      }),
    },
  ],
  effect: "read",
  input: fredInput({
    properties: {
      search_text: { type: "string", minLength: 1, maxLength: 200 },
      search_type: { enum: ["full_text", "series_id"] },
      order_by: { enum: [...SEARCH_ORDER] },
      sort_order: sortOrder,
      filter_variable: {
        enum: ["frequency", "units", "seasonal_adjustment"],
      },
      filter_value: { type: "string", minLength: 1, maxLength: 100 },
      tag_names: tagNames,
      exclude_tag_names: tagNames,
      ...realtime,
      limit: { type: "integer", minimum: 1, maximum: 1000 },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["search_text"],
    dependentRequired: {
      filter_variable: ["filter_value"],
      filter_value: ["filter_variable"],
    },
  }),
  failure,
  noResult: emptyList("seriess"),
  pagination: offsets(20),
  output: {
    type: "object",
    properties: { count: { type: "integer" }, seriess: { type: "array" } },
    required: ["seriess"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/series/search",
  },
};

const series: OperationDefinition = {
  name: "series",
  meta: meta(
    "What one data series measures: its title, units, frequency and dates.",
    "Returns the series with this `series_id` in `seriess`, as a list of one: its `title`, `frequency`, `units`, `seasonal_adjustment`, `observation_start`, `observation_end`, `last_updated`, `popularity` and `notes` (what it measures and where the numbers come from). To read its numbers, use `observations`. A series that does not exist is not an error: the call ends with no result.",
    [realtimeNote],
  ),
  examples: [{ input: fredExample({ series_id: "CPIAUCSL" }) }],
  effect: "read",
  input: fredInput({
    properties: { series_id: seriesId, ...realtime },
    required: ["series_id"],
  }),
  failure,
  noResult: doesNotExist,
  output: {
    type: "object",
    properties: { seriess: { type: "array" } },
    required: ["seriess"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/series",
  },
};

const observations: OperationDefinition = {
  name: "observations",
  capability: {
    name: "economy.series.observations",
    input: (asked) => ({
      query: {
        file_type: "json",
        series_id: asked.series_id,
        sort_order: "desc",
        limit: typeof asked.limit === "number" ? asked.limit : 24,
        ...(typeof asked.start_date === "string"
          ? { observation_start: asked.start_date }
          : {}),
        ...(typeof asked.end_date === "string"
          ? { observation_end: asked.end_date }
          : {}),
      },
    }),
    output: ({ input, response }) => ({
      series_id: String(input.series_id),
      observations: listOf(at(response.body, "observations")).flatMap(
        (item) => {
          const obsDate = textOf(at(item, "date"));
          const value = num(at(item, "value"));
          return obsDate === undefined || value === undefined
            ? []
            : [{ date: obsDate, value }];
        },
      ),
    }),
  },
  meta: meta(
    "The numbers of a data series, date by date.",
    'Returns the values of the series in `observations`, each with its `date` and its `value`, with `count`, how many there are in all. A value is text, as FRED writes it, and a date that has none is `"."`. `observation_start` and `observation_end` (`YYYY-MM-DD`) cut the dates. `units` changes what is returned: `lin` is the levels (the default), `chg` the change from the last value, `ch1` the change from a year ago, `pch` the percent change, `pc1` the percent change from a year ago, `pca` the compounded annual rate of change, `cch` and `cca` the continuously compounded rates, and `log` the natural log. `frequency` converts to a lower one (`d`, `w`, `m`, `q`, `a`), by `aggregation_method` (`avg`, `sum` or `eop`, the end of the period). `sort_order` `desc` with `limit` gives the latest values first. A series that does not exist is not an error: the call ends with no result.',
    [
      realtimeNote,
      "`vintage_dates` (dates joined by commas) with `output_type` 2 gives the values as they were on each of those dates, one column for each; `output_type` 3 gives only the values that are new or changed, and 4 the initial release of each.",
      "To get the latest value, ask for `sort_order` `desc` with `limit` 1. Without a `limit`, FRED returns every value, up to 100,000.",
      "For inflation as a rate, ask `CPIAUCSL` with `units` `pc1`. The series itself is an index.",
    ],
  ),
  examples: [
    {
      input: fredExample({
        series_id: "UNRATE",
        sort_order: "desc",
        limit: 12,
      }),
    },
    {
      input: fredExample({
        series_id: "CPIAUCSL",
        units: "pc1",
        observation_start: "2020-01-01",
      }),
    },
  ],
  effect: "read",
  input: fredInput({
    properties: {
      series_id: seriesId,
      observation_start: date,
      observation_end: date,
      units: {
        enum: ["lin", "chg", "ch1", "pch", "pc1", "pca", "cch", "cca", "log"],
      },
      frequency: { enum: ["d", "w", "bw", "m", "q", "sa", "a"] },
      aggregation_method: { enum: ["avg", "sum", "eop"] },
      sort_order: sortOrder,
      ...realtime,
      vintage_dates: {
        type: "string",
        pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}(,[0-9]{4}-[0-9]{2}-[0-9]{2})*$",
        maxLength: 2000,
      },
      output_type: { enum: [1, 2, 3, 4] },
      limit: { type: "integer", minimum: 1, maximum: 100000 },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["series_id"],
  }),
  failure,
  noResult: doesNotExist,
  pagination: offsets(100000),
  output: {
    type: "object",
    properties: {
      count: { type: "integer" },
      observations: {
        type: "array",
        items: {
          type: "object",
          // `value`, but `output_type` 2 and 3 give a column for each vintage date instead.
          properties: { date: { type: "string" } },
          required: ["date"],
        },
      },
    },
    required: ["observations"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/series/observations",
  },
};

const category: OperationDefinition = {
  name: "category",
  meta: meta(
    "One category of FRED's catalogue: its name and the category above it.",
    "Returns the category with this `category_id` in `categories`, as a list of one: its `id`, `name` and `parent_id`. The top of the catalogue is `0`. To read what is under it, use `category-children` for the categories and `category-series` for the series.",
  ),
  examples: [{ input: fredExample({ category_id: 32991 }) }],
  effect: "read",
  input: fredInput({
    properties: { category_id: categoryId, ...realtime },
    required: ["category_id"],
  }),
  failure,
  noResult: doesNotExist,
  output: {
    type: "object",
    properties: { categories: { type: "array" } },
    required: ["categories"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/category",
  },
};

const categoryChildren: OperationDefinition = {
  name: "category-children",
  meta: meta(
    "The categories under a category, which is how FRED's catalogue is browsed.",
    "Returns the categories directly under `category_id` in `categories`, each with its `id`, `name` and `parent_id`. Start at `0` for the top: Money, Banking & Finance, Population, Employment & Labor Markets, National Accounts, Production & Business Activity, Prices, International Data, U.S. Regional Data and Academic Data. A category with none under it has an empty list, which is not an error: the call ends with no result, and its series are read with `category-series`.",
  ),
  examples: [
    { input: fredExample({ category_id: 0 }) },
    { input: fredExample({ category_id: 32991 }) },
  ],
  effect: "read",
  input: fredInput({
    properties: { category_id: categoryId, ...realtime },
    required: ["category_id"],
  }),
  failure,
  noResult: {
    when: (answered) =>
      doesNotExist.when(answered) || emptyList("categories").when(answered),
  },
  output: {
    type: "object",
    properties: { categories: { type: "array" } },
    required: ["categories"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/category/children",
  },
};

const categorySeries: OperationDefinition = {
  name: "category-series",
  meta: meta(
    "The data series in a category.",
    "Returns the series that are in the category `category_id`, in `seriess`, with `count`, how many there are in all; each is as `series` gives it. `order_by` with `sort_order` orders them, such as `popularity` and `desc`. `limit` is up to 1,000, which is also what FRED gives when it is not set; `offset` skips that many. A category with no series of its own (one that only has categories under it) has an empty list, which is not an error: the call ends with no result.",
  ),
  examples: [
    {
      input: fredExample({
        category_id: 32991,
        order_by: "popularity",
        sort_order: "desc",
        limit: 10,
      }),
    },
  ],
  effect: "read",
  input: fredInput({
    properties: {
      category_id: categoryId,
      order_by: { enum: [...SERIES_ORDER] },
      sort_order: sortOrder,
      filter_variable: { enum: ["frequency", "units", "seasonal_adjustment"] },
      filter_value: { type: "string", minLength: 1, maxLength: 100 },
      tag_names: tagNames,
      exclude_tag_names: tagNames,
      ...realtime,
      limit: { type: "integer", minimum: 1, maximum: 1000 },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["category_id"],
    dependentRequired: {
      filter_variable: ["filter_value"],
      filter_value: ["filter_variable"],
    },
  }),
  failure,
  noResult: {
    when: (answered) =>
      doesNotExist.when(answered) || emptyList("seriess").when(answered),
  },
  pagination: offsets(20),
  output: {
    type: "object",
    properties: { count: { type: "integer" }, seriess: { type: "array" } },
    required: ["seriess"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/category/series",
  },
};

export const fred: ProviderDefinition = {
  name: "fred",
  meta: {
    title: "FRED",
    topics: ["economy"],
    kind: "data",
    logo,
    summary:
      "US and world economic data from the Federal Reserve Bank of St. Louis: rates, inflation, jobs, money and output.",
    homepage: "https://fred.stlouisfed.org",
    documentation: "https://fred.stlouisfed.org/docs/api/fred/",
    ask: [
      {
        say: "What is the latest US unemployment rate?",
        operation: "observations",
        sample: sampleOf(observationsFixture),
        reply:
          "## US unemployment rate (`UNRATE`)\n\nThe latest reading is **4.1%** for **October 2026**, edging down 0.1 percentage points from September.\n\n| Month | Rate | Change vs. prior month |\n|---|---|---|\n| **October 2026** | **4.1%** | -0.1 pp |\n| September 2026 | 4.2% | +0.1 pp |\n| August 2026 | 4.1% | — |\n\nFRED tracks **946** monthly observations in this series.\n\nWant me to pull the full 12-month trend or compare it with the labor force participation rate?",
      },
      {
        say: "Which data series does FRED have on consumer prices?",
        operation: "search-series",
        sample: sampleOf(searchSeriesFixture),
        reply:
          "## Consumer price index series in FRED\n\nFRED matches **30,416** series. The top three for the U.S. City Average (Index 1982–1984 = 100) are:\n\n| Series ID | Adjustment | Frequency | Coverage | Popularity |\n|---|---|---|---|---|\n| **`CPIAUCSL`** | Seasonally Adjusted | Monthly | 1947-01 to 2026-10 | 97 |\n| **`CPIAUCNS`** | Not Seasonally Adjusted | Monthly | 1913-01 to 2026-10 | 81 |\n| **`CUUS0000SA0`** | Not Seasonally Adjusted | Semiannual | 1984-01 to 2026-01 | 36 |\n\n**`CPIAUCSL`** is the headline CPI series most commonly used for US inflation; for core CPI excluding food and energy, FRED notes **`CPILFESL`**.\n\nWant me to fetch the latest year-over-year readings for `CPIAUCSL` or `CPILFESL`?",
      },
      {
        say: "How fast are US consumer prices rising compared with a year ago?",
        operation: "observations",
        sample: sampleOf(observationsUnitsFixture),
        reply:
          "## US CPI year-over-year inflation (`CPIAUCSL`, `units=pc1`)\n\nQuerying `CPIAUCSL` with `units=pc1` returns the **percent change from one year ago** across **82 monthly observations** starting January 2020:\n\n| Month | YoY CPI change |\n|---|---|\n| **January 2020** | **2.60%** (`2.59977`) |\n| **February 2020** | **2.34%** (`2.34132`) |\n| **March 2020** | **1.49%** (`1.49404`) |\n\nUsing `units=pc1` converts the raw CPI index directly into an annualized inflation rate without extra calculation.\n\nWant me to fetch the most recent 12 months in reverse order (`sort_order=desc`) instead?",
      },
    ],
    limits: [
      "GeoFRED's maps and the file formats other than JSON are not served.",
      "FRED allows 120 requests a minute for a key.",
    ],
    keySource: {
      url: "https://fredaccount.stlouisfed.org/apikeys",
      steps: [
        "Create a free account at the St. Louis Fed (FRED) and sign in.",
        "Open My Account, then API Keys, and request an API key.",
        "Copy the 32-character key.",
      ],
    },
  },
  hosts: [FRED],
  headers: { Accept: "application/json" },
  // In the query, which is the only place FRED reads its key from. It is added when the request is
  // sent, and the recordings do not hold it.
  auth: { inject: [{ in: "query", name: "api_key", value: "{key}" }] },
  operations: [
    searchSeries,
    series,
    observations,
    category,
    categoryChildren,
    categorySeries,
    ...endpoints,
    releaseObservations,
  ].map((operation) => ({ ...operation, usage: FREE })),
};
