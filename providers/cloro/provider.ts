import {
  type Answered,
  at,
  decline,
  filled,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { listOf, type Serves, serving, textOf, wholeOf } from "../serve";
import monitorAiModeFixture from "./fixtures/monitor-ai-mode.json" with {
  type: "json",
};
import monitorChatgptFixture from "./fixtures/monitor-chatgpt.json" with {
  type: "json",
};
import monitorGoogleFixture from "./fixtures/monitor-google.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// cloro asks the AI answer engines and Google a prompt, as a person in a country would, and returns
// what they answered as JSON: the text, the sources it cites, the brands and products it names, the
// shopping cards and the ads. It is how a brand finds out whether ChatGPT, Gemini, Google AI Mode,
// AI Overviews and Bing AI Mode mention it, and next to whom.
//
// Sync monitor endpoints (`/v1/monitor/*`) report the exact credits charged in the response header
// `x-credits-charged` (base cost + 2 sync surcharge + enabled add-ons), charged only on `200` with
// `success: true`. `get-countries` and `get-states` are free metadata reads. Account-scoped and
// async queue endpoints (`get-credits`, `create-async-task`, `create-batch-async-tasks`,
// `get-task-status`, `get-async-status`, `clear-async-queue`) and paid-only `resolve-google-goto`
// are not metered or sold.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 and 403 (insufficient credits) are the
// provider's rejection; and 429 is the rate or concurrency limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

const SYNC_SURCHARGE = 2;

/** What cloro says a sync monitor call charged, from the `x-credits-charged` header. */
const credits = ({ response }: Answered): number | null => {
  const said = response.headers["x-credits-charged"];
  if (said === undefined) return null;
  const value = Number(said);
  return Number.isFinite(value) ? value : null;
};

const FREE: UsageDefinition = { meters: {} };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const pagesOf = (body: Readonly<Record<string, unknown>>): number =>
  typeof body.pages === "number" && body.pages > 1 ? body.pages : 1;

const hasState = (body: Readonly<Record<string, unknown>>): boolean =>
  typeof body.state === "string" && body.state.length > 0;

/** Worst-case credit bound for each sold sync monitor operation (cloro.dev/docs/guides/providers). */
const ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  "monitor-chatgpt": (input) => {
    const body = bodyOf(input);
    const include = isRecord(body.include) ? body.include : {};
    const addon =
      include.rawResponse === true ||
      include.searchQueries === true ||
      include.ads === true ||
      include.shopping === true
        ? 2
        : 0;
    const productDetails = include.productDetails === true ? 2 : 0;
    const extraPrompts =
      Array.isArray(body.prompt) && body.prompt.length > 1
        ? body.prompt.length - 1
        : 0;
    return (
      5 +
      SYNC_SURCHARGE +
      addon +
      productDetails +
      extraPrompts +
      (hasState(body) ? 2 : 0)
    );
  },
  "monitor-gemini": (input) =>
    4 + SYNC_SURCHARGE + (hasState(bodyOf(input)) ? 2 : 0),
  "monitor-ai-mode": () => 4 + SYNC_SURCHARGE,
  "monitor-bing-ai-mode": (input) =>
    4 + SYNC_SURCHARGE + (hasState(bodyOf(input)) ? 2 : 0),
  "monitor-google": (input) => {
    const body = bodyOf(input);
    const include = isRecord(body.include) ? body.include : {};
    const aiOverview =
      include.aioverview === true || include.paaAioverview === true ? 2 : 0;
    return 3 + SYNC_SURCHARGE + aiOverview + 2 * (pagesOf(body) - 1);
  },
  "monitor-google-news": (input) =>
    3 + SYNC_SURCHARGE + 2 * (pagesOf(bodyOf(input)) - 1),
  "get-google-product": () => 1 + SYNC_SURCHARGE,
};

const FREE_OPERATIONS = new Set(["get-countries", "get-states"]);

function metered(operation: OperationDefinition): OperationDefinition {
  if (FREE_OPERATIONS.has(operation.name)) {
    return { ...operation, usage: FREE };
  }
  const estimate = ESTIMATORS[operation.name];
  if (estimate === undefined) return operation;
  return {
    ...operation,
    usage: { meters: { credits: { estimate, count: credits } } },
  };
}

