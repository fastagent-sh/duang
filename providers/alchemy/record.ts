// Records real Alchemy responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/alchemy/record.ts
//   ALCHEMY_API_KEY=... bun providers/alchemy/record.ts
//
// Without a key, Alchemy's key for its documentation, `docs-demo`, answers a request that comes from
// the documentation's site: sent with that origin, it gives the price of a token and the latest
// block, for nothing. It is public and is not written to the fixtures. With a key of ours the same
// recordings are made with it, and the data API, the prices and more of the node's methods are
// recorded too. The answer to a key that Alchemy never issued is recorded either way. Alchemy
// bills in compute units, a fixed number for each method, and says nothing of them in an answer, so
// there is no usage to record. `transfers-by-wallet` is not recorded: the account has to have the
// Transfers API turned on, and ours answers "EAPIs not enabled". Each new fixture needs its line in `EXPECTED` of
// provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.ALCHEMY_API_KEY;
const KEY: NonNullable<Invalid["key"]> = {
  header: "Authorization",
  prefix: "Bearer ",
  value: real ?? "docs-demo",
};
const FROM_THE_DOCS = { origin: "https://www.alchemy.com" };
const sent: Partial<Invalid> = {
  key: KEY,
  ...(real === undefined ? { headers: FROM_THE_DOCS } : {}),
  succeeds: true,
};
const REFUSED = { header: "Authorization", prefix: "Bearer " } as const;
const WALLET = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
const API = "https://api.g.alchemy.com";
const ETH = "https://eth-mainnet.g.alchemy.com/v2";

const rpc = (
  name: string,
  method: string,
  params: unknown[],
  rest: Partial<Invalid> = {},
): Invalid => {
  const body = { jsonrpc: "2.0", id: 1, method, params };
  return {
    name,
    operation: name,
    address: `POST eth-mainnet.g.alchemy.com/v2:${method}`,
    input: { body },
    method: "POST",
    url: ETH,
    body,
    ...sent,
    ...rest,
  };
};

const post = (
  name: string,
  path: string,
  body: Record<string, unknown>,
): Invalid => ({
  name,
  operation: name,
  address: `POST api.g.alchemy.com${path}`,
  input: { body },
  method: "POST",
  url: `${API}${path}`,
  body,
  ...sent,
});

const wallet = {
  addresses: [{ address: WALLET, networks: ["eth-mainnet"] }],
};

await recordInvalid("alchemy", new URL("./fixtures/", import.meta.url), [
  {
    name: "token-prices-by-symbol",
    operation: "token-prices-by-symbol",
    address: "GET api.g.alchemy.com/prices/v1/tokens/by-symbol",
    input: { query: { symbols: ["ETH", "BTC"] } },
    method: "GET",
    url: `${API}/prices/v1/tokens/by-symbol?symbols=ETH&symbols=BTC`,
    ...sent,
  },
  rpc("ethereum-block-number", "eth_blockNumber", []),
  rpc("ethereum-get-balance", "eth_getBalance", [WALLET, "latest"]),
  {
    ...rpc("ethereum-get-balance-invalid-key", "eth_getBalance", [
      WALLET,
      "latest",
    ]),
    key: REFUSED,
    succeeds: false,
  },
  {
    name: "token-prices-by-symbol-invalid-key",
    operation: "token-prices-by-symbol",
    address: "GET api.g.alchemy.com/prices/v1/tokens/by-symbol",
    input: { query: { symbols: ["ETH"] } },
    method: "GET",
    url: `${API}/prices/v1/tokens/by-symbol?symbols=ETH`,
    key: REFUSED,
  },
  ...(real === undefined
    ? []
    : [
        post("token-prices-by-address", "/prices/v1/tokens/by-address", {
          addresses: [{ network: "eth-mainnet", address: WETH }],
        }),
        post("historical-token-prices", "/prices/v1/tokens/historical", {
          symbol: "ETH",
          startTime: "2026-11-01T00:00:00Z",
          endTime: "2026-11-03T00:00:00Z",
          interval: "1d",
        }),
        post(
          "token-balances-by-wallet",
          "/data/v1/assets/tokens/balances/by-address",
          wallet,
        ),
        post("tokens-by-wallet", "/data/v1/assets/tokens/by-address", wallet),
        post("nfts-by-wallet", "/data/v1/assets/nfts/by-address", {
          ...wallet,
          pageSize: 3,
        }),
        rpc("ethereum-get-block-by-number", "eth_getBlockByNumber", [
          "latest",
          false,
        ]),
        rpc("ethereum-get-token-balances", "alchemy_getTokenBalances", [
          WALLET,
          "erc20",
        ]),
        rpc("ethereum-get-token-metadata", "alchemy_getTokenMetadata", [WETH]),
        rpc("ethereum-get-asset-transfers", "alchemy_getAssetTransfers", [
          {
            fromBlock: "0x0",
            toBlock: "latest",
            fromAddress: WALLET,
            category: ["external"],
            maxCount: "0x3",
          },
        ]),
      ]),
]);
