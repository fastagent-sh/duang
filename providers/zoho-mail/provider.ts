import {
  at,
  type Json,
  type OAuthTokenExtractResult,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Zoho Mail: a member's Zoho Mail mailbox — searching and reading messages, headers and attachment
// lists, listing folders and labels, sending and replying, saving drafts, marking, archiving and
// moving messages, and moving them to Trash — through the Zoho Mail REST API (v1) via Zoho
// OAuth 2.0 (`clientOwnership: "team"`, automatic 1-hour access-token renewal). Permanent deletion
// (`expunge`), administration of an organization (users, domains, policies, groups), and the
// downloading of an attachment are excluded.
//
// Written from the document: nothing here has been checked against Zoho Mail with a credential.
// Zoho writes its message, folder and thread ids as numbers of up to 19 digits, which a double
// cannot hold; the response reader gives those as their digits, and every id here is a string of
// digits that goes to the API as written.

const HOSTS = [
  "https://mail.zoho.com",
  "https://mail.zoho.eu",
  "https://mail.zoho.in",
  "https://mail.zoho.com.au",
  "https://mail.zoho.jp",
  "https://mail.zohocloud.ca",
  "https://mail.zoho.sa",
  "https://mail.zoho.uk",
  "https://mail.zoho.ae",
  "https://mail.zoho.sg",
  "https://mail.zoho.com.cn",
] as const;

const OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "ZohoMail.accounts.READ",
  "ZohoMail.folders.READ",
  "ZohoMail.tags.READ",
  "ZohoMail.messages.ALL",
] as const;

// Zoho answers HTTP 200 to the token endpoint even when it refuses: `{"error":"invalid_client"}`.
const REFUSED = new Set([
  "invalid_client",
  "invalid_code",
  "invalid_grant",
  "invalid_redirect_uri",
  "unauthorized_client",
]);

function extractZohoTokens(
  body: Readonly<Record<string, Json>>,
  status: number,
): OAuthTokenExtractResult {
  const accessToken = body.access_token;
  if (typeof accessToken === "string" && accessToken !== "") {
    const refreshToken =
      typeof body.refresh_token === "string" && body.refresh_token !== ""
        ? body.refresh_token
        : undefined;
    const idToken =
      typeof body.id_token === "string" && body.id_token !== ""
        ? body.id_token
        : undefined;
    const rawExpiry =
      typeof body.expires_in === "string"
        ? Number(body.expires_in)
        : body.expires_in;
    const expiresIn =
      typeof rawExpiry === "number" &&
      Number.isFinite(rawExpiry) &&
      rawExpiry > 0
        ? rawExpiry
        : 3600;
    const scopes =
      typeof body.scope === "string"
        ? body.scope.split(/[\s,]+/).filter((scope) => scope !== "")
        : undefined;
    return {
      kind: "tokens",
      accessToken,
      expiresIn,
      ...(refreshToken === undefined ? {} : { refreshToken }),
      ...(idToken === undefined ? {} : { idToken }),
      ...(scopes === undefined || scopes.length === 0 ? {} : { scopes }),
    };
  }
  const error = body.error;
  if (
    typeof error === "string" &&
    (REFUSED.has(error) || status === 400 || status === 401)
  )
    return { kind: "refused", error };
  if (status === 401 || status === 403)
    return { kind: "refused", error: "unauthorized" };
  return { kind: "unavailable" };
}

const ID = {
  type: "string",
  pattern: "^[0-9]{1,24}$",
  description: "A numeric id, written as digits.",
} as const;
const IDS = { type: "array", items: ID, minItems: 1, maxItems: 200 } as const;

const accountId = {
  ...ID,
  description:
    "The mailbox's `accountId`, from `list-accounts` (its `data[].accountId`).",
} as const;
const folderId = {
  ...ID,
  description: "The folder's `folderId`, from `list-folders`.",
} as const;
const messageId = {
  ...ID,
  description:
    "The message's `messageId`, from `list-messages` or `search-messages`.",
} as const;

const inAccount = {
  path: {
    type: "object",
    properties: { accountId },
    required: ["accountId"],
    additionalProperties: false,
  },
} as const;
const inMessage = {
  path: {
    type: "object",
    properties: { accountId, folderId, messageId },
    required: ["accountId", "folderId", "messageId"],
    additionalProperties: false,
  },
} as const;

