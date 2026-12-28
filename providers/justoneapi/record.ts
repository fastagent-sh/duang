// Records real Just One API responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/justoneapi/record.ts
//   JUSTONEAPI_API_KEY=... bun providers/justoneapi/record.ts
//
// Without a token only the answer to one that Just One API never issued is recorded, which needs
// no account and costs nothing. With one a call of several platforms is recorded too (Amazon,
// Taobao, IMDb, Reddit, Twitter, Douyin), and a title that does not exist, which is `code` 0 with
// every field null, as a success. Every answer is
// the same envelope, `{ code, data, message, recordTime, requestId, requestParams }`, and says
// nothing of what it charged: the price is the endpoint's. `recordTime` and `requestId` change with
// every call. Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.JUSTONEAPI_API_KEY;
const ORIGIN = "https://api.justoneapi.com";
const KEY: NonNullable<Invalid["key"]> = {
  query: "token",
  ...(real === undefined ? {} : { value: real }),
};

const get = (
  name: string,
  path: string,
  query: Record<string, string>,
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET api.justoneapi.com${path}`,
  input: Object.keys(query).length === 0 ? {} : { query },
  method: "GET",
  url: `${ORIGIN}${path}${
    Object.keys(query).length === 0 ? "" : `?${new URLSearchParams(query)}`
  }`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const recordings: Invalid[] = [
  get(
    "taobao-get-item-detail-v1-invalid-key",
    "/api/taobao/get-item-detail/v1",
    { itemId: "123456" },
    { key: { query: "token" }, succeeds: false },
  ),
  ...(real === undefined
    ? []
    : [
        get("amazon-search-products-v1", "/api/amazon/search-products/v1", {
          keyword: "laptop",
        }),
        get("taobao-search-item-list-v1", "/api/taobao/search-item-list/v1", {
          keyword: "phone",
        }),
        get("imdb-title-details-v1", "/api/imdb/title-details-query/v1", {
          id: "tt0111161",
        }),
        get(
          "imdb-title-details-unknown-title",
          "/api/imdb/title-details-query/v1",
          { id: "tt0000000000" },
          { succeeds: false },
        ),
        get("reddit-search-v1", "/api/reddit/search/v1", {
          keyword: "cloudflare",
        }),
        get("twitter-search-v1", "/api/twitter/search/v1", { keyword: "nasa" }),
        get("douyin-hot-search-v1", "/api/douyin/hot-search/v1", {}),
      ]),
];

for (const recording of recordings) {
  await recordInvalid("justoneapi", new URL("./fixtures/", import.meta.url), [
    recording,
  ]);
  await new Promise((done) => setTimeout(done, 1000));
}
