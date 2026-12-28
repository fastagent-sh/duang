import {
  type Credentials,
  type Device,
  StorageError,
  type Ticket,
} from "./credentials";
import { UsageError } from "./errors";
import { send, Unreachable } from "./http";
import type { Io } from "./io";

const GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const SLOW_DOWN_S = 5;
const BACKOFF_CEILING_S = 60;
const LABEL_MAX = 64;

export type LoginState =
  | {
      readonly status: "pending";
      readonly ticket: string;
      readonly verification_uri: string;
      readonly verification_uri_complete: string;
      readonly user_code: string;
      readonly expires_at: string;
      readonly interval: number;
      readonly next_check_at: string;
    }
  | {
      readonly status: "authorized";
      readonly team_id: string;
      readonly team_name: string;
      readonly key_id: string;
    }
  | { readonly status: "denied" }
  | { readonly status: "expired" };

/** The server cannot be reached, or answered as it should not: try again later. */
export class NetworkFailure extends Error {
  constructor(
    message: string,
    readonly nextCheckAt?: string,
  ) {
    super(message);
    this.name = "NetworkFailure";
  }
}

/** The request or the key is not one that can go on: authorize again. */
export class LoginFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoginFailure";
  }
}

interface RequestedResponse {
  readonly device_code: string;
  readonly user_code: string;
  readonly verification_uri: string;
  readonly verification_uri_complete: string;
  readonly expires_in: number;
  readonly interval: number;
}

interface IssuedResponse {
  readonly access_token: string;
  readonly key_id: string;
  readonly team_id: string;
  readonly team_name: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseRequested(value: unknown): RequestedResponse | undefined {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.device_code !== "string" ||
    typeof value.user_code !== "string" ||
    typeof value.verification_uri !== "string" ||
    typeof value.verification_uri_complete !== "string" ||
    typeof value.expires_in !== "number" ||
    !Number.isFinite(value.expires_in) ||
    typeof value.interval !== "number" ||
    !Number.isFinite(value.interval)
  ) {
    return undefined;
  }
  return value as unknown as RequestedResponse;
}

function parseIssued(value: unknown): IssuedResponse | undefined {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.access_token !== "string" ||
    typeof value.key_id !== "string" ||
    typeof value.team_id !== "string" ||
    typeof value.team_name !== "string"
  ) {
    return undefined;
  }
  return value as unknown as IssuedResponse;
}

function refusalCode(value: unknown): string | undefined {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : undefined;
}

/** A name for a ticket that is nothing to the server, and no credential: it is only a local handle. */
function newTicketName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `tk_${btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")}`;
}

function deviceLabel(io: Io, given: string | undefined): string {
  const said = given ?? `duang CLI on ${io.hostname()}`;
  return Array.from(said.trim()).slice(0, LABEL_MAX).join("");
}

function pending(name: string, kept: Ticket): LoginState {
  return {
    status: "pending",
    ticket: name,
    verification_uri: kept.verification_uri,
    verification_uri_complete: kept.verification_uri_complete,
    user_code: kept.user_code,
    expires_at: new Date(kept.expires_at).toISOString(),
    interval: kept.interval,
    next_check_at: new Date(kept.next_check_at).toISOString(),
  };
}

/** Asks the server for a request to be answered, and keeps what is needed to check it later. */
export async function requestLogin(
  io: Io,
  credentials: Credentials,
  origin: string,
  options: {
    readonly label?: string | undefined;
    readonly verbose?: ((line: string) => void) | undefined;
  },
): Promise<LoginState> {
  let answer: Awaited<ReturnType<typeof send>>;
  try {
    answer = await send(io, origin, {
      method: "POST",
      path: "/api/auth/device/code",
      body: { device_label: deviceLabel(io, options.label) },
      ...(options.verbose === undefined ? {} : { verbose: options.verbose }),
    });
  } catch (error) {
    if (error instanceof Unreachable) throw new NetworkFailure(error.message);
    throw error;
  }
  const parsed = parseRequested(answer.body);
  if (answer.status === 429 || answer.status >= 500)
    throw new NetworkFailure("The server did not take the request. Try again.");
  if (answer.status !== 200 || parsed === undefined)
    throw new LoginFailure("The server did not accept the request to sign in.");
  const now = io.now();
  const kept: Ticket = {
    device_code: parsed.device_code,
    user_code: parsed.user_code,
    verification_uri: parsed.verification_uri,
    verification_uri_complete: parsed.verification_uri_complete,
    expires_at: now + parsed.expires_in * 1000,
    interval: parsed.interval,
    next_check_at: now + parsed.interval * 1000,
    failures: 0,
  };
  const name = newTicketName();
  await credentials.saveTicket(origin, name, kept);
  return pending(name, kept);
}

function backoffMs(kept: Ticket, failures: number): number {
  return Math.min(kept.interval * 2 ** failures, BACKOFF_CEILING_S) * 1000;
}

/**
 * Asks once, no oftener than the server permits, whether the person has answered. A key that is
 * given is saved before it is reported, and a check made again afterwards says the same and asks
 * nothing, so that no second key is made.
 */
