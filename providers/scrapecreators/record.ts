// Records real Scrape Creators responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/scrapecreators/record.ts
//   SCRAPECREATORS_API_KEY=... bun providers/scrapecreators/record.ts
//
// Without a key only the answer to a key that Scrape Creators never issued is recorded, which
// needs no account and costs nothing. With one a call of each platform is recorded, and each costs
// credits of the account: an answer says how many in `credits_charged`, and how many are left in
// `credits_remaining`, which moves with every call. Each new fixture needs its line in `EXPECTED`
// of provider-fixtures.test.ts.

import { type Invalid, recordInvalid, subject } from "../record";

const real = process.env.SCRAPECREATORS_API_KEY;
const ORIGIN = "https://api.scrapecreators.com";
const DIRECTORY = new URL("./fixtures/", import.meta.url);
const KEY: NonNullable<Invalid["key"]> = {
  header: "x-api-key",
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
  address: `GET api.scrapecreators.com${path}`,
  input: { query },
  method: "GET",
  url: `${ORIGIN}${path}?${new URLSearchParams(query)}`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const HANDLE = subject("handle");
const PROFILE = subject("linkedin");

await recordInvalid("scrapecreators", DIRECTORY, [
  get(
    "tiktok-profile-invalid-key",
    "/v1/tiktok/profile",
    { handle: "tiktok" },
    { key: { header: "x-api-key" }, succeeds: false },
  ),
  ...(real === undefined
    ? []
    : [
        get("tiktok-profile", "/v1/tiktok/profile", { handle: "tiktok" }),
        get("tiktok-profile-videos", "/v3/tiktok/profile/videos", {
          handle: "tiktok",
        }),
        get("tiktok-search-keyword", "/v1/tiktok/search/keyword", {
          query: "coffee",
        }),
        get("twitter-profile", "/v1/twitter/profile", { handle: "nasa" }),
        ...(HANDLE.real
          ? [
              get("youtube-channel", "/v1/youtube/channel", {
                handle: HANDLE.value,
              }),
            ]
          : []),
        get("youtube-search", "/v1/youtube/search", {
          query: "cloudflare workers",
        }),
        get("reddit-search", "/v1/reddit/search", { query: "cloudflare" }),
        get("instagram-profile", "/v1/instagram/profile", {
          handle: "instagram",
        }),
        get("google-search", "/v1/google/search", {
          query: "cloudflare workers",
        }),
        ...(HANDLE.real
          ? [get("github-user", "/v1/github/user", { handle: HANDLE.value })]
          : []),
        ...(HANDLE.real
          ? [
              get("threads-profile", "/v1/threads/profile", {
                handle: HANDLE.value,
              }),
            ]
          : []),
        ...(PROFILE.real
          ? [
              get("linkedin-profile", "/v1/linkedin/profile", {
                url: `https://www.linkedin.com/in/${PROFILE.value}`,
              }),
            ]
          : []),
        get("find-creator-emails", "/v1/find-creator-emails", {
          platform: "tiktok",
          handle: "tiktok",
        }),
        get(
          "facebook-ad-library-search-ads",
          "/v1/facebook/adLibrary/search/ads",
          {
            query: "coffee",
          },
        ),
      ]),
]);
