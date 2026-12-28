import { at, type Json } from "@duang-ai/engine/definition";
import {
  candleOf,
  currencyOf,
  isoOf,
  made,
  num,
  type Serves,
  symbolOf,
} from "../serve";

// What a spot price and spot candles are to a capability. OKX names a market by the two coins joined
// by a dash, and prices a dollar in USDT. An instrument it does not have is code 51001, which the
// operations read as a miss already.

/** The market of a symbol and a currency: `BTC-USDT`. A dollar is a token that is worth one. */
function marketOf(asked: Readonly<Record<string, Json>>): string {
  const currency = currencyOf(asked);
  return `${symbolOf(asked)}-${currency === "USD" ? "USDT" : currency}`;
}

/** OKX writes the hours, days and weeks of a bar in capitals. */
const BARS: Readonly<Record<string, string>> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1H",
  "4h": "4H",
  "1d": "1D",
  "1w": "1W",
};

// A perpetual is named for its market and `-SWAP`. Its funding rate is the one of the period that is
// under way, which settles at `fundingTime`.
export const SERVES: Record<string, Serves> = {
  "funding-rate": {
    capability: {
      name: "crypto.funding.rate",
      input: (asked) => ({ query: { instId: `${symbolOf(asked)}-USDT-SWAP` } }),
      output: ({ input, response }) => ({
        rate: num(at(response.body, "data", 0, "fundingRate")),
        symbol: symbolOf(input),
        next_funding_at: isoOf(at(response.body, "data", 0, "fundingTime")),
      }),
    },
  },
  "open-interest": {
    capability: {
      name: "crypto.open.interest",
      input: (asked) => ({
        query: { instType: "SWAP", instId: `${symbolOf(asked)}-USDT-SWAP` },
      }),
      output: ({ input, response }) => ({
        // In contracts it is `oi`; `oiCcy` is the coin.
        open_interest: num(at(response.body, "data", 0, "oiCcy")),
        open_interest_usd: num(at(response.body, "data", 0, "oiUsd")),
        symbol: symbolOf(input),
      }),
    },
  },
  ticker: {
    capability: {
      name: "crypto.price",
      input: (asked) => ({ query: { instId: marketOf(asked) } }),
      output: ({ input, response }) => ({
        price: num(at(response.body, "data", 0, "last")),
        symbol: symbolOf(input),
        currency: currencyOf(input),
      }),
    },
  },
  candles: {
    capability: {
      name: "crypto.candles",
      input: (asked) => {
        const interval = String(asked.interval ?? "1d");
        return {
          query: {
            instId: marketOf(asked),
            bar: BARS[interval] ?? interval,
            limit: asked.limit ?? 100,
          },
        };
      },
      output: ({ response }) => {
        const rows = at(response.body, "data");
        // OKX gives the newest first.
        return {
          candles: made(
            Array.isArray(rows)
              ? [...rows]
                  .reverse()
                  .map((row) =>
                    candleOf(
                      at(row, 0),
                      at(row, 1),
                      at(row, 2),
                      at(row, 3),
                      at(row, 4),
                      at(row, 5),
                    ),
                  )
              : [],
          ),
        };
      },
    },
  },
};
