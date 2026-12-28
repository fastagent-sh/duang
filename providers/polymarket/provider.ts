import {
  at,
  type Json,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { isoOf, listOf, num, textOf } from "../serve";
import marketsFixture from "./fixtures/markets.json" with { type: "json" };
import midpointFixture from "./fixtures/midpoint.json" with { type: "json" };
import historyFixture from "./fixtures/price-history.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { CLOB, DATA, GAMMA, operationOf } from "./shared";

// Polymarket is a prediction market: people trade shares of an outcome, and a share's price is
// what they think the chance of it is. Its markets and events are read from Gamma, its order books
// and prices from the CLOB, and what wallets do (positions, trades, leaderboards) from the Data
// API, all with no key. With an API key the CLOB also serves an account: its open orders, trades,
// balances and rewards, and cancelling orders. The nine operations below are written by hand to
// bound what they return and to say what a person asks with; the rest are written by generate.ts
// from Polymarket's own OpenAPI documents (see it for what is left out).
//
// What a team cannot do here is place an order: that is signed with the wallet's private key,
// which is not a credential a team connects. The API key is made at Polymarket, by the wallet.
// Every request that needs an account is signed with the key's secret (see `Injection` in the
// engine), and each operation says whether it needs one, so the rest still go out with no key.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). Gamma answers a market
// or event slug it does not have with a 404 and `slug not found`; a list that matches nothing is
// an empty list, and a search that matches nothing has no `events`. The CLOB answers a token with
// no order book with a 404. A market's `outcomes`, `outcomePrices` and `clobTokenIds` are JSON
// written as text, in the same order: the second outcome's price is the second of `outcomePrices`
// and its token the second of `clobTokenIds`.

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

const slug = { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,199}$" } as const;
// A token is one outcome of one market: a very large number, written in decimal.
const tokenId = { type: "string", pattern: "^[0-9]{1,100}$" } as const;
const tokenNote =
  "`token_id` is one outcome of a market, taken from its `clobTokenIds` (the first is the first of its `outcomes`, usually `Yes`).";

const listOutput = { type: "array", items: { type: "object" } } as const;

const emptyList: NoResultRule = {
  when: ({ response }) =>
    response.status === 200 &&
    Array.isArray(response.body) &&
    response.body.length === 0,
};

const notFound: NoResultRule = {
  when: ({ response }) => response.status === 404,
};

/** A list that has more is as long as `limit` says; a shorter one is the last. */
const byOffset = (defaultLimit: number): PaginationDefinition => ({
  next: ({ input, response }) => {
    const { query } = input;
    const limit = typeof query.limit === "number" ? query.limit : defaultLimit;
    const offset = typeof query.offset === "number" ? query.offset : 0;
    return Array.isArray(response.body) && response.body.length >= limit
      ? { query: { ...query, offset: offset + limit } }
      : null;
  },
});

const listFilters = {
  limit: { type: "integer", minimum: 1, maximum: 100 },
  offset: { type: "integer", minimum: 0, maximum: 100000 },
  active: { type: "boolean" },
  closed: { type: "boolean" },
  archived: { type: "boolean" },
  order: { type: "string", pattern: "^[A-Za-z0-9_]{1,40}$" },
  ascending: { type: "boolean" },
  tag_id: { type: "integer", minimum: 1 },
} as const;
const listNote =
  "`active` and `closed` filter by state: for what can be traded now, `active` true and `closed` false. `order` is a field to sort by, such as `volume24hr`, `volume`, `liquidity`, `startDate` or `endDate`, and `ascending` the direction (descending by default). `tag_id` keeps one topic.";

/** A list that Polymarket gives as the text of a JSON array, such as `["Yes", "No"]`. */
function listFromText(value: Json | undefined): readonly Json[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as Json[]) : [];
  } catch {
    return [];
  }
}

