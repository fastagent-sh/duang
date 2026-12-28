import type {
  Access,
  CapabilityDetail,
  Health,
  OperationDetail,
  Price,
  ProviderDetail,
} from "@duang-ai/api";
import type {
  Capability,
  Operation,
  Provider,
  ProviderKind,
} from "@duang-ai/engine/definition";
import { validateInput } from "@duang-ai/engine/input";
import { type CallerRequest, requestOf } from "@duang-ai/engine/request";
import type { TeamConnection } from "./connections";
import type { ProviderState } from "./providers";

function serializeAccounts(accounts: readonly TeamConnection[]) {
  return accounts.map((one) => ({
    id: one.id,
    provider: one.provider,
    name: one.name,
    state: one.state,
    default: one.isDefault,
  }));
}

/** The operations at one address, one for each method, with the team's connected accounts for their provider. */
export function serializeOperation(
  methods: readonly {
    readonly operation: Operation;
    readonly access: Access;
    readonly price: Price;
    readonly health: Health;
    /** The capability it serves, by id, when the team's catalog has it. */
    readonly capability?: string;
  }[],
  provider: Provider,
  accounts: readonly TeamConnection[],
): OperationDetail {
  const [first] = methods;
  if (first === undefined) throw new Error("An address has an operation");
  return {
    object: "operation",
    id: first.operation.id,
    provider: {
      name: provider.name,
      title: provider.meta?.title ?? provider.name,
    },
    methods: methods.map(
      ({ operation, access, price, health, capability }) => ({
        method: operation.request.method,
        summary: operation.meta.summary,
        description: operation.meta.description,
        ...(operation.meta.notes === undefined
          ? {}
          : { notes: [...operation.meta.notes] }),
        effect: operation.effect,
        ...(operation.meta.group === undefined
          ? {}
          : { group: operation.meta.group }),
        ...(capability === undefined ? {} : { capability }),
        input_schema: operation.input,
        ...(operation.output === undefined
          ? {}
          : { output_schema: operation.output }),
        examples: examplesOf(provider, operation),
        paginated: operation.pagination !== undefined,
        execution: operation.async === undefined ? "sync" : "async",
        access,
        price,
        health,
      }),
    ),
    accounts: serializeAccounts(accounts),
  };
}

/** A capability, with the operations that serve it, in the order they are asked. */
export function serializeCapability(
  capability: Capability,
  serving: readonly {
    readonly operation: Operation;
    readonly provider: Provider | undefined;
    readonly access: Access;
    readonly price: Price;
    readonly health: Health;
  }[],
): CapabilityDetail {
  return {
    object: "capability",
    id: capability.name,
    title: capability.meta.title,
    topics: [...capability.meta.topics],
    summary: capability.meta.summary,
    description: capability.meta.description,
    ...(capability.meta.notes === undefined
      ? {}
      : { notes: [...capability.meta.notes] }),
    input_schema: capability.input,
    output_schema: capability.output,
    examples: capability.examples.map((example) => ({ input: example.input })),
    operations: serving.map(
      ({ operation, provider, access, price, health }) => ({
        id: operation.id,
        method: operation.request.method,
        provider: {
          name: operation.provider,
          title: provider?.meta?.title ?? operation.provider,
        },
        paginated: operation.pagination !== undefined,
        execution: operation.async === undefined ? "sync" : "async",
        access,
        price,
        health,
      }),
    ),
  };
}

/** What a provider is: where its calls go, the team's connected accounts for it, and where a person gets its key. */
export function serializeProviderDetail(
  provider: Provider,
  standing: { readonly kind: ProviderKind; readonly state: ProviderState },
  accounts: readonly TeamConnection[],
  health: Health,
): ProviderDetail {
  const { meta } = provider;
  return {
    name: provider.name,
    title: meta?.title ?? provider.name,
    ...(meta?.summary === undefined ? {} : { summary: meta.summary }),
    ...(meta?.topics === undefined ? {} : { topics: [...meta.topics] }),
    kind: standing.kind,
    state: standing.state,
    ...(meta?.homepage === undefined ? {} : { homepage: meta.homepage }),
    ...(meta?.documentation === undefined
      ? {}
      : { documentation: meta.documentation }),
    hosts: [...provider.hosts],
    ...(meta?.limits === undefined ? {} : { limits: [...meta.limits] }),
    accounts: serializeAccounts(accounts),
    ...(meta?.keySource === undefined
      ? {}
      : {
          key_source: {
            url: meta.keySource.url,
            steps: [...meta.keySource.steps],
          },
        }),
    health,
  };
}

const exampleCache = new WeakMap<
  Operation,
  readonly { readonly request: CallerRequest }[]
>();

/** An operation's examples as the requests a caller sends, without a credential. */
function examplesOf(provider: Provider, operation: Operation) {
  const cached = exampleCache.get(operation);
  if (cached !== undefined) return [...cached];
  const built = (operation.examples ?? []).map((example) => {
    const checked = validateInput(operation, example.input);
    const made =
      checked.kind === "valid"
        ? requestOf({ providers: [provider] }, operation, checked.input)
        : checked;
    // Compiling made a request of every example, so this one makes one.
    if (made.kind !== "request")
      throw new Error(`An example of ${operation.id} is no request`);
    return { request: made.request };
  });
  if (Object.isFrozen(operation)) exampleCache.set(operation, built);
  return [...built];
}
