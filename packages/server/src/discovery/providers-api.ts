import type {
  Injection as ApiInjection,
  OperationDetail,
  ProviderDetail,
  ProviderList,
  ProviderRegistration,
  TeamProvider,
} from "@duang-ai/api/management";
import type { Injection } from "@duang-ai/engine/definition";
import { type Context, Hono } from "hono";
import type { CallerChecks, CallerEnvironment } from "../teams/caller-api";
import { OPERATION_PATH, PROVIDER_PATH } from "./body";
import type { DiscoveryServices } from "./find";
import {
  findOperation,
  findProvider,
  listProviders,
  type TeamProviderEntry,
} from "./providers";

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";

function isApiInjection(item: Injection): item is ApiInjection {
  return (
    item.in === "basic" ||
    (item.in !== "path" && item.in !== "host" && "value" in item)
  );
}

function registrationView(
  entry: TeamProviderEntry,
): ProviderRegistration | undefined {
  const stored = entry.registration;
  if (stored === undefined) return undefined;
  return {
    base_url: stored.input.baseUrl,
    fields: entry.provider.auth?.fields.map((field) => field.name) ?? [],
    inject: stored.input.inject.filter(isApiInjection),
    created_by: stored.registrant,
    created_at: new Date(stored.createdAt).toISOString(),
    operations: entry.provider.operations.map((operation) => ({
      name: operation.name,
      method: operation.request.method,
      path: operation.request.path,
      effect: operation.effect,
      summary: operation.meta.summary,
    })),
    operations_imported_at:
      stored.input.imported === undefined
        ? null
        : new Date(stored.input.imported.at).toISOString(),
  };
}

function providerView(entry: TeamProviderEntry): TeamProvider {
  const { provider } = entry;
  const meta = provider.meta;
  const registration = registrationView(entry);
  return {
    name: provider.name,
    title: meta?.title ?? provider.name,
    ...(meta?.summary === undefined ? {} : { summary: meta.summary }),
    ...(meta?.logo === undefined ? {} : { logo: meta.logo }),
    ...(meta?.topics === undefined ? {} : { topics: [...meta.topics] }),
    ...(meta?.ask === undefined
      ? {}
      : { asks: meta.ask.map((one) => one.say) }),
    kind: entry.kind,
    custom: entry.custom,
    connection: entry.connection,
    state: entry.state,
    ...(registration === undefined ? {} : { registration }),
  };
}

export function providerRoutes(
  { requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<DiscoveryServices>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();

  app.get(`${team}/providers`, requireUser, requireMember, async (context) => {
    const all = await listProviders(
      await services(context),
      context.get("member").actor.teamId,
    );
    const customOnly = context.req.query("custom") === "true";
    const listed = customOnly ? all.filter((entry) => entry.custom) : all;
    const answer: ProviderList = { providers: listed.map(providerView) };
    return context.json(answer);
  });

  app.get(
    `${team}/providers/status`,
    requireUser,
    requireMember,
    async (context) => {
      const providers = await listProviders(
        await services(context),
        context.get("member").actor.teamId,
      );
      return context.json({
        statuses: providers.map((entry) =>
          entry.custom
            ? providerView(entry)
            : {
                name: entry.provider.name,
                connection: entry.connection,
                state: entry.state,
              },
        ),
      });
    },
  );

  app.get(
    `${team}/providers/:name{${PROVIDER_PATH}}`,
    requireUser,
    requireMember,
    async (context) => {
      const found = await findProvider(
        await services(context),
        context.get("member").actor.teamId,
        context.req.param("name"),
      );
      if (found === undefined) return context.json({ error: "not_found" }, 404);
      const { meta } = found.provider.provider;
      const answer: ProviderDetail = {
        provider: providerView(found.provider),
        ...(meta?.ask === undefined ? {} : { ask: [...meta.ask] }),
        ...(meta?.limits === undefined ? {} : { limits: [...meta.limits] }),
        operations: found.operations.map((operation) => ({
          id: operation.id,
          name: operation.name,
          method: operation.request.method,
          summary: operation.meta.summary,
          ...(operation.meta.group === undefined
            ? {}
            : { group: operation.meta.group }),
          effect: operation.effect,
        })),
      };
      return context.json(answer);
    },
  );

  app.get(
    `${team}/providers/:name{${PROVIDER_PATH}}/operations/:operation{${OPERATION_PATH}}`,
    requireUser,
    requireMember,
    async (context) => {
      const operation = await findOperation(
        await services(context),
        context.get("member").actor.teamId,
        context.req.param("name"),
        context.req.param("operation"),
      );
      if (operation === undefined)
        return context.json({ error: "not_found" }, 404);
      const { meta, input, output, examples } = operation;
      const answer: OperationDetail = {
        id: operation.id,
        method: operation.request.method,
        summary: meta.summary,
        description: meta.description,
        ...(meta.notes === undefined ? {} : { notes: [...meta.notes] }),
        ...(meta.group === undefined ? {} : { group: meta.group }),
        effect: operation.effect,
        input_schema: input,
        ...(output === undefined ? {} : { output_schema: output }),
        examples: (examples ?? []).map((example) => ({ input: example.input })),
        paginated: operation.pagination !== undefined,
      };
      return context.json(answer);
    },
  );

  return app;
}
