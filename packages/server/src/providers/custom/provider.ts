import { compileProvider } from "@duang-ai/engine/compile";
import type { Injection, Provider } from "@duang-ai/engine/definition";
import { scopesOverlap } from "@duang-ai/engine/match";
import {
  type ImportedOperation,
  importedOperation,
} from "@duang-ai/engine/openapi";
import {
  checkDestination,
  type DestinationPolicy,
  type RefusalReason,
} from "../destination";

export interface CustomProviderInput {
  readonly name: string;
  readonly baseUrl: string;
  /** The parts of the secret a member pastes; a single API key is `key`, the default. */
  readonly fields?: readonly string[];
  readonly inject: readonly Injection[];
  /** The operations last imported from an OpenAPI document; without them, only native requests. */
  readonly imported?: ImportedOperations;
}

/** What one import of an OpenAPI document gave. */
export interface ImportedOperations {
  /** New for each import, and so for each list of operations. */
  readonly id: string;
  readonly at: number;
  readonly operations: readonly ImportedOperation[];
}

export type Registration =
  | { readonly kind: "registered"; readonly provider: Provider }
  /** The address may not be sent to under the deployment's policy. */
  | { readonly kind: "destination_refused"; readonly reason: RefusalReason }
  /** The input does not make a provider; `problem` says why. */
  | { readonly kind: "invalid_input"; readonly problem: string }
  | { readonly kind: "reserved_name" }
  | { readonly kind: "name_taken" }
  /** The address is already served by another provider of the catalog or of this team. */
  | { readonly kind: "address_taken"; readonly provider: string };

/**
 * What a custom provider is, from what a member registered. Stored registrations are built again
 * with this each time they are read, so a provider is always checked by the current compiler.
 */
export function customProvider(given: CustomProviderInput): Provider {
  if (given.imported === undefined) return compileCustomProvider(given);
  // An import the compiler of the day refuses leaves the provider as it was registered, so the
  // team's native requests to it, and its other providers, still work.
  const build = () => {
    try {
      return compileCustomProvider(given);
    } catch {
      const { imported: _, ...registered } = given;
      return compileCustomProvider(registered);
    }
  };
  // A provider with operations is read on every call of its team, and compiling hundreds of them
  // each time would be most of the call. An import's id is new for each import, so what was built
  // of it stays what it is; the rest of the key is what the registration said.
  const key = JSON.stringify([
    given.imported.id,
    given.name,
    given.baseUrl,
    given.fields ?? null,
    given.inject,
  ]);
  const cached = built.get(key);
  if (cached !== undefined) {
    // Kept as the most recently used.
    built.delete(key);
    built.set(key, cached);
    return cached;
  }
  const provider = build();
  built.set(key, provider);
  for (const oldest of built.keys()) {
    if (built.size <= BUILT_MAX) break;
    built.delete(oldest);
  }
  return provider;
}

/** The provider, operations and all, or the compiler's reason it is not one. */
export function compileCustomProvider(given: CustomProviderInput): Provider {
  return compileProvider({
    name: given.name,
    hosts: [given.baseUrl],
    auth: {
      ...(given.fields === undefined ? {} : { fields: given.fields }),
      inject: given.inject,
    },
    operations: (given.imported?.operations ?? []).map(importedOperation),
  });
}

const BUILT_MAX = 64;
const built = new Map<string, Provider>();

/**
 * A team's own provider. It is built only from a name, an address and how the secret goes in, so
 * it has no usage, OAuth or anonymous route: it can only be served by the team's connection, is
 * never billed and is never routed to. `existing` is the catalog's providers and this team's.
 */
export function registerCustomProvider(
  given: CustomProviderInput,
  existing: readonly Provider[],
  policy: DestinationPolicy,
): Registration {
  // First, so a member is told what is wrong with the address itself.
  const destination = checkDestination(given.baseUrl, policy);
  if (destination.kind === "refused")
    return { kind: "destination_refused", reason: destination.reason };
  let provider: Provider;
  try {
    provider = customProvider(given);
  } catch (error) {
    return {
      kind: "invalid_input",
      problem: error instanceof Error ? error.message : "Invalid provider",
    };
  }
  // duang is the product's own name, and status is the providers status route, which no provider takes.
  if (provider.name === "duang" || provider.name === "status")
    return { kind: "reserved_name" };
  if (existing.some((other) => other.name === provider.name))
    return { kind: "name_taken" };
  for (const other of existing)
    for (const host of other.hosts)
      for (const own of provider.hosts)
        if (scopesOverlap(host, own))
          return { kind: "address_taken", provider: other.name };
  return { kind: "registered", provider };
}
