import {
  type Answered,
  at,
  type FailureRule,
  filled,
  type Input,
  type Json,
  type MeterDefinition,
  type NoResultRule,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  isoOf,
  listOf,
  paged,
  type Serves,
  serving,
  textOf,
  tokenPaging,
  wholeOf,
} from "../serve";
import trendsFixture from "./fixtures/trends.json" with { type: "json" };
import userInfoFixture from "./fixtures/user-info.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// TwitterAPI.io reads the public data of X (Twitter): users, their tweets, followers and followings,
// tweets with their replies, quotes and retweeters, searches, lists, communities, Spaces and trends.
// It is served with a team's own key, and charges for each item that it returns.
//
// The operations are TwitterAPI.io's OpenAPI document (see generate.ts), read as a team's import of
// it is: each takes the document's parameters under their own names, and said in the words of the
// page of its documentation. A list is paged by `cursor`, which the answer gives as `next_cursor`
// and says whether there is more by `has_next_page`. A request that finds nothing, such as a user
// that is not there, is HTTP 200 with `status: "error"` and a `msg`, which is read as a rejection;
// a missing key is 403 and an invalid one 401, which the engine reads as a refused credential by
// default, and an account without credits is 402. No success was recorded, as there is no key to
// record with.
//
// What a call costs is in credits, at $1 for 100,000, and is not in an answer: TwitterAPI.io says
// what each kind of item costs (its pricing page, and the page of each endpoint), and charges at
// least 15 credits for a successful call. See `USAGE` for the calls that are metered; the rest are
// not, because no page says what an item of theirs costs: the members and the followers of a list
// or a community and the retweeters of a tweet. Two were found on the account instead, by the
// balance a call took (read after the balance had caught up, which takes about a minute): the search
// of users is 18 credits for each of its 20 users, and the trends are 15 for each of its 30.
//
// Not here: what acts as an X account (posting, liking, following, direct messages, media and the
// profile), which needs the login cookies, the password or the two-factor secret of that account,
// and the account's credit balance.

/** Some answers say that they failed in a body that the status calls a success. */
const failure: FailureRule = ({ response }) =>
  response.status === 200 && at(response.body, "status") === "error"
    ? "provider_rejected"
    : undefined;

/** The handle, without the `@` that a person may put before it. */
const handleOf = (asked: Readonly<Record<string, Json>>): string =>
  String(asked.username).replace(/^@/, "");

/** The tweets of a page as a capability tells them: those that have an id and a text. */
function tweetsOf(list: Json | undefined) {
  const tweets = listOf(list).flatMap((one) => {
    const id = textOf(at(one, "id"));
    const text = textOf(at(one, "text"));
    return id === undefined || text === undefined
      ? []
      : [
          {
            id,
            url: textOf(at(one, "url")),
            text,
            author: textOf(at(one, "author", "userName")),
            created_at: isoOf(at(one, "createdAt")),
            likes: wholeOf(at(one, "likeCount")),
            retweets: wholeOf(at(one, "retweetCount")),
            replies: wholeOf(at(one, "replyCount")),
            quotes: wholeOf(at(one, "quoteCount")),
            views: wholeOf(at(one, "viewCount")),
          },
        ];
  });
  return tweets;
}

/** A page with no tweet in it. */
const noTweets = (...path: string[]): NoResultRule => ({
  when: ({ response }) =>
    response.status === 200 &&
    at(response.body, "status") !== "error" &&
    !filled(at(response.body, ...path)),
});

