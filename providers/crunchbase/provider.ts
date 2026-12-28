import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Crunchbase is a database of companies and the people and money around them: organizations,
// funding rounds, acquisitions, investments, funds, people, jobs, events and press, and, in its
// larger packages, predictions and insights about them. It is served only by a team's own
// connection: there is no `usage` yet, so nothing of it is metered or sold. Its API is read-only
// and is licensed to a team by Crunchbase's sales team, in packages that open a part of the data.
//
// The operations are the reference's own definitions (see generate.ts), read as a team's import of
// them is: each operation takes the document's parameters under their own names. They are the
// Predictions & Insights package's, which has the most: a lookup of each entity, with `field_ids`
// for the columns and `card_ids` for the relationships it brings, a search of each, which filters
// by the `query` in its body (a POST that only reads), an autocomplete of names, and the entities
// deleted from Crunchbase.
//
// Written from the reference: nothing here has been checked against Crunchbase with a key. A key
// that Crunchbase does not know is HTTP 401, which the engine reads as a refused credential by
// default. 403 is a field or a collection that the key's package does not license, and is not the
// connection's to mend, so it is the provider's rejection. The limits (200 requests a minute, 3 at
// once, for a key) answer 429, which the engine reads as the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/** A search's page when it is not asked how many rows. */
const DEFAULT_LIMIT = 100;

/**
 * A search is paged by the `uuid` of the last row: the next page is the same search with it as
 * `after_id`, unless the page was not full.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const rows = at(response.body, "entities");
    const body = input.body as Record<string, unknown> | undefined;
    if (!Array.isArray(rows) || rows.length === 0 || body === undefined)
      return null;
    const asked = body.limit;
    const size = typeof asked === "number" ? asked : DEFAULT_LIMIT;
    const last = at(rows[rows.length - 1], "uuid");
    return typeof last === "string" && rows.length >= size
      ? { body: { ...body, after_id: last } }
      : null;
  },
};

/** A search is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return operationsOf(generated).map((operation) =>
    operation.name.startsWith("search-")
      ? { ...operation, pagination: PAGES }
      : operation,
  );
}

export const crunchbase: ProviderDefinition = {
  name: "crunchbase",
  meta: {
    title: "Crunchbase",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Companies, funding rounds, investors, people and acquisitions, with search, and predictions and insights where licensed.",
    homepage: "https://www.crunchbase.com",
    documentation: "https://data.crunchbase.com/docs",
    ask: [
      {
        say: "What do we know about Stripe's funding, investors and acquisitions?",
        operation: "get-organization",
      },
      {
        say: "Which Series A rounds over $10M were announced in climate tech this quarter?",
        operation: "search-funding-rounds",
      },
      {
        say: "Which companies is Sequoia Capital invested in?",
        operation: "search-investments",
      },
    ],
    limits: [
      "It is read-only, and it is licensed: a key opens the fields and collections of the package that Crunchbase's sales team gave the team, and anything beyond is refused with 403.",
      "A key may make 200 requests a minute and have 3 in progress at once; beyond that Crunchbase answers 429.",
      "A lookup brings only the `field_ids` it is asked for and the `card_ids` of the relationships it is asked for, and a search at most 1000 rows a page.",
      "The definitions are those of the Predictions & Insights package, the largest, so some a smaller package has no access to are listed here.",
    ],
    keySource: {
      url: "https://www.crunchbase.com/account/integrations/crunchbase-api",
      steps: [
        "The API is licensed by Crunchbase's sales team; ask them for access first.",
        "Open the Crunchbase API integration in your account settings.",
        "Copy the key that was provisioned.",
      ],
    },
  },
  hosts: ["https://api.crunchbase.com/v4"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "X-cb-user-key", value: "{key}" }],
  },
  failure,
  operations: paged(),
};
