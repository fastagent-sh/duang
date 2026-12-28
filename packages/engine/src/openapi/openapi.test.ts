import { describe, expect, test } from "vitest";
import { defineCatalog } from "../../test/fixtures";
import petstoreDocument from "../../test/openapi/petstore3.json";
import type { Json } from "../definition/definition";
import { validateInput } from "../request/input";
import { prepareRequest } from "../request/request";
import {
  type ImportedOperation,
  importedExample,
  importedOperation,
  importOpenApi,
} from "./openapi";

// The Swagger Petstore's own document, from swagger-api/swagger-petstore at 5cb909fc7780, under
// the Apache License 2.0 kept beside it.
const petstore: unknown = petstoreDocument;

const document = (
  paths: Record<string, unknown>,
  more: Record<string, unknown> = {},
) => ({ openapi: "3.0.3", info: { title: "t", version: "1" }, paths, ...more });

/** The imported operations as a provider of a team, so their requests can be made. */
function provider(operations: readonly ImportedOperation[]) {
  return defineCatalog([
    {
      name: "acme",
      hosts: ["https://api.acme.test/v1"],
      operations: operations.map(importedOperation),
    },
  ]);
}

function only(imported: ReturnType<typeof importOpenApi>): ImportedOperation {
  expect(imported.skipped).toEqual([]);
  const [operation] = imported.operations;
  if (operation === undefined || imported.operations.length !== 1)
    throw new Error("Not one operation");
  return operation;
}

describe("a document's operations", () => {
  const imported = importOpenApi(petstore);

  test("are each of its paths and methods, named from the operationId", () => {
    expect(
      imported.operations.map((one) => `${one.method} ${one.path} ${one.name}`),
    ).toContain("GET /pet/findByStatus find-pets-by-status");
    expect(imported.operations).toHaveLength(18);
    // Only JSON is sent, so an upload is skipped, with why.
    expect(imported.skipped).toEqual([
      {
        method: "POST",
        path: "/pet/{petId}/uploadImage",
        reason: "Its body is application/octet-stream, and only JSON is sent",
      },
    ]);
  });

  test("make the requests the document describes", () => {
    const catalog = provider(imported.operations);
    const request = (name: string, fields: Record<string, Json>) => {
      const found = imported.operations.find((one) => one.name === name);
      if (found === undefined) throw new Error(`No ${name}`);
      const operation = catalog.providers[0]?.operations.find(
        (one) => one.name === name,
      );
      if (operation === undefined) throw new Error(`No ${name}`);
      const prepared = prepareRequest(
        catalog,
        operation.key,
        importedExample(found, fields),
      );
      if (prepared.kind !== "prepared")
        throw new Error(JSON.stringify(prepared));
      return prepared.request;
    };
    expect(request("find-pets-by-tags", { tags: ["a b", "c"] }).url).toBe(
      "https://api.acme.test/v1/pet/findByTags?tags=a%20b&tags=c",
    );
    expect(request("delete-pet", { petId: 7, api_key: "k" })).toMatchObject({
      method: "DELETE",
      url: "https://api.acme.test/v1/pet/7",
      headers: { api_key: "k" },
    });
    expect(request("get-inventory", {})).toMatchObject({
      method: "GET",
      url: "https://api.acme.test/v1/store/inventory",
    });
    const pet = { name: "Rex", photoUrls: [], tags: [{ name: "dog" }] };
    expect(request("add-pet", { body: pet }).body).toEqual({
      kind: "json",
      value: pet,
    });
    // The body's schema is the document's, so what it requires is required.
    expect(
      validateInput(catalog.operation("POST api.acme.test/v1/pet") as never, {
        body: { name: "Rex" },
      }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/body/photoUrls", problem: "is required" }],
    });
  });
});

