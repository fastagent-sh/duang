import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Discord: a team's Discord servers through a bot the team made: channels and threads, messages and reactions, members, roles, bans, invites, scheduled events, stickers, emoji, and the bot's application commands, through Discord's HTTP API with a bot token that a member pastes. It acts as the bot, in the servers the bot was added to, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Discord with a credential.
// Discord answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the bot's permissions in a server or channel do not allow (Missing Access, Missing Permissions), which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const discord: ProviderDefinition = {
  name: "discord",
  meta: {
    title: "Discord",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Discord bot: servers, channels and threads, messages and reactions, members, roles, bans, invites and scheduled events.",
    homepage: "https://discord.com",
    documentation: "https://docs.discord.com/developers/reference",
    ask: [
      {
        say: "Post the release notes in the announcements channel.",
        operation: "create-message",
      },
      {
        say: "What were the last 50 messages in the support channel?",
        operation: "list-messages",
      },
      {
        say: "Give the member 1234 the moderator role.",
        operation: "update-guild-member",
      },
    ],
    limits: [
      "It acts as the bot, only in servers the bot was added to, and only with the permissions the server gave it.",
      "It cannot use webhooks, which are addressed by a token, or the OAuth exchange, or read the bot token.",
      "It cannot upload files, which take a multipart body; a message can carry text, embeds and links.",
    ],
    keySource: {
      url: "https://discord.com/developers/applications",
      steps: [
        "Open the Developer Portal, choose the application, and go to Bot.",
        "Reset the token if it was never copied, and copy the new one.",
        "Add the bot to the server with an invite from OAuth2, with only the permissions it needs.",
      ],
    },
  },
  hosts: ["https://discord.com/api/v10"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bot {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
