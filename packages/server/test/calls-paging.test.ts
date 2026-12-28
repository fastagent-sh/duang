import { compileCapability, compileProvider } from "@duang-ai/engine/compile";
import {
  at,
  type CapabilityDefinition,
  type OperationDefinition,
} from "@duang-ai/engine/definition";
import { expect, test } from "vitest";
import { Harness, useHarness } from "./support/harness";
import { supplier } from "./support/serper";
import { json, makeKey, startTeam } from "./support/teams";

const harness = useHarness();

// A list that two providers serve: one gives it a page at a time, by an `after` token, and one
// gives only the first page and says nothing of more.
const LISTED: CapabilityDefinition = {
  name: "pages.list",
  meta: {
    title: "List pages",
    topics: ["web"],
    subject: "web",
    summary: "Pages of a site.",
    description: "Pages of a site.",
  },
  input: {
    type: "object",
    properties: { site: { type: "string", minLength: 1 } },
    required: ["site"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { pages: { type: "array" } },
    required: ["pages"],
  },
  examples: [{ input: { site: "example.com" } }],
};

const lists = (name: string, paged: boolean): OperationDefinition => ({
  name,
  meta: { summary: "Pages.", description: "Pages of a site." },
  effect: "read",
  capability: {
    name: "pages.list",
    input: (asked) => ({ query: { site: asked.site } }),
    output: ({ response }) => ({ pages: at(response.body, "pages") }),
  },
  noResult: { when: ({ response }) => response.status === 404 },
  ...(paged
    ? {
        pagination: {
          next: ({ input, response }) => {
            const after = at(response.body, "after");
            return typeof after === "string"
              ? { query: { ...input.query, after } }
              : null;
          },
        },
      }
    : {}),
  input: {
    type: "object",
    properties: {
      query: {
        type: "object",
        properties: { site: { type: "string" }, after: { type: "string" } },
        required: ["site"],
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
  request: { method: "GET", path: "/pages" },
});

const providers = [
  compileProvider({
    name: "paged",
    hosts: ["https://paged.example.test"],
    anonymous: true,
    operations: [lists("pages", true)],
  }),
  compileProvider({
    name: "plain",
    hosts: ["https://plain.example.test"],
    anonymous: true,
    operations: [lists("pages", false)],
  }),
];

async function setup() {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  // The paged provider has three pages, by their tokens; the last has none.
  const { given, upstream } = supplier(() => {
    const url = new URL(given.seen.at(-1)?.url ?? "https://none.invalid");
    const after = url.searchParams.get("after");
    return Response.json(
      after === null
        ? { pages: ["a", "b"], after: "t2" }
        : after === "t2"
          ? { pages: ["c", "d"] }
          : { pages: [] },
    );
  });
  const h = new Harness(h0.databaseURL, {
    fetch: upstream,
    catalog: { providers, capabilities: [compileCapability(LISTED)] },
  });
  const call = (body: Record<string, unknown>) =>
    h.post(
      "/v1/calls",
      { capability: "pages.list", ...body },
      {
        authorization: `Bearer ${key}`,
      },
    );
  return { given, call };
}

const ASKED = {
  input: { site: "example.com" },
  routing: { providers: ["paged"] },
};

test("a page after the first is asked of the provider that gave the one before, with its token", async () => {
  const { given, call } = await setup();
  const first = await json<{ output: unknown; next_cursor: string }>(
    await call(ASKED),
  );
  expect(first.output).toEqual({ pages: ["a", "b"] });
  expect(typeof first.next_cursor).toBe("string");

  const second = await json<{ output: unknown; next_cursor: unknown }>(
    await call({ ...ASKED, cursor: first.next_cursor }),
  );
  expect(second.output).toEqual({ pages: ["c", "d"] });
  expect(new URL(given.seen[1]?.url ?? "").searchParams.get("after")).toBe(
    "t2",
  );
  // The provider gave no token with the last page: there is no page after it.
  expect(second.next_cursor).toBeNull();
});

test("a cursor is of one question, and a page of another is not sent", async () => {
  const { given, call } = await setup();
  const first = await json<{ next_cursor: string }>(await call(ASKED));
  const sent = given.seen.length;
  for (const body of [
    { ...ASKED, input: { site: "other.example" }, cursor: first.next_cursor },
    { ...ASKED, cursor: "t2" },
    { ...ASKED, cursor: "dc1.not-a-cursor" },
  ]) {
    const refused = await call(body);
    expect(refused.status).toBe(422);
    expect(await json(refused)).toMatchObject({
      error: { code: "invalid_input", fields: [{ at: "/cursor" }] },
    });
  }
  expect(given.seen).toHaveLength(sent);
});

test("a cursor is the provider's that gave it, whatever the call says of routing", async () => {
  const { given, call } = await setup();
  const first = await json<{ next_cursor: string }>(await call(ASKED));
  await call({
    input: { site: "example.com" },
    routing: { providers: ["plain"] },
    cursor: first.next_cursor,
  });
  expect(new URL(given.seen[1]?.url ?? "").hostname).toBe("paged.example.test");
});

test("a provider that does not page says nothing of a page after", async () => {
  const { call } = await setup();
  const result = await json<Record<string, unknown>>(
    await call({
      input: { site: "example.com" },
      routing: { providers: ["plain"] },
    }),
  );
  expect(result.state).toBe("succeeded");
  expect("next_cursor" in result).toBe(false);
});
