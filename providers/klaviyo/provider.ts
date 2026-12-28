import {
  at,
  type InputSchema,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Klaviyo: a team's Klaviyo email & SMS marketing account — profiles, lists, segments, campaigns,
// flows, metrics, events, and templates — through Klaviyo's JSON:API REST endpoints using a team's
// own Private API Key (`pk_...`) scoped to the resources the agent needs.
//
// Klaviyo requires the `revision` header on every request (`2024-10-15`) and authenticates with
// `Authorization: Klaviyo-API-Key {key}`. HTTP 401 is read as `credential_refused` by default;
// HTTP 403 indicates insufficient key scopes (`provider_rejected`).

const ORIGIN = "https://a.klaviyo.com";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const CURSOR_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const nextUrl = at(response.body, "links", "next");
    if (typeof nextUrl !== "string" || nextUrl.length === 0) return null;
    try {
      const cursor = new URL(nextUrl).searchParams.get("page[cursor]");
      if (cursor === null || cursor.length === 0) return null;
      return { query: { ...input.query, "page[cursor]": cursor } };
    } catch {
      return null;
    }
  },
};

const listQuery = (extra: Record<string, object> = {}): InputSchema => ({
  type: "object",
  properties: {
    query: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          description:
            'Klaviyo filter expression (e.g. `equals(email,"alice@acme.example")`).',
        },
        sort: {
          type: "string",
          description: "Sort field (prefix with `-` for descending).",
        },
        "page[cursor]": {
          type: "string",
          description: "Cursor token from `links.next` for pagination.",
        },
        "page[size]": {
          type: "integer",
          minimum: 1,
          maximum: 100,
        },
        ...extra,
      },
    },
  },
  additionalProperties: false,
});

