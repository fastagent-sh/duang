// Writes the operations of providers/apify from the OpenAPI document that Apify publishes.
//
//   bun providers/apify/generate.ts && bunx biome check --write providers/apify
//
// Apify runs scrapers (Actors), which anyone can publish to its Store, and keeps what they find in
// datasets, key-value stores and request queues. Each operation of the document is listed under
// its tag, with the tags of what a run leaves behind shortened (`Last run's default dataset`).
// Left out, and written in generated/skipped.ts: the account's own requests (`Users`, with the
// limits that cap what it may spend, and its usage) and the tools that encode and sign with the
// account's secret. Two requests that run an Actor or a task and wait for the answer are GETs,
// but each starts a run that is charged, so they are writes and need an idempotency key.
import { fetchJson, generate } from "../generate-openapi";

const URL = "https://docs.apify.com/api/openapi.json";

function group(tag: string): string {
  const last = tag.split("/").at(-1) as string;
  return last
    .replace("Last Actor task run's", "Last task run's")
    .replace("Last Actor run's", "Last run's");
}

generate({
  provider: "apify",
  source: URL,
  document: await fetchJson(URL),
  write: [
    "actor-run-sync-get",
    "actor-run-sync-get-dataset-items-get",
    "actor-task-run-sync-get",
    "actor-task-run-sync-get-dataset-items-get",
  ],
  place: (found) => {
    const tag = found.tags[0] ?? "";
    if (tag === "Users" || tag.startsWith("Users/"))
      return { skip: "It is about the account's own limits and usage" };
    if (tag.startsWith("Tools"))
      return { skip: "It encodes and signs with the account's secret" };
    return group(tag) || "Other";
  },
});
