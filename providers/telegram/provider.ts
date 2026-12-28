import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Telegram Bot: a team's Telegram bot: sending messages, photos by file id or address, polls, locations and contacts, forwarding and copying, editing and deleting messages, reading the chats' details and members, moderating (restrict, ban, promote, pin) and managing the bot's commands, through the Telegram Bot API with the bot's token that a member pastes. It acts as the bot, in the chats it is in, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Telegram Bot with a credential.
// The bot's token is part of the address of every request, which the connection puts there. Telegram answers HTTP 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 when the bot is blocked by a user or removed from a chat, and 400 for what the chat or the message does not allow, which are rejections of the call. A message may carry `passport_data` when a user sends a passport to the bot; it is encrypted for the bot.

export const telegram: ProviderDefinition = {
  name: "telegram",
  meta: {
    title: "Telegram Bot",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Telegram bot: sending and editing messages, polls, chat details and members, moderation and the bot's commands.",
    homepage: "https://telegram.org",
    documentation: "https://core.telegram.org/bots/api",
    ask: [
      {
        say: "Send the deploy summary to the team chat.",
        operation: "send-message",
      },
      {
        say: "Pin the release announcement in the channel.",
        operation: "pin-chat-message",
      },
      {
        say: "Who are the administrators of the group?",
        operation: "get-chat-administrators",
      },
    ],
    limits: [
      "It acts as the bot, in the chats the bot was added to; a bot cannot message a user who has not started it.",
      "It cannot read the bot's webhook secret, and it can send files only by a file id or an address, not by uploading them.",
      "The bot's updates are read by a webhook or by polling, which are not requests and answers; this reaches only the calls the bot makes.",
    ],
    keySource: {
      url: "https://t.me/BotFather",
      steps: [
        "Open @BotFather in Telegram and send /newbot, or /token for an existing bot.",
        "Follow the prompts to name the bot.",
        "Copy the token BotFather gives; it looks like 123456:ABC-DEF.",
      ],
    },
  },
  hosts: ["https://api.telegram.org"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    inject: [{ in: "path", value: "/bot{key}" }],
  },
  operations: operationsOf(generated),
};
