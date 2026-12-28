import type { Command as CommanderCommand } from "commander";
import type { Credentials } from "./credentials";
import { callPublicApi, type PublicApiResult } from "./http";
import type { Io } from "./io";
import type { NetworkFailure } from "./login";
import { EXIT, failure, type Outcome } from "./outcome";
import type { Style } from "./style";

/** What a command has to work with, which it asks for only when it needs it. */
export interface Context {
  readonly io: Io;
  readonly credentials: Credentials;
  /**
   * The origin of the server: `--api-url`, then `DUANG_API_URL`, then the server last signed in
   * to, then the hosted duang. A key given in `DUANG_API_KEY` is never sent to the server last
   * signed in to: with it, a server not said is the hosted duang.
   */
  origin(): Promise<string>;
  /** The origin of the server when `--api-url` or `DUANG_API_URL` says it. */
  saidOrigin(): string | undefined;
  /** Whether the person reads what is written, and not a program. */
  readonly human: boolean;
  /** Whether diagnostic lines should be written to stderr. */
  readonly verbose: boolean;
  /** Terminal styling helpers (no-op when output is not a color-capable TTY). */
  readonly style: Style;
}

export interface CommandMeta {
  readonly examples: readonly string[];
  /** Appended to unknown-option errors for this command when present. */
  readonly unknownOptionHint?:
    | string
    | ((rawMessage: string) => string | undefined);
  /** Custom message when a required positional argument is omitted. */
  readonly missingArgumentHint?: string;
}

export interface CommandRegistrar {
  /** Registers one or more commands onto the root commander program. */
  register(
    program: CommanderCommand,
    helpers: {
      readonly execute: (
        command: CommanderCommand,
        fn: (context: Context) => Promise<Outcome>,
      ) => Promise<void>;
      readonly setMeta: (command: CommanderCommand, meta: CommandMeta) => void;
    },
  ): void;
}

export function verboseLogger(
  context: Pick<Context, "io" | "verbose">,
): ((line: string) => void) | undefined {
  return context.verbose
    ? (line: string) => context.io.stderr.write(`${line}\n`)
    : undefined;
}

/** What a command says when the server cannot be reached or does not answer as it should. */
export function unreachable(error: NetworkFailure): Outcome {
  return failure(EXIT.retry, "unreachable", error.message, {
    ...(error.nextCheckAt === undefined
      ? {}
      : { next_check_at: error.nextCheckAt }),
  });
}

/** The key a command acts with, and where it came from: the environment first, and only it when it is given. */
export async function keyFor(
  context: Context,
): Promise<
  | { readonly key: string; readonly source: "environment" | "device" }
  | undefined
> {
  const given = context.io.env.DUANG_API_KEY;
  if (given !== undefined && given !== "")
    return { key: given, source: "environment" };
  const device = await context.credentials.device(await context.origin());
  return device === undefined
    ? undefined
    : { key: device.key, source: "device" };
}

const SIGN_IN_HOW =
  "A person at a terminal runs `duang login`. A program runs `duang login --request --open --json`, gives the person the `verification_uri_complete` it prints, and then runs `duang login --check <ticket> --json` until `status` is `authorized`.";

/** What a command says when there is no key, or the server does not take the one there is. */
export function signInRequired(
  source: "environment" | "device" | undefined,
): Outcome {
  const message =
    source === "environment"
      ? `The server does not accept DUANG_API_KEY. It was not replaced by anything else: give a key it accepts, or unset it and sign in again. ${SIGN_IN_HOW}`
      : source === "device"
        ? `The server no longer accepts this machine's key. Sign in again. ${SIGN_IN_HOW}`
        : `Not signed in. ${SIGN_IN_HOW} Or set DUANG_API_KEY to a team key.`;
  return failure(EXIT.humanAction, "sign_in", message, {
    user_action: {
      kind: "sign_in",
      instructions: [
        "duang login --request --open --json",
        "give the person verification_uri_complete, then run duang login --check <ticket> --json until status is authorized",
        "or set DUANG_API_KEY to a team key",
      ],
    },
  });
}

export type AuthedApi<A> =
  | { readonly kind: "ok"; readonly status: number; readonly value: A }
  | { readonly kind: "error"; readonly status: number; readonly error: unknown }
  | { readonly kind: "outcome"; readonly outcome: Outcome }
  | { readonly kind: "unreachable" }
  | { readonly kind: "unexpected"; readonly status?: number };

/** Calls a public duang API endpoint with the team key in use, mapping 401 to sign-in guidance. */
export async function asTeamApi<A>(
  context: Context,
  options: {
    readonly method: "GET" | "POST" | "DELETE";
    readonly path: string;
    readonly query?: Readonly<Record<string, string | number | undefined>>;
    readonly body?: unknown;
    readonly timeoutMs?: number;
  },
): Promise<AuthedApi<A>> {
  const origin = await context.origin();
  const using = await keyFor(context);
  if (using === undefined)
    return { kind: "outcome", outcome: signInRequired(undefined) };
  const result: PublicApiResult<A> = await callPublicApi<A>(
    context.io,
    origin,
    using.key,
    {
      ...options,
      verbose: verboseLogger(context),
    },
  );
  if (
    (result.kind === "error" || result.kind === "unexpected") &&
    result.status === 401
  )
    return { kind: "outcome", outcome: signInRequired(using.source) };
  return result;
}
