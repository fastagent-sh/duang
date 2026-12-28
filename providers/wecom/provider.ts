import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// WeCom (Enterprise WeChat / 企业微信) Server API (`qyapi.weixin.qq.com/cgi-bin`): connected via
// a team's self-built enterprise app (`corpId` + `corpSecret`), which the vault automatically
// exchanges via `GET /cgi-bin/gettoken` for a 2-hour `access_token` and renews before expiry.
// Covers application & group chat messaging, department & member directory lookups, calendars and
// schedules, OA approval tracking, and WeDoc creation/metadata. Excludes permanent member or
// department deletion and enterprise admin/security settings.

const HOST = "https://qyapi.weixin.qq.com/cgi-bin";

const CREDENTIAL_ERRCODES = new Set([
  40001, 40013, 40014, 41002, 41004, 42001, 42007, 42009,
]);
const RATE_LIMIT_ERRCODES = new Set([45009, 45029, 45033]);

function extractWeComToken(body: Json, status: number): TokenExchangeAnswer {
  if (status === 401 || status === 403) return { kind: "refused" };
  const errcode = at(body, "errcode");
  const accessToken = at(body, "access_token");
  const expiresIn = at(body, "expires_in");
  if (errcode === 0 && typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      ...(typeof expiresIn === "number" &&
      Number.isFinite(expiresIn) &&
      expiresIn > 0
        ? { expiresIn }
        : {}),
    };
  }
  if (typeof errcode === "number" && CREDENTIAL_ERRCODES.has(errcode)) {
    return { kind: "refused" };
  }
  return { kind: "unavailable" };
}

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 429) return "rate_limited";
  const errcode = at(response.body, "errcode");
  if (typeof errcode === "number" && errcode !== 0) {
    if (CREDENTIAL_ERRCODES.has(errcode)) return "credential_refused";
    if (RATE_LIMIT_ERRCODES.has(errcode)) return "rate_limited";
    if (errcode === -1) return "provider_unavailable";
    return "provider_rejected";
  }
  if (response.status === 403) return "provider_rejected";
  return undefined;
};

