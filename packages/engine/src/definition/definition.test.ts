import { describe, expect, test } from "vitest";
import { defineCatalog, provider, search } from "../../test/fixtures";

describe("catalog definitions", () => {
  test("rejects duplicate names and overlapping address scopes between providers", () => {
    expect(() => defineCatalog([provider, provider])).toThrow();
    expect(() =>
      defineCatalog([{ ...provider, operations: [search, search] }]),
    ).toThrow();
    for (const host of [
      "https://API.EXAMPLE.TEST:443/v1/",
      "https://api.example.test",
      "https://api.example.test/v1/nested",
    ]) {
      expect(() =>
        defineCatalog([
          provider,
          { name: "other", hosts: [host], operations: [] },
        ]),
      ).toThrow();
    }
    expect(() =>
      defineCatalog([
        provider,
        {
          name: "other",
          hosts: ["https://api.example.test/v10"],
          operations: [],
        },
      ]),
    ).not.toThrow();
  });
  test("rejects unsafe addresses and an operation override outside registered hosts", () => {
    for (const host of [
      "http://api.example.test",
      "https://u:p@api.example.test",
      "https://api.example.test/?key=x",
      "https://api.example.test/#fragment",
      "https://api.example.test/a/../v1",
      "https://api.example.test/%2e%2e",
    ]) {
      expect(() => defineCatalog([{ ...provider, hosts: [host] }])).toThrow();
    }
    expect(() => defineCatalog([{ ...provider, hosts: [] }])).toThrow();
    expect(() =>
      defineCatalog([
        {
          ...provider,
          operations: [
            {
              ...search,
              request: { ...search.request, baseUrl: "https://evil.test" },
            },
          ],
        },
      ]),
    ).toThrow();
  });
  test("rejects routing/framing headers, invalid header names and CRLF values", () => {
    for (const name of [
      "hOsT",
      "Content-Length",
      "Transfer-Encoding",
      "Connection",
      "X-Forwarded-Host",
      "X-HTTP-Method-Override",
      "X-Method-Override",
      "X-HTTP-Method",
      "X-Original-URL",
      "X-Rewrite-URL",
      "bad name",
      "X-X\r\n",
    ]) {
      expect(() =>
        defineCatalog([{ ...provider, headers: { [name]: "x" } }]),
      ).toThrow();
    }
    expect(() =>
      defineCatalog([{ ...provider, headers: { "X-X": "a\r\nb" } }]),
    ).toThrow();
  });
  test("rejects indistinguishable routes and overlapping discriminators", () => {
    expect(() =>
      defineCatalog([
        {
          ...provider,
          operations: [search, { ...search, name: "duplicate-route" }],
        },
      ]),
    ).toThrow();
    const routed = {
      ...search,
      request: {
        ...search.request,
        discriminator: { query: "tag", startsWith: "read" },
      },
    };
    expect(() =>
      defineCatalog([
        {
          ...provider,
          operations: [
            routed,
            {
              ...routed,
              name: "other",
              request: {
                ...routed.request,
                discriminator: { query: "tag", startsWith: "read-more" },
              },
            },
          ],
        },
      ]),
    ).toThrow();
  });
});
