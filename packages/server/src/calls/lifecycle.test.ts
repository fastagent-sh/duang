import { compileCapability, compileProvider } from "@duang-ai/engine/compile";
import {
  at,
  type CapabilityDefinition,
  Catalog,
  type Json,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { CallIdSchema } from "@duang-ai/engine/ids";
import { MicroUsdSchema, ZERO_MICRO_USD } from "@duang-ai/engine/money";
import { describe, expect, it } from "@effect/vitest";
import { Clock, Duration, Effect, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";
import { ConnectionSet } from "../connections/connection";
import { DEFAULT_TIMEOUT_MS, type SendResult } from "../credentials/service";
import { discover } from "../discovery/discover";
import { inspect } from "../discovery/inspect";
import {
  findOperation,
  findProvider,
  listProviders,
} from "../discovery/providers";
import { catalogDirectory } from "../providers/catalog";
import { Call } from "./call";
import { EXECUTION_MS, RETENTION_MS } from "./call-snapshot";
import { CallConflict, type CallStore } from "./call-store";
import {
  ASYNC_POLL_TIMEOUT_MS,
  advancePendingCall,
} from "./execution/async-task";
import {
  ASYNC_SUBMIT_TIMEOUT_MS,
  executeCapabilityCallEffect,
  FALLBACK_ATTEMPT_TIMEOUT_MS,
} from "./execution/capability";
import type { ExecutionServices } from "./execution/contract";
import { dryRunNativeCall } from "./execution/dry-run";
import { runAttemptEffect } from "./execution/lifecycle";
import { executeNativeCall } from "./execution/native";
import { CallStoreLive, ResultStoreLive } from "./ports";
import type { Procurement } from "./procurement";
import { endedIfOverdueEffect, resultOfEffect } from "./read";
import type { ResultContent } from "./result";
import type { ResultStore } from "./result-store";
import { serializeCall, serializeSummary } from "./serialize";
import { summaryOf } from "./summary";

const callId = Schema.decodeSync(CallIdSchema);
const usd = Schema.decodeSync(MicroUsdSchema);

function newCall(at: number, id: `call_${string}` = "call_lifecycle"): Call {
  return Call.receive(
    {
      id: callId(id),
      teamId: "team-a",
      keyId: "key-a",
      surface: "api",
      target: {
        kind: "request",
        method: "GET",
        url: "https://api.example.test/v1/search",
        operation: "GET api.example.test/v1/search",
      },
      maxCost: usd(100_000),
    },
    at,
  );
}

const FAKE_TX = Symbol("fake_tx");

function memoryCallStore(initial: readonly Call[] = []): {
  readonly store: CallStore<typeof FAKE_TX>;
  readonly saved: Map<string, Call>;
} {
  const saved = new Map<string, Call>(initial.map((c) => [c.id, c]));
  const store: CallStore<typeof FAKE_TX> = {
    async create(call) {
      saved.set(call.id, call);
      return { kind: "created" };
    },
    async list() {
      return [...saved.values()];
    },
    async load(_teamId, id) {
      return saved.get(id);
    },
    async save(call, previous, options) {
      const current = saved.get(call.id);
      if (current !== undefined && current.revision !== previous.revision)
        throw new CallConflict();
      const afterCommit: (() => void | Promise<void>)[] = [];
      if (options?.inTransaction !== undefined) {
        await options.inTransaction(FAKE_TX, (fn) => {
          afterCommit.push(fn);
        });
      }
      saved.set(call.id, call);
      for (const fn of afterCommit) await fn();
    },
  };
  return { store, saved };
}

describe("deterministic call lifecycles with TestClock and Effect Layers", () => {
  it.effect(
    "marks a running call overdue strictly once EXECUTION_MS has elapsed",
    () =>
      Effect.gen(function* () {
        const start = yield* Clock.currentTimeMillis;
        const call = newCall(start, "call_overdue").beginAttempt(
          {
            provider: "example",
            operation: "GET api.example.test/v1/search",
            credential: { kind: "anonymous" },
            hold: ZERO_MICRO_USD,
          },
          start,
        );
        const mem = memoryCallStore([call]);
        const layer = CallStoreLive(mem.store);

        yield* TestClock.adjust(Duration.millis(EXECUTION_MS - 1));
        const before = yield* endedIfOverdueEffect(call).pipe(
          Effect.provide(layer),
        );
        expect(before?.running).toBe(true);

        yield* TestClock.adjust(Duration.millis(1));
        const after = yield* endedIfOverdueEffect(call).pipe(
          Effect.provide(layer),
        );
        expect(after?.running).toBe(false);
        expect(after?.status).toMatchObject({
          kind: "failed",
          error: { code: "outcome_unknown" },
        });
      }),
  );

  it.effect(
    "retains call content until RETENTION_MS and expires it deterministically",
    () =>
      Effect.gen(function* () {
        const start = yield* Clock.currentTimeMillis;
        const finished = newCall(start, "call_retain")
          .beginAttempt(
            {
              provider: "example",
              operation: "GET api.example.test/v1/search",
              credential: { kind: "anonymous" },
              hold: ZERO_MICRO_USD,
            },
            start,
          )
          .endAttempt({ outcome: { kind: "succeeded" } }, start + 1)
          .finish({ kind: "succeeded" }, start + 1);
        const storedContent: ResultContent = {
          http: { status: 200, headers: {} },
          data: { ok: true },
        };
        let reads = 0;
        const results: ResultStore = {
          async put() {},
          async get() {
            reads += 1;
            return storedContent;
          },
        };
        const layer = ResultStoreLive(results);

        yield* TestClock.adjust(Duration.millis(RETENTION_MS));
        const kept = yield* resultOfEffect(finished).pipe(
          Effect.provide(layer),
        );
        expect(kept.state).toBe("succeeded");
        expect(
          kept.state === "succeeded" && !kept.resultExpired && kept.data,
        ).toEqual({
          ok: true,
        });
        expect(reads).toBe(1);

        yield* TestClock.adjust(Duration.millis(1));
        const expired = yield* resultOfEffect(finished).pipe(
          Effect.provide(layer),
        );
        expect(expired.state).toBe("succeeded");
        expect(expired.state === "succeeded" && expired.resultExpired).toBe(
          true,
        );
        // Expired calls never read from ResultStore again.
        expect(reads).toBe(1);
      }),
  );

  it.effect(
    "settles procurement inside CallStore.save transaction and abandons on settlement rollback",
    () =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const settled: Array<{
          readonly held: number;
          readonly charged: number;
          readonly tx: typeof FAKE_TX | undefined;
        }> = [];
        const committed: string[] = [];
        let failSettle = false;
        const procurement: Pick<
          Procurement<typeof FAKE_TX>,
          "settle" | "balance"
        > = {
          async settle({ callId: settledCallId, held, charged }, options) {
            options?.onCommitted?.(() => {
              committed.push(settledCallId);
            });
            if (failSettle) throw new Error("wallet_refused");
            settled.push({ held, charged, tx: options?.tx });
          },
          async balance() {
            return usd(50_000);
          },
        };

        const callOk = newCall(now, "call_tx_ok");
        const mem = memoryCallStore([callOk]);
        const services = {
          calls: mem.store,
          procurement: procurement as Procurement<typeof FAKE_TX>,
          results: {
            async put() {},
            async get() {
              return undefined;
            },
          },
          failed: () => {},
          now: () => now,
        } as unknown as ExecutionServices<typeof FAKE_TX>;

        const ok = yield* runAttemptEffect(
          services,
          callOk,
          {
            teamId: "team-a",
            provider: "example",
            operation: "GET api.example.test/v1/search",
            sending: { kind: "duang", hold: usd(10_000) },
          },
          (attempt) =>
            Effect.tryPromise(async () => {
              const ended = attempt.end({ kind: "succeeded" });
              return attempt.settle(ended, { kind: "succeeded" });
            }),
        );
        expect(ok.state).toBe("succeeded");
        expect(settled).toEqual([{ held: 10_000, charged: 0, tx: FAKE_TX }]);
        expect(committed).toEqual([callId("call_tx_ok")]);

        // When settlement fails inside the transaction, the call is not saved as succeeded and
        // runAttemptEffect abandons it as outcome_unknown so the hold remains open.
        failSettle = true;
        const callFail = newCall(now, "call_tx_fail");
        mem.saved.set(callFail.id, callFail);
        const exit = yield* Effect.exit(
          runAttemptEffect(
            services,
            callFail,
            {
              teamId: "team-a",
              provider: "example",
              operation: "GET api.example.test/v1/search",
              sending: { kind: "duang", hold: usd(10_000) },
            },
            (attempt) =>
              Effect.tryPromise(async () => {
                const ended = attempt.end({ kind: "succeeded" });
                return attempt.settle(ended, { kind: "succeeded" });
              }),
          ),
        );
        expect(exit._tag).toBe("Failure");
        const afterFail = mem.saved.get(callId("call_tx_fail"));
        expect(afterFail?.status).toMatchObject({
          kind: "failed",
          error: { code: "outcome_unknown" },
        });
        expect(afterFail?.attempts[0]?.settlement).toEqual({
          kind: "unresolved",
        });
        expect(committed).toEqual([callId("call_tx_ok")]);
      }),
  );

  it.effect(
    "Effect.acquireUseRelease abandons an unconcluded attempt on failure or interruption, and never overwrites a concluded attempt",
    () =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const call = newCall(now, "call_scoped");
        const mem = memoryCallStore([call]);
        const services = {
          calls: mem.store,
          results: {
            async put() {},
            async get() {
              return undefined;
            },
          },
          now: () => now,
        } as unknown as ExecutionServices;

        // Failure before conclude -> release records attempt as unknown and settles hold to zero.
        const exit = yield* Effect.exit(
          runAttemptEffect(
            services,
            call,
            {
              teamId: "team-a",
              provider: "example",
              operation: "GET api.example.test/v1/search",
              sending: { kind: "duang", hold: usd(5_000) },
            },
            () => Effect.fail(new CallConflict()),
          ),
        );
        expect(exit._tag).toBe("Failure");
        const afterFail = mem.saved.get(callId("call_scoped"));
        expect(afterFail?.running).toBe(false);
        expect(afterFail?.status).toMatchObject({
          kind: "failed",
          error: { code: "outcome_unknown" },
        });
        expect(afterFail?.attempts).toHaveLength(1);
        expect(afterFail?.attempts[0]?.end?.outcome).toEqual({
          kind: "unknown",
        });
        expect(afterFail?.attempts[0]?.settlement).toEqual({
          kind: "settled",
          teamCharge: 0,
          refund: 5_000,
        });

        // Persisted settlement followed by a later error (e.g. results.put) must not be overwritten.
        const callOk = newCall(now, "call_settled_once");
        mem.saved.set(callOk.id, callOk);
        const failingResultsServices = {
          ...services,
          results: {
            async put() {
              throw new Error("disk full");
            },
            async get() {
              return undefined;
            },
          },
        } as unknown as ExecutionServices;
        const postPersistExit = yield* Effect.exit(
          runAttemptEffect(
            failingResultsServices,
            callOk,
            {
              teamId: "team-a",
              provider: "example",
              operation: "GET api.example.test/v1/search",
              sending: { kind: "anonymous" },
            },
            (attempt) =>
              Effect.tryPromise(async () => {
                const ended = attempt.end({ kind: "succeeded" });
                return attempt.settle(
                  ended,
                  { kind: "succeeded" },
                  { http: { status: 200, headers: {} }, data: { ok: true } },
                );
              }),
          ),
        );
        expect(postPersistExit._tag).toBe("Failure");
        const afterOk = mem.saved.get(callId("call_settled_once"));
        expect(afterOk?.running).toBe(false);
        expect(afterOk?.status).toEqual({ kind: "succeeded" });
        expect(afterOk?.attempts[0]?.end?.outcome).toEqual({
          kind: "succeeded",
        });

        // Interruption before conclude -> release ends attempt as unknown and finishes call.
        const call2 = newCall(now, "call_interrupted");
        mem.saved.set(call2.id, call2);
        const fiber = yield* Effect.forkChild(
          runAttemptEffect(
            services,
            call2,
            {
              teamId: "team-a",
              provider: "example",
              operation: "GET api.example.test/v1/search",
              sending: { kind: "anonymous" },
            },
            () => Effect.never,
          ),
        );
        yield* Effect.yieldNow;
        yield* Fiber.interrupt(fiber);
        const afterInterrupt = mem.saved.get(callId("call_interrupted"));
        expect(afterInterrupt?.running).toBe(false);
        expect(afterInterrupt?.status).toMatchObject({
          kind: "failed",
          error: { code: "outcome_unknown" },
        });
        expect(afterInterrupt?.attempts).toHaveLength(1);
        expect(afterInterrupt?.attempts[0]?.end?.outcome).toEqual({
          kind: "unknown",
        });
      }),
  );
});

