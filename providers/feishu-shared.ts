import {
  type AuthFieldInput,
  at,
  type OAuthDefinition,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type TokenExchangeDefinition,
} from "@duang-ai/engine/definition";

// Shared Open Platform definition pieces for Feishu (`open.feishu.cn`) and international Lark
// (`open.larksuite.com`). Both platforms expose identical REST API paths, error codes, pagination,
// and internal-app `tenant_access_token` exchange semantics on separate regional hosts.

const REFUSED_TOKEN_EXCHANGE_CODES = new Set([
  10002, // invalid app_id
  10003, // invalid request parameter / app credentials
  10014, // invalid app_secret
  99991664, // invalid app_id
  99991665, // invalid app_secret
  99991671, // app disabled or not available
]);

export const feishuFailure: NonNullable<ProviderDefinition["failure"]> = ({
  response,
}) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  const code = at(response.body, "code");
  // 99991663 / 99991668 / 99991677 indicate invalid or expired tenant/user access tokens.
  if (code === 99991663 || code === 99991668 || code === 99991677) {
    return "credential_refused";
  }
  if (code === 99991400 || code === 99991403) return "rate_limited";
  return undefined;
};

export const feishuAppFields: readonly AuthFieldInput[] = [
  {
    name: "appId",
    secret: false,
    label: "App ID",
    placeholder: "cli_...",
  },
  {
    name: "appSecret",
    secret: true,
    label: "App Secret",
    placeholder: "App secret from Credentials & Basic Info",
  },
];

export function feishuTokenExchange(host: string): TokenExchangeDefinition {
  return {
    url: `${host}/open-apis/auth/v3/tenant_access_token/internal`,
    format: "json",
    body: {
      app_id: "{appId}",
      app_secret: "{appSecret}",
    },
    tokenField: "key",
    extract: (body, status) => {
      if (status === 401 || status === 403) return { kind: "refused" };
      const code = at(body, "code");
      const token = at(body, "tenant_access_token");
      const expire = at(body, "expire");
      if (code === 0 && typeof token === "string" && token !== "") {
        return {
          kind: "token",
          token,
          ...(typeof expire === "number" && expire > 0
            ? { expiresIn: expire }
            : {}),
        };
      }
      if (typeof code === "number" && REFUSED_TOKEN_EXCHANGE_CODES.has(code)) {
        return { kind: "refused" };
      }
      return { kind: "unavailable" };
    },
  };
}

const MAIL_READ = "mail:user_mailbox.message:readonly";
const MAIL_DETAIL_SCOPES = [
  MAIL_READ,
  "mail:user_mailbox.message.address:read",
  "mail:user_mailbox.message.body:read",
  "mail:user_mailbox.message.subject:read",
] as const;

// Feishu / Lark OAuth v2 business error codes indicating invalid/expired/revoked authorization
// code or refresh token (maps to RFC 6749 `invalid_grant` so the vault marks the connection
// needing re-authorization).
const OAUTH_INVALID_GRANT_CODES = new Set([
  20003, // invalid authorization code
  20004, // invalid refresh_token
  20005, // invalid access_token
  20006, // expired authorization code
  20007, // expired refresh_token
  20008, // refresh_token already used / revoked
  20010, // authorization code already used
  20024, // refresh_token expired
  20026, // invalid refresh_token
  20037, // refresh_token revoked
  20042, // invalid code_verifier
  20064, // refresh_token invalidated
]);

