import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { num, textOf } from "../serve";
import latestRatesFixture from "./fixtures/latest-rates.json" with {
  type: "json",
};
import { logo } from "./logo";

// Frankfurter (frankfurter.dev) serves European Central Bank reference foreign exchange rates over
// a public, free, anonymous JSON REST API (`api.frankfurter.dev/v1`), requiring no API key.

const ORIGIN = "https://api.frankfurter.dev";

function numericMap(raw: unknown): Record<string, number> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = num(v);
    if (n !== undefined) out[k] = n;
  }
  return out;
}

const latestRates: OperationDefinition = {
  name: "latest-rates",
  meta: {
    summary: "Get latest ECB foreign exchange reference rates",
    description:
      "Retrieves the latest European Central Bank reference exchange rates for `base` currency (default `EUR`), optionally filtered by comma-separated `symbols` and scaled by `amount`.",
  },
  examples: [{ input: { query: { base: "USD", symbols: "EUR,GBP,JPY,CNY" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      base: { type: "string", pattern: "^[A-Za-z]{3}$" },
      symbols: { type: "string", minLength: 3 },
      amount: { type: "number", exclusiveMinimum: 0 },
    },
  }),
  output: {
    type: "object",
    properties: {
      amount: { type: "number" },
      base: { type: "string" },
      date: { type: "string" },
      rates: { type: "object" },
    },
    required: ["base", "date", "rates"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/v1/latest",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "economy.exchange.rates",
    input: (asked) => {
      const symbols = Array.isArray(asked.symbols)
        ? asked.symbols
            .map((s) => String(s).trim().toUpperCase())
            .filter(Boolean)
            .join(",")
        : undefined;
      return {
        query: {
          ...(typeof asked.base === "string"
            ? { base: asked.base.trim().toUpperCase() }
            : {}),
          ...(symbols ? { symbols } : {}),
          ...(typeof asked.amount === "number" ? { amount: asked.amount } : {}),
        },
      };
    },
    output: ({ response }) => {
      const amount = num(at(response.body, "amount"));
      return {
        base: textOf(at(response.body, "base")) ?? "EUR",
        date: textOf(at(response.body, "date")) ?? "",
        ...(amount === undefined ? {} : { amount }),
        rates: numericMap(at(response.body, "rates")),
      };
    },
  },
};

const historicalRates: OperationDefinition = {
  name: "historical-rates",
  meta: {
    summary: "Get historical ECB exchange rates over a date or date range",
    description:
      "Retrieves historical European Central Bank reference rates for a date (`YYYY-MM-DD`) or date range (`YYYY-MM-DD..YYYY-MM-DD`) passed in `range`.",
  },
  examples: [
    {
      input: {
        path: { range: "2026-12-01..2026-12-05" },
        query: { base: "USD", symbols: "EUR,GBP" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      range: {
        type: "string",
        pattern:
          "^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:\\.\\.[0-9]{4}-[0-9]{2}-[0-9]{2})?$",
      },
    },
    query: {
      base: { type: "string", pattern: "^[A-Za-z]{3}$" },
      symbols: { type: "string", minLength: 3 },
      amount: { type: "number", exclusiveMinimum: 0 },
    },
  }),
  output: {
    type: "object",
    properties: {
      amount: { type: "number" },
      base: { type: "string" },
      start_date: { type: "string" },
      end_date: { type: "string" },
      date: { type: "string" },
      rates: { type: "object" },
    },
    required: ["base", "rates"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/v1/{range}",
    headers: { accept: "application/json" },
  },
};

const listCurrencies: OperationDefinition = {
  name: "list-currencies",
  meta: {
    summary: "List supported ISO 4217 currencies",
    description:
      "Returns all currency codes and full names supported by Frankfurter / European Central Bank reference rates.",
  },
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  input: parameters({}),
  output: {
    type: "object",
    additionalProperties: { type: "string" },
  },
  request: {
    method: "GET",
    path: "/v1/currencies",
    headers: { accept: "application/json" },
  },
};

export const frankfurter: ProviderDefinition = {
  name: "frankfurter",
  hosts: [ORIGIN],
  meta: {
    title: "Frankfurter (ECB FX)",
    topics: ["economy"],
    kind: "data",
    logo,
    summary:
      "Free European Central Bank foreign exchange reference rates: latest rates, historical series, and ISO 4217 currencies.",
    homepage: "https://frankfurter.dev/",
    documentation: "https://frankfurter.dev/",
    ask: [
      {
        say: "Get the latest USD exchange rates against EUR, GBP, JPY, and CNY.",
        operation: "latest-rates",
        sample: sampleOf(latestRatesFixture, [
          "amount",
          "base",
          "date",
          "rates",
        ]),
        reply:
          "Latest European Central Bank reference rates converting USD to EUR, GBP, JPY, and CNY.",
      },
    ],
  },
  operations: [latestRates, historicalRates, listCurrencies],
};
