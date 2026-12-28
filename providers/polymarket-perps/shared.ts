import type {
  Json,
  NoResultRule,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import {
  type ImportedOperation,
  importedExample,
  importedOperation,
} from "@duang-ai/engine/openapi";

/** Where Polymarket serves its perpetuals exchange. */
export const PERPS = "https://api.perpetuals.polymarket.com";

/** An operation as `generate.ts` writes it: what the engine's imported operations are, and a group. */
export interface Written extends ImportedOperation {
  readonly group: string;
  readonly examples: readonly {
    readonly input: Readonly<Record<string, Json>>;
  }[];
}

/**
 * What the exchange says of a thing it does not have: a 400 whose body is `{ status: "err", error }`
 * with an error that says it was not found (`account not found`, `asset not found`).
 */
const notFound: NoResultRule = {
  when: ({ response }) => {
    const error =
      typeof response.body === "object" &&
      response.body !== null &&
      !Array.isArray(response.body)
        ? (response.body as { error?: unknown }).error
        : undefined;
    return (
      response.status === 400 &&
      typeof error === "string" &&
      /not found/i.test(error)
    );
  },
};

export function operationOf(written: Written): OperationDefinition {
  const imported = importedOperation(written);
  return {
    ...imported,
    examples: written.examples.map((example) => ({
      input: importedExample(written, example.input),
    })),
    meta: { ...imported.meta, group: written.group },
    noResult: notFound,
    anonymous: true,
    request: { ...imported.request, baseUrl: PERPS },
  };
}
