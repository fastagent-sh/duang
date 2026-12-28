import { at } from "@duang-ai/engine/definition";
import {
  candleOf,
  currencyOf,
  isoOf,
  made,
  num,
  type Serves,
  symbolOf,
} from "../serve";

// What a spot price and spot candles are to a capability. Binance names a market by the two coins
// run together, and prices a dollar in USDT. A symbol it does not have is HTTP 400, code -1121,
// which the operations read as a miss already.

// A perpetual of the USDⓈ-M futures is named as the spot market is, and its funding rate is the one
// that last settled; the next settles at `nextFundingTime`.
export const SERVES: Record<string, Serves> = {
  "usds-futures-mark-price": {
    capability: {
      name: "crypto.funding.rate",
      input: (asked) => ({ query: { symbol: `${symbolOf(asked)}USDT` } }),
      output: ({ input, response }) => ({
        rate: num(at(response.body, "lastFundingRate")),
        symbol: symbolOf(input),
        next_funding_at: isoOf(at(response.body, "nextFundingTime")),
      }),
    },
  },
  "usds-futures-open-interest": {
    capability: {
      name: "crypto.open.interest",
      input: (asked) => ({ query: { symbol: `${symbolOf(asked)}USDT` } }),
      output: ({ input, response }) => ({
        open_interest: num(at(response.body, "openInterest")),
        symbol: symbolOf(input),
      }),
    },
  },
  price: {
    capability: {
      name: "crypto.price",
      input: (asked) => ({
        query: { symbol: symbolOf(asked) + stable(currencyOf(asked)) },
      }),
      output: ({ input, response }) => ({
        price: num(at(response.body, "price")),
        symbol: symbolOf(input),
        currency: currencyOf(input),
      }),
    },
  },
  klines: {
    capability: {
      name: "crypto.candles",
      input: (asked) => ({
        query: {
          symbol: symbolOf(asked) + stable(currencyOf(asked)),
          interval: asked.interval ?? "1d",
          limit: asked.limit ?? 100,
        },
      }),
      output: ({ response }) => ({
        candles: made(
          Array.isArray(response.body)
            ? response.body.map((row) =>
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
      }),
    },
  },
};

/** A dollar is a token that is worth one. */
function stable(currency: string): string {
  return currency === "USD" ? "USDT" : currency;
}
