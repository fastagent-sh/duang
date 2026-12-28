import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  defineCatalog,
  operation,
  provider,
  search,
} from "../../test/fixtures";
import { compileProvider } from "../compile/compile";
import {
  at,
  Catalog,
  DefinitionError,
  type Input,
  type OperationDefinition,
  type PaginationDefinition,
} from "../definition/definition";
import { boundsOf, usageOf } from "../native/metering";
import { nextPage, nextRequest } from "./paging";
import { classify } from "./response";
import { pollInputOf, resultInputOf, taskOf, taskStateOf } from "./task";

const input: Input = {
  path: { customerId: "c1" },
  query: {},
  headers: {},
  body: { query: "q" },
};
const answer = (body: unknown, status = 200) => ({
  status,
  headers: {},
  body: body as never,
});

describe("an operation's rules are its code, run on what the provider answered", () => {
  test("the operation's failure rule is tried before the provider's, and either before the status", () => {
    const [found] = compileProvider({
      ...provider,
      failure: ({ response }) =>
        response.status === 200 && at(response.body, "error") !== undefined
          ? "provider_rejected"
          : undefined,
      operations: [
        {
          ...search,
          failure: ({ response }) =>
            at(response.body, "error") === "slow down"
              ? "rate_limited"
              : undefined,
        },
      ],
    }).operations;
    if (found === undefined) throw new Error("No operation");
    expect(classify(found, input, answer({ error: "slow down" }))).toEqual({
      kind: "failed",
      error: "rate_limited",
    });
    expect(classify(found, input, answer({ error: "other" }))).toEqual({
      kind: "failed",
      error: "provider_rejected",
    });
    expect(classify(found, input, answer({ ok: true }))).toEqual({
      kind: "succeeded",
    });
  });

  test("a rule that throws, or gives what is not a kind of failure, is the definition's error", () => {
    const throws = operation({
      ...search,
      failure: ({ response }) =>
        (response.body as { readonly missing: { readonly x: "rate_limited" } })
          .missing.x,
    });
    expect(() => classify(throws, input, answer({}))).toThrow(DefinitionError);
    const unknown = operation({
      ...search,
      failure: () => "teapot" as "rate_limited",
    });
    expect(() => classify(unknown, input, answer({}))).toThrow(/teapot/);
  });

  test("the next page is the parts of the input that the code says change, or none", () => {
    const paged = (next: () => ReturnType<PaginationDefinition["next"]>) =>
      operation({ ...search, pagination: { next } });
    expect(
      nextPage(
        paged(() => ({ query: { page: 2, gone: undefined } })),
        input,
        answer({}),
      ),
    ).toEqual({ kind: "more", set: { query: { page: 2 } } });
    expect(
      nextPage(
        paged(() => null),
        input,
        answer({}),
      ),
    ).toEqual({
      kind: "last",
    });
    expect(() =>
      nextPage(
        paged(() => {
          throw new Error("a bug");
        }),
        input,
        answer({}),
      ),
    ).toThrow(DefinitionError);
  });
});

describe("an operation answered with a task", () => {
  const status: OperationDefinition = {
    name: "status",
    meta: search.meta,
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    request: { method: "GET", path: "/status" },
  };
  const submitted = Catalog.load([
    compileProvider({
      ...provider,
      operations: [
        {
          ...search,
          async: {
            task: ({ response }) => at(response.body, "id") as string,
            poll: {
              operation: "status",
              input: ({ task }) => ({ query: { id: task } }),
            },
            state: ({ response }) => at(response.body, "state") as string,
            succeeded: ["done"],
            failed: ["broken"],
            billedFailure: ["spent"],
            result: {
              operation: "status",
              input: ({ response }) => ({
                query: { id: at(response.body, "result") },
              }),
            },
            interval: 5,
          },
        },
        status,
      ],
    }),
  ]).operation("POST api.example.test/v1/customers/{customerId}/search");
  if (submitted === undefined) throw new Error("No operation");

  test("is followed by its id, polled, sorted by its status, and its result asked for", () => {
    expect(taskOf(submitted, input, answer({ id: "t1" }))).toBe("t1");
    expect(taskOf(submitted, input, answer({}))).toBeUndefined();
    expect(pollInputOf(submitted, input, "t1")).toEqual({
      query: { id: "t1" },
    });
    for (const [state, kind] of [
      ["done", "succeeded"],
      ["broken", "failed"],
      ["spent", "billed_failure"],
      ["queued", "running"],
    ] as const)
      expect(taskStateOf(submitted, input, "t1", answer({ state }))).toBe(kind);
    expect(
      resultInputOf(submitted, input, "t1", answer({ result: "r1" })),
    ).toEqual({ query: { id: "r1" } });
    // A result the code cannot name is not asked for with a gap in it.
    expect(() => resultInputOf(submitted, input, "t1", answer({}))).toThrow(
      DefinitionError,
    );
  });
});

