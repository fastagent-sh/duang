import { describe, expect, test } from "vitest";
import { compileCapability, compileProvider } from "../compile/compile";
import {
  at,
  type CapabilityDefinition,
  Catalog,
  Declined,
  decline,
  type OperationDefinition,
  type ProviderDefinition,
} from "../definition/definition";
import {
  capabilityOutputProblems,
  checkCapabilityInput,
  operationInputOf,
  verifyCapabilities,
} from "./capability";

const meta = { summary: "A summary.", description: "A description." };

const FIND: CapabilityDefinition = {
  name: "people.email.find",
  meta: {
    ...meta,
    title: "Find a work email",
    topics: ["gtm"],
    subject: "people",
  },
  input: {
    type: "object",
    properties: {
      full_name: { type: "string", minLength: 1 },
      domain: { type: "string", minLength: 1 },
    },
    required: ["full_name", "domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { email: { type: "string" }, score: { type: "integer" } },
    required: ["email"],
  },
  examples: [{ input: { full_name: "Jane Doe", domain: "reddit.com" } }],
};

const provider = (
  ...operations: OperationDefinition[]
): ProviderDefinition => ({
  name: "finder",
  hosts: ["https://api.finder.example.test"],
  operations,
});

describe("using a capability", () => {
  const asked = { full_name: "Jane Doe", domain: "reddit.com" };

  test("checks what is asked, and what is given", () => {
    const found = compileCapability(FIND);
    expect(checkCapabilityInput(found, asked)).toEqual({
      kind: "valid",
      input: asked,
    });
    for (const bad of [
      {},
      { full_name: "A B" },
      { ...asked, extra: 1 },
      "x",
      null,
      [],
    ])
      expect(checkCapabilityInput(found, bad).kind, JSON.stringify(bad)).toBe(
        "invalid_input",
      );
    expect(
      capabilityOutputProblems(found, { email: "a@reddit.example" }),
    ).toEqual([]);
    expect(capabilityOutputProblems(found, { score: 1 })).not.toEqual([]);
    expect(capabilityOutputProblems(found, { email: 5 })).not.toEqual([]);
  });
});

describe("an operation that declines a question", () => {
  // Two operations, each of which has one of the two chains the capability's examples ask about.
  const WALLET: CapabilityDefinition = {
    name: "crypto.wallet.balances",
    meta: {
      ...meta,
      title: "List a wallet's tokens",
      topics: ["crypto"],
      subject: "crypto",
    },
    input: {
      type: "object",
      properties: {
        address: { type: "string", minLength: 1 },
        chain: { enum: ["ethereum", "solana"] },
      },
      required: ["address", "chain"],
      additionalProperties: false,
    },
    output: {
      type: "object",
      properties: { tokens: { type: "array" } },
      required: ["tokens"],
    },
    examples: [
      { input: { address: "0xabc", chain: "ethereum" } },
      { input: { address: "So1", chain: "solana" } },
    ],
  };
  const only = (chain: string): OperationDefinition => ({
    name: `${chain}-balances`,
    meta,
    effect: "read",
    capability: {
      name: "crypto.wallet.balances",
      input: (asked) =>
        asked.chain === chain
          ? { query: { address: asked.address } }
          : decline(`has ${chain} only`, "chain"),
      output: ({ response }) => ({ tokens: at(response.body, "tokens") }),
    },
    noResult: { when: ({ response }) => response.status === 404 },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: { address: { type: "string" } },
          required: ["address"],
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    request: { method: "GET", path: `/${chain}/balances` },
  });
  const loaded = (...operations: OperationDefinition[]) =>
    Catalog.load(
      [compileProvider(provider(...operations))],
      [compileCapability(WALLET)],
    );

  test("is asked only what it answers, and the examples are answered between them", () => {
    const catalog = loaded(only("ethereum"), only("solana"));
    expect(() => verifyCapabilities(catalog)).not.toThrow();
    const [ethereum, solana] = catalog.serving("crypto.wallet.balances");
    if (ethereum === undefined || solana === undefined)
      throw new Error("no operation");
    const asked = { address: "0xabc", chain: "ethereum" };
    expect(operationInputOf(ethereum, asked)).toEqual({
      query: { address: "0xabc" },
    });
    const refused = operationInputOf(solana, asked);
    expect(refused).toBeInstanceOf(Declined);
    expect(refused).toMatchObject({
      problem: "has solana only",
      field: "chain",
    });
  });
});

describe("an asynchronous operation serving a capability", () => {
  const pollOp: OperationDefinition = {
    name: "task-status",
    meta,
    effect: "read",
    usage: { meters: {} },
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
    request: { method: "GET", path: "/tasks/{id}" },
  };

  const resultOp: OperationDefinition = {
    name: "task-result",
    meta,
    effect: "read",
    usage: {
      meters: {
        records: {
          estimate: () => 1,
          count: ({ response }) => (response.status === 200 ? 1 : 0),
        },
      },
    },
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
    request: { method: "GET", path: "/tasks/{id}/result" },
  };

  const asyncFind: OperationDefinition = {
    name: "find-email-async",
    meta,
    effect: "read",
    noResult: { when: ({ response }) => response.status === 404 },
    async: {
      task: ({ response }) => at(response.body, "task_id") as string,
      poll: {
        operation: "task-status",
        input: ({ task }) => ({ path: { id: task } }),
      },
      state: ({ response }) => at(response.body, "status") as string,
      succeeded: ["ready"],
      failed: ["failed"],
      result: {
        operation: "task-result",
        input: ({ task }) => ({ path: { id: task } }),
      },
      interval: 5,
    },
    capability: {
      name: "people.email.find",
      input: (asked) => ({
        body: { full_name: asked.full_name, domain: asked.domain },
      }),
      output: ({ response }) => ({ email: at(response.body, "email") }),
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            full_name: { type: "string" },
            domain: { type: "string" },
          },
          required: ["full_name", "domain"],
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/emails/find" },
  };

  test("compiles and passes capability verification with free poll and metered result", () => {
    const compiled = compileProvider(provider(asyncFind, pollOp, resultOp));
    const catalog = Catalog.load([compiled], [compileCapability(FIND)]);
    expect(() => verifyCapabilities(catalog)).not.toThrow();
    expect(catalog.serving("people.email.find")).toHaveLength(1);
  });

  test("still refuses write operations, missing noResult, and metered poll operations", () => {
    expect(() =>
      compileProvider(
        provider({ ...asyncFind, effect: "write" }, pollOp, resultOp),
      ),
    ).toThrow(/only reads/);
    const { noResult: _, ...withoutNoResult } = asyncFind;
    expect(() =>
      compileProvider(provider(withoutNoResult, pollOp, resultOp)),
    ).toThrow(/finding nothing/);
    expect(() =>
      compileProvider(
        provider(
          asyncFind,
          {
            ...pollOp,
            usage: {
              meters: {
                calls: { estimate: () => 1, count: () => 1 },
              },
            },
          },
          resultOp,
        ),
      ),
    ).toThrow(/poll must be an unmetered or free synchronous read/);
  });
});
