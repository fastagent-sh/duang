import {
  at,
  type Json,
  type JsonSchema,
  type OperationDefinition,
  type PaginationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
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
  SERIES_ORDER,
  seriesId,
  sortOrder,
} from "./shared";

// The rest of FRED's version 1 API: the categories, releases, sources and tags that the series are
// filed under, and the feeds of what changed. Each is written from FRED's documentation of its
// parameters (docs/api/fred/<name>.html), and none has been sent with a registered key (see the
// note in provider.ts).

const integer = (maximum: number) =>
  ({ type: "integer", minimum: 1, maximum }) as const;
const offset = { type: "integer", minimum: 0 } as const;
const text = (maximum: number) =>
  ({ type: "string", minLength: 1, maxLength: maximum }) as const;

// FRED names tags in lower case, with a hyphen, and takes a list of them joined by semicolons.
const tagList = {
  type: "string",
  pattern: "^[a-z0-9 ._:-]+(;[a-z0-9 ._:-]+)*$",
  maxLength: 500,
} as const;
const tagGroup = { enum: ["freq", "gen", "geo", "geot", "rls", "seas", "src"] };
const TAG_ORDER = ["series_count", "popularity", "created", "name", "group_id"];
const RELEASE_ORDER = [
  "release_id",
  "name",
  "press_release",
  "realtime_start",
  "realtime_end",
];
const SOURCE_ORDER = ["source_id", "name", "realtime_start", "realtime_end"];
const RELEASE_DATE_ORDER = ["release_date", "release_id", "release_name"];

const releaseId = { type: "integer", minimum: 0 } as const;
const sourceId = { type: "integer", minimum: 1 } as const;
const realtime = { realtime_start: date, realtime_end: date } as const;

const tagsNote =
  "A tag is an attribute of a series, in lower case with hyphens, such as `gdp`, `monthly` or `nsa`. `tag_group_id` is the kind of tag: `freq` (frequency), `gen` (general), `geo` (geography), `geot` (geography type), `rls` (release), `seas` (seasonal adjustment) or `src` (source). Tags in `tag_names` are joined by semicolons.";
const realtimeNote =
  "`realtime_start` and `realtime_end` (`YYYY-MM-DD`) give the data as FRED had it in that period, which is how a past vintage is read (ALFRED). Without them it is today's.";
const seriesNote =
  "Each series is as `series` gives it. `limit` is up to 1,000, which is also what FRED gives when it is not set, and each series carries long notes, so ask for fewer; `offset` skips that many.";

interface Spec {
  readonly name: string;
  readonly path: string;
  readonly summary: string;
  readonly description: string;
  readonly notes?: string[];
  readonly examples: readonly Record<string, Json>[];
  /** The input fields, with how each is asked. */
  readonly properties: Record<string, JsonSchema>;
  readonly required?: readonly string[];
  readonly dependentRequired?: Record<string, string[]>;
  /** The list that FRED answers with, and a miss of it when it is empty. */
  readonly list?: string;
  /** Whether the list is read by `offset`, with the size of a page when `limit` is not given. */
  readonly paged?: number;
  /** An id that can be missing, which FRED answers with a 400 that says it does not exist. */
  readonly byId?: boolean;
}

function endpoint(spec: Spec): OperationDefinition {
  return {
    name: spec.name,
    meta: meta(spec.summary, spec.description, spec.notes),
    examples: spec.examples.map((query) => ({ input: fredExample(query) })),
    effect: "read",
    input: fredInput(spec),
    failure,
    // A list with nothing in it, or an id that FRED does not have, is a miss.
    noResult: {
      when: (answered) =>
        (spec.byId === true && doesNotExist.when(answered)) ||
        (spec.list !== undefined && emptyList(spec.list).when(answered)),
    },
    ...(spec.paged === undefined ? {} : { pagination: offsets(spec.paged) }),
    output: {
      type: "object",
      ...(spec.list === undefined
        ? {}
        : {
            properties: { [spec.list]: { type: "array" } },
            required: [spec.list],
          }),
    },
    request: {
      baseUrl: FRED,
      method: "GET",
      path: spec.path,
    },
  };
}

/** The parameters of a list of tags. */
const tagParams = (more: Record<string, JsonSchema> = {}, maximum = 1000) => ({
  ...realtime,
  tag_names: tagList,
  tag_group_id: tagGroup,
  search_text: text(200),
  limit: integer(maximum),
  offset,
  order_by: { enum: TAG_ORDER },
  sort_order: sortOrder,
  ...more,
});

