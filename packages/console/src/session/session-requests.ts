import { isRecord, RequestError, request, requestDone } from "../lib/http";

export interface Session {
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly name: string;
    readonly image: string | null;
    /** Administers the accounts of this deployment. */
    readonly administrator: boolean;
  };
}

function isOptionalNullableString(
  value: unknown,
): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}

/**
 * Who is signed in, or `null` when nobody is. Sign-in is not in the management contract, so what
 * it answers is checked here.
 */
export async function fetchSession(): Promise<Session | null> {
  const raw = await request<unknown>({
    method: "GET",
    path: "/api/auth/get-session",
  });
  if (raw === null) return null;
  if (!isRecord(raw) || !isRecord(raw.user)) {
    throw new RequestError({ kind: "unexpected" });
  }
  const user = raw.user;
  if (
    typeof user.id !== "string" ||
    typeof user.email !== "string" ||
    typeof user.name !== "string" ||
    !isOptionalNullableString(user.image) ||
    !isOptionalNullableString(user.role)
  ) {
    throw new RequestError({ kind: "unexpected" });
  }
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image ?? null,
      administrator: user.role === "admin",
    },
  };
}

/**
 * Signs in. When the person came from an app that asks to use duang, the signed part of the address
 * they came by goes with it, and the server answers where to take them next, which is given back.
 */
export async function signIn(
  email: string,
  password: string,
  oauthQuery?: string,
): Promise<string | undefined> {
  const answered = await request<unknown>({
    method: "POST",
    path: "/api/auth/sign-in/email",
    body: {
      email,
      password,
      ...(oauthQuery === undefined ? {} : { oauth_query: oauthQuery }),
    },
  });
  if (
    isRecord(answered) &&
    answered.redirect === true &&
    typeof answered.url === "string"
  ) {
    return answered.url;
  }
  return undefined;
}

export function signOut(): Promise<void> {
  return requestDone({
    method: "POST",
    path: "/api/auth/sign-out",
    body: {},
  });
}
