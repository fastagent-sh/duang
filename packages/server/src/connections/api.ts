import { type Context, Hono } from "hono";
import {
  answerErrors,
  apiError,
  type ErrorTranslation,
} from "../lib/api-error";
import {
  invalidBody,
  limitBody,
  requireJson,
  schemaValidator,
} from "../lib/api-validation";
import type { CallerChecks, CallerEnvironment } from "../teams/caller-api";
import { connectionBody } from "./body";
import { ConnectionError } from "./error";
import {
  ConnectionConflict,
  type ConnectionStore,
  type SecretDisposal,
} from "./store";
import {
  type ConnectionListing,
  type TeamConnections,
  teamConnections,
} from "./team-connections";

// Nothing about the authorization except what a person needs to tell connections apart: the
// secret reference is internal and the credential is never readable.
export function connectionView({ connection, isDefault }: ConnectionListing) {
  const { authorization, state } = connection;
  return {
    id: connection.id,
    provider: connection.provider,
    name: connection.name,
    kind: authorization.kind,
    account: authorization.account ?? null,
    scopes: authorization.kind === "oauth" ? authorization.scopes : null,
    state:
      state.kind === "needs_authorization"
        ? { kind: state.kind, reason: state.reason }
        : { kind: state.kind },
    is_default: isDefault,
    expires_at:
      authorization.expiresAt === undefined
        ? null
        : new Date(authorization.expiresAt).toISOString(),
    created_by: connection.createdBy,
    created_at: new Date(connection.createdAt).toISOString(),
  };
}

/** What a team's connections need of one request. */
export interface ConnectionRouteServices {
  readonly connections: ConnectionStore;
  readonly credentials: SecretDisposal;
}

export const connectionErrors: ErrorTranslation = (error) => {
  if (error instanceof ConnectionConflict) return apiError(409, "conflict");
  if (!(error instanceof ConnectionError)) return undefined;
  switch (error.code) {
    case "not_found":
      return apiError(404, "not_found");
    case "gone":
      return apiError(410, "gone");
    case "unknown_provider":
      return apiError(400, "invalid_request", "provider");
    case "invalid_secret":
      return apiError(400, "invalid_request", "secret");
    case "invalid_name":
      return apiError(400, "invalid_request", "name");
  }
};

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const connectionPath =
  `${team}/connections/:connectionId{[A-Za-z0-9_-]{1,64}}` as const;

export function connectionRoutes(
  { requireOrigin, requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<ConnectionRouteServices>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(connectionErrors));

  // Built only from a membership the session and team checks have produced.
  async function connectionsOf(
    context: Context<CallerEnvironment>,
  ): Promise<TeamConnections> {
    const { connections, credentials } = await services(context);
    return teamConnections(
      connections,
      credentials,
      context.get("member").actor,
    );
  }

  app.get(
    `${team}/connections`,
    requireUser,
    requireMember,
    async (context) => {
      const connections = await connectionsOf(context);
      const listed = await connections.list();
      return context.json({ connections: listed.map(connectionView) });
    },
  );

  app.patch(
    connectionPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitBody,
    schemaValidator("json", connectionBody, invalidBody),
    async (context) => {
      const id = context.req.param("connectionId");
      if (id === undefined) throw new Error("Route has no connectionId");
      const body = context.req.valid("json");
      const connections = await connectionsOf(context);
      return context.json(
        connectionView(
          "name" in body
            ? await connections.rename(id, body.name)
            : await connections.makeDefault(id),
        ),
      );
    },
  );

  app.delete(
    connectionPath,
    requireOrigin,
    requireUser,
    requireMember,
    async (context) => {
      const connections = await connectionsOf(context);
      await connections.remove(context.req.param("connectionId"));
      return context.body(null, 204);
    },
  );

  return app;
}
