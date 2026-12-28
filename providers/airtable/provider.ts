import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Airtable: a team's Airtable workspace — bases, table schemas, records (list, filter, create,
// update, delete), and record comments — through the Airtable Web API v0 using a team's own
// Personal Access Token (`pat...`) scoped to specific bases and read/write permissions.
//
// Airtable returns HTTP 401 for an invalid or revoked token (`credential_refused` by default) and
// HTTP 403 when the token lacks scope for a base or write action (`provider_rejected`).

const ORIGIN = "https://api.airtable.com";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const OFFSET_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const offset = at(response.body, "offset");
    if (typeof offset !== "string" || offset.length === 0) return null;
    return { query: { ...input.query, offset } };
  },
};

const operations: OperationDefinition[] = [
  // Bases & Schema
  {
    name: "whoami",
    effect: "read",
    meta: {
      group: "Bases & Schema",
      summary: "Return the authenticated user ID and scopes of the token.",
      description:
        "Returns the Airtable user ID and granted scopes for the connected Personal Access Token.",
    },
    request: { method: "GET", path: "/v0/meta/whoami" },
    examples: [{ input: {} }],
  },
  {
    name: "list-bases",
    effect: "read",
    meta: {
      group: "Bases & Schema",
      summary: "List all Airtable bases accessible to the token.",
      description:
        "Returns the IDs, names, and permission levels of bases the connected token can access.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            offset: {
              type: "string",
              description: "Pagination offset from a previous response.",
            },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: OFFSET_PAGINATION,
    request: { method: "GET", path: "/v0/meta/bases" },
    examples: [{ input: {} }],
  },
  {
    name: "get-base-schema",
    effect: "read",
    meta: {
      group: "Bases & Schema",
      summary: "Get all tables, fields, and views in a base.",
      description:
        "Returns the full schema of an Airtable base (`app...`), including table IDs, field types, options, and views.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: {
              type: "string",
              minLength: 1,
              description: "Airtable base ID (e.g. appXXXXXXXXXXXXXX).",
            },
          },
          required: ["baseId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v0/meta/bases/{baseId}/tables" },
    examples: [{ input: { path: { baseId: "appExampleBase123" } } }],
  },
  {
    name: "create-table",
    effect: "write",
    meta: {
      group: "Bases & Schema",
      summary: "Create a new table with fields inside a base.",
      description:
        "Creates a table in the specified Airtable base (`schema.bases:write` scope required).",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
          },
          required: ["baseId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            description: { type: "string" },
            fields: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                properties: {
                  name: { type: "string", minLength: 1 },
                  type: { type: "string", minLength: 1 },
                  description: { type: "string" },
                  options: { type: "object" },
                },
                required: ["name", "type"],
              },
            },
          },
          required: ["name", "fields"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v0/meta/bases/{baseId}/tables" },
    examples: [
      {
        input: {
          path: { baseId: "appExampleBase123" },
          body: {
            name: "Leads",
            fields: [
              { name: "Company", type: "singleLineText" },
              { name: "Website", type: "url" },
            ],
          },
        },
      },
    ],
  },
  {
    name: "create-field",
    effect: "write",
    meta: {
      group: "Bases & Schema",
      summary: "Add a new field (column) to an existing table.",
      description:
        "Creates a new column in the given Airtable table (`schema.bases:write` scope required).",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            type: { type: "string", minLength: 1 },
            description: { type: "string" },
            options: { type: "object" },
          },
          required: ["name", "type"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v0/meta/bases/{baseId}/tables/{tableId}/fields",
    },
    examples: [
      {
        input: {
          path: { baseId: "appExampleBase123", tableId: "tblExampleTable1" },
          body: { name: "Owner Email", type: "email" },
        },
      },
    ],
  },

  // Records
  {
    name: "list-records",
    effect: "read",
    meta: {
      group: "Records",
      summary: "List and filter records in a table.",
      description:
        "Returns up to 100 records per page from a table (`tbl...` or table name). Supports `view`, `filterByFormula`, `maxRecords`, `pageSize`, and `offset` pagination.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            view: {
              type: "string",
              description: "Name or ID of a view in the table.",
            },
            filterByFormula: {
              type: "string",
              description:
                "Airtable formula used to filter records (e.g. `{Status} = 'Active'`).",
            },
            pageSize: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              description: "Records returned per page (1–100, default 100).",
            },
            maxRecords: {
              type: "integer",
              minimum: 1,
              description: "Maximum total records to return.",
            },
            offset: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: OFFSET_PAGINATION,
    request: { method: "GET", path: "/v0/{baseId}/{tableIdOrName}" },
    examples: [
      {
        input: {
          path: { baseId: "appExampleBase123", tableIdOrName: "Leads" },
          query: { pageSize: 20, filterByFormula: "{Status} = 'Qualified'" },
        },
      },
    ],
  },
  {
    name: "get-record",
    effect: "read",
    meta: {
      group: "Records",
      summary: "Retrieve a single record by ID.",
      description:
        "Fetches one Airtable record (`rec...`) and its field values.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
            recordId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName", "recordId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/v0/{baseId}/{tableIdOrName}/{recordId}",
    },
    examples: [
      {
        input: {
          path: {
            baseId: "appExampleBase123",
            tableIdOrName: "Leads",
            recordId: "recExampleRec123",
          },
        },
      },
    ],
  },
  {
    name: "create-records",
    effect: "write",
    meta: {
      group: "Records",
      summary: "Create up to 10 records in a table.",
      description:
        "Inserts 1–10 new records in a single batch (`records: [{ fields: { ... } }]`). Set `typecast: true` to coerce string values into select/date/number fields.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            records: {
              type: "array",
              minItems: 1,
              maxItems: 10,
              items: {
                type: "object",
                properties: { fields: { type: "object" } },
                required: ["fields"],
              },
            },
            typecast: { type: "boolean" },
          },
          required: ["records"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v0/{baseId}/{tableIdOrName}" },
    examples: [
      {
        input: {
          path: { baseId: "appExampleBase123", tableIdOrName: "Leads" },
          body: {
            records: [
              { fields: { Company: "Acme Corp", Status: "Qualified" } },
            ],
            typecast: true,
          },
        },
      },
    ],
  },
  {
    name: "update-records",
    effect: "write",
    meta: {
      group: "Records",
      summary: "Partially update or upsert up to 10 records in a table.",
      description:
        "Updates specified fields on up to 10 records (`PATCH`), leaving unspecified fields unchanged. Pass `performUpsert: { fieldsToMergeOn: [...] }` to upsert by key fields.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            records: {
              type: "array",
              minItems: 1,
              maxItems: 10,
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  fields: { type: "object" },
                },
                required: ["fields"],
              },
            },
            performUpsert: {
              type: "object",
              properties: {
                fieldsToMergeOn: {
                  type: "array",
                  minItems: 1,
                  items: { type: "string" },
                },
              },
              required: ["fieldsToMergeOn"],
            },
            typecast: { type: "boolean" },
          },
          required: ["records"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "PATCH", path: "/v0/{baseId}/{tableIdOrName}" },
    examples: [
      {
        input: {
          path: { baseId: "appExampleBase123", tableIdOrName: "Leads" },
          body: {
            records: [
              { id: "recExampleRec123", fields: { Status: "Contacted" } },
            ],
          },
        },
      },
    ],
  },
  {
    name: "update-record",
    effect: "write",
    meta: {
      group: "Records",
      summary: "Partially update fields on a single record.",
      description:
        "Updates only the supplied fields on one record (`rec...`), preserving all other fields.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
            recordId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName", "recordId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            fields: { type: "object" },
            typecast: { type: "boolean" },
          },
          required: ["fields"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "PATCH",
      path: "/v0/{baseId}/{tableIdOrName}/{recordId}",
    },
    examples: [
      {
        input: {
          path: {
            baseId: "appExampleBase123",
            tableIdOrName: "Leads",
            recordId: "recExampleRec123",
          },
          body: { fields: { Status: "Closed Won" } },
        },
      },
    ],
  },
  {
    name: "delete-record",
    effect: "write",
    meta: {
      group: "Records",
      summary: "Delete a single record by ID.",
      description:
        "Permanently deletes the specified Airtable record (`rec...`).",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
            recordId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName", "recordId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "DELETE",
      path: "/v0/{baseId}/{tableIdOrName}/{recordId}",
    },
    examples: [
      {
        input: {
          path: {
            baseId: "appExampleBase123",
            tableIdOrName: "Leads",
            recordId: "recExampleRec123",
          },
        },
      },
    ],
  },

  // Comments
  {
    name: "list-comments",
    effect: "read",
    meta: {
      group: "Comments",
      summary: "List comments on a record.",
      description:
        "Returns comments attached to the specified Airtable record.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
            recordId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName", "recordId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            pageSize: { type: "integer", minimum: 1, maximum: 100 },
            offset: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: OFFSET_PAGINATION,
    request: {
      method: "GET",
      path: "/v0/{baseId}/{tableIdOrName}/{recordId}/comments",
    },
    examples: [
      {
        input: {
          path: {
            baseId: "appExampleBase123",
            tableIdOrName: "Leads",
            recordId: "recExampleRec123",
          },
        },
      },
    ],
  },
  {
    name: "create-comment",
    effect: "write",
    meta: {
      group: "Comments",
      summary: "Post a comment on a record.",
      description:
        "Adds a comment to an Airtable record (`data.recordComments:write` scope required).",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            baseId: { type: "string", minLength: 1 },
            tableIdOrName: { type: "string", minLength: 1 },
            recordId: { type: "string", minLength: 1 },
          },
          required: ["baseId", "tableIdOrName", "recordId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            text: { type: "string", minLength: 1 },
          },
          required: ["text"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v0/{baseId}/{tableIdOrName}/{recordId}/comments",
    },
    examples: [
      {
        input: {
          path: {
            baseId: "appExampleBase123",
            tableIdOrName: "Leads",
            recordId: "recExampleRec123",
          },
          body: { text: "Followed up with prospect on pricing." },
        },
      },
    ],
  },
];

