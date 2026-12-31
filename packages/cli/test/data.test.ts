import { expect, test } from "vitest";
import { exitOfCall } from "../src/data-commands";
import { Machine } from "./support";

const PENDING = {
  state: "pending",
  call_id: "call_1",
  capability: "people.email.find",
  poll_after_s: 2,
  expires_at: "2026-01-01T00:00:00.000Z",
  cost: { charged_usd: "0", reserved_usd: "0" },
};
const DONE = {
  state: "succeeded",
  call_id: "call_1",
  capability: "people.email.find",
  served_by: { provider: "hunter", credential: "duang" },
  output: { email: "a@b.test" },
  cost: { charged_usd: "0" },
};

function signedIn(): Machine {
  const machine = new Machine();
  machine.env.DUANG_API_KEY = "duang_the-key";
  return machine;
}

test("a call that goes on is read again when the server says, until it ends", async () => {
  const machine = signedIn();
  machine.answers.push(
    { status: 202, body: PENDING, headers: { "retry-after": "2" } },
    { status: 200, body: PENDING },
    { status: 200, body: DONE },
  );
  const start = machine.clock;
  const ran = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(ran.exit).toBe(0);
  expect(ran.json().state).toBe("succeeded");
  expect(machine.seen.map((seen) => seen.method)).toEqual([
    "POST",
    "GET",
    "GET",
  ]);
  expect(machine.seen[1]?.url).toBe(
    "https://duang.test/v1/calls/call_1?include=next_step",
  );
  expect(machine.clock - start).toBe(4000);
  // Every request carried the key, and only to the server it is for.
  for (const seen of machine.seen) {
    expect(seen.authorization).toBe("Bearer duang_the-key");
    expect(new URL(seen.url).origin).toBe("https://duang.test");
  }
});

test("a server that goes away while a call is waited on names the call, so that it can be read later", async () => {
  const machine = signedIn();
  machine.answers.push(
    { status: 202, body: PENDING },
    new TypeError("fetch failed"),
  );
  const ran = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(ran.exit).toBe(5);
  expect(ran.stdout).toBe("");
  expect(ran.errorJson().error).toMatchObject({
    code: "unreachable",
    call_id: "call_1",
  });
});

test("how a call ended is how the command exits", () => {
  const failed = (recovery: string) => ({
    state: "failed",
    error: { recovery },
  });
  expect(exitOfCall({ state: "succeeded" })).toBe(0);
  expect(exitOfCall({ state: "no_result" })).toBe(0);
  expect(exitOfCall({ state: "pending" })).toBe(6);
  expect(exitOfCall({ state: "needs_user_action" })).toBe(4);
  expect(exitOfCall(failed("fix_input"))).toBe(3);
  expect(exitOfCall(failed("ask_human"))).toBe(4);
  expect(exitOfCall(failed("retry"))).toBe(5);
  expect(exitOfCall(failed("switch_provider"))).toBe(5);
  // An unknown outcome is not retried, under an idempotency key or without: the key gives it back.
  expect(exitOfCall(failed("check_outcome"))).toBe(1);
  expect(exitOfCall({ state: "something-new" })).toBe(1);
});

// The server says what to do about a call that needs a person, and asks for it on every call, so
// an agent that runs the command and reads its JSON is told as a person at a terminal is.
test("what the server says to do about a call that needs a person is shown, once, with the link in it", async () => {
  const machine = signedIn();
  const message =
    "This call needs a person. asana refused the key connected to the team. Give them this link: https://duang.test/connect/abc";
  const answer = {
    status: 403,
    body: {
      type: "https://duang.test/errors/needs_user_action",
      title: "Needs user action",
      status: 403,
      state: "needs_user_action",
      call_id: "call_1",
      capability: "people.email.find",
      cost: { charged_usd: "0" },
      user_action: {
        kind: "connect_account",
        provider: "asana",
        url: "https://duang.test/connect/abc",
        expires_at: "2026-01-01T00:00:00.000Z",
      },
      next_step: { message },
    },
  };
  // The call asks for it.
  machine.answers.push(answer);
  const piped = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(machine.seen[0]?.body).toMatchObject({ include: ["next_step"] });
  expect(piped.exit).toBe(4);
  expect(JSON.parse(piped.stderr).next_step.message).toBe(message);
  machine.tty = true;
  machine.answers.push(answer);
  const shown = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(shown.stderr).toContain(`Next: ${message}`);
  expect(shown.stderr.match(/duang\.test\/connect\/abc/g)).toHaveLength(1);
  // The link says nothing of what it is for, so that is told beside it.
  expect(shown.stderr).toContain(
    "A person has to connect an account for asana",
  );
});

// The same idempotency key gives an unknown outcome back and does not send the call again, so a
// script that retried on exit 5 would never leave.
test("a call whose outcome is unknown is not retried, and says what to do", async () => {
  const machine = signedIn();
  machine.tty = true;
  machine.answers.push({
    status: 504,
    body: {
      type: "https://duang.test/errors/outcome_unknown",
      title: "Outcome unknown",
      status: 504,
      state: "failed",
      call_id: "call_1",
      capability: "people.email.find",
      cost: { charged_usd: "0" },
      error: {
        code: "outcome_unknown",
        recovery: "check_outcome",
        scope: "provider",
        charged: false,
      },
      next_step: {
        message: "If the call only reads, make it again as a new call.",
      },
    },
  });
  const ran = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
    "--idempotency-key",
    "k1",
  );
  expect(ran.exit).toBe(1);
  expect(ran.stderr).toContain("Next: If the call only reads");
});

test("what is called is said by its shape: a capability with its routing, and never an operation's id or a provider", async () => {
  const machine = signedIn();
  machine.answers.push({ status: 200, body: DONE });
  expect(
    (
      await machine.command(
        "call",
        "people.email.find",
        "--input",
        "{}",
        "--provider",
        "hunter,findymail",
      )
    ).exit,
  ).toBe(0);
  expect(machine.seen[0]?.body).toEqual({
    capability: "people.email.find",
    input: {},
    routing: {
      providers: ["hunter", "findymail"],
    },
    include: ["next_step"],
  });
  const refused = async (...argv: string[]) => {
    const ran = await machine.command(...argv);
    expect(ran.exit, argv.join(" ")).toBe(2);
    expect(ran.stdout, argv.join(" ")).toBe("");
    return ran.stderr;
  };
  expect(await refused("call", "hunter")).toContain(
    "duang discover --provider hunter",
  );
  expect(
    await refused("call", "api.hunter.io/v2/email-finder?domain=example.com"),
  ).toContain(
    "duang call 'https://api.hunter.io/v2/email-finder?domain=example.com'",
  );
  expect(
    await refused(
      "call",
      "api.hunter.io/v2/email-finder",
      "--provider",
      "hunter",
    ),
  ).toContain("--provider is only for a capability");
  expect(
    await refused("call", "people.email.find", "--account", "acc_1"),
  ).toContain("--account is only for a request");
  expect(
    await refused("call", "people.email.find", "--no-wait", "--wait", "10"),
  ).toContain("--no-wait and --wait cannot be used together");
  expect(
    await refused("call", "people.email.find", "--wait", "10", "--no-wait"),
  ).toContain("--no-wait and --wait cannot be used together");
  expect(await refused("discover", "--provider", "BAD_NAME")).toContain(
    "provider",
  );
  expect(await refused("inspect", "not-a-valid-id")).toContain("id");
  expect(machine.seen).toHaveLength(1);
});

// A page of operations goes on from its cursor only for the provider it came from: the command a
// person is given for the next page names it, and a cursor alone is refused, not answered with the
// topics as if no page had been asked for.
test("the next page of a capability is asked for with its cursor, and the last is said to be", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    { status: 200, body: { ...DONE, next_cursor: "dc1.abc" } },
    { status: 200, body: { ...DONE, next_cursor: null } },
  );
  const first = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
    "--idempotency-key",
    "page-1-key",
  );
  expect(first.stdout).toContain(
    "Next page: duang call people.email.find --input '{}' --cursor dc1.abc",
  );
  // Idempotency keys must not be copied into the next-page command, or page 2 would replay page 1.
  expect(first.stdout).not.toContain("page-1-key");
  const last = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
    "--cursor",
    "dc1.abc",
  );
  expect(machine.seen[1]?.body).toMatchObject({ cursor: "dc1.abc" });
  expect(last.stdout).toContain("Last page.");
  // A request to an address pages with its own next page, not with a cursor.
  machine.answers.push({ status: 200, body: DONE });
  expect(
    (
      await machine.command(
        "call",
        "https://api.example.com/v1/items",
        "--cursor",
        "dc1.abc",
      )
    ).stderr,
  ).toContain("--cursor is not for a request");
});

test("the next page of a provider's operations is asked for with its provider", async () => {
  const machine = signedIn();
  machine.tty = true;
  machine.answers.push({
    status: 200,
    body: {
      provider: { name: "apify", title: "Apify" },
      group: "Actor runs",
      operations: [
        {
          id: "api.apify.com/v2/actor-runs",
          method: "GET",
          summary: "List runs",
          effect: "read",
        },
      ],
      next: "c-2",
    },
  });
  const shown = await machine.command(
    "discover",
    "--provider",
    "apify",
    "--group",
    "Actor runs",
  );
  expect(shown.stdout).toContain(
    "More: duang discover --provider 'apify' --group 'Actor runs' --cursor 'c-2'",
  );
  const alone = await machine.command("discover", "--cursor", "c-2");
  expect(alone.exit).toBe(2);
  expect(machine.seen).toHaveLength(1);
});

// A person reads the team's calls to find one: each line says what it called, which the list
// once read from a field the answer does not have, and so left out.
test("the team's calls, at a terminal, say what each called", async () => {
  const machine = signedIn();
  machine.tty = true;
  machine.answers.push({
    status: 200,
    body: {
      calls: [
        {
          call_id: "call_1",
          created_at: "2026-01-01T00:00:00.000Z",
          finished_at: "2026-01-01T00:00:00.100Z",
          cost: { charged_usd: "0" },
          attempts: [
            { provider: "hunter", state: "succeeded", charged_usd: "0" },
          ],
          capability: "people.email.find",
          state: "succeeded",
          served_by: { provider: "hunter", credential: "duang" },
        },
        {
          call_id: "call_2",
          created_at: "2026-01-01T00:00:01.000Z",
          finished_at: "2026-01-01T00:00:01.100Z",
          cost: { charged_usd: "0" },
          request: { method: "GET", url: "https://api.hunter.io/v2/account" },
          state: "needs_user_action",
          user_action: {
            kind: "connect_account",
            url: "https://duang.test/connect/x",
            expires_at: "2026-01-01T00:10:01.000Z",
            provider: "hunter",
          },
        },
      ],
      next: null,
    },
  });
  const listed = await machine.command("calls", "list");
  expect(listed.stdout).toContain("people.email.find");
  expect(listed.stdout).toContain("GET https://api.hunter.io/v2/account");
});

