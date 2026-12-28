// Writes the operations of providers/parallel from the OpenAPI document that Parallel publishes
// for its API.
//
//   bun providers/parallel/generate.ts && bunx biome check --write providers/parallel
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. The searches, the extraction, the decisions, the memory
// retrieval and the chat are POST requests that only read. Starting a task, a group of tasks, a
// FindAll run or a monitor starts paid work, and the rest change the account, so they are writes.
import { generateApp } from "../generate-app";

/** A name for each operation, which the document gives as its function, path and method. */
const NAMES: Readonly<Record<string, string>> = {
  "POST /v1/search": "search-web",
  "POST /v1/images/search": "search-images",
  "POST /v1/places/search": "search-places",
  "POST /v1/extract": "extract-pages",
  "POST /v1/decisions": "make-grounded-decision",
  "POST /v1/tasks/groups": "create-task-group",
  "GET /v1/tasks/groups/{taskgroup_id}": "get-task-group",
  "POST /v1/tasks/groups/{taskgroup_id}/runs": "add-task-group-runs",
  "GET /v1/tasks/groups/{taskgroup_id}/runs": "list-task-group-runs",
  "GET /v1/tasks/groups/{taskgroup_id}/runs/{run_id}": "get-task-group-run",
  "POST /v1/tasks/runs": "create-task-run",
  "GET /v1/tasks/runs/{run_id}": "get-task-run",
  "GET /v1/tasks/runs/{run_id}/input": "get-task-run-input",
  "GET /v1/tasks/runs/{run_id}/result": "get-task-run-result",
  "POST /v1beta/findall/entity-search": "search-entities",
  "POST /v1beta/findall/ingest": "ingest-findall-run",
  "POST /v1beta/findall/runs": "create-findall-run",
  "GET /v1beta/findall/runs/{findall_id}": "get-findall-run",
  "POST /v1beta/findall/runs/{findall_id}/cancel": "cancel-findall-run",
  "POST /v1beta/findall/runs/{findall_id}/enrich": "enrich-findall-run",
  "POST /v1beta/findall/runs/{findall_id}/extend": "extend-findall-run",
  "GET /v1beta/findall/runs/{findall_id}/result": "get-findall-result",
  "GET /v1beta/findall/runs/{findall_id}/schema": "get-findall-schema",
  "POST /v1/monitors": "create-monitor",
  "GET /v1/monitors": "list-monitors",
  "GET /v1/monitors/stats": "get-monitor-stats",
  "GET /v1/monitors/{monitor_id}": "get-monitor",
  "POST /v1/monitors/{monitor_id}/cancel": "cancel-monitor",
  "GET /v1/monitors/{monitor_id}/events": "list-monitor-events",
  "POST /v1/monitors/{monitor_id}/trigger": "trigger-monitor",
  "POST /v1/monitors/{monitor_id}/update": "update-monitor",
  "POST /v1beta/memory/clear": "clear-memory",
  "POST /v1beta/memory/evict": "evict-memory",
  "POST /v1beta/memory/retrieve": "retrieve-memory",
  "POST /v1beta/chat/completions": "create-chat-completion",
  "POST /v1/responses": "create-response",
};

const GROUPS: Readonly<Record<string, string>> = {
  Search: "Search",
  "Image Search": "Search",
  "Place Search": "Search",
  Extract: "Extract",
  Decisions: "Decisions",
  Tasks: "Tasks",
  FindAll: "FindAll",
  Monitor: "Monitors",
  Memory: "Memory",
  "Chat API (Beta)": "Chat and responses",
  "Responses API": "Chat and responses",
};

await generateApp({
  provider: "parallel",
  source: "Parallel API OpenAPI Spec",
  url: "https://parallel.ai/openapi.json",
  prepare: (operation, at) => {
    const name = NAMES[`${at.method} ${at.path}`];
    if (name !== undefined) operation.operationId = name;
  },
  // The chat and the responses answer in tokens of a model (`token`, `max_output_tokens`), which a
  // credential is not found by that name in.
  keep: (found) =>
    found.path === "/v1beta/chat/completions" || found.path === "/v1/responses",
  examples: {
    "make-grounded-decision": {
      body: {
        state: { company: "Clay", website: "https://www.clay.com" },
        questions: {
          has_cli: {
            type: "noul",
            instructions:
              "Does Clay offer an official command-line interface (CLI)?",
          },
        },
      },
    },
  },
  read: [
    "search-web",
    "search-images",
    "search-places",
    "extract-pages",
    "make-grounded-decision",
    "search-entities",
    "retrieve-memory",
    "create-chat-completion",
    "create-response",
  ],
  refuse: (found) =>
    found.summary.startsWith("Stream")
      ? "It is a stream kept open, not a request and an answer"
      : undefined,
  group: (found) => GROUPS[found.tags[0] ?? ""] ?? "Other",
});
