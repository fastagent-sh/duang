import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Google Sheets: the spreadsheets a member has, through Google's Google Sheets API (version 4):
// reading and writing the values of ranges, and changing a spreadsheet's sheets, formatting and
// charts. It is the member's own account, reached by approving it at Google, so it is served only
// by the team's connection and is never priced or routed.
//
// The operations are Google's own discovery document (see generate.ts), read as a team's import of
// it is. A spreadsheet is named by its id, which is in its address. The connection does not ask
// for Google Drive, so it cannot list or search a member's files.
//
// Written from the document: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Google Sheets API on in its project.

const SHEETS = "https://www.googleapis.com/auth/spreadsheets";

const operations: OperationDefinition[] = operationsOf(generated).map(
  (operation) => ({ ...operation, scopes: [SHEETS] }),
);

export const googleSheets: ProviderDefinition = {
  name: "google-sheets",
  meta: {
    title: "Google Sheets",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A member's Google Sheets: reading and writing the values of ranges, adding rows, and changing a spreadsheet's sheets and formatting.",
    homepage: "https://sheets.google.com",
    documentation: "https://developers.google.com/workspace/sheets",
    ask: [
      {
        say: "Read the signups in the first sheet of our tracking spreadsheet.",
        operation: "spreadsheets.values.get",
      },
      {
        say: "Add today's numbers as a new row at the bottom of the Metrics sheet.",
        operation: "spreadsheets.values.append",
      },
      {
        say: "Create a spreadsheet for this quarter's budget.",
        operation: "spreadsheets.create",
      },
    ],
    limits: [
      "It cannot list or search a member's spreadsheets: a spreadsheet is named by its id, which is in its address after `/d/`.",
      "Writing values over a range, clearing a range and deleting a sheet cannot be undone through the API.",
      "It reads a spreadsheet's values and structure, not its version history, comments or sharing.",
      "Every call spends the quota of the Google project the deployer registered, and Google limits reads and writes per minute.",
    ],
  },
  hosts: ["https://sheets.googleapis.com"],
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
        SHEETS,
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
  // not make (a spreadsheet it cannot edit, a quota that is spent). Only the first is the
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
