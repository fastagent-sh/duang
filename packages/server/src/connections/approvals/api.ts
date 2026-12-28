import { Redacted } from "effect";
import { type Context, Hono } from "hono";
import { answerErrors, apiError } from "../../lib/api-error";
import {
  invalidBody,
  limitBody,
  requireJson,
  schemaValidator,
} from "../../lib/api-validation";
import {
  type CallerChecks,
  type CallerEnvironment,
  teamErrors,
} from "../../teams/caller-api";
import { connectionErrors, connectionView } from "../api";
import { ConnectionError } from "../error";
import { providerView } from "../links/api";
import type { ConnectionLinkServices } from "../links/link";
import { TOKEN_ALPHABET, TOKEN_LENGTH } from "../links/token";
import { teamConnections } from "../team-connections";
import {
  type ConnectionApprovalServices,
  findApproval,
  finishApproval,
  startApproval,
} from "./approval";
import { approvalAnswerBody, teamOAuthAppBody } from "./body";

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const oauthAppPath = `${team}/oauth-apps/:app{[a-z][a-z0-9-]{0,31}}`;
const link = `/v1/connection-links/:token{[${TOKEN_ALPHABET}]{${TOKEN_LENGTH}}}`;

/**
 * Connecting a provider by approving it there. The link's page starts an approval and sends the
 * member to the provider; the provider sends them back to the console, whose page hands what it
 * was given to the second route.
 */
export function connectionApprovalRoutes(
  { requireOrigin, requireUser, requireMember, requireManager }: CallerChecks,
  services: (context: Context) => Promise<{
    readonly approvals: ConnectionApprovalServices;
    readonly links: ConnectionLinkServices;
  }>,
  /** The console's origin, where a link's page lives. */
  appOrigin: string,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  // Membership is checked against the link's or the approval's team, so its refusals are answered here.
  app.onError(answerErrors(connectionErrors, teamErrors));

  app.post(`${link}/approval`, requireOrigin, requireUser, async (context) => {
    // An old console requesting narrower access must never start a team grant.
    if (context.req.query("access") !== undefined)
      throw apiError(400, "invalid_request", "access");
    const { approvals, links } = await services(context);
    const token = context.req.param("token");
    const found =
      token === undefined ? undefined : await links.links.find(token);
    // A person who is not a member of the link's team finds the same as for no link.
    if (found === undefined) throw new ConnectionError({ code: "not_found" });
    const membership = await context.get("user").member(found.teamId);
    const { url } = await startApproval(approvals, membership.actor, found);
    return context.json({ url }, 201);
  });

  app.post(
    "/v1/connection-approvals",
    requireOrigin,
    requireUser,
    requireJson,
    limitBody,
    schemaValidator("json", approvalAnswerBody, invalidBody),
    async (context) => {
      const { approvals } = await services(context);
      const { state, ...answer } = context.req.valid("json");
      const found = await findApproval(approvals, state);
      if (found === undefined) throw new ConnectionError({ code: "gone" });
      const user = context.get("user");
      const membership = await user.member(found.approval.teamId);
      const member = membership.actor;
      const {
        outcome,
        link: used,
        provider,
      } = await finishApproval(approvals, member, found, answer);
      const team = (await user.list()).find(
        (candidate) => candidate.id === member.teamId,
      );
      if (team === undefined) throw new ConnectionError({ code: "not_found" });
      const common = {
        team: { id: team.id, name: team.name },
        provider: providerView(provider),
      };
      if (outcome.kind !== "connected")
        return context.json({
          ...common,
          ...outcome,
          // The link is still pending, so the member can set out again from it.
          link_url: `${appOrigin}/connect/${used.token}`,
        });
      const listing = (
        await teamConnections(
          approvals.connections,
          approvals.credentials,
          member,
        ).list()
      ).find((entry) => entry.connection.id === outcome.connectionId);
      if (listing === undefined) throw new Error("A new connection is missing");
      return context.json({
        ...common,
        kind: "connected",
        connection: connectionView(listing),
      });
    },
  );

  app.get(oauthAppPath, requireUser, requireMember, async (context) => {
    const appName = context.req.param("app");
    if (appName === undefined) throw new Error("Route has no app");
    const teamId = context.get("member").actor.teamId;
    const { approvals } = await services(context);
    const known = (await approvals.providers.list(teamId)).some(
      (provider) =>
        provider.oauthApp?.app === appName &&
        provider.oauthApp.ownership === "team",
    );
    if (!known) throw new ConnectionError({ code: "unknown_provider" });
    const meta =
      approvals.credentials.getTeamOAuthApp === undefined
        ? { configured: false as const }
        : await approvals.credentials.getTeamOAuthApp(teamId, appName);
    return context.json({
      app: appName,
      configured: meta.configured,
      client_id: meta.configured ? meta.clientId : null,
      redirect_uri: approvals.redirectUri,
    });
  });

  app.put(
    oauthAppPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    requireJson,
    limitBody,
    schemaValidator("json", teamOAuthAppBody, invalidBody),
    async (context) => {
      const appName = context.req.param("app");
      if (appName === undefined) throw new Error("Route has no app");
      const teamId = context.get("member").actor.teamId;
      const { approvals } = await services(context);
      const known = (await approvals.providers.list(teamId)).some(
        (provider) =>
          provider.oauthApp?.app === appName &&
          provider.oauthApp.ownership === "team",
      );
      if (!known || approvals.credentials.setTeamOAuthApp === undefined)
        throw new ConnectionError({ code: "unknown_provider" });
      const body = context.req.valid("json");
      await approvals.credentials.setTeamOAuthApp({
        teamId,
        app: appName,
        clientId: body.client_id.trim(),
        clientSecret: Redacted.make(body.client_secret),
      });
      return context.json({
        app: appName,
        configured: true,
        client_id: body.client_id.trim(),
        redirect_uri: approvals.redirectUri,
      });
    },
  );

  app.delete(
    oauthAppPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    async (context) => {
      const appName = context.req.param("app");
      if (appName === undefined) throw new Error("Route has no app");
      const teamId = context.get("member").actor.teamId;
      const { approvals } = await services(context);
      const known = (await approvals.providers.list(teamId)).some(
        (provider) =>
          provider.oauthApp?.app === appName &&
          provider.oauthApp.ownership === "team",
      );
      if (!known || approvals.credentials.deleteTeamOAuthApp === undefined)
        throw new ConnectionError({ code: "unknown_provider" });
      await approvals.credentials.deleteTeamOAuthApp(teamId, appName);
      return context.body(null, 204);
    },
  );

  return app;
}