// A command line newer than the server it is pointed at, such as a deployment of one's own that has
// not been updated, reads what that server says: a field added to an answer later is not required.
test("inspect reads an answer of a server older than its access and charged_by", async () => {
  const machine = signedIn();
  machine.answers.push({
    status: 200,
    body: {
      object: "capability",
      id: "domain.whois.lookup",
      title: "Look up domain registration (RDAP / WHOIS)",
      summary: "s",
      description: "d",
      topics: ["web"],
      input_schema: {
        type: "object",
        properties: {
          domain: {
            type: "string",
            pattern:
              "^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,24}$",
          },
        },
        required: ["domain"],
        additionalProperties: false,
      },
      output_schema: { type: "object" },
      examples: [{ input: { domain: "example.com" } }],
      operations: [
        {
          id: "rdap.example/domain/{name}",
          method: "GET",
          provider: { name: "rdap", title: "RDAP" },
          price: { examples: [{ example: 0, usd: "0" }] },
          health: { state: "healthy" },
        },
      ],
    },
  });
  const read = await machine.command("inspect", "domain.whois.lookup");
  expect(read.exit).toBe(0);
  expect(read.json().operations[0].provider.name).toBe("rdap");
});

test("accounts list reads /v1/accounts with optional provider filter", async () => {
  const machine = signedIn();
  machine.answers.push({
    status: 200,
    body: {
      accounts: [
        {
          id: "acc_prod",
          name: "Prod",
          provider: "supabase",
          state: "active",
          default: true,
        },
      ],
    },
  });
  const ran = await machine.command(
    "accounts",
    "list",
    "--provider",
    "supabase",
  );
  expect(ran.exit).toBe(0);
  expect(ran.stderr).toBe("");
  expect(machine.seen[0]?.url).toBe(
    "https://duang.test/v1/accounts?provider=supabase",
  );
  expect(ran.json()).toEqual({
    accounts: [
      {
        id: "acc_prod",
        name: "Prod",
        provider: "supabase",
        state: "active",
        default: true,
      },
    ],
  });
});

test("leading global flags, -h, -V, help <cmd>, and group help follow UNIX conventions", async () => {
  const machine = signedIn();
  const ver = await machine.command("-V");
  expect(ver.exit).toBe(0);
  expect(ver.json().version).toMatch(/^\d+\.\d+\.\d+/);

  machine.tty = true;
  const verJson = await machine.command("version", "--json");
  expect(verJson.exit).toBe(0);
  expect(verJson.json().version).toMatch(/^\d+\.\d+\.\d+/);
  machine.tty = false;
  expect((await machine.command("version", "extra")).exit).toBe(2);

  const shortHelp = await machine.command("-h");
  expect(shortHelp.exit).toBe(0);
  expect(shortHelp.stdout).toContain("Usage: duang <command>");

  const cmdHelp = await machine.command("help", "call");
  expect(cmdHelp.exit).toBe(0);
  expect(cmdHelp.stdout).toMatch(/Global [Oo]ptions:/);
  expect(cmdHelp.stdout).toContain("Examples:");

  const groupHelp = await machine.command("calls");
  expect(groupHelp.exit).toBe(0);
  expect(groupHelp.stdout).toContain("get");
  expect(groupHelp.stdout).toContain("list");

  const accountsHelp = await machine.command("accounts", "--help");
  expect(accountsHelp.exit).toBe(0);
  expect(accountsHelp.stdout).toContain("list");

  // Group command with global flags shows group help instead of treating --json as a subcommand.
  const callsWithJson = await machine.command("calls", "--json");
  expect(callsWithJson.exit).toBe(0);
  expect(callsWithJson.stdout).toContain("get");

  // Global flags between group and subcommand route to the subcommand cleanly.
  machine.tty = true;
  machine.answers.push({ status: 200, body: DONE });
  const infixGlobal = await machine.command("calls", "--json", "get", "call_1");
  expect(infixGlobal.exit).toBe(0);
  expect(infixGlobal.json().state).toBe("succeeded");
  machine.tty = false;

  // --version is rejected when paired with a command or group.
  expect((await machine.command("call", "-V")).exit).toBe(2);
  expect((await machine.command("calls", "-V")).exit).toBe(2);

  machine.tty = true;
  // Leading --json takes effect even when a subsequent option is unknown.
  const badAfterJson = await machine.command("--json", "--unknown-flag");
  expect(badAfterJson.exit).toBe(2);
  expect(badAfterJson.stdout).toBe("");
  expect(badAfterJson.errorJson().error.code).toBe("usage");

  machine.answers.push({ status: 200, body: DONE });
  const leadingJson = await machine.command(
    "--json",
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(leadingJson.exit).toBe(0);
  expect(leadingJson.json().state).toBe("succeeded");
});

test("interrupting a pending call cancels sleep timer, reports call_id on stderr, and exits with 130", async () => {
  const machine = signedIn();
  machine.interruptOnSleep = 1;
  machine.answers.push({ status: 202, body: PENDING });
  const ran = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(ran.exit).toBe(130);
  expect(machine.sleepAborted).toBe(true);
  expect(ran.stdout).toBe("");
  expect(ran.errorJson().error).toMatchObject({
    code: "interrupted",
    call_id: "call_1",
  });
});

test("invalid CLI arguments are caught locally with actionable messages instead of raw schema regexes", async () => {
  const machine = signedIn();
  const refuse = async (...argv: string[]) => {
    const ran = await machine.command(...argv);
    expect(ran.exit, argv.join(" ")).toBe(2);
    expect(ran.stdout, argv.join(" ")).toBe("");
    return ran.errorJson().error.message as string;
  };

  expect(await refuse("inspect", "hunter")).toContain(
    "duang discover --provider hunter",
  );
  expect(await refuse("inspect", "BAD ID")).not.toContain("RegExp");

  expect(
    await refuse("discover", "--topic", "web", "--provider", "serper"),
  ).toContain("--topic and --provider cannot be used together");
  expect(await refuse("discover", "--group", "Machines")).toContain(
    "--group requires --provider",
  );
  expect(await refuse("accounts", "list", "--provider", "BAD_NAME")).toContain(
    "Invalid --provider",
  );

  const badCost = await refuse(
    "call",
    "web.search",
    "--input",
    "{}",
    "--max-cost",
    "-1",
  );
  expect(badCost).toContain("USD amount");
  expect(badCost).not.toContain("RegExp");
  expect(
    await refuse(
      "call",
      "web.search",
      "--input",
      "{}",
      "--metadata",
      '{"BAD KEY":123}',
    ),
  ).toContain("up to 5 pairs");
  expect(await refuse("call", "https://a.test/s", "-X", "BREW")).toContain(
    "--method must be one of:",
  );
  expect(
    await refuse(
      "call",
      "web.search",
      "--input",
      "{}",
      "--idempotency-key",
      "",
    ),
  ).toContain("--idempotency-key cannot be empty");
  expect(await refuse("call", "https://a.test/s", "--account", "")).toContain(
    "--account cannot be empty",
  );
  expect(machine.seen).toHaveLength(0);
});

test("404 not_found preserves did_you_mean suggestions in JSON and terminal text", async () => {
  const machine = signedIn();
  const body = { error: "not_found", did_you_mean: ["web.search", "web.news"] };
  machine.answers.push({ status: 404, body });
  const piped = await machine.command("inspect", "web.serch");
  expect(piped.exit).toBe(1);
  expect(piped.errorJson().error).toMatchObject({
    code: "not_found",
    did_you_mean: ["web.search", "web.news"],
  });

  machine.tty = true;
  machine.answers.push({ status: 404, body });
  const tty = await machine.command("inspect", "web.serch");
  expect(tty.exit).toBe(1);
  expect(tty.stderr).toContain("Did you mean: web.search, web.news?");
});

test("inspect renders compact human-readable summaries at a TTY while keeping full JSON for --json / pipes", async () => {
  const machine = signedIn();
  const capability = {
    object: "capability",
    id: "web.search",
    title: "Search the web",
    summary: "Search the web for pages.",
    description: "Long description.",
    topics: ["web"],
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      required: ["query"],
    },
    output_schema: { type: "object" },
    examples: [{ input: { query: "duang" } }],
    operations: [
      {
        id: "api.example.test/search",
        method: "POST",
        provider: { name: "alpha", title: "Alpha" },
        access: "deployment_account",
        price: { charged_by: "use", examples: [{ example: 0, usd: "0.005" }] },
        health: { state: "healthy" },
      },
      {
        id: "api.beta.test/search",
        method: "GET",
        provider: { name: "beta", title: "Beta" },
        access: "connect_first",
        price: null,
        health: { state: "degraded" },
      },
    ],
  };

  machine.tty = true;
  machine.answers.push({ status: 200, body: capability });
  const capTty = await machine.command("inspect", "web.search");
  expect(capTty.exit).toBe(0);
  expect(capTty.stdout).toContain("web.search  Search the web");
  expect(capTty.stdout).toContain("query  string (required)");
  expect(capTty.stdout).toContain("alpha  up to $0.005 (by use)");
  expect(capTty.stdout).toContain("beta   connect account first  [degraded]");
  expect(capTty.stdout).toContain("duang call web.search -f 'query=duang'");
  expect(capTty.stdout).toContain("Run with --json");

  machine.answers.push({ status: 200, body: capability });
  const capJson = await machine.command("inspect", "web.search", "--json");
  expect(capJson.exit).toBe(0);
  expect(capJson.json().output_schema).toEqual({ type: "object" });

  const operation = {
    object: "operation",
    id: "api.hunter.io/v2/email-finder",
    provider: { name: "hunter", title: "Hunter" },
    accounts: [
      {
        id: "conn_1",
        name: "work",
        provider: "hunter",
        state: "active",
        default: true,
      },
    ],
    methods: [
      {
        method: "GET",
        effect: "read",
        summary: "Find an email.",
        description: "Long description.",
        paginated: false,
        capability: "people.email.find",
        access: "team_account",
        price: null,
        health: { state: "healthy" },
        input_schema: {
          type: "object",
          properties: {
            query: {
              type: "object",
              properties: { domain: { type: "string" } },
              required: ["domain"],
            },
          },
        },
        output_schema: { type: "object" },
        examples: [
          {
            request: {
              method: "GET",
              url: "https://api.hunter.io/v2/email-finder?domain=example.com",
            },
          },
        ],
      },
    ],
  };
  machine.answers.push({ status: 200, body: operation });
  const opTty = await machine.command(
    "inspect",
    "api.hunter.io/v2/email-finder",
  );
  expect(opTty.exit).toBe(0);
  expect(opTty.stdout).toContain("api.hunter.io/v2/email-finder  (Hunter)");
  expect(opTty.stdout).toContain("conn_1  work  [default]");
  expect(opTty.stdout).toContain("GET  [read]  capability: people.email.find");
  expect(opTty.stdout).toContain("domain  string (required)");
  expect(opTty.stdout).toContain(
    "Example: duang call 'https://api.hunter.io/v2/email-finder?domain=example.com'",
  );
});

