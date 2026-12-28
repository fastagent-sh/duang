import {
  at,
  type FailureRule,
  type Injection,
  type InputSchema,
  type Json,
  type NoResultRule,
  type OperationDefinition,
} from "@duang-ai/engine/definition";
import { importedExample, importedOperation } from "@duang-ai/engine/openapi";

/** Where Binance serves what needs an account, and everything but the market data. */
export const API = "https://api.binance.com";
/**
 * Where it serves market data and nothing else, which accepts requests from the United States as
 * the other does not.
 */
export const MARKET = "https://data-api.binance.vision";

/**
 * An operation as `generate.ts` writes it: what the engine's imported operations are, and the way
 * Binance authenticates it. `none` needs nothing, `key` the API key in a header, and `signed` the
 * key and a signature of the query, which is made over it with the secret, with the time of the
 * request in it.
 */
export interface Written {
  readonly name: string;
  readonly group: string;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly effect: "read" | "write";
  readonly summary: string;
  readonly description: string;
  readonly notes?: readonly string[];
  readonly input: InputSchema;
  readonly fields: Readonly<Record<string, "query">>;
  readonly examples: readonly {
    readonly input: Readonly<Record<string, Json>>;
  }[];
  readonly security: "none" | "key" | "signed";
  /** Served at the market-data address as well, which is the one used. */
  readonly market?: true;
  /** The address of a product that is served at one of its own, such as the futures'. */
  readonly base?: string;
}

const KEY: Injection = { in: "header", name: "X-MBX-APIKEY", value: "{key}" };
const SIGNED: readonly Injection[] = [
  KEY,
  { in: "query", name: "timestamp", value: "{now_ms}" },
  {
    in: "query",
    name: "signature",
    sign: {
      hmac: "sha256",
      secret: "secret",
      over: "{query}",
      encoding: "hex",
    },
  },
];

/**
 * What Binance says of a request that is wrong in a way that is told by its code. An invalid
 * symbol and an order that does not exist are the miss; a 418 is an address banned for asking too
 * much after a 429, which is a rate limit all the same.
 */
const MISSES = new Set([-1121, -2013]);
export const noResult: NoResultRule = {
  when: ({ response }) =>
    response.status === 400 && MISSES.has(at(response.body, "code") as number),
};
// An API key that is not one, one that is refused for this address or this action, and a signature
// that is not the secret's: each is the credential, and what a person can mend.
const REFUSED = new Set([-2014, -2015, -1022]);
export const failure: FailureRule = ({ response }) => {
  if (response.status === 418) return "rate_limited";
  return REFUSED.has(at(response.body, "code") as number)
    ? "credential_refused"
    : undefined;
};

export function operationOf(written: Written): OperationDefinition {
  const document = {
    name: written.name,
    method: written.method,
    path: written.path,
    effect: written.effect,
    summary: written.summary,
    description: written.description,
    input: written.input,
    fields: written.fields,
  };
  const imported = importedOperation(document);
  return {
    ...imported,
    examples: written.examples.map((example) => ({
      input: importedExample(document, example.input),
    })),
    meta: {
      ...imported.meta,
      group: written.group,
      ...(written.notes === undefined ? {} : { notes: [...written.notes] }),
    },
    noResult,
    ...(written.security === "none"
      ? { anonymous: true }
      : {
          auth: {
            inject: written.security === "key" ? [KEY] : [...SIGNED],
          },
        }),
    request:
      written.base !== undefined
        ? { ...imported.request, baseUrl: written.base }
        : written.market === true
          ? { ...imported.request, baseUrl: MARKET }
          : imported.request,
  };
}
