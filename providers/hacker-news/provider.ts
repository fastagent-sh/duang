import {
  at,
  filled,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, isoOf, textOf, wholeOf } from "../serve";
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";

// Hacker News is read with no credential, from two addresses that Y Combinator and Algolia
// publish for anyone: Firebase has the items, the users and the lists, as they are, and Algolia
// searches them and gives a whole thread in one request. Neither has a key to connect, so every
// operation is `anonymous` and free.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). Firebase answers
// `null` under a 200 for an item or a user that does not exist, which is the miss. Algolia answers
// a search that finds nothing with an empty `hits`, and a thread that does not exist with a 404.
// An Algolia user that does not exist is a 500 with an HTML page, so no operation reads one: the
// Firebase user has everything it has and answers the miss as a miss.
//
// Firebase says there is currently no rate limit, and Algolia's page names none. A 429 from either
// is read as the rate limit it is.
const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

const FIREBASE = "https://hacker-news.firebaseio.com/v0";
const ALGOLIA = "https://hn.algolia.com/api/v1";

/** Firebase answers `null` for what does not exist, with a 200. */
const nullUnder200: NoResultRule = {
  when: ({ response }) => response.status === 200 && !filled(response.body),
};

const id = { type: "integer", minimum: 1 } as const;

const stories: OperationDefinition = {
  name: "stories",
  meta: meta(
    "The ids of the stories on one of Hacker News's lists, best first.",
    "Returns the ids, in the order of the list: `topstories` is the front page, `newstories` the newest, `beststories` the highest rated, `askstories` and `showstories` the Ask HN and Show HN posts, and `jobstories` the job postings. `topstories` and `newstories` have up to 500 ids, and the others are shorter. This is only the ranking: read each story with `item`.",
  ),
  examples: [
    { input: { path: { list: "topstories" } } },
    { input: { path: { list: "showstories" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      list: {
        enum: [
          "topstories",
          "newstories",
          "beststories",
          "askstories",
          "showstories",
          "jobstories",
        ],
      },
    },
  }),
  output: { type: "array", items: id },
  request: {
    method: "GET",
    path: "/{list}.json",
  },
};

const item: OperationDefinition = {
  name: "item",
  meta: meta(
    "A story, comment, job, poll or poll option, by its id.",
    "Returns the item as Hacker News has it: its `type`, who wrote it (`by`), when (`time`, in Unix seconds), its `title` and `url` or `text`, its `score` and `descendants` for a story, and `kids`, the ids of its replies, in the order Hacker News shows them. `text` is HTML. An item that was deleted has `deleted: true` and little else, and one that was flagged has `dead: true`. Only the direct replies are ids here: `thread` gives the whole conversation in one call.",
  ),
  examples: [{ input: { path: { id: 8863 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { id } }),
  noResult: nullUnder200,
  output: {
    type: "object",
    properties: { id: { type: "integer" }, type: { type: "string" } },
    required: ["id"],
  },
  request: {
    method: "GET",
    path: "/item/{id}.json",
  },
};

const user: OperationDefinition = {
  name: "user",
  meta: meta(
    "A Hacker News user: when they joined, their karma, their bio and what they submitted.",
    "Returns `created` (Unix seconds), `karma`, `about` (HTML, when they wrote one) and `submitted`, the ids of their stories and comments, newest first. A user's name is case-sensitive.",
    [
      "`submitted` can have tens of thousands of ids for a user who has written for years. `search-by-date` with the tag `author_<name>` gives their latest items, with their text.",
    ],
  ),
  examples: [{ input: { path: { id: "pg" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { id: { type: "string", pattern: "^[A-Za-z0-9_-]{2,15}$" } },
  }),
  noResult: nullUnder200,
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      created: { type: "integer" },
      karma: { type: "integer" },
    },
    required: ["id", "created", "karma"],
  },
  request: {
    method: "GET",
    path: "/user/{id}.json",
  },
};

const maxItem: OperationDefinition = {
  name: "max-item",
  meta: meta(
    "The id of the newest item on Hacker News.",
    "Ids are consecutive, so every item from 1 up to this one exists or has been removed. Use it to walk backwards from now, one `item` at a time.",
  ),
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  output: { type: "integer" },
  request: { method: "GET", path: "/maxitem.json" },
};

const updates: OperationDefinition = {
  name: "updates",
  meta: meta(
    "The items and the profiles that changed most recently.",
    "Returns `items`, the ids of items that were added or edited, and `profiles`, the names of users whose profile changed. Read what changed with `item` and `user`.",
  ),
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  output: {
    type: "object",
    properties: {
      items: { type: "array", items: id },
      profiles: { type: "array", items: { type: "string" } },
    },
    required: ["items", "profiles"],
  },
  request: { method: "GET", path: "/updates.json" },
};

/** What the two searches take: they differ only in the order of what they find. */
const searchInput = parameters({
  query: {
    query: { type: "string", minLength: 1 },
    tags: { type: "string", minLength: 1 },
    numericFilters: { type: "string", minLength: 1 },
    restrictSearchableAttributes: { type: "string", minLength: 1 },
    page: { type: "integer", minimum: 0 },
    hitsPerPage: { type: "integer", minimum: 1, maximum: 1000 },
  },
});

const searchOutput = {
  type: "object",
  properties: {
    hits: {
      type: "array",
      items: {
        type: "object",
        properties: {
          objectID: { type: "string" },
          author: { type: "string" },
          created_at_i: { type: "integer" },
        },
        required: ["objectID"],
      },
    },
    nbHits: { type: "integer" },
    nbPages: { type: "integer" },
    page: { type: "integer" },
    hitsPerPage: { type: "integer" },
  },
  required: ["hits", "nbPages", "page"],
} as const;

const searchDescription =
  "`query` is the words; leave it out to list by `tags` alone. `tags` filters: `story`, `comment`, `poll`, `show_hn`, `ask_hn`, `front_page` (on the front page now), `author_<name>` and `story_<id>` (the comments of one story). Commas AND tags, and parentheses OR them: `author_pg,(story,poll)`. `numericFilters` compares `created_at_i` (Unix seconds), `points` and `num_comments` with `<`, `<=`, `=`, `>` or `>=`, commas ANDing them: `created_at_i>1700000000,points>100`. A hit has `title` or `comment_text`, `author`, `points`, `num_comments`, `url` and `created_at_i`. The `next_page` of the answer is the request for the next page.";

const searchNotes = [
  "Up to 1000 hits a page (20 unless `hitsPerPage` says), and no more than 1000 hits for one query however many pages are asked for.",
  "`comment_text` and `story_text` are HTML.",
];

const searchPagination: PaginationDefinition = {
  next: ({ input, response }) => {
    const { page } = input.query;
    const next = (typeof page === "number" ? page : 0) + 1;
    const pages = at(response.body, "nbPages");
    const perPage = at(response.body, "hitsPerPage");
    // Algolia gives only the first 1000 hits of a query, however many pages there are, and
    // answers a page past them with no hits and a message.
    return typeof pages === "number" &&
      typeof perPage === "number" &&
      next < pages &&
      next * perPage < 1000
      ? { query: { ...input.query, page: next } }
      : null;
  },
};

const noHits: NoResultRule = {
  when: ({ response }) => {
    const hits = at(response.body, "hits");
    return response.status === 200 && Array.isArray(hits) && hits.length === 0;
  },
};

const search: OperationDefinition = {
  name: "search",
  capability: {
    name: "hackernews.stories.search",
    input: (asked) => ({
      query: {
        query: asked.query,
        tags: "story",
        hitsPerPage: typeof asked.limit === "number" ? asked.limit : 20,
      },
    }),
    output: ({ response }) => ({
      stories: entries(
        at(response.body, "hits"),
        (item) => {
          const id = textOf(at(item, "objectID"));
          return {
            id,
            title: textOf(at(item, "title")),
            url: textOf(at(item, "url")),
            hn_url:
              id === undefined
                ? undefined
                : `https://news.ycombinator.com/item?id=${id}`,
            author: textOf(at(item, "author")),
            points: wholeOf(at(item, "points")),
            comments: wholeOf(at(item, "num_comments")),
            created_at: isoOf(at(item, "created_at")),
          };
        },
        ["id", "title"],
      ),
    }),
  },
  meta: meta(
    "Hacker News stories and comments matching words, best match first.",
    searchDescription,
    searchNotes,
  ),
  examples: [
    { input: { query: { query: "duckdb", tags: "story", hitsPerPage: 5 } } },
    { input: { query: { tags: "front_page" } } },
  ],
  effect: "read",
  anonymous: true,
  input: searchInput,
  noResult: noHits,
  pagination: searchPagination,
  output: searchOutput,
  request: {
    baseUrl: ALGOLIA,
    method: "GET",
    path: "/search",
  },
};

const searchByDate: OperationDefinition = {
  name: "search-by-date",
  meta: meta(
    "Hacker News stories and comments matching words, newest first.",
    `Newest first instead of best match, to read what was posted lately or since a time. ${searchDescription}`,
    searchNotes,
  ),
  examples: [
    { input: { query: { tags: "story", hitsPerPage: 10 } } },
    { input: { query: { tags: "comment,author_pg", hitsPerPage: 5 } } },
  ],
  effect: "read",
  anonymous: true,
  input: searchInput,
  noResult: noHits,
  pagination: searchPagination,
  output: searchOutput,
  request: {
    baseUrl: ALGOLIA,
    method: "GET",
    path: "/search_by_date",
  },
};

const thread: OperationDefinition = {
  name: "thread",
  meta: meta(
    "A story or a comment with every reply under it, nested.",
    "Returns the item and, in `children`, each reply with its own `children` down to the last, with `author`, `text` (HTML), `points`, `created_at` and `created_at_i`. It is the whole conversation in one request, where `item` gives one level of ids.",
    [
      "A story with thousands of comments is a large answer: duang returns at most 8 MiB, and refuses a thread that is larger.",
    ],
  ),
  examples: [{ input: { path: { id: 8863 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { id } }),
  // Algolia answers an id it does not have with a 404 and `{"error":"Not Found"}`.
  noResult: {
    when: ({ response }) =>
      response.status === 404 && at(response.body, "error") === "Not Found",
  },
  output: {
    type: "object",
    properties: {
      id: { type: "integer" },
      children: { type: "array" },
    },
    required: ["id", "children"],
  },
  request: {
    baseUrl: ALGOLIA,
    method: "GET",
    path: "/items/{id}",
  },
};

export const hackerNews: ProviderDefinition = {
  name: "hacker-news",
  meta: {
    title: "Hacker News",
    topics: ["social"],
    kind: "data",
    logo,
    summary: "Stories, comments and users of Hacker News, read with no key.",
    homepage: "https://news.ycombinator.com",
    ask: [
      {
        say: "Find Hacker News stories about DuckDB.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Most discussed DuckDB stories\n\n| Story | Points | Comments | Posted |\n|---|---|---|---|\n| **The DuckDB Local UI** | 926 | 188 | Mar 2025 |\n| **DuckDB – An embeddable SQL database like SQLite, but supports Postgres features** | 801 | 160 | Sep 2020 |\n| **A Preview of DuckDB v2.0** | 720 | 132 | Aug 2026 |\n\nThe newest is the v2.0 preview from August 2026.\n\nWant me to read its comments and summarize what people think?",
      },
      {
        say: "Summarize the discussion on Hacker News story 8863.",
        operation: "thread",
      },
      { say: "Who is pg on Hacker News?", operation: "user" },
    ],
    documentation: "https://github.com/HackerNews/API",
  },
  hosts: [FIREBASE, ALGOLIA],
  headers: { Accept: "application/json" },
  anonymous: true,
  operations: [
    stories,
    item,
    user,
    maxItem,
    updates,
    search,
    searchByDate,
    thread,
  ],
};
