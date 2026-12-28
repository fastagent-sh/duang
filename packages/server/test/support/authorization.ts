import type { Harness, Person } from "./harness";
import { json } from "./teams";

export const RESOURCE = "http://localhost:3000/mcp";
export const REDIRECT = "http://127.0.0.1:33418/callback";
const APP = "http://localhost:5173";

function base64url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/** What a client sends to prove, when it asks for tokens, that it is the one that asked for the code. */
export async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return { verifier, challenge: base64url(digest) };
}

/**
 * What a page of the console sends back to the server with each answer: the part of its own
 * address that the server signed, and nothing the page added.
 */
export function signedQuery(address: string): string {
  const params = new URL(address).searchParams;
  const signed = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);
  return new URLSearchParams(
    [...params].filter(([name]) => signed.has(name)),
  ).toString();
}

export interface Registered {
  readonly clientId: string;
}

/** Registers a client as an MCP client does: with no one signed in, and no origin. */
export async function register(
  h: Harness,
  overrides: Record<string, unknown> = {},
): Promise<Response> {
  return h.post(
    "/api/auth/oauth2/register",
    {
      client_name: "Test client",
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      ...overrides,
    },
    { origin: null },
  );
}

export async function registered(h: Harness): Promise<Registered> {
  const response = await register(h);
  if (response.status !== 201)
    throw new Error(`Registering returned ${response.status}`);
  return { clientId: (await json<{ client_id: string }>(response)).client_id };
}

/** One client's request for access, as far as the person has taken it. */
export class Authorization {
  readonly state = crypto.randomUUID();
  verifier = "";
  /** The address the person was last sent to, and so the signed query to answer with. */
  location = "";

  constructor(
    readonly h: Harness,
    readonly client: Registered,
    readonly person: Person,
  ) {}

  async start(
    overrides: Record<string, string | undefined> = {},
  ): Promise<Response> {
    const { verifier, challenge } = await pkce();
    this.verifier = verifier;
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries({
      response_type: "code",
      client_id: this.client.clientId,
      redirect_uri: REDIRECT,
      scope: "mcp offline_access",
      state: this.state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: RESOURCE,
      ...overrides,
    }))
      if (value !== undefined) query.set(name, value);
    const response = await this.h.get(`/api/auth/oauth2/authorize?${query}`, {
      cookie: this.person.cookie,
    });
    this.location = response.headers.get("location") ?? "";
    return response;
  }

  /** The console's page for choosing the team: what it sends when the person has. */
  async choose(teamId: string): Promise<Response> {
    return this.h.post(
      "/api/auth/oauth2/choose-team",
      { team_id: teamId },
      { cookie: this.person.cookie },
    );
  }

  async continue(): Promise<Response> {
    const response = await this.h.post(
      "/api/auth/oauth2/continue",
      { postLogin: true, oauth_query: signedQuery(this.location) },
      { cookie: this.person.cookie },
    );
    if (response.status === 200)
      this.location = ((await response.clone().json()) as { url: string }).url;
    return response;
  }

  async answer(accept: boolean, teamId: string | undefined): Promise<Response> {
    return this.h.post(
      "/api/auth/oauth2/consent",
      {
        accept,
        oauth_query: signedQuery(this.location),
        ...(teamId === undefined ? {} : { team_id: teamId }),
      },
      { cookie: this.person.cookie },
    );
  }

  /** The code the client was sent back with, once the person has approved. */
  static async codeOf(response: Response): Promise<string> {
    const { url } = await json<{ url: string }>(response);
    const code = new URL(url).searchParams.get("code");
    if (code === null) throw new Error(`The client was sent to ${url}`);
    return code;
  }

  /**
   * Everything the person does, in the order the console has them do it. A client the person has
   * approved for this team before is not asked about again, and goes straight back with a code.
   */
  async approve(teamId: string): Promise<string> {
    const started = await this.start();
    if (started.status !== 302)
      throw new Error(`Authorizing returned ${started.status}`);
    await this.choose(teamId);
    const continued = await this.continue();
    if (continued.status !== 200)
      throw new Error(`Continuing returned ${continued.status}`);
    if (new URL(this.location).pathname !== "/oauth/consent") {
      const code = new URL(this.location).searchParams.get("code");
      if (code === null)
        throw new Error(`The client was sent to ${this.location}`);
      return code;
    }
    const answered = await this.answer(true, teamId);
    if (answered.status !== 200)
      throw new Error(`Approving returned ${answered.status}`);
    return Authorization.codeOf(answered);
  }

  async redeem(
    code: string,
    overrides: Record<string, string> = {},
  ): Promise<Response> {
    return this.h.post("/api/auth/oauth2/token", undefined, {
      origin: null,
      contentType: "application/x-www-form-urlencoded",
      raw: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT,
        client_id: this.client.clientId,
        code_verifier: this.verifier,
        resource: RESOURCE,
        ...overrides,
      }).toString(),
    });
  }
}

export interface Tokens {
  readonly access_token: string;
  readonly refresh_token?: string;
  readonly token_type: string;
  readonly expires_in: number;
  readonly scope: string;
}

export const APP_ORIGIN = APP;
