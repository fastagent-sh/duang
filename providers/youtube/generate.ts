// Writes the operations of providers/youtube from the discovery documents that Google publishes
// for the YouTube Data API (version 3) and the YouTube Analytics API (version 2), which
// generate-app.ts reads as OpenAPI documents.
//
//   bun providers/youtube/generate.ts && bunx biome check --write providers/youtube
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

const DATA = "https://youtube.googleapis.com/$discovery/rest?version=v3";
const ANALYTICS =
  "https://youtubeanalytics.googleapis.com/$discovery/rest?version=v2";

/** What is left out by name (the name an operation has once its id is in kebab case), and why. */
const LEFT_OUT: Readonly<Record<string, string>> = {
  "captions.insert": "It uploads a file, which a request of JSON cannot",
  "captions.update": "It uploads a file, which a request of JSON cannot",
  "captions.download":
    "It downloads a file, which is not a request and an answer",
  "channel-banners.insert": "It uploads a file, which a request of JSON cannot",
  "playlist-images.insert": "It uploads a file, which a request of JSON cannot",
  "playlist-images.update": "It uploads a file, which a request of JSON cannot",
  "thumbnails.set": "It uploads a file, which a request of JSON cannot",
  "videos.insert": "It uploads a file, which a request of JSON cannot",
  "watermarks.set": "It uploads a file, which a request of JSON cannot",
  "youtube.v3.live-chat.messages.stream":
    "It is a stream kept open, not a request and an answer",
  "tests.insert": "It is for YouTube's own tests",
  "live-streams.insert":
    "Its answer holds the stream's key and ingestion address, which are credentials",
  "live-streams.list":
    "Its answer holds the stream's key and ingestion address, which are credentials",
  "live-streams.update":
    "Its answer holds the stream's key and ingestion address, which are credentials",
  "members.list":
    "It needs the channel-memberships scope, which the connection does not ask for",
  "memberships-levels.list":
    "It needs the channel-memberships scope, which the connection does not ask for",
};

/** The words of a resource, as a person says them: `liveChatMessages` is "live chat messages". */
const words = (resource: string): string =>
  resource.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
const one = (plural: string): string =>
  plural.endsWith("ies")
    ? `${plural.slice(0, -3)}y`
    : plural.endsWith("s")
      ? plural.slice(0, -1)
      : plural;

/** What Google says of every list, insert, update and delete alike says nothing of the resource. */
const GENERIC =
  /^(Retrieves a list of|Inserts a new resource|Updates an existing resource|Deletes a resource|Retrieves a resource|Creates a new resource)/;

const SPECIAL: Readonly<Record<string, string>> = {
  "search.list":
    "Searches YouTube for videos, channels and playlists that match `q`, narrowed by `type`, `channelId`, `order`, dates and the like. A search spends far more of the daily quota than a read does.",
  "reports.query":
    "A report of the channel's performance between `startDate` and `endDate`: the `metrics` asked for (such as `views`, `estimatedMinutesWatched`, `subscribersGained`), grouped by `dimensions` (such as `day`, `video`, `country`) and sorted by `sort`. `ids` is `channel==MINE` for the connected channel.",
  "abuseReports.insert":
    "Reports a video or a channel to YouTube as abusive. YouTube reviews it, and a report cannot be taken back.",
  "videos.reportAbuse":
    "Reports a video to YouTube as violating its policies, for a reason that `video-abuse-report-reasons.list` gives. A report cannot be taken back.",
  "comments.markAsSpam":
    "Flags one or more comments as spam. YouTube takes it as the channel's opinion and may hide them.",
  "comments.setModerationStatus":
    "Sets the moderation status of comments on the channel's videos: `published`, `heldForReview` or `rejected`, which hides them. With `banAuthor` on a rejection, their authors may no longer comment on the channel.",
  "comments.insert": "Replies to a comment, as the channel, in public at once.",
  "commentThreads.insert":
    "Posts a new top-level comment on a video or a channel, as the channel, in public at once.",
  "liveBroadcasts.insert":
    "Creates a live broadcast on the channel, with its title, schedule and privacy. It is public if its privacy says so.",
  "liveBroadcasts.update":
    "Updates a broadcast. A property of the parts named in `part` that the body leaves out is cleared, so send the whole part.",
  "liveBroadcasts.delete": "Deletes a broadcast permanently.",
  "liveBroadcasts.bind":
    "Binds a broadcast to a live stream, or unbinds it when no stream is given.",
  "liveBroadcasts.insertCuepoint":
    "Inserts a cuepoint, which can show an ad break, into a broadcast that is live.",
  "liveBroadcasts.transition":
    "Moves a broadcast to `testing`, `live` or `complete`. Going live is public at once, and completing a broadcast ends it for good.",
  "liveChatBans.insert":
    "Bans a viewer from a live chat, for a time or for good. The viewer cannot post until the ban is deleted.",
  "liveChatMessages.insert":
    "Posts a message in a live chat, as the channel, in public at once.",
  "liveChatMessages.delete": "Deletes a message from a live chat permanently.",
  "liveChatModerators.insert":
    "Makes a viewer a moderator of the channel's live chat.",
  "subscriptions.insert":
    "Subscribes the channel to another channel, which the other channel's owner can see unless the channel's subscriptions are private.",
  "subscriptions.delete": "Unsubscribes the channel from a channel.",
  "playlistItems.insert":
    "Adds a video to a playlist, at the end or at `position`.",
  "playlistItems.delete":
    "Removes an item from a playlist; the video itself is not deleted.",
  "playlists.insert":
    "Creates a playlist on the channel, public unless its privacy says otherwise.",
  "videos.update":
    "Updates the title, description, tags, category, privacy or other details of a video, in the parts named in `part`: a property of those parts that the body leaves out is cleared, so send the whole part. Making a video public publishes it.",
  "channels.update":
    "Updates the channel's branding or settings, in the parts named in `part`: a property of those parts that the body leaves out is cleared, so send the whole part.",
  "watermarks.unset": "Removes the watermark from the channel's videos.",
  "i18nLanguages.list": "Lists the interface languages that YouTube supports.",
  "i18nRegions.list": "Lists the regions that YouTube supports.",
  "videoAbuseReportReasons.list":
    "Lists the reasons a video can be reported for, whose ids `videos.report-abuse` takes.",
};

