import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// HubSpot: a team's HubSpot CRM and marketing: contacts, companies, deals, tickets, products, line items, quotes, notes, tasks, calls and meetings, owners, pipelines, properties, lists, imports and exports, associations, custom objects, forms and marketing emails, through HubSpot's public API with a Service Key (or existing Legacy Private App access token) that an admin makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against HubSpot with a credential.
// HubSpot answers 401 for a token it does not know or has expired, which the engine reads as a refused credential by default, and 403 for a scope the private app lacks (MISSING_SCOPES), which is a rejection and not the connection's to mend. The document names each operation as the path twice over, so each name here is a verb and the path: list-objects-contacts lists, get-objects-contacts reads one, and the object type 0-3 is written deals. A list names its next page in `paging.next.after`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const after = at(response.body, "paging", "next", "after");
    return typeof after === "string"
      ? { query: { ...input.query, after } }
      : null;
  },
};

export const hubspot: ProviderDefinition = {
  name: "hubspot",
  meta: {
    title: "HubSpot",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's HubSpot: contacts, companies, deals, tickets, notes, tasks, owners, pipelines, properties, lists, imports and marketing emails.",
    homepage: "https://www.hubspot.com",
    documentation: "https://developers.hubspot.com/docs/api/overview",
    ask: [
      {
        say: "Which deals are in the Negotiation stage, and what are they worth?",
        operation: "create-objects-deals-search",
      },
      {
        say: "Log a note on the Acme deal saying the contract was sent.",
        operation: "create-objects-notes",
      },
      {
        say: "Who owns the company acme.com?",
        operation: "create-objects-companies-search",
      },
    ],
    limits: [
      "It cannot make or read service keys, private app tokens, API keys or webhook secrets, and a contact is created through its search and update operations or an import, not a direct create.",
      "It reaches only the scopes granted to the Service Key (or Legacy Private App token).",
      "Searches are POST operations, named create-objects-<type>-search; they read and change nothing.",
    ],
    keySource: {
      url: "https://app.hubspot.com/l/service-keys",
      steps: [
        "Open Settings > Integrations > Service Keys (or Development > Keys > Service Keys) and click Create service key.",
        "Select only the CRM and marketing scopes the team needs (for example crm.objects.contacts.read, crm.objects.deals.write).",
        "Copy the service key (pat-...) and save it here; existing Legacy Private App tokens also work.",
      ],
    },
  },
  hosts: ["https://api.hubapi.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "key",
        label: "Service key",
        placeholder: "pat-...",
      },
    ],
    oauth: {
      app: "hubspot",
      authorizeUrl: "https://app.hubspot.com/oauth/authorize",
      tokenUrl: "https://api.hubapi.com/oauth/v3/token",
      scopes: [
        "oauth",
        "crm.objects.contacts.read",
        "crm.objects.contacts.write",
        "crm.objects.companies.read",
        "crm.objects.companies.write",
        "crm.objects.deals.read",
        "crm.objects.deals.write",
        "crm.objects.owners.read",
        "tickets",
      ],
      pkce: false,
      clientAuth: "body",
      tokenFormat: "form",
      allowApiKey: true,
      // HubSpot returns granted scopes as a JSON array (`scopes`) rather than a space-delimited string.
      extractTokens: (body, status) => {
        if (status === 400 || status === 401) {
          const error = at(body, "error");
          if (typeof error === "string" && error !== "") {
            return { kind: "refused", error };
          }
          const legacyStatus = at(body, "status");
          if (
            legacyStatus === "BAD_REFRESH_TOKEN" ||
            legacyStatus === "BAD_AUTH_CODE"
          ) {
            return { kind: "refused", error: "invalid_grant" };
          }
          return { kind: "refused", error: "invalid_request" };
        }
        if (status !== 200) return { kind: "unavailable" };
        const accessToken = at(body, "access_token");
        if (typeof accessToken !== "string" || accessToken === "")
          return { kind: "unavailable" };
        const refreshToken = at(body, "refresh_token");
        const expiresIn = at(body, "expires_in");
        const rawScopes = at(body, "scopes");
        const rawScope = at(body, "scope");
        const scopes = Array.isArray(rawScopes)
          ? rawScopes.filter(
              (scope): scope is string =>
                typeof scope === "string" && scope !== "",
            )
          : typeof rawScope === "string"
            ? rawScope.split(/\s+/).filter((scope) => scope !== "")
            : undefined;
        return {
          kind: "tokens",
          accessToken,
          ...(typeof refreshToken === "string" && refreshToken !== ""
            ? { refreshToken }
            : {}),
          ...(typeof expiresIn === "number" && expiresIn > 0
            ? { expiresIn }
            : {}),
          ...(scopes !== undefined && scopes.length > 0 ? { scopes } : {}),
        };
      },
      account: {
        url: "https://api.hubapi.com/account-info/v3/details",
        subject: (account) => at(account, "portalId"),
        label: (account) => {
          const portalId = at(account, "portalId");
          return typeof portalId === "number"
            ? `HubSpot ${portalId}`
            : undefined;
        },
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "after", PAGES),
};
