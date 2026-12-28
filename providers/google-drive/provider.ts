import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Google Drive: a member's Google Drive and Shared Drives — searching and listing files and
// folders, inspecting metadata, creating folders or workspace files, moving/renaming/trashing
// items, managing sharing permissions, reading revisions, and posting comments — through the
// Google Drive API v3 via Google OAuth (`app: "google"`).
//
// Permanent deletion (`files.delete` / `files.emptyTrash`) and raw binary upload/download streams
// are intentionally excluded: use `update-file` with `trashed: true` for recoverable removal, and
// pair with `google-docs` or `google-sheets` to read and edit workspace document content.
//
// The deployer registers the Google OAuth app (`OAUTH_GOOGLE_CLIENT_ID` and
// `OAUTH_GOOGLE_CLIENT_SECRET`) with the Google Drive API enabled in Google Cloud Console.

const ORIGIN = "https://www.googleapis.com/drive/v3";
const DRIVE = "https://www.googleapis.com/auth/drive";

const PAGE_TOKEN: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    if (typeof token !== "string" || token.length === 0) return null;
    return { query: { ...input.query, pageToken: token } };
  },
};

const rawOperations: OperationDefinition[] = [
  // Files & Folders
  {
    name: "list-files",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Files & Folders",
      summary: "Search and list files and folders in Google Drive.",
      description:
        "Searches My Drive and Shared Drives using Drive query syntax in `q` (e.g. `name contains 'Roadmap' and trashed = false`, or `mimeType = 'application/vnd.google-apps.document'`). Pass `fields` such as `nextPageToken, files(id, name, mimeType, modifiedTime, webViewLink, parents)` to choose returned metadata.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            q: {
              type: "string",
              description: "Google Drive query expression.",
            },
            fields: {
              type: "string",
              description: "Partial response field mask.",
            },
            orderBy: {
              type: "string",
              description:
                "Comma-separated sort keys (e.g. `modifiedTime desc`).",
            },
            pageSize: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
            corpora: {
              type: "string",
              enum: ["user", "drive", "domain", "allDrives"],
            },
            driveId: { type: "string" },
            includeItemsFromAllDrives: { type: "boolean" },
            supportsAllDrives: { type: "boolean" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/files" },
    examples: [
      {
        input: {
          query: {
            q: "trashed = false",
            pageSize: 20,
            orderBy: "modifiedTime desc",
            fields:
              "nextPageToken, files(id, name, mimeType, modifiedTime, webViewLink)",
            includeItemsFromAllDrives: true,
            supportsAllDrives: true,
          },
        },
      },
    ],
  },
  {
    name: "get-file",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Files & Folders",
      summary: "Get metadata for a file or folder by ID.",
      description:
        "Fetches metadata for a Google Drive file or folder. Specify `fields` (e.g. `id, name, mimeType, parents, webViewLink, owners, modifiedTime`) to retrieve fields beyond Google's minimal default.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
          },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/files/{fileId}" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: {
            fields: "id, name, mimeType, parents, modifiedTime, webViewLink",
            supportsAllDrives: true,
          },
        },
      },
    ],
  },
  {
    name: "create-file",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Files & Folders",
      summary: "Create a folder or blank Google Workspace file.",
      description:
        "Creates a metadata-only Drive resource—most commonly a folder (`mimeType: 'application/vnd.google-apps.folder'`) or an empty Google Doc/Sheet/Slide inside specified `parents`.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            mimeType: { type: "string" },
            parents: { type: "array", items: { type: "string" } },
            description: { type: "string" },
          },
          required: ["name"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/files" },
    examples: [
      {
        input: {
          body: {
            name: "Q4 Customer Research",
            mimeType: "application/vnd.google-apps.folder",
          },
        },
      },
    ],
  },
  {
    name: "update-file",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Files & Folders",
      summary: "Rename, move, star, or trash a file or folder.",
      description:
        "Updates metadata on a file or folder. Pass `addParents` / `removeParents` in `query` to move between folders, or `body.trashed: true` to move the file to Trash.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
          },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            addParents: { type: "string" },
            removeParents: { type: "string" },
            fields: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
            description: { type: "string" },
            starred: { type: "boolean" },
            trashed: { type: "boolean" },
          },
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "PATCH", path: "/files/{fileId}" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          body: { name: "Q4 Customer Research (Final)" },
        },
      },
    ],
  },
  {
    name: "copy-file",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Files & Folders",
      summary: "Duplicate an existing file (e.g. from a template).",
      description:
        "Creates a copy of a Drive file with an optional new `name` and destination `parents`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
          },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
            parents: { type: "array", items: { type: "string" } },
            description: { type: "string" },
          },
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/files/{fileId}/copy" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleTemplateId123" },
          body: { name: "Acme Corp — Proposal" },
        },
      },
    ],
  },

  // Shared Drives
  {
    name: "list-drives",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Shared Drives",
      summary: "List Shared Drives accessible to the member.",
      description:
        "Returns Google Workspace Shared Drives with their IDs and names.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            q: { type: "string" },
            pageSize: { type: "integer", minimum: 1, maximum: 100 },
            pageToken: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/drives" },
    examples: [{ input: { query: { pageSize: 20 } } }],
  },
  {
    name: "get-drive",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Shared Drives",
      summary: "Retrieve metadata for a Shared Drive by ID.",
      description: "Fetches details of a single Google Workspace Shared Drive.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            driveId: { type: "string", minLength: 1 },
          },
          required: ["driveId"],
          additionalProperties: false,
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/drives/{driveId}" },
    examples: [{ input: { path: { driveId: "0AExampleSharedDrive" } } }],
  },

  // Permissions & Sharing
  {
    name: "list-permissions",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Permissions & Sharing",
      summary: "List who has access to a file or folder.",
      description:
        "Lists permission entries (users, groups, domains, or public links) and their roles on a file or folder.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
          },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            pageSize: { type: "integer", minimum: 1, maximum: 100 },
            pageToken: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/files/{fileId}/permissions" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: {
            fields: "permissions(id, type, role, emailAddress, displayName)",
          },
        },
      },
    ],
  },
  {
    name: "create-permission",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Permissions & Sharing",
      summary: "Share a file or folder with a user, group, or domain.",
      description:
        "Grants `reader`, `commenter`, or `writer` access to a user, group, domain, or anyone on a Drive file or folder.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
          },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            sendNotificationEmail: { type: "boolean" },
            emailMessage: { type: "string" },
            supportsAllDrives: { type: "boolean" },
          },
        },
        body: {
          type: "object",
          properties: {
            type: {
              type: "string",
              enum: ["user", "group", "domain", "anyone"],
            },
            role: {
              type: "string",
              enum: ["reader", "commenter", "writer"],
            },
            emailAddress: { type: "string" },
            domain: { type: "string" },
          },
          required: ["type", "role"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/files/{fileId}/permissions" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: { sendNotificationEmail: false },
          body: {
            type: "user",
            role: "reader",
            emailAddress: "alice@acme.example",
          },
        },
      },
    ],
  },
  {
    name: "delete-permission",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Permissions & Sharing",
      summary: "Revoke a sharing permission from a file or folder.",
      description: "Removes the specified permission ID from a file or folder.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            fileId: { type: "string", minLength: 1 },
            permissionId: { type: "string", minLength: 1 },
          },
          required: ["fileId", "permissionId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            supportsAllDrives: { type: "boolean" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    request: {
      method: "DELETE",
      path: "/files/{fileId}/permissions/{permissionId}",
    },
    examples: [
      {
        input: {
          path: {
            fileId: "1ExampleFileId123456",
            permissionId: "1234567890",
          },
        },
      },
    ],
  },

  // Comments, Revisions & Storage
  {
    name: "list-comments",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Comments & Revisions",
      summary: "List comments on a Google Drive file.",
      description:
        "Returns comments and replies on a file. Pass `fields` such as `comments(id, content, author/displayName, resolved, createdTime)`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { fileId: { type: "string", minLength: 1 } },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            includeDeleted: { type: "boolean" },
            pageSize: { type: "integer", minimum: 1, maximum: 100 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/files/{fileId}/comments" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: {
            fields: "comments(id, content, author/displayName, resolved)",
          },
        },
      },
    ],
  },
  {
    name: "create-comment",
    effect: "write",
    scopes: [DRIVE],
    meta: {
      group: "Comments & Revisions",
      summary: "Add a comment to a Google Drive file.",
      description: "Posts a new comment on the specified file.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { fileId: { type: "string", minLength: 1 } },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            content: { type: "string", minLength: 1 },
          },
          required: ["content"],
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/files/{fileId}/comments" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: { fields: "id, content, createdTime" },
          body: { content: "Updated revenue figures from Q4 ledger." },
        },
      },
    ],
  },
  {
    name: "list-revisions",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Comments & Revisions",
      summary: "List version history revisions of a file.",
      description:
        "Returns revision timestamps and modifying users for a file.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: { fileId: { type: "string", minLength: 1 } },
          required: ["fileId"],
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            pageSize: { type: "integer", minimum: 1, maximum: 1000 },
            pageToken: { type: "string" },
          },
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    pagination: PAGE_TOKEN,
    request: { method: "GET", path: "/files/{fileId}/revisions" },
    examples: [
      {
        input: {
          path: { fileId: "1ExampleFileId123456" },
          query: {
            fields:
              "revisions(id, modifiedTime, lastModifyingUser/emailAddress)",
          },
        },
      },
    ],
  },
  {
    name: "get-about",
    effect: "read",
    scopes: [DRIVE],
    meta: {
      group: "Comments & Revisions",
      summary: "Get Drive account info and storage quota usage.",
      description:
        "Returns the authenticated Drive user and storage quota metrics. `fields` is required by Google (e.g. `user, storageQuota`).",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            fields: { type: "string", minLength: 1 },
          },
          required: ["fields"],
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/about" },
    examples: [{ input: { query: { fields: "user, storageQuota" } } }],
  },
];

export const googleDrive: ProviderDefinition = {
  name: "google-drive",
  meta: {
    title: "Google Drive",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A member's Google Drive and Shared Drives: search files, inspect metadata, create folders, copy templates, share and comment.",
    homepage: "https://drive.google.com",
    documentation: "https://developers.google.com/workspace/drive/api",
    ask: [
      {
        say: "Search Google Drive for all Q4 pricing documents modified in the last 30 days.",
        operation: "list-files",
      },
      {
        say: "Create a folder for the Acme deal and copy our proposal template into it.",
        operation: "copy-file",
      },
      {
        say: "Check who currently has access to our board deck and remove external links.",
        operation: "list-permissions",
      },
    ],
    limits: [
      "Permanent deletion and raw binary upload/download are excluded; use `update-file` (`trashed: true`) for trash and `google-docs` / `google-sheets` for content.",
      "Sharing permissions take effect immediately; specify `sendNotificationEmail: false` when adding silent access.",
      "The Drive API uses a Google Restricted Scope (`drive`), which requires enabling Google Drive API and OAuth scope approval in the deployer's Google Cloud project.",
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
        DRIVE,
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
