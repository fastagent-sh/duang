import { decodeCallId } from "@duang-ai/engine/ids";
import { Result } from "effect";
import { type Context, Hono } from "hono";
import { answerErrors } from "../lib/api-error";
import { invalidBody, schemaValidator } from "../lib/api-validation";
import {
  type CallerChecks,
  type CallerEnvironment,
  teamErrors,
} from "../teams/caller-api";
import type { CallRouteServices } from "./api";
import { detailResponse, listResponse } from "./api-response";
import { DEFAULT_PAGE, listQuery } from "./body";
import { listCalls } from "./list";
import { loadCall, resultOf } from "./read";

/**
 * What the people of a team may see of what its keys did. It is the team's history as
 * `GET /v1/calls` gives it to a key, and one call as `GET /v1/calls/{id}` does, asked for with a
 * session instead, and with when it happened. A call holds no input, and its result is the team's
 * own, kept for a day: every member may see them.
 */
export function teamCallRoutes(
  { requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<CallRouteServices>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(teamErrors));

  app.get(
    "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}/activity",
    requireUser,
    requireMember,
    async (context) => {
      const { activity, execution } = await services(context);
      return context.json(
        await activity(
          context.req.param("teamId"),
          (execution.now ?? Date.now)(),
        ),
      );
    },
  );

  app.get(
    "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}/calls",
    requireUser,
    requireMember,
    schemaValidator("query", listQuery, invalidBody),
    async (context) => {
      const { limit = DEFAULT_PAGE, cursor } = context.req.valid("query");
      const teamId = context.req.param("teamId");
      if (teamId === undefined) throw new Error("Route has no teamId");
      const { execution, callers } = await services(context);
      const listed = await listCalls(
        execution,
        teamId,
        { limit, ...(cursor === undefined ? {} : { cursor }) },
        (execution.now ?? Date.now)(),
      );
      if (listed.kind === "invalid_cursor")
        return context.json({ error: "invalid_request", field: "cursor" }, 400);
      const known = await callers.of(teamId, [
        ...new Set(listed.calls.map((call) => call.keyId)),
      ]);
      return listResponse(listed, known);
    },
  );

  app.get(
    "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}/calls/:callId",
    requireUser,
    requireMember,
    async (context) => {
      const teamId = context.req.param("teamId");
      if (teamId === undefined) throw new Error("Route has no teamId");
      const parsedId = decodeCallId(context.req.param("callId"));
      // Another team's call is the same as one that does not exist.
      if (Result.isFailure(parsedId))
        return context.json({ error: "not_found" }, 404);
      const { execution, callers } = await services(context);
      const at = (execution.now ?? Date.now)();
      const call = await loadCall(execution, teamId, parsedId.success, at);
      if (call === undefined) return context.json({ error: "not_found" }, 404);
      const caller = (await callers.of(teamId, [call.keyId])).get(call.keyId);
      if (caller === undefined) throw new Error("A call's caller was not told");
      return detailResponse(
        await resultOf(execution.results, call, at),
        { createdAt: call.receivedAt, finishedAt: call.snapshot().finishedAt },
        caller,
      );
    },
  );

  return app;
}