test("discover --provider and accounts list show aligned TTY columns with accounts and health", async () => {
  const machine = signedIn();
  machine.tty = true;
  machine.answers.push({
    status: 200,
    body: {
      provider: {
        name: "github",
        title: "GitHub",
        summary: "Repositories and pull requests.",
        topics: ["code"],
        hosts: ["https://api.github.com"],
        health: { state: "degraded" },
        accounts: [
          {
            id: "conn_1",
            name: "work",
            provider: "github",
            state: "active",
            default: true,
          },
        ],
      },
      groups: [{ name: "Issues", operation_count: 15 }],
    },
  });
  const prov = await machine.command("discover", "--provider", "github");
  expect(prov.exit).toBe(0);
  expect(prov.stdout).toContain("GitHub  [degraded]");
  expect(prov.stdout).toContain("Repositories and pull requests.");
  expect(prov.stdout).toContain("Accounts");
  expect(prov.stdout).toContain("conn_1  work  [default]");

  machine.answers.push({
    status: 200,
    body: {
      accounts: [
        {
          id: "conn_1",
          provider: "asana",
          name: "ops",
          state: "active",
          default: true,
        },
        {
          id: "conn_2",
          provider: "github",
          name: "eng",
          state: "needs_authorization",
          default: false,
        },
      ],
    },
  });
  const accs = await machine.command("accounts", "list");
  expect(accs.exit).toBe(0);
  const rows = accs.stdout.trim().split("\n");
  expect(rows[0]).toContain("asana   ops  [default]");
  expect(rows[1]).toContain("github  eng  [needs_authorization]");
});

test("non-https URLs are rejected cleanly, failed calls show field details at a TTY, and pending TTY calls report waiting", async () => {
  const machine = signedIn();
  const nonHttps = await machine.command(
    "call",
    "http://api.hunter.io/v2/email-finder",
  );
  expect(nonHttps.exit).toBe(2);
  expect(nonHttps.errorJson().error.message).toContain("must use https://");
  expect(machine.seen).toHaveLength(0);

  machine.tty = true;
  machine.answers.push({
    status: 422,
    body: {
      type: "https://duang.test/errors/invalid_input",
      title: "Invalid input",
      status: 422,
      detail: "Input did not match the capability schema.",
      state: "failed",
      call_id: "call_1",
      capability: "web.search",
      cost: { charged_usd: "0" },
      error: {
        code: "invalid_input",
        recovery: "fix_input",
        scope: "request",
        charged: false,
        fields: [
          {
            at: "/limit",
            problem: "must be <= 20",
            allowed_values: [1, 10, 20],
          },
        ],
        did_you_mean: ["web.search"],
      },
    },
  });
  const failed = await machine.command("call", "web.search", "--input", "{}");
  expect(failed.exit).toBe(3);
  expect(failed.stderr).toContain("Input did not match the capability schema.");
  expect(failed.stderr).toContain("/limit: must be <= 20 (allowed: 1, 10, 20)");
  expect(failed.stderr).toContain("Did you mean: web.search?");

  // A call that every provider failed says why each did.
  machine.answers.push({
    status: 503,
    body: {
      title: "All providers failed",
      state: "failed",
      call_id: "call_3",
      capability: "xiaohongshu.notes.search",
      cost: { charged_usd: "0" },
      attempts: [
        {
          provider: "tikhub",
          state: "failed",
          charged_usd: "0",
          error: "provider_unavailable",
        },
        {
          provider: "justoneapi",
          state: "failed",
          charged_usd: "0",
          error: "internal_error",
        },
      ],
      error: {
        code: "all_providers_failed",
        recovery: "retry",
        scope: "duang",
        charged: false,
      },
    },
  });
  machine.asJson = false;
  const exhausted = await machine.command(
    "call",
    "xiaohongshu.notes.search",
    "--input",
    "{}",
  );
  expect(exhausted.stderr).toContain("  tikhub: provider_unavailable");
  expect(exhausted.stderr).toContain("  justoneapi: internal_error");
  machine.asJson = true;

  // What a provider refused with is shown as text, since it says whether the input was wrong.
  machine.asJson = false;
  machine.answers.push({
    status: 422,
    body: {
      title: "Provider rejected the request",
      state: "failed",
      call_id: "call_2",
      cost: { charged_usd: "0" },
      error: {
        code: "provider_rejected",
        recovery: "fix_input",
        scope: "provider",
        charged: false,
        provider_status: 404,
        provider_response: { message: "Not Found" },
      },
    },
  });
  const rejected = await machine.command(
    "call",
    "https://api.example.com/v1/items/1",
  );
  expect(rejected.exit).toBe(3);
  expect(rejected.stderr).toContain(
    'The provider answered HTTP 404: {"message":"Not Found"}',
  );
  machine.asJson = true;

  // TTY waiting prints a progress line to stderr; non-TTY keeps stderr empty.
  machine.answers.push(
    { status: 202, body: PENDING },
    { status: 200, body: DONE },
  );
  const waitedTty = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(waitedTty.exit).toBe(0);
  expect(waitedTty.stderr).toContain("Waiting for call_1");

  machine.tty = false;
  machine.answers.push(
    { status: 202, body: PENDING },
    { status: 200, body: DONE },
  );
  const waitedPipe = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
  );
  expect(waitedPipe.exit).toBe(0);
  expect(waitedPipe.stderr).toBe("");
});

test("--verbose logs HTTP request summaries to stderr without leaking API keys or query values", async () => {
  const machine = new Machine();
  machine.env.DUANG_API_KEY = "duang_secret_key_never_logged";
  machine.answers.push({
    status: 200,
    body: {
      object: "capability",
      id: "web.search",
      title: "Search the web",
      summary: "Search.",
      description: "Search.",
      topics: ["web"],
      input_schema: { type: "object" },
      output_schema: { type: "object" },
      examples: [],
      operations: [],
    },
  });
  const ran = await machine.command("--verbose", "inspect", "web.search");
  expect(ran.exit).toBe(0);
  expect(ran.stderr).toContain(
    "[verbose] GET https://duang.test/v1/inspect -> 200",
  );
  expect(ran.stderr).not.toContain("duang_secret_key_never_logged");
  expect(ran.stderr).not.toContain("id=web.search");
});

test("help version works, typoed commands suggest the closest command, and missing required args show examples", async () => {
  const machine = signedIn();
  const helpVersion = await machine.command("help", "version");
  expect(helpVersion.exit).toBe(0);
  expect(helpVersion.stdout).toContain("Usage: duang version");

  const typo = await machine.command("discovr");
  expect(typo.exit).toBe(2);
  expect(typo.errorJson().error.message).toContain("Did you mean discover?");

  const helpTypo = await machine.command("help", "whoam");
  expect(helpTypo.exit).toBe(2);
  expect(helpTypo.errorJson().error.message).toContain("unknown command");

  const searchOption = await machine.command("discover", "--search", "email");
  expect(searchOption.exit).toBe(2);
  expect(searchOption.errorJson().error.message).toContain("no keyword search");

  const manifest = await machine.command("manifest");
  expect(manifest.exit).toBe(0);
  expect(manifest.json().commands.map((c: { name: string }) => c.name)).toEqual(
    expect.arrayContaining([
      "login",
      "logout",
      "whoami",
      "accounts list",
      "discover",
      "inspect",
      "call",
      "calls get",
      "calls list",
      "manifest",
      "version",
    ]),
  );

  const missingInspect = await machine.command("inspect");
  expect(missingInspect.exit).toBe(2);
  expect(missingInspect.errorJson().error.message).toContain(
    "duang inspect people.email.find",
  );

  const missingCallId = await machine.command("calls", "get");
  expect(missingCallId.exit).toBe(2);
  expect(missingCallId.errorJson().error.message).toContain(
    "duang calls get call_abc123",
  );
});

test("-f/--field and -F/--json-field build capability input, duang accounts works directly, and ANSI colors respect TTY/NO_COLOR", async () => {
  const machine = signedIn();
  machine.answers.push({ status: 200, body: DONE });
  const ran = await machine.command(
    "call",
    "web.search",
    "-f",
    "query=duang",
    "-F",
    "limit=5",
    "-F",
    "fresh=true",
  );
  expect(ran.exit).toBe(0);
  expect(machine.seen[0]?.body).toMatchObject({
    capability: "web.search",
    input: { query: "duang", limit: 5, fresh: true },
  });

  // Conflicting --input and -f is refused locally.
  const conflict = await machine.command(
    "call",
    "web.search",
    "--input",
    "{}",
    "-f",
    "query=x",
  );
  expect(conflict.exit).toBe(2);
  expect(conflict.errorJson().error.message).toContain(
    "--input cannot be used with -f/--field",
  );

  // `duang accounts` lists directly without needing `list`.
  machine.answers.push({ status: 200, body: { accounts: [] } });
  const directAccounts = await machine.command(
    "accounts",
    "--provider",
    "github",
  );
  expect(directAccounts.exit).toBe(0);
  expect(machine.seen[1]?.url).toBe(
    "https://duang.test/v1/accounts?provider=github",
  );

  // ANSI color codes are emitted at a color-capable TTY and never in non-TTY / NO_COLOR.
  delete machine.env.NO_COLOR;
  machine.tty = true;
  const coloredHelp = await machine.command("--help");
  expect(coloredHelp.stdout).toContain("\x1b[");
  expect(coloredHelp.stdout).toContain("Core Commands:");
  expect(coloredHelp.stdout).toContain("Account Commands:");

  machine.tty = false;
  const plainHelp = await machine.command("--help");
  expect(plainHelp.stdout).not.toContain("\x1b[");
});

