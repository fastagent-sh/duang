// Records real GitHub responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/github/record.ts
//
// Only the answer to a token that GitHub never issued is recorded: it needs no account and costs
// nothing. What a success looks like is GitHub's OpenAPI document's, and no success was recorded.
// Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { recordInvalid } from "../record";

const ORIGIN = "https://api.github.com";

await recordInvalid("github", new URL("./fixtures/", import.meta.url), [
  {
    name: "user-invalid-key",
    operation: "users-get-authenticated",
    input: {},
    method: "GET",
    url: `${ORIGIN}/user`,
    key: { header: "Authorization", prefix: "Bearer " },
    headers: {
      "x-github-api-version": "2022-11-28",
      "user-agent": "duang fastagent-sh",
    },
  },
]);