// What a search of Google is to a capability. cloro asks as a person in a country would, so a
// question has to name the country; the language is the interface's.
const SERVES: Record<string, Serves> = {
  "monitor-google": {
    capability: {
      name: "google.serp.organic",
      input: (asked) =>
        asked.country === undefined
          ? decline("needs a country", "country")
          : {
              body: {
                query: asked.query,
                country: String(asked.country).toUpperCase(),
                hl: asked.language,
                location: asked.location,
              },
            },
      output: ({ response }) => ({
        results: listOf(at(response.body, "result", "organicResults")).flatMap(
          (item) => {
            const title = textOf(at(item, "title"));
            const link = textOf(at(item, "link"));
            return title === undefined || link === undefined
              ? []
              : [
                  {
                    position: wholeOf(at(item, "position")),
                    title,
                    link,
                    snippet: textOf(at(item, "snippet")),
                  },
                ];
          },
        ),
      }),
    },
    // A search that ends with no organic result.
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        at(response.body, "success") === true &&
        !filled(at(response.body, "result", "organicResults")),
    },
  },
  "monitor-chatgpt": {
    capability: {
      name: "ai.search.monitor",
      input: (asked) => ({
        body: {
          prompt: asked.prompt,
          country:
            typeof asked.country === "string"
              ? asked.country.toUpperCase()
              : "US",
        },
      }),
      output: ({ response }) => ({
        text: textOf(at(response.body, "result", "text")),
        sources: listOf(at(response.body, "result", "sources")).flatMap(
          (item) => {
            const url = textOf(at(item, "url"));
            return url === undefined
              ? []
              : [
                  {
                    url,
                    label: textOf(at(item, "label")),
                    position: wholeOf(at(item, "position")),
                  },
                ];
          },
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        at(response.body, "success") === true &&
        !filled(at(response.body, "result", "text")),
    },
  },
};

export const cloro: ProviderDefinition = {
  name: "cloro",
  meta: {
    title: "cloro",
    topics: ["seo", "analytics"],
    kind: "data",
    logo,
    summary:
      "What ChatGPT, Gemini, Google AI Mode and Google Search answer to a prompt, with sources, brands and ads, by country.",
    homepage: "https://cloro.dev",
    documentation: "https://cloro.dev/docs",
    ask: [
      {
        say: "Does ChatGPT mention our brand when someone asks for the best CRM for startups, and who is named next to us?",
        operation: "monitor-chatgpt",
        sample: sampleOf(monitorChatgptFixture),
        reply:
          "## ChatGPT response for “best CRM for startups” (US)\n\nChatGPT recommends **HubSpot** as the overall pick, followed by Attio, Pipedrive, Zoho CRM, Salesforce, and Close:\n\n| # | CRM mentioned | Positioning | Cited source |\n|---|---|---|---|\n| 1 | **HubSpot** | Best overall (sales + marketing, free tier) | hubspot.com/products/crm |\n| 2 | **Attio** | Modern startups & relationship management | attio.com/pricing |\n| 3 | **Pipedrive** | Sales pipeline management ($14/user/mo) | pipedrive.com/en/pricing |\n\nEntities extracted: **HubSpot**, **Attio**, **Pipedrive** (all cited directly with inline pills).\n\nWant me to run the same prompt on Google AI Mode or Gemini, or enable `include.searchQueries` to see ChatGPT's query fan-out?",
      },
      {
        say: "Which sources does Google AI Mode cite for best open source CRM for startups in Germany?",
        operation: "monitor-ai-mode",
        sample: sampleOf(monitorAiModeFixture),
        reply:
          "## Google AI Mode sources in Germany (`DE`)\n\nFor “best open source CRM for startups”, Google AI Mode leads with **Twenty** and lists **EspoCRM**, **SuiteCRM**, **Vtiger Open Source**, and **Atomic CRM** as alternatives, citing:\n\n| # | Source | Domain | Summary |\n|---|---|---|---|\n| 1 | **Twenty \\| #1 Open Source CRM** | twenty.com | Open-source enterprise CRM for technical teams with extensible data models |\n| 2 | **r/CRM open-source CRM discussion** | reddit.com | Community thread comparing SuiteCRM, EspoCRM, and Odoo Community |\n| 3 | **SuiteCRM** | suitecrm.com | Open-source CRM suite with flexible data model and reporting |\n\nWant me to compare how the cited sources differ in the US (`US`) or UK (`GB`)?",
      },
      {
        say: "What are the top Google search results for Cloudflare Workers in the US?",
        operation: "monitor-google",
        sample: sampleOf(monitorGoogleFixture),
        reply:
          "## Google Search results for “cloudflare workers” (US)\n\n| # | Title | Displayed path | Snippet |\n|---|---|---|---|\n| 1 | **Cloudflare Workers - Global Serverless Functions Platform** | cloudflare.com › products › workers | Fast, elastic serverless functions scaling from zero to millions of requests |\n| 2 | **Overview · Cloudflare Workers docs** | developers.cloudflare.com › workers | Serverless platform for building and scaling full-stack apps across Cloudflare's network |\n| 3 | **Pricing · Cloudflare Workers docs** | developers.cloudflare.com › workers › platform | Workers Paid plan starting at $5 USD covering Workers, Pages, KV, Hyperdrive, and Durable Objects |\n\n**People Also Ask (AI Overview)**\n- What are Cloudflare workers?\n- How do I turn off a Cloudflare worker?\n- Why is Cloudflare blocking my access?\n\nWant me to re-run with `include.aioverview: true` to capture the full AI Overview text?",
      },
    ],
    limits: [
      "cloro takes credits from the team's own account for each request, 500 free a month: 3 to 7 credits by engine for an async request, and 2 more for a sync one.",
      "What an engine answers differs by country and by the time it is asked, and coverage differs by engine: `get-countries` lists the countries of each.",
      "It runs against the engines' own interfaces, so an answer can differ from what a signed-in person sees.",
      "Submitting async tasks queues work that spends credits, and `clear-async-queue` deletes every task still waiting.",
    ],
    keySource: {
      url: "https://dashboard.cloro.dev/api-keys",
      steps: [
        "Sign in to cloro and open the API keys page.",
        "Create a key and copy it; one key reaches every endpoint.",
      ],
    },
  },
  hosts: ["https://api.cloro.dev"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