describe("what a call uses", () => {
  // Billed for the call, and per result up to `limit`; the response says how many came back.
  const metered = operation({
    ...search,
    usage: {
      meters: {
        results: {
          estimate: (given) => {
            const { max_results } = given.body as { max_results?: unknown };
            return typeof max_results === "number" ? max_results : null;
          },
          count: ({ response }) => {
            const results = at(response.body, "results");
            return Array.isArray(results) ? results.length : null;
          },
        },
      },
    },
  });

  test("is bounded by what the input caps, in the provider's own quantities", () => {
    expect(
      boundsOf(metered, { ...input, body: { query: "q", max_results: 3 } }),
    ).toEqual({
      kind: "bounded",
      meters: { results: 3 },
    });
    expect(boundsOf(metered, input)).toEqual({
      kind: "unbounded",
      meters: ["results"],
    });
    expect(boundsOf(operation(), input)).toEqual({ kind: "unmetered" });
  });

  test("comes to what the response used, and a meter with nothing to count was not used", () => {
    expect(usageOf(metered, input, answer({ results: [1, 2] }))).toEqual({
      kind: "metered",
      called: true,
      meters: { results: 2 },
    });
    expect(usageOf(metered, input, answer({}, 500))).toEqual({
      kind: "metered",
      called: false,
      meters: {},
    });
  });

  test("metering invariants: bounds partition bounded/unbounded meters and usage refuses invalid quantities", () => {
    const dual = operation({
      ...search,
      usage: {
        meters: {
          rows: {
            estimate: (given) => {
              const limit = at(given.body, "rows");
              return typeof limit === "number" ? limit : null;
            },
            count: ({ response }) => {
              const rows = at(response.body, "rows");
              return typeof rows === "number" ? rows : null;
            },
          },
          tokens: {
            estimate: (given) => {
              const limit = at(given.body, "tokens");
              return typeof limit === "number" ? limit : null;
            },
            count: ({ response }) => {
              const tokens = at(response.body, "tokens");
              return typeof tokens === "number" ? tokens : null;
            },
          },
        },
      },
    });
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 0, max: 10_000 }), { nil: null }),
        fc.option(fc.integer({ min: 0, max: 10_000 }), { nil: null }),
        fc.integer({ min: 100, max: 599 }),
        (rows, tokens, status) => {
          const body: Record<string, unknown> = { query: "q" };
          if (rows !== null) body.rows = rows;
          if (tokens !== null) body.tokens = tokens;

          const bounds = boundsOf(dual, { ...input, body: body as never });
          if (rows !== null && tokens !== null) {
            expect(bounds).toEqual({
              kind: "bounded",
              meters: { rows, tokens },
            });
          } else {
            const expectedUnbounded = [
              ...(rows === null ? ["rows"] : []),
              ...(tokens === null ? ["tokens"] : []),
            ];
            expect(bounds).toEqual({
              kind: "unbounded",
              meters: expectedUnbounded,
            });
          }

          const usage = usageOf(dual, input, answer(body, status));
          expect(usage).toEqual({
            kind: "metered",
            called: status >= 200 && status < 300,
            meters: {
              ...(rows === null ? {} : { rows }),
              ...(tokens === null ? {} : { tokens }),
            },
          });
        },
      ),
    );
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -10_000, max: -1 }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
        ),
        (bad) => {
          expect(() =>
            boundsOf(dual, {
              ...input,
              body: { query: "q", rows: bad } as never,
            }),
          ).toThrow(DefinitionError);
          expect(() =>
            usageOf(dual, input, answer({ rows: bad }, 200)),
          ).toThrow(DefinitionError);
        },
      ),
    );
  });

  test("paging invariants: nextRequest preserves untouched inputs while advancing cursors, and rejects invalid pages", () => {
    const pagedOp: OperationDefinition = {
      ...search,
      input: {
        type: "object",
        properties: {
          path: {
            type: "object",
            properties: { customerId: { type: "string", minLength: 1 } },
            required: ["customerId"],
            additionalProperties: false,
          },
          query: {
            type: "object",
            properties: {
              cursor: { type: "string", minLength: 1, maxLength: 32 },
            },
          },
          body: {
            type: "object",
            properties: { query: { type: "string", minLength: 1 } },
            required: ["query"],
          },
        },
        required: ["path", "body"],
        additionalProperties: false,
      },
      pagination: {
        next: ({ response }) => {
          const cursor = at(response.body, "next_cursor");
          return typeof cursor === "string" ? { query: { cursor } } : null;
        },
      },
    };
    const catalog = defineCatalog([{ ...provider, operations: [pagedOp] }]);
    const compiled = catalog.providers[0]?.operations[0];
    if (compiled === undefined) throw new Error("Missing compiled operation");

    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z0-9]{1,12}$/),
        fc.stringMatching(/^[a-z0-9]{1,16}$/),
        fc.option(fc.stringMatching(/^[A-Za-z0-9_-]{1,24}$/), { nil: null }),
        (customerId, query, cursor) => {
          const pageInput: Input = {
            path: { customerId },
            query: {},
            headers: {},
            body: { query },
          };
          const req = nextRequest(
            catalog,
            compiled,
            pageInput,
            answer(cursor === null ? {} : { next_cursor: cursor }),
          );
          if (cursor === null) {
            expect(req).toBeNull();
          } else {
            expect(req?.url).toBe(
              `https://api.example.test/v1/customers/${customerId}/search?cursor=${encodeURIComponent(cursor)}`,
            );
            expect(req?.body).toEqual({ query });
          }
        },
      ),
    );
    expect(() =>
      nextRequest(catalog, compiled, input, answer({ next_cursor: "" })),
    ).toThrow(DefinitionError);
  });
});
