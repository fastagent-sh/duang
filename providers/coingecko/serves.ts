import { at, decline, filled } from "@duang-ai/engine/definition";
import {
  amountOf,
  coinsOf,
  currencyOf,
  holdings,
  listOf,
  num,
  type Serves,
  symbolOf,
  wholeTokens,
} from "../serve";

// What a coin's price is to a capability. CoinGecko is asked by symbol, and answers with the coin of
// that symbol that has the largest market cap, under the symbol and the currency in lower case. A
// symbol it has none for is an empty answer.

// The networks of its wallets, by what a capability calls the chain. They are all of one VM family,
// which a request has to be: it has no Solana wallets.
const NETWORKS: Readonly<Record<string, string>> = {
  ethereum: "eth",
  base: "base",
  arbitrum: "arbitrum",
  optimism: "optimism",
  polygon: "polygon_pos",
  bsc: "bsc",
  avalanche: "avax",
};

// The coins by market cap, the largest first, priced in dollars.
export const SERVES: Record<string, Serves> = {
  "coins-markets": {
    capability: {
      name: "crypto.markets",
      input: (asked) => ({
        query: {
          vs_currency: "usd",
          order: "market_cap_desc",
          per_page: asked.limit ?? 20,
          page: 1,
        },
      }),
      output: ({ response }) => ({
        coins: coinsOf(response.body, {
          rank: "market_cap_rank",
          price: "current_price",
          cap: "market_cap",
          volume: "total_volume",
          change: "price_change_percentage_24h",
        }),
      }),
    },
    noResult: {
      when: ({ response }) => response.status === 200 && !filled(response.body),
    },
  },
  // A wallet's holdings on a chain, the most valuable first (its default order).
  "wallet-token-balances": {
    capability: {
      name: "crypto.wallet.balances",
      input: (asked) => {
        const network = NETWORKS[String(asked.chain)];
        return network === undefined
          ? decline(`has no wallets on ${asked.chain}`, "chain")
          : {
              path: { address: asked.address },
              query: {
                networks: network,
                sort: "value_usd_desc",
                per_page: asked.limit ?? 20,
              },
            };
      },
      output: ({ response }) => ({
        tokens: holdings(
          listOf(at(response.body, "data", "attributes", "balances")),
          (one) => ({
            token:
              at(one, "token_type") === "native"
                ? "native"
                : at(one, "address"),
            symbol: at(one, "symbol"),
            // `balance` is null for a token it cannot resolve, and `balance_raw` is always there.
            amount:
              amountOf(at(one, "balance")) ??
              wholeTokens(at(one, "balance_raw"), at(one, "decimals")),
            usd_value: num(at(one, "value_usd")),
          }),
        ),
      }),
    },
    // A wallet with nothing on the network has no holdings.
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(at(response.body, "data", "attributes", "balances")),
    },
  },
  "simple-price": {
    capability: {
      name: "crypto.price",
      input: (asked) => ({
        query: {
          symbols: symbolOf(asked).toLowerCase(),
          vs_currencies: currencyOf(asked).toLowerCase(),
        },
      }),
      output: ({ input, response }) => ({
        price: num(
          at(
            response.body,
            symbolOf(input).toLowerCase(),
            currencyOf(input).toLowerCase(),
          ),
        ),
        symbol: symbolOf(input),
        currency: currencyOf(input),
      }),
    },
    // Nothing is priced: no coin of the symbol or id, or none in that currency.
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        (typeof response.body !== "object" ||
          response.body === null ||
          !Object.values(response.body).some(filled)),
    },
  },
};
