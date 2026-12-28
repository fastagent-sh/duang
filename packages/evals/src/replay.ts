import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A provider's response as it was recorded, with the request it answered. */
export interface Recording {
  /** `provider/name` of the file it was read from. */
  readonly id: string;
  readonly request: {
    readonly method: string;
    readonly url: string;
    /** Absent for a request that has no body. */
    readonly body?: unknown;
  };
  readonly response: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
    readonly body: unknown;
  };
}

/**
 * What the providers recorded, from `<root>/<provider>/fixtures/*.json`. A recording of an
 * invalid key is left out: it answers the same request as the recording of a valid one, and an
 * evaluation that wants a refused key says so itself.
 */
export function loadRecordings(root: string): Recording[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
    .flatMap((provider) => {
      const folder = join(root, provider.name, "fixtures");
      let names: string[];
      try {
        names = readdirSync(folder);
      } catch {
        return [];
      }
      return names
        .filter(
          (name) =>
            name.endsWith(".json") && !name.endsWith("-invalid-key.json"),
        )
        .map((name) => {
          const file = JSON.parse(
            readFileSync(join(folder, name), "utf8"),
          ) as Omit<Recording, "id">;
          return {
            id: `${provider.name}/${name.replace(/\.json$/, "")}`,
            request: file.request,
            response: file.response,
          };
        });
    });
}

/** What was asked of a provider, and what it was answered with. */
export interface Outbound {
  readonly method: string;
  readonly url: string;
  /** The recording that answered it, or `undefined` when there was none. */
  readonly answeredBy: string | undefined;
}

/** The status a request with no recording is answered with, so that it cannot be taken for a provider's. */
export const NO_RECORDING = 599;

const QUERY_AUTH_PARAMS = new Set(["api_key", "apikey", "key", "token"]);

/**
 * An address as what it asks for, whichever way its query spells a space (`+` or `%20`) and
 * whatever the order of its parameters, ignoring query-injected auth keys stripped from fixtures.
 */
function asked(address: string): string {
  const url = new URL(address);
  const query = [...url.searchParams.entries()]
    .filter(([name]) => !QUERY_AUTH_PARAMS.has(name.toLowerCase()))
    .map(([name, value]) => JSON.stringify([name, value]))
    .sort();
  return `${url.origin}${url.pathname}?${query.join("&")}`;
}

/** Whether two parsed JSON values are the same, whatever the order of an object's keys. */
function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => same(item, b[index]))
    );
  if (a !== null && typeof a === "object") {
    if (b === null || typeof b !== "object" || Array.isArray(b)) return false;
    const left = Object.entries(a);
    return (
      left.length === Object.keys(b).length &&
      left.every(([key, value]) =>
        same(value, (b as Record<string, unknown>)[key]),
      )
    );
  }
  return a === b;
}

/**
 * Answers a request to a provider with the recording of that request, which is found by its
 * method, its address and, when the recording has one, its body. `respond` is asked first, for an
 * answer no recording has (a provider that is down); a request that neither answers is told so
 * with 599 and is in `outbound` with no recording, for the evaluation to be refused.
 */
export function replay(
  recordings: readonly Recording[],
  options: {
    readonly respond?: (request: Request) => Response | undefined;
  } = {},
): { fetch: (request: Request) => Promise<Response>; outbound: Outbound[] } {
  const outbound: Outbound[] = [];
  return {
    outbound,
    async fetch(request) {
      const url = request.url;
      const note = (answeredBy: string | undefined) =>
        outbound.push({ method: request.method, url, answeredBy });
      const given = options.respond?.(request);
      if (given !== undefined) {
        note("respond");
        return given;
      }
      const text = await request.clone().text();
      const body = text === "" ? undefined : (JSON.parse(text) as unknown);
      const found = recordings.find(
        (recording) =>
          recording.request.method === request.method &&
          asked(recording.request.url) === asked(url) &&
          (recording.request.body === undefined ||
            same(recording.request.body, body)),
      );
      if (found === undefined) {
        note(undefined);
        return new Response("No recording answers this request", {
          status: NO_RECORDING,
        });
      }
      note(found.id);
      return Response.json(found.response.body, {
        status: found.response.status,
        headers: found.response.headers,
      });
    },
  };
}