// `start` is the 1-based sequence number of the first message of a page, and a page that holds as
// many as `limit` asked for may be followed by another.
const DEFAULT_LIMIT = 10;
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const data = at(response.body, "data");
    if (!Array.isArray(data) || data.length === 0) return null;
    const limit =
      typeof input.query.limit === "number" ? input.query.limit : DEFAULT_LIMIT;
    if (data.length < limit) return null;
    const start = typeof input.query.start === "number" ? input.query.start : 1;
    return { query: { ...input.query, start: start + data.length } };
  },
};

const START = {
  type: "integer",
  minimum: 1,
  description:
    "The sequence number of the first message to return (default 1).",
} as const;
const LIMIT = {
  type: "integer",
  minimum: 1,
  maximum: 200,
  description: "How many messages to return, from `start` (default 10).",
} as const;

const EMAILS = {
  type: "string",
  minLength: 1,
  description:
    "Addresses, comma-separated, as `a@x.example,b@y.example`. A name may go with one: `Ana <a@x.example>`.",
} as const;

const SCHEDULING = {
  isSchedule: {
    type: "boolean",
    description: "True to send later than now, as `scheduleType` says.",
  },
  scheduleType: {
    type: "integer",
    enum: [1, 2, 3, 4, 5, 6],
    description:
      "1, 2 or 3: after one, two or four hours. 4 or 5: the morning or the afternoon of the next day. 6: at `scheduleTime` in `timeZone`.",
  },
  timeZone: {
    type: "string",
    description:
      "Required for `scheduleType` 6, such as `GMT 5:30` or `Asia/Calcutta`.",
  },
  scheduleTime: {
    type: "string",
    description: "Required for `scheduleType` 6, as `MM/DD/YYYY HH:MM:SS`.",
  },
} as const;

