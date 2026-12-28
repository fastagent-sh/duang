// Writes the operations of providers/notion from the OpenAPI document that Notion publishes for
// its API.
//
//   bun providers/notion/generate.ts && bunx biome check --write providers/notion
//
// The document is `developers.notion.com/openapi.json`: the same reading of it as a team's own
// import, so what is written, in generated/, is each operation as data, which `provider.ts` turns
// into operations. Notion files each operation under a tag, which is the group here. The version
// header (`Notion-Version`) is the provider's, not each operation's input.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential: the OAuth token exchange, which makes, refreshes, checks
//   and revokes the tokens of a connection;
// - what is not sent as JSON: uploading a file's contents, a skill's archive.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "developers.notion.com openapi.json";
const URL = "https://developers.notion.com/openapi.json";

const PAGE = "59833787-2cf9-4fdf-8782-e53db20768a5";
const COMMENT = "249104cd-477e-8138-b0d4-001c3a0d3f2c";
const TEXT = [{ type: "text", text: { content: "Looks good." } }];

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that is one of many shapes.
 */
const EXAMPLES: Record<string, Record<string, unknown>> = {
  "patch-block-children": {
    block_id: PAGE,
    body: {
      children: [
        {
          object: "block",
          type: "paragraph",
          paragraph: { rich_text: TEXT },
        },
      ],
    },
  },
  "create-a-comment": {
    body: { parent: { page_id: PAGE }, rich_text: TEXT },
  },
  "update-a-comment": {
    comment_id: COMMENT,
    body: { rich_text: TEXT },
  },
};

const document = (await fetchJson(URL)) as Record<string, unknown>;

generate({
  provider: "notion",
  source: SOURCE,
  examples: EXAMPLES,
  document,
  // The version is sent by the provider, whatever an operation's document says.
  prepare: (operation) => {
    if (Array.isArray(operation.parameters))
      operation.parameters = operation.parameters.filter(
        (parameter: { $ref?: string }) =>
          parameter.$ref !== "#/components/parameters/notionVersion",
      );
  },
  // POST operations that only read: a search and queries.
  read: [
    "post-search",
    "post-database-query",
    "create-view-query",
    "query-meeting-notes",
    "query-agents",
    "query-sessions",
    "query-session-events",
  ],
  // The names Notion's document gives some operations are from before data sources: what it calls
  // a database query is a data source's.
  rename: (found) =>
    ({
      "post-page": "create-page",
      "post-database-query": "query-data-source",
      "create-a-database": "create-data-source",
      "post-search": "search",
      "create-file": "create-file-upload",
    })[found.name],
  place: (found) => {
    const tag = found.tags[0] ?? "Other";
    if (tag === "OAuth")
      return {
        skip: "It makes, refreshes, checks or revokes the tokens of a connection",
      };
    if (found.deprecated) return { skip: "Notion says it is on its way out" };
    return tag.slice(0, 40);
  },
});
