// Records real CoinGecko responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/coingecko/record.ts
//   COINGECKO_API_KEY=... bun providers/coingecko/record.ts
//
// Without a key only the answer to a key that CoinGecko never issued is recorded, which needs no
// account and costs nothing. With one the successes are recorded too. A Demo plan's key is refused
// by the Pro host the definition calls (HTTP 400, "change your root URL"), and the public host
// answers the same requests the same way, so a key of the Demo plan is sent there, and what is
// recorded is still the address of the definition. A Pro key goes to the Pro host as it is. Each
// new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const PRO = "https://pro-api.coingecko.com/api/v3";
const PUBLIC = "https://api.coingecko.com/api/v3";
const real = process.env.COINGECKO_API_KEY;
const DEMO = process.env.COINGECKO_PLAN !== "pro";

// The ids that a template of an address takes, in the recordings below.
const IDS: Record<string, string> = {
  id: "bitcoin",
  network: "eth",
  address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
};

const get = (
  name: string,
  path: string,
  query: Record<string, string | number | boolean>,
  key: NonNullable<Invalid["key"]>,
  sentTo: string = PRO,
): Invalid => {
  const ids = Object.fromEntries(
    [...path.matchAll(/\{(\w+)\}/g)].map(([, field]) => [
      field as string,
      IDS[field as string] as string,
    ]),
  );
  const filled = path.replace(/\{(\w+)\}/g, (_, field) => ids[field] as string);
  const search =
    Object.keys(query).length === 0
      ? ""
      : `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`;
  return {
    name,
    operation: name,
    input: {
      ...(Object.keys(ids).length === 0 ? {} : { path: ids }),
      ...(Object.keys(query).length === 0 ? {} : { query }),
    },
    address: `GET pro-api.coingecko.com/api/v3${path}`,
    method: "GET",
    url: `${PRO}${filled}${search}`,
    sentTo: `${sentTo}${filled}${search}`,
    key,
  };
};

const issued: NonNullable<Invalid["key"]> = {
  header: DEMO ? "x-cg-demo-api-key" : "x-cg-pro-api-key",
  ...(real === undefined ? {} : { value: real }),
};
const success = (
  name: string,
  path: string,
  query: Record<string, string | number | boolean> = {},
): Invalid => ({
  ...get(name, path, query, issued, DEMO ? PUBLIC : PRO),
  succeeds: true,
});

const successes: Invalid[] =
  real === undefined
    ? []
    : [
        success("simple-price", "/simple/price", {
          vs_currencies: "usd",
          ids: "bitcoin,ethereum",
          include_24hr_change: true,
        }),
        success("coins-markets", "/coins/markets", {
          vs_currency: "usd",
          per_page: 3,
        }),
        success("coins-id", "/coins/{id}", {
          localization: false,
          tickers: false,
          community_data: false,
          developer_data: false,
        }),
        success("coins-id-ohlc", "/coins/{id}/ohlc", {
          vs_currency: "usd",
          days: "1",
        }),
        success("coins-id-market-chart", "/coins/{id}/market_chart", {
          vs_currency: "usd",
          days: "1",
        }),
        success("search-data", "/search", { query: "bitcoin" }),
        success("trending-search", "/search/trending"),
        success("crypto-global", "/global"),
        success(
          "token-data-contract-address",
          "/onchain/networks/{network}/tokens/{address}",
        ),
      ];

await recordInvalid("coingecko", new URL("./fixtures/", import.meta.url), [
  get(
    "simple-price-invalid-key",
    "/simple/price",
    { vs_currencies: "usd", ids: "bitcoin" },
    { header: "x-cg-pro-api-key" },
  ),
  ...successes,
]);