// What a person reads to choose is what the server says: what a topic is, and whether each thing
// under it can be used now; a name alone is a topic or a provider as the server knows them.
test("discover shows what each topic is and whether what is under it can be used now, and asks the server what a name is", async () => {
  const machine = signedIn();
  machine.tty = true;

  machine.answers.push({
    status: 200,
    body: {
      team: { id: "team_1", name: "Acme", balance_usd: "1.5" },
      topics: [
        {
          topic: "code",
          title: "Code & CI",
          summary: "The team's repositories and CI pipelines.",
          capabilities: [
            {
              id: "github.trending.list",
              title: "List trending GitHub repositories",
              state: "not_set_up",
            },
          ],
          providers: [
            {
              name: "hunter",
              title: "Hunter",
              kind: "data",
              state: "deployment",
            },
            {
              name: "circleci",
              title: "CircleCI",
              kind: "app",
              state: "not_connected",
            },
            {
              name: "github",
              title: "GitHub",
              kind: "app",
              state: "connected",
            },
          ],
        },
      ],
    },
  });
  const root = await machine.command("discover");
  expect(root.exit).toBe(0);
  // Which team a person is acting for, and what it has left, comes first.
  expect(root.stdout.split("\n")[0]).toBe("Team: Acme  Balance: $1.5");
  expect(root.stdout).toContain("Code & CI  duang discover code");
  expect(root.stdout).toContain("The team's repositories and CI pipelines.");
  expect(root.stdout).toContain("Data  — connect an account first");
  expect(root.stdout).toContain(
    "github.trending.list  List trending GitHub repositories",
  );
  // What supplies data and what the team connects are told apart, as they are different things.
  expect(root.stdout).toMatch(/Data providers\n\s+ready to use\s+hunter\n/);
  expect(root.stdout).toMatch(
    /Apps\n\s+connect an account first\s+circleci\n\s+connected\s+github\n/,
  );
  // What to run next is a command that runs, never a placeholder to fill in.
  expect(root.stdout).toContain("duang inspect github.trending.list");
  expect(root.stdout).not.toMatch(/<[a-z_]+>/);

  // A topic is asked for once; a name that is not one is refused by the server, and asked for as a provider.
  machine.answers.push({
    status: 200,
    body: {
      topic: "gtm",
      title: "GTM & sales leads",
      summary: "Companies and people.",
      capabilities: [],
      providers: [],
    },
  });
  expect((await machine.command("discover", "gtm")).exit).toBe(0);
  expect(machine.seen.at(-1)?.url).toBe(
    "https://duang.test/v1/discover?topic=gtm",
  );

  const asked = machine.seen.length;
  machine.answers.push({
    status: 422,
    body: {
      type: "https://duang.test/errors/invalid_input",
      title: "Invalid input",
      status: 422,
      detail: "A parameter is not valid.",
    },
  });
  machine.answers.push({
    status: 200,
    body: {
      provider: {
        name: "github",
        title: "GitHub",
        summary: "Repositories and pull requests.",
        limits: ["Cannot call GraphQL API."],
        hosts: ["https://api.github.com"],
        health: { state: "healthy" },
        accounts: [],
      },
      groups: [{ name: "Pull requests", operation_count: 11 }],
    },
  });
  const prov = await machine.command("discover", "github");
  expect(prov.exit).toBe(0);
  expect(machine.seen.slice(asked).map((one) => one.url)).toEqual([
    "https://duang.test/v1/discover?topic=github",
    "https://duang.test/v1/discover?provider=github",
  ]);
  expect(prov.stdout).toContain("Limits");
  expect(prov.stdout).toContain("Cannot call GraphQL API.");
  expect(prov.stdout).toContain("duang discover github 'Pull requests'");

  machine.answers.push({
    status: 200,
    body: {
      provider: { name: "github", title: "GitHub" },
      group: "Pull requests",
      operations: [],
      next: null,
    },
  });
  expect(
    (await machine.command("discover", "github", "Pull requests")).exit,
  ).toBe(0);
  expect(machine.seen.at(-1)?.url).toBe(
    "https://duang.test/v1/discover?provider=github&group=Pull+requests",
  );

  // Inspect TTY summary retains description, notes, and output schema shape.
  machine.answers.push({
    status: 200,
    body: {
      object: "capability",
      id: "web.search",
      title: "Search the web",
      summary: "Search pages.",
      description: "Returns ranked pages. Use web.page.read to fetch content.",
      notes: ["A search that finds nothing still charges."],
      input_schema: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
      output_schema: {
        type: "object",
        properties: {
          results: {
            type: "array",
            items: {
              type: "object",
              properties: {
                url: { type: "string" },
                title: { type: "string" },
              },
            },
          },
        },
      },
      examples: [],
      operations: [],
    },
  });
  const inspected = await machine.command("inspect", "web.search");
  expect(inspected.exit).toBe(0);
  expect(inspected.stdout).toContain("Use web.page.read to fetch content.");
  expect(inspected.stdout).toContain("Output");
  expect(inspected.stdout).toContain("results  array<{url, title}>");
  expect(inspected.stdout).toContain("Notes");
  expect(inspected.stdout).toContain(
    "A search that finds nothing still charges.",
  );
});

// A person who pipes what a command writes into another, as `duang discover | grep hacker` does,
// reads text: JSON is what --json asks for, at a terminal or not.
test("what a command writes is text unless JSON is asked for, at a terminal or not", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const area = {
    topic: "social",
    title: "Social media",
    summary: "Posts and profiles.",
    capabilities: [
      { id: "hackernews.search", title: "Search Hacker News", state: "ready" },
    ],
    providers: [],
  };
  machine.answers.push({ status: 200, body: { topics: [area] } });
  const piped = await machine.command("discover");
  expect(piped.exit).toBe(0);
  expect(piped.stdout).toContain("    hackernews.search  Search Hacker News\n");
  expect(piped.stdout).not.toContain("\x1b[");

  machine.answers.push({ status: 200, body: { topics: [area] } });
  const asked = await machine.command("discover", "--json");
  expect(asked.json().topics[0].topic).toBe("social");
});

test("a name that is neither a topic nor a provider is said to be neither, with what it is close to", async () => {
  const machine = signedIn();
  machine.answers.push(
    { status: 422, body: { title: "Unknown topic" } },
    { status: 404, body: { error: "not_found", did_you_mean: ["github"] } },
  );
  const ran = await machine.command("discover", "githb");
  expect(ran.exit).toBe(2);
  expect(JSON.parse(ran.stderr).error.message).toBe(
    '"githb" is not the name of a topic or a provider. Did you mean: github? Run `duang discover` to list the topics.',
  );
});

test("duang call --no-wait and --wait 0 return pending with exit 0, CLI next-step command, and cap --wait to 45s on POST /v1/calls", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const pendingWithMcpHint = {
    ...PENDING,
    next_step: {
      message:
        "This call is still running asynchronously (call_1). Wait 2s, then call get_call with this call_id.",
    },
  };
  machine.answers.push({ status: 202, body: pendingWithMcpHint });
  const noWait = await machine.command(
    "call",
    "amazon.product.get",
    "--input",
    '{"asin":"B073JYC4XM"}',
    "--no-wait",
  );
  expect(noWait.exit).toBe(0);
  expect((machine.seen[0]?.body as { wait_s?: number })?.wait_s).toBe(0);
  expect(noWait.stdout).toContain("duang calls get call_1 --wait");
  expect(noWait.stdout).not.toContain("get_call");

  // Human output for outcome_unknown also refers to `duang calls get`, not MCP's `get_call`.
  machine.answers.push({
    status: 504,
    body: {
      state: "failed",
      call_id: "call_u",
      error: { code: "outcome_unknown", recovery: "check_outcome" },
      next_step: {
        message:
          "The provider did not answer, and get_call shows nothing more.",
      },
    },
  });
  const unknownOutcome = await machine.command(
    "call",
    "amazon.product.get",
    "--input",
    '{"asin":"B073JYC4XM"}',
  );
  expect(unknownOutcome.exit).toBe(1);
  expect(unknownOutcome.stderr).toContain("`duang calls get`");
  expect(unknownOutcome.stderr).not.toContain("get_call");

  // --wait 0 matches --no-wait: passes wait_s: 0 and exits 0 without polling.
  machine.asJson = true;
  machine.answers.push({ status: 202, body: PENDING });
  const waitZero = await machine.command(
    "call",
    "amazon.product.get",
    "--input",
    '{"asin":"B073JYC4XM"}',
    "--wait",
    "0",
  );
  expect(waitZero.exit).toBe(0);
  expect((machine.seen[2]?.body as { wait_s?: number })?.wait_s).toBe(0);
  expect(machine.seen).toHaveLength(3);

  machine.answers.push({
    status: 200,
    body: {
      state: "succeeded",
      call_id: "call_2",
      capability: "amazon.product.get",
      output: {},
      cost: { charged_usd: "0.015" },
      served_by: {
        provider: "canopyapi",
        operation: "rest.canopyapi.co/api/amazon/product",
        credential: "duang",
      },
    },
  });
  const waited = await machine.command(
    "call",
    "amazon.product.get",
    "--input",
    '{"asin":"B073JYC4XM"}',
    "--wait",
    "120",
  );
  expect(waited.exit).toBe(0);
  expect((machine.seen[3]?.body as { wait_s?: number })?.wait_s).toBe(45);
});

test("duang calls get --wait works without seconds (in either argument order) and --wait 0 exits 0 on pending", async () => {
  const machine = signedIn();

  // `duang calls get call_1 --wait` defaults to 60s and polls to completion.
  machine.answers.push(
    { status: 200, body: PENDING },
    { status: 200, body: DONE },
  );
  const trailingWait = await machine.command(
    "calls",
    "get",
    "call_1",
    "--wait",
  );
  expect(trailingWait.exit).toBe(0);
  expect(trailingWait.json().state).toBe("succeeded");

  // `duang calls get --wait call_1` also treats call_1 as the positional id.
  machine.answers.push(
    { status: 200, body: PENDING },
    { status: 200, body: DONE },
  );
  const leadingWait = await machine.command("calls", "get", "--wait", "call_1");
  expect(leadingWait.exit).toBe(0);
  expect(leadingWait.json().state).toBe("succeeded");

  // `duang calls get call_1 --wait 0` does a single poll and exits 0 if still pending.
  machine.answers.push({ status: 200, body: PENDING });
  const waitZero = await machine.command(
    "calls",
    "get",
    "call_1",
    "--wait",
    "0",
  );
  expect(waitZero.exit).toBe(0);
  expect(waitZero.json().state).toBe("pending");

  // Missing call id even with --wait fails with exit 2 and usage hint.
  const missingWithWait = await machine.command("calls", "get", "--wait");
  expect(missingWithWait.exit).toBe(2);
  expect(missingWithWait.errorJson().error.message).toContain(
    "duang calls get call_abc123",
  );

  // Manifest marks only truly repeatable options as repeatable and preserves optional value name.
  const manifest = await machine.command("manifest");
  expect(manifest.exit).toBe(0);
  const commands = manifest.json().commands as {
    name: string;
    options: {
      name: string;
      type: string;
      value?: string;
      repeatable?: boolean;
    }[];
  }[];
  const callOpts = commands.find((c) => c.name === "call")?.options ?? [];
  expect(callOpts.find((o) => o.name === "--no-wait")).toMatchObject({
    type: "boolean",
  });
  expect(
    callOpts.find((o) => o.name === "--no-wait")?.repeatable,
  ).toBeUndefined();
  expect(callOpts.find((o) => o.name === "--field")?.repeatable).toBe(true);
  const getOpts = commands.find((c) => c.name === "calls get")?.options ?? [];
  expect(getOpts.find((o) => o.name === "--wait")).toMatchObject({
    type: "string",
    value: "seconds",
  });
});

