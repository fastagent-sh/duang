import { graphqlOf, jsonrpcMethodOf } from "../request/document";
import type { Catalog, Effect, Json, Operation, Provider } from "./definition";

export type RequestMatch =
  | { readonly kind: "invalid_request" }
  | { readonly kind: "unknown_provider" }
  | {
      readonly kind: "unlisted";
      readonly provider: string;
      readonly effect: Effect;
    }
  | {
      readonly kind: "matched";
      readonly provider: string;
      readonly operation: string;
      readonly effect: Effect;
    };

export interface Address {
  readonly origin: string;
  readonly path: string;
  readonly query: string;
}

/** Lexical validation only; the credential service must still check DNS and each actual destination. */
export function parseAddress(address: string): Address | undefined {
  if (
    typeof address !== "string" ||
    !address.isWellFormed() ||
    /[\s\\#]/u.test(address) ||
    hasControl(address)
  )
    return undefined;
  const parts = /^https:\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?$/i.exec(address);
  const authority = parts?.[1];
  const path = parts?.[2] ?? "/";
  if (!authority || authority.includes("@") || !isSafePath(path))
    return undefined;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  return {
    origin: url.origin,
    path: canonicalPath(path),
    query: parts?.[3]?.slice(1) ?? "",
  };
}

export function canonicalBaseUrl(address: string): string {
  const parsed = parseAddress(address);
  if (!parsed || address.includes("?"))
    throw new Error("Invalid provider base URL");
  if (pathParts(parsed.path).some((part) => part.includes("/"))) {
    throw new Error("Encoded separators are not allowed in a base URL");
  }
  return parsed.origin + parsed.path.replace(/\/$/, "");
}

export function scopesOverlap(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

const SAFE_CANONICAL_PATH = /^[A-Za-z0-9\-_.!~*'()/]*$/;

/** Reject ambiguous decoding rather than guessing how many times a reverse proxy decodes paths. */
export function isSafePath(path: string): boolean {
  if (
    !path.isWellFormed() ||
    !path.startsWith("/") ||
    /[\s\\?#]/u.test(path) ||
    hasControl(path)
  )
    return false;
  const parts = path.slice(1).split("/");
  const last = parts.length - 1;
  if (!path.includes("%")) {
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] as string;
      if (part === "") {
        if (i !== last) return false;
      } else if (part === "." || part === "..") {
        return false;
      }
    }
    return true;
  }
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i] as string;
    if (part === "") {
      if (i !== last) return false;
      continue;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      return false;
    }
    if (
      decoded.includes("\\") ||
      hasControl(decoded) ||
      /%[0-9a-f]{2}/i.test(decoded) ||
      decoded.split("/").some((segment) => segment === "." || segment === "..")
    ) {
      return false;
    }
  }
  return true;
}

function canonicalPath(path: string): string {
  if (!path.includes("%") && SAFE_CANONICAL_PATH.test(path)) return path;
  return path
    .split("/")
    .map((part) => encodeURIComponent(decodeURIComponent(part)))
    .join("/");
}
export function pathParts(path: string): string[] {
  if (path === "/") return [];
  const raw = path.slice(1).split("/");
  return path.includes("%") ? raw.map((part) => decodeURIComponent(part)) : raw;
}
/**
 * A path segment a caller's value fills: `{name}`, or `{name}.json` with a literal suffix after
 * it, for an address such as `/item/8863.json`, or `{name}:run`, which is how Google names a
 * method of a resource that is not one of its standard ones (`/properties/8863:runReport`).
 * Nothing may come before the braces, and only an extension or a method name may follow, so what
 * the value is can always be told from what surrounds it: a value's own colon is encoded.
 */
