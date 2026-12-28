// Records real TikHub responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/tikhub/record.ts
//   TIKHUB_API_KEY=... bun providers/tikhub/record.ts
//
// Without a key only the answer to a key that TikHub never issued is recorded, which needs no
// account and costs nothing. With one the successes are recorded too, each a fraction of a cent of
// the account's balance, and what an account with no balance left is answered (HTTP 402). An answer
// says in `message` whether the call is charged ("This request will incur a charge."), and carries
// a `cache_url` for the response, which is a signed link that lasts a day and is of no use after.
// Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.TIKHUB_API_KEY;
const ORIGIN = "https://api.tikhub.io";
const KEY: NonNullable<Invalid["key"]> = {
  header: "Authorization",
  prefix: "Bearer ",
  ...(real === undefined ? {} : { value: real }),
};

const get = (
  name: string,
  path: string,
  query: Record<string, string | number>,
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET api.tikhub.io${path}`,
  input: { query },
  method: "GET",
  url: `${ORIGIN}${path}?${new URLSearchParams(
    Object.entries(query).map(([name, value]) => [name, String(value)]),
  )}`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const recordings: Invalid[] = [
  get(
    "tiktok-web-fetch-user-profile-invalid-key",
    "/api/v1/tiktok/web/fetch_user_profile",
    { uniqueId: "tiktok" },
    { key: { header: "Authorization", prefix: "Bearer " }, succeeds: false },
  ),
  ...(real === undefined
    ? []
    : [
        get(
          "tiktok-web-fetch-user-profile",
          "/api/v1/tiktok/web/fetch_user_profile",
          { uniqueId: "tiktok" },
        ),
        get(
          "tiktok-app-v3-fetch-one-video",
          "/api/v1/tiktok/app/v3/fetch_one_video",
          { aweme_id: "7106594312292453675" },
        ),
        get(
          "douyin-web-fetch-one-video",
          "/api/v1/douyin/web/fetch_one_video",
          { aweme_id: process.env.RECORD_AWEME_ID ?? "900000000000001" },
        ),
        get(
          "bilibili-web-fetch-one-video",
          "/api/v1/bilibili/web/fetch_one_video",
          { bv_id: process.env.RECORD_BVID ?? "BV1sample001" },
        ),
        get(
          "weibo-app-fetch-hot-search",
          "/api/v1/weibo/app/fetch_hot_search",
          {},
        ),
        get(
          "twitter-web-fetch-user-profile",
          "/api/v1/twitter/web/fetch_user_profile",
          { screen_name: "nasa" },
          { succeeds: false },
        ),
        get(
          "tiktok-web-fetch-search-video",
          "/api/v1/tiktok/web/fetch_search_video",
          { keyword: "coffee", count: 5 },
          { succeeds: false },
        ),
      ]),
];

for (const recording of recordings) {
  await recordInvalid("tikhub", new URL("./fixtures/", import.meta.url), [
    recording,
  ]);
  await new Promise((done) => setTimeout(done, 500));
}