describe("a schema of OpenAPI 3.0 becomes JSON Schema", () => {
  const schemaOf = (schema: unknown, components?: unknown) =>
    only(
      importOpenApi(
        document(
          {
            "/a": {
              post: {
                operationId: "a",
                requestBody: {
                  required: true,
                  content: { "application/json": { schema } },
                },
              },
            },
          },
          components === undefined
            ? {}
            : { components: { schemas: components } },
        ),
      ),
    ).input;

  test("with what OpenAPI alone means rewritten, and what only annotates left out", () => {
    expect(
      schemaOf({
        type: "object",
        required: ["id", "count"],
        properties: {
          id: { type: "string", readOnly: true },
          count: {
            type: "integer",
            minimum: 0,
            exclusiveMinimum: true,
            nullable: true,
            example: 3,
          },
          kind: { type: "string", enum: ["a", "b"], nullable: true },
          free: { type: "object", additionalProperties: true },
        },
        xml: { name: "a" },
        "x-internal": true,
        discriminator: { propertyName: "kind" },
      }).properties.body,
    ).toEqual({
      type: "object",
      // A property only a response has is not sent, nor required.
      required: ["count"],
      properties: {
        count: { type: ["integer", "null"], exclusiveMinimum: 0 },
        kind: { type: ["string", "null"], enum: ["a", "b", null] },
        free: { type: "object", additionalProperties: true },
      },
    });
  });
});

describe("an operation that cannot be sent as the document says is skipped, with why", () => {
  const skipped = (operation: Record<string, unknown>, path = "/a/{id}") =>
    importOpenApi(
      document({
        [path]: {
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          post: { operationId: "a", ...operation },
        },
      }),
    ).skipped.map((one) => one.reason);

  test.each([
    [
      { parameters: [{ name: "s", in: "cookie", required: true }] },
      "It needs the cookie s, which is not sent",
    ],
    [
      {
        parameters: [
          {
            name: "f",
            in: "query",
            style: "deepObject",
          },
        ],
      },
      "The query parameter f is sent as deepObject, which is not supported",
    ],
    [
      {
        parameters: [
          { name: "id", in: "path", required: true, style: "matrix" },
        ],
      },
      "The path parameter id is sent as matrix, which is not supported",
    ],
    [
      { parameters: [{ name: "f", in: "query", schema: { type: "object" } }] },
      "The query parameter f is an object, which is not sent",
    ],
    [
      {
        parameters: [
          { name: "Host", in: "header", schema: { type: "string" } },
        ],
      },
      "The header Host is not one a request may set",
    ],
    [
      {
        parameters: [
          { name: "q", in: "query", content: { "application/json": {} } },
        ],
      },
      "The parameter q is encoded as content, which is not sent",
    ],
    [
      { servers: [{ url: "https://elsewhere.test" }] },
      "It is sent to servers of its own, not the provider's address",
    ],
    [
      { requestBody: { content: { "application/x-www-form-urlencoded": {} } } },
      "Its body is application/x-www-form-urlencoded, and only JSON is sent",
    ],
    [
      { parameters: [{ name: "id", in: "query", schema: { type: "string" } }] },
      "id is the name of two fields: its path and its query",
    ],
    [
      {
        parameters: [{ name: "body", in: "query", schema: { type: "string" } }],
        requestBody: { content: { "application/json": { schema: {} } } },
      },
      "body is the name of two fields: its query and its body",
    ],
    [
      {
        requestBody: {
          content: {
            "application/json": { schema: { $ref: "other.yaml#/X" } },
          },
        },
      },
      "The reference other.yaml#/X is not one of the document's schemas",
    ],
    [
      { parameters: [{ $ref: "#/components/parameters/Missing" }] },
      "A reference in parameters finds nothing",
    ],
    [
      {
        requestBody: {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Missing" },
            },
          },
        },
      },
      "The schema Missing is not in the document's components",
    ],
  ])("%j", (operation, reason) => {
    expect(skipped(operation)).toEqual([reason]);
  });
});