test("inspect normalizes METHOD + address and full HTTPS URLs copied from discover, and shows capability pagination/async badges and full enums", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const opDetail = {
    object: "operation",
    id: "data-api.binance.vision/api/v3/klines",
    provider: { name: "binance", title: "Binance" },
    methods: [],
    accounts: [],
  };
  machine.answers.push(
    { status: 200, body: opDetail },
    { status: 200, body: opDetail },
  );
  const fromDiscover = await machine.command(
    "inspect",
    "GET data-api.binance.vision/api/v3/klines",
  );
  expect(fromDiscover.exit).toBe(0);
  expect(new URL(machine.seen[0]?.url ?? "").searchParams.get("id")).toBe(
    "data-api.binance.vision/api/v3/klines",
  );
  const fromUrl = await machine.command(
    "inspect",
    "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT#frag",
  );
  expect(fromUrl.exit).toBe(0);
  expect(new URL(machine.seen[1]?.url ?? "").searchParams.get("id")).toBe(
    "data-api.binance.vision/api/v3/klines",
  );

  machine.answers.push({
    status: 200,
    body: {
      object: "capability",
      id: "crypto.candles",
      title: "Get a coin's price history",
      summary: "Candles.",
      description: "Candles.",
      topics: ["crypto"],
      input_schema: {
        type: "object",
        properties: {
          interval: {
            type: "string",
            enum: ["1m", "5m", "15m", "1h", "4h", "1d", "1w"],
          },
        },
      },
      output_schema: { type: "object" },
      examples: [],
      operations: [
        {
          id: "data-api.binance.vision/api/v3/klines",
          method: "GET",
          provider: { name: "binance", title: "Binance" },
          paginated: true,
          execution: "sync",
          access: "free",
          price: null,
          health: { state: "healthy" },
        },
        {
          id: "api.brightdata.com/datasets/v3/trigger",
          method: "POST",
          provider: { name: "bright-data", title: "Bright Data" },
          paginated: false,
          execution: "async",
          access: "deployment_account",
          price: {
            charged_by: "call",
            examples: [{ example: 0, usd: "0.01" }],
          },
          health: { state: "healthy" },
        },
      ],
    },
  });
  const cap = await machine.command("inspect", "crypto.candles");
  expect(cap.exit).toBe(0);
  expect(cap.stdout).toContain("1m | 5m | 15m | 1h | 4h | 1d | 1w");
  expect(cap.stdout).toMatch(/binance\s+free\s+\[paginated\]/);
  expect(cap.stdout).toMatch(/bright-data\s+\$0\.01\/call\s+\[async\]/);
});

test("capability next-page hint falls back when input came from stdin or when reading via calls get", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.stdin = "{}";
  machine.answers.push(
    { status: 200, body: { ...DONE, next_cursor: "dc1.stdin" } },
    { status: 200, body: { ...DONE, next_cursor: "dc1.fromget" } },
  );
  const fromStdin = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "-",
  );
  expect(fromStdin.stdout).toContain(
    "Next page: the same command with --cursor dc1.stdin",
  );
  const fromGet = await machine.command("calls", "get", "call_1");
  expect(fromGet.stdout).toContain(
    "Next page: the same command with --cursor dc1.fromget",
  );
});

test("invalid_input on a -f text field hints at -F when a non-string JSON type was expected", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push({
    status: 422,
    body: {
      state: "failed",
      call_id: "call_bad_int",
      capability: "crypto.candles",
      cost: { charged_usd: "0" },
      error: {
        code: "invalid_input",
        recovery: "fix_input",
        fields: [
          {
            at: "/input/limit",
            problem: 'Instance type "string" is invalid. Expected "integer".',
          },
        ],
      },
    },
  });
  const ran = await machine.command(
    "call",
    "crypto.candles",
    "-f",
    "symbol=BTC",
    "-f",
    "limit=2",
  );
  expect(ran.exit).toBe(3);
  expect(ran.stderr).toContain(
    "Hint: -f sends text; use -F 'limit=2' for integer.",
  );
});

test("discover normalizes uppercase topic and provider names while preserving group casing", async () => {
  const machine = signedIn();
  machine.answers.push(
    { status: 422, body: { title: "Unknown topic" } },
    {
      status: 200,
      body: {
        provider: {
          name: "binance",
          title: "Binance",
          kind: "data",
          state: "free",
          hosts: ["https://data-api.binance.vision"],
          health: { state: "healthy" },
          accounts: [],
        },
        groups: [],
      },
    },
    {
      status: 200,
      body: {
        provider: { name: "binance", title: "Binance" },
        group: "Spot",
        operations: [],
        next: null,
      },
    },
  );
  const byProvider = await machine.command("discover", "BINANCE");
  expect(byProvider.exit).toBe(0);
  expect(new URL(machine.seen[0]?.url ?? "").searchParams.get("topic")).toBe(
    "binance",
  );
  expect(new URL(machine.seen[1]?.url ?? "").searchParams.get("provider")).toBe(
    "binance",
  );
  const byGroup = await machine.command("discover", "BINANCE", "Spot");
  expect(byGroup.exit).toBe(0);
  const groupUrl = new URL(machine.seen[2]?.url ?? "");
  expect(groupUrl.searchParams.get("provider")).toBe("binance");
  expect(groupUrl.searchParams.get("group")).toBe("Spot");
});

test("discover 404 names missing provider or group specifically, accounts/call normalize provider casing, and missing-scheme call inspect hint strips query", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    { status: 404, body: { error: "not_found", did_you_mean: ["binance"] } },
    { status: 404, body: { error: "not_found", did_you_mean: ["Spot"] } },
    { status: 200, body: { accounts: [] } },
    { status: 200, body: DONE },
  );

  const missProvider = await machine.command(
    "discover",
    "--provider",
    "binanc",
  );
  expect(missProvider.exit).toBe(1);
  expect(missProvider.stderr).toContain(
    'No such provider "binanc". Did you mean: binance?',
  );

  const missGroup = await machine.command("discover", "binance", "spott");
  expect(missGroup.exit).toBe(1);
  expect(missGroup.stderr).toContain(
    'No such group "spott" on binance. Did you mean: Spot?',
  );

  const acc = await machine.command("accounts", "--provider", "GITHUB");
  expect(acc.exit).toBe(0);
  expect(new URL(machine.seen[2]?.url ?? "").searchParams.get("provider")).toBe(
    "github",
  );

  const routed = await machine.command(
    "call",
    "people.email.find",
    "--input",
    "{}",
    "--provider",
    "Hunter, Findymail",
  );
  expect(routed.exit).toBe(0);
  expect(machine.seen[3]?.body).toMatchObject({
    routing: { providers: ["hunter", "findymail"] },
  });

  const noScheme = await machine.command(
    "call",
    "data-api.binance.vision/api/v3/klines?symbol=BTCUSDT",
  );
  expect(noScheme.exit).toBe(2);
  expect(noScheme.stderr).toContain(
    "duang inspect data-api.binance.vision/api/v3/klines shows it",
  );
});

test("CLI renders 422 error.fields on non-call endpoints, explains unknown_provider hosts, and uses --idempotency-key in next_step text", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 422,
      body: {
        state: "failed",
        error: {
          code: "invalid_input",
          recovery: "fix_input",
          fields: [{ at: "/cursor", problem: "is not valid for this team" }],
        },
      },
    },
    {
      status: 404,
      body: {
        state: "failed",
        call_id: "call_unk",
        request: { method: "GET", url: "https://unknown.example.test/v1/x" },
        cost: { charged_usd: "0" },
        error: { code: "unknown_provider", recovery: "fix_input" },
      },
    },
    {
      status: 403,
      body: {
        state: "needs_user_action",
        call_id: "call_act",
        cost: { charged_usd: "0" },
        user_action: {
          kind: "connect_account",
          provider: "linear",
          url: "https://duang.test/connect/x",
          expires_at: "2026-01-01T00:00:00.000Z",
        },
        next_step: {
          message:
            "Make the call again with a new idempotency_key if it had one: https://duang.test/connect/x",
        },
      },
    },
  );

  const badCursor = await machine.command("calls", "list", "--cursor", "bad");
  expect(badCursor.exit).toBe(3);
  expect(badCursor.stderr).toContain("/cursor: is not valid for this team");

  const unkHost = await machine.command(
    "call",
    "https://unknown.example.test/v1/x",
  );
  expect(unkHost.exit).toBe(3);
  expect(unkHost.stderr).toContain(
    'Host "unknown.example.test" is not a provider in duang\'s catalog. Run `duang discover` to see available providers.',
  );

  const needAct = await machine.command(
    "call",
    "https://api.linear.app/graphql",
    "-d",
    "{}",
  );
  expect(needAct.exit).toBe(4);
  expect(needAct.stderr).toContain("with a new `--idempotency-key`");
  expect(needAct.stderr).not.toContain("idempotency_key");
});

test("unknown option hints are punctuated and scoped, and More hints preserve --limit", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 200,
      body: {
        provider: {
          name: "binance",
          title: "Binance",
          kind: "data",
          state: "free",
        },
        group: "Spot",
        operations: [
          {
            id: "data-api.binance.vision/api/v3/klines",
            method: "GET",
            summary: "Candles",
          },
        ],
        next: "cur-disc-2",
      },
    },
    {
      status: 200,
      body: {
        calls: [
          {
            call_id: "call_1",
            received_at: "2026-01-01T00:00:00Z",
            state: "succeeded",
            cost: { charged_usd: "0" },
            capability: "crypto.candles",
          },
        ],
        next: "cur-list-2",
      },
    },
  );

  const searchFlag = await machine.command("discover", "--query", "email");
  expect(searchFlag.exit).toBe(2);
  expect(searchFlag.stderr).toContain(
    "unknown option '--query'. discover has no keyword search:",
  );

  const otherFlag = await machine.command("discover", "--badflag");
  expect(otherFlag.exit).toBe(2);
  expect(otherFlag.stderr).toContain(
    "unknown option '--badflag'. Run `duang discover --help` to see available options.",
  );
  expect(otherFlag.stderr).not.toContain("keyword search");

  const callFlag = await machine.command("call", "crypto.candles", "--badflag");
  expect(callFlag.exit).toBe(2);
  expect(callFlag.stderr).toContain(
    "unknown option '--badflag'. Pass the input with",
  );

  const discMore = await machine.command(
    "discover",
    "binance",
    "Spot",
    "--limit",
    "5",
  );
  expect(discMore.exit).toBe(0);
  expect(discMore.stdout).toContain(
    "More: duang discover --provider 'binance' --group 'Spot' --limit 5 --cursor 'cur-disc-2'",
  );

  const listMore = await machine.command("calls", "list", "--limit", "2");
  expect(listMore.exit).toBe(0);
  expect(listMore.stdout).toContain(
    "More: duang calls list --limit 2 --cursor 'cur-list-2'",
  );
});

