import { describe, expect, test } from "vitest";
import { defineCatalog, provider } from "../../test/fixtures";
import {
  at,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
} from "../definition/definition";
import { matchRequest } from "../definition/match";
import { prepareRequest } from "../request/request";
import { classify } from "../response/response";
import { graphqlArgumentVariable, readGraphqlDocument } from "./graphql";

const NO_INPUT: Input = { path: {}, query: {}, headers: {} };
const PROJECT =
  "query project($id: String!, $first: Int = 10) { project(id: $id) { name services(first: $first) { edges { node { id } } } } }";
const RENAME =
  "mutation rename($id: String!, $name: String!) { projectUpdate(id: $id, input: { name: $name }) { id } }";

const body = {
  type: "object",
  properties: {
    body: {
      type: "object",
      properties: { query: { type: "string" }, variables: { type: "object" } },
      required: ["query"],
    },
  },
  required: ["body"],
  additionalProperties: false,
} as const;

const project: OperationDefinition = {
  name: "project",
  meta: {
    summary: "A test operation.",
    description: "An operation made for a test.",
  },
  effect: "read",
  examples: [{ input: { body: { query: PROJECT, variables: { id: "p1" } } } }],
  input: body,
  request: { method: "POST", path: "/graphql", graphql: { field: "project" } },
};
const rename: OperationDefinition = {
  ...project,
  name: "rename",
  effect: "write",
  examples: [
    { input: { body: { query: RENAME, variables: { id: "p1", name: "n" } } } },
  ],
  request: {
    method: "POST",
    path: "/graphql",
    graphql: { field: "projectUpdate" },
  },
};
const graphqlProvider: ProviderDefinition = {
  name: "example-graph",
  hosts: ["https://graph.example.test/v2"],
  operations: [project, rename],
};
describe("a GraphQL document", () => {
  test("is read past comments and strings, whatever they hold", () => {
    expect(
      readGraphqlDocument(`
        # mutation { $x }
        query q($id: ID!) {
          a(id: $id, note: "{ $x \\" }", block: """ $y \\""" { """) { id }
        }`),
    ).toEqual({ kind: "query", variables: ["id"], fields: ["a"] });
  });
  test("names the fields at its top, by their names and not their aliases", () => {
    expect(
      readGraphqlDocument(
        'query { first: project(id: "a") { id } second: project(id: "b") @include(if: true) { id } __typename }',
      ).fields,
    ).toEqual(["project", "project", "__typename"]);
    expect(
      readGraphqlDocument("query { ...F } fragment F on Q { a }").fields,
    ).toEqual(["..."]);
  });
  test("is refused when it is not exactly one query or mutation that can be read", () => {
    for (const source of [
      "",
      "   ",
      "subscription { a }",
      "query { a } query { b }",
      "{ a } mutation { b }",
      "fragment F on Q { a }",
      "query { a",
      'query { a(s: "unterminated) }',
      "query { a } %",
      "type Q { a: ID }",
      "query($a: ID = $b) { a }",
      "query($a) { a }",
    ])
      expect(() => readGraphqlDocument(source), source).toThrow();
  });
});

