import { definitions as capabilityDefinitions } from "@duang-ai/capabilities";
import {
  compileProvider,
  compileTrustedCapability,
} from "@duang-ai/engine/compile";
import type { Capability, Provider } from "@duang-ai/engine/definition";
import { definitions } from "@duang-ai/providers";
import type { ProviderDirectory } from "./directory";

/**
 * The providers shipped with the server. Each is held to every check by `providers/check.ts`, and
 * the catalog test fails for one that changed since, so a process that starts does not check 24,000
 * schemas and examples again.
 */
export const catalogProviders: readonly Provider[] = definitions.map((one) =>
  compileProvider(one, { trusted: true }),
);

/** The capabilities shipped with the server. */
export const catalogCapabilities: readonly Capability[] =
  capabilityDefinitions.map(compileTrustedCapability);

/** Providers by name, the same for every team. */
export function catalogDirectory(
  providers: readonly Provider[] = catalogProviders,
): ProviderDirectory {
  const byName = new Map<string, Provider>(
    providers.map((provider) => [provider.name, provider]),
  );
  const sorted = Object.freeze(
    [...byName.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((provider) => ({ provider, source: "catalog" as const })),
  );
  return {
    async find(_teamId, name) {
      const provider = byName.get(name);
      return provider && { provider, source: "catalog" };
    },
    async list() {
      return sorted;
    },
  };
}
