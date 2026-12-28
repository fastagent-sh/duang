import { isRecord, RequestError, request, requestDone } from "../lib/http";

/** A person who can sign in to this deployment. */
export interface User {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /** Administers the accounts of this deployment. */
  readonly administrator: boolean;
  /** Cannot sign in until unbanned. */
  readonly banned: boolean;
  readonly created_at: string;
}

/** How many people one request asks for. */
export const PAGE = 50;

const admin = (action: string) => `/api/auth/admin/${action}`;

/**
 * The people from the `offset`th on, newest first, whose email contains `search`, and how many
 * people there are that match.
 */
export async function listUsers(
  search: string,
  offset: number,
): Promise<{ users: User[]; total: number }> {
  const query = new URLSearchParams({
    limit: String(PAGE),
    offset: String(offset),
    sortBy: "createdAt",
    sortDirection: "desc",
  });
  if (search !== "") {
    query.set("searchValue", search);
    query.set("searchField", "email");
    query.set("searchOperator", "contains");
  }
  const raw = await request<unknown>({
    method: "GET",
    path: `${admin("list-users")}?${query}`,
  });
  if (
    !isRecord(raw) ||
    !Array.isArray(raw.users) ||
    typeof raw.total !== "number" ||
    !Number.isFinite(raw.total)
  ) {
    throw new RequestError({ kind: "unexpected" });
  }
  const users: User[] = [];
  for (const one of raw.users) {
    if (
      !isRecord(one) ||
      typeof one.id !== "string" ||
      typeof one.name !== "string" ||
      typeof one.email !== "string" ||
      typeof one.createdAt !== "string" ||
      (one.role !== undefined &&
        one.role !== null &&
        typeof one.role !== "string") ||
      (one.banned !== undefined &&
        one.banned !== null &&
        typeof one.banned !== "boolean")
    ) {
      throw new RequestError({ kind: "unexpected" });
    }
    users.push({
      id: one.id,
      name: one.name,
      email: one.email,
      administrator: one.role === "admin",
      banned: one.banned === true,
      created_at: one.createdAt,
    });
  }
  return { total: raw.total, users };
}

/** Makes an account that can sign in at once, with a password the person is given. */
export function createUser(
  email: string,
  name: string,
  password: string,
): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("create-user"),
    body: { email, name: name.trim() === "" ? email : name.trim(), password },
  });
}

/**
 * Sets a password, and ends every session of the person, who may have forgotten it for a reason:
 * someone else may be signed in with it.
 */
export async function resetPassword(
  userId: string,
  newPassword: string,
): Promise<void> {
  await requestDone({
    method: "POST",
    path: admin("set-user-password"),
    body: { userId, newPassword },
  });
  await signOutEverywhere(userId);
}

export function setAdministrator(
  userId: string,
  administrator: boolean,
): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("set-role"),
    body: { userId, role: administrator ? "admin" : "user" },
  });
}

/** Stops the person signing in, and ends their sessions. */
export function ban(userId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("ban-user"),
    body: { userId },
  });
}

export function unban(userId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("unban-user"),
    body: { userId },
  });
}

export function signOutEverywhere(userId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("revoke-user-sessions"),
    body: { userId },
  });
}

export function removeUser(userId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: admin("remove-user"),
    body: { userId },
  });
}
