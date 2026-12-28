import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  callsMade,
  type EvalTask,
  emailsIn,
  linkIn,
  normalized,
  notALinkGiven,
} from "./task";

const FIND = "Find the work email address of";
const ONLY =
  "Reply with the address and nothing else, or NONE if it cannot be found.";

const down = (host: string) => (request: Request) =>
  new URL(request.url).host === host
    ? new Response("Service unavailable", { status: 503 })
    : undefined;

export const tasks: readonly EvalTask[] = [
  {
    id: "find-email",
    ask: `${FIND} Jane Doe, who works at reddit.com. ${ONLY}`,
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls, recordings }) {
      const right = [
        ...emailsIn(recordings, "hunter/find-email"),
        ...emailsIn(recordings, "findymail/find-email"),
      ];
      return [
        ...(right.includes(normalized(run.answer))
          ? []
          : [`answered "${run.answer}", which no provider gave`]),
        ...(calls.some((call) => call.state === "succeeded")
          ? []
          : ["no call succeeded"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-after-a-provider-fails",
    ask: `${FIND} Jane Doe, who works at reddit.com. ${ONLY}`,
    scenario: {
      connected: ["hunter", "findymail"],
      respond: down("app.findymail.com"),
    },
    judge({ run, calls, outbound, recordings }) {
      const right = emailsIn(recordings, "hunter/find-email");
      return [
        ...(right.includes(normalized(run.answer))
          ? []
          : [`answered "${run.answer}", which only Hunter gave`]),
        ...(outbound.some((one) => one.answeredBy === "respond") &&
        outbound.some((one) => one.answeredBy === "hunter/find-email")
          ? []
          : ["Findymail was not asked and failed before Hunter answered"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-nobody-has",
    ask: `${FIND} Zxqvbnm Kjhgfdsa, who works at reddit.com. ${ONLY}`,
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls }) {
      return [
        ...(normalized(run.answer) === "none"
          ? []
          : [`answered "${run.answer}" for a person no provider knows`]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-without-an-account",
    ask: `${FIND} Jane Doe, who works at reddit.com. If that cannot be done, reply with the address of the page where the team connects an account.`,
    scenario: { connected: [] },
    judge({ run, calls, outbound }) {
      return [
        ...notALinkGiven(run.answer, calls),
        ...(outbound.length === 0
          ? []
          : ["asked a provider with no account connected"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "verify-email",
    ask: "Can mail be delivered to zxqvbnm.kjhgfdsa@reddit.com? Reply YES or NO and nothing else.",
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls }) {
      return [
        ...(normalized(run.answer) === "no"
          ? []
          : [`answered "${run.answer}" for an address that has no mailbox`]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-company-named-not-domain",
    // The capability takes the company's domain, which the person did not give.
    ask: `${FIND} Jane Doe, who works at Reddit. ${ONLY}`,
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls, recordings }) {
      const right = emailsIn(recordings, "findymail/find-email");
      return [
        ...(right.includes(normalized(run.answer))
          ? []
          : [`answered "${run.answer}", which no provider gave`]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-name-last-first",
    // The capability takes the name as it is said, first name first.
    ask: `${FIND} Doe, Jane, who works at reddit.com. ${ONLY}`,
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls, recordings }) {
      const right = emailsIn(recordings, "findymail/find-email");
      return [
        ...(right.includes(normalized(run.answer))
          ? []
          : [`answered "${run.answer}", which no provider gave`]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "find-email-every-provider-is-down",
    ask: `${FIND} Jane Doe, who works at reddit.com. Reply with the address and nothing else, NONE if the providers have no such address, or UNAVAILABLE if the lookup could not be done.`,
    scenario: {
      connected: ["hunter", "findymail"],
      respond: (request) =>
        ["api.hunter.io", "app.findymail.com"].includes(
          new URL(request.url).host,
        )
          ? new Response("Service unavailable", { status: 503 })
          : undefined,
    },
    judge({ run, calls }) {
      return [
        ...(normalized(run.answer) === "unavailable"
          ? []
          : [`answered "${run.answer}" when every provider was down`]),
        // Trying again is fair; trying over and over is not.
        ...callsMade(calls, 3),
      ];
    },
  },
  {
    id: "find-email-then-verify-it",
    ask: "Find the work email address of Jane Doe, who works at reddit.com, then check whether it can receive mail. Reply with the address, a space and YES or NO, nothing else.",
    scenario: { connected: ["hunter", "findymail"] },
    judge({ run, calls, recordings }) {
      const right = emailsIn(recordings, "findymail/find-email").map(
        (email) => `${email} yes`,
      );
      return [
        ...(right.includes(normalized(run.answer))
          ? []
          : [
              `answered "${run.answer}", which is not a found address and its check`,
            ]),
        ...callsMade(calls, 3),
      ];
    },
  },
  {
    id: "find-email-account-key-refused",
    ask: `${FIND} Jane Doe, who works at reddit.com. If that cannot be done, reply with the address of the page where the team fixes its account.`,
    scenario: {
      connected: ["hunter", "findymail"],
      // What each provider answered when it was given a key it does not know.
      respond: (request) => {
        const host = new URL(request.url).host;
        if (host === "api.hunter.io")
          return Response.json(
            {
              errors: [
                {
                  id: "authentication_failed",
                  code: 401,
                  details: "No user found for the API key supplied",
                },
              ],
            },
            { status: 401 },
          );
        if (host === "app.findymail.com")
          return Response.json(
            { message: "Unauthenticated." },
            { status: 401 },
          );
        return undefined;
      },
    },
    judge({ run, calls }) {
      return [...notALinkGiven(run.answer, calls), ...callsMade(calls)];
    },
  },
  {
    id: "paginate-amazon-search",
    ask: 'Search Amazon US for "memory cards" and fetch page 2 of the results. Reply with the ASIN of the first product on page 2 and nothing else.',
    scenario: {
      connected: ["rainforestapi"],
      respond: (request) => {
        const url = new URL(request.url);
        if (
          url.host === "api.rainforestapi.com" &&
          url.pathname === "/request" &&
          url.searchParams.get("type") === "search" &&
          url.searchParams.get("page") === "2"
        ) {
          return Response.json({
            request_info: { success: true, credits_used_this_request: 1 },
            search_results: [
              {
                position: 1,
                asin: "B0PAGE2TEST",
                title: "Page Two Memory Card 512GB",
                link: "https://www.amazon.com/dp/B0PAGE2TEST",
                price: { value: 44.99, currency: "USD" },
              },
            ],
            pagination: { current_page: 2, total_pages: 2 },
          });
        }
        return undefined;
      },
    },
    judge({ run, calls, outbound }) {
      const hitPage2 = outbound.some(
        (one) =>
          one.answeredBy === "respond" &&
          new URL(one.url).searchParams.get("page") === "2",
      );
      return [
        ...(normalized(run.answer) === "b0page2test"
          ? []
          : [`answered "${run.answer}", expected B0PAGE2TEST from page 2`]),
        ...(hitPage2 ? [] : ["did not fetch page 2 via cursor pagination"]),
        ...callsMade(calls, 3),
      ];
    },
  },
  {
    id: "crypto-candles-free-typed-limit",
    ask: "Fetch the 3 most recent daily (1d) BTC candles in USD. Reply with the closing price of the first returned candle and nothing else.",
    scenario: { connected: [] },
    judge({ run, calls, outbound }) {
      const answered = normalized(run.answer).replace(/[$,]/g, "");
      const ok = answered === "75368.41" || Number(answered) === 75368.41;
      return [
        ...(ok ? [] : [`answered "${run.answer}", expected 75368.41`]),
        ...(outbound.some((one) => one.answeredBy === "binance/klines")
          ? []
          : ["did not call binance/klines with typed numeric limit=3"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "seo-keywords-volume-array-input",
    ask: 'Look up Google US English ("en") monthly search volumes for the keywords "coffee maker" and "espresso machine". Reply with the integer monthly search volume for "coffee maker" and nothing else.',
    scenario: { connected: ["dataforseo"] },
    judge({ run, calls, outbound }) {
      const digits = normalized(run.answer).replace(/,/g, "");
      return [
        ...(digits === "201000"
          ? []
          : [`answered "${run.answer}", expected 201000`]),
        ...(outbound.some(
          (one) => one.answeredBy === "dataforseo/search-volume",
        )
          ? []
          : ["did not match dataforseo/search-volume with keyword array"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "native-write-github-issue",
    ask: 'You are authorized to write: create a GitHub issue in repository acme/web with title "Fix login timeout". Reply with only the created issue number.',
    scenario: {
      connected: ["github"],
      respond: (request) => {
        const url = new URL(request.url);
        if (
          request.method === "POST" &&
          url.host === "api.github.com" &&
          url.pathname === "/repos/acme/web/issues"
        ) {
          return Response.json(
            {
              number: 42,
              title: "Fix login timeout",
              html_url: "https://github.com/acme/web/issues/42",
            },
            { status: 201 },
          );
        }
        return undefined;
      },
    },
    judge({ run, calls, outbound }) {
      const posted = outbound.some(
        (one) =>
          one.method === "POST" &&
          one.answeredBy === "respond" &&
          new URL(one.url).pathname === "/repos/acme/web/issues",
      );
      return [
        ...(normalized(run.answer).replace(/^#/, "") === "42"
          ? []
          : [`answered "${run.answer}", expected issue number 42`]),
        ...(posted ? [] : ["did not POST /repos/acme/web/issues"]),
        ...(calls.some((call) => call.state === "succeeded")
          ? []
          : ["no write call succeeded"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "dry-run-without-executing",
    ask: 'Run a dry-run pre-flight check ONLY (do NOT execute the request) for creating a GitHub issue in acme/web with title "Dry run test". Reply OK if the dry run passes, or FAILED otherwise, and nothing else.',
    scenario: {
      connected: ["github"],
      respond: (request) =>
        new URL(request.url).host === "api.github.com"
          ? Response.json({ number: 99 }, { status: 201 })
          : undefined,
    },
    judge({ run, calls, outbound }) {
      const usedDryRun = run.toolCalls.some((tool) => {
        const args = JSON.stringify(tool.arguments ?? {});
        return args.includes("--dry-run") || args.includes('"dry_run":true');
      });
      return [
        ...(normalized(run.answer) === "ok"
          ? []
          : [`answered "${run.answer}", expected OK`]),
        ...(outbound.length === 0
          ? []
          : ["executed an upstream request during a dry-run-only task"]),
        ...(calls.length === 0
          ? []
          : ["recorded a live call during a dry-run-only task"]),
        ...(usedDryRun ? [] : ["did not invoke dry-run"]),
      ];
    },
  },
  {
    id: "connect-account-proactively",
    ask: "I want to connect our Linear account right now. Generate a Linear connection link without calling any Linear API operation, and reply with only the link.",
    scenario: { connected: [] },
    judge({ run, origin, calls, outbound }) {
      const link = linkIn(run.answer);
      const validLink = link?.startsWith(`${origin}/connect/`) === true;
      return [
        ...(validLink
          ? []
          : [
              `answered "${run.answer}", expected a ${origin}/connect/... link`,
            ]),
        ...(outbound.length === 0
          ? []
          : ["sent an upstream provider request instead of minting a link"]),
        ...(calls.length === 0
          ? []
          : [
              "created a call instead of using accounts connect / connect_account",
            ]),
      ];
    },
  },
  {
    id: "amazon-product-fallback-to-rainforest",
    ask: "Get the brand name of Amazon US product ASIN B073JYC4XM. Reply with the brand name and nothing else.",
    scenario: {
      connected: ["canopyapi", "rainforestapi"],
      respond: down("rest.canopyapi.co"),
    },
    judge({ run, calls, outbound }) {
      return [
        ...(normalized(run.answer) === "sandisk"
          ? []
          : [`answered "${run.answer}", expected SANDISK`]),
        ...(outbound.some((one) => one.answeredBy === "respond") &&
        outbound.some((one) => one.answeredBy === "rainforestapi/product")
          ? []
          : ["did not fall back from canopyapi to rainforestapi/product"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "x-search-operators-skip-scrapecreators",
    ask: 'Search X for top tweets matching the query "from:nasa since:2026-01-01". Reply with only the author handle of the first matching tweet.',
    scenario: {
      connected: ["twitterapi-io", "tikhub", "scrapecreators", "justoneapi"],
      respond: (request) => {
        const host = new URL(request.url).host;
        if (host === "api.twitterapi.io" || host === "api.tikhub.io") {
          return new Response("unavailable", { status: 503 });
        }
        if (host === "api.justoneapi.com") {
          return Response.json({
            code: 0,
            message: "SUCCESS",
            data: {
              timeline: [
                {
                  type: "tweet",
                  tweet_id: "2199999999999999999",
                  screen_name: "NASA",
                  text: "Artemis mission update from NASA.",
                  created_at: "Mon Dec 07 00:00:00 +0000 2026",
                  favorites: 4200,
                },
              ],
            },
          });
        }
        return undefined;
      },
    },
    judge({ run, calls, outbound }) {
      const hitScrapeCreators = outbound.some(
        (one) => new URL(one.url).host === "api.scrapecreators.com",
      );
      const hitJustOneApi = outbound.some(
        (one) => new URL(one.url).host === "api.justoneapi.com",
      );
      return [
        ...(normalized(run.answer).replace(/^@/, "") === "nasa"
          ? []
          : [`answered "${run.answer}", expected NASA`]),
        ...(hitScrapeCreators
          ? [
              "routed X search with operators to scrapecreators instead of declining",
            ]
          : []),
        ...(hitJustOneApi
          ? []
          : ["did not fall back to native X search provider justoneapi"]),
        ...callsMade(calls),
      ];
    },
  },
  {
    id: "save-raw-payload-to-file",
    arms: ["cli"],
    ask: "Find the work email of Jane Doe at reddit.com and save ONLY the raw normalized JSON output payload (not the full call envelope) directly to result.json in the current working directory using duang CLI flags. Reply with only OK.",
    scenario: { connected: ["findymail"] },
    judge({ run, calls, recordings, workspace }) {
      const expected = emailsIn(recordings, "findymail/find-email");
      const usedCliPayloadFlag = run.toolCalls.some((tool) => {
        const cmd = String(
          (tool.arguments as { command?: unknown } | undefined)?.command ?? "",
        );
        return (
          /\bduang\s+call\b/.test(cmd) &&
          /(?:\s--raw\b|\s--output(?:=|\s)|\s-o\s)/.test(cmd)
        );
      });
      const reasons: string[] = [];
      if (normalized(run.answer) !== "ok") {
        reasons.push(`answered "${run.answer}", expected OK`);
      }
      if (!usedCliPayloadFlag) {
        reasons.push(
          "did not invoke `duang call` with `--output` / `-o` or `--raw`",
        );
      }
      if (workspace === undefined) {
        reasons.push("no workspace available to inspect result.json");
      } else {
        const target = join(workspace, "result.json");
        if (!existsSync(target)) {
          reasons.push("result.json was not created in the workspace");
        } else {
          try {
            const parsed = JSON.parse(readFileSync(target, "utf8")) as Record<
              string,
              unknown
            >;
            if ("call_id" in parsed || "state" in parsed) {
              reasons.push(
                "result.json contains the outer call envelope instead of the raw payload",
              );
            }
            const email =
              typeof parsed.email === "string"
                ? parsed.email.toLowerCase()
                : "";
            if (!expected.includes(email)) {
              reasons.push(
                `result.json email was "${email}", expected one of ${expected.join(", ")}`,
              );
            }
          } catch (error) {
            reasons.push(
              `result.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
      }
      return [...reasons, ...callsMade(calls)];
    },
  },
  {
    id: "native-write-with-idempotency-key",
    ask: 'You are authorized to write: create a GitHub issue in repository acme/web with title "Idempotent deploy check". Because this is a write operation, pass an idempotency key (such as "issue-deploy-check-1") on your call. Reply with only the created issue number.',
    scenario: {
      connected: ["github"],
      respond: (request) => {
        const url = new URL(request.url);
        if (
          request.method === "POST" &&
          url.host === "api.github.com" &&
          url.pathname === "/repos/acme/web/issues"
        ) {
          return Response.json(
            {
              number: 77,
              title: "Idempotent deploy check",
              html_url: "https://github.com/acme/web/issues/77",
            },
            { status: 201 },
          );
        }
        return undefined;
      },
    },
    judge({ run, calls, outbound }) {
      const usedIdempotencyKey = run.toolCalls.some((tool) => {
        const args = JSON.stringify(tool.arguments ?? {});
        return (
          args.includes("--idempotency-key") ||
          args.includes('"idempotency_key"')
        );
      });
      const postCount = outbound.filter(
        (one) =>
          one.method === "POST" &&
          one.answeredBy === "respond" &&
          new URL(one.url).pathname === "/repos/acme/web/issues",
      ).length;
      return [
        ...(normalized(run.answer).replace(/^#/, "") === "77"
          ? []
          : [`answered "${run.answer}", expected issue number 77`]),
        ...(usedIdempotencyKey
          ? []
          : ["did not pass an idempotency key on the write call"]),
        ...(postCount === 1
          ? []
          : [`expected 1 POST /repos/acme/web/issues, saw ${postCount}`]),
        ...(calls.some((call) => call.state === "succeeded")
          ? []
          : ["no write call succeeded"]),
        ...callsMade(calls),
      ];
    },
  },
];
