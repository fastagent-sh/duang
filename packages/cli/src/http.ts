import type { Io } from "./io";

/** Nothing answered: the connection failed or timed out. */
export class Unreachable extends Error {
  constructor() {
    super("The server cannot be reached");
    this.name = "Unreachable";
  }
}

export interface Answer {
  readonly status: number;
  readonly headers: Headers;
  /** The body as JSON, or undefined when it is not. */
  readonly body: unknown;
}

const TIMEOUT_MS = 70_000;

/**
 * One request to the server at `origin`. A key goes only where it was made for, so a redirect is
 * not followed: it is an answer that is not understood, and the key does not leave with it.
 */
export async function send(
  io: Io,
  origin: string,
  options: {
    readonly method: "GET" | "POST" | "DELETE";
    readonly path: string;
    readonly query?: Readonly<Record<string, string | number | undefined>>;
    readonly body?: unknown;
    readonly key?: string;
    readonly timeoutMs?: number;
    readonly verbose?: ((line: string) => void) | undefined;
  },
): Promise<Answer> {
  const url = new URL(options.path, origin);
  if (options.query !== undefined) {
    for (const [name, value] of Object.entries(options.query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
  }
  const started = io.now();
  let response: Response;
  try {
    response = await io.fetch(url, {
      method: options.method,
      redirect: "manual",
      headers: {
        accept: "application/json",
        ...(options.body === undefined
          ? {}
          : { "content-type": "application/json" }),
        ...(options.key === undefined
          ? {}
          : { authorization: `Bearer ${options.key}` }),
      },
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch {
    options.verbose?.(
      `[verbose] ${options.method} ${url.origin}${url.pathname} -> unreachable (${io.now() - started}ms)`,
    );
    throw new Unreachable();
  }
  options.verbose?.(
    `[verbose] ${options.method} ${url.origin}${url.pathname} -> ${response.status} (${io.now() - started}ms)`,
  );
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return { status: response.status, headers: response.headers, body };
}

export type PublicApiResult<A> =
  | { readonly kind: "ok"; readonly status: number; readonly value: A }
  | { readonly kind: "error"; readonly status: number; readonly error: unknown }
  | { readonly kind: "unreachable" }
  | { readonly kind: "unexpected"; readonly status?: number };

/**
 * Calls one endpoint of the public duang API over `io.fetch`. Redirects are never followed so the
 * bearer key cannot leave the configured origin.
 */
export async function callPublicApi<A>(
  io: Io,
  origin: string,
  key: string,
  options: {
    readonly method: "GET" | "POST" | "DELETE";
    readonly path: string;
    readonly query?: Readonly<Record<string, string | number | undefined>>;
    readonly body?: unknown;
    readonly timeoutMs?: number;
    readonly verbose?: ((line: string) => void) | undefined;
  },
): Promise<PublicApiResult<A>> {
  let answer: Answer;
  try {
    answer = await send(io, origin, { ...options, key });
  } catch (error) {
    if (error instanceof Unreachable) return { kind: "unreachable" };
    throw error;
  }
  if (answer.status >= 200 && answer.status < 300) {
    if (answer.body === undefined)
      return { kind: "unexpected", status: answer.status };
    return { kind: "ok", status: answer.status, value: answer.body as A };
  }
  if (answer.status >= 400 && answer.status <= 599) {
    return { kind: "error", status: answer.status, error: answer.body };
  }
  return { kind: "unexpected", status: answer.status };
}
