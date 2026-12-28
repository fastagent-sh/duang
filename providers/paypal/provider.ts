import {
  at,
  type Json,
  type PaginationDefinition,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PayPal REST API (`api-m.paypal.com`): a team's live PayPal merchant account connected via OAuth
// 2.0 `client_credentials` (`POST /v1/oauth2/token` with HTTP Basic auth), automatically cached
// and renewed by the vault before expiry.
//
// The operations are generated directly from PayPal's published OpenAPI 3.0 specifications
// (`paypal/paypal-rest-api-specifications`, see `generate.ts`), covering Orders v2, Payments v2,
// Invoicing v2, Transaction & Balance Reporting v1, Disputes v1, Subscriptions & Plans v1,
// Catalog Products v1, and Shipment Tracking v1. What is left out is in `generated/skipped.ts`
// (multipart file uploads and inbound webhook callback specs).

const HOST = "https://api-m.paypal.com";

function extractPayPalToken(body: Json, status: number): TokenExchangeAnswer {
  if (status === 401 || status === 403) return { kind: "refused" };
  const accessToken = at(body, "access_token");
  const expiresIn = at(body, "expires_in");
  if (typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      ...(typeof expiresIn === "number" &&
      Number.isFinite(expiresIn) &&
      expiresIn > 0
        ? { expiresIn }
        : {}),
    };
  }
  const error = at(body, "error");
  if (error === "invalid_client" || error === "unauthorized_client") {
    return { kind: "refused" };
  }
  return { kind: "unavailable" };
}

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const PAGE_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const totalPages = at(response.body, "total_pages");
    const rawPage = input.query.page;
    const current = typeof rawPage === "number" ? rawPage : 1;
    if (typeof totalPages !== "number" || current >= totalPages) return null;
    return { query: { ...input.query, page: current + 1 } };
  },
};

export const paypal: ProviderDefinition = {
  name: "paypal",
  meta: {
    title: "PayPal",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's PayPal merchant account: orders, payments, refunds, invoices, transactions, balances, disputes, subscriptions and tracking.",
    homepage: "https://www.paypal.com",
    documentation: "https://developer.paypal.com/api/rest/",
    ask: [
      {
        say: "Show our current PayPal USD account balance.",
        operation: "balances.get",
      },
      {
        say: "Search all unpaid PayPal invoices.",
        operation: "invoices.search-invoices",
      },
      {
        say: "List PayPal transactions for March 2026.",
        operation: "search.get",
      },
    ],
    limits: [
      "Targets production PayPal REST API (`api-m.paypal.com`); sandbox accounts (`api-m.sandbox.paypal.com`) are not reached.",
      "Capturing orders, issuing refunds, and sending/canceling invoices move real money or notify customers immediately.",
      "Transaction Search (`/v1/reporting/transactions`) requires enabling the Transaction Search feature on the PayPal REST app.",
      "Multipart dispute evidence uploads, mass payouts, payment-token vaulting, and webhook admin endpoints are excluded.",
    ],
    keySource: {
      url: "https://developer.paypal.com/dashboard/applications/live",
      steps: [
        "Open PayPal Developer Dashboard → Apps & Credentials → switch to Live and create or select a REST app.",
        "Enable the features your agents need (Invoicing, Transaction Search, Disputes, Subscriptions) under App Settings.",
        "Copy the app's `Client ID` and `Secret` and save them in your Duang team vault; Duang automatically exchanges and renews Bearer tokens via OAuth 2.0 `client_credentials`.",
      ],
    },
  },
  hosts: [HOST],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "clientId",
        label: "Client ID",
        secret: false,
        placeholder: "AZ...",
      },
      { name: "clientSecret", label: "Client Secret" },
    ],
    tokenExchange: {
      url: `${HOST}/v1/oauth2/token`,
      format: "form",
      basicAuth: { username: "{clientId}", password: "{clientSecret}" },
      body: { grant_type: "client_credentials" },
      extract: extractPayPalToken,
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page", PAGE_PAGINATION),
};
