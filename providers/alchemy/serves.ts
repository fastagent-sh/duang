import { at, decline, filled } from "@duang-ai/engine/definition";
import {
  currencyOf,
  listOf,
  num,
  type Serves,
  symbolOf,
  textOf,
  wholeTokens,
} from "../serve";

// What Alchemy's Prices and Portfolio Data APIs give to the `crypto.*` capabilities, checked
// against recorded responses (`token-prices-by-symbol.json`, `tokens-by-wallet.json`).

const NETWORK_BY_CHAIN: Readonly<Record<string, string>> = {
  ethereum: "eth-mainnet",
  base: "base-mainnet",
  arbitrum: "arb-mainnet",
  optimism: "opt-mainnet",
  polygon: "polygon-mainnet",
  bsc: "bnb-mainnet",
  avalanche: "avax-mainnet",
};

const NATIVE_SYMBOL: Readonly<Record<string, string>> = {
  ethereum: "ETH",
  base: "ETH",
  arbitrum: "ETH",
  optimism: "ETH",
  polygon: "POL",
  bsc: "BNB",
  avalanche: "AVAX",
};

function hexToDecimal(hex: unknown): string | undefined {
  if (typeof hex !== "string" || !/^0x[0-9a-fA-F]+$/.test(hex))
    return undefined;
  return BigInt(hex).toString(10);
}

export const SERVES: Record<string, Serves> = {
  "token-prices-by-symbol": {
    capability: {
      name: "crypto.price",
      input: (asked) => {
        if (currencyOf(asked) !== "USD")
          return decline("only prices tokens in USD", "currency");
        return { query: { symbols: [symbolOf(asked)] } };
      },
      output: ({ input, response }) => {
        const entry = at(response.body, "data", 0);
        const price = num(at(entry, "prices", 0, "value"));
        return {
          price,
          symbol: textOf(at(entry, "symbol")) ?? symbolOf(input),
          currency: "USD",
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(at(response.body, "data", 0, "prices", 0, "value")),
    },
  },
  "tokens-by-wallet": {
    capability: {
      name: "crypto.wallet.balances",
      input: (asked) => {
        const network = NETWORK_BY_CHAIN[String(asked.chain)];
        if (network === undefined)
          return decline("does not list tokens on that chain", "chain");
        return {
          body: {
            addresses: [{ address: asked.address, networks: [network] }],
          },
        };
      },
      output: ({ input, response }) => {
        const chain = String(input.chain);
        const nativeSymbol = NATIVE_SYMBOL[chain];
        const items = listOf(at(response.body, "data", "tokens"))
          .map((item) => {
            const rawAddress = textOf(at(item, "tokenAddress"));
            const isNative = rawAddress === undefined;
            const rawDecimals = at(item, "tokenMetadata", "decimals");
            const decimals =
              typeof rawDecimals === "number"
                ? rawDecimals
                : isNative
                  ? 18
                  : 18;
            const amount = wholeTokens(
              hexToDecimal(at(item, "tokenBalance")),
              decimals,
            );
            const unitPrice = num(at(item, "tokenPrices", 0, "value"));
            const usdValue =
              amount !== undefined && unitPrice !== undefined
                ? Number((Number(amount) * unitPrice).toFixed(6))
                : undefined;
            return {
              token: rawAddress ?? "native",
              symbol:
                textOf(at(item, "tokenMetadata", "symbol")) ??
                (isNative ? nativeSymbol : undefined),
              amount,
              usd_value: usdValue,
            };
          })
          .filter((item) => item.amount !== undefined && item.amount !== "0");

        items.sort((a, b) => (b.usd_value ?? -1) - (a.usd_value ?? -1));
        return {
          tokens: items.map((item) => ({
            token: item.token,
            ...(item.symbol === undefined ? {} : { symbol: item.symbol }),
            amount: item.amount,
            ...(item.usd_value === undefined
              ? {}
              : { usd_value: item.usd_value }),
          })),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        listOf(at(response.body, "data", "tokens")).every((item) => {
          const raw = hexToDecimal(at(item, "tokenBalance"));
          return raw === undefined || raw === "0";
        }),
    },
  },
};