export function feishuOAuth(
  app: "feishu" | "lark",
  accountsHost: string,
  apiHost: string,
): OAuthDefinition {
  return {
    app,
    authorizeUrl: `${accountsHost}/open-apis/authen/v1/authorize`,
    tokenUrl: `${apiHost}/open-apis/authen/v2/oauth/token`,
    tokenFormat: "json",
    clientOwnership: "team",
    pkce: true,
    clientAuth: "body",
    // `offline_access` is required by Feishu / Lark to issue a refresh_token alongside user_access_token.
    scopes: [
      "offline_access",
      "docx:document",
      "wiki:wiki:readonly",
      "bitable:app",
      "calendar:calendar",
      "contact:user.base:readonly",
      "im:chat:readonly",
      "im:message:readonly",
      ...MAIL_DETAIL_SCOPES,
    ],
    extractTokens: (body, status) => {
      const code = at(body, "code");
      const error = at(body, "error");
      if (status === 400 || status === 401) {
        if (typeof error === "string" && error !== "") {
          return { kind: "refused", error };
        }
        if (typeof code === "number" && OAUTH_INVALID_GRANT_CODES.has(code)) {
          return { kind: "refused", error: "invalid_grant" };
        }
        return { kind: "refused", error: "invalid_request" };
      }
      if (status !== 200) return { kind: "unavailable" };
      if (typeof code === "number" && code !== 0) {
        if (OAUTH_INVALID_GRANT_CODES.has(code)) {
          return { kind: "refused", error: "invalid_grant" };
        }
        if (typeof error === "string" && error !== "") {
          return { kind: "refused", error };
        }
        return { kind: "unavailable" };
      }
      // Feishu OAuth v2 returns top-level fields (`access_token`, `refresh_token`, ...); also
      // support `data` wrapper in case an intermediate proxy or older endpoint wraps them.
      const source =
        body.data !== null &&
        typeof body.data === "object" &&
        !Array.isArray(body.data)
          ? body.data
          : body;
      const accessToken = at(source, "access_token");
      if (typeof accessToken !== "string" || accessToken === "") {
        return { kind: "unavailable" };
      }
      const refreshToken = at(source, "refresh_token");
      const expiresIn = at(source, "expires_in");
      const refreshExpiresIn =
        at(source, "refresh_token_expires_in") ??
        at(source, "refresh_expires_in");
      const rawScope = at(source, "scope");
      const scopes =
        typeof rawScope === "string"
          ? rawScope.split(/\s+/).filter((one) => one !== "")
          : undefined;
      return {
        kind: "tokens",
        accessToken,
        ...(typeof refreshToken === "string" && refreshToken !== ""
          ? { refreshToken }
          : {}),
        ...(typeof expiresIn === "number" && expiresIn > 0
          ? { expiresIn }
          : {}),
        ...(typeof refreshExpiresIn === "number" && refreshExpiresIn > 0
          ? { refreshExpiresIn }
          : {}),
        ...(scopes !== undefined && scopes.length > 0 ? { scopes } : {}),
      };
    },
    account: {
      url: `${apiHost}/open-apis/authen/v1/user_info`,
      subject: (account) => at(account, "data", "open_id"),
      label: (account) =>
        at(account, "data", "name") ??
        at(account, "data", "en_name") ??
        at(account, "data", "email") ??
        at(account, "data", "open_id"),
      avatar: (account) => {
        for (const key of [
          "avatar_url",
          "avatar_middle",
          "avatar_thumb",
        ] as const) {
          const value = at(account, "data", key);
          if (typeof value === "string" && value.trim() !== "") return value;
        }
        return undefined;
      },
    },
  };
}

const PAGE_TOKEN_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const hasMore = at(response.body, "data", "has_more");
    const token = at(response.body, "data", "page_token");
    if (hasMore !== true || typeof token !== "string" || token === "") {
      return null;
    }
    return {
      query: { ...input.query, page_token: token },
    };
  },
};

const PAGE_QUERY = {
  type: "object",
  properties: {
    page_size: { type: "integer", minimum: 1, maximum: 100 },
    page_token: { type: "string" },
  },
} as const;

// Both OAuth and application tokens require a custom app for mail.
const MAIL_PATH =
  "/open-apis/mail/v1/user_mailboxes/{user_mailbox_id}/messages";
const MAIL_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const MAILBOX = {
  type: "string",
  minLength: 1,
  description:
    "For OAuth use `me` (the account that authorized the team connection). For app credentials use a mailbox address in the app’s granted data range.",
} as const;

