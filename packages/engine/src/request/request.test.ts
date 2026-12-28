import { describe, expect, test } from "vitest";
import {
  catalog,
  defineCatalog,
  operation,
  provider,
  search,
} from "../../test/fixtures";
import type { Operation } from "../definition/definition";
import { prepareRequest as prepareCatalogRequest } from "./request";

function prepareRequest(op: Operation, input: unknown) {
  return prepareCatalogRequest(catalog(op), op.key, input);
}

const asked = (
  customerId: unknown,
  more: Record<string, unknown> = {},
): Record<string, unknown> => ({
  path: { customerId },
  body: { query: "q" },
  ...more,
});

describe("a credential is placed by duang", () => {
  const keyed = defineCatalog([
    {
      ...provider,
      auth: {
        inject: [
          { in: "header", name: "X-API-KEY", value: "{key}" },
          { in: "query", name: "api_key", value: "{key}" },
          { in: "body", name: "token", value: "{key}" },
        ],
      },
    },
  ]);
  const id = "POST api.example.test/v1/customers/{customerId}/search";
  test.each([
    ["header", { headers: { "X-Api-Key": "mine" } }, "/headers/x-api-key"],
    [
      "authorization",
      { headers: { Authorization: "Bearer x" } },
      "/headers/authorization",
    ],
    ["query", { query: { api_key: "mine" } }, "/query/api_key"],
    ["body", { body: { query: "q", token: "mine" } }, "/body/token"],
  ])("is refused when the caller supplies it in the %s", (_, more, at) => {
    expect(prepareCatalogRequest(keyed, id, asked("1", more))).toEqual({
      kind: "invalid_input",
      fields: [{ at, problem: "must not supply a credential" }],
    });
  });
});

describe("credential-free request preparation", () => {
  test("an explicitly selected operation cannot prepare a request belonging to another operation", () => {
    const c = defineCatalog([
      {
        ...provider,
        operations: [
          { ...search, name: "ordinary" },
          {
            ...search,
            name: "special",
            request: { ...search.request, query: { kind: "special" } },
          },
        ],
      },
    ]);
    expect(
      prepareCatalogRequest(
        c,
        "POST api.example.test/v1/customers/{customerId}/search",
        asked("1", { query: { kind: "special" } }),
      ),
    ).toMatchObject({ kind: "invalid_input" });
    expect(
      prepareCatalogRequest(
        c,
        "POST api.example.test/v1/customers/{customerId}/search?kind=special",
        asked("1"),
      ).kind,
    ).toBe("prepared");
    expect(prepareCatalogRequest(c, "GET other.example/missing", {}).kind).toBe(
      "unknown_operation",
    );
  });
  test("puts each part where it goes, encodes repeated query values and merges headers case-insensitively", () => {
    const op = operation({
      ...search,
      request: {
        ...search.request,
        headers: { accept: "application/vnd.example+json" },
      },
    });
    const result = prepareRequest(op, {
      path: { customerId: "a/b?c" },
      query: { tag: ["a b+c&d=é", "second"] },
      headers: { "X-Request-ID": "request-1" },
      body: { query: "SELECT id", max_results: 10 },
    });
    expect(result).toEqual({
      kind: "prepared",
      input: {
        path: { customerId: "a/b?c" },
        query: { tag: ["a b+c&d=é", "second"] },
        headers: { "x-request-id": "request-1" },
        body: { query: "SELECT id", max_results: 10 },
      },
      request: {
        provider: "example-api",
        operation: "POST api.example.test/v1/customers/{customerId}/search",
        method: "POST",
        url: "https://api.example.test/v1/customers/a%2Fb%3Fc/search?tag=a%20b%2Bc%26d%3D%C3%A9&tag=second",
        headers: {
          accept: "application/vnd.example+json",
          "x-version": "1",
          "x-request-id": "request-1",
        },
        body: { kind: "json", value: { query: "SELECT id", max_results: 10 } },
      },
    });
  });
  test("rejects path escape variants and CRLF header values", () => {
    for (const customerId of [
      "",
      ".",
      "..",
      "%2e%2e",
      "../other",
      "a/../../other",
      "a\\b",
      "%5c",
      "%255c",
    ]) {
      expect(prepareRequest(operation(), asked(customerId))).toMatchObject({
        kind: "invalid_input",
        fields: [{ at: "/path/customerId" }],
      });
    }
    expect(
      prepareRequest(
        operation(),
        asked("1", { headers: { "x-request-id": "x\r\nHost: evil.test" } }),
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/headers/x-request-id" }],
    });
  });
  test("rejects values that cannot be serialized to their declared placement", () => {
    expect(
      prepareRequest(
        operation(),
        asked("1", {
          query: { other: { nested: 1 } },
          headers: { "x-other": ["a"], host: "evil.test" },
        }),
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [
        { at: "/query/other" },
        { at: "/headers/x-other" },
        { at: "/headers/host" },
      ],
    });
    expect(
      prepareRequest(operation(), {
        ...asked("1"),
        headers: { "X-Request-ID": "a", "x-request-id": "b" },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/headers/x-request-id" }],
    });
  });
  test("a fixed query parameter is in every request, and another value of it is refused", () => {
    const op = operation({
      ...search,
      request: { ...search.request, query: { kind: "special" } },
    });
    expect(prepareRequest(op, asked("1"))).toMatchObject({
      kind: "prepared",
      input: { query: { kind: "special" } },
      request: {
        url: "https://api.example.test/v1/customers/1/search?kind=special",
      },
    });
    expect(
      prepareRequest(op, asked("1", { query: { kind: "other" } })),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/query/kind" }],
    });
  });
  test("serializes form-encoded bodies using bracket notation for nested objects and arrays", () => {
    const op = operation({
      ...search,
      request: { ...search.request, bodyEncoding: "form" },
      input: {
        type: "object",
        properties: {
          path: {
            type: "object",
            properties: { customerId: { type: "string" } },
            required: ["customerId"],
            additionalProperties: false,
          },
          body: { type: "object" },
        },
        required: ["path", "body"],
        additionalProperties: false,
      },
    });
    expect(
      prepareRequest(op, {
        path: { customerId: "cus_1" },
        body: {
          amount: 2000,
          currency: "usd",
          capture: true,
          metadata: { order_id: "ord_9" },
          items: [{ price: "price_1", quantity: 2 }],
        },
      }),
    ).toMatchObject({
      kind: "prepared",
      request: {
        body: {
          kind: "form",
          fields: {
            amount: "2000",
            currency: "usd",
            capture: "true",
            "metadata[order_id]": "ord_9",
            "items[0][price]": "price_1",
            "items[0][quantity]": "2",
          },
        },
      },
    });
  });
});