export function placeholderOf(
  part: string,
): { readonly name: string; readonly suffix: string } | undefined {
  const found =
    /^\{([A-Za-z_][A-Za-z0-9_.-]*)\}(\.[A-Za-z0-9]{1,8}|:[A-Za-z][A-Za-z0-9]{0,31})?$/.exec(
      part,
    );
  return found?.[1] === undefined
    ? undefined
    : { name: found[1], suffix: found[2] ?? "" };
}
/** Whether a segment of an address fits a segment of a path template: a literal, or a value with its suffix. */
export function segmentFits(template: string, actual: string): boolean {
  const placeholder = placeholderOf(template);
  if (placeholder === undefined) return template === actual;
  return (
    actual.length > placeholder.suffix.length &&
    actual.endsWith(placeholder.suffix)
  );
}
/** What fills a placeholder, once the literal suffix after it is taken off the address's segment. */
export function segmentValue(template: string, actual: string): string {
  const placeholder = placeholderOf(template);
  return placeholder === undefined || placeholder.suffix === ""
    ? actual
    : actual.slice(0, actual.length - placeholder.suffix.length);
}
/** Which routes can be told apart: a placeholder with a suffix is not one without, though both can match an address. */
export function routeShape(path: string): string {
  return JSON.stringify(
    pathParts(path).map((part) => {
      const placeholder = placeholderOf(part);
      return placeholder === undefined
        ? part
        : placeholder.suffix === ""
          ? null
          : { suffix: placeholder.suffix };
    }),
  );
}
export function hasControl(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** What matching reads of a catalog: a team's own providers can be matched beside the catalog's. */
export type ProviderSet = Pick<Catalog, "providers" | "operation">;

interface ParsedHost {
  readonly baseUrl: string;
  readonly origin: string;
  readonly prefix: string;
}

interface HostEntry extends ParsedHost {
  readonly provider: Provider;
}

interface IndexedOp {
  readonly op: Operation;
  readonly specificity: string;
  readonly fixedQuery: readonly (readonly [string, string])[];
}

interface DocumentOpEntry {
  readonly op: Operation;
  readonly parts: readonly string[];
}

interface RouteTrieNode {
  literals?: Map<string, RouteTrieNode>;
  suffixed?: { readonly suffix: string; readonly node: RouteTrieNode }[];
  wildcard?: RouteTrieNode;
  ops?: IndexedOp[];
}

interface MethodRouteTable {
  readonly hasDocumentOps: boolean;
  readonly literalDocOps: ReadonlyMap<string, readonly Operation[]>;
  readonly patternDocOps: readonly DocumentOpEntry[];
  readonly byLength: ReadonlyMap<number, RouteTrieNode>;
}

interface ProviderMatchIndex {
  readonly hosts: readonly ParsedHost[];
  routes?: ReadonlyMap<string, MethodRouteTable>;
}

const providerIndexes = new WeakMap<Provider, ProviderMatchIndex>();
const hostIndexes = new WeakMap<
  readonly Provider[],
  ReadonlyMap<string, readonly HostEntry[]>
>();

function parseHost(baseUrl: string): ParsedHost {
  const base = new URL(baseUrl);
  return {
    baseUrl,
    origin: base.origin,
    prefix: base.pathname.replace(/\/$/, ""),
  };
}

function providerMatchIndex(provider: Provider): ProviderMatchIndex {
  let index = providerIndexes.get(provider);
  if (index === undefined) {
    const hosts = provider.hosts
      .map(parseHost)
      .sort((a, b) => b.baseUrl.length - a.baseUrl.length);
    index = { hosts };
    providerIndexes.set(provider, index);
  }
  return index;
}

function buildProviderRoutes(
  provider: Provider,
): ReadonlyMap<string, MethodRouteTable> {
  interface MutableTable {
    hasDocumentOps: boolean;
    literalDocOps: Map<string, Operation[]>;
    patternDocOps: DocumentOpEntry[];
    byLength: Map<number, RouteTrieNode>;
  }
  const tables = new Map<string, MutableTable>();
  const tableOf = (key: string): MutableTable => {
    let table = tables.get(key);
    if (table === undefined) {
      table = {
        hasDocumentOps: false,
        literalDocOps: new Map(),
        patternDocOps: [],
        byLength: new Map(),
      };
      tables.set(key, table);
    }
    return table;
  };
  for (const op of provider.operations) {
    const table = tableOf(`${op.request.baseUrl}\0${op.request.method}`);
    const parts = pathParts(op.request.path);
    const isDocument =
      op.request.graphql !== undefined || op.request.jsonrpc !== undefined;
    if (isDocument) {
      table.hasDocumentOps = true;
      const hasPlaceholder = parts.some(
        (part) => placeholderOf(part) !== undefined,
      );
      if (hasPlaceholder) {
        table.patternDocOps.push({ op, parts });
      } else {
        const key = parts.join("\0");
        const list = table.literalDocOps.get(key);
        if (list === undefined) table.literalDocOps.set(key, [op]);
        else list.push(op);
      }
      continue;
    }
    let node: RouteTrieNode;
    const existingRoot = table.byLength.get(parts.length);
    if (existingRoot === undefined) {
      node = {};
      table.byLength.set(parts.length, node);
    } else {
      node = existingRoot;
    }
    let specificity = "";
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] as string;
      const placeholder = placeholderOf(part);
      if (placeholder === undefined) {
        specificity += "0";
        if (node.literals === undefined) node.literals = new Map();
        let next = node.literals.get(part);
        if (next === undefined) {
          next = {};
          node.literals.set(part, next);
        }
        node = next;
      } else if (placeholder.suffix === "") {
        specificity += "2";
        if (node.wildcard === undefined) node.wildcard = {};
        node = node.wildcard;
      } else {
        specificity += "1";
        if (node.suffixed === undefined) node.suffixed = [];
        let entry:
          | { readonly suffix: string; readonly node: RouteTrieNode }
          | undefined = node.suffixed.find(
          (one) => one.suffix === placeholder.suffix,
        );
        if (entry === undefined) {
          entry = { suffix: placeholder.suffix, node: {} };
          node.suffixed.push(entry);
        }
        node = entry.node;
      }
    }
    const fixedQuery =
      op.request.query === undefined ? [] : Object.entries(op.request.query);
    if (node.ops === undefined) node.ops = [];
    node.ops.push({ op, specificity, fixedQuery });
  }
  return tables;
}

