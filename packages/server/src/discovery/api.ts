import { type Context, Hono } from "hono";
import { schemaValidator } from "../lib/api-validation";
import type { CallerChecks, CallerEnvironment } from "../teams/caller-api";
import { problemResponse } from "./api-response";
import {
  accountsQuery,
  DEFAULT_LIMIT,
  discoverQuery,
  inspectQuery,
} from "./body";
import { teamConnections } from "./connections";
import { discover } from "./discover";
import type { DiscoveryServices } from "./find";
import { closestToInspect, inspect } from "./inspect";

/**
 * What an agent can ask before it calls: the catalog a level at a time, and what one capability or
 * operation takes and gives. A key asks, and what it is told is about its team.
 */
export function discoveryRoutes(
  { requireKey }: CallerChecks,
  services: (context: Context) => Promise<DiscoveryServices>,
  options: {
    /** An absolute HTTPS prefix that names this deployment's problem types. */
    readonly problemBaseUrl: string;
  },
): Hono<CallerEnvironment> {
  const { problemBaseUrl } = options;
  const app = new Hono<CallerEnvironment>();

  app.get(
    "/v1/discover",
    requireKey,
    schemaValidator("query", discoverQuery, () =>
      problemResponse(
        422,
        "invalid_input",
        "A parameter is not valid: topic is one of the topics and is not asked with a provider, provider is a provider's name, group needs a provider, limit is 1 to 200, cursor is the next of a page.",
        problemBaseUrl,
      ),
    ),
    async (context) => {
      const {
        topic,
        provider,
        group,
        limit = DEFAULT_LIMIT,
        cursor,
      } = context.req.valid("query");
      const found = await discover(
        await services(context),
        context.get("key").teamId,
        {
          limit,
          ...(topic === undefined ? {} : { topic }),
          ...(provider === undefined ? {} : { provider }),
          ...(group === undefined ? {} : { group }),
          ...(cursor === undefined ? {} : { cursor }),
        },
      );
      if (found.kind === "not_found")
        return context.json(
          {
            error: "not_found",
            ...(found.didYouMean === undefined || found.didYouMean.length === 0
              ? {}
              : { did_you_mean: found.didYouMean }),
          },
          404,
        );
      if (found.kind === "invalid_cursor")
        return problemResponse(
          422,
          "invalid_input",
          "The cursor is not valid for this page.",
          problemBaseUrl,
        );
      return context.json(found.result);
    },
  );

  app.get(
    "/v1/inspect",
    requireKey,
    schemaValidator("query", inspectQuery, () =>
      problemResponse(
        422,
        "invalid_input",
        "id is a capability (`people.email.find`) or an operation's address (`api.hunter.io/v2/email-finder`), as discover gives them. A provider is described by discover with provider.",
        problemBaseUrl,
      ),
    ),
    async (context) => {
      const given = await services(context);
      const teamId = context.get("key").teamId;
      const { id, method } = context.req.valid("query");
      const found = await inspect(given, teamId, id, method);
      if (found.kind === "not_found") {
        const near = await closestToInspect(given, teamId, id);
        return context.json(
          {
            error: "not_found",
            ...(near.length === 0 ? {} : { did_you_mean: near }),
          },
          404,
        );
      }
      if (found.kind === "invalid_method") {
        return problemResponse(
          422,
          "invalid_input",
          found.detail,
          problemBaseUrl,
        );
      }
      return context.json(found.result);
    },
  );

  app.get(
    "/v1/accounts",
    requireKey,
    schemaValidator("query", accountsQuery, () =>
      problemResponse(
        422,
        "invalid_input",
        "provider is a provider's name.",
        problemBaseUrl,
      ),
    ),
    async (context) => {
      const given = await services(context);
      const teamId = context.get("key").teamId;
      const now = (given.now ?? Date.now)();
      const { provider } = context.req.valid("query");
      const sets =
        provider === undefined
          ? await given.connections.list(teamId)
          : [await given.connections.load(teamId, provider)];
      const accounts = [...sets]
        .sort((a, b) => a.provider.localeCompare(b.provider))
        .flatMap((set) => teamConnections(set, now))
        .map((one) => ({
          id: one.id,
          name: one.name,
          provider: one.provider,
          state: one.state,
          default: one.isDefault,
        }));
      return context.json({ accounts });
    },
  );

  return app;
}
