import { describe, expect, test } from "vitest";
import { type AuthorizationFailure, ConnectionSet } from "./connection";
import { selectConnection } from "./selection";

const alice = { kind: "member", teamId: "team-a", userId: "alice" } as const;
const bob = { kind: "member", teamId: "team-a", userId: "bob" } as const;
const now = 1_000;

function singleConnection() {
  return ConnectionSet.empty("team-a", "hunter").add(
    alice,
    {
      id: "conn-one",
      name: "Primary",
      authorization: { kind: "api_key", secretRef: "vault/one" },
    },
    now,
  ).set;
}

function twoConnections(withDefault = false) {
  const pair = singleConnection().add(
    bob,
    {
      id: "conn-two",
      name: "Other",
      authorization: { kind: "api_key", secretRef: "vault/two" },
    },
    now + 1,
  ).set;
  return withDefault ? pair.setDefault(alice, "conn-one", now + 2).set : pair;
}

const request = { teamId: "team-a", provider: "hunter", now: now + 3 };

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

describe("selectConnection", () => {
  test("a sole live account is selected automatically without a manual default", () => {
    const state = singleConnection();
    expect(state.defaultId).toBeUndefined();
    expect(selectConnection(state, request)).toMatchObject({
      kind: "selected",
      connection: { id: "conn-one" },
    });
  });

  test("multiple live accounts without a manual default require explicit disambiguation", () => {
    const state = twoConnections(false);
    expect(selectConnection(state, request)).toEqual({
      kind: "ambiguous",
      provider: "hunter",
      accounts: ["conn-one", "conn-two"],
    });
    expect(
      selectConnection(state, { ...request, connectionId: "conn-two" }),
    ).toMatchObject({
      kind: "selected",
      connection: { id: "conn-two" },
    });
  });

  test("an unspecified account uses the manually chosen default; an explicit account overrides it", () => {
    const state = twoConnections(true);
    expect(selectConnection(state, request)).toMatchObject({
      kind: "selected",
      connection: { id: "conn-one" },
    });
    expect(
      selectConnection(state, { ...request, connectionId: "conn-two" }),
    ).toMatchObject({
      kind: "selected",
      connection: { id: "conn-two" },
    });
  });

  test("only an empty provider connection set yields no team connection", () => {
    expect(
      selectConnection(ConnectionSet.empty("team-a", "hunter"), request),
    ).toEqual({ kind: "none" });
    expect(
      selectConnection(ConnectionSet.empty("team-a", "hunter"), {
        ...request,
        connectionId: "missing",
      }),
    ).toEqual({ kind: "invalid_input", field: "account" });
  });

  test("missing, foreign-team, and wrong-provider selections never fall back to the default", () => {
    const state = twoConnections(true);
    const invalid = { kind: "invalid_input", field: "account" } as const;
    expect(
      selectConnection(state, { ...request, connectionId: "missing" }),
    ).toEqual(invalid);
    expect(
      selectConnection(state, {
        ...request,
        teamId: "team-b",
        connectionId: "conn-one",
      }),
    ).toEqual(invalid);
    expect(
      selectConnection(state, {
        ...request,
        provider: "other",
        connectionId: "conn-one",
      }),
    ).toEqual(invalid);
    expect(selectConnection(state, { ...request, teamId: "team-b" })).toEqual(
      invalid,
    );
  });

  test("a refused default asks for its repair instead of selecting another account or yielding none", () => {
    const state = invalidated(
      twoConnections(true),
      "conn-one",
      "credential_refused",
      now + 3,
    ).set;
    expect(selectConnection(state, request)).toEqual({
      kind: "needs_user_action",
      reason: "credential_refused",
      userAction: {
        kind: "connect_account",
        provider: "hunter",
        connection: "conn-one",
      },
    });
    expect(
      selectConnection(state, { ...request, connectionId: "conn-two" }).kind,
    ).toBe("selected");
  });

  test("a refused explicitly selected account does not fall back to the working default", () => {
    const state = invalidated(
      twoConnections(true),
      "conn-two",
      "authorization_revoked",
      now + 3,
    ).set;
    expect(
      selectConnection(state, { ...request, connectionId: "conn-two" }),
    ).toMatchObject({
      kind: "needs_user_action",
      reason: "authorization_revoked",
      userAction: { connection: "conn-two" },
    });
  });

  test("a deleted manual default asks for a new account, never picks another, and clears the tombstone on add", () => {
    const state = twoConnections(true).remove(alice, "conn-one", now + 3).set;
    // There is nothing to reauthorize: no connection is named in the action.
    const blocked = selectConnection(state, request);
    expect(blocked).toEqual({
      kind: "needs_user_action",
      reason: "deleted",
      userAction: { kind: "connect_account", provider: "hunter" },
    });
    const changed = state.setDefault(bob, "conn-two", now + 4).set;
    expect(selectConnection(changed, request)).toMatchObject({
      kind: "selected",
      connection: { id: "conn-two" },
    });
    const addedAfterDelete = state.add(
      bob,
      {
        id: "conn-three",
        name: "Replacement",
        authorization: { kind: "api_key", secretRef: "vault/three" },
      },
      now + 4,
    ).set;
    // Two live accounts remain and no manual default is set, so disambiguation is required.
    expect(selectConnection(addedAfterDelete, request)).toEqual({
      kind: "ambiguous",
      provider: "hunter",
      accounts: ["conn-two", "conn-three"],
    });
  });
});