function providerRoutes(
  provider: Provider,
): ReadonlyMap<string, MethodRouteTable> {
  const index = providerMatchIndex(provider);
  if (index.routes === undefined) {
    index.routes = buildProviderRoutes(provider);
  }
  return index.routes;
}

function hostIndexOf(
  providers: readonly Provider[],
): ReadonlyMap<string, readonly HostEntry[]> {
  let cached = hostIndexes.get(providers);
  if (cached !== undefined) return cached;
  const byOrigin = new Map<string, HostEntry[]>();
  for (const provider of providers) {
    for (const host of providerMatchIndex(provider).hosts) {
      let list = byOrigin.get(host.origin);
      if (list === undefined) {
        list = [];
        byOrigin.set(host.origin, list);
      }
      list.push({ provider, ...host });
    }
  }
  for (const list of byOrigin.values()) {
    list.sort((a, b) => b.baseUrl.length - a.baseUrl.length);
  }
  cached = byOrigin;
  if (Object.isFrozen(providers)) hostIndexes.set(providers, cached);
  return cached;
}

function matchPathPrefix(
  addressPath: string,
  prefix: string,
): string | undefined {
  if (addressPath === prefix) return "/";
  if (prefix === "") return addressPath;
  return addressPath.startsWith(`${prefix}/`)
    ? addressPath.slice(prefix.length)
    : undefined;
}

function collectMatches(
  node: RouteTrieNode,
  parts: readonly string[],
  depth: number,
  out: IndexedOp[],
): void {
  if (depth === parts.length) {
    if (node.ops !== undefined) {
      for (let i = 0; i < node.ops.length; i++)
        out.push(node.ops[i] as IndexedOp);
    }
    return;
  }
  const seg = parts[depth] as string;
  const lit = node.literals?.get(seg);
  if (lit !== undefined) collectMatches(lit, parts, depth + 1, out);
  if (node.suffixed !== undefined) {
    for (let i = 0; i < node.suffixed.length; i++) {
      const entry = node.suffixed[i] as {
        readonly suffix: string;
        readonly node: RouteTrieNode;
      };
      if (seg.length > entry.suffix.length && seg.endsWith(entry.suffix)) {
        collectMatches(entry.node, parts, depth + 1, out);
      }
    }
  }
  if (node.wildcard !== undefined && seg.length > 0) {
    collectMatches(node.wildcard, parts, depth + 1, out);
  }
}

