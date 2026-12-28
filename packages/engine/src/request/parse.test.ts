import { describe, expect, test } from "vitest";
import { operation, search } from "../../test/fixtures";
import type { OperationDefinition } from "../definition/definition";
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