// What a profile, an account's tweets and a search are to a capability. An account that is not there
// is `status: "error"`, which the provider's `failure` reads before a miss can.
const SERVES: Record<string, Serves> = {
  "user-info": {
    capability: {
      name: "x.user.profile",
      input: (asked) => ({ query: { userName: handleOf(asked) } }),
      output: ({ response }) => {
        const user = at(response.body, "data");
        return {
          username: textOf(at(user, "userName")),
          id: textOf(at(user, "id")),
          name: textOf(at(user, "name")),
          description: textOf(at(user, "description")),
          location: textOf(at(user, "location")),
          followers: wholeOf(at(user, "followers")),
          following: wholeOf(at(user, "following")),
          tweets: wholeOf(at(user, "statusesCount")),
          verified:
            typeof at(user, "isBlueVerified") === "boolean"
              ? at(user, "isBlueVerified")
              : undefined,
          created_at: isoOf(at(user, "createdAt")),
          image_url: textOf(at(user, "profilePicture")),
        };
      },
    },
    noResult: noTweets("data", "userName"),
  },
  "user-last-tweets": {
    capability: {
      name: "x.user.tweets",
      input: (asked) => ({ query: { userName: handleOf(asked) } }),
      output: ({ response }) => ({
        tweets: tweetsOf(at(response.body, "data", "tweets")),
      }),
    },
    noResult: noTweets("data", "tweets"),
  },
  "tweet-advanced-search": {
    capability: {
      name: "x.tweets.search",
      input: (asked) => ({
        query: {
          query: asked.query,
          queryType: asked.sort === "top" ? "Top" : "Latest",
        },
      }),
      output: ({ response }) => ({
        tweets: tweetsOf(at(response.body, "tweets")),
      }),
    },
    noResult: noTweets("tweets"),
  },
  "tweets-by-ids": {
    capability: {
      name: "x.tweet.get",
      input: (asked) => ({ query: { tweet_ids: [String(asked.tweet_id)] } }),
      output: ({ response }) => {
        const one = listOf(at(response.body, "tweets"))[0];
        return {
          id: textOf(at(one, "id")),
          text: textOf(at(one, "text")),
          url: textOf(at(one, "url")),
          author: textOf(at(one, "author", "userName")),
          created_at: isoOf(at(one, "createdAt")),
          likes: wholeOf(at(one, "likeCount")),
          retweets: wholeOf(at(one, "retweetCount")),
          replies: wholeOf(at(one, "replyCount")),
          quotes: wholeOf(at(one, "quoteCount")),
          views: wholeOf(at(one, "viewCount")),
        };
      },
    },
    noResult: noTweets("tweets"),
  },
  "tweet-replies": {
    capability: {
      name: "x.tweet.replies",
      input: (asked) => ({ query: { tweetId: asked.tweet_id } }),
      output: ({ response }) => ({
        replies: tweetsOf(at(response.body, "tweets")),
      }),
    },
    noResult: noTweets("tweets"),
  },
};

const MINIMUM = 15;

/** The items of the list at `key` of an answer, or of `data` in it. */
const itemsOf = (body: Json | undefined, key: string): number => {
  const list = at(body, key) ?? at(body, "data", key);
  return Array.isArray(list) ? list.length : 0;
};

const answered = ({ response }: Answered): boolean =>
  response.status >= 200 &&
  response.status < 300 &&
  at(response.body, "status") !== "error";

/** What is charged for a number of items, which is at least the least charge of a call. */
const charge = (credits: number): number => Math.max(MINIMUM, credits);

/** A meter in credits: `most` of them for what the input allows, and what an answer says it was. */
const credits = (
  most: (input: Input) => number,
  count: (answer: Answered) => number,
): Record<string, MeterDefinition> => ({
  credits: {
    estimate: most,
    count: (answer) => (answered(answer) ? count(answer) : null),
  },
});

/** A page of tweets is about 20, and a call is held for five times that. */
const TWEETS_HELD = 15 * 100;

const tweets: UsageDefinition = {
  meters: credits(
    () => TWEETS_HELD,
    ({ response }) => charge(15 * itemsOf(response.body, "tweets")),
  ),
};

/** The price of a page of `key`, for the number of items it comes with (the more, the less each). */
const pageOf = (
  key: string,
  price: (items: number) => number,
): Record<string, MeterDefinition> =>
  credits(
    (input) => {
      const size = Number(input.query.pageSize ?? 200);
      let most = MINIMUM;
      for (let items = 1; items <= size; items++)
        most = Math.max(most, price(items));
      return most;
    },
    ({ response }) => charge(price(itemsOf(response.body, key))),
  );

/** Followers and followings: 3 credits each below 100 in a page, 2 below 200, 1 from 200. */
const crowd = (items: number): number =>
  items * (items >= 200 ? 1 : items >= 100 ? 2 : 3);

/** A call with one price, whatever it returns. */
const flat = (price: number): UsageDefinition => ({
  meters: credits(
    () => price,
    () => price,
  ),
});

/** An item a creator has, which is charged each (a page is 20). */
const each = (key: string, price: number, held: number): UsageDefinition => ({
  meters: credits(
    () => held,
    ({ response }) => charge(price * itemsOf(response.body, key)),
  ),
});

/**
 * What is metered, by operation: tweets at 15 each, a profile at 18, the followers and followings of
 * a user by how many a page holds, the IDs of followers by how many a page holds, the users of a batch
 * at 18 below 100 and 1 from 100, a verified follower at 3, a creator one subscribes to at 15, and
 * an article, the check of a follow, a Space, a user's about and a community at a price for the call,
 * and a user found by a search at 18 and a trend at 15.
 */
