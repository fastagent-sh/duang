import { afterEach, expect, test, vi } from "vitest";
import { listCalls } from "../src/calls/calls-requests";
import { RequestError, request } from "../src/lib/http";
import { setApiOrigin } from "../src/lib/server-origin";
import { invite } from "../src/members/members-requests";
import { createTeam, listTeams } from "../src/teams/teams-requests";

afterEach(() => {
  setApiOrigin(undefined);
  vi.unstubAllGlobals();
});

function server() {
  const sent: { url: string; credentials: RequestCredentials | undefined }[] =
    [];
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    sent.push({ url: String(url), credentials: init?.credentials });
    return Response.json({});
  });
  return sent;
}

test("a console with no server address asks its own origin, and one with an address asks that, with the person's cookie", async () => {
  const sent = server();
  await request({ method: "GET", path: "/v1/teams" });
  setApiOrigin("https://api.example.com");
  await request({ method: "GET", path: "/v1/teams?limit=5" });
  expect(sent).toEqual([
    { url: "/v1/teams", credentials: "same-origin" },
    { url: "https://api.example.com/v1/teams?limit=5", credentials: "include" },
  ]);
});

test("a server address that is more than an origin is refused, not followed to somewhere else", () => {
  for (const wrong of [
    "https://api.example.com/",
    "https://api.example.com/v1",
  ])
    expect(() => setApiOrigin(wrong)).toThrow();
});

test("HttpApiClient management calls preserve same-origin/cross-origin cookies, omit trace headers, and surface field refusals", async () => {
  const sent: {
    url: string;
    credentials: RequestCredentials | undefined;
    headers: string[];
  }[] = [];
  const team = {
    id: "team_1",
    name: "Acme",
    role: "owner",
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const fetchMock = vi
    .fn()
    .mockImplementationOnce(async (url: string | URL, init?: RequestInit) => {
      sent.push({
        url: String(url),
        credentials: init?.credentials,
        headers: [...new Headers(init?.headers).keys()],
      });
      return Response.json({ teams: [team] });
    })
    .mockImplementationOnce(async (url: string | URL, init?: RequestInit) => {
      sent.push({
        url: String(url),
        credentials: init?.credentials,
        headers: [...new Headers(init?.headers).keys()],
      });
      return Response.json(
        { error: "invalid_request", field: "name", problem: "too long" },
        { status: 400 },
      );
    })
    .mockImplementationOnce(async () => {
      throw new TypeError("offline");
    });
  vi.stubGlobal("fetch", fetchMock);

  expect(await listTeams()).toEqual([team]);
  setApiOrigin("https://api.example.com");
  await expect(createTeam("Acme")).rejects.toMatchObject(
    new RequestError({
      kind: "refused",
      status: 400,
      code: "invalid_request",
      field: "name",
      problem: "too long",
    }),
  );
  await expect(listTeams()).rejects.toMatchObject(
    new RequestError({ kind: "unreachable" }),
  );
  // Client-side validation failures surface as field-level refusals without calling fetch.
  await expect(createTeam("")).rejects.toMatchObject(
    new RequestError({
      kind: "refused",
      status: 400,
      code: "invalid_request",
      field: "name",
    }),
  );
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(sent.map(({ url, credentials }) => ({ url, credentials }))).toEqual([
    { url: "/v1/teams", credentials: "same-origin" },
    { url: "https://api.example.com/v1/teams", credentials: "include" },
  ]);
  for (const call of sent) {
    expect(call.headers).not.toContain("b3");
    expect(call.headers).not.toContain("traceparent");
  }
});

test("listCalls decodes loopback http user_action links and rejects non-loopback http links", async () => {
  const callWithUrl = (url: string) => ({
    call_id: "call_01234567-89ab-cdef-0123-456789abcdef",
    created_at: "2026-01-01T00:00:00.000Z",
    finished_at: "2026-01-01T00:00:01.000Z",
    cost: { charged_usd: "0" },
    caller: { kind: "key", id: "key_1", name: "CLI", revoked: false },
    capability: "people.email.find",
    state: "needs_user_action",
    user_action: {
      kind: "connect_account",
      provider: "hunter",
      url,
      expires_at: "2026-01-01T00:10:00.000Z",
    },
  });

  const loopback = callWithUrl("http://localhost:5173/connect/token123");
  vi.stubGlobal("fetch", async () =>
    Response.json({ calls: [loopback], next: null }),
  );
  expect((await listCalls("team_1", undefined)).calls).toEqual([loopback]);

  for (const unsafeUrl of [
    "http://evil.example/connect/token123",
    "http://localhost.evil.example/connect/token123",
    "http://localhost:5173@evil.example/connect/token123",
  ]) {
    vi.stubGlobal("fetch", async () =>
      Response.json({ calls: [callWithUrl(unsafeUrl)], next: null }),
    );
    await expect(listCalls("team_1", undefined)).rejects.toMatchObject(
      new RequestError({ kind: "unexpected", status: 200 }),
    );
  }
});

test("invite surfaces a 503 mail_delivery_failed payload with the created invitation", async () => {
  const invitation = {
    id: "inv_1",
    email: "alice@example.com",
    role: "member" as const,
    status: "pending",
    inviter: { id: "user_1", name: "Owner", email: "owner@example.com" },
    expires_at: "2026-01-08T00:00:00.000Z",
    created_at: "2026-01-01T00:00:00.000Z",
  };
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { error: "mail_delivery_failed", invitation },
      { status: 503 },
    ),
  );
  await expect(
    invite("team_1", "alice@example.com", "member"),
  ).resolves.toEqual({ invitation, mailDelivery: "failed" });
});
