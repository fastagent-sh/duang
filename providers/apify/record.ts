// Records real Apify responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/apify/record.ts
//   APIFY_API_KEY=... bun providers/apify/record.ts
//
// Without a token it records the answer to one that Apify never issued, and the Store's listing,
// which anyone may read: neither needs an account or costs anything. With one it also runs an
// Actor, `apify/hello-world`, which costs a fraction of a cent: it is started, read until it is
// done, and its items are read, and it is run once more in the way that answers with the items. A
// run says what it cost in `usageTotalUsd`, which grows while it runs, so the one that is recorded
// is read when it is done. The call that runs an Actor and waits for its items answers with the
// items only: its headers have no run and no cost, so what it cost is not in the answer. Each new
// fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { readFileSync } from "node:fs";
import { type Invalid, recordInvalid } from "../record";

const real = process.env.APIFY_API_KEY;
const ORIGIN = "https://api.apify.com";
const DIRECTORY = new URL("./fixtures/", import.meta.url);
const KEY: NonNullable<Invalid["key"]> = {
  header: "Authorization",
  prefix: "Bearer ",
  ...(real === undefined ? {} : { value: real }),
};
const ACTOR = "apify~hello-world";

const recording = (
  name: string,
  method: "GET" | "POST",
  template: string,
  ids: Record<string, string>,
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `${method} api.apify.com${template}`,
  input: {
    ...(Object.keys(ids).length === 0 ? {} : { path: ids }),
    ...(method === "POST" ? { body: {} } : {}),
  },
  method,
  url: `${ORIGIN}${template.replace(/\{(\w+)\}/g, (_, id) => ids[id] as string)}`,
  ...(method === "POST" ? { body: {} } : {}),
  key: KEY,
  succeeds: true,
  ...rest,
});

const once = (invalid: Invalid) => recordInvalid("apify", DIRECTORY, [invalid]);

await recordInvalid("apify", DIRECTORY, [
  {
    name: "actors-get-invalid-key",
    operation: "actors-get",
    address: "GET api.apify.com/v2/actors",
    input: {},
    method: "GET",
    url: `${ORIGIN}/v2/actors`,
    key: { header: "Authorization", prefix: "Bearer " },
  },
  {
    name: "store-get",
    operation: "store-get",
    address: "GET api.apify.com/v2/store",
    input: { query: { search: "google maps", limit: 2 } },
    method: "GET",
    url: `${ORIGIN}/v2/store?search=google+maps&limit=2`,
  },
]);

if (real !== undefined) {
  const read = (name: string): { data?: Record<string, unknown> } =>
    JSON.parse(readFileSync(new URL(`${name}.json`, DIRECTORY), "utf8"))
      .response.body;
  await once(
    recording("actor-get", "GET", "/v2/actors/{actorId}", { actorId: ACTOR }),
  );
  await once(
    recording("actors-runs-post", "POST", "/v2/actors/{actorId}/runs", {
      actorId: ACTOR,
    }),
  );
  const runId = String(read("actors-runs-post").data?.id);
  for (let wait = 0; wait < 40; wait += 1) {
    await new Promise((done) => setTimeout(done, 3000));
    await once(
      recording("actor-run-get", "GET", "/v2/actor-runs/{runId}", { runId }),
    );
    const status = read("actor-run-get").data?.status;
    if (status !== "READY" && status !== "RUNNING") break;
  }
  await once(
    recording(
      "actor-run-dataset-items-get",
      "GET",
      "/v2/actor-runs/{runId}/dataset/items",
      { runId },
    ),
  );
  await once(
    recording(
      "actor-run-sync-get-dataset-items-post",
      "POST",
      "/v2/actors/{actorId}/run-sync-get-dataset-items",
      { actorId: ACTOR },
      { operation: "actor-run-sync-get-dataset-items-post" },
    ),
  );
}
