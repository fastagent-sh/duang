// What the record scripts of providers/* share: the answer of a provider to a key that it never
// issued, to a request that needs no key, and to a request with a key that was issued (a recording
// that `succeeds`), written as the fixtures that provider-fixtures reads. A key that is made up is
// made up here; one that was issued comes from the environment. Neither is part of what is
// recorded, and the run refuses to write a fixture that contains it. A list in an answer is cut
// to its first entries, and the fixture says how long it was. What is kept names no real person:
// every record script ends with `anonymizeRecordings`.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { Anonymizer, namesPeople } from "./anonymize";

export const INVALID_KEY = "0123456789abcdef0123456789abcdef";

export interface Invalid {
  /** The fixture's file name, which ends in `-invalid-key`. */
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly method: "GET" | "POST";
  /** The address as the definition builds it, without the key. */
  readonly url: string;
  readonly body?: unknown;
  /**
   * Where the made-up key goes: a header with its prefix, or a query parameter. Without it the
   * request is sent as it is, to a provider that answers it with no key.
   */
  readonly key?:
    | {
        readonly header: string;
        readonly prefix?: string;
        /** A key that was issued, for a provider that publishes one for anyone to use. */
        readonly value?: string;
      }
    | { readonly query: string; readonly value?: string };
  /** What else the request is sent with, which is not recorded. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * The operation's address, `GET host/path` with its template for an id, which the fixture is
   * filed under. With it, `input` is written as the operation takes it (`{ query }`, `{ body }`,
   * `{ path }`). Without it the fixture is written as `provider/operation`, which the replay check
   * does not read.
   */
  readonly address?: string;
  /** Where the request is really sent, when that is not `url`; `url` is still what is recorded. */
  readonly sentTo?: string;
  /** Made with a key that was issued: any answer that is not a success stops the run. */
  readonly succeeds?: boolean;
  /** Response headers to record besides the content type, by lower-case name. */
  readonly keep?: readonly string[];
}

const KEPT_ENTRIES = 3;

/** Every list cut to its first entries, at any depth. */
function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

/** A person that no one is. */
const FICTIONAL = {
  name: "Jane Doe",
  email: "jane.doe@example.com",
  linkedin: "jane-doe-example",
  handle: "janedoe",
} as const;

/**
 * The person that a recording asks about: the one the environment names, as
 * `RECORD_PERSON_<KIND>`, or, without one, the made-up one, which only a recording that needs no
 * real answer can be made with.
 */
export function subject(kind: keyof typeof FICTIONAL): {
  readonly value: string;
  readonly real: boolean;
} {
  const given = process.env[`RECORD_PERSON_${kind.toUpperCase()}`];
  return given === undefined || given === ""
    ? { value: FICTIONAL[kind], real: false }
    : { value: given, real: true };
}

/** A recording's text with the people the environment named replaced, however they are spelled. */
function withoutSubjects(text: string): string {
  let out = text;
  for (const kind of ["email", "linkedin", "name", "handle"] as const) {
    const { value, real } = subject(kind);
    if (!real) continue;
    const made = FICTIONAL[kind];
    for (const [from, to] of [
      [value, made],
      [encodeURIComponent(value), encodeURIComponent(made)],
      [value.replaceAll(" ", "+"), made.replaceAll(" ", "+")],
    ] as const)
      out = out.replaceAll(from, to);
  }
  return out;
}

/**
 * Rewrites the recordings of `providers/<provider>/fixtures/` as the repository keeps them, through
 * anonymize.ts. One that already is stays as it is.
 */
export function anonymizeRecordings(directory: URL): void {
  const provider = directory.pathname.split("/").filter(Boolean).at(-2);
  if (provider === undefined || !namesPeople(provider)) return;
  for (const file of readdirSync(directory)) {
    if (!file.endsWith(".json")) continue;
    const address = new URL(file, directory);
    const before = readFileSync(address, "utf8");
    const after = `${JSON.stringify(
      new Anonymizer().fixture(provider, JSON.parse(withoutSubjects(before))),
      null,
      2,
    )}\n`;
    if (
      JSON.stringify(JSON.parse(before)) !== JSON.stringify(JSON.parse(after))
    )
      writeFileSync(address, after);
  }
}

export async function recordInvalid(
  provider: string,
  directory: URL,
  recordings: readonly Invalid[],
): Promise<void> {
  const files: [string, string][] = [];
  for (const recording of recordings) {
    const sent = new URL(recording.sentTo ?? recording.url);
    const headers: Record<string, string> = {
      accept: "application/json",
      ...recording.headers,
    };
    const secret = recording.key?.value ?? INVALID_KEY;
    if (recording.key === undefined) {
      // Sent as it is.
    } else if ("header" in recording.key)
      headers[recording.key.header] = (recording.key.prefix ?? "") + secret;
    else sent.searchParams.set(recording.key.query, secret);
    if (recording.body !== undefined)
      headers["content-type"] = "application/json";
    const response = await fetch(sent, {
      method: recording.method,
      headers,
      ...(recording.body === undefined
        ? {}
        : { body: JSON.stringify(recording.body) }),
      redirect: "manual",
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    if (response.status >= (recording.succeeds ? 400 : 500)) {
      console.error(
        `${recording.name}: ${provider} answered ${response.status}; nothing was written.`,
      );
      process.exit(1);
    }
    const content = `${JSON.stringify(
      {
        operation: recording.address ?? `${provider}/${recording.operation}`,
        recorded_at: new Date().toISOString(),
        cut_from: lengths(body),
        input: recording.input,
        request: {
          method: recording.method,
          url: recording.url,
          ...(recording.body === undefined ? {} : { body: recording.body }),
        },
        response: {
          status: response.status,
          headers: {
            "content-type": response.headers.get("content-type") ?? "",
            ...Object.fromEntries(
              (recording.keep ?? []).flatMap((name) => {
                const value = response.headers.get(name);
                return value === null ? [] : [[name, value]];
              }),
            ),
          },
          body: cut(body),
        },
      },
      null,
      2,
    )}\n`;
    if (content.includes(secret)) {
      console.error("The key appears in a response; nothing was written.");
      process.exit(1);
    }
    files.push([recording.name, content]);
    console.log(`${recording.name}: status ${response.status}`);
  }
  mkdirSync(directory, { recursive: true });
  for (const [name, content] of files)
    writeFileSync(new URL(`${name}.json`, directory), content);
  anonymizeRecordings(directory);
}

/** How long each list of the answer's top level was, where it was cut. */
function lengths(body: unknown): Record<string, number> {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return {};
  return Object.fromEntries(
    Object.entries(body).flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
}
