import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Google BigQuery: a team's BigQuery data warehouse — listing projects, datasets, tables, schemas,
// routines, jobs, previewing table rows, and running read-only SQL queries (including `dryRun`
// byte-scan estimation and `maximumBytesBilled` cost guards) — through the BigQuery REST API v2
// via Google OAuth (`app: "google"`).
//
// Scoped strictly to `bigquery.readonly` so agents can explore schemas and run analytical SELECT
// queries without the ability to drop tables, mutate warehouse data, or alter IAM policies.
//
// The deployer registers the Google OAuth app (`OAUTH_GOOGLE_CLIENT_ID` and
// `OAUTH_GOOGLE_CLIENT_SECRET`) with the BigQuery API enabled in Google Cloud Console.

const ORIGIN = "https://bigquery.googleapis.com";
const BIGQUERY_READONLY = "https://www.googleapis.com/auth/bigquery.readonly";

const PAGE_TOKEN: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    if (typeof token !== "string" || token.length === 0) return null;
    return { query: { ...input.query, pageToken: token } };
  },
};

const ROW_PAGE_TOKEN: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "pageToken");
    if (typeof token !== "string" || token.length === 0) return null;
    return { query: { ...input.query, pageToken: token } };
  },
};

const rawOperations: OperationDefinition[] = [
  // Projects & Datasets
  {
    name: "list-projects",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Projects & Datasets",
      summary: "List Google Cloud projects accessible in BigQuery.",
      description:
        "Returns project IDs and friendly names to which the connected member has BigQuery access.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/bigquery/v2/projects" },
    examples: [{ input: { query: { maxResults: 20 } } }],
  },
  {
    name: "list-datasets",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Projects & Datasets",
      summary: "List datasets in a BigQuery project.",
      description:
        "Returns dataset IDs, locations, and labels inside the specified Google Cloud `projectId`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
          },
          required: ["projectId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            all: { type: "boolean", description: "Include hidden datasets." },
            filter: { type: "string", description: "Label filter expression." },
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets",
    },
    examples: [{ input: { path: { projectId: "my-analytics-prod" } } }],
  },
  {
    name: "get-dataset",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Projects & Datasets",
      summary: "Get metadata and location for a dataset.",
      description:
        "Returns dataset description, default table expiration, region location, and labels.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            datasetId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "datasetId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets/{datasetId}",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod", datasetId: "warehouse" },
        },
      },
    ],
  },

  // Tables & Schema
  {
    name: "list-tables",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Tables & Schema",
      summary: "List tables and views in a BigQuery dataset.",
      description:
        "Lists tables, views, and materialized views inside a dataset.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            datasetId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "datasetId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets/{datasetId}/tables",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod", datasetId: "warehouse" },
        },
      },
    ],
  },
  {
    name: "get-table",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Tables & Schema",
      summary:
        "Inspect a table's columns, schema, row count, and partitioning.",
      description:
        "Returns the complete BigQuery table schema (`schema.fields`), row count (`numRows`), byte size (`numBytes`), partitioning, and clustering metadata.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            datasetId: { type: "string", minLength: 1 },
            tableId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "datasetId", "tableId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets/{datasetId}/tables/{tableId}",
    },
    examples: [
      {
        input: {
          path: {
            projectId: "my-analytics-prod",
            datasetId: "warehouse",
            tableId: "orders",
          },
        },
      },
    ],
  },
  {
    name: "list-table-rows",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Tables & Schema",
      summary: "Preview sample rows from a table without running a SQL job.",
      description:
        "Reads rows directly from BigQuery table storage at zero query scan cost—ideal for inspecting sample values before writing SQL.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            datasetId: { type: "string", minLength: 1 },
            tableId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "datasetId", "tableId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            startIndex: { type: "string" },
            selectedFields: {
              type: "string",
              description: "Comma-separated subset of column names to return.",
            },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: ROW_PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets/{datasetId}/tables/{tableId}/data",
    },
    examples: [
      {
        input: {
          path: {
            projectId: "my-analytics-prod",
            datasetId: "warehouse",
            tableId: "orders",
          },
          query: { maxResults: 10 },
        },
      },
    ],
  },
  {
    name: "list-routines",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "Tables & Schema",
      summary: "List SQL functions and stored procedures in a dataset.",
      description:
        "Lists user-defined functions (UDFs) and routines inside a BigQuery dataset.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            datasetId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "datasetId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/datasets/{datasetId}/routines",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod", datasetId: "warehouse" },
        },
      },
    ],
  },

  // SQL Queries & Jobs
  {
    name: "run-query",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "SQL Queries & Jobs",
      summary: "Execute a read-only GoogleSQL query and return results.",
      description:
        "Runs a GoogleSQL SELECT query synchronously (up to `timeoutMs`) and returns schema, rows, and `totalBytesProcessed`. Pass `dryRun: true` to estimate scanned bytes at zero cost, or `maximumBytesBilled` to cap query spend. Always set `useLegacySql: false`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
          },
          required: ["projectId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            query: {
              type: "string",
              minLength: 1,
              description: "GoogleSQL SELECT query.",
            },
            useLegacySql: {
              type: "boolean",
              description: "Set to `false` for Standard GoogleSQL.",
            },
            dryRun: {
              type: "boolean",
              description:
                "When true, validates the query and returns estimated bytes scanned without running it.",
            },
            maximumBytesBilled: {
              type: "string",
              description:
                "Maximum bytes billed cap as an integer string (e.g. '1000000000' for 1 GB).",
            },
            maxResults: {
              type: "integer",
              minimum: 1,
              maximum: 10000,
              description: "Maximum rows returned in the response.",
            },
            timeoutMs: {
              type: "integer",
              minimum: 1000,
              maximum: 60000,
            },
            location: {
              type: "string",
              description: "Geographic location of the datasets (e.g. US, EU).",
            },
            defaultDataset: {
              type: "object",
              properties: {
                datasetId: { type: "string", minLength: 1 },
                projectId: { type: "string" },
              },
              required: ["datasetId"],
            },
            parameterMode: {
              type: "string",
              enum: ["NAMED", "POSITIONAL"],
            },
            queryParameters: { type: "array", items: { type: "object" } },
          },
          required: ["query"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/bigquery/v2/projects/{projectId}/queries",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod" },
          body: {
            query:
              "SELECT DATE(created_at) AS day, COUNT(*) AS orders FROM `warehouse.orders` GROUP BY day ORDER BY day DESC LIMIT 7",
            useLegacySql: false,
            maximumBytesBilled: "1000000000",
          },
        },
      },
    ],
  },
  {
    name: "get-query-results",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "SQL Queries & Jobs",
      summary: "Fetch results or next pages of a BigQuery query job.",
      description:
        "Retrieves rows for an existing query `jobId`, supporting `pageToken` pagination and waiting up to `timeoutMs` if the job is still running.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            jobId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "jobId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            location: { type: "string" },
            maxResults: { type: "integer", minimum: 1, maximum: 10000 },
            startIndex: { type: "string" },
            pageToken: { type: "string" },
            timeoutMs: { type: "integer", minimum: 1000, maximum: 60000 },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: ROW_PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/queries/{jobId}",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod", jobId: "job_Example123" },
          query: { maxResults: 100 },
        },
      },
    ],
  },
  {
    name: "list-jobs",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "SQL Queries & Jobs",
      summary: "List recent BigQuery jobs in a project.",
      description:
        "Lists recent query, load, extract, and copy jobs with status and byte scan totals.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
          },
          required: ["projectId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            allUsers: { type: "boolean" },
            stateFilter: {
              type: "string",
              enum: ["done", "pending", "running"],
            },
            maxResults: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/jobs",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod" },
          query: { maxResults: 20 },
        },
      },
    ],
  },
  {
    name: "get-job",
    effect: "read",
    scopes: [BIGQUERY_READONLY],
    meta: {
      group: "SQL Queries & Jobs",
      summary: "Get status, statistics, and errors for a BigQuery job.",
      description:
        "Fetches execution status, total bytes billed, and error details for a single BigQuery `jobId`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            projectId: { type: "string", minLength: 1 },
            jobId: { type: "string", minLength: 1 },
          },
          required: ["projectId", "jobId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            location: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/bigquery/v2/projects/{projectId}/jobs/{jobId}",
    },
    examples: [
      {
        input: {
          path: { projectId: "my-analytics-prod", jobId: "job_Example123" },
        },
      },
    ],
  },
];

