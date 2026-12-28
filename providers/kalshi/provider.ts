import {
  at,
  type JsonOut,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { listOf, textOf } from "../serve";
import { logo } from "./logo";

// Kalshi exposes a public, unauthenticated Trade API v2 endpoint for live and historical prediction
// market events and nested binary contracts (`api.elections.kalshi.com/trade-api/v2/events`),
// requiring no API key (`anonymous: true`).

const ORIGIN = "https://api.elections.kalshi.com";

function decimalOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

const listEvents: OperationDefinition = {
  name: "list-events",
  meta: {
    summary: "List Kalshi prediction market events and nested contracts",
    description:
      "Lists Kalshi prediction market events (`status`, `series_ticker`, `with_nested_markets=true`, `limit`, `cursor`) along with each contract's live yes/no bid-ask prices, last traded probability, volume, open interest, and close timestamp.",
  },
  examples: [
    {
      input: {
        query: { status: "open", with_nested_markets: true, limit: 3 },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      status: { type: "string", enum: ["open", "closed", "settled"] },
      series_ticker: { type: "string", minLength: 1 },
      with_nested_markets: { type: "boolean" },
      limit: { type: "integer", minimum: 1, maximum: 200 },
      cursor: { type: "string", minLength: 1 },
    },
  }),
  output: {
    type: "object",
    properties: {
      events: { type: "array" },
      cursor: { type: "string" },
    },
    required: ["events"],
  },
  noResult: {
    when: ({ response }) => {
      const events = at(response.body, "events");
      return (
        response.status === 200 && Array.isArray(events) && events.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/trade-api/v2/events",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "prediction.markets.list",
    input: (asked) => ({
      query: {
        status: typeof asked.status === "string" ? asked.status : "open",
        series_ticker:
          typeof asked.series_ticker === "string"
            ? asked.series_ticker
            : undefined,
        with_nested_markets: true,
        limit: typeof asked.limit === "number" ? asked.limit : 10,
        cursor: typeof asked.cursor === "string" ? asked.cursor : undefined,
      },
    }),
    output: ({ response }) => {
      const markets: Record<string, JsonOut>[] = [];
      for (const event of listOf(at(response.body, "events"))) {
        const eventTicker = textOf(at(event, "event_ticker"));
        const seriesTicker = textOf(at(event, "series_ticker"));
        const eventTitle = textOf(at(event, "title"));
        const category = textOf(at(event, "category"));
        const slug = (seriesTicker ?? eventTicker ?? "").toLowerCase();
        const nested = listOf(at(event, "markets"));
        for (const m of nested) {
          const ticker = textOf(at(m, "ticker")) ?? eventTicker;
          const question = textOf(at(m, "title")) ?? eventTitle;
          if (!ticker || !question) continue;
          const yesPrice =
            decimalOf(at(m, "last_price_dollars")) ??
            decimalOf(at(m, "yes_ask_dollars")) ??
            decimalOf(at(m, "yes_bid_dollars"));
          const noPrice =
            decimalOf(at(m, "no_ask_dollars")) ??
            decimalOf(at(m, "no_bid_dollars")) ??
            (yesPrice !== undefined
              ? Math.round((1 - yesPrice) * 10000) / 10000
              : undefined);
          markets.push({
            ticker,
            event_ticker: eventTicker,
            question,
            category,
            url: slug
              ? `https://kalshi.com/markets/${encodeURIComponent(slug)}`
              : "https://kalshi.com/markets",
            yes_price: yesPrice,
            no_price: noPrice,
            volume: decimalOf(at(m, "volume_fp")),
            open_interest: decimalOf(at(m, "open_interest_fp")),
            closes_at: textOf(at(m, "close_time")),
            status: textOf(at(m, "status")),
          });
        }
      }
      const nextCursor = textOf(at(response.body, "cursor"));
      return {
        markets,
        ...(nextCursor === undefined ? {} : { next_cursor: nextCursor }),
      };
    },
  },
};

export const kalshi: ProviderDefinition = {
  name: "kalshi",
  meta: {
    title: "Kalshi",
    topics: ["prediction-markets"],
    kind: "data",
    logo,
    summary:
      "CFTC-regulated US prediction market events, implied probabilities, volume, and open interest.",
    homepage: "https://kalshi.com",
    ask: [
      {
        say: "List open prediction market contracts on Kalshi with current prices.",
        operation: "list-events",
      },
    ],
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  operations: [listEvents],
};
