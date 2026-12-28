// Writes the operations of providers/google-calendar from the discovery document that Google
// publishes for the Google Calendar API (version 3), which generate-app.ts reads as an OpenAPI
// document.
//
//   bun providers/google-calendar/generate.ts && bunx biome check --write providers/google-calendar
//
// The connection reads calendars and reads and changes their events. What shares a calendar, or
// creates, changes or deletes one, is left out, as are the watches that send notifications to a
// web address. What is left out is written in generated/skipped.ts with the reason; what takes or
// gives a credential is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

const CALENDAR =
  "https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest";
/** The address of the API, which the provider's host has, so the paths are without it. */
const BASE = "/calendar/v3";

/** What is left out by name (the name an operation has once its id is in kebab case), and why. */
const LEFT_OUT: Readonly<Record<string, string>> = {
  "events.import":
    "It adds a private copy of an event from another calendar, which is not what a person asks an agent for",
  "channels.stop": "It stops a watch, and watches are left out",
};
const LEFT_OUT_PATTERNS: readonly [RegExp, string][] = [
  [
    /^acl\./,
    "It shares a calendar, which the connection does not ask the scope for",
  ],
  [
    /\.watch$/,
    "It sends notifications to a web address, which an agent cannot receive",
  ],
  [
    /^calendars\.(insert|update|patch|delete|clear|transfer-ownership)$/,
    "It creates, changes or deletes a calendar, which the connection does not ask the scope for",
  ],
  [
    /^calendar-list\.(insert|update|patch|delete)$/,
    "It changes the list of calendars of the account, which the connection does not ask the scope for",
  ],
];

/** What Google's descriptions leave unsaid of an event, by the name the document gives. */
const SAID: Readonly<Record<string, string>> = {
  "events.list":
    "Lists the events of a calendar, `primary` for the connected account's own. `timeMin` and `timeMax` (RFC 3339 with an offset, such as `2026-10-28T00:00:00-07:00`) bound them; `singleEvents` with `orderBy` `startTime` gives each occurrence of a recurring event as an event of its own, in order; `q` searches the text. The `nextPageToken` of the answer is for the next page.",
  "events.insert":
    "Creates an event in a calendar, `primary` for the connected account's own, with a `summary`, a `start` and an `end` (each a `dateTime` with a time zone, or a `date` for an all-day event), and optionally `attendees`, `location`, `description` and `recurrence`. `sendUpdates` chooses whom Google emails about it: `all`, `externalOnly` or `none`; the guests it invites see it at once. `conferenceDataVersion` 1 with a `conferenceData.createRequest` adds a Google Meet link.",
  "events.update":
    "Replaces an event as a whole: a property the body leaves out is cleared. To change some properties and keep the rest, use `events.patch`. `sendUpdates` chooses whom Google emails about the change.",
  "events.patch":
    "Changes the properties of an event that the body gives, and keeps the rest. `sendUpdates` chooses whom Google emails about the change: `all`, `externalOnly` or `none`.",
  "events.delete":
    "Deletes an event, or cancels it for its guests if the account is its organizer. It cannot be undone through the API. `sendUpdates` chooses whom Google emails about it.",
  "events.move":
    "Moves an event to another calendar, whose id is `destination`, which makes that calendar its organizer. Only a default event can be moved.",
  "events.quickAdd":
    "Creates an event from a line of text that says what and when, such as `Lunch with Sam tomorrow at noon`, which Google reads as it would in the calendar's own add box. The event is created at once, and `sendUpdates` chooses whom Google emails about it.",
  "freebusy.query":
    "When each of a list of calendars is busy between `timeMin` and `timeMax`, without what the events are. The calendars are `items`, each an `id` such as `primary` or an email address of a person who shares their calendar's availability. A calendar the account cannot see is reported in `errors`, not refused.",
};

await generateApp({
  provider: "google-calendar",
  examples: {
    "events.list": {
      calendarId: "primary",
      timeMin: "2026-10-28T00:00:00-07:00",
      timeMax: "2026-11-04T00:00:00-07:00",
      singleEvents: true,
      orderBy: "startTime",
    },
    "events.insert": {
      calendarId: "primary",
      body: {
        summary: "Product sync",
        start: {
          dateTime: "2026-10-29T10:00:00-07:00",
          timeZone: "America/Los_Angeles",
        },
        end: {
          dateTime: "2026-10-29T10:30:00-07:00",
          timeZone: "America/Los_Angeles",
        },
        attendees: [{ email: "sam@example.com" }],
      },
    },
    "events.quick-add": {
      calendarId: "primary",
      text: "Lunch with Sam tomorrow at noon",
    },
    "freebusy.query": {
      body: {
        timeMin: "2026-10-29T00:00:00-07:00",
        timeMax: "2026-10-30T00:00:00-07:00",
        items: [{ id: "primary" }],
      },
    },
  },
  // Looking up when calendars are busy is a POST that only reads.
  read: ["freebusy.query"],
  prepare: (operation) => {
    const said = SAID[String(operation.operationId ?? "")];
    if (said === undefined) return;
    operation.description = said;
    operation.summary = said.split(/(?<=\.)\s/)[0] ?? said;
  },
  source: "Google Calendar API v3 discovery document",
  document: await fetchSpec(CALENDAR),
  prepareDocument: (document) => {
    const paths = document.paths as Record<string, unknown>;
    for (const path of Object.keys(paths)) {
      paths[path.slice(BASE.length)] = paths[path];
      delete paths[path];
    }
  },
  shareDefs: true,
  // An event's schema carries the dial-in PIN and password of the call it has, as Google gives
  // them to every guest. Those are access codes of one meeting, not a credential of the account,
  // and the events are what a calendar is for, so they are kept, and it is said in `limits`.
  keep: ({ path }) => path.includes("/events"),
  refuse: ({ name }) =>
    LEFT_OUT[name] ??
    LEFT_OUT_PATTERNS.find(([pattern]) => pattern.test(name))?.[1],
  group: ({ name }) => name.split(".")[0] ?? "other",
});
