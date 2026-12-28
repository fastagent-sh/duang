import { verifyCapabilities } from "@duang-ai/engine/capability";
import {
  type Capability,
  Catalog,
  type Provider,
} from "@duang-ai/engine/definition";

/** The providers and capabilities that calls can name. */
export interface CatalogContents {
  readonly providers: readonly Provider[];
  readonly capabilities: readonly Capability[];
}

const loaded = new WeakMap<
  readonly Provider[],
  { readonly capabilities: readonly Capability[]; readonly catalog: Catalog }
>();

/**
 * The catalog indexed for lookup. Loading checks every provider against the others and every
 * operation that serves a capability against it, and each example of a capability is run through each
 * one. A catalog is immutable, so the same lists are loaded once, however many servers are made of them.
 */
export function loadCatalog(contents: CatalogContents): Catalog {
  const known = loaded.get(contents.providers);
  if (known !== undefined && known.capabilities === contents.capabilities)
    return known.catalog;
  const catalog = Catalog.load(contents.providers, contents.capabilities);
  verifyCapabilities(catalog);
  loaded.set(contents.providers, {
    capabilities: contents.capabilities,
    catalog,
  });
  return catalog;
}