export async function checkLogin(
  io: Io,
  credentials: Credentials,
  origin: string,
  name: string,
  verbose?: (line: string) => void,
): Promise<LoginState> {
  const kept = await credentials.ticket(origin, name);
  if (kept === undefined)
    throw new UsageError("There is no such request for this server.");
  if (kept.authorized !== undefined)
    return { status: "authorized", ...kept.authorized };
  const now = io.now();
  if (now >= kept.expires_at) {
    await credentials.dropTicket(origin, name);
    return { status: "expired" };
  }
  if (now < kept.next_check_at) return pending(name, kept);

  let answer: Awaited<ReturnType<typeof send>>;
  try {
    answer = await send(io, origin, {
      method: "POST",
      path: "/api/auth/device/key",
      body: {
        grant_type: GRANT,
        device_code: kept.device_code,
        client_id: "duang-cli",
      },
      ...(verbose === undefined ? {} : { verbose }),
    });
  } catch (error) {
    if (!(error instanceof Unreachable)) throw error;
    return failedCheck(io, credentials, origin, name, kept, error.message);
  }

  if (answer.status === 200) {
    const given = parseIssued(answer.body);
    if (given === undefined)
      return failedCheck(
        io,
        credentials,
        origin,
        name,
        kept,
        "The server answered with what was not understood",
      );
    return saved(io, credentials, origin, name, kept, given);
  }
  const code = refusalCode(answer.body);
  if (answer.status === 400 && code === "authorization_pending")
    return waiting(credentials, origin, name, kept, io.now(), kept.interval);
  if (answer.status === 400 && code === "slow_down")
    return waiting(
      credentials,
      origin,
      name,
      kept,
      io.now(),
      kept.interval + SLOW_DOWN_S,
    );
  if (answer.status === 429) {
    const after = Number(answer.headers.get("retry-after"));
    return waiting(
      credentials,
      origin,
      name,
      kept,
      io.now(),
      Number.isFinite(after) && after > 0 ? after : kept.interval + SLOW_DOWN_S,
    );
  }
  if (answer.status === 400 && code === "access_denied") {
    await credentials.dropTicket(origin, name);
    return { status: "denied" };
  }
  if (answer.status === 400 && code === "expired_token") {
    await credentials.dropTicket(origin, name);
    return { status: "expired" };
  }
  if (answer.status === 400) {
    // Spent, or never the server's: nothing more can come of it, and a new request is the way on.
    await credentials.dropTicket(origin, name);
    throw new LoginFailure(
      "This request can no longer be used. If it was approved, a key may have been made that this machine did not receive: revoke it in the console, then sign in again.",
    );
  }
  return failedCheck(
    io,
    credentials,
    origin,
    name,
    kept,
    "The server could not answer",
  );
}

async function waiting(
  credentials: Credentials,
  origin: string,
  name: string,
  kept: Ticket,
  now: number,
  interval: number,
): Promise<LoginState> {
  const next: Ticket = {
    ...kept,
    interval,
    next_check_at: now + interval * 1000,
    failures: 0,
  };
  await credentials.saveTicket(origin, name, next);
  return pending(name, next);
}

async function failedCheck(
  io: Io,
  credentials: Credentials,
  origin: string,
  name: string,
  kept: Ticket,
  message: string,
): Promise<never> {
  const failures = kept.failures + 1;
  const next: Ticket = {
    ...kept,
    failures,
    next_check_at: io.now() + backoffMs(kept, failures),
  };
  await credentials.saveTicket(origin, name, next);
  throw new NetworkFailure(message, new Date(next.next_check_at).toISOString());
}

async function saved(
  io: Io,
  credentials: Credentials,
  origin: string,
  name: string,
  kept: Ticket,
  given: IssuedResponse,
): Promise<LoginState> {
  const before = await credentials.device(origin).catch(() => undefined);
  const device: Device = {
    key: given.access_token,
    key_id: given.key_id,
    team_id: given.team_id,
    team_name: given.team_name,
  };
  const authorized = {
    team_id: given.team_id,
    team_name: given.team_name,
    key_id: given.key_id,
  };
  try {
    await credentials.saveDevice(origin, name, device, {
      ...kept,
      authorized,
    });
  } catch (error) {
    if (error instanceof StorageError)
      throw new StorageError(
        `${error.message}. The server made a key (${given.key_id}) that this machine could not keep: revoke it in the console, then sign in again.`,
      );
    throw new StorageError(
      `The key could not be saved. The server made a key (${given.key_id}) that this machine did not keep: revoke it in the console, then sign in again.`,
    );
  }
  // The key this one replaces is no use to anyone now, and is ended where it can be.
  if (before !== undefined && before.key_id !== device.key_id)
    await send(io, origin, {
      method: "DELETE",
      path: "/v1/device-key",
      key: before.key,
    }).catch(() => undefined);
  return { status: "authorized", ...authorized };
}

/** Revokes the key this machine holds for the server, and then forgets it. */
export async function logout(
  io: Io,
  credentials: Credentials,
  origin: string,
  verbose?: (line: string) => void,
): Promise<{ readonly revoked: boolean; readonly key_id?: string }> {
  const device = await credentials.device(origin);
  if (device === undefined) return { revoked: false };
  let answer: Awaited<ReturnType<typeof send>>;
  try {
    answer = await send(io, origin, {
      method: "DELETE",
      path: "/v1/device-key",
      key: device.key,
      ...(verbose === undefined ? {} : { verbose }),
    });
  } catch (error) {
    if (error instanceof Unreachable) throw new NetworkFailure(error.message);
    throw error;
  }
  // Already ended is as good as ended now.
  if (answer.status !== 204 && answer.status !== 401)
    throw new LoginFailure(
      "The key could not be revoked, so it is kept here. Try again, or revoke it in the console.",
    );
  await credentials.dropDevice(origin);
  return { revoked: answer.status === 204, key_id: device.key_id };
}
