import {
  type Answered,
  at,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import runDatasetFixture from "./fixtures/actor-run-dataset-items-get.json" with {
  type: "json",
};
import runSyncFixture from "./fixtures/actor-run-sync-get-dataset-items-post.json" with {
  type: "json",
};
import storeFixture from "./fixtures/store-get.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Apify runs scrapers, which it calls Actors, in its cloud. Anyone publishes an Actor to the Store
// (over 100,000 of them: Google Maps, TikTok, Amazon, LinkedIn, ...), and what a run finds is kept
// in a dataset, a key-value store or a request queue. It is served with a team's own token.
//
// The operations are Apify's OpenAPI document (see generate.ts), read as a team's import of it is:
// each takes the document's parameters under their own names, and a request's body is `body`. To
// get what an Actor finds in one call, `actor-run-sync-get-dataset-items-post` runs it with an
// input and answers with the items; a run that takes longer than five minutes is started with
// `actors-runs-post` and read afterwards from its dataset. A run is charged to the team's Apify
// account, which is the point of it, so what starts one is a write and needs an idempotency key,
// even where Apify offers it as a GET.
//
// What a run costs is in the run that the answer to starting it is: `usageTotalUsd`, which is what
// the platform used, plus, for an Actor that charges by event, the events it charged
// (`chargedEventCounts`) at their prices (`pricingInfo`). It is the final cost when the run has
// ended, which the start waits for as long as `waitForFinish` says (up to 60 seconds). So a run is
// metered in millionths of a dollar when it is started, at that cost if it has ended and, if it has
// not, at the most it may cost, which is the `maxTotalChargeUsd` that a run sold from a deployment's
// account must give (a run without one has no bound and is refused). Reading a run and its items,
// which the run's own cost covers, is metered with nothing. A run that is waited for in one call
// (`run-sync`) says nothing of its cost and is not metered, so it is not sold.
//
// Only the Store's listing is open to anyone. No success of the others was recorded, as there is
// no token to record with. An unknown token is HTTP 401 with `error.type` `user-or-token-not-found`,
// which the engine reads as a refused credential by default. Not here: the account's own limits
// and usage, and the tools that sign with its secret.

const ENDED = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);

const micro = (dollars: number): number => Math.round(dollars * 1_000_000);

/** What a run has cost: the platform's usage, and the events an Actor charged for. */
const costOf = (run: Answered["response"]["body"]): number => {
  const usage = at(run, "usageTotalUsd");
  let dollars = typeof usage === "number" ? usage : 0;
  const counts = at(run, "chargedEventCounts");
  const events = at(run, "pricingInfo", "pricingPerEvent", "actorChargeEvents");
  if (
    counts !== null &&
    typeof counts === "object" &&
    !Array.isArray(counts) &&
    events !== null &&
    typeof events === "object" &&
    !Array.isArray(events)
  )
    for (const [event, count] of Object.entries(counts)) {
      const price = at(events, event, "eventPriceUsd");
      if (typeof count === "number" && typeof price === "number")
        dollars += count * price;
    }
  return micro(dollars);
};

const START: UsageDefinition = {
  meters: {
    micro_usd: {
      estimate: (input) => {
        const most = input.query.maxTotalChargeUsd;
        return typeof most === "number" ? micro(most) : null;
      },
      count: ({ input, response }) => {
        if (response.status < 200 || response.status >= 300) return null;
        const run = at(response.body, "data") ?? response.body;
        if (!ENDED.has(String(at(run, "status")))) {
          const most = input.query.maxTotalChargeUsd;
          return typeof most === "number" ? micro(most) : null;
        }
        return costOf(run);
      },
    },
  },
};

const FREE: UsageDefinition = { meters: {} };

/** Starting a run, and reading a run and its items, which cost what the run cost. */
const USAGE: Readonly<Record<string, UsageDefinition>> = {
  "actors-runs-post": START,
  "actor-task-runs-post": START,
  "actors-run-get": FREE,
  "actor-run-get": FREE,
  "actor-run-dataset-items-get": FREE,
};

export const apify: ProviderDefinition = {
  name: "apify",
  meta: {
    title: "Apify",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Run scrapers (Actors) from the Apify Store in the cloud, and read what they find.",
    homepage: "https://apify.com",
    documentation: "https://docs.apify.com/api/v2",
    ask: [
      {
        say: "Search the store of Actors for a ready-made Google Maps scraper.",
        operation: "store-get",
        sample: sampleOf(storeFixture),
        reply:
          "Top matching Actors in the Apify Store:\n\n- **Google Maps Scraper** (`compass/crawler-google-places`) — 694,272 users, pay-per-event\n- **Google Maps Reviews Scraper** (`compass/Google-Maps-Reviews-Scraper`) — 69,384 users, pay-per-event",
      },
      {
        say: "Run the apify~hello-world Actor synchronously and return its dataset items.",
        operation: "actor-run-sync-get-dataset-items-post",
        sample: sampleOf(runSyncFixture),
        reply:
          '## Synchronous Actor run: `apify~hello-world`\n\n| Field | Value |\n|---|---|\n| **Actor** | `apify~hello-world` |\n| **Items returned** | **1** |\n| **Sample output** | `{"message": "Hello world!"}` |\n\nThe Actor finished inline and returned its dataset items directly in the response.\n\nWant me to run a web scraper Actor with custom input or inspect a specific Actor\'s schema first?',
      },
      {
        say: "Fetch the dataset items produced by Apify Actor run guyhZeljObjG7XSC9.",
        operation: "actor-run-dataset-items-get",
        sample: sampleOf(runDatasetFixture),
        reply:
          '## Dataset items for run `guyhZeljObjG7XSC9`\n\n| Index | Item |\n|---|---|\n| **1** | `{"message": "Hello world!"}` |\n\nRetrieved **1 item** from the run\'s default dataset. Larger datasets can be paged with `offset` and `limit`.\n\nWant me to check the run status metadata or kick off a new run of this Actor?',
      },
    ],
    limits: [
      "A run is charged to the team's Apify account, at the price its Actor sets.",
      "An answer is at most 8 MiB, so a large dataset is read in pages (`offset` and `limit`).",
    ],
    keySource: {
      url: "https://console.apify.com/account/integrations",
      steps: [
        "Sign in to Apify Console and open Settings, then Integrations.",
        "Copy your personal API token.",
      ],
    },
  },
  hosts: ["https://api.apify.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated).map((operation) => {
    // The Store lists what anyone may run, and needs no token.
    const open =
      operation.name === "store-get"
        ? { ...operation, anonymous: true as const }
        : operation;
    const usage = USAGE[operation.name];
    return usage === undefined ? open : { ...open, usage };
  }),
};