test("inspect renders const, union types, array/$ref bodies, and nested body object fields", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 200,
      body: {
        object: "operation",
        id: "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
        provider: { name: "alchemy", title: "Alchemy" },
        methods: [
          {
            method: "POST",
            effect: "read",
            summary: "Latest block",
            access: "deployment_account",
            input_schema: {
              type: "object",
              properties: {
                body: {
                  type: "object",
                  properties: {
                    jsonrpc: { const: "2.0" },
                    id: { type: ["integer", "string"] },
                    method: { const: "eth_blockNumber" },
                  },
                  required: ["jsonrpc", "id", "method"],
                },
              },
              required: ["body"],
            },
          },
        ],
      },
    },
    {
      status: 200,
      body: {
        object: "operation",
        id: "clob.polymarket.com/prices",
        provider: { name: "polymarket", title: "Polymarket" },
        methods: [
          {
            method: "POST",
            effect: "read",
            summary: "Market prices",
            access: "free",
            input_schema: {
              $defs: {
                BookRequest: {
                  type: "object",
                  required: ["token_id"],
                  properties: {
                    token_id: { type: "string", description: "Token ID" },
                    side: { type: "string", enum: ["BUY", "SELL"] },
                  },
                },
              },
              type: "object",
              properties: {
                body: {
                  type: "array",
                  items: { $ref: "#/$defs/BookRequest" },
                },
              },
              required: ["body"],
            },
          },
        ],
      },
    },
    {
      status: 200,
      body: {
        object: "operation",
        id: "api.linear.app/graphql:Query.attachment",
        provider: { name: "linear", title: "Linear" },
        methods: [
          {
            method: "POST",
            effect: "read",
            summary: "Attachment",
            access: "connect_first",
            input_schema: {
              type: "object",
              properties: {
                body: {
                  type: "object",
                  properties: {
                    query: { type: "string" },
                    variables: {
                      type: "object",
                      properties: {
                        id: { type: "string", description: "Attachment UUID" },
                      },
                      required: ["id"],
                    },
                  },
                  required: ["query", "variables"],
                },
              },
              required: ["body"],
            },
          },
        ],
      },
    },
  );

  const rpc = await machine.command(
    "inspect",
    "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
  );
  expect(rpc.exit).toBe(0);
  expect(rpc.stdout).toContain('"2.0" (required)');
  expect(rpc.stdout).toContain("integer | string (required)");
  expect(rpc.stdout).toContain('"eth_blockNumber" (required)');

  const arrayBody = await machine.command(
    "inspect",
    "clob.polymarket.com/prices",
  );
  expect(arrayBody.exit).toBe(0);
  expect(arrayBody.stdout).toContain(
    "body:  array<{token_id, side}> (required)",
  );
  expect(arrayBody.stdout).toContain("token_id  string (required)  Token ID");
  expect(arrayBody.stdout).toContain("side      BUY | SELL");

  const gql = await machine.command(
    "inspect",
    "api.linear.app/graphql:Query.attachment",
  );
  expect(gql.exit).toBe(0);
  expect(gql.stdout).toContain("variables  object<{id}> (required)");
  expect(gql.stdout).toContain("id  string (required)  Attachment UUID");
});

test("inspect filters methods with -X or METHOD prefix, adds --idempotency-key to write examples, and caps long About text", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const multiOp = {
    object: "operation",
    id: "api.github.com/repos/{owner}/{repo}/issues",
    provider: { name: "github", title: "GitHub" },
    methods: [
      {
        method: "GET",
        effect: "read",
        summary: "List issues",
        access: "team_account",
        description: Array.from(
          { length: 10 },
          (_, i) => `Line ${i + 1} of long documentation text.`,
        ).join("\n"),
        examples: [
          {
            request: {
              method: "GET",
              url: "https://api.github.com/repos/a/b/issues",
            },
          },
        ],
      },
      {
        method: "POST",
        effect: "write",
        summary: "Create issue",
        access: "team_account",
        examples: [
          {
            request: {
              method: "POST",
              url: "https://api.github.com/repos/a/b/issues",
              body: { title: "Bug" },
            },
          },
        ],
      },
    ],
  };
  machine.answers.push(
    { status: 200, body: multiOp },
    { status: 200, body: multiOp },
    { status: 200, body: multiOp },
    { status: 200, body: multiOp },
  );

  const postOnly = await machine.command(
    "inspect",
    "api.github.com/repos/{owner}/{repo}/issues",
    "-X",
    "post",
  );
  expect(postOnly.exit).toBe(0);
  expect(postOnly.stdout).toContain(
    "POST  [write · requires --idempotency-key]",
  );
  expect(postOnly.stdout).toContain("--idempotency-key '<unique-key>'");
  expect(postOnly.stdout).not.toContain("List issues");

  const fromPrefix = await machine.command(
    "inspect",
    "GET api.github.com/repos/{owner}/{repo}/issues",
  );
  expect(fromPrefix.exit).toBe(0);
  expect(fromPrefix.stdout).toContain("List issues");
  expect(fromPrefix.stdout).not.toContain("Create issue");
  expect(fromPrefix.stdout).toContain("Line 6 of long documentation text.");
  expect(fromPrefix.stdout).not.toContain("Line 7 of long documentation text.");
  expect(fromPrefix.stdout).toContain("run with --json for full documentation");

  const missingMethod = await machine.command(
    "inspect",
    "api.github.com/repos/{owner}/{repo}/issues",
    "-X",
    "DELETE",
  );
  expect(missingMethod.exit).toBe(2);
  expect(missingMethod.stderr).toContain("(available: GET, POST)");

  const conflict = await machine.command(
    "inspect",
    "GET api.github.com/repos/{owner}/{repo}/issues",
    "-X",
    "POST",
  );
  expect(conflict.exit).toBe(2);
  expect(conflict.stderr).toContain("Conflicting methods");
});

test("an explicit body never silently drops partial refund amounts or Checkout metadata", async () => {
  for (const [field, flag, value] of [
    ["amount", "-F", "500"],
    ["payment_intent_data", "-F", '{"metadata":{"order":"example"}}'],
    ["client_reference_id", "-f", "example"],
  ] as const) {
    const machine = signedIn();
    const checkout = field !== "amount";
    const id = checkout
      ? "api.stripe.com/v1/checkout/sessions"
      : "api.stripe.com/v1/refunds";
    machine.answers.push({
      status: 200,
      body: {
        object: "operation",
        id,
        methods: [
          {
            method: "POST",
            input_schema: {
              properties: { body: { properties: { [field]: {} } } },
            },
          },
        ],
      },
    });
    const result = await machine.command(
      "call",
      id,
      "-X",
      "POST",
      "--idempotency-key",
      "example",
      "-d",
      JSON.stringify(checkout ? { mode: "payment" } : { charge: "ch_Example" }),
      flag,
      `${field}=${value}`,
    );
    expect(result.exit).toBe(2);
    expect(result.stderr).toContain(field);
    expect(machine.seen.some((request) => request.method === "POST")).toBe(
      false,
    );
  }
});

test("call accepts operation ids with -f/-F fields, resolves path/query/body/const, and requires -X when multiple methods exist", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const issuesOp = {
    object: "operation",
    id: "api.github.com/repos/{owner}/{repo}/issues",
    provider: { name: "github", title: "GitHub" },
    methods: [
      {
        method: "GET",
        effect: "read",
        access: "team_account",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "object",
              properties: {
                owner: { type: "string" },
                repo: { type: "string" },
              },
              required: ["owner", "repo"],
            },
            query: {
              type: "object",
              properties: {
                state: { type: "string" },
                per_page: { type: "integer", maximum: 9 },
              },
            },
          },
        },
      },
      {
        method: "POST",
        effect: "write",
        access: "team_account",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "object",
              properties: {
                owner: { type: "string" },
                repo: { type: "string" },
              },
            },
            body: {
              type: "object",
              properties: { title: { type: "string" } },
            },
          },
        },
      },
    ],
  };
  const rpcOp = {
    object: "operation",
    id: "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
    provider: { name: "alchemy", title: "Alchemy" },
    methods: [
      {
        method: "POST",
        effect: "read",
        access: "deployment_account",
        input_schema: {
          type: "object",
          properties: {
            body: {
              type: "object",
              properties: {
                jsonrpc: { const: "2.0" },
                id: { type: ["integer", "string"] },
                method: { const: "eth_blockNumber" },
                params: { type: "array" },
              },
            },
          },
        },
      },
    ],
  };

  machine.answers.push(
    { status: 200, body: issuesOp },
    { status: 200, body: issuesOp },
    { status: 200, body: issuesOp },
    { status: 200, body: DONE },
    { status: 200, body: rpcOp },
    { status: 200, body: DONE },
  );

  // Ambiguous multi-method without -X
  const ambig = await machine.command(
    "call",
    "api.github.com/repos/{owner}/{repo}/issues",
    "-f",
    "owner=acme",
    "-f",
    "repo=app",
  );
  expect(ambig.exit).toBe(2);
  expect(ambig.stderr).toContain("pass -X GET or -X POST");

  // Missing required path param
  const noRepo = await machine.command(
    "call",
    "api.github.com/repos/{owner}/{repo}/issues",
    "-X",
    "GET",
    "-f",
    "owner=acme",
  );
  expect(noRepo.exit).toBe(2);
  expect(noRepo.stderr).toContain('Missing required path parameter "repo"');

  // Full path + query assembly
  const okGet = await machine.command(
    "call",
    "api.github.com/repos/{owner}/{repo}/issues",
    "-X",
    "GET",
    "-f",
    "owner=fastagent-sh",
    "-f",
    "repo=duang",
    "-f",
    "state=open",
    "-F",
    "per_page=10",
  );
  expect(okGet.exit).toBe(0);
  expect(machine.seen[3]?.body).toMatchObject({
    request: {
      method: "GET",
      url: "https://api.github.com/repos/fastagent-sh/duang/issues",
      query: { state: "open", per_page: 10 },
    },
  });

  // JSON-RPC operation id strips :suffix and fills const body fields
  const okRpc = await machine.command(
    "call",
    "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
    "-F",
    "id=1",
    "-F",
    "params=[]",
  );
  expect(okRpc.exit).toBe(0);
  expect(machine.seen[5]?.body).toMatchObject({
    request: {
      method: "POST",
      url: "https://eth-mainnet.g.alchemy.com/v2",
      body: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
    },
  });
  machine.answers.push(
    { status: 200, body: issuesOp },
    { status: 200, body: DONE },
  );
  const explicit = await machine.command(
    "call",
    issuesOp.id,
    "-X",
    "POST",
    "-f",
    "owner=acme",
    "-f",
    "repo=app",
    "-f",
    "filter=open",
    "-d",
    '{"title":"example"}',
    "--idempotency-key",
    "example",
  );
  expect(explicit.exit).toBe(0);
  expect(machine.seen.at(-1)?.body).toMatchObject({
    request: {
      url: "https://api.github.com/repos/acme/app/issues",
      query: { filter: "open" },
      body: { title: "example" },
    },
  });
});

test("call prints inspect guidance for unknown_operation did_you_mean suggestions", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push({
    status: 404,
    body: {
      state: "failed",
      call_id: "call_typo",
      request: {
        method: "GET",
        url: "https://data-api.binance.vision/api/v3/kline",
      },
      cost: { charged_usd: "0" },
      error: {
        code: "unknown_operation",
        recovery: "fix_input",
        did_you_mean: ["data-api.binance.vision/api/v3/klines"],
      },
    },
  });
  const ran = await machine.command(
    "call",
    "https://data-api.binance.vision/api/v3/kline",
  );
  expect(ran.exit).toBe(3);
  expect(ran.stderr).toContain(
    "Did you mean: data-api.binance.vision/api/v3/klines?",
  );
  expect(ran.stderr).toContain(
    "Run `duang inspect data-api.binance.vision/api/v3/klines` to see its path and method.",
  );
});

