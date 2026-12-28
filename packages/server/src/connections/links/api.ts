import { Redacted } from "effect";
import { type Context, Hono } from "hono";
import type { MemberActor } from "../../lib/actor";
import { answerErrors } from "../../lib/api-error";
import {
  invalidBody,
  limitBody,
  requireJson,
  schemaValidator,
} from "../../lib/api-validation";
import type { ConnectableProvider } from "../../providers/directory";
import {
  type CallerChecks,
  type CallerEnvironment,
  teamErrors,
} from "../../teams/caller-api";
import { connectionErrors, connectionView } from "../api";
import { ConnectionError } from "../error";
import { teamConnections } from "../team-connections";
import { apiKeyBody, connectionLinkBody } from "./body";
import {
  type ConnectionLinkServices,
  type ConnectionLinks,
  connectionLinks,
} from "./link";
import { TOKEN_ALPHABET, TOKEN_LENGTH } from "./token";

/** What a person is shown to pick a provider and to know where its secret comes from. */
export function providerView(provider: ConnectableProvider) {
  return {
    name: provider.name,
    title: provider.title,
    kind: provider.kind,
    fields: provider.fields,
    supports_oauth: provider.supportsOAuth,
    supports_api_key: provider.supportsApiKey,
    ...(provider.oauthApp === undefined
      ? {}
      : { oauth_app: provider.oauthApp }),
    ...(provider.topics === undefined ? {} : { topics: provider.topics }),
    ...(provider.logo === undefined ? {} : { logo: provider.logo }),
    ...(provider.keySource === undefined
      ? {}
      : {
          key_source: {
            url: provider.keySource.url,
            steps: provider.keySource.steps,
          },
        }),
  };
}

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
// Anything that is not made of the token's characters, of its length, cannot be one, so it is simply
// not found.
const link = `/v1/connection-links/:token{[${TOKEN_ALPHABET}]{${TOKEN_LENGTH}}}`;

export function connectionLinkRoutes(
  { requireOrigin, requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<ConnectionLinkServices>,
  /** The console's origin, where a link's page lives. */
  appOrigin: string,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  // Following a link checks membership against the link's team, so its refusals are answered here.
  app.onError(answerErrors(connectionErrors, teamErrors));

  async function linksOf(
    context: Context<CallerEnvironment>,
    member: MemberActor,
  ): Promise<ConnectionLinks> {
    return connectionLinks(await services(context), member);
  }

  // A link names its team, so the team comes from the link and the member is checked against it.
  // A person who is not a member of that team finds the same `not_found` as for a link that does
  // not exist.
  async function memberOfLink(context: Context<CallerEnvironment>) {
    const token = context.req.param("token");
    if (token === undefined) throw new Error("Route has no token");
    const found = await (await services(context)).links.find(token);
    if (found === undefined) throw new ConnectionError({ code: "not_found" });
    const user = context.get("user");
    const membership = await user.member(found.teamId);
    return { token, teamId: found.teamId, user, member: membership.actor };
  }

  app.post(
    `${team}/connection-links`,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitBody,
    schemaValidator("json", connectionLinkBody, invalidBody),
    async (context) => {
      const { provider, repairs } = context.req.valid("json");
      const links = await linksOf(context, context.get("member").actor);
      const opened = await links.open(provider, repairs);
      return context.json(
        {
          url: `${appOrigin}/connect/${opened.link.token}`,
          provider: opened.provider.name,
          expires_at: new Date(opened.link.expiresAt).toISOString(),
        },
        opened.reused ? 200 : 201,
      );
    },
  );

  // What the person can pick from to start a link: the catalog's providers and the team's own that
  // take a credential.
  app.get(
    `${team}/connectable-providers`,
    requireUser,
    requireMember,
    async (context) => {
      const { providers } = await services(context);
      return context.json({
        providers: (
          await providers.list(context.get("member").actor.teamId)
        ).map(providerView),
      });
    },
  );

  app.get(link, requireUser, async (context) => {
    const { token, teamId, user, member } = await memberOfLink(context);
    const linkServices = await services(context);
    const links = connectionLinks(linkServices, member);
    const { link: found, provider } = await links.describe(token);
    const teamName = (await user.list()).find(
      (candidate) => candidate.id === teamId,
    )?.name;
    if (teamName === undefined)
      throw new ConnectionError({ code: "not_found" });
    let oauthAppState:
      | {
          readonly app: string;
          readonly configured: boolean;
          readonly client_id: string | null;
          readonly redirect_uri: string;
        }
      | undefined;
    if (
      provider.oauthApp?.ownership === "team" &&
      linkServices.credentials.getTeamOAuthApp !== undefined
    ) {
      const meta = await linkServices.credentials.getTeamOAuthApp(
        teamId,
        provider.oauthApp.app,
      );
      oauthAppState = {
        app: provider.oauthApp.app,
        configured: meta.configured,
        client_id: meta.configured ? meta.clientId : null,
        redirect_uri: `${appOrigin}/connect/callback`,
      };
    }
    return context.json({
      team: { id: teamId, name: teamName },
      provider: providerView(provider),
      expires_at: new Date(found.expiresAt).toISOString(),
      // The page has to say so: a connection is for everyone on the team, including a personal account.
      // Set when following the link replaces the secret of a connection that stopped working.
      repairs: found.repairs ?? null,
      wanted: found.wanted ?? null,
      shared_with_team: true,
      ...(oauthAppState === undefined ? {} : { oauth_app: oauthAppState }),
    });
  });

  app.post(
    `${link}/api-key`,
    requireOrigin,
    requireUser,
    requireJson,
    limitBody,
    schemaValidator("json", apiKeyBody, invalidBody),
    async (context) => {
      const { token, member } = await memberOfLink(context);
      const given = context.req.valid("json");
      const links = await linksOf(context, member);
      const made = await links.complete(token, {
        secret: Redacted.make(given.secret),
        ...(given.name === undefined ? {} : { name: given.name }),
      });
      const { connections, credentials } = await services(context);
      const listing = (
        await teamConnections(connections, credentials, member).list()
      ).find((entry) => entry.connection.id === made.connectionId);
      if (listing === undefined) throw new Error("A new connection is missing");
      return context.json(connectionView(listing), 201);
    },
  );

  return app;
}
