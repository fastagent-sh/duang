// Writes the operations of providers/microsoft365 from the OpenAPI document that Microsoft
// publishes for Microsoft Graph (version 1.0), which has 11,000 paths for everything that Graph
// reaches, from Entra ID and Intune to Teams. Only what a team works in each day is kept: the
// signed-in user's mail, calendar, contacts, files, to-do lists and Planner plans, the Teams
// chats and channels the user is in, and the user and group directory. The rest is another
// provider's work (administration, device management, security, education) and is chosen by the
// paths below.
//
//   bun providers/microsoft365/generate.ts && bunx biome check --write providers/microsoft365
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (passwords, keys and certificates of applications and users) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

const WANTED = [
  /^\/me$/,
  /^\/users$/,
  /^\/users\/\{user-id\}$/,
  /^\/me\/(messages|mailFolders|events|calendars|contacts|contactFolders)(\/\{[^/]+\})?$/,
  /^\/me\/(messages|events)\/\{[^/]+\}\/(attachments|send|reply|replyAll|forward|move|copy|createReply|createReplyAll|createForward|accept|decline|tentativelyAccept|cancel|snooze|dismissReminder)(\/\{[^/]+\})?$/,
  /^\/me\/mailFolders\/\{[^/]+\}\/(messages|childFolders)(\/\{[^/]+\})?$/,
  /^\/me\/calendars\/\{[^/]+\}\/events(\/\{[^/]+\})?$/,
  /^\/me\/(sendMail|findMeetingTimes|calendarView)$/,
  /^\/me\/calendar$/,
  /^\/me\/drive$/,
  /^\/me\/drive\/(root|recent|sharedWithMe|special\/[^/]+)$/,
  /^\/drives\/\{drive-id\}(\/(root|list))?$/,
  /^\/drives\/\{drive-id\}\/items\/\{driveItem-id\}$/,
  /^\/drives\/\{drive-id\}\/items\/\{driveItem-id\}\/(children|createLink|copy|createUploadSession|preview|invite|permissions|versions|thumbnails)(\/\{[^/]+\})?$/,
  /^\/drives\/\{drive-id\}\/root\/(children|search\(q='\{q\}'\))$/,
  /^\/me\/todo\/lists(\/\{todoTaskList-id\})?$/,
  /^\/me\/todo\/lists\/\{todoTaskList-id\}\/tasks(\/\{todoTask-id\})?$/,
  /^\/planner\/(plans|tasks|buckets)(\/\{[^/]+\})?$/,
  /^\/planner\/plans\/\{plannerPlan-id\}\/(tasks|buckets)$/,
  /^\/me\/(joinedTeams|chats)$/,
  /^\/teams\/\{team-id\}$/,
  /^\/teams\/\{team-id\}\/(channels|members)(\/\{[^/]+\})?$/,
  /^\/teams\/\{team-id\}\/channels\/\{channel-id\}\/(messages|members)(\/\{[^/]+\})?$/,
  /^\/teams\/\{team-id\}\/channels\/\{channel-id\}\/messages\/\{chatMessage-id\}\/replies(\/\{[^/]+\})?$/,
  /^\/chats(\/\{chat-id\})?$/,
  /^\/chats\/\{chat-id\}\/(messages|members)(\/\{[^/]+\})?$/,
  /^\/groups$/,
  /^\/groups\/\{group-id\}$/,
  /^\/groups\/\{group-id\}\/(members|owners)$/,
  /^\/sites$/,
  /^\/sites\/\{site-id\}$/,
  /^\/sites\/\{site-id\}\/(lists|drives)$/,
  /^\/sites\/\{site-id\}\/lists\/\{list-id\}\/items(\/\{listItem-id\})?$/,
];

await generateApp({
  provider: "microsoft365",
  source: "microsoftgraph/msgraph-metadata openapi/v1.0/openapi.yaml",
  url: "https://raw.githubusercontent.com/microsoftgraph/msgraph-metadata/master/openapi/v1.0/openapi.yaml",
  shareDefs: true,
  // Graph's drive, site, list item and channel schemas carry `webPushEncryptionSecret`, the secret
  // of a push subscription that these answers do not fill; these operations are what a team uses
  // OneDrive, SharePoint and Teams for, so they are kept, and it is said in `limits`.
  // The user's own record and the directory's have `passwordProfile` and the keys of a user's
  // sign-in methods in their schema, which a read does not return; only the reads are kept.
  keep: ({ method, path }) =>
    /^\/(drives|sites|teams|me\/drive)/.test(path) ||
    (method === "GET" && /^\/(me|users(\/\{user-id\})?)$/.test(path)),
  prepareDocument: (document) => {
    const paths = document.paths as Record<string, unknown>;
    for (const path of Object.keys(paths))
      if (!WANTED.some((one) => one.test(path))) delete paths[path];
  },
});
