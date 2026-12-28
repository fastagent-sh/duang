import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf, wholeOf } from "../serve";
import getSummaryFixture from "./fixtures/get-summary.json" with {
  type: "json",
};
import searchPagesFixture from "./fixtures/search-pages.json" with {
  type: "json",
};
import { logo } from "./logo";

// English Wikipedia Wikimedia REST API (`en.wikipedia.org/w/rest.php/v1` and `/api/rest_v1`)
// is public, free, and anonymous (`anonymous`), returning concise article search matches,
// plain-text summaries, and Wikidata QIDs for entity resolution and background research.

const ORIGIN = "https://en.wikipedia.org";
const HEADERS = {
  accept: "application/json",
  "user-agent": "Duang/1.0 (https://duang.ai)",
} as const;

function stripHtml(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const cleaned = raw
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function absoluteThumbnail(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  return url.startsWith("//") ? `https:${url}` : url;
}

const searchPages: OperationDefinition = {
  name: "search-pages",
  meta: {
    summary: "Search English Wikipedia articles",
    description:
      "Searches English Wikipedia via Wikimedia REST (`q`, `limit`) and returns matching page titles, URL keys, short descriptions, excerpts, and thumbnails.",
  },
  examples: [{ input: { query: { q: "Model Context Protocol", limit: 3 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      q: { type: "string", minLength: 1, maxLength: 200 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["q"],
  }),
  output: {
    type: "object",
    properties: {
      pages: { type: "array" },
    },
    required: ["pages"],
  },
  noResult: {
    when: ({ response }) => {
      const pages = at(response.body, "pages");
      return (
        response.status === 200 && Array.isArray(pages) && pages.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/w/rest.php/v1/search/page",
    headers: HEADERS,
  },
  capability: {
    name: "wikipedia.articles.search",
    input: (asked) => ({
      query: {
        q: String(asked.query),
        limit: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      articles: entries(
        at(response.body, "pages"),
        (page) => {
          const key = textOf(at(page, "key"));
          const title = textOf(at(page, "title"));
          const url =
            key === undefined
              ? undefined
              : `https://en.wikipedia.org/wiki/${encodeURIComponent(key)}`;
          return {
            id: wholeOf(at(page, "id")),
            key,
            title,
            description: textOf(at(page, "description")),
            excerpt: stripHtml(textOf(at(page, "excerpt"))),
            url,
            thumbnail_url: absoluteThumbnail(
              textOf(at(page, "thumbnail", "url")),
            ),
          };
        },
        ["key", "title", "url"],
      ),
    }),
  },
};

const getSummary: OperationDefinition = {
  name: "get-summary",
  meta: {
    summary: "Get structured summary for a Wikipedia article",
    description:
      "Retrieves the concise plain-text summary, short description, Wikidata QID (`wikibase_item`), thumbnail, and canonical URL for an English Wikipedia article `title`.",
  },
  examples: [{ input: { path: { title: "PostgreSQL" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      title: { type: "string", minLength: 1, maxLength: 300 },
    },
  }),
  output: {
    type: "object",
    properties: {
      pageid: { type: "integer" },
      title: { type: "string" },
      description: { type: "string" },
      extract: { type: "string" },
      wikibase_item: { type: "string" },
      timestamp: { type: "string" },
      content_urls: { type: "object" },
    },
    required: ["title", "extract"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/api/rest_v1/page/summary/{title}",
    headers: HEADERS,
  },
  capability: {
    name: "wikipedia.article.summary",
    input: (asked) => ({
      path: { title: String(asked.title).trim().replace(/\s+/g, "_") },
    }),
    output: ({ input, response }) => {
      const title = textOf(at(response.body, "title")) ?? String(input.title);
      const canonical =
        textOf(at(response.body, "titles", "canonical")) ??
        title.replace(/\s+/g, "_");
      const url =
        textOf(at(response.body, "content_urls", "desktop", "page")) ??
        `https://en.wikipedia.org/wiki/${encodeURIComponent(canonical)}`;
      const pageId = wholeOf(at(response.body, "pageid"));
      const description = textOf(at(response.body, "description"));
      const wikibaseItem = textOf(at(response.body, "wikibase_item"));
      const thumbnailUrl = absoluteThumbnail(
        textOf(at(response.body, "thumbnail", "source")),
      );
      const updatedAt = textOf(at(response.body, "timestamp"));
      return {
        ...(pageId === undefined ? {} : { page_id: pageId }),
        title,
        ...(description === undefined ? {} : { description }),
        extract: textOf(at(response.body, "extract")) ?? "",
        url,
        ...(wikibaseItem === undefined ? {} : { wikibase_item: wikibaseItem }),
        ...(thumbnailUrl === undefined ? {} : { thumbnail_url: thumbnailUrl }),
        ...(updatedAt === undefined ? {} : { updated_at: updatedAt }),
      };
    },
  },
};

export const wikipedia: ProviderDefinition = {
  name: "wikipedia",
  hosts: [ORIGIN],
  meta: {
    title: "Wikipedia",
    topics: ["web", "papers"],
    kind: "data",
    logo,
    summary:
      "English Wikipedia Wikimedia REST API: article search, concise plain-text summaries, and Wikidata QIDs.",
    homepage: "https://en.wikipedia.org/",
    documentation: "https://en.wikipedia.org/api/rest_v1/",
    ask: [
      {
        say: "Search Wikipedia for Model Context Protocol.",
        operation: "search-pages",
        sample: sampleOf(searchPagesFixture, ["pages"]),
        reply:
          "Wikipedia returns matching article titles, descriptions, excerpts, and canonical URLs.",
      },
      {
        say: "Get the Wikipedia summary for PostgreSQL.",
        operation: "get-summary",
        sample: sampleOf(getSummaryFixture, [
          "title",
          "description",
          "extract",
          "wikibase_item",
        ]),
        reply:
          "PostgreSQL summary extract, short description, Wikidata QID, and canonical Wikipedia URL.",
      },
    ],
  },
  operations: [searchPages, getSummary],
};
