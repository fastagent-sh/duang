import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { definitions as capabilityDefinitions } from "@duang-ai/capabilities";
import {
  capabilityOutputOf,
  capabilityOutputProblems,
  checkCapabilityInput,
  operationInputOf,
} from "@duang-ai/engine/capability";
import { compileCapability, compileProvider } from "@duang-ai/engine/compile";
import {
  Catalog,
  Declined,
  type Input,
  type InputData,
  type Json,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { validateInput } from "@duang-ai/engine/input";
import { matchRequest } from "@duang-ai/engine/match";
import { nextPage } from "@duang-ai/engine/paging";
import { prepareRequest } from "@duang-ai/engine/request";
import { classify, outputProblems } from "@duang-ai/engine/response";

// What a provider's operation and capability do with an input and an answer, with the providers
// that ship and no server: no database, no team, no call. What a call adds (the record, the routing,
// the connection) is tested where it is made, with providers made for the purpose; a test of a
// shipped provider is of what the provider's definition says.

/**
 * The catalog of the test file: the providers it names, and every capability. Loading every provider
 * that ships costs seconds and a gigabyte in each file, so a file imports the ones it tests from
 * `@duang-ai/providers/<name>` and gives them here, once, before its tests run. The catalog test
 * holds every definition to every check, so these are compiled as trusted.
 */
export let catalog: Catalog;
export function shipping(...providers: ProviderDefinition[]): void {
  catalog = Catalog.load(
    providers.map((one) => compileProvider(one, { trusted: true })),
    capabilityDefinitions.map(compileCapability),
  );
}

export interface Answer {
  readonly status: number;
  readonly body: Json;
  readonly headers?: Record<string, string>;
}

/** What was recorded of a provider's answer to an operation (providers/<provider>/fixtures). */
export function recorded(provider: string, name: string) {
  const fixture = JSON.parse(
    readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../providers",
        provider,
        "fixtures",
        `${name}.json`,
      ),
      "utf8",
    ),
  ) as {
    input: InputData;
    response: { status: number; body: Json };
  };
  return { input: fixture.input, answer: fixture.response as Answer };
}

/** The operation that a request written in the provider's own words is, by its name, or none. */
export function matched(
  method: string,
  url: string,
  body?: Json,
): string | undefined {
  const found = matchRequest(catalog, {
    method,
    url,
    ...(body === undefined ? {} : { body }),
  });
  if (found.kind !== "matched") return undefined;
  const operation = catalog.operation(found.operation);
  return operation === undefined
    ? undefined
    : `${operation.provider}/${operation.name}`;
}

/** An operation of the catalog, by its provider and its name in the definition: `hunter/find-email`. */
export function namedOperation(named: string) {
  const slash = named.indexOf("/");
  return catalog.providers
    .find((provider) => provider.name === named.slice(0, slash))
    ?.operations.find((one) => one.name === named.slice(slash + 1));
}

export function operationOf(named: string) {
  const operation = namedOperation(named);
  if (operation === undefined) throw new Error(`Unknown operation ${named}`);
  return operation;
}

/** An input as the operation's rules read it, which it has to take. */
function accepted(id: string, input: InputData): Input {
  const checked = validateInput(operationOf(id), input);
  if (checked.kind !== "valid")
    throw new Error(`${id} does not take ${JSON.stringify(checked.fields)}`);
  return checked.input;
}

/** The request an operation builds for an input, as it would be sent before a credential is added. */
export function built(id: string, input: InputData) {
  const prepared = prepareRequest(catalog, operationOf(id).key, input);
  if (prepared.kind !== "prepared")
    throw new Error(`${id} did not build: ${JSON.stringify(prepared)}`);
  const { request } = prepared;
  return {
    method: request.method,
    url: new URL(request.url),
    /** The query as pairs, sorted, for a query that gives a name more than once. */
    pairs: [...new URL(request.url).searchParams].sort(),
    /** The query as an object, so a test names what it asks for. */
    query: Object.fromEntries(new URL(request.url).searchParams),
    headers: request.headers,
    body: request.body?.kind === "json" ? request.body.value : undefined,
    request,
  };
}

/** What is wrong with an input that an operation does not take, as `at problem`; none if it takes it. */
export function problemsOf(id: string, input: InputData): string[] {
  const checked = validateInput(operationOf(id), input);
  return checked.kind === "valid"
    ? []
    : checked.fields.map((one) => `${one.at} ${one.problem}`);
}