describe("asynchronous capability execution and fallback with TestClock", () => {
  const META = { summary: "Summary.", description: "Description." };
  const REVIEWS_CAP: CapabilityDefinition = {
    name: "amazon.product.reviews",
    meta: {
      ...META,
      title: "List Amazon product reviews",
      topics: ["ecommerce"],
      subject: "amazon",
    },
    input: {
      type: "object",
      properties: { asin: { type: "string", minLength: 1 } },
      required: ["asin"],
      additionalProperties: false,
    },
    output: {
      type: "object",
      properties: {
        reviews: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              text: { type: "string" },
            },
            required: ["id", "text"],
          },
        },
      },
      required: ["reviews"],
    },
    examples: [{ input: { asin: "B073JYC4XM" } }],
  };

  const ASYNC_PROVIDER: ProviderDefinition = {
    name: "async-scraper",
    hosts: ["https://async.example.test"],
    auth: {
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [
      {
        name: "scrape-reviews",
        meta: META,
        effect: "read",
        usage: {
          meters: {
            records: {
              estimate: () => 5,
              count: ({ response }) =>
                response.status === 200 && Array.isArray(response.body)
                  ? response.body.length
                  : 0,
            },
          },
        },
        noResult: {
          when: ({ response }) =>
            response.status === 200 &&
            Array.isArray(response.body) &&
            response.body.length === 0,
        },
        async: {
          task: ({ response }) => {
            const id = at(response.body, "snapshot_id");
            return typeof id === "string" ? id : null;
          },
          poll: {
            operation: "scrape-progress",
            input: ({ task }) => ({ path: { snapshot_id: task } }),
          },
          state: ({ response }) => {
            const status = at(response.body, "status");
            return typeof status === "string" ? status : null;
          },
          succeeded: ["ready"],
          failed: ["failed"],
          result: {
            operation: "download-snapshot",
            input: ({ task }) => ({ path: { snapshot_id: task } }),
          },
          interval: 10,
        },
        capability: {
          name: "amazon.product.reviews",
          input: (asked) => ({ body: { asin: asked.asin } }),
          output: ({ response }) => ({
            reviews: Array.isArray(response.body) ? response.body : [],
          }),
        },
        input: {
          type: "object",
          properties: {
            body: {
              type: "object",
              properties: { asin: { type: "string" } },
              required: ["asin"],
            },
          },
          required: ["body"],
          additionalProperties: false,
        },
        request: { method: "POST", path: "/scrape" },
      },
      {
        name: "scrape-progress",
        meta: META,
        effect: "read",
        usage: { meters: {} },
        input: {
          type: "object",
          properties: {
            path: {
              type: "object",
              properties: { snapshot_id: { type: "string" } },
              required: ["snapshot_id"],
              additionalProperties: false,
            },
          },
          required: ["path"],
          additionalProperties: false,
        },
        request: { method: "GET", path: "/progress/{snapshot_id}" },
      },
      {
        name: "download-snapshot",
        meta: META,
        effect: "read",
        usage: {
          meters: {
            records: {
              estimate: () => 5,
              count: ({ response }) =>
                response.status === 200 && Array.isArray(response.body)
                  ? response.body.length
                  : 0,
            },
          },
        },
        input: {
          type: "object",
          properties: {
            path: {
              type: "object",
              properties: { snapshot_id: { type: "string" } },
              required: ["snapshot_id"],
              additionalProperties: false,
            },
          },
          required: ["path"],
          additionalProperties: false,
        },
        request: { method: "GET", path: "/snapshot/{snapshot_id}" },
      },
    ],
  };

  const SYNC_PROVIDER: ProviderDefinition = {
    name: "sync-reviews",
    hosts: ["https://sync.example.test"],
    auth: {
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [
      {
        name: "get-reviews",
        meta: META,
        effect: "read",
        usage: {
          meters: {
            requests: {
              estimate: () => 1,
              count: ({ response }) => (response.status === 200 ? 1 : 0),
            },
          },
        },
        noResult: {
          when: ({ response }) =>
            response.status === 200 &&
            Array.isArray(at(response.body, "reviews")) &&
            (at(response.body, "reviews") as unknown[]).length === 0,
        },
        capability: {
          name: "amazon.product.reviews",
          input: (asked) => ({ query: { asin: asked.asin } }),
          output: ({ response }) => ({
            reviews: at(response.body, "reviews"),
          }),
        },
        input: {
          type: "object",
          properties: {
            query: {
              type: "object",
              properties: { asin: { type: "string" } },
              required: ["asin"],
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
        request: { method: "GET", path: "/reviews" },
      },
    ],
  };

  const CATALOG = Catalog.load(
    [compileProvider(ASYNC_PROVIDER), compileProvider(SYNC_PROVIDER)],
    [compileCapability(REVIEWS_CAP)],
  );

  function jsonResponse(status: number, data: Json): SendResult {
    return {
      kind: "response",
      content: {
        http: { status, headers: { "content-type": "application/json" } },
        data,
      },
    };
  }

  function makeHarness(
    respond: (request: {
      readonly method: string;
      readonly url: string;
    }) => SendResult,
    options: { readonly asyncTaskTimeoutMs?: number } = {},
  ) {
    const mem = memoryCallStore();
    const storedResults = new Map<string, ResultContent>();
    const settled: Array<{
      readonly provider: string;
      readonly attempt: number;
      readonly held: number;
      readonly charged: number;
    }> = [];
    const chargedOps: string[] = [];
    const sentUrls: string[] = [];
    const sentTimeouts: {
      readonly url: string;
      readonly timeoutMs?: number;
    }[] = [];
    const attemptsMeta = new Map<number, string>();

    const procurement: Omit<Procurement<typeof FAKE_TX>, "secret"> = {
      async offers() {
        return true;
      },
      async price({ provider, bounds }) {
        if (provider === "async-scraper") {
          return usd((bounds.records ?? 5) * 2_000);
        }
        return usd(5_000);
      },
      async reserve({ attempt, callId: _id }) {
        return { kind: "held" as const, attempt };
      },
      async charge({ provider, operation, attempt, usage }) {
        attemptsMeta.set(attempt, provider);
        chargedOps.push(operation);
        if (provider === "async-scraper") {
          return usd((usage.meters.records ?? 0) * 2_000);
        }
        return usd((usage.meters.requests ?? 0) * 5_000);
      },
      async settle({ attempt, held, charged }) {
        settled.push({
          provider: attemptsMeta.get(attempt) ?? "unknown",
          attempt,
          held,
          charged,
        });
      },
      async balance() {
        return usd(900_000);
      },
    };

    const services: ExecutionServices<typeof FAKE_TX> = {
      calls: mem.store,
      results: {
        async put(_team, id, content) {
          storedResults.set(id, content);
        },
        async get(_team, id) {
          return storedResults.get(id);
        },
      },
      connections: {
        async load(teamId: string, provider: string) {
          return ConnectionSet.empty(teamId, provider);
        },
        async list() {
          return [];
        },
      } as unknown as ExecutionServices<typeof FAKE_TX>["connections"],
      catalog: CATALOG,
      async nativeProviders() {
        return CATALOG;
      },
      cursorKey: {} as CryptoKey,
      credentials: {
        async send() {
          throw new Error("unexpected team send");
        },
        async sendAnonymous() {
          throw new Error("unexpected anonymous send");
        },
        async sendWithDeploymentAccount(given) {
          sentUrls.push(`${given.request.method} ${given.request.url}`);
          sentTimeouts.push({
            url: given.request.url,
            ...(given.timeoutMs === undefined
              ? {}
              : { timeoutMs: given.timeoutMs }),
          });
          return respond({
            method: given.request.method,
            url: given.request.url,
          });
        },
      },
      procurement,
      async connectAccount() {
        return { url: "https://console.example.test/connect", expiresAt: 0 };
      },
      failed: () => {},
      ...(options.asyncTaskTimeoutMs === undefined
        ? {}
        : { asyncTaskTimeoutMs: options.asyncTaskTimeoutMs }),
    };

    return { services, mem, settled, sentUrls, sentTimeouts, chargedOps };
  }

  it.effect(
    "executes async submit -> poll -> result past EXECUTION_MS, settles deferred download usage, and stays alive while pending",
    () =>
      Effect.gen(function* () {
        let polls = 0;
        const { services, mem, settled, sentUrls, sentTimeouts, chargedOps } =
          makeHarness((req) => {
            if (req.url.endsWith("/scrape")) {
              return jsonResponse(202, { snapshot_id: "sd_1" });
            }
            if (req.url.endsWith("/progress/sd_1")) {
              polls += 1;
              return jsonResponse(200, {
                status: polls >= 10 ? "ready" : "running",
              });
            }
            if (req.url.endsWith("/snapshot/sd_1")) {
              return jsonResponse(200, [
                { id: "r1", text: "Great card" },
                { id: "r2", text: "Fast reads" },
              ]);
            }
            throw new Error(`Unexpected request: ${req.url}`);
          });

        const fiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
          }),
        );

        // Wait past EXECUTION_MS (90s): 10 polls * 10s = 100s.
        yield* TestClock.adjust(Duration.seconds(95));
        const inProgress = [...mem.saved.values()][0];
        expect(inProgress?.status.kind).toBe("pending");
        const nowAt95s = yield* Clock.currentTimeMillis;
        // Pending async call is NOT marked overdue at 95s (> EXECUTION_MS).
        expect(inProgress?.overdue(nowAt95s)).toBe(false);

        yield* TestClock.adjust(Duration.seconds(10));
        const result = yield* Fiber.join(fiber);

        expect(result.state).toBe("succeeded");
        if (result.state !== "succeeded" || "resultExpired" in result) return;
        expect(result.output).toEqual({
          reviews: [
            { id: "r1", text: "Great card" },
            { id: "r2", text: "Fast reads" },
          ],
        });
        expect(polls).toBe(10);
        // Submit and poll use 15s timeouts; terminal download uses DEFAULT_TIMEOUT_MS (45s) bounded by deadline.
        expect(sentTimeouts[0]?.timeoutMs).toBe(ASYNC_SUBMIT_TIMEOUT_MS);
        expect(sentTimeouts[1]?.timeoutMs).toBe(ASYNC_POLL_TIMEOUT_MS);
        expect(sentTimeouts.at(-1)?.timeoutMs).toBeLessThanOrEqual(
          DEFAULT_TIMEOUT_MS,
        );
        // Hold was 5 * 2000 = 10_000; 2 delivered records charged 4_000 (refund 6_000).
        expect(result.cost.charged).toBe(usd(4_000));
        expect(settled).toEqual([
          {
            provider: "async-scraper",
            attempt: 0,
            held: 10_000,
            charged: 4_000,
          },
        ]);
        expect(sentUrls.at(0)).toBe("POST https://async.example.test/scrape");
        expect(sentUrls.at(-1)).toBe(
          "GET https://async.example.test/snapshot/sd_1",
        );
        // Deferred result metering bills under the priced scrape operation, not download-snapshot.
        expect(chargedOps).toEqual([
          "POST async.example.test/scrape",
          "POST async.example.test/scrape",
        ]);
      }),
  );

  it.effect(
    "takes the synchronous fast path when a hybrid async provider answers with data directly",
    () =>
      Effect.gen(function* () {
        const { services, settled, sentUrls } = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(200, [{ id: "r_fast", text: "Instant" }]);
          }
          throw new Error(`Unexpected poll: ${req.url}`);
        });

        const result = yield* executeCapabilityCallEffect(services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { capability: "amazon.product.reviews" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["async-scraper"] },
          includeData: false,
        });

        expect(result.state).toBe("succeeded");
        if (result.state !== "succeeded" || "resultExpired" in result) return;
        expect(result.output).toEqual({
          reviews: [{ id: "r_fast", text: "Instant" }],
        });
        expect(sentUrls).toEqual(["POST https://async.example.test/scrape"]);
        expect(settled).toEqual([
          {
            provider: "async-scraper",
            attempt: 0,
            held: 10_000,
            charged: 2_000,
          },
        ]);
      }),
  );

  it.effect(
    "falls back to the next provider after async failure and after async deadline expiry with full hold refund",
    () =>
      Effect.gen(function* () {
        // Case 1: async task reports `failed` -> refund 0 charge -> fallback to sync-reviews.
        const failedHarness = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_fail" });
          }
          if (req.url.endsWith("/progress/sd_fail")) {
            return jsonResponse(200, { status: "failed" });
          }
          if (req.url.includes("/reviews")) {
            return jsonResponse(200, {
              reviews: [{ id: "sync_1", text: "From sync fallback" }],
            });
          }
          throw new Error(`Unexpected: ${req.url}`);
        });

        const failFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(failedHarness.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "fail" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper", "sync-reviews"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(10));
        const failRes = yield* Fiber.join(failFiber);
        expect(failRes.state).toBe("succeeded");
        if (failRes.state !== "succeeded") return;
        expect(failRes.servedBy.provider).toBe("sync-reviews");
        expect(failRes.attempts?.map((a) => [a.provider, a.state])).toEqual([
          ["async-scraper", "failed"],
          ["sync-reviews", "succeeded"],
        ]);
        expect(failedHarness.settled).toEqual([
          { provider: "async-scraper", attempt: 0, held: 10_000, charged: 0 },
          { provider: "sync-reviews", attempt: 1, held: 5_000, charged: 5_000 },
        ]);

        // Case 2: async task never completes past asyncTaskTimeoutMs -> expires at 0 charge -> falls back.
        const expireHarness = makeHarness(
          (req) => {
            if (req.url.endsWith("/scrape")) {
              return jsonResponse(202, { snapshot_id: "sd_slow" });
            }
            if (req.url.endsWith("/progress/sd_slow")) {
              return jsonResponse(200, { status: "running" });
            }
            if (req.url.includes("/reviews")) {
              return jsonResponse(200, {
                reviews: [{ id: "sync_2", text: "After expiry" }],
              });
            }
            throw new Error(`Unexpected: ${req.url}`);
          },
          { asyncTaskTimeoutMs: 25_000 },
        );

        const expFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(expireHarness.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "expire" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper", "sync-reviews"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(30));
        const expRes = yield* Fiber.join(expFiber);
        expect(expRes.state).toBe("succeeded");
        if (expRes.state !== "succeeded") return;
        expect(expRes.servedBy.provider).toBe("sync-reviews");
        expect(expRes.attempts?.map((a) => [a.provider, a.state])).toEqual([
          ["async-scraper", "expired"],
          ["sync-reviews", "succeeded"],
        ]);
        expect(expireHarness.settled).toEqual([
          { provider: "async-scraper", attempt: 0, held: 10_000, charged: 0 },
          { provider: "sync-reviews", attempt: 1, held: 5_000, charged: 5_000 },
        ]);

        // Case 3: sole async candidate expires -> call fails as call_expired with 0 charge.
        const soleExpire = makeHarness(
          (req) => {
            if (req.url.endsWith("/scrape")) {
              return jsonResponse(202, { snapshot_id: "sd_only" });
            }
            return jsonResponse(200, { status: "running" });
          },
          { asyncTaskTimeoutMs: 15_000 },
        );
        const soleFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(soleExpire.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "sole" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(20));
        const soleRes = yield* Fiber.join(soleFiber);
        expect(soleRes.state).toBe("failed");
        if (soleRes.state !== "failed") return;
        expect(soleRes.error.code).toBe("call_expired");
        expect(soleRes.cost.charged).toBe(usd(0));
        expect(soleExpire.settled).toEqual([
          { provider: "async-scraper", attempt: 0, held: 10_000, charged: 0 },
        ]);

        // Case 4: transient 503 during poll retries and succeeds, and empty terminal download
        // classifies as unbilled no_result (0 charge) and falls back to the next provider.
        let transientPolls = 0;
        const missHarness = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_empty" });
          }
          if (req.url.endsWith("/progress/sd_empty")) {
            transientPolls += 1;
            return transientPolls === 1
              ? jsonResponse(503, { error: "temporary outage" })
              : jsonResponse(200, { status: "ready" });
          }
          if (req.url.endsWith("/snapshot/sd_empty")) {
            return jsonResponse(200, []);
          }
          if (req.url.includes("/reviews")) {
            return jsonResponse(200, {
              reviews: [{ id: "sync_3", text: "After empty async snapshot" }],
            });
          }
          throw new Error(`Unexpected: ${req.url}`);
        });
        const missFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(missHarness.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "miss" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper", "sync-reviews"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(20));
        const missRes = yield* Fiber.join(missFiber);
        expect(transientPolls).toBe(2);
        expect(missRes.state).toBe("succeeded");
        if (missRes.state !== "succeeded") return;
        expect(missRes.servedBy.provider).toBe("sync-reviews");
        expect(missRes.attempts?.map((a) => [a.provider, a.state])).toEqual([
          ["async-scraper", "no_result"],
          ["sync-reviews", "succeeded"],
        ]);
        expect(missHarness.settled).toEqual([
          { provider: "async-scraper", attempt: 0, held: 10_000, charged: 0 },
          { provider: "sync-reviews", attempt: 1, held: 5_000, charged: 5_000 },
        ]);
      }),
  );

  it.effect(
    "prefers synchronous candidates ahead of async ones by default, and abandons a pending task on fiber interruption",
    () =>
      Effect.gen(function* () {
        // Default ordering: sync-reviews runs before async-scraper even though async-scraper is first in catalog.
        const orderHarness = makeHarness((req) => {
          if (req.url.includes("/reviews")) {
            return jsonResponse(200, {
              reviews: [{ id: "sync_first", text: "Sync ran first" }],
            });
          }
          throw new Error(`Async should not have been called: ${req.url}`);
        });

        const orderRes = yield* executeCapabilityCallEffect(
          orderHarness.services,
          {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "order" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            includeData: false,
          },
        );
        expect(orderRes.state).toBe("succeeded");
        if (orderRes.state !== "succeeded") return;
        expect(orderRes.servedBy.provider).toBe("sync-reviews");

        // Interruption while sleeping between polls abandons the pending call as outcome_unknown.
        const interruptHarness = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_int" });
          }
          return jsonResponse(200, { status: "running" });
        });
        const fiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(interruptHarness.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "interrupt" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(5));
        const pendingBefore = [...interruptHarness.mem.saved.values()][0];
        expect(pendingBefore?.status.kind).toBe("pending");

        yield* Fiber.interrupt(fiber);
        const abandoned = [...interruptHarness.mem.saved.values()][0];
        expect(abandoned?.status).toMatchObject({
          kind: "failed",
          error: { code: "outcome_unknown" },
        });
        expect(abandoned?.attempts[0]?.settlement).toEqual({
          kind: "settled",
          teamCharge: 0,
          refund: 10_000,
        });
      }),
  );

  it.effect(
    "executes a boundary poll when asyncTaskTimeoutMs equals interval and handles slow polls under advancing clocks",
    () =>
      Effect.gen(function* () {
        // Boundary poll: timeout === interval (10s) still runs the poll at t = 10s.
        const boundary = makeHarness(
          (req) => {
            if (req.url.endsWith("/scrape")) {
              return jsonResponse(202, { snapshot_id: "sd_bound" });
            }
            if (req.url.endsWith("/progress/sd_bound")) {
              return jsonResponse(200, { status: "ready" });
            }
            return jsonResponse(200, [{ id: "r_b", text: "On boundary" }]);
          },
          { asyncTaskTimeoutMs: 10_000 },
        );
        const bFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(boundary.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "boundary" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(10));
        const bRes = yield* Fiber.join(bFiber);
        expect(bRes.state).toBe("succeeded");

        // Slow poll: an external clock jumping +15s (> 10s interval) during the poll HTTP call
        // must clamp pollAfter >= at instead of throwing "The next check cannot be in the past".
        let fakeNow = 1_000_000;
        let slowPolls = 0;
        const slow = makeHarness(
          (req) => {
            if (req.url.endsWith("/scrape")) {
              return jsonResponse(202, { snapshot_id: "sd_slow_poll" });
            }
            if (req.url.endsWith("/progress/sd_slow_poll")) {
              slowPolls += 1;
              fakeNow += 15_000;
              return jsonResponse(200, {
                status: slowPolls >= 2 ? "ready" : "running",
              });
            }
            return jsonResponse(200, [{ id: "r_s", text: "After slow poll" }]);
          },
          { asyncTaskTimeoutMs: 60_000 },
        );
        const slowServices = { ...slow.services, now: () => fakeNow };
        const sFiber = yield* Effect.forkChild(
          executeCapabilityCallEffect(slowServices, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "slow-poll" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
          }),
        );
        yield* TestClock.adjust(Duration.seconds(20));
        const sRes = yield* Fiber.join(sFiber);
        expect(sRes.state).toBe("succeeded");
        expect(slowPolls).toBe(2);
      }),
  );

  it.effect(
    "uses 25s sync timeout when fallback remains and 45s for sole/last sync candidates",
    () =>
      Effect.gen(function* () {
        // Multi-provider route: sync candidate with a fallback remaining gets FALLBACK_ATTEMPT_TIMEOUT_MS (25s).
        const multi = makeHarness(() =>
          jsonResponse(200, { reviews: [{ id: "r_1", text: "fast" }] }),
        );
        const multiRes = yield* executeCapabilityCallEffect(multi.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { capability: "amazon.product.reviews", case: "multi-timeout" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["sync-reviews", "async-scraper"] },
          includeData: false,
        });
        expect(multiRes.state).toBe("succeeded");
        expect(multi.sentTimeouts[0]?.timeoutMs).toBe(
          FALLBACK_ATTEMPT_TIMEOUT_MS,
        );

        // Single-provider route: sole sync candidate gets DEFAULT_TIMEOUT_MS (45s).
        const solo = makeHarness(() =>
          jsonResponse(200, { reviews: [{ id: "r_2", text: "solo" }] }),
        );
        const soloRes = yield* executeCapabilityCallEffect(solo.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { capability: "amazon.product.reviews", case: "solo-timeout" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["sync-reviews"] },
          includeData: false,
        });
        expect(soloRes.state).toBe("succeeded");
        expect(solo.sentTimeouts[0]?.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);

        // Procured sync candidate is skipped (no hold, no request) when SYNC_BUDGET_MS has < MIN_ATTEMPT_MS left.
        let fakeNow = 1_000_000;
        const syncProvider2: ProviderDefinition = {
          ...SYNC_PROVIDER,
          name: "sync-reviews-2",
          hosts: ["https://sync2.example.test"],
        };
        const twoSyncCatalog = Catalog.load(
          [
            compileProvider(ASYNC_PROVIDER),
            compileProvider(SYNC_PROVIDER),
            compileProvider(syncProvider2),
          ],
          [compileCapability(REVIEWS_CAP)],
        );
        const budgetHarness = makeHarness((req) => {
          if (req.url.includes("sync.example.test")) {
            // Simulate a 46s first attempt leaving 7s (< MIN_ATTEMPT_MS = 10s) of SYNC_BUDGET_MS.
            fakeNow += 46_000;
            return jsonResponse(503, { error: "unavailable" });
          }
          throw new Error(
            `Second procured candidate should have been skipped: ${req.url}`,
          );
        });
        const budgetRes = yield* executeCapabilityCallEffect(
          {
            ...budgetHarness.services,
            catalog: twoSyncCatalog,
            now: () => fakeNow,
          },
          {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { capability: "amazon.product.reviews", case: "budget-skip" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["sync-reviews", "sync-reviews-2"] },
            includeData: false,
          },
        );
        expect(budgetRes.state).toBe("failed");
        if (budgetRes.state === "failed") {
          expect(budgetRes.error.code).toBe("all_providers_failed");
        }
        expect(budgetHarness.sentUrls).toEqual([
          "GET https://sync.example.test/reviews?asin=B073JYC4XM",
        ]);
        expect(budgetHarness.settled).toEqual([
          { provider: "sync-reviews", attempt: 0, held: 5_000, charged: 0 },
        ]);
      }),
  );

  it.effect(
    "waitMs yields pending with persisted pendingTask and advancePendingCall completes once via optimistic lock",
    () =>
      Effect.gen(function* () {
        let fakeNow = 1_000_000;
        let polls = 0;
        const { services, mem, settled, sentUrls } = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_pull" });
          }
          if (req.url.endsWith("/progress/sd_pull")) {
            polls += 1;
            return jsonResponse(200, {
              status: polls >= 2 ? "ready" : "running",
            });
          }
          if (req.url.endsWith("/snapshot/sd_pull")) {
            return jsonResponse(200, [
              { id: "r_pull_1", text: "Pulled via GET" },
            ]);
          }
          throw new Error(`Unexpected request: ${req.url}`);
        });
        const pullServices = { ...services, now: () => fakeNow };

        // waitMs = 0 (--no-wait): returns pending immediately without polling, preserving pendingTask.
        const submitted = yield* executeCapabilityCallEffect(pullServices, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { capability: "amazon.product.reviews", case: "pull-submit" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["async-scraper"] },
          includeData: false,
          waitMs: 0,
        });
        expect(submitted.state).toBe("pending");
        expect(polls).toBe(0);
        const storedAfterSubmit = mem.saved.get(submitted.callId);
        if (storedAfterSubmit === undefined)
          throw new Error("Expected stored pending call");
        expect(storedAfterSubmit.pendingTask).toBeDefined();

        // Advancing before pollAfter does not call upstream.
        fakeNow += 5_000;
        const early = yield* Effect.tryPromise(() =>
          advancePendingCall(pullServices, storedAfterSubmit, fakeNow),
        );
        expect(early?.state).toBe("pending");
        expect(polls).toBe(0);

        // Two concurrent advances at pollAfter: optimistic lock ensures only ONE polls upstream.
        fakeNow += 5_000;
        const [raceA, raceB] = yield* Effect.tryPromise(() =>
          Promise.all([
            advancePendingCall(pullServices, storedAfterSubmit, fakeNow),
            advancePendingCall(pullServices, storedAfterSubmit, fakeNow),
          ]),
        );
        expect(raceA?.state).toBe("pending");
        expect(raceB?.state).toBe("pending");
        expect(polls).toBe(1);

        // Next advance at pollAfter finishes, settles deferred charge, and clears pendingTask.
        fakeNow += 10_000;
        const beforeFinish = mem.saved.get(submitted.callId);
        if (beforeFinish === undefined)
          throw new Error("Expected pending call before finish");
        const finished = yield* Effect.tryPromise(() =>
          advancePendingCall(pullServices, beforeFinish, fakeNow),
        );
        expect(finished?.state).toBe("succeeded");
        if (finished?.state !== "succeeded" || "resultExpired" in finished) {
          throw new Error("Expected succeeded result");
        }
        expect(finished.output).toEqual({
          reviews: [{ id: "r_pull_1", text: "Pulled via GET" }],
        });
        expect(polls).toBe(2);
        expect(settled).toEqual([
          {
            provider: "async-scraper",
            attempt: 0,
            held: 10_000,
            charged: 2_000,
          },
        ]);
        expect(mem.saved.get(submitted.callId)?.pendingTask).toBeUndefined();
        expect(sentUrls).toEqual([
          "POST https://async.example.test/scrape",
          "GET https://async.example.test/progress/sd_pull",
          "GET https://async.example.test/progress/sd_pull",
          "GET https://async.example.test/snapshot/sd_pull",
        ]);
      }),
  );

  it.effect(
    "native async calls support waitMs = 0 and advancePendingCall, and past-deadline pending calls expire with 0 charge",
    () =>
      Effect.gen(function* () {
        let fakeNow = 2_000_000;
        let polls = 0;
        const { services, mem, settled } = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_native" });
          }
          if (req.url.endsWith("/progress/sd_native")) {
            polls += 1;
            return jsonResponse(200, { status: "ready" });
          }
          if (req.url.endsWith("/snapshot/sd_native")) {
            return jsonResponse(200, [{ id: "rn_1", text: "Native async" }]);
          }
          throw new Error(`Unexpected: ${req.url}`);
        });
        const nativeServices = { ...services, now: () => fakeNow };

        const submitted = yield* Effect.tryPromise(() =>
          executeNativeCall(nativeServices, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { native: "async" },
            waitMs: 0,
            request: {
              method: "POST",
              url: "https://async.example.test/scrape",
              body: { asin: "B073JYC4XM" },
            },
          }),
        );
        expect(submitted.state).toBe("pending");
        expect(polls).toBe(0);

        fakeNow += 10_000;
        const nativePending = mem.saved.get(submitted.callId);
        if (nativePending === undefined)
          throw new Error("Expected native pending call");
        const completed = yield* Effect.tryPromise(() =>
          advancePendingCall(nativeServices, nativePending, fakeNow),
        );
        expect(completed?.state).toBe("succeeded");
        if (completed?.state !== "succeeded" || "resultExpired" in completed) {
          throw new Error("Expected succeeded native result");
        }
        expect(completed.http?.status).toBe(200);
        expect(completed.data).toEqual([{ id: "rn_1", text: "Native async" }]);
        expect(settled).toEqual([
          {
            provider: "async-scraper",
            attempt: 0,
            held: 10_000,
            charged: 2_000,
          },
        ]);
        expect(mem.saved.get(submitted.callId)?.pendingTask).toBeUndefined();

        // Past-deadline pending call expires and releases hold with 0 charge.
        const expHarness = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_exp" });
          }
          throw new Error(`Should not poll past deadline: ${req.url}`);
        });
        let expNow = 3_000_000;
        const expServices = { ...expHarness.services, now: () => expNow };
        const expSub = yield* executeCapabilityCallEffect(expServices, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { case: "expire-on-get" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["async-scraper"] },
          includeData: false,
          waitMs: 0,
        });
        expect(expSub.state).toBe("pending");
        const pendingRow = expHarness.mem.saved.get(expSub.callId);
        if (pendingRow === undefined || pendingRow.status.kind !== "pending")
          throw new Error("Expected pending");
        expNow = pendingRow.status.deadline;
        const expired = yield* Effect.tryPromise(() =>
          advancePendingCall(expServices, pendingRow, expNow),
        );
        expect(expired?.state).toBe("failed");
        if (expired?.state === "failed") {
          expect(expired.error.code).toBe("call_expired");
        }
        expect(expHarness.settled).toEqual([
          { provider: "async-scraper", attempt: 0, held: 10_000, charged: 0 },
        ]);
        expect(
          expHarness.mem.saved.get(expSub.callId)?.pendingTask,
        ).toBeUndefined();
      }),
  );

  it.effect(
    "holds a claim lease across slow downloads, skips partial waitMs sleeps, and terminates pending calls when a connection is revoked or deleted",
    () =>
      Effect.gen(function* () {
        // 1. waitMs < intervalMs (3s < 10s) yields pending immediately without sleeping or polling early.
        let pollsShort = 0;
        const shortNow = 4_000_000;
        const shortH = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_short" });
          }
          pollsShort += 1;
          return jsonResponse(200, { status: "running" });
        });
        const shortRes = yield* executeCapabilityCallEffect(
          { ...shortH.services, now: () => shortNow },
          {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { case: "wait-shorter-than-interval" },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
            waitMs: 3_000,
          },
        );
        expect(shortRes.state).toBe("pending");
        expect(pollsShort).toBe(0);
        if (shortRes.state === "pending") {
          expect(shortRes.pollAfterS).toBe(10);
        }

        // 2. Slow snapshot download (> intervalMs) holds a 60s claim lease so a second GET at t+15s cannot double-download.
        let slowNow = 5_000_000;
        let snapshotDownloads = 0;
        const downloadGate = Promise.withResolvers<void>();
        const downloadStarted = Promise.withResolvers<void>();
        const leaseH = makeHarness((req) => {
          if (req.url.endsWith("/scrape")) {
            return jsonResponse(202, { snapshot_id: "sd_lease" });
          }
          if (req.url.endsWith("/progress/sd_lease")) {
            return jsonResponse(200, { status: "ready" });
          }
          throw new Error(`Unexpected sync respond: ${req.url}`);
        });
        const leaseServices: ExecutionServices<typeof FAKE_TX> = {
          ...leaseH.services,
          now: () => slowNow,
          credentials: {
            ...leaseH.services.credentials,
            async sendWithDeploymentAccount(given) {
              if (given.request.url.endsWith("/snapshot/sd_lease")) {
                snapshotDownloads += 1;
                downloadStarted.resolve();
                await downloadGate.promise;
                return jsonResponse(200, [
                  { id: "r_l", text: "Single download" },
                ]);
              }
              return leaseH.services.credentials.sendWithDeploymentAccount(
                given,
              );
            },
          },
        };
        const leaseSub = yield* executeCapabilityCallEffect(leaseServices, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { case: "lease-download" },
          capability: "amazon.product.reviews",
          input: { asin: "B073JYC4XM" },
          routing: { providers: ["async-scraper"] },
          includeData: false,
          waitMs: 0,
        });
        const pendingForLease = leaseH.mem.saved.get(leaseSub.callId);
        if (pendingForLease === undefined) throw new Error("Expected pending");

        slowNow += 10_000;
        const firstAdvance = advancePendingCall(
          leaseServices,
          pendingForLease,
          slowNow,
        );
        yield* Effect.tryPromise(() => downloadStarted.promise);

        // 15s later (> 10s intervalMs, < 60s CLAIM_LEASE_MS): a second GET sees the claimed lease and does not download.
        slowNow += 15_000;
        const latestWhileDownloading = leaseH.mem.saved.get(leaseSub.callId);
        if (latestWhileDownloading === undefined)
          throw new Error("Expected claimed pending");
        const secondAdvance = yield* Effect.tryPromise(() =>
          advancePendingCall(leaseServices, latestWhileDownloading, slowNow),
        );
        expect(secondAdvance?.state).toBe("pending");
        expect(snapshotDownloads).toBe(1);

        downloadGate.resolve();
        const finishedLease = yield* Effect.tryPromise(() => firstAdvance);
        expect(finishedLease?.state).toBe("succeeded");
        expect(snapshotDownloads).toBe(1);

        // 3. BYOK connection revoked or deleted while pending terminates cleanly instead of looping pending forever.
        for (const mode of ["needs_authorization", "deleted"] as const) {
          let connNow = 6_000_000;
          const member = {
            kind: "member" as const,
            teamId: "team-a",
            userId: "user_1",
            role: "owner" as const,
          };
          const activeConn = ConnectionSet.empty("team-a", "async-scraper").add(
            member,
            {
              id: "conn_1",
              name: "main",
              authorization: { kind: "api_key", secretRef: "sec_1" },
            },
            connNow,
          ).set;
          let currentSet = activeConn;
          const connH = makeHarness(() => {
            throw new Error("deployment account should not be used");
          });
          const connServices: ExecutionServices<typeof FAKE_TX> = {
            ...connH.services,
            now: () => connNow,
            connections: {
              ...connH.services.connections,
              async load() {
                return currentSet;
              },
            },
            credentials: {
              ...connH.services.credentials,
              async send(given) {
                if (given.request.url.endsWith("/scrape")) {
                  return jsonResponse(202, { snapshot_id: `sd_${mode}` });
                }
                throw new Error(
                  `Should not poll broken connection: ${given.request.url}`,
                );
              },
            },
          };
          const sub = yield* executeCapabilityCallEffect(connServices, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(50_000),
            sent: { case: `conn-${mode}` },
            capability: "amazon.product.reviews",
            input: { asin: "B073JYC4XM" },
            routing: { providers: ["async-scraper"] },
            includeData: false,
            waitMs: 0,
          });
          expect(sub.state).toBe("pending");
          const invalidated = activeConn.invalidate(
            "conn_1",
            "authorization_revoked",
            connNow + 1_000,
          );
          currentSet =
            mode === "needs_authorization"
              ? (invalidated?.set ?? activeConn)
              : activeConn.remove(member, "conn_1", connNow + 1_000).set;

          connNow += 10_000;
          const row = connH.mem.saved.get(sub.callId);
          if (row === undefined) throw new Error("Expected pending row");
          const advanced = yield* Effect.tryPromise(() =>
            advancePendingCall(connServices, row, connNow),
          );
          if (mode === "needs_authorization") {
            expect(advanced?.state).toBe("needs_user_action");
          } else {
            expect(advanced?.state).toBe("failed");
          }
          expect(connH.mem.saved.get(sub.callId)?.pendingTask).toBeUndefined();
        }
      }),
  );

  it.effect(
    "async capability with pagination issues nextCursor on more pages and null on the last page",
    () =>
      Effect.gen(function* () {
        const pagedAsyncProvider = compileProvider({
          name: "async-paged",
          hosts: ["https://async-paged.example.test"],
          auth: {
            inject: [
              { in: "header", name: "Authorization", value: "Bearer {key}" },
            ],
          },
          operations: [
            {
              name: "scrape-reviews",
              meta: META,
              effect: "read",
              noResult: {
                when: ({ response }) => {
                  const items = at(response.body, "items");
                  return (
                    response.status === 200 &&
                    Array.isArray(items) &&
                    items.length === 0
                  );
                },
              },
              usage: {
                meters: {
                  records: {
                    estimate: () => 5,
                    count: () => 1,
                  },
                },
              },
              async: {
                task: ({ response }) => {
                  const id = at(response.body, "snapshot_id");
                  return typeof id === "string" ? id : null;
                },
                poll: {
                  operation: "scrape-progress",
                  input: ({ task }) => ({ path: { snapshot_id: task } }),
                },
                state: ({ response }) => {
                  const status = at(response.body, "status");
                  return typeof status === "string" ? status : null;
                },
                succeeded: ["ready"],
                failed: ["failed"],
                result: {
                  operation: "download-snapshot",
                  input: ({ task }) => ({ path: { snapshot_id: task } }),
                },
                interval: 10,
              },
              pagination: {
                next: ({ input: prev, response }) => {
                  const token = at(response.body, "next_token");
                  return typeof token === "string"
                    ? {
                        body: {
                          ...(prev.body as Record<string, Json>),
                          cursor: token,
                        },
                      }
                    : null;
                },
              },
              capability: {
                name: "amazon.product.reviews",
                input: (asked) => ({ body: { asin: asked.asin } }),
                output: ({ response }) => {
                  const items = at(response.body, "items");
                  return { reviews: Array.isArray(items) ? items : [] };
                },
              },
              input: {
                type: "object",
                properties: {
                  body: {
                    type: "object",
                    properties: {
                      asin: { type: "string" },
                      cursor: { type: "string" },
                    },
                    required: ["asin"],
                  },
                },
                required: ["body"],
                additionalProperties: false,
              },
              request: { method: "POST", path: "/scrape" },
            },
            {
              name: "scrape-progress",
              meta: META,
              effect: "read",
              usage: { meters: {} },
              input: {
                type: "object",
                properties: {
                  path: {
                    type: "object",
                    properties: { snapshot_id: { type: "string" } },
                    required: ["snapshot_id"],
                    additionalProperties: false,
                  },
                },
                required: ["path"],
                additionalProperties: false,
              },
              request: { method: "GET", path: "/progress/{snapshot_id}" },
            },
            {
              name: "download-snapshot",
              meta: META,
              effect: "read",
              usage: { meters: {} },
              input: {
                type: "object",
                properties: {
                  path: {
                    type: "object",
                    properties: { snapshot_id: { type: "string" } },
                    required: ["snapshot_id"],
                    additionalProperties: false,
                  },
                },
                required: ["path"],
                additionalProperties: false,
              },
              request: { method: "GET", path: "/snapshot/{snapshot_id}" },
            },
          ],
        });
        const pagedCatalog = Catalog.load(
          [pagedAsyncProvider],
          [compileCapability(REVIEWS_CAP)],
        );

        for (const [label, body, expectToken] of [
          [
            "more",
            { items: [{ id: "r1", text: "Great" }], next_token: "tok_2" },
            true,
          ],
          ["last", { items: [{ id: "r2", text: "Fine" }] }, false],
        ] as const) {
          const h = makeHarness((req) => {
            if (req.url.endsWith("/scrape"))
              return jsonResponse(202, { snapshot_id: `sd_${label}` });
            if (req.url.endsWith(`/progress/sd_${label}`))
              return jsonResponse(200, { status: "ready" });
            if (req.url.endsWith(`/snapshot/sd_${label}`))
              return jsonResponse(200, body);
            throw new Error(`Unexpected request: ${req.url}`);
          });
          const pagedServices: ExecutionServices<typeof FAKE_TX> = {
            ...h.services,
            catalog: pagedCatalog,
            nativeProviders: async () => pagedCatalog,
          };
          const fiber = yield* Effect.forkChild(
            executeCapabilityCallEffect(pagedServices, {
              teamId: "team-a",
              keyId: "key-a",
              maxCost: usd(50_000),
              sent: { capability: "amazon.product.reviews", case: label },
              capability: "amazon.product.reviews",
              input: { asin: "B073JYC4XM" },
              routing: { providers: ["async-paged"] },
              includeData: false,
            }),
          );
          yield* TestClock.adjust("10 seconds");
          const out = yield* Fiber.join(fiber);
          expect(out.state).toBe("succeeded");
          if (out.state !== "succeeded" || out.resultExpired)
            throw new Error("Expected succeeded content");
          if (expectToken) {
            expect(out.nextCursor).toMatch(/^dc1\./);
          } else {
            expect(out.nextCursor).toBeNull();
          }
        }
      }),
  );
});

