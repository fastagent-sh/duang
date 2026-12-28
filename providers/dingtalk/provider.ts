import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// DingTalk Open Platform v1.0 API (`api.dingtalk.com`): connected via a team's enterprise internal
// app (`appKey` + `appSecret`), which the vault automatically exchanges via
// `POST /v1.0/oauth2/accessToken` for a 2-hour access token and renews before expiry. Covers robot
// group & 1-on-1 messages, contacts, calendars & events, todo tasks, and DingTalk Docs. Excludes
// permanent user/department deletions and org admin endpoints.

const HOST = "https://api.dingtalk.com";

function extractDingTalkToken(body: Json, status: number): TokenExchangeAnswer {
  if (status === 400 || status === 401 || status === 403) {
    return { kind: "refused" };
  }
  const accessToken = at(body, "accessToken");
  const expireIn = at(body, "expireIn");
  if (typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      ...(typeof expireIn === "number" &&
      Number.isFinite(expireIn) &&
      expireIn > 0
        ? { expiresIn: expireIn }
        : {}),
    };
  }
  const code = at(body, "code");
  if (
    code === "invalidClient" ||
    code === "invalidClientSecret" ||
    code === "InvalidAppKey"
  ) {
    return { kind: "refused" };
  }
  return { kind: "unavailable" };
}

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  const code = at(response.body, "code");
  if (code === "InvalidAuthentication" || code === "invalidAccessToken") {
    return "credential_refused";
  }
  if (code === "Throttling" || code === "FlowLimitExceeded") {
    return "rate_limited";
  }
  return undefined;
};

