import { describe, expect, test } from "vitest";
import { defineCatalog } from "../../test/fixtures";
import { compileProvider } from "../compile/compile";
import type { OperationDefinition, ProviderDefinition } from "./definition";
import { matchRequest } from "./match";

// An API with one address that does many things and is told which by a query parameter, such as
// `engine=maps` and `engine=news`, whose operations are described one each.
const meta = {
  summary: "A test operation.",
  description: "An operation made for a test.",
};
const on = (
  name: string,
  query: Record<string, string> | undefined,
  extra: Partial<OperationDefinition["request"]> = {},
): OperationDefinition => ({
  name,
  meta,
  effect: "read",
  input: {
    type: "object",
    properties: {
      query: {
        type: "object",
        properties: { q: { type: "string", minLength: 1 } },
        required: ["q"],
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
  request: {
    method: "GET",
    path: "/search",
    ...(query === undefined ? {} : { query }),
    ...extra,
  },
});
const api = (...operations: OperationDefinition[]): ProviderDefinition => ({
  name: "multi-api",
  hosts: ["https://multi.example"],
  auth: { inject: [{ in: "query", name: "api_key", value: "{key}" }] },
  operations,
});
const url = (rest: string) => `https://multi.example/search${rest}`;

describe("an operation with fixed query parameters", () => {
  test("is chosen by a native request that has them, and not by one that has another value or none", () => {
    const catalog = defineCatalog([
      api(on("maps", { engine: "maps" }), on("news", { engine: "news" })),
    ]);
    const matched = (rest: string) =>
      matchRequest(catalog, { method: "GET", url: url(rest) });
    expect(matched("?engine=maps&q=a")).toMatchObject({
      kind: "matched",
      operation: "GET multi.example/search?engine=maps",
    });
    expect(matched("?q=a&engine=news")).toMatchObject({
      kind: "matched",
      operation: "GET multi.example/search?engine=news",
    });
    for (const rest of ["?q=a", "?engine=video&q=a", "?engine=Maps&q=a"])
      expect(matched(rest).kind, rest).toBe("unlisted");
    // The same name twice is no way to choose.
    expect(matched("?engine=maps&engine=news&q=a").kind).toBe(
      "invalid_request",
    );
  });

  test("two operations on one route are ambiguous unless a name has two values, or only one is chosen", () => {
    const compiles =
      (...operations: OperationDefinition[]) =>
      () =>
        compileProvider(api(...operations));
    expect(
      compiles(on("a", { engine: "maps" }), on("b", { engine: "news" })),
    ).not.toThrow();
    expect(
      compiles(on("a", { engine: "maps" }), on("b", undefined)),
    ).not.toThrow();
    expect(
      compiles(on("a", { engine: "maps" }), on("b", { engine: "maps" })),
    ).toThrow("Ambiguous");
    // Different names can both be in one request, so neither tells them apart.
    expect(
      compiles(on("a", { engine: "maps" }), on("b", { type: "x" })),
    ).toThrow("Ambiguous");
    expect(compiles(on("a", undefined), on("b", undefined))).toThrow(
      "Ambiguous",
    );
  });
});
