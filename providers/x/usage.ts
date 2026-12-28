import {
  at,
  type Input,
  type Json,
  type MeterDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";

// Pay-per-use metering for X API v2 core operations.
//
// X API v2 bills writes per request (with a separate higher rate when a newly created post contains
// an external URL) and reads per resource returned (including expanded `includes.tweets` and
// `includes.users` objects). Every metered operation declares both an upper-bound `estimate` (for
// wallet holds before sending) and a response `count` (for actual settlement after 2xx).

const URL_IN_POST =
  /(?:https?:\/\/|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|org|net|io|ai|co|dev|app|gg|me|xyz|so|sh|tv|info|edu|gov|uk|de|jp|cn|fr|ca|au|news|tech|cloud|blog|site|online|store|live|link|page|pro|us|eu|in|br|kr|tw|hk)\b)/i;
const TCO_URL = /https?:\/\/t\.co\//i;

const USER_EXPANSIONS = new Set([
  "author_id",
  "in_reply_to_user_id",
  "entities.mentions.username",
  "username",
  "sender_id",
  "participant_ids",
]);

const POST_EXPANSIONS = new Set([
  "referenced_posts",
  "pinned_post_id",
  "most_recent_post_id",
  "edit_history_post_ids",
  "attachments.media_source_tweet",
]);

const ok2xx: NonNullable<UsageDefinition["called"]> = ({ response }) =>
  response.status >= 200 && response.status < 300;

function isRecord(value: unknown): value is Readonly<Record<string, Json>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function listValues(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}

function expansionsOf(input: Input): string[] {
  return listValues(input.query.expansions);
}

function countMatching(
  values: readonly string[],
  set: ReadonlySet<string>,
): number {
  let count = 0;
  for (const value of values) {
    if (set.has(value)) count += 1;
  }
  return count;
}

