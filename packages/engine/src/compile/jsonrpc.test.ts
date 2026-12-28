import { describe, expect, test } from "vitest";
import { defineCatalog, provider } from "../../test/fixtures";
import {
  at,
  type Input,
  type InputSchema,
  type Json,
  type JsonSchema,
  type OperationDefinition,
  type ProviderDefinition,
} from "../definition/definition";
import { matchRequest } from "../definition/match";
import { prepareRequest } from "../request/request";
import { classify } from "../response/response";

const NO_INPUT: Input = { path: {}, query: {}, headers: {} };

/** The input of a method: a JSON-RPC 2.0 body that calls it, with these params. */
const rpc = (method: string, params: JsonSchema): InputSchema => ({
  type: "object",
  properties: {
    body: {
      type: "object",
      properties: {
        jsonrpc: { const: "2.0" },
        id: { type: "integer" },
        method: { const: method },
        params,
      },
      required: ["jsonrpc", "id", "method"],
    },
  },
  required: ["body"],
  additionalProperties: false,
});

const balance: OperationDefinition = {
  name: "get-balance",
  meta: {
    summary: "A test operation.",
    description: "An operation made for a test.",
  },
  effect: "read",
  input: rpc("getBalance", {
    type: "array",
    prefixItems: [{ type: "string", minLength: 1 }],
    minItems: 1,
  }),
  request: { method: "POST", path: "/", jsonrpc: { method: "getBalance" } },
};
const slot: OperationDefinition = {
  ...balance,
  name: "get-slot",
  input: rpc("getSlot", { type: "array", maxItems: 0 }),
  request: { method: "POST", path: "/", jsonrpc: { method: "getSlot" } },
};
const rpcProvider: ProviderDefinition = {
  name: "example-rpc",
  hosts: ["https://rpc.example.test"],
  operations: [balance, slot],
};
const call = (method: string, params: unknown) => ({
  body: { jsonrpc: "2.0", id: 1, method, params },
});

describe("a JSON-RPC operation's request", () => {
  const catalog = defineCatalog([rpcProvider, provider]);
  test("is a call of its method, and its params are checked", () => {
    expect(
      prepareRequest(
        catalog,
        "POST rpc.example.test/:getBalance",
        call("sendTransaction", ["A1"]),
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/body/method" }],
    });
    expect(
      prepareRequest(
        catalog,
        "POST rpc.example.test/:getBalance",
        call("getBalance", []),
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/body/params" }],
    });
  });
  test("a native request to the endpoint is the operation of its method, and one of no operation's is an unlisted write", () => {
    const at = (body?: Json) =>
      matchRequest(catalog, {
        method: "POST",
        url: "https://rpc.example.test/",
        ...(body === undefined ? {} : { body }),
      });
    expect(
      at({ jsonrpc: "2.0", id: 1, method: "getBalance", params: ["A1"] }),
    ).toEqual({
      kind: "matched",
      provider: "example-rpc",
      operation: "POST rpc.example.test/:getBalance",
      effect: "read",
    });
    for (const body of [
      undefined,
      { jsonrpc: "2.0", id: 1, method: "other", params: [] },
      { id: 1, method: "getBalance", params: [] },
    ])
      expect(at(body)).toEqual({
        kind: "unlisted",
        provider: "example-rpc",
        effect: "write",
      });
  });
});

describe("a JSON-RPC response", () => {
  const catalog = defineCatalog([
    {
      ...rpcProvider,
      operations: [
        {
          ...balance,
          noResult: {
            when: ({ response }) =>
              at(response.body, "error", "message") === "Account not found",
          },
        },
      ],
    },
  ]);
  const operation = catalog.operation("POST rpc.example.test/:getBalance");
  if (!operation) throw new Error("Missing operation");
  const read = (body: unknown, status = 200) =>
    classify(operation, NO_INPUT, { status, headers: {}, body: body as never });
  test("with an error under a 200 is refused, even when it has a result", () => {
    expect(
      read({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Bad" } }),
    ).toEqual({ kind: "failed", error: "provider_rejected" });
    expect(
      read({
        jsonrpc: "2.0",
        id: 1,
        result: 1,
        error: { code: 1, message: "x" },
      }),
    ).toMatchObject({ kind: "failed" });
  });
});