describe("a list sent as one value, as the document says", () => {
  const imported = only(
    importOpenApi(
      document({
        "/items/{ids}": {
          get: {
            operationId: "items",
            parameters: [
              {
                name: "ids",
                in: "path",
                required: true,
                schema: { type: "array", items: { type: "integer" } },
              },
              {
                name: "csv",
                in: "query",
                explode: false,
                schema: { type: "array" },
              },
              {
                name: "spaced",
                in: "query",
                style: "spaceDelimited",
                schema: { type: "array" },
              },
              {
                name: "piped",
                in: "query",
                style: "pipeDelimited",
                schema: { type: "array" },
              },
              { name: "each", in: "query", schema: { type: "array" } },
              {
                name: "one",
                in: "query",
                explode: false,
                schema: { type: "string" },
              },
              { name: "X-Tags", in: "header", schema: { type: "array" } },
            ],
          },
        },
      }),
    ),
  );

  test("is sent with its items between the separator, and a list in a query otherwise once for each", () => {
    const prepared = prepareRequest(
      provider([imported]),
      "GET api.acme.test/v1/items/{ids}",
      importedExample(imported, {
        ids: [1, 2],
        csv: ["a", "b,c"],
        spaced: ["a", "b"],
        piped: [true, 3],
        each: ["x", "y"],
        one: "z",
        "X-Tags": ["t", "u"],
      }),
    );
    expect(prepared).toMatchObject({
      kind: "prepared",
      request: {
        url: "https://api.acme.test/v1/items/1%2C2?csv=a%2Cb%2Cc&spaced=a%20b&piped=true%7C3&each=x&each=y&one=z",
        headers: { "x-tags": "t,u" },
      },
    });
  });
});

describe("reads and writes", () => {
  const doc = document({
    "/search": { post: { operationId: "search" } },
    "/items": { get: { operationId: "list" }, put: { operationId: "put" } },
  });

  test("GET and HEAD read, and the rest write, except POSTs named as reads", () => {
    const effects = (read?: string[]) =>
      Object.fromEntries(
        importOpenApi(doc, read === undefined ? {} : { read }).operations.map(
          (one) => [one.name, one.effect],
        ),
      );
    expect(effects()).toEqual({ search: "write", list: "read", put: "write" });
    expect(effects(["search"])).toMatchObject({ search: "read" });
  });

  test("only a POST of the document can be named a read", () => {
    for (const name of ["put", "missing"])
      expect(() => importOpenApi(doc, { read: [name] })).toThrow(
        `${name} is not a POST operation of the document`,
      );
  });
});

describe("operation summary fallbacks", () => {
  test("humanizes operationId and path instead of falling back to raw METHOD /path", () => {
    const pathParam = (name: string) => ({
      name,
      in: "path",
      required: true,
      schema: { type: "string" },
    });
    const imported = importOpenApi(
      document({
        "/api/projects/{project_id}/query/": {
          post: {
            operationId: "query_create",
            parameters: [pathParam("project_id")],
          },
        },
        "/api/projects/{project_id}/query/{id}/": {
          get: {
            operationId: "query_retrieve",
            summary: "(Experimental)",
            parameters: [pathParam("project_id"), pathParam("id")],
          },
        },
        "/api/v2/guilds/{guild_id}/channels": {
          get: {
            operationId: "getGuildChannels",
            parameters: [pathParam("guild_id")],
          },
        },
        "/api/v1/projects/{project_id}/alerts": {
          delete: {
            parameters: [pathParam("project_id")],
          },
        },
      }),
    );

    expect(imported.skipped).toEqual([]);
    const byName = Object.fromEntries(
      imported.operations.map((one) => [one.name, one.summary]),
    );
    expect(byName["query-create"]).toBe("Create query.");
    expect(byName["query-retrieve"]).toBe("Get query.");
    expect(byName["get-guild-channels"]).toBe("Get guild channels.");
    expect(byName["delete-api-v1-projects-project-id-alerts"]).toBe(
      "Delete projects alerts.",
    );
  });
});
