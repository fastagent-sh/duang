import type { ProviderDefinition } from "@duang-ai/engine/definition";
import {
  feishuAppFields,
  feishuFailure,
  feishuOAuth,
  feishuOperations,
  feishuTokenExchange,
} from "../feishu-shared";
import { logo } from "./logo";

// Lark (International) Open Platform API (`open.larksuite.com`): connected via a team's internal
// app (`appId` + `appSecret`), which the vault automatically exchanges for a 2-hour
// `tenant_access_token` and renews before expiry. Shares the exact Open Platform REST schema with
// Feishu on the international host.

const HOST = "https://open.larksuite.com";

export const lark: ProviderDefinition = {
  name: "lark",
  meta: {
    title: "Lark",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Lark workspace: email, chats and messages, Docx documents, Wiki spaces, Bitable tables, calendars and directory lookups.",
    homepage: HOST,
    documentation: "https://open.larksuite.com/document/home/index",
    ask: [
      {
        say: "Read the last 20 messages from our Lark release chat.",
        operation: "list-messages",
      },
      {
        say: "Search active deals in our Lark Base table.",
        operation: "search-bitable-records",
      },
      {
        say: "Extract the raw text of our Lark product spec document.",
        operation: "get-document-raw-content",
      },
    ],
    limits: [
      "Email requires a custom app. OAuth shares the signed-in mailbox with the Duang team; app credentials share all mailboxes in the granted data range.",
      "Targets international Lark (`open.larksuite.com`); China Feishu tenants use the separate `feishu` connector (`open.feishu.cn`).",
      "Admin permission changes and permanent message or document deletion endpoints are excluded.",
    ],
    keySource: {
      url: "https://open.larksuite.com/app",
      steps: [
        "Create or select a custom app in the Lark Developer Console and grant the scopes needed (`im:message`, `docx:document`, `wiki:wiki:readonly`, `bitable:app`, `calendar:calendar`).",
        "For OAuth, enable user permissions for reading emails, addresses, bodies and subjects, then publish the app. For app credentials, limit mail data access to the intended mailboxes.",
        "Copy the app's `App ID` (`cli_...`) and `App Secret` from Credentials & Basic Info.",
        "Save them in your Duang team vault; Duang automatically issues and renews `tenant_access_token` every 2 hours.",
      ],
    },
  },
  hosts: [HOST],
  headers: { Accept: "application/json" },
  auth: {
    fields: feishuAppFields,
    tokenExchange: feishuTokenExchange(HOST),
    oauth: feishuOAuth("lark", "https://accounts.larksuite.com", HOST),
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: feishuFailure,
  operations: feishuOperations("Lark"),
};
