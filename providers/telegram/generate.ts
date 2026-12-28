// Writes the operations of providers/telegram from the OpenAPI document that APIs.guru keeps for the
// Telegram Bot API.
//
//   bun providers/telegram/generate.ts && bunx biome check --write providers/telegram
//
// The bot's token is part of the address of every request (`/bot<token>/sendMessage`), which the
// connection puts there, so it is not an input.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (a webhook's secret token) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "telegram",
  source: "Telegram Bot API (APIs.guru)",
  url: "https://api.apis.guru/v2/specs/telegram.org/5.0.0/openapi.json",
  // A message carries `passport_data` when a user sends their passport to the bot, which is
  // encrypted for the bot; every method that answers with a message would otherwise be left out.
  keep: () => true,
  rename: ({ path }) =>
    path
      .slice(1)
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .toLowerCase(),
  group: ({ path }) => {
    const name = path.slice(1);
    if (/^(send|forward|copy|edit|stop|delete(Message|Messages))/.test(name))
      return "Messages";
    if (/Sticker/.test(name)) return "Stickers";
    if (/^(ban|kick|restrict|promote|unban)/.test(name)) return "Moderation";
    if (
      /Chat|^(leave|pin|unpin|export|approve|decline|create|revoke)/.test(name)
    )
      return "Chats";
    if (/^answer/.test(name)) return "Answering queries";
    return "Bot";
  },
  prepareDocument: (document) => {
    document.servers = [{ url: "https://api.telegram.org" }];
  },
});
