import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Microsoft 365: a member's Microsoft 365 account through Microsoft Graph (version 1.0): Outlook mail (read, draft, send, reply, forward, move, folders and attachments), calendar (events, meetings, invitations, free time search), contacts, OneDrive and SharePoint files (items, folders, links, permissions, versions, lists and list items), To Do lists and tasks, Planner plans, buckets and tasks, Teams (chats, channels and their messages and members), groups and the directory's users, with an authorization that the member grants in the browser. It acts as that member, so it is served only by the team's connection, and is never priced or routed. Administration (Entra ID, Intune, security, education) is not here.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Microsoft 365 with a credential.
// Microsoft Graph answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope or a permission the member or the tenant has not granted (many Teams and SharePoint operations need an administrator's consent), which is not the connection's to mend. Names are those of Graph's operations. A list is paged by `@odata.nextLink`, which is a full address and is not followed here. The deployer registers the app (OAUTH_MICROSOFT_CLIENT_ID and OAUTH_MICROSOFT_CLIENT_SECRET).

export const microsoft365: ProviderDefinition = {
  name: "microsoft365",
  meta: {
    title: "Microsoft 365",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A member's Microsoft 365 through Graph: Outlook mail and calendar, contacts, OneDrive and SharePoint files, To Do, Planner and Teams chats.",
    homepage: "https://www.microsoft.com/microsoft-365",
    documentation: "https://learn.microsoft.com/graph/api/overview",
    ask: [
      {
        say: "Send an email to ana@example.com saying the report is attached.",
        operation: "me.send-mail",
      },
      {
        say: "What meetings do I have tomorrow?",
        operation: "me.list-calendar-view",
      },
      {
        say: "Find a time next week when Ana and Ben are both free.",
        operation: "me.find-meeting-times",
      },
    ],
    limits: [
      "A mail sent, a meeting invitation or a Teams message reaches real people and cannot be recalled.",
      "It cannot upload or download a file's content, which is sent as a raw body, or read a user's passwords or sign-in methods.",
      "Some of the answers' objects carry the secret field of a push subscription, which Graph does not fill in them.",
    ],
  },
  hosts: ["https://graph.microsoft.com/v1.0"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "microsoft",
      authorizeUrl:
        "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
      tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
      scopes: [
        "offline_access",
        "User.Read",
        "User.ReadBasic.All",
        "Mail.ReadWrite",
        "Mail.Send",
        "Calendars.ReadWrite",
        "Contacts.ReadWrite",
        "Files.ReadWrite.All",
        "Sites.ReadWrite.All",
        "Tasks.ReadWrite",
        "Group.Read.All",
        "Chat.ReadWrite",
        "ChannelMessage.Send",
        "Channel.ReadBasic.All",
        "Team.ReadBasic.All",
        "TeamMember.Read.All",
      ],
      account: {
        url: "https://graph.microsoft.com/v1.0/me",
        subject: (account) => at(account, "id"),
        label: (account) =>
          at(account, "mail") ?? at(account, "userPrincipalName"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