/** The parameters of a list of series. */
const seriesParams = (
  more: Record<string, JsonSchema> = {},
): Record<string, JsonSchema> => ({
  ...realtime,
  limit: integer(1000),
  offset,
  order_by: { enum: [...SERIES_ORDER] },
  sort_order: sortOrder,
  filter_variable: { enum: ["frequency", "units", "seasonal_adjustment"] },
  filter_value: text(100),
  tag_names: tagList,
  exclude_tag_names: tagList,
  ...more,
});
const FILTER_PAIR = {
  filter_variable: ["filter_value"],
  filter_value: ["filter_variable"],
};

export const endpoints: readonly OperationDefinition[] = [
  endpoint({
    name: "category-related",
    path: "/fred/category/related",
    summary:
      "The categories that a category is related to, outside its own tree.",
    description:
      "Returns, in `categories`, the categories that are related to `category_id` by a one-way relation that is not part of the parent-child tree. Most categories have none, which is not an error: the call ends with no result. " +
      realtimeNote,
    examples: [{ category_id: 32073 }],
    properties: { category_id: categoryId, ...realtime },
    required: ["category_id"],
    list: "categories",
    byId: true,
  }),
  endpoint({
    name: "category-tags",
    path: "/fred/category/tags",
    summary: "The tags of the series in a category.",
    description:
      "Returns, in `tags`, the tags that the series in `category_id` carry, each with its `name`, `group_id`, `notes`, `popularity` and `series_count`. `search_text` and `tag_names` narrow them. " +
      tagsNote,
    examples: [{ category_id: 125, tag_group_id: "geo", limit: 10 }],
    properties: tagParams({ category_id: categoryId }),
    required: ["category_id"],
    list: "tags",
    paged: 1000,
    byId: true,
  }),
  endpoint({
    name: "category-related-tags",
    path: "/fred/category/related_tags",
    summary: "The tags that go with some tags, among the series of a category.",
    description:
      "Returns, in `tags`, the tags that the series of `category_id` carry together with the tags in `tag_names`, and not any in `exclude_tag_names`. " +
      tagsNote,
    examples: [
      { category_id: 125, tag_names: "services;quarterly", limit: 10 },
    ],
    properties: tagParams({
      category_id: categoryId,
      exclude_tag_names: tagList,
    }),
    required: ["category_id", "tag_names"],
    list: "tags",
    paged: 1000,
    byId: true,
  }),
  endpoint({
    name: "releases",
    path: "/fred/releases",
    summary:
      "Every release of economic data, such as the CPI or the jobs report.",
    description:
      "Returns, in `releases`, every release that FRED has, each with its `id`, `name`, `press_release` (whether it is a press release) and `link`. A release is a publication of data by a source, and its series are read with `release-series`. `order_by` is `release_id`, `name`, `press_release`, `realtime_start` or `realtime_end`. " +
      realtimeNote,
    examples: [{ limit: 20, order_by: "name" }],
    properties: {
      ...realtime,
      limit: integer(1000),
      offset,
      order_by: { enum: RELEASE_ORDER },
      sort_order: sortOrder,
    },
    list: "releases",
    paged: 1000,
  }),
  endpoint({
    name: "releases-dates",
    path: "/fred/releases/dates",
    summary: "The dates on which releases came out, or are to come out.",
    description:
      "Returns, in `release_dates`, the dates of every release, each with its `release_id`, `release_name` and `date`, newest first by default. Release dates are what the sources publish, and do not always say when the data is on FRED. `include_release_dates_with_no_data` also lists the dates that a release is due and has no data yet, which is how the calendar of coming releases is read. `limit` is up to 1,000. " +
      realtimeNote,
    examples: [
      {
        limit: 10,
        sort_order: "desc",
        include_release_dates_with_no_data: true,
      },
    ],
    properties: {
      ...realtime,
      limit: integer(1000),
      offset,
      order_by: { enum: RELEASE_DATE_ORDER },
      sort_order: sortOrder,
      include_release_dates_with_no_data: { type: "boolean" },
    },
    list: "release_dates",
    paged: 1000,
  }),
  endpoint({
    name: "release",
    path: "/fred/release",
    summary: "One release: its name and where it is published.",
    description:
      "Returns the release `release_id` in `releases`, as a list of one, with its `name`, `press_release` and `link`. To find the id, use `releases` or `series-release`. " +
      realtimeNote,
    examples: [{ release_id: 53 }],
    properties: { release_id: releaseId, ...realtime },
    required: ["release_id"],
    list: "releases",
    byId: true,
  }),
  endpoint({
    name: "release-dates",
    path: "/fred/release/dates",
    summary: "The dates on which one release came out.",
    description:
      "Returns, in `release_dates`, the dates of the release `release_id`, with its `release_id` and `date`, oldest first by default. `limit` is up to 10,000. `include_release_dates_with_no_data` also lists a date that the release is due and has no data yet. " +
      realtimeNote,
    examples: [{ release_id: 82, limit: 10, sort_order: "desc" }],
    properties: {
      release_id: releaseId,
      ...realtime,
      limit: integer(10000),
      offset,
      sort_order: sortOrder,
      include_release_dates_with_no_data: { type: "boolean" },
    },
    required: ["release_id"],
    list: "release_dates",
    paged: 10000,
    byId: true,
  }),
  endpoint({
    name: "release-series",
    path: "/fred/release/series",
    summary: "The data series that a release gives.",
    description:
      "Returns, in `seriess`, the series of the release `release_id`, with `count`, how many there are in all. `filter_variable` with `filter_value` narrows to a `frequency`, `units` or `seasonal_adjustment`, and `tag_names` and `exclude_tag_names` to series with those tags. " +
      seriesNote,
    notes: [realtimeNote],
    examples: [
      { release_id: 51, limit: 10, order_by: "popularity", sort_order: "desc" },
    ],
    properties: seriesParams({ release_id: releaseId }),
    required: ["release_id"],
    dependentRequired: FILTER_PAIR,
    list: "seriess",
    paged: 20,
    byId: true,
  }),
  endpoint({
    name: "release-sources",
    path: "/fred/release/sources",
    summary: "The sources that a release is made from.",
    description:
      "Returns, in `sources`, the sources of the release `release_id`, each with its `id`, `name` and `link`. " +
      realtimeNote,
    examples: [{ release_id: 51 }],
    properties: { release_id: releaseId, ...realtime },
    required: ["release_id"],
    list: "sources",
    byId: true,
  }),
  endpoint({
    name: "release-tags",
    path: "/fred/release/tags",
    summary: "The tags of the series in a release.",
    description:
      "Returns, in `tags`, the tags that the series of the release `release_id` carry. " +
      tagsNote,
    examples: [{ release_id: 86, tag_group_id: "geo" }],
    properties: tagParams({ release_id: releaseId }),
    required: ["release_id"],
    list: "tags",
    paged: 1000,
    byId: true,
  }),
  endpoint({
    name: "release-related-tags",
    path: "/fred/release/related_tags",
    summary: "The tags that go with some tags, among the series of a release.",
    description:
      "Returns, in `tags`, the tags that the series of the release `release_id` carry together with the tags in `tag_names`, and not any in `exclude_tag_names`. " +
      tagsNote,
    examples: [{ release_id: 86, tag_names: "sa;foreign" }],
    properties: tagParams({
      release_id: releaseId,
      exclude_tag_names: tagList,
    }),
    required: ["release_id", "tag_names"],
    list: "tags",
    paged: 1000,
    byId: true,
  }),
  endpoint({
    name: "release-tables",
    path: "/fred/release/tables",
    summary: "The table of a release, as a tree of its lines.",
    description:
      "Returns the tables of the release `release_id` as a tree, in `elements`: each element has its `element_id`, `release_id`, `series_id` (when it is a series), `parent_id`, `line`, `type`, `name`, `level` and `children`. Start from the root, or from the element `element_id`, and go down. `include_observation_values` adds each series' value for `observation_date` (`YYYY-MM-DD`, the latest when it is not given).",
    examples: [
      { release_id: 53, element_id: 12886, include_observation_values: true },
    ],
    properties: {
      release_id: releaseId,
      element_id: { type: "integer", minimum: 0 },
      include_observation_values: { type: "boolean" },
      observation_date: date,
    },
    required: ["release_id"],
    byId: true,
  }),
  endpoint({
    name: "series-categories",
    path: "/fred/series/categories",
    summary: "The categories that a data series is filed under.",
    description:
      "Returns, in `categories`, the categories of the series `series_id`, each with its `id`, `name` and `parent_id`. " +
      realtimeNote,
    examples: [{ series_id: "EXJPUS" }],
    properties: { series_id: seriesId, ...realtime },
    required: ["series_id"],
    list: "categories",
    byId: true,
  }),
  endpoint({
    name: "series-release",
    path: "/fred/series/release",
    summary: "The release that a data series comes from.",
    description:
      "Returns, in `releases`, the release of the series `series_id`, with its `id`, `name`, `press_release` and `link`. " +
      realtimeNote,
    examples: [{ series_id: "IRA" }],
    properties: { series_id: seriesId, ...realtime },
    required: ["series_id"],
    list: "releases",
    byId: true,
  }),
  endpoint({
    name: "series-tags",
    path: "/fred/series/tags",
    summary: "The tags of a data series.",
    description:
      "Returns, in `tags`, the tags of the series `series_id`. `order_by` is `series_count`, `popularity`, `created`, `name` or `group_id`. " +
      tagsNote,
    examples: [{ series_id: "STLFSI" }],
    properties: {
      series_id: seriesId,
      ...realtime,
      order_by: { enum: TAG_ORDER },
      sort_order: sortOrder,
    },
    required: ["series_id"],
    list: "tags",
    byId: true,
  }),
  endpoint({
    name: "series-search-tags",
    path: "/fred/series/search/tags",
    summary: "The tags of the series that a search finds.",
    description:
      "Returns, in `tags`, the tags that the series matching `series_search_text` carry, which is a way to narrow a search: each tag has its `series_count` among them. `tag_search_text` searches the tags themselves. " +
      tagsNote,
    examples: [{ series_search_text: "mortgage rate", tag_group_id: "freq" }],
    properties: {
      series_search_text: text(200),
      ...realtime,
      tag_names: tagList,
      tag_group_id: tagGroup,
      tag_search_text: text(200),
      limit: integer(1000),
      offset,
      order_by: { enum: TAG_ORDER },
      sort_order: sortOrder,
    },
    required: ["series_search_text"],
    list: "tags",
    paged: 1000,
  }),
  endpoint({
    name: "series-search-related-tags",
    path: "/fred/series/search/related_tags",
    summary:
      "The tags that go with some tags, among the series that a search finds.",
    description:
      "Returns, in `tags`, the tags that the series matching `series_search_text` carry together with the tags in `tag_names`, and not any in `exclude_tag_names`. " +
      tagsNote,
    examples: [
      { series_search_text: "mortgage rate", tag_names: "30-year;frb" },
    ],
    properties: {
      series_search_text: text(200),
      ...realtime,
      tag_names: tagList,
      exclude_tag_names: tagList,
      tag_group_id: tagGroup,
      tag_search_text: text(200),
      limit: integer(1000),
      offset,
      order_by: { enum: TAG_ORDER },
      sort_order: sortOrder,
    },
    required: ["series_search_text", "tag_names"],
    list: "tags",
    paged: 1000,
  }),
  endpoint({
    name: "series-updates",
    path: "/fred/series/updates",
    summary: "The series that were updated lately, newest first.",
    description:
      "Returns, in `seriess`, the series whose observations were updated in the last two weeks, newest first by `last_updated`. `filter_value` is `macro`, `regional` or `all`. `start_time` and `end_time` (`YYYYMMDDHhmm`, as a 12-digit number such as `202511120900`, in US Central time) cut the time of the update. " +
      seriesNote,
    examples: [{ filter_value: "macro", limit: 10 }],
    properties: {
      ...realtime,
      limit: integer(1000),
      offset,
      filter_value: { enum: ["macro", "regional", "all"] },
      start_time: { type: "string", pattern: "^[0-9]{12}$" },
      end_time: { type: "string", pattern: "^[0-9]{12}$" },
    },
    dependentRequired: {
      start_time: ["end_time"],
      end_time: ["start_time"],
    },
    list: "seriess",
    paged: 20,
  }),
  endpoint({
    name: "series-vintage-dates",
    path: "/fred/series/vintagedates",
    summary:
      "The dates on which a series' values were revised or new ones came out.",
    description:
      "Returns, in `vintage_dates`, the dates in history when the values of the series `series_id` changed, oldest first by default, which are the dates to give as `realtime_start` to read the series as it was then. `limit` is up to 10,000. " +
      realtimeNote,
    examples: [{ series_id: "GNPCA", limit: 20 }],
    properties: {
      series_id: seriesId,
      ...realtime,
      limit: integer(10000),
      offset,
      sort_order: sortOrder,
    },
    required: ["series_id"],
    list: "vintage_dates",
    paged: 10000,
    byId: true,
  }),
  endpoint({
    name: "sources",
    path: "/fred/sources",
    summary: "Every source of economic data that FRED has.",
    description:
      "Returns, in `sources`, every source, such as the Bureau of Labor Statistics or the Federal Reserve Board, each with its `id`, `name` and `link`. A source's releases are read with `source-releases`. `order_by` is `source_id`, `name`, `realtime_start` or `realtime_end`. " +
      realtimeNote,
    examples: [{ order_by: "name" }],
    properties: {
      ...realtime,
      limit: integer(1000),
      offset,
      order_by: { enum: SOURCE_ORDER },
      sort_order: sortOrder,
    },
    list: "sources",
    paged: 1000,
  }),
  endpoint({
    name: "source",
    path: "/fred/source",
    summary: "One source of economic data.",
    description:
      "Returns the source `source_id` in `sources`, as a list of one, with its `id`, `name` and `link`. " +
      realtimeNote,
    examples: [{ source_id: 1 }],
    properties: { source_id: sourceId, ...realtime },
    required: ["source_id"],
    list: "sources",
    byId: true,
  }),
  endpoint({
    name: "source-releases",
    path: "/fred/source/releases",
    summary: "The releases that a source publishes.",
    description:
      "Returns, in `releases`, the releases of the source `source_id`, each with its `id`, `name`, `press_release` and `link`. `order_by` is `release_id`, `name`, `press_release`, `realtime_start` or `realtime_end`. " +
      realtimeNote,
    examples: [{ source_id: 1 }],
    properties: {
      source_id: sourceId,
      ...realtime,
      limit: integer(1000),
      offset,
      order_by: { enum: RELEASE_ORDER },
      sort_order: sortOrder,
    },
    required: ["source_id"],
    list: "releases",
    paged: 1000,
    byId: true,
  }),
  endpoint({
    name: "tags",
    path: "/fred/tags",
    summary: "FRED's tags, which are attributes of series.",
    description:
      "Returns, in `tags`, the tags that FRED has, each with its `name`, `group_id`, `notes`, `created`, `popularity` and `series_count`. `search_text` looks in the names and notes, and `tag_names` asks for these tags only. " +
      tagsNote,
    examples: [
      {
        search_text: "inflation",
        limit: 10,
        order_by: "popularity",
        sort_order: "desc",
      },
    ],
    properties: tagParams(),
    list: "tags",
    paged: 1000,
  }),
  endpoint({
    name: "related-tags",
    path: "/fred/related_tags",
    summary: "The tags that go with some tags.",
    description:
      "Returns, in `tags`, the tags that the series carry together with the tags in `tag_names`, and not any in `exclude_tag_names`. " +
      tagsNote,
    examples: [{ tag_names: "monetary aggregates;weekly", limit: 10 }],
    properties: tagParams({ exclude_tag_names: tagList }),
    required: ["tag_names"],
    list: "tags",
    paged: 1000,
  }),
  endpoint({
    name: "tags-series",
    path: "/fred/tags/series",
    summary: "The data series that carry all of some tags.",
    description:
      `Returns, in \`seriess\`, the series that have every tag in \`tag_names\` and none in \`exclude_tag_names\`, with \`count\`, how many there are in all. ${tagsNote} ` +
      seriesNote,
    notes: [realtimeNote],
    examples: [{ tag_names: "slovenia;food;oecd", limit: 10 }],
    properties: {
      tag_names: tagList,
      exclude_tag_names: tagList,
      ...realtime,
      limit: integer(1000),
      offset,
      order_by: { enum: [...SERIES_ORDER] },
      sort_order: sortOrder,
    },
    required: ["tag_names"],
    list: "seriess",
    paged: 20,
  }),
];