const search: OperationDefinition = {
  name: "search",
  meta: meta(
    "Find events, markets and traders on Polymarket by words.",
    "Returns `events` (each with its `markets`), `tags` and `profiles` that match `q`, best match first, and `pagination`. `limit_per_type` is how many of each kind, and `page` is the page, from 1. To read one event or market in full, use `event` or `market` with its `slug`. Words that match nothing are not an error: the call ends with no result.",
  ),
  examples: [
    { input: { query: { q: "fed rate", limit_per_type: 3 } } },
    { input: { query: { q: "world cup winner" } } },
  ],
  // The markets of the events found, each under the page of its event. A market's outcomes and their
  // prices are lists that Polymarket gives as text.
  capability: {
    name: "prediction.markets.search",
    input: (asked) => ({
      query: { q: asked.query, limit_per_type: asked.limit ?? 10 },
    }),
    output: ({ response }) => ({
      markets: listOf(at(response.body, "events")).flatMap((event) =>
        listOf(at(event, "markets")).flatMap((market) => {
          const question = textOf(at(market, "question"));
          if (question === undefined) return [];
          const labels = listFromText(at(market, "outcomes"));
          const prices = listFromText(at(market, "outcomePrices"));
          const slug = textOf(at(event, "slug"));
          return [
            {
              question,
              url:
                slug === undefined
                  ? undefined
                  : `https://polymarket.com/event/${slug}`,
              outcomes: labels.flatMap((label, index) =>
                typeof label === "string"
                  ? [{ label, price: num(prices[index]) }]
                  : [],
              ),
              volume_usd:
                num(at(market, "volumeNum")) ?? num(at(market, "volume")),
              closes_at: isoOf(at(market, "endDate")),
              open:
                typeof at(market, "closed") === "boolean"
                  ? at(market, "closed") === false
                  : undefined,
            },
          ];
        }),
      ),
    }),
  },
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      q: { type: "string", minLength: 1, maxLength: 200 },
      limit_per_type: { type: "integer", minimum: 1, maximum: 50 },
      page: { type: "integer", minimum: 1, maximum: 100 },
      events_status: { enum: ["active", "closed"] },
    },
    required: ["q"],
  }),
  noResult: {
    when: ({ response }) => {
      const events = at(response.body, "events");
      return (
        response.status === 200 &&
        (events === undefined || (Array.isArray(events) && events.length === 0))
      );
    },
  },
  pagination: {
    next: ({ input, response }) =>
      at(response.body, "pagination", "hasMore") === true
        ? {
            query: {
              ...input.query,
              page:
                (typeof input.query.page === "number" ? input.query.page : 1) +
                1,
            },
          }
        : null,
  },
  output: {
    type: "object",
    properties: { events: { type: "array" } },
    required: ["events"],
  },
  request: {
    baseUrl: GAMMA,
    method: "GET",
    path: "/public-search",
  },
};

