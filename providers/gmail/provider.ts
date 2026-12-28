import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Gmail: a member's Gmail mailbox — searching and reading messages and threads, managing labels,
// drafting and sending replies, and moving messages to Trash — through the Gmail API v1 via
// Google OAuth (`app: "google"`). Permanent deletion, forwarding rules, delegates, and S/MIME
// key settings are intentionally excluded.
//
// The deployer registers the Google OAuth app (`OAUTH_GOOGLE_CLIENT_ID` and
// `OAUTH_GOOGLE_CLIENT_SECRET`) with the Gmail API enabled in Google Cloud Console.

const ORIGIN = "https://gmail.googleapis.com";
const MODIFY = "https://www.googleapis.com/auth/gmail.modify";
const COMPOSE = "https://www.googleapis.com/auth/gmail.compose";

const PAGE_TOKEN: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    if (typeof token !== "string" || token.length === 0) return null;
    return { query: { ...input.query, pageToken: token } };
  },
};

const rawOperations: OperationDefinition[] = [
  // Profile & Labels
  {
    name: "get-profile",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Profile & Labels",
      summary:
        "Get the connected Gmail address, message count, and history ID.",
      description:
        "Returns the authenticated user's email address, total messages/threads, and current mailbox `historyId`.",
    },
    request: { method: "GET", path: "/gmail/v1/users/me/profile" },
    examples: [{ input: {} }],
  },
  {
    name: "list-labels",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Profile & Labels",
      summary: "List all system and user labels in the mailbox.",
      description:
        "Returns label IDs and names (such as `INBOX`, `UNREAD`, `SENT`, and custom team labels).",
    },
    request: { method: "GET", path: "/gmail/v1/users/me/labels" },
    examples: [{ input: {} }],
  },
  {
    name: "create-label",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Profile & Labels",
      summary: "Create a custom label in the mailbox.",
      description:
        "Creates a new user label for organizing messages and threads.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            labelListVisibility: {
              type: "string",
              enum: ["labelShow", "labelShowIfUnread", "labelHide"],
            },
            messageListVisibility: {
              type: "string",
              enum: ["show", "hide"],
            },
          },
          required: ["name"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/gmail/v1/users/me/labels" },
    examples: [{ input: { body: { name: "Needs Follow-Up" } } }],
  },

  // Messages
  {
    name: "list-messages",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Messages",
      summary: "Search and list message IDs using Gmail query syntax.",
      description:
        "Lists message and thread IDs matching an optional Gmail search query `q` (e.g. `from:billing@stripe.example is:unread newer_than:7d`) and `labelIds`. Follow up with `get-message` to read message contents.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            q: {
              type: "string",
              description:
                "Gmail search query (same syntax as the Gmail search box).",
            },
            labelIds: {
              type: "array",
              items: { type: "string" },
              description:
                "Only return messages carrying all listed label IDs.",
            },
            maxResults: {
              type: "integer",
              minimum: 1,
              maximum: 500,
              description:
                "Maximum number of messages to return (default 100).",
            },
            includeSpamTrash: { type: "boolean" },
            pageToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/gmail/v1/users/me/messages" },
    examples: [
      { input: { query: { q: "is:unread newer_than:7d", maxResults: 20 } } },
    ],
  },
  {
    name: "get-message",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Messages",
      summary: "Read a single email message by ID.",
      description:
        "Fetches a message's headers, snippet, labels, and MIME payload. Use `format: 'metadata'` for lightweight header inspection or `format: 'full'` (default) for body parts.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            id: {
              type: "string",
              minLength: 1,
              description: "Gmail message ID.",
            },
          },
          required: ["id"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            format: {
              type: "string",
              enum: ["minimal", "full", "raw", "metadata"],
            },
            metadataHeaders: {
              type: "array",
              items: { type: "string" },
              description: "Headers to include when `format` is `metadata`.",
            },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/gmail/v1/users/me/messages/{id}" },
    examples: [
      {
        input: {
          path: { id: "18f1a2b3c4d5e6f7" },
          query: { format: "full" },
        },
      },
    ],
  },
  {
    name: "send-message",
    effect: "write",
    scopes: [COMPOSE],
    meta: {
      group: "Messages",
      summary: "Send an email message or reply to a thread.",
      description:
        "Sends an RFC 2822 email encoded as a URL-safe base64 string in `raw`. Include `threadId` (and matching `In-Reply-To`/`References` headers inside `raw`) to reply within an existing thread.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            raw: {
              type: "string",
              minLength: 1,
              description: "Base64url-encoded RFC 2822 email message.",
            },
            threadId: {
              type: "string",
              description: "Optional thread ID to attach this message to.",
            },
          },
          required: ["raw"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/gmail/v1/users/me/messages/send" },
    examples: [
      {
        input: {
          body: {
            raw: "VG86IGFsaWNlQGFjbWUuY29tDQpTdWJqZWN0OiBIZWxsbw0KDQpIaSBBbGljZSE=",
          },
        },
      },
    ],
  },
  {
    name: "modify-message",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Messages",
      summary: "Add or remove labels on a message (e.g. archive or mark read).",
      description:
        "Modifies labels on a message. Remove `UNREAD` to mark read, or remove `INBOX` to archive.",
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
            addLabelIds: { type: "array", items: { type: "string" } },
            removeLabelIds: { type: "array", items: { type: "string" } },
          },
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/gmail/v1/users/me/messages/{id}/modify",
    },
    examples: [
      {
        input: {
          path: { id: "18f1a2b3c4d5e6f7" },
          body: { removeLabelIds: ["UNREAD"] },
        },
      },
    ],
  },
  {
    name: "trash-message",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Messages",
      summary: "Move a message to Trash (recoverable for 30 days).",
      description:
        "Moves the specified message to Trash instead of permanently deleting it.",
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
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/gmail/v1/users/me/messages/{id}/trash",
    },
    examples: [{ input: { path: { id: "18f1a2b3c4d5e6f7" } } }],
  },
  {
    name: "untrash-message",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Messages",
      summary: "Restore a message from Trash.",
      description: "Removes a message from Trash.",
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
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/gmail/v1/users/me/messages/{id}/untrash",
    },
    examples: [{ input: { path: { id: "18f1a2b3c4d5e6f7" } } }],
  },

  // Threads
  {
    name: "list-threads",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Threads",
      summary: "Search and list email threads.",
      description:
        "Lists conversation threads matching an optional Gmail search query `q` and `labelIds`.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            q: { type: "string" },
            labelIds: { type: "array", items: { type: "string" } },
            maxResults: { type: "integer", minimum: 1, maximum: 500 },
            includeSpamTrash: { type: "boolean" },
            pageToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/gmail/v1/users/me/threads" },
    examples: [{ input: { query: { q: "in:inbox", maxResults: 20 } } }],
  },
  {
    name: "get-thread",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Threads",
      summary: "Read all messages in an email conversation thread.",
      description:
        "Fetches the complete sequence of messages belonging to a thread ID.",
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
            format: { type: "string", enum: ["minimal", "full", "metadata"] },
            metadataHeaders: { type: "array", items: { type: "string" } },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/gmail/v1/users/me/threads/{id}" },
    examples: [{ input: { path: { id: "18f1a2b3c4d5e6f7" } } }],
  },
  {
    name: "modify-thread",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Threads",
      summary: "Add or remove labels on all messages in a thread.",
      description:
        "Applies label changes across an entire email thread (e.g. archive or mark read).",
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
            addLabelIds: { type: "array", items: { type: "string" } },
            removeLabelIds: { type: "array", items: { type: "string" } },
          },
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/gmail/v1/users/me/threads/{id}/modify",
    },
    examples: [
      {
        input: {
          path: { id: "18f1a2b3c4d5e6f7" },
          body: { removeLabelIds: ["INBOX"] },
        },
      },
    ],
  },
  {
    name: "trash-thread",
    effect: "write",
    scopes: [MODIFY],
    meta: {
      group: "Threads",
      summary: "Move an entire conversation thread to Trash.",
      description: "Moves all messages in the thread to Trash.",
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
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/gmail/v1/users/me/threads/{id}/trash",
    },
    examples: [{ input: { path: { id: "18f1a2b3c4d5e6f7" } } }],
  },

  // Drafts
  {
    name: "list-drafts",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Drafts",
      summary: "List email drafts in the mailbox.",
      description:
        "Lists saved draft IDs, optionally filtered with a Gmail search query `q`.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            q: { type: "string" },
            maxResults: { type: "integer", minimum: 1, maximum: 500 },
            pageToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/gmail/v1/users/me/drafts" },
    examples: [{ input: { query: { maxResults: 20 } } }],
  },
  {
    name: "get-draft",
    effect: "read",
    scopes: [MODIFY],
    meta: {
      group: "Drafts",
      summary: "Retrieve a draft email by ID.",
      description: "Fetches the message content of a saved Gmail draft.",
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
            format: {
              type: "string",
              enum: ["minimal", "full", "raw", "metadata"],
            },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/gmail/v1/users/me/drafts/{id}" },
    examples: [{ input: { path: { id: "r1234567890" } } }],
  },
  {
    name: "create-draft",
    effect: "write",
    scopes: [COMPOSE],
    meta: {
      group: "Drafts",
      summary: "Create a draft email without sending it.",
      description:
        "Saves a new draft email (`message.raw` as base64url RFC 2822) so a human can review before sending.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            message: {
              type: "object",
              properties: {
                raw: { type: "string", minLength: 1 },
                threadId: { type: "string" },
              },
              required: ["raw"],
            },
          },
          required: ["message"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/gmail/v1/users/me/drafts" },
    examples: [
      {
        input: {
          body: {
            message: {
              raw: "VG86IGFsaWNlQGFjbWUuY29tDQpTdWJqZWN0OiBEcmFmdA0KDQpIZWxsbw==",
            },
          },
        },
      },
    ],
  },
  {
    name: "send-draft",
    effect: "write",
    scopes: [COMPOSE],
    meta: {
      group: "Drafts",
      summary: "Send an existing draft email.",
      description:
        "Sends the saved draft identified by `body.id` to its recipients.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            id: { type: "string", minLength: 1 },
          },
          required: ["id"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/gmail/v1/users/me/drafts/send" },
    examples: [{ input: { body: { id: "r1234567890" } } }],
  },
  {
    name: "delete-draft",
    effect: "write",
    scopes: [COMPOSE],
    meta: {
      group: "Drafts",
      summary: "Delete an unsent draft.",
      description: "Deletes the specified unsent draft from the mailbox.",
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
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "DELETE", path: "/gmail/v1/users/me/drafts/{id}" },
    examples: [{ input: { path: { id: "r1234567890" } } }],
  },
];

export const gmail: ProviderDefinition = {
  name: "gmail",
  meta: {
    title: "Gmail",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A member's Gmail mailbox: search and read messages and threads, manage labels, create drafts, send replies and trash mail.",
    homepage: "https://mail.google.com",
    documentation: "https://developers.google.com/workspace/gmail/api",
    ask: [
      {
        say: "Search my unread emails from the last 3 days and summarize action items.",
        operation: "list-messages",
      },
      {
        say: "Read the latest thread with Acme Corp and draft a follow-up reply.",
        operation: "create-draft",
      },
      {
        say: "Archive and mark read the processed billing receipt thread.",
        operation: "modify-thread",
      },
    ],
    limits: [
      "Sending emails reaches real recipients immediately; prefer `create-draft` when human review is desired.",
      "Permanent deletion (`messages.delete`), forwarding filters, delegation, and S/MIME key settings are intentionally excluded—`trash-message` keeps mail recoverable for 30 days.",
      "The Gmail API uses Google Restricted Scopes (`gmail.modify`, `gmail.compose`), which require enabling the Gmail API and OAuth scope approval in the deployer's Google Cloud project.",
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
        MODIFY,
        COMPOSE,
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
