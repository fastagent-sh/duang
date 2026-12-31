import { describe, expect, test } from "vitest";
import { defineCatalog, provider, search } from "../../test/fixtures";
import { assembleNative } from "./native";

const keyed = defineCatalog([
  {
    ...provider,
    auth: { inject: [{ in: "header", name: "X-Api-Key", value: "{key}" }] },
    operations: [search],
  },
  {
    name: "query-keyed",
    hosts: ["https://q.example.test"],
    auth: { inject: [{ in: "query", name: "api_key", value: "{key}" }] },
    operations: [],
  },
  {
    name: "body-keyed",
    hosts: ["https://b.example.test"],
    auth: { inject: [{ in: "body", name: "token", value: "{key}" }] },
    operations: [],
  },
]);

const assemble = (given: unknown) => assembleNative(keyed, given);
const at = (given: unknown) => {
  const result = assemble(given);
  return result.kind === "invalid_input"
    ? result.fields.map((field) => field.at)
    : result.kind;
};

describe("a native request", () => {
  test("is matched to its provider by address, and to an operation when one is declared there", () => {
    expect(
      assemble({
        method: "POST",
        url: "https://api.example.test/v1/customers/7/search",
        body: { query: "x" },
      }),
    ).toMatchObject({
      kind: "assembled",
      provider: "example-api",
      operation: "POST api.example.test/v1/customers/{customerId}/search",
      effect: "read",
      request: {
        provider: "example-api",
        method: "POST",
        body: { kind: "json", value: { query: "x" } },
      },
    });
    const unlisted = assemble({
      method: "get",
      url: "https://api.example.test/v1/anything",
      query: { a: "1", b: [true, 2] },
    });
    expect(unlisted).toMatchObject({
      kind: "assembled",
      provider: "example-api",
      effect: "read",
      request: {
        method: "GET",
        url: "https://api.example.test/v1/anything?a=1&b=true&b=2",
      },
    });
    expect(unlisted).not.toHaveProperty("operation");
  });

  test("cannot carry the provider's credential in any place duang puts one", () => {
    expect(
      at({
        method: "GET",
        url: "https://api.example.test/v1/x",
        headers: { "x-API-key": "mine" },
      }),
    ).toEqual(["/headers/x-API-key"]);
    expect(
      at({ method: "GET", url: "https://q.example.test/x?api_key=mine" }),
    ).toEqual(["/query/api_key"]);
    expect(
      at({
        method: "GET",
        url: "https://q.example.test/x",
        query: { api_key: "mine" },
      }),
    ).toEqual(["/query/api_key"]);
    expect(
      at({
        method: "POST",
        url: "https://b.example.test/x",
        body: { token: "mine" },
      }),
    ).toEqual(["/body/token"]);
    expect(
      at({
        method: "POST",
        url: "https://b.example.test/x",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "a=1&token=mine",
      }),
    ).toEqual(["/body/token"]);
  });

  test("cannot set a header that says who it is from, where it goes or how it is framed", () => {
    for (const name of [
      "X-HTTP-Method-Override",
      "Authorization",
      "Cookie",
      "Host",
      "Forwarded",
      "X-Forwarded-For",
      "X-Real-IP",
      "Proxy-Authorization",
      "Transfer-Encoding",
      "Content-Length",
      "Connection",
      "CF-Connecting-IP",
      "Via",
    ])
      expect(
        at({
          method: "GET",
          url: "https://api.example.test/v1/x",
          headers: { [name]: "x" },
        }),
        name,
      ).toEqual([`/headers/${name}`]);
    expect(
      assemble({
        method: "GET",
        url: "https://api.example.test/v1/x",
        headers: { Accept: "text/csv", "X-Trace": "1" },
      }),
    ).toMatchObject({
      request: { headers: { accept: "text/csv", "x-trace": "1" } },
    });
  });

  test("has one body, and none for GET or HEAD", () => {
    expect(
      at({
        method: "POST",
        url: "https://api.example.test/v1/x",
        body: "a",
        bodyBase64: "YQ==",
      }),
    ).toEqual(["/bodyBase64"]);
    expect(
      at({ method: "GET", url: "https://api.example.test/v1/x", body: {} }),
    ).toEqual(["/body"]);
    expect(
      at({
        method: "POST",
        url: "https://api.example.test/v1/x",
        bodyBase64: "YQ",
      }),
    ).toEqual(["/bodyBase64"]);
    expect(
      assemble({
        method: "POST",
        url: "https://api.example.test/v1/x",
        bodyBase64: "AAEC",
      }),
    ).toMatchObject({
      request: { body: { kind: "bytes", value: new Uint8Array([0, 1, 2]) } },
    });
    expect(
      assemble({
        method: "POST",
        url: "https://api.example.test/v1/x",
        body: "plain",
      }),
    ).toMatchObject({ request: { body: { kind: "text", value: "plain" } } });
  });

  test("is refused field by field for what is not a request", () => {
    expect(at({ method: "TRACE", url: "https://api.example.test/v1" })).toEqual(
      ["/method"],
    );
    expect(at({ url: "https://api.example.test/v1" })).toEqual(["/method"]);
    expect(
      at({ method: "GET", url: "https://api.example.test/v1", extra: 1 }),
    ).toEqual(["/extra"]);
    expect(
      at({
        method: "GET",
        url: "https://api.example.test/v1",
        query: { a: { b: 1 } },
      }),
    ).toEqual(["/query/a"]);
    expect(
      at({
        method: "GET",
        url: "https://api.example.test/v1",
        headers: { a: 1 },
      }),
    ).toEqual(["/headers/a"]);
    expect(
      at({
        method: "GET",
        url: "https://api.example.test/v1",
        headers: { a: "x\r\nb: y" },
      }),
    ).toEqual(["/headers/a"]);
  });
});
