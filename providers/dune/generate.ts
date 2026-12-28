// Writes the operations of providers/dune from the documentation of Dune's API.
//
//   bun providers/dune/generate.ts && bunx biome check --write providers/dune
//
// Dune publishes no OpenAPI document of its own, but the page of each endpoint of its
// documentation (a Mintlify site) carries the document for that endpoint, so `fetchMintlify` reads
// the pages and puts them together. The pages name no operation and no tag, so an operation is
// named by its method and path (`get-execution-status`, `post-query-execute`) and listed under
// what its path is about. Two POSTs only read (the searches of the datasets). The pages list the
// key as a parameter of every request, and some list an id again that the path has: those are taken
// out.
// Left out, and written in generated/skipped.ts: the requests that answer in CSV, which is not
// JSON, and the account's usage and billing (not fetched).
import { fetchMintlify, generate } from "../generate-openapi";

const document = await fetchMintlify(
  "https://docs.dune.com/llms.txt",
  /\/api-reference\/(?:executions|queries|folders|schedules|tables|datasets|contracts|materialized-views|pipelines)\/(?!.*(?:overview|introduction|object|migration))/,
);

const ACTIONS = new Set([
  "execute",
  "cancel",
  "archive",
  "unarchive",
  "private",
  "unprivate",
  "move",
  "clear",
  "refresh",
  "decode",
  "search",
]);
const BY_HAND: Record<string, string> = {
  "POST /v1/datasets/search": "search-datasets",
  "POST /v1/datasets/search-by-contract": "search-datasets-by-contract",
  "POST /v1/contracts/decode": "decode-contracts",
  "POST /v1/uploads/{namespace}/{table_name}/insert": "insert-upload-data",
  "POST /v1/materialized-views": "upsert-materialized-view",
  "PUT /v1/queries/{query_id}/schedule": "set-query-schedule",
  "DELETE /v1/queries/{query_id}/schedule": "delete-query-schedule",
  "PUT /v1/dashboards/{dashboard_id}/schedule": "set-dashboard-schedule",
  "DELETE /v1/dashboards/{dashboard_id}/schedule": "delete-dashboard-schedule",
};

const singular = (words: string) => words.replace(/s$/, "");

/** What a request is called, from its method and path: `get-query`, `execute-sql`, `list-folders`. */
function nameOf(method: string, path: string): string {
  const key = `${method} ${path}`;
  if (BY_HAND[key] !== undefined) return BY_HAND[key];
  const segments = path
    .replace(/^\/v1\//, "")
    .split("/")
    .filter((segment) => !segment.startsWith("{"));
  const last = segments.at(-1) ?? "";
  const endsInParameter = path.endsWith("}");
  if (ACTIONS.has(last) && segments.length > 1)
    return `${last}-${singular(segments.slice(0, -1).join("-"))}`;
  const base = segments.join("-");
  if (method === "GET")
    return endsInParameter
      ? `get-${singular(base)}`
      : /(?:s)$/.test(last) && !/(?:results|status)$/.test(last)
        ? `list-${base}`
        : `get-${base}`;
  if (method === "POST") return `create-${singular(base)}`;
  if (method === "PATCH") return `update-${singular(base)}`;
  if (method === "PUT") return `set-${singular(base)}`;
  return `delete-${singular(base)}`;
}

function group(path: string): string {
  const [first = ""] = path.replace(/^\/v1\//, "").split("/");
  return (
    {
      sql: "Executions",
      execution: "Executions",
      query:
        path.includes("/execute") || path.endsWith("/results")
          ? "Executions"
          : "Queries",
      queries: path.endsWith("/schedule") ? "Schedules" : "Queries",
      folders: "Folders",
      content: "Folders",
      schedules: "Schedules",
      dashboards: "Schedules",
      uploads: "Uploaded tables",
      datasets: "Datasets",
      contracts: "Contracts",
      "materialized-views": "Materialized views",
      pipelines: "Pipelines",
    }[first] ?? "Other"
  );
}

generate({
  provider: "dune",
  source: "the pages of https://docs.dune.com/api-reference",
  document,
  prefix: "/api",
  read: ["post-v1-datasets-search", "post-v1-datasets-search-by-contract"],
  // The pages give a body the type `*/*`, which a JSON body is, and the key as a header and as a
  // query parameter of every request, which here is the connection's.
  prepare: (operation) => {
    if (Array.isArray(operation.parameters)) {
      const parameters = operation.parameters as Record<string, unknown>[];
      const flat = (name: unknown) =>
        String(name).toLowerCase().replace(/[_-]/g, "");
      const inPath = new Set(
        parameters
          .filter((one) => one.in === "path")
          .map((one) => flat(one.name)),
      );
      operation.parameters = parameters.filter(
        (parameter) =>
          !["x-dune-api-key", "api_key"].includes(
            String(parameter.name).toLowerCase(),
          ) &&
          // Some pages list the id that the path has again as a query parameter (`queryID`).
          !(parameter.in !== "path" && inPath.has(flat(parameter.name))),
      );
    }
    const content = (
      operation.requestBody as { content?: Record<string, unknown> } | undefined
    )?.content;
    if (content !== undefined && content["*/*"] !== undefined) {
      content["application/json"] = content["*/*"];
      delete content["*/*"];
    }
  },
  place: (found) => {
    const path = found.path.replace(/^\/api/, "");
    return path.endsWith("/csv")
      ? { skip: "It answers in CSV, which is not read" }
      : group(path);
  },
  rename: (found) => nameOf(found.method, found.path.replace(/^\/api/, "")),
});
