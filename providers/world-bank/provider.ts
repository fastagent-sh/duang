import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { listOf, num, textOf } from "../serve";
import countryIndicatorFixture from "./fixtures/country-indicator.json" with {
  type: "json",
};
import { logo } from "./logo";

// World Bank Open Data Indicators API v2 (`api.worldbank.org/v2`) is a free, anonymous official
// dataset covering 200+ countries and 20,000+ global development & macroeconomic indicators.

const ORIGIN = "https://api.worldbank.org";

const countryIndicator: OperationDefinition = {
  name: "country-indicator",
  meta: {
    summary: "Get World Bank indicator observations for a country or region",
    description:
      "Retrieves annual World Bank observations for `country` (ISO-3166 alpha-2/alpha-3 code such as `USA`, `CHN`, `DEU`, or `WLD`) and `indicator` (such as `NY.GDP.MKTP.CD` for GDP in current US$). Pass `format=json`.",
  },
  examples: [
    {
      input: {
        path: { country: "USA", indicator: "NY.GDP.MKTP.CD" },
        query: { format: "json", per_page: 5 },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      country: { type: "string", pattern: "^[A-Za-z0-9]{2,3}$" },
      indicator: { type: "string", pattern: "^[A-Za-z0-9._-]{2,64}$" },
    },
    query: {
      format: { type: "string", enum: ["json"] },
      date: { type: "string", pattern: "^[0-9]{4}(:[0-9]{4})?$" },
      per_page: { type: "integer", minimum: 1, maximum: 500 },
      page: { type: "integer", minimum: 1 },
    },
    required: ["format"],
  }),
  output: {
    type: "array",
  },
  noResult: {
    when: ({ response }) => {
      if (response.status === 404) return true;
      if (response.status !== 200 || !Array.isArray(response.body))
        return false;
      const rows = response.body[1];
      return rows === null || (Array.isArray(rows) && rows.length === 0);
    },
  },
  request: {
    method: "GET",
    path: "/v2/country/{country}/indicator/{indicator}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "economy.country.indicators",
    input: (asked) => ({
      path: {
        country: String(asked.country).trim().toUpperCase(),
        indicator: String(asked.indicator).trim(),
      },
      query: {
        format: "json",
        per_page: typeof asked.limit === "number" ? asked.limit : 10,
        ...(typeof asked.date === "string" ? { date: asked.date } : {}),
      },
    }),
    output: ({ input, response }) => {
      const rows = listOf(at(response.body, 1));
      const first = rows[0];
      const countryCode =
        textOf(at(first, "countryiso3code")) ??
        textOf(at(first, "country", "id")) ??
        String(input.country).trim().toUpperCase();
      const countryName = textOf(at(first, "country", "value"));
      const indicatorId =
        textOf(at(first, "indicator", "id")) ?? String(input.indicator).trim();
      const indicatorName = textOf(at(first, "indicator", "value"));
      const observations = rows.flatMap((row) => {
        const year = textOf(at(row, "date"));
        const value = num(at(row, "value"));
        return year !== undefined && value !== undefined
          ? [{ year, value }]
          : [];
      });
      return {
        country_code: countryCode,
        ...(countryName === undefined ? {} : { country_name: countryName }),
        indicator_id: indicatorId,
        ...(indicatorName === undefined
          ? {}
          : { indicator_name: indicatorName }),
        observations,
      };
    },
  },
};

const getIndicator: OperationDefinition = {
  name: "get-indicator",
  meta: {
    summary: "Get metadata for a World Bank indicator code",
    description:
      "Retrieves the official name, source dataset, methodology note, and topics for a World Bank `indicator` code (such as `NY.GDP.MKTP.CD`).",
  },
  examples: [
    {
      input: {
        path: { indicator: "NY.GDP.MKTP.CD" },
        query: { format: "json" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      indicator: { type: "string", pattern: "^[A-Za-z0-9._-]{2,64}$" },
    },
    query: {
      format: { type: "string", enum: ["json"] },
    },
    required: ["format"],
  }),
  output: {
    type: "array",
  },
  noResult: {
    when: ({ response }) => {
      if (response.status === 404) return true;
      if (response.status !== 200 || !Array.isArray(response.body))
        return false;
      const rows = response.body[1];
      return rows === null || (Array.isArray(rows) && rows.length === 0);
    },
  },
  request: {
    method: "GET",
    path: "/v2/indicator/{indicator}",
    headers: { accept: "application/json" },
  },
};

export const worldBank: ProviderDefinition = {
  name: "world-bank",
  hosts: [ORIGIN],
  meta: {
    title: "World Bank Open Data",
    topics: ["economy"],
    kind: "data",
    logo,
    summary:
      "Official World Bank global macroeconomic and development indicators for 200+ countries (GDP, population, inflation, trade).",
    homepage: "https://data.worldbank.org/",
    documentation:
      "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation",
    ask: [
      {
        say: "Get annual US GDP (current US$) from World Bank.",
        operation: "country-indicator",
        sample: sampleOf(countryIndicatorFixture),
        reply:
          "World Bank returns annual US GDP (NY.GDP.MKTP.CD) observations in current US dollars.",
      },
    ],
  },
  operations: [countryIndicator, getIndicator],
};
