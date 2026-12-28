import { formatUsd } from "@duang-ai/engine/money";
import type { Context } from "hono";
import { Hono } from "hono";
import type { TeamFacts } from "../../discovery/find";
import { answerErrors } from "../../lib/api-error";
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
} from "../caller-api";
import { keyBody } from "./body";
import type { TeamKey } from "./key";

function keyView(key: TeamKey) {
  return {
    id: key.id,
    name: key.name,
    kind: key.kind,
    start: key.start,
    created_at: key.createdAt.toISOString(),
    last_used_at: key.lastUsedAt?.toISOString() ?? null,
    created_by: key.createdBy,
  };
}

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const keyPath = `${team}/keys/:keyId{[A-Za-z0-9_-]{1,64}}` as const;

export function keyRoutes(
  { requireOrigin, requireUser, requireKey, requireMember }: CallerChecks,
  teamOf?: (
    context: Context<CallerEnvironment>,
  ) => Promise<
    ((teamId: string) => Promise<TeamFacts | undefined>) | undefined
  >,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(teamErrors));

  app.post(
    `${team}/keys`,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitBody,
    schemaValidator("json", keyBody, invalidBody, { excess: "ignore" }),
    async (context) => {
      const { name } = context.req.valid("json");
      const created = await context.get("member").keys.create(name);
      return context.json(
        { ...keyView(created.key), key: created.secret },
        201,
      );
    },
  );

  app.get(`${team}/keys`, requireUser, requireMember, async (context) => {
    return context.json({
      keys: (await context.get("member").keys.list()).map(keyView),
    });
  });

  app.patch(
    keyPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitBody,
    schemaValidator("json", keyBody, invalidBody, { excess: "ignore" }),
    async (context) => {
      const keyId = context.req.param("keyId");
      if (keyId === undefined) throw new Error("Route has no keyId");
      const { name } = context.req.valid("json");
      return context.json(
        keyView(await context.get("member").keys.rename(keyId, name)),
      );
    },
  );

  app.delete(
    keyPath,
    requireOrigin,
    requireUser,
    requireMember,
    async (context) => {
      await context.get("member").keys.revoke(context.req.param("keyId"));
      return context.body(null, 204);
    },
  );

  app.get("/v1/whoami", requireKey, async (context) => {
    const principal = context.get("key");
    const lookup = teamOf === undefined ? undefined : await teamOf(context);
    const facts =
      lookup === undefined
        ? undefined
        : await lookup(principal.teamId).catch(() => undefined);
    return context.json({
      team_id: principal.teamId,
      ...(facts === undefined ? {} : { team_name: facts.name }),
      key_id: principal.keyId,
      ...(facts?.balance === undefined
        ? {}
        : { balance_usd: formatUsd(facts.balance) }),
    });
  });

  return app;
}