export function feishuOperations(
  brand: "Feishu" | "Lark",
): readonly OperationDefinition[] {
  return [
    {
      name: "list-emails",
      scopes: [MAIL_READ],
      meta: {
        group: "Mail",
        summary: `List email IDs in a ${brand} mailbox.`,
        description:
          "Requires a custom app with Retrieve emails and mailbox access. Use INBOX for the inbox. Pass each ID in data.items to get-email to read the message.",
      },
      effect: "read",
      input: {
        type: "object",
        additionalProperties: false,
        required: ["path", "query"],
        properties: {
          path: {
            type: "object",
            additionalProperties: false,
            required: ["user_mailbox_id"],
            properties: { user_mailbox_id: MAILBOX },
          },
          query: {
            type: "object",
            required: ["page_size"],
            properties: {
              page_size: { type: "integer", minimum: 1, maximum: 20 },
              page_token: { type: "string" },
              folder_id: { type: "string" },
              only_unread: { type: "boolean" },
              label_id: { type: "string" },
            },
          },
        },
      },
      request: { method: "GET", path: MAIL_PATH, headers: MAIL_HEADERS },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            path: { user_mailbox_id: "team@example.com" },
            query: { folder_id: "INBOX", page_size: 10, only_unread: true },
          },
        },
      ],
    },
    {
      name: "get-email",
      scopes: MAIL_DETAIL_SCOPES,
      meta: {
        group: "Mail",
        summary: `Read a ${brand} email by message ID.`,
        description:
          "Requires a custom app with mailbox access. Use metadata to omit the body or plain_text_full to skip HTML. Subject, addresses and body require separate field permissions.",
      },
      effect: "read",
      input: {
        type: "object",
        additionalProperties: false,
        required: ["path"],
        properties: {
          path: {
            type: "object",
            additionalProperties: false,
            required: ["user_mailbox_id", "message_id"],
            properties: {
              user_mailbox_id: MAILBOX,
              message_id: { type: "string", minLength: 1 },
            },
          },
          query: {
            type: "object",
            properties: {
              format: {
                type: "string",
                enum: ["full", "plain_text_full", "metadata"],
              },
            },
          },
        },
      },
      request: {
        method: "GET",
        path: `${MAIL_PATH}/{message_id}`,
        headers: MAIL_HEADERS,
      },
      examples: [
        {
          input: {
            path: {
              user_mailbox_id: "team@example.com",
              message_id: "message-id",
            },
            query: { format: "plain_text_full" },
          },
        },
      ],
    },
    // ── Messages & Chats ──────────────────────────────────────────────────
    {
      name: "list-chats",
      meta: {
        group: "Messages & Chats",
        summary: `List ${brand} group chats the connected app or user belongs to.`,
        description:
          "Returns group chats with `chat_id`, name, description, and owner ID using cursor pagination.",
      },
      effect: "read",
      input: {
        type: "object",
        properties: {
          query: {
            type: "object",
            properties: {
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
              sort_type: {
                type: "string",
                enum: ["ByCreateTimeAsc", "ByActiveTimeDesc"],
              },
              page_size: { type: "integer", minimum: 1, maximum: 100 },
              page_token: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: { method: "GET", path: "/open-apis/im/v1/chats" },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [{ input: { query: { page_size: 20 } } }],
    },
    {
      name: "get-chat",
      meta: {
        group: "Messages & Chats",
        summary: `Get metadata and settings for one ${brand} group chat.`,
        description:
          "Fetches chat name, description, avatar, owner, and member count for `chat_id`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["chat_id"],
            properties: { chat_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
        },
        additionalProperties: false,
      },
      request: { method: "GET", path: "/open-apis/im/v1/chats/{chat_id}" },
      examples: [
        {
          input: { path: { chat_id: "oc_a0553eda9014c201e6969b478895c230" } },
        },
      ],
    },
    {
      name: "list-messages",
      meta: {
        group: "Messages & Chats",
        summary: `List message history in a ${brand} chat or thread.`,
        description:
          "Returns historical messages for `container_id` (`container_id_type`: `chat` or `thread`), optionally bounded by Unix timestamps `start_time` and `end_time`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["query"],
        properties: {
          query: {
            type: "object",
            required: ["container_id_type", "container_id"],
            properties: {
              container_id_type: { type: "string", enum: ["chat", "thread"] },
              container_id: { type: "string", minLength: 1 },
              start_time: { type: "string" },
              end_time: { type: "string" },
              sort_type: {
                type: "string",
                enum: ["ByCreateTimeAsc", "ByCreateTimeDesc"],
              },
              page_size: { type: "integer", minimum: 1, maximum: 50 },
              page_token: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: { method: "GET", path: "/open-apis/im/v1/messages" },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            query: {
              container_id_type: "chat",
              container_id: "oc_a0553eda9014c201e6969b478895c230",
              page_size: 20,
            },
          },
        },
      ],
    },
    {
      name: "get-message",
      meta: {
        group: "Messages & Chats",
        summary: `Get one ${brand} message by message ID.`,
        description:
          "Fetches the message type, sender, timestamp, and serialized JSON content for `message_id`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["message_id"],
            properties: { message_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/im/v1/messages/{message_id}",
      },
      examples: [
        {
          input: {
            path: { message_id: "om_dc13264520392913993dd051dba21dcf" },
          },
        },
      ],
    },
    {
      name: "send-message",
      meta: {
        group: "Messages & Chats",
        summary: `Send a text, post, or interactive card message in ${brand}.`,
        description:
          'Sends a message as the app bot (`tenant_access_token`) to a chat (`receive_id_type: chat_id`) or user (`open_id`, `user_id`, `email`). `content` is a JSON-encoded string matching `msg_type` (for example `{"text":"Hello"}` when `msg_type` is `text`).',
      },
      effect: "write",
      input: {
        type: "object",
        required: ["query", "body"],
        properties: {
          query: {
            type: "object",
            required: ["receive_id_type"],
            properties: {
              receive_id_type: {
                type: "string",
                enum: ["open_id", "user_id", "union_id", "email", "chat_id"],
              },
            },
          },
          body: {
            type: "object",
            required: ["receive_id", "msg_type", "content"],
            properties: {
              receive_id: { type: "string", minLength: 1 },
              msg_type: {
                type: "string",
                enum: [
                  "text",
                  "post",
                  "interactive",
                  "share_chat",
                  "share_user",
                ],
              },
              content: { type: "string", minLength: 1 },
              uuid: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: { method: "POST", path: "/open-apis/im/v1/messages" },
      examples: [
        {
          input: {
            query: { receive_id_type: "chat_id" },
            body: {
              receive_id: "oc_a0553eda9014c201e6969b478895c230",
              msg_type: "text",
              content: '{"text":"Daily standup summary posted."}',
            },
          },
        },
      ],
    },
    {
      name: "reply-message",
      meta: {
        group: "Messages & Chats",
        summary: `Reply directly to an existing ${brand} message.`,
        description:
          "Posts a reply as the app bot (`tenant_access_token`) to `message_id`, optionally inside a topic thread (`reply_in_thread: true`).",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["message_id"],
            properties: { message_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          body: {
            type: "object",
            required: ["msg_type", "content"],
            properties: {
              msg_type: {
                type: "string",
                enum: ["text", "post", "interactive"],
              },
              content: { type: "string", minLength: 1 },
              reply_in_thread: { type: "boolean" },
              uuid: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "POST",
        path: "/open-apis/im/v1/messages/{message_id}/reply",
      },
      examples: [
        {
          input: {
            path: { message_id: "om_dc13264520392913993dd051dba21dcf" },
            body: {
              msg_type: "text",
              content: '{"text":"Acknowledged, investigating now."}',
            },
          },
        },
      ],
    },

    // ── Docs & Wiki ───────────────────────────────────────────────────────
    {
      name: "get-document",
      meta: {
        group: "Docs & Wiki",
        summary: `Get metadata and revision number for a ${brand} Docx document.`,
        description:
          "Returns the title, `document_id`, and `revision_id` of a cloud document.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["document_id"],
            properties: { document_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/docx/v1/documents/{document_id}",
      },
      examples: [{ input: { path: { document_id: "doxcn1234567890abcdef" } } }],
    },
    {
      name: "get-document-raw-content",
      meta: {
        group: "Docs & Wiki",
        summary: `Read the plain-text body of a ${brand} Docx document.`,
        description: `Extracts the full plain text of a ${brand} Docx document for summarization, search, or analysis.`,
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["document_id"],
            properties: { document_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: { lang: { type: "integer", enum: [0, 1, 2] } },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/docx/v1/documents/{document_id}/raw_content",
      },
      examples: [{ input: { path: { document_id: "doxcn1234567890abcdef" } } }],
    },
    {
      name: "create-document",
      meta: {
        group: "Docs & Wiki",
        summary: `Create a new empty ${brand} Docx document.`,
        description:
          "Creates a cloud document with an optional `title` and `folder_token` destination folder.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["body"],
        properties: {
          body: {
            type: "object",
            properties: {
              title: { type: "string" },
              folder_token: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: { method: "POST", path: "/open-apis/docx/v1/documents" },
      examples: [{ input: { body: { title: "Weekly Engineering Sync" } } }],
    },
    {
      name: "list-document-blocks",
      meta: {
        group: "Docs & Wiki",
        summary: `List structured blocks inside a ${brand} Docx document.`,
        description:
          "Returns document blocks with their `block_id`, `block_type`, parent/child links, and content payloads for inspection or editing.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["document_id"],
            properties: { document_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              document_revision_id: { type: "integer", minimum: -1 },
              page_size: { type: "integer", minimum: 1, maximum: 500 },
              page_token: { type: "string" },
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/docx/v1/documents/{document_id}/blocks",
      },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            path: { document_id: "doxcn1234567890abcdef" },
            query: { page_size: 50 },
          },
        },
      ],
    },
    {
      name: "create-document-blocks",
      meta: {
        group: "Docs & Wiki",
        summary: `Append or insert child blocks in a ${brand} Docx document.`,
        description:
          "Creates one or more structured blocks (paragraphs, headings, lists, code blocks, callouts) under `block_id` (use `document_id` as `block_id` for root-level blocks).",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["document_id", "block_id"],
            properties: {
              document_id: { type: "string", minLength: 1 },
              block_id: { type: "string", minLength: 1 },
            },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              document_revision_id: { type: "integer", minimum: -1 },
              client_token: { type: "string" },
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
          body: {
            type: "object",
            required: ["children"],
            properties: {
              children: {
                type: "array",
                minItems: 1,
                items: { type: "object" },
              },
              index: { type: "integer", minimum: -1 },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "POST",
        path: "/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/children",
      },
      examples: [
        {
          input: {
            path: {
              document_id: "doxcn1234567890abcdef",
              block_id: "doxcn1234567890abcdef",
            },
            body: {
              children: [
                {
                  block_type: 2,
                  text: {
                    elements: [
                      {
                        text_run: { content: "Weekly release notes updated." },
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      ],
    },
    {
      name: "update-document-block",
      meta: {
        group: "Docs & Wiki",
        summary: `Update the content of a block in a ${brand} Docx document.`,
        description:
          "Updates a single block (for example `update_text_elements` or `update_text_style`) inside `document_id`.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["document_id", "block_id"],
            properties: {
              document_id: { type: "string", minLength: 1 },
              block_id: { type: "string", minLength: 1 },
            },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              document_revision_id: { type: "integer", minimum: -1 },
              client_token: { type: "string" },
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
          body: {
            type: "object",
            properties: {
              update_text_elements: { type: "object" },
              update_text_style: { type: "object" },
              update_table_property: { type: "object" },
              insert_table_row: { type: "object" },
              insert_table_column: { type: "object" },
              merge_table_cells: { type: "object" },
              unmerge_table_cells: { type: "object" },
              replace_image: { type: "object" },
              replace_file: { type: "object" },
              update_text: { type: "object" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "PATCH",
        path: "/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}",
      },
      examples: [
        {
          input: {
            path: {
              document_id: "doxcn1234567890abcdef",
              block_id: "doxcnBlock123456",
            },
            body: {
              update_text_elements: {
                elements: [
                  { text_run: { content: "Revised paragraph text." } },
                ],
              },
            },
          },
        },
      ],
    },
    {
      name: "batch-update-document-blocks",
      meta: {
        group: "Docs & Wiki",
        summary: `Batch update multiple blocks in a ${brand} Docx document.`,
        description:
          "Applies multiple block update operations atomically inside `document_id`.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["document_id"],
            properties: { document_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              document_revision_id: { type: "integer", minimum: -1 },
              client_token: { type: "string" },
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
          body: {
            type: "object",
            required: ["requests"],
            properties: {
              requests: {
                type: "array",
                minItems: 1,
                items: { type: "object" },
              },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "PATCH",
        path: "/open-apis/docx/v1/documents/{document_id}/blocks/batch_update",
      },
      examples: [
        {
          input: {
            path: { document_id: "doxcn1234567890abcdef" },
            body: {
              requests: [
                {
                  block_id: "doxcnBlock123456",
                  update_text_elements: {
                    elements: [{ text_run: { content: "Updated item 1." } }],
                  },
                },
              ],
            },
          },
        },
      ],
    },
    {
      name: "list-wiki-spaces",
      meta: {
        group: "Docs & Wiki",
        summary: `List ${brand} Wiki knowledge spaces accessible to the connected identity.`,
        description:
          "Returns Wiki spaces with `space_id`, name, description, and visibility.",
      },
      effect: "read",
      input: {
        type: "object",
        properties: { query: PAGE_QUERY },
        additionalProperties: false,
      },
      request: { method: "GET", path: "/open-apis/wiki/v2/spaces" },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [{ input: { query: { page_size: 20 } } }],
    },
    {
      name: "list-wiki-nodes",
      meta: {
        group: "Docs & Wiki",
        summary: `List child document nodes inside a ${brand} Wiki space.`,
        description:
          "Lists root or child nodes (`parent_node_token`) in a Wiki space, including `obj_type` and `obj_token` (which can be read via `get-document-raw-content`).",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["space_id"],
            properties: { space_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              parent_node_token: { type: "string" },
              page_size: { type: "integer", minimum: 1, maximum: 50 },
              page_token: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/wiki/v2/spaces/{space_id}/nodes",
      },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            path: { space_id: "6870403571079249922" },
            query: { page_size: 20 },
          },
        },
      ],
    },

    // ── Bitable (Base) ────────────────────────────────────────────────────
    {
      name: "list-bitable-tables",
      meta: {
        group: "Bitable",
        summary: `List tables inside a ${brand} Bitable (Base) app.`,
        description:
          "Returns table IDs, names, and revision numbers for `app_token`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["app_token"],
            properties: { app_token: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: PAGE_QUERY,
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/bitable/v1/apps/{app_token}/tables",
      },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        { input: { path: { app_token: "bascnCMII2ORej2RItqpZZUNVox" } } },
      ],
    },
    {
      name: "search-bitable-records",
      meta: {
        group: "Bitable",
        summary: `Query and filter rows in a ${brand} Bitable table.`,
        description:
          "Searches records in `table_id` under `app_token` with structured `filter`, `sort`, `field_names`, and `view_id`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["app_token", "table_id"],
            properties: {
              app_token: { type: "string", minLength: 1 },
              table_id: { type: "string", minLength: 1 },
            },
            additionalProperties: false,
          },
          query: PAGE_QUERY,
          body: {
            type: "object",
            properties: {
              view_id: { type: "string" },
              field_names: { type: "array", items: { type: "string" } },
              sort: { type: "array", items: { type: "object" } },
              filter: { type: "object" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "POST",
        path: "/open-apis/bitable/v1/apps/{app_token}/tables/{table_id}/records/search",
      },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            path: {
              app_token: "bascnCMII2ORej2RItqpZZUNVox",
              table_id: "tblxI2tWaxP5dG7p",
            },
            query: { page_size: 20 },
            body: { field_names: ["Account", "Stage", "Owner"] },
          },
        },
      ],
    },
    {
      name: "create-bitable-record",
      meta: {
        group: "Bitable",
        summary: `Insert a new record into a ${brand} Bitable table.`,
        description:
          "Creates one row in `table_id` with key-value `fields` mapped by column name.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["app_token", "table_id"],
            properties: {
              app_token: { type: "string", minLength: 1 },
              table_id: { type: "string", minLength: 1 },
            },
            additionalProperties: false,
          },
          body: {
            type: "object",
            required: ["fields"],
            properties: { fields: { type: "object" } },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "POST",
        path: "/open-apis/bitable/v1/apps/{app_token}/tables/{table_id}/records",
      },
      examples: [
        {
          input: {
            path: {
              app_token: "bascnCMII2ORej2RItqpZZUNVox",
              table_id: "tblxI2tWaxP5dG7p",
            },
            body: { fields: { Account: "Acme Corp", Stage: "Qualified" } },
          },
        },
      ],
    },
    {
      name: "update-bitable-record",
      meta: {
        group: "Bitable",
        summary: `Update field values on an existing ${brand} Bitable record.`,
        description:
          "Updates specified column `fields` on `record_id` inside `table_id`.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["app_token", "table_id", "record_id"],
            properties: {
              app_token: { type: "string", minLength: 1 },
              table_id: { type: "string", minLength: 1 },
              record_id: { type: "string", minLength: 1 },
            },
            additionalProperties: false,
          },
          body: {
            type: "object",
            required: ["fields"],
            properties: { fields: { type: "object" } },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "PUT",
        path: "/open-apis/bitable/v1/apps/{app_token}/tables/{table_id}/records/{record_id}",
      },
      examples: [
        {
          input: {
            path: {
              app_token: "bascnCMII2ORej2RItqpZZUNVox",
              table_id: "tblxI2tWaxP5dG7p",
              record_id: "rec7890abcdef",
            },
            body: { fields: { Stage: "Proposal" } },
          },
        },
      ],
    },

    // ── Calendar & Directory ──────────────────────────────────────────────
    {
      name: "list-calendars",
      meta: {
        group: "Calendar & Directory",
        summary: `List calendars accessible to the connected ${brand} identity.`,
        description:
          "Returns calendar IDs, summaries, roles, and primary calendar flags.",
      },
      effect: "read",
      input: {
        type: "object",
        properties: { query: PAGE_QUERY },
        additionalProperties: false,
      },
      request: { method: "GET", path: "/open-apis/calendar/v4/calendars" },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [{ input: { query: { page_size: 20 } } }],
    },
    {
      name: "list-calendar-events",
      meta: {
        group: "Calendar & Directory",
        summary: `List events in a ${brand} calendar within a time window.`,
        description:
          "Fetches scheduled events for `calendar_id` (use `primary` for the user's main calendar) between optional Unix timestamps `start_time` and `end_time`.",
      },
      effect: "read",
      input: {
        type: "object",
        required: ["path"],
        properties: {
          path: {
            type: "object",
            required: ["calendar_id"],
            properties: { calendar_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              start_time: { type: "string" },
              end_time: { type: "string" },
              page_size: { type: "integer", minimum: 1, maximum: 500 },
              page_token: { type: "string" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/calendar/v4/calendars/{calendar_id}/events",
      },
      pagination: PAGE_TOKEN_PAGINATION,
      examples: [
        {
          input: {
            path: { calendar_id: "primary" },
            query: { page_size: 20 },
          },
        },
      ],
    },
    {
      name: "create-calendar-event",
      meta: {
        group: "Calendar & Directory",
        summary: `Create a new event on a ${brand} calendar.`,
        description:
          "Schedules an event with `summary`, `start_time`, `end_time`, and optional `description` or `location` on `calendar_id`.",
      },
      effect: "write",
      input: {
        type: "object",
        required: ["path", "body"],
        properties: {
          path: {
            type: "object",
            required: ["calendar_id"],
            properties: { calendar_id: { type: "string", minLength: 1 } },
            additionalProperties: false,
          },
          body: {
            type: "object",
            required: ["summary", "start_time", "end_time"],
            properties: {
              summary: { type: "string", minLength: 1 },
              description: { type: "string" },
              start_time: {
                type: "object",
                properties: {
                  timestamp: { type: "string" },
                  date: { type: "string" },
                  timezone: { type: "string" },
                },
              },
              end_time: {
                type: "object",
                properties: {
                  timestamp: { type: "string" },
                  date: { type: "string" },
                  timezone: { type: "string" },
                },
              },
              location: { type: "object" },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "POST",
        path: "/open-apis/calendar/v4/calendars/{calendar_id}/events",
      },
      examples: [
        {
          input: {
            path: { calendar_id: "primary" },
            body: {
              summary: "Product Review",
              start_time: {
                timestamp: "1796803200",
                timezone: "Asia/Shanghai",
              },
              end_time: {
                timestamp: "1796806800",
                timezone: "Asia/Shanghai",
              },
            },
          },
        },
      ],
    },
    {
      name: "get-user",
      meta: {
        group: "Calendar & Directory",
        summary: `Look up one ${brand} member profile in the team directory.`,
        description:
          "Returns name, email, department IDs, and job title for `user_id` within the app's contact permission scope.",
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
          query: {
            type: "object",
            properties: {
              user_id_type: {
                type: "string",
                enum: ["open_id", "union_id", "user_id"],
              },
            },
          },
        },
        additionalProperties: false,
      },
      request: {
        method: "GET",
        path: "/open-apis/contact/v3/users/{user_id}",
      },
      examples: [
        {
          input: { path: { user_id: "ou_7dab8a3d3cdcc9da365777c7ad535d62" } },
        },
      ],
    },
  ];
}
