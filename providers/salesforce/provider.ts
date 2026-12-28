import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Salesforce REST API (v62.0): a team's Salesforce CRM org connected via OAuth 2.0 Client
// Credentials Flow (`POST https://{domain}.my.salesforce.com/services/oauth2/token`) using an
// External Client App or Connected App's Consumer Key and Consumer Secret, automatically cached
// and renewed by the vault. Uses generic sObject paths so every standard object (Account, Contact,
// Lead, Opportunity, Case, Task) and custom `__c` object works with zero route ambiguity. Excludes
// permanent record deletion and org credential/permission mutation endpoints.

function extractSalesforceToken(
  body: Json,
  status: number,
): TokenExchangeAnswer {
  if (status === 401 || status === 403) return { kind: "refused" };
  const accessToken = at(body, "access_token");
  const expiresIn = at(body, "expires_in");
  if (typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      // Salesforce client_credentials responses omit `expires_in`; refresh hourly and also on 401.
      expiresIn:
        typeof expiresIn === "number" &&
        Number.isFinite(expiresIn) &&
        expiresIn > 0
          ? expiresIn
          : 3600,
    };
  }
  const error = at(body, "error");
  if (
    status === 400 &&
    (error === "invalid_client" ||
      error === "invalid_client_id" ||
      error === "invalid_grant" ||
      error === "unauthorized_client" ||
      error === "unsupported_grant_type")
  ) {
    return { kind: "refused" };
  }
  return { kind: "unavailable" };
}