/** What a call does to the channel, in the words of its verb, for an operation Google describes generically. */
function described(id: string, text: string): string {
  const [resource = "", verb = ""] = id.split(".");
  const plural = words(resource);
  const single = one(plural);
  if (id in SPECIAL) return SPECIAL[id] as string;
  if (!GENERIC.test(text)) return text;
  const a = /^[aeiou]/.test(single) ? "an" : "a";
  switch (verb) {
    case "list":
      return `Lists ${plural}. The filter parameters choose which ones, and \`part\` names which parts of each are returned.`;
    case "insert":
      return `Creates ${a} ${single} on the channel at once. \`part\` names the parts that the body sets.`;
    case "update":
      return `Updates ${a} ${single}. A property of the parts named in \`part\` that the body leaves out is cleared, so send the whole part.`;
    case "delete":
      return `Deletes ${a} ${single} permanently; it cannot be undone.`;
    default:
      return text;
  }
}

await generateApp({
  provider: "youtube",
  // What the document's descriptions leave unsaid, for the operations a person asks for most.
  examples: {
    "videos.list": { part: ["snippet", "statistics"], id: ["VIDEO_ID"] },
    "channels.list": { part: ["snippet", "statistics"], mine: true },
    "search.list": { part: ["snippet"], q: "example", type: ["video"] },
    "comment-threads.list": { part: ["snippet"], videoId: "VIDEO_ID" },
    "playlists.list": { part: ["snippet"], mine: true },
    "playlist-items.insert": {
      part: ["snippet"],
      body: {
        snippet: {
          playlistId: "PLAYLIST_ID",
          resourceId: { kind: "youtube#video", videoId: "VIDEO_ID" },
        },
      },
    },
    "analytics-reports.query": {
      ids: "channel==MINE",
      startDate: "2026-10-01",
      endDate: "2026-10-28",
      metrics: "views,estimatedMinutesWatched",
      dimensions: "day",
    },
  },
  prepare: (operation) => {
    const id = String(operation.operationId ?? "");
    const text = described(id, String(operation.description ?? ""));
    operation.description = text;
    operation.summary = text.split(/(?<=\.)\s/)[0] ?? text;
  },
  source:
    "YouTube Data API v3 and YouTube Analytics API v2 discovery documents",
  document: await mergeSpecs([DATA, ANALYTICS]),
  shareDefs: true,
  // What is for a content partner, who acts for the owners of many channels.
  dropParameters: [
    "onBehalfOfContentOwner",
    "onBehalfOfContentOwnerChannel",
    "onBehalfOf",
  ],
  refuse: ({ name }) => LEFT_OUT[name],
  // The two APIs are two hosts; the analytics one is told apart by its paths.
  rename: ({ name, path }) =>
    path.startsWith("/v2/") ? `analytics-${name}` : undefined,
  group: ({ path, tags }) =>
    path.startsWith("/v2/") ? "analytics" : (tags[0] ?? "other").slice(0, 40),
});
