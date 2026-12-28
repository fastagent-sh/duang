import { compileProvider } from "../src/compile/compile";
import {
  Catalog,
  type OperationDefinition,
  type ProviderDefinition,
} from "../src/definition/definition";

/** Compile every provider, then load them together, the way a deployment builds its catalog. */
export function defineCatalog(
  definitions: readonly ProviderDefinition[],
): Catalog {
  return Catalog.load(definitions.map((one) => compileProvider(one)));
}

export const search: OperationDefinition = {
  name: "search-records",
  meta: {
    summary: "A test operation.",
    description: "An operation made for a test.",
  },
  effect: "read",
  input: {
    type: "object",
    properties: {
      path: {
        type: "object",
        properties: { customerId: { type: "string", minLength: 1 } },
        required: ["customerId"],
        additionalProperties: false,
      },
      query: {
        type: "object",
        properties: { tag: { type: "array", items: { type: "string" } } },
      },
      headers: {
        type: "object",
        properties: { "x-request-id": { type: "string" } },
      },
      body: {
        type: "object",
        properties: {
          query: { type: "string" },
          max_results: { type: "integer", minimum: 1, maximum: 100 },
        },
        required: ["query"],
        dependentRequired: { max_results: ["query"] },
      },
    },
    required: ["path", "body"],
    additionalProperties: false,
  },
  request: { method: "POST", path: "/customers/{customerId}/search" },
};
export const provider: ProviderDefinition = {
  name: "example-api",
  hosts: ["https://api.example.test/v1", "https://upload.example.test"],
  headers: { Accept: "application/json", "X-Version": "1" },
  operations: [search],
};
export function catalog(operation: OperationDefinition = search): Catalog {
  return defineCatalog([{ ...provider, operations: [operation] }]);
}
export function operation(definition: OperationDefinition = search) {
  const found = catalog(definition).providers[0]?.operations.find(
    (one) => one.name === definition.name,
  );
  if (!found) throw new Error("Fixture operation not found");
  return found;
}
