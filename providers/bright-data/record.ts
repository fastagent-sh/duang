// Records real Bright Data responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/bright-data/record.ts
//   BRIGHT_DATA_API_KEY=... bun providers/bright-data/record.ts
//
// Without a key only the answer to a key that Bright Data never issued is recorded, which needs no
// account and costs nothing. With one the lists of scrapers and of datasets and a snapshot that
// does not exist are recorded too, which cost nothing, and a scraper is run on one Instagram profile
// (the price of a record, about a tenth of a cent), read until it is ready, and its records are
// downloaded. A scraper's answer says how many records it collected in `records` once it is ready.
// Each new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { readFileSync } from "node:fs";
import { type Invalid, recordInvalid } from "../record";

const real = process.env.BRIGHT_DATA_API_KEY;
const ORIGIN = "https://api.brightdata.com";
const KEY: NonNullable<Invalid["key"]> = {
  header: "Authorization",
  prefix: "Bearer ",
  ...(real === undefined ? {} : { value: real }),
};

const get = (
  name: string,
  template: string,
  ids: Record<string, string>,
  query: Record<string, string> = {},
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET api.brightdata.com${template}`,
  input: {
    ...(Object.keys(ids).length === 0 ? {} : { path: ids }),
    ...(Object.keys(query).length === 0 ? {} : { query }),
  },
  method: "GET",
  url: `${ORIGIN}${template.replace(/\{(\w+)\}/g, (_, id) => ids[id] as string)}${
    Object.keys(query).length === 0 ? "" : `?${new URLSearchParams(query)}`
  }`,
  key: KEY,
  succeeds: true,
  ...rest,
});

const SNAPSHOT = "s_m4x7enmven8djfqak";
const DIRECTORY = new URL("./fixtures/", import.meta.url);

await recordInvalid("bright-data", DIRECTORY, [
  get(
    "scrape-progress-invalid-key",
    "/datasets/v3/progress/{snapshot_id}",
    { snapshot_id: SNAPSHOT },
    {},
    { key: { header: "Authorization", prefix: "Bearer " }, succeeds: false },
  ),
  ...(real === undefined
    ? []
    : [
        get(
          "list-scrapers",
          "/datasets/v3/scrapers",
          {},
          {
            domain: "instagram.com",
          },
        ),
        get("list-datasets", "/datasets/list", {}),
        get(
          "scrape-progress-no-snapshot",
          "/datasets/v3/progress/{snapshot_id}",
          { snapshot_id: SNAPSHOT },
          {},
          { succeeds: false },
        ),
      ]),
]);

// A scraper is run on one Instagram profile, which takes a couple of minutes, so the call answers 202
// with a snapshot. The snapshot is read until it is ready, and what it collected is downloaded.
if (real !== undefined) {
  const once = (recording: Invalid) =>
    recordInvalid("bright-data", DIRECTORY, [recording]);
  const body = [{ url: "https://www.instagram.com/instagram/" }];
  await once({
    name: "scrape",
    operation: "scrape",
    // The scraper of Instagram profiles is an operation of its own, which fixes the dataset.
    address:
      "POST api.brightdata.com/datasets/v3/scrape?dataset_id=gd_l1vikfch901nx3by4&format=json",
    input: { body: { input: body } },
    method: "POST",
    url: `${ORIGIN}/datasets/v3/scrape?dataset_id=gd_l1vikfch901nx3by4&format=json`,
    body: { input: body },
    key: KEY,
    succeeds: true,
  });
  const read = (name: string): { snapshot_id?: string; status?: string } =>
    JSON.parse(readFileSync(new URL(`${name}.json`, DIRECTORY), "utf8"))
      .response.body;
  const snapshot = String(read("scrape").snapshot_id);
  for (let wait = 0; wait < 30; wait += 1) {
    await new Promise((done) => setTimeout(done, 10000));
    await once(
      get("scrape-progress", "/datasets/v3/progress/{snapshot_id}", {
        snapshot_id: snapshot,
      }),
    );
    const status = read("scrape-progress").status;
    if (status === "ready" || status === "failed") break;
  }
  await once(
    get(
      "download-scrape-snapshot",
      "/datasets/v3/snapshot/{snapshot_id}",
      { snapshot_id: snapshot },
      { format: "json" },
    ),
  );
}
