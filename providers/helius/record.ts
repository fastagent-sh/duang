// Records real Helius responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/helius/record.ts
//   HELIUS_API_KEY=... bun providers/helius/record.ts
//
// Without a key only the answer to a key that Helius never issued is recorded, which needs no
// account and costs nothing. With one the successes are recorded too: the node's methods, the
// asset API (DAS), the priority fee, and the wallet API. `wallet-identity` and `wallet-funded-by`
// are not: our key is refused for them (HTTP 401 "Unauthorized"), so they are for a plan that has
// them. Helius bills in credits, a fixed number for each method, and says nothing of them in an
// answer, so there is no usage to record. Each new fixture needs its line in `EXPECTED` of
// provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.HELIUS_API_KEY;
const KEY: NonNullable<Invalid["key"]> = {
  query: "api-key",
  ...(real === undefined ? {} : { value: real }),
};
const WALLET = "83astBRguLMdt2h5U1Tpdq5tjFoJ6noeGwaY3mDLVcri";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const RPC = "https://mainnet.helius-rpc.com/";
const API = "https://api.helius.xyz";

const rpc = (
  name: string,
  method: string,
  params: unknown,
  rest: Partial<Invalid> = {},
): Invalid => {
  const body = { jsonrpc: "2.0", id: 1, method, params };
  return {
    name,
    operation: name,
    address: `POST mainnet.helius-rpc.com/:${method}`,
    input: { body },
    method: "POST",
    url: RPC,
    body,
    key: KEY,
    succeeds: true,
    ...rest,
  };
};

const wallet = (
  name: string,
  operation: string,
  rest: string,
  query: Record<string, number> = {},
  more: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation,
  address: `GET api.helius.xyz/v1/wallet/{wallet}/${rest}`,
  input: {
    path: { wallet: WALLET },
    ...(Object.keys(query).length === 0 ? {} : { query }),
  },
  method: "GET",
  url: `${API}/v1/wallet/${WALLET}/${rest}${
    Object.keys(query).length === 0
      ? ""
      : `?${new URLSearchParams(
          Object.entries(query).map(([name, value]) => [name, String(value)]),
        )}`
  }`,
  key: KEY,
  succeeds: true,
  ...more,
});

await recordInvalid("helius", new URL("./fixtures/", import.meta.url), [
  rpc("get-balance-invalid-key", "getBalance", [WALLET], {
    key: { query: "api-key" },
    succeeds: false,
  }),
  wallet(
    "wallet-balances-invalid-key",
    "wallet-balances",
    "balances",
    {},
    {
      key: { query: "api-key" },
      succeeds: false,
    },
  ),
  ...(real === undefined
    ? []
    : [
        rpc("get-balance", "getBalance", [WALLET]),
        rpc("get-account-info", "getAccountInfo", [
          WALLET,
          { encoding: "jsonParsed" },
        ]),
        rpc("get-latest-blockhash", "getLatestBlockhash", []),
        rpc("get-token-supply", "getTokenSupply", [USDC]),
        rpc("get-signatures-for-address", "getSignaturesForAddress", [
          WALLET,
          { limit: 3 },
        ]),
        rpc("get-asset", "getAsset", { id: USDC }),
        rpc("get-assets-by-owner", "getAssetsByOwner", {
          ownerAddress: WALLET,
          page: 1,
          limit: 3,
        }),
        rpc("get-priority-fee-estimate", "getPriorityFeeEstimate", [
          {
            accountKeys: [WALLET],
            options: { includeAllPriorityFeeLevels: true },
          },
        ]),
        wallet("wallet-balances", "wallet-balances", "balances"),
        wallet("wallet-history", "wallet-history", "history", { limit: 3 }),
        wallet("wallet-transfers", "wallet-transfers", "transfers", {
          limit: 3,
        }),
      ]),
]);