const operations: readonly OperationDefinition[] = [
  // ── Messaging ─────────────────────────────────────────────────────────
  {
    name: "send-message",
    meta: {
      group: "Messaging",
      summary:
        "Send a WeCom application message to users, departments, or tags.",
      description:
        "Pushes a text, markdown, textcard, or news notification from the self-built WeCom app (`agentid`) to `touser` (pipe-delimited user IDs or `@all`), `toparty`, or `totag`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["msgtype", "agentid"],
          properties: {
            touser: { type: "string" },
            toparty: { type: "string" },
            totag: { type: "string" },
            msgtype: {
              type: "string",
              enum: ["text", "markdown", "textcard", "news", "image", "file"],
            },
            agentid: { type: "integer", minimum: 1 },
            text: {
              type: "object",
              required: ["content"],
              properties: { content: { type: "string", minLength: 1 } },
            },
            markdown: {
              type: "object",
              required: ["content"],
              properties: { content: { type: "string", minLength: 1 } },
            },
            textcard: { type: "object" },
            news: { type: "object" },
            safe: { type: "integer", enum: [0, 1] },
            enable_duplicate_check: { type: "integer", enum: [0, 1] },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/message/send" },
    examples: [
      {
        input: {
          body: {
            touser: "zhangsan|lisi",
            msgtype: "markdown",
            agentid: 1000002,
            markdown: {
              content: "**Release v2.4 deployed**\nAll health checks passed.",
            },
          },
        },
      },
    ],
  },
  {
    name: "create-appchat",
    meta: {
      group: "Messaging",
      summary: "Create a WeCom app group chat with specified members.",
      description:
        "Creates an internal group chat managed by the self-built app with a `name`, `owner`, and `userlist` (at least 2 members), returning `chatid`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["userlist"],
          properties: {
            name: { type: "string", minLength: 1 },
            owner: { type: "string", minLength: 1 },
            userlist: {
              type: "array",
              minItems: 2,
              items: { type: "string", minLength: 1 },
            },
            chatid: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/appchat/create" },
    examples: [
      {
        input: {
          body: {
            name: "Incident Triage",
            owner: "zhangsan",
            userlist: ["zhangsan", "lisi"],
          },
        },
      },
    ],
  },
  {
    name: "get-appchat",
    meta: {
      group: "Messaging",
      summary: "Retrieve metadata and member list for a WeCom app group chat.",
      description:
        "Returns the group chat name, owner user ID, and member `userlist` for a given `chatid`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["chatid"],
          properties: { chatid: { type: "string", minLength: 1 } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/appchat/get" },
    examples: [{ input: { query: { chatid: "wrOgQhAAAwawTAAA" } } }],
  },
  {
    name: "send-appchat-message",
    meta: {
      group: "Messaging",
      summary: "Send a message to an existing WeCom app group chat.",
      description:
        "Posts a text, markdown, textcard, or news message into a group chat created via the WeCom app (`chatid`).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["chatid", "msgtype"],
          properties: {
            chatid: { type: "string", minLength: 1 },
            msgtype: {
              type: "string",
              enum: ["text", "markdown", "textcard", "news", "image", "file"],
            },
            text: {
              type: "object",
              required: ["content"],
              properties: { content: { type: "string", minLength: 1 } },
            },
            markdown: {
              type: "object",
              required: ["content"],
              properties: { content: { type: "string", minLength: 1 } },
            },
            textcard: { type: "object" },
            news: { type: "object" },
            safe: { type: "integer", enum: [0, 1] },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/appchat/send" },
    examples: [
      {
        input: {
          body: {
            chatid: "wrOgQhAAAwawTAAA",
            msgtype: "text",
            text: { content: "Daily standup starts in 10 minutes." },
          },
        },
      },
    ],
  },

  // ── Contacts ──────────────────────────────────────────────────────────
  {
    name: "list-departments",
    meta: {
      group: "Contacts",
      summary: "List WeCom department IDs and hierarchy.",
      description:
        "Returns department IDs, parent IDs, and sort order visible to the app; pass `id` to scope to a subtree or omit to fetch all authorized departments.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: { id: { type: "integer", minimum: 1 } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/department/simplelist" },
    examples: [{ input: {} }],
  },
  {
    name: "get-department",
    meta: {
      group: "Contacts",
      summary: "Retrieve details of one WeCom department by ID.",
      description:
        "Fetches the department name, parent ID, leaders, and sort order for one department ID.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "integer", minimum: 1 } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/department/get" },
    examples: [{ input: { query: { id: 1 } } }],
  },
  {
    name: "list-department-users",
    meta: {
      group: "Contacts",
      summary: "List members belonging to a WeCom department.",
      description:
        "Returns lightweight member records (`userid`, `name`, `department`, `open_userid`) under `department_id`. Set `fetch_child: 1` to include sub-departments.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["department_id"],
          properties: {
            department_id: { type: "integer", minimum: 1 },
            fetch_child: { type: "integer", enum: [0, 1] },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/user/simplelist" },
    examples: [{ input: { query: { department_id: 1, fetch_child: 1 } } }],
  },
  {
    name: "get-user",
    meta: {
      group: "Contacts",
      summary: "Retrieve detailed profile information for a WeCom member.",
      description:
        "Fetches member name, department IDs, position, status, and authorized contact attributes for `userid`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["userid"],
          properties: { userid: { type: "string", minLength: 1 } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/user/get" },
    examples: [{ input: { query: { userid: "zhangsan" } } }],
  },

  // ── Calendar & Schedules ──────────────────────────────────────────────
  {
    name: "get-calendars",
    meta: {
      group: "Calendar",
      summary: "Retrieve WeCom calendar details by calendar IDs.",
      description:
        "Fetches calendar summaries, colors, descriptions, and shared member lists for one or more `cal_id_list` identifiers.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["cal_id_list"],
          properties: {
            cal_id_list: {
              type: "array",
              minItems: 1,
              maxItems: 1000,
              items: { type: "string", minLength: 1 },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/calendar/get" },
    examples: [
      {
        input: { body: { cal_id_list: ["wcjgewCwAAqeJcPI1d8Pwbjt7nttzAAA"] } },
      },
    ],
  },
  {
    name: "list-calendar-schedules",
    meta: {
      group: "Calendar",
      summary: "List schedules inside a WeCom calendar.",
      description:
        "Returns schedule entries belonging to `cal_id` with `offset` and `limit` pagination.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["cal_id"],
          properties: {
            cal_id: { type: "string", minLength: 1 },
            offset: { type: "integer", minimum: 0 },
            limit: { type: "integer", minimum: 1, maximum: 1000 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/schedule/get_by_calendar" },
    examples: [
      {
        input: {
          body: {
            cal_id: "wcjgewCwAAqeJcPI1d8Pwbjt7nttzAAA",
            offset: 0,
            limit: 50,
          },
        },
      },
    ],
  },
  {
    name: "get-schedules",
    meta: {
      group: "Calendar",
      summary: "Retrieve WeCom schedule details by schedule IDs.",
      description:
        "Returns title, start/end timestamps, attendees, location, and reminder settings for each ID in `schedule_id_list`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["schedule_id_list"],
          properties: {
            schedule_id_list: {
              type: "array",
              minItems: 1,
              maxItems: 1000,
              items: { type: "string", minLength: 1 },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/schedule/get" },
    examples: [
      {
        input: {
          body: { schedule_id_list: ["17c7d2bd9f20d652840f72f59e796AAA"] },
        },
      },
    ],
  },
  {
    name: "create-schedule",
    meta: {
      group: "Calendar",
      summary: "Create a WeCom calendar schedule and invite attendees.",
      description:
        "Creates a new schedule entry (`start_time` and `end_time` in Unix seconds) with summary, description, location, and optional `attendees`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["schedule"],
          properties: {
            schedule: {
              type: "object",
              required: ["start_time", "end_time", "summary"],
              properties: {
                admins: { type: "array", items: { type: "string" } },
                start_time: { type: "integer" },
                end_time: { type: "integer" },
                summary: { type: "string", minLength: 1 },
                description: { type: "string" },
                location: { type: "string" },
                cal_id: { type: "string" },
                attendees: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["userid"],
                    properties: { userid: { type: "string", minLength: 1 } },
                  },
                },
              },
              additionalProperties: true,
            },
            agentid: { type: "integer", minimum: 1 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/schedule/add" },
    examples: [
      {
        input: {
          body: {
            schedule: {
              start_time: 1775001600,
              end_time: 1775005200,
              summary: "Weekly Product Sync",
              attendees: [{ userid: "zhangsan" }],
            },
          },
        },
      },
    ],
  },

  // ── OA Approvals ──────────────────────────────────────────────────────
  {
    name: "list-approvals",
    meta: {
      group: "Approvals",
      summary: "List WeCom OA approval request IDs within a time window.",
      description:
        "Queries approval record numbers (`sp_no_list`) between Unix timestamps `starttime` and `endtime` (up to 31 days per request), with optional template, applicant, or status filters.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["starttime", "endtime", "size"],
          properties: {
            starttime: { type: "string", minLength: 1 },
            endtime: { type: "string", minLength: 1 },
            new_cursor: { type: "string" },
            size: { type: "integer", minimum: 1, maximum: 100 },
            filters: {
              type: "array",
              items: {
                type: "object",
                required: ["key", "value"],
                properties: {
                  key: { type: "string", minLength: 1 },
                  value: { type: "string" },
                },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/getapprovalinfo" },
    pagination: {
      next: ({ input, response }) => {
        const nextCursor = at(response.body, "new_next_cursor");
        if (typeof nextCursor !== "string" || nextCursor === "") return null;
        const prev =
          input.body !== null &&
          typeof input.body === "object" &&
          !Array.isArray(input.body)
            ? (input.body as Record<string, Json>)
            : {};
        return { body: { ...prev, new_cursor: nextCursor } };
      },
    },
    examples: [
      {
        input: {
          body: {
            starttime: "1772323200",
            endtime: "1774915200",
            size: 50,
          },
        },
      },
    ],
  },
  {
    name: "get-approval-detail",
    meta: {
      group: "Approvals",
      summary:
        "Retrieve full form contents and approval history for one WeCom OA request.",
      description:
        "Returns applicant, status, approver nodes, comments, and structured form fields for approval number `sp_no`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["sp_no"],
          properties: { sp_no: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/oa/getapprovaldetail" },
    examples: [{ input: { body: { sp_no: "202604010001" } } }],
  },

  // ── WeDoc ─────────────────────────────────────────────────────────────
  {
    name: "create-doc",
    meta: {
      group: "Docs",
      summary:
        "Create a new WeCom WeDoc document, spreadsheet, or smart sheet.",
      description:
        "Creates a document (`doc_type`: `3` for Doc, `4` for Sheet, `10` for Smart Sheet) with `doc_name` and optional `admin_users`, returning `docid` and `url`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["doc_type", "doc_name"],
          properties: {
            spaceid: { type: "string" },
            fatherid: { type: "string" },
            doc_type: { type: "integer", enum: [3, 4, 10] },
            doc_name: { type: "string", minLength: 1 },
            admin_users: { type: "array", items: { type: "string" } },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wedoc/create_doc" },
    examples: [
      {
        input: {
          body: {
            doc_type: 3,
            doc_name: "Q2 Launch Checklist",
            admin_users: ["zhangsan"],
          },
        },
      },
    ],
  },
  {
    name: "get-doc-base-info",
    meta: {
      group: "Docs",
      summary: "Retrieve metadata for a WeCom WeDoc document or smart sheet.",
      description:
        "Returns document title, type, creation/modification timestamps, and shareable metadata for `docid`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["docid"],
          properties: { docid: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wedoc/get_doc_base_info" },
    examples: [{ input: { body: { docid: "doc_example_123" } } }],
  },
];

export const wecom: ProviderDefinition = {
  name: "wecom",
  meta: {
    title: "WeCom",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's WeCom (Enterprise WeChat) workspace: app & group messaging, directory lookups, calendars, OA approvals and WeDoc.",
    homepage: "https://work.weixin.qq.com",
    documentation: "https://developer.work.weixin.qq.com/document/path/90664",
    ask: [
      {
        say: "Send a release summary to our engineering group chat on WeCom.",
        operation: "send-appchat-message",
      },
      {
        say: "List all members in WeCom department 1.",
        operation: "list-department-users",
      },
      {
        say: "Check recent WeCom OA approval requests from the past week.",
        operation: "list-approvals",
      },
    ],
    limits: [
      "WeCom requires configuring your outbound server IP in the self-built app's Enterprise Trusted IP allowlist (`企业可信IP`).",
      "Contacts, OA approvals, calendars, and WeDoc each require granting the corresponding API permissions in the WeCom Admin Console.",
      "Permanent member/department deletions and enterprise security admin endpoints are excluded.",
    ],
    keySource: {
      url: "https://work.weixin.qq.com/wework_admin/frame#apps",
      steps: [
        "Open WeCom Admin Console → My Enterprise to copy your `Corp ID` (`ww...`).",
        "Under App Management → Self-built Apps, create or select an app and copy its `Secret` (and configure Trusted IPs and API permissions).",
        "Save `Corp ID` and `App Secret` in your Duang team vault; Duang automatically fetches and renews `access_token` every 2 hours.",
      ],
    },
  },
  hosts: [HOST],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "corpId",
        label: "Corp ID",
        secret: false,
        placeholder: "ww...",
      },
      { name: "corpSecret", label: "App Secret" },
    ],
    tokenExchange: {
      url: `${HOST}/gettoken`,
      method: "GET",
      query: { corpid: "{corpId}", corpsecret: "{corpSecret}" },
      extract: extractWeComToken,
    },
    inject: [{ in: "query", name: "access_token", value: "{key}" }],
  },
  failure,
  operations,
};
