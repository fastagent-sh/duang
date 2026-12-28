import { describe, expect, test } from "vitest";
import { catalog, defineCatalog, provider } from "../../test/fixtures";
import type { OperationDefinition } from "./definition";
import { matchRequest } from "./match";

describe("native request classification", () => {
  test("matches exact origins and base-path boundaries, never string prefixes", () => {
    const c = catalog();
    expect(
      matchRequest(c, {
        method: "POST",
        url: "HTTPS://API.EXAMPLE.TEST:443/v1/customers/1/search",
      }),
    ).toEqual({
      kind: "matched",
      provider: "example-api",
      operation: "POST api.example.test/v1/customers/{customerId}/search",
      effect: "read",
    });
    for (const url of [
      "https://api.example.test.evil.test/v1/customers/1/search",
      "https://api.example.test:8443/v1/customers/1/search",
      "https://api.example.test/v10/customers/1/search",
    ]) {
      expect(matchRequest(c, { method: "POST", url }).kind).toBe(
        "unknown_provider",
      );
    }
  });
  test("rejects malformed, credential-bearing and escaping URLs before matching", () => {
    for (const url of [
      "/v1/x",
      "http://api.example.test/v1/x",
      "https://api.example.test@evil.test/v1/x",
      "https://api.example.test/v1/../x",
      "https://api.example.test/v1/%2e%2e/x",
      "https://api.example.test/v1/%252e%252e/x",
      "https://api.example.test/v1/a%2F..%2Fx",
      "https://api.example.test/v1//x",
      "https://api.example.test/v1/x#fragment",
    ]) {
      expect(matchRequest(catalog(), { method: "GET", url }).kind).toBe(
        "invalid_request",
      );
    }
  });
  test("honors declared effects, but classifies unlisted safe methods as read and other methods as write", () => {
    for (const method of [
      "GET",
      "HEAD",
      "OPTIONS",
      "POST",
      "DELETE",
      "PATCH",
      "TRACE",
    ]) {
      expect(
        matchRequest(catalog(), {
          method,
          url: "https://api.example.test/v1/unknown",
        }),
      ).toEqual({
        kind: "unlisted",
        provider: "example-api",
        effect: ["GET", "HEAD", "OPTIONS"].includes(method) ? "read" : "write",
      });
    }
    expect(
      matchRequest(catalog(), {
        method: "get",
        url: "https://api.example.test/v1/unknown",
      }).kind,
    ).toBe("invalid_request");
  });
  test("uses fixed query parameters, rejects duplicates and does not fall back to a template route", () => {
    const literal: OperationDefinition = {
      name: "special",
      meta: {
        summary: "A test operation.",
        description: "An operation made for a test.",
      },
      effect: "read",
      request: {
        method: "POST",
        path: "/items/search",
        query: { action: "read" },
      },
    };
    const template: OperationDefinition = {
      name: "generic",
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
            properties: { id: { type: "string" } },
            required: ["id"],
            additionalProperties: false,
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
      request: { method: "POST", path: "/items/{id}" },
    };
    const c = defineCatalog([{ ...provider, operations: [template, literal] }]);
    expect(
      matchRequest(c, {
        method: "POST",
        url: "https://api.example.test/v1/items/search?action=read",
      }),
    ).toMatchObject({
      kind: "matched",
      operation: "POST api.example.test/v1/items/search",
    });
    expect(
      matchRequest(c, {
        method: "POST",
        url: "https://api.example.test/v1/items/search?action=other",
      }),
    ).toEqual({
      kind: "unlisted",
      provider: "example-api",
      effect: "write",
    });
    expect(
      matchRequest(c, {
        method: "POST",
        url: "https://api.example.test/v1/items/search?action=read&action=write",
      }).kind,
    ).toBe("invalid_request");
  });
  test("tells a resource's method named after a colon from the resource itself", () => {
    const operation = (
      name: string,
      path: string,
      effect: "read" | "write",
    ): OperationDefinition => ({
      name,
      meta: {
        summary: "A test operation.",
        description: "An operation made for a test.",
      },
      effect,
      input: {
        type: "object",
        properties: {
          path: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
            additionalProperties: false,
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
      request: { method: "POST", path },
    });
    const c = defineCatalog([
      {
        ...provider,
        operations: [
          operation("change", "/items/{id}", "write"),
          operation("report", "/items/{id}:report", "read"),
        ],
      },
    ]);
    expect(
      matchRequest(c, {
        method: "POST",
        url: "https://api.example.test/v1/items/7:report",
      }),
    ).toMatchObject({
      operation: "POST api.example.test/v1/items/{id}:report",
      effect: "read",
    });
    expect(
      matchRequest(c, {
        method: "POST",
        url: "https://api.example.test/v1/items/7",
      }),
    ).toMatchObject({
      operation: "POST api.example.test/v1/items/{id}",
      effect: "write",
    });
  });
});