const API = "/services/data/v62.0";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const operations: readonly OperationDefinition[] = [
  // ── Query & Search ────────────────────────────────────────────────────
  {
    name: "soql-query",
    meta: {
      group: "Query",
      summary:
        "Run a SOQL query against Salesforce standard or custom objects.",
      description:
        "Executes a SOQL SELECT statement (`q`) across Accounts, Contacts, Leads, Opportunities, Cases, Tasks, or custom `__c` objects. If `done` is `false`, fetch subsequent pages with `soql-query-more`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["q"],
          properties: {
            q: { type: "string", minLength: 1 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/query` },
    examples: [
      {
        input: {
          query: {
            q: "SELECT Id, Name, StageName, Amount, CloseDate FROM Opportunity WHERE IsClosed = false ORDER BY CloseDate ASC LIMIT 25",
          },
        },
      },
    ],
  },
  {
    name: "soql-query-more",
    meta: {
      group: "Query",
      summary: "Fetch the next batch of rows from a SOQL query locator.",
      description:
        "Retrieves the next page of records using the locator token at the end of `nextRecordsUrl` returned by `soql-query`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["locator"],
          properties: { locator: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/query/{locator}` },
    examples: [{ input: { path: { locator: "01gRO0000016abcYAA-2000" } } }],
  },
  {
    name: "sosl-search",
    meta: {
      group: "Query",
      summary:
        "Run a SOSL full-text search across multiple Salesforce objects.",
      description:
        "Executes a parameterized SOSL search (`q`, for example `FIND {Acme} IN ALL FIELDS RETURNING Account(Id, Name), Contact(Id, Name, Email)`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["q"],
          properties: {
            q: { type: "string", minLength: 1 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/search` },
    examples: [
      {
        input: {
          query: {
            q: "FIND {Acme} IN NAME FIELDS RETURNING Account(Id, Name), Contact(Id, Name, Email)",
          },
        },
      },
    ],
  },

  // ── Metadata & Limits ─────────────────────────────────────────────────
  {
    name: "list-sobjects",
    meta: {
      group: "Metadata",
      summary: "List all standard and custom sObjects in the Salesforce org.",
      description:
        "Returns available sObject API names, labels, key prefixes, and create/update/query capabilities.",
    },
    effect: "read",
    request: { method: "GET", path: `${API}/sobjects` },
    examples: [{ input: {} }],
  },
  {
    name: "describe-sobject",
    meta: {
      group: "Metadata",
      summary: "Inspect fields, picklists, and relationships of an sObject.",
      description:
        "Returns full field metadata (API names, types, picklist values, required flags, and reference targets) for any standard or custom sObject such as `Opportunity`, `Account`, `Lead`, `Case`, or `Custom__c`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["sobject"],
          properties: { sobject: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/sobjects/{sobject}/describe` },
    examples: [{ input: { path: { sobject: "Opportunity" } } }],
  },
  {
    name: "get-limits",
    meta: {
      group: "Metadata",
      summary: "Check Salesforce org API request and storage limits.",
      description:
        "Returns daily API request consumption, remaining quota, and org data/file storage limits.",
    },
    effect: "read",
    request: { method: "GET", path: `${API}/limits` },
    examples: [{ input: {} }],
  },

  // ── Records (Standard & Custom sObjects) ──────────────────────────────
  {
    name: "get-record",
    meta: {
      group: "Records",
      summary: "Retrieve any Salesforce standard or custom record by ID.",
      description:
        "Fetches one record by sObject API name (`Account`, `Contact`, `Lead`, `Opportunity`, `Case`, `Task`, or custom `__c`) and 15/18-character record ID. Pass comma-separated `fields` to limit returned columns.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["sobject", "id"],
          properties: {
            sobject: { type: "string", minLength: 1 },
            id: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/sobjects/{sobject}/{id}` },
    examples: [
      {
        input: {
          path: { sobject: "Account", id: "001Dn00000Example1" },
          query: { fields: "Id,Name,Industry,Website,OwnerId" },
        },
      },
    ],
  },
  {
    name: "create-record",
    meta: {
      group: "Records",
      summary: "Create a record on any Salesforce standard or custom object.",
      description:
        "Inserts a new record into the specified sObject (`Account`, `Contact`, `Lead`, `Opportunity`, `Case`, `Task`, or custom `__c`) using field API names from `describe-sobject`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["sobject"],
          properties: { sobject: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: { type: "object" },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: `${API}/sobjects/{sobject}` },
    examples: [
      {
        input: {
          path: { sobject: "Lead" },
          body: {
            FirstName: "Grace",
            LastName: "Hopper",
            Company: "Acme Cloud",
            Email: "grace@acme.example",
            LeadSource: "Web",
          },
        },
      },
    ],
  },
  {
    name: "update-record",
    meta: {
      group: "Records",
      summary: "Patch fields on any Salesforce standard or custom record.",
      description:
        "Updates specified fields on an existing Salesforce record by sObject API name and ID (returns HTTP 204 No Content on success).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["sobject", "id"],
          properties: {
            sobject: { type: "string", minLength: 1 },
            id: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        body: { type: "object" },
      },
      additionalProperties: false,
    },
    request: { method: "PATCH", path: `${API}/sobjects/{sobject}/{id}` },
    examples: [
      {
        input: {
          path: { sobject: "Opportunity", id: "006Dn00000Example1" },
          body: {
            StageName: "Proposal/Price Quote",
            NextStep: "Security review",
          },
        },
      },
    ],
  },
  {
    name: "upsert-record-by-external-id",
    meta: {
      group: "Records",
      summary: "Upsert a Salesforce record using an External ID field.",
      description:
        "Creates or updates a record identified by a custom External ID field (`externalIdField`, such as `External_Id__c`) and value (`externalId`), preventing duplicates during CRM syncs.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["sobject", "externalIdField", "externalId"],
          properties: {
            sobject: { type: "string", minLength: 1 },
            externalIdField: { type: "string", minLength: 1 },
            externalId: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        body: { type: "object" },
      },
      additionalProperties: false,
    },
    request: {
      method: "PATCH",
      path: `${API}/sobjects/{sobject}/{externalIdField}/{externalId}`,
    },
    examples: [
      {
        input: {
          path: {
            sobject: "Account",
            externalIdField: "External_Id__c",
            externalId: "acct_1042",
          },
          body: { Name: "Acme Cloud Inc.", Industry: "Software" },
        },
      },
    ],
  },

  // ── Views & Activity ──────────────────────────────────────────────────
  {
    name: "list-listviews",
    meta: {
      group: "Views",
      summary: "List saved List Views for a Salesforce object.",
      description:
        "Returns configured list views (such as `AllOpenLeads`, `ClosingThisMonth`, or custom team queues) for an sObject.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["sobject"],
          properties: { sobject: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/sobjects/{sobject}/listviews` },
    examples: [{ input: { path: { sobject: "Opportunity" } } }],
  },
  {
    name: "list-recent-records",
    meta: {
      group: "Views",
      summary:
        "List records recently viewed or modified by the connected user.",
      description:
        "Returns the most recently accessed Salesforce records across objects with IDs, names, and sObject types.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 200 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/recent` },
    examples: [{ input: { query: { limit: 20 } } }],
  },
];

export const salesforce: ProviderDefinition = {
  name: "salesforce",
  meta: {
    title: "Salesforce",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's Salesforce CRM: SOQL/SOSL search, object schemas, accounts, leads, opportunities, tasks and cases.",
    homepage: "https://www.salesforce.com",
    documentation:
      "https://developer.salesforce.com/docs/atlas.en-us.api_rest.meta/api_rest",
    ask: [
      {
        say: "List open Salesforce opportunities closing this quarter.",
        operation: "soql-query",
      },
      {
        say: "Inspect the custom fields on our Salesforce Opportunity object.",
        operation: "describe-sobject",
      },
      {
        say: "Create a new Lead or log a Task on an Opportunity in Salesforce.",
        operation: "create-record",
      },
    ],
    limits: [
      "Enter only your My Domain prefix for `domain` (for example `acme` for `acme.my.salesforce.com`, without `.my.salesforce.com` or `https://`).",
      "Assign a dedicated least-privilege Run As integration user to your External Client App or Connected App; record deletion and org permission mutation endpoints are excluded.",
      "Salesforce counts each REST call against your org's rolling 24-hour API request quota (check `get-limits` before large syncs).",
    ],
    keySource: {
      url: "https://help.salesforce.com/s/articleView?id=sf.remoteaccess_oauth_client_credentials_flow.htm",
      steps: [
        "Find your My Domain prefix in Salesforce Setup → Company Settings → My Domain (the label before `.my.salesforce.com`).",
        "In Setup → External Client Apps (or App Manager), enable OAuth Client Credentials Flow, assign a least-privilege Run As user, and copy Consumer Key and Consumer Secret.",
        "Save `domain`, Consumer Key, and Consumer Secret here; Duang exchanges and renews Bearer access tokens automatically.",
      ],
    },
  },
  hosts: ["https://my.salesforce.com"],
  auth: {
    fields: [
      { name: "domain", label: "My Domain prefix", placeholder: "acme" },
      { name: "clientId", secret: false, label: "Consumer Key (Client ID)" },
      {
        name: "clientSecret",
        secret: true,
        label: "Consumer Secret (Client Secret)",
      },
    ],
    tokenExchange: {
      url: "https://my.salesforce.com/services/oauth2/token",
      hostPrefix: "{domain}",
      method: "POST",
      format: "form",
      body: {
        grant_type: "client_credentials",
        client_id: "{clientId}",
        client_secret: "{clientSecret}",
      },
      extract: extractSalesforceToken,
    },
    inject: [
      { in: "host", value: "{domain}" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations,
};
