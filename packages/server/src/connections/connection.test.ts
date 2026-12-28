import { describe, expect, test } from "vitest";
import { type AuthorizationFailure, ConnectionSet } from "./connection";

const alice = { kind: "member", teamId: "team-a", userId: "alice" } as const;
const bob = { kind: "member", teamId: "team-a", userId: "bob" } as const;
const outsider = { kind: "member", teamId: "team-b", userId: "alice" } as const;
const first = {
  id: "conn-one",
  name: "Marketing",
  authorization: { kind: "api_key" as const, secretRef: "vault/one" },
};
const now = 1_000;

function added() {
  return ConnectionSet.empty("team-a", "hunter").add(alice, first, now);
}

function invalidated(
  state: ConnectionSet,
  id: string,
  reason: AuthorizationFailure,
  at: number,
) {
  const change = state.invalidate(id, reason, at);
  if (!change) throw new Error("Expected the invalidation to change state");
  return change;
}

describe("team connections", () => {
  test("adding connections does not auto-set a default; a member must choose one explicitly", () => {
    const empty = ConnectionSet.empty("team-a", "hunter");
    const one = empty.add(alice, first, now);
    const two = one.set.add(
      bob,
      {
        ...first,
        id: "conn-two",
        name: "Sales",
        authorization: { kind: "api_key", secretRef: "vault/two" },
      },
      now + 1,
    );
    expect(empty.entries).toEqual([]);
    expect(one.set.defaultId).toBeUndefined();
    expect(two.set.defaultId).toBeUndefined();
    expect(two.set.entries.map((c) => c.id)).toEqual(["conn-one", "conn-two"]);
    expect(one.event).toEqual({
      kind: "added",
      teamId: "team-a",
      provider: "hunter",
      connectionId: "conn-one",
      actor: { kind: "member", userId: "alice" },
      at: now,
      defaultId: undefined,
      revision: 1,
    });
    expect(one.set.entries[0]).toMatchObject({
      teamId: "team-a",
      provider: "hunter",
      createdBy: "alice",
      createdAt: now,
      state: { kind: "active" },
      authorization: { kind: "api_key", secretRef: "vault/one" },
    });
    const chosen = two.set.setDefault(bob, "conn-one", now + 2);
    expect(chosen.set.defaultId).toBe("conn-one");
    expect(
      chosen.set.add(
        bob,
        {
          ...first,
          id: "conn-three",
          name: "Ops",
          authorization: { kind: "api_key", secretRef: "vault/three" },
        },
        now + 3,
      ).set.defaultId,
    ).toBe("conn-one");
  });

  test("a rejected credential requires authorization and a replacement restores it", () => {
    const { set: connections } = added();
    const rejected = invalidated(
      connections,
      "conn-one",
      "credential_refused",
      now + 1,
    );
    expect(rejected.set.entries[0]?.state).toEqual({
      kind: "needs_authorization",
      reason: "credential_refused",
    });
    expect(rejected.event.actor).toEqual({ kind: "provider" });
    const renewed = rejected.set.authorize(
      bob,
      "conn-one",
      { kind: "api_key", secretRef: "vault/new" },
      now + 2,
    );
    expect(renewed.set.entries[0]?.state).toEqual({ kind: "active" });
    expect(renewed.set.entries[0]?.id).toBe("conn-one");
    expect(renewed.set.defaultId).toBeUndefined();
  });

  test("deletion is final, keeps the audit identity, and does not silently select another account", () => {
    const two = added()
      .set.add(bob, { ...first, id: "conn-two" }, now + 1)
      .set.setDefault(alice, "conn-one", now + 2);
    const removed = two.set.remove(bob, "conn-one", now + 3).set;
    expect(removed.defaultId).toBe("conn-one");
    expect(() =>
      removed.authorize(bob, "conn-one", first.authorization, now + 4),
    ).toThrow();
    expect(() => removed.rename(bob, "conn-one", "Again", now + 4)).toThrow();
    expect(() => removed.setDefault(bob, "conn-one", now + 4)).toThrow();
    expect(
      removed.invalidate("conn-one", "credential_refused", now + 4),
    ).toBeUndefined();
    expect(() => removed.add(bob, first, now + 4)).toThrow();
    expect(removed.setDefault(bob, "conn-two", now + 4).set.defaultId).toBe(
      "conn-two",
    );
  });

  test("reauthorizing keeps the connection's account and kind", () => {
    const oauth = (subject: string) => ({
      kind: "oauth" as const,
      secretRef: "vault/oauth",
      account: { subject, label: subject },
      scopes: ["read"],
    });
    const state = ConnectionSet.empty("team-a", "google").add(
      alice,
      { id: "conn-google", name: "Google", authorization: oauth("user-a") },
      now,
    ).set;
    expect(() =>
      state.authorize(bob, "conn-google", oauth("user-b"), now + 1),
    ).toThrow();
    expect(() =>
      state.authorize(
        bob,
        "conn-google",
        { kind: "api_key", secretRef: "vault/key" },
        now + 1,
      ),
    ).toThrow();
    const keyed = added().set;
    // A key stored without an account has no identity to preserve.
    expect(
      keyed.authorize(
        bob,
        "conn-one",
        { kind: "api_key", secretRef: "vault/rotated" },
        now + 1,
      ).set.entries[0]?.authorization.secretRef,
    ).toBe("vault/rotated");
    const identified = ConnectionSet.empty("team-a", "hunter").add(
      alice,
      {
        ...first,
        authorization: {
          kind: "api_key",
          secretRef: "vault/one",
          account: { subject: "hunter-user", label: "Hunter" },
        },
      },
      now,
    ).set;
    expect(() =>
      identified.authorize(
        bob,
        "conn-one",
        { kind: "api_key", secretRef: "vault/rotated" },
        now + 1,
      ),
    ).toThrow();
  });

  test("management is scoped to the authenticated member's team", () => {
    const { set: connections } = added();
    expect(() =>
      connections.add(outsider, { ...first, id: "conn-two" }, now),
    ).toThrow();
    expect(() =>
      connections.rename(outsider, "conn-one", "Stolen", now),
    ).toThrow();
    expect(() =>
      connections.authorize(outsider, "conn-one", first.authorization, now),
    ).toThrow();
    expect(() => connections.remove(outsider, "conn-one", now)).toThrow();
    expect(() => connections.setDefault(outsider, "conn-one", now)).toThrow();
  });

  test("audit events never contain credential references or authorization data", () => {
    const one = added();
    const rejected = invalidated(
      one.set,
      "conn-one",
      "credential_refused",
      now + 1,
    );
    const renewed = rejected.set.authorize(
      bob,
      "conn-one",
      { kind: "api_key", secretRef: "vault/new" },
      now + 2,
    );
    for (const change of [one, rejected, renewed]) {
      expect(JSON.stringify(change.event)).not.toContain("vault/");
      expect(change.event).not.toHaveProperty("authorization");
    }
  });
});