/** How the answer of the provider is read: what the call would end as. */
export function read(id: string, input: InputData, answer: Answer) {
  const operation = operationOf(id);
  const result = classify(operation, accepted(id, input), {
    status: answer.status,
    headers: Object.fromEntries(
      Object.entries(answer.headers ?? {}).map(([name, value]) => [
        name.toLowerCase(),
        value,
      ]),
    ),
    body: answer.body,
  });
  return {
    kind: result.kind === "failed" ? result.error : result.kind,
    result,
    /** What is wrong with a success's body against the output the operation promises. */
    problems:
      result.kind === "succeeded" ? outputProblems(operation, answer.body) : [],
  };
}

/** What the operation asks for after a page: the parts of the input the next page sets, or null on the last page. */
export function after(
  id: string,
  input: InputData,
  answer: Answer,
): InputData | null {
  const page = nextPage(operationOf(id), accepted(id, input), {
    status: answer.status,
    headers: {},
    body: answer.body,
  });
  return page.kind === "more" ? { ...page.set } : null;
}

/** The operation of a provider that serves a capability. */
export function serving(capability: string, provider: string) {
  const found = catalog
    .serving(capability)
    .find((operation) => operation.provider === provider);
  if (found === undefined)
    throw new Error(`${provider} does not serve ${capability}`);
  return found;
}

/**
 * The operation of a provider that a capability asks with an input: the first of its operations
 * serving the capability that does not decline it (a provider can serve one with several, as RDAP
 * does with one registry each), or the first one with what it declines.
 */
function taking(
  capability: string,
  provider: string,
  input: Record<string, Json>,
) {
  const operations = catalog
    .serving(capability)
    .filter((operation) => operation.provider === provider);
  const first = serving(capability, provider);
  for (const operation of operations) {
    const given = operationInputOf(operation, input);
    if (!(given instanceof Declined)) return { operation, given };
  }
  return { operation: first, given: operationInputOf(first, input) };
}

/** What a capability asks a provider with: the operation, its input and the request it builds. */
export function asked(
  capability: string,
  provider: string,
  input: Record<string, Json>,
) {
  const found = catalog.capability(capability);
  if (found === undefined) throw new Error(`Unknown capability ${capability}`);
  const checked = checkCapabilityInput(found, input);
  if (checked.kind !== "valid")
    throw new Error(`${capability} does not take ${JSON.stringify(input)}`);
  const { operation, given } = taking(capability, provider, checked.input);
  if (given instanceof Declined)
    throw new Error(`${provider} declines ${capability}: ${given.problem}`);
  return {
    operation,
    given,
    ...built(`${operation.provider}/${operation.name}`, given),
  };
}

/**
 * What is wrong, for one provider, with an input that the capability takes: what the provider's
 * operation does not take of the input it is mapped to. Empty if it takes it.
 */
export function providerProblemsOf(
  capability: string,
  provider: string,
  input: Record<string, Json>,
): string[] {
  const { operation, given } = taking(capability, provider, input);
  if (given instanceof Declined)
    return [`${given.field ?? ""} ${given.problem}`];
  return problemsOf(`${operation.provider}/${operation.name}`, given);
}

/** Whether a capability takes an input; what is wrong with it, as `at problem`, if not. */
export function capabilityProblemsOf(
  capability: string,
  input: unknown,
): string[] {
  const found = catalog.capability(capability);
  if (found === undefined) throw new Error(`Unknown capability ${capability}`);
  const checked = checkCapabilityInput(found, input);
  return checked.kind === "valid"
    ? []
    : checked.fields.map((one) => `${one.at} ${one.problem}`);
}

/** What a capability gives for an answer of a provider: how it is read, and the output if it is a success. */
export function given(
  capability: string,
  provider: string,
  input: Record<string, Json>,
  answer: Answer,
) {
  const { operation, given: operationInput } = asked(
    capability,
    provider,
    input,
  );
  const outcome = read(
    `${operation.provider}/${operation.name}`,
    operationInput,
    answer,
  );
  if (outcome.kind !== "succeeded")
    return {
      ...outcome,
      output: undefined,
      outputProblems: [] as ReturnType<typeof capabilityOutputProblems>,
    };
  const output = capabilityOutputOf(operation, input, {
    status: answer.status,
    headers: {},
    body: answer.body,
  });
  const found = catalog.capability(capability);
  if (found === undefined) throw new Error(`Unknown capability ${capability}`);
  return {
    ...outcome,
    output,
    outputProblems: capabilityOutputProblems(found, output),
  };
}