export const googleBigquery: ProviderDefinition = {
  name: "google-bigquery",
  meta: {
    title: "Google BigQuery",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's Google BigQuery warehouse: explore projects, datasets, table schemas and sample rows, and run read-only SQL queries.",
    homepage: "https://cloud.google.com/bigquery",
    documentation: "https://cloud.google.com/bigquery/docs/reference/rest",
    ask: [
      {
        say: "List datasets and tables in our analytics BigQuery project and inspect the orders schema.",
        operation: "list-tables",
      },
      {
        say: "Preview 10 rows from warehouse.orders without scanning the whole table.",
        operation: "list-table-rows",
      },
      {
        say: "Run a read-only SQL query for daily order volume over the past 7 days with a 1 GB scan cap.",
        operation: "run-query",
      },
    ],
    limits: [
      "Scoped strictly to `bigquery.readonly`: agents can inspect schemas and run SELECT queries, and cannot drop tables or mutate warehouse data.",
      "BigQuery bills your Google Cloud project per bytes scanned; pass `dryRun: true` to estimate cost first or set `maximumBytesBilled` on `run-query`.",
      "Requires enabling the BigQuery API in the deployer's Google Cloud project (`OAUTH_GOOGLE_CLIENT_ID`).",
    ],
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    oauth: {
      app: "google",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        BIGQUERY_READONLY,
      ],
      authorizeParams: { access_type: "offline", prompt: "consent" },
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
        avatar: (account) => at(account, "picture"),
      },
    },
  },
  failure: ({ response }) => {
    if (response.status !== 403) return undefined;
    return at(response.body, "error", "details", 0, "reason") ===
      "ACCESS_TOKEN_SCOPE_INSUFFICIENT" ||
      at(response.body, "error", "errors", 0, "reason") ===
        "insufficientPermissions"
      ? "missing_scopes"
      : "provider_rejected";
  },
  operations: rawOperations,
};