const USER_CALENDAR_PATH = {
  type: "object",
  required: ["userId", "calendarId"],
  properties: {
    userId: { type: "string", minLength: 1 },
    calendarId: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
} as const;

const USER_EVENT_PATH = {
  type: "object",
  required: ["userId", "calendarId", "eventId"],
  properties: {
    userId: { type: "string", minLength: 1 },
    calendarId: { type: "string", minLength: 1 },
    eventId: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
} as const;

const UNION_PATH = {
  type: "object",
  required: ["unionId"],
  properties: { unionId: { type: "string", minLength: 1 } },
  additionalProperties: false,
} as const;

const TASK_PATH = {
  type: "object",
  required: ["unionId", "taskId"],
  properties: {
    unionId: { type: "string", minLength: 1 },
    taskId: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Messaging (Robot) ─────────────────────────────────────────────────
  {
    name: "send-group-message",
    meta: {
      group: "Messaging",
      summary: "Send a robot message to a DingTalk group chat.",
      description:
        "Sends a structured message (`sampleText`, `sampleMarkdown`, `sampleLink`, `sampleActionCard`) via an internal app robot (`robotCode`) to `openConversationId`. `msgParam` is a JSON-encoded string matching `msgKey`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["robotCode", "openConversationId", "msgKey", "msgParam"],
          properties: {
            robotCode: { type: "string", minLength: 1 },
            openConversationId: { type: "string", minLength: 1 },
            msgKey: { type: "string", minLength: 1 },
            msgParam: { type: "string", minLength: 1 },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1.0/robot/groupMessages/send" },
    examples: [
      {
        input: {
          body: {
            robotCode: "dingue4kfzdxbyn12345",
            openConversationId: "cid6KeBBLov12345==",
            msgKey: "sampleMarkdown",
            msgParam:
              '{"title":"Release Summary","text":"### Deployment complete\\nAll services healthy."}',
          },
        },
      },
    ],
  },
  {
    name: "send-oto-messages",
    meta: {
      group: "Messaging",
      summary: "Send 1-on-1 robot messages to one or more DingTalk users.",
      description:
        "Batch-sends a direct robot message from `robotCode` to up to 20 DingTalk `userIds` using a `msgKey` template and JSON-encoded `msgParam`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["robotCode", "userIds", "msgKey", "msgParam"],
          properties: {
            robotCode: { type: "string", minLength: 1 },
            userIds: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              items: { type: "string", minLength: 1 },
            },
            msgKey: { type: "string", minLength: 1 },
            msgParam: { type: "string", minLength: 1 },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1.0/robot/oToMessages/batchSend" },
    examples: [
      {
        input: {
          body: {
            robotCode: "dingue4kfzdxbyn12345",
            userIds: ["manager123"],
            msgKey: "sampleText",
            msgParam: '{"content":"Your weekly metrics report is ready."}',
          },
        },
      },
    ],
  },

  // ── Contacts ──────────────────────────────────────────────────────────
  {
    name: "get-user",
    meta: {
      group: "Contacts",
      summary: "Retrieve a DingTalk user's profile by unionId.",
      description:
        "Fetches display name (`nick`), avatar, unionId, openId, email, and state code for `unionId`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: UNION_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1.0/contact/users/{unionId}" },
    examples: [{ input: { path: { unionId: "D578iS5hExample" } } }],
  },

  // ── Calendar ──────────────────────────────────────────────────────────
  {
    name: "list-calendars",
    meta: {
      group: "Calendar",
      summary: "List DingTalk calendars owned by or shared with a user.",
      description:
        "Returns calendar IDs (`primary` and secondary calendars), summaries, and time zones for `userId` (the user's `unionId`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["userId"],
          properties: { userId: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1.0/calendar/users/{userId}/calendars" },
    examples: [{ input: { path: { userId: "D578iS5hExample" } } }],
  },
  {
    name: "list-calendar-events",
    meta: {
      group: "Calendar",
      summary: "List events in a DingTalk calendar within a time window.",
      description:
        "Fetches scheduled events for `{userId}` and `{calendarId}` (use `primary` for the primary calendar), optionally filtered by RFC 3339 `timeMin` / `timeMax` and paginated via `nextToken`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: USER_CALENDAR_PATH,
        query: {
          type: "object",
          properties: {
            timeMin: { type: "string" },
            timeMax: { type: "string" },
            showDeleted: { type: "boolean" },
            maxResults: { type: "integer", minimum: 1, maximum: 500 },
            nextToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/v1.0/calendar/users/{userId}/calendars/{calendarId}/events",
    },
    pagination: {
      next: ({ input, response }) => {
        const nextToken = at(response.body, "nextToken");
        if (typeof nextToken !== "string" || nextToken === "") return null;
        return { query: { ...input.query, nextToken } };
      },
    },
    examples: [
      {
        input: {
          path: { userId: "D578iS5hExample", calendarId: "primary" },
          query: {
            timeMin: "2026-04-01T00:00:00+08:00",
            timeMax: "2026-04-08T00:00:00+08:00",
            maxResults: 50,
          },
        },
      },
    ],
  },
  {
    name: "get-calendar-event",
    meta: {
      group: "Calendar",
      summary: "Retrieve details of one DingTalk calendar event.",
      description:
        "Returns summary, description, start/end timestamps, attendees, location, and online meeting link for `{eventId}`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: USER_EVENT_PATH },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/v1.0/calendar/users/{userId}/calendars/{calendarId}/events/{eventId}",
    },
    examples: [
      {
        input: {
          path: {
            userId: "D578iS5hExample",
            calendarId: "primary",
            eventId: "evt_123456",
          },
        },
      },
    ],
  },
  {
    name: "create-calendar-event",
    meta: {
      group: "Calendar",
      summary: "Create a new DingTalk calendar event.",
      description:
        "Schedules a calendar event in `{calendarId}` for `{userId}` with `summary`, RFC 3339 `start` / `end` objects, optional `attendees`, `location`, and `description`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: USER_CALENDAR_PATH,
        body: {
          type: "object",
          required: ["summary", "start", "end"],
          properties: {
            summary: { type: "string", minLength: 1 },
            description: { type: "string" },
            start: {
              type: "object",
              properties: {
                date: { type: "string" },
                dateTime: { type: "string" },
                timeZone: { type: "string" },
              },
            },
            end: {
              type: "object",
              properties: {
                date: { type: "string" },
                dateTime: { type: "string" },
                timeZone: { type: "string" },
              },
            },
            isAllDay: { type: "boolean" },
            attendees: { type: "array", items: { type: "object" } },
            location: {
              type: "object",
              properties: { displayName: { type: "string" } },
            },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1.0/calendar/users/{userId}/calendars/{calendarId}/events",
    },
    examples: [
      {
        input: {
          path: { userId: "D578iS5hExample", calendarId: "primary" },
          body: {
            summary: "Sprint Planning",
            start: {
              dateTime: "2026-04-02T10:00:00+08:00",
              timeZone: "Asia/Shanghai",
            },
            end: {
              dateTime: "2026-04-02T11:00:00+08:00",
              timeZone: "Asia/Shanghai",
            },
          },
        },
      },
    ],
  },
  {
    name: "update-calendar-event",
    meta: {
      group: "Calendar",
      summary: "Update an existing DingTalk calendar event.",
      description:
        "Modifies summary, schedule, description, location, or attendees on `{eventId}`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: USER_EVENT_PATH,
        body: {
          type: "object",
          required: ["summary"],
          properties: {
            summary: { type: "string", minLength: 1 },
            description: { type: "string" },
            start: { type: "object" },
            end: { type: "object" },
            attendees: { type: "array", items: { type: "object" } },
            location: { type: "object" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "PUT",
      path: "/v1.0/calendar/users/{userId}/calendars/{calendarId}/events/{eventId}",
    },
    examples: [
      {
        input: {
          path: {
            userId: "D578iS5hExample",
            calendarId: "primary",
            eventId: "evt_123456",
          },
          body: {
            summary: "Sprint Planning (Updated)",
            description: "Moved to conference room B.",
          },
        },
      },
    ],
  },

  // ── Todo Tasks ────────────────────────────────────────────────────────
  {
    name: "query-org-tasks",
    meta: {
      group: "Tasks",
      summary: "List organization todo tasks assigned to a DingTalk user.",
      description:
        "Queries DingTalk Todo tasks for `{unionId}`, optionally filtering by completion state (`isDone`) and paginating with `nextToken`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: UNION_PATH,
        body: {
          type: "object",
          properties: {
            nextToken: { type: "string" },
            isDone: { type: "boolean" },
            roleTypes: {
              type: "array",
              items: { type: "array", items: { type: "string" } },
            },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1.0/todo/users/{unionId}/org/tasks/query",
    },
    pagination: {
      next: ({ input, response }) => {
        const nextToken = at(response.body, "nextToken");
        if (typeof nextToken !== "string" || nextToken === "") return null;
        const prev =
          input.body !== null &&
          typeof input.body === "object" &&
          !Array.isArray(input.body)
            ? (input.body as Record<string, Json>)
            : {};
        return { body: { ...prev, nextToken } };
      },
    },
    examples: [
      {
        input: {
          path: { unionId: "D578iS5hExample" },
          body: { isDone: false },
        },
      },
    ],
  },
  {
    name: "create-task",
    meta: {
      group: "Tasks",
      summary: "Create a DingTalk Todo task.",
      description:
        "Creates a task under `{unionId}` with `subject`, optional `description`, `dueTime` (Unix milliseconds), `executorIds`, `participantIds`, and `priority`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: UNION_PATH,
        query: {
          type: "object",
          properties: { operatorId: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["subject"],
          properties: {
            subject: { type: "string", minLength: 1 },
            description: { type: "string" },
            dueTime: { type: "integer" },
            executorIds: { type: "array", items: { type: "string" } },
            participantIds: { type: "array", items: { type: "string" } },
            priority: { type: "integer", enum: [10, 20, 30, 40] },
            isOnlyShowExecutor: { type: "boolean" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1.0/todo/users/{unionId}/tasks" },
    examples: [
      {
        input: {
          path: { unionId: "D578iS5hExample" },
          body: {
            subject: "Review Q2 infrastructure budget",
            executorIds: ["D578iS5hExample"],
            priority: 30,
          },
        },
      },
    ],
  },
  {
    name: "get-task",
    meta: {
      group: "Tasks",
      summary: "Retrieve details of one DingTalk Todo task.",
      description:
        "Returns subject, description, completion status, due time, executors, and participants for `{taskId}`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: TASK_PATH },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/v1.0/todo/users/{unionId}/tasks/{taskId}",
    },
    examples: [
      {
        input: {
          path: { unionId: "D578iS5hExample", taskId: "task_123456" },
        },
      },
    ],
  },
  {
    name: "update-task",
    meta: {
      group: "Tasks",
      summary: "Update a DingTalk Todo task's details or completion status.",
      description:
        "Updates `subject`, `description`, `dueTime`, `done`, or `executorIds` on `{taskId}`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: TASK_PATH,
        query: {
          type: "object",
          properties: { operatorId: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            subject: { type: "string" },
            description: { type: "string" },
            dueTime: { type: "integer" },
            done: { type: "boolean" },
            executorIds: { type: "array", items: { type: "string" } },
            participantIds: { type: "array", items: { type: "string" } },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "PUT",
      path: "/v1.0/todo/users/{unionId}/tasks/{taskId}",
    },
    examples: [
      {
        input: {
          path: { unionId: "D578iS5hExample", taskId: "task_123456" },
          body: { done: true },
        },
      },
    ],
  },

  // ── Docs ──────────────────────────────────────────────────────────────
  {
    name: "insert-doc-content",
    meta: {
      group: "Docs",
      summary: "Insert Markdown or HTML content into a DingTalk document.",
      description:
        "Appends or inserts formatted content (`dataType`: `markdown` or `html`) into `{documentId}` on behalf of `operatorId` (unionId).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "query", "body"],
      properties: {
        path: {
          type: "object",
          required: ["documentId"],
          properties: { documentId: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          required: ["operatorId"],
          properties: { operatorId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["content", "dataType"],
          properties: {
            content: { type: "string", minLength: 1 },
            dataType: { type: "string", enum: ["markdown", "html"] },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1.0/doc/suites/documents/{documentId}/content",
    },
    examples: [
      {
        input: {
          path: { documentId: "doc_uuid_123" },
          query: { operatorId: "D578iS5hExample" },
          body: {
            dataType: "markdown",
            content: "## Weekly Notes\n- Completed token exchange rollout.",
          },
        },
      },
    ],
  },
  {
    name: "create-workspace-node",
    meta: {
      group: "Docs",
      summary:
        "Create a new document or folder node in a DingTalk knowledge base.",
      description:
        "Creates a `DOC`, `WORKBOOK`, or `FOLDER` node inside `{workspaceId}` (optionally nested under `parentNodeId`).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["workspaceId"],
          properties: { workspaceId: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["name", "nodeType", "operatorId"],
          properties: {
            name: { type: "string", minLength: 1 },
            nodeType: {
              type: "string",
              enum: ["DOC", "WORKBOOK", "FOLDER"],
            },
            parentNodeId: { type: "string" },
            operatorId: { type: "string", minLength: 1 },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1.0/doc/suites/workspaces/{workspaceId}/nodes",
    },
    examples: [
      {
        input: {
          path: { workspaceId: "ws_123456" },
          body: {
            name: "Q2 Roadmap",
            nodeType: "DOC",
            operatorId: "D578iS5hExample",
          },
        },
      },
    ],
  },
];

export const dingtalk: ProviderDefinition = {
  name: "dingtalk",
  meta: {
    title: "DingTalk",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's DingTalk workspace: robot group & direct messages, contacts, calendars, todo tasks and knowledge-base docs.",
    homepage: "https://www.dingtalk.com",
    documentation: "https://open.dingtalk.com/document/",
    ask: [
      {
        say: "Send a deployment update to our DingTalk engineering group via robot.",
        operation: "send-group-message",
      },
      {
        say: "List open DingTalk Todo tasks assigned to a teammate.",
        operation: "query-org-tasks",
      },
      {
        say: "Check this week's meetings on a DingTalk calendar.",
        operation: "list-calendar-events",
      },
    ],
    limits: [
      "Targets DingTalk China v1.0 Open API (`api.dingtalk.com`); legacy `oapi.dingtalk.com` endpoints are not included.",
      "Calendar, Todo, Contact, Robot, and Docs operations require enabling the matching API permissions on the enterprise internal app in DingTalk Open Platform.",
      "Permanent deletion of tasks, events, documents, and org admin endpoints are excluded.",
    ],
    keySource: {
      url: "https://open-dev.dingtalk.com/",
      steps: [
        "Open DingTalk Developer Backend → Applications → Enterprise Internal Apps and create or select an app.",
        "Grant the API permissions needed (Robot, Calendar, Todo, Contact, Docs) and publish the app version.",
        "Copy `Client ID` (`AppKey`) and `Client Secret` (`AppSecret`) from Credentials & Basic Info and save them in your Duang team vault; Duang automatically fetches and renews `accessToken` every 2 hours.",
      ],
    },
  },
  hosts: [HOST],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "appKey",
        label: "Client ID (AppKey)",
        secret: false,
        placeholder: "ding...",
      },
      { name: "appSecret", label: "Client Secret (AppSecret)" },
    ],
    tokenExchange: {
      url: `${HOST}/v1.0/oauth2/accessToken`,
      format: "json",
      body: { appKey: "{appKey}", appSecret: "{appSecret}" },
      extract: extractDingTalkToken,
    },
    inject: [
      {
        in: "header",
        name: "x-acs-dingtalk-access-token",
        value: "{key}",
      },
    ],
  },
  failure,
  operations,
};
