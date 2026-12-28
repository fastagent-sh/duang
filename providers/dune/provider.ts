import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Dune is a store of on-chain data, decoded and kept as SQL tables for dozens of chains, which
// anyone queries with SQL: `execute-sql` runs a query that is written in the call, `execute-query`
// one that is saved under an id, and `get-query-results` gives the latest results of a saved
// query without running it. It is served with a team's own key, and a run is charged to the
// credits of its plan.
//
// The operations are the documentation's endpoints (see generate.ts), read as a team's import of
// it is: each takes the endpoint's parameters under their own names, and a request's JSON body is
// `body`. A run takes seconds to minutes, so the two that start one are tasks: the call is
// submitted, the engine asks `get-execution-status` for the execution that Dune gave, and when it
// is `QUERY_STATE_COMPLETED` the answer is what `get-execution-results` returns. The other
// executions, the pipelines, are started and read by their own operations. Besides the data, a key
// reaches the team's own queries, folders, schedules, uploaded tables and materialized views, which
// are here too, and what changes them is a write.
//
// No success was recorded, as there is no key to record with: an unknown key's 401 is
// (`get-query-results-invalid-key`). Not here: the answers in CSV, and the account's usage.

const states = {
  succeeded: ["QUERY_STATE_COMPLETED"],
  failed: ["QUERY_STATE_FAILED", "QUERY_STATE_CANCELED", "QUERY_STATE_EXPIRED"],
} as const;

/** A run that Dune takes as a task: it answers with an execution to ask about. */
function task(operation: OperationDefinition): OperationDefinition {
  return {
    ...operation,
    async: {
      task: ({ response }) => {
        const id = at(response.body, "execution_id");
        return typeof id === "string" ? id : null;
      },
      poll: {
        operation: "get-execution-status",
        input: ({ task: execution }) => ({
          path: { execution_id: execution },
        }),
      },
      state: ({ response }) => {
        const state = at(response.body, "state");
        return typeof state === "string" ? state : null;
      },
      ...states,
      result: {
        operation: "get-execution-results",
        input: ({ task: execution }) => ({
          path: { execution_id: execution },
        }),
      },
      interval: 5,
    },
  };
}

export const dune: ProviderDefinition = {
  name: "dune",
  meta: {
    title: "Dune",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "On-chain data of dozens of chains as SQL tables: run a query and read its results.",
    homepage: "https://dune.com",
    documentation: "https://docs.dune.com/api-reference",
    ask: [
      {
        say: "Run a SQL query on Dune for the ten biggest ETH transfers of yesterday.",
        operation: "execute-sql",
      },
      {
        say: "Get the latest results of the saved Dune query 4388.",
        operation: "get-query-results",
      },
      {
        say: "Which Dune datasets have decoded Uniswap data?",
        operation: "search-datasets",
      },
    ],
    limits: [
      "A run takes seconds to minutes, and is charged to the team's Dune credits.",
      "A result of more than the size Dune allows is truncated (`QUERY_STATE_COMPLETED_PARTIAL`), and is read in pages (`limit`, `offset`).",
    ],
    keySource: {
      url: "https://dune.com/settings/api",
      steps: [
        "Sign in to Dune and open Settings, then API.",
        "Create an API key and copy it.",
      ],
    },
  },
  hosts: ["https://api.dune.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "X-Dune-API-Key", value: "{key}" }] },
  operations: operationsOf(generated).map((operation) =>
    operation.name === "execute-sql" || operation.name === "execute-query"
      ? task(operation)
      : operation,
  ),
};
