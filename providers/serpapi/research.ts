import { at, type OperationDefinition } from "@duang-ai/engine/definition";
import {
  entries,
  isoOf,
  listOf,
  namesOf,
  num,
  textOf,
  wholeOf,
} from "../serve";
import { engineOperation } from "./engine";

const LANGUAGE = { type: "string", minLength: 2, maxLength: 5 } as const;
const COUNTRY = { type: "string", minLength: 2, maxLength: 2 } as const;
const TEXT = { type: "string", minLength: 1 } as const;

// What the four views of Google Trends share: the terms, the place, the language, the period and
// the property of Google they are counted in.
const TRENDS = {
  geo: TEXT,
  hl: LANGUAGE,
  date: TEXT,
  tz: { type: "integer", minimum: -1439, maximum: 1439 },
  gprop: { enum: ["images", "news", "froogle", "youtube"] },
} as const;
const TRENDS_DATE =
  " `date` is `now 7-d`, `today 12-m`, `today 5-y`, `all`, or a range such as `2021-10-15 2022-05-25`. `geo` is a place code such as `US` or `GB-ENG`, worldwide when left out, and `gprop` counts searches in images, news, shopping (`froogle`) or YouTube instead of the web.";
const TRENDS_NOTES = [
  "Google Trends gives relative interest, from 0 to 100 within the request, not search counts: two requests are not comparable with each other.",
];