const markets: OperationDefinition = {
  name: "markets",
  meta: meta(
    "Markets on Polymarket: each a question with its outcomes and what they trade at.",
    `Returns a list of markets. Each has its \`question\`, \`slug\`, \`outcomes\` (for most, \`["Yes", "No"]\`), \`outcomePrices\` (what a share of each costs, from 0 to 1, which is the market's chance of it), \`volume\`, \`volume24hr\`, \`liquidity\`, \`endDate\`, \`clobTokenIds\` and whether it is \`active\` or \`closed\`. ${listNote} Further pages come with the \`next\` cursor.`,
    [
      "`outcomes`, `outcomePrices` and `clobTokenIds` are JSON written as text, in the same order.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          limit: 10,
          active: true,
          closed: false,
          order: "volume24hr",
          ascending: false,
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({ query: listFilters }),
  noResult: emptyList,
  pagination: byOffset(20),
  output: listOutput,
  request: {
    baseUrl: GAMMA,
    method: "GET",
    path: "/markets",
  },
};

const market: OperationDefinition = {
  name: "market",
  meta: meta(
    "One Polymarket market, by its slug.",
    "Returns the market as `markets` gives it, with its full `description` (the rules it resolves by). `slug` is from `markets`, `search` or the address of the market's page. A slug that does not exist is not an error: the call ends with no result.",
  ),
  examples: [
    {
      input: {
        path: {
          slug: "will-there-be-no-change-in-fed-interest-rates-after-the-december-2026-meeting-20260729232808635",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { slug: slug } }),
  noResult: notFound,
  output: {
    type: "object",
    properties: { id: { type: "string" }, question: { type: "string" } },
    required: ["id"],
  },
  request: {
    baseUrl: GAMMA,
    method: "GET",
    path: "/markets/slug/{slug}",
  },
};

const events: OperationDefinition = {
  name: "events",
  meta: meta(
    "Events on Polymarket: each groups the markets about one subject.",
    `Returns a list of events. Each has its \`title\`, \`slug\`, \`volume\`, \`liquidity\`, \`endDate\` and its \`markets\`: an event such as "Fed decision in December" has one market for each outcome it can have. ${listNote} Further pages come with the \`next\` cursor.`,
    [
      "An event carries all its markets, and the biggest are over 1 MB each: `limit` is 2 unless given, and at most 5.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          active: true,
          closed: false,
          order: "volume24hr",
          ascending: false,
          limit: 2,
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  // Gamma's own default is 20, and an event carries its markets: five of today's biggest are over
  // 7 MB, so a page says how many it holds.
  input: parameters({
    query: {
      ...listFilters,
      limit: { type: "integer", minimum: 1, maximum: 5 },
    },
    required: ["limit"],
  }),
  noResult: emptyList,
  pagination: byOffset(2),
  output: listOutput,
  request: {
    baseUrl: GAMMA,
    method: "GET",
    path: "/events",
  },
};

const event: OperationDefinition = {
  name: "event",
  meta: meta(
    "One Polymarket event with all its markets, by its slug.",
    "Returns the event as `events` gives it, with every one of its `markets`. `slug` is from `events`, `search` or the address of the event's page. A slug that does not exist is not an error: the call ends with no result.",
  ),
  examples: [{ input: { path: { slug: "fed-decision-in-december" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { slug: slug } }),
  noResult: notFound,
  output: {
    type: "object",
    properties: { id: { type: "string" }, markets: { type: "array" } },
    required: ["id"],
  },
  request: {
    baseUrl: GAMMA,
    method: "GET",
    path: "/events/slug/{slug}",
  },
};

const book: OperationDefinition = {
  name: "book",
  meta: meta(
    "The order book of one outcome of a market: what buyers and sellers offer.",
    `Returns \`bids\` (buyers) and \`asks\` (sellers), each a list of \`{ price, size }\` with the price from 0 to 1, and \`last_trade_price\`, \`tick_size\` and \`min_order_size\`. ${tokenNote} A token with no book is not an error: the call ends with no result.`,
    [
      "A book can have hundreds of levels on each side, and is not sorted by distance from the middle.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          token_id:
            "42865728742506860386768556888821101266630139112044622335353850919229585308601",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({ query: { token_id: tokenId }, required: ["token_id"] }),
  noResult: notFound,
  output: {
    type: "object",
    properties: { bids: { type: "array" }, asks: { type: "array" } },
    required: ["bids", "asks"],
  },
  request: {
    baseUrl: CLOB,
    method: "GET",
    path: "/book",
  },
};

const price: OperationDefinition = {
  name: "price",
  meta: meta(
    "The best price to buy or to sell one outcome of a market at now.",
    `Returns \`price\`, from 0 to 1, which is the market's chance of the outcome. \`side\` is \`BUY\` for what a buyer pays (the best ask) and \`SELL\` for what a seller gets (the best bid). ${tokenNote}`,
  ),
  examples: [
    {
      input: {
        query: {
          token_id:
            "42865728742506860386768556888821101266630139112044622335353850919229585308601",
          side: "BUY",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: { token_id: tokenId, side: { enum: ["BUY", "SELL"] } },
    required: ["token_id", "side"],
  }),
  noResult: notFound,
  output: {
    type: "object",
    properties: { price: { type: "string" } },
    required: ["price"],
  },
  request: {
    baseUrl: CLOB,
    method: "GET",
    path: "/price",
  },
};

const midpoint: OperationDefinition = {
  name: "midpoint",
  meta: meta(
    "The middle of the best bid and the best ask of one outcome: its going price.",
    `Returns \`mid\`, from 0 to 1, which is the market's chance of the outcome. ${tokenNote}`,
  ),
  examples: [
    {
      input: {
        query: {
          token_id:
            "42865728742506860386768556888821101266630139112044622335353850919229585308601",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({ query: { token_id: tokenId }, required: ["token_id"] }),
  noResult: notFound,
  output: {
    type: "object",
    properties: { mid: { type: "string" } },
    required: ["mid"],
  },
  request: {
    baseUrl: CLOB,
    method: "GET",
    path: "/midpoint",
  },
};

const priceHistory: OperationDefinition = {
  name: "price-history",
  meta: meta(
    "How the price of one outcome of a market moved over time.",
    `Returns \`history\`, a list of \`{ t, p }\`: the time in Unix seconds and the price from 0 to 1. \`interval\` is how far back to go (\`1h\`, \`6h\`, \`1d\`, \`1w\`, \`1m\` or \`max\`), or give \`startTs\` and \`endTs\` (Unix seconds) instead; \`fidelity\` is the step between points, in minutes. ${tokenNote}`,
    [
      "A market that has closed has no history for a short `interval`; ask for `max`, or give `startTs` and `endTs`.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          market:
            "42865728742506860386768556888821101266630139112044622335353850919229585308601",
          interval: "1d",
          fidelity: 60,
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      market: tokenId,
      interval: { enum: ["1h", "6h", "1d", "1w", "1m", "max"] },
      fidelity: { type: "integer", minimum: 1, maximum: 100000 },
      startTs: { type: "integer", minimum: 1 },
      endTs: { type: "integer", minimum: 1 },
    },
    required: ["market"],
  }),
  noResult: {
    when: ({ response }) => {
      const history = at(response.body, "history");
      return (
        response.status === 200 &&
        Array.isArray(history) &&
        history.length === 0
      );
    },
  },
  output: {
    type: "object",
    properties: { history: { type: "array" } },
    required: ["history"],
  },
  request: {
    baseUrl: CLOB,
    method: "GET",
    path: "/prices-history",
  },
};

export const polymarket: ProviderDefinition = {
  name: "polymarket",
  meta: {
    title: "Polymarket",
    topics: ["prediction-markets"],
    kind: "data",
    logo,
    summary:
      "Prediction market odds, order books, wallets and leaderboards with no key, and an account's orders with one.",
    homepage: "https://polymarket.com",
    documentation: "https://docs.polymarket.com",
    ask: [
      {
        say: "What are the most traded prediction markets on Polymarket today?",
        operation: "markets",
        sample: sampleOf(marketsFixture),
        reply:
          "Top market from the response:\n\n- **Will there be no change in Fed interest rates after the December 2026 meeting?** — liquidity `$398,116.47`, ends December 9, 2026.",
      },
      {
        say: "What chance does Polymarket give the outcome of this market?",
        operation: "midpoint",
        sample: sampleOf(midpointFixture),
        reply:
          "The current midpoint price for this outcome on Polymarket is **0.0395** (an implied probability of **3.95%**).\n\nWant me to check the order book spread or recent price history?",
      },
      {
        say: "How has the price of that outcome moved over the last day?",
        operation: "price-history",
        sample: sampleOf(historyFixture),
        reply:
          "The outcome price moved from **0.085** (8.5%) to **0.075** (7.5%) across the sampled points.\n\nWant me to pull a longer window or compare it with the current midpoint?",
      },
    ],
    limits: [
      "Markets, prices, books, wallets and leaderboards need no key. An account's orders, trades, balances and rewards need an API key made at Polymarket.",
      "It cannot place an order, which is signed with the wallet's private key, or create an API key, or move funds.",
    ],
    keySource: {
      url: "https://docs.polymarket.com/api-reference/authentication",
      steps: [
        "Sign in to Polymarket's CLOB with the wallet and create an API key (or derive it, if it was made already).",
        "Copy the API key, its secret and its passphrase: the secret is shown once.",
        "Give the wallet address that the key was made for.",
      ],
    },
  },
  hosts: [GAMMA, CLOB, DATA],
  headers: { Accept: "application/json" },
  auth: { fields: ["key", "secret", "passphrase", "address"] },
  operations: [
    ...[
      [search, "Search"],
      [markets, "Markets"],
      [market, "Markets"],
      [events, "Events"],
      [event, "Events"],
      [book, "Prices and books"],
      [price, "Prices and books"],
      [midpoint, "Prices and books"],
      [priceHistory, "Prices and books"],
    ].map(([operation, group]) => ({
      ...(operation as OperationDefinition),
      meta: {
        ...(operation as OperationDefinition).meta,
        group: group as string,
      },
    })),
    ...generated.map(operationOf),
  ],
};
