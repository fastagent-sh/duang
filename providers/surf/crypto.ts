import { at, decline, filled } from "@duang-ai/engine/definition";
import {
  amountOf,
  coinsOf,
  holdings,
  listOf,
  num,
  type Serves,
} from "../serve";

// What the crypto capabilities are to Surf. A wallet's holdings: Surf's `tokens` of a wallet are priced on the EVM
// chains and not on Solana, so a Solana wallet's most valuable tokens cannot be told from them.
// Written from the document: it does not say in what order the tokens come, or whether all of them
// do, so they are put in order of value here. It is asked for `tokens` alone, since the rest of
// the wallet's detail (the labels, the NFTs) is paid for as well.

export const CRYPTO: Record<string, Serves> = {
  // The coins by market cap, the largest first.
  "market-ranking": {
    capability: {
      name: "crypto.markets",
      input: (asked) => ({
        query: {
          sort_by: "market_cap",
          order: "desc",
          limit: asked.limit ?? 20,
        },
      }),
      output: ({ response }) => ({
        coins: coinsOf(at(response.body, "data"), {
          rank: "rank",
          price: "price_usd",
          cap: "market_cap_usd",
          volume: "volume_24h_usd",
          change: "change_24h_pct",
        }),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "data")),
    },
  },
  "wallet-detail": {
    capability: {
      name: "crypto.wallet.balances",
      input: (asked) =>
        asked.chain === "solana"
          ? decline("gives no value for the tokens of a Solana wallet", "chain")
          : {
              query: {
                address: asked.address,
                chain: asked.chain,
                fields: "tokens",
              },
            },
      output: ({ input, response }) => ({
        tokens: holdings(
          listOf(at(response.body, "data", "evm_tokens"))
            .filter(
              (one) =>
                at(one, "chain") === undefined ||
                at(one, "chain") === input.chain,
            )
            .sort(
              (a, b) =>
                (num(at(b, "usd_value")) ?? -1) -
                (num(at(a, "usd_value")) ?? -1),
            ),
          (one) => ({
            token: at(one, "token_address"),
            symbol: at(one, "symbol"),
            amount: amountOf(at(one, "balance")),
            usd_value: num(at(one, "usd_value")),
          }),
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(at(response.body, "data", "evm_tokens")),
    },
  },
};
