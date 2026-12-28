// Writes the operations of providers/firecrawl that are not written by hand, from the OpenAPI
// document that Firecrawl publishes for its v2 API.
//
//   bun providers/firecrawl/generate.ts && bunx biome check --write providers/firecrawl
//
// The document is `firecrawl/firecrawl` (apps/api/openapi.json), read as a team's own import of it
// is: what is written, in generated/, is each operation as data, which `provider.ts` turns into
// operations. Scrape, search and map are written by hand in provider.ts, with the examples and the
// capabilities they serve, and are left out here. Left out, and written in generated/skipped.ts,
// are what is the team's own account (its credit and token usage, its activity, its queue and its
// threat protection), the feedback that is sent to Firecrawl, and the questions put to its support
// agent. Crawls, batch scrapes, extractions and agent runs are here as Firecrawl has them: each
// starts work that runs for a while, and is read by its own status operation.
import { fetchJson, generate } from "../generate-openapi";
import { summaries } from "./summaries";

const URL =
  "https://raw.githubusercontent.com/firecrawl/firecrawl/main/apps/api/openapi.json";

const HAND_WRITTEN = new Set(["/v2/scrape", "/v2/search", "/v2/map"]);

/** The document names them for what they do to a URL; a person asks for a crawl or a batch scrape. */
const RENAMED: Record<string, string> = {
  "crawl-urls": "crawl",
  "scrape-and-extract-from-urls": "batch-scrape",
  "extract-data": "extract",
  "interact-with-scrape-browser-session": "interact-with-scrape",
  "stop-interactive-scrape-browser-session": "stop-interact-with-scrape",
};

function group(path: string): string | { skip: string } {
  if (HAND_WRITTEN.has(path)) return { skip: "Written by hand" };
  if (/^\/v2\/team\//.test(path))
    return { skip: "It is about the account's own team" };
  if (/feedback/.test(path))
    return { skip: "It is feedback sent to Firecrawl" };
  if (path.startsWith("/v2/support"))
    return { skip: "It asks Firecrawl's support, and is not data" };
  if (path.startsWith("/v2/monitor")) return "Monitors";
  if (path.startsWith("/v2/crawl")) return "Crawls";
  if (path.startsWith("/v2/batch")) return "Batch scrapes";
  if (path.startsWith("/v2/extract")) return "Extractions";
  if (path.startsWith("/v2/agent")) return "Agent runs";
  if (path.startsWith("/v2/interact")) return "Browser sessions";
  if (path.startsWith("/v2/search/")) return "Specialised search";
  return "Scrapes";
}

generate({
  provider: "firecrawl",
  summaries,
  source: "firecrawl/firecrawl apps/api/openapi.json",
  document: await fetchJson(URL),
  prefix: "/v2",
  // What the document gives of a monitor's targets is a choice among three kinds, of which no
  // example is made.
  examples: {
    "create-monitor": {
      body: {
        name: "Pricing page",
        schedule: { text: "daily" },
        targets: [{ type: "scrape", urls: ["https://example.com/pricing"] }],
      },
    },
  },
  // POST operations that only read.
  read: (name) => /(^|-)(post|preview)$|docs-search/.test(name),
  place: (found) => group(found.path),
  rename: (found) => RENAMED[found.name],
});
