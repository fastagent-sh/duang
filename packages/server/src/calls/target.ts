import type { WarningRef } from "./native-warnings";

/** What a call is about. A request is echoed without its query string, which can hold keys. */
export type Target =
  | { readonly kind: "capability"; readonly capability: string }
  | {
      readonly kind: "request";
      readonly warnings?: readonly WarningRef[];
      readonly method: string;
      readonly url: string;
      /** The provider the request matched, when known before any attempt. */
      readonly provider?: string;
      /** The operation the request is, when it matches one, by its key. */
      readonly operation?: string;
    };

/** Whose credential served an attempt. */
export type Credential =
  | {
      readonly kind: "connection";
      readonly connectionId: string;
      /** The account identity the connection was authorized as. */
      readonly account?: string;
      /** True when the deployment's OAuth app is billed by the provider, so the team pays via a wallet hold. */
      readonly billed?: true;
    }
  | { readonly kind: "duang" }
  | { readonly kind: "anonymous" };

/** Whether this credential incurs a wallet hold and settlement through deployment procurement. */
export function isBilledCredential(credential: Credential): boolean {
  return (
    credential.kind === "duang" ||
    (credential.kind === "connection" && credential.billed === true)
  );
}

export interface ServedBy {
  readonly provider: string;
  /** The operation's key; absent for a request that matched no operation. */
  readonly operation?: string;
  readonly credential: Credential;
  /** Present only when the caller allowed loosening and a filter was actually not applied. */
  readonly ignoredFilters?: readonly string[];
}

/** The echo of a native request: scheme, host and path, without anything that can carry a key. */
export function echoUrl(url: string): string {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}`;
}

/**
 * What a call asked for, in a line a person can read: the capability, or the method and address of
 * a request, with the address as it is echoed, without its query.
 */
export function wantedBy(
  body:
    | { readonly capability: string }
    | { readonly request: { readonly method: string; readonly url: string } },
): string {
  return "capability" in body
    ? body.capability
    : `${body.request.method} ${echoUrl(body.request.url)}`;
}

export function assertTarget(target: Target): void {
  if (target.kind === "capability") {
    if (target.capability.trim() === "") throw new Error("Invalid capability");
    return;
  }
  if (target.provider !== undefined && target.provider.trim() === "")
    throw new Error("Invalid provider");
  if (target.operation !== undefined && target.operation.trim() === "")
    throw new Error("Invalid operation");
  const parsed = new URL(target.url);
  if (
    target.method.trim() === "" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    parsed.username !== "" ||
    parsed.password !== ""
  )
    throw new Error("A request is recorded without its query or credentials");
}

/** An operation's id, from its key: what is after the method. */
export function idOf(key: string): string {
  return key.slice(key.indexOf(" ") + 1);
}
