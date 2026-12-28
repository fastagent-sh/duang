import type { Provider } from "@duang-ai/engine/definition";
import {
  importOpenApi,
  OpenApiError,
  type Skipped,
} from "@duang-ai/engine/openapi";
import { Schema } from "effect";
import type { MemberActor } from "../../lib/actor";
import type { DestinationPolicy } from "../destination";
import {
  type CustomProviderInput,
  compileCustomProvider,
  customProvider,
  type ImportedOperations,
  type Registration,
  registerCustomProvider,
} from "./provider";

export interface StoredCustomProvider {
  readonly input: CustomProviderInput;
  readonly createdBy: string;
  readonly createdAt: number;
}

/** Who registered a provider: their id, and their name while their account is there to say it. */
export interface Registrant {
  readonly id: string;
  readonly name: string | null;
}

/** A provider as it is read back, with who registered it. */
export interface ListedCustomProvider extends StoredCustomProvider {
  readonly registrant: Registrant;
}

export interface CustomProviderStore {
  /** Only this team's, oldest first. */
  list(teamId: string): Promise<readonly ListedCustomProvider[]>;
  /**
   * Runs `decide` on the team's providers while no other registration of the team can run, and
   * stores `given` only if it says `registered`. Without that, two members registering
   * overlapping addresses at once would both pass the overlap check.
   */
  register(
    teamId: string,
    given: StoredCustomProvider,
    decide: (existing: readonly Provider[]) => Registration,
  ): Promise<Registration>;
  /** Replaces the provider's operations, or takes them away; false when there is no such provider. */
  setOperations(
    teamId: string,
    name: string,
    imported: ImportedOperations | null,
  ): Promise<boolean>;
  /** False when the team has no provider of that name. */
  remove(teamId: string, name: string): Promise<boolean>;
}

/**
 * Whether an address answers at all. Any HTTP response counts, an error status included: the
 * check is that the name resolves and something is listening, not that the key works.
 */
export interface AddressProbe {
  reachable(url: string): Promise<boolean>;
}

/**
 * Whether the team still relies on a provider. A provider that something still names could not
 * serve it once removed, and it could not be told why.
 */
export interface ProviderUsage {
  inUse(teamId: string, provider: string): Promise<boolean>;
}

export const CustomProviderErrorCodeSchema = Schema.Literals([
  "not_found",
  "in_use",
  "invalid_input",
  "invalid_document",
  "reserved_name",
  "name_taken",
  "address_taken",
  "destination_refused",
  "unreachable",
]);
export type CustomProviderErrorCode = typeof CustomProviderErrorCodeSchema.Type;

export class CustomProviderError extends Schema.TaggedError<
  CustomProviderError,
  { readonly brand: unique symbol }
>()("CustomProviderError", {
  code: CustomProviderErrorCodeSchema,
  /** Says what is wrong when the code is not enough: a reason, or the provider holding the address. */
  detail: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    return this.code;
  }
}

export interface CustomProviderServices {
  readonly store: CustomProviderStore;
  /** The catalog's providers: a custom provider may not take their names or addresses. */
  readonly catalogProviders: readonly Provider[];
  readonly probe: AddressProbe;
  readonly destinations: DestinationPolicy;
  readonly usage: ProviderUsage;
  readonly now?: () => number;
}

export interface CustomProviderListing {
  readonly provider: Provider;
  readonly input: CustomProviderInput;
  readonly registrant: Registrant;
  readonly createdAt: number;
}

/** What an import made of a document: the provider with its operations, and what was left out. */
export interface Imported {
  readonly listing: CustomProviderListing;
  readonly skipped: readonly Skipped[];
}

/** What a team member can do with the team's own providers. */
export interface CustomProviders {
  list(): Promise<readonly CustomProviderListing[]>;
  register(given: CustomProviderInput): Promise<CustomProviderListing>;
  /**
   * Gives the provider the operations of an OpenAPI document, in place of those it had. `read`
   * names the POST operations that only read.
   */
  importOperations(
    name: string,
    given: { readonly document: unknown; readonly read?: readonly string[] },
  ): Promise<Imported>;
  /** Takes the provider's operations away, leaving its native requests. */
  removeOperations(name: string): Promise<CustomProviderListing>;
  remove(name: string): Promise<void>;
}

/** What the operations of one provider may come to, kept with it and read on each of its calls. */
export const OPERATIONS_MAX_BYTES = 2 * 1024 * 1024;

