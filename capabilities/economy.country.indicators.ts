import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const economyCountryIndicators: CapabilityDefinition = {
  name: "economy.country.indicators",
  meta: {
    title: "Get World Bank country economic indicators",
    topics: ["economy"],
    subject: "economy",
    summary:
      "Fetch official World Bank macroeconomic time series (GDP, population, inflation, unemployment) by country and indicator code.",
    description:
      "Asks the providers that serve it, one after another, for official annual observations of World Bank indicator `indicator` (such as `NY.GDP.MKTP.CD` for GDP in current US$, `SP.POP.TOTL` for population, or `FP.CPI.TOTL.ZG` for inflation) for `country` (ISO-3166 alpha-2/alpha-3 code such as `USA`, `CHN`, `DEU`, or `WLD` for world aggregate), up to `limit` years (10 unless another is given, newest first). Returns `country`, `indicator`, and numeric `observations` (null years omitted).",
    notes: [
      "Common indicator codes: NY.GDP.MKTP.CD (GDP USD), NY.GDP.MKTP.KD.ZG (GDP growth %), SP.POP.TOTL (population), FP.CPI.TOTL.ZG (CPI inflation %).",
    ],
  },
  input: {
    type: "object",
    properties: {
      country: { type: "string", pattern: "^[A-Za-z0-9]{2,3}$" },
      indicator: { type: "string", pattern: "^[A-Za-z0-9._-]{2,64}$" },
      date: { type: "string", pattern: "^[0-9]{4}(:[0-9]{4})?$" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["country", "indicator"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      country_code: { type: "string" },
      country_name: { type: "string" },
      indicator_id: { type: "string" },
      indicator_name: { type: "string" },
      observations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            year: { type: "string" },
            value: { type: "number" },
          },
          required: ["year", "value"],
        },
      },
    },
    required: ["country_code", "indicator_id", "observations"],
  },
  examples: [
    { input: { country: "USA", indicator: "NY.GDP.MKTP.CD", limit: 5 } },
    { input: { country: "CHN", indicator: "SP.POP.TOTL", limit: 5 } },
  ],
};
