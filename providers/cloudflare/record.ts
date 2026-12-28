// Records real Cloudflare responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/cloudflare/record.ts
//
// Only the answer to a token that Cloudflare never issued is recorded: it needs no account and
// costs nothing. What a success looks like is Cloudflare's OpenAPI document's, and no success was
// recorded. Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts, and the
// `operation` of what is written is the address of the operation (`GET api.cloudflare.com/...`).
import { recordInvalid } from "../record";

const ORIGIN = "https://api.cloudflare.com/client/v4";

await recordInvalid("cloudflare", new URL("./fixtures/", import.meta.url), [
  {
    name: "zones-invalid-key",
    operation: "zones-get",
    input: {},
    method: "GET",
    url: `${ORIGIN}/zones`,
    key: { header: "Authorization", prefix: "Bearer " },
  },
  // A token in the form of one that Cloudflare never issued (40 characters) is told apart from a
  // string that is not a token.
  {
    name: "zones-unknown-token",
    operation: "zones-get",
    input: {},
    method: "GET",
    url: `${ORIGIN}/zones`,
    key: {
      header: "Authorization",
      prefix: "Bearer ",
      value: "0123456789abcdefghijklmnopqrstuvwxyzABCD",
    },
  },
]);