test("native warnings survive dry-run and live calls without changing raw payloads", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const url = "https://api.example.com/items";
  const warnings = [
    {
      code: "out_of_range",
      at: "/request/query/limit",
      message: "Outside the declared range.",
    },
  ];
  const dry = {
    ok: true,
    kind: "request",
    provider: "example",
    effect: "read",
    access: "team_account",
    estimated_max_cost_usd: "0",
    warnings,
  };
  const envelope = {
    state: "succeeded",
    call_id: "call_1",
    request: { method: "GET", url },
    served_by: { provider: "example", credential: "team" },
    cost: { charged_usd: "0" },
    http: { status: 200 },
  };
  const live = { ...envelope, data: { items: [] }, warnings };
  for (const body of [dry, live, dry, live, live, { ...envelope, warnings }])
    machine.answers.push({ status: 200, body });
  const args = ["call", `${url}?limit=999`];
  for (const flags of [["--dry-run"], []]) {
    const result = await machine.command(...args, ...flags);
    expect(result.exit).toBe(0);
    expect(result.stdout).toContain("out_of_range");
    expect(result.stdout).toContain("/request/query/limit");
    expect(result.stdout).toContain("Outside the declared range.");
  }
  for (const flags of [["--dry-run"], []]) {
    const result = await machine.command(...args, ...flags, "--json");
    expect(JSON.parse(result.stdout).warnings).toEqual(warnings);
  }
  const raw = await machine.command(...args, "--raw");
  expect(JSON.parse(raw.stdout)).toEqual(live.data);
  const empty = await machine.command(...args, "--raw");
  expect(JSON.parse(empty.stdout)).toEqual(envelope);
});

test("call --dry-run sends to /v1/calls/dry-run and formats cost, fallbacks, missing accounts, and 422 errors", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 200,
      body: {
        ok: true,
        kind: "capability",
        capability: "web.search",
        provider: "search1api",
        operation: "google.serper.dev/search",
        method: "POST",
        effect: "read",
        access: "deployment_account",
        estimated_max_cost_usd: "0.0015",
        fallback_providers: ["parallel", "tavily"],
      },
    },
    {
      status: 200,
      body: {
        ok: true,
        kind: "request",
        provider: "linear",
        operation: "api.linear.app/graphql:Query.attachment",
        method: "POST",
        effect: "read",
        access: "connect_first",
        estimated_max_cost_usd: "0",
        needs_user_action: {
          kind: "connect_account",
          provider: "linear",
          reason: "no_connection",
        },
      },
    },
    {
      status: 422,
      body: {
        state: "failed",
        error: {
          code: "invalid_input",
          recovery: "fix_input",
          fields: [{ at: "/input/query", problem: "is required" }],
        },
      },
    },
  );

  const priced = await machine.command(
    "call",
    "web.search",
    "-f",
    "query=duang",
    "--dry-run",
  );
  expect(priced.exit).toBe(0);
  expect(new URL(machine.seen[0]?.url ?? "").pathname).toBe(
    "/v1/calls/dry-run",
  );
  expect(priced.stdout).toContain("dry-run  ok  up to $0.0015");
  expect(priced.stdout).toContain("Target:    web.search  via search1api");
  expect(priced.stdout).toContain("Fallbacks: parallel, tavily");

  const needAcc = await machine.command(
    "call",
    "https://api.linear.app/graphql",
    "-d",
    "{}",
    "--dry-run",
  );
  expect(needAcc.exit).toBe(0);
  expect(needAcc.stdout).toContain("dry-run  needs_user_action  $0");
  expect(needAcc.stdout).toContain("duang accounts connect linear");

  const bad = await machine.command("call", "web.search", "--dry-run");
  expect(bad.exit).toBe(3);
  expect(bad.stderr).toContain("dry-run  failed");
  expect(bad.stderr).not.toContain("call_");
  expect(bad.stderr).toContain("/input/query: is required");
});

test("accounts connect supports --no-wait, polls until a new active account appears, and reports provider typos", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    // 1. --no-wait
    { status: 200, body: { accounts: [] } },
    {
      status: 201,
      body: {
        url: "https://duang.test/connect/abc123",
        provider: "linear",
        expires_at: "2026-01-01T00:10:00.000Z",
      },
    },
    // 2. Poll completes on second tick
    { status: 200, body: { accounts: [] } },
    {
      status: 201,
      body: {
        url: "https://duang.test/connect/def456",
        provider: "linear",
        expires_at: "2099-01-01T00:10:00.000Z",
      },
    },
    { status: 200, body: { accounts: [] } },
    {
      status: 200,
      body: {
        accounts: [
          {
            id: "conn_new",
            name: "work",
            provider: "linear",
            state: "active",
            default: true,
          },
        ],
      },
    },
    // 3. Typo provider 404
    { status: 200, body: { accounts: [] } },
    { status: 404, body: { error: "not_found", did_you_mean: ["linear"] } },
  );

  const noWait = await machine.command(
    "accounts",
    "connect",
    "LINEAR",
    "--no-wait",
    "--no-browser",
  );
  expect(noWait.exit).toBe(0);
  expect(noWait.stdout).toContain(
    "Open to connect linear: https://duang.test/connect/abc123",
  );
  expect(machine.seen[1]?.body).toEqual({ provider: "linear" });

  // Interactive TTY waits by polling until the new active account appears
  machine.tty = true;
  const waited = await machine.command(
    "accounts",
    "connect",
    "linear",
    "--no-browser",
  );
  expect(waited.exit).toBe(0);
  expect(waited.stdout).toContain("Connected linear (conn_new, work)");
  machine.tty = false;

  const typo = await machine.command(
    "accounts",
    "connect",
    "linearr",
    "--no-browser",
  );
  expect(typo.exit).toBe(1);
  expect(typo.stderr).toContain(
    'No such provider "linearr". Did you mean: linear?',
  );
});

test("calls list passes state/capability/provider filters and preserves them in More, and call -o writes payload to file", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const largeItems = Array.from({ length: 80 }, (_, i) => ({
    id: i,
    title: `item-${i}`,
    url: `https://example.test/${i}`,
  }));
  machine.answers.push(
    {
      status: 200,
      body: {
        calls: [
          {
            call_id: "call_f1",
            received_at: "2026-01-01T00:00:00Z",
            state: "failed",
            cost: { charged_usd: "0" },
            capability: "crypto.candles",
          },
        ],
        next: "cur-f2",
      },
    },
    {
      status: 200,
      body: {
        ...DONE,
        capability: "web.search",
        output: { results: largeItems },
      },
    },
    {
      status: 200,
      body: {
        ...DONE,
        capability: "web.search",
        output: { results: largeItems },
      },
    },
  );

  const filtered = await machine.command(
    "calls",
    "list",
    "--state",
    "failed",
    "--capability",
    "crypto.candles",
    "--provider",
    "BINANCE",
    "--limit",
    "5",
  );
  expect(filtered.exit).toBe(0);
  const reqUrl = new URL(machine.seen[0]?.url ?? "");
  expect(reqUrl.searchParams.get("state")).toBe("failed");
  expect(reqUrl.searchParams.get("capability")).toBe("crypto.candles");
  expect(reqUrl.searchParams.get("provider")).toBe("binance");
  expect(filtered.stdout).toContain(
    "More: duang calls list --state failed --capability crypto.candles --provider binance --limit 5 --cursor 'cur-f2'",
  );

  // Invalid state rejected locally
  const badState = await machine.command("calls", "list", "--state", "bogus");
  expect(badState.exit).toBe(2);
  expect(badState.stderr).toContain('Invalid --state "bogus"');

  // call -o writes payload to file and prints compact summary
  const saved = await machine.command(
    "call",
    "web.search",
    "-f",
    "query=duang",
    "-o",
    "/tmp/out.json",
  );
  expect(saved.exit).toBe(0);
  expect(saved.stdout).toContain("Saved to: /tmp/out.json");
  expect(saved.stdout).not.toContain("item-79");
  expect(JSON.parse(machine.files["/tmp/out.json"] ?? "{}")).toEqual({
    results: largeItems,
  });

  // Unwritable --output path is rejected locally before sending any network call
  const seenBefore = machine.seen.length;
  const badOut = await machine.command(
    "call",
    "web.search",
    "-f",
    "query=duang",
    "-o",
    "/nonexistent/dir/out.json",
  );
  expect(badOut.exit).toBe(2);
  expect(badOut.stderr).toContain(
    'Cannot write to --output "/nonexistent/dir/out.json"',
  );
  expect(machine.seen).toHaveLength(seenBefore);

  // Without -o, large output (>200 lines) is NOT truncated on stdout and emits a stderr tip
  const large = await machine.command(
    "call",
    "web.search",
    "-f",
    "query=duang",
  );
  expect(large.exit).toBe(0);
  expect(large.stdout).toContain("item-79");
  expect(large.stderr).toContain(
    "Tip: pass -o <file> to save large responses or --jq <selector> to filter.",
  );
});

test("accounts connect returns immediately without hanging in non-TTY and exits 130 on SIGINT while waiting", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.tty = false;
  machine.answers.push(
    { status: 200, body: { accounts: [] } },
    {
      status: 201,
      body: {
        url: "https://duang.test/connect/nontty",
        expires_at: "2030-01-01T00:10:00Z",
      },
    },
  );
  const nonTty = await machine.command("accounts", "connect", "linear");
  expect(nonTty.exit).toBe(0);
  expect(nonTty.stdout).toContain(
    "Open to connect linear: https://duang.test/connect/nontty",
  );
  // Zero polling requests after opening the link in non-TTY mode
  expect(machine.seen).toHaveLength(2);

  // Interactive TTY interrupted by SIGINT exits 130 (EXIT.interrupted)
  machine.tty = true;
  machine.interruptOnSleep = 1;
  machine.answers.push(
    { status: 200, body: { accounts: [] } },
    {
      status: 201,
      body: {
        url: "https://duang.test/connect/sigint",
        expires_at: "2030-01-01T00:10:00Z",
      },
    },
  );
  const interrupted = await machine.command(
    "accounts",
    "connect",
    "linear",
    "--no-browser",
  );
  expect(interrupted.exit).toBe(130);
  expect(interrupted.stderr).toContain("https://duang.test/connect/sigint");
});

