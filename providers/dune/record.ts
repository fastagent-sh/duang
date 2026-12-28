// Records real Dune responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/dune/record.ts
//
// Only the answer to a key that Dune never issued is recorded: it needs no account and costs
// nothing. What a success looks like is the documentation's, and none was recorded. Each new
// fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { recordInvalid } from "../record";

await recordInvalid("dune", new URL("./fixtures/", import.meta.url), [
  {
    name: "get-query-results-invalid-key",
    operation: "get-query-results",
    input: { query_id: "4388" },
    method: "GET",
    url: "https://api.dune.com/api/v1/query/4388/results",
    key: { header: "X-Dune-API-Key" },
  },
]);