const byId = (description: string): InputSchema => ({
  type: "object",
  properties: {
    path: {
      type: "object",
      properties: {
        id: { type: "string", minLength: 1, description },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  required: ["path"],
  additionalProperties: false,
});

const operations: OperationDefinition[] = [
  // Profiles
  {
    name: "list-profiles",
    effect: "read",
    meta: {
      group: "Profiles",
      summary: "List or filter customer profiles.",
      description:
        'Returns Klaviyo profiles. Pass `filter` such as `equals(email,"alice@acme.example")` to look up a specific subscriber.',
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/profiles" },
    examples: [{ input: { query: { "page[size]": 20 } } }],
  },
  {
    name: "get-profile",
    effect: "read",
    meta: {
      group: "Profiles",
      summary: "Retrieve a customer profile by ID.",
      description:
        "Fetches full profile attributes, custom properties, and subscription status for one Klaviyo profile ID.",
    },
    input: byId("Klaviyo profile ID."),
    request: { method: "GET", path: "/api/profiles/{id}" },
    examples: [{ input: { path: { id: "01EXAMPLEPROFILEID00000000" } } }],
  },
  {
    name: "create-profile",
    effect: "write",
    meta: {
      group: "Profiles",
      summary: "Create a new customer profile.",
      description:
        'Creates a Klaviyo profile using a JSON:API payload (`data: { type: "profile", attributes: { email, first_name, last_name, properties } }`).',
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            data: {
              type: "object",
              properties: {
                type: { const: "profile" },
                attributes: { type: "object" },
              },
              required: ["type", "attributes"],
            },
          },
          required: ["data"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/api/profiles" },
    examples: [
      {
        input: {
          body: {
            data: {
              type: "profile",
              attributes: {
                email: "alice@acme.example",
                first_name: "Alice",
                last_name: "Chen",
              },
            },
          },
        },
      },
    ],
  },
  {
    name: "update-profile",
    effect: "write",
    meta: {
      group: "Profiles",
      summary: "Update attributes or custom properties on a profile.",
      description:
        "Partially updates an existing Klaviyo profile via JSON:API `PATCH`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { id: { type: "string", minLength: 1 } },
          required: ["id"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            data: {
              type: "object",
              properties: {
                type: { const: "profile" },
                id: { type: "string", minLength: 1 },
                attributes: { type: "object" },
              },
              required: ["type", "id", "attributes"],
            },
          },
          required: ["data"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "PATCH", path: "/api/profiles/{id}" },
    examples: [
      {
        input: {
          path: { id: "01EXAMPLEPROFILEID00000000" },
          body: {
            data: {
              type: "profile",
              id: "01EXAMPLEPROFILEID00000000",
              attributes: { properties: { tier: "vip" } },
            },
          },
        },
      },
    ],
  },

  // Lists & Segments
  {
    name: "list-lists",
    effect: "read",
    meta: {
      group: "Lists & Segments",
      summary: "List all subscriber lists in the account.",
      description:
        "Returns Klaviyo lists with their IDs, names, and opt-in settings.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/lists" },
    examples: [{ input: {} }],
  },
  {
    name: "get-list-profiles",
    effect: "read",
    meta: {
      group: "Lists & Segments",
      summary: "List profiles belonging to a specific list.",
      description:
        "Returns paginated profiles subscribed to the specified Klaviyo list.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { id: { type: "string", minLength: 1 } },
          required: ["id"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            "page[cursor]": { type: "string" },
            "page[size]": { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/lists/{id}/profiles" },
    examples: [{ input: { path: { id: "ListId123" } } }],
  },
  {
    name: "add-profiles-to-list",
    effect: "write",
    meta: {
      group: "Lists & Segments",
      summary: "Add one or more profiles to a list.",
      description:
        'Adds existing profile IDs to a Klaviyo list (`data: [{ type: "profile", id: "..." }]`).',
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { id: { type: "string", minLength: 1 } },
          required: ["id"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            data: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                properties: {
                  type: { const: "profile" },
                  id: { type: "string", minLength: 1 },
                },
                required: ["type", "id"],
              },
            },
          },
          required: ["data"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/api/lists/{id}/relationships/profiles",
    },
    examples: [
      {
        input: {
          path: { id: "ListId123" },
          body: {
            data: [{ type: "profile", id: "01EXAMPLEPROFILEID00000000" }],
          },
        },
      },
    ],
  },
  {
    name: "list-segments",
    effect: "read",
    meta: {
      group: "Lists & Segments",
      summary: "List all dynamic segments in the account.",
      description:
        "Returns Klaviyo segments with their IDs, names, and status.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/segments" },
    examples: [{ input: {} }],
  },
  {
    name: "get-segment-profiles",
    effect: "read",
    meta: {
      group: "Lists & Segments",
      summary: "List profiles currently matching a segment.",
      description:
        "Returns paginated profiles inside the specified Klaviyo segment.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { id: { type: "string", minLength: 1 } },
          required: ["id"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            "page[cursor]": { type: "string" },
            "page[size]": { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/segments/{id}/profiles" },
    examples: [{ input: { path: { id: "SegId123" } } }],
  },

  // Campaigns
  {
    name: "list-campaigns",
    effect: "read",
    meta: {
      group: "Campaigns",
      summary: "List email or SMS campaigns.",
      description:
        "Returns Klaviyo campaigns. Klaviyo requires a channel filter such as `equals(messages.channel,'email')` or `equals(messages.channel,'sms')`.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/campaigns" },
    examples: [
      {
        input: {
          query: { filter: "equals(messages.channel,'email')" },
        },
      },
    ],
  },
  {
    name: "get-campaign",
    effect: "read",
    meta: {
      group: "Campaigns",
      summary: "Retrieve a campaign by ID.",
      description:
        "Fetches campaign metadata, audience targeting, send schedule, and status.",
    },
    input: byId("Klaviyo campaign ID."),
    request: { method: "GET", path: "/api/campaigns/{id}" },
    examples: [{ input: { path: { id: "01EXAMPLECAMPAIGN000000000" } } }],
  },

  // Flows
  {
    name: "list-flows",
    effect: "read",
    meta: {
      group: "Flows",
      summary: "List automated email/SMS flows.",
      description:
        "Lists Klaviyo automation flows with their status (`draft`, `manual`, `live`) and trigger type.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/flows" },
    examples: [{ input: {} }],
  },
  {
    name: "get-flow",
    effect: "read",
    meta: {
      group: "Flows",
      summary: "Retrieve a flow by ID.",
      description:
        "Fetches details and current status of a single Klaviyo flow.",
    },
    input: byId("Klaviyo flow ID."),
    request: { method: "GET", path: "/api/flows/{id}" },
    examples: [{ input: { path: { id: "FlowId123" } } }],
  },
  {
    name: "update-flow-status",
    effect: "write",
    meta: {
      group: "Flows",
      summary: "Change the status of a flow (draft, manual, or live).",
      description:
        "Updates a Klaviyo flow's status (`draft`, `manual`, or `live`) to pause or activate automated messaging.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { id: { type: "string", minLength: 1 } },
          required: ["id"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            data: {
              type: "object",
              properties: {
                type: { const: "flow" },
                id: { type: "string", minLength: 1 },
                attributes: {
                  type: "object",
                  properties: {
                    status: {
                      type: "string",
                      enum: ["draft", "manual", "live"],
                    },
                  },
                  required: ["status"],
                },
              },
              required: ["type", "id", "attributes"],
            },
          },
          required: ["data"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "PATCH", path: "/api/flows/{id}" },
    examples: [
      {
        input: {
          path: { id: "FlowId123" },
          body: {
            data: {
              type: "flow",
              id: "FlowId123",
              attributes: { status: "manual" },
            },
          },
        },
      },
    ],
  },

  // Metrics & Events
  {
    name: "list-metrics",
    effect: "read",
    meta: {
      group: "Metrics & Events",
      summary: "List tracked event metrics in Klaviyo.",
      description:
        "Returns all event metrics (such as Placed Order, Active on Site, Opened Email) with their IDs.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/metrics" },
    examples: [{ input: {} }],
  },
  {
    name: "list-events",
    effect: "read",
    meta: {
      group: "Metrics & Events",
      summary: "List customer events, filterable by metric or profile.",
      description:
        "Returns customer timeline events in reverse chronological order. Filter by `metric_id`, `profile_id`, or `datetime`.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/events" },
    examples: [{ input: { query: { sort: "-datetime" } } }],
  },
  {
    name: "create-event",
    effect: "write",
    meta: {
      group: "Metrics & Events",
      summary: "Track a custom customer event in Klaviyo.",
      description:
        "Records a server-side event for a profile and metric (e.g. `Placed Order` or `Subscription Upgraded`) to trigger flows or segmentation.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            data: {
              type: "object",
              properties: {
                type: { const: "event" },
                attributes: {
                  type: "object",
                  properties: {
                    properties: { type: "object" },
                    metric: { type: "object" },
                    profile: { type: "object" },
                    value: { type: "number" },
                    time: { type: "string" },
                  },
                  required: ["metric", "profile"],
                },
              },
              required: ["type", "attributes"],
            },
          },
          required: ["data"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/api/events" },
    examples: [
      {
        input: {
          body: {
            data: {
              type: "event",
              attributes: {
                metric: {
                  data: {
                    type: "metric",
                    attributes: { name: "Trial Activated" },
                  },
                },
                profile: {
                  data: {
                    type: "profile",
                    attributes: { email: "alice@acme.example" },
                  },
                },
                properties: { plan: "pro" },
              },
            },
          },
        },
      },
    ],
  },

  // Templates
  {
    name: "list-templates",
    effect: "read",
    meta: {
      group: "Templates",
      summary: "List email templates in the account.",
      description:
        "Returns saved Klaviyo email templates with names and timestamps.",
    },
    input: listQuery(),
    pagination: CURSOR_PAGINATION,
    request: { method: "GET", path: "/api/templates" },
    examples: [{ input: {} }],
  },
];

export const klaviyo: ProviderDefinition = {
  name: "klaviyo",
  meta: {
    title: "Klaviyo",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Klaviyo marketing account: profiles, lists, segments, email and SMS campaigns, automation flows, metrics, events and templates.",
    homepage: "https://www.klaviyo.com",
    documentation: "https://developers.klaviyo.com/en/reference/api_overview",
    ask: [
      {
        say: "List our active email campaigns and automation flows in Klaviyo.",
        operation: "list-flows",
      },
      {
        say: "Look up the Klaviyo profile for alice@acme.example and check recent events.",
        operation: "list-profiles",
      },
      {
        say: "Track a Trial Activated event for alice@acme.example to trigger onboarding.",
        operation: "create-event",
      },
    ],
    limits: [
      "Updating flow status to `live` or posting events can trigger real customer emails and SMS messages.",
      "Create a scoped Klaviyo Private API Key with Read-Only or Full Access limited to the specific resources the agent needs.",
      "Every request sends the Klaviyo API revision header (`2024-10-15`).",
    ],
    keySource: {
      url: "https://www.klaviyo.com/settings/account/api-keys",
      steps: [
        "Open Klaviyo Settings → API keys and click Create Private API Key.",
        "Choose Custom Key and grant only the scopes needed (such as Profiles, Lists, Segments, Campaigns, Flows, Metrics, Events).",
        "Copy the key (`pk_...`) and save it in your Duang team vault.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: {
    Accept: "application/vnd.api+json",
    revision: "2024-10-15",
  },
  auth: {
    inject: [
      {
        in: "header",
        name: "Authorization",
        value: "Klaviyo-API-Key {key}",
      },
    ],
  },
  failure,
  operations,
};