export const researchOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "scholar-search",
    engine: "google_scholar",
    summary: "Google Scholar articles for a query, as JSON.",
    description:
      "Returns the articles Google Scholar finds: title, link, a snippet, the authors and publication, and the links to the sources and to the citing articles. `as_ylo` and `as_yhi` bound the year, `scisbd` asks for what was added in the last year, newest first (`1` abstracts only, `2` everything), `cites` is the id of an article to list what cites it (with `q`, to search within those), and `hl` and `lr` set the language. Pages are of ten, and the `next_page` of the answer is the request for the next.",
    examples: [
      { input: { q: "coffee consumption" } },
      { input: { q: "coffee consumption", as_ylo: 2020, as_yhi: 2024 } },
    ],
    // The year is in the text of the publication and not a field of its own, so it is not told.
    capability: {
      name: "papers.search",
      input: (asked) => ({ q: asked.query }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "organic_results"),
          (item) => ({
            title: textOf(at(item, "title")),
            url: textOf(at(item, "link")),
            authors: namesOf(at(item, "publication_info", "authors"), "name"),
            citations: wholeOf(at(item, "inline_links", "cited_by", "total")),
            snippet: textOf(at(item, "snippet")),
          }),
          ["title", "url"],
        ),
      }),
    },
    properties: {
      q: TEXT,
      cites: { type: "string", pattern: "^[0-9]+$" },
      as_ylo: { type: "integer", minimum: 1000 },
      as_yhi: { type: "integer", minimum: 1000 },
      scisbd: { enum: ["1", "2"] },
      hl: LANGUAGE,
      lr: { type: "string", pattern: "^lang_[a-z]{2}(\\|lang_[a-z]{2})*$" },
      start: { type: "integer", minimum: 0 },
    },
    // `cites` stands in for the query.
    rules: { anyOf: [{ required: ["q"] }, { required: ["cites"] }] },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          link: { type: "string" },
          snippet: { type: "string" },
        },
        required: ["title"],
      },
    },
    pagination: { by: "start", step: 10 },
  }),
  engineOperation({
    name: "jobs-search",
    engine: "google_jobs",
    summary: "Job postings on Google Jobs for a query, as JSON.",
    description:
      "Returns the postings Google Jobs lists, ten a page: title, company, location, where it was posted (`via`), the highlights and a share link. Give `location` for a place (a city, such as `Austin, Texas, United States`), `lrad` for a radius in kilometres, which Google does not hold to strictly, and `gl` and `hl` for the country and the language. The `next_page` of the answer is the request for the next page.",
    examples: [
      { input: { q: "barista" } },
      { input: { q: "barista", location: "Austin, Texas, United States" } },
    ],
    capability: {
      name: "jobs.search",
      input: (asked) => ({
        q: asked.query,
        ...(typeof asked.location === "string"
          ? { location: asked.location }
          : {}),
      }),
      output: ({ response }) => ({
        jobs: entries(
          at(response.body, "jobs_results"),
          (item) => ({
            title: textOf(at(item, "title")) ?? textOf(at(item, "job_title")),
            company: textOf(at(item, "company_name")),
            location: textOf(at(item, "location")),
            url:
              textOf(at(item, "source_link")) ??
              textOf(at(item, "apply_options", 0, "link")) ??
              textOf(at(item, "share_link")),
          }),
          ["title"],
        ),
      }),
    },
    properties: {
      q: TEXT,
      location: TEXT,
      google_domain: TEXT,
      gl: COUNTRY,
      hl: LANGUAGE,
      lrad: { type: "number", exclusiveMinimum: 0 },
      next_page_token: TEXT,
    },
    required: ["q"],
    results: {
      key: "jobs_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          title: { type: "string" },
          company_name: { type: "string" },
          location: { type: "string" },
        },
        required: ["title"],
      },
    },
    pagination: { token: "next_page_token" },
  }),
  engineOperation({
    name: "trends-interest-over-time",
    engine: "google_trends",
    fixed: { data_type: "TIMESERIES" },
    summary:
      "How interest in search terms changed over time, from Google Trends.",
    description: `Returns the interest in up to five terms, comma-separated in \`q\`, over a period, as points in time with a value from 0 to 100 for each term.${TRENDS_DATE}`,
    notes: TRENDS_NOTES,
    examples: [
      { input: { q: "coffee" } },
      { input: { q: "coffee,tea", geo: "US", date: "today 5-y" } },
    ],
    capability: {
      name: "google.trends.interest",
      input: (asked) => ({
        q: asked.query,
        ...(typeof asked.country === "string" ? { geo: asked.country } : {}),
        ...(typeof asked.date === "string" ? { date: asked.date } : {}),
      }),
      output: ({ input, response }) => ({
        query: String(input.query),
        points: listOf(
          at(response.body, "interest_over_time", "timeline_data"),
        ).flatMap((point) => {
          const label = textOf(at(point, "date"));
          const value =
            num(at(point, "values", 0, "extracted_value")) ??
            num(at(point, "values", 0, "value"));
          if (label === undefined || value === undefined) return [];
          const rawTs = textOf(at(point, "timestamp"));
          const tsNum = rawTs !== undefined ? Number(rawTs) : undefined;
          return [
            {
              date: label,
              ...(tsNum !== undefined && Number.isFinite(tsNum)
                ? { timestamp: isoOf(tsNum * 1000) }
                : {}),
              value,
            },
          ];
        }),
      }),
    },
    properties: { q: TEXT, ...TRENDS },
    required: ["q"],
    results: { key: "interest_over_time", kind: "object" },
  }),
  engineOperation({
    name: "trends-interest-by-region",
    engine: "google_trends",
    fixed: { data_type: "GEO_MAP_0" },
    summary: "Where interest in a search term is highest, from Google Trends.",
    description: `Returns the interest in one term by region, from 0 to 100. \`region\` is the size of the regions: \`COUNTRY\`, \`REGION\` (a subregion), \`DMA\` (a metro area) or \`CITY\`; not every size has results for every \`geo\`.${TRENDS_DATE}`,
    notes: TRENDS_NOTES,
    examples: [
      { input: { q: "coffee" } },
      { input: { q: "coffee", geo: "US", region: "REGION" } },
    ],
    properties: {
      q: TEXT,
      ...TRENDS,
      region: { enum: ["COUNTRY", "REGION", "DMA", "CITY"] },
    },
    required: ["q"],
    results: { key: "interest_by_region", kind: "array" },
  }),
  engineOperation({
    name: "trends-related-topics",
    engine: "google_trends",
    fixed: { data_type: "RELATED_TOPICS" },
    summary:
      "Topics that people searching for a term also look for, from Google Trends.",
    description: `Returns the topics related to one term, the rising and the top ones, each with its value.${TRENDS_DATE}`,
    notes: TRENDS_NOTES,
    examples: [{ input: { q: "coffee" } }],
    properties: { q: TEXT, ...TRENDS },
    required: ["q"],
    results: { key: "related_topics", kind: "object" },
  }),
  engineOperation({
    name: "trends-related-queries",
    engine: "google_trends",
    fixed: { data_type: "RELATED_QUERIES" },
    summary:
      "Queries that people searching for a term also make, from Google Trends.",
    description: `Returns the queries related to one term, the rising and the top ones, each with its value.${TRENDS_DATE}`,
    notes: TRENDS_NOTES,
    examples: [{ input: { q: "coffee" } }],
    capability: {
      name: "google.trends.related",
      input: (asked) => ({
        q: asked.query,
        ...(typeof asked.country === "string" ? { geo: asked.country } : {}),
        ...(typeof asked.date === "string" ? { date: asked.date } : {}),
      }),
      output: ({ response }) => {
        const readList = (key: "rising" | "top") =>
          listOf(at(response.body, "related_queries", key)).flatMap((item) => {
            const query = textOf(at(item, "query"));
            if (query === undefined) return [];
            const label = textOf(at(item, "value"));
            const value = num(at(item, "extracted_value"));
            return [
              {
                query,
                ...(label === undefined ? {} : { label }),
                ...(value === undefined ? {} : { value }),
              },
            ];
          });
        return {
          rising: readList("rising"),
          top: readList("top"),
        };
      },
    },
    properties: { q: TEXT, ...TRENDS },
    required: ["q"],
    results: { key: "related_queries", kind: "object" },
  }),
  engineOperation({
    name: "google-patents",
    engine: "google_patents",
    summary: "Search global patents on Google Patents, as JSON.",
    description:
      "Returns patent publications matching `q` on Google Patents: title, patent id, publication number, snippet, inventor, assignee, filing/grant/publication dates, Google Patents URL and PDF URL.",
    examples: [{ input: { q: "coffee" } }],
    capability: {
      name: "patents.search",
      input: (asked) => ({
        q: asked.query,
        ...(typeof asked.limit === "number"
          ? { num: Math.max(10, asked.limit) }
          : {}),
      }),
      output: ({ response }) => ({
        patents: entries(
          at(response.body, "organic_results"),
          (item) => ({
            patent_id: textOf(at(item, "patent_id")),
            publication_number: textOf(at(item, "publication_number")),
            title: textOf(at(item, "title")),
            snippet: textOf(at(item, "snippet")),
            inventor: textOf(at(item, "inventor")),
            assignee: textOf(at(item, "assignee")),
            filing_date: textOf(at(item, "filing_date")),
            grant_date: textOf(at(item, "grant_date")),
            publication_date: textOf(at(item, "publication_date")),
            url: textOf(at(item, "patent_link")),
            pdf_url: textOf(at(item, "pdf")),
          }),
          ["title"],
        ),
      }),
    },
    properties: {
      q: TEXT,
      num: { type: "integer", minimum: 10, maximum: 100 },
      page: { type: "integer", minimum: 1 },
      country: TEXT,
      language: TEXT,
      assignee: TEXT,
      inventor: TEXT,
      status: { type: "string", enum: ["GRANT", "APPLICATION"] },
    },
    required: ["q"],
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          title: { type: "string" },
          patent_id: { type: "string" },
        },
        required: ["title"],
      },
    },
  }),
];
