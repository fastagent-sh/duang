import type {
  OperationDefinition,
  ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Snowflake SQL & REST API v2: a team's Snowflake data warehouse connected via a Programmatic
// Access Token (PAT) or Bearer token plus the hyphenated account identifier (`orgname-accountname`,
// the label before `.snowflakecomputing.com`). Excludes user/role/token mutation and DDL deletion
// endpoints; teams should bind the PAT to a dedicated read-only analytics role.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const LIST_QUERY = {
  type: "object",
  properties: {
    like: { type: "string" },
    startsWith: { type: "string" },
    showLimit: { type: "integer", minimum: 1, maximum: 10000 },
    fromName: { type: "string" },
  },
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Catalog & Metadata ────────────────────────────────────────────────
  {
    name: "list-databases",
    meta: {
      group: "Catalog",
      summary: "List accessible Snowflake databases.",
      description:
        "Returns databases visible to the connected Snowflake role, with optional `like`, `startsWith`, and `showLimit` filters.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/databases" },
    examples: [{ input: { query: { showLimit: 50 } } }],
  },
  {
    name: "get-database",
    meta: {
      group: "Catalog",
      summary: "Get metadata for one Snowflake database.",
      description:
        "Retrieves details for a named database including owner, retention time, and comment.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/databases/{name}" },
    examples: [{ input: { path: { name: "ANALYTICS" } } }],
  },
  {
    name: "list-schemas",
    meta: {
      group: "Catalog",
      summary: "List schemas inside a Snowflake database.",
      description:
        "Returns all schemas in the given Snowflake database visible to the connected role.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["database"],
          properties: { database: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: LIST_QUERY,
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/databases/{database}/schemas" },
    examples: [
      { input: { path: { database: "ANALYTICS" }, query: { showLimit: 50 } } },
    ],
  },
  {
    name: "list-tables",
    meta: {
      group: "Catalog",
      summary: "List tables in a Snowflake database schema.",
      description:
        "Returns tables in a specific database and schema including row counts, byte sizes, clustering keys, and comments.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["database", "schema"],
          properties: {
            database: { type: "string", minLength: 1 },
            schema: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        query: LIST_QUERY,
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/databases/{database}/schemas/{schema}/tables",
    },
    examples: [
      {
        input: {
          path: { database: "ANALYTICS", schema: "PUBLIC" },
          query: { showLimit: 50 },
        },
      },
    ],
  },
  {
    name: "get-table",
    meta: {
      group: "Catalog",
      summary: "Inspect columns, types, and metadata of a Snowflake table.",
      description:
        "Returns full schema metadata for one table including column names, data types, nullability, constraints, and comments.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["database", "schema", "name"],
          properties: {
            database: { type: "string", minLength: 1 },
            schema: { type: "string", minLength: 1 },
            name: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/databases/{database}/schemas/{schema}/tables/{name}",
    },
    examples: [
      {
        input: {
          path: { database: "ANALYTICS", schema: "PUBLIC", name: "ORDERS" },
        },
      },
    ],
  },
  {
    name: "list-views",
    meta: {
      group: "Catalog",
      summary: "List views in a Snowflake database schema.",
      description:
        "Returns SQL views in the specified database and schema along with comments and column definitions.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["database", "schema"],
          properties: {
            database: { type: "string", minLength: 1 },
            schema: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        query: LIST_QUERY,
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/databases/{database}/schemas/{schema}/views",
    },
    examples: [
      {
        input: {
          path: { database: "ANALYTICS", schema: "PUBLIC" },
          query: { showLimit: 50 },
        },
      },
    ],
  },
  {
    name: "list-warehouses",
    meta: {
      group: "Catalog",
      summary: "List compute warehouses and their state and size.",
      description:
        "Returns Snowflake compute warehouses accessible to the connected role, including size (`X-SMALL`, `SMALL`, etc.), state, and auto-suspend settings.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/warehouses" },
    examples: [{ input: { query: { showLimit: 25 } } }],
  },
  {
    name: "list-roles",
    meta: {
      group: "Catalog",
      summary: "List Snowflake roles visible to the connected token.",
      description:
        "Returns roles visible to the authenticated account so agents can verify which read-only role to pass to `execute-statement`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/roles" },
    examples: [{ input: { query: { showLimit: 25 } } }],
  },

  // ── SQL Statements ────────────────────────────────────────────────────
  {
    name: "execute-statement",
    meta: {
      group: "SQL",
      summary: "Submit a SQL query to the Snowflake SQL API v2.",
      description:
        "Executes a single SQL statement (`statement`) on Snowflake. Returns inline rows for fast queries or a `statementHandle` (HTTP 202) to poll via `get-statement`. Always include a `LIMIT` clause and set `timeout` to bound warehouse spend.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        query: {
          type: "object",
          properties: {
            async: { type: "boolean" },
            nullable: { type: "boolean" },
          },
        },
        body: {
          type: "object",
          required: ["statement"],
          properties: {
            statement: { type: "string", minLength: 1 },
            timeout: { type: "integer", minimum: 1, maximum: 604800 },
            database: { type: "string" },
            schema: { type: "string" },
            warehouse: { type: "string" },
            role: { type: "string" },
            bindings: { type: "object" },
            parameters: { type: "object" },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/api/v2/statements" },
    examples: [
      {
        input: {
          body: {
            statement:
              "SELECT DATE_TRUNC('day', created_at) AS day, COUNT(*) AS orders FROM orders GROUP BY 1 ORDER BY 1 DESC LIMIT 14",
            timeout: 30,
            database: "ANALYTICS",
            schema: "PUBLIC",
            warehouse: "ANALYTICS_WH",
            role: "ANALYST_READONLY",
          },
        },
      },
    ],
  },
  {
    name: "get-statement",
    meta: {
      group: "SQL",
      summary: "Check status or fetch result partitions for a SQL statement.",
      description:
        "Retrieves execution status and row data for a previously submitted `statementHandle`. Pass `partition` (0-based index) to fetch additional result partitions.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["statementHandle"],
          properties: { statementHandle: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            partition: { type: "integer", minimum: 0 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/statements/{statementHandle}" },
    examples: [
      {
        input: {
          path: {
            statementHandle: "00000000-0000-4000-8000-000000000064",
          },
          query: { partition: 0 },
        },
      },
    ],
  },
  {
    name: "cancel-statement",
    meta: {
      group: "SQL",
      summary: "Cancel a running Snowflake SQL statement.",
      description:
        "Requests cancellation of an in-flight query by its `statementHandle` to stop warehouse credit consumption.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["statementHandle"],
          properties: { statementHandle: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/api/v2/statements/{statementHandle}/cancel",
    },
    examples: [
      {
        input: {
          path: {
            statementHandle: "00000000-0000-4000-8000-000000000064",
          },
        },
      },
    ],
  },
];

export const snowflake: ProviderDefinition = {
  name: "snowflake",
  meta: {
    title: "Snowflake",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's Snowflake warehouse: browse databases, schemas, tables, views and warehouses, and run SQL queries.",
    homepage: "https://www.snowflake.com",
    documentation:
      "https://docs.snowflake.com/en/developer-guide/sql-api/index",
    ask: [
      {
        say: "List tables in the ANALYTICS.PUBLIC schema on Snowflake.",
        operation: "list-tables",
      },
      {
        say: "Inspect the columns and types of the ORDERS table.",
        operation: "get-table",
      },
      {
        say: "Run a bounded daily order count query on Snowflake.",
        operation: "execute-statement",
      },
    ],
    limits: [
      "Enter the hyphenated account identifier for `account` (for example `orgname-accountname` for `orgname-accountname.snowflakecomputing.com`, without dots or `https://`).",
      "Bind the Programmatic Access Token (`token`) to a dedicated read-only Snowflake role with a resource monitor so agents cannot drop tables or overrun credits.",
      "Queries resume suspended warehouses and consume Snowflake credits; always pass `LIMIT` and a short `timeout` in `execute-statement`.",
    ],
    keySource: {
      url: "https://app.snowflake.com",
      steps: [
        "Open Snowsight → User Profile → Settings → Authentication → Programmatic access tokens (or run `ALTER USER ... ADD PROGRAMMATIC ACCESS TOKEN`).",
        "Restrict the token to a single read-only analytics role and copy the generated token.",
        "Save `account` (`orgname-accountname`, replacing any underscore with `-`) and `token` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://snowflakecomputing.com"],
  headers: {
    Accept: "application/json",
  },
  auth: {
    fields: [
      {
        name: "account",
        label: "Account identifier",
        placeholder: "orgname-accountname",
      },
      { name: "token", label: "Programmatic access token" },
    ],
    inject: [
      { in: "host", value: "{account}" },
      { in: "header", name: "Authorization", value: "Bearer {token}" },
    ],
  },
  failure,
  operations,
};
