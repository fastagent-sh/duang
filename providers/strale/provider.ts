import {
  type Answered,
  at,
  type CostDefinition,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import executePaidFixture from "./fixtures/execute-capability-paid.json" with {
  type: "json",
};
import listSolutionsFixture from "./fixtures/list-solutions.json" with {
  type: "json",
};
import searchCapabilitiesFixture from "./fixtures/search-capabilities.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// Strale is a library of 280+ business data tools behind one call: company register lookups, VAT
// and IBAN checks, beneficial ownership, sanctions screening, SSL/DNS/WHOIS checks, and page
// extraction, each run by slug through `execute-capability` (`POST /v1/do`). Every run requires
// `max_price_cents` (euro cents, up to 2000) and reports the exact euro cents charged in
// `result.price_cents` alongside the account balance in `result.wallet_balance_cents`.
//
// Fifteen public operations are metered and sold:
// - `execute-capability` (`POST /v1/do`): metered in `eur_cents` (bounded by `max_price_cents`,
//   counted from `result.price_cents`), with `cost` stripping `result.price_cents` and
//   `result.wallet_balance_cents` so platform wallet balances are never exposed.
// - 14 free public catalog, solution, demand-signal, and Web3 methodology reads (`usage: { meters: {} }`).
// Wallet balance/top-up, account transaction history/audit/dispute/redaction, batch execution,
// solution execution, and web3 counterparty assessment remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (insufficient balance) is `provider_rejected`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

const eurCents = ({ response }: Answered): number | null => {
  if (response.status < 200 || response.status >= 300) return 0;
  const said = at(response.body, "result", "price_cents");
  return typeof said === "number" && Number.isFinite(said) ? said : null;
};

/** Strips `result.price_cents` and `result.wallet_balance_cents` before answering callers. */
const COST: CostDefinition = {
  amount: eurCents,
  unit: "eur_cents",
  fields: ["result.price_cents", "result.wallet_balance_cents"],
};

const FREE_OPERATIONS = new Set([
  "get-capabilities-health",
  "list-capabilities",
  "get-capability",
  "suggest-capability",
  "search-capabilities",
  "list-demand-signals",
  "list-demand-signal-categories",
  "get-platform-facts",
  "list-solutions",
  "get-solution",
  "get-web3-methodology",
  "get-web3-source-quality",
  "get-web3-bridge-index",
  "get-web3-trust-index",
]);

const FREE_USAGE: UsageDefinition = { meters: {} };

function metered(operation: OperationDefinition): OperationDefinition {
  if (operation.name === "execute-capability") {
    return {
      ...operation,
      // The price cap is a sibling; capability-specific data cannot raise it.
      costIndependentBodyFields: ["inputs"],
      usage: {
        meters: {
          eur_cents: {
            estimate: (input: Input) => {
              const cap = at(input.body, "max_price_cents");
              return typeof cap === "number" && cap > 0
                ? Math.min(2000, Math.floor(cap))
                : 2000;
            },
            count: eurCents,
          },
        },
      },
      cost: COST,
    };
  }
  if (FREE_OPERATIONS.has(operation.name)) {
    return { ...operation, usage: FREE_USAGE };
  }
  return operation;
}

export const strale: ProviderDefinition = {
  name: "strale",
  meta: {
    title: "Strale",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Hundreds of business data tools behind one call: company registers, VAT and IBAN checks, ownership, sanctions and page extraction.",
    homepage: "https://strale.io",
    documentation: "https://strale.io/docs",
    ask: [
      {
        say: "Run an SSL certificate health check on stripe.com.",
        operation: "execute-capability",
        sample: sampleOf(executePaidFixture),
        reply:
          "## SSL certificate check: `stripe.com`\n\n| Field | Value |\n|---|---|\n| **Valid** | Yes (`is_expired: false`, `is_expiring_soon: false`) |\n| **Issuer** | DigiCert, Inc. |\n| **Subject / SANs** | `stripe.com`, `www.stripe.com` |\n| **Validity window** | 23 Oct 2026 → 9 May 2027 (**170 days** remaining) |\n| **Protocol & cipher** | `TLSv1.3` · `TLS_AES_256_GCM_SHA384` |\n\nWant me to run `dns-lookup` or `whois-lookup` on `stripe.com` through `execute-capability` as well?",
      },
      {
        say: "Which Strale capabilities handle EU VAT checks and rate lookups?",
        operation: "search-capabilities",
        sample: sampleOf(searchCapabilitiesFixture),
        reply:
          "## Strale VAT capabilities (top 3 of 17)\n\n| Slug | Name | Region | Purpose |\n|---|---|---|---|\n| `vat-validate` | **EU VAT Validation** | EU | Validates VAT numbers against official registry services and returns company details |\n| `vat-rate-lookup` | **VAT Rate Lookup** | EU / EEA | Looks up standard, reduced, and zero VAT rates by country and category |\n| `vat-format-validate` | **VAT Number Format Check** | EU | Checks country syntax patterns without a live registry query |\n\nWant me to inspect `vat-validate`'s exact input schema with `get-capability` or run a VAT check now?",
      },
      {
        say: "List Strale's bundled compliance and security solutions.",
        operation: "list-solutions",
        sample: sampleOf(listSolutionsFixture),
        reply:
          "## Strale bundled solutions (sample)\n\n| Slug | Name | Steps | Region | Capabilities included |\n|---|---|---|---|---|\n| `kyc-sweden` | **Nordic KYC — Sweden** | 5 | Nordic | `swedish-company-data`, `vat-validate`, `sanctions-check` (Bolagsverket, VIES, Dilisense) |\n| `domain-security-check` | **Domain Security Check** | 6 | Global | `whois-lookup`, `dns-lookup`, `ssl-check`, HTTP security headers, reputation, tech stack |\n\nWant me to inspect a solution's full details with `get-solution` or run individual capabilities with `execute-capability`?",
      },
    ],
    limits: [
      "Every run of a capability, a batch or a solution takes euro from the team's own prepaid wallet; `max_price_cents` caps the price of one, and a paid capability needs it.",
      "A capability that takes over ten seconds answers `pending` with a transaction id, and `get-transaction` reads the result.",
      "It does not reach the capabilities' x402 endpoints, which are paid from a crypto wallet, nor signup, keys or the files that an asynchronous job writes.",
      "A key is limited to 10 requests a second, and a `create-wallet-topup` makes a checkout of at least 10 euro for a person to pay.",
    ],
    keySource: {
      url: "https://strale.io/signup",
      steps: [
        "Sign up at Strale; new accounts get 2 euro of trial credit.",
        "Copy the API key, which begins with sk_live_.",
        "Top up the prepaid wallet to run paid capabilities.",
      ],
    },
  },
  hosts: ["https://api.strale.io"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated).map(metered),
};
