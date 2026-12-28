// Writes the operations of providers/context-dev from the OpenAPI document that Context.dev
// publishes for its API.
//
//   bun providers/context-dev/generate.ts && bunx biome check --write providers/context-dev
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Scraping, crawling, searching, answering and enriching
// are POST requests that only read, and so is listing webhook deliveries; queueing a prefetch,
// submitting a batch, running a monitor and retrying a delivery change something.
import { generateApp } from "../generate-app";

/** A name for an operation that the document does not name. */
const NAMES: Readonly<Record<string, string>> = {
  "POST /news/search": "search-news",
  "POST /web/answers": "answer-from-web",
  "POST /parse": "parse-file",
  "GET /web/urls": "map-urls",
  "POST /web/crawl": "crawl-website",
  "POST /web/search": "search-web",
  "POST /people/enrich": "enrich-person",
  "POST /brand/retrieve": "retrieve-brand",
  "GET /brand/search": "search-brands",
  "GET /web/styleguide": "extract-styleguide",
  "POST /utility/prefetch": "prefetch-brand",
  "POST /company/search": "search-companies",
  "POST /people/search": "search-people",
};

await generateApp({
  provider: "context-dev",
  source: "Context.dev OpenAPI Spec",
  url: "https://context.dev/openapi.json",
  // A scrape may sign in to the site first, with a username and a password, and keep the browser
  // profile that results. The password is a credential, so only the variant that reuses a saved
  // profile by its id is kept, which is what the rest of the scrapes can take.
  prepareDocument: (document) => {
    const schemas = (
      document.components as {
        schemas: Record<string, Record<string, unknown>>;
      }
    ).schemas;
    const profile = schemas.ScrapeProfile;
    if (profile !== undefined && Array.isArray(profile.oneOf))
      profile.oneOf = profile.oneOf.filter(
        (variant: { properties?: Record<string, unknown> }) =>
          variant.properties?.password === undefined,
      );
  },
  prepare: (operation, at) => {
    const name = NAMES[`${at.method} ${at.path}`];
    if (name !== undefined) operation.operationId = name;
  },
  examples: {
    "scrape-web": {
      body: { url: "https://example.com", formats: { markdown: true } },
    },
  },
  read: [
    "scrape-web",
    "search-news",
    "answer-from-web",
    "crawl-website",
    "search-web",
    "enrich-person",
    "retrieve-brand",
    "search-companies",
    "search-people",
    "list-webhook-deliveries",
  ],
});
