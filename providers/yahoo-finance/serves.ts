import { at } from "@duang-ai/engine/definition";
import {
  candleOf,
  currencyOf,
  isoOf,
  listOf,
  made,
  num,
  type Serves,
  symbolOf,
  textOf,
} from "../serve";

// What a coin's candles are to a capability. An operation serves one capability, and `chart` also
// gives the price now, which Binance, OKX and CoinGecko give as well. Yahoo names a coin by its
// symbol and the currency with a dash (`BTC-USD`). A symbol it does not have is HTTP 404 with an
// `error` where the `result` would be, which the operation reads as a miss already. Yahoo has no four-hour candle, and an interval that it
// does not take is asked as written, so that the input is refused and Yahoo is passed over for it.

/** Yahoo's names for the length of a candle, and how far back to ask for enough of them. */
const INTERVALS: Readonly<Record<string, { interval: string; range: string }>> =
  {
    "1m": { interval: "1m", range: "1d" },
    "5m": { interval: "5m", range: "5d" },
    "15m": { interval: "15m", range: "5d" },
    "1h": { interval: "1h", range: "1mo" },
    "1d": { interval: "1d", range: "1y" },
    "1w": { interval: "1wk", range: "5y" },
  };

// The symbols that match a name: Yahoo lists the world's exchanges, and funds, futures and currencies
// as well. Only the quotes are asked for, and no news.
export const SERVES: Record<string, Serves> = {
  search: {
    capability: {
      name: "stocks.search",
      input: (asked) => ({
        query: { q: asked.query, quotesCount: asked.limit ?? 10, newsCount: 0 },
      }),
      output: ({ response }) => ({
        results: listOf(at(response.body, "quotes")).flatMap((one) => {
          const symbol = textOf(at(one, "symbol"));
          const name =
            textOf(at(one, "longname")) ?? textOf(at(one, "shortname"));
          return symbol === undefined || name === undefined
            ? []
            : [
                {
                  symbol,
                  name,
                  exchange: textOf(at(one, "exchDisp")),
                  type: textOf(at(one, "quoteType")),
                },
              ];
        }),
      }),
    },
  },
  spark: {
    capability: {
      name: "stocks.quote",
      input: (asked) => ({
        query: {
          symbols: String(asked.symbol).toUpperCase(),
          range: "5d",
          interval: "1d",
        },
      }),
      output: ({ input, response }) => {
        const sym = String(input.symbol).toUpperCase();
        const entry =
          at(response.body, sym) ??
          (typeof response.body === "object" &&
          response.body !== null &&
          !Array.isArray(response.body)
            ? Object.values(response.body)[0]
            : undefined);
        const closes = listOf(at(entry, "close"));
        const lastClose =
          closes.length > 0 ? num(closes[closes.length - 1]) : undefined;
        const times = listOf(at(entry, "timestamp"));
        const lastTs = times.length > 0 ? times[times.length - 1] : undefined;
        return {
          symbol: textOf(at(entry, "symbol")) ?? sym,
          price: num(at(entry, "fulldayPrice")) ?? lastClose,
          previous_close:
            num(at(entry, "previousClose")) ??
            num(at(entry, "chartPreviousClose")),
          change: num(at(entry, "fulldayChange")),
          change_pct: num(at(entry, "fulldayChangePercent")),
          observed_at:
            typeof lastTs === "number" ? isoOf(lastTs * 1000) : undefined,
        };
      },
    },
  },
  chart: {
    capability: {
      name: "crypto.candles",
      input: (asked) => {
        const interval = String(asked.interval ?? "1d");
        const found = INTERVALS[interval];
        return {
          path: { symbol: `${symbolOf(asked)}-${currencyOf(asked)}` },
          query: { interval: found?.interval ?? interval, range: found?.range },
        };
      },
      output: ({ response }) => {
        const result = at(response.body, "chart", "result", 0);
        const times = at(result, "timestamp");
        const quote = at(result, "indicators", "quote", 0);
        return {
          candles: made(
            Array.isArray(times)
              ? times.map((time, index) =>
                  candleOf(
                    typeof time === "number" ? time * 1000 : undefined,
                    at(quote, "open", index),
                    at(quote, "high", index),
                    at(quote, "low", index),
                    at(quote, "close", index),
                    at(quote, "volume", index),
                  ),
                )
              : [],
          ),
        };
      },
    },
  },
};
