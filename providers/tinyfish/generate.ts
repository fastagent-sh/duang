// Writes the operations of providers/tinyfish from the OpenAPI document that TinyFish publishes for
// its API.
//
//   bun providers/tinyfish/generate.ts && bunx biome check --write providers/tinyfish
//
// TinyFish's platform document has the agent, runs, research, monitors and datasets on one host
// (agent.tinyfish.ai), and lists the browser, fetch and search operations as well, each with a host
// of its own that the importer does not read. The documents that TinyFish publishes for those three
// are put in instead, behind a prefix each (`/browser`, `/fetch`, `/search`), which `provider.ts`
// takes off and sends to the host of the document. TinyFish files each operation under a tag,
// which is the group here. What is left out is written in generated/skipped.ts with the
// reason; what takes or gives a credential is found by generate-app.ts. Fetching pages and getting
// several runs at once are POST requests that only read, and so is planning a dataset; starting an
// automation, a research, a monitor or a dataset's population runs paid work, so those are writes.
import { generateApp, mergeSpecs } from "../generate-app";

const DOCUMENT = "https://agent.tinyfish.ai/v1/openapi";

const LEFT_OUT = [
  [
    /\/events$|run-sse$|\/automation\/run-research$/,
    "It is a stream kept open, not a request and an answer",
  ],
  [
    /^\/v1\/vault\//,
    "It connects a password vault, or reads what is in one, which are credentials",
  ],
  [
    /^\/v1\/wallet\/top-up$/,
    "It is paid by an agent from its own wallet, which a team's connection is not",
  ],
  [
    /^\/v1\/profiles\/[^/]+\/(upload|setup-session|save)/,
    "It sets up or uploads the sign-in state of a browser profile, which holds credentials",
  ],
  [
    /^\/browser(\/|$)/,
    "It makes or ends a browser session that is driven over a websocket, which a request and an answer cannot",
  ],
  [
    /\/steps\/\{stepId\}\/(screenshot|html)$/,
    "It gives an image or a page's markup, which is not JSON",
  ],
] as const;

/** A clearer name for what the document calls `run`, `run-async` and `search`. */
const NAMES: Readonly<Record<string, string>> = {
  run: "run-automation",
  "run-async": "start-automation",
  "run-batch": "start-automation-batch",
  search: "search-web",
  "list-search-usage": "list-search-usage",
};

/** The platform's operations that the three documents of their own replace. */
const REPLACED = /^\/(browser|fetch|search)(\/|$)/;

await generateApp({
  provider: "tinyfish",
  source: "TinyFish OpenAPI documents (platform, browser, fetch and search)",
  document: await mergeSpecs([
    `${DOCUMENT}.json`,
    { url: `${DOCUMENT}/browser`, pathPrefix: "/browser" },
    { url: `${DOCUMENT}/fetch`, pathPrefix: "/fetch" },
    { url: `${DOCUMENT}/search`, pathPrefix: "/search" },
  ]),
  prepareDocument: (document) => {
    // The merged paths are the sub-documents' behind their prefix (`/browser/usage`), and the
    // platform's own listing of the same operations (`/browser/usage` is also a path there) is
    // left to the documents that have them from the right host: only the platform's are removed,
    // and those are the ones that carry a `servers` of their own.
    const paths = document.paths as Record<string, Record<string, unknown>>;
    for (const [path, item] of Object.entries(paths))
      if (REPLACED.test(path))
        for (const [method, operation] of Object.entries(item))
          if (
            typeof operation === "object" &&
            operation !== null &&
            "servers" in operation
          )
            delete item[method];
    for (const [path, item] of Object.entries(paths))
      if (Object.keys(item).length === 0) delete paths[path];
  },
  read: ["fetch-urls", "batch-get-runs", "plan-dataset"],
  rename: (found) => NAMES[found.name],
  // The documents of the fetch and the search carry no tags. A group named `fetch` would be a name
  // in the files that are written that hides the global one.
  group: (found) =>
    found.path.startsWith("/fetch")
      ? "Fetch pages"
      : found.path.startsWith("/search")
        ? "Search"
        : (found.tags[0] ?? "Other"),
  refuse: (found) => LEFT_OUT.find(([path]) => path.test(found.path))?.[1],
});
