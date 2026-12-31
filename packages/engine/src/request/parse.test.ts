import { describe, expect, test } from "vitest";
import { operation, search } from "../../test/fixtures";
import type { Json, OperationDefinition } from "../definition/definition";
import { readRequest } from "./parse";

const typed: OperationDefinition = {
  ...search,
  input: {
    type: "object",
    properties: {
      path: {
        type: "object",
        properties: { customerId: { type: "integer" } },
        required: ["customerId"],
        additionalProperties: false,
      },
      query: {
        type: "object",
        properties: {
          tag: { type: "array", items: { type: "string" } },
          limit: { type: "integer", maximum: 10 },
          exact: { type: "boolean" },
          name: { type: "string" },
        },
      },
      headers: {
        type: "object",
        properties: { "x-page": { type: "integer" } },
      },
    },
    required: ["path"],
    additionalProperties: false,
  },
  pagination: {
    next: ({ input }) =>
      input.query.limit === 1 ? null : { query: { ...input.query, limit: 1 } },
  },
};
const read = (url: string, more: Record<string, unknown> = {}) =>
  readRequest(operation(typed), { url, headers: {}, ...more });

describe("a request read as an operation's input", () => {
  test("is checked by the schema, which a value written otherwise does not meet", () => {
    expect(
      read("https://api.example.test/v1/customers/a/search?limit=11&exact=yes"),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [
        { at: "/path/customerId" },
        { at: "/query/limit" },
        { at: "/query/exact" },
      ],
    });
  });
  test("an advisory schema cannot change a fixed action, version header or a disabled callback", () => {
    const op = operation({
      ...search,
      request: { ...search.request, query: { action: "read" } },
      input: {
        type: "object",
        properties: {
          ...search.input?.properties,
          query: {
            type: "object",
            properties: {
              callback: { const: false },
              limit: { type: "integer", maximum: 10 },
            },
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
    });
    const url =
      "https://api.example.test/v1/customers/7/search?limit=11&action=";
    const request = { url: `${url}read`, headers: {} };
    expect(readRequest(op, request, "byok")).toMatchObject({
      kind: "valid",
      schemaMismatch: true,
      input: { query: { limit: 11 } },
      warnings: [{ code: "out_of_range", at: "/query/limit" }],
    });
    const rounded = {
      ...request,
      url: request.url.replace("limit=11", "limit=10.0000000000000001"),
    };
    expect(readRequest(op, rounded, "billed").kind).toBe("invalid_input");
    expect(readRequest(op, rounded, "byok").kind).toBe("valid");
    for (const bad of [
      { ...request, url: `${url}write` },
      { ...request, headers: { "x-version": "other" } },
      { ...request, url: `${url}read&callback=true` },
    ])
      expect(readRequest(op, bad, "byok").kind).toBe("invalid_input");
  });
  test("open parameters warn once at their parent without disabling pagination", () => {
    const op = operation(typed);
    const url = "https://api.example.test/v1/customers/7/search";
    const headers = { "content-type": "application/json" };
    const clean = readRequest(op, { url, headers }, "byok");
    expect(clean).not.toHaveProperty("warnings");
    expect(
      readRequest(
        op,
        { url: `${url}?private=value&constructor=other`, headers },
        "byok",
      ),
    ).toEqual({
      kind: "valid",
      input: {
        path: { customerId: 7 },
        query: { private: "value", constructor: "other" },
        headers,
      },
      warnings: [{ code: "unknown_parameter", at: "/query" }],
    });
  });
  test("dynamic map values warn only on violations, without their keys", () => {
    const op = operation({
      ...search,
      input: {
        type: "object",
        required: ["path"],
        additionalProperties: false,
        properties: {
          ...search.input?.properties,
          body: { type: "object", additionalProperties: { type: "string" } },
        },
      },
    });
    const read = (value: Json) =>
      readRequest(
        op,
        {
          url: "https://api.example.test/v1/customers/7/search",
          headers: {},
          body: { kind: "json", value: { "private/~": value } },
        },
        "byok",
      );
    expect(read("ok")).not.toHaveProperty("warnings");
    expect(read(42)).toMatchObject({
      schemaMismatch: true,
      warnings: [{ code: "invalid_type", at: "/body" }],
    });
  });
  test("closed objects disable pagination; only declared names and real array indices enter warnings", () => {
    const op = operation({
      ...search,
      input: {
        type: "object",
        properties: {
          ...search.input?.properties,
          body: { type: "array", items: { $ref: "#/$defs/item" } },
        },
        required: ["path"],
        additionalProperties: false,
        $defs: {
          item: {
            type: "object",
            properties: {
              "kind/~": { enum: ["a", "b"] },
              count: { type: "integer", maximum: 4 },
              email: { type: "string", format: "email" },
              active: { type: "boolean" },
              name: { type: "string" },
            },
            required: ["name"],
            additionalProperties: false,
          },
        },
      },
    });
    const body = [
      { name: "ok" },
      {
        "kind/~": "private",
        count: 10,
        email: "private",
        active: "private",
        "private/0": { hidden: true },
      },
    ];
    const readBody = (value: Json) =>
      readRequest(
        op,
        {
          url: "https://api.example.test/v1/customers/7/search",
          headers: {},
          body: { kind: "json", value },
        },
        "byok",
      );
    const result = readBody(body);
    expect(result).toMatchObject({
      kind: "valid",
      schemaMismatch: true,
      input: { body },
    });
    if (result.kind !== "valid") throw new Error("expected valid");
    expect(result.warnings).toEqual([
      { code: "missing_required", at: "/body/1/name" },
      { code: "invalid_enum", at: "/body/1/kind~1~0" },
      { code: "out_of_range", at: "/body/1/count" },
      { code: "invalid_format", at: "/body/1/email" },
      { code: "invalid_type", at: "/body/1/active" },
      { code: "unknown_parameter", at: "/body/1" },
    ]);
    expect(readBody([{ name: "ok", "0": 1 }])).toMatchObject({
      schemaMismatch: true,
      warnings: [{ code: "unknown_parameter", at: "/body/0" }],
    });
    const many = readBody(Array(100).fill(body[1]));
    expect(many.kind === "valid" && many.warnings?.length).toBe(16);
  });
  test("a paid call only accepts known fields inside arrays behind a local reference", () => {
    const op = operation({
      ...search,
      input: {
        type: "object",
        properties: {
          ...search.input?.properties,
          body: {
            type: "array",
            prefixItems: [{ $ref: "#/$defs/item" }],
            items: {
              oneOf: [
                { $ref: "#/$defs/item" },
                {
                  type: "object",
                  properties: { expand: { type: "boolean" } },
                  required: ["other"],
                },
              ],
            },
          },
        },
        $defs: {
          item: {
            type: "object",
            properties: { url: { type: "string" } },
            additionalProperties: true,
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
    });
    const request = {
      url: "https://api.example.test/v1/customers/7/search",
      headers: {},
    };
    const item = { url: "https://example.org" };
    const changed = {
      ...request,
      body: { kind: "json", value: [item, { ...item, expand: true }] },
    } as const;
    expect(readRequest(op, changed, "byok").kind).toBe("valid");
    expect(readRequest(op, changed, "billed")).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/body/1/expand" }],
    });
    expect(
      readRequest(
        op,
        { ...request, body: { kind: "json", value: [item] } },
        "billed",
      ).kind,
    ).toBe("valid");
    expect(
      readRequest(
        operation(typed),
        { ...request, body: { kind: "bytes", value: new Uint8Array([1]) } },
        "billed",
      ).kind,
    ).toBe("invalid_input");
  });
  test("a fixed-price data map does not authorize new options or waive its schema", () => {
    const op = operation({
      ...search,
      costIndependentBodyFields: ["data"],
      input: {
        type: "object",
        properties: {
          ...search.input?.properties,
          body: {
            type: "object",
            properties: {
              data: { type: "object" },
              limit: { type: "integer", maximum: 10 },
            },
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
    });
    const paid = (value: Record<string, number | Record<string, string>>) =>
      readRequest(
        op,
        {
          url: "https://api.example.test/v1/customers/7/search",
          headers: {},
          body: { kind: "json", value },
        },
        "billed",
      ).kind;
    const data = { domain: "example.org" };
    expect(paid({ data })).toBe("valid");
    expect(paid({ data: 1 })).toBe("invalid_input");
    expect(paid({ data, limit: 11 })).toBe("invalid_input");
    expect(paid({ data, extra: 1 })).toBe("invalid_input");
  });
  test("reads byte bodies as JSON only with a JSON content-type, and refuses invalid bytes on body operations", () => {
    const op = operation(search);
    const optionalBodyOp = operation({
      ...search,
      input: {
        type: "object",
        properties: op.input.properties,
        required: ["path"],
        additionalProperties: false,
      },
    });
    const url = "https://api.example.test/v1/customers/1/search";
    const encode = (text: string) => new TextEncoder().encode(text);
    expect(
      readRequest(op, {
        url,
        headers: { "content-type": "Application/Problem+JSON; charset=utf-8" },
        body: { kind: "bytes", value: encode('{"query":"q"}') },
      }),
    ).toMatchObject({ kind: "valid", input: { body: { query: "q" } } });
    expect(
      readRequest(optionalBodyOp, {
        url,
        headers: {},
        body: { kind: "bytes", value: encode('{"query":"q"}') },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/bodyBase64" }],
    });
    expect(
      readRequest(op, {
        url,
        headers: { "content-type": "application/octet-stream" },
        body: { kind: "bytes", value: encode('{"query":"q"}') },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/bodyBase64" }],
    });
    expect(
      readRequest(optionalBodyOp, {
        url,
        headers: { "content-type": "application/json" },
        body: { kind: "bytes", value: encode("{bad") },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/bodyBase64" }],
    });
    expect(
      readRequest(optionalBodyOp, {
        url,
        headers: { "content-type": "application/json" },
        body: { kind: "bytes", value: new Uint8Array([0xff, 0xfe]) },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/bodyBase64" }],
    });
    // An operation with no body schema leaves unparsed bytes alone.
    expect(
      readRequest(operation(typed), {
        url,
        headers: {},
        body: { kind: "bytes", value: new Uint8Array([0, 1, 2]) },
      }),
    ).toMatchObject({ kind: "valid" });
  });
});
