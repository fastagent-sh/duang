import {
  at,
  type Injection,
  type Json,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
} from "@duang-ai/engine/definition";
import {
  type ImportedOperation,
  importedExample,
  importedOperation,
} from "@duang-ai/engine/openapi";

/** Where events, markets, tags and the rest of what is read about them are served. */
export const GAMMA = "https://gamma-api.polymarket.com";
/** Where order books and prices are served, and orders and an account are managed. */
export const CLOB = "https://clob.polymarket.com";
/** Where positions, activity, trades and leaderboards are served. */
export const DATA = "https://data-api.polymarket.com";

const BASES = { gamma: GAMMA, clob: CLOB, data: DATA } as const;

/** How a list says that there is another page, and what to ask for it with. */
export type Cursor = "clob" | "keyset" | "data";

/**
 * An operation as `generate.ts` writes it: what the engine's imported operations are, and what
 * only Polymarket's way of serving them adds. `none` needs nothing, and `l2` is a request that is
 * signed with an API key's secret.
 */
export interface Written extends ImportedOperation {
  readonly api: "clob" | "gamma" | "data";
  readonly group: string;
  readonly security: "none" | "l2";
  readonly cursor?: Cursor;
  readonly notes?: readonly string[];
  readonly examples: readonly {
    readonly input: Readonly<Record<string, Json>>;
  }[];
}

// Polymarket's L2 authentication (docs.polymarket.com/api-reference/authentication): five headers.
// The signature is an HMAC-SHA256 of the time in seconds, the method, the path without its query
// and the body as sent, made with the secret decoded from base64 and written as URL-safe base64
// with its padding. `address` is the wallet address that the API key was made for.
const L2: readonly Injection[] = [
  { in: "header", name: "POLY_ADDRESS", value: "{address}" },
  { in: "header", name: "POLY_API_KEY", value: "{key}" },
  { in: "header", name: "POLY_PASSPHRASE", value: "{passphrase}" },
  { in: "header", name: "POLY_TIMESTAMP", value: "{now_s}" },
  {
    in: "header",
    name: "POLY_SIGNATURE",
    sign: {
      hmac: "sha256",
      secret: "secret",
      secretEncoding: "base64url",
      over: "{now_s}{method}{path}{body}",
      encoding: "base64url-padded",
    },
  },
];

/** What a lookup of something Polymarket does not have is answered with. */
const notFound: NoResultRule = {
  when: ({ response }) => response.status === 404,
};

/** The next page of a list is the cursor that its answer carries, as a query parameter, until it has none. */
function pagination(style: Cursor, field: string): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const cursor =
        style === "data"
          ? at(response.body, "pagination", "next_cursor")
          : at(response.body, "next_cursor");
      const more =
        style === "data"
          ? at(response.body, "pagination", "has_more") === true
          : // The CLOB ends a list with the cursor `LTE=`.
            style !== "clob" || cursor !== "LTE=";
      return more && typeof cursor === "string" && cursor !== ""
        ? { query: { ...input.query, [field]: cursor } }
        : null;
    },
  };
}

const CURSOR_FIELDS = {
  clob: "next_cursor",
  keyset: "after_cursor",
  data: "cursor",
};

export function operationOf(written: Written): OperationDefinition {
  const imported = importedOperation(written);
  return {
    ...imported,
    examples: written.examples.map((example) => ({
      input: importedExample(written, example.input),
    })),
    meta: {
      ...imported.meta,
      group: written.group,
      ...(written.notes === undefined ? {} : { notes: [...written.notes] }),
    },
    ...(written.effect === "read" ? { noResult: notFound } : {}),
    ...(written.cursor === undefined
      ? {}
      : {
          pagination: pagination(written.cursor, CURSOR_FIELDS[written.cursor]),
        }),
    ...(written.security === "none"
      ? { anonymous: true }
      : { auth: { inject: [...L2] } }),
    request: { ...imported.request, baseUrl: BASES[written.api] },
  };
}
