import management from "@duang-ai/api/management-openapi";
import contract from "@duang-ai/api/openapi";
import { expect, test } from "vitest";
import { useHarness } from "./support/harness";
import { search, setup as setupTeam } from "./support/serper";
import { addMember, json, makeKey, startTeam } from "./support/teams";

// Who may reach what, for every route the contracts document. A route that was added without its
// guard is found here, which no test of that route would show.

const harness = useHarness();

const METHODS = ["get", "post", "put", "patch", "delete"];

function routesOf(document: { paths: Record<string, object> }) {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((method) => METHODS.includes(method))
      .map((method) => ({ method: method.toUpperCase(), path })),
  );
}

/** A path of the contract with each of its parameters given. */
const filled = (path: string, values: Record<string, string> = {}) =>
  path.replace(
    /\{([^}]+)\}/g,
    (_, name: string) =>
      values[name] ?? (name === "token" ? "x".repeat(12) : "x"),
  );

/**
 * Routes intentionally readable without a session: `GET /v1/invitations/{invitation_id}/preview`
 * returns only team name, role and expiry (never an email address or inviter) and is rate-limited.
 */
const PUBLIC_MANAGEMENT_ROUTES = new Set([
  "GET /v1/invitations/{invitation_id}/preview",
]);

test("every route of the management API refuses a request with no session", async () => {
  const h = harness();
  for (const { method, path } of routesOf(management)) {
    const said = `${method} ${path}`;
    if (PUBLIC_MANAGEMENT_ROUTES.has(said)) continue;
    const response = await h.request(
      method,
      filled(path),
      method === "GET" ? undefined : {},
    );
    expect(response.status, said).toBe(401);
    expect(await json(response), said).toEqual({ error: "unauthenticated" });
  }
});

test("every change a session can make is refused from another origin, and from none", async () => {
  const h = harness();
  const person = await h.person();
  for (const { method, path } of routesOf(management)) {
    if (method === "GET") continue;
    for (const origin of ["https://attacker.example", null]) {
      const response = await h.request(
        method,
        filled(path),
        {},
        {
          cookie: person.cookie,
          origin,
        },
      );
      const said = `${method} ${path} from ${origin ?? "no origin"}`;
      expect(response.status, said).toBe(403);
      expect(await json(response), said).toEqual({ error: "invalid_origin" });
    }
  }
});

test("every route of the API for a team key refuses a request with no key, and one nobody was given", async () => {
  const h = harness();
  for (const { method, path } of routesOf(contract)) {
    for (const authorization of [undefined, "Bearer nope"]) {
      const response = await h.request(
        method,
        filled(path),
        method === "POST" ? {} : undefined,
        authorization === undefined ? {} : { authorization },
      );
      const said = `${method} ${path} with ${authorization ?? "no key"}`;
      expect(response.status, said).toBe(401);
    }
  }
});

test("what belongs to one team is not found through another, by its team or by its own id", async () => {
  const a = await setupTeam(harness);
  const { h, owner, teamId } = a;
  const stranger = await h.person();
  const strangerTeam = await startTeam(h, stranger);

  // What the first team has: a call, a key, a connection, a member, an invitation and a provider.
  const called = await json<{ id: string }>(await a.call(search()));
  const { id: keyId } = await makeKey(h, teamId, owner);
  const { memberId } = await addMember(h, teamId, owner);
  const invited = await json<{ id: string }>(
    await h.post(
      `/v1/teams/${teamId}/invitations`,
      { email: "invited@example.test", role: "member" },
      { cookie: owner.cookie },
    ),
  );
  expect(
    (
      await h.post(
        `/v1/teams/${teamId}/providers`,
        {
          name: "acme-api",
          base_url: "https://api.acme.example/v1",
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        { cookie: owner.cookie },
      )
    ).status,
  ).toBe(201);
  const { connections } = await json<{ connections: { id: string }[] }>(
    await h.get(`/v1/teams/${teamId}/connections`, { cookie: owner.cookie }),
  );
  const connectionId = connections[0]?.id ?? "";
  expect(connectionId).not.toBe("");

  const ask = (method: string, path: string, body: object = {}) =>
    h.request(method, path, method === "GET" ? undefined : body, {
      cookie: stranger.cookie,
    });

  // Through the first team's own path, every route is the same as a team that is not there.
  for (const { method, path } of routesOf(management))
    if (path.includes("{team_id}")) {
      const response = await ask(method, filled(path, { team_id: teamId }));
      expect(response.status, `${method} ${path}`).toBe(404);
    }

  // Through the stranger's own team, with the ids of what the first team has.
  const own = `/v1/teams/${strangerTeam}`;
  for (const [method, path, body] of [
    ["GET", `${own}/calls/${called.id}`, {}],
    ["PATCH", `${own}/keys/${keyId}`, { name: "renamed" }],
    ["DELETE", `${own}/keys/${keyId}`, {}],
    ["PATCH", `${own}/connections/${connectionId}`, { name: "renamed" }],
    ["DELETE", `${own}/connections/${connectionId}`, {}],
    ["PATCH", `${own}/members/${memberId}`, { role: "owner" }],
    ["DELETE", `${own}/members/${memberId}`, {}],
    ["DELETE", `${own}/invitations/${invited.id}`, {}],
    ["DELETE", `${own}/providers/acme-api`, {}],
  ] as const) {
    const response = await ask(method, path, body);
    expect(response.status, `${method} ${path}`).toBe(404);
  }

  // And none of it was changed.
  const mine = { cookie: owner.cookie };
  expect(
    (await h.get("/v1/whoami", { authorization: `Bearer ${a.key}` })).status,
  ).toBe(200);
  for (const [path, list, id] of [
    ["keys", "keys", keyId],
    ["connections", "connections", connectionId],
    ["members", "members", memberId],
    ["invitations", "invitations", invited.id],
    ["providers", "providers", "acme-api"],
  ] as const) {
    const body = await json<Record<string, { id?: string; name?: string }[]>>(
      await h.get(`/v1/teams/${teamId}/${path}`, mine),
    );
    expect(
      (body[list] ?? []).some((one) => one.id === id || one.name === id),
      path,
    ).toBe(true);
  }
});
