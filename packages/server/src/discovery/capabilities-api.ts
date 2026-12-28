import type {
  CapabilityDetail,
  CapabilityList,
  CapabilitySummary,
} from "@duang-ai/api/management";
import { type Context, Hono } from "hono";
import type { CallerChecks, CallerEnvironment } from "../teams/caller-api";
import {
  type CapabilityView,
  findCapability,
  listCapabilities,
} from "./capabilities";
import type { DiscoveryServices } from "./find";

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const CAPABILITY_PATH = "[a-z][a-z0-9]*(?:\\.[a-z0-9]+)*";

function summaryView(found: CapabilityView): CapabilitySummary {
  const { capability } = found;
  return {
    name: capability.name,
    title: capability.meta.title,
    summary: capability.meta.summary,
    topics: [...capability.meta.topics],
    subject: capability.meta.subject,
    state: found.state,
    serving: found.serving.map((one) => ({
      provider: one.operation.provider,
      operation: one.operation.id,
      summary: one.operation.meta.summary,
      state: one.state,
    })),
  };
}

/**
 * What a team's agents can ask for without choosing a source, for a member in the console: the
 * capabilities some source serves, and one capability with what it takes and gives and the sources that serve
 * it, in the order a call asks them.
 */
export function capabilityRoutes(
  { requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<DiscoveryServices>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();

  app.get(
    `${team}/capabilities`,
    requireUser,
    requireMember,
    async (context) => {
      const capabilities = await listCapabilities(
        await services(context),
        context.get("member").actor.teamId,
      );
      const answer: CapabilityList = {
        capabilities: capabilities.map(summaryView),
      };
      return context.json(answer);
    },
  );

  app.get(
    `${team}/capabilities/:capability{${CAPABILITY_PATH}}`,
    requireUser,
    requireMember,
    async (context) => {
      const found = await findCapability(
        await services(context),
        context.get("member").actor.teamId,
        context.req.param("capability"),
      );
      if (found === undefined) return context.json({ error: "not_found" }, 404);
      const { capability } = found;
      const answer: CapabilityDetail = {
        ...summaryView(found),
        description: capability.meta.description,
        ...(capability.meta.notes === undefined
          ? {}
          : { notes: [...capability.meta.notes] }),
        input_schema: capability.input,
        output_schema: capability.output,
        examples: capability.examples.map((example) => ({
          input: example.input,
        })),
      };
      return context.json(answer);
    },
  );

  return app;
}