describe("a GraphQL operation's request", () => {
  const catalog = defineCatalog([graphqlProvider, provider]);
  test("is one of its field and no other", () => {
    for (const query of [
      'mutation { projectDelete(id: "p1") }',
      'query { project(id: "p1") { id } other { id } }',
      "query { ...F } fragment F on Q { project { id } }",
      "not a document",
    ])
      expect(
        prepareRequest(
          catalog,
          "POST graph.example.test/v2/graphql:Query.project",
          {
            body: { query },
          },
        ),
        query,
      ).toMatchObject({
        kind: "invalid_input",
        fields: [{ at: "/body/query" }],
      });
    expect(
      prepareRequest(
        catalog,
        "POST graph.example.test/v2/graphql:Query.project",
        {
          body: { query: 'query { renamed: project(id: "p1") { id } }' },
        },
      ).kind,
    ).toBe("prepared");
  });
  test("is a query for a read and a mutation for a write, whatever its field is", () => {
    expect(
      prepareRequest(
        catalog,
        "POST graph.example.test/v2/graphql:Query.project",
        {
          body: { query: 'mutation { project(id: "p1") { id } }' },
        },
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [
        { at: "/body/query", problem: expect.stringContaining("query") },
      ],
    });
    expect(
      prepareRequest(
        catalog,
        "POST graph.example.test/v2/graphql:Mutation.projectUpdate",
        {
          body: { query: 'query { projectUpdate(id: "p1") { id } }' },
        },
      ),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [
        { at: "/body/query", problem: expect.stringContaining("mutation") },
      ],
    });
  });
  test("a native request to the endpoint is the operation of its field and its kind, and one of none is an unlisted write", () => {
    const at = (query?: string) =>
      matchRequest(catalog, {
        method: "POST",
        url: "https://graph.example.test/v2/graphql",
        ...(query === undefined ? {} : { body: { query } }),
      });
    expect(at(PROJECT)).toMatchObject({
      kind: "matched",
      operation: "POST graph.example.test/v2/graphql:Query.project",
      effect: "read",
    });
    expect(at(RENAME)).toMatchObject({
      kind: "matched",
      operation: "POST graph.example.test/v2/graphql:Mutation.projectUpdate",
      effect: "write",
    });
    for (const query of [
      undefined,
      'mutation { project(id: "p1") { id } }',
      "query { other { id } }",
    ])
      expect(at(query)).toEqual({
        kind: "unlisted",
        provider: "example-graph",
        effect: "write",
      });
  });
});

describe("a GraphQL response", () => {
  const catalog = defineCatalog([
    {
      ...graphqlProvider,
      failure: ({ response }) =>
        at(response.body, "errors", 0, "message") === "Not Authorized"
          ? "credential_refused"
          : undefined,
      operations: [
        {
          ...project,
          noResult: {
            when: ({ response }) =>
              at(response.body, "errors", 0, "message") === "Project not found",
          },
        },
      ],
    },
  ]);
  const operation = catalog.operation(
    "POST graph.example.test/v2/graphql:Query.project",
  );
  if (!operation) throw new Error("Missing operation");
  const read = (body: unknown, status = 200) =>
    classify(operation, NO_INPUT, { status, headers: {}, body: body as never });
  test("with errors under a 200 is refused, even when it has some data", () => {
    expect(read({ errors: [{ message: "Problem" }], data: null })).toEqual({
      kind: "failed",
      error: "provider_rejected",
    });
    expect(
      read({ errors: [{ message: "Problem" }], data: { project: null } }),
    ).toMatchObject({ kind: "failed", error: "provider_rejected" });
  });
});

describe("finding the variable bound to a top-level GraphQL argument", () => {
  test("reads the variable name regardless of its spelling or field alias", () => {
    expect(
      graphqlArgumentVariable(
        "query($after: String) { projects(after: $after) { id } }",
        "projects",
        "after",
      ),
    ).toBe("after");
    expect(
      graphqlArgumentVariable(
        "query($cursor: String, $n: Int, $inner: String) { list: projects(first: $n, after: $cursor) { id deployments(after: $inner) { id } } }",
        "projects",
        "after",
      ),
    ).toBe("cursor");
    expect(
      graphqlArgumentVariable(
        "query($c: String, $x: String) { projects(filter: { after: $x }, after: $c) { id } }",
        "projects",
        "after",
      ),
    ).toBe("c");
  });
  test("returns nothing when the argument is absent, literal, nested only, or unreadable", () => {
    for (const source of [
      "query { projects(first: 10) { id } }",
      'query { projects(after: "c0") { id } }',
      "query($after: String) { projects(first: 10) { id } }",
      "query($inner: String) { projects { deployments(after: $inner) { id } } }",
      "query($x: String) { projects(filter: { after: $x }) { id } }",
      "not graphql",
    ])
      expect(
        graphqlArgumentVariable(source, "projects", "after"),
        source,
      ).toBeUndefined();
  });
});