describe("read-only outcome_unknown fallback and managed account health hooks", () => {
  const META = {
    summary: "test op",
    description: "test op",
  };
  const makeCap = (name: string, title: string): CapabilityDefinition => ({
    name,
    meta: {
      ...META,
      title,
      topics: ["ecommerce"],
      subject: "amazon",
    },
    input: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
    output: {
      type: "object",
      properties: { ok: { type: "boolean" } },
      required: ["ok"],
      additionalProperties: false,
    },
    examples: [{ input: { id: "a1" } }],
  });
  const READ_CAP = makeCap("items.lookup", "Items Lookup");
  const SOLE_READ_CAP = makeCap("items.sole", "Sole Lookup");

  function makeSyncProvider(
    name: string,
    host: string,
    includeSole = false,
  ): ProviderDefinition {
    return {
      name,
      hosts: [host],
      auth: {
        inject: [
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      },
      operations: [
        {
          name: "read-item",
          meta: META,
          effect: "read",
          usage: {
            meters: {
              requests: {
                estimate: () => 1,
                count: ({ response }) => (response.status === 200 ? 1 : 0),
              },
            },
          },
          noResult: { when: () => false },
          capability: {
            name: "items.lookup",
            input: (asked) => ({ query: { id: asked.id } }),
            output: () => ({ ok: true }),
          },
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
          request: { method: "GET", path: "/items" },
          examples: [{ input: { query: { id: "1" } } }],
        },
        ...(includeSole
          ? [
              {
                name: "sole-item",
                meta: META,
                effect: "read" as const,
                usage: {
                  meters: {
                    requests: {
                      estimate: () => 1,
                      count: ({
                        response,
                      }: {
                        response: { status: number };
                      }) => (response.status === 200 ? 1 : 0),
                    },
                  },
                },
                noResult: { when: () => false },
                capability: {
                  name: "items.sole",
                  input: (asked: Record<string, Json>) => ({
                    query: { id: asked.id },
                  }),
                  output: () => ({ ok: true }),
                },
                input: {
                  type: "object" as const,
                  properties: {
                    query: {
                      type: "object" as const,
                      properties: { id: { type: "string" as const } },
                      required: ["id"],
                    },
                  },
                  required: ["query"],
                  additionalProperties: false,
                },
                request: { method: "GET" as const, path: "/sole" },
              },
            ]
          : []),
      ],
    };
  }

  const catalog = Catalog.load(
    [
      compileProvider(makeSyncProvider("p1", "https://p1.example.test", true)),
      compileProvider(makeSyncProvider("p2", "https://p2.example.test")),
    ],
    [compileCapability(READ_CAP), compileCapability(SOLE_READ_CAP)],
  );

  function okResponse(): SendResult {
    return {
      kind: "response",
      content: {
        http: { status: 200, headers: { "content-type": "application/json" } },
        data: { ok: true },
      },
    };
  }

  function statusResponse(status: number): SendResult {
    return {
      kind: "response",
      content: {
        http: { status, headers: { "content-type": "application/json" } },
        data: { error: `http_${status}` },
      },
    };
  }

  function makeEnv(options: {
    readonly send: (given: {
      readonly provider: string;
      readonly request: { readonly url: string };
    }) => SendResult | Promise<SendResult>;
    readonly sendConnection?: (given: {
      readonly provider: string;
      readonly request: { readonly url: string };
    }) => SendResult | Promise<SendResult>;
    readonly degraded?: ReadonlySet<string>;
    readonly billedConnections?: ReadonlySet<string>;
    readonly offeredOperations?: ReadonlySet<string>;
    readonly reserveInsufficient?: boolean;
    readonly now?: () => number;
    readonly connections?: (provider: string) => ConnectionSet;
    readonly holdPerAttempt?: number;
  }) {
    const mem = memoryCallStore();
    const resultsMap = new Map<string, ResultContent>();
    const results: ResultStore = {
      async put(teamId, id, content) {
        resultsMap.set(`${teamId}:${id}`, content);
      },
      async get(teamId, id) {
        return resultsMap.get(`${teamId}:${id}`);
      },
    };
    const settled: { attempt: number; held: number; charged: number }[] = [];
    const accountFailures: {
      provider: string;
      operation: string;
      status: number;
      reason: "credential_refused" | "payment_required";
    }[] = [];
    const accountSuccesses: { provider: string; operation: string }[] = [];
    const perAttempt = usd(options.holdPerAttempt ?? 10_000);
    const procurement: Procurement<typeof FAKE_TX> = {
      async offers({ operation }) {
        return (
          options.offeredOperations === undefined ||
          options.offeredOperations.has(operation)
        );
      },
      billsConnection({ provider }) {
        return options.billedConnections?.has(provider) ?? false;
      },
      async price() {
        return perAttempt;
      },
      async reserve() {
        return options.reserveInsufficient
          ? {
              kind: "insufficient",
              url: "https://app.example.test/billing",
              expiresAt: Date.now() + 60_000,
            }
          : { kind: "held" };
      },
      async charge({ usage }) {
        return usage.called ? perAttempt : ZERO_MICRO_USD;
      },
      async settle(given) {
        settled.push({
          attempt: given.attempt,
          held: given.held,
          charged: given.charged,
        });
      },
      async balance() {
        return usd(1_000_000);
      },
      isDegraded(provider) {
        return options.degraded?.has(provider) ?? false;
      },
      onAccountFailure(given) {
        accountFailures.push(given);
      },
      onAccountSuccess(given) {
        accountSuccesses.push(given);
      },
    };
    const services: ExecutionServices<typeof FAKE_TX> = {
      calls: mem.store,
      results,
      connections: {
        async load(teamId, provider) {
          return (
            options.connections?.(provider) ??
            ConnectionSet.empty(teamId, provider)
          );
        },
        async save() {},
        async list() {
          return [];
        },
        async providerOf() {
          return undefined;
        },
      },
      catalog,
      capabilityOrder: {
        "items.lookup": ["p1", "p2"],
        "items.sole": ["p1"],
      },
      nativeProviders: async () => catalog,
      cursorKey: {} as CryptoKey,
      credentials: {
        async send(given) {
          const provider =
            new URL(given.request.url).hostname.split(".")[0] ?? "p1";
          if (options.sendConnection !== undefined)
            return options.sendConnection({ provider, request: given.request });
          return options.send({ provider, request: given.request });
        },
        async sendAnonymous() {
          throw new Error("unused");
        },
        async sendWithDeploymentAccount(given) {
          const provider =
            new URL(given.request.url).hostname.split(".")[0] ?? "p1";
          return options.send({ provider, request: given.request });
        },
      },
      procurement,
      async connectAccount(provider) {
        return {
          url: `https://app.example.test/connect/${provider}`,
          expiresAt: Date.now() + 60_000,
        };
      },
      ...(options.now === undefined ? {} : { now: options.now }),
      failed() {},
    };
    return { services, mem, settled, accountFailures, accountSuccesses };
  }

  it.effect(
    "read-only capability settles first hold at zero charge on outcome_unknown before falling back",
    () =>
      Effect.gen(function* () {
        const tried: string[] = [];
        const env = makeEnv({
          holdPerAttempt: 30_000,
          send: ({ provider }) => {
            tried.push(provider);
            return provider === "p1" ? { kind: "no_answer" } : okResponse();
          },
        });
        const ok = yield* executeCapabilityCallEffect(env.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "read-fallback" },
          capability: "items.lookup",
          input: { id: "a1" },
          includeData: false,
        });
        expect(ok.state).toBe("succeeded");
        expect(tried).toEqual(["p1", "p2"]);
        expect(ok.attempts?.map((a) => [a.provider, a.state])).toEqual([
          ["p1", "unknown"],
          ["p2", "succeeded"],
        ]);
        // Attempt #0's hold is refunded in full before attempting #1; nothing stays reserved.
        expect(env.settled).toEqual([
          { attempt: 0, held: 30_000, charged: 0 },
          { attempt: 1, held: 30_000, charged: 30_000 },
        ]);
        expect(env.mem.saved.get(ok.callId)?.reserved).toBe(0);

        // Because attempt #0 refunded its $0.03 hold, maxCost=$0.05 still fits attempt #1 ($0.03).
        const tightTried: string[] = [];
        const tight = makeEnv({
          holdPerAttempt: 30_000,
          send: ({ provider }) => {
            tightTried.push(provider);
            return provider === "p1" ? { kind: "no_answer" } : okResponse();
          },
        });
        const tightOk = yield* executeCapabilityCallEffect(tight.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(50_000),
          sent: { case: "read-tight" },
          capability: "items.lookup",
          input: { id: "a2" },
          includeData: false,
        });
        expect(tightOk.state).toBe("succeeded");
        expect(tightTried).toEqual(["p1", "p2"]);
        expect(tight.settled).toEqual([
          { attempt: 0, held: 30_000, charged: 0 },
          { attempt: 1, held: 30_000, charged: 30_000 },
        ]);
      }),
  );

  it.effect(
    "write capability never falls back after outcome_unknown, and read capability concludes outcome_unknown when time runs out",
    () =>
      Effect.gen(function* () {
        const writeTried: string[] = [];
        const writeEnv = makeEnv({
          send: ({ provider }) => {
            writeTried.push(provider);
            return provider === "p1" ? { kind: "no_answer" } : okResponse();
          },
        });
        const writeCatalog = new Proxy(catalog, {
          get(target, prop) {
            if (prop === "serving") {
              return (name: string) =>
                target
                  .serving(name)
                  .map((op) => ({ ...op, effect: "write" as const }));
            }
            const value = Reflect.get(target, prop, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
        const writeRes = yield* executeCapabilityCallEffect(
          { ...writeEnv.services, catalog: writeCatalog },
          {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "write-no-fallback" },
            capability: "items.lookup",
            input: { id: "w1" },
            includeData: false,
          },
        );
        expect(writeRes.state).toBe("failed");
        if (writeRes.state === "failed") {
          expect(writeRes.error.code).toBe("outcome_unknown");
        }
        expect(writeTried).toEqual(["p1"]);

        // Read capability whose first attempt consumes the sync budget ends cleanly as outcome_unknown.
        let now = 1_000_000;
        const slowTried: string[] = [];
        const slowEnv = makeEnv({
          now: () => now,
          send: ({ provider }) => {
            slowTried.push(provider);
            now += 50_000;
            return { kind: "no_answer" };
          },
        });
        const slowRes = yield* executeCapabilityCallEffect(slowEnv.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "read-budget-exhausted" },
          capability: "items.lookup",
          input: { id: "s1" },
          includeData: false,
        });
        expect(slowRes.state).toBe("failed");
        if (slowRes.state === "failed") {
          expect(slowRes.error.code).toBe("outcome_unknown");
        }
        expect(slowTried).toEqual(["p1"]);

        // Pinned fallback from timed-out p1 into a broken BYOK p2 concludes outcome_unknown without
        // crashing checkStatus.
        const member = {
          kind: "member" as const,
          teamId: "team-a",
          userId: "user_1",
          role: "owner" as const,
        };
        const brokenP2 =
          ConnectionSet.empty("team-a", "p2")
            .add(
              member,
              {
                id: "conn_p2",
                name: "broken",
                authorization: { kind: "api_key", secretRef: "sec_p2" },
              },
              1_000,
            )
            .set.invalidate("conn_p2", "authorization_revoked", 2_000)?.set ??
          ConnectionSet.empty("team-a", "p2");
        const brokenEnv = makeEnv({
          connections: (provider) =>
            provider === "p2"
              ? brokenP2
              : ConnectionSet.empty("team-a", provider),
          send: () => ({ kind: "no_answer" }),
        });
        const brokenRes = yield* executeCapabilityCallEffect(
          brokenEnv.services,
          {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "unknown-into-broken" },
            capability: "items.lookup",
            input: { id: "b1" },
            routing: { providers: ["p1", "p2"] },
            includeData: false,
          },
        );
        expect(brokenRes.state).toBe("failed");
        if (brokenRes.state === "failed") {
          expect(brokenRes.error.code).toBe("outcome_unknown");
        }
      }),
  );

  it.effect(
    "managed 401/402 notifies procurement and falls back, while BYOK 401/402 never trips managed health hooks",
    () =>
      Effect.gen(function* () {
        // 1. Managed 401 -> onAccountFailure(credential_refused), falls back to p2 -> onAccountSuccess(p2).
        const env401 = makeEnv({
          send: ({ provider }) =>
            provider === "p1" ? statusResponse(401) : okResponse(),
        });
        const res401 = yield* executeCapabilityCallEffect(env401.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "managed-401" },
          capability: "items.lookup",
          input: { id: "c1" },
          includeData: false,
        });
        expect(res401.state).toBe("succeeded");
        expect(env401.accountFailures).toEqual([
          {
            provider: "p1",
            operation: "GET p1.example.test/items",
            status: 401,
            reason: "credential_refused",
          },
        ]);
        expect(env401.accountSuccesses).toEqual([
          { provider: "p2", operation: "GET p2.example.test/items" },
        ]);

        // 2. Managed 402 -> onAccountFailure(payment_required), falls back to p2.
        const env402 = makeEnv({
          send: ({ provider }) =>
            provider === "p1" ? statusResponse(402) : okResponse(),
        });
        const res402 = yield* executeCapabilityCallEffect(env402.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "managed-402" },
          capability: "items.lookup",
          input: { id: "c2" },
          includeData: false,
        });
        expect(res402.state).toBe("succeeded");
        expect(env402.accountFailures).toEqual([
          {
            provider: "p1",
            operation: "GET p1.example.test/items",
            status: 402,
            reason: "payment_required",
          },
        ]);

        // 3. BYOK connection 401/402 must NEVER trigger managed onAccountFailure.
        const member = {
          kind: "member" as const,
          teamId: "team-a",
          userId: "user_1",
          role: "owner" as const,
        };
        const byokSet = ConnectionSet.empty("team-a", "p1").add(
          member,
          {
            id: "conn_p1",
            name: "main",
            authorization: { kind: "api_key", secretRef: "sec_p1" },
          },
          1_000,
        ).set;
        const envByok = makeEnv({
          connections: (provider) =>
            provider === "p1"
              ? byokSet
              : ConnectionSet.empty("team-a", provider),
          send: () => {
            throw new Error("should not call deployment account");
          },
          sendConnection: () => statusResponse(401),
        });
        const resByok = yield* executeCapabilityCallEffect(envByok.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "byok-401" },
          capability: "items.lookup",
          input: { id: "c3" },
          includeData: false,
        });
        expect(resByok.state).toBe("needs_user_action");
        expect(envByok.accountFailures).toEqual([]);
      }),
  );

  it.effect(
    "isDegraded skips degraded managed providers for unpinned multi-provider calls, preserves pinned routing and sole-provider probing",
    () =>
      Effect.gen(function* () {
        // 1. Unpinned multi-provider skips degraded p1 and calls p2 directly.
        const unpinnedTried: string[] = [];
        const envSkip = makeEnv({
          degraded: new Set(["p1"]),
          send: ({ provider }) => {
            unpinnedTried.push(provider);
            return okResponse();
          },
        });
        const skipped = yield* executeCapabilityCallEffect(envSkip.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "skip-degraded" },
          capability: "items.lookup",
          input: { id: "d1" },
          includeData: false,
        });
        expect(skipped.state).toBe("succeeded");
        expect(unpinnedTried).toEqual(["p2"]);

        // 2. Explicit routing.providers pins p1 even when degraded.
        const pinnedTried: string[] = [];
        const envPinned = makeEnv({
          degraded: new Set(["p1"]),
          send: ({ provider }) => {
            pinnedTried.push(provider);
            return okResponse();
          },
        });
        const pinned = yield* executeCapabilityCallEffect(envPinned.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "pinned-degraded" },
          capability: "items.lookup",
          input: { id: "d2" },
          routing: { providers: ["p1"] },
          includeData: false,
        });
        expect(pinned.state).toBe("succeeded");
        expect(pinnedTried).toEqual(["p1"]);

        // 3. Sole-provider capability keeps degraded p1 (never falsely asks to connect_account) and recovers on 200.
        const soleTried: string[] = [];
        const envSole = makeEnv({
          degraded: new Set(["p1"]),
          send: ({ provider }) => {
            soleTried.push(provider);
            return okResponse();
          },
        });
        const sole = yield* executeCapabilityCallEffect(envSole.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "sole-degraded" },
          capability: "items.sole",
          input: { id: "d3" },
          includeData: false,
        });
        expect(sole.state).toBe("succeeded");
        expect(soleTried).toEqual(["p1"]);
        expect(envSole.accountSuccesses).toEqual([
          { provider: "p1", operation: "GET p1.example.test/sole" },
        ]);

        // 4. Throwing isDegraded reports procurement_observer_failed and fails open to normal routing.
        const reported: string[] = [];
        const errEnv = makeEnv({
          send: () => okResponse(),
        });
        const throwingServices: ExecutionServices<typeof FAKE_TX> = {
          ...errEnv.services,
          ...(errEnv.services.procurement === undefined
            ? {}
            : {
                procurement: {
                  ...errEnv.services.procurement,
                  isDegraded() {
                    throw new Error("health store unavailable");
                  },
                },
              }),
          failed(event) {
            reported.push(event);
          },
        };
        const resilient = yield* executeCapabilityCallEffect(throwingServices, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "isDegraded-throws" },
          capability: "items.lookup",
          input: { id: "d4" },
          includeData: false,
        });
        expect(resilient.state).toBe("succeeded");
        expect(reported).toContain("procurement_observer_failed");
      }),
  );

  it.effect(
    "invalid routing.providers lists the providers that serve the capability in allowedValues",
    () =>
      Effect.gen(function* () {
        const env = makeEnv({ send: () => okResponse() });
        const out = yield* executeCapabilityCallEffect(env.services, {
          teamId: "team-a",
          keyId: "key-a",
          maxCost: usd(100_000),
          sent: { case: "bad-routing-provider" },
          capability: "items.lookup",
          input: { id: "r1" },
          routing: { providers: ["nobody"] },
          includeData: false,
        });
        expect(out.state).toBe("failed");
        if (out.state !== "failed") return;
        expect(out.error.code).toBe("invalid_input");
        expect(out.error.fields).toEqual([
          {
            at: "/routing/providers/0",
            problem: "is not a provider that serves this capability",
            allowedValues: ["p1", "p2"],
          },
        ]);
      }),
  );

  it.effect(
    "native request without a connected account reports wrong HTTP method or close path typo instead of connect_account, while keeping §9 passthrough when connected",
    () =>
      Effect.gen(function* () {
        const env = makeEnv({ send: () => okResponse() });

        // 1. Wrong HTTP method (POST to GET-only /items) without an account — even without idempotency_key
        const wrongMethod = yield* Effect.promise(() =>
          executeNativeCall(env.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "wrong-method" },
            request: {
              method: "POST",
              url: "https://p1.example.test/items",
            },
          }),
        );
        expect(wrongMethod.state).toBe("failed");
        if (wrongMethod.state !== "failed") return;
        expect(wrongMethod.error.code).toBe("invalid_input");
        expect(wrongMethod.error.fields).toEqual([
          {
            at: "/request/method",
            problem: "method POST is not defined for this path",
            allowedValues: ["GET"],
          },
        ]);

        // 2. Close typo path (/item vs /items) without an account -> unknown_operation + didYouMean
        const typoPath = yield* Effect.promise(() =>
          executeNativeCall(env.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "typo-path" },
            request: {
              method: "GET",
              url: "https://p1.example.test/item",
            },
          }),
        );
        expect(typoPath.state).toBe("failed");
        if (typoPath.state !== "failed") return;
        expect(typoPath.error.code).toBe("unknown_operation");
        expect(typoPath.error.didYouMean).toEqual(["p1.example.test/items"]);
        // Provider matched during assembly is preserved on pre-attempt failures.
        expect(typoPath.target).toMatchObject({
          kind: "request",
          provider: "p1",
        });
        expect(serializeCall(typoPath)).toMatchObject({
          state: "failed",
          provider: "p1",
        });
        const storedFailed = yield* Effect.promise(() =>
          env.services.calls.load("team-a", typoPath.callId),
        );
        expect(storedFailed).toBeDefined();
        if (storedFailed !== undefined) {
          expect(
            serializeSummary(summaryOf(storedFailed, 2_000)),
          ).toMatchObject({
            state: "failed",
            provider: "p1",
          });
        }

        // 3. Connected account still passes unlisted paths through (§9)
        const member = {
          kind: "member" as const,
          teamId: "team-a",
          userId: "user_1",
          role: "owner" as const,
        };
        const connected = ConnectionSet.empty("team-a", "p1").add(
          member,
          {
            id: "conn_p1",
            name: "main",
            authorization: { kind: "api_key", secretRef: "sec_p1" },
          },
          1_000,
        ).set;
        const sentUrls: string[] = [];
        const envConnected = makeEnv({
          connections: (provider) =>
            provider === "p1"
              ? connected
              : ConnectionSet.empty("team-a", provider),
          send: () => okResponse(),
        });
        envConnected.services.credentials.send = async ({ request }) => {
          sentUrls.push(request.url);
          return okResponse();
        };
        const passthrough = yield* Effect.promise(() =>
          executeNativeCall(envConnected.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "connected-passthrough" },
            request: {
              method: "GET",
              url: "https://p1.example.test/item",
            },
          }),
        );
        expect(passthrough.state).toBe("succeeded");
        expect(sentUrls).toEqual(["https://p1.example.test/item"]);
      }),
  );

  it.effect(
    "deployment-billed OAuth connection charges team wallet via team credential, refuses unpriced/unlisted calls, and refunds on 401/402",
    () =>
      Effect.gen(function* () {
        const member = {
          kind: "member" as const,
          teamId: "team-a",
          userId: "user_1",
          role: "owner" as const,
        };
        const oauthSet = ConnectionSet.empty("team-a", "p1").add(
          member,
          {
            id: "conn_x1",
            name: "brand-x",
            authorization: {
              kind: "oauth",
              secretRef: "sec_x1",
              account: { subject: "100", label: "brand_x" },
              scopes: ["tweet.read", "tweet.write"],
            },
          },
          1_000,
        ).set;

        // 1. Without a team connection, a billed OAuth provider asks to connect instead of using deployment account.
        const envUnconnected = makeEnv({
          billedConnections: new Set(["p1"]),
          send: () => {
            throw new Error("must not use deployment account");
          },
        });
        const unconnected = yield* Effect.promise(() =>
          executeNativeCall(envUnconnected.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-unconnected" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(unconnected.state).toBe("needs_user_action");
        if (unconnected.state === "needs_user_action") {
          expect(unconnected.userAction.kind).toBe("connect_account");
        }

        // 2. Main case: connected team OAuth account sends via team credential AND settles wallet hold.
        let connectionSent = 0;
        const envOk = makeEnv({
          billedConnections: new Set(["p1"]),
          holdPerAttempt: 22_500,
          connections: (provider) =>
            provider === "p1"
              ? oauthSet
              : ConnectionSet.empty("team-a", provider),
          send: () => {
            throw new Error("must not use deployment account");
          },
          sendConnection: () => {
            connectionSent += 1;
            return okResponse();
          },
        });
        const ok = yield* Effect.promise(() =>
          executeNativeCall(envOk.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-ok" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(ok.state).toBe("succeeded");
        expect(connectionSent).toBe(1);
        expect(envOk.settled).toEqual([
          { attempt: 0, held: 22_500, charged: 22_500 },
        ]);
        expect(ok.cost.charged).toBe(22_500);
        expect(ok.cost.balance).toBe(1_000_000);

        // Dry-run prices the billed OAuth connection accurately.
        const dryOk = yield* Effect.promise(() =>
          dryRunNativeCall(envOk.services, {
            teamId: "team-a",
            maxCost: usd(100_000),
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(dryOk.kind).toBe("ok");
        if (dryOk.kind === "ok") {
          expect(dryOk.result.access).toBe("team_account");
          expect(dryOk.result.estimated_max_cost_usd).toBe("0.0225");
        }

        // 3. Security boundary: unlisted paths AND unoffered operations are refused with `not_priced` before sending.
        let leakedCalls = 0;
        const envGuarded = makeEnv({
          billedConnections: new Set(["p1"]),
          offeredOperations: new Set(),
          connections: (provider) =>
            provider === "p1"
              ? oauthSet
              : ConnectionSet.empty("team-a", provider),
          send: () => {
            leakedCalls += 1;
            return okResponse();
          },
          sendConnection: () => {
            leakedCalls += 1;
            return okResponse();
          },
        });
        const unlisted = yield* Effect.promise(() =>
          executeNativeCall(envGuarded.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-unlisted" },
            request: {
              method: "GET",
              url: "https://p1.example.test/raw-unlisted",
            },
          }),
        );
        expect(unlisted.state).toBe("failed");
        if (unlisted.state === "failed") {
          expect(unlisted.error.code).toBe("not_priced");
        }
        const unoffered = yield* Effect.promise(() =>
          executeNativeCall(envGuarded.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-unoffered" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(unoffered.state).toBe("failed");
        if (unoffered.state === "failed") {
          expect(unoffered.error.code).toBe("not_priced");
        }
        const dryUnoffered = yield* Effect.promise(() =>
          dryRunNativeCall(envGuarded.services, {
            teamId: "team-a",
            maxCost: usd(100_000),
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(dryUnoffered).toEqual({
          kind: "failed",
          error: expect.objectContaining({ code: "not_priced" }),
        });
        expect(leakedCalls).toBe(0);

        // 4. Insufficient wallet balance asks to top up before sending.
        let sentWhenUnfunded = 0;
        const envUnfunded = makeEnv({
          billedConnections: new Set(["p1"]),
          reserveInsufficient: true,
          connections: (provider) =>
            provider === "p1"
              ? oauthSet
              : ConnectionSet.empty("team-a", provider),
          send: () => okResponse(),
          sendConnection: () => {
            sentWhenUnfunded += 1;
            return okResponse();
          },
        });
        const unfunded = yield* Effect.promise(() =>
          executeNativeCall(envUnfunded.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-unfunded" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(unfunded.state).toBe("needs_user_action");
        if (unfunded.state === "needs_user_action") {
          expect(unfunded.userAction.kind).toBe("top_up");
        }
        expect(sentWhenUnfunded).toBe(0);

        // 5. Upstream 401 repairs the team's OAuth connection, refunds the hold (charged=0), and does NOT trip managed account failure.
        const env401 = makeEnv({
          billedConnections: new Set(["p1"]),
          holdPerAttempt: 22_500,
          connections: (provider) =>
            provider === "p1"
              ? oauthSet
              : ConnectionSet.empty("team-a", provider),
          send: () => okResponse(),
          sendConnection: () => statusResponse(401),
        });
        const res401 = yield* Effect.promise(() =>
          executeNativeCall(env401.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-401" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(res401.state).toBe("needs_user_action");
        expect(env401.settled).toEqual([
          { attempt: 0, held: 22_500, charged: 0 },
        ]);
        expect(env401.accountFailures).toEqual([]);

        // 6. Upstream 402 notifies deployment payment_required and refunds the hold (charged=0).
        const env402 = makeEnv({
          billedConnections: new Set(["p1"]),
          holdPerAttempt: 22_500,
          connections: (provider) =>
            provider === "p1"
              ? oauthSet
              : ConnectionSet.empty("team-a", provider),
          send: () => okResponse(),
          sendConnection: () => statusResponse(402),
        });
        const res402 = yield* Effect.promise(() =>
          executeNativeCall(env402.services, {
            teamId: "team-a",
            keyId: "key-a",
            maxCost: usd(100_000),
            sent: { case: "billed-oauth-402" },
            request: {
              method: "GET",
              url: "https://p1.example.test/items?id=1",
            },
          }),
        );
        expect(res402.state).toBe("failed");
        expect(env402.settled).toEqual([
          { attempt: 0, held: 22_500, charged: 0 },
        ]);
        expect(env402.accountFailures).toEqual([
          {
            provider: "p1",
            operation: "GET p1.example.test/items",
            status: 402,
            reason: "payment_required",
          },
        ]);

        // 7. Discovery: before connecting, billed OAuth provider stays `not_connected`/`connect_first`,
        // inspect exposes prices for offered ops, and unoffered ops are hidden from discover/inspect/findProvider.
        const discoveryServices = {
          providers: catalogDirectory(catalog.providers),
          connections: envUnconnected.services.connections,
          capabilities: catalog.capabilities,
          cursorKey: {} as CryptoKey,
          offers: async ({ operation }: { readonly operation: string }) =>
            operation === "GET p1.example.test/items",
          billsConnection: ({ provider }: { readonly provider: string }) =>
            provider === "p1",
          price: async () => usd(22_500),
        };
        const listed = yield* Effect.promise(() =>
          listProviders(discoveryServices, "team-a"),
        );
        expect(listed.find((p) => p.provider.name === "p1")?.state).toBe(
          "not_connected",
        );
        const inspected = yield* Effect.promise(() =>
          inspect(discoveryServices, "team-a", "p1.example.test/items"),
        );
        expect(inspected.kind).toBe("ok");
        if (inspected.kind === "ok") {
          expect(inspected.result.object).toBe("operation");
          if (inspected.result.object === "operation") {
            expect(inspected.result.methods[0]?.access).toBe("connect_first");
            expect(inspected.result.methods[0]?.price?.examples[0]?.usd).toBe(
              "0.0225",
            );
          }
        }
        // Unoffered `sole-item` on billed OAuth provider p1 is hidden from inspect, discover, and findProvider.
        const hiddenInspect = yield* Effect.promise(() =>
          inspect(discoveryServices, "team-a", "p1.example.test/sole"),
        );
        expect(hiddenInspect.kind).toBe("not_found");
        const discovered = yield* Effect.promise(() =>
          discover(discoveryServices, "team-a", { provider: "p1", limit: 50 }),
        );
        expect(discovered.kind).toBe("found");
        if (discovered.kind === "found" && "operations" in discovered.result) {
          expect(discovered.result.operations.map((o) => o.id)).toEqual([
            "p1.example.test/items",
          ]);
        }
        const providerDetail = yield* Effect.promise(() =>
          findProvider(discoveryServices, "team-a", "p1"),
        );
        expect(providerDetail?.operations.map((o) => o.name)).toEqual([
          "read-item",
        ]);
        const hiddenOp = yield* Effect.promise(() =>
          findOperation(discoveryServices, "team-a", "p1", "sole-item"),
        );
        expect(hiddenOp).toBeUndefined();
      }),
  );
});
