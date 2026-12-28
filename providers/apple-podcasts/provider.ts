import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf, wholeOf } from "../serve";
import searchPodcastsFixture from "./fixtures/search-podcasts.json" with {
  type: "json",
};
import { logo } from "./logo";

// Apple Podcasts directory via the public iTunes Search API (`itunes.apple.com/search`) returns
// podcast shows, hosts, genres, episode counts, and RSS feed URLs anonymously (`anonymous`).
// Note: Apple serves JSON bodies with `content-type: text/javascript; charset=utf-8`, so the
// runtime passes `response.body` as a UTF-8 JSON string rather than a pre-parsed object.

const ORIGIN = "https://itunes.apple.com";

function parseBody(body: Json | undefined): Json | undefined {
  if (typeof body !== "string") return body;
  try {
    return JSON.parse(body) as Json;
  } catch {
    return undefined;
  }
}

const searchPodcasts: OperationDefinition = {
  name: "search-podcasts",
  meta: {
    summary: "Search podcast shows in Apple Podcasts",
    description:
      "Queries `itunes.apple.com/search` with `media=podcast` and `entity=podcast` for matching podcast shows, publishers, genres, episode counts, and direct RSS `feedUrl` links.",
  },
  examples: [
    {
      input: {
        query: { media: "podcast", entity: "podcast", term: "ai", limit: 3 },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      term: { type: "string", minLength: 1 },
      media: { type: "string" },
      entity: { type: "string" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 200 },
    },
  }),
  output: {
    type: ["object", "string"],
  },
  noResult: {
    when: ({ response }) => {
      const parsed = parseBody(response.body);
      const results = at(parsed, "results");
      return (
        response.status === 200 &&
        Array.isArray(results) &&
        results.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/search",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "podcasts.search",
    input: (asked) => ({
      query: {
        media: "podcast",
        entity: "podcast",
        term: String(asked.query),
        limit: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      podcasts: entries(
        at(parseBody(response.body), "results"),
        (item) => {
          const idRaw = at(item, "collectionId") ?? at(item, "trackId");
          const id =
            typeof idRaw === "number" || typeof idRaw === "string"
              ? String(idRaw)
              : undefined;
          return {
            ...(id === undefined ? {} : { id }),
            title:
              textOf(at(item, "collectionName")) ??
              textOf(at(item, "trackName")),
            publisher: textOf(at(item, "artistName")),
            genre: textOf(at(item, "primaryGenreName")),
            episode_count: wholeOf(at(item, "trackCount")),
            feed_url: textOf(at(item, "feedUrl")),
            url:
              textOf(at(item, "collectionViewUrl")) ??
              textOf(at(item, "trackViewUrl")),
            artwork_url:
              textOf(at(item, "artworkUrl600")) ??
              textOf(at(item, "artworkUrl100")),
            latest_release_at: textOf(at(item, "releaseDate")),
          };
        },
        ["title"],
      ),
    }),
  },
};

export const applePodcasts: ProviderDefinition = {
  name: "apple-podcasts",
  hosts: [ORIGIN],
  meta: {
    title: "Apple Podcasts",
    topics: ["social"],
    kind: "data",
    logo,
    summary:
      "Public Apple Podcasts catalog: search shows by topic or host with episode counts, genres, and direct RSS feed URLs.",
    homepage: "https://podcasts.apple.com/",
    documentation:
      "https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/",
    ask: [
      {
        say: "Search popular AI podcasts and return their RSS feed URLs.",
        operation: "search-podcasts",
        sample: sampleOf(searchPodcastsFixture, ["results"]),
        reply:
          "Apple Podcasts search results for `ai` with show titles, publishers, episode counts, and RSS feed URLs.",
      },
    ],
  },
  operations: [searchPodcasts],
};
