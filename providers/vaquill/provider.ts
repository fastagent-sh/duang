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
import {
  emptyAt,
  entries,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import countFixture from "./fixtures/count-statute-sections.json" with {
  type: "json",
};
import resolveFixture from "./fixtures/resolve-statute-citation.json" with {
  type: "json",
};
import searchStatutesFixture from "./fixtures/search-statutes.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// Vaquill is a database of US primary law: the US Code and the Statutes at Large, the CFR and the
// Federal Register, every state's statutes and session laws, regulations, constitutions and court
// rules, with full text, citations, history, and rulemaking lineage. Every response reports the
// exact credits billed in `creditsConsumed` (top-level) or `meta.creditsConsumed` ($0.01/credit).
//
// Thirty-four public, stateless read operations are metered and sold (30 credit-billed plus 4 free
// metadata/coverage endpoints), matching GET /api/v1/api-credits/pricing (checked live 2026-11-20):
// - Section lookups (`get-section`, `get-section-body`, etc.) reserve +2 credits on top of their
//   base price to cover optional citation resolution when a citation is passed as `act_id`.
// - `search-statutes` reserves `4 + (includeBody ? limit * 6 : 0)`.
// - Batch endpoints (`get-sections-batch`, `resolve-statute-citations-batch`,
//   `get-session-laws-batch`) bound credits by input array length and `includeBody`.
// - `get-pricing`, `list-boards`, `list-statutes-coverage`, and `get-rulemaking-coverage` are free.
// Account watches (`watches/*`), `get-credit-balance`, and `extract-statute-citations` (unbounded
// number of distinct citations in arbitrary text) remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (no credits) and 403 (plan restriction) are
// `provider_rejected`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

const credits = ({ response }: Answered): number | null => {
  const top = at(response.body, "creditsConsumed");
  if (typeof top === "number" && Number.isFinite(top)) return top;
  const nested = at(response.body, "meta", "creditsConsumed");
  if (typeof nested === "number" && Number.isFinite(nested)) return nested;
  return null;
};

/** Strips `creditsConsumed` from both top-level and `meta` shapes before answering callers. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: ["creditsConsumed", "meta.creditsConsumed"],
};

const arrayLen = (value: unknown, max: number): number =>
  Array.isArray(value) ? Math.min(max, Math.max(1, value.length)) : 1;

const PAID_ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  "search-statutes": (input) => {
    const rawLimit = at(input.body, "limit");
    const limit =
      typeof rawLimit === "number" && rawLimit > 0
        ? Math.min(50, Math.floor(rawLimit))
        : 10;
    const includeBody = at(input.body, "includeBody") === true;
    return 4 + (includeBody ? limit * 6 : 0);
  },
  "get-section": () => 4,
  "get-sections-batch": (input) => {
    const count = arrayLen(at(input.body, "actIds"), 50);
    const includeBody = at(input.body, "includeBody") === true;
    return count * (4 + (includeBody ? 6 : 0));
  },
  "get-section-neighbors": () => 4,
  "get-section-body": () => 8,
  "get-section-cited-by": () => 4,
  "get-section-definitions": () => 6,
  "get-section-cross-state": () => 8,
  "resolve-statute-citation": () => 2,
  "resolve-statute-citations-batch": (input) =>
    arrayLen(at(input.body, "citations"), 50) * 2,
  "get-section-enactments": () => 3,
  "get-section-changes": () => 3,
  "get-section-rulemaking": () => 4,
  "get-part-rulemaking": () => 2,
  "list-statute-divisions": () => 1,
  "count-statute-sections": () => 1,
  "get-session-law": () => 4,
  "get-session-law-body": () => 6,
  "list-session-laws": () => 1,
  "get-session-laws-batch": (input) => {
    const count = arrayLen(at(input.body, "ids"), 200);
    const includeBody = at(input.body, "includeBody") === true;
    return count * (4 + (includeBody ? 6 : 0));
  },
  "get-session-law-changes": () => 1,
  "get-session-law-versions": () => 1,
  "search-session-laws": () => 4,
  "get-rulemaking-docket": () => 2,
  "list-rulemaking-dockets": () => 1,
  "list-rulemaking-documents": () => 1,
  "get-rulemaking-by-rin": () => 3,
  "get-rin-agenda-history": () => 1,
  "list-committee-records": () => 1,
  "get-committee-record": () => 2,
};

const FREE_OPERATIONS = new Set([
  "get-pricing",
  "list-boards",
  "list-statutes-coverage",
  "get-rulemaking-coverage",
]);

const FREE_USAGE: UsageDefinition = { meters: {} };

function metered(operation: OperationDefinition): OperationDefinition {
  const estimate = PAID_ESTIMATORS[operation.name];
  if (estimate !== undefined) {
    return {
      ...operation,
      usage: { meters: { credits: { estimate, count: credits } } },
      cost: COST,
    };
  }
  if (FREE_OPERATIONS.has(operation.name)) {
    return {
      ...operation,
      usage: FREE_USAGE,
      cost: COST,
    };
  }
  return operation;
}

const SERVES: Record<string, Serves> = {
  "search-statutes": {
    capability: {
      name: "legal.statutes.search",
      input: (asked) => ({
        body: {
          query: asked.query,
          limit: typeof asked.limit === "number" ? asked.limit : 10,
        },
      }),
      output: ({ response }) => ({
        statutes: entries(
          at(response.body, "results"),
          (item) => ({
            citation:
              textOf(at(item, "citationShort")) ?? textOf(at(item, "citation")),
            title: textOf(at(item, "title")),
            jurisdiction: textOf(at(item, "state")),
            corpus: textOf(at(item, "corpusType")),
            year: wholeOf(at(item, "year")),
            excerpt: textOf(at(item, "excerpt")),
          }),
          ["citation", "title"],
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
};

export const vaquill: ProviderDefinition = {
  name: "vaquill",
  meta: {
    title: "Vaquill",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "US law: statutes, regulations, session laws and rulemaking, with full text, citations, history and change alerts.",
    homepage: "https://www.vaquill.ai",
    documentation: "https://www.vaquill.ai/docs/introduction",
    ask: [
      {
        say: "Search US federal and state statutes for “civil action for deprivation of rights”.",
        operation: "search-statutes",
        sample: sampleOf(searchStatutesFixture),
        reply:
          "## Top US statutes matching “civil action for deprivation of rights”\n\n| Citation | Jurisdiction | Title | Relevance |\n|---|---|---|---|\n| **42 U.S.C. § 1983** | Federal (USC) | Civil action for deprivation of rights | **0.920** |\n| **C.R.S. § 13-21-131** | Colorado | 13-21-131. Civil action for deprivation of rights | **0.866** |\n| **12 V.S.A. § 5797** | Vermont | Civil action | **0.828** |\n\n**42 U.S.C. § 1983** (in force, current through 2026-11-10) is the primary federal civil-rights statute, with state counterparts in Colorado and Vermont ranking right behind it.\n\nWant me to pull the full text of `USC_T42_C21_S1983` with `get-section-body` or inspect sections citing it?",
      },
      {
        say: "Resolve the citation “42 U.S.C. 1983” and confirm its current status and hierarchy.",
        operation: "resolve-statute-citation",
        sample: sampleOf(resolveFixture),
        reply:
          "## Resolved citation: `42 U.S.C. § 1983 (2026)`\n\n- **Act ID**: `USC_T42_C21_S1983`\n- **Title**: Civil action for deprivation of rights\n- **Hierarchy**: Title 42 (*The Public Health and Welfare*) → Chapter 21 (*Civil Rights*) → Subchapter I → Section 1983\n- **Status**: `in_force` (`good_law`, current through 2026-11-10; last amended 1996, 2 amendments)\n- **Cross-references**: `8 U.S.C. § 43`, `28 U.S.C. § 1343`\n\nWant me to fetch the full statutory text or look up governing defined terms with `get-section-definitions`?",
      },
      {
        say: "How many statutory sections are in Title 15 of the U.S. Code?",
        operation: "count-statute-sections",
        sample: sampleOf(countFixture),
        reply:
          "## Section count: U.S. Code Title 15\n\n- **Exact count**: **2,702** distinct statutory sections (`corpusType: USC`, `titleNumber: 15`, `isExact: true`)\n\nWant me to browse Title 15's chapters with `list-statute-divisions` or search within Title 15 for a specific topic?",
      },
    ],
    limits: [
      "It covers US law only: federal and state statutes, regulations, constitutions, court rules and session laws, and the rulemaking record. It has no case law.",
      "Vaquill takes credits from the team's own account for each call; the credit price of each is in `get-pricing`, and the coverage and the pricing are free.",
      "A trial key cannot make a watch. A watch delivers to a webhook address or an email the team names, without a signing secret or an authentication header, which are credentials.",
      "It is not legal advice, and a section's text is as Vaquill holds it.",
    ],
    keySource: {
      url: "https://app.vaquill.ai/developer",
      steps: [
        "Sign in to Vaquill and open the developer dashboard.",
        "Create an API key; it begins with vq_key_.",
        "Each person has a one-time grant of 1,000 free credits, valid for 90 days.",
      ],
    },
  },
  hosts: ["https://api.vaquill.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