// Version 2: every series of a release, with its observations, a page at a time.
const cursor: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "next_cursor");
    return at(response.body, "has_more") === true && typeof next === "string"
      ? { query: { ...input.query, next_cursor: next } }
      : null;
  },
};

export const releaseObservations: OperationDefinition = {
  name: "release-observations",
  meta: meta(
    "The numbers of every series in a release, a page at a time.",
    "Returns the release `release_id` in `release` (its `name`, `url` and `sources`) and the series on it in `series`, each with its `series_id`, `title`, `frequency`, `units`, `seasonal_adjustment`, `last_updated`, `notes` and all its `observations` (`date` and `value`). It is the way to take a whole release, such as the Financial Accounts of the United States, in a few calls. When `has_more` is true, `next_cursor` is the cursor for the next page, which is passed back as `next_cursor`.",
    [
      "A page can be large. It is FRED's version 2 of the API, which takes the key in a header; the rest are version 1.",
    ],
  ),
  examples: [{ input: { query: { format: "json", release_id: 52 } } }],
  effect: "read",
  input: parameters({
    query: {
      format: { const: "json" },
      release_id: releaseId,
      next_cursor: { type: "string", minLength: 1, maxLength: 200 },
    },
    required: ["format", "release_id"],
  }),
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: ({ response }) =>
    response.status === 401 ? "credential_refused" : undefined,
  noResult: { when: ({ response }) => response.status === 404 },
  pagination: cursor,
  output: {
    type: "object",
    properties: { series: { type: "array" } },
    required: ["series"],
  },
  request: {
    baseUrl: FRED,
    method: "GET",
    path: "/fred/v2/release/observations",
  },
};