test("operation-id call preserves REST :action paths, fills GraphQL query and JSON-RPC id, and keeps colliding required path/body fields", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    // 1. Google REST custom method :listAccessibleCustomers
    {
      status: 200,
      body: {
        object: "operation",
        id: "googleads.googleapis.com/v26/customers:listAccessibleCustomers",
        provider: { name: "google-ads", title: "Google Ads" },
        accounts: [],
        methods: [
          {
            method: "GET",
            effect: "read",
            input_schema: { type: "object", properties: {} },
            examples: [
              {
                request: {
                  method: "GET",
                  url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
                },
              },
            ],
          },
        ],
      },
    },
    {
      status: 200,
      body: { ...DONE, http: { status: 200 }, output: { ok: 1 } },
    },
    // 2. GraphQL selector operation fills default query from examples[0]
    {
      status: 200,
      body: {
        object: "operation",
        id: "api.linear.app/graphql:Query.issues",
        provider: { name: "linear", title: "Linear" },
        accounts: [],
        methods: [
          {
            method: "POST",
            effect: "read",
            input_schema: {
              type: "object",
              properties: {
                body: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string" },
                    variables: { type: "object" },
                  },
                },
              },
            },
            examples: [
              {
                request: {
                  method: "POST",
                  url: "https://api.linear.app/graphql",
                  body: {
                    query:
                      "query issues($first: Int) { issues(first: $first) { nodes { id } } }",
                  },
                },
              },
            ],
          },
        ],
      },
    },
    {
      status: 200,
      body: { ...DONE, http: { status: 200 }, output: { data: {} } },
    },
    // 3. JSON-RPC fills required id: 1 alongside const jsonrpc/method
    {
      status: 200,
      body: {
        object: "operation",
        id: "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
        provider: { name: "alchemy", title: "Alchemy" },
        accounts: [],
        methods: [
          {
            method: "POST",
            effect: "read",
            input_schema: {
              type: "object",
              properties: {
                body: {
                  type: "object",
                  required: ["jsonrpc", "method", "id"],
                  properties: {
                    jsonrpc: { const: "2.0" },
                    method: { const: "eth_blockNumber" },
                    id: { type: "integer" },
                  },
                },
              },
            },
            examples: [],
          },
        ],
      },
    },
    {
      status: 200,
      body: { ...DONE, http: { status: 200 }, output: { result: "0x1" } },
    },
    // 4. Colliding path + required body field keeps value in both URL and body
    {
      status: 200,
      body: {
        object: "operation",
        id: "api.apify.com/v2/actors/{actorId}/versions/{versionNumber}",
        provider: { name: "apify", title: "Apify" },
        accounts: [],
        methods: [
          {
            method: "PUT",
            effect: "write",
            input_schema: {
              type: "object",
              properties: {
                path: {
                  type: "object",
                  required: ["actorId", "versionNumber"],
                  properties: {
                    actorId: { type: "string" },
                    versionNumber: { type: "string" },
                  },
                },
                body: {
                  type: "object",
                  required: ["versionNumber"],
                  properties: {
                    versionNumber: { type: "string" },
                    buildTag: { type: "string" },
                  },
                },
              },
            },
            examples: [],
          },
        ],
      },
    },
    {
      status: 200,
      body: { ...DONE, http: { status: 200 }, output: { ok: true } },
    },
  );

  const restColon = await machine.command(
    "call",
    "googleads.googleapis.com/v26/customers:listAccessibleCustomers",
  );
  expect(restColon.exit).toBe(0);
  expect(
    (machine.seen[1]?.body as { request?: { url: string } } | undefined)
      ?.request?.url,
  ).toBe(
    "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
  );

  const gql = await machine.command(
    "call",
    "api.linear.app/graphql:Query.issues",
    "-F",
    'variables={"first":5}',
  );
  expect(gql.exit).toBe(0);
  expect(
    (
      machine.seen[3]?.body as
        | { request?: { url: string; body: Record<string, unknown> } }
        | undefined
    )?.request,
  ).toEqual({
    method: "POST",
    url: "https://api.linear.app/graphql",
    body: {
      query:
        "query issues($first: Int) { issues(first: $first) { nodes { id } } }",
      variables: { first: 5 },
    },
  });

  const rpc = await machine.command(
    "call",
    "eth-mainnet.g.alchemy.com/v2:eth_blockNumber",
  );
  expect(rpc.exit).toBe(0);
  expect(
    (
      machine.seen[5]?.body as
        | { request?: { url: string; body: Record<string, unknown> } }
        | undefined
    )?.request,
  ).toEqual({
    method: "POST",
    url: "https://eth-mainnet.g.alchemy.com/v2",
    body: { jsonrpc: "2.0", method: "eth_blockNumber", id: 1 },
  });

  const collide = await machine.command(
    "call",
    "api.apify.com/v2/actors/{actorId}/versions/{versionNumber}",
    "-f",
    "actorId=act1",
    "-f",
    "versionNumber=0.1",
    "-f",
    "buildTag=latest",
    "--idempotency-key",
    "k-collide",
  );
  expect(collide.exit).toBe(0);
  expect(
    (
      machine.seen[7]?.body as
        | { request?: { url: string; body: Record<string, unknown> } }
        | undefined
    )?.request,
  ).toEqual({
    method: "PUT",
    url: "https://api.apify.com/v2/actors/act1/versions/0.1",
    body: { versionNumber: "0.1", buildTag: "latest" },
  });

  // URL mode with -f explains how to switch to operation id
  const urlField = await machine.command(
    "call",
    "https://data-api.binance.vision/api/v3/klines",
    "-f",
    "symbol=BTCUSDT",
  );
  expect(urlField.exit).toBe(2);
  expect(urlField.stderr).toContain('Drop "https://" to call by operation id');
  expect(urlField.stderr).toContain("data-api.binance.vision/api/v3/klines");
});

test("inspect caps oversized optional fields and GraphQL examples while showing accounts connect guidance", async () => {
  const machine = signedIn();
  machine.asJson = false;
  const manyProps: Record<string, { type: string }> = {
    required_a: { type: "string" },
    required_b: { type: "string" },
  };
  for (let i = 0; i < 40; i++) {
    manyProps[`opt_${i}`] = { type: "string" };
  }
  machine.answers.push({
    status: 200,
    body: {
      object: "operation",
      id: "api.linear.app/graphql:Query.issues",
      provider: { name: "linear", title: "Linear" },
      accounts: [],
      methods: [
        {
          method: "POST",
          effect: "read",
          access: "connect_first",
          input_schema: {
            type: "object",
            properties: {
              query: {
                type: "object",
                required: ["required_a", "required_b"],
                properties: manyProps,
              },
              body: {
                type: "object",
                required: ["query"],
                properties: {
                  query: { type: "string" },
                  variables: { type: "object" },
                },
              },
            },
          },
          examples: [
            {
              request: {
                method: "POST",
                url: "https://api.linear.app/graphql",
                body: { query: `query issues { ${"x".repeat(2500)} }` },
              },
            },
          ],
        },
      ],
    },
  });

  const inspected = await machine.command(
    "inspect",
    "api.linear.app/graphql:Query.issues",
  );
  expect(inspected.exit).toBe(0);
  expect(inspected.stdout).toContain("(run: duang accounts connect linear)");
  expect(inspected.stdout).toContain("required_a");
  expect(inspected.stdout).toContain("required_b");
  expect(inspected.stdout).toContain("... and 17 more optional fields");
  expect(inspected.stdout).toContain(
    "Example: duang call api.linear.app/graphql:Query.issues -F 'variables={...}'",
  );
  expect(inspected.stdout.length).toBeLessThan(2000);
});

test("call and calls get support --raw payload piping and verbatim string writing with -o", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 200,
      body: {
        ...DONE,
        capability: "crypto.candles",
        output: { candles: [{ close: 42000 }] },
      },
    },
    {
      status: 200,
      body: {
        ...DONE,
        capability: "web.page.read",
        output: { content: "# Hello\n\nWorld" },
      },
    },
    {
      status: 200,
      body: {
        ...DONE,
        http: { status: 200 },
        output: "# Raw Markdown\nLine 2",
      },
    },
    {
      status: 200,
      body: {
        ...DONE,
        capability: "crypto.candles",
        output: { candles: [{ close: 43000 }] },
      },
    },
  );

  // call --raw prints pure JSON payload without status headers
  const rawCall = await machine.command(
    "call",
    "crypto.candles",
    "-f",
    "symbol=BTC",
    "--raw",
  );
  expect(rawCall.exit).toBe(0);
  expect(rawCall.stdout).not.toContain("succeeded");
  expect(JSON.parse(rawCall.stdout)).toEqual({ candles: [{ close: 42000 }] });

  // --jq selecting a single string with -o writes verbatim text, not JSON-escaped string
  const mdSaved = await machine.command(
    "call",
    "web.page.read",
    "-f",
    "url=https://example.com",
    "--jq",
    ".output.content",
    "-o",
    "/tmp/page.md",
  );
  expect(mdSaved.exit).toBe(0);
  expect(machine.files["/tmp/page.md"]).toBe("# Hello\n\nWorld\n");

  // calls get -o writes string payload verbatim without JSON quotes/escapes
  const getSaved = await machine.command(
    "calls",
    "get",
    "call_abc123",
    "-o",
    "/tmp/raw.md",
  );
  expect(getSaved.exit).toBe(0);
  expect(getSaved.stdout).toContain("Saved to: /tmp/raw.md");
  expect(machine.files["/tmp/raw.md"]).toBe("# Raw Markdown\nLine 2\n");

  // calls get --raw prints pure payload
  const getRaw = await machine.command("calls", "get", "call_abc123", "--raw");
  expect(getRaw.exit).toBe(0);
  expect(JSON.parse(getRaw.stdout)).toEqual({ candles: [{ close: 43000 }] });

  // Conflicting --raw with --json or --jq fails cleanly with exit 2
  const conflict = await machine.command(
    "call",
    "crypto.candles",
    "--raw",
    "--json",
  );
  expect(conflict.exit).toBe(2);
  expect(conflict.stderr).toContain("--raw cannot be used with --json or --jq");
});

test("calls get and calls list read top-level provider when served_by is absent", async () => {
  const machine = signedIn();
  machine.asJson = false;
  machine.answers.push(
    {
      status: 200,
      body: {
        call_id: "call_pre_1",
        state: "failed",
        provider: "github",
        request: {
          method: "POST",
          url: "https://api.github.com/repos/org/repo/issues",
        },
        cost: { charged_usd: "0" },
        error: {
          code: "invalid_input",
          recovery: "fix_input",
          scope: "request",
          charged: false,
        },
      },
    },
    {
      status: 200,
      body: {
        calls: [
          {
            call_id: "call_pre_1",
            created_at: "2026-12-09T10:00:00.000Z",
            state: "failed",
            provider: "github",
            request: {
              method: "POST",
              url: "https://api.github.com/repos/org/repo/issues",
            },
            cost: { charged_usd: "0" },
          },
          {
            call_id: "call_ok_1",
            created_at: "2026-12-09T10:01:00.000Z",
            state: "succeeded",
            capability: "people.email.find",
            served_by: { provider: "hunter", credential: "duang" },
            cost: { charged_usd: "0.05" },
          },
        ],
        next: null,
      },
    },
  );

  const got = await machine.command("calls", "get", "call_pre_1");
  expect(got.exit).toBe(3);
  expect(got.stderr).toContain("failed  call_pre_1  via github  $0");

  const listed = await machine.command("calls", "list");
  expect(listed.exit).toBe(0);
  expect(listed.stdout).toContain(
    "POST https://api.github.com/repos/org/repo/issues  via github",
  );
  expect(listed.stdout).toContain("people.email.find  via hunter");
});
