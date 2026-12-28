import { describe, expect, it } from "vitest";
import type { CallSummary } from "../src/calls/calls-queries";
import type { Connection } from "../src/connections/connections-queries";
import { safeActionUrl } from "../src/lib/action-url";
import { attentionOf, attentionPath } from "../src/overview/home";
import type { Source } from "../src/sources/sources-queries";

const caller: CallSummary["caller"] = {
  kind: "grant",
  id: "grant_1",
  client: "Claude Code",
  person: "Alex",
  ended: false,
};

const baseCall = {
  created_at: "2026-01-01T00:00:00.000Z",
  finished_at: "2026-01-01T00:00:01.000Z",
  cost: { charged_usd: "0" },
  caller,
  capability: "people.email.find",
} as const;

function makeSource(
  name: string,
  state: Source["state"],
  title = name,
): Source {
  return {
    name,
    title,
    kind: "app",
    custom: false,
    state,
    connection: { state: "none" },
  };
}

function makeConnection(
  id: string,
  provider: string,
  state: Connection["state"],
  name = id,
): Connection {
  return {
    id,
    provider,
    name,
    kind: "oauth",
    account: null,
    scopes: null,
    state,
    is_default: false,
    expires_at: null,
    created_by: "user_1",
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function connectCall(
  id: string,
  provider: string,
  connection?: string,
): CallSummary {
  return {
    ...baseCall,
    call_id: id,
    state: "needs_user_action",
    user_action: {
      kind: "connect_account",
      provider,
      url: "https://console.example.com/connect/tok",
      expires_at: "2026-01-01T00:10:00.000Z",
      ...(connection === undefined ? {} : { connection }),
    },
  };
}

function topUpCall(id: string): CallSummary {
  return {
    ...baseCall,
    call_id: id,
    state: "needs_user_action",
    user_action: {
      kind: "top_up",
      url: "https://console.example.com/billing",
      expires_at: "2026-01-01T00:10:00.000Z",
    },
  };
}

function succeededCall(
  id: string,
  credential: "duang" | "connection",
): CallSummary {
  return {
    ...baseCall,
    call_id: id,
    state: "succeeded",
    served_by:
      credential === "duang"
        ? { provider: "hunter", credential: "duang" }
        : {
            provider: "hunter",
            credential: "connection",
            connection: "conn_1",
          },
  };
}

describe("attentionOf", () => {
  it("keeps a broken non-default account visible even when the provider stays connected via another active account", () => {
    const active = makeConnection(
      "conn_1",
      "google",
      { kind: "active" },
      "Work",
    );
    const broken = makeConnection(
      "conn_2",
      "google",
      { kind: "needs_authorization", reason: "authorization_revoked" },
      "Personal",
    );
    const blockedCall = connectCall("call_1", "google", "conn_2");
    const items = attentionOf({
      sources: [makeSource("google", "connected", "Google")],
      connections: [active, broken],
      calls: [blockedCall],
    });
    expect(items).toEqual([
      {
        kind: "stopped",
        provider: "google",
        source: makeSource("google", "connected", "Google"),
        connection: broken,
        call: blockedCall,
      },
    ]);
    expect(items.map((item) => attentionPath("team_1", item))).toEqual([
      "/teams/team_1/activity/call_1",
    ]);

    const withoutCall = attentionOf({
      sources: [makeSource("google", "connected", "Google")],
      connections: [active, broken],
      calls: [],
    });
    expect(withoutCall.map((item) => attentionPath("team_1", item))).toEqual([
      "/teams/team_1/providers/google",
    ]);
  });

  it("does not hide a connect_account request when the provider is only deployment-served or free", () => {
    const deployment = makeSource("hunter", "deployment", "Hunter");
    const free = makeSource("github", "free", "GitHub");
    const items = attentionOf({
      sources: [deployment, free],
      connections: [],
      calls: [connectCall("call_1", "hunter"), connectCall("call_2", "github")],
    });
    expect(
      items.map(
        (one) => `${one.kind}:${one.kind === "asked" ? one.provider : ""}`,
      ),
    ).toEqual(["asked:hunter", "asked:github"]);

    // Once the team connects its own account, the request disappears.
    const afterConnect = attentionOf({
      sources: [deployment, free],
      connections: [makeConnection("conn_1", "hunter", { kind: "active" })],
      calls: [connectCall("call_1", "hunter")],
    });
    expect(afterConnect).toEqual([]);
  });

  it("includes top_up actions and clears them once a newer deployment-paid call succeeds", () => {
    const pending = attentionOf({
      sources: [],
      connections: [],
      calls: [topUpCall("call_2"), topUpCall("call_1")],
    });
    expect(pending).toHaveLength(1);
    expect(pending[0]?.kind).toBe("top_up");

    const cleared = attentionOf({
      sources: [],
      connections: [],
      calls: [succeededCall("call_3", "duang"), topUpCall("call_2")],
    });
    expect(cleared).toEqual([]);

    // A call served by the team's own connection does not prove the team balance was topped up.
    const stillLow = attentionOf({
      sources: [],
      connections: [],
      calls: [succeededCall("call_3", "connection"), topUpCall("call_2")],
    });
    expect(stillLow).toHaveLength(1);
    expect(stillLow[0]?.kind).toBe("top_up");
  });

  it("still produces action items when sources fail to load, without flashing connect_account while loading", () => {
    const broken = makeConnection("conn_1", "linear", {
      kind: "needs_authorization",
      reason: "credential_refused",
    });
    const whileLoading = attentionOf({
      sources: undefined,
      connections: undefined,
      calls: [connectCall("call_1", "notion"), topUpCall("call_2")],
      accountsSettled: false,
    });
    expect(whileLoading.map((one) => one.kind)).toEqual(["top_up"]);

    const withoutSources = attentionOf({
      sources: undefined,
      connections: [broken],
      calls: [connectCall("call_1", "notion")],
      accountsSettled: true,
    });
    expect(withoutSources.map((one) => one.kind)).toEqual(["stopped", "asked"]);
  });
});

describe("safeActionUrl", () => {
  it("accepts https and loopback http, and rejects non-loopback http or embedded credentials", () => {
    expect(safeActionUrl("https://console.example.com/billing")).toBe(
      "https://console.example.com/billing",
    );
    expect(safeActionUrl("http://localhost:5173/billing")).toBe(
      "http://localhost:5173/billing",
    );
    expect(safeActionUrl("http://127.0.0.1:3000/billing")).toBe(
      "http://127.0.0.1:3000/billing",
    );
    expect(safeActionUrl("http://evil.example/billing")).toBeUndefined();
    expect(
      safeActionUrl("http://localhost.evil.example/billing"),
    ).toBeUndefined();
    expect(
      safeActionUrl("https://user:pass@console.example.com/billing"),
    ).toBeUndefined();
    expect(safeActionUrl("javascript:alert(1)")).toBeUndefined();
  });
});