const USAGE: Readonly<Record<string, UsageDefinition>> = {
  "community-get-tweets-from-all-community": tweets,
  "community-tweets": tweets,
  "list-tweets": tweets,
  "list-tweets-timeline": tweets,
  "tweets-by-ids": tweets,
  "tweet-replies": tweets,
  "tweet-replies-v2": tweets,
  "tweet-thread-context": tweets,
  "tweet-quotes": tweets,
  "tweet-advanced-search": tweets,
  "user-last-tweets": tweets,
  "user-tweet-timeline": tweets,
  "user-mentions": tweets,
  "user-info": flat(18),
  "user-about": flat(30),
  "spaces-detail": flat(30),
  article: flat(100),
  "user-check-follow-relationship": flat(100),
  "community-info": flat(20),
  "user-batch-info-by-ids": {
    meters: credits(
      (input) => 18 * String(input.query.userIds ?? "").split(",").length,
      ({ response }) => {
        const users = itemsOf(response.body, "users");
        return charge(users >= 100 ? users : 18 * users);
      },
    ),
  },
  "user-followers": { meters: pageOf("followers", crowd) },
  "user-followings": { meters: pageOf("followings", crowd) },
  "user-followers-ids": {
    meters: credits(
      () => 4_000,
      ({ response }) => {
        const ids = itemsOf(response.body, "ids");
        return charge(ids >= 4_000 ? 0.45 * ids : ids >= 200 ? ids : 2 * ids);
      },
    ),
  },
  "user-verified-followers": each("followers", 3, 60),
  "user-subscriptions": each("users", 15, 15 * 20),
  "user-search": each("users", 18, 18 * 40),
  trends: each("trends", 15, 15 * 50),
};

/**
 * How each operation that pages asks for the page after this one, by its name. Only where it was
 * seen to (the recordings, and a call for the page after each) is an operation here.
 */
const PAGING = {
  "tweet-advanced-search": tokenPaging("cursor", {
    token: ["next_cursor"],
    more: ["has_next_page"],
  }),
  "tweet-replies": tokenPaging("cursor", {
    token: ["next_cursor"],
    more: ["has_next_page"],
  }),
  "user-last-tweets": tokenPaging("cursor", {
    token: ["next_cursor"],
    more: ["has_next_page"],
  }),
};

export const twitterapiIo: ProviderDefinition = {
  name: "twitterapi-io",
  meta: {
    title: "TwitterAPI.io",
    topics: ["social"],
    kind: "data",
    logo,
    summary:
      "Public X (Twitter) data: profiles, tweets, followers, search, lists, communities and trends.",
    homepage: "https://twitterapi.io",
    documentation: "https://docs.twitterapi.io",
    ask: [
      {
        say: "Look up the X (Twitter) user NASA: their bio, followers, and verification status.",
        operation: "user-info",
        sample: sampleOf(userInfoFixture),
        reply:
          "## X profile: `@NASA`\n\n| Field | Value |\n|---|---|\n| **Account** | **NASA** (`@NASA` · ID `11348282`) |\n| **Verification** | Government (`isBlueVerified: true`) |\n| **Followers / Following** | **92,235,841** / 115 |\n| **Tweets / Media** | **74,544** / 28,250 |\n| **Bio & location** | Making the seemingly impossible, possible. · Pale Blue Dot (`nasa.gov`) |\n\nWant me to fetch `@NASA`'s latest tweets or check its recent mentions?",
      },
      {
        say: "Run an advanced search for the latest tweets mentioning Cloudflare Workers.",
        operation: "tweet-advanced-search",
      },
      {
        say: "What topics are trending worldwide on X (Twitter) right now?",
        operation: "trends",
        sample: sampleOf(trendsFixture),
        reply:
          "## Worldwide X trends (`woeid: 1`)\n\n| Rank | Topic | Search query |\n|---|---|---|\n| **1** | **Ravens** | `Ravens` |\n| **2** | **#WWERaw** | `#WWERaw` |\n| **3** | **#caengames** | `#caengames` |\n\nWant me to search the latest tweets for one of these trends or check trends for a specific country?",
      },
    ],
    limits: [
      "Public data only: it cannot post, like, follow or send messages as an account.",
      "Each item returned is charged to the team's credits; a page has about 20 tweets.",
    ],
    keySource: {
      url: "https://twitterapi.io/dashboard",
      steps: [
        "Sign in to TwitterAPI.io and open the dashboard.",
        "Copy your API key.",
      ],
    },
  },
  hosts: ["https://api.twitterapi.io"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "X-API-Key", value: "{key}" }] },
  failure,
  operations: serving(operationsOf(generated), SERVES).map((operation) => {
    const usage = USAGE[operation.name];
    return paged(PAGING)(
      usage === undefined ? operation : { ...operation, usage },
    );
  }),
};
