// Records real TwitterAPI.io responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/twitterapi-io/record.ts
//   TWITTERAPI_IO_API_KEY=... bun providers/twitterapi-io/record.ts
//
// Without a key only the answer to a key that TwitterAPI.io never issued is recorded, which needs
// no account and costs nothing. With one a profile, a user's tweets, a search, tweets by id, the
// search for users, a list of followers and the trends are recorded too, which cost a fraction of
// a cent each, one request every six seconds (the free plan allows one every five). TwitterAPI.io charges a fixed amount for each tweet or profile an answer has and a
// least amount for a call, and says nothing of what it charged in an answer, so there is no usage
// to record. Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid } from "../record";

const real = process.env.TWITTERAPI_IO_API_KEY;
const ORIGIN = "https://api.twitterapi.io";
const KEY: NonNullable<Invalid["key"]> = {
  header: "X-API-Key",
  ...(real === undefined ? {} : { value: real }),
};

const get = (
  name: string,
  path: string,
  query: Record<string, string | number | string[]>,
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET api.twitterapi.io${path}`,
  input: { query },
  method: "GET",
  url: `${ORIGIN}${path}?${new URLSearchParams(
    Object.entries(query).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(",") : String(value),
    ]),
  )}`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const recordings: Invalid[] = [
  get(
    "user-info-invalid-key",
    "/twitter/user/info",
    { userName: "NASA" },
    { key: { header: "X-API-Key" }, succeeds: false },
  ),
  ...(real === undefined
    ? []
    : [
        get("user-info", "/twitter/user/info", { userName: "NASA" }),
        get("user-last-tweets", "/twitter/user/last_tweets", {
          userName: "NASA",
        }),
        get("tweet-advanced-search", "/twitter/tweet/advanced_search", {
          query: "cloudflare workers",
          queryType: "Latest",
        }),
        get("tweets-by-ids", "/twitter/tweets", {
          tweet_ids: [process.env.RECORD_TWEET_ID ?? "900000000000001"],
        }),
        get("user-search", "/twitter/user/search", { query: "nasa" }),
        get("user-followers", "/twitter/user/followers", {
          userName: "NASA",
          pageSize: 5,
        }),
        get("trends", "/twitter/trends", { woeid: 1 }),
      ]),
];

// A key of the free plan may send a request every five seconds.
for (const recording of recordings) {
  await recordInvalid(
    "twitterapi-io",
    new URL("./fixtures/", import.meta.url),
    [recording],
  );
  await new Promise((done) => setTimeout(done, 6000));
}
