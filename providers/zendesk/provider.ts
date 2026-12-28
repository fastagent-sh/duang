import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Zendesk Support API v2: a team's Zendesk helpdesk connected via agent email, API token
// (`Basic {email}/token:{apiToken}`), and subdomain (`subdomain`, the label before `.zendesk.com`).
// Excludes permanent ticket/user deletion and admin API token/OAuth client management endpoints.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

// Zendesk cursor pagination uses `meta.has_more` + `meta.after_cursor` with `page[after]`.
const CURSOR_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const hasMore = at(response.body, "meta", "has_more");
    const after = at(response.body, "meta", "after_cursor");
    if (hasMore !== true || typeof after !== "string" || after === "")
      return null;
    return {
      query: { ...input.query, "page[after]": after },
    };
  },
};

const CURSOR_QUERY = {
  type: "object",
  properties: {
    "page[size]": { type: "integer", minimum: 1, maximum: 100 },
    "page[after]": { type: "string" },
    sort: { type: "string" },
  },
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Tickets ───────────────────────────────────────────────────────────
  {
    name: "list-tickets",
    meta: {
      group: "Tickets",
      summary: "List Zendesk support tickets with cursor pagination.",
      description:
        "Returns support tickets in the Zendesk account. Use `page[size]` (1–100) and `page[after]` for cursor pagination, or `search` to filter by status, assignee, or tag.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: CURSOR_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/tickets.json" },
    pagination: CURSOR_PAGINATION,
    examples: [{ input: { query: { "page[size]": 25 } } }],
  },
  {
    name: "get-ticket",
    meta: {
      group: "Tickets",
      summary: "Get full metadata, tags, and custom fields for a ticket.",
      description:
        "Retrieves one Zendesk ticket by numeric `ticket_id`, including subject, description, status, priority, requester, assignee, tags, and custom fields.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["ticket_id"],
          properties: { ticket_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { include: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/tickets/{ticket_id}.json" },
    examples: [{ input: { path: { ticket_id: "12345" } } }],
  },
  {
    name: "list-ticket-comments",
    meta: {
      group: "Tickets",
      summary: "Read all public replies and internal notes on a ticket.",
      description:
        "Returns the chronological thread of customer messages, agent replies, and private internal notes on one Zendesk ticket.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["ticket_id"],
          properties: { ticket_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: CURSOR_QUERY,
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/tickets/{ticket_id}/comments.json",
    },
    pagination: CURSOR_PAGINATION,
    examples: [
      { input: { path: { ticket_id: "12345" }, query: { "page[size]": 50 } } },
    ],
  },
  {
    name: "create-ticket",
    meta: {
      group: "Tickets",
      summary: "Create a new Zendesk support ticket.",
      description:
        "Creates a ticket with subject, initial comment body (set `public: false` for an internal ticket), priority, type, tags, and optional requester/assignee.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["ticket"],
          properties: {
            ticket: {
              type: "object",
              required: ["comment"],
              properties: {
                subject: { type: "string" },
                comment: {
                  type: "object",
                  required: ["body"],
                  properties: {
                    body: { type: "string", minLength: 1 },
                    public: { type: "boolean" },
                  },
                },
                priority: {
                  type: "string",
                  enum: ["low", "normal", "high", "urgent"],
                },
                status: {
                  type: "string",
                  enum: ["new", "open", "pending", "hold", "solved"],
                },
                type: {
                  type: "string",
                  enum: ["problem", "incident", "question", "task"],
                },
                requester_id: { type: "integer" },
                assignee_id: { type: "integer" },
                group_id: { type: "integer" },
                tags: { type: "array", items: { type: "string" } },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/api/v2/tickets.json" },
    examples: [
      {
        input: {
          body: {
            ticket: {
              subject: "Webhook delivery timeout in eu-west",
              comment: {
                body: "Customer reported 504 errors on order webhooks since 09:00 UTC.",
                public: false,
              },
              priority: "high",
              tags: ["webhooks", "eu-west"],
            },
          },
        },
      },
    ],
  },
  {
    name: "update-ticket",
    meta: {
      group: "Tickets",
      summary: "Add an internal note or public reply and update ticket fields.",
      description:
        "Updates status, priority, assignee, group, or tags on a Zendesk ticket and optionally posts a comment. Pass `comment: { body, public: false }` for an internal agent note or `public: true` to email the customer.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["ticket_id"],
          properties: { ticket_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["ticket"],
          properties: {
            ticket: {
              type: "object",
              properties: {
                status: {
                  type: "string",
                  enum: ["new", "open", "pending", "hold", "solved"],
                },
                priority: {
                  type: "string",
                  enum: ["low", "normal", "high", "urgent"],
                },
                assignee_id: { type: "integer" },
                group_id: { type: "integer" },
                tags: { type: "array", items: { type: "string" } },
                comment: {
                  type: "object",
                  required: ["body"],
                  properties: {
                    body: { type: "string", minLength: 1 },
                    public: { type: "boolean" },
                  },
                },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "PUT", path: "/api/v2/tickets/{ticket_id}.json" },
    examples: [
      {
        input: {
          path: { ticket_id: "12345" },
          body: {
            ticket: {
              status: "pending",
              comment: {
                body: "Escalated to billing engineering; awaiting confirmation.",
                public: false,
              },
            },
          },
        },
      },
    ],
  },
  {
    name: "get-ticket-metrics",
    meta: {
      group: "Tickets",
      summary:
        "Get SLA timings, reply counts, and resolution metrics for a ticket.",
      description:
        "Returns first reply time, full resolution time, requester wait time, reopens, and reply count for one ticket.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["ticket_id"],
          properties: { ticket_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/tickets/{ticket_id}/metrics.json",
    },
    examples: [{ input: { path: { ticket_id: "12345" } } }],
  },

  // ── Search ────────────────────────────────────────────────────────────
  {
    name: "search",
    meta: {
      group: "Search",
      summary: "Search Zendesk tickets, users, and organizations.",
      description:
        "Runs a Zendesk search query (for example `type:ticket status:open priority:urgent`, `type:ticket tags:billing`, or `type:user email:ada@example.com`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["query"],
          properties: {
            query: { type: "string", minLength: 1 },
            sort_by: {
              type: "string",
              enum: [
                "updated_at",
                "created_at",
                "priority",
                "status",
                "ticket_type",
              ],
            },
            sort_order: { type: "string", enum: ["asc", "desc"] },
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/search.json" },
    examples: [
      {
        input: {
          query: {
            query: "type:ticket status:open priority:urgent",
            sort_by: "updated_at",
            sort_order: "desc",
          },
        },
      },
    ],
  },
  {
    name: "search-count",
    meta: {
      group: "Search",
      summary: "Count Zendesk tickets, users, or orgs matching a search query.",
      description:
        "Returns the integer match count for a Zendesk search query without transferring full records.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["query"],
          properties: {
            query: { type: "string", minLength: 1 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/search/count.json" },
    examples: [{ input: { query: { query: "type:ticket status:open" } } }],
  },

  // ── Views & Queues ────────────────────────────────────────────────────
  {
    name: "list-views",
    meta: {
      group: "Views",
      summary: "List active Zendesk ticket views and support queues.",
      description:
        "Returns active views configured in Zendesk Support so agents can inspect team queues.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: CURSOR_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/views/active.json" },
    pagination: CURSOR_PAGINATION,
    examples: [{ input: { query: { "page[size]": 25 } } }],
  },
  {
    name: "list-view-tickets",
    meta: {
      group: "Views",
      summary: "List tickets inside a specific Zendesk view.",
      description: "Returns tickets currently matching one Zendesk `view_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["view_id"],
          properties: { view_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: CURSOR_QUERY,
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/views/{view_id}/tickets.json" },
    pagination: CURSOR_PAGINATION,
    examples: [
      {
        input: {
          path: { view_id: "360001234567" },
          query: { "page[size]": 25 },
        },
      },
    ],
  },
  {
    name: "get-view-count",
    meta: {
      group: "Views",
      summary: "Get the ticket backlog count for a Zendesk view.",
      description:
        "Returns the current ticket count for one Zendesk `view_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["view_id"],
          properties: { view_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/views/{view_id}/count.json" },
    examples: [{ input: { path: { view_id: "360001234567" } } }],
  },

  // ── Users & Organizations ─────────────────────────────────────────────
  {
    name: "search-users",
    meta: {
      group: "Users",
      summary:
        "Find Zendesk end-users or agents by email, name, or external ID.",
      description:
        "Searches Zendesk users by query string (`query`, such as an email address or name) or `external_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            query: { type: "string" },
            external_id: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/users/search.json" },
    examples: [{ input: { query: { query: "ada@example.com" } } }],
  },
  {
    name: "get-user",
    meta: {
      group: "Users",
      summary: "Get a Zendesk user profile by ID.",
      description:
        "Retrieves one Zendesk end-user or support agent including email, role, organization_id, tags, and locale.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["user_id"],
          properties: { user_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/users/{user_id}.json" },
    examples: [{ input: { path: { user_id: "389012345678" } } }],
  },
  {
    name: "list-organizations",
    meta: {
      group: "Users",
      summary: "List customer organizations in Zendesk.",
      description:
        "Returns customer organizations with domains, tags, group routing, and custom organization fields.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: CURSOR_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/organizations.json" },
    pagination: CURSOR_PAGINATION,
    examples: [{ input: { query: { "page[size]": 25 } } }],
  },
  {
    name: "get-organization",
    meta: {
      group: "Users",
      summary: "Get details for a single Zendesk customer organization.",
      description:
        "Retrieves one customer organization by `organization_id` including domain names, tags, and custom fields.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["organization_id"],
          properties: { organization_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/v2/organizations/{organization_id}.json",
    },
    examples: [{ input: { path: { organization_id: "360098765432" } } }],
  },

  // ── Groups ────────────────────────────────────────────────────────────
  {
    name: "list-groups",
    meta: {
      group: "Groups",
      summary: "List Zendesk support agent groups for ticket routing.",
      description:
        "Returns support groups (such as Billing, Tier 2, or Enterprise) and their IDs for ticket assignment.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { query: CURSOR_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/v2/groups.json" },
    pagination: CURSOR_PAGINATION,
    examples: [{ input: { query: { "page[size]": 25 } } }],
  },
];

export const zendesk: ProviderDefinition = {
  name: "zendesk",
  meta: {
    title: "Zendesk",
    topics: ["support"],
    kind: "app",
    logo,
    summary:
      "A team's Zendesk Support helpdesk: search and triage tickets, post notes or replies, inspect queues, SLA metrics and customers.",
    homepage: "https://www.zendesk.com",
    documentation:
      "https://developer.zendesk.com/api-reference/ticketing/introduction",
    ask: [
      {
        say: "Find urgent open Zendesk tickets updated in the last 24 hours.",
        operation: "search",
      },
      {
        say: "Read the full conversation thread and SLA metrics on ticket 12345.",
        operation: "list-ticket-comments",
      },
      {
        say: "Add an internal triage note to Zendesk ticket 12345.",
        operation: "update-ticket",
      },
    ],
    limits: [
      "Enter only your Zendesk subdomain for `subdomain` (for example `acme` for `acme.zendesk.com`, without `.zendesk.com` or `https://`).",
      "Posting a ticket comment with `public: true` emails the customer immediately; use `public: false` for internal triage notes.",
      "Permanent ticket/user deletion and admin API token/OAuth endpoints are intentionally excluded.",
    ],
    keySource: {
      url: "https://support.zendesk.com/hc/en-us/articles/4408889192858",
      steps: [
        "Open Zendesk Admin Center → Apps and integrations → APIs → Zendesk API and enable Token access.",
        "Click Add API token, describe the integration (e.g. `duang-agent`), and copy the generated token.",
        "Save `subdomain` (before `.zendesk.com`), the agent `email`, and `apiToken` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://zendesk.com"],
  auth: {
    fields: [
      { name: "subdomain", label: "Subdomain", placeholder: "acme" },
      {
        name: "email",
        label: "Agent email",
        secret: false,
        placeholder: "agent@company.example",
      },
      { name: "apiToken", label: "API token" },
    ],
    inject: [
      { in: "host", value: "{subdomain}" },
      { in: "basic", username: "{email}/token", password: "{apiToken}" },
    ],
  },
  failure,
  operations,
};