const rawOperations: OperationDefinition[] = [
  // Accounts & Folders
  {
    name: "list-accounts",
    effect: "read",
    meta: {
      group: "Accounts & Folders",
      summary: "List the mailboxes of the connected Zoho user.",
      description:
        "Returns the member's mail accounts with their addresses, storage and send-as identities. The `accountId` of one is what every other operation asks for, and its `sendMailDetails[].fromAddress` are the addresses a message may be sent from.",
    },
    request: { method: "GET", path: "/api/accounts" },
    examples: [{ input: {} }],
  },
  {
    name: "list-folders",
    effect: "read",
    meta: {
      group: "Accounts & Folders",
      summary: "List the folders of a mailbox.",
      description:
        "Returns every folder (Inbox, Drafts, Sent, Spam, Trash and the member's own) with its `folderId`, which `list-messages`, `get-message` and `update-messages` take.",
    },
    input: {
      type: "object",
      properties: inAccount,
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/accounts/{accountId}/folders" },
    examples: [{ input: { path: { accountId: "2560636000000008002" } } }],
  },
  {
    name: "list-labels",
    effect: "read",
    meta: {
      group: "Accounts & Folders",
      summary: "List the labels (tags) of a mailbox.",
      description:
        "Returns the member's labels with their `labelId`, name and color. `list-messages` takes a `labelid` to list the messages that carry one.",
    },
    input: {
      type: "object",
      properties: inAccount,
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/api/accounts/{accountId}/labels" },
    examples: [{ input: { path: { accountId: "2560636000000008002" } } }],
  },

  // Messages
  {
    name: "list-messages",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "List the messages of a folder, newest first.",
      description:
        "Lists messages with sender, subject, summary, read status, flag and ids, optionally of one folder, one label or one thread, only the unread, or only those with attachments. To find messages by what they say, use `search-messages`. Follow up with `get-message-content` to read one.",
    },
    input: {
      type: "object",
      properties: {
        path: inAccount.path,
        query: {
          type: "object",
          properties: {
            folderId,
            start: START,
            limit: LIMIT,
            status: { type: "string", enum: ["read", "unread", "all"] },
            flagid: {
              type: "integer",
              enum: [0, 1, 2, 3],
              description: "0 not flagged, 1 info, 2 important, 3 follow-up.",
            },
            labelid: {
              ...ID,
              description: "A label's `labelId`, from `list-labels`.",
            },
            threadId: ID,
            sortBy: { type: "string", enum: ["date", "messageId", "size"] },
            sortorder: {
              type: "boolean",
              description:
                "True for ascending order; the default is descending.",
            },
            includeto: { type: "boolean" },
            includesent: { type: "boolean" },
            includearchive: { type: "boolean" },
            attachedMails: {
              type: "boolean",
              description: "True to list only messages with attachments.",
            },
            flaggedMails: { type: "boolean" },
            respondedMails: { type: "boolean" },
            threadedMails: { type: "boolean" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGES,
    request: { method: "GET", path: "/api/accounts/{accountId}/messages/view" },
    examples: [
      {
        input: {
          path: { accountId: "2560636000000008002" },
          query: {
            folderId: "2560636000000008014",
            status: "unread",
            limit: 20,
          },
        },
      },
    ],
  },
  {
    name: "search-messages",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "Search a mailbox with Zoho's search syntax.",
      description:
        'Searches the whole mailbox for messages. `searchKey` joins conditions with `::`: `entire:payroll::has:attachment`, `sender:billing@acme.example::subject:invoice`, `to:ana@acme.example::fromDate:01-Jan-2026`. Parameters are `entire`, `content`, `sender`, `to`, `cc`, `subject`, `fileName`, `fileContent`, `has` (`attachment`, `flags`, `convo`), `in:<folder name>`, `label:<label name>`, `fromDate`/`toDate` (`DD-MMM-YYYY`) and `inclspamtrash:true`; quote a phrase: `entire:"quarterly report"`.',
      notes: [
        "By default only messages received more than two minutes ago are searched; `receivedTime` moves that limit.",
      ],
    },
    input: {
      type: "object",
      properties: {
        path: inAccount.path,
        query: {
          type: "object",
          properties: {
            searchKey: { type: "string", minLength: 1 },
            receivedTime: {
              type: "integer",
              description:
                "Only messages received before this time, in Unix milliseconds.",
            },
            start: START,
            limit: LIMIT,
            includeto: { type: "boolean" },
          },
          required: ["searchKey"],
        },
      },
      required: ["path", "query"],
      additionalProperties: false,
    },
    pagination: PAGES,
    request: {
      method: "GET",
      path: "/api/accounts/{accountId}/messages/search",
    },
    examples: [
      {
        input: {
          path: { accountId: "2560636000000008002" },
          query: {
            searchKey: "sender:billing@acme.example::has:attachment",
            limit: 20,
          },
        },
      },
    ],
  },
  {
    name: "get-message",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "Get the metadata of one message.",
      description:
        "Returns a message's sender, recipients, subject, summary, size, times and flags, without its body. `get-message-content` returns the body.",
    },
    input: {
      type: "object",
      properties: inMessage,
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/accounts/{accountId}/folders/{folderId}/messages/{messageId}/details",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            folderId: "2560636000000008014",
            messageId: "1709876190693100009",
          },
        },
      },
    ],
  },
  {
    name: "get-message-content",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "Read the body of one message.",
      description:
        "Returns the message's content as HTML. For a message in a conversation, `includeBlockContent` also returns the quoted earlier messages, separately from the new text.",
    },
    input: {
      type: "object",
      properties: {
        ...inMessage,
        query: {
          type: "object",
          properties: { includeBlockContent: { type: "boolean" } },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/accounts/{accountId}/folders/{folderId}/messages/{messageId}/content",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            folderId: "2560636000000008014",
            messageId: "1709876190693100009",
          },
        },
      },
    ],
  },
  {
    name: "get-message-headers",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "Get the internet headers of one message.",
      description:
        "Returns the message's headers (`Received`, `Message-ID`, `Authentication-Results` and the rest), raw by default or as JSON with `raw: false`. The `Message-ID` is what `send-message`'s `inReplyTo` takes.",
    },
    input: {
      type: "object",
      properties: {
        ...inMessage,
        query: {
          type: "object",
          properties: { raw: { type: "boolean" } },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/accounts/{accountId}/folders/{folderId}/messages/{messageId}/header",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            folderId: "2560636000000008014",
            messageId: "1709876190693100009",
          },
        },
      },
    ],
  },
  {
    name: "get-attachment-info",
    effect: "read",
    meta: {
      group: "Messages",
      summary: "List the attachments of one message.",
      description:
        "Returns each attachment's name, size and id, and with `includeInline` the inline images. The content of an attachment cannot be downloaded through this provider.",
    },
    input: {
      type: "object",
      properties: {
        ...inMessage,
        query: {
          type: "object",
          properties: { includeInline: { type: "boolean" } },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/api/accounts/{accountId}/folders/{folderId}/messages/{messageId}/attachmentinfo",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            folderId: "2560636000000008014",
            messageId: "1709876190693100009",
          },
        },
      },
    ],
  },
  {
    name: "send-message",
    effect: "write",
    meta: {
      group: "Sending",
      summary: "Send an email, schedule one, or save a draft.",
      description:
        'Sends a new message from one of the mailbox\'s addresses. With `mode: "draft"` (or `"template"`) the message is saved and not sent, which lets a person review it before it leaves; `inReplyTo` and `refHeader` (Message-IDs from `get-message-headers`) keep a draft in its thread. To answer a message in its thread and have it sent, use `reply-to-message`.',
      notes: [
        "Without `mode` the message is sent at once (or when `isSchedule` says) to real recipients.",
      ],
    },
    input: {
      type: "object",
      properties: {
        ...inAccount,
        body: {
          type: "object",
          properties: {
            fromAddress: {
              type: "string",
              minLength: 1,
              description:
                "An address of the mailbox, from `list-accounts` (`sendMailDetails[].fromAddress`).",
            },
            toAddress: EMAILS,
            ccAddress: EMAILS,
            bccAddress: EMAILS,
            subject: { type: "string" },
            content: {
              type: "string",
              description:
                "The body, as HTML unless `mailFormat` is `plaintext`.",
            },
            mailFormat: { type: "string", enum: ["html", "plaintext"] },
            askReceipt: { type: "string", enum: ["yes", "no"] },
            mode: {
              type: "string",
              enum: ["draft", "template"],
              description:
                "Saves the message as a draft or a template instead of sending it.",
            },
            inReplyTo: {
              type: "string",
              description:
                "The Message-ID header of the message that a draft answers.",
            },
            refHeader: {
              type: "string",
              description:
                "The Message-IDs of the earlier messages of the thread, space-separated, oldest first.",
            },
            ...SCHEDULING,
          },
          required: ["fromAddress", "toAddress"],
          additionalProperties: false,
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/api/accounts/{accountId}/messages" },
    examples: [
      {
        input: {
          path: { accountId: "2560636000000008002" },
          body: {
            fromAddress: "rebecca@zylker.example",
            toAddress: "paula@zylker.example",
            subject: "Quote for 1000 users",
            content: "<p>Hi Paula, the quote is attached to the thread.</p>",
            mode: "draft",
          },
        },
      },
    ],
  },
  {
    name: "reply-to-message",
    effect: "write",
    meta: {
      group: "Sending",
      summary: "Reply to a message, in its thread.",
      description:
        "Sends a reply to the message, from one of the mailbox's addresses. Read the message first with `get-message-content`, and address the reply to its sender (`fromAddress` of `get-message`).",
      notes: [
        "The reply is sent at once, or when `isSchedule` says, to real recipients.",
      ],
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { accountId, messageId },
          required: ["accountId", "messageId"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["reply"] },
            fromAddress: { type: "string", minLength: 1 },
            toAddress: EMAILS,
            ccAddress: EMAILS,
            bccAddress: EMAILS,
            subject: { type: "string" },
            content: {
              type: "string",
              description:
                "The reply, as HTML unless `mailFormat` is `plaintext`.",
            },
            mailFormat: { type: "string", enum: ["html", "plaintext"] },
            askReceipt: { type: "string", enum: ["yes", "no"] },
            ...SCHEDULING,
          },
          required: ["action", "fromAddress", "toAddress"],
          additionalProperties: false,
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/api/accounts/{accountId}/messages/{messageId}",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            messageId: "1709876190693100009",
          },
          body: {
            action: "reply",
            fromAddress: "rebecca@zylker.example",
            toAddress: "paula@zylker.example",
            subject: "Re: Quote for 1000 users",
            content: "<p>Thanks Paula, approved.</p>",
          },
        },
      },
    ],
  },
  {
    name: "update-messages",
    effect: "write",
    meta: {
      group: "Organizing",
      summary:
        "Mark messages read or unread, archive them, or move them to a folder.",
      description:
        "Applies one change to several messages (`messageId`) or whole conversations (`threadId`) at once. `mode` is `markAsRead`, `markAsUnread`, `archiveMails`, or `moveMessage`, which needs `destfolderId` (a folder from `list-folders`; the Trash folder moves messages to Trash).",
    },
    input: {
      type: "object",
      properties: {
        ...inAccount,
        body: {
          type: "object",
          properties: {
            mode: {
              type: "string",
              enum: [
                "markAsRead",
                "markAsUnread",
                "archiveMails",
                "moveMessage",
              ],
            },
            messageId: IDS,
            threadId: IDS,
            destfolderId: {
              ...ID,
              description:
                "Required for `moveMessage`: the folder that the messages go to.",
            },
          },
          required: ["mode"],
          additionalProperties: false,
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "PUT", path: "/api/accounts/{accountId}/updatemessage" },
    examples: [
      {
        input: {
          path: { accountId: "2560636000000008002" },
          body: { mode: "markAsRead", messageId: ["1709876190693100009"] },
        },
      },
    ],
  },
  {
    name: "trash-message",
    effect: "write",
    meta: {
      group: "Organizing",
      summary: "Move one message to Trash.",
      description:
        "Moves the message to the Trash folder, where it stays recoverable until Trash is emptied. A message already in Trash is deleted for good by Zoho, so list the folder first.",
    },
    input: {
      type: "object",
      properties: inMessage,
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "DELETE",
      path: "/api/accounts/{accountId}/folders/{folderId}/messages/{messageId}",
    },
    examples: [
      {
        input: {
          path: {
            accountId: "2560636000000008002",
            folderId: "2560636000000008014",
            messageId: "1709876190693100009",
          },
        },
      },
    ],
  },
];

export const zohoMail: ProviderDefinition = {
  name: "zoho-mail",
  meta: {
    title: "Zoho Mail",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A member's Zoho Mail mailbox: search and read mail, send and reply, save drafts, and mark, archive, move or trash messages.",
    homepage: "https://www.zoho.com/mail/",
    documentation: "https://www.zoho.com/mail/help/api/",
    ask: [
      {
        say: "Search my Zoho Mail for unread messages from billing@acme.example and summarize them.",
        operation: "search-messages",
      },
      {
        say: "Save a draft reply to Paula's quote email so I can review it.",
        operation: "send-message",
      },
      {
        say: "Mark the processed receipts as read and archive them.",
        operation: "update-messages",
      },
    ],
    limits: [
      'Sending and replying reach real recipients at once; save a draft (`send-message` with `mode: "draft"`) when a person should review first.',
      "Permanent deletion, organization administration and attachment downloads are excluded; `trash-message` keeps mail recoverable.",
      "Connected via Zoho OAuth 2.0 against the US Zoho data center (`accounts.zoho.com` / `mail.zoho.com`) with automatic 1-hour access-token renewal.",
      "Message and folder ids go to the API as digit strings, so take them from a listing.",
    ],
    keySource: {
      url: "https://api-console.zoho.com",
      steps: [
        "Open Zoho API Console and create a Server-based Application.",
        "Add your Duang OAuth callback URL (`https://duang.ai/connect/callback` or your self-hosted `/connect/callback`) as an Authorized Redirect URI.",
        "Save the Client ID and Client Secret once on the Duang connect page, then approve Zoho Mail in the browser.",
      ],
    },
  },
  hosts: HOSTS,
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "zoho",
      authorizeUrl: "https://accounts.zoho.com/oauth/v2/auth",
      tokenUrl: "https://accounts.zoho.com/oauth/v2/token",
      scopes: OAUTH_SCOPES,
      scopeSeparator: ",",
      authorizeParams: { access_type: "offline", prompt: "consent" },
      pkce: false,
      clientAuth: "body",
      clientOwnership: "team",
      extractTokens: extractZohoTokens,
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) =>
          at(account, "email") ?? at(account, "name") ?? at(account, "sub"),
        avatar: (account) => at(account, "picture"),
      },
    },
    inject: [
      { in: "header", name: "Authorization", value: "Zoho-oauthtoken {key}" },
    ],
  },
  // Zoho answers 401 for a token it does not honor (`INVALID_OAUTHTOKEN`), which the engine reads
  // as a refused credential by default, and 403 for a scope the refresh token lacks or an action
  // the member may not do, which is not the connection's to mend.
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  operations: rawOperations,
};
