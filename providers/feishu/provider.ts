import type { ProviderDefinition } from "@duang-ai/engine/definition";
import {
  feishuAppFields,
  feishuFailure,
  feishuOAuth,
  feishuOperations,
  feishuTokenExchange,
} from "../feishu-shared";
import { logo } from "./logo";

// Feishu (China) Open Platform API (`open.feishu.cn`): connected via a team's internal app
// (`appId` + `appSecret`), which the vault automatically exchanges for a 2-hour
// `tenant_access_token` and renews before expiry. Covers group chats and messages, Docx documents
// (read, create, block edits), Wiki spaces, Bitable tables, Calendar events, and Contact directory
// lookups. Excludes admin role changes and permanent deletion endpoints.

const HOST = "https://open.feishu.cn";

export const feishu: ProviderDefinition = {
  name: "feishu",
  meta: {
    title: "Feishu",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Feishu workspace: email, chats and messages, Docx documents, Wiki spaces, Bitable tables, calendars and directory lookups.",
    homepage: HOST,
    documentation: "https://open.feishu.cn/document/home/index",
    ask: [
      {
        say: "Read the last 20 messages from our Feishu release chat.",
        operation: "list-messages",
      },
      {
        say: "Search active deals in our Feishu Bitable CRM table.",
        operation: "search-bitable-records",
      },
      {
        say: "Extract the raw text of our Feishu product spec document.",
        operation: "get-document-raw-content",
      },
    ],
    limits: [
      "Email requires a custom app. OAuth shares the signed-in mailbox with the Duang team; app credentials share all mailboxes in the granted data range.",
      "Targets Feishu China (`open.feishu.cn`); international Lark tenants use the separate `lark` connector (`open.larksuite.com`).",
      "Admin permission changes and permanent message or document deletion endpoints are excluded.",
    ],
    keySource: {
      url: "https://open.feishu.cn/app",
      steps: [
        "Create or select an internal app in the Feishu Open Platform console and grant the scopes needed (`im:message`, `docx:document`, `wiki:wiki:readonly`, `bitable:app`, `calendar:calendar`).",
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
    oauth: feishuOAuth("feishu", "https://accounts.feishu.cn", HOST),
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: feishuFailure,
  operations: feishuOperations("Feishu"),
};