export function customProviders(
  services: CustomProviderServices,
  member: MemberActor,
): CustomProviders {
  const now = services.now ?? Date.now;

  function refuse(
    registration: Exclude<Registration, { kind: "registered" }>,
  ): never {
    switch (registration.kind) {
      case "destination_refused":
        throw new CustomProviderError({
          code: "destination_refused",
          detail: registration.reason,
        });
      case "invalid_input":
        throw new CustomProviderError({
          code: "invalid_input",
          detail: registration.problem,
        });
      case "address_taken":
        throw new CustomProviderError({
          code: "address_taken",
          detail: registration.provider,
        });
      case "reserved_name":
      case "name_taken":
        throw new CustomProviderError({ code: registration.kind });
    }
  }

  async function find(name: string): Promise<ListedCustomProvider> {
    const found = (await services.store.list(member.teamId)).find(
      (one) => one.input.name === name,
    );
    if (found === undefined)
      throw new CustomProviderError({ code: "not_found" });
    return found;
  }
  const listed = async (name: string) => listing(await find(name));

  return {
    async list() {
      return (await services.store.list(member.teamId)).map(listing);
    },

    async register(given) {
      const listed = await services.store.list(member.teamId);
      const known = [
        ...services.catalogProviders,
        ...listed.map((stored) => customProvider(stored.input)),
      ];
      // Everything that can be refused without a request is refused before one is made, so a
      // member cannot use this to make duang send requests to an address it would not call.
      const early = registerCustomProvider(given, known, services.destinations);
      if (early.kind !== "registered") refuse(early);
      if (!(await services.probe.reachable(given.baseUrl)))
        throw new CustomProviderError({ code: "unreachable" });
      const stored: StoredCustomProvider = {
        input: given,
        createdBy: member.userId,
        createdAt: now(),
      };
      const registration = await services.store.register(
        member.teamId,
        stored,
        (existing) =>
          registerCustomProvider(
            given,
            [...services.catalogProviders, ...existing],
            services.destinations,
          ),
      );
      if (registration.kind !== "registered") refuse(registration);
      // Read back, so that it is said as a list says it, with the registrant's name.
      const registered = (await services.store.list(member.teamId)).find(
        (one) => one.input.name === given.name,
      );
      return registered === undefined
        ? {
            provider: registration.provider,
            input: given,
            registrant: { id: member.userId, name: null },
            createdAt: stored.createdAt,
          }
        : listing(registered);
    },

    async importOperations(name, given) {
      const own = await find(name);
      let imported: ReturnType<typeof importOpenApi>;
      try {
        imported = importOpenApi(
          given.document,
          given.read === undefined ? {} : { read: given.read },
        );
      } catch (error) {
        if (error instanceof OpenApiError)
          throw new CustomProviderError({
            code: "invalid_document",
            detail: error.message,
          });
        throw error;
      }
      if (
        new TextEncoder().encode(JSON.stringify(imported.operations)).length >
        OPERATIONS_MAX_BYTES
      )
        throw new CustomProviderError({
          code: "invalid_document",
          detail: `The operations come to more than ${OPERATIONS_MAX_BYTES / 1024 / 1024} MiB; import a document with fewer`,
        });
      const operations: ImportedOperations = {
        id: crypto.randomUUID(),
        at: now(),
        operations: imported.operations,
      };
      // Checked at the provider's own address, as it will be built on every read.
      try {
        compileCustomProvider({ ...own.input, imported: operations });
      } catch (error) {
        throw new CustomProviderError({
          code: "invalid_document",
          detail: error instanceof Error ? error.message : "Not a provider",
        });
      }
      if (
        !(await services.store.setOperations(member.teamId, name, operations))
      )
        throw new CustomProviderError({ code: "not_found" });
      return { listing: await listed(name), skipped: imported.skipped };
    },

    async removeOperations(name) {
      await find(name);
      if (!(await services.store.setOperations(member.teamId, name, null)))
        throw new CustomProviderError({ code: "not_found" });
      return listed(name);
    },

    async remove(name) {
      if (await services.usage.inUse(member.teamId, name))
        throw new CustomProviderError({ code: "in_use" });
      if (!(await services.store.remove(member.teamId, name)))
        throw new CustomProviderError({ code: "not_found" });
    },
  };
}

function listing(listed: ListedCustomProvider): CustomProviderListing {
  return {
    provider: customProvider(listed.input),
    input: listed.input,
    registrant: listed.registrant,
    createdAt: listed.createdAt,
  };
}