function positiveInt(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

function maxResultsOf(input: Input, fallback: number, max: number): number {
  const given = positiveInt(input.query.max_results);
  return given === undefined ? fallback : Math.min(given, max);
}

function batchSizeOf(input: Input, field: string, max: number): number {
  const count = listValues(input.query[field]).length;
  return count > 0 ? Math.min(count, max) : 1;
}

function dataCount(body: Json): number {
  const data = at(body, "data");
  if (Array.isArray(data)) return data.length;
  if (isRecord(data)) return 1;
  return 0;
}

function includesCount(body: Json, key: "tweets" | "users"): number {
  const list = at(body, "includes", key);
  return Array.isArray(list) ? list.length : 0;
}

function postTextOf(input: Input): string {
  if (!isRecord(input.body)) return "";
  return typeof input.body.text === "string" ? input.body.text : "";
}

function hasPostUrl(input: Input, responseBody?: Json): boolean {
  if (URL_IN_POST.test(postTextOf(input))) return true;
  if (responseBody === undefined) return false;
  const returnedText = at(responseBody, "data", "text");
  if (typeof returnedText === "string" && TCO_URL.test(returnedText)) {
    return true;
  }
  const urls = at(responseBody, "data", "entities", "urls");
  return Array.isArray(urls) && urls.length > 0;
}

/** Single-request flat write meter (1 unit per 2xx call). */
function flatWrite(meter: string): UsageDefinition {
  const def: MeterDefinition = {
    estimate: () => 1,
    count: ({ response }) =>
      response.status >= 200 && response.status < 300 ? 1 : 0,
  };
  return {
    called: ok2xx,
    meters: { [meter]: def },
  };
}

/** Post creation: plain text vs URL-bearing post (X bills URL posts at a higher rate). */
const createPostUsage: UsageDefinition = {
  called: ok2xx,
  meters: {
    post_create: {
      estimate: (input) => (hasPostUrl(input) ? 0 : 1),
      count: ({ input, response }) =>
        response.status >= 200 &&
        response.status < 300 &&
        !hasPostUrl(input, response.body)
          ? 1
          : 0,
    },
    post_create_url: {
      estimate: (input) => (hasPostUrl(input) ? 1 : 0),
      count: ({ input, response }) =>
        response.status >= 200 &&
        response.status < 300 &&
        hasPostUrl(input, response.body)
          ? 1
          : 0,
    },
  },
};

/** Post read endpoint returning up to `estimateBase(input)` posts plus optional expansions. */
function postRead(estimateBase: (input: Input) => number): UsageDefinition {
  return {
    called: ok2xx,
    meters: {
      post_read: {
        estimate: (input) => {
          const base = estimateBase(input);
          const extra = countMatching(expansionsOf(input), POST_EXPANSIONS);
          return base * (1 + extra);
        },
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? dataCount(response.body) + includesCount(response.body, "tweets")
            : 0,
      },
      user_read: {
        estimate: (input) => {
          const extra = countMatching(expansionsOf(input), USER_EXPANSIONS);
          return extra === 0 ? 0 : estimateBase(input) * extra;
        },
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? includesCount(response.body, "users")
            : 0,
      },
    },
  };
}

/** User read endpoint returning up to `estimateBase(input)` users plus optional post expansions. */
function userRead(estimateBase: (input: Input) => number): UsageDefinition {
  return {
    called: ok2xx,
    meters: {
      user_read: {
        estimate: estimateBase,
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? dataCount(response.body) + includesCount(response.body, "users")
            : 0,
      },
      post_read: {
        estimate: (input) => {
          const extra = countMatching(expansionsOf(input), POST_EXPANSIONS);
          return extra === 0 ? 0 : estimateBase(input) * extra;
        },
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? includesCount(response.body, "tweets")
            : 0,
      },
    },
  };
}

/** DM event read endpoint returning up to `estimateBase(input)` events plus optional expansions. */
function dmEventRead(estimateBase: (input: Input) => number): UsageDefinition {
  return {
    called: ok2xx,
    meters: {
      dm_event_read: {
        estimate: estimateBase,
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? dataCount(response.body)
            : 0,
      },
      user_read: {
        estimate: (input) => {
          const extra = countMatching(expansionsOf(input), USER_EXPANSIONS);
          return extra === 0 ? 0 : estimateBase(input) * extra;
        },
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? includesCount(response.body, "users")
            : 0,
      },
      post_read: {
        estimate: (input) => {
          const extra = countMatching(expansionsOf(input), POST_EXPANSIONS);
          return extra === 0 ? 0 : estimateBase(input) * extra;
        },
        count: ({ response }) =>
          response.status >= 200 && response.status < 300
            ? includesCount(response.body, "tweets")
            : 0,
      },
    },
  };
}

const INTERACTION_WRITE = flatWrite("interaction_write");
const DELETE_WRITE = flatWrite("delete_write");
const MANAGE_WRITE = flatWrite("manage_write");

/** Metered core X API v2 operations, keyed by operation name from `generated`. */
export const X_USAGE: Readonly<Record<string, UsageDefinition>> = {
  // Post writes
  "create-posts": createPostUsage,
  "delete-posts": DELETE_WRITE,
  "hide-posts-reply": MANAGE_WRITE,

  // Engagement & relationship writes
  "like-post": INTERACTION_WRITE,
  "unlike-post": DELETE_WRITE,
  "repost-post": INTERACTION_WRITE,
  "unrepost-post": DELETE_WRITE,
  "follow-user": INTERACTION_WRITE,
  "unfollow-user": DELETE_WRITE,
  "mute-user": INTERACTION_WRITE,
  "unmute-user": DELETE_WRITE,

  // Bookmarks & Lists writes
  "create-users-bookmark": MANAGE_WRITE,
  "create-users-bookmark-folder": MANAGE_WRITE,
  "delete-users-bookmark": DELETE_WRITE,
  "create-lists": DELETE_WRITE,
  "delete-lists": DELETE_WRITE,
  "update-lists": MANAGE_WRITE,
  "add-lists-member": MANAGE_WRITE,
  "remove-lists-member-by-user-id": MANAGE_WRITE,
  "follow-list": MANAGE_WRITE,
  "unfollow-list": DELETE_WRITE,
  "pin-list": MANAGE_WRITE,
  "unpin-list": DELETE_WRITE,

  // Media writes
  "media-upload": MANAGE_WRITE,
  "initialize-media-upload": MANAGE_WRITE,
  "append-media-upload": MANAGE_WRITE,
  "finalize-media-upload": MANAGE_WRITE,
  "create-media-metadata": MANAGE_WRITE,

  // Direct message writes
  "create-direct-messages-by-participant-id": INTERACTION_WRITE,
  "create-direct-messages-by-conversation-id": INTERACTION_WRITE,
  "create-direct-messages-conversation": INTERACTION_WRITE,
  "delete-direct-messages-events": DELETE_WRITE,

  // Post reads
  "get-posts-by-id": postRead(() => 1),
  "get-posts-by-ids": postRead((input) => batchSizeOf(input, "ids", 100)),
  "search-posts-recent": postRead((input) => maxResultsOf(input, 10, 100)),
  "get-users-posts": postRead((input) => maxResultsOf(input, 10, 100)),
  "get-users-mentions": postRead((input) => maxResultsOf(input, 10, 100)),
  "get-users-timeline": postRead((input) => maxResultsOf(input, 100, 100)),
  "get-users-liked-posts": postRead((input) => maxResultsOf(input, 100, 100)),
  "get-posts-quoted-posts": postRead((input) => maxResultsOf(input, 10, 100)),
  "get-users-bookmarks": postRead((input) => maxResultsOf(input, 100, 100)),
  "get-users-bookmarks-by-folder-id": postRead((input) =>
    maxResultsOf(input, 100, 100),
  ),

  // User reads (`get-users-me-followers` and `get-users-me-following` return 403
  // `client-not-enrolled` on X Pay-Per-Use; callers use `get-users-followers` / `get-users-following`.)
  "get-users-me": userRead(() => 1),
  "get-users-by-id": userRead(() => 1),
  "get-users-by-ids": userRead((input) => batchSizeOf(input, "ids", 100)),
  "get-users-by-username": userRead(() => 1),
  "get-users-by-usernames": userRead((input) =>
    batchSizeOf(input, "usernames", 100),
  ),
  "get-users-followers": userRead((input) => maxResultsOf(input, 100, 1000)),
  "get-users-following": userRead((input) => maxResultsOf(input, 100, 1000)),
  "get-posts-reposted-by": userRead((input) => maxResultsOf(input, 100, 100)),

  // Direct message reads
  "get-direct-messages-events": dmEventRead((input) =>
    maxResultsOf(input, 100, 100),
  ),
  "get-direct-messages-events-by-id": dmEventRead(() => 1),
  "get-direct-messages-events-by-conversation-id": dmEventRead((input) =>
    maxResultsOf(input, 100, 100),
  ),
  "get-direct-messages-events-by-participant-id": dmEventRead((input) =>
    maxResultsOf(input, 100, 100),
  ),
};
