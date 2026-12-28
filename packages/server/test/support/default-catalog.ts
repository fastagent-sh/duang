import { definitions as capabilityDefinitions } from "@duang-ai/capabilities";
import { compileCapability, compileProvider } from "@duang-ai/engine/compile";
import { serper } from "@duang-ai/providers/serper";
import type { CatalogContents } from "../../src/providers/contents";

/** Serper as it ships. */
export const SERPER = compileProvider(serper, { trusted: true });

const serperServed = new Set(
  SERPER.operations.flatMap((operation) =>
    operation.capability === undefined ? [] : [operation.capability.name],
  ),
);

/** The capabilities Serper serves, which a catalog holding Serper as it ships must hold too. */
export const serperCapabilities = capabilityDefinitions
  .map(compileCapability)
  .filter((capability) => serperServed.has(capability.name));

/**
 * What a test's server can call unless the test gives another: Serper, which tests of calls need a
 * provider for. The providers that ship are not loaded for it; a test that needs them asks for them.
 */
export const DEFAULT_CATALOG: CatalogContents = {
  providers: [SERPER],
  capabilities: serperCapabilities,
};
