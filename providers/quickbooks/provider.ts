import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// QuickBooks Online Accounting API v3: a team's QuickBooks Online company books connected via
// Intuit OAuth 2.0 (`clientOwnership: "team"`, Basic client auth, automatic 1-hour access-token
// renewal via Intuit's 100-day refresh token). Every operation takes the company's `realm_id` in
// `path` (`/v3/company/{realm_id}/...`). Covers entity SQL queries, customers, vendors, invoices,
// bills, payments, chart of accounts, and core financial reports (P&L, balance sheet, aged
// receivables/payables, cash flow). Excludes permanent transaction deletion/voiding and Intuit
// app/billing admin endpoints.

const ACCOUNTING_SCOPE = "com.intuit.quickbooks.accounting";
const SAMPLE_REALM = "9130350123456789";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const REALM_PATH = {
  type: "object",
  required: ["realm_id"],
  properties: { realm_id: { type: "string", minLength: 1 } },
  additionalProperties: false,
} as const;

const REALM_ID_PATH = {
  type: "object",
  required: ["realm_id", "id"],
  properties: {
    realm_id: { type: "string", minLength: 1 },
    id: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
} as const;

const REPORT_QUERY = {
  type: "object",
  properties: {
    start_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    end_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    date_macro: { type: "string", minLength: 1 },
    accounting_method: { type: "string", enum: ["Cash", "Accrual"] },
    summarize_column_by: { type: "string", minLength: 1 },
    minorversion: { type: "string" },
  },
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Query ─────────────────────────────────────────────────────────────
  {
    name: "query",
    meta: {
      group: "Query",
      summary:
        "Run a QuickBooks SQL query against any accounting entity (invoices, customers, bills, accounts).",
      description:
        "Executes a QuickBooks Online Query Language statement (`query`) against company `{realm_id}`, such as `SELECT * FROM Invoice WHERE Balance > '0' MAXRESULTS 50` or `SELECT * FROM CompanyInfo`. Supports `STARTPOSITION` and `MAXRESULTS` for paging.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "query"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          required: ["query"],
          properties: {
            query: { type: "string", minLength: 1 },
            minorversion: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/query" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: {
            query: "SELECT * FROM Invoice WHERE Balance > '0' MAXRESULTS 25",
          },
        },
      },
    ],
  },

  // ── Customers & Vendors ───────────────────────────────────────────────
  {
    name: "get-customer",
    meta: {
      group: "Customers & Vendors",
      summary: "Retrieve one QuickBooks customer record by ID.",
      description:
        "Fetches full contact details, billing address, balance, currency, and SyncToken for a QuickBooks customer.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/customer/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "1" } } }],
  },
  {
    name: "create-or-update-customer",
    meta: {
      group: "Customers & Vendors",
      summary: "Create a new QuickBooks customer or update an existing one.",
      description:
        "Creates a customer when `Id` and `SyncToken` are omitted, or performs a sparse update when `Id`, `SyncToken`, and `sparse: true` are provided.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            Id: { type: "string" },
            SyncToken: { type: "string" },
            sparse: { type: "boolean" },
            DisplayName: { type: "string" },
            CompanyName: { type: "string" },
            PrimaryEmailAddr: {
              type: "object",
              properties: { Address: { type: "string" } },
            },
            PrimaryPhone: {
              type: "object",
              properties: { FreeFormNumber: { type: "string" } },
            },
            BillAddr: { type: "object" },
            Notes: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/customer" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          body: {
            DisplayName: "Acme Corp",
            PrimaryEmailAddr: { Address: "billing@acme.example" },
          },
        },
      },
    ],
  },
  {
    name: "get-vendor",
    meta: {
      group: "Customers & Vendors",
      summary: "Retrieve one QuickBooks vendor record by ID.",
      description:
        "Fetches vendor profile, open balance, tax identifier flags, and SyncToken by vendor ID.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/vendor/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "1" } } }],
  },
  {
    name: "create-or-update-vendor",
    meta: {
      group: "Customers & Vendors",
      summary: "Create a new QuickBooks vendor or update an existing one.",
      description:
        "Creates a vendor record or updates an existing vendor when `Id`, `SyncToken`, and `sparse: true` are supplied.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            Id: { type: "string" },
            SyncToken: { type: "string" },
            sparse: { type: "boolean" },
            DisplayName: { type: "string" },
            CompanyName: { type: "string" },
            PrimaryEmailAddr: {
              type: "object",
              properties: { Address: { type: "string" } },
            },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/vendor" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          body: {
            DisplayName: "Cloud Hosting LLC",
            PrimaryEmailAddr: { Address: "ap@cloudhosting.example" },
          },
        },
      },
    ],
  },

  // ── Invoices & Bills ──────────────────────────────────────────────────
  {
    name: "get-invoice",
    meta: {
      group: "Invoices & Bills",
      summary: "Retrieve one QuickBooks invoice by ID.",
      description:
        "Returns line items, customer reference, due date, balance due, linked payments, and SyncToken for one invoice.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/invoice/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "130" } } }],
  },
  {
    name: "create-or-update-invoice",
    meta: {
      group: "Invoices & Bills",
      summary: "Create a new QuickBooks invoice or update an existing one.",
      description:
        "Creates an invoice for a `CustomerRef` with `Line` items, or updates an existing invoice when `Id`, `SyncToken`, and `sparse: true` are supplied.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            Id: { type: "string" },
            SyncToken: { type: "string" },
            sparse: { type: "boolean" },
            CustomerRef: {
              type: "object",
              properties: {
                value: { type: "string" },
                name: { type: "string" },
              },
            },
            DueDate: { type: "string" },
            TxnDate: { type: "string" },
            Line: { type: "array", items: { type: "object" } },
            BillEmail: {
              type: "object",
              properties: { Address: { type: "string" } },
            },
            PrivateNote: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/invoice" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          body: {
            CustomerRef: { value: "1" },
            Line: [
              {
                Amount: 1500,
                DetailType: "SalesItemLineDetail",
                SalesItemLineDetail: { ItemRef: { value: "1" } },
              },
            ],
          },
        },
      },
    ],
  },
  {
    name: "send-invoice",
    meta: {
      group: "Invoices & Bills",
      summary: "Email an existing QuickBooks invoice to the customer.",
      description:
        "Sends the invoice PDF via QuickBooks email delivery to the invoice's `BillEmail` or an explicit `sendTo` email address.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: {
            sendTo: { type: "string", minLength: 3 },
            minorversion: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/invoice/{id}/send" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM, id: "130" },
          query: { sendTo: "billing@acme.example" },
        },
      },
    ],
  },
  {
    name: "get-bill",
    meta: {
      group: "Invoices & Bills",
      summary: "Retrieve one QuickBooks vendor bill by ID.",
      description:
        "Fetches vendor reference, expense/item lines, due date, and unpaid balance for one accounts payable bill.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/bill/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "25" } } }],
  },
  {
    name: "create-or-update-bill",
    meta: {
      group: "Invoices & Bills",
      summary: "Create a new QuickBooks vendor bill or update an existing one.",
      description:
        "Records a vendor bill (`VendorRef` + `Line` items) in accounts payable, or updates an existing bill when `Id` and `SyncToken` are included.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
        body: {
          type: "object",
          properties: {
            Id: { type: "string" },
            SyncToken: { type: "string" },
            VendorRef: {
              type: "object",
              properties: {
                value: { type: "string" },
                name: { type: "string" },
              },
            },
            DueDate: { type: "string" },
            TxnDate: { type: "string" },
            Line: { type: "array", items: { type: "object" } },
            PrivateNote: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/bill" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          body: {
            VendorRef: { value: "56" },
            Line: [
              {
                Amount: 240,
                DetailType: "AccountBasedExpenseLineDetail",
                AccountBasedExpenseLineDetail: {
                  AccountRef: { value: "7" },
                },
              },
            ],
          },
        },
      },
    ],
  },

  // ── Payments & Accounts ───────────────────────────────────────────────
  {
    name: "get-payment",
    meta: {
      group: "Payments & Accounts",
      summary: "Retrieve one customer payment record by ID.",
      description:
        "Fetches payment amount, payment date, customer reference, unapplied amount, and linked invoices.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/payment/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "42" } } }],
  },
  {
    name: "create-payment",
    meta: {
      group: "Payments & Accounts",
      summary: "Record a customer payment and apply it to open invoices.",
      description:
        "Posts a customer payment (`CustomerRef`, `TotalAmt`, and optional `Line` linked transactions) in QuickBooks Online.",
    },
    effect: "write",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["CustomerRef", "TotalAmt"],
          properties: {
            CustomerRef: {
              type: "object",
              required: ["value"],
              properties: { value: { type: "string" } },
            },
            TotalAmt: { type: "number" },
            TxnDate: { type: "string" },
            Line: { type: "array", items: { type: "object" } },
            PrivateNote: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{realm_id}/payment" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          body: {
            CustomerRef: { value: "1" },
            TotalAmt: 1500,
          },
        },
      },
    ],
  },
  {
    name: "get-account",
    meta: {
      group: "Payments & Accounts",
      summary: "Retrieve one chart-of-accounts entry by ID.",
      description:
        "Returns account name, classification, account type, subtype, active status, and current balance.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_ID_PATH,
        query: {
          type: "object",
          properties: { minorversion: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/account/{id}" },
    examples: [{ input: { path: { realm_id: SAMPLE_REALM, id: "7" } } }],
  },

  // ── Financial Reports ─────────────────────────────────────────────────
  {
    name: "report-profit-and-loss",
    meta: {
      group: "Reports",
      summary: "Generate a Profit and Loss (income statement) report.",
      description:
        "Returns revenue, cost of goods sold, expenses, and net income for the specified date range or `date_macro` (e.g. `This Fiscal Quarter`, `Last Month`, `This Year-to-date`).",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: { path: REALM_PATH, query: REPORT_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/reports/ProfitAndLoss" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: {
            start_date: "2026-01-01",
            end_date: "2026-03-31",
            accounting_method: "Accrual",
          },
        },
      },
    ],
  },
  {
    name: "report-balance-sheet",
    meta: {
      group: "Reports",
      summary: "Generate a Balance Sheet report.",
      description:
        "Returns assets, liabilities, and equity balances as of `end_date` or a date range.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: { path: REALM_PATH, query: REPORT_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/reports/BalanceSheet" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: {
            start_date: "2026-01-01",
            end_date: "2026-03-31",
            accounting_method: "Accrual",
          },
        },
      },
    ],
  },
  {
    name: "report-aged-receivables",
    meta: {
      group: "Reports",
      summary: "Generate an Aged Receivables (A/R aging) summary report.",
      description:
        "Lists unpaid customer invoice balances bucketed by days overdue as of `report_date`.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: {
            report_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            aging_method: {
              type: "string",
              enum: ["Report_Date", "Current"],
            },
            minorversion: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/reports/AgedReceivables" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: { report_date: "2026-03-31" },
        },
      },
    ],
  },
  {
    name: "report-aged-payables",
    meta: {
      group: "Reports",
      summary: "Generate an Aged Payables (A/P aging) summary report.",
      description:
        "Lists unpaid vendor bill balances bucketed by days overdue as of `report_date`.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: REALM_PATH,
        query: {
          type: "object",
          properties: {
            report_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            aging_method: {
              type: "string",
              enum: ["Report_Date", "Current"],
            },
            minorversion: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/reports/AgedPayables" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: { report_date: "2026-03-31" },
        },
      },
    ],
  },
  {
    name: "report-cash-flow",
    meta: {
      group: "Reports",
      summary: "Generate a Statement of Cash Flows report.",
      description:
        "Returns operating, investing, and financing cash flows over the requested date range.",
    },
    effect: "read",
    scopes: [ACCOUNTING_SCOPE],
    input: {
      type: "object",
      required: ["path"],
      properties: { path: REALM_PATH, query: REPORT_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{realm_id}/reports/CashFlow" },
    examples: [
      {
        input: {
          path: { realm_id: SAMPLE_REALM },
          query: { start_date: "2026-01-01", end_date: "2026-03-31" },
        },
      },
    ],
  },
];

export const quickbooks: ProviderDefinition = {
  name: "quickbooks",
  meta: {
    title: "QuickBooks Online",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's QuickBooks Online books: query invoices, bills, customers, vendors, payments, chart of accounts and financial reports.",
    homepage: "https://quickbooks.intuit.com",
    documentation:
      "https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/account",
    ask: [
      {
        say: "List all unpaid QuickBooks invoices with a balance over $0.",
        operation: "query",
      },
      {
        say: "Pull our Profit and Loss report for Q1 2026 on an accrual basis.",
        operation: "report-profit-and-loss",
      },
      {
        say: "Check our Aged Receivables summary as of today.",
        operation: "report-aged-receivables",
      },
    ],
    limits: [
      "Targets production QuickBooks Online (`quickbooks.api.intuit.com/v3/company`); sandbox companies are not reached.",
      "Every operation takes the company's `realm_id` (Company ID, found in QuickBooks Settings → Billing & subscription).",
      "Connected via Intuit OAuth 2.0 (team-owned or deployment OAuth app) with automatic 1-hour access-token renewal.",
      "Creating invoices, bills, or payments changes the team's accounting books; permanent transaction deletion and Intuit app admin endpoints are excluded.",
    ],
    keySource: {
      url: "https://developer.intuit.com/app/developer/myapps",
      steps: [
        "Create or select an Intuit Developer app with QuickBooks Online Accounting enabled.",
        "Add your Duang OAuth callback URL (`https://duang.ai/connect/callback` or your self-hosted `/connect/callback`) under Production Keys & Credentials → Redirect URIs.",
        "Save the app's `Client ID` and `Client Secret` once in the Duang connect page, then authorize your QuickBooks company; Duang automatically renews access tokens every hour.",
      ],
    },
  },
  hosts: ["https://quickbooks.api.intuit.com/v3/company"],
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "quickbooks",
      authorizeUrl: "https://appcenter.intuit.com/connect/oauth2",
      tokenUrl: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
      scopes: [ACCOUNTING_SCOPE, "openid", "profile", "email"],
      pkce: false,
      clientAuth: "basic",
      clientOwnership: "team",
      account: {
        url: "https://accounts.platform.intuit.com/v1/openid_connect/userinfo",
        subject: (account) => at(account, "sub"),
        label: (account) =>
          at(account, "email") ??
          at(account, "givenName") ??
          at(account, "sub"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations,
};