export const airtable: ProviderDefinition = {
  name: "airtable",
  meta: {
    title: "Airtable",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Airtable bases: list bases and schemas, query and filter records, batch create or upsert rows, and post record comments.",
    homepage: "https://airtable.com",
    documentation: "https://airtable.com/developers/web/api/introduction",
    ask: [
      {
        say: "List all Airtable bases we have connected and inspect the schema of the CRM base.",
        operation: "list-bases",
      },
      {
        say: "Find all qualified leads in our Leads table and summarize their owners.",
        operation: "list-records",
      },
      {
        say: "Upsert these three newly enriched accounts into the Leads table.",
        operation: "update-records",
      },
    ],
    limits: [
      "Airtable enforces 5 requests per second per base; batch writes accept up to 10 records per call.",
      "Scope the Personal Access Token only to the specific bases and permissions (`data.records:read`, `data.records:write`, `schema.bases:read`) the agent needs.",
      "Webhook creation (which returns a shared MAC secret) is excluded so credentials never enter call logs.",
    ],
    keySource: {
      url: "https://airtable.com/create/tokens",
      steps: [
        "Open Airtable Builder Hub → Personal access tokens and click Create new token.",
        "Grant only the scopes needed (such as `data.records:read`, `data.records:write`, `schema.bases:read`) and choose the allowed bases.",
        "Copy the token (`pat...`) and save it in your Duang team vault.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "airtable",
      authorizeUrl: "https://airtable.com/oauth2/v1/authorize",
      tokenUrl: "https://airtable.com/oauth2/v1/token",
      scopes: [
        "data.records:read",
        "data.records:write",
        "data.recordComments:read",
        "data.recordComments:write",
        "schema.bases:read",
        "schema.bases:write",
        "user.email:read",
      ],
      pkce: true,
      clientAuth: "basic",
      tokenFormat: "form",
      allowApiKey: true,
      account: {
        url: "https://api.airtable.com/v0/meta/whoami",
        subject: (account) => at(account, "id"),
        label: (account) => at(account, "email") ?? at(account, "id"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations,
};
