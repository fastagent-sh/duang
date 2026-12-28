// Records real Birdeye responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/birdeye/record.ts
//   BIRDEYE_API_KEY=... bun providers/birdeye/record.ts
//
// Without a key only the answer to a key that Birdeye never issued is recorded, which needs no
// account and costs nothing. With one the successes are recorded too, at the pace of the free plan
// (one request a second), and what a key of that plan is refused: `defi-multi-price` answers
// HTTP 401 "Your API key lacks sufficient permissions". Birdeye bills in compute units, a fixed
// number for each endpoint, and says nothing of them in an answer, so there is no usage to record.
// Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.BIRDEYE_API_KEY;
const KEY: NonNullable<Invalid["key"]> = {
  header: "X-API-KEY",
  ...(real === undefined ? {} : { value: real }),
};
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const ORIGIN = "https://public-api.birdeye.so";

const get = (
  name: string,
  path: string,
  query: Record<string, string | number> = {},
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET public-api.birdeye.so${path}`,
  input: Object.keys(query).length === 0 ? {} : { query },
  method: "GET",
  url: `${ORIGIN}${path}${
    Object.keys(query).length === 0
      ? ""
      : `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`
  }`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const recordings: Invalid[] = [
  get(
    "defi-price-invalid-key",
    "/defi/price",
    { address: SOL },
    {
      key: { header: "X-API-KEY" },
      succeeds: false,
    },
  ),
  ...(real === undefined
    ? []
    : [
        get("defi-price", "/defi/price", { address: SOL }),
        get("defi-v3-ohlcv", "/defi/v3/ohlcv", {
          address: SOL,
          type: "1D",
          time_from: 1794700000,
          time_to: 1794880000,
        }),
        get("defi-token-trending", "/defi/token_trending", {
          sort_by: "rank",
          sort_type: "asc",
          limit: 5,
        }),
        get("defi-v3-token-holder", "/defi/v3/token/holder", {
          address: USDC,
          limit: 5,
        }),
        get("defi-networks", "/defi/networks"),
        get(
          "defi-price-bad-address",
          "/defi/price",
          { address: "nosuchtoken" },
          {
            succeeds: false,
          },
        ),
        get(
          "defi-multi-price-no-permission",
          "/defi/multi_price",
          {
            list_address: `${SOL},${USDC}`,
          },
          { succeeds: false },
        ),
      ]),
];

for (const recording of recordings) {
  await recordInvalid("birdeye", new URL("./fixtures/", import.meta.url), [
    recording,
  ]);
  await new Promise((done) => setTimeout(done, 1200));
}
