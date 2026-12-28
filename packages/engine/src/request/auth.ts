import type {
  Injection,
  Input,
  Operation,
  Provider,
} from "../definition/definition";
import { type InputFieldError, pointer } from "./input";

/** Whether the operation can be served with no credential at all. */
export function isAnonymous(
  provider: Provider,
  operation?: Operation,
): boolean {
  return operation?.anonymous ?? provider.anonymous ?? false;
}

/** How to put the secret into a request to this operation, or to the provider's address when no operation matched. */
export function injectionOf(
  provider: Provider,
  operation?: Operation,
): readonly Injection[] {
  return operation?.auth?.inject ?? provider.auth?.inject ?? [];
}

/** Headers that carry a credential whatever the provider's own way of taking one. */
const CREDENTIAL_HEADERS = ["authorization", "cookie"];

/**
 * Where an input puts a credential: a header or a query parameter or a body field that is the
 * operation's slot for the secret, or a header that always carries one. A credential is duang's
 * to place, so a caller that supplies one is refused, and the request never holds a secret the
 * credential service did not.
 */
export function suppliedCredentials(
  provider: Provider,
  operation: Operation,
  input: Input,
): InputFieldError[] {
  const problem = "must not supply a credential";
  const found: InputFieldError[] = [];
  const injections = injectionOf(provider, operation);
  const inHeaders = new Set([
    ...CREDENTIAL_HEADERS,
    ...injections.flatMap((one) =>
      one.in === "header" ? [one.name.toLowerCase()] : [],
    ),
  ]);
  for (const name of Object.keys(input.headers))
    if (inHeaders.has(name.toLowerCase()))
      found.push({ at: `/headers${pointer(name)}`, problem });
  for (const one of injections) {
    if (one.in === "query" && Object.hasOwn(input.query, one.name))
      found.push({ at: `/query${pointer(one.name)}`, problem });
    const { body } = input;
    if (
      one.in === "body" &&
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.hasOwn(body, one.name)
    )
      found.push({ at: `/body${pointer(one.name)}`, problem });
  }
  return found;
}
