import { compileProvider } from "@duang-ai/engine/compile";
import { serper as serperDefinition } from "@duang-ai/providers/serper";
import { expect } from "vitest";
import { SERPER, serperCapabilities } from "./default-catalog";
import {
  Harness,
  type HarnessOptions,
  type Harness as HarnessType,
} from "./harness";
import { json, makeKey, startTeam } from "./teams";

/** A team with a key and a connection to Serper, and a supplier that answers as it is told. */

export const KEY = "serper-key-0123456789";
export const SEARCH = {
  organic: [{ title: "T", link: "https://a.example" }],
  credits: 1,
};
/** What the caller gets of it: what Serper charged is told as the call's cost, not in the data. */
export const SEARCHED = { organic: SEARCH.organic };

/**
 * Serper's `search` alone and serving no capability, so that what a test says of the catalog does not
 * change when a capability, another operation or another provider is added.
 */
const serper = serperDefinition;
const SERPER_ONLY = {
  providers: [
    compileProvider({
      ...serper,
      // What it says to ask is of the operations it has.
      meta: {
        title: "Serper",
        ...serper.meta,
        ask: (serper.meta?.ask ?? []).filter(
          (one) => one.operation === "search",
        ),
      },
      operations: serper.operations
        .filter((operation) => operation.name === "search")
        .map(({ capability: _, ...rest }) => rest),
    }),
  ],
  capabilities: [],
};

export interface Supplier {
  readonly seen: { url: string; apiKey: string | null; body: string }[];
  answer: () => Response | Promise<Response>;
  /** Runs when a request arrives, before it is answered. */
  onRequest?: () => Promise<void>;
}

export function supplier(
  answer: Supplier["answer"] = () => Response.json(SEARCH),
) {
  const given: Supplier = { seen: [], answer };
  const upstream = async (request: Request) => {
    given.seen.push({
      url: request.url,
      apiKey: request.headers.get("x-api-key"),
      body: await request.text(),
    });
    await given.onRequest?.();
    return given.answer();
  };
  return { given, upstream };
}

/** A team with a key, and a harness whose supplier is the given one. */
export async function setup(
  harness: () => HarnessType,
  options: {
    connect?: boolean;
    answer?: Supplier["answer"];
    /** Serper as it ships and the capabilities it serves, instead of Serper alone with no capability. */
    shipped?: boolean;
    /** Anything else the server is given. */
    server?: HarnessOptions;
  } = {},
) {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  const { given, upstream } = supplier(options.answer);
  const h = new Harness(h0.databaseURL, {
    ...options.server,
    fetch: upstream,
    catalog:
      options.shipped === true
        ? {
            providers: [SERPER],
            capabilities: serperCapabilities,
          }
        : SERPER_ONLY,
  });
  if (options.connect !== false) await connectSerper(h, teamId, owner.cookie);
  const call = (body: unknown, headers: Record<string, string> = {}) =>
    h.post("/v1/calls", body, { authorization: `Bearer ${key}`, ...headers });
  return { h0, h, owner, teamId, key, given, call };
}

export async function connectSerper(
  h: HarnessType,
  teamId: string,
  cookie: string,
) {
  return connectKey(h, teamId, cookie, "serper", KEY);
}

/** A team's connection to a provider that takes one key. */
export async function connectKey(
  h: HarnessType,
  teamId: string,
  cookie: string,
  provider: string,
  key: string,
) {
  const link = await h.post(
    `/v1/teams/${teamId}/connection-links`,
    { provider },
    { cookie },
  );
  const { url } = await json<{ url: string }>(link);
  const made = await h.post(
    `/v1/connection-links/${url.slice(url.lastIndexOf("/") + 1)}/api-key`,
    { secret: { key } },
    { cookie },
  );
  expect(made.status).toBe(201);
  return (await json<{ id: string }>(made)).id;
}

/** Serper's search, as a request of it: for `q`, and with what else the call says. */
export const search = ({
  q = "duang agents",
  ...extra
}: Record<string, unknown> = {}) => ({
  request: { method: "POST", url: SEARCH_URL, body: { q } },
  ...extra,
});

/** Where Serper's search is. */
export const SEARCH_URL = "https://google.serper.dev/search";
