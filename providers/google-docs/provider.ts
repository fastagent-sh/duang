import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Google Docs: the documents a member has, through Google's Google Docs API (version 1): reading a
// document's text and structure, creating a document and editing it. It is the member's own
// account, reached by approving it at Google, so it is served only by the team's connection and is
// never priced or routed.
//
// The operations are Google's own discovery document (see generate.ts), read as a team's import of
// it is. A document is named by its id, which is in its address. The connection does not ask for
// Google Drive, so it cannot list or search a member's files.
//
// Written from the document: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Google Docs API on in its project.

const DOCUMENTS = "https://www.googleapis.com/auth/documents";

const operations: OperationDefinition[] = operationsOf(generated).map(
  (operation) => ({ ...operation, scopes: [DOCUMENTS] }),
);

export const googleDocs: ProviderDefinition = {
  name: "google-docs",
  meta: {
    title: "Google Docs",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A member's Google Docs: reading a document's text and structure, creating documents and editing them.",
    homepage: "https://docs.google.com",
    documentation: "https://developers.google.com/workspace/docs",
    ask: [
      {
        say: "Read our onboarding document and summarize it.",
        operation: "documents.get",
      },
      {
        say: "Create a document for today's meeting notes with these bullet points.",
        operation: "documents.create",
      },
      {
        say: "Replace every {{client}} in our proposal template with Acme.",
        operation: "documents.batch-update",
      },
    ],
    limits: [
      "It cannot list or search a member's documents: a document is named by its id, which is in its address after `/d/`.",
      "Editing a document changes it at once, for everyone who has it open; the API has no undo, though Google Docs keeps a version history.",
      "It reads and edits a document's content, not its comments, suggestions' authors or sharing.",
      "Every call spends the quota of the Google project the deployer registered, and Google limits reads and writes per minute.",
    ],
  },
  hosts: ["https://docs.googleapis.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    oauth: {
      app: "google",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      // The email scope in full: Google names what it granted that way, and a connection is
      // checked against what was granted.
      scopes: [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        DOCUMENTS,
      ],
      // A refresh token comes only with offline access, and only on a consent screen that was
      // shown, which a member who approved before would otherwise skip.
      authorizeParams: { access_type: "offline", prompt: "consent" },
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
        avatar: (account) => at(account, "picture"),
      },
    },
  },
  // Google answers 403 both when the token lacks a scope and when the call is one the account may
  // not make (a document it cannot edit, a quota that is spent). Only the first is the
  // connection's to mend.
  failure: ({ response }) => {
    if (response.status !== 403) return undefined;
    return at(response.body, "error", "details", 0, "reason") ===
      "ACCESS_TOKEN_SCOPE_INSUFFICIENT" ||
      at(response.body, "error", "errors", 0, "reason") ===
        "insufficientPermissions"
      ? "missing_scopes"
      : "provider_rejected";
  },
  operations,
};
