import { describe, expect, test } from "vitest";
import {
  describeCall,
  humanizeOperationName,
  resolveProviderName,
} from "../src/calls/call-display";
import type { CallSummary } from "../src/calls/calls-queries";
import type {
  CapabilitySummary,
  Source,
  SourceDetail,
} from "../src/sources/sources-requests";

const BASE_CALL = {
  call_id: "call_1",
  created_at: "2026-12-09T10:00:00.000Z",
  caller: { kind: "key" as const, id: "key_1", name: "worker", revoked: false },
  cost: { charged_usd: "0.0010", reserved_usd: "0.0010" },
};

const POSTHOG_SOURCE: Source = {
  name: "posthog",
  title: "PostHog",
  kind: "app",
  custom: false,
  connection: { kind: "api_key", fields: [{ name: "api_key", secret: true }] },
  state: "connected",
};

const POSTHOG_DETAIL: SourceDetail = {
  provider: POSTHOG_SOURCE,
  operations: [
    {
      id: "us.posthog.com/api/projects/{project_id}/query/",
      name: "query-create",
      method: "POST",
      effect: "write",
      summary: "POST /api/projects/{project_id}/query/",
    },
    {
      id: "us.posthog.com/api/projects/{project_id}/actions/",
      name: "actions-list",
      method: "GET",
      effect: "read",
      summary: "(Experimental)",
    },
    {
      id: "us.posthog.com/api/projects/{project_id}/insights/",
      name: "insights-list",
      method: "GET",
      effect: "read",
      summary: "List project insights.",
    },
  ],
};

const CAPABILITIES: readonly CapabilitySummary[] = [
  {
    name: "companies.enrich",
    title: "Look up a company",
    summary: "Find company details by domain.",
    topic: "gtm",
    providers: [],
  },
];

describe("call-display", () => {
  test("resolves localized capability titles and preserves capability slug as subtitle", () => {
    const call = {
      ...BASE_CALL,
      capability: "companies.enrich",
      state: "succeeded" as const,
      served_by: { provider: "pdl" },
    } satisfies CallSummary;

    const en = describeCall(call, "en", { capabilities: CAPABILITIES });
    expect(en.title).toBe("Look up a company");
    expect(en.subtitle).toBe("companies.enrich");
    expect(en.providerTitle).toBe("pdl");
  });

  test("prefers usable operation summary and strips trailing period", () => {
    const call = {
      ...BASE_CALL,
      provider: "posthog",
      operation: "us.posthog.com/api/projects/{project_id}/insights/",
      request: {
        method: "GET",
        url: "https://us.posthog.com/api/projects/1/insights/",
      },
      state: "succeeded" as const,
      served_by: { provider: "posthog" },
    } satisfies CallSummary;

    const info = describeCall(call, "en", {
      sources: [POSTHOG_SOURCE],
      sourceDetails: new Map([["posthog", POSTHOG_DETAIL]]),
    });

    expect(info.title).toBe("List project insights");
    expect(info.subtitle).toBe("GET /api/projects/{project_id}/insights/");
    expect(info.providerTitle).toBe("PostHog");
  });

  test("humanizes placeholder OpenAPI summaries such as METHOD /path and (Experimental)", () => {
    const queryCall = {
      ...BASE_CALL,
      provider: "posthog",
      operation: "us.posthog.com/api/projects/{project_id}/query/",
      request: {
        method: "POST",
        url: "https://us.posthog.com/api/projects/1/query/",
      },
      state: "failed" as const,
      error: { code: "provider_rejected" as const },
    } satisfies CallSummary;

    const queryInfo = describeCall(queryCall, "en", {
      sources: [POSTHOG_SOURCE],
      sourceDetails: new Map([["posthog", POSTHOG_DETAIL]]),
    });
    expect(queryInfo.title).toBe("Create query");
    expect(queryInfo.subtitle).toBe("POST /api/projects/{project_id}/query/");
    expect(queryInfo.providerTitle).toBe("PostHog");

    const actionsCall = {
      ...BASE_CALL,
      provider: "posthog",
      operation: "us.posthog.com/api/projects/{project_id}/actions/",
      request: {
        method: "GET",
        url: "https://us.posthog.com/api/projects/1/actions/",
      },
      state: "succeeded" as const,
      served_by: { provider: "posthog" },
    } satisfies CallSummary;

    const actionsInfo = describeCall(actionsCall, "en", {
      sources: [POSTHOG_SOURCE],
      sourceDetails: new Map([["posthog", POSTHOG_DETAIL]]),
    });
    expect(actionsInfo.title).toBe("List actions");
  });

  test("reads server-recorded call.provider directly on pre-attempt failures", () => {
    const call = {
      ...BASE_CALL,
      provider: "posthog",
      request: {
        method: "GET",
        url: "https://us.posthog.com/api/users/@me/",
      },
      state: "failed" as const,
      error: { code: "invalid_input" as const },
    } satisfies CallSummary;

    expect(resolveProviderName(call)).toBe("posthog");
    const info = describeCall(call, "en", { sources: [POSTHOG_SOURCE] });
    expect(info.providerTitle).toBe("PostHog");
    expect(info.title).toBe("GET /api/users/@me/");
    expect(info.subtitle).toBe("us.posthog.com");
  });

  test("suppresses duplicate subtitle when raw request host matches fallback provider title", () => {
    const call = {
      ...BASE_CALL,
      request: {
        method: "GET",
        url: "https://api.example.com/v1/items",
      },
      state: "failed" as const,
      error: { code: "provider_unavailable" as const },
    } satisfies CallSummary;

    const info = describeCall(call, "en");
    expect(info.providerName).toBeNull();
    expect(info.providerTitle).toBe("api.example.com");
    expect(info.title).toBe("GET /v1/items");
    expect(info.subtitle).toBe("");
  });

  test("humanizes REST action suffixes consistently", () => {
    expect(humanizeOperationName("query-create")).toBe("Create query");
    expect(humanizeOperationName("users-retrieve")).toBe("Get users");
    expect(humanizeOperationName("items-partial-update")).toBe("Update items");
    expect(humanizeOperationName("records-destroy")).toBe("Delete records");
  });
});
