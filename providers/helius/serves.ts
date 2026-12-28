import { at, decline, filled } from "@duang-ai/engine/definition";
import { amountOf, holdings, listOf, num, type Serves } from "../serve";

// What a wallet's holdings are to a capability. Helius has Solana only. Its wallet balances come
// the most valuable first, the ones it prices before the ones it does not, in whole tokens, with the
// chain's own coin among them under its wrapped mint (`showNative` is on by default).

export const SERVES: Record<string, Serves> = {
  "wallet-balances": {
    capability: {
      name: "crypto.wallet.balances",
      input: (asked) =>
        asked.chain === "solana"
          ? {
              path: { wallet: asked.address },
              query: { limit: asked.limit ?? 20, showNative: true },
            }
          : decline("has Solana only", "chain"),
      output: ({ response }) => ({
        tokens: holdings(listOf(at(response.body, "balances")), (one) => ({
          token: at(one, "mint"),
          symbol: at(one, "symbol"),
          amount: amountOf(at(one, "balance"), at(one, "decimals")),
          usd_value: num(at(one, "usdValue")),
        })),
      }),
    },
    // A wallet that holds nothing.
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "balances")),
    },
  },
};
