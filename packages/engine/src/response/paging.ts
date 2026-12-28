import {
  type Catalog,
  DefinitionError,
  type Input,
  type InputData,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";
import { validateInput } from "../request/input";
import { type CallerRequest, inputData, requestOf } from "../request/request";

export { graphqlArgumentVariable } from "../compile/graphql";

export type Page =
  | { readonly kind: "last" }
  /** The input of the next page is this page's, with these parts in place of its own. */
  | { readonly kind: "more"; readonly set: InputData };

/** The page after this one. */
export function nextPage(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): Page {
  const { pagination } = operation;
  if (pagination === undefined) return { kind: "last" };
  const next = runDefinition(`The next page of ${operation.id}`, () =>
    pagination.next({ input, response }),
  );
  return next === null
    ? { kind: "last" }
    : { kind: "more", set: inputData(next) };
}

/**
 * The request for the page after this one, ready to send, or `null` on the last page. A next page
 * the operation does not take is the definition's error.
 */
export function nextRequest(
  catalog: Pick<Catalog, "providers">,
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): CallerRequest | null {
  const page = nextPage(operation, input, response);
  if (page.kind === "last") return null;
  const wrong = (problem: string) =>
    new DefinitionError(`The next page of ${operation.id} ${problem}`);
  const checked = validateInput(operation, {
    ...given(input),
    ...page.set,
  });
  if (checked.kind !== "valid")
    throw wrong(`is not an input it takes: ${JSON.stringify(checked.fields)}`);
  const made = requestOf(catalog, operation, checked.input);
  if (made.kind !== "request")
    throw wrong(`is not a request it makes: ${JSON.stringify(made.fields)}`);
  return made.request;
}

/** An input as it is given: without the parts it has nothing in. */
function given(input: Input): InputData {
  const { path, query, headers, body } = input;
  return {
    ...(Object.keys(path).length === 0 ? {} : { path }),
    ...(Object.keys(query).length === 0 ? {} : { query }),
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
    ...(body === undefined ? {} : { body }),
  };
}
