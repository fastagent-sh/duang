// Writes the operations of providers/exa that are not written by hand, from the OpenAPI
// specification that Exa publishes.
//
//   bun providers/exa/generate.ts && bunx biome check --write providers/exa
//
// The specification is `exa-labs/openapi-spec`, read as a team's own import of it is: what is
// written, in generated/, is each operation as data, which `provider.ts` turns into operations.
// Search, find-similar, contents and answer are written by hand in provider.ts, with the examples
// and the capabilities they serve, and are left out here. Left out, and written in
// generated/skipped.ts, are the team's own account (`/v0/teams/me`) and the webhooks and their
// events, which deliver to an address of the team's own and are not data. Websets, monitors,
// imports, agent runs and batches are here as Exa has them: each starts work that runs for a
// while, and is read by its own `get` operation. Left out too: the list of monitors, whose
// `metadata` filter is an object in a query, which is not sent, the stream of an agent run's
// events, and the creation of an import, whose entity the importer cannot make an example of.
import { parse } from "yaml";
import { generate } from "../generate-openapi";

const URL =
  "https://raw.githubusercontent.com/exa-labs/openapi-spec/refs/heads/master/exa-openapi-spec.yaml";

const response = await fetch(URL);
if (!response.ok) throw new Error(`${URL}: ${response.status}`);
const document = parse(await response.text()) as {
  paths: Record<string, Record<string, unknown>>;
};

// Websets, its monitors, imports, webhooks and events are served under `/websets`, which the
// specification says in the `servers` of each path and the importer does not read: it goes in front
// of the path here.
const paths: Record<string, Record<string, unknown>> = {};
for (const [path, item] of Object.entries(document.paths)) {
  const { servers, ...rest } = item as { servers?: { url: string }[] };
  const prefix = servers?.[0]
    ? new globalThis.URL(servers[0].url).pathname
    : "";
  paths[prefix.replace(/\/$/, "") + path] = rest;
}
document.paths = paths;

const HAND_WRITTEN = new Set([
  "/search",
  "/contents",
  "/answer",
  "/findSimilar",
]);

generate({
  provider: "exa",
  source: "exa-labs/openapi-spec exa-openapi-spec.yaml",
  document,
  place: (found) => {
    if (HAND_WRITTEN.has(found.path)) return { skip: "Written by hand" };
    if (found.path === "/v0/teams/me")
      return { skip: "It tells the account's own team" };
    if (/\/webhooks|\/events/.test(found.path))
      return { skip: "It is about where Exa delivers to, which is the team's" };
    if (
      found.path.startsWith("/websets/v0/monitors") ||
      found.path.startsWith("/monitors")
    )
      return "Monitors";
    if (found.path.startsWith("/websets/v0/imports")) return "Imports";
    if (found.path.startsWith("/websets/v0")) return "Websets";
    if (found.path.startsWith("/agent")) return "Agent runs";
    if (found.path.startsWith("/batches")) return "Batches";
    return { skip: "Not read" };
  },
  // The runs of a monitor are `runs` in the specification, which says nothing of whose.
  rename: (found) =>
    found.name === "list-runs"
      ? "list-monitor-runs"
      : found.name === "get-run"
        ? "get-monitor-run"
        : undefined,
});
