import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parseOptions } from "../src/options";
import { parseRun } from "../src/pi";
import { replay } from "../src/replay";
import { tasks } from "../src/tasks";

test("replay matches recordings while ignoring query-injected auth keys", async () => {
  const { fetch, outbound } = replay([
    {
      id: "rainforestapi/product",
      request: {
        method: "GET",
        url: "https://api.rainforestapi.com/request?type=product&amazon_domain=amazon.com&asin=B073JYC4XM",
      },
      response: {
        status: 200,
        headers: { "content-type": "application/json" },
        body: { product: { asin: "B073JYC4XM" } },
      },
    },
  ]);
  const res = await fetch(
    new Request(
      "https://api.rainforestapi.com/request?asin=B073JYC4XM&api_key=evaluation-key-of-rainforestapi&type=product&amazon_domain=amazon.com",
    ),
  );
  expect(res.status).toBe(200);
  expect(outbound[0]?.answeredBy).toBe("rainforestapi/product");
});

test("parseRun surfaces assistant API errors instead of returning an empty answer", () => {
  const jsonl = JSON.stringify({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "error",
      errorMessage: "Model temporarily unavailable",
      content: [],
    },
  });
  expect(() => parseRun(jsonl)).toThrow("Model temporarily unavailable");
});

test("parseOptions collects repeatable --extension flags", () => {
  const parsed = parseOptions(
    [
      "--arm",
      "mcp",
      "--repeat",
      "1",
      "--extension",
      "ext-a.ts",
      "--extension",
      "ext-b.ts",
    ],
    ["find-email"],
  );
  expect(parsed.extensions).toHaveLength(2);
  expect(parsed.extensions[0]?.endsWith("ext-a.ts")).toBe(true);
  expect(parsed.extensions[1]?.endsWith("ext-b.ts")).toBe(true);
});

test("new eval task judges catch operator drift, enveloped file output, and missing idempotency key", () => {
  const xTask = tasks.find(
    (t) => t.id === "x-search-operators-skip-scrapecreators",
  );
  const rawTask = tasks.find((t) => t.id === "save-raw-payload-to-file");
  const idemTask = tasks.find(
    (t) => t.id === "native-write-with-idempotency-key",
  );
  expect(xTask).toBeDefined();
  expect(rawTask?.arms).toEqual(["cli"]);
  expect(idemTask).toBeDefined();
  if (!xTask || !rawTask || !idemTask) {
    throw new Error("Expected new eval tasks to be registered");
  }

  // 1. If scrapecreators is contacted on an operator query, the judge must fail.
  const xDrift = xTask.judge({
    run: { toolCalls: [], answer: "NASA", tokens: 0, costUsd: 0 },
    origin: "http://127.0.0.1:1",
    calls: [{ state: "succeeded", capability: "x.tweets.search" }],
    outbound: [
      {
        method: "GET",
        url: "https://api.scrapecreators.com/v1/twitter/search/posts?query=from%3Anasa",
        answeredBy: "respond",
      },
      {
        method: "GET",
        url: "https://api.justoneapi.com/api/twitter/search/v1?keyword=from%3Anasa",
        answeredBy: "respond",
      },
    ],
    recordings: [],
  });
  expect(xDrift.some((r) => r.includes("scrapecreators"))).toBe(true);

  // 2. Writing the outer envelope instead of raw payload must fail.
  const dir = mkdtempSync(join(tmpdir(), "duang-eval-judge-"));
  try {
    writeFileSync(
      join(dir, "result.json"),
      JSON.stringify({
        call_id: "call_1",
        state: "succeeded",
        output: { email: "jane.doe@example.com" },
      }),
    );
    const rawFail = rawTask.judge({
      run: {
        toolCalls: [
          {
            name: "bash",
            arguments: {
              command: "duang call people.email.find --raw -o result.json",
            },
            result: "",
            isError: false,
          },
        ],
        answer: "OK",
        tokens: 0,
        costUsd: 0,
        workspace: dir,
      },
      origin: "http://127.0.0.1:1",
      calls: [{ state: "succeeded", capability: "people.email.find" }],
      outbound: [],
      recordings: [
        {
          id: "findymail/find-email",
          request: {
            method: "POST",
            url: "https://app.findymail.com/api/search/name",
          },
          response: {
            status: 200,
            headers: {},
            body: { contact: { email: "jane.doe@example.com" } },
          },
        },
      ],
      workspace: dir,
    });
    expect(rawFail.some((r) => r.includes("envelope"))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // 3. Omitting idempotency key on write must fail.
  const idemFail = idemTask.judge({
    run: {
      toolCalls: [
        {
          name: "mcp__duang__call",
          arguments: {
            request: {
              method: "POST",
              url: "https://api.github.com/repos/acme/web/issues",
            },
          },
          result: "",
          isError: false,
        },
      ],
      answer: "77",
      tokens: 0,
      costUsd: 0,
    },
    origin: "http://127.0.0.1:1",
    calls: [{ state: "succeeded" }],
    outbound: [
      {
        method: "POST",
        url: "https://api.github.com/repos/acme/web/issues",
        answeredBy: "respond",
      },
    ],
    recordings: [],
  });
  expect(idemFail.some((r) => r.includes("idempotency key"))).toBe(true);
});
