import { type Context, Hono } from "hono";
import {
  answerErrors,
  apiError,
  type ErrorTranslation,
} from "../../lib/api-error";
import {
  invalidBody,
  limitBody,
  requireJson,
  schemaValidator,
} from "../../lib/api-validation";
import type { CallerChecks, CallerEnvironment } from "../../teams/caller-api";
import { customProviderBody, importBody, limitDocument } from "./body";
import {
  CustomProviderError,
  type CustomProviderListing,
  type CustomProviderServices,
  type CustomProviders,
  customProviders,
} from "./registry";

// The injection templates are shown: `Bearer {key}` names where a secret goes and holds none.
function providerView(listing: CustomProviderListing) {
  return {
    name: listing.provider.name,
    base_url: listing.input.baseUrl,
    fields: listing.provider.auth?.fields.map((field) => field.name) ?? [],
    inject: listing.input.inject,
    created_by: listing.registrant,
    created_at: new Date(listing.createdAt).toISOString(),
    operations: listing.provider.operations.map((operation) => ({
      name: operation.name,
      method: operation.request.method,
      path: operation.request.path,
      effect: operation.effect,
      summary: operation.meta.summary,
    })),
    operations_imported_at:
      listing.input.imported === undefined
        ? null
        : new Date(listing.input.imported.at).toISOString(),
  };
}

const customProviderErrors: ErrorTranslation = (error) => {
  if (!(error instanceof CustomProviderError)) return undefined;
  switch (error.code) {
    case "not_found":
      return apiError(404, "not_found");
    case "in_use":
      return apiError(409, "in_use");
    case "name_taken":
      return apiError(409, "name_taken", "name");
    case "address_taken":
      return apiError(409, "address_taken", "base_url");
    case "reserved_name":
      return apiError(400, "invalid_request", "name");
    // The compiler's reason may concern the name, a template or the address, so no field is named.
    case "invalid_input":
      return apiError(400, "invalid_request");
    // What is wrong with a document is the member's to fix, so it is said.
    case "invalid_document":
      return apiError(400, "invalid_request", "openapi", error.detail);
    case "destination_refused":
      return apiError(400, "invalid_request", "base_url");
    case "unreachable":
      return apiError(422, "unreachable", "base_url");
  }
};

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const providerPath = `${team}/providers/:name{[a-z][a-z0-9-]{0,63}}` as const;
const operationsPath = `${providerPath}/operations` as const;

export function customProviderRoutes(
  { requireOrigin, requireUser, requireMember }: CallerChecks,
  services: (context: Context) => Promise<CustomProviderServices>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(customProviderErrors));

  async function providersOf(
    context: Context<CallerEnvironment>,
  ): Promise<CustomProviders> {
    return customProviders(
      await services(context),
      context.get("member").actor,
    );
  }

  app.post(
    `${team}/providers`,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitBody,
    schemaValidator("json", customProviderBody, invalidBody),
    async (context) => {
      const given = context.req.valid("json");
      const providers = await providersOf(context);
      const registered = await providers.register({
        name: given.name,
        baseUrl: given.base_url,
        ...(given.fields === undefined ? {} : { fields: given.fields }),
        inject: given.inject,
      });
      return context.json(providerView(registered), 201);
    },
  );

  app.put(
    operationsPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireJson,
    limitDocument,
    schemaValidator("json", importBody, invalidBody),
    async (context) => {
      const given = context.req.valid("json");
      const providers = await providersOf(context);
      const name = context.req.param("name");
      if (name === undefined) throw new Error("Route has no name");
      const imported = await providers.importOperations(name, {
        document: given.openapi,
        ...(given.read === undefined ? {} : { read: given.read }),
      });
      return context.json({
        provider: providerView(imported.listing),
        skipped: imported.skipped,
      });
    },
  );

  app.delete(
    operationsPath,
    requireOrigin,
    requireUser,
    requireMember,
    async (context) => {
      const providers = await providersOf(context);
      await providers.removeOperations(context.req.param("name"));
      return context.body(null, 204);
    },
  );

  app.delete(
    providerPath,
    requireOrigin,
    requireUser,
    requireMember,
    async (context) => {
      const providers = await providersOf(context);
      await providers.remove(context.req.param("name"));
      return context.body(null, 204);
    },
  );

  return app;
}
