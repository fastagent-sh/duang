import type {
  Json,
  OperationDefinition,
  PaginationDefinition,
} from "@duang-ai/engine/definition";
import {
  type ImportedOperation,
  importedExample,
  importedOperation,
} from "@duang-ai/engine/openapi";

/**
 * An operation read from a provider's OpenAPI document by `generate-openapi.ts`: the engine's
 * imported operation, and the heading that a provider with many operations lists it under.
 */
export interface Generated extends ImportedOperation {
  readonly group: string;
  /** An input made from what the document gives for each field it requires. */
  readonly example: Readonly<Record<string, Json>>;
}

/** What a generated operation is as the catalog has it. */
export function operationsOf(
  generated: readonly Generated[],
): OperationDefinition[] {
  return generated.map((one) => {
    const operation = importedOperation(one);
    return {
      ...operation,
      meta: { ...operation.meta, group: one.group },
      examples: [{ input: importedExample(one, one.example) }],
    };
  });
}

/** The operations of a generated provider, with `pagination` on the ones that take `parameter`. */
export function paged(
  generated: readonly Generated[],
  parameter: string,
  pagination: PaginationDefinition,
): OperationDefinition[] {
  return operationsOf(generated).map((operation, index) =>
    (generated[index] as Generated).method === "GET" &&
    (generated[index] as Generated).fields[parameter] !== undefined
      ? { ...operation, pagination }
      : operation,
  );
}

/**
 * The paging of a list whose response names the next page in its `Link` header (`rel="next"`): the
 * query of that address is the next page's, over this page's.
 */
export const LINK_PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    for (const link of (response.headers.link ?? "").split(/,\s*(?=<)/)) {
      const address = /<([^>]+)>/.exec(link)?.[1];
      if (address === undefined || !/rel="?next"?/.test(link)) continue;
      const query: Record<string, string> = {};
      for (const [name, value] of new URL(address, "https://page.invalid")
        .searchParams)
        query[name] = value;
      return { query: { ...input.query, ...query } };
    }
    return null;
  },
};