export function matchRequest(
  catalog: Pick<ProviderSet, "providers">,
  request: {
    readonly method: string;
    readonly url: string;
    /** The body as JSON, which tells apart the operations of a GraphQL or a JSON-RPC endpoint. */
    readonly body?: Json | undefined;
  },
): RequestMatch {
  const address = parseAddress(request.url);
  if (!address || !/^[A-Z]+$/.test(request.method))
    return { kind: "invalid_request" };
  let placement:
    | { provider: Provider; baseUrl: string; path: string }
    | undefined;
  if (catalog.providers.length === 1) {
    const provider = catalog.providers[0] as Provider;
    for (const host of providerMatchIndex(provider).hosts) {
      if (host.origin !== address.origin) continue;
      const path = matchPathPrefix(address.path, host.prefix);
      if (path !== undefined) {
        placement = { provider, baseUrl: host.baseUrl, path };
        break;
      }
    }
  } else {
    const entries = hostIndexOf(catalog.providers).get(address.origin);
    if (entries !== undefined) {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i] as HostEntry;
        const path = matchPathPrefix(address.path, entry.prefix);
        if (path !== undefined) {
          placement = {
            provider: entry.provider,
            baseUrl: entry.baseUrl,
            path,
          };
          break;
        }
      }
    }
  }
  if (!placement) return { kind: "unknown_provider" };
  const { provider, baseUrl, path } = placement;
  const table = providerRoutes(provider).get(`${baseUrl}\0${request.method}`);
  if (table !== undefined) {
    const parts = pathParts(path);
    if (table.hasDocumentOps) {
      const document = graphqlOf(request.body);
      const method = jsonrpcMethodOf(request.body);
      const matchesDoc = (op: Operation) =>
        op.request.graphql === undefined
          ? op.request.jsonrpc?.method === method
          : op.request.graphql.field === document?.field &&
            (document.kind === "mutation") === (op.effect === "write");
      const literalDocs = table.literalDocOps.get(parts.join("\0"));
      if (literalDocs !== undefined) {
        for (let i = 0; i < literalDocs.length; i++) {
          const op = literalDocs[i] as Operation;
          if (matchesDoc(op))
            return {
              kind: "matched",
              provider: provider.name,
              operation: op.key,
              effect: op.effect,
            };
        }
      }
      for (let i = 0; i < table.patternDocOps.length; i++) {
        const entry = table.patternDocOps[i] as DocumentOpEntry;
        if (
          entry.parts.length === parts.length &&
          entry.parts.every((part, j) => segmentFits(part, parts[j] ?? "")) &&
          matchesDoc(entry.op)
        ) {
          return {
            kind: "matched",
            provider: provider.name,
            operation: entry.op.key,
            effect: entry.op.effect,
          };
        }
      }
    }
    const root = table.byLength.get(parts.length);
    if (root !== undefined) {
      const matching: IndexedOp[] = [];
      collectMatches(root, parts, 0, matching);
      if (matching.length > 0) {
        // Literal segments beat placeholders from left to right, independent of catalog order, and a
        // placeholder with a suffix beats one without.
        let bestSpec = (matching[0] as IndexedOp).specificity;
        for (let i = 1; i < matching.length; i++) {
          const spec = (matching[i] as IndexedOp).specificity;
          if (spec < bestSpec) bestSpec = spec;
        }
        const candidates =
          matching.length === 1
            ? matching
            : matching.filter((entry) => entry.specificity === bestSpec);
        const hasFixedQuery = candidates.some(
          (entry) => entry.fixedQuery.length > 0,
        );
        if (!hasFixedQuery) {
          const operation = (candidates[0] as IndexedOp).op;
          return {
            kind: "matched",
            provider: provider.name,
            operation: operation.key,
            effect: operation.effect,
          };
        }
        const query = new URLSearchParams(address.query);
        for (const entry of candidates)
          for (const [name] of entry.fixedQuery)
            if (query.getAll(name).length > 1)
              return { kind: "invalid_request" };
        // An operation chosen by a query parameter is matched only when the request has it, and one
        // that is not chosen by any is what a request with none of them falls to.
        const matched =
          candidates.find(
            (entry) =>
              entry.fixedQuery.length > 0 &&
              entry.fixedQuery.every(
                ([name, value]) => query.get(name) === value,
              ),
          ) ?? candidates.find((entry) => entry.fixedQuery.length === 0);
        if (matched !== undefined)
          return {
            kind: "matched",
            provider: provider.name,
            operation: matched.op.key,
            effect: matched.op.effect,
          };
      }
    }
  }
  return {
    kind: "unlisted",
    provider: provider.name,
    effect: ["GET", "HEAD", "OPTIONS"].includes(request.method)
      ? "read"
      : "write",
  };
}
